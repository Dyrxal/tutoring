"use client";
import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";
import {StudentAvatar} from "./StudentAvatar";
import {TutorHomeworkSummary,TutorHomeworkWorkspace,TutorStudentTasks} from "./NextTasks";
import {automaticNextTask} from "./next-tasks";
import type {TaskCourse,TaskAttempt} from "./next-tasks";

type HomeworkExample={
 title:string;
 assigned:number;
 answered:number;
 correct:number;
 lastWorked?:string;
 remainingOnly?:boolean;
 overdue?:boolean;
};

function HomeworkProgress({assignments}:{assignments:HomeworkExample[]}){
 const complete=assignments.filter(task=>task.answered===task.assigned).length;
 const started=assignments.filter(task=>task.answered>0).length;
 return <details className="tutor-homework-progress">
  <summary>
   <strong>Homework progress</strong>
   <span>{complete} complete · {started-complete} in progress · {assignments.length-started} not started</span>
  </summary>
  <ul>{assignments.map(task=>{
   const status=task.answered===task.assigned?"Complete":task.answered>0?"In progress":"Not started";
   return <li key={task.title}>
    <div className="tutor-homework-task-heading">
     <strong>{task.title}</strong>
     <span>{status}{task.overdue&&status!=="Complete"&&<span className="tutor-homework-overdue"> · Overdue</span>}</span>
    </div>
    <progress aria-label={`${task.title} questions answered`} value={task.answered} max={task.assigned}/>
    <small>{task.answered} of {task.assigned} {task.remainingOnly?"assigned remaining questions":"assigned questions"} answered</small>
    {task.lastWorked&&<small>Last worked on {task.lastWorked} · {task.correct} of {task.answered} correct</small>}
   </li>;
  })}</ul>
 </details>;
}

type Props={students:any[];courses:TaskCourse[];enrolments:any[];records:any[];attemptRecords:TaskAttempt[];db:SupabaseClient|null;userId:string;enrol:(student:string,course:string)=>void;homeworkExamples?:Record<string,HomeworkExample[]>};
const previewStudentB="e1111111-1111-4111-8111-111111111112";
const lessons=(course:TaskCourse)=>course.modules.flatMap(chapter=>chapter.lessons);
export function StudentsSection({students,courses,enrolments,records,attemptRecords,db,userId,enrol,homeworkExamples={}}:Props){
 const showDemoStudent=process.env.NEXT_PUBLIC_LMS_TARGET==="preview"&&db!==null;
 const studentProfiles=students.filter(student=>student.role==="student").map(student=>
  showDemoStudent&&student.id===previewStudentB?{...student,full_name:"Alex Ngo"}:student
 );
 if(showDemoStudent)return <DemoStudentWorkspace {...{students:studentProfiles,courses,enrolments,records,attemptRecords,db,userId,enrol}}/>;
 if(!studentProfiles.length)return <div className="empty">Students appear after they create an account.</div>;
 return <div className="tutor-student-grid">
  {studentProfiles.map(s=><div className="student-card" key={s.id}><div className="student-name"><StudentAvatar avatarKey={s.avatar_key} name={s.full_name||s.email}/><div><strong>{s.full_name||s.email}</strong><small>{s.email}</small></div></div>{courses.map(c=>{const enrolled=enrolments.some(e=>e.student_id===s.id&&e.course_id===c.id);const done=records.filter(r=>r.student_id===s.id&&r.completed_at&&lessons(c).some(l=>l.id===r.lesson_id)).length;return <div className="student-course" key={c.id}><span>{c.title}</span>{enrolled?<span>{done} / {lessons(c).length} lessons complete</span>:<Button variant="outline" onClick={()=>enrol(s.id,c.id)}>Enrol</Button>}</div>})}{homeworkExamples[s.id]&&<HomeworkProgress assignments={homeworkExamples[s.id]}/>}<TutorStudentTasks key={`${userId}:${s.id}`} client={db} tutorId={userId} studentId={s.id} attempts={attemptRecords} timezone={s.review_timezone||"Australia/Sydney"} courses={courses.filter(c=>enrolments.some(e=>e.student_id===s.id&&e.course_id===c.id))} completed={records.filter(r=>r.student_id===s.id&&r.completed_at).map(r=>r.lesson_id)} lastLessonId={records.filter(r=>r.student_id===s.id).sort((a,b)=>String(b.last_accessed_at).localeCompare(String(a.last_accessed_at)))[0]?.lesson_id}/></div>)}</div>;
}

function DemoStudentWorkspace({students,courses,enrolments,records,attemptRecords,db,userId,enrol}:Props){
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
  <div className="student-card">
   <div className="student-name">
    <StudentAvatar avatarKey={sampleAlex.avatar_key} name={sampleAlex.full_name}/>
    <div><strong>{sampleAlex.full_name}</strong><small>Sample student</small></div>
   </div>
   <HomeworkProgress assignments={homeworkExamplesByStudent[sampleAlex.id]}/>
  </div>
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

// Preview fixtures are display-only in the regular Students view.
const sampleAlex={id:"sample-alex",role:"student",full_name:"Alex Taylor",email:"alex@example.test",avatar_key:"book"};
const sampleStudents=[sampleAlex,{id:"sample-sam",role:"student",full_name:"Sam Morgan",email:"sam@example.test",avatar_key:"star"}];
const sampleCourses:TaskCourse[]=[9,10].map(year=>({id:`sample-year-${year}`,title:`Year ${year} maths - VIC`,modules:[{id:`sample-chapter-${year}`,title:year===9?"Chapter 1: Reviewing number and financial mathematics":"Chapter 1: Linear relations",position:0,lessons:Array.from({length:year===9?108:109},(_,i)=>({id:`sample-${year}-${i}`,title:year===9&&i===0?"1A Integer operations":year===9&&i===4?"1E Ratios, rates and best buys":`Practice subchapter ${i+1}`,position:i,questions:[{id:`sample-question-${year}-${i}`}]}))}]}));
const sampleRecords=Array.from({length:4},(_,i)=>({student_id:"sample-alex",lesson_id:`sample-9-${i}`,completed_at:"2026-11-01T00:00:00Z",last_accessed_at:`2026-11-0${i+1}T00:00:00Z`}));
const homeworkExamplesByStudent:Record<string,HomeworkExample[]>={
 "sample-alex":[
  {title:"1A Integer operations",assigned:8,answered:6,correct:4,lastWorked:"3 Dec"},
  {title:"1B Fractions",assigned:8,answered:0,correct:0,overdue:true},
  {title:"1C Percentages",assigned:8,answered:8,correct:7,lastWorked:"2 Dec"},
 ],
 "sample-sam":[
  {title:"1E Ratios, rates and best buys",assigned:3,answered:1,correct:1,lastWorked:"3 Dec",remainingOnly:true},
 ],
};
export function SampleStudentsSection(){
 const [enrolments,setEnrolments]=useState([{student_id:"sample-alex",course_id:"sample-year-9"},{student_id:"sample-alex",course_id:"sample-year-10"},{student_id:"sample-sam",course_id:"sample-year-9"}]);
 return <StudentsSection homeworkExamples={homeworkExamplesByStudent} students={sampleStudents} courses={sampleCourses} enrolments={enrolments} records={sampleRecords} attemptRecords={[]} db={null} userId="sample-tutor" enrol={(student_id,course_id)=>setEnrolments(rows=>rows.some(row=>row.student_id===student_id&&row.course_id===course_id)?rows:[...rows,{student_id,course_id}])}/>;
}
