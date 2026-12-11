import {isLessonAttempt,localReviewDate} from "./mistake-review";
import {practiceTasks,requiredTaskQuestions,type ExtraTask,type TaskAttempt,type TaskCourse} from "./next-tasks";
import {shiftActivityDate,type ActivityProgress} from "./practice-activity";

export const practicePointValue=5;
export const homeworkPointValue=25;
export const weeklyPointGoal=50;
export const leaderboardTimezone="Australia/Sydney";

type SavedAttempt=TaskAttempt&{attempted_at:string};
export type LeaderboardEvent={id:string;kind:"reset"|"bonus"|"announcement";student_id:string|null;points:number|null;message:string;created_at:string};

export function weeklyLeaderboardPoints({studentId,courses,attempts,progress,assignments,events=[],now=new Date()}:{
 studentId:string;
 courses:TaskCourse[];
 attempts:SavedAttempt[];
 progress:ActivityProgress[];
 assignments:ExtraTask[];
 events?:LeaderboardEvent[];
 now?:Date;
}){
 const today=localReviewDate(leaderboardTimezone,now);
 const daysSinceMonday=(new Date(`${today}T12:00:00Z`).getUTCDay()+6)%7;
 const weekStart=shiftActivityDate(today,-daysSinceMonday);
 const weekEnd=shiftActivityDate(weekStart,6);
 const nowTime=now.getTime();
 const earliestCheck=Date.parse(`${shiftActivityDate(weekStart,-1)}T00:00:00Z`);
 const resetAt=events.reduce((latest,event)=>event.kind==="reset"?Math.max(latest,Date.parse(event.created_at)):latest,-Infinity);
 const inWeek=(time:number)=>time>=earliestCheck&&time>=resetAt&&
  time<=nowTime&&localReviewDate(leaderboardTimezone,new Date(time))>=weekStart;

 const lessons=new Map(practiceTasks(courses).map(({lesson})=>[lesson.id,lesson]));
 const questionIds=new Set([...lessons.values()].flatMap(lesson=>lesson.questions.map(question=>question.id)));
 const firstAnswers=new Map<string,number>();
 for(const attempt of attempts){
  if(attempt.student_id!==studentId||!isLessonAttempt(attempt)||!questionIds.has(attempt.question_id))continue;
  const time=Date.parse(attempt.attempted_at);
  if(Number.isFinite(time)&&time<=nowTime&&time<(firstAnswers.get(attempt.question_id)??Infinity))firstAnswers.set(attempt.question_id,time);
 }
 const completedLessons=new Map(progress.filter(row=>row.student_id===studentId&&row.completed_at)
  .map(row=>[row.lesson_id,Date.parse(row.completed_at!)]));
 const completedHomework=new Map<string,number>();
 for(const row of assignments){
  const lesson=lessons.get(row.lesson_id);
  if(row.student_id!==studentId||!lesson)continue;
  const scope=row.question_scope??"lesson";
  const completedAt=scope==="lesson"?completedLessons.get(lesson.id):
   Math.max(...requiredTaskQuestions(lesson,scope).map(question=>firstAnswers.get(question.id)??Infinity));
  const assignedAt=Date.parse(row.assigned_at);
  // Only reward work completed while the assignment was active, once per lesson.
  if(completedAt===undefined||!Number.isFinite(completedAt)||!Number.isFinite(assignedAt)||completedAt<assignedAt||
   (row.removed_at&&completedAt>Date.parse(row.removed_at)))continue;
  if(completedAt<(completedHomework.get(lesson.id)??Infinity))completedHomework.set(lesson.id,completedAt);
 }
 const practiceCount=[...firstAnswers.values()].filter(inWeek).length;
 const homeworkCount=[...completedHomework.values()].filter(inWeek).length;
 const bonuses=events.filter(event=>event.kind==="bonus"&&event.student_id===studentId&&inWeek(Date.parse(event.created_at)));
 const bonusTotal=bonuses.reduce((sum,event)=>sum+(event.points??0),0);
 return {weekStart,weekEnd,practiceCount,homeworkCount,bonuses,bonusTotal,resetThisWeek:inWeek(resetAt),total:practiceCount*practicePointValue+homeworkCount*homeworkPointValue+bonusTotal};
}
