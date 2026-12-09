import {useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";

export const engagementPreview=process.env.NEXT_PUBLIC_LMS_TARGET==="preview";
export const leaderboardEventsTable=engagementPreview?"demo_leaderboard_events":"leaderboard_events";
export const shopRewardsTable=engagementPreview?"demo_shop_rewards":"shop_rewards";

export function useEngagementRows<T>(client:SupabaseClient|null,table:string){
 const [state,setState]=useState<{rows:T[];loading:boolean;error:string}>({rows:[],loading:!!client,error:""});
 const [revision,refresh]=useState(0);
 useEffect(()=>{
  if(!client)return;
  let active=true;
  async function load(db:SupabaseClient){
   const rows:T[]=[];
   for(let start=0;active;start+=500){
    const {data,error}=await db.from(table).select("*").order("id").range(start,start+499);
    if(!active)return;
    if(error){setState({rows:[],loading:false,error:"Could not load the latest changes."});return;}
    rows.push(...(data as T[]));
    if(data.length<500){setState({rows,loading:false,error:""});return;}
   }
  }
  void load(client).catch(()=>{if(active)setState({rows:[],loading:false,error:"Could not load the latest changes."})});
  return()=>{active=false};
 },[client,table,revision]);
 return {...state,reload:()=>refresh(value=>value+1)};
}

export function useEngagementSave(reload:()=>void){
 const saving=useRef(false);
 const [pending,setPending]=useState(false);
 const [feedback,setFeedback]=useState<{error:boolean;text:string}|null>(null);
 async function save(write:()=>PromiseLike<{error:unknown}>,success:string){
  if(saving.current)return false;
  saving.current=true;setPending(true);setFeedback(null);
  try{
   if((await write()).error)throw new Error();
   reload();setFeedback({error:false,text:success});return true;
  }catch{setFeedback({error:true,text:"Could not save the change. Please try again."});return false;}
  finally{saving.current=false;setPending(false);}
 }
 return {pending,feedback,save};
}
