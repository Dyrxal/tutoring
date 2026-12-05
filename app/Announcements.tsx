"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";

type Announcement={id:string;title:string;body:string;published_at:string;audience_all:boolean};
type Student={id:string;role:string;full_name?:string;email?:string;year_level?:string|null};
const fields="id,title,body,published_at,audience_all";
const feedSize=50;
const yearLevels=["Year 7","Year 8","Year 9","Year 10","Year 11","Year 12"];
const formatDate=new Intl.DateTimeFormat("en-AU",{dateStyle:"medium"});

function feedQuery(client:SupabaseClient){
 return client.from("announcements").select(fields)
  .order("published_at",{ascending:false}).order("id",{ascending:false});
}

function toggleSelection(values:string[],value:string){
 return values.includes(value)?values.filter(item=>item!==value):[...values,value];
}

export default function Announcements({client,canPublish,students}:{client:SupabaseClient|null;canPublish:boolean;students:Student[]}){
 const [posts,setPosts]=useState<Announcement[]>([]);
 const [loading,setLoading]=useState(!!client),[loadError,setLoadError]=useState(false),[reload,setReload]=useState(0);
 const [hasOlder,setHasOlder]=useState(false),[loadingOlder,setLoadingOlder]=useState(false),[olderError,setOlderError]=useState(false);
 const [title,setTitle]=useState(""),[body,setBody]=useState("");
 const [audience,setAudience]=useState<""|"all"|"targeted">("");
 const [selectedYears,setSelectedYears]=useState<string[]>([]),[selectedStudents,setSelectedStudents]=useState<string[]>([]);
 const [search,setSearch]=useState("");
 const [publishing,setPublishing]=useState(false),[publishError,setPublishError]=useState(""),[published,setPublished]=useState(false);
 const sending=useRef(false);
 const draftId=useRef<string|null>(null);

 const hasAudience=audience==="all"||(audience==="targeted"&&(selectedYears.length>0||selectedStudents.length>0));
 const searchTerm=search.trim().toLowerCase();
 const matchingStudents=audience==="targeted"?students.filter(student=>student.role==="student"&&
  (!searchTerm||[student.full_name,student.email,student.year_level].some(value=>value?.toLowerCase().includes(searchTerm))))
  .sort((a,b)=>(a.full_name||a.email||"").localeCompare(b.full_name||b.email||"")):[];
 const recipientsSummary=[
  ...yearLevels.filter(year=>selectedYears.includes(year)),
  ...(selectedStudents.length?[selectedStudents.length+" selected student"+(selectedStudents.length===1?"":"s")]:[])
 ].join(", ");

 useEffect(()=>{
  if(!client)return;
  const controller=new AbortController();
  const load=async()=>{
   setLoading(true);
   setLoadError(false);
   try{
    const {data,error}=await feedQuery(client).limit(feedSize+1).abortSignal(controller.signal);
    if(controller.signal.aborted)return;
    if(error)setLoadError(true);
    else{
     setPosts(data.slice(0,feedSize));
     setHasOlder(data.length>feedSize);
    }
   }catch{
    if(!controller.signal.aborted)setLoadError(true);
   }finally{
    if(!controller.signal.aborted)setLoading(false);
   }
  };
  void load();
  return ()=>controller.abort();
 },[client,reload]);

 async function loadOlder(){
  const oldest=posts.at(-1);
  if(!client||!oldest||loadingOlder)return;
  setLoadingOlder(true);
  setOlderError(false);
  try{
   const {data,error}=await feedQuery(client)
    .or(`published_at.lt.${oldest.published_at},and(published_at.eq.${oldest.published_at},id.lt.${oldest.id})`)
    .limit(feedSize+1);
   if(error)throw error;
   setPosts(current=>[...current,...data.slice(0,feedSize).filter(post=>!current.some(existing=>existing.id===post.id))]);
   setHasOlder(data.length>feedSize);
  }catch{
   setOlderError(true);
  }finally{
   setLoadingOlder(false);
  }
 }

 function editDraft(){
  draftId.current=null;
  setPublished(false);
  setPublishError("");
 }

 async function publish(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!client||!canPublish||sending.current||loading||!hasAudience||!title.trim()||!body.trim())return;
  sending.current=true;
  setPublishing(true);
  setPublishError("");
  setPublished(false);
  const id=draftId.current??crypto.randomUUID();
  draftId.current=id;
  const allStudents=audience==="all";
  try{
   const {error}=await client.rpc("publish_announcement",{
    p_id:id,p_title:title.trim(),p_body:body.trim(),p_all_students:allStudents,
    p_year_levels:allStudents?[]:selectedYears,p_student_ids:allStudents?[]:selectedStudents
   });
   if(error){
    setPublishError(error.code==="22023"?"Check that your chosen year levels have students and that each selected student is still available.":"The announcement could not be published. Your draft is still here. Please try again.");
    return;
   }
   draftId.current=null;
   setTitle("");
   setBody("");
   setAudience("");
   setSelectedYears([]);
   setSelectedStudents([]);
   setSearch("");
   setPublished(true);
   setHasOlder(false);
   setOlderError(false);
   setReload(current=>current+1);
  }catch{
   setPublishError("Publishing could not be confirmed. Your draft is still here. Please try again.");
  }finally{
   sending.current=false;
   setPublishing(false);
  }
 }

 return <div className="announcements-page">
  <div className="heading"><h1>Announcements</h1></div>
  {client&&canPublish&&<form className="announcement-card announcement-form" onSubmit={publish}>
   <h2>New announcement</h2>
   <label>Title<input required maxLength={120} value={title} disabled={publishing} onChange={event=>{editDraft();setTitle(event.target.value)}}/></label>
   <label>Message<textarea required maxLength={4000} rows={4} value={body} disabled={publishing} onChange={event=>{editDraft();setBody(event.target.value)}}/></label>
   <fieldset className="announcement-audience" disabled={publishing}>
    <legend>Audience</legend>
    <label className="announcement-choice"><input type="radio" name="announcement-audience" required checked={audience==="all"} onChange={()=>{editDraft();setAudience("all")}}/>All students</label>
    <label className="announcement-choice"><input type="radio" name="announcement-audience" checked={audience==="targeted"} onChange={()=>{editDraft();setAudience("targeted")}}/>Choose year levels or students</label>
    {audience==="all"&&<p className="muted">Visible to every student account, including future sign-ups.</p>}
    {audience==="targeted"&&<div className="announcement-audience-targets">
     <fieldset>
      <legend>Year levels</legend>
      <div className="announcement-year-choices">{yearLevels.map(year=><label key={year} className="announcement-choice">
       <input type="checkbox" checked={selectedYears.includes(year)} onChange={()=>{editDraft();setSelectedYears(current=>toggleSelection(current,year))}}/>{year}
      </label>)}</div>
     </fieldset>
     <fieldset>
      <legend>Specific students</legend>
      <label>Find students<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search by name, email or year"/></label>
      {matchingStudents.length>0?<div className="announcement-student-choices">
       {matchingStudents.map(student=><label key={student.id} className="announcement-choice">
        <input type="checkbox" checked={selectedStudents.includes(student.id)} onChange={()=>{editDraft();setSelectedStudents(current=>toggleSelection(current,student.id))}}/>
        <span>{student.full_name||student.email||"Unnamed student"}{student.full_name&&student.email&&<small>{student.email}</small>}</span>
       </label>)}
      </div>:<p className="muted">{searchTerm?"No matching students.":"No student accounts available."}</p>}
     </fieldset>
     {hasAudience&&<p className="muted" role="status">Audience includes {recipientsSummary}.</p>}
    </div>}
    <p className="muted">All tutors can see every announcement.</p>
   </fieldset>
   <Button type="submit" disabled={loading||loadingOlder||publishing||!hasAudience||!title.trim()||!body.trim()}>{publishing?"Publishing…":"Publish announcement"}</Button>
   {published&&<p role="status">Announcement published.</p>}
   {publishError&&<p role="alert">{publishError}</p>}
  </form>}
  {loading&&<p role="status">Loading announcements…</p>}
  {loadError&&<div role="alert"><p>Announcements could not be loaded.</p><Button variant="outline" onClick={()=>setReload(current=>current+1)}>Try again</Button></div>}
  {!loading&&!loadError&&posts.length===0&&<p className="announcement-card">No announcements yet.</p>}
  {posts.map(post=><article className="announcement-card" key={post.id}>
   <time dateTime={post.published_at}>{formatDate.format(new Date(post.published_at))}</time>
   {canPublish&&<span className="announcement-audience-label">{post.audience_all?"All students":"Targeted audience"}</span>}
   <h2>{post.title}</h2>
   <p>{post.body}</p>
  </article>)}
  {olderError&&<p role="alert">Older announcements could not be loaded.</p>}
  {hasOlder&&!loading&&!loadError&&<Button type="button" variant="outline" disabled={loadingOlder||publishing} onClick={()=>void loadOlder()}>{loadingOlder?"Loading…":olderError?"Retry loading older announcements":"Load older announcements"}</Button>}
 </div>;
}
