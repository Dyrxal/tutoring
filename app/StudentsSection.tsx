"use client";
import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";
import {StudentAvatar} from "./StudentAvatar";
import {TutorHomeworkSummary,TutorHomeworkWorkspace} from "./NextTasks";
import {automaticNextTask} from "./next-tasks";
import type {TaskCourse,TaskAttempt} from "./next-tasks";

type Student={id:string;role:string;full_name?:string|null;email:string;avatar_key?:string|null;review_timezone?:string|null};
type Enrolment={student_id:string;course_id:string};
type LessonProgress={student_id:string;lesson_id:string;completed_at?:string|null;last_accessed_at?:string|null};
type Props={students:Student[];courses:TaskCourse[];enrolments:Enrolment[];records:LessonProgress[];attemptRecords:TaskAttempt[];db:SupabaseClient|null;userId:string;enrol:(student:string,course:string)=>void};
const lessons=(course:TaskCourse)=>course.modules.flatMap(chapter=>chapter.lessons);

export function StudentsSection({students,courses,enrolments,records,attemptRecords,db,userId,enrol}:Props){
 const [studentId,setStudentId]=useState<string|null>(null);
 const [tab,setTab]=useState<"Homework"|"Courses">("Homework");
 const [enrolOpen,setEnrolOpen]=useState(false);
 const [courseId,setCourseId]=useState("");
 const student=students.find(row=>row.id===studentId);
 function taskProps(id:string,timezone?:string){
  const activity=records.filter(row=>row.student_id===id);
  return {
   studentId:id,tutorId:userId,client:db,timezone,attempts:attemptRecords,
   courses:courses.filter(course=>enrolments.some(row=>row.student_id===id&&row.course_id===course.id)),
   completed:activity.filter(row=>row.completed_at).map(row=>row.lesson_id),
   lastLessonId:activity.sort((a,b)=>String(b.last_accessed_at).localeCompare(String(a.last_accessed_at)))[0]?.lesson_id,
  };
 }
 if(!students.length)return <div className="empty">Students appear after they create an account.</div>;
 if(!student)return <div className="tutor-student-grid">
  {students.map(row=>{
   const name=row.full_name||row.email;
   const props=taskProps(row.id,row.review_timezone||undefined);
   return <button type="button" className="student-card tutor-student-link" key={row.id} onClick={()=>{
    setStudentId(row.id);setTab("Homework");setEnrolOpen(false);setCourseId("");
   }}>
    <span className="student-name"><StudentAvatar avatarKey={row.avatar_key} name={name}/><strong>{name}</strong></span>
    <span className="tutor-student-courses">{props.courses.map(course=>course.title).join(" · ")||"No courses enrolled"}</span>
    <TutorHomeworkSummary {...props}/>
   </button>;
  })}

 </div>;

 const name=student.full_name||student.email;
 const props=taskProps(student.id,student.review_timezone||undefined);
 const unenrolled=courses.filter(course=>!props.courses.some(enrolled=>enrolled.id===course.id));
 const next=automaticNextTask(props.courses,props.completed,props.lastLessonId);
 return <section className="tutor-student-workspace" aria-label={name}>
  <button type="button" className="back" onClick={()=>setStudentId(null)}>← Students</button>
  <header className="student-name">
   <StudentAvatar avatarKey={student.avatar_key} name={name}/>
   <div><h2>{name}</h2><small>{student.email}</small></div>
  </header>
  <nav className="tutor-student-tabs" aria-label="Student sections">
   {(["Homework","Courses"] as const).map(section=><Button type="button" key={section}
    variant={tab===section?"default":"outline"} aria-pressed={tab===section} onClick={()=>setTab(section)}>{section}</Button>)}
  </nav>
  {tab==="Homework"?<TutorHomeworkWorkspace key={student.id} {...props}/>:<section aria-label="Courses">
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
