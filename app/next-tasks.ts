import type {SupabaseClient} from "@supabase/supabase-js";

// Tasks reference the existing lesson catalogue. Completion is never stored twice.
export type TaskLesson={id:string;title:string;position:number;questionCount?:number;questions:{id:string}[]};
export type TaskCourse={id:string;title:string;modules:{id:string;title:string;position:number;lessons:TaskLesson[]}[]};
export type LessonTask={course:TaskCourse;chapter:TaskCourse["modules"][number];lesson:TaskLesson};
export type QuestionScope="lesson"|"core"|"all";
export type TaskAttempt={student_id:string;question_id:string;attempt_context?:string|null};
type HomeworkDeadline={due_date?:string|null;due_next_class?:boolean};
export type ExtraTask={id:string;student_id:string;lesson_id:string;assigned_by:string|null;assigned_at:string;sort_order:number;removed_at:string|null;removed_by:string|null;manually_cleared?:boolean;question_scope?:QuestionScope}&HomeworkDeadline;
export type TaskSelection={id:string;lesson_id:string;sort_order:number;question_scope?:QuestionScope}&HomeworkDeadline;

export function practiceTasks(courses:TaskCourse[]):LessonTask[]{
 return courses.flatMap(course=>[...course.modules].sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id)).flatMap(chapter=>[...chapter.lessons].sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id)).filter(lesson=>(lesson.questionCount??lesson.questions.length)>0).map(lesson=>({course,chapter,lesson}))));
}
export function availableHomeworkTopics(courses:TaskCourse[],completed:string[],assigned:ReadonlySet<string>,answered:ReadonlySet<string>):LessonTask[]{
 const done=new Set(completed);
 return practiceTasks(courses).filter(({lesson})=>!done.has(lesson.id)&&!assigned.has(lesson.id)&&!questionRequirement(lesson,"all",answered).completed);
}
export function automaticNextTask(courses:TaskCourse[],completed:string[],lastLessonId?:string|null):LessonTask|undefined{
 const tasks=practiceTasks(courses),done=new Set(completed),preferred=courses.find(course=>course.modules.some(chapter=>chapter.lessons.some(lesson=>lesson.id===lastLessonId)))?.id;
 // Resume the last-used course, taking its first unfinished practice lesson in order.
 return tasks.find(t=>t.course.id===preferred&&!done.has(t.lesson.id))||tasks.find(t=>!done.has(t.lesson.id));
}
export function requiredTaskQuestions<T extends {id:string}>(lesson:{questions:T[]},scope:QuestionScope){
 return scope==="all"?lesson.questions:lesson.questions.slice(0,8);
}
export function answeredLessonQuestions(studentId:string,attempts:TaskAttempt[]){
 const answered=new Set<string>();
 for(const attempt of attempts){
  if(attempt.student_id===studentId&&(attempt.attempt_context??"lesson")==="lesson")answered.add(attempt.question_id);
 }
 return answered;
}
export function questionRequirement(lesson:TaskLesson,scope:QuestionScope,answered:ReadonlySet<string>){
 const required=requiredTaskQuestions(lesson,scope);
 const total=lesson.questionCount??lesson.questions.length;
 const requiredCount=scope==="all"?total:Math.min(8,total);
 const answeredCount=required.filter(question=>answered.has(question.id)).length;
 return {requiredCount,answeredCount,completed:requiredCount>0&&answeredCount===requiredCount};
}
export function requirementLabel(scope?:QuestionScope){
 return scope==="all"?"All core + optional questions":scope==="core"?"All core questions":"Complete the lesson";
}
export function taskDeadline(date:string|null|undefined,timezone="Australia/Sydney",now=new Date()){
 if(!date)return "No deadline";
 const inZone=(zone:string)=>{
  const parts=new Intl.DateTimeFormat("en-AU",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  return ["year","month","day"].map(type=>parts.find(part=>part.type===type)!.value).join("-");
 };
 let today:string;
 try{today=inZone(timezone)}catch{today=inZone("Australia/Sydney")}
 const formatted=new Intl.DateTimeFormat("en-AU",{timeZone:"UTC",day:"numeric",month:"short",year:"numeric"}).format(new Date(date+"T12:00:00Z"));
 return date<today?"Overdue · "+formatted:date===today?"Due today · "+formatted:"Due "+formatted;
}
export function assignmentDeadline(deadline:HomeworkDeadline,timezone?:string){
 return deadline.due_next_class?"Due next class":taskDeadline(deadline.due_date,timezone);
}
export function extraTaskItems(rows:ExtraTask[],studentId:string,courses:TaskCourse[],completed:string[],automaticId?:string,answered:ReadonlySet<string>=new Set(),includeRemoved=false){
 if(!rows.length)return [];
 const catalogue=new Map(practiceTasks(courses).map(task=>[task.lesson.id,task])),done=new Set(completed),seen=new Set<string>();
 return [...rows].sort((a,b)=>a.assigned_at.localeCompare(b.assigned_at)||a.sort_order-b.sort_order||a.id.localeCompare(b.id)).flatMap(row=>{
  const task=catalogue.get(row.lesson_id);
  if(row.student_id!==studentId||!task||(row.removed_at?!includeRemoved:seen.has(row.lesson_id)))return [];
  if(!row.removed_at)seen.add(row.lesson_id);
  const progress=questionRequirement(task.lesson,row.question_scope??"lesson",answered);
  return [{row,task,...progress,completed:!row.question_scope||row.question_scope==="lesson"?done.has(row.lesson_id):progress.completed,isAutomatic:row.lesson_id===automaticId}];
 });
}
export function taskSaveError(error:{code?:string;message?:string}|null):string{
 return error?.code&&["PGRST202","PGRST205","42P01","42883"].includes(error.code)?"Tutor-added tasks need their one-time database setup. Run 20261012_next_tasks.sql in Supabase SQL Editor.":error?.message||"Tasks could not be saved. Please retry.";
}
export async function fetchExtraTasks(client:SupabaseClient,studentId:string,activeOnly=false){
 const rows:ExtraTask[]=[];
 for(let offset=0;;offset+=500){let request=client.from("student_lesson_tasks").select("*").eq("student_id",studentId);if(activeOnly)request=request.is("removed_at",null);const {data,error}=await request.order("assigned_at").order("sort_order").order("id").range(offset,offset+499);if(error)throw new Error(taskSaveError(error));rows.push(...(data||[]));if((data||[]).length<500)return rows;}
}
export async function addExtraTasks(client:SupabaseClient,tutorId:string,studentId:string,items:TaskSelection[]){
 const {data,error}=await client.rpc("assign_student_lesson_tasks",{p_tutor_id:tutorId,p_student_id:studentId,p_items:items});
 if(error||!Array.isArray(data))throw new Error(taskSaveError(error));
 const saved=data as ExtraTask[];
 if(items.some(item=>(item.question_scope||item.due_date||item.due_next_class)&&!saved.some(row=>row.student_id===studentId&&row.lesson_id===item.lesson_id&&
  (!item.question_scope||row.question_scope===item.question_scope)&&(row.due_date??null)===(item.due_date??null)&&(row.due_next_class??false)===(item.due_next_class??false)))){
  throw new Error("The assignment requirements were not confirmed. Reload tasks and try again.");
 }
 return saved;
}
export async function removeExtraTask(client:SupabaseClient,tutorId:string,id:string,manuallyClear=false){
 const {data,error}=await client.rpc(manuallyClear?"clear_student_lesson_task":"remove_student_lesson_task",{p_tutor_id:tutorId,p_id:id});
 if(error||!data)throw new Error(taskSaveError(error));return data as ExtraTask;
}
export type HomeworkEdit="restore"|"add_optional";
export async function updateHomeworkDeadline(client:SupabaseClient,studentId:string,assignmentId:string,date:string|null,nextClass:boolean){
 const {data,error}=await client.rpc("update_homework_deadline",{
  p_student_id:studentId,p_assignment_id:assignmentId,p_due_date:date,p_due_next_class:nextClass,
 });
 if(error)throw new Error(taskSaveError(error));
 if(!Array.isArray(data)||!data.some(row=>row.id===assignmentId)||data.some(row=>
  row.student_id!==studentId||(row.due_date??null)!==date||row.due_next_class!==nextClass
 ))throw new Error("The deadline change could not be confirmed. Reload homework and try again.");
 return data as ExtraTask[];
}
export async function editHomeworkAssignment(client:SupabaseClient,tutorId:string,id:string,action:HomeworkEdit){
 const {data,error}=await client.rpc("edit_homework_assignment",{p_tutor_id:tutorId,p_id:id,p_action:action});
 if(error||!data)throw new Error(taskSaveError(error));
 return data as ExtraTask;
}
export function mergeExtraTasks(rows:ExtraTask[],saved:ExtraTask[]){const byId=new Map(rows.map(row=>[row.id,row]));for(const row of saved)byId.set(row.id,row);return [...byId.values()];}
