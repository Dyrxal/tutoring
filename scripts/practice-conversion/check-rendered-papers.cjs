const {createRequire}=require('node:module');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const repo=process.env.QA_REPO||path.resolve(__dirname,'../..');
const input=process.argv[2];
if (!input) throw Error('Pass the directory containing unpublished local paper fixtures');
const requireApp=createRequire(path.join(repo,'package.json'));
const ts=requireApp('typescript');
const react=requireApp('react');
const render=requireApp('react-dom/server').renderToStaticMarkup;

require.extensions['.ts']=require.extensions['.tsx']=(module,file)=>{
  const source=fs.readFileSync(file,'utf8').replaceAll('@/',''+repo+'/');
  module._compile(ts.transpile(source,{
    target:ts.ScriptTarget.ES2022,
    module:ts.ModuleKind.CommonJS,
    jsx:ts.JsxEmit.ReactJSX,
    esModuleInterop:true
  }),file);
};
require.extensions['.css']=()=>{};
const {AnswerSheet}=requireApp('./app/TestSheets.tsx');
const rows=fs.readdirSync(input).filter(f=>/y(?:9|10)-(?:ct|ch|kc)[a-z0-9-]+\.json$/i.test(f)).flatMap(f=>JSON.parse(fs.readFileSync(path.join(input,f))));
assert(rows.length>0,'No converted data under '+input);
let totalGroups=0,totalParts=0;
function sampleAnswer({display}) {
  if (display.plot) return JSON.stringify(display.plot.points.map(() => ["0", "0"]));
  if (display.entryTable) return JSON.stringify(
    display.entryTable.flat().filter(cell => cell === null).map(() => "0")
  );
  if (display.options) return display.options[0].id;
  return 'Sample response';
}
for(const paper of rows){
 assert(paper.questions?.length>0, 'Missing questions on '+paper.title);
 const labels=new Set();
 const starts=[];
 paper.questions.forEach((question,i)=>{
   const {label,marks,display}=question;
   assert(!labels.has(label)&&Number.isInteger(marks)&&marks>0,`${paper.title} invalid or duplicate part ${label}`);
   labels.add(label);
   assert(display&&typeof display.prompt==='string'&&display.prompt.trim(),`${paper.title} missing prompt ${label}`);
   if(display.stem!==undefined)starts.push(i);
   for(const asset of [display.assets??[],display.groupAssets??[]].flat()){
     assert(asset.src.startsWith('/practice-test-assets/')&&asset.alt.trim(),`${paper.title} inaccessible diagram ${label}`);
     assert(fs.statSync(path.join(repo,'public',asset.src)).size>0,`${paper.title} missing diagram asset ${label}`);
   }
 });
 assert.equal(starts[0],0,`${paper.title} needs a group start at position zero`);
 for(const [g,i] of starts.entries()){
   global.localStorage={getItem:()=>JSON.stringify({id:'qa-only',answers:paper.questions.map((part,j)=>j<i?sampleAnswer(part):'')})};
   const html=render(react.createElement(AnswerSheet,{paper,history:[],studentId:'qa-student'}));
   assert(!html.includes('katex-error'),`${paper.title} question ${g+1} has invalid maths markup`);
   assert(new RegExp('aria-label="Question '+(g+1)+', [^"]+"[^>]*aria-current="step"').test(html),`${paper.title} question ${g+1} did not select an active question`);
   const parts=paper.questions.slice(i,starts[g+1]);
   for(const part of parts){
     assert(html.includes(part.label),`${paper.title} question ${g+1} missed ${part.label}`);
   }
   totalParts+=parts.length;
 }
 totalGroups+=starts.length;
}
console.log(`Rendered ${rows.length} papers across ${totalGroups} question groups and ${totalParts} answer parts.`);
