"use client";

import {useEffect,useMemo,useState} from "react";
import {BookOpen,ChevronRight} from "lucide-react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";
import {chapterImports,pilotImports} from "./content-sources";
import {appendPractice,hasCourseActivity,setupTextbookCourse,type PracticeImport} from "./content-import";
import {courseLessons,findTextbookCourse,originalTextbookCourseTitle,textbookCourseTitle,type Course} from "./courses";
import NewCourseButton from "./NewCourseButton";
import {textbookChapters,textbookCourseDescription} from "./textbook-outline";
import {groupRows,listRows} from "./workspace-data";

type Props={
 client:SupabaseClient|null;
 actorId:string;
 courses:Course[];
 catalogueVersion:number;
 onOpenCourse:(id:string)=>void;
 onCreateCourse:(values:{title:string;description:string})=>Promise<void>;
 onCourseRemoved:()=>void;
 onRefresh:()=>Promise<void>;
 onMessage:(message:string)=>void;
};

// Content can be left and reopened while a tutor-initiated operation finishes.
const activeMaintenance=new Set<string>();

export default function ContentWorkspace({client,actorId,courses,catalogueVersion,onOpenCourse,onCreateCourse,onCourseRemoved,onRefresh,onMessage}:Props){
 const [importing,setImporting]=useState("");
 const [confirmRemoval,setConfirmRemoval]=useState(false);
 const [promptRevision,setPromptRevision]=useState(0);
 const [savedPrompts,setSavedPrompts]=useState<{scope:string;prompts:Map<string,Set<string>>;error?:string}>();
 const textbookCourse=useMemo(()=>findTextbookCourse(courses),[courses]);
 const olderCourse=courses.find(course=>course.title==="Year 9 maths");
 const pilotOptions=useMemo(()=>pilotImports(textbookCourse),[textbookCourse]);
 const chapterOptions=useMemo(()=>chapterImports(courses,textbookCourse),[courses,textbookCourse]);
 const pilotIds=pilotOptions.map(option=>option.lesson.id);
 const promptScope=JSON.stringify([actorId,catalogueVersion,promptRevision,pilotIds]);
 const pilotInventory=savedPrompts?.scope===promptScope?savedPrompts:undefined;
 const textbookReady=!!textbookCourse&&textbookCourse.modules.length===textbookChapters.length&&
  textbookChapters.every(chapter=>textbookCourse.modules.some(module=>module.title===chapter.title&&module.lessons.length>=chapter.sections.length+1));

 useEffect(()=>{
  if(!client||!pilotIds.length)return;
  let active=true;
  void listRows<{lesson_id:string;prompt:string}>((from,to)=>client.from("questions").select("lesson_id,prompt").in("lesson_id",pilotIds)
   .order("lesson_id").order("id").range(from,to)).then(rows=>{
   if(!active)return;
   const perLesson=groupRows(rows,row=>row.lesson_id);
   setSavedPrompts({scope:promptScope,prompts:new Map([...perLesson].map(([id,values])=>[id,new Set(values.map(row=>row.prompt))]))});
  }).catch((error:Error)=>{
   if(active)setSavedPrompts({scope:promptScope,prompts:new Map(),error:error.message});
  });
  return()=>{active=false};
 },[client,promptScope]);

 async function run(label:string,action:(db:SupabaseClient)=>Promise<string>){
  if(!client)return;
  if(activeMaintenance.has(actorId)){onMessage("A Content change is already in progress.");return}
  activeMaintenance.add(actorId);
  setImporting(label);
  onMessage("");
  try{
   const notice=await action(client);
   await onRefresh();
   onMessage(notice);
  }catch(error){
   await onRefresh();
   onMessage(`Could not finish. ${error instanceof Error?error.message:"Please try again."}`);
  }finally{
   activeMaintenance.delete(actorId);
   setImporting("");
  }
 }

 function importPractice(option:PracticeImport){
  return run(`Adding ${option.code} practice…`,async db=>{
   const {count,warnings}=await appendPractice(db,option);
   return `${option.code} practice ready. ${count} questions added. Existing questions and progress were kept.${warnings.length?" Diagram upload needs attention. "+warnings.join(" "):""}`;
  });
 }

 async function removeOlderCourse(){
  if(!olderCourse||!textbookCourse)return;
  setConfirmRemoval(false);
  await run("Checking the older course…",async db=>{
   if(await hasCourseActivity(db,olderCourse.id))return "The older course has student enrolments, progress or attempts. Review these before removing it.";
   const {error}=await db.from("courses").delete().eq("id",olderCourse.id);
   if(error)throw new Error(error.message);
   onCourseRemoved();
   return "Older Year 9 maths course removed.";
  });
 }

 const visiblePilots=pilotOptions.filter(option=>{
  if(client&&!pilotInventory)return false;
  if(pilotInventory?.error)return false;
  const prompts=pilotInventory?.prompts.get(option.lesson.id)??new Set(option.lesson.questions.map(question=>question.prompt));
  return option.questions.some(question=>!prompts.has(question.prompt));
 });
 const visibleChapters=chapterOptions.filter(({lesson,limit})=>(lesson.questionCount??lesson.questions.length)<(limit??0));

 return <>
  <div className="heading">
   <span className="eyebrow">COURSE CONTENT</span>
   <h1>Content</h1>
   <p>Open a course to edit lessons and questions.</p>
  </div>
  <div className="textbook-setup">
   <div>
    <span className="eyebrow">YEAR 9 MATHEMATICS</span>
    <h2>Year 9 maths pathway</h2>
    <p>Build maths skills across 10 chapters and 98 sections. Each chapter has an overview lesson. Add videos and further practice as you teach.</p>
    {importing&&<p role="status" className="import-status">{importing}</p>}
   </div>
   {textbookReady&&textbookCourse?<Button variant="outline" onClick={()=>onOpenCourse(textbookCourse.id)}>Open Year 9 course</Button>:
   <Button disabled={!!importing||!client} onClick={()=>void run("Preparing textbook course…",async db=>{
    await setupTextbookCourse(db,setImporting);
    return "Year 9 course ready. Open it from Content to add chapter and section videos.";
   })}>{importing?"Setting up…":textbookCourse?"Finish course setup":"Create Year 9 course"}</Button>}
  </div>

  {textbookCourse?.title===originalTextbookCourseTitle&&<div className="course-maintenance">
   <p>Update the chapter-based course title and description to focus on Year 9 maths skills.</p>
   <Button variant="outline" disabled={!!importing||!client} onClick={()=>void run("Renaming the course…",async db=>{
    const {error}=await db.from("courses").update({title:textbookCourseTitle,description:textbookCourseDescription}).eq("id",textbookCourse.id);
    if(error)throw new Error(error.message);
    return "Year 9 course renamed. Your chapters and lessons are unchanged.";
   })}>Rename to {textbookCourseTitle}</Button>
  </div>}
  {textbookCourse&&olderCourse&&<div className="course-maintenance">
   <p>The older “Year 9 maths” course is separate from the chapter-based course. Removing it will permanently remove its modules and lessons.</p>
   <Button variant="outline" disabled={!!importing||!client} onClick={()=>setConfirmRemoval(true)}>Remove older course</Button>
  </div>}
  {pilotInventory?.error&&<div className="course-maintenance">
   <p role="alert">Could not check the Chapter 1 practice inventory.</p>
   <Button variant="outline" onClick={()=>setPromptRevision(value=>value+1)}>Try again</Button>
  </div>}
  {[...visiblePilots,...visibleChapters].map(option=><div className="course-maintenance" key={option.lesson.id}>
   <p>{option.code} {option.description}</p>
   <Button variant="outline" disabled={!!importing||!client} onClick={()=>void importPractice(option)}>Add {option.code} practice</Button>
  </div>)}

  <NewCourseButton onCreate={onCreateCourse}/>
  <div className="content-list spaced">
   {courses.map(course=><button key={course.id} onClick={()=>onOpenCourse(course.id)}>
    <BookOpen size={20}/>
    <strong>{course.title}</strong>
    <span>{course.modules.length} modules · {courseLessons(course).length} lessons</span>
    <ChevronRight size={17}/>
   </button>)}
  </div>

  {confirmRemoval&&<div className="course-removal-confirm" role="alertdialog" aria-modal="true" aria-labelledby="remove-course-title">
   <div>
    <h2 id="remove-course-title">Remove the older course?</h2>
    <p>This permanently deletes “Year 9 maths” and its lessons. The chapter-based “{textbookCourse?.title??textbookCourseTitle}” course stays available.</p>
    <div className="buttons">
     <Button variant="outline" onClick={()=>setConfirmRemoval(false)}>Cancel</Button>
     <Button onClick={()=>void removeOlderCourse()}>Delete older course</Button>
    </div>
   </div>
  </div>}
 </>;
}
