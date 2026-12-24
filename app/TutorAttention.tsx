"use client";
import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";
import SkeletonScreen from "./SkeletonScreen";
import {assignmentDeadline,questionRequirement,answeredLessonQuestions,type ExtraTask,type TaskAttempt} from "./next-tasks";
import {groupRows,idsInBatches,listRows,questionIndex} from "./workspace-data";
import type {AttemptSummary} from "./practice-tests";

type Homework = ExtraTask & {lessons:{title:string}|null};
type Person = {id:string;full_name:string;review_timezone?:string};
type Item = {id:string;name:string;title:string;status:string;homework?:Homework;attempt?:AttemptSummary};

async function loadAttention(client:SupabaseClient,tutorId:string):Promise<Item[]> {
 const links=await listRows<{student_id:string}>((a,b)=>client.from("tutor_students").select("student_id").eq("tutor_id",tutorId).order("student_id").range(a,b));
 const mine=links.map(row=>row.student_id);
 const [people,tasks,tests]=await Promise.all([
  idsInBatches(mine,ids=>listRows<Person>((a,b)=>client.from("profiles").select("id,full_name,review_timezone").in("id",ids!).order("id").range(a,b))),
  idsInBatches(mine,ids=>listRows<Homework>((a,b)=>client.from("student_lesson_tasks").select("*,lessons(title)").in("student_id",ids!).is("removed_at",null).not("due_date","is",null).lte("due_date",new Date(Date.now()+86400000).toISOString().slice(0,10)).order("id").range(a,b))),
  idsInBatches(mine,ids=>listRows<AttemptSummary & {practice_tests:{title:string}|null}>((a,b)=>client.from("practice_test_attempts").select("id,test_id,student_id,submitted_at,score,practice_tests(title)").in("student_id",ids!).is("score",null).order("submitted_at").order("id").range(a,b)))
 ]);
 const byId=new Map(people.map(person=>[person.id,person]));
 const overdue=tasks.filter(task=>task.lessons&&assignmentDeadline(task,byId.get(task.student_id)?.review_timezone).startsWith("Overdue"));
 const lessons=overdue.map(task=>task.lesson_id);
 const [index,attempts,progress]=await Promise.all([
  questionIndex(client,lessons),
  idsInBatches(lessons,ids=>idsInBatches(mine,students=>listRows<TaskAttempt>((a,b)=>client.from("practice_attempts").select("student_id,question_id,attempt_context,questions!inner()").in("questions.lesson_id",ids!).in("student_id",students!).or("attempt_context.eq.lesson,attempt_context.is.null").order("id").range(a,b)))),
  idsInBatches(lessons,ids=>idsInBatches(mine,students=>listRows<{student_id:string;lesson_id:string}>((a,b)=>client.from("lesson_progress").select("student_id,lesson_id").in("lesson_id",ids!).in("student_id",students!).not("completed_at","is",null).order("lesson_id").order("student_id").range(a,b))))
 ]);
 const questions=groupRows(index,row=>row.lesson_id);
 const byStudent=groupRows(attempts,row=>row.student_id);
 const completed=new Set(progress.map(row=>row.student_id+":"+row.lesson_id));
 const homework=overdue.sort((a,b)=>(a.due_date??"").localeCompare(b.due_date??"")).flatMap(task=>{
  const person=byId.get(task.student_id);
  if(!person||task.manually_cleared)return [];
  const scope=task.question_scope??"lesson";
  const requirement=questionRequirement({id:task.lesson_id,title:task.lessons!.title,position:0,questions:questions.get(task.lesson_id)??[]},scope,answeredLessonQuestions(task.student_id,byStudent.get(task.student_id)??[]));
  if(scope==="lesson"?completed.has(task.student_id+":"+task.lesson_id):requirement.completed)return [];
  return [{id:task.id,name:person.full_name,title:task.lessons!.title,status:assignmentDeadline(task,person.review_timezone),homework:task}];
 });
 const marking=tests.flatMap(({practice_tests,...attempt})=>practice_tests&&byId.has(attempt.student_id)?[{
  id:attempt.id,name:byId.get(attempt.student_id)!.full_name,title:practice_tests.title,status:"Awaiting marking",attempt
 }]:[]);
 return [...homework,...marking];
}

export default function TutorAttention({client,tutorId,onHomework,onTest}:{
 client:SupabaseClient;tutorId:string;onHomework:(studentId:string,taskId:string)=>void;onTest:(attempt:AttemptSummary)=>void;
}){
 const [items,setItems]=useState<Item[]>(),[failed,setFailed]=useState(false),[revision,retry]=useState(0),[expanded,setExpanded]=useState(false);
 useEffect(()=>{
  let active=true;
  void loadAttention(client,tutorId).then(data=>{if(active)setItems(data)},()=>{if(active)setFailed(true)});
  return()=>{active=false};
 },[client,tutorId,revision]);
 return <section className="attention-queue" aria-labelledby="attention-title">
  <h2 id="attention-title">Needs attention</h2>
  {failed?<p role="alert">Could not load your students’ tasks. <Button variant="outline" onClick={()=>{setFailed(false);retry(n=>n+1)}}>Try again</Button></p>:
   !items?<SkeletonScreen label="Checking My students…" layout="compact"/>:
   !items.length?<p>No overdue homework or tests awaiting marking for My students.</p>:
   <ul>{items.slice(0,expanded?items.length:5).map(item=><li key={item.id}>
    <button type="button" className="attention-task" onClick={()=>item.homework?onHomework(item.homework.student_id,item.homework.id):item.attempt&&onTest(item.attempt)}>
     <strong>{item.name} · {item.title}</strong><small>{item.status}</small>
    </button>
   </li>)}</ul>}
  {items&&items.length>5&&<Button variant="outline" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>{expanded?"Show fewer":"Show all "+items.length}</Button>}
 </section>;
}
