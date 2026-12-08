export type Point = [number, number];
export type Polynomial = [number, number, number];

export type GraphPlotSpec = {
 coefficients: Polynomial;
 xRange: [number, number];
 yRange: [number, number];
 xStep?: number;
 yStep: number;
};

type Target = {label: string; point: Point; intercept?: boolean};
const tidy = (value: number) => Number(value.toFixed(8));
const rounded = (value:number) => Math.sign(value)*Math.round((Math.abs(value)+Number.EPSILON)*100)/100 || 0;

export function evaluatePolynomial([a,b,c]: Polynomial, x: number) {
 return (a*x+b)*x+c;
}

export function plotTargets({coefficients:[a,b,c]}:GraphPlotSpec):Target[] {
 const targets:Target[]=[];
 const addRoot=(x:number)=>targets.push({label:"X-intercept",point:[x,0],intercept:true});
 if(a===0){
  if(b!==0)addRoot(-c/b);
 }else{
  const d=b*b-4*a*c;
  if(d===0)addRoot(-b/(2*a));
  if(d>0){
   const roots=[(-b-Math.sqrt(d))/(2*a),(-b+Math.sqrt(d))/(2*a)].sort((left,right)=>left-right);
   roots.forEach(addRoot);
   targets[0].label="X-intercept 1";
   targets[1].label="X-intercept 2";
  }
 }
 targets.push({label:"Y-intercept",point:[0,c]});
 if(a!==0){
  const x=-b/(2*a);
  targets.push({label:"Turning point",point:[x,evaluatePolynomial([a,b,c],x)]});
 }
 if(a===0&&targets.every(({point})=>rounded(point[0])===0)){
  targets.push({label:"Point at x = 1",point:[1,evaluatePolynomial([a,b,c],1)]});
 }
 return targets.map(target=>({...target,point:[rounded(target.point[0]),rounded(target.point[1])]}));
}

export function fitGraphPlot(coefficients:Polynomial):GraphPlotSpec|null {
 const initial:GraphPlotSpec={coefficients,xRange:[-4,4],yRange:[-4,4],yStep:1};
 const points=plotTargets(initial).map(target=>target.point);
 if(points.some(point=>point.some(value=>!Number.isFinite(value)||Math.abs(value)>1e5)))return null;
 function axis(values:number[]):{range:[number,number];step:number} {
  const min=Math.min(-2,...values),max=Math.max(2,...values);
  const span=(max-min)/8;
  const size=10**Math.floor(Math.log10(span));
  const step=Math.max(1,([1,2,5,10].find(n=>n*size>=span)??10)*size);
  return {range:[Math.floor((min-step/2)/step)*step,Math.ceil((max+step/2)/step)*step],step};
 }
 const x=axis(points.map(point=>point[0])),y=axis(points.map(point=>point[1]));
 return {coefficients,xRange:x.range,yRange:y.range,xStep:x.step,yStep:y.step};
}

export function coordinate(text:string):number|null {
 const value=text.trim().replace(/[−–]/g,"-");
 const fraction=value.match(/^([+-]?\d+)\s*\/\s*([+-]?\d+)$/);
 const number=fraction?Number(fraction[1])/Number(fraction[2]):
  /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)?Number(value):NaN;
 return Number.isFinite(number)&&Math.abs(number)<=1e6?tidy(number):null;
}

export function encodePlot(spec:GraphPlotSpec, points:Point[]) {
 const intercepts=plotTargets(spec).filter(target=>target.intercept).length;
 const roots=points.slice(0,intercepts).sort(([x1,y1],[x2,y2])=>x1-x2||y1-y2);
 return JSON.stringify([...roots,...points.slice(intercepts)].map(([x,y])=>[rounded(x),rounded(y)]));
}

export function decodePlot(response:string,count:number):Point[]|null {
 try {
  const points:unknown=JSON.parse(response);
  if(Array.isArray(points)&&points.length===count&&points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))return points as Point[];
 }catch{}
 return null;
}

export function graphPlotOptions(plot:GraphPlotSpec) {
 return {kind:"short_answer" as const,exact:true,plot,accepted:[encodePlot(plot,plotTargets(plot).map(({point})=>point))]};
}

export function curveFromPlot(spec:GraphPlotSpec,points:Point[]):Polynomial|null {
 const vertex=spec.coefficients[0]!==0?points.at(-1):undefined;
 if(vertex){
  const [vx,vy]=vertex;
  // Use the y-intercept for scale where possible, then the x-intercepts.
  const anchor=points.slice(0,-1).reverse().find(([x,y])=>x!==vx&&y!==vy);
  if(!anchor)return null;
  const a=(anchor[1]-vy)/(anchor[0]-vx)**2;
  return [a,-2*a*vx,a*vx*vx+vy];
 }
 const [p]=points;
 const q=p&&points.find(point=>point[0]!==p[0]);
 if(!p||!q)return null;
 const b=(q[1]-p[1])/(q[0]-p[0]);
 return [0,b,p[1]-b*p[0]];
}
