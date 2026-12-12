"use client";

import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";
import MathText from "./MathText";
import {homeworkReview,type HomeworkReviewItem} from "./homework-review";
import type {ReviewAttempt} from "./mistake-review";
import {requiredTaskQuestions,type ExtraTask,type LessonTask} from "./next-tasks";
import {multipleChoiceOptions,type QuestionOptions} from "./question-types";
import {questionsById,selectedPracticeAttempts} from "./workspace-data";

type ReviewData={attempts:ReviewAttempt[];questions:Awaited<ReturnType<typeof questionsById>>};

export default function HomeworkReview({client,studentId,items,assignments,onFollowUp}:{
 client:SupabaseClient;studentId:string;items:HomeworkReviewItem[];assignments:ExtraTask[];
 onFollowUp:(task:LessonTask)=>void;
}){
 const [state,setState]=useState<{data?:ReviewData;failed?:boolean}>({});
 const [retry,setRetry]=useState(0);
 const questionScope=JSON.stringify(items.flatMap(({row,task})=>requiredTaskQuestions(task.lesson,row.question_scope??"lesson").map(question=>question.id)));
 useEffect(()=>{
  let current=true;
  const ids=JSON.parse(questionScope) as string[];
  setState({});
  void Promise.all([selectedPracticeAttempts(client,ids,studentId),questionsById(client,ids)])
   .then(([attempts,questions])=>{if(current)setState({data:{attempts,questions}})})
   .catch(()=>{if(current)setState({failed:true})});
  return()=>{current=false};
 },[client,studentId,questionScope,retry]);

 if(state.failed)return <div className="homework-review"><p role="alert">Homework responses couldn’t be loaded.</p><Button variant="outline" onClick={()=>setRetry(value=>value+1)}>Try again</Button></div>;
 if(!state.data)return <p role="status">Loading homework responses…</p>;
 const report=homeworkReview(items,assignments,state.data.attempts,studentId);
 const questions=new Map(state.data.questions.map(question=>[question.id,question]));
 return <section className="homework-review" aria-label="Homework review">
  <dl className="homework-review-stats">
   <div><dt>Attempted</dt><dd>{report.attempted} of {report.required}</dd></div>
   <div><dt>Correct on first try</dt><dd>{report.firstCorrect}</dd></div>
   <div><dt>Correct after retries</dt><dd>{report.corrected}</dd></div>
   <div><dt>Needs revisit</dt><dd>{report.revisit}</dd></div>
  </dl>
  <p className="muted">Counts use saved lesson attempts from the assignment period.</p>
  {report.lessons.map(({row,task,questions:lessonQuestions})=><div className="homework-review-lesson" key={row.id}>
   <header><h4>{task.lesson.title}</h4><Button variant="outline" size="sm" onClick={()=>onFollowUp(task)}>Assign follow-up</Button></header>
   {lessonQuestions.map(({id,number,status,attempts})=>{
    const question=questions.get(id);
    const options=question?multipleChoiceOptions(question.options as QuestionOptions):null;
    return <details key={id} className="homework-review-question">
     <summary>Question {number} <span>{status}</span></summary>
     {question&&<p><MathText text={question.prompt}/></p>}
     {attempts.length?<ol>{attempts.map((attempt,index)=><li key={attempt.id}>
      <strong>Attempt {index+1} · {attempt.is_correct?"Correct":"Incorrect"}</strong>
      <MathText text={attempt.response_text||options?.[attempt.selected_index]||"Response text unavailable"}/>
     </li>)}</ol>:<p className="muted">No saved response for this assignment.</p>}
    </details>;
   })}
  </div>)}
 </section>;
}
