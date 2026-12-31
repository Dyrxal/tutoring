import {practicePrompt} from "./lesson-template";

/** A short stand-in for a question prompt (FNV-1a), so source questions can be matched without shipping them. */
export function promptFingerprint(prompt:string){
 let hash=0x811c9dc5;
 for(const character of practicePrompt(prompt))hash=Math.imul(hash^character.codePointAt(0)!,16777619)>>>0;
 return hash.toString(36);
}
