"use client";
import {useEffect,useMemo,useState,type ReactNode} from "react";
import {Search,ArrowLeft,Clock3,ChevronDown,AlertCircle,Target,Users,Activity,BookOpen} from "lucide-react";
import {Progress} from "@/components/ui/progress";
import MathText from "./MathText";
import {StudentAvatar} from "./StudentAvatar";
import {isShortAnswer} from "./question-types";
import type {SupabaseClient} from "@supabase/supabase-js";
import TutorMistakeReview from "./TutorMistakeReview";
import PracticeActivity from "./PracticeActivity";
import type {ReviewAttempt} from "./mistake-review";
import {groupRows,idsInBatches,listRows} from "./workspace-data";
import {fetchAllQuestions} from "./load-questions";
import SkeletonScreen from "./SkeletonScreen";

function AnalyticsDetails({client,studentId,lessonIds,children}:{
 client:SupabaseClient;studentId:string;lessonIds:string[];
 children:(questions:AnalyticsQuestion[],attempts:ReviewAttempt[])=>ReactNode;
}){
 const scope=JSON.stringify(lessonIds);
 const [result,setResult]=useState<{questions:AnalyticsQuestion[];attempts:ReviewAttempt[]}>();
 const [error,setError]=useState(false),[revision,retry]=useState(0);
 useEffect(()=>{
  let active=true;
  const ids=JSON.parse(scope) as string[];
  void Promise.all([
   idsInBatches(ids,async batch=>{
    const result=await fetchAllQuestions(client,batch);
    if(result.error)throw Error(result.error.message);
    return result.data??[];
   }),
   idsInBatches(ids,batch=>listRows<ReviewAttempt>((a,b)=>client.from("practice_attempts").select("*,questions!inner()")
    .eq("student_id",studentId).in("questions.lesson_id",batch!).order("attempted_at").order("id").range(a,b)))
  ]).then(([questions,attempts])=>{if(active)setResult({questions,attempts})},()=>{if(active)setError(true)});
  return()=>{active=false};
 },[client,studentId,scope,revision]);
 if(error)return <p role="alert">Details could not be loaded. <button type="button" className="text-button" onClick={()=>{setError(false);retry(n=>n+1)}}>Try again</button></p>;
 return result?children(result.questions,result.attempts):<SkeletonScreen label="Loading question details…" layout="compact"/>;
}
import {buildTutorAnalytics,summarizeTutorAnalytics,type TutorAnalyticsData,type AnalyticsLessonRow,type AnalyticsQuestion} from "./tutor-analytics";

const CORE_COUNT=8,OPTIONAL_COUNT=13;
const dateLabel=(value?:string|null)=>value?new Date(value).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"No activity yet";
const questionAnswer=(question:AnalyticsQuestion,attempt?:ReviewAttempt)=>{
 if(!attempt)return "Not attempted";
 if(attempt.response_text)return attempt.response_text;
 if(Array.isArray(question.options))return question.options[attempt.selected_index]||"Answer unavailable";
 return attempt.selected_index===0?"Correct response (text not stored for this attempt)":"Incorrect response (text not stored for this attempt)";
};
const correctAnswer=(question:AnalyticsQuestion)=>Array.isArray(question.options)?question.options[question.correct_index]:isShortAnswer(question.options)?question.options.accepted.join(" · "):"—";

type Props=TutorAnalyticsData&{
 client?:SupabaseClient|null;
 tutorId?:string;
 onOpenQuestion?:(context:{course_id:string;lesson_id:string;question_id:string})=>void;
};

