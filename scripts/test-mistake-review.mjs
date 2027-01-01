import ts from 'typescript';import fs from 'node:fs';import vm from 'node:vm';import path from 'node:path';import {createRequire} from 'node:module';import assert from 'node:assert/strict';import test from 'node:test';import {webcrypto} from 'node:crypto';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url),cache=new Map();
function load(file,selectedStudent=null){file=path.resolve(file);const key=file+selectedStudent;if(cache.has(key))return cache.get(key);const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,Intl,Date,require:name=>{if(name==='react'&&selectedStudent&&file.endsWith('TutorAnalytics.tsx'))return {...React,useState:initial=>React.useState(initial===null?selectedStudent:initial)};if(name==='@/components/ui/button')return {Button:({variant,...props})=>React.createElement('button',props)};if(name==='@/components/ui/progress')return {Progress:({value})=>React.createElement('progress',{value,max:100})};if(name==='./MathText')return {__esModule:true,default:({text})=>React.createElement('span',null,text)};if(name==='./QuestionImage')return {__esModule:true,default:()=>null};if(name.startsWith('.')){const base=path.resolve(path.dirname(file),name);if(name.endsWith('.json'))return {default:JSON.parse(fs.readFileSync(base,'utf8'))};return load(fs.existsSync(base+'.ts')?base+'.ts':base+'.tsx')}return require(name)}});cache.set(key,exports);return exports}
const api=load('app/mistake-review.ts'),restore=load('app/restore-answers.ts').restoreAnswers,ui=load('app/MistakeReview.tsx'),source=fs.readFileSync('app/MistakeReview.tsx','utf8'),sql=fs.readFileSync('supabase/migrations/20261013_mistake_review_1a.sql','utf8');
const schedule=(question_id='q',overrides={})=>({student_id:'s',question_id,timezone:'Australia/Melbourne',stage:0,next_due:'2026-10-13',last_scheduled_date:null,help_used_on:null,revision:1,created_at:'2026-10-12T02:00:00Z',updated_at:'2026-10-12T02:00:00Z',...overrides});
const attempt=(id,context,correct,overrides={})=>({id,student_id:'s',question_id:'q',selected_index:correct?1:0,is_correct:correct,response_text:null,attempted_at:'2026-10-12T02:00:00Z',attempt_context:context,review_help_used:false,review_local_date:'2026-10-12',...overrides});
const question={id:'q',prompt:'Calculate 4 − (−11).',options:['−15','15','7','−7'],correct_index:1,explanation:'Subtracting a negative is adding.'},lesson={id:api.reviewPilotLessonId,title:'1A Integer operations',notes:'Existing key ideas',worked_example:'Existing example',video_url:null,questions:[question]};

