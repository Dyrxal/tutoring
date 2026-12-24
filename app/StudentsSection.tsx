"use client";
import SkeletonScreen from "./SkeletonScreen";
import {useEffect,useMemo,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";
import {StudentAvatar} from "./StudentAvatar";
import {TutorHomeworkWorkspace} from "./TutorHomeworkWorkspace";
import {answeredLessonQuestions,assignmentDeadline,automaticNextTask,extraTaskItems,type ExtraTask} from "./next-tasks";
import {activeTutorTasks,focusedAttempts,groupRows,lessonProgress,questionIndex,tutorStudentRoster,setMyStudent,type QuestionIndexRow} from "./workspace-data";
import type {TaskCourse,TaskAttempt} from "./next-tasks";

type Student={id:string;role:string;full_name?:string|null;email:string;avatar_key?:string|null;review_timezone?:string|null};
type Enrolment={student_id:string;course_id:string};
type LessonProgress={student_id:string;lesson_id:string;completed_at?:string|null;last_accessed_at?:string|null};
type Props={attention?:{studentId:string;taskId:string};onAttentionOpened?:()=>void;students:Student[];tutors:Student[];courses:TaskCourse[];enrolments:Enrolment[];db:SupabaseClient|null;userId:string;enrol:(student:string,course:string)=>void};
type Details={index:QuestionIndexRow[];attempts:TaskAttempt[];progress:LessonProgress[]};
type RosterDetails=Details&{tasks:ExtraTask[]};
const homeworkFilters=["Due next class","Overdue","Needs follow-up"] as const;
type HomeworkFilter=(typeof homeworkFilters)[number];
type ListStatus="loading"|"ready"|"error";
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

export function StudentsSection({students,tutors,courses,enrolments,db,userId,enrol,attention,onAttentionOpened}:Props){
 const [studentId,setStudentId]=useState<string|null>(attention?.studentId??null);
 const [tab,setTab]=useState<"Homework"|"Courses">("Homework");
 const [enrolOpen,setEnrolOpen]=useState(false);
 const [courseId,setCourseId]=useState("");
 const [onlyMine,setOnlyMine]=useState(true);
 const [search,setSearch]=useState("");
 const [filter,setFilter]=useState<HomeworkFilter|null>(null);
 const [tutorLinks,setTutorLinks]=useState<Awaited<ReturnType<typeof tutorStudentRoster>>>([]);
 const [listStatus,setListStatus]=useState<ListStatus>(db?"loading":"ready");
 const [listRevision,setListRevision]=useState(0);
 const [listChanges,setListChanges]=useState<Record<string,{saving?:boolean;error?:string}>>({});
 const savingStudents=useRef(new Set<string>());
 const [revision,setRevision]=useState(0);
 const [roster,setRoster]=useState<{revision:number;data?:RosterDetails;error?:string}>();
 const [details,setDetails]=useState<{studentId:string;scope:string;data?:Details;error?:string}>();
 const myStudentIds=useMemo(()=>new Set(tutorLinks.filter(link=>link.tutor_id===userId).map(link=>link.student_id)),[tutorLinks,userId]);
 const linksByStudent=useMemo(()=>groupRows(tutorLinks,link=>link.student_id),[tutorLinks]);
 const tutorNames=useMemo(()=>new Map(tutors.map(tutor=>[tutor.id,tutor.full_name?.trim()||tutor.email])),[tutors]);
 function studentTutors(id:string){
  if(listStatus!=="ready")return null;
  const names=(linksByStudent.get(id)??[]).map(link=>tutorNames.get(link.tutor_id)).filter(Boolean).sort();
  return names.length?`Tutors: ${names.join(", ")}`:"No tutors assigned";
 }
 const student=students.find(row=>row.id===studentId);
 const studentCourses=useMemo(()=>studentId?enrolledCourses(courses,enrolments,studentId):[],[courses,enrolments,studentId]);
 const studentLessonIds=studentCourses.flatMap(lessons).map(lesson=>lesson.id);
 const studentScope=JSON.stringify([revision,studentLessonIds]);
 const activeRoster=roster?.revision===revision?roster:undefined;
 const activeDetails=details?.studentId===studentId&&details.scope===studentScope?details:undefined;

 useEffect(()=>{
  if(!db)return;
  let active=true;
  void tutorStudentRoster(db).then(links=>{
   if(active){setTutorLinks(links);setListStatus("ready")}
  }).catch(()=>{if(active)setListStatus("error")});
  return()=>{active=false};
 },[db,userId,listRevision]);

 async function changeMyStudent(id:string,add:boolean){
  if(listStatus!=="ready"||savingStudents.current.has(id))return;
  savingStudents.current.add(id);
  setListChanges(current=>({...current,[id]:{saving:true}}));
  try{
   if(db)await setMyStudent(db,userId,id,add);
   setTutorLinks(current=>add?[...current,{student_id:id,tutor_id:userId}]:
    current.filter(link=>link.student_id!==id||link.tutor_id!==userId));
   setListChanges(current=>({...current,[id]:{}}));
  }catch{
   setListChanges(current=>({...current,[id]:{error:"Could not save. Try again."}}));
  }finally{
   savingStudents.current.delete(id);
  }
 }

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
  const shownStudents=onlyMine?students.filter(row=>myStudentIds.has(row.id)):students;
  const nameQuery=search.trim().toLowerCase().replace(/\s+/g," ");
  const rows=shownStudents.flatMap(row=>{
   if(nameQuery&&!displayName(row).toLowerCase().replace(/\s+/g," ").includes(nameQuery))return [];
   const enrolled=enrolledCourses(indexedCourses,enrolments,row.id);
   const assigned=extraTaskItems(taskRows.get(row.id)??[],row.id,enrolled,
    (progress.get(row.id)??[]).filter(item=>item.completed_at).map(item=>item.lesson_id),undefined,answeredLessonQuestions(row.id,attempts.get(row.id)??[])).filter(item=>!item.completed);
   const groups=groupRows(assigned,item=>JSON.stringify([item.row.assigned_at,item.row.assigned_by]));
   const matches=!filter||assigned.some(item=>{
    if(filter==="Due next class")return item.row.due_next_class;
    return assignmentDeadline(item.row,row.review_timezone??undefined).startsWith("Overdue")||
     filter==="Needs follow-up"&&item.answeredCount===0;
   });
   return matches?[{row,enrolled,groups}]:[];
  });
  return <>
   <div className="tutor-homework-filters">
    <div className="tutor-roster-views" role="group" aria-label="Student list">
     <Button type="button" variant={!onlyMine?"default":"outline"} aria-pressed={!onlyMine} onClick={()=>setOnlyMine(false)}>All students</Button>
     <Button type="button" variant={onlyMine?"default":"outline"} aria-pressed={onlyMine} onClick={()=>setOnlyMine(true)}>My students</Button>
    </div>
    <div className="tutor-roster-status" role="group" aria-label="Filter by homework status">
     {homeworkFilters.map(option=><Button key={option} type="button" variant={filter===option?"default":"outline"} aria-pressed={filter===option}
      disabled={!!db&&!data} onClick={()=>setFilter(filter===option?null:option)}>{option}</Button>)}
    </div>
   </div>
   <label className="tutor-roster-search">Search by student name
    <input type="search" value={search} onChange={event=>setSearch(event.target.value)} autoComplete="off"/>
   </label>
   {filter==="Needs follow-up"&&<p className="muted">Shows students with overdue or unstarted homework.</p>}
   {onlyMine&&listStatus==="loading"?<SkeletonScreen label="Loading My students…" layout="cards"/>:
    db&&!activeRoster&&<SkeletonScreen label="Loading homework summaries…" layout="compact"/>}
   {listStatus==="error"&&<p role="alert">Tutor assignments could not be loaded. <Button variant="outline" onClick={()=>{setListStatus("loading");setListRevision(value=>value+1)}}>Try again</Button></p>}
   {activeRoster?.error&&<p role="alert">Homework summaries could not be loaded. <Button variant="outline" onClick={()=>setRevision(value=>value+1)}>Try again</Button></p>}
   {onlyMine&&listStatus==="ready"&&!shownStudents.length
    ?<p>No students on your list yet. <Button type="button" variant="outline" onClick={()=>setOnlyMine(false)}>Browse all students</Button></p>
    :(nameQuery||filter)&&(!filter||!db||data)&&shownStudents.length>0&&!rows.length&&
     <p role="status">No students match. <Button type="button" variant="outline" onClick={()=>{setSearch("");setFilter(null)}}>Clear filters</Button></p>}
   <div className="tutor-student-grid">
    {rows.map(({row,enrolled,groups})=>{
     const name=displayName(row);
     const mine=myStudentIds.has(row.id),change=listChanges[row.id];
     return <article className="student-card" key={row.id}>
      <button type="button" className="tutor-student-link" onClick={()=>{
       setStudentId(row.id);setTab("Homework");setEnrolOpen(false);setCourseId("");
      }}>
       <span className="student-name"><StudentAvatar avatarKey={row.avatar_key} name={name}/><strong>{name}</strong></span>
       <span className="tutor-student-courses">{enrolled.map(course=>course.title).join(" · ")||"No courses enrolled"}</span>
       <small className="tutor-student-courses">{studentTutors(row.id)}</small>
       {data&&(groups.size?<span className="roster-assignment-summary">
        {[...groups].map(([key,items])=>{
         const first=items[0];
         const remaining=items.reduce((total,item)=>total+Math.max(0,item.requiredCount-item.answeredCount),0);
         const title=items.length===1?first.task.lesson.title:`${first.task.lesson.title} + ${items.length-1} more`;
         return <span key={key}><strong>{title}</strong> <small>{remaining?remaining+" questions remaining":"Lesson completion pending"} · {assignmentDeadline(first.row,row.review_timezone??undefined)}</small></span>;
        })}
       </span>:<small className="muted">No open homework</small>)}
      </button>
      <div className="tutor-student-actions">
       <Button type="button" size="sm" variant={mine?"secondary":"outline"} disabled={listStatus!=="ready"||change?.saving}
        aria-label={mine?`Remove ${name} from My students`:`Add ${name} to My students`} onClick={()=>void changeMyStudent(row.id,!mine)}>
        {change?.saving?"Saving…":mine?"Remove from My students":"Add to My students"}
       </Button>
      </div>
      {change?.error&&<p className="report-error" role="alert">{change.error}</p>}
     </article>;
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
   <div><h2>{name}</h2><small>{student.email}</small><small>{studentTutors(student.id)}</small></div>
  </header>
  <nav className="tutor-student-tabs" aria-label="Student sections">
   {(["Homework","Courses"] as const).map(section=><Button type="button" key={section}
    variant={tab===section?"default":"outline"} aria-pressed={tab===section} onClick={()=>setTab(section)}>{section}</Button>)}
  </nav>
  {tab==="Homework"?db&&!activeDetails?.data?
   <div><p role={activeDetails?.error?"alert":"status"}>{activeDetails?.error?"Homework details could not be loaded.":"Loading this student’s homework…"}</p>
    {activeDetails?.error&&<Button variant="outline" onClick={()=>setRevision(value=>value+1)}>Try again</Button>}</div>:
   <TutorHomeworkWorkspace key={student.id} {...props} targetTaskId={attention?.taskId} onTargetOpened={onAttentionOpened}/>:<section aria-label="Courses">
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
