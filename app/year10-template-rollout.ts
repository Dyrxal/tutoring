import {rolloutCourse,type Course,type Section} from "./chapter1-template-rollout";
import fingerprints from "./lesson-fingerprints-year10.json";

// Stable seed IDs locate the course even after tutors rename it; ambiguous courses fail closed.
const seedIds=new Set(fingerprints.seedIds.flatMap(([prefix,...endings])=>endings.map(ending=>prefix+ending)));
export function year10TemplateRollout(courses:Course[]){
 const matches=courses.filter(course=>new Set(course.modules.flatMap(m=>m.lessons.flatMap(l=>l.questions.filter(q=>seedIds.has(q.id)).map(q=>q.id)))).size>=8);
 const result=rolloutCourse(matches.length===1?matches[0]:undefined,fingerprints.sections as Section[]);
 return {...result,identificationIssue:matches.length===1?undefined:matches.length>1?"Multiple courses contain Year 10 seed questions; no automatic layout was applied.":"The Year 10 course could not be identified from its saved question IDs; no automatic layout was applied."};
}
