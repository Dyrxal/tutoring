import {templateRollout,type Course,type Section} from "./chapter1-template-rollout";
import sections from "./lesson-fingerprints-year9.json";

export function year9TemplateRollout(courses:Course[]){
 return templateRollout(courses,sections as Section[],"course");
}
