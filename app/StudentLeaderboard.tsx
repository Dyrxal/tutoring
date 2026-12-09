"use client";

import type {SupabaseClient} from "@supabase/supabase-js";
import {useEffect,useState,type ReactNode} from "react";
import {ArrowRight,CalendarDays,ClipboardCheck,Crown,Megaphone,PenLine,Target} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Progress} from "@/components/ui/progress";
import {useExtraTasks} from "./NextTasks";
import {StudentAvatar} from "./StudentAvatar";
import {engagementPreview,leaderboardEventsTable,useEngagementRows,useEngagementSave} from "./engagement-data";
import {homeworkPointValue,practicePointValue,weeklyLeaderboardPoints,weeklyPointGoal,type LeaderboardEvent} from "./student-leaderboard";

const sampleClassmates=[
 {id:"mia",name:"Mia",avatar:"rocket",score:85},
 {id:"jay",name:"Jay",avatar:"owl",score:65},
 {id:"toni",name:"Toni",avatar:"fish",score:45},
 {id:"sam",name:"Sam",avatar:"leaf",score:20},
];
const scoreFormat=new Intl.NumberFormat("en-AU");
const weekFormatter=new Intl.DateTimeFormat("en-AU",{day:"numeric",month:"short",timeZone:"UTC"});

type Props=Omit<Parameters<typeof weeklyLeaderboardPoints>[0],"assignments"|"now"|"events">&{
 client:SupabaseClient|null;
 avatar?:string|null;
 ready:boolean;
 progressError:string;
 onRetryProgress:()=>void;
 onPractice?:()=>void;
 onHomework?:()=>void;
};

type StudentChoice={id:string;full_name:string;avatar_key?:string|null};
type TutorView={students:StudentChoice[];enrolments:{student_id:string;course_id:string}[]};
type Standing={rank:number;score:number;is_self:boolean};

function useLiveStandings(client:SupabaseClient|null,studentId:string,events:LeaderboardEvent[]){
 const [result,setResult]=useState<{rows:Standing[];error:boolean}|null>(null);
 useEffect(()=>{
  if(engagementPreview||!client)return;
  let active=true;
  async function read(db:SupabaseClient){
   try{
    const {data,error}=await db.rpc("weekly_leaderboard",{p_student_id:studentId});
    if(active)setResult({rows:data??[],error:!!error});
   }catch{if(active)setResult({rows:[],error:true});}
  }
  void read(client);
  return()=>{active=false};
 },[client,studentId,events]);
 return result;
}

export default function LeaderboardWorkspace({tutor,...props}:Props&{tutor?:TutorView}){
 const events=useEngagementRows<LeaderboardEvent>(props.client,leaderboardEventsTable);
 const [chosen,setChosen]=useState("");
 const student=tutor?.students.find(item=>item.id===chosen)??tutor?.students[0];
 const studentId=student?.id??props.studentId;
 const courses=tutor?props.courses.filter(course=>tutor.enrolments.some(row=>row.student_id===studentId&&row.course_id===course.id)):props.courses;
 return <StudentLeaderboard key={studentId} {...props} studentId={studentId} courses={courses} actorId={props.studentId}
  avatar={tutor?student?.avatar_key:props.avatar} name={tutor?(student?.full_name||"Student preview"):"You"} events={events}
  controls={tutor&&props.client?<LeaderboardControls client={props.client} studentId={student?.id??""} students={tutor.students} onSelect={setChosen} reload={events.reload}/>:undefined}/>;
}

function LeaderboardControls({client,studentId,students,onSelect,reload}:{client:SupabaseClient;studentId:string;students:StudentChoice[];onSelect:(id:string)=>void;reload:()=>void}){
 const {pending,feedback,save}=useEngagementSave(reload);
 const [confirmReset,setConfirmReset]=useState(false);
 return <section className="engagement-controls" aria-label="Tutor leaderboard controls">
  <h2>Manage leaderboard</h2>
  <div className="engagement-controls-grid">
   <form onSubmit={async event=>{event.preventDefault();const form=event.currentTarget;const data=new FormData(form);if(!studentId)return;
    if(await save(()=>client.from(leaderboardEventsTable).insert({kind:"bonus",student_id:studentId,points:Number(data.get("points")),message:String(data.get("reason")).trim()}),"Bonus points added."))form.reset();}}>
    <label>Student<select value={studentId} onChange={event=>onSelect(event.target.value)} disabled={!students.length}>{students.length?students.map(student=><option key={student.id} value={student.id}>{student.full_name||"Student"}</option>):<option value="">No students</option>}</select></label>
    <label>Bonus points<input name="points" type="number" min="1" max="1000" required/></label>
    <label>Reason (optional)<input name="reason" maxLength={100}/></label>
    <Button size="sm" disabled={pending||!studentId}>Add bonus points</Button>
   </form>
   <form onSubmit={async event=>{event.preventDefault();const form=event.currentTarget;const message=String(new FormData(form).get("message")).trim();if(!message)return;
    if(await save(()=>client.from(leaderboardEventsTable).insert({kind:"announcement",message}),"Leaderboard update posted."))form.reset();}}>
    <label>Leaderboard announcement<textarea name="message" rows={3} required maxLength={500}/></label>
    <Button size="sm" disabled={pending}>Post to leaderboard</Button>
   </form>
   <div className="engagement-reset">
    <h3>Reset scores</h3><p>Starts a new score period for everyone. Practice and homework stay saved.</p>
    {confirmReset?<div className="engagement-actions"><Button size="sm" disabled={pending} onClick={async()=>{if(await save(()=>client.from(leaderboardEventsTable).insert({kind:"reset"}),"Leaderboard scores reset."))setConfirmReset(false)}}>Confirm reset</Button><Button size="sm" variant="outline" disabled={pending} onClick={()=>setConfirmReset(false)}>Cancel</Button></div>:
     <Button size="sm" variant="outline" disabled={pending} onClick={()=>setConfirmReset(true)}>Reset leaderboard</Button>}
   </div>
  </div>
  {feedback&&<p className="engagement-feedback" role={feedback.error?"alert":"status"}>{feedback.text}</p>}
 </section>;
}

