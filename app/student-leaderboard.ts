import {localReviewDate} from "./mistake-review";
import {shiftActivityDate} from "./practice-activity";

export const weeklyPointGoal=50;
export const leaderboardTimezone="Australia/Sydney";

export const leaderboardScoring=[
 {label:"Try a question without getting it right yet",points:"1 point"},
 {label:"Get it right on the first attempt",points:"5 points total"},
 {label:"Get it right on the second attempt",points:"3 points total"},
 {label:"Get it right on the third attempt or later",points:"2 points total"},
 {label:"Complete a tutor-assigned homework task",points:"+30 bonus points"},
 {label:"Complete an unassigned practice task",points:"+20 bonus points"},
] as const;

export type LeaderboardEvent={id:string;kind:"reset"|"bonus"|"announcement";student_id:string|null;points:number|null;message:string;created_at:string};

export function leaderboardWeek(events:LeaderboardEvent[],studentId:string,now=new Date()){
 const today=localReviewDate(leaderboardTimezone,now);
 const daysSinceMonday=(new Date(`${today}T12:00:00Z`).getUTCDay()+6)%7;
 const weekStart=shiftActivityDate(today,-daysSinceMonday);
 const weekEnd=shiftActivityDate(weekStart,6);
 const resetAt=events.reduce((latest,event)=>event.kind==="reset"?Math.max(latest,Date.parse(event.created_at)):latest,-Infinity);
 const bonuses=events.filter(event=>{
  const time=Date.parse(event.created_at);
  return event.kind==="bonus"&&event.student_id===studentId&&time>=resetAt&&time<=now.getTime()&&
   localReviewDate(leaderboardTimezone,new Date(time))>=weekStart;
 });
 return {weekStart,weekEnd,bonuses};
}
