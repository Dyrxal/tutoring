"use client";

import SkeletonScreen from "./SkeletonScreen";
import type {SupabaseClient} from "@supabase/supabase-js";
import {useEffect,useState,type ReactNode} from "react";
import {ArrowRight,CalendarDays,Crown,Megaphone,Target} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Progress} from "@/components/ui/progress";
import {StudentAvatar} from "./StudentAvatar";
import {leaderboardEventsTable,useEngagementRows,useEngagementSave} from "./engagement-data";
import {leaderboardScoring,leaderboardWeek,weeklyPointGoal,type LeaderboardEvent} from "./student-leaderboard";

const scoreFormat=new Intl.NumberFormat("en-AU");
const weekFormatter=new Intl.DateTimeFormat("en-AU",{day:"numeric",month:"short",timeZone:"UTC"});

type Props={
 client:SupabaseClient|null;
 studentId:string;
 avatar?:string|null;
 onPractice?:()=>void;
 onHomework?:()=>void;
};

type StudentChoice={id:string;full_name:string;avatar_key?:string|null};
type TutorView={students:StudentChoice[]};
type Standing={rank:number;score:number;is_self:boolean;alias:string|null;real_name?:string|null};

function useLiveStandings(client:SupabaseClient|null,studentId:string,events:LeaderboardEvent[],weekStart:string,tutorView:boolean){
 const [result,setResult]=useState<{rows:Standing[];error:boolean}|null>(null);
 useEffect(()=>{
  if(!client)return;
  let active=true;
  async function read(db:SupabaseClient){
   try{
    const {data,error}=await db.rpc(tutorView?"tutor_weekly_leaderboard":"weekly_scored_leaderboard",{p_student_id:studentId});
    if(active)setResult({rows:data??[],error:!!error});
   }catch{if(active)setResult({rows:[],error:true});}
  }
  void read(client);
  return()=>{active=false};
 },[client,studentId,events,weekStart,tutorView]);
 return result;
}

