"use client";

import SkeletonScreen from "./SkeletonScreen";
import "./leaderboard.css";
import "./shop.css";
import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Calculator,Check,ClipboardCheck,Coins,Crown,Grid2X2,Lightbulb,MoonStar,NotebookPen,Orbit,Pi,Shapes,Sparkles,Zap,type LucideIcon} from "lucide-react";
import {Button} from "@/components/ui/button";
import {StudentAvatar} from "./StudentAvatar";
import {shopRewardsTable,useEngagementRows,useEngagementSave} from "./engagement-data";
import {localReviewDate,reviewDateLabel} from "./mistake-review";

const categories=["Avatars","Name badges","Name icons","Nameplates"] as const;
type Category=typeof categories[number];
type Style={id:string;label:string;category:Category;icon:LucideIcon;tone:string};
type ShopItem={id:string;template:string;name:string;description:string;points:number;expires_on:string|null;hidden:boolean};
type Reward=ShopItem&Pick<Style,"category"|"icon"|"tone">;

const styles:Style[]=[
 {id:"pi-pilot",label:"Pi Pilot",category:"Avatars",icon:Pi,tone:"violet"},
 {id:"orbit-explorer",label:"Orbit Explorer",category:"Avatars",icon:Orbit,tone:"blue"},
 {id:"pocket-calculator",label:"Pocket Calculator",category:"Avatars",icon:Calculator,tone:"mint"},
 {id:"homework-hero",label:"Homework Hero",category:"Name badges",icon:ClipboardCheck,tone:"mint"},
 {id:"problem-solver",label:"Problem Solver",category:"Name badges",icon:Lightbulb,tone:"gold"},
 {id:"pattern-spotter",label:"Pattern Spotter",category:"Name badges",icon:Shapes,tone:"violet"},
 {id:"golden-spark",label:"Golden Spark",category:"Name icons",icon:Sparkles,tone:"gold"},
 {id:"mini-crown",label:"Mini Crown",category:"Name icons",icon:Crown,tone:"gold"},
 {id:"lightning-stamp",label:"Lightning Stamp",category:"Name icons",icon:Zap,tone:"blue"},
 {id:"graph-paper",label:"Graph Paper",category:"Nameplates",icon:Grid2X2,tone:"mint"},
 {id:"midnight-orbit",label:"Midnight Orbit",category:"Nameplates",icon:MoonStar,tone:"violet"},
 {id:"notebook-rule",label:"Notebook Rule",category:"Nameplates",icon:NotebookPen,tone:"blue"},
];

function RewardPreview({reward}:{reward:Reward}){
 const Icon=reward.icon;
 if(reward.category==="Name badges")return <span className="shop-badge" data-tone={reward.tone}><Icon size={14}/>{reward.name}</span>;
 if(reward.category==="Name icons")return <span className="shop-name-example"><strong>You</strong><Icon className="shop-name-icon" data-tone={reward.tone} size={20}/></span>;
 if(reward.category==="Nameplates")return <span className="shop-mini-plate" data-nameplate={reward.template}><Icon size={19}/><strong>You</strong></span>;
 return <span className="shop-avatar" data-tone={reward.tone}><Icon size={23}/></span>;
}

export default function ShopWorkspace({client,avatarKey,tutor}:{client:SupabaseClient|null;avatarKey?:string|null;tutor:boolean}){
 const data=useEngagementRows<ShopItem>(client,shopRewardsTable);
 const rewards=styles.flatMap(style=>data.rows.filter(item=>item.template===style.id).map(item=>({...style,...item})));
 if(data.loading||data.error)return <div className="student-shop"><header className="shop-heading"><h1>Shop</h1></header>
  {data.error?<><p role="alert">Shop items couldn’t be loaded.</p><Button variant="outline" onClick={data.reload}>Try again</Button></>:<SkeletonScreen label="Loading rewards…" layout="cards"/>}
 </div>;
 return tutor&&client?<ManageShop client={client} rewards={rewards} reload={data.reload}/>:<StudentShop avatarKey={avatarKey} rewards={rewards}/>;
}

function ManageShop({client,rewards,reload}:{client:SupabaseClient;rewards:Reward[];reload:()=>void}){
 const {pending,feedback,save}=useEngagementSave(reload);
 const today=localReviewDate("Australia/Sydney");
 async function submitReward(values:FormData,reward?:Reward){
  const fields={name:String(values.get("name")).trim(),description:String(values.get("description")).trim(),
   points:Number(values.get("points")),template:String(values.get("template")),expires_on:String(values.get("expires_on"))||null};
  return save(()=>reward?client.from(shopRewardsTable).update(fields).eq("id",reward.id).select("id").single():
   client.from(shopRewardsTable).insert(fields),reward?"Shop item updated.":"Item added to the shop.");
 }
 return <div className="student-shop">
  <header className="shop-heading"><h1>Shop</h1><p>Manage the rewards students can try on.</p></header>
  {feedback&&<p className="engagement-feedback" role={feedback.error?"alert":"status"}>{feedback.text}</p>}
  <section className="engagement-controls" aria-label="Manage shop items">
   <details><summary>Add a shop item</summary><RewardForm pending={pending} onSave={submitReward}/></details>
   <ul className="shop-admin-list">{rewards.map(reward=><li key={reward.id}>
    <details>
     <summary><strong>{reward.name}</strong> <span>{reward.points} pts · {reward.hidden?"Hidden":reward.expires_on&&reward.expires_on<today?"Expired":reward.expires_on?`Ends ${reviewDateLabel(reward.expires_on)}`:"Available"}</span></summary>
     <RewardForm reward={reward} pending={pending} onSave={submitReward}/>
    </details>
    <Button size="sm" variant="outline" disabled={pending} aria-label={`${reward.hidden?"Restore":"Hide"} ${reward.name}`} onClick={()=>void save(()=>client.from(shopRewardsTable).update({hidden:!reward.hidden}).eq("id",reward.id).select("id").single(),reward.hidden?"Item restored.":"Item hidden from the shop.")}>{reward.hidden?"Restore":"Hide"}</Button>
   </li>)}</ul>
  </section>
 </div>;
}

