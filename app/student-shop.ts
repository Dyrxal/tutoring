export const weeklyShopPrizes = [30, 20, 10] as const;
export const demoShopCredit = weeklyShopPrizes[0];

export const shopItems = [
 {id:"rocket", name:"Rocket badge", description:"For launching into a new challenge.", price:20},
 {id:"owl", name:"Owl badge", description:"For taking the time to think things through.", price:15},
 {id:"star", name:"Star badge", description:"For showing up and giving it a go.", price:10},
] as const;

export type ShopItemId = typeof shopItems[number]["id"];

export function readShopCollection(raw:string|null):ShopItemId[]{
 try{
  const entries:unknown=JSON.parse(raw??"[]");
  if(!Array.isArray(entries))return [];
  const collection=shopItems.filter(item=>entries.includes(item.id));
  if(collection.reduce((spent,item)=>spent+item.price,0)>demoShopCredit)return [];
  return collection.map(item=>item.id);
 }catch{
  return [];
 }
}

export function shopBalance(collection:readonly ShopItemId[]){
 return demoShopCredit-shopItems.reduce((spent,item)=>spent+(collection.includes(item.id)?item.price:0),0);
}

export function purchaseShopItem(collection:ShopItemId[],itemId:ShopItemId){
 const item=shopItems.find(entry=>entry.id===itemId);
 if(!item)return {status:"unavailable" as const,collection};
 if(collection.includes(item.id))return {status:"owned" as const,collection};
 if(shopBalance(collection)<item.price)return {status:"insufficient" as const,collection};
 return {status:"purchased" as const,collection:[...collection,item.id]};
}
