"use client";
import {useMemo,useRef,useState} from "react";
import {ChevronRight,Plus} from "lucide-react";
import {Button} from "@/components/ui/button";
import {TaskTitle,useExtraTasks,type HomeworkPaneProps} from "./NextTasks";
import {answeredLessonQuestions,availableHomeworkTopics,extraTaskItems,addExtraTasks,removeExtraTask,editHomeworkAssignment,mergeExtraTasks,type HomeworkEdit,questionRequirement,requirementLabel,assignmentDeadline,type QuestionScope,type LessonTask,type ExtraTask,type TaskSelection} from "./next-tasks";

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

type TutorTasksProps=HomeworkPaneProps&{tutorId:string};

export function TutorHomeworkWorkspace({client,studentId,tutorId,courses,completed,attempts=[],timezone="Australia/Sydney",targetTaskId,onTargetOpened}:TutorTasksProps&{targetTaskId?:string;onTargetOpened?:()=>void}){
 const tasks=useExtraTasks(client,studentId,tutorId);
 const {rows,setRows,error,setError,loading,alive,revision,reload}=tasks,[courseId,setCourseId]=useState(""),[chapterId,setChapterId]=useState(""),[selectedIds,setSelected]=useState<string[]>([]),[questionScopes,setQuestionScopes]=useState<Record<string,QuestionScope>>({}),[dueDate,setDueDate]=useState(""),[saving,setSaving]=useState(false),[notice,setNotice]=useState(""),pending=useRef<TaskSelection[]|null>(null),lock=useRef(false);
 const answered=useMemo(()=>answeredLessonQuestions(studentId,attempts),[studentId,attempts]);
 const tracked=useMemo(()=>extraTaskItems(rows,studentId,courses,completed,undefined,answered,true),[rows,studentId,courses,completed,answered]);
 const active=tracked.filter(item=>!item.row.removed_at&&!item.completed);
 const history=tracked.filter(item=>item.row.removed_at||item.completed).reverse();
 const available=useMemo(()=>{
  const assigned=new Set(tracked.filter(item=>!item.row.removed_at).map(item=>item.task.lesson.id));
  return availableHomeworkTopics(courses,completed,assigned,answered);
 },[tracked,courses,completed,answered]);
 const shown=available.filter(task=>(!courseId||task.course.id===courseId)&&(!chapterId||task.chapter.id===chapterId));
 const chapters=courses.filter(course=>!courseId||course.id===courseId).flatMap(course=>course.modules.map(chapter=>({course,chapter})));
 const previewDeadlines=process.env.NEXT_PUBLIC_LMS_TARGET==="preview";
 const [deadlineMode,setDeadlineMode]=useState<"none"|"next_class"|"date">("none");
 const deadlineMissing=previewDeadlines&&deadlineMode==="date"&&!dueDate;
 const availableById=useMemo(()=>new Map(available.map(task=>[task.lesson.id,task])),[available]);
 const selected=selectedIds.filter(id=>availableById.has(id));
 const chapterGroups=chapters.map(({course,chapter})=>({course,chapter,tasks:shown.filter(task=>task.course.id===course.id&&task.chapter.id===chapter.id)})).filter(group=>group.tasks.length>0);
 function selectedScope(lessonId:string):QuestionScope{
  if(questionScopes[lessonId])return questionScopes[lessonId];
  const lesson=availableById.get(lessonId)?.lesson;
  return lesson&&questionRequirement(lesson,"core",answered).completed?"all":"core";
 }
 function changeSelection(ids:string[]){pending.current=null;setSelected(ids);setNotice("")}
 async function save(remainingLessonId?:string){
  if(!client||lock.current||deadlineMissing)return;
  const targetIds=remainingLessonId?[remainingLessonId]:selected;
  const selection=(pending.current??targetIds.map((lesson_id,sort_order)=>({
   id:crypto.randomUUID(),lesson_id,sort_order,question_scope:remainingLessonId?"all" as const:selectedScope(lesson_id),due_date:!previewDeadlines||deadlineMode==="date"?dueDate||null:null,
   ...(previewDeadlines&&deadlineMode==="next_class"?{due_next_class:true}:{})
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
 const historyPanel=<details className="completed-tasks">
    <summary>Assigned task history ({history.length})</summary>
    {history.length===0?<p className="muted">No past assignments yet.</p>:history.map(({row,task,completed,answeredCount,requiredCount})=>
     <div className="next-task-row" key={row.id}>
      <div><TaskTitle task={task}/><p className="muted">{answeredCount} of {requiredCount} assigned questions answered</p></div>
      <span>{row.manually_cleared?"Manually cleared":row.removed_at?"Unfinished · Hidden":"Completed by student"}</span>
      <div className="homework-task-actions">{assignmentEdits(row,task,completed)}</div>
     </div>)}
   </details>;
 return <div className="homework-workspace" id={`student-tasks-${studentId}`}>
  {loading?<p role="status">Loading tasks…</p>:<>
   <details className="homework-assign">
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
      <ul>{group.map(({row,task,completed,answeredCount,requiredCount})=><li key={row.id} tabIndex={-1} ref={node=>{
       if(node&&row.id===targetTaskId){
        node.closest("details")!.open=true;
        node.focus();
        onTargetOpened?.();
       }
      }}>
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

  </>}
  {error&&<div className="report-error" role="alert"><p>{error}</p>{error.includes("one-time database setup")&&<a href="/setup/20261012_next_tasks.sql" download>Download next-task setup SQL</a>}<Button variant="outline" disabled={saving} onClick={()=>pending.current?void save():void reload()}>{pending.current?"Retry saving":"Reload tasks"}</Button></div>}{notice&&<p className="task-success" role="status">{notice}</p>}
 </div>;
}
