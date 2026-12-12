import {requiredTaskQuestions,type extraTaskItems,type ExtraTask} from "./next-tasks";
import type {ReviewAttempt} from "./mistake-review";

export type HomeworkReviewItem=ReturnType<typeof extraTaskItems>[number];

export function homeworkReview(items:HomeworkReviewItem[],assignments:ExtraTask[],attempts:ReviewAttempt[],studentId:string){
 const attemptsByQuestion=new Map<string,ReviewAttempt[]>();
 for(const attempt of [...attempts].sort((a,b)=>Date.parse(a.attempted_at)-Date.parse(b.attempted_at)||a.id.localeCompare(b.id))){
  if(attempt.student_id!==studentId||(attempt.attempt_context??"lesson")!=="lesson")continue;
  const previous=attemptsByQuestion.get(attempt.question_id);
  if(previous)previous.push(attempt);
  else attemptsByQuestion.set(attempt.question_id,[attempt]);
 }
 const totals={required:0,attempted:0,firstCorrect:0,corrected:0,revisit:0};
 const lessons=items.map(({row,task})=>{
  const start=Date.parse(row.assigned_at);
  const end=assignments.reduce((limit,other)=>{
   const next=Date.parse(other.assigned_at);
   return other.student_id===studentId&&other.lesson_id===row.lesson_id&&next>start?Math.min(limit,next):limit;
  },row.removed_at?Date.parse(row.removed_at):Infinity);
  const questions=requiredTaskQuestions(task.lesson,row.question_scope??"lesson").map((question,index)=>{
   const history=(attemptsByQuestion.get(question.id)??[]).filter(attempt=>{
    const time=Date.parse(attempt.attempted_at);
    return time>=start&&time<end;
   });
   totals.required++;
   if(history.length)totals.attempted++;
   const status=!history.length?"Not attempted in this assignment":history[0].is_correct?"Correct on first try":
    history.some(attempt=>attempt.is_correct)?"Correct after retries":"Needs revisit";
   if(status==="Correct on first try")totals.firstCorrect++;
   if(status==="Correct after retries")totals.corrected++;
   if(status==="Needs revisit")totals.revisit++;
   return {id:question.id,number:index+1,status,attempts:history};
  });
  return {row,task,questions};
 });
 return {...totals,lessons};
}
