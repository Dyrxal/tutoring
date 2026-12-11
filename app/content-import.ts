import type {SupabaseClient} from "@supabase/supabase-js";
import {originalTextbookCourseTitle,textbookCourseTitle,type Lesson,type Question} from "./courses";
import {starterSections,textbookChapters,textbookCourseDescription} from "./textbook-outline";
import {idsInBatches,listRows} from "./workspace-data";

export type PracticeQuestion=Pick<Question,"prompt"|"options"|"correct_index"|"explanation">&{
 seed_id?:string;
 diagram?:{asset:string;alt:string};
};
export type PracticeImport={
 code:string;
 description:string;
 lesson:Lesson;
 questions:PracticeQuestion[];
 limit?:number;
 starterCount?:number;
};
type SavedQuestion={id:string;prompt:string;position:number};

export function missingPractice(saved:SavedQuestion[],source:PracticeImport){
 const ids=new Set(saved.map(row=>row.id)),prompts=new Set(saved.map(row=>row.prompt));
 const maximum=source.limit===undefined?Infinity:Math.max(0,source.limit-saved.length);
 const bank=source.starterCount&&saved.length>=source.starterCount?source.questions.slice(source.starterCount):source.questions;
 return bank.filter(question=>!prompts.has(question.prompt)&&(!question.seed_id||!ids.has(question.seed_id))).slice(0,maximum);
}

export async function appendPractice(client:SupabaseClient,source:PracticeImport){
 const lessonId=source.lesson.id;
 const saved=await listRows<SavedQuestion>((from,to)=>client.from("questions").select("id,prompt,position").eq("lesson_id",lessonId)
  .order("position").order("id").range(from,to));
 const missing=missingPractice(saved,source);
 const warnings:string[]=[];
 if(!missing.length)return {count:0,warnings};

 const start=saved.reduce((position,row)=>Math.max(position,row.position),-1)+1;
 const {error}=await client.from("questions").insert(missing.map(({seed_id,diagram,...values},index)=>({
  ...values,...(seed_id?{id:seed_id}:{}),lesson_id:lessonId,position:start+index
 })));
 if(error)throw new Error(error.message);

 for(const question of missing){
  if(!question.diagram||!question.seed_id)continue;
  const response=await fetch(question.diagram.asset);
  if(!response.ok){warnings.push("A diagram could not be opened.");continue}
  const path=`${question.seed_id}/chapter3-v1.png`;
  const uploaded=await client.storage.from("question-images").upload(path,await response.blob(),{contentType:"image/png",upsert:false});
  if(uploaded.error){warnings.push(uploaded.error.message);continue}
  const linked=await client.from("questions").update({image_path:path,image_alt:question.diagram.alt})
   .eq("id",question.seed_id).eq("prompt",question.prompt).is("image_path",null);
  if(linked.error)warnings.push(linked.error.message);
 }
 return {count:missing.length,warnings};
}

export async function setupTextbookCourse(client:SupabaseClient,showProgress:(message:string)=>void){
 const existing=await client.from("courses").select("id").in("title",[textbookCourseTitle,originalTextbookCourseTitle]).limit(1).maybeSingle();
 if(existing.error)throw new Error(existing.error.message);
 let courseId=existing.data?.id;
 if(!courseId){
  const {data,error}=await client.from("courses").insert({title:textbookCourseTitle,description:textbookCourseDescription}).select("id").single();
  if(error||!data)throw new Error(error?.message??"Could not create the course.");
  courseId=data.id;
 }

 for(const [index,chapter] of textbookChapters.entries()){
  const chapterNumber=index+1;
  showProgress(`Setting up chapter ${chapterNumber} of ${textbookChapters.length}…`);
  const currentModule=await client.from("modules").select("id").eq("course_id",courseId).eq("title",chapter.title).limit(1).maybeSingle();
  if(currentModule.error)throw new Error(currentModule.error.message);
  let moduleId=currentModule.data?.id;
  if(!moduleId){
   const {data,error}=await client.from("modules").insert({course_id:courseId,title:chapter.title,position:index}).select("id").single();
   if(error||!data)throw new Error(error?.message??`Could not add ${chapter.title}.`);
   moduleId=data.id;
  }

  const existingLessons=await client.from("lessons").select("id,title").eq("module_id",moduleId);
  if(existingLessons.error)throw new Error(existingLessons.error.message);
  const lessonIds=new Map<string,string>((existingLessons.data??[]).map(lesson=>[lesson.title,lesson.id]));
  const wanted=[
   {title:`Chapter ${chapterNumber} overview`,objective:`See how the ideas in Chapter ${chapterNumber} fit together before starting the sections.`,position:0},
   ...chapter.sections.map((section,i)=>({title:section.title,objective:`Learn and practise ${section.name.toLowerCase()}.`,position:i+1}))
  ];
  const missing=wanted.filter(lesson=>!lessonIds.has(lesson.title)).map(lesson=>{
   const sample=starterSections[lesson.title.split(" ")[0]];
   return {module_id:moduleId,...lesson,notes:sample?.notes??"",worked_example:sample?.worked_example??""};
  });
  if(missing.length){
   const {data,error}=await client.from("lessons").insert(missing).select("id,title");
   if(error)throw new Error(error.message);
   for(const lesson of data??[])lessonIds.set(lesson.title,lesson.id);
  }

  for(const section of chapter.sections){
   const sample=starterSections[section.title.split(" ")[0]],lessonId=lessonIds.get(section.title);
   if(!sample||!lessonId)continue;
   const current=await client.from("questions").select("id").eq("lesson_id",lessonId).limit(1);
   if(current.error)throw new Error(current.error.message);
   if(current.data?.length)continue;
   const {error}=await client.from("questions").insert(sample.questions.map((question,position)=>({...question,lesson_id:lessonId,position})));
   if(error)throw new Error(error.message);
  }
 }
}

export async function hasCourseActivity(client:SupabaseClient,courseId:string){
 const enrolment=await client.from("enrolments").select("course_id").eq("course_id",courseId).limit(1);
 if(enrolment.error)throw new Error(enrolment.error.message);
 if(enrolment.data?.length)return true;

 const lessons=await listRows<{id:string}>((from,to)=>client.from("lessons").select("id,modules!inner()")
  .eq("modules.course_id",courseId).order("id").range(from,to));
 const guardedLessons=lessons.map(lesson=>lesson.id);
 const activity=await idsInBatches(guardedLessons,async ids=>{
  const [progress,attempts]=await Promise.all([
   client.from("lesson_progress").select("lesson_id").in("lesson_id",ids!).limit(1),
   client.from("practice_attempts").select("id,questions!inner()").in("questions.lesson_id",ids!).limit(1)
  ]);
  if(progress.error||attempts.error)throw new Error((progress.error??attempts.error)?.message);
  return [...(progress.data??[]),...(attempts.data??[])];
 });
 return activity.length>0;
}
