"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {createClient,type SupabaseClient,type UserAttributes} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";

type Props={
 client:SupabaseClient;
 backendUrl:string;
 publicKey:string;
 userId:string;
};
type Request={action:"code"}|{action:"change";attributes:UserAttributes};

function passwordError(code?:string){
 switch(code){
  case "weak_password":return "Choose a stronger password.";
  case "same_password":return "Choose a password different from your current one.";
  case "current_password_mismatch":return "Your current password is incorrect.";
  case "reauthentication_not_valid":
  case "otp_expired":return "The verification code is invalid or expired. Try again or request a new code.";
  case "over_email_send_rate_limit":
  case "over_request_rate_limit":return "Too many requests. Wait a moment and try again.";
  case "session_not_found":
  case "session_expired":return "Your session ended. Sign in again to change your password.";
  default:return "The password change could not be confirmed. Please try again.";
 }
}

export default function AccountPasswordForm({client,backendUrl,publicKey,userId}:Props){
 const [password,setPassword]=useState(""),[confirm,setConfirm]=useState("");
 const [currentPassword,setCurrentPassword]=useState(""),[requiresCurrent,setRequiresCurrent]=useState(false);
 const [code,setCode]=useState(""),[requiresCode,setRequiresCode]=useState(false),[codeSent,setCodeSent]=useState(false);
 const [busy,setBusy]=useState<"change"|"code"|null>(null);
 const [error,setError]=useState(""),[status,setStatus]=useState("");
 const active=useRef(false),pending=useRef(false);

 useEffect(()=>{
  active.current=true;
  return ()=>{active.current=false};
 },[]);

 async function submit(request:Request){
  const {action}=request;
  if(pending.current)return;
  pending.current=true;
  setBusy(action);
  setError("");
  setStatus("");
  try{
   const before=await client.auth.getSession();
   const session=before.data.session;
   if(!active.current)return;
   if(before.error||session?.user.id!==userId){
    setError(passwordError("session_not_found"));
    return;
   }

   // Bind the request to this account, even if another tab switches the shared session.
   const scoped=createClient(backendUrl,publicKey,{auth:{
    persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,
    storageKey:"notation-account-password-"+crypto.randomUUID(),
   }});
   try{
    const setup=await scoped.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});
    const current=await client.auth.getSession();
    if(!active.current)return;
    if(setup.error||setup.data.user?.id!==userId||current.error||current.data.session?.user.id!==userId){
     setError(passwordError("session_not_found"));
     return;
    }

    if(request.action==="code"){
     const response=await scoped.auth.reauthenticate();
     if(!active.current)return;
     if(response.error){
      setError(response.error.code?.startsWith("over_")?passwordError(response.error.code):"The verification code could not be sent. Please try again.");
      return;
     }
     setCode("");
     setCodeSent(true);
     setStatus("Verification code sent to your email.");
     return;
    }

    const response=await scoped.auth.updateUser(request.attributes);
    if(!active.current)return;
    if(response.error){
     const code=response.error.code;
     if(code==="reauthentication_needed"||code==="reauth_nonce_missing"){
      setRequiresCode(true);
      setCodeSent(false);
      setError("Verify your account by email to change your password.");
     }else if(code==="current_password_required"||code==="current_password_mismatch"){
      setRequiresCurrent(true);
      setCurrentPassword("");
      setError(code==="current_password_required"?"Enter your current password to confirm the change.":passwordError(code));
     }else setError(passwordError(code));
     return;
    }
    setPassword("");
    setConfirm("");
    setCurrentPassword("");
    setRequiresCurrent(false);
    setCode("");
    setRequiresCode(false);
    setCodeSent(false);
    setStatus("Password changed.");
   }finally{
    await scoped.auth.dispose();
   }
  }catch{
   if(active.current)setError(action==="code"?"The verification code could not be sent. Please try again.":passwordError());
  }finally{
   pending.current=false;
   if(active.current)setBusy(null);
  }
 }

 function changePassword(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(pending.current||requiresCode&&!codeSent)return;
  if(password!==confirm){
   setStatus("");
   setError("Passwords do not match.");
   return;
  }

  void submit({action:"change",attributes:{
   password,
   ...(requiresCurrent?{current_password:currentPassword}:{}),
   ...(requiresCode?{nonce:code.trim()}:{}),
  }});
 }

 function edit(){
  setError("");
  setStatus("");
 }

 return <form className="student-profile-editor" aria-labelledby="change-password-heading" onSubmit={changePassword}>
  <h2 id="change-password-heading">Change password</h2>
  {requiresCurrent&&<label>Current password<input type="password" autoComplete="current-password" required value={currentPassword}
   disabled={!!busy} onChange={event=>{edit();setCurrentPassword(event.target.value)}}/></label>}
  <label>New password<input type="password" autoComplete="new-password" minLength={6} required value={password}
   disabled={!!busy} onChange={event=>{edit();setPassword(event.target.value)}}/></label>
  <label>Retype new password<input type="password" autoComplete="new-password" minLength={6} required value={confirm}
   disabled={!!busy} onChange={event=>{edit();setConfirm(event.target.value)}}/></label>
  {requiresCode&&<>
   <Button type="button" variant="outline" className="justify-self-start" disabled={!!busy} onClick={()=>void submit({action:"code"})}>
    {busy==="code"?"Sending…":codeSent?"Send a new code":"Send verification code"}
   </Button>
   {codeSent&&<label>Verification code<input autoComplete="one-time-code" inputMode="numeric" required value={code}
    disabled={!!busy} onChange={event=>{edit();setCode(event.target.value)}}/></label>}
  </>}
  {error&&<p role="alert">{error}</p>}
  {status&&<p role="status">{status}</p>}
  <Button type="submit" className="justify-self-start" disabled={!!busy||requiresCode&&!codeSent}>
   {busy==="change"?"Changing password…":"Change password"}
  </Button>
 </form>;
}
