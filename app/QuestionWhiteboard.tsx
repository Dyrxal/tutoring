"use client";

import {useLayoutEffect,useRef,useState,type PointerEvent} from "react";
import {Hand,Pencil,Trash2,Undo2} from "lucide-react";
import {Button} from "@/components/ui/button";

type Point={x:number;y:number};
type Stroke=Point[];
const boardWidth=960;
const boardHeight=420;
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

function repaint(canvas:HTMLCanvasElement,strokes:Stroke[]){
 const surface=canvas.getContext("2d");
 if(!surface)return;
 surface.clearRect(0,0,canvas.width,canvas.height);
 for(const stroke of strokes){
  stroke.forEach((point,index)=>drawMark(surface,point,stroke[index-1]));
 }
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
 // Keep stroke coordinates in board units. Zooming out exposes more of those units.
 const extent=100/Math.min(zoom,100);
 const surfaceWidth=Math.round(boardWidth*extent);
 const surfaceHeight=Math.round(boardHeight*extent);

 useLayoutEffect(()=>{
  if(canvas.current)repaint(canvas.current,strokes.current);
 },[mounted,surfaceWidth,surfaceHeight]);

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
  if(!element)return;
  gesture.current=null;
  if(clear)strokes.current=[];
  else strokes.current.pop();
  repaint(element,strokes.current);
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
    <label>Zoom <input type="range" min={50} max={200} step={10} value={zoom}
     aria-label="Whiteboard zoom" aria-valuetext={`${zoom}%`} onChange={event=>changeZoom(Number(event.target.value))}/><span aria-hidden="true">{zoom}%</span></label>
    <Button type="button" size="sm" variant="outline" disabled={zoom===100} onClick={()=>changeZoom(100)}>Reset zoom</Button>
    <Button type="button" size="sm" variant="outline" disabled={zoom<=100} aria-pressed={panning} onClick={()=>setPanning(value=>!value)}><Hand size={15} aria-hidden="true"/> Pan</Button>
   </div>
   <div className="question-whiteboard-viewport" ref={viewport} role="region" aria-label="Whiteboard viewport" tabIndex={zoom>100?0:undefined}>
    <canvas width={surfaceWidth} height={surfaceHeight} ref={canvas} aria-label="Whiteboard drawing area" data-panning={panning} style={{width:`${Math.max(zoom,100)}%`}}
     onPointerDown={start} onPointerMove={move} onPointerUp={finish}
     onPointerCancel={finish} onLostPointerCapture={finish}>Draw your working here.</canvas>
   </div>
  </div>}
 </details>;
}
