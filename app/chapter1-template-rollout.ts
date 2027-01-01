import {lesson1AId} from "./lesson1a-support";
import {hasPracticeHelp,type Activity,type Flow,type HelpLink} from "./lesson-template";
import {promptFingerprint} from "./prompt-fingerprint";

type Question={id:string;prompt:string};
type Lesson={id:string;module_id:string;title:string;questions:Question[];lesson_flow?:Flow|null;worked_example?:string;example_image_path?:string|null};
export type Course={id:string;modules:{id:string;lessons:Lesson[]}[]};
export type RolloutReport={id:string;title:string;section?:string;status:"Enabled"|"Skipped";reason?:string;gaps:string[]};
/** One lesson's identity, generated from its source questions by scripts/build-lesson-fingerprints.mjs. */
export type Section={code:string;exampleLabel:string;core:string[];more:string[];reminders:{text:string;prompt?:string}[];commonMistakes?:Activity};

function identifySection(lesson:Lesson,sections:Section[]):Section|undefined{
 const prints=lesson.questions.map(q=>promptFingerprint(q.prompt)),core=new Set(prints.slice(0,8)),suggested=new Set(prints.slice(8));
 // Require several matches in BOTH groups, and an unambiguous section. A
 // heavily edited/unrecognised set is reported for tutor review, not guessed.
 const matches=sections.filter(section=>section.core.filter(print=>core.has(print)).length>=4&&section.more.filter(print=>suggested.has(print)).length>=4);
 return matches.length===1?matches[0]:undefined;
}

function configuredFlow(lesson:Lesson,section:Section):Flow{
 const current=lesson.lesson_flow||{};
 // Existing tutor mistake text takes precedence. Add the requested defaults
 // only when a subchapter has no saved common-mistake text.
 if(current.template?.version===1){
  if(current.common_mistakes?.prompt||current.common_mistakes?.solution)return current;
  const source=current.template.common_mistakes_source;
  const sourceActivity=source?current[source]:undefined;
  if(sourceActivity?.prompt||sourceActivity?.solution)return {...current,common_mistakes:sourceActivity};
  return {...current,common_mistakes:commonMistakesForSection(section)};
 }
 const flow:Flow={...current};
 let mistakesSource:NonNullable<Flow["template"]>["common_mistakes_source"];
 if(!Object.prototype.hasOwnProperty.call(flow,"common_mistakes")){
  for(const key of ["guided","recall","application","review"] as const){
   if(/^common mistakes\s*:?$/i.test(flow[key]?.prompt?.trim()||"")){flow.common_mistakes=flow[key];mistakesSource=key;break}
  }
 }
 if(!flow.common_mistakes?.prompt&&!flow.common_mistakes?.solution)flow.common_mistakes=commonMistakesForSection(section);
 const help_links:HelpLink[]=[];
 if(lesson.worked_example?.trim()||lesson.example_image_path)help_links.push({label:section.exampleLabel,target:"worked_example"});
 for(const q of lesson.questions.slice(0,8)){
  const help=flow.practice_help?.[q.id];
  if(hasPracticeHelp(help))help_links.push({label:help!.title,target:"question",question_id:q.id});
 }
 const reasoning_prompts:Record<string,string>={};
 for(const reminder of section.reminders){
  const q=lesson.questions.slice(0,8).find(q=>promptFingerprint(q.prompt)===reminder.prompt);
  if(q)reasoning_prompts[q.id]=reminder.text;
 }
 flow.template={version:1,help_links,reasoning_prompts,...(mistakesSource?{common_mistakes_source:mistakesSource}:{})};
 return flow;
}

function commonMistakesForSection(section:Section):Activity{
 if(section.commonMistakes)return section.commonMistakes;
 const checks=section.reminders.map(reminder=>reminder.text).filter(Boolean).slice(0,3);
 if(checks.length){
  return {
   prompt:`In ${section.exampleLabel.toLowerCase()}, a common slip is missing one of the key checks for the method.`,
   solution:`Before submitting, check: ${checks.join(" Also, ")}`,
  };
 }
 return {
  prompt:`In ${section.exampleLabel.toLowerCase()}, a common mistake is using a familiar method before checking exactly what the question asks.`,
  solution:"Identify the required quantity, show the key step, and check that the final answer has the right sign, units and form for the question.",
 };
}

function supportGaps(lesson:Lesson,flow:Flow):string[]{
 const gaps:string[]=[];
 if(!lesson.worked_example?.trim()&&!lesson.example_image_path)gaps.push("Lesson worked example");
 if(!flow.common_mistakes?.prompt&&!flow.common_mistakes?.solution)gaps.push("Common mistakes");
 for(const [key,label] of [["recall","Quick recall"],["application","Challenge question"],["review","Remember it"]] as const){
  if(!flow[key]?.prompt||flow.template?.common_mistakes_source===key)gaps.push(label);
 }
 const hints=lesson.questions.slice(0,8).filter(q=>!hasPracticeHelp(flow.practice_help?.[q.id])).length;
 if(hints)gaps.push(`Staged hints for ${hints} core question${hints===1?"":"s"}`);
 return gaps;
}

/** Read-through defaults: no database writes, new rows, or attempt mutations.
 * The existing tutor editor persists the resolved flow on an explicit save.
 */
export function templateRollout(courses:Course[],sections:Section[],scope:"chapter"|"course"){
 const course=courses.find(c=>c.modules.some(m=>m.lessons.some(l=>l.id===lesson1AId)));
 const module=course?.modules.find(m=>m.lessons.some(l=>l.id===lesson1AId));
 return rolloutCourse(module?{...course!,modules:scope==="chapter"?[module]:course!.modules}:undefined,sections,lesson1AId);
}

export function rolloutCourse(course:Course|undefined,sections:Section[],excludeLessonId?:string){
 const flows=new Map<string,Flow>(),reports:RolloutReport[]=[];
 for(const lesson of course?.modules.flatMap(m=>m.lessons)||[]){
  if(lesson.id===excludeLessonId)continue;
  const section=identifySection(lesson,sections);
  const report:RolloutReport={id:lesson.id,title:lesson.title,section:section?.code,status:"Skipped",gaps:[]};
  if(section&&(lesson.lesson_flow?.template?.enabled===false||lesson.questions.length!==21||new Set(lesson.questions.map(q=>q.id)).size!==21)){
   const flow=lesson.lesson_flow||{};
   if(!flow.common_mistakes?.prompt&&!flow.common_mistakes?.solution)flows.set(lesson.id,{...flow,common_mistakes:commonMistakesForSection(section)});
  }
  if(lesson.questions.length!==21||new Set(lesson.questions.map(q=>q.id)).size!==21){report.reason=`Expected 21 distinct questions; found ${lesson.questions.length}.`}
  else if(!section){report.reason="Existing core/suggested question structure could not be identified reliably."}
  else if(lesson.lesson_flow?.template?.enabled===false){report.reason="Structured practice was disabled in this lesson's saved configuration."}
  else{const flow=configuredFlow(lesson,section);flows.set(lesson.id,flow);report.status="Enabled";report.gaps=supportGaps(lesson,flow)}
  reports.push(report);
 }
 return {courseId:course?.id,flows,reports};
}
