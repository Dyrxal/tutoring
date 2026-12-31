import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {createClient} from '@supabase/supabase-js';
import {createServer} from 'vite';

const server=await createServer({configFile:false,root:process.cwd(),logLevel:'silent',appType:'custom',server:{middlewareMode:true,ws:false,watch:null},optimizeDeps:{noDiscovery:true}});
test.after(()=>server.close());
const data=await server.ssrLoadModule('/app/workspace-data.ts');
const {scheduledLessonIds}=await server.ssrLoadModule('/app/review-lessons.ts');

/** A real Supabase client whose requests are answered by `reply(url)`. */
function client(reply){
 const urls=[];
 const fetch=async input=>{
  const url=new URL(typeof input==='string'?input:input.url);urls.push(url);
  const body=reply(url,urls);
  return body instanceof Response?body:new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});
 };
 return {urls,db:createClient('https://example.test','key',{global:{fetch},auth:{persistSession:false,autoRefreshToken:false}})};
}
const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

test('later pages send the same filters as the first, so long ID lists never outgrow the URL limit',async()=>{
 const ids=Array.from({length:75},(_,i)=>uuid(i));
 const readers={
  questionIndex:db=>data.questionIndex(db,ids),
  focusedAttempts:db=>data.focusedAttempts(db,ids,uuid(1)),
  lessonPracticeAttempts:db=>data.lessonPracticeAttempts(db,ids[0],uuid(1)),
  selectedPracticeAttempts:db=>data.selectedPracticeAttempts(db,ids,uuid(1)),
  lessonProgress:db=>data.lessonProgress(db,uuid(1),ids),
 };
 for(const [name,read] of Object.entries(readers)){
  const {db,urls}=client((url,all)=>Array.from({length:all.length<4?500:3},(_,i)=>({id:i})));
  assert.equal((await read(db)).length,1503,name);
  assert.deepEqual(urls.map(url=>url.searchParams.get('offset')),['0','500','1000','1500'],name);
  const filters=urls.map(url=>{url.searchParams.delete('offset');return url.search});
  assert.equal(new Set(filters).size,1,`${name} changes its filters between pages`);
  assert.equal(new Set(urls[0].searchParams.keys()).size,[...urls[0].searchParams.keys()].length,`${name} repeats a filter`);
 }
});

test('mistake review loads only lessons holding scheduled questions, after past mistakes are scheduled',async()=>{
 const lessons=[uuid(1),uuid(2),uuid(3)];
 const {db,urls}=client(url=>url.pathname.endsWith('initialise_mistake_reviews')?{timezone:'Australia/Melbourne'}:
  url.pathname.endsWith('mistake_review_schedules')?[{question_id:uuid(10)},{question_id:uuid(11)}]:
  [{id:uuid(10),lesson_id:uuid(3)},{id:uuid(11),lesson_id:uuid(9)}]);
 assert.deepEqual(await scheduledLessonIds(db,uuid(5),lessons),[uuid(3)]);
 assert.deepEqual(urls.map(url=>url.pathname.split('/').pop()),['initialise_mistake_reviews','mistake_review_schedules','questions']);
 assert.equal(urls[1].searchParams.get('student_id'),`eq.${uuid(5)}`);
});

test('mistake review falls back to every lesson when the schedule cannot be read',async()=>{
 const lessons=[uuid(1),uuid(2)];
 const {db}=client(()=>new Response('{"message":"unavailable"}',{status:400,headers:{'content-type':'application/json'}}));
 assert.deepEqual(await scheduledLessonIds(db,uuid(5),lessons),lessons);
});

test('saving inside a lesson refreshes that lesson, not every student and course',()=>{
 const page=fs.readFileSync('app/Workspace.tsx','utf8');
 const body=name=>{const start=page.indexOf(` async function ${name}(`);assert(start>0,name);return page.slice(start,page.indexOf('\n async function ',start+1))};
 for(const name of ['saveQuestion','uploadQuestionImage','removeQuestionImage','saveVideo','uploadResource'])assert(!/\bload\(/.test(body(name)),name);
 for(const name of ['saveVideo','uploadResource'])assert(body(name).includes('refreshLesson(l.id'),name);
 assert(page.includes('if(openLessonId.current===id)setLessonRevision'),'a late save must not reload a different open lesson');
 assert(page.includes('if(loadsRunning.current)void load(undefined,true)'),'a save must outlast a reload that started before it');
 // Creating a course enrols matching students in the database, so it still reloads everything.
 assert(body('addCourse').includes('await load()'));
});
