import formats from "./question-formats.json";
import type {QuestionOptions} from "./question-types";

export type FormatQuestion = {
 id:string;
 prompt:string;
 options:QuestionOptions;
 image_path?:string|null;
};

type QuestionFormat = {
 prompt:string;
 file?:string;
 alt?:string;
 intro?:string;
 lines?:string[];
 outro?:string;
 displayPrompt?:string;
 table?:{label:string;headers:string[];rows:string[][]};
};

const catalogue:Readonly<Record<string,QuestionFormat>>=formats;

/** A presentation may be used only for the question revision it was drawn for. */
export function questionFormat(question:FormatQuestion):QuestionFormat|undefined{
 if(question.image_path||(!Array.isArray(question.options)&&question.options?.kind==="graph_choice"))return;
 const format=catalogue[question.id];
 return format?.prompt===question.prompt?format:undefined;
}
