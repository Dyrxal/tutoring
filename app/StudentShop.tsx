"use client";

import {useState} from "react";
import {Calculator,Check,ClipboardCheck,Coins,Crown,Grid2X2,Lightbulb,MoonStar,NotebookPen,Orbit,Pi,Shapes,Sparkles,Zap,type LucideIcon} from "lucide-react";
import {Button} from "@/components/ui/button";
import {StudentAvatar} from "./StudentAvatar";

const categories=["Avatars","Name badges","Name icons","Nameplates"] as const;
type Category=typeof categories[number];
type Reward={id:string;name:string;category:Category;points:number;icon:LucideIcon;tone:string;description:string};

const rewards:Reward[]=[
 {id:"pi-pilot",name:"Pi Pilot",category:"Avatars",points:40,icon:Pi,tone:"violet",description:"A maths symbol avatar for your profile."},
 {id:"orbit-explorer",name:"Orbit Explorer",category:"Avatars",points:55,icon:Orbit,tone:"blue",description:"A space-themed avatar for your profile."},
 {id:"pocket-calculator",name:"Pocket Calculator",category:"Avatars",points:30,icon:Calculator,tone:"mint",description:"A calculator avatar for your profile."},
 {id:"homework-hero",name:"Homework Hero",category:"Name badges",points:50,icon:ClipboardCheck,tone:"mint",description:"A title beside your leaderboard name."},
 {id:"problem-solver",name:"Problem Solver",category:"Name badges",points:45,icon:Lightbulb,tone:"gold",description:"A title for students who love a challenge."},
 {id:"pattern-spotter",name:"Pattern Spotter",category:"Name badges",points:35,icon:Shapes,tone:"violet",description:"A title for spotting the next step."},
 {id:"golden-spark",name:"Golden Spark",category:"Name icons",points:25,icon:Sparkles,tone:"gold",description:"A sparkle beside your name."},
 {id:"mini-crown",name:"Mini Crown",category:"Name icons",points:60,icon:Crown,tone:"gold",description:"A crown beside your name."},
 {id:"lightning-stamp",name:"Lightning Stamp",category:"Name icons",points:35,icon:Zap,tone:"blue",description:"A lightning bolt beside your name."},
 {id:"graph-paper",name:"Graph Paper",category:"Nameplates",points:45,icon:Grid2X2,tone:"mint",description:"A coordinate grid for your leaderboard row."},
 {id:"midnight-orbit",name:"Midnight Orbit",category:"Nameplates",points:65,icon:MoonStar,tone:"violet",description:"A midnight-blue frame for your leaderboard row."},
 {id:"notebook-rule",name:"Notebook Rule",category:"Nameplates",points:40,icon:NotebookPen,tone:"blue",description:"A lined-paper style for your leaderboard row."},
];

function RewardPreview({reward}:{reward:Reward}){
 const Icon=reward.icon;
 if(reward.category==="Name badges")return <span className="shop-badge" data-tone={reward.tone}><Icon size={14}/>{reward.name}</span>;
 if(reward.category==="Name icons")return <span className="shop-name-example"><strong>You</strong><Icon className="shop-name-icon" data-tone={reward.tone} size={20}/></span>;
 if(reward.category==="Nameplates")return <span className="shop-mini-plate" data-nameplate={reward.id}><Icon size={19}/><strong>You</strong></span>;
 return <span className="shop-avatar" data-tone={reward.tone}><Icon size={23}/></span>;
}

export default function StudentShop({avatarKey}:{avatarKey?:string|null}){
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
    <div className="shop-preview-row" data-nameplate={nameplate?.id}>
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
     {(["All rewards",...categories] as const).map(label=><Button key={label} type="button" size="sm" variant={category===label?"default":"outline"}
      aria-pressed={category===label} onClick={()=>setCategory(label)}>{label}</Button>)}
    </div>
    <ul className="shop-rewards">
     {visible.map(reward=>{
      const active=selected[reward.category]?.id===reward.id;
      return <li className="shop-reward" key={reward.id} data-selected={active?"":undefined}>
       <div className="shop-reward-visual" aria-hidden="true"><RewardPreview reward={reward}/></div>
       <h3>{reward.name}</h3><p>{reward.description}</p>
       <footer><span className="shop-price"><Coins size={15} aria-hidden="true"/> {reward.points} pts</span>
        <Button variant="outline" size="sm" type="button" aria-label={`Try on ${reward.name}`} aria-pressed={active} onClick={()=>toggleReward(reward)}>{active?<><Check size={14} aria-hidden="true"/> On</>:"Try on"}</Button></footer>
      </li>;
     })}
    </ul>
   </section>
  </div>
 </div>;
}
