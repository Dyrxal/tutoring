"use client";

import {useRef,useState,type PointerEvent} from "react";
import {Hand,Pencil,Trash2,Undo2} from "lucide-react";
import {Button} from "@/components/ui/button";

type Point={x:number;y:number};
type Stroke=Point[];
type Gesture=
 | {id:number;mode:"draw";bounds:DOMRect;stroke:Stroke}
 | {id:number;mode:"pan";origin:Point;left:number;top:number};

function drawMark(surface:CanvasRenderingContext2D,point:Point,previous?:Point){
 surface.beginPath();
 surface.fillStyle=surface.strokeStyle="#1c3650";
 if(!previous){
  surface.arc(point.x,point.y,2.25,0,2*Math.PI);
  surface.fill();
  return;
 }
 surface.lineWidth=4.5;
 surface.lineCap="round";
 surface.moveTo(previous.x,previous.y);
 surface.lineTo(point.x,point.y);
 surface.stroke();
}

function penPoint(event:PointerEvent<HTMLCanvasElement>,bounds:DOMRect):Point{
 return {
  x:(event.clientX-bounds.left)*event.currentTarget.width/bounds.width,
  y:(event.clientY-bounds.top)*event.currentTarget.height/bounds.height,
 };
}

export default function QuestionWhiteboard(){
 const canvas=useRef<HTMLCanvasElement>(null);
 const viewport=useRef<HTMLDivElement>(null);
 const strokes=useRef<Stroke[]>([]);
 const gesture=useRef<Gesture|null>(null);
 const [mounted,setMounted]=useState(false);
 const [hasInk,setHasInk]=useState(false);
 const [zoom,setZoom]=useState(100);
 const [panning,setPanning]=useState(false);

 function changeZoom(value:number){
  gesture.current=null;
  setZoom(value);
  if(value<=100)setPanning(false);
 }

 function start(event:PointerEvent<HTMLCanvasElement>){
  if(event.button!==0||gesture.current)return;
  const element=event.currentTarget;
  if(panning&&viewport.current){
   element.setPointerCapture(event.pointerId);
   gesture.current={id:event.pointerId,mode:"pan",origin:{x:event.clientX,y:event.clientY},
    left:viewport.current.scrollLeft,top:viewport.current.scrollTop};
   return;
  }
  const surface=element.getContext("2d");
  if(!surface)return;
  const bounds=element.getBoundingClientRect();
  const point=penPoint(event,bounds);
  const stroke=[point];
  element.setPointerCapture(event.pointerId);
  gesture.current={id:event.pointerId,mode:"draw",bounds,stroke};
  strokes.current.push(stroke);
  drawMark(surface,point);
  setHasInk(true);
 }

 function move(event:PointerEvent<HTMLCanvasElement>){
  const active=gesture.current;
  if(active?.id!==event.pointerId)return;
  if(active.mode==="pan"){
   viewport.current?.scrollTo(active.left+active.origin.x-event.clientX,active.top+active.origin.y-event.clientY);
   return;
  }
  const surface=event.currentTarget.getContext("2d");
  if(!surface)return;
  const point=penPoint(event,active.bounds);
  drawMark(surface,point,active.stroke.at(-1));
  active.stroke.push(point);
 }

 function finish(event:PointerEvent<HTMLCanvasElement>){
  if(gesture.current?.id===event.pointerId)gesture.current=null;
 }

 function revise(clear:boolean){
  const element=canvas.current;
  const surface=element?.getContext("2d");
  if(!element||!surface)return;
  gesture.current=null;
  if(clear)strokes.current=[];
  else strokes.current.pop();
  surface.clearRect(0,0,element.width,element.height);
  for(const stroke of strokes.current){
   stroke.forEach((point,index)=>drawMark(surface,point,stroke[index-1]));
  }
  setHasInk(strokes.current.length>0);
 }

 return <details className="question-whiteboard" onToggle={event=>{if(event.currentTarget.open)setMounted(true)}}>
  <summary><Pencil size={16} aria-hidden="true"/> Whiteboard</summary>
  {mounted&&<div className="question-whiteboard-body">
   <div className="question-whiteboard-tools">
    <Button type="button" size="sm" variant="outline" onClick={()=>revise(false)} disabled={!hasInk}><Undo2 size={15} aria-hidden="true"/> Undo stroke</Button>
    <Button type="button" size="sm" variant="outline" onClick={()=>revise(true)} disabled={!hasInk}><Trash2 size={15} aria-hidden="true"/> Clear board</Button>
   </div>
   <div className="whiteboard-zoom-tools">
    <label>Zoom <input type="range" min={10} max={200} step={10} value={zoom}
     aria-label="Whiteboard zoom" aria-valuetext={`${zoom}%`} onChange={event=>changeZoom(Number(event.target.value))}/><span aria-hidden="true">{zoom}%</span></label>
    <Button type="button" size="sm" variant="outline" disabled={zoom===100} onClick={()=>changeZoom(100)}>Reset zoom</Button>
    <Button type="button" size="sm" variant="outline" disabled={zoom<=100} aria-pressed={panning} onClick={()=>setPanning(value=>!value)}><Hand size={15} aria-hidden="true"/> Pan</Button>
   </div>
   <div className="question-whiteboard-viewport" ref={viewport} role="region" aria-label="Whiteboard viewport" tabIndex={zoom>100?0:undefined}>
    <canvas width={960} height={420} ref={canvas} aria-label="Whiteboard drawing area" data-panning={panning} style={{width:`${zoom}%`}}
     onPointerDown={start} onPointerMove={move} onPointerUp={finish}
     onPointerCancel={finish} onLostPointerCapture={finish}>Draw your working here.</canvas>
   </div>
  </div>}
 </details>;
}
