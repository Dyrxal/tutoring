import {useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {listRows} from "./paginated-rows";

export const engagementPreview=process.env.NEXT_PUBLIC_LMS_TARGET==="preview";
export const leaderboardEventsTable=engagementPreview?"demo_leaderboard_events":"leaderboard_events";
export const shopRewardsTable=engagementPreview?"demo_shop_rewards":"shop_rewards";

export function useEngagementRows<T>(client:SupabaseClient|null,table:string){
 const [state,setState]=useState<{rows:T[];loading:boolean;error:string}>({rows:[],loading:!!client,error:""});
 const [revision,refresh]=useState(0);
 useEffect(()=>{
  if(!client)return;
  const load = new AbortController();
  void listRows<T>((from,to)=>{
   load.signal.throwIfAborted();
   return client.from(table).select("*").order("id").range(from,to);
  }).then(rows=>{
   if(!load.signal.aborted)setState({rows,loading:false,error:""});
  },()=>{
   if(!load.signal.aborted)setState({rows:[],loading:false,error:"Could not load the latest changes."});
  });
  return()=>load.abort();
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