test('review counts use one persisted timezone and handle UTC/local dates and daylight-saving boundaries',()=>{
 assert.equal(api.localReviewDate('Australia/Melbourne',new Date('2026-10-12T13:30:00Z')),'2026-10-13');
 assert.equal(api.localReviewDate('UTC',new Date('2026-10-12T13:30:00Z')),'2026-10-12');
 assert.equal(api.localReviewDate('Australia/Melbourne',new Date('2026-10-03T13:59:59Z')),'2026-10-03');
 assert.equal(api.localReviewDate('Australia/Melbourne',new Date('2026-10-03T14:00:00Z')),'2026-10-04');
 assert.equal(api.localReviewDate('invalid',new Date('2026-10-12T13:30:00Z')),'2026-10-13');
});
test('queues isolate students and accessible questions; overdue counts, order and latest revisions survive reopening',()=>{
 const rows=[schedule('q',{next_due:'2026-10-14'}),schedule('q',{revision:2,next_due:'2026-10-13'}),schedule('older',{next_due:'2026-09-01'}),schedule('future',{next_due:'2026-10-20'}),schedule('foreign',{student_id:'other'}),schedule('unavailable')],before=JSON.stringify(rows);
 const queue=api.reviewQueue(rows,'s',['q','older','future'],'Australia/Melbourne',new Date('2026-10-13T00:00:00Z'));assert.deepEqual(Array.from(queue.due,row=>row.question_id),['older','q']);assert.equal(queue.future.length,1);assert.equal(queue.due[1].revision,2);assert.equal(JSON.stringify(rows),before);
 const updated=api.mergeReviewSchedule(rows,schedule('q',{revision:3,stage:1,next_due:'2026-10-16'}));assert.equal(api.reviewQueue(updated,'s',['q'],'Australia/Melbourne',new Date('2026-10-13T00:00:00Z')).due.length,0);assert.equal(api.mergeReviewSchedule(updated,schedule('q',{revision:1,next_due:'2026-10-13'})),updated);
});
test('future reviews have no arbitrary daily cap or mutation when selected for early practice',()=>{
 const rows=Array.from({length:120},(_,i)=>schedule(`q${i}`,{next_due:'2026-10-20'})),before=JSON.stringify(rows),queue=api.reviewQueue(rows,'s',rows.map(row=>row.question_id),'Australia/Melbourne',new Date('2026-10-13T00:00:00Z'));assert.equal(queue.future.length,120);assert.equal(JSON.stringify(rows),before);assert(source.includes('Math.min(5,ids.length)'));assert(source.includes('session.batchEnd+5'));assert(source.includes('Bring selected questions forward to today'));
});
test('lesson answer restoration ignores even newer correct review attempts and retains legacy responses',()=>{
 const legacy=attempt('old',undefined,false),review=attempt('new','scheduled_review',true,{attempted_at:'2026-10-13T02:00:00Z'});assert.equal(restore([question],[legacy,review],'s').answers.q,0);
 const typed={id:'typed',options:{kind:'short_answer',accepted:['5.00'],exact:true}},lessonAttempt=attempt('typed-old','lesson',false,{question_id:'typed',response_text:'5'}),reviewAttempt=attempt('typed-review','early_practice',true,{question_id:'typed',response_text:'5.00',attempted_at:'2026-10-14T02:00:00Z'});assert.equal(restore([typed],[lessonAttempt,reviewAttempt],'s').shortAnswers.typed.response,'5');
});
test('review summary uses first scheduled attempts; retries/early attempts and foreign students do not inflate retention',()=>{
 const history=[attempt('a','scheduled_review',false,{review_local_date:'2026-10-12'}),attempt('b','review_retry',true),attempt('c','early_practice',true),attempt('d','scheduled_review',false,{review_local_date:'2026-10-13'}),attempt('e','scheduled_review',true,{question_id:'q2'}),attempt('f','scheduled_review',true,{student_id:'other'}),attempt('g','lesson',true)];const result=api.reviewSummary([schedule()],history,'s',['q','q2'],'Australia/Melbourne',new Date('2026-10-13T00:00:00Z'));assert.equal(result.scheduled.length,3);assert.equal(result.accuracy,33);assert.equal(result.repeated.length,1);assert.equal(result.repeated[0].dates,2);assert.equal(result.history.length,5);
});
test('student dashboard and question render existing help, empty controls, context and precision-sensitive answer fields',()=>{
 const dashboard=renderToStaticMarkup(React.createElement(ui.default,{client:null,studentId:'s',entries:[{courseId:'c',courseTitle:'Year 9',chapterId:'m',chapterTitle:'Chapter 1',lesson}],onOpenLesson:()=>{},onSaved:()=>{}}));assert(dashboard.includes('Practise my mistakes'));assert(dashboard.includes('Review is optional'));assert(dashboard.includes('No questions are scheduled yet'));
 const card=renderToStaticMarkup(React.createElement(ui.ReviewQuestionCard,{client:{},studentId:'s',question,schedule:schedule(),lesson,courseTitle:'Year 9',chapterTitle:'Chapter 1',early:true,onBusy:()=>{},onSaved:()=>{},onNext:()=>{},onOpenLesson:()=>{},onReload:async()=>true}));assert(card.includes('EARLY PRACTICE'));assert(card.includes('Existing key ideas'));assert(card.includes('Existing example'));assert(!card.includes('Answer: B.'));assert(!card.includes('Mark Complete'));
 const short={...question,options:{kind:'short_answer',accepted:['5.00'],exact:true}};const html=renderToStaticMarkup(React.createElement(ui.ReviewQuestionCard,{client:{},studentId:'s',question:short,schedule:schedule(),lesson:{...lesson,questions:[short]},courseTitle:'Year 9',chapterTitle:'Chapter 1',early:false,onBusy:()=>{},onSaved:()=>{},onNext:()=>{},onOpenLesson:()=>{},onReload:async()=>true}));assert(html.includes('Your answer'));assert(html.includes('Check answer'));assert(!html.includes('Accepted answer:'));assert(html.includes('value=""'));
});
test('tutor lesson analytics exclude reviews while the pilot summary is confined to an enrolled student profile',()=>{
 const Analytics=load('app/TutorAnalytics.tsx').default,props={students:[{id:'s',role:'student',full_name:'Student',email:'s@example.test'}],courses:[{id:'course',title:'Year 9',modules:[{id:'m',title:'Chapter 1',position:0,lessons:[{...lesson,position:0}]}]}],enrolments:[{student_id:'s',course_id:'course'}],progressRecords:[],attempts:[attempt('old','lesson',false),attempt('review','scheduled_review',true)]};
 const markup=renderToStaticMarkup(React.createElement(Analytics,props));assert(markup.includes('0%'));assert(!markup.includes('50%'));assert(markup.includes('1 of 1 attempts'));
 const Selected=load('app/TutorAnalytics.tsx','s').default,profile=renderToStaticMarkup(React.createElement(Selected,{...props,client:{},tutorId:'t'}));assert(profile.includes('Spaced review'));assert(profile.includes('No deadlines')===false);assert(profile.includes('Core 1 / 8'));
 const unassigned=renderToStaticMarkup(React.createElement(Selected,{...props,enrolments:[],client:{},tutorId:'t'}));assert(!unassigned.includes('Spaced review'));
});
test('review API keeps stable IDs and revisions and never sends client-controlled marking or review context',async()=>{
 const calls=[],action={id:'stable',studentId:'s',questionId:'q',selectedIndex:null,responseText:'5.00',helpUsed:false,revision:3,questionState:{prompt:question.prompt,options:question.options,correct_index:question.correct_index,explanation:question.explanation}},saved={attempt:attempt('stable','scheduled_review',true),schedule:schedule('q',{revision:4})},client={rpc:async(name,args)=>{calls.push({name,args});if(calls.length===1)return {data:null,error:{message:'Network lost'}};return {data:saved,error:null}}};
 await assert.rejects(api.saveReview(client,action),/Network lost/);assert.equal((await api.saveReview(client,action)).attempt.id,'stable');assert.deepEqual(calls[0],calls[1]);assert.equal(calls[0].args.p_revision,3);assert.equal(calls[0].args.p_student_id,'s');assert(!('is_correct' in calls[0].args));assert(!('attempt_context' in calls[0].args));
 const missing={rpc:async()=>({data:null,error:{code:'PGRST202'}})};await assert.rejects(api.initialiseReviews(missing,'s','Australia/Melbourne'),/one-time database setup/);
});

