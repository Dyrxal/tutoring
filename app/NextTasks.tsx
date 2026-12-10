"use client";
import {useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ChevronRight,Plus} from "lucide-react";
import {Button} from "@/components/ui/button";
import {availableHomeworkTopics,automaticNextTask,practiceTasks,extraTaskItems,fetchExtraTasks,addExtraTasks,removeExtraTask,editHomeworkAssignment,mergeExtraTasks,type HomeworkEdit,questionRequirement,requirementLabel,assignmentDeadline,type TaskAttempt,type QuestionScope,type TaskCourse,type LessonTask,type ExtraTask,type TaskSelection} from "./next-tasks";

type Shared={client:SupabaseClient|null;studentId:string;courses:TaskCourse[];completed:string[];lastLessonId?:string|null;attempts?:TaskAttempt[];progressReady?:boolean;timezone?:string};
export function useExtraTasks(client:SupabaseClient|null,studentId:string,actorId:string){
 const [rows,setRows]=useState<ExtraTask[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(!!client),alive=useRef(false),revision=useRef(0);
 async function reload(){if(!client||!alive.current)return;const generation=++revision.current;setLoading(true);setError("");try{const data=await fetchExtraTasks(client,studentId);if(alive.current&&revision.current===generation)setRows(data)}catch(e){if(alive.current&&revision.current===generation)setError((e as Error).message)}finally{if(alive.current&&revision.current===generation)setLoading(false)}}
 useEffect(()=>{alive.current=true;setRows([]);setError("");setLoading(!!client);void reload();
  const subscription=client?.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==actorId){alive.current=false;revision.current++}}).data.subscription;
  return()=>{alive.current=false;revision.current++;subscription?.unsubscribe()};
 },[client,studentId,actorId]);
 return {rows,setRows,error,setError,loading,alive,revision,reload};
}
function TaskTitle({task}:{task:LessonTask}){return <div className="next-task-copy"><h3>{task.lesson.title}</h3><p>{task.course.title} · {task.chapter.title}</p></div>}
export function StudentNextTasks({client,studentId,courses,completed,lastLessonId,onOpen,showAutomatic=true,attempts=[],progressReady=true,progressError="",onRetryProgress,timezone="Australia/Sydney",sharedTasks,onHomeworkOpen}:Shared&{sharedTasks?:ReturnType<typeof useExtraTasks>;onHomeworkOpen?:(task:LessonTask,id:string)=>void;showAutomatic?:boolean;progressError?:string;onRetryProgress?:()=>void;onOpen:(task:LessonTask)=>void}){
 const localTasks=useExtraTasks(sharedTasks?null:client,studentId,studentId);
 const {rows,error,loading,reload}=sharedTasks??localTasks,automatic=automaticNextTask(courses,completed,lastLessonId),all=extraTaskItems(rows,studentId,courses,completed,automatic?.lesson.id,attempts),extras=all.filter(item=>!item.completed&&(!showAutomatic||!item.isAutomatic)),automaticAssigned=all.some(item=>item.isAutomatic),hasPractice=practiceTasks(courses).length>0;
 if(!showAutomatic)return <AssignedTasksCard items={extras} loading={loading||(!progressReady&&!progressError)} timezone={timezone} error={error||progressError} onRetry={error||!onRetryProgress?()=>void reload():onRetryProgress} onOpen={onOpen} onHomeworkOpen={onHomeworkOpen}/>;
 return <section className="next-tasks">{showAutomatic&&<><h2>Your next task</h2>{automatic?<div className="next-task-primary"><div><span className="eyebrow">NEXT SUBCHAPTER{automaticAssigned?" · TUTOR ASSIGNED":""}</span><TaskTitle task={automatic}/><p className="muted">Work through the core questions, then complete the lesson. Your next task updates automatically.</p></div><Button onClick={()=>onOpen(automatic)}>Continue <ChevronRight size={17}/></Button></div>:<div className="empty">{hasPractice?"You’ve completed all available practice subchapters in your courses.":courses.length?"Practice tasks will appear when your tutor adds questions to a lesson.":"Choose your year level in Account to access your course and next task."}</div>}</>}
  {extras.length>0&&<div className="next-task-extras"><h3>{showAutomatic?"Also assigned by your tutor":"Assigned by your tutor"} <span className="muted">({extras.length})</span></h3><p className="muted">Work on these alongside your next subchapter. Completed tasks clear automatically.</p>{extras.map(({row,task})=><div className="next-task-row" key={row.id}><TaskTitle task={task}/><Button variant="outline" onClick={()=>onOpen(task)}>Open <ChevronRight size={16}/></Button></div>)}</div>}
  {loading&&<p className="muted" role="status">Checking tutor-added tasks…</p>}{error&&<div><p className="muted" role="status">Extra tutor tasks could not be loaded. {showAutomatic?"Your automatic next task is still available.":"You can still continue learning above."}</p><Button variant="outline" onClick={()=>void reload()}>Retry loading extra tasks</Button></div>}
 </section>;
}