export default function TutorAnalytics({students,courses,enrolments,progressRecords,attempts,client=null,tutorId="",onOpenQuestion}:Props){
 const [query,setQuery]=useState(""),[yearFilter,setYearFilter]=useState("all"),[courseFilter,setCourseFilter]=useState("all"),[chapterFilter,setChapterFilter]=useState("all"),[statusFilter,setStatusFilter]=useState("all"),[selectedId,setSelectedId]=useState<string|null>(null);
 const [reviewExpanded,setReviewExpanded]=useState(false);
 const studentRows=useMemo(()=>buildTutorAnalytics({students,courses,enrolments,progressRecords,attempts}),[students,courses,enrolments,progressRecords,attempts]);
 const assignedCourseIds=useMemo(()=>new Set(studentRows.flatMap(row=>row.assignedCourses.map(course=>course.id))),[studentRows]);
 const yearOptions=useMemo(()=>[...new Set(studentRows.flatMap(row=>row.student.year_level?[row.student.year_level]:[]))],[studentRows]);
 const courseOptions=courses.filter(course=>assignedCourseIds.has(course.id));
 const chapterOptions=courseOptions.filter(course=>courseFilter==="all"||course.id===courseFilter)
  .flatMap(course=>course.modules.map(chapter=>({id:`${course.id}:${chapter.id}`,title:chapter.title})));
 const filtered=useMemo(()=>{
  if(selectedId)return [];
  const search=query.toLowerCase();
  return studentRows.filter(row=>{
   const name=`${row.student.full_name||""} ${row.student.email||""}`.toLowerCase();
   return (!search||name.includes(search))&&
    (yearFilter==="all"||row.student.year_level===yearFilter)&&
    (courseFilter==="all"||row.assignedCourses.some(course=>course.id===courseFilter))&&
    (chapterFilter==="all"||row.lessonRows.some(lesson=>`${lesson.course.id}:${lesson.chapter.id}`===chapterFilter))&&
    (statusFilter==="all"||row.status===statusFilter);
  });
 },[studentRows,query,yearFilter,courseFilter,chapterFilter,statusFilter,selectedId]);
 const summary=useMemo(()=>summarizeTutorAnalytics(filtered),[filtered]);
 const selected=studentRows.find(row=>row.student.id===selectedId);
 const attentionCount=studentRows.filter(row=>row.status==="Needs attention").length;

 if(selected){
  const row=selected;
  const studentAttempts=attempts.filter(attempt=>attempt.student_id===row.student.id);
  const studentProgress=progressRecords.filter(record=>record.student_id===row.student.id);
  const lessonsByChapter=groupRows(row.lessonRows,entry=>entry.chapter.id);
  const lessonsByCourse=groupRows(row.lessonRows,entry=>entry.course.id);
  return <>
   <button className="back" onClick={()=>{setSelectedId(null);setReviewExpanded(false)}}><ArrowLeft size={16}/> All students</button>
   <div className="analytics-profile-head"><StudentAvatar avatarKey={row.student.avatar_key} name={row.student.full_name||row.student.email} size="lg"/><div><span className="eyebrow">STUDENT PROFILE</span><h1>{row.student.full_name||"Name not set"}</h1><p>{row.student.email} · {row.student.year_level||"Year level not set"}</p></div><span className={`status-pill ${row.status==="Complete"?"good":row.status==="Needs attention"?"attention":"pending"}`}>{row.status}</span></div>
   <div className="analytics-profile-meta"><div><span>Year level</span><strong>{row.student.year_level||"Not set"}</strong></div><div><span>Assigned courses</span><strong>{row.assignedCourses.length||"None"}</strong></div><div><span>Assigned lessons completed</span><strong>{row.completeCount} / {row.lessonRows.length}</strong></div><div><span>Question accuracy</span><strong>{row.accuracy===null?"No attempts":`${Math.round(row.accuracy)}%`}</strong></div></div>
   <PracticeActivity key={row.student.id} studentId={row.student.id} courses={row.assignedCourses} attempts={studentAttempts} progress={studentProgress} timezone={row.student.review_timezone} title="Practice activity"/>
   {client&&row.lessonRows.some(item=>item.lesson.questions.length>0)&&<details onToggle={event=>setReviewExpanded(event.currentTarget.open)}><summary>Spaced review</summary>{reviewExpanded&&<AnalyticsDetails client={client} studentId={row.student.id} lessonIds={row.lessonRows.map(item=>item.lesson.id)}>{(details,history)=><TutorMistakeReview key={`${tutorId}:${row.student.id}`} client={client} tutorId={tutorId} studentId={row.student.id} studentTimezone={row.student.review_timezone} entries={row.lessonRows.map(item=>({courseId:item.course.id,courseTitle:item.course.title,chapterId:item.chapter.id,chapterTitle:item.chapter.title,lesson:{...item.lesson,notes:"",worked_example:"",video_url:null,questions:item.lesson.questions.flatMap(q=>{const detail=details.find(item=>item.id===q.id);return detail?[{...detail,explanation:detail.explanation||""}]:[]})}}))} attempts={history} onOpenQuestion={onOpenQuestion}/>}</AnalyticsDetails>}</details>}
   {row.assignedCourses.length===0?<div className="empty">No courses are assigned to this student yet.</div>:row.assignedCourses.map(course=><section className="analytics-course" key={course.id}>
    <div className="section-head">
     <div><span className="eyebrow">ASSIGNED COURSE</span><h2>{course.title}</h2></div>
     <span>{(lessonsByCourse.get(course.id)??[]).filter(entry=>entry.progress?.completed_at).length} / {lessonsByCourse.get(course.id)?.length??0} lessons complete</span>
    </div>
    {course.modules.map(chapter=><div className="analytics-chapter" key={chapter.id}>
     <h3>{chapter.title}</h3>
     {(lessonsByChapter.get(chapter.id)??[]).map(lesson=><LessonAnalytics key={lesson.lesson.id} entry={lesson} client={client} studentId={row.student.id}/>)}
    </div>)}
   </section>)}
  </>;
 }

 const {assignedStudents,completedStudents,incompleteStudents,incompleteLessons,totalAttempts,
  avgStudentAccuracy,averageLessonAccuracy,studentsWithAttempts,lessonsWithAttempts,missed}=summary;
 return <>
  <div className="analytics-heading"><div><span className="eyebrow">TUTOR WORKSPACE</span><h1>Tutor Analytics</h1><p>Review assigned progress, accuracy and question attempts.</p></div></div>
  <div className="analytics-stats">
   <Metric icon={<Users size={19}/>} label="Students completing assigned lessons" value={`${completedStudents} / ${assignedStudents}`} detail="All assigned lessons marked complete"/>
   <Metric icon={<Clock3 size={19}/>} label="Students with incomplete lessons" value={incompleteStudents} detail={`${incompleteLessons} assigned lessons remain incomplete`}/>
   <Metric icon={<Target size={19}/>} label="Average accuracy by student" value={avgStudentAccuracy===null?"—":`${Math.round(avgStudentAccuracy)}%`} detail={`${studentsWithAttempts} students with attempts`}/>
   <Metric icon={<Activity size={19}/>} label="Average accuracy by lesson" value={averageLessonAccuracy===null?"—":`${Math.round(averageLessonAccuracy)}%`} detail={`${lessonsWithAttempts} lessons with attempts`}/>
   <Metric icon={<BookOpen size={19}/>} label="Total question attempts" value={totalAttempts} detail="Attempts on currently assigned content"/>
   <Metric icon={<AlertCircle size={19}/>} label="Needs attention" value={attentionCount||"—"} detail={attentionCount?"Past-due assigned lessons":"No past-due assigned lessons"}/>
  </div>
  {missed.length>0&&<section className="analytics-missed"><div className="section-head"><div><span className="eyebrow">QUESTION REVIEW</span><h2>Most commonly missed</h2></div><span>Ranked by incorrect attempt rate</span></div><div className="missed-list">{missed.map(item=><div className="missed-row" key={item.question.id}><div><strong><MathText text={item.question.prompt}/></strong><small>{item.course} · {item.chapter} · {item.lesson}</small></div><span className="missed-rate">{Math.round(item.rate)}% incorrect<small>{item.wrong} of {item.total} attempts</small></span></div>)}</div></section>}
  <section className="analytics-students"><div className="section-head"><div><span className="eyebrow">STUDENT LIST</span><h2>Students</h2></div><span>{filtered.length} shown</span></div>
   <div className="analytics-filters"><label className="analytics-search"><Search size={18}/><input aria-label="Search students" placeholder="Search by name or email" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <select aria-label="Filter by year level" value={yearFilter} onChange={e=>setYearFilter(e.target.value)}><option value="all">All year levels</option>{yearOptions.map(year=><option key={year}>{year}</option>)}</select>
    <select aria-label="Filter by assigned course" value={courseFilter} onChange={e=>{setCourseFilter(e.target.value);setChapterFilter("all")}}><option value="all">All assigned courses</option>{courseOptions.map(course=><option value={course.id} key={course.id}>{course.title}</option>)}</select>
    <select aria-label="Filter by chapter or content" value={chapterFilter} onChange={e=>setChapterFilter(e.target.value)}><option value="all">All chapters</option>{chapterOptions.map(chapter=><option value={chapter.id} key={chapter.id}>{chapter.title}</option>)}</select>
    <select aria-label="Filter by progress status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All progress</option><option>Complete</option><option>Incomplete</option><option>Needs attention</option><option>Unassigned</option></select>
   </div>
   {filtered.length===0?<div className="empty">No students match these filters.</div>:<div className="analytics-table-wrap"><table className="analytics-table"><thead><tr><th>Student</th><th>Year</th><th>Assigned courses</th><th>Lessons</th><th>Accuracy</th><th>Attempts</th><th>Status</th><th></th></tr></thead><tbody>{filtered.map(row=><tr key={row.student.id}><td data-label="Student"><div className="analytics-student-cell"><StudentAvatar avatarKey={row.student.avatar_key} name={row.student.full_name||row.student.email} size="sm"/><span><strong>{row.student.full_name||row.student.email}</strong><small>{row.student.email}</small></span></div></td><td data-label="Year level">{row.student.year_level||"—"}</td><td data-label="Assigned courses">{row.assignedCourses.length?row.assignedCourses.map(c=><span className="assigned-chip" key={c.id}>{c.title}</span>):"No course"}</td><td data-label="Lessons"><div className="table-progress"><span>{row.completeCount} / {row.lessonRows.length}</span><Progress value={row.completion}/></div></td><td data-label="Accuracy">{row.accuracy===null?"—":`${Math.round(row.accuracy)}%`}</td><td data-label="Attempts">{row.attemptCount}</td><td data-label="Progress status"><span className={`status-pill ${row.status==="Complete"?"good":row.status==="Needs attention"?"attention":row.status==="Unassigned"?"neutral":"pending"}`}>{row.status}</span></td><td data-label="Profile"><button className="profile-link" onClick={()=>setSelectedId(row.student.id)}>View profile</button></td></tr>)}</tbody></table></div>}
  </section>
  <p className="analytics-note">Lesson accuracy includes lesson practice attempts and retries. Spaced reviews are shown separately in student profiles.</p>
 </>;
}
function LessonAnalytics({entry,client,studentId}:{entry:AnalyticsLessonRow;client:SupabaseClient|null;studentId:string}){
 const [open,setOpen]=useState(false);
 const {lesson,questions,answered,progress,accuracy,lessonAttempts}=entry;
 const coreDone=questions.slice(0,CORE_COUNT).filter(question=>answered.has(question.id)).length;
 const optionalDone=questions.slice(CORE_COUNT,CORE_COUNT+OPTIONAL_COUNT).filter(question=>answered.has(question.id)).length;
 const renderDetails=(detailQuestions:AnalyticsQuestion[],detailAttempts:ReviewAttempt[])=>{
 const attemptsByQuestion=groupRows(detailAttempts.filter(attempt=>!attempt.attempt_context||attempt.attempt_context==="lesson"),attempt=>attempt.question_id);
 return <div className="analytics-lesson-body">
   <div className="analytics-line"><span>Lesson status</span><strong>{progress?.completed_at?`Completed ${dateLabel(progress.completed_at)}`:"Not completed"}</strong></div>
   <div className="analytics-line"><span>Last activity</span><strong>{dateLabel(entry.lastActivity)}</strong></div>
   <div className="analytics-line"><span>Questions answered</span><strong>{entry.completedQuestions} / {questions.length}</strong></div>
   {detailQuestions.map((question,index)=>{
    const attempts=attemptsByQuestion.get(question.id)??[];
    let latest:ReviewAttempt|undefined;
    for(const attempt of attempts){
     if(!latest||String(attempt.attempted_at).localeCompare(String(latest.attempted_at))>0)latest=attempt;
    }
    return <div className="analytics-question" key={question.id}>
     <div className="analytics-question-head"><span>Q{index+1}</span><MathText text={question.prompt}/>
      <b className={latest?(latest.is_correct?"answer-correct":"answer-wrong"):"answer-unseen"}>{latest?(latest.is_correct?"Correct":"Incorrect"):"Not attempted"}</b>
     </div>
     <div className="analytics-question-facts">
      <span>Attempts: <strong>{attempts.length}</strong></span>
      <span>Most recent answer: <strong><MathText text={questionAnswer(question,latest)}/></strong></span>
      <span>Correct answer: <strong><MathText text={correctAnswer(question)}/></strong></span>
     </div>
    </div>;
   })}
  </div>;
 };
 return <details className="analytics-lesson" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>
   <span><strong>{lesson.title}</strong><small>{progress?.completed_at?"Completed":"Not completed"} · Core {coreDone} / {CORE_COUNT} · Optional {optionalDone} / {OPTIONAL_COUNT}</small></span>
   <span className="analytics-lesson-metrics"><b>{accuracy===null?"—":`${Math.round(accuracy)}%`}</b><small>{lessonAttempts.length} attempts</small></span>
   <ChevronDown size={17}/>
  </summary>
  {open&&(client?<AnalyticsDetails client={client} studentId={studentId} lessonIds={[lesson.id]}>{renderDetails}</AnalyticsDetails>:renderDetails(questions,lessonAttempts))}
 </details>;
}

function Metric({icon,label,value,detail}:{icon:ReactNode;label:string;value:string|number;detail:string}){return <div className="analytics-metric"><span className="metric-icon">{icon}</span><span className="metric-label">{label}</span><strong>{value}</strong><small>{detail}</small></div>}