test('setup errors retain the actual database code/message so a completed migration is diagnosable',()=>{
 const error=new api.ReviewError({code:'PGRST202',message:'Could not find public.initialise_mistake_reviews in the schema cache'});assert.equal(error.code,'PGRST202');assert(error.detail.includes('initialise_mistake_reviews'));assert(error.detail.includes('schema cache'));assert(error.message.includes('one-time database setup'));
 const source=fs.readFileSync('app/MistakeReview.tsx','utf8'),hook=fs.readFileSync('app/use-mistake-reviews.ts','utf8'),diagnostic=fs.readFileSync('supabase/diagnostics/mistake_review_setup.sql','utf8');assert(source.includes('Error details for your tutor'));assert(hook.includes('e instanceof ReviewError?e.detail'));assert(diagnostic.includes("notify pgrst,'reload schema'"));assert(diagnostic.includes('public.submit_mistake_review(uuid,uuid,uuid,integer,text,boolean,bigint,jsonb)'));assert(!/\b(drop table|delete from|truncate|update public|insert into)\b/i.test(diagnostic));
});
test('schedule history fetch paginates beyond row limits and filters the student',async()=>{
 const calls=[],client={from:table=>{assert.equal(table,'mistake_review_schedules');const chain={select:()=>chain,eq:(key,value)=>{calls.push([key,value]);return chain},order:()=>chain,range:async offset=>({data:offset===0?Array.from({length:500},(_,i)=>schedule(String(i))):[schedule('last')],error:null})};return chain}};assert.equal((await api.fetchReviewSchedules(client,'s')).length,501);assert.deepEqual(calls,[['student_id','s'],['student_id','s']]);
});
function harness(save){const state={result:null,saving:false,error:'',chosen:null,busy:false,confirmed:[]},context={studentId:'s',q:question,schedule:schedule(),result:null,lock:{current:false},alive:{current:true},pending:{current:null},lastPayload:{current:null},supportUsed:{current:false},crypto:webcrypto,ReviewError:api.ReviewError,client:{},saveReview:save,setSaving:v=>state.saving=v,onBusy:v=>state.busy=v,setError:v=>state.error=v,setConflict:v=>state.conflict=v,setChosen:v=>state.chosen=v,setResult:v=>{state.result=v;context.result=v},onSaved:v=>state.confirmed.push(v)};
 const start=source.indexOf(' async function submit(selected:'),end=source.indexOf('\n function retry()',start),code=ts.transpileModule(source.slice(start,end)+'\nglobalThis.submit=submit;',{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;vm.runInNewContext(code,context);return {state,context,submit:context.submit};}
test('double clicks cannot submit twice; feedback waits for atomic save confirmation',async()=>{
 let resolve;const calls=[],h=harness(async(_,action)=>{calls.push(action);return new Promise(r=>resolve=r)});const pending=h.submit(1,null);await h.submit(0,null);assert.equal(calls.length,1);assert.equal(h.state.result,null);assert.equal(h.state.confirmed.length,0);assert.equal(h.state.busy,true);resolve({attempt:attempt(calls[0].id,'scheduled_review',true),schedule:schedule('q',{revision:2,next_due:'2026-10-16'})});await pending;assert.equal(h.state.confirmed.length,1);assert.equal(h.state.busy,false);
});
test('failed saves preserve response and submission payload; uncertain retries reuse the original ID',async()=>{
 let first=true;const calls=[],h=harness(async(_,action)=>{calls.push(JSON.stringify(action));if(first){first=false;throw new Error('Offline')}return {attempt:attempt(action.id,'early_practice',true,{response_text:action.responseText}),schedule:schedule('q',{revision:2,next_due:'2026-10-20'})}});await h.submit(null,'5.00');assert.equal(h.state.result,null);assert.equal(h.context.lastPayload.current.response,'5.00');assert.equal(h.state.confirmed.length,0);assert.equal(h.state.saving,false);assert(h.state.error);await h.submit(null,'5.00');assert.equal(calls[0],calls[1]);assert.equal(h.state.result.attempt.response_text,'5.00');assert.equal(h.state.confirmed.length,1);
});
test('late responses after account change/unmount cannot apply answer or schedule state',async()=>{
 let resolve;const h=harness(async()=>new Promise(r=>resolve=r));const pending=h.submit(1,null);h.context.alive.current=false;resolve({attempt:attempt('late','scheduled_review',true),schedule:schedule()});await pending;assert.equal(h.state.result,null);assert.equal(h.state.confirmed.length,0);
});
test('known stale revisions expose refresh; help tracking and interval configuration preserve authority boundaries',async()=>{
 const h=harness(async()=>{throw new api.ReviewError({code:'40001',message:'Changed in another tab'})});await h.submit(1,null);assert.equal(h.state.conflict,true);assert(source.includes('if(await onReload()){pending.current=null'));
 const calls=[],client={rpc:async(name,args)=>{calls.push({name,args});return {data:name==='note_mistake_review_help'?schedule():{intervals:[1,4,8,15,30,60]},error:null}}};await api.noteReviewHelp(client,'s','q');assert.equal(calls[0].args.p_student_id,'s');assert.equal(calls[0].args.p_question_id,'q');await assert.rejects(api.saveReviewSettings(client,'t',[1,3,3,14,30,60]),/six increasing/);assert.equal(calls.length,1);await api.saveReviewSettings(client,'t',[1,4,8,15,30,60]);assert.equal(calls[1].args.p_tutor_id,'t');assert(source.includes('if(await persistHelp())onOpenLesson()'));
});
test('SQL migration contains one authoritative transition, pilot/enrolment checks, private helpers and no performance rewrites',()=>{
 assert.equal(sql,fs.readFileSync('public/setup/20261013_mistake_review_1a.sql','utf8'));assert(sql.includes("'1313fc50-2b9a-405d-a64a-7f385a1db1b8'::uuid"));assert(sql.includes('auth.uid() is distinct from p_student_id'));assert(sql.includes('e.student_id=p_student_id'));assert(sql.includes('stage:=least(stage+1,cardinality(p_gaps)-1)'));assert(sql.includes('due:=p_today+p_gaps[stage+1]'));assert(sql.includes('due:=least(due,p_today+p_gaps[1])'));assert(sql.includes('p_last_date is distinct from p_today'));assert(sql.includes('coalesce(p_help_date=p_today,false)'));assert(sql.includes('transition:=public._mistake_review_transition'));
 assert(sql.includes('on conflict(student_id,question_id) do nothing'));assert(sql.includes("pa.attempt_context='lesson'"));assert(sql.includes('for update'));assert(sql.indexOf("if attempt.student_id is distinct")<sql.indexOf('p_revision<>schedule.revision'));assert(sql.includes("as restrictive for insert to authenticated"));assert(sql.includes("attempt_context='lesson' and not review_help_used"));assert(sql.includes('revoke all on public.mistake_review_schedules,public.mistake_review_settings from public,anon,authenticated'));assert(sql.includes('grant select on public.mistake_review_schedules,public.mistake_review_settings to authenticated'));
 assert(!/\b(delete from|drop table|truncate)\b/i.test(sql));assert(!/\bupdate public\.(practice_attempts|lesson_progress|questions|lessons|enrolments)\b/i.test(sql));assert(sql.includes("(now() at time zone zone)::date"));assert(!sql.includes('86400'));assert(sql.includes("coalesce((p_options->>'exact')::boolean,false)"));
 const verification=fs.readFileSync('supabase/tests/mistake_review_policy.sql','utf8');assert(verification.includes('for step in 0..5'));assert(verification.includes('Saved same-day help must survive reopening'));assert(verification.includes('Written precision must be enforced'));assert(!/\b(insert|update|delete|create table)\b/i.test(verification));
});
test('integration partitions reviews across enrolled lessons without affecting completion or navigation',()=>{
 const page=fs.readFileSync('app/Workspace.tsx','utf8'),analytics=fs.readFileSync('app/tutor-analytics.ts','utf8'),hook=fs.readFileSync('app/use-mistake-reviews.ts','utf8');assert(page.includes('entries={reviewEntries}'));assert(!page.includes('lesson.id===reviewPilotLessonId'));assert(page.includes('reviewCourses.flatMap'));assert(page.includes('const lessonIds=sectionCourses.flatMap(lessons)'));assert(page.includes('lessonPracticeAttempts(client'));assert(page.includes('setReviewAttemptRecords(rows=>'));assert(analytics.includes('attempts.filter(isLessonAttempt)'));assert(hook.includes('session?.user.id!==actorId'));assert(hook.includes('generation.current!==request'));assert(!source.includes('lesson_progress'));assert(!source.includes('onComplete'));assert(!source.includes('from("practice_attempts")'));assert(source.includes('MathText'));assert(source.includes('ShortAnswerPractice'));assert(source.includes('QuestionHelp'));
});

test('non-retryable HTTP conflict keeps the answer and offers refresh, including legacy backend conflicts',async()=>{
 for(const code of ['PT409','40001']){
  const h=harness(async()=>{throw new api.ReviewError({code,message:'Changed in another tab'})});
  await h.submit(null,'5.00');assert.equal(h.state.conflict,true,code);assert.equal(h.state.result,null);assert.equal(h.context.lastPayload.current.response,'5.00');assert.equal(h.state.saving,false);assert.equal(h.state.busy,false);
 }
});
test('after conflict refresh the retained short answer uses the new revision and a new submission ID',async()=>{
 const calls=[],h=harness(async(_,action)=>{calls.push({...action});if(calls.length===1)throw new api.ReviewError({code:'PT409',message:'Refresh'});return {attempt:attempt(action.id,'early_practice',true,{response_text:action.responseText}),schedule:schedule('q',{revision:6})}});
 await h.submit(null,'5.00');const failedId=h.context.pending.current.id;
 // The refresh handler discards the stale submission only after successful reload.
 h.context.pending.current=null;h.context.schedule={...h.context.schedule,revision:5};
 await h.submit(null,h.context.lastPayload.current.response);assert.notEqual(calls[1].id,failedId);assert.equal(calls[1].revision,5);assert.equal(calls[1].responseText,'5.00');assert.equal(h.state.result.attempt.response_text,'5.00');
});
test('late review errors after account switch cannot display the previous account answer or error',async()=>{
 let reject;const h=harness(async()=>new Promise((_,r)=>reject=r));const pending=h.submit(null,'private response');h.context.alive.current=false;reject(new api.ReviewError({code:'PT409',message:'Old account conflict'}));await pending;
 assert.equal(h.state.result,null);assert.equal(h.state.error,'');assert.equal(h.state.confirmed.length,0);
});

test('analytics indexes assigned lesson attempts while keeping review attempts and other courses out of accuracy',()=>{
 const {buildTutorAnalytics,summarizeTutorAnalytics}=load('app/tutor-analytics.ts');
 const other={...question,id:'other-question'};
 const inputs={
  students:[{id:'s',role:'student',full_name:'Student',email:'s@example.test'},{id:'t',role:'tutor',full_name:'Tutor',email:'t@example.test'}],
  courses:[
   {id:'assigned',title:'Assigned',modules:[{id:'chapter',title:'Chapter',lessons:[{...lesson,due_date:'2026-10-11'}]}]},
   {id:'other',title:'Other',modules:[{id:'other-chapter',title:'Other chapter',lessons:[{...lesson,id:'other-lesson',questions:[other]}]}]},
  ],
  enrolments:[{student_id:'s',course_id:'assigned'}],
  progressRecords:[{student_id:'s',lesson_id:lesson.id,last_accessed_at:'2026-10-14T00:00:00Z'}],
  attempts:[
   attempt('first','lesson',false),attempt('retry',undefined,true),
   attempt('review','scheduled_review',true),
   attempt('unassigned','lesson',true,{question_id:other.id}),
   attempt('different-student','lesson',true,{student_id:'other'}),
  ],
 };
 const [row]=buildTutorAnalytics(inputs,Date.parse('2026-10-15T00:00:00Z'));
 const [lessonRow]=row.lessonRows;
 assert.equal(row.attemptCount,2);
 assert.equal(row.accuracy,50);
 assert.equal(row.status,'Needs attention');
 assert.equal(lessonRow.completedQuestions,1);
 assert.equal(lessonRow.lastActivity,'2026-10-14T00:00:00Z');
 const summary=summarizeTutorAnalytics([row]);
 assert.equal(summary.totalAttempts,2);
 assert.equal(summary.averageLessonAccuracy,50);
 assert.equal(summary.missed[0].question.id,question.id);
 assert.equal(summary.missed[0].wrong,1);
});

test('Progress never matches lesson layouts against questions it loaded without prompts',()=>{
 const page=fs.readFileSync('app/Workspace.tsx','utf8');
 assert(page.includes('sectionKey==="layout"||sectionKey==="review"?activeSection?.courses:undefined'));
 assert(!page.includes('useMemo(()=>activeSection?.courses'));
});
