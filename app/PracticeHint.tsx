"use client";
import {useState,type ReactNode} from "react";
import {buildPracticeHint} from "./practice-hints";

export default function PracticeHint({prompt,response,expected,children}:{
 prompt:string;response:string;expected:string;children:ReactNode;
}){
 const [hintStep,setHintStep]=useState(0);
 const {first,next}=buildPracticeHint({prompt,response,expected});
 return <div className="practice-hint">
  <button type="button" className="retry-question" aria-expanded={hintStep>0}
   onClick={()=>setHintStep(step=>step?0:1)}>{hintStep?"Hide hint":"Get a hint"}</button>
  {hintStep>0&&<div className="practice-hint-copy" aria-live="polite">
   <p>{first}</p>
   {hintStep===1?<button type="button" className="retry-question" onClick={()=>setHintStep(2)}>Another hint</button>:<p>{next}</p>}
  </div>}
  <details><summary>Show solution</summary>{children}</details>
 </div>;
}