export default function LeaderboardWorkspace({tutor,...props}:Props&{tutor?:TutorView}){
 const events=useEngagementRows<LeaderboardEvent>(props.client,leaderboardEventsTable);
 const [chosen,setChosen]=useState("");
 const student=tutor?.students.find(item=>item.id===chosen)??tutor?.students[0];
 const studentId=student?.id??props.studentId;
 return <StudentLeaderboard key={`${studentId}:${!!tutor}`} {...props} studentId={studentId} tutorView={!!tutor}
  avatar={tutor?student?.avatar_key:props.avatar} events={events}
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

function StudentLeaderboard({client,studentId,tutorView,avatar,onPractice,onHomework,events,controls}:Props&{
 tutorView:boolean;events:ReturnType<typeof useEngagementRows<LeaderboardEvent>>;controls?:ReactNode;
}){
 const [now,setNow]=useState(()=>new Date());
 useEffect(()=>{
  const refresh=()=>setNow(new Date());
  const timer=window.setInterval(refresh,60_000);
  window.addEventListener("focus",refresh);
  return()=>{window.clearInterval(timer);window.removeEventListener("focus",refresh)};
 },[]);
 const points=leaderboardWeek(events.rows,studentId,now);
 const live=useLiveStandings(client,studentId,events.rows,points.weekStart,tutorView);
 const pending=!!client&&(events.loading||!live);
 const unavailable=!!(events.error||live?.error);
 const total=live?.rows.find(row=>row.is_self)?.score??0;
 const scores=(live?.rows??[]).map((row,index)=>({
  id:row.is_self?"you":`peer-${index}`,name:row.is_self&&!tutorView?"You":row.alias??"Classmate",
  realName:tutorView?(row.real_name||"Name not set"):null,
  avatar:row.is_self?(avatar||"book"):"person",rank:row.rank,score:row.score,
 }));
 const week=weekFormatter.formatRange(new Date(`${points.weekStart}T12:00:00Z`),new Date(`${points.weekEnd}T12:00:00Z`));
 const announcements=events.rows.filter(event=>event.kind==="announcement").sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,5);

 return <div className="student-leaderboard">
  <header className="leaderboard-heading">
   <div><h1>Leaderboard</h1><p>Earn points for accurate answers and for completing practice.</p></div>
   <span className="leaderboard-week"><CalendarDays size={17} aria-hidden="true"/> {week}</span>
  </header>
  {controls}
  {!!announcements.length&&<section className="leaderboard-announcements" aria-labelledby="leaderboard-updates-heading">
   <h2 id="leaderboard-updates-heading"><Megaphone size={17} aria-hidden="true"/> Leaderboard updates</h2>
   <ul>{announcements.map(event=><li key={event.id}>{event.message}</li>)}</ul>
  </section>}
  <div className="leaderboard-layout">
   <section className="leaderboard-ranking" aria-labelledby="leaderboard-ranking-heading">
    <header><h2 id="leaderboard-ranking-heading">This week’s rankings</h2><span>Classmates · Weekly aliases</span></header>
    <ol className="leaderboard-ranks">
     {scores.map(entry=>{
      const rank=entry.rank;
      return <li key={entry.id} className="leaderboard-row" data-you={entry.id==="you"?"":undefined}>
       <span className="leaderboard-rank" data-first={rank===1?"":undefined}>
        {rank===1?<><Crown size={17} aria-hidden="true"/><span className="sr-only">Rank 1</span></>:rank===null?"–":<><span className="sr-only">Rank </span>{rank}</>}
       </span>
       <StudentAvatar avatarKey={entry.avatar} name={entry.name} size="sm"/>
       <span className="leaderboard-name">{entry.name}
        {entry.realName&&<small className="leaderboard-real-name">{entry.realName}</small>}
       </span>
       <span className="leaderboard-score">{entry.score===null?"–":<><strong>{scoreFormat.format(entry.score)}</strong> <span>pts</span></>}</span>
      </li>;
     })}
    </ol>
    {!pending&&!unavailable&&scores.length<=1&&<p className="leaderboard-reset">Classmates appear here as they earn points this week.</p>}
    <p className="leaderboard-reset">New week every Monday, Sydney time.</p>
   </section>
   <section className="leaderboard-goal" aria-labelledby="leaderboard-goal-heading">
    <header><Target size={20} aria-hidden="true"/><h2 id="leaderboard-goal-heading">Your weekly goal</h2></header>
    {unavailable?<div className="leaderboard-status"><p role="alert">Points couldn’t be loaded.</p><Button variant="outline" size="sm" onClick={events.reload}>Try again</Button></div>:
     pending?<SkeletonScreen label="Loading your points…"/>:<>
      <div className="leaderboard-total" aria-live="polite"><strong>{scoreFormat.format(total)}</strong><span> / {weeklyPointGoal} points</span></div>
      <Progress value={Math.min(100,total/weeklyPointGoal*100)} aria-label="Weekly points goal" aria-valuetext={`${total} of ${weeklyPointGoal} points`} className="leaderboard-progress"/>
      <p className="leaderboard-next">{total>=weeklyPointGoal?"Weekly goal reached!":total===0?"Try a question to earn your first points.":`${weeklyPointGoal-total} more points to reach your goal.`}</p>
      {!!points.bonuses.length&&<ul className="leaderboard-point-rules" aria-label="Tutor bonuses">{points.bonuses.map(bonus=><li key={bonus.id}><Crown size={16} aria-hidden="true"/><span>{bonus.message||"Tutor bonus"}</span><strong>+{bonus.points}</strong></li>)}</ul>}
     </>}
    <div className="leaderboard-actions">
     {onPractice&&<Button onClick={onPractice}>Continue practice <ArrowRight size={16} aria-hidden="true"/></Button>}
     {onHomework&&<Button variant={onPractice?"outline":"default"} onClick={onHomework}>View homework</Button>}
    </div>
   </section>
  </div>
  <details className="leaderboard-ranking leaderboard-scoring">
   <summary>How scoring works</summary>
   <table>
    <thead><tr><th scope="col">What you do</th><th scope="col">Points</th></tr></thead>
    <tbody>{leaderboardScoring.map(row=><tr key={row.label}><th scope="row">{row.label}</th><td>{row.points}</td></tr>)}</tbody>
   </table>
   <p><strong>Example.</strong> Eight correct first attempts earn 40 points. Finish the task and your total is 70 if a tutor assigned it, or 60 if you chose it yourself.</p>
   <p>Each question earns up to its listed total. If you get it right in a later week, the extra points count that week. Homework bonuses apply to work completed after the tutor assigns it. You earn one completion bonus per lesson, and there’s no weekly cap.</p>
  </details>
 </div>;
}
