"use client";
import SkeletonScreen from "./SkeletonScreen";
import "./leaderboard.css";

import type {SupabaseClient} from "@supabase/supabase-js";
import {useState,type ReactNode} from "react";
import {ArrowRight,CalendarDays,ClipboardCheck,Crown,Megaphone,PenLine,Target} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Progress} from "@/components/ui/progress";
import {useExtraTasks} from "./NextTasks";
import {StudentAvatar} from "./StudentAvatar";
import {useEngagementRows,useEngagementSave} from "./engagement-data";
import {homeworkPointValue,practicePointValue,weeklyLeaderboardPoints,weeklyPointGoal,type LeaderboardEvent} from "./preview-leaderboard-data";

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

export default function LeaderboardWorkspace({tutor,...props}:Props&{tutor?:TutorView}){
 const events=useEngagementRows<LeaderboardEvent>(props.client,"demo_leaderboard_events");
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
    if(await save(()=>client.from("demo_leaderboard_events").insert({kind:"bonus",student_id:studentId,points:Number(data.get("points")),message:String(data.get("reason")).trim()}),"Bonus points added."))form.reset();}}>
    <label>Student<select value={studentId} onChange={event=>onSelect(event.target.value)} disabled={!students.length}>{students.length?students.map(student=><option key={student.id} value={student.id}>{student.full_name||"Student"}</option>):<option value="">No students</option>}</select></label>
    <label>Bonus points<input name="points" type="number" min="1" max="1000" required/></label>
    <label>Reason (optional)<input name="reason" maxLength={100}/></label>
    <Button size="sm" disabled={pending||!studentId}>Add bonus points</Button>
   </form>
   <form onSubmit={async event=>{event.preventDefault();const form=event.currentTarget;const message=String(new FormData(form).get("message")).trim();if(!message)return;
    if(await save(()=>client.from("demo_leaderboard_events").insert({kind:"announcement",message}),"Leaderboard update posted."))form.reset();}}>
    <label>Leaderboard announcement<textarea name="message" rows={3} required maxLength={500}/></label>
    <Button size="sm" disabled={pending}>Post to leaderboard</Button>
   </form>
   <div className="engagement-reset">
    <h3>Reset scores</h3><p>Starts a new score period for everyone. Practice and homework stay saved.</p>
    {confirmReset?<div className="engagement-actions"><Button size="sm" disabled={pending} onClick={async()=>{if(await save(()=>client.from("demo_leaderboard_events").insert({kind:"reset"}),"Leaderboard scores reset."))setConfirmReset(false)}}>Confirm reset</Button><Button size="sm" variant="outline" disabled={pending} onClick={()=>setConfirmReset(false)}>Cancel</Button></div>:
     <Button size="sm" variant="outline" disabled={pending} onClick={()=>setConfirmReset(true)}>Reset leaderboard</Button>}
   </div>
  </div>
  {feedback&&<p className="engagement-feedback" role={feedback.error?"alert":"status"}>{feedback.text}</p>}
 </section>;
}

function StudentLeaderboard({client,actorId,name,avatar,ready,progressError,onRetryProgress,onPractice,onHomework,events,controls,...activity}:Props&{
 actorId:string;name:string;events:ReturnType<typeof useEngagementRows<LeaderboardEvent>>;controls?:ReactNode;
}){
 const {rows,loading,error,reload}=useExtraTasks(client,activity.studentId,actorId);
 const points=weeklyLeaderboardPoints({...activity,assignments:rows,events:events.rows});
 const pending=loading||events.loading||!ready;
 const unavailable=!!(error||events.error||progressError);
 const score=pending||unavailable?null:points.total;
 const scores=[...sampleClassmates.map(entry=>points.resetThisWeek?{...entry,score:0}:entry),{id:"you",name,avatar:avatar||"book",score}]
  .sort((a,b)=>(b.score??-1)-(a.score??-1));
 const rankOf=(value:number)=>1+scores.filter(entry=>(entry.score??-1)>value).length;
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
    {unavailable?<div className="leaderboard-status"><p role="alert">Points couldn’t be loaded.</p><Button variant="outline" size="sm" onClick={()=>{if(progressError)onRetryProgress();if(error)void reload();if(events.error)events.reload()}}>Try again</Button></div>:
     pending?<SkeletonScreen label="Loading your points…"/>:<>
      <div className="leaderboard-total" aria-live="polite"><strong>{scoreFormat.format(points.total)}</strong><span> / {weeklyPointGoal} points</span></div>
      <Progress value={Math.min(100,points.total/weeklyPointGoal*100)} aria-label="Weekly points goal" aria-valuetext={`${points.total} of ${weeklyPointGoal} points`} className="leaderboard-progress"/>
      <p className="leaderboard-next">{points.total>=weeklyPointGoal?"Weekly goal reached!":points.total===0?"Try a question to earn your first points.":`${weeklyPointGoal-points.total} more points to reach your goal.`}</p>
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
