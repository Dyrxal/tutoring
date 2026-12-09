"use client";

import type {SupabaseClient} from "@supabase/supabase-js";
import {ArrowRight,CalendarDays,ClipboardCheck,Coins,Crown,PenLine,Target} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Progress} from "@/components/ui/progress";
import {useExtraTasks} from "./NextTasks";
import {StudentAvatar} from "./StudentAvatar";
import {homeworkPointValue,practicePointValue,weeklyLeaderboardPoints,weeklyPointGoal} from "./student-leaderboard";

import {weeklyShopPrizes} from "./student-shop";

const sampleClassmates=[
 {id:"mia",name:"Mia",avatar:"rocket",score:85},
 {id:"jay",name:"Jay",avatar:"owl",score:65},
 {id:"toni",name:"Toni",avatar:"fish",score:45},
 {id:"sam",name:"Sam",avatar:"leaf",score:20},
];
const scoreFormat=new Intl.NumberFormat("en-AU");
const weekFormatter=new Intl.DateTimeFormat("en-AU",{day:"numeric",month:"short",timeZone:"UTC"});

type Props=Omit<Parameters<typeof weeklyLeaderboardPoints>[0],"assignments"|"now">&{
 client:SupabaseClient|null;
 avatar?:string|null;
 ready:boolean;
 progressError:string;
 onRetryProgress:()=>void;
 onPractice?:()=>void;
 onHomework:()=>void;
 onShop:()=>void;
};

export default function StudentLeaderboard({client,avatar,ready,progressError,onRetryProgress,onPractice,onHomework,onShop,...activity}:Props){
 const {rows,loading,error,reload}=useExtraTasks(client,activity.studentId,activity.studentId);
 const points=weeklyLeaderboardPoints({...activity,assignments:rows});
 const pending=loading||!ready;
 const unavailable=!!(error||progressError);
 const score=pending||unavailable?null:points.total;
 const scores=[...sampleClassmates,{id:"you",name:"You",avatar:avatar||"book",score}]
  .sort((a,b)=>(b.score??-1)-(a.score??-1));
 const rankOf=(value:number)=>1+scores.filter(entry=>(entry.score??-1)>value).length;
 const week=weekFormatter.formatRange(new Date(`${points.weekStart}T12:00:00Z`),new Date(`${points.weekEnd}T12:00:00Z`));

 return <div className="student-leaderboard">
  <header className="leaderboard-heading">
   <div><h1>Leaderboard</h1><p>Earn points by trying questions and finishing homework.</p></div>
   <span className="leaderboard-week"><CalendarDays size={17} aria-hidden="true"/> {week}</span>
  </header>
  <div className="leaderboard-layout">
   <section className="leaderboard-ranking" aria-labelledby="leaderboard-ranking-heading">
    <header><h2 id="leaderboard-ranking-heading">This week’s rankings</h2><span>Sample classmates</span></header>
    <ol className="leaderboard-ranks">
     {scores.map(entry=>{
      const rank=entry.score===null?null:rankOf(entry.score);
      return <li key={entry.id} className="leaderboard-row" data-you={entry.id==="you"?"":undefined}>
       <span className="leaderboard-rank" data-first={rank===1?"":undefined}>
        {rank===1?<><Crown size={17} aria-hidden="true"/><span className="sr-only">Rank 1</span></>:rank===null?"–":<><span className="sr-only">Rank </span>{rank}</>}
       </span>
       <StudentAvatar avatarKey={entry.avatar} name={entry.name} size="sm"/>
       <span className="leaderboard-name">{entry.name}</span>
       <span className="leaderboard-score">{entry.score===null?"–":<><strong>{scoreFormat.format(entry.score)}</strong> <span>pts</span></>}</span>
      </li>;
     })}
    </ol>
    <p className="leaderboard-reset">New week every Monday, Sydney time.</p>
   </section>
   <section className="leaderboard-goal" aria-labelledby="leaderboard-goal-heading">
    <header><Target size={20} aria-hidden="true"/><h2 id="leaderboard-goal-heading">Your weekly goal</h2></header>
    {unavailable?<div className="leaderboard-status"><p role="alert">Your points couldn’t be loaded.</p><Button variant="outline" size="sm" onClick={()=>{if(progressError)onRetryProgress();if(error)void reload()}}>Try again</Button></div>:
     pending?<p className="leaderboard-status" role="status">Loading your points…</p>:<>
      <div className="leaderboard-total" aria-live="polite"><strong>{scoreFormat.format(points.total)}</strong><span> / {weeklyPointGoal} points</span></div>
      <Progress value={Math.min(100,points.total/weeklyPointGoal*100)} aria-label="Weekly points goal" aria-valuetext={`${points.total} of ${weeklyPointGoal} points`} className="leaderboard-progress"/>
      <p className="leaderboard-next">{points.total>=weeklyPointGoal?"Weekly goal reached!":points.total===0?"Try a question to earn your first points.":`${weeklyPointGoal-points.total} more points to reach your goal.`}</p>
     </>}
    <ul className="leaderboard-point-rules" aria-label="How to earn points">
     <li><PenLine size={17} aria-hidden="true"/><span>First attempt on each question</span><strong>+{practicePointValue}</strong></li>
     <li><ClipboardCheck size={17} aria-hidden="true"/><span>Finish an assigned homework task</span><strong>+{homeworkPointValue}</strong></li>
    </ul>
    <div className="leaderboard-actions">
     {onPractice&&<Button onClick={onPractice}>Continue practice <ArrowRight size={16} aria-hidden="true"/></Button>}
     <Button variant={onPractice?"outline":"default"} onClick={onHomework}>View homework</Button>
    </div>
   </section>
  </div>
  <section className="leaderboard-ranking shop-prizes" aria-labelledby="shop-prizes-heading">
   <header><h2 id="shop-prizes-heading">Weekly shop prizes</h2><Button variant="outline" size="sm" onClick={onShop}>Open shop</Button></header>
   <ol>{weeklyShopPrizes.map((tokens,index)=><li key={tokens}>
    <Coins size={17} aria-hidden="true"/><span>{["1st place","2nd place","3rd place"][index]}</span><strong>{tokens} tokens</strong>
   </li>)}</ol>
   <p className="leaderboard-reset">These are demo prizes. Try spending a sample award in the shop.</p>
  </section>
 </div>;
}
