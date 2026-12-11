import {useState} from "react";
import {plotTargets} from "./graph-plot";
import {isShortAnswer,type QuestionOptions} from "./question-types";

type Question={id:string;prompt:string;options:QuestionOptions;image_path?:string|null};
type DraftValue=string|string[][];
export type DraftScope={key:string;attempt:string|null;revision:string};
type Draft={attempt:string|null;revision:string;value:DraftValue};

function read(key:string):unknown{
 try{return JSON.parse(localStorage.getItem(key)||"null")}catch{return null}
}
function write(key:string,value:unknown){try{localStorage.setItem(key,JSON.stringify(value))}catch{/* Storage can be disabled. */}}

export const practiceResumeKey=(student:string,lesson:string)=>`notation:practice:${student}:${lesson}`;
export const practiceDraftKey=(lessonKey:string,question:string)=>`${lessonKey}:draft:${question}`;
export function savePracticeQuestion(lessonKey:string,question:string){write(lessonKey,question)}
export function clearPracticeDraft(key:string){try{localStorage.removeItem(key)}catch{/* Storage can be disabled. */}}

export function draftScope(lessonKey:string,question:Question,attempt:string|null):DraftScope{
 return {key:practiceDraftKey(lessonKey,question.id),attempt,revision:JSON.stringify([question.prompt,question.image_path??null,isShortAnswer(question.options)?question.options.plot??null:null])};
}
export const isTextDraft=(value:unknown):value is string=>typeof value==="string";
export function isGraphDraft(value:unknown,count:number):value is string[][]{
 return Array.isArray(value)&&value.length===count&&value.every(row=>Array.isArray(row)&&row.length===2&&row.every(cell=>typeof cell==="string"&&cell.length<=24));
}
const hasDraftText=(value:DraftValue)=>typeof value==="string"?value.trim()!=="":value.some(row=>row.some(cell=>cell.trim()!==""));

function readDraft<T extends DraftValue>(scope:DraftScope,valid:(value:unknown)=>value is T):{value:T;attempt:string|null;revision:string}|null{
 const stored=read(scope.key) as Partial<Draft>|null;
 if(stored?.attempt!==scope.attempt||stored.revision!==scope.revision||!valid(stored.value)||!hasDraftText(stored.value))return null;
 return {value:stored.value,attempt:scope.attempt,revision:scope.revision};
}

export function resumePracticeQuestion(lessonKey:string,questions:Question[],attempts:ReadonlyMap<string,string>){
 const saved=read(lessonKey);
 const start=Math.max(0,questions.findIndex(q=>q.id===saved));
 const ordered=[...questions.slice(start),...questions.slice(0,start)];
 return (ordered.find(q=>{
  const attempt=attempts.get(q.id);
  if(!attempt)return true;
  if(!isShortAnswer(q.options))return false;
  const count=q.options.plot?plotTargets(q.options.plot).length:0;
  const scope=draftScope(lessonKey,q,attempt);
  return count?!!readDraft(scope,(value):value is string[][]=>isGraphDraft(value,count)):!!readDraft(scope,isTextDraft);
 })??questions[start])?.id;
}

export function usePracticeDraft<T extends DraftValue>(scope:DraftScope|undefined,initial:T,valid:(value:unknown)=>value is T){
 const [draft,setDraft]=useState(()=>scope?readDraft(scope,valid):null);
 const [local,setLocal]=useState(initial);
 const matching=scope&&draft&&draft.attempt===scope.attempt&&draft.revision===scope.revision?draft:null;
 function edit(value:T){
  if(!scope){setLocal(value);return;}
  const next={attempt:scope.attempt,revision:scope.revision,value};
  setDraft(next);
  if(hasDraftText(value))write(scope.key,next);
  else clearPracticeDraft(scope.key);
 }
 return {value:scope?matching?.value??initial:local,edit,hasDraft:!!matching};
}
