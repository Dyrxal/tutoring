import {courseLessons,type Course,type Lesson} from "./courses";
import type {PracticeImport,PracticeQuestion} from "./content-import";
import {textbookChapters} from "./textbook-outline";
import {pilot1AQuestions} from "./year9-1a-practice";
import {pilot1BQuestions} from "./year9-1b-practice";
import {pilot1CQuestions} from "./year9-1c-practice";
import {pilot1DQuestions} from "./year9-1d-practice";
import {pilot1EQuestions} from "./year9-1e-practice";
import {pilot1FQuestions} from "./year9-1f-practice";
import {pilot1GQuestions} from "./year9-1g-practice";
import {pilot1HQuestions} from "./year9-1h-practice";
import {pilot1IQuestions} from "./year9-1i-practice";
import {pilot1JQuestions} from "./year9-1j-practice";
import {pilot1KQuestions} from "./year9-1k-practice";
import {chapter10Practice} from "./year9-ch10-practice";
import {chapter4Practice} from "./year9-ch4-practice";
import {chapter5Practice} from "./year9-ch5-practice";
import {chapter3Practice} from "./year9-ch3-practice";
import {chapter6Practice} from "./year9-ch6-practice";
import {chapter7Practice} from "./year9-ch7-practice";
import {chapter8Practice as chapter8EarlyPractice} from "./year9-ch8-practice";
import {chapter8FurtherPractice} from "./year9-ch8-fk-practice";
import {chapter9Practice} from "./year9-ch9-practice";
import {year10Chapter2Practice} from "./year10-ch2-practice";
import {year10Chapter3Practice} from "./year10-ch3-practice";
import {year10Chapter45Practice} from "./year10-ch45-practice";
import {year10Chapter67Practice} from "./year10-ch67-practice";

const chapter8Practice={...chapter8EarlyPractice,...chapter8FurtherPractice};

const pilotPractice={
 "1A":pilot1AQuestions,"1B":pilot1BQuestions,"1C":pilot1CQuestions,"1D":pilot1DQuestions,
 "1E":pilot1EQuestions,"1F":pilot1FQuestions,"1G":pilot1GQuestions,"1H":pilot1HQuestions,
 "1I":pilot1IQuestions,"1J":pilot1JQuestions,"1K":pilot1KQuestions
};
const pilotDescriptions:Record<keyof typeof pilotPractice,string>={
 "1A":"Integer operations. Add the pilot’s core and optional practice for this lesson.",
 "1B":"Decimals and significant figures. Practise rounding, accuracy and estimation.",
 "1C":"Rational numbers. Practise number types, fractions, decimals and comparisons.",
 "1D":"Operations with fractions. Practise fraction arithmetic, mixed numbers and problem solving.",
 "1E":"Ratios, rates and best buys. Practise rates, value comparisons and reasoning.",
 "1F":"Percentages and money. Practise conversions, percentages and original amounts.",
 "1G":"Percentage increase and decrease. Practise multipliers, error and repeated percentage changes.",
 "1H":"Profits and discounts. Practise profit, loss, mark-ups and discounts.",
 "1I":"Income and taxation. Practise wages, salaries, commission and net income.",
 "1J":"Simple interest. Practise finding the principal, rate, time and total balance.",
 "1K":"Compound interest. Practise repeated growth, depreciation and reverse calculations."
};

function bySection(lessons:Lesson[]){
 const sections=new Map<string,Lesson>();
 for(const lesson of lessons){
  const separator=lesson.title.indexOf(" ");
  if(separator<0)continue;
  const code=lesson.title.slice(0,separator);
  if(!sections.has(code))sections.set(code,lesson);
 }
 return sections;
}

export function pilotImports(course?:Course):PracticeImport[]{
 const lessons=new Map((course?courseLessons(course):[]).map(lesson=>[lesson.title,lesson]));
 return textbookChapters[0].sections.flatMap(section=>{
  const code=section.title.split(" ")[0] as keyof typeof pilotPractice;
  const lesson=lessons.get(section.title);
  return lesson?[{code,lesson,description:pilotDescriptions[code],questions:pilotPractice[code]}]:[];
 });
}

type Bank=Readonly<Record<string,PracticeQuestion[]>>;
type Year9Bank={questions:Bank;topic:string;useBankLength?:boolean};
const year9BeforeYear10:Year9Bank[]=[
 {questions:chapter5Practice,topic:"Measurement",useBankLength:true},
 {questions:chapter4Practice,topic:"Linear relations"},
 {questions:chapter3Practice,topic:"Pythagoras’ theorem and trigonometry"},
 {questions:chapter6Practice,topic:"Indices and surds"},
 {questions:chapter7Practice,topic:"Geometry"},
 {questions:chapter8Practice,topic:"Algebraic techniques",useBankLength:true},
 {questions:chapter9Practice,topic:"Probability and statistics"},
];
const year10Banks:{questions:Bank;chapters:Record<string,string>}[]=[
 {questions:year10Chapter67Practice,chapters:{"6":"Chapter 6: Measurement","7":"Chapter 7: Parabolas and other graphs"}},
 {questions:year10Chapter45Practice,chapters:{"4":"Chapter 4: Trigonometry","5":"Chapter 5: Quadratic expressions and equations"}},
 {questions:year10Chapter2Practice,chapters:{"2":"Chapter 2: Geometry"}},
 {questions:year10Chapter3Practice,chapters:{"3":"Chapter 3: Indices and surds"}},
];

export function chapterImports(courses:Course[],year9?:Course):PracticeImport[]{
 const year9Lessons=bySection(year9?courseLessons(year9):[]);
 const year10=courses.find(course=>course.modules.some(chapter=>chapter.title==="Chapter 1: Linear relations"&&
  chapter.lessons.some(lesson=>lesson.title==="1A Review of algebra")));
 const year10Lessons=new Map(year10?.modules.map(chapter=>[chapter.title,bySection(chapter.lessons)]));
 function year9Options({questions,topic,useBankLength}:Year9Bank):PracticeImport[]{
  return Object.entries(questions).flatMap(([code,bank])=>{
   const lesson=year9Lessons.get(code);
   const description=code==="4A"?
    "Introduction to linear relations includes graph questions in optional practice.":
    `${topic} practice with eight core and 13 optional questions.`;
   return lesson?[{code,lesson,description,questions:bank,limit:useBankLength?bank.length:21,starterCount:code==="3A"?2:undefined}]:[];
  });
 }
 const year10Options=year10Banks.flatMap(({questions,chapters})=>Object.entries(questions).flatMap(([code,bank])=>{
  const lesson=year10Lessons.get(chapters[code[0]])?.get(code);
  return lesson?[{code,lesson,description:"Textbook practice with eight core and 13 optional questions.",questions:bank,limit:21}]:[];
 }));
 return [
  ...year9BeforeYear10.flatMap(year9Options),...year10Options,
  ...year9Options({questions:chapter10Practice,topic:"Quadratic equations and graphs",useBankLength:true})
 ];
}