function AssignedTasksCard({items,loading,error,onRetry,onOpen,onHomeworkOpen,timezone}:{
 items:ReturnType<typeof extraTaskItems>;loading:boolean;error:string;timezone:string;
 onRetry:()=>void;onOpen:(task:LessonTask)=>void;onHomeworkOpen?:(task:LessonTask,id:string)=>void;
}){
 const card=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const section=document.querySelector(".student-dashboard-continue");
  if(!section||!card.current)return;
  const observer=new ResizeObserver(entries=>{
   const height=entries[0].target.getBoundingClientRect().height+"px";
   if(card.current){card.current.style.height=height;card.current.style.minHeight=height}
  });
  const observeCard=()=>{
   observer.disconnect();
   const reference=section.querySelector(".student-dashboard-lesson-card, .student-dashboard-empty");
   if(reference)observer.observe(reference);
  };
  const changes=new MutationObserver(observeCard);
  changes.observe(section,{childList:true});
  observeCard();
  return()=>{observer.disconnect();changes.disconnect()};
 },[]);
 return <section className="student-dashboard-assigned" aria-labelledby="assigned-tasks-heading">
  <div className="dashboard-section-heading"><div><h2 id="assigned-tasks-heading">Assigned tasks (Homework)</h2><p>Tasks your tutor has chosen for you.</p></div></div>
  <div className="assigned-tasks-frame" data-proximity-glow="">
   <div ref={card} className="student-dashboard-lesson-card assigned-tasks-card">
   {loading?<p className="dashboard-lesson-description" role="status">Loading assigned tasks…</p>
    :error?<div><p role="alert">Your assigned tasks could not be loaded.</p><Button variant="outline" onClick={onRetry}>Try again</Button></div>
    :items.length?<ul className="assigned-tasks-list">{items.map(({row,task,answeredCount,requiredCount})=><li key={row.id}>
     <div className="dashboard-lesson-copy"><span className="dashboard-course-context">{task.course.title} · {task.chapter.title}</span><h3>{task.lesson.title}</h3><p className="dashboard-lesson-description">{requirementLabel(row.question_scope)}</p><p className="assignment-details">{assignmentDeadline(row,timezone)}{row.question_scope&&row.question_scope!=="lesson"&&<> · {answeredCount} of {requiredCount} answered</>}</p></div>
     <Button className="dashboard-continue-button" onClick={()=>onHomeworkOpen?onHomeworkOpen(task,row.id):onOpen(task)}>Open task <ChevronRight size={17}/></Button>
    </li>)}</ul>
    :<div className="dashboard-lesson-copy"><h3>No tasks assigned yet</h3><p className="dashboard-lesson-description">Tasks will appear here when your tutor assigns them.</p></div>}
   </div>
  </div>
 </section>;
}

function groupHomework(items:ReturnType<typeof extraTaskItems>){
 const groups=new Map<string,typeof items>();
 for(const item of items){
  // An assignment save inserts its selected tasks in one transaction.
  const key=JSON.stringify([item.row.assigned_at,item.row.assigned_by]);
  const group=groups.get(key);
  if(group)group.push(item);
  else groups.set(key,[item]);
 }
 return [...groups.entries()].reverse();
}

