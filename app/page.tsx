"use client";

import {lazy,Suspense,useEffect,useState} from "react";
import type {Session,SupabaseClient} from "@supabase/supabase-js";
import BrandLogo from "./BrandLogo";
import SkeletonScreen from "./SkeletonScreen";
import {authStorageKey,url,key} from "./backend-config";
import {readAuthCallbackError,readRecoveryEntry,recoveryIdentity} from "./password-recovery";

const StudentWorkspace=lazy(()=>import("./StudentWorkspace"));
const TutorWorkspace=lazy(()=>import("./TutorWorkspace"));
const StudentAvatarChooser=lazy(()=>import("./StudentAvatarChooser"));
const PasswordRecovery=lazy(()=>import("./PasswordRecovery"));
const recoveryEntry=typeof window!=="undefined"?readRecoveryEntry(window.location):{requested:false,linkError:false};
const authCallbackError=typeof window!=="undefined"?readAuthCallbackError(window.location):"";
const recoveryStorageKey=`notation-password-recovery:${url||"unconfigured"}`;

const configured=!!url&&!!key;
const workspaceLoading = <div className="auth"><div className="brand"><BrandLogo/></div>
 <div className="auth-card"><SkeletonScreen label="Opening your workspace…" layout="compact" heading/></div>
</div>;

