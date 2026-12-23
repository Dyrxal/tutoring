import type {SupabaseClient} from "@supabase/supabase-js";
import type {ReviewAttempt} from "./mistake-review";
import type {ExtraTask,TaskAttempt} from "./next-tasks";

export type QuestionIndexRow={id:string;lesson_id:string;position:number};
export type ProgressRow={student_id:string;lesson_id:string;completed_at:string|null;last_accessed_at:string|null};

export function groupRows<T>(rows:T[],key:(row:T)=>string){
 const groups=new Map<string,T[]>();
 for(const row of rows){
  const id=key(row);
  const group=groups.get(id);
  if(group)group.push(row);
  else groups.set(id,[row]);
 }
 return groups;
}

type RangeQuery=(from:number,to:number)=>PromiseLike<{data:unknown[]|null;error:{message:string}|null}>;
export async function listRows<T>(query:RangeQuery){
 const rows:T[]=[];
 for(let from=0;;from+=500){
  const {data,error}=await query(from,from+499);
  if(error)throw new Error(error.message);
  rows.push(...((data??[]) as T[]));
  if(!data||data.length<500)return rows;
 }
}

export async function tutorOverview(client:SupabaseClient){
 const options={count:"exact",head:true} as const;
 const counts=await Promise.all([
  client.from("courses").select("id",options),
  client.from("profiles").select("id,enrolments!inner()",options),
  client.from("lessons").select("id",options),
 ]);
 const error=counts.find(row=>row.error)?.error;
 if(error||counts.some(row=>row.count===null))throw new Error(error?.message||"The totals could not be loaded.");
 const [courses,students,lessons]=counts.map(row=>row.count??0);
 return {courses,students,lessons};
}

export async function questionIndex(client:SupabaseClient,lessonIds?:string[]){
 return idsInBatches(lessonIds,ids=>{
  const query=client.from("questions").select("id,lesson_id,position");
  return listRows<QuestionIndexRow>((from,to)=>(ids?query.in("lesson_id",ids):query).order("position").order("id").range(from,to));
 });
}

export type DashboardQuestion = QuestionIndexRow & {answered:boolean};
export function dashboardQuestions(client:SupabaseClient,lessonIds:string[],studentId:string){
 return idsInBatches(lessonIds,async ids=>{
  // Empty embeds keep unanswered questions in the result. One matching lesson attempt is enough.
  const query=client.from("questions").select("id,lesson_id,position,lesson_answers:practice_attempts(id)")
   .in("lesson_id",ids!).eq("lesson_answers.student_id",studentId)
   .or("attempt_context.eq.lesson,attempt_context.is.null",{referencedTable:"lesson_answers"})
   .limit(1,{referencedTable:"lesson_answers"}).order("position").order("id");
  const rows=await listRows<QuestionIndexRow&{lesson_answers:{id:string}[]}>((from,to)=>query.range(from,to));
  return rows.map(({lesson_answers,...question}):DashboardQuestion=>({...question,answered:lesson_answers.length>0}));
 });
}

// Keep the ID lists below PostgREST's URL limit and preserve each lesson's question order.
export async function idsInBatches<T>(ids:string[]|undefined,fetch:(ids?:string[])=>Promise<T[]>){
 if(ids===undefined)return fetch();
 const unique=[...new Set(ids)],rows:T[]=[];
 for(let start=0;start<unique.length;start+=75)rows.push(...await fetch(unique.slice(start,start+75)));
 return rows;
}

export function focusedAttempts(client:SupabaseClient,lessonIds:string[],studentId?:string){
 return idsInBatches(lessonIds,ids=>{
  const query=client.from("practice_attempts").select("student_id,question_id,attempt_context,questions!inner()").in("questions.lesson_id",ids!);
  return listRows<TaskAttempt>((from,to)=>(studentId?query.eq("student_id",studentId):query)
   .or("attempt_context.eq.lesson,attempt_context.is.null").order("id").range(from,to));
 });
}

const answerFields="id,student_id,question_id,attempt_context,attempted_at,selected_index,response_text,is_correct";
export function lessonPracticeAttempts(client:SupabaseClient,lessonId:string,studentId:string){
 const query=client.from("practice_attempts").select(`${answerFields},questions!inner()`)
  .eq("student_id",studentId).eq("questions.lesson_id",lessonId);
 return listRows<ReviewAttempt>((from,to)=>query.or("attempt_context.eq.lesson,attempt_context.is.null")
  .order("attempted_at").order("id").range(from,to));
}

export function selectedPracticeAttempts(client:SupabaseClient,ids:string[],studentId:string){
 return idsInBatches(ids,questionIds=>{
  const query=client.from("practice_attempts").select(answerFields).eq("student_id",studentId).in("question_id",questionIds!);
  return listRows<ReviewAttempt>((from,to)=>query.or("attempt_context.eq.lesson,attempt_context.is.null").order("attempted_at").order("id").range(from,to));
 });
}

export function activeTutorTasks(client:SupabaseClient){
 return listRows<ExtraTask>((from,to)=>client.from("student_lesson_tasks").select("*").is("removed_at",null)
  .order("assigned_at").order("sort_order").order("id").range(from,to));
}

export function tutorStudentRoster(client:SupabaseClient){
 return listRows<{student_id:string;tutor_id:string}>((from,to)=>client.from("tutor_students").select("student_id,tutor_id")
  .order("student_id").order("tutor_id").range(from,to));
}

export async function setMyStudent(client:SupabaseClient,tutorId:string,studentId:string,add:boolean){
 const list=client.from("tutor_students");
 const {error}=await (add
  ?list.upsert({tutor_id:tutorId,student_id:studentId},{onConflict:"tutor_id,student_id",ignoreDuplicates:true})
  :list.delete().eq("tutor_id",tutorId).eq("student_id",studentId));
 if(error)throw new Error(error.message);
}

export function lessonProgress(client:SupabaseClient,studentId?:string,lessonIds?:string[]){
 return idsInBatches(lessonIds,ids=>{
  let query=client.from("lesson_progress").select("student_id,lesson_id,completed_at,last_accessed_at");
  if(studentId)query=query.eq("student_id",studentId);
  if(ids)query=query.in("lesson_id",ids);
  return listRows<ProgressRow>((from,to)=>query.order("lesson_id").order("student_id").range(from,to));
 });
}

export function questionsById(client:SupabaseClient,ids:string[]){
 return idsInBatches(ids,questionIds=>listRows<{id:string;prompt:string;options:unknown}>((from,to)=>
  client.from("questions").select("id,prompt,options").in("id",questionIds!).order("id").range(from,to)));
}
