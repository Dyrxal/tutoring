"use client";
import {useEffect,useMemo,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";
import {StudentAvatar} from "./StudentAvatar";
import {TutorHomeworkWorkspace} from "./NextTasks";
import {answeredLessonQuestions,assignmentDeadline,automaticNextTask,extraTaskItems,type ExtraTask} from "./next-tasks";
import {activeTutorTasks,focusedAttempts,groupRows,lessonProgress,questionIndex,type QuestionIndexRow} from "./workspace-data";
import type {TaskCourse,TaskAttempt} from "./next-tasks";

type Student={id:string;role:string;full_name?:string|null;email:string;avatar_key?:string|null;review_timezone?:string|null};
type Enrolment={student_id:string;course_id:string};
type LessonProgress={student_id:string;lesson_id:string;completed_at?:string|null;last_accessed_at?:string|null};
type Props={students:Student[];courses:TaskCourse[];enrolments:Enrolment[];db:SupabaseClient|null;userId:string;enrol:(student:string,course:string)=>void};
type Details={index:QuestionIndexRow[];attempts:TaskAttempt[];progress:LessonProgress[]};
type RosterDetails=Details&{tasks:ExtraTask[]};
type Filter="All students"|"Due next class"|"Overdue"|"Needs follow-up";
const filters:Filter[]=["All students","Due next class","Overdue","Needs follow-up"];
const lessons=(course:TaskCourse)=>course.modules.flatMap(chapter=>chapter.lessons);
const displayName=(student:Student)=>process.env.NEXT_PUBLIC_LMS_TARGET==="preview"&&student.id==="e1111111-1111-4111-8111-111111111112"?"Alex Ngo":student.full_name||student.email;

function includeIndex(courses:TaskCourse[],index:QuestionIndexRow[]){
 const byLesson=groupRows(index,row=>row.lesson_id);
 return courses.map(course=>({...course,modules:course.modules.map(chapter=>({...chapter,lessons:chapter.lessons.map(lesson=>({
  ...lesson,questions:byLesson.get(lesson.id)??lesson.questions
 }))}))}));
}
function enrolledCourses(courses:TaskCourse[],enrolments:Enrolment[],studentId:string){
 const ids=new Set(enrolments.filter(row=>row.student_id===studentId).map(row=>row.course_id));
 return courses.filter(course=>ids.has(course.id));
}

export function StudentsSection({students,courses,enrolments,db,userId,enrol}:Props){
 const [studentId,setStudentId]=useState<string|null>(null);
 const [tab,setTab]=useState<"Homework"|"Courses">("Homework");
 const [enrolOpen,setEnrolOpen]=useState(false);
 const [courseId,setCourseId]=useState("");
 const [filter,setFilter]=useState<Filter>("All students");
 const [revision,setRevision]=useState(0);
 const [roster,setRoster]=useState<{revision:number;data?:RosterDetails;error?:string}>();
 const [details,setDetails]=useState<{studentId:string;scope:string;data?:Details;error?:string}>();
 const student=students.find(row=>row.id===studentId);
 const studentCourses=useMemo(()=>studentId?enrolledCourses(courses,enrolments,studentId):[],[courses,enrolments,studentId]);
 const studentLessonIds=studentCourses.flatMap(lessons).map(lesson=>lesson.id);
 const studentScope=JSON.stringify([revision,studentLessonIds]);
 const activeRoster=roster?.revision===revision?roster:undefined;
 const activeDetails=details?.studentId===studentId&&details.scope===studentScope?details:undefined;

 useEffect(()=>{
  if(!db||studentId)return;
  let active=true;
  void activeTutorTasks(db).then(async tasks=>{
   const lessonIds=tasks.map(row=>row.lesson_id);
   const progressLessonIds=tasks.filter(row=>!row.question_scope||row.question_scope==="lesson").map(row=>row.lesson_id);
   const [index,attempts,progress]=await Promise.all([
    questionIndex(db,lessonIds),focusedAttempts(db,lessonIds),lessonProgress(db,undefined,progressLessonIds)
   ]);
   if(active)setRoster({revision,data:{tasks,index,attempts,progress}});
  }).catch(error=>{if(active)setRoster({revision,error:error.message})});
  return()=>{active=false};
 },[db,studentId,revision,userId]);

 useEffect(()=>{
  if(!db||!studentId)return;
  let active=true;
  void Promise.all([
   questionIndex(db,studentLessonIds),focusedAttempts(db,studentLessonIds,studentId),lessonProgress(db,studentId)
  ]).then(([index,attempts,progress])=>{
   if(active)setDetails({studentId,scope:studentScope,data:{index,attempts,progress}});
  }).catch(error=>{if(active)setDetails({studentId,scope:studentScope,error:error.message})});
  return()=>{active=false};
 },[db,studentId,studentScope,userId]);

 if(!students.length)return <div className="empty">Students appear after they create an account.</div>;
 if(!student){
  const data=activeRoster?.data;
  const taskRows=groupRows(data?.tasks??[],row=>row.student_id);
  const attempts=groupRows(data?.attempts??[],row=>row.student_id);
  const progress=groupRows(data?.progress??[],row=>row.student_id);
  const indexedCourses=includeIndex(courses,data?.index??[]);
  const rows=students.flatMap(row=>{
   const enrolled=enrolledCourses(indexedCourses,enrolments,row.id);
   const assigned=extraTaskItems(taskRows.get(row.id)??[],row.id,enrolled,
    (progress.get(row.id)??[]).filter(item=>item.completed_at).map(item=>item.lesson_id),undefined,answeredLessonQuestions(row.id,attempts.get(row.id)??[])).filter(item=>!item.completed);
   const groups=groupRows(assigned,item=>JSON.stringify([item.row.assigned_at,item.row.assigned_by]));
   const matches={
    "All students":true,
    "Due next class":assigned.some(item=>item.row.due_next_class),
    "Overdue":assigned.some(item=>assignmentDeadline(item.row,row.review_timezone??undefined).startsWith("Overdue")),
    "Needs follow-up":assigned.some(item=>assignmentDeadline(item.row,row.review_timezone??undefined).startsWith("Overdue")||item.answeredCount===0)
   };
   return matches[filter]?[{row,enrolled,groups}]:[];
  });
  return <>
   <nav className="tutor-homework-filters" aria-label="Filter students by homework">
    {filters.map(option=><Button key={option} type="button" variant={filter===option?"default":"outline"} aria-pressed={filter===option}
     disabled={option!=="All students"&&!!db&&!data} onClick={()=>setFilter(option)}>{option}</Button>)}
   </nav>
   {filter==="Needs follow-up"&&<p className="muted">Shows students with overdue or unstarted homework.</p>}
   {db&&!activeRoster&&<p role="status">Loading homework summaries…</p>}
   {activeRoster?.error&&<p role="alert">Homework summaries could not be loaded. <Button variant="outline" onClick={()=>setRevision(value=>value+1)}>Try again</Button></p>}
   {data&&!rows.length&&<p>No students match this filter.</p>}
   <div className="tutor-student-grid">
    {rows.map(({row,enrolled,groups})=>{
     const name=displayName(row);
     return <button type="button" className="student-card tutor-student-link" key={row.id} onClick={()=>{
      setStudentId(row.id);setTab("Homework");setEnrolOpen(false);setCourseId("");
     }}>
      <span className="student-name"><StudentAvatar avatarKey={row.avatar_key} name={name}/><strong>{name}</strong></span>
      <span className="tutor-student-courses">{enrolled.map(course=>course.title).join(" · ")||"No courses enrolled"}</span>
      {data&&(groups.size?<span className="roster-assignment-summary">
       {[...groups].map(([key,items])=>{
        const first=items[0];
        const remaining=items.reduce((total,item)=>total+Math.max(0,item.requiredCount-item.answeredCount),0);
        const title=items.length===1?first.task.lesson.title:`${first.task.lesson.title} + ${items.length-1} more`;
        return <span key={key}><strong>{title}</strong> <small>{remaining?remaining+" questions remaining":"Lesson completion pending"} · {assignmentDeadline(first.row,row.review_timezone??undefined)}</small></span>;
       })}
      </span>:<small className="muted">No open homework</small>)}
     </button>;
    })}
   </div>
  </>;
 }

 const activity=activeDetails?.data?.progress??[];
 const props={
  studentId:student.id,tutorId:userId,client:db,timezone:student.review_timezone??undefined,
  attempts:activeDetails?.data?.attempts??[],
  courses:includeIndex(studentCourses,activeDetails?.data?.index??[]),
  completed:activity.filter(row=>row.completed_at).map(row=>row.lesson_id),
  lastLessonId:[...activity].sort((a,b)=>String(b.last_accessed_at).localeCompare(String(a.last_accessed_at)))[0]?.lesson_id,
 };
 const name=displayName(student);
 const unenrolled=courses.filter(course=>!props.courses.some(enrolled=>enrolled.id===course.id));
 const next=automaticNextTask(props.courses,props.completed,props.lastLessonId);
 return <section className="tutor-student-workspace" aria-label={name}>
  <button type="button" className="back" onClick={()=>{setStudentId(null);setRevision(value=>value+1)}}>← Students</button>
  <header className="student-name">
   <StudentAvatar avatarKey={student.avatar_key} name={name}/>
   <div><h2>{name}</h2><small>{student.email}</small></div>
  </header>
  <nav className="tutor-student-tabs" aria-label="Student sections">
   {(["Homework","Courses"] as const).map(section=><Button type="button" key={section}
    variant={tab===section?"default":"outline"} aria-pressed={tab===section} onClick={()=>setTab(section)}>{section}</Button>)}
  </nav>
  {tab==="Homework"?db&&!activeDetails?.data?
   <div><p role={activeDetails?.error?"alert":"status"}>{activeDetails?.error?"Homework details could not be loaded.":"Loading this student’s homework…"}</p>
    {activeDetails?.error&&<Button variant="outline" onClick={()=>setRevision(value=>value+1)}>Try again</Button>}</div>:
   <TutorHomeworkWorkspace key={student.id} {...props}/>:<section aria-label="Courses">
   <div className="next-task-row"><h3>Enrolled courses</h3>
    {unenrolled.length>0&&<Button variant="outline" aria-expanded={enrolOpen} onClick={()=>setEnrolOpen(!enrolOpen)}>Enrol in a course</Button>}
   </div>
   {enrolOpen&&unenrolled.length>0&&<form className="tutor-enrol-form" onSubmit={event=>{
    event.preventDefault();
    if(unenrolled.some(course=>course.id===courseId)){enrol(student.id,courseId);setCourseId("");setEnrolOpen(false);}
   }}>
    <label>Course<select value={courseId} onChange={event=>setCourseId(event.target.value)}>
     <option value="">Choose a course</option>{unenrolled.map(course=><option key={course.id} value={course.id}>{course.title}</option>)}
    </select></label><Button type="submit" disabled={!courseId}>Enrol</Button>
   </form>}
   {props.courses.length===0&&<p className="muted">No courses enrolled.</p>}
   {props.courses.map(course=>{
    const courseLessons=lessons(course);
    const done=courseLessons.filter(lesson=>props.completed.includes(lesson.id)).length;
    return <div className="student-course" key={course.id}><strong>{course.title}</strong><span>{done} / {courseLessons.length} lessons complete</span></div>;
   })}
   {next&&<div className="student-course"><strong>Automatic next task</strong><span>{next.lesson.title}</span></div>}
  </section>}
 </section>;
}