export default function Home(){
 const [client,setClient]=useState<SupabaseClient|null>(null);
 const [busy,setBusy]=useState(false);
 const [restoring,setRestoring]=useState(false);
 async function openAuth(){
  const {db}=await import("./backend-client");
  if(db)setClient(db);
  return db;
 }
 const [session,setSession]=useState<Session|null>(null);
 const [identity,setIdentity]=useState<{id:string;profile:any;error?:string}>();
 const [identityRevision,setIdentityRevision]=useState(0);
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[signup,setSignup]=useState(false),[signupName,setSignupName]=useState(""),[signupYear,setSignupYear]=useState(""),[signupAvatar,setSignupAvatar]=useState("book"),[message,setMessage]=useState("");
 const [recoveryMode,setRecoveryMode]=useState<"request"|"reset"|null>(null),[recoveryEventKey,setRecoveryEventKey]=useState<string|null>(null);
 useEffect(()=>{
  if(!configured)return;
  if(authCallbackError){
   setMessage(authCallbackError);
   const clean=new URL(window.location.href);
   for(const name of ["error","error_code","error_description"])clean.searchParams.delete(name);
   if(new URLSearchParams(clean.hash.slice(1)).has("error"))clean.hash="";
   history.replaceState(null,"",clean.pathname+clean.search+clean.hash);
  }
  if(recoveryEntry.requested)setRecoveryMode("reset");
  function restore(){
   setRestoring(true);
   void openAuth().catch(()=>{setRestoring(false);setMessage("Sign-in could not be loaded. Try again.")});
  }
  try{
   if(recoveryEntry.requested||new URLSearchParams(location.hash.slice(1)).has("access_token")||
    new URLSearchParams(location.search).has("code")||(authStorageKey&&localStorage.getItem(authStorageKey)))restore();
  }catch{restore()}
  const otherTab=(event:StorageEvent)=>{if(event.key===authStorageKey&&event.newValue)restore()};
  window.addEventListener("storage",otherTab);
  return()=>window.removeEventListener("storage",otherTab);
 },[]);
 useEffect(()=>{
  if(!client)return;
  const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
   setSession(session);setRestoring(false);
   if(event==="PASSWORD_RECOVERY"){setRecoveryEventKey(recoveryIdentity(session));setRecoveryMode("reset")}
   if(event==="SIGNED_OUT"){try{sessionStorage.removeItem(recoveryStorageKey)}catch{}}
  });
  return()=>subscription.unsubscribe();
 },[client]);
 const userId=session?.user.id;
 useEffect(()=>{
  if(!client||!userId)return;
  let active=true;
  void client.from("profiles").select("*").eq("id",userId).maybeSingle().then(({data,error})=>{
   if(active)setIdentity({id:userId,profile:data,error:error?.message});
  });
  return()=>{active=false};
 },[client,userId,identityRevision]);
 async function signIn(event:React.FormEvent){
  event.preventDefault();
  if(busy)return;
  setBusy(true);setMessage("");
  try{
   const auth=(client??await openAuth())?.auth;
   if(!auth)throw new Error("Sign-in could not be loaded.");
   const result=signup?await auth.signUp({email,password,options:{emailRedirectTo:window.location.origin+"/",data:{full_name:signupName.trim(),year_level:signupYear||null,avatar_key:signupAvatar}}}):await auth.signInWithPassword({email,password});
   if(result.data.session)setSession(result.data.session);
   setMessage(result.error?.message||(signup?"Check your email to confirm your account.":""));
  }catch(error){setMessage(error instanceof Error?error.message:"Sign-in could not be loaded.")}
  finally{setBusy(false)}
 }
 if(client&&recoveryMode)return <Suspense fallback={<div className="auth"><p role="status">Opening account recovery…</p></div>}><div className="auth"><div className="brand"><BrandLogo/></div><PasswordRecovery client={client} backendUrl={url!} publicKey={key!} mode={recoveryMode} entry={recoveryEntry} eventKey={recoveryEventKey} actorKey={recoveryIdentity(session)} storageKey={recoveryStorageKey} initialEmail={email} onRequestNew={()=>{setRecoveryEventKey(null);setRecoveryMode("request");history.replaceState(null,"",window.location.pathname)}} onClose={notice=>{try{sessionStorage.removeItem(recoveryStorageKey)}catch{}recoveryEntry.token=undefined;setRecoveryEventKey(null);setRecoveryMode(null);setSignup(false);setPassword("");setMessage(notice||"");const current=new URL(window.location.href);current.searchParams.delete("auth");current.hash="";history.replaceState(null,"",current.pathname+current.search)}}/></div></Suspense>;
 if(configured&&!session&&!restoring&&!recoveryMode)return <div className="auth"><div className="brand"><BrandLogo/></div><form className="auth-card" onSubmit={signIn} onFocus={()=>{if(!client)void openAuth().catch(()=>{})}}><span className="eyebrow">WELCOME</span><h1>{signup?"Create an account":"Sign in to learn"}</h1><p>Lessons, practice and progress in one place.</p>{signup&&<><label>Full name<input value={signupName} onChange={e=>setSignupName(e.target.value)} required autoComplete="name"/></label><label>Year level<select value={signupYear} onChange={e=>setSignupYear(e.target.value)} required><option value="">Choose year level</option>{[7,8,9,10,11,12].map(year=><option key={year}>Year {year}</option>)}</select></label><Suspense fallback={<p role="status">Loading avatars…</p>}><StudentAvatarChooser value={signupAvatar} onChange={setSignupAvatar}/></Suspense></>}<label>Email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" required minLength={6} value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="auth-action" type="submit" disabled={busy}>{busy?"Please wait…":signup?"Create account":"Sign in"}</button>{!signup&&<button type="button" className="text-button" onClick={()=>{setMessage("");void openAuth().then(()=>setRecoveryMode("request"),()=>setMessage("Account recovery could not be loaded. Try again."))}}>Forgot password?</button>}<button type="button" className="text-button" onClick={()=>setSignup(!signup)}>{signup?"Already have an account? Sign in":"New here? Create an account"}</button>{message&&<p role="alert" className="notice">{message}</p>}</form></div>;
 if(configured&&(restoring||!session||identity?.id!==userId))return workspaceLoading;
 if(configured&&session&&identity?.error)return <div className="auth"><div className="auth-card">
  <p role="alert">Your account could not be loaded.</p>
  <button className="auth-action" onClick={()=>{setIdentity(undefined);setIdentityRevision(value=>value+1)}}>Try again</button>
  <button className="auth-action auth-secondary" onClick={()=>void client?.auth.signOut()}>Sign out</button>
 </div></div>;
 const Workspace=identity?.profile?.role==="tutor"?TutorWorkspace:StudentWorkspace;
 return <Suspense fallback={workspaceLoading}>
  <Workspace key={userId??"preview"} session={session} profile={identity?.profile}/>
 </Suspense>;
}