type TutorTasksProps=Shared&{tutorId:string};

export function TutorHomeworkSummary({client,studentId,tutorId,courses,completed,attempts,timezone}:TutorTasksProps){
 const {rows,loading,error}=useExtraTasks(client,studentId,tutorId);
 const active=extraTaskItems(rows,studentId,courses,completed,undefined,attempts).filter(item=>!item.completed);
 const overdue=active.filter(({row})=>assignmentDeadline(row,timezone).startsWith("Overdue")).length;
 return <small className="muted">{loading?"Loading homework…":error?"Homework status unavailable":
  active.length?`${active.length} open · ${overdue} overdue`:"No open homework"}</small>;
}

export function TutorHomeworkWorkspace(props:TutorTasksProps){
 const tasks=useExtraTasks(props.client,props.studentId,props.tutorId);
 return <TutorExtraTaskEditor {...props} tasks={tasks} workspace/>;
}

export function TutorStudentTasks(props:TutorTasksProps){
 const [open,setOpen]=useState(false),automatic=automaticNextTask(props.courses,props.completed,props.lastLessonId);
 const tasks=useExtraTasks(open?props.client:null,props.studentId,props.tutorId);
 return <div className="tutor-student-tasks"><div className="next-task-row"><div><strong>Next task</strong><p className="muted">{automatic?.lesson.title||(practiceTasks(props.courses).length?"All practice subchapters completed":props.courses.length?"Add practice questions to start":"Enrol in a course to start")}</p></div><Button variant="outline" aria-expanded={open} aria-controls={`student-tasks-${props.studentId}`} onClick={()=>setOpen(!open)}>{open?"Close tasks":"Manage extra tasks"}</Button></div>{open&&<TutorExtraTaskEditor {...props} tasks={tasks}/>}</div>;
}
function TutorExtraTaskEditor({client,studentId,tutorId,courses,completed,lastLessonId,attempts=[],timezone="Australia/Sydney",tasks,workspace=false}:TutorTasksProps&{tasks:ReturnType<typeof useExtraTasks>;workspace?:boolean}){
 const {rows,setRows,error,setError,loading,alive,revision,reload}=tasks,[courseId,setCourseId]=useState(""),[chapterId,setChapterId]=useState(""),[selectedIds,setSelected]=useState<string[]>([]),[questionScopes,setQuestionScopes]=useState<Record<string,QuestionScope>>({}),[dueDate,setDueDate]=useState(""),[saving,setSaving]=useState(false),[notice,setNotice]=useState(""),pending=useRef<TaskSelection[]|null>(null),lock=useRef(false);
 const automatic=automaticNextTask(courses,completed,lastLessonId),items=extraTaskItems(rows,studentId,courses,completed,automatic?.lesson.id,attempts),assigned=new Set(items.map(item=>item.task.lesson.id)),available=availableHomeworkTopics(courses,completed,assigned,studentId,attempts),shown=available.filter(task=>(!courseId||task.course.id===courseId)&&(!chapterId||task.chapter.id===chapterId)),chapters=courses.filter(course=>!courseId||course.id===courseId).flatMap(course=>course.modules.map(chapter=>({course,chapter}))),active=items.filter(item=>!item.completed),finished=items.filter(item=>item.completed);
 const previewHistory=process.env.NEXT_PUBLIC_LMS_TARGET==="preview";
 const tracked=previewHistory?extraTaskItems(rows,studentId,courses,completed,undefined,attempts,true):items;
 const history=previewHistory?tracked.filter(item=>item.row.removed_at||item.completed).reverse():finished;
 const previewDeadlines=process.env.NEXT_PUBLIC_LMS_TARGET==="preview";
 const [deadlineMode,setDeadlineMode]=useState<"none"|"next_class"|"date">("none");
 const deadlineMissing=previewDeadlines&&deadlineMode==="date"&&!dueDate;
 const availableIds=new Set(available.map(task=>task.lesson.id)),selected=selectedIds.filter(id=>availableIds.has(id));
 const chapterGroups=chapters.map(({course,chapter})=>({course,chapter,tasks:shown.filter(task=>task.course.id===course.id&&task.chapter.id===chapter.id)})).filter(group=>group.tasks.length>0);
 function selectedScope(lessonId:string):QuestionScope{
  if(questionScopes[lessonId])return questionScopes[lessonId];
  const lesson=practiceTasks(courses).find(task=>task.lesson.id===lessonId)?.lesson;
  return lesson&&questionRequirement(lesson,"core",studentId,attempts).completed?"all":"core";
 }
 function changeSelection(ids:string[]){pending.current=null;setSelected(ids);setNotice("")}
 async function save(remainingLessonId?:string){
  if(!client||lock.current||deadlineMissing)return;
  const targetIds=remainingLessonId?[remainingLessonId]:selected;
  const selection=(pending.current??targetIds.map((lesson_id,sort_order)=>({
   id:crypto.randomUUID(),lesson_id,sort_order,question_scope:remainingLessonId?"all" as const:selectedScope(lesson_id),due_date:!previewDeadlines||deadlineMode==="date"?dueDate||null:null,
   ...(previewDeadlines&&deadlineMode==="next_class"?{due_next_class:true}:{})
  }))).filter(task=>availableIds.has(task.lesson_id));
  if(!selection.length)return;
  pending.current=selection;lock.current=true;setSaving(true);setError("");setNotice("");const generation=revision.current;
  try{const saved=await addExtraTasks(client,tutorId,studentId,selection);if(!alive.current||revision.current!==generation)return;setRows(v=>mergeExtraTasks(v,saved));pending.current=null;setSelected(ids=>ids.filter(id=>!selection.some(task=>task.lesson_id===id)));setNotice("Extra subchapters saved. They will appear on the student’s dashboard.")}
  catch(e){if(alive.current&&revision.current===generation)setError((e as Error).message)}finally{lock.current=false;if(alive.current&&revision.current===generation)setSaving(false)}
 }
 async function changeAssignment(id:string,action:HomeworkEdit|"hide"|"clear"){
  if(!client||lock.current)return;
  lock.current=true;setSaving(true);setError("");setNotice("");
  const generation=revision.current;
  try{
   const saved=action==="hide"||action==="clear"
    ?await removeExtraTask(client,tutorId,id,action==="clear")
    :await editHomeworkAssignment(client,tutorId,id,action);
   if(!alive.current||revision.current!==generation)return;
   setRows(current=>mergeExtraTasks(current,[saved]));
   setNotice(action==="restore"?"Assignment restored.":action==="add_optional"?"Optional questions added to this assignment.":
    saved.manually_cleared?"Task manually cleared. Student answers are unchanged.":"Assignment hidden. Student answers are unchanged.");
  }catch(e){if(alive.current&&revision.current===generation)setError((e as Error).message)}
  finally{lock.current=false;if(alive.current&&revision.current===generation)setSaving(false)}
 }
 function assignmentEdits(row:ExtraTask,task:LessonTask,completed:boolean){
  if(row.removed_at)return <Button variant="outline" disabled={saving} onClick={()=>void changeAssignment(row.id,"restore")}>Restore assignment</Button>;
  return <>
   {row.question_scope!=="all"&&task.lesson.questions.length>8&&
    <Button variant="outline" disabled={saving} onClick={()=>void changeAssignment(row.id,"add_optional")}>Add optional questions</Button>}
   {completed&&<Button variant="outline" disabled={saving} onClick={()=>void changeAssignment(row.id,"hide")}>Unassign homework</Button>}
  </>;
 }
 const assignmentForm=<>
   <div className="task-filters task-assignment-filters"><label>Course<select value={courseId} disabled={saving} onChange={e=>{setCourseId(e.target.value);setChapterId("")}}><option value="">All enrolled courses</option>{courses.map(course=><option key={course.id} value={course.id}>{course.title}</option>)}</select></label><label>Chapter<select value={chapterId} disabled={saving} onChange={e=>setChapterId(e.target.value)}><option value="">All chapters</option>{chapters.map(({course,chapter})=><option key={chapter.id} value={chapter.id}>{courses.length>1?`${course.title} · `:""}{chapter.title}</option>)}</select></label>{previewDeadlines?<div className="task-deadline-fields">
    <label>Deadline<select value={deadlineMode} disabled={saving||!!pending.current} onChange={event=>{setDeadlineMode(event.target.value as typeof deadlineMode);setNotice("")}}>
     <option value="none">No deadline</option><option value="next_class">Next class</option><option value="date">Specific date</option>
    </select></label>
    {deadlineMode==="date"&&<label>Due date<input type="date" value={dueDate} disabled={saving||!!pending.current} onChange={event=>{setDueDate(event.target.value);setNotice("")}}/></label>}
   </div>:<label>Due date (optional)<input type="date" value={dueDate} disabled={saving||!!pending.current} onChange={event=>{setDueDate(event.target.value);setNotice("")}}/></label>}</div>
   <fieldset className="task-options" disabled={saving||!!error}><legend>Add extra subchapters</legend>{shown.length>0?<><div className="task-select-actions"><button type="button" onClick={()=>changeSelection([...new Set([...selected,...shown.map(t=>t.lesson.id)])])}>Select all matching</button><button type="button" onClick={()=>changeSelection([])}>Clear selection</button></div>{chapterGroups.map(({course,chapter,tasks})=><details className="task-chapter" key={`${course.id}:${chapter.id}`}>
    <summary><ChevronRight size={16} aria-hidden="true"/><span className="task-chapter-title"><strong>{chapter.title}</strong><small>{course.title}</small></span><span className="task-chapter-count">{tasks.filter(task=>selected.includes(task.lesson.id)).length} of {tasks.length} selected</span></summary>
    <div className="task-chapter-options">{tasks.map(task=>{
    const chosen=selected.includes(task.lesson.id);
    const {answeredCount,requiredCount}=questionRequirement(task.lesson,"all",studentId,attempts);
    const coreAnswered=questionRequirement(task.lesson,"core",studentId,attempts).completed;
    const scope=selectedScope(task.lesson.id);
    const scopeId=`task-scope-${studentId}-${task.lesson.id}`;
    return <div className="task-option-group" key={task.lesson.id}>
     <label className="task-option"><input type="checkbox" checked={chosen} onChange={event=>changeSelection(event.target.checked?[...selected,task.lesson.id]:selected.filter(id=>id!==task.lesson.id))}/><span><strong>{task.lesson.title}</strong></span></label>
     {answeredCount>0&&answeredCount<requiredCount&&<div className="task-requirement">
      <span className="muted">{requiredCount-answeredCount} questions remaining</span>
      <Button type="button" variant="outline" disabled={!client||!!pending.current||deadlineMissing} onClick={()=>void save(task.lesson.id)}>Assign remaining questions</Button>
     </div>}
     {chosen&&<div className="task-requirement">
      <label htmlFor={scopeId}>Questions to complete</label>
      <select id={scopeId} value={scope} disabled={saving||!!pending.current} onChange={event=>{pending.current=null;setQuestionScopes(values=>({...values,[task.lesson.id]:event.target.value as QuestionScope}));setNotice("")}}>
       <option value="core" disabled={coreAnswered}>{coreAnswered?"All core questions (already answered)":"All core questions"}</option>
       <option value="all">All core + optional questions</option>
      </select>
     </div>}
    </div>;
   })}</div></details>)}</>:<p className="muted">No unassigned, unfinished practice subchapters match these filters.</p>}</fieldset>
   <div className="next-task-row"><span className="muted">{selected.length} selected across all filters</span><Button disabled={!client||saving||deadlineMissing||(!selected.length&&!pending.current)} onClick={()=>void save()}><Plus size={16}/>{saving?"Saving…":error&&pending.current?"Retry saving":"Add selected subchapters"}</Button></div>
 </>;
 const historyPanel=(previewHistory||history.length>0)&&<details className="completed-tasks">
    <summary>{previewHistory?"Assigned task history":"Completed tutor-added tasks"} ({history.length})</summary>
    {history.length===0?<p className="muted">No past assignments yet.</p>:history.map(({row,task,completed,answeredCount,requiredCount})=>
     <div className="next-task-row" key={row.id}>
      <div><TaskTitle task={task}/>{previewHistory&&<p className="muted">{answeredCount} of {requiredCount} assigned questions answered</p>}</div>
      <span>{!previewHistory?"Completed":row.manually_cleared?"Manually cleared":row.removed_at?"Unfinished · Hidden":"Completed by student"}</span>
      {workspace&&<div className="homework-task-actions">{assignmentEdits(row,task,completed)}</div>}
     </div>)}
   </details>;
 return <div className={workspace?"homework-workspace":"extra-task-editor"} id={`student-tasks-${studentId}`}>
  {loading?<p role="status">Loading tasks…</p>:<>
   {workspace?<><details className="homework-assign">
    <summary>Assign homework</summary>
    <div className="homework-assign-form">{assignmentForm}</div>
   </details><h3>Active homework</h3>
    {active.length===0?<p className="muted">No open homework.</p>:groupHomework(tracked).filter(([,group])=>group.some(item=>!item.row.removed_at&&!item.completed)).map(([key,group])=>{
     const first=group[0];
     const due=assignmentDeadline(first.row,timezone);
     const title=[...new Set(group.map(({task})=>task.course.title))].join(" · ");
     const chapter=group.every(({task})=>task.chapter.id===first.task.chapter.id)?first.task.chapter.title:null;
     const done=group.filter(item=>item.row.removed_at?item.row.manually_cleared:item.completed).length;
     return <details className="homework-batch" key={key}>
      <summary><strong>{title}{chapter&&` · ${chapter}`}</strong><small>{due} · {done} of {group.length} tasks complete</small></summary>
      <ul>{group.map(({row,task,completed,answeredCount,requiredCount})=><li key={row.id}>
       <div><TaskTitle task={task}/><small>{answeredCount} of {requiredCount} assigned questions answered · {row.manually_cleared?"Manually cleared":row.removed_at?"Unfinished · Hidden":completed?"Completed by student":answeredCount?"In progress":"Not started"}</small></div>
       <div className="homework-task-actions">
        {assignmentEdits(row,task,completed)}
        {!completed&&!row.removed_at&&<>
        <Button variant="outline" disabled={saving} onClick={()=>void changeAssignment(row.id,"clear")}>Mark complete manually</Button>
        <Button variant="outline" disabled={saving} onClick={()=>void changeAssignment(row.id,"hide")}>Hide unfinished task</Button>
        </>}
       </div>
      </li>)}</ul>
     </details>;
    })}
    {historyPanel}
   </>:<>
    <p className="muted">Choose practice lessons, the questions to complete and a due date. Tasks clear when the student answers every required question.</p>
    {active.length>0&&<div><h4>Tutor-added tasks ({active.length})</h4>{active.map(({row,task,isAutomatic})=><div className="next-task-row" key={row.id}><div><TaskTitle task={task}/><p className="muted">{requirementLabel(row.question_scope)} · {assignmentDeadline(row,timezone)}</p></div><div>{isAutomatic&&<span className="muted">Also the automatic next task </span>}{previewHistory&&<Button variant="outline" disabled={saving} onClick={()=>void changeAssignment(row.id,"clear")}>Mark complete manually</Button>}
    <Button variant="outline" disabled={saving} onClick={()=>void changeAssignment(row.id,"hide")}>{previewHistory?"Hide unfinished task":"Remove extra task"}</Button></div></div>)}</div>}
    {historyPanel}
    {assignmentForm}
   </>}
  </>}
  {error&&<div className="report-error" role="alert"><p>{error}</p>{error.includes("one-time database setup")&&<a href="/setup/20261012_next_tasks.sql" download>Download next-task setup SQL</a>}<Button variant="outline" disabled={saving} onClick={()=>pending.current?void save():void reload()}>{pending.current?"Retry saving":"Reload tasks"}</Button></div>}{notice&&<p className="task-success" role="status">{notice}</p>}
 </div>;
}
