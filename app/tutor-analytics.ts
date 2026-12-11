import {isLessonAttempt,type ReviewAttempt} from "./mistake-review";
import type {QuestionOptions} from "./question-types";
import {groupRows} from "./workspace-data";

export type AnalyticsQuestion={
 id:string;
 prompt:string;
 options:QuestionOptions;
 correct_index:number;
 position?:number;
 explanation?:string;
};
type AnalyticsLesson={
 id:string;
 title:string;
 position:number;
 questions:AnalyticsQuestion[];
 due_date?:string|null;
 expected_completion_date?:string|null;
};
type AnalyticsChapter={id:string;title:string;position:number;lessons:AnalyticsLesson[]};
type AnalyticsCourse={id:string;title:string;modules:AnalyticsChapter[]};
type AnalyticsStudent={
 id:string;
 full_name:string;
 email:string;
 role:string;
 year_level?:string|null;
 avatar_key?:string|null;
 review_timezone?:string|null;
};
type Enrolment={student_id:string;course_id:string};
type ProgressRecord={student_id:string;lesson_id:string;completed_at?:string|null;last_accessed_at?:string|null};

export type TutorAnalyticsData={
 students:AnalyticsStudent[];
 courses:AnalyticsCourse[];
 enrolments:Enrolment[];
 progressRecords:ProgressRecord[];
 attempts:ReviewAttempt[];
};

export function buildTutorAnalytics({students,courses,enrolments,progressRecords,attempts}:TutorAnalyticsData,now=Date.now()){
 const lessonByQuestion=new Map<string,string>();
 const lessonsByCourse=new Map(courses.map(course=>[course.id,course.modules.flatMap(chapter=>chapter.lessons.map(lesson=>{
  const questions=[...lesson.questions].sort((a,b)=>(a.position??0)-(b.position??0));
  const questionsById=new Map(questions.map(question=>[question.id,question]));
  for(const question of questions)lessonByQuestion.set(question.id,lesson.id);
  return {course,chapter,lesson,questions,questionsById};
 }))]));
 const enrolmentsByStudent=groupRows(enrolments,row=>row.student_id);
 const progressByStudent=groupRows(progressRecords,row=>row.student_id);
 const attemptsByStudent=groupRows(attempts.filter(isLessonAttempt),row=>row.student_id);

 return students.filter(student=>student.role==="student").map(student=>{
  const courseIds=new Set(enrolmentsByStudent.get(student.id)?.map(row=>row.course_id));
  const assignedCourses=courses.filter(course=>courseIds.has(course.id));
  const attemptsByLesson=groupRows(attemptsByStudent.get(student.id)??[],row=>lessonByQuestion.get(row.question_id)??"");
  const progressByLesson=new Map<string,ProgressRecord>();
  for(const row of progressByStudent.get(student.id)??[]){
   if(!progressByLesson.has(row.lesson_id))progressByLesson.set(row.lesson_id,row);
  }

  let completeCount=0,attemptCount=0,correctCount=0,deadlineMissed=false;
  const lessonRows=assignedCourses.flatMap(course=>(lessonsByCourse.get(course.id)??[]).map(entry=>{
   const {lesson}=entry;
   const lessonAttempts=attemptsByLesson.get(lesson.id)??[];
   const progress=progressByLesson.get(lesson.id);
   const answered=new Set<string>();
   let correct=0,lastActivity=progress?.last_accessed_at??"";
   if(progress?.completed_at&&progress.completed_at>lastActivity)lastActivity=progress.completed_at;
   for(const attempt of lessonAttempts){
    if(attempt.is_correct)correct++;
    if(attempt.attempted_at>lastActivity)lastActivity=attempt.attempted_at;
    answered.add(attempt.question_id);
   }
   const due=lesson.due_date||lesson.expected_completion_date;
   if(progress?.completed_at)completeCount++;
   else if(due&&Date.parse(due)<now)deadlineMissed=true;
   attemptCount+=lessonAttempts.length;
   correctCount+=correct;
   return {
    ...entry,lessonAttempts,progress,answered,correct,lastActivity:lastActivity||null,
    completedQuestions:answered.size,accuracy:lessonAttempts.length?100*correct/lessonAttempts.length:null
   };
  }));

  const completion=lessonRows.length?100*completeCount/lessonRows.length:0;
  const accuracy=attemptCount?100*correctCount/attemptCount:null;
  const status=deadlineMissed?"Needs attention":!lessonRows.length?"Unassigned":completeCount===lessonRows.length?"Complete":"Incomplete";
  return {student,assignedCourses,lessonRows,completeCount,completion,attemptCount,accuracy,status};
 });
}

export type AnalyticsStudentRow=ReturnType<typeof buildTutorAnalytics>[number];
export type AnalyticsLessonRow=AnalyticsStudentRow["lessonRows"][number];

export function summarizeTutorAnalytics(rows:AnalyticsStudentRow[]){
 const lessonRates=new Map<string,{correct:number;total:number}>();
 const missedQuestions=new Map<string,{question:AnalyticsQuestion;lesson:string;course:string;chapter:string;wrong:number;total:number}>();
 let totalAttempts=0,studentsWithAttempts=0,studentAccuracy=0;
 let assignedStudents=0,completedStudents=0,incompleteStudents=0,incompleteLessons=0;

 for(const row of rows){
  const remaining=row.lessonRows.length-row.completeCount;
  if(row.lessonRows.length){
   assignedStudents++;
   if(remaining)incompleteStudents++;
   else completedStudents++;
  }
  incompleteLessons+=remaining;
  if(row.accuracy!==null){studentAccuracy+=row.accuracy;studentsWithAttempts++}
  totalAttempts+=row.attemptCount;

  for(const entry of row.lessonRows){
   const {lesson,course,chapter,lessonAttempts,questionsById}=entry;
   if(!lessonAttempts.length)continue;
   const rate=lessonRates.get(lesson.id)??{correct:0,total:0};
   rate.correct+=entry.correct;
   rate.total+=lessonAttempts.length;
   lessonRates.set(lesson.id,rate);

   for(const attempt of lessonAttempts){
    const question=questionsById.get(attempt.question_id);
    if(!question)continue;
    const prior=missedQuestions.get(question.id)??{question,lesson:lesson.title,course:course.title,chapter:chapter.title,wrong:0,total:0};
    prior.total++;
    if(!attempt.is_correct)prior.wrong++;
    missedQuestions.set(question.id,prior);
   }
  }
 }

 const lessonsWithAttempts=lessonRates.size;
 const lessonAccuracy=[...lessonRates.values()].reduce((sum,row)=>sum+100*row.correct/row.total,0);
 const missed=[...missedQuestions.values()].map(item=>({...item,rate:100*item.wrong/item.total}))
  .sort((a,b)=>b.rate-a.rate||b.total-a.total).slice(0,5);
 return {
  totalAttempts,studentsWithAttempts,lessonsWithAttempts,assignedStudents,completedStudents,incompleteStudents,incompleteLessons,missed,
  avgStudentAccuracy:studentsWithAttempts?studentAccuracy/studentsWithAttempts:null,
  averageLessonAccuracy:lessonsWithAttempts?lessonAccuracy/lessonsWithAttempts:null,
 };
}
