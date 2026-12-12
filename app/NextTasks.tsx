"use client";
import {lazy,Suspense,useEffect,useMemo,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ChevronRight,Plus} from "lucide-react";
import {Button} from "@/components/ui/button";
import {answeredLessonQuestions,availableHomeworkTopics,automaticNextTask,practiceTasks,extraTaskItems,fetchExtraTasks,addExtraTasks,removeExtraTask,editHomeworkAssignment,updateHomeworkDeadline,mergeExtraTasks,type HomeworkEdit,questionRequirement,requirementLabel,assignmentDeadline,type TaskAttempt,type QuestionScope,type TaskCourse,type LessonTask,type ExtraTask,type TaskSelection} from "./next-tasks";

type Shared={client:SupabaseClient|null;studentId:string;courses:TaskCourse[];completed:string[];lastLessonId?:string|null;attempts?:TaskAttempt[];progressReady?:boolean;timezone?:string};
const HomeworkReview=lazy(()=>import("./HomeworkReview"));
export function useExtraTasks(client:SupabaseClient|null,studentId:string,actorId:string,activeOnly=false){
 const [rows,setRows]=useState<ExtraTask[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(!!client),alive=useRef(false),revision=useRef(0);
 async function reload(){if(!client||!alive.current)return;const generation=++revision.current;setLoading(true);setError("");try{const data=await fetchExtraTasks(client,studentId,activeOnly);if(alive.current&&revision.current===generation)setRows(data)}catch(e){if(alive.current&&revision.current===generation)setError((e as Error).message)}finally{if(alive.current&&revision.current===generation)setLoading(false)}}
 useEffect(()=>{alive.current=true;setRows([]);setError("");setLoading(!!client);void reload();
  const subscription=client?.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==actorId){alive.current=false;revision.current++}}).data.subscription;
  return()=>{alive.current=false;revision.current++;subscription?.unsubscribe()};
 },[client,studentId,actorId,activeOnly]);
 return {rows,setRows,error,setError,loading,alive,revision,reload};
}
function TaskTitle({task}:{task:LessonTask}){return <div className="next-task-copy"><h3>{task.lesson.title}</h3><p>{task.course.title} · {task.chapter.title}</p></div>}
export function StudentNextTasks({client,studentId,courses,completed,lastLessonId,onOpen,showAutomatic=true,attempts=[],progressReady=true,progressError="",onRetryProgress,timezone="Australia/Sydney",sharedTasks,assignmentItems,onHomeworkOpen}:Shared&{assignmentItems?:ReturnType<typeof extraTaskItems>;sharedTasks?:ReturnType<typeof useExtraTasks>;onHomeworkOpen?:(task:LessonTask,id:string)=>void;showAutomatic?:boolean;progressError?:string;onRetryProgress?:()=>void;onOpen:(task:LessonTask)=>void}){
 const localTasks=useExtraTasks(sharedTasks?null:client,studentId,studentId);
 const {rows,error,loading,reload}=sharedTasks??localTasks;
 const automatic=showAutomatic?automaticNextTask(courses,completed,lastLessonId):undefined;
 const all=assignmentItems??extraTaskItems(rows,studentId,courses,completed,automatic?.lesson.id,answeredLessonQuestions(studentId,attempts));
 const extras=all.filter(item=>!item.completed&&(!showAutomatic||!item.isAutomatic));
 if(!showAutomatic)return <AssignedTasksCard items={extras} loading={loading||(!progressReady&&!progressError)} timezone={timezone} error={error||progressError} onRetry={error||!onRetryProgress?()=>void reload():onRetryProgress} onOpen={onOpen} onHomeworkOpen={onHomeworkOpen}/>;
 const automaticAssigned=all.some(item=>item.isAutomatic),hasPractice=!automatic&&practiceTasks(courses).length>0;
 return <section className="next-tasks"><h2>Your next task</h2>{automatic?<div className="next-task-primary"><div><span className="eyebrow">NEXT SUBCHAPTER{automaticAssigned?" · TUTOR ASSIGNED":""}</span><TaskTitle task={automatic}/><p className="muted">Work through the core questions, then complete the lesson. Your next task updates automatically.</p></div><Button onClick={()=>onOpen(automatic)}>Continue <ChevronRight size={17}/></Button></div>:<div className="empty">{hasPractice?"You’ve completed all available practice subchapters in your courses.":courses.length?"Practice tasks will appear when your tutor adds questions to a lesson.":"Choose your year level in Account to access your course and next task."}</div>}
  {extras.length>0&&<div className="next-task-extras"><h3>Also assigned by your tutor <span className="muted">({extras.length})</span></h3><p className="muted">Work on these alongside your next subchapter. Completed tasks clear automatically.</p>{extras.map(({row,task})=><div className="next-task-row" key={row.id}><TaskTitle task={task}/><Button variant="outline" onClick={()=>onOpen(task)}>Open <ChevronRight size={16}/></Button></div>)}</div>}
  {loading&&<p className="muted" role="status">Checking tutor-added tasks…</p>}{error&&<div><p className="muted" role="status">Extra tutor tasks could not be loaded. Your automatic next task is still available.</p><Button variant="outline" onClick={()=>void reload()}>Retry loading extra tasks</Button></div>}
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

const assignmentDate=new Intl.DateTimeFormat("en-AU",{dateStyle:"medium",timeZone:"Australia/Sydney"});

type TutorTasksProps=Shared&{tutorId:string};
type DeadlineMode="none"|"next_class"|"date";

function DeadlineFields({mode,date,disabled,onMode,onDate}:{
 mode:DeadlineMode;date:string;disabled:boolean;onMode:(mode:DeadlineMode)=>void;onDate:(date:string)=>void;
}){
 return <>
  <label>Deadline<select value={mode} disabled={disabled} onChange={event=>onMode(event.target.value as DeadlineMode)}>
   <option value="none">No deadline</option><option value="next_class">Due next class</option><option value="date">Specific date</option>
  </select></label>
  {mode==="date"&&<label>Due date<input type="date" min="0001-01-01" max="9999-12-31" value={date} required disabled={disabled} onChange={event=>onDate(event.target.value)}/></label>}
 </>;
}

function HomeworkDeadlineEditor({row,saving,onSave}:{
 row:ExtraTask;saving:boolean;onSave:(date:string|null,nextClass:boolean)=>Promise<void>;
}){
 const [mode,setMode]=useState<DeadlineMode>(row.due_next_class?"next_class":row.due_date?"date":"none");
 const [date,setDate]=useState(row.due_date??"");
 return <details className="homework-deadline-editor">
  <summary>Edit deadline</summary>
  <form onSubmit={event=>{
   event.preventDefault();
   if(saving||(mode==="date"&&!date))return;
   void onSave(mode==="date"?date:null,mode==="next_class");
  }}>
   <div className="task-filters"><DeadlineFields mode={mode} date={date} disabled={saving} onMode={setMode} onDate={setDate}/></div>
   <Button type="submit" size="sm" disabled={saving||(mode==="date"&&!date)}>Save deadline</Button>
  </form>
 </details>;
}

export function TutorHomeworkWorkspace({client,studentId,tutorId,courses,completed,attempts=[],timezone="Australia/Sydney"}:TutorTasksProps){
 const tasks=useExtraTasks(client,studentId,tutorId);
 const {rows,setRows,error,setError,loading,alive,revision,reload}=tasks,[courseId,setCourseId]=useState(""),[chapterId,setChapterId]=useState(""),[selectedIds,setSelected]=useState<string[]>([]),[questionScopes,setQuestionScopes]=useState<Record<string,QuestionScope>>({}),[dueDate,setDueDate]=useState(""),[saving,setSaving]=useState(false),[notice,setNotice]=useState(""),pending=useRef<TaskSelection[]|null>(null),lock=useRef(false);
 const [deadlineMode,setDeadlineMode]=useState<DeadlineMode>("none");
 const [reviewKey,setReviewKey]=useState<string|null>(null);
 const assignmentEditor=useRef<HTMLDetailsElement>(null);
 const deadlineMissing=deadlineMode==="date"&&!dueDate;
 const answered=useMemo(()=>answeredLessonQuestions(studentId,attempts),[studentId,attempts]);
 const tracked=useMemo(()=>extraTaskItems(rows,studentId,courses,completed,undefined,answered,true),[rows,studentId,courses,completed,answered]);
 const batches=groupHomework(tracked).map(([key,items])=>({
  key,items,
  open:items.some(({row,completed})=>!row.removed_at&&!completed),
  done:items.filter(({row,completed})=>row.removed_at?row.manually_cleared:completed).length,
 }));
 const active=batches.filter(batch=>batch.open);
 const completedBatches=batches.filter(batch=>!batch.open&&batch.done>0);
 const hiddenBatches=batches.filter(batch=>!batch.open&&batch.done===0);
 const available=useMemo(()=>{
  const assigned=new Set(tracked.filter(item=>!item.row.removed_at).map(item=>item.task.lesson.id));
  return availableHomeworkTopics(courses,completed,assigned,answered);
 },[tracked,courses,completed,answered]);
 const shown=available.filter(task=>(!courseId||task.course.id===courseId)&&(!chapterId||task.chapter.id===chapterId));
 const chapters=courses.filter(course=>!courseId||course.id===courseId).flatMap(course=>course.modules.map(chapter=>({course,chapter})));
 const availableById=useMemo(()=>new Map(available.map(task=>[task.lesson.id,task])),[available]);
 const selected=selectedIds.filter(id=>availableById.has(id));
 const chapterGroups=chapters.map(({course,chapter})=>({course,chapter,tasks:shown.filter(task=>task.course.id===course.id&&task.chapter.id===chapter.id)})).filter(group=>group.tasks.length>0);
 function selectedScope(lessonId:string):QuestionScope{
  if(questionScopes[lessonId])return questionScopes[lessonId];
  const lesson=availableById.get(lessonId)?.lesson;
  return lesson&&questionRequirement(lesson,"core",answered).completed?"all":"core";
 }
 function changeSelection(ids:string[]){pending.current=null;setSelected(ids);setNotice("")}
 function openFollowUp(task:LessonTask){
  const inCourse=available.filter(option=>option.course.id===task.course.id);
  setCourseId(inCourse.length?task.course.id:"");
  setChapterId(inCourse.some(option=>option.chapter.id===task.chapter.id)?task.chapter.id:"");
  if(!assignmentEditor.current)return;
  assignmentEditor.current.open=true;
  assignmentEditor.current.querySelector("summary")?.focus();
 }
 async function save(remainingLessonId?:string){
  if(!client||lock.current||deadlineMissing)return;
  const targetIds=remainingLessonId?[remainingLessonId]:selected;
  const selection=(pending.current??targetIds.map((lesson_id,sort_order)=>({
   id:crypto.randomUUID(),lesson_id,sort_order,question_scope:remainingLessonId?"all" as const:selectedScope(lesson_id),
   due_date:deadlineMode==="date"?dueDate:null,
   ...(deadlineMode==="next_class"?{due_next_class:true}:{})
  }))).filter(task=>availableById.has(task.lesson_id));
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
 async function saveDeadline(id:string,date:string|null,nextClass:boolean){
  if(!client||lock.current)return;
  lock.current=true;setSaving(true);setError("");setNotice("");
  const generation=revision.current;
  try{
   const saved=await updateHomeworkDeadline(client,studentId,id,date,nextClass);
   if(!alive.current||revision.current!==generation)return;
   setRows(current=>mergeExtraTasks(current,saved));
   setNotice("Homework deadline updated.");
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
   <div className="task-filters task-assignment-filters"><label>Course<select value={courseId} disabled={saving} onChange={e=>{setCourseId(e.target.value);setChapterId("")}}><option value="">All enrolled courses</option>{courses.map(course=><option key={course.id} value={course.id}>{course.title}</option>)}</select></label><label>Chapter<select value={chapterId} disabled={saving} onChange={e=>setChapterId(e.target.value)}><option value="">All chapters</option>{chapters.map(({course,chapter})=><option key={chapter.id} value={chapter.id}>{courses.length>1?`${course.title} · `:""}{chapter.title}</option>)}</select></label>
    <DeadlineFields mode={deadlineMode} date={dueDate} disabled={saving||!!pending.current} onMode={value=>{setDeadlineMode(value);setNotice("")}} onDate={value=>{setDueDate(value);setNotice("")}}/>
   </div>
   <fieldset className="task-options" disabled={saving||!!error}><legend>Add extra subchapters</legend>{shown.length>0?<><div className="task-select-actions"><button type="button" onClick={()=>changeSelection([...new Set([...selected,...shown.map(t=>t.lesson.id)])])}>Select all matching</button><button type="button" onClick={()=>changeSelection([])}>Clear selection</button></div>{chapterGroups.map(({course,chapter,tasks})=><details className="task-chapter" key={`${course.id}:${chapter.id}`}>
    <summary><ChevronRight size={16} aria-hidden="true"/><span className="task-chapter-title"><strong>{chapter.title}</strong><small>{course.title}</small></span><span className="task-chapter-count">{tasks.filter(task=>selected.includes(task.lesson.id)).length} of {tasks.length} selected</span></summary>
    <div className="task-chapter-options">{tasks.map(task=>{
    const chosen=selected.includes(task.lesson.id);
    const {answeredCount,requiredCount}=questionRequirement(task.lesson,"all",answered);
    const coreAnswered=questionRequirement(task.lesson,"core",answered).completed;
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
 function renderBatch({key,items,open,done}:typeof batches[number]){
  const first=items[0];
  const activeAssignment=items.find(({row})=>!row.removed_at)?.row;
  const courseTitle=[...new Set(items.map(({task})=>task.course.title))].join(" · ");
  const chapter=items.every(({task})=>task.chapter.id===first.task.chapter.id)?first.task.chapter.title:null;
  const title=open?[courseTitle,chapter].filter(Boolean).join(" · "):items.map(({task})=>task.lesson.title).join(" · ");
  const timing=open?assignmentDeadline(activeAssignment??first.row,timezone):
   <>Assigned <time dateTime={first.row.assigned_at}>{assignmentDate.format(new Date(first.row.assigned_at))}</time></>;
  return <details className="homework-batch" key={key}>
   <summary><strong>{title}</strong><small>{timing} · {done} of {items.length} {items.length===1?"task":"tasks"} complete</small></summary>
   <ul>{items.map(({row,task,completed,answeredCount,requiredCount})=><li key={row.id}>
    <div><TaskTitle task={task}/><small>{answeredCount} of {requiredCount} assigned questions answered · {row.manually_cleared?"Manually cleared":row.removed_at?"Hidden":completed?"Completed by student":answeredCount?"In progress":"Not started"}</small></div>
    <div className="homework-task-actions">
     {assignmentEdits(row,task,completed)}
     {!completed&&!row.removed_at&&<>
      <Button variant="outline" disabled={saving} onClick={()=>void changeAssignment(row.id,"clear")}>Mark complete manually</Button>
      <Button variant="outline" disabled={saving} onClick={()=>void changeAssignment(row.id,"hide")}>Hide unfinished task</Button>
     </>}
    </div>
   </li>)}</ul>
   {open&&client&&activeAssignment&&<HomeworkDeadlineEditor row={activeAssignment} saving={saving}
    onSave={(date,nextClass)=>saveDeadline(activeAssignment.id,date,nextClass)}/>}
   {!open&&done>0&&client&&<div className="homework-review-entry">
    <Button variant="outline" size="sm" aria-expanded={reviewKey===key} onClick={()=>setReviewKey(reviewKey===key?null:key)}>
     {reviewKey===key?"Close homework review":"Review homework"}
    </Button>
    {reviewKey===key&&<Suspense fallback={<p role="status">Opening homework review…</p>}>
     <HomeworkReview key={key} client={client} studentId={studentId} items={items} assignments={rows} onFollowUp={openFollowUp}/>
    </Suspense>}
   </div>}
  </details>;
 }
 return <div className="homework-workspace" id={`student-tasks-${studentId}`}>
  {loading?<p role="status">Loading tasks…</p>:<>
   <details className="homework-assign" ref={assignmentEditor}>
    <summary>Assign homework</summary>
    <div className="homework-assign-form">{assignmentForm}</div>
   </details><h3>Active homework</h3>
   {active.length===0?<p className="muted">No open homework.</p>:active.map(renderBatch)}
   <h3>Completed homework</h3>
   {completedBatches.length===0?<p className="muted">No completed homework yet.</p>:completedBatches.map(renderBatch)}
   {hiddenBatches.length>0&&<><h3>Other past homework</h3>{hiddenBatches.map(renderBatch)}</>}
  </>}
  {error&&<div className="report-error" role="alert"><p>{error}</p>{error.includes("one-time database setup")&&<a href="/setup/20261012_next_tasks.sql" download>Download next-task setup SQL</a>}<Button variant="outline" disabled={saving} onClick={()=>pending.current?void save():void reload()}>{pending.current?"Retry saving":"Reload tasks"}</Button></div>}{notice&&<p className="task-success" role="status">{notice}</p>}
 </div>;
}
