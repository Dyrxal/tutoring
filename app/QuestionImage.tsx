"use client";
import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";

type Props={client:SupabaseClient|null;path:string|null;alt:string;bucket?:string};

export default function QuestionImage({client,path,alt,bucket="question-images"}:Props){
 const [imageUrl,setImageUrl]=useState<string|null>(null),[error,setError]=useState("");
 useEffect(()=>{let disposed=false,objectUrl:string|null=null;setImageUrl(null);if(!path||!client)return;client.storage.from(bucket).download(path).then(({data,error})=>{if(disposed)return;if(error||!data){setError("This diagram could not be opened.");return}objectUrl=URL.createObjectURL(data);setImageUrl(objectUrl);setError("")});return()=>{disposed=true;if(objectUrl)URL.revokeObjectURL(objectUrl)}},[client,path,bucket]);
 return <div className="question-visual">
  {imageUrl&&<figure><img src={imageUrl} alt={alt||"Question diagram"}/>{alt&&<figcaption>{alt}</figcaption>}</figure>}
  {path&&!imageUrl&&!error&&<p className="muted">Opening diagram…</p>}
  {error&&<p className="image-error" role="alert">{error}</p>}
 </div>
}
