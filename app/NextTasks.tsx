"use client";
import {useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ChevronRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {answeredLessonQuestions,automaticNextTask,practiceTasks,extraTaskItems,fetchExtraTasks,requirementLabel,assignmentDeadline,type TaskAttempt,type TaskCourse,type LessonTask,type ExtraTask} from "./next-tasks";

export type HomeworkPaneProps={client:SupabaseClient|null;studentId:string;courses:TaskCourse[];completed:string[];lastLessonId?:string|null;attempts?:TaskAttempt[];progressReady?:boolean;timezone?:string};
export function useExtraTasks(client:SupabaseClient|null,studentId:string,actorId:string,activeOnly=false){
 const [rows,setRows]=useState<ExtraTask[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(!!client),alive=useRef(false),revision=useRef(0);
 async function reload(){if(!client||!alive.current)return;const generation=++revision.current;setLoading(true);setError("");try{const data=await fetchExtraTasks(client,studentId,activeOnly);if(alive.current&&revision.current===generation)setRows(data)}catch(e){if(alive.current&&revision.current===generation)setError((e as Error).message)}finally{if(alive.current&&revision.current===generation)setLoading(false)}}
 useEffect(()=>{alive.current=true;setRows([]);setError("");setLoading(!!client);void reload();
  const subscription=client?.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==actorId){alive.current=false;revision.current++}}).data.subscription;
  return()=>{alive.current=false;revision.current++;subscription?.unsubscribe()};
 },[client,studentId,actorId,activeOnly]);
 return {rows,setRows,error,setError,loading,alive,revision,reload};
}
export function TaskTitle({task}:{task:LessonTask}){return <div className="next-task-copy"><h3>{task.lesson.title}</h3><p>{task.course.title} · {task.chapter.title}</p></div>}
export function StudentNextTasks({client,studentId,courses,completed,lastLessonId,onOpen,showAutomatic=true,attempts=[],progressReady=true,progressError="",onRetryProgress,timezone="Australia/Sydney",sharedTasks,assignmentItems,onHomeworkOpen,primaryTaskId}:HomeworkPaneProps&{primaryTaskId?:string;assignmentItems?:ReturnType<typeof extraTaskItems>;sharedTasks?:ReturnType<typeof useExtraTasks>;onHomeworkOpen?:(task:LessonTask,id:string)=>void;showAutomatic?:boolean;progressError?:string;onRetryProgress?:()=>void;onOpen:(task:LessonTask)=>void}){
 const localTasks=useExtraTasks(sharedTasks?null:client,studentId,studentId);
 const {rows,error,loading,reload}=sharedTasks??localTasks;
 const automatic=showAutomatic?automaticNextTask(courses,completed,lastLessonId):undefined;
 const all=assignmentItems??extraTaskItems(rows,studentId,courses,completed,automatic?.lesson.id,answeredLessonQuestions(studentId,attempts));
 const extras=all.filter(item=>!item.completed&&(!showAutomatic||!item.isAutomatic));
 if(!showAutomatic)return <AssignedTasksCard primaryTaskId={primaryTaskId} items={extras} loading={loading||(!progressReady&&!progressError)} timezone={timezone} error={error||progressError} onRetry={error||!onRetryProgress?()=>void reload():onRetryProgress} onOpen={onOpen} onHomeworkOpen={onHomeworkOpen}/>;
 const automaticAssigned=all.some(item=>item.isAutomatic),hasPractice=!automatic&&practiceTasks(courses).length>0;
 return <section className="next-tasks"><h2>Your next task</h2>{automatic?<div className="next-task-primary"><div><span className="eyebrow">NEXT SUBCHAPTER{automaticAssigned?" · TUTOR ASSIGNED":""}</span><TaskTitle task={automatic}/><p className="muted">Work through the core questions, then complete the lesson. Your next task updates automatically.</p></div><Button onClick={()=>onOpen(automatic)}>Continue <ChevronRight size={17}/></Button></div>:<div className="empty">{hasPractice?"You’ve completed all available practice subchapters in your courses.":courses.length?"Practice tasks will appear when your tutor adds questions to a lesson.":"Choose your year level in Account to access your course and next task."}</div>}
  {extras.length>0&&<div className="next-task-extras"><h3>Also assigned by your tutor <span className="muted">({extras.length})</span></h3><p className="muted">Work on these alongside your next subchapter. Completed tasks clear automatically.</p>{extras.map(({row,task})=><div className="next-task-row" key={row.id}><TaskTitle task={task}/><Button variant="outline" onClick={()=>onOpen(task)}>Open <ChevronRight size={16}/></Button></div>)}</div>}
  {loading&&<p className="muted" role="status">Checking tutor-added tasks…</p>}{error&&<div><p className="muted" role="status">Extra tutor tasks could not be loaded. Your automatic next task is still available.</p><Button variant="outline" onClick={()=>void reload()}>Retry loading extra tasks</Button></div>}
 </section>;
}

function AssignedTasksCard({items,loading,error,onRetry,onOpen,onHomeworkOpen,timezone,primaryTaskId}:{
 primaryTaskId?:string;
 items:ReturnType<typeof extraTaskItems>;loading:boolean;error:string;timezone:string;
 onRetry:()=>void;onOpen:(task:LessonTask)=>void;onHomeworkOpen?:(task:LessonTask,id:string)=>void;
}){
 return <section className="student-dashboard-assigned" aria-labelledby="assigned-tasks-heading">
  <div className="dashboard-section-heading"><div><h2 id="assigned-tasks-heading">Assigned tasks (Homework)</h2><p>Tasks your tutor has chosen for you.</p></div></div>
  <div className="assigned-tasks-frame" data-proximity-glow="">
   <div className="student-dashboard-lesson-card assigned-tasks-card">
   {loading?<p className="dashboard-lesson-description" role="status">Loading assigned tasks…</p>
    :error?<div><p role="alert">Your assigned tasks could not be loaded.</p><Button variant="outline" onClick={onRetry}>Try again</Button></div>
    :items.length?<ul className="assigned-tasks-list">{items.map(({row,task,answeredCount,requiredCount})=><li key={row.id}>
     <div className="dashboard-lesson-copy"><span className="dashboard-course-context">{task.course.title} · {task.chapter.title}</span><h3>{task.lesson.title}</h3><p className="dashboard-lesson-description">{requirementLabel(row.question_scope)}</p><p className="assignment-details">{assignmentDeadline(row,timezone)}{row.question_scope&&row.question_scope!=="lesson"&&<> · {answeredCount} of {requiredCount} answered</>}{row.id===primaryTaskId&&<> · {Math.max(0,requiredCount-answeredCount)} questions remaining</>}</p></div>
     <Button className="dashboard-continue-button" onClick={()=>onHomeworkOpen?onHomeworkOpen(task,row.id):onOpen(task)}>{row.id===primaryTaskId?(answeredCount?"Resume homework":"Start homework"):"Open task"} <ChevronRight size={17}/></Button>
    </li>)}</ul>
    :<div className="dashboard-lesson-copy"><h3>No tasks assigned yet</h3><p className="dashboard-lesson-description">Tasks will appear here when your tutor assigns them.</p></div>}
   </div>
  </div>
 </section>;
}
