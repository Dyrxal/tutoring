"use client";

import "./graph-plot.css";
import {useEffect,useId,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {coordinate,curveFromPlot,decodePlot,encodePlot,evaluatePolynomial,plotTargets,type GraphPlotSpec,type Point,type Polynomial} from "./graph-plot";
import MathText from "./MathText";
import {isGraphDraft,usePracticeDraft,type DraftScope} from "./practice-resume";

type Result = {response:string;correct:boolean};
type Props = {
 plot:GraphPlotSpec;
 result?:Result;
 tutor:boolean;
 disabled?:boolean;
 draftScope?:DraftScope;
 explanation:string;
 onAnswer:(response:string)=>Promise<void>;
 onRetry:()=>void;
};

const displayPoint=([x,y]:Point)=>`(${x}, ${y})`;
const samePoint=([x,y]:Point,[a,b]:Point)=>x===a&&y===b;
const tickLabel=(value:number)=>Math.abs(value)>=1e4?value.toExponential().replace("+",""):value;
type Bounds = [xMin:number,xMax:number,yMin:number,yMax:number];

function comparisonBounds(plot:GraphPlotSpec,points:Point[]):Bounds {
 const xs=points.map(point=>point[0]),ys=points.map(point=>point[1]);
 const left=Math.min(0,...xs),right=Math.max(0,...xs),bottom=Math.min(0,...ys),top=Math.max(0,...ys);
 const width=plot.xRange[1]-plot.xRange[0],height=plot.yRange[1]-plot.yRange[0];
 // Use the same zoom on both axes, with room around the outer points.
 const zoom=Math.max(.8,(right-left)/(.8*width),(top-bottom)/(.8*height));
 return [(left+right-width*zoom)/2,(left+right+width*zoom)/2,(bottom+top-height*zoom)/2,(bottom+top+height*zoom)/2];
}

function interpolateAxis(fromMin:number,fromMax:number,toMin:number,toMax:number,progress:number):Point {
 // Ease the visible scale and offset so large zooms also start gently.
 const before=(1-progress)/(fromMax-fromMin),after=progress/(toMax-toMin);
 const scale=before+after,min=(before*fromMin+after*toMin)/scale;
 return [min,min+1/scale];
}

const reducedMotion=()=>window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function useAnimatedBounds([xMin,xMax,yMin,yMax]:Bounds){
 const [bounds,setBounds]=useState<Bounds>([xMin,xMax,yMin,yMax]);
 const current=useRef(bounds);
 useEffect(()=>{
  const from=current.current,to:Bounds=[xMin,xMax,yMin,yMax];
  if(from.every((value,i)=>value===to[i]))return;
  const update=(next:Bounds)=>{current.current=next;setBounds(next)};
  if(reducedMotion()){update(to);return}
  const start=performance.now();
  let frame=requestAnimationFrame(function move(now){
   const progress=Math.min(1,(now-start)/760);
   const eased=(1-Math.cos(Math.PI*progress))/2;
   update(progress===1?to:[
    ...interpolateAxis(from[0],from[1],xMin,xMax,eased),
    ...interpolateAxis(from[2],from[3],yMin,yMax,eased)
   ]);
   if(progress<1)frame=requestAnimationFrame(move);
  });
  return ()=>cancelAnimationFrame(frame);
 },[xMin,xMax,yMin,yMax]);
 return bounds;
}

function ticks(min:number,max:number,baseStep:number){
 const ratio=Math.max(1,(max-min)/(10*baseStep));
 const magnitude=10**Math.floor(Math.log10(ratio));
 const stride=([1,2,5,10].find(value=>value*magnitude>=ratio)??10)*magnitude;
 const step=baseStep*stride,first=Math.ceil(min/step);
 return Array.from({length:Math.floor(max/step)-first+1},(_,i)=>Number(((first+i)*step).toPrecision(10)));
}

export function CoordinateGrid({plot,points,studentCurve,correctCurve,comparison}:{
 plot:Omit<GraphPlotSpec,"coefficients">;
 points:Point[];
 studentCurve:Polynomial|null;
 correctCurve?:Polynomial;
 comparison?:Bounds|null;
}){
 const showAnswer=!!correctCurve;
 const id=useId();
 const [xMin,xMax,yMin,yMax]=useAnimatedBounds(comparison??[...plot.xRange,...plot.yRange]);
 const left=41,right=404,top=16,bottom=262;
 const x=(value:number)=>left+(value-xMin)*(right-left)/(xMax-xMin);
 const y=(value:number)=>bottom-(value-yMin)*(bottom-top)/(yMax-yMin);
 const path=(curve:Polynomial)=>{
  const [a,b]=curve;
  let start=xMin,end=xMax;
  if(a!==0){
   const vertex=-b/(2*a);
   const limit=((a>0?yMax:yMin)-evaluatePolynomial(curve,vertex))/a;
   if(limit<=0)return "";
   const reach=Math.sqrt(limit);
   start=Math.max(start,vertex-reach);end=Math.min(end,vertex+reach);
   if(start>=end)return "";
  }
  const mid=(start+end)/2,first=evaluatePolynomial(curve,start),last=evaluatePolynomial(curve,end);
  const control=2*evaluatePolynomial(curve,mid)-(first+last)/2;
  return `M${x(start)},${y(first)} Q${x(mid)},${y(control)} ${x(end)},${y(last)}`;
 };
 return <figure className="graph-plot-figure">
  <svg viewBox="0 0 428 290" role="img" aria-labelledby={`${id}-title ${id}-desc`}>
   <title id={`${id}-title`}>Coordinate grid</title>
   <desc id={`${id}-desc`}>{points.length?`Your plotted points are ${points.map(displayPoint).join(", ")}.`:"Enter both coordinates to plot each point."}{showAnswer?" The correct graph is shown on the same axes.":""}</desc>
   <defs><clipPath id={`${id}-plot`}><rect x={left} y={top} width={right-left} height={bottom-top}/></clipPath></defs>
   {ticks(xMin,xMax,plot.xStep??1).map(tick=><g key={tick}>
    <line x1={x(tick)} y1={top} x2={x(tick)} y2={bottom} className={tick===0?"graph-plot-axis":"graph-plot-grid"}/>
    <text x={x(tick)} y={bottom+17} textAnchor="middle" className="graph-plot-tick">{tickLabel(tick)}</text>
   </g>)}
   {ticks(yMin,yMax,plot.yStep).map(tick=><g key={tick}>
    <line x1={left} y1={y(tick)} x2={right} y2={y(tick)} className={tick===0?"graph-plot-axis":"graph-plot-grid"}/>
    <text x={left-8} y={y(tick)+4} textAnchor="end" className="graph-plot-tick">{tickLabel(tick)}</text>
   </g>)}
   <text x={right+9} y={y(0)-6} className="graph-plot-axisName">x</text>
   <text x={x(0)+8} y={top+13} className="graph-plot-axisName">y</text>
   <g clipPath={`url(#${id}-plot)`}>
    {correctCurve&&<path className="graph-plot-correctCurve" d={path(correctCurve)} data-curve="correct"/>}
    {studentCurve&&<path className="graph-plot-studentCurve" d={path(studentCurve)} data-curve="student"/>}
   </g>
   {points.filter(([px,py])=>px>=xMin&&px<=xMax&&py>=yMin&&py<=yMax).map(([px,py],i)=>
    <circle key={i} cx={x(px)} cy={y(py)} r="4.8" className="graph-plot-point" data-plotted-point="true"/>)}
  </svg>
  <div className="graph-plot-legend" aria-hidden="true">
   {!showAnswer&&<span><i className="graph-plot-dot"/>Your points</span>}
   {showAnswer&&points.length>0&&<span><i className={studentCurve?"graph-plot-dash":"graph-plot-dot"}/>{studentCurve?"Your curve and points":"Your points"}</span>}
   {showAnswer&&<span><i className="graph-plot-solid"/>Correct graph</span>}
  </div>
 </figure>;
}

export default function GraphPlotPractice({plot,result:savedResult,tutor,disabled=false,draftScope,explanation,onAnswer,onRetry}:Props){
 const id=useId();
 const widget=useRef<HTMLDivElement>(null);
 const submittedHere=useRef(false);
 const targets=plotTargets(plot);
 const {value:draft,edit:setDraft,hasDraft}=usePracticeDraft(draftScope,targets.map(()=>["",""]),(value):value is string[][]=>isGraphDraft(value,targets.length));
 const result=hasDraft?undefined:savedResult;
 useEffect(()=>{
  if(!result||!submittedHere.current)return;
  submittedHere.current=false;
  widget.current?.querySelector("figure")?.scrollIntoView({block:"nearest",behavior:reducedMotion()?"instant":"smooth"});
 },[result]);
 const [busy,setBusy]=useState(false);
 const entered=draft.map(([xText,yText])=>{
  const x=coordinate(xText),y=coordinate(yText);
  return x===null||y===null?null:[x,y] as Point;
 });
 const submitted=result?decodePlot(result.response,targets.length):null;
 const points=submitted||(result||tutor?[]:entered.filter(point=>point!==null));
 const curve=submitted?curveFromPlot(plot,submitted):null;
 const inconsistent=!result?.correct&&curve&&points.some(([x,y])=>Math.abs(evaluatePolynomial(curve,x)-y)>.025);
 const outside=points.some(([x,y])=>x<plot.xRange[0]||x>plot.xRange[1]||y<plot.yRange[0]||y>plot.yRange[1]);
 const expected=targets.map(({point})=>point);
 const comparison=submitted?comparisonBounds(plot,[...submitted,...expected]):null;
 const untakenRoots=expected.slice(0,targets.filter(target=>target.intercept).length);
 const chosenRootMatches=submitted?.slice(0,untakenRoots.length).map(point=>{
  const index=untakenRoots.findIndex(root=>samePoint(point,root));
  if(index<0)return false;
  untakenRoots.splice(index,1);
  return true;
 });
 return <div ref={widget} className="graph-plot-widget" data-graph-plot="true">
  <CoordinateGrid plot={plot} points={points} studentCurve={curve} correctCurve={tutor||result?plot.coefficients:undefined} comparison={comparison}/>
  {!result&&outside&&<p className="graph-plot-hint">Some entered points are outside the grid.</p>}
  {!tutor&&!result&&<form className="graph-plot-form" onSubmit={async event=>{
   event.preventDefault();
   if(disabled||busy||entered.some(point=>point===null))return;
   submittedHere.current=true;
   setBusy(true);
   try{await onAnswer(encodePlot(plot,entered as Point[]))}finally{setBusy(false)}
  }}>
   <p className="graph-plot-hint">Enter an x- and y-coordinate for each point. Use fractions or round to two decimal places if needed.</p>
   <div className="graph-plot-inputs">
    <div className="graph-plot-inputHeader" aria-hidden="true"><span>Key point</span><span>x</span><span>y</span></div>
    {targets.map(({label},i)=><div key={label} className="graph-plot-inputRow" role="group" aria-labelledby={`${id}-label-${i}`}>
     <span id={`${id}-label-${i}`}>{label}</span>
     {["x","y"].map((axis,j)=><input key={axis} aria-label={`${label} ${axis}`} value={draft[i][j]} maxLength={24} disabled={busy||disabled} autoComplete="off"
      onChange={event=>{
       const value=event.currentTarget.value;
       setDraft(draft.map((pair,index)=>index===i?pair.map((old,position)=>position===j?value:old):pair));
      }}/>)}
    </div>)}
   </div>
   <Button type="submit" disabled={busy||disabled||entered.some(point=>point===null)}>{busy?"Saving…":"Submit graph"}</Button>
  </form>}
  {(result||tutor)&&<div className={`feedback ${tutor||result?.correct?"right":"wrong"}`} role="status">
   <strong>{tutor?"Graphing key":result?.correct?"Correct graph":"Compare the graphs"}</strong>
   {submitted&&!curve&&<p>These points do not define a {plot.coefficients[0]?"parabola":"line"}. Check them against the correct graph.</p>}
   {inconsistent&&<p>Some of your points do not fit the dashed curve.</p>}
   <ul className="graph-plot-results">
    {targets.map(({label,point,intercept},i)=>{
     const chosen=submitted?.[i];
     const correct=chosen&&(intercept?chosenRootMatches?.[i]:samePoint(chosen,point));
     return <li key={label}><strong>{label}</strong> <span>{chosen?`Your point ${displayPoint(chosen)} · ${correct?"Correct":intercept?"Check x-intercepts":`Expected ${displayPoint(point)}`}`:displayPoint(point)}</span></li>;
    })}
   </ul>
   {chosenRootMatches?.some(match=>!match)&&<p>Correct x-intercepts {expected.slice(0,chosenRootMatches.length).map(displayPoint).join(", ")}</p>}
   {explanation&&<p><MathText text={explanation}/></p>}
  </div>}
  {result&&!tutor&&<button type="button" className="retry-question" disabled={disabled} onClick={()=>{
   setDraft(submitted?submitted.map(point=>point.map(String)):targets.map(()=>["",""]));
   onRetry();
  }}>Try again</button>}
 </div>;
}
