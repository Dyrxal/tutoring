"use client";
import {Children,useEffect,useId,useState,type ReactNode} from "react";
import {ChevronLeft,ChevronRight,ChevronUp} from "lucide-react";
import {Button} from "@/components/ui/button";
import PracticeGroups from "./PracticeGroups";
import CoreCompletion from "./CoreCompletion";
import LessonHelpMenu,{openHelpTarget} from "./LessonHelpMenu";
import {configuredHelpChoices,type LessonTemplateConfig,type PracticeHelp} from "./lesson-template";
import {savePracticeQuestion} from "./practice-resume";

type Props={config?:LessonTemplateConfig;questions:{id:string}[];help:Record<string,PracticeHelp>;workedExampleAvailable:boolean;tutor:boolean;answered:number;coreCount:number;firstUnansweredId?:string;resumeKey?:string;initialQuestion?:()=>string|undefined;homework?:{firstUnansweredId?:string;onNext?:()=>void};completed:boolean;canComplete:boolean;hasNext:boolean;onComplete:()=>Promise<void>;onNext:()=>void;children:ReactNode};
export default function LessonPracticeTemplate({config,questions,help,workedExampleAvailable,tutor,answered,coreCount,firstUnansweredId,resumeKey,initialQuestion,homework,completed,canComplete,hasNext,onComplete,onNext,children}:Props){
 const enabled=config?.version===1&&config.enabled!==false;
 const choices=enabled?configuredHelpChoices(config,questions.slice(0,8).map(q=>q.id),help,workedExampleAvailable):[];
 const cards=Children.toArray(children);
 const [start]=useState(()=>{
  const id=initialQuestion?.();
  return {index:Math.max(0,questions.findIndex(q=>q.id===id)),focusId:id};
 });
 const [index,setIndex]=useState(start.index);
 const [visited,setVisited]=useState(()=>new Set([start.index]));
 const [navigatorOpen,setNavigatorOpen]=useState(true);
 const navigatorId=useId();
 const current=Math.min(index,cards.length-1);
 const currentId=questions[current]?.id;
 useEffect(()=>{if(resumeKey&&currentId)savePracticeQuestion(resumeKey,currentId)},[resumeKey,currentId]);
 useEffect(()=>{
  if(!start.focusId)return;
  const frame=requestAnimationFrame(()=>openHelpTarget(`practice-question-${start.focusId}`));
  return()=>cancelAnimationFrame(frame);
 },[start]);
 const firstUnanswered=questions.findIndex(q=>q.id===firstUnansweredId);
 function select(next:number,target?:string){
  if(next<0||next>=cards.length)return;
  setIndex(next);
  setVisited(previous=>previous.has(next)?previous:new Set([...previous,next]));
  if(target)requestAnimationFrame(()=>openHelpTarget(target));
 }
 function jumpToHelp(target:string){
  const position=questions.findIndex(q=>target===`question-help-${q.id}`);
  if(position<0)return openHelpTarget(target);
  select(position,target);
  return true;
 }
 const helpMenu=choices.length>0&&<LessonHelpMenu choices={choices} onOpen={tutor?undefined:jumpToHelp}/>;
 if(tutor)return <>{helpMenu}<PracticeGroups active={enabled}>{children}</PracticeGroups></>;
 if(!cards.length)return null;
 const suggest=coreCount<cards.length;
 const optional=current>=coreCount;
 const hasNextQuestion=current+1<cards.length;
 const showNextTopic=!hasNextQuestion&&(homework?!!homework.onNext:optional&&hasNext);
 const firstHomework=questions.findIndex(q=>q.id===homework?.firstUnansweredId);
 return <>
  {helpMenu}
  {homework&&firstHomework>=0&&<Button className="homework-continue" onClick={()=>select(firstHomework,`practice-question-${homework.firstUnansweredId}`)}>Continue homework</Button>}
  {!homework&&enabled&&firstUnanswered>=0&&<button type="button" className="core-resume-link" onClick={()=>select(firstUnanswered,`practice-question-${firstUnansweredId}`)}>Continue with first unanswered core question</button>}
  <section className={homework?"question-deck homework-question-deck":"question-deck"} aria-label="Practice questions">
   <header className="question-deck-header">
    <p className="sr-only" role="status" aria-atomic="true">Question {current+1} of {cards.length} · {homework?"Required":optional?"Suggested":"Core"}</p>
    <div id={navigatorId} className="question-deck-navigator" data-open={navigatorOpen} aria-hidden={!navigatorOpen} inert={!navigatorOpen}>
    <nav className="question-deck-nav" aria-label="Jump to question">
     {cards.map((_,position)=>{
      const kind=position<coreCount?"core":"suggested";
      return <button type="button" data-kind={kind} key={questions[position]?.id??position}
       aria-label={`Question ${position+1}, ${homework?"required":kind}`} aria-current={current===position?"step":undefined}
       onClick={()=>select(position)}><span aria-hidden="true">{position+1}</span></button>;
     })}
    </nav>
    </div>
    <button type="button" className="question-deck-toggle" aria-expanded={navigatorOpen} aria-controls={navigatorId}
     aria-label={navigatorOpen?"Collapse question navigator":"Expand question navigator"}
     title={navigatorOpen?"Collapse question navigator":"Expand question navigator"}
     onClick={()=>setNavigatorOpen(open=>!open)}><ChevronUp size={17}/></button>
   </header>
   {enabled&&!homework&&<p className="core-local-progress">{answered}/{coreCount} core questions answered</p>}
   {cards.map((card,position)=>(position===current||visited.has(position))&&
    <div className="question-deck-card" key={questions[position]?.id??position} hidden={position!==current}>{card}</div>)}
   {(current>0||hasNextQuestion||showNextTopic)&&<footer className="question-deck-footer">
    {current>0&&<Button type="button" variant="outline" onClick={()=>select(current-1,`practice-question-${questions[current-1]?.id}`)}>
     <ChevronLeft aria-hidden="true"/> Previous question
    </Button>}
    {hasNextQuestion&&<Button type="button" variant="outline" onClick={()=>select(current+1,`practice-question-${questions[current+1]?.id}`)}>
     Next question <ChevronRight aria-hidden="true"/>
    </Button>}
    {showNextTopic&&<Button type="button" variant="outline" onClick={homework?.onNext??onNext}>
     {homework?"Next homework task":"Next topic"} <ChevronRight aria-hidden="true"/>
    </Button>}
   </footer>}
  </section>
  {enabled&&!homework&&<CoreCompletion answered={answered} total={coreCount} canComplete={canComplete} completed={completed} hasNext={hasNext} onComplete={onComplete} onPractice={suggest?()=>select(coreCount,`practice-question-${questions[coreCount].id}`):undefined} onNext={onNext}/>}
 </>;
}
