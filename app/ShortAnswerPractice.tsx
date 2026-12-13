"use client";
import {lazy,Suspense,useState} from "react";
import {Button} from "@/components/ui/button";
import MathText from "./MathText";
import PracticeHint from "./PracticeHint";
const GraphPlotPractice=lazy(()=>import("./GraphPlotPractice"));
import {isShortAnswer,type QuestionOptions} from "./question-types";
import {isTextDraft,usePracticeDraft,type DraftScope} from "./practice-resume";

type Props={q:{id:string;prompt?:string;options:QuestionOptions;explanation:string};result?:{response:string;correct:boolean};tutor:boolean;enableHints?:boolean;disabled?:boolean;draftScope?:DraftScope;onAnswer:(response:string)=>Promise<void>;onRetry:()=>void};

export default function ShortAnswerPractice(props:Props){
 const options=props.q.options;
 if(!isShortAnswer(options))return null;
 if(options.plot)return <Suspense fallback={<p role="status">Loading graph…</p>}><GraphPlotPractice key={props.q.id} plot={options.plot} result={props.result} tutor={props.tutor} disabled={props.disabled} draftScope={props.draftScope} explanation={props.q.explanation} onAnswer={props.onAnswer} onRetry={props.onRetry}/></Suspense>;
 return <ShortTextPractice {...props}/>;
}

function ShortTextPractice({q,result:savedResult,tutor,enableHints=false,disabled=false,draftScope,onAnswer,onRetry}:Props){
 const {value:response,edit:setResponse,hasDraft}=usePracticeDraft(draftScope,"",isTextDraft);
 const result=hasDraft?undefined:savedResult;
 const [busy,setBusy]=useState(false);
 if(!isShortAnswer(q.options))return null;
 const accepted=q.options.accepted;
 const solution=<><p>Accepted answer: <MathText text={accepted[0]}/></p>{q.explanation&&<p><MathText text={q.explanation}/></p>}</>;
 return <>
  {!tutor&&!result&&<form className="short-answer-form" onSubmit={async e=>{e.preventDefault();if(!response.trim()||busy||disabled)return;setBusy(true);try{await onAnswer(response.trim())}finally{setBusy(false)}}}><label htmlFor={`response-${q.id}`}>Your answer</label><div><input id={`response-${q.id}`} value={response} disabled={busy||disabled} onChange={e=>setResponse(e.target.value)} placeholder="Type your answer" autoComplete="off" required/><Button type="submit" disabled={busy||disabled||!response.trim()}>{busy?"Saving…":"Check answer"}</Button></div></form>}
  {result&&<div className={`feedback ${result.correct?"right":"wrong"}`} role="status"><strong>{result.correct?"Correct":"Not quite"}</strong><p>Your answer: <MathText text={result.response}/></p>{enableHints&&!result.correct&&!tutor?<PracticeHint key={result.response} prompt={q.prompt??""} response={result.response} expected={accepted[0]??""}>{solution}</PracticeHint>:solution}</div>}
  {tutor&&<div className="feedback right"><strong>Teaching key: <MathText text={accepted.join(" · ")}/></strong>{q.explanation&&<p><MathText text={q.explanation}/></p>}</div>}
  {result&&!tutor&&<button className="retry-question" disabled={disabled} onClick={()=>{setResponse("");onRetry()}}>Try again</button>}
 </>;
}