function StudentLeaderboard({client,actorId,name,avatar,ready,progressError,onRetryProgress,onPractice,onHomework,events,controls,...activity}:Props&{
 actorId:string;name:string;events:ReturnType<typeof useEngagementRows<LeaderboardEvent>>;controls?:ReactNode;
}){
 const {rows,loading,error,reload}=useExtraTasks(engagementPreview?client:null,activity.studentId,actorId);
 const points=weeklyLeaderboardPoints({...activity,assignments:rows,events:events.rows});
 const live=useLiveStandings(client,activity.studentId,events.rows);
 const pending=events.loading||(engagementPreview?(loading||!ready):!live);
 const unavailable=!!(events.error||(engagementPreview?(error||progressError):live?.error));
 const total=engagementPreview?points.total:live?.rows.find(row=>row.is_self)?.score??0;
 const score=pending||unavailable?null:total;
 const previewScores=[...sampleClassmates.map(entry=>points.resetThisWeek?{...entry,score:0}:entry),{id:"you",name,avatar:avatar||"book",score}]
  .sort((a,b)=>(b.score??-1)-(a.score??-1));
 const scores=engagementPreview?previewScores.map(entry=>({...entry,rank:entry.score===null?null:
  1+previewScores.filter(other=>(other.score??-1)>entry.score!).length})):
  (live?.rows??[]).map((row,index)=>({id:row.is_self?"you":`peer-${index}`,name:row.is_self?name:"Classmate",
   avatar:row.is_self?(avatar||"book"):"person",rank:row.rank,score:row.score}));
 const week=weekFormatter.formatRange(new Date(`${points.weekStart}T12:00:00Z`),new Date(`${points.weekEnd}T12:00:00Z`));
 const announcements=events.rows.filter(event=>event.kind==="announcement").sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,5);

 return <div className="student-leaderboard">
  <header className="leaderboard-heading">
   <div><h1>Leaderboard</h1><p>Earn points by trying questions and finishing homework.</p></div>
   <span className="leaderboard-week"><CalendarDays size={17} aria-hidden="true"/> {week}</span>
  </header>
  {controls}
  {!!announcements.length&&<section className="leaderboard-announcements" aria-labelledby="leaderboard-updates-heading">
   <h2 id="leaderboard-updates-heading"><Megaphone size={17} aria-hidden="true"/> Leaderboard updates</h2>
   <ul>{announcements.map(event=><li key={event.id}>{event.message}</li>)}</ul>
  </section>}
  <div className="leaderboard-layout">
   <section className="leaderboard-ranking" aria-labelledby="leaderboard-ranking-heading">
    <header><h2 id="leaderboard-ranking-heading">This week’s rankings</h2><span>{engagementPreview?"Sample classmates":"Shared courses"}</span></header>
    <ol className="leaderboard-ranks">
     {scores.map(entry=>{
      const rank=entry.rank;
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
    {!pending&&!unavailable&&scores.length<=1&&!engagementPreview&&<p className="leaderboard-reset">Classmates appear here as they earn points this week.</p>}
    <p className="leaderboard-reset">New week every Monday, Sydney time.</p>
   </section>
   <section className="leaderboard-goal" aria-labelledby="leaderboard-goal-heading">
    <header><Target size={20} aria-hidden="true"/><h2 id="leaderboard-goal-heading">Your weekly goal</h2></header>
    {unavailable?<div className="leaderboard-status"><p role="alert">Points couldn’t be loaded.</p><Button variant="outline" size="sm" onClick={()=>{if(progressError)onRetryProgress();if(error)void reload();events.reload()}}>Try again</Button></div>:
     pending?<p className="leaderboard-status" role="status">Loading your points…</p>:<>
      <div className="leaderboard-total" aria-live="polite"><strong>{scoreFormat.format(total)}</strong><span> / {weeklyPointGoal} points</span></div>
      <Progress value={Math.min(100,total/weeklyPointGoal*100)} aria-label="Weekly points goal" aria-valuetext={`${total} of ${weeklyPointGoal} points`} className="leaderboard-progress"/>
      <p className="leaderboard-next">{total>=weeklyPointGoal?"Weekly goal reached!":total===0?"Try a question to earn your first points.":`${weeklyPointGoal-total} more points to reach your goal.`}</p>
      {!!points.bonuses.length&&<ul className="leaderboard-point-rules" aria-label="Tutor bonuses">{points.bonuses.map(bonus=><li key={bonus.id}><Crown size={16} aria-hidden="true"/><span>{bonus.message||"Tutor bonus"}</span><strong>+{bonus.points}</strong></li>)}</ul>}
     </>}
    <ul className="leaderboard-point-rules" aria-label="How to earn points">
     <li><PenLine size={17} aria-hidden="true"/><span>First attempt on each question</span><strong>+{practicePointValue}</strong></li>
     <li><ClipboardCheck size={17} aria-hidden="true"/><span>Finish an assigned homework task</span><strong>+{homeworkPointValue}</strong></li>
    </ul>
    <div className="leaderboard-actions">
     {onPractice&&<Button onClick={onPractice}>Continue practice <ArrowRight size={16} aria-hidden="true"/></Button>}
     {onHomework&&<Button variant={onPractice?"outline":"default"} onClick={onHomework}>View homework</Button>}
    </div>
   </section>
  </div>
 </div>;
}
