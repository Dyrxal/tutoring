"use client";

import {useEffect,useState} from "react";
import {Coins} from "lucide-react";
import {Button} from "@/components/ui/button";
import {StudentAvatar} from "./StudentAvatar";
import {demoShopCredit,purchaseShopItem,readShopCollection,shopBalance,shopItems,type ShopItemId} from "./student-shop";

export default function StudentShop({studentId,onLeaderboard}:{studentId:string;onLeaderboard:()=>void}){
 const storageKey="notation-demo-shop:"+studentId;
 const [collection,setCollection]=useState<ShopItemId[]>([]);
 const [ready,setReady]=useState(false);
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");

 useEffect(()=>{
  function restore(){
   try{
    setCollection(readShopCollection(window.localStorage.getItem(storageKey)));
    setReady(true);
   }catch{
    setReady(false);
    setError("This browser could not open the demo wallet.");
   }
  }
  function sync(event:StorageEvent){
   if(event.key===storageKey||event.key===null)restore();
  }
  restore();
  window.addEventListener("storage",sync);
  return ()=>window.removeEventListener("storage",sync);
 },[storageKey]);

 function buy(item:typeof shopItems[number]){
  setNotice("");
  setError("");
  try{
   const latest=readShopCollection(window.localStorage.getItem(storageKey));
   const result=purchaseShopItem(latest,item.id);
   if(result.status!=="purchased"){
    setCollection(latest);
    setError(result.status==="owned"?"You already own this badge.":"You need more tokens for this badge.");
    return;
   }
   window.localStorage.setItem(storageKey,JSON.stringify(result.collection));
   setCollection(result.collection);
   setNotice(item.name+" added to your collection.");
  }catch{
   setError("The purchase could not be saved. Please try again.");
  }
 }

 const balance=shopBalance(collection);
 return <div className="student-leaderboard student-shop">
  <header className="leaderboard-heading">
   <div><h1>Shop</h1><p>Spend shop tokens on collectible badges.</p></div>
   <span className="leaderboard-week" aria-live="polite"><Coins size={17} aria-hidden="true"/>{ready?`${balance} demo tokens`:"Demo wallet"}</span>
  </header>
  <section className="leaderboard-ranking shop-wallet" aria-labelledby="shop-wallet-heading">
   <div><h2 id="shop-wallet-heading">Demo wallet</h2><p>Your sample first-place finish earned {demoShopCredit} tokens. Purchases are saved in this browser.</p></div>
   <Button variant="outline" onClick={onLeaderboard}>View leaderboard prizes</Button>
  </section>
  <section className="shop-catalogue" aria-labelledby="shop-badges-heading">
   <header><h2 id="shop-badges-heading">Badges</h2><span>{collection.length} owned</span></header>
   <div className="shop-items">
    {shopItems.map(item=>{
     const owned=collection.includes(item.id);
     const affordable=balance>=item.price;
     return <article className="shop-item" key={item.id}>
      <StudentAvatar avatarKey={item.id} name={item.name} size="lg"/>
      <h3>{item.name}</h3>
      <p>{item.description}</p>
      <div className="shop-item-footer">
       <span>{item.price} tokens</span>
       {owned?<strong className="shop-owned">Owned</strong>:<Button size="sm" disabled={!ready||!affordable}
        aria-label={`Buy ${item.name}`} onClick={()=>buy(item)}>{ready&&!affordable?"Not enough tokens":"Buy"}</Button>}
      </div>
     </article>;
    })}
   </div>
  </section>
  {notice&&<p className="shop-feedback" role="status">{notice}</p>}
  {error&&<p className="shop-feedback" role="alert">{error}</p>}
 </div>;
}
