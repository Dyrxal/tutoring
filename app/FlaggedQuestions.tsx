"use client";
import {useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";
import {StudentAvatar} from "./StudentAvatar";
import MathText from "./MathText";
import {groupRows,questionsById,selectedPracticeAttempts} from "./workspace-data";
import {fetchQuestionFlags,flagPracticeContext,mergeFlag,reviewQuestionFlag,type QuestionFlag,type FlagAttempt} from "./question-flags";
type Student={id:string;full_name?:string;email?:string;avatar_key?:string|null};
type Course={id:string;modules:{lessons:{id:string;questions:{id:string;prompt:string;options:unknown}[]}[]}[]};
const date=(value:string)=>new Date(value).toLocaleString("en-AU",{dateStyle:"medium",timeStyle:"short"});
export default function FlaggedQuestions({client,students,courses,attempts,onOpen,onRefreshPractice,actorId=""}:{actorId?:string;client:SupabaseClient;students:Student[];courses:Course[];attempts:FlagAttempt[];onOpen:(flag:QuestionFlag)=>void;onRefreshPractice?:()=>Promise<void>}){
 const [rows,setRows]=useState<QuestionFlag[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[filter,setFilter]=useState("outstanding"),[studentFilter,setStudentFilter]=useState("all"),[courseFilter,setCourseFilter]=useState("all"),[busy,setBusy]=useState<Record<string,boolean>>({}),[actionErrors,setActionErrors]=useState<Record<string,string>>({}),[notice,setNotice]=useState("");
 const [summaries,setSummaries]=useState<{questions:Awaited<ReturnType<typeof questionsById>>;attempts:FlagAttempt[]}>();
 const alive=useRef(true),loadId=useRef(0),locks=useRef(new Set<string>());
 async function refresh(){
  const id=++loadId.current;
  setLoading(true);setError("");
  try{
   const data=await fetchQuestionFlags(client);
   if(!alive.current||id!==loadId.current)return;
   setRows(data);
   const assigned=data.flatMap(row=>row.student_id&&row.question_id?[{student:row.student_id,question:row.question_id}]:[]);
   const grouped=groupRows(assigned,row=>row.student);
   const [questions,answers]=await Promise.all([
    questionsById(client,assigned.map(row=>row.question)),
    Promise.all([...grouped].map(([student,rows])=>selectedPracticeAttempts(client,rows.map(row=>row.question),student)))
   ]);
   if(alive.current&&id===loadId.current)setSummaries({questions,attempts:answers.flat()});
  }catch(error){if(alive.current&&id===loadId.current)setError(error instanceof Error?error.message:"Could not load flags.")}
  finally{if(alive.current&&id===loadId.current)setLoading(false)}
 }
 useEffect(()=>{alive.current=true;void refresh();const subscription=actorId?client.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==actorId){alive.current=false;loadId.current++}}).data.subscription:undefined;return()=>{alive.current=false;loadId.current++;subscription?.unsubscribe()}},[client,actorId]);
 async function review(id:string){if(locks.current.has(id))return;locks.current.add(id);setBusy(v=>({...v,[id]:true}));setActionErrors(v=>({...v,[id]:""}));try{const saved=await reviewQuestionFlag(client,id);if(!alive.current)return;setRows(v=>mergeFlag(v,saved));setNotice("Flag marked reviewed. It is kept in history; the student can ask again if needed.")}catch(e){if(alive.current)setActionErrors(v=>({...v,[id]:e instanceof Error?e.message:"Could not save. Retry or refresh."}))}finally{locks.current.delete(id);if(alive.current)setBusy(v=>({...v,[id]:false}))}}
 const selected=rows.filter(row=>(filter==="all"||row.status===filter)&&(studentFilter==="all"||row.student_id===studentFilter)&&(courseFilter==="all"||row.course_id===courseFilter));
 const groups=[...new Set(selected.map(row=>row.student_id))];
 const courseOptions=[...new Map(rows.filter(row=>row.course_id).map(row=>[row.course_id!,row.context.course_title||"Former course"])).entries()];
 const studentIds=[...new Set(rows.filter(r=>r.student_id).map(r=>r.student_id!))];
 const name=(id:string|null)=>students.find(s=>s.id===id)?.full_name||rows.find(r=>r.student_id===id)?.context.student_name||"Former student";
 return <section className="flagged-questions">
  <div className="section-head"><div><h2>Flagged questions <span className="flag-count">{rows.filter(r=>r.status==="outstanding").length}</span></h2><p className="muted">Year 9 and Year 10 · Review what students want to discuss. Reviewing a flag does not change their progress.</p></div><Button variant="outline" disabled={loading} onClick={()=>{void refresh();void onRefreshPractice?.()}}>Refresh flags</Button></div>
  <div className="flag-filters"><label>View<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="outstanding">Outstanding</option><option value="reviewed">Reviewed</option><option value="withdrawn">Removed by student</option><option value="all">All history</option></select></label><label>Student<select value={studentFilter} onChange={e=>setStudentFilter(e.target.value)}><option value="all">All students</option>{studentIds.map(id=><option key={id} value={id}>{name(id)}</option>)}</select></label><label>Course<select value={courseFilter} onChange={e=>setCourseFilter(e.target.value)}><option value="all">All courses</option>{courseOptions.map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label></div>
  {loading&&<p role="status">Loading flags…</p>}{error&&<p role="alert" className="report-error">{error} <a href="/setup/20261013_question_flags_all_lessons.sql" download>Download question flags SQL</a>, run it in Supabase, then refresh.</p>}{notice&&<p role="status">{notice}</p>}
  {!loading&&!error&&!selected.length&&<p className="muted">No {filter==="all"?"flag history":filter==="withdrawn"?"removed flags":`${filter} flags`} to show.</p>}
  {!error&&groups.map(id=><div className="flag-student-group" key={id||"former"}><div className="student-name"><StudentAvatar avatarKey={students.find(s=>s.id===id)?.avatar_key} name={name(id)}/><h3>{name(id)}</h3></div>{selected.filter(row=>row.student_id===id).map(flag=>{
   const practice=flagPracticeContext(flag,summaries?.attempts??attempts),question=summaries?.questions.find(q=>q.id===flag.question_id)??courses.flatMap(c=>c.modules.flatMap(m=>m.lessons.flatMap(l=>l.questions))).find(q=>q.id===flag.question_id);
   const latest=practice.latest;const response=latest?(latest.response_text??(question&&Array.isArray(question.options)?`${"ABCD"[latest.selected_index]}. ${question.options[latest.selected_index]}`:`Option ${latest.selected_index+1}`)):"Not attempted";
   return <article key={flag.id} className="flag-card"><p className="eyebrow">{flag.context.course_title} · {flag.context.chapter_title&&`${flag.context.chapter_title} · `}{flag.context.lesson_title} · Question {flag.context.question_number||"—"}</p><MathText text={question?.prompt||flag.context.question_prompt||"Question no longer available"}/><dl className="report-context"><div><dt>Practice</dt><dd>{practice.status} · {practice.count} attempt{practice.count===1?"":"s"}</dd></div><div><dt>Latest answer</dt><dd><MathText text={response}/></dd></div><div><dt>Flagged</dt><dd>{date(flag.created_at)}</dd></div><div><dt>Status</dt><dd>{flag.status==="outstanding"?"Outstanding":flag.status==="reviewed"?`Reviewed${flag.reviewer_name?` by ${flag.reviewer_name}`:""}`:"Removed by student"}{flag.closed_at&&` · ${date(flag.closed_at)}`}</dd></div></dl><div className="report-actions"><Button variant="outline" disabled={!flag.lesson_id||!flag.question_id} onClick={()=>onOpen(flag)}>Open question</Button>{flag.status==="outstanding"&&<Button disabled={busy[flag.id]} onClick={()=>void review(flag.id)}>{busy[flag.id]?"Saving…":actionErrors[flag.id]?"Retry Mark reviewed":"Mark reviewed"}</Button>}</div>{actionErrors[flag.id]&&<p role="alert" className="report-error">{actionErrors[flag.id]}</p>}</article>;
  })}</div>)}
 </section>;
}
