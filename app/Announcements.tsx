"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";

type Announcement={id:string;title:string;body:string;published_at:string};
const fields="id,title,body,published_at";
const feedSize=50;
const formatDate=new Intl.DateTimeFormat("en-AU",{dateStyle:"medium"});

export default function Announcements({client,canPublish}:{client:SupabaseClient|null;canPublish:boolean}){
 const [posts,setPosts]=useState<Announcement[]>([]);
 const [loading,setLoading]=useState(!!client),[loadError,setLoadError]=useState(false),[reload,setReload]=useState(0);
 const [title,setTitle]=useState(""),[body,setBody]=useState("");
 const [publishing,setPublishing]=useState(false),[publishError,setPublishError]=useState(false),[published,setPublished]=useState(false);
 const sending=useRef(false);
 const draftId=useRef<string|null>(null);

 useEffect(()=>{
  if(!client)return;
  const controller=new AbortController();
  const load=async()=>{
   setLoading(true);
   setLoadError(false);
   try{
    const {data,error}=await client.from("announcements").select(fields)
     .order("published_at",{ascending:false}).order("id",{ascending:false}).limit(feedSize).abortSignal(controller.signal);
    if(controller.signal.aborted)return;
    if(error)setLoadError(true);
    else setPosts(data??[]);
   }catch{
    if(!controller.signal.aborted)setLoadError(true);
   }finally{
    if(!controller.signal.aborted)setLoading(false);
   }
  };
  void load();
  return ()=>controller.abort();
 },[client,reload]);

 async function publish(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!client||!canPublish||sending.current||loading||!title.trim()||!body.trim())return;
  sending.current=true;
  setPublishing(true);
  setPublishError(false);
  setPublished(false);
  const values={id:draftId.current??crypto.randomUUID(),title:title.trim(),body:body.trim()};
  draftId.current=values.id;
  try{
   const saved=await client.from("announcements").insert(values).select(fields).single();
   const existing=saved.error?.code==="23505"
    ?await client.from("announcements").select(fields).eq("id",values.id).single():saved;
   if(existing.error||existing.data?.title!==values.title||existing.data?.body!==values.body){
    setPublishError(true);
    return;
   }
   setPosts(current=>[existing.data,...current.filter(post=>post.id!==values.id)].slice(0,feedSize));
   draftId.current=null;
   setTitle("");
   setBody("");
   setPublished(true);
  }catch{
   setPublishError(true);
  }finally{
   sending.current=false;
   setPublishing(false);
  }
 }

 return <div className="announcements-page">
  <div className="heading"><h1>Announcements</h1></div>
  {client&&canPublish&&<form className="announcement-card announcement-form" onSubmit={publish}>
   <h2>New announcement</h2>
   <label>Title<input required maxLength={120} value={title} disabled={publishing} onChange={event=>{draftId.current=null;setTitle(event.target.value);setPublished(false)}}/></label>
   <label>Message<textarea required maxLength={4000} rows={4} value={body} disabled={publishing} onChange={event=>{draftId.current=null;setBody(event.target.value);setPublished(false)}}/></label>
   <Button type="submit" disabled={loading||publishing||!title.trim()||!body.trim()}>{publishing?"Publishing…":"Publish announcement"}</Button>
   {published&&<p role="status">Announcement published.</p>}
   {publishError&&<p role="alert">The announcement could not be published. Your draft is still here. Please try again.</p>}
  </form>}
  {loading&&<p role="status">Loading announcements…</p>}
  {loadError&&<div role="alert"><p>Announcements could not be loaded.</p><Button variant="outline" onClick={()=>setReload(current=>current+1)}>Try again</Button></div>}
  {!loading&&!loadError&&posts.length===0&&<p className="announcement-card">No announcements yet.</p>}
  {posts.map(post=><article className="announcement-card" key={post.id}>
   <time dateTime={post.published_at}>{formatDate.format(new Date(post.published_at))}</time>
   <h2>{post.title}</h2>
   <p>{post.body}</p>
  </article>)}
  {posts.length===feedSize&&<p className="muted">Showing the {feedSize} most recent announcements.</p>}
 </div>;
}
