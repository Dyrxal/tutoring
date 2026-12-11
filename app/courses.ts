import type {Flow} from "./lesson-template";
import type {QuestionOptions} from "./question-types";

export type Question={
 id:string;
 prompt:string;
 options:QuestionOptions;
 correct_index:number;
 explanation:string;
 image_path?:string|null;
 image_alt?:string;
};
export type Lesson={
 id:string;
 module_id:string;
 title:string;
 objective:string;
 notes:string;
 worked_example:string;
 video_url:string|null;
 lesson_flow?:Flow|null;
 notes_image_path?:string|null;
 notes_image_alt?:string;
 example_image_path?:string|null;
 example_image_alt?:string;
 resources:{title:string;url?:string;path?:string}[];
 position:number;
 questionCount?:number;
 questions:Question[];
};
export type CourseModule={id:string;course_id:string;title:string;position:number;lessons:Lesson[]};
export type Course={id:string;title:string;description:string;modules:CourseModule[]};

export const courseLessons=(course:Course)=>course.modules.flatMap(chapter=>chapter.lessons);

export const textbookCourseTitle="Year 9 maths - Vic maths";
export const originalTextbookCourseTitle="Year 9 Mathematics · Textbook sequence";
export const firstTextbookChapter="Reviewing number and financial mathematics";

export function findTextbookCourse(courses:Course[]){
 // A tutor can rename the course. Prefer the original chapter and lesson.
 return courses.find(course=>course.modules.some(chapter=>chapter.title===`Chapter 1: ${firstTextbookChapter}`&&
  chapter.lessons.some(lesson=>lesson.title==="1A Integer operations")))||
  courses.find(course=>course.title===textbookCourseTitle||course.title===originalTextbookCourseTitle);
}