function RewardForm({reward,pending,onSave}:{reward?:Reward;pending:boolean;onSave:(values:FormData,reward?:Reward)=>Promise<boolean>}){
 return <form className="shop-admin-form" onSubmit={async event=>{event.preventDefault();const form=event.currentTarget;if(await onSave(new FormData(form),reward)&&!reward)form.reset();}}>
  <label>Item name<input name="name" required maxLength={48} defaultValue={reward?.name}/></label>
  <label>Style<select name="template" defaultValue={reward?.template??styles[0].id}>{styles.map(style=><option key={style.id} value={style.id}>{style.category} · {style.label}</option>)}</select></label>
  <label>Price in points<input name="points" type="number" required min="0" max="1000" defaultValue={reward?.points}/></label>
  <label>Available through (Sydney time)<input name="expires_on" type="date" defaultValue={reward?.expires_on??""}/></label>
  <label className="shop-admin-description">Description<textarea name="description" required maxLength={140} rows={2} defaultValue={reward?.description}/></label>
  <Button size="sm" disabled={pending}>{reward?"Save item":"Add item"}</Button>
 </form>;
}

function StudentShop({avatarKey,rewards}:{avatarKey?:string|null;rewards:Reward[]}){
 const [category,setCategory]=useState<Category|"All rewards">("All rewards");
 const [selected,setSelected]=useState<Partial<Record<Category,Reward>>>({});
 const [announcement,setAnnouncement]=useState("");
 const avatar=selected.Avatars;
 const badge=selected["Name badges"];
 const nameIcon=selected["Name icons"];
 const nameplate=selected.Nameplates;
 const hasSelection=Object.values(selected).some(Boolean);
 const visible=rewards.filter(reward=>category==="All rewards"||reward.category===category);

 function toggleReward(reward:Reward){
  const isSelected=selected[reward.category]?.id===reward.id;
  setSelected(previous=>({...previous,[reward.category]:isSelected?undefined:reward}));
  setAnnouncement(isSelected?`${reward.name} removed from the preview.`:`${reward.name} added to the preview.`);
 }

 return <div className="student-shop">
  <header className="shop-heading">
   <h1>Shop</h1>
   <p>Try on rewards for your profile and leaderboard. Prices are samples.</p>
  </header>
  <div className="shop-layout">
   <aside className="shop-preview" aria-labelledby="shop-preview-heading">
    <header><h2 id="shop-preview-heading">Your leaderboard look</h2><Button variant="ghost" size="sm" disabled={!hasSelection} onClick={()=>{setSelected({});setAnnouncement("Preview reset.")}}>Reset</Button></header>
    <div className="shop-preview-row" data-nameplate={nameplate?.template}>
     {avatar?<RewardPreview reward={avatar}/>:<StudentAvatar avatarKey={avatarKey} size="sm"/>}
     <div className="shop-preview-name"><strong>You {nameIcon&&<nameIcon.icon className="shop-name-icon" data-tone={nameIcon.tone} size={16} aria-label={nameIcon.name}/>}</strong>
      {badge&&<RewardPreview reward={badge}/>}</div>
    </div>
    <p>Try one of each style to see them together.</p>
    <span className="sr-only" role="status">{announcement}</span>
   </aside>
   <section className="shop-catalog" aria-labelledby="shop-catalog-heading">
    <h2 className="sr-only" id="shop-catalog-heading">Browse rewards</h2>
    <div className="shop-filters" role="group" aria-label="Reward categories">
     {(["All rewards",...categories] as const).map(label=><Button key={label} type="button" size="sm" variant="outline"
      aria-pressed={category===label} onClick={()=>setCategory(label)}>{label}</Button>)}
    </div>
    {!visible.length&&<p className="shop-empty">There are no rewards in this category right now.</p>}
    <ul className="shop-rewards">
     {visible.map(reward=>{
      const active=selected[reward.category]?.id===reward.id;
      return <li className="shop-reward" key={reward.id} data-selected={active?"":undefined}>
       <div className="shop-reward-visual" aria-hidden="true"><RewardPreview reward={reward}/></div>
       <h3>{reward.name}</h3><p>{reward.description}</p>
       {reward.expires_on&&<p className="shop-expiry">Available through {reviewDateLabel(reward.expires_on)}</p>}
       <footer><span className="shop-price"><Coins size={15} aria-hidden="true"/> {reward.points} pts</span>
        <Button variant="outline" size="sm" type="button" aria-label={`Try on ${reward.name}`} aria-pressed={active} onClick={()=>toggleReward(reward)}>{active?<><Check size={14} aria-hidden="true"/> On</>:"Try on"}</Button></footer>
      </li>;
     })}
    </ul>
   </section>
  </div>
 </div>;
}
