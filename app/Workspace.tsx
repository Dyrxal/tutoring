"use client";
import "./shell.css";
import {readWorkspaceLocation,workspaceLocation} from "./workspace-location";
import {lazy,Suspense,useEffect,useEffectEvent,useMemo,useRef,useState} from "react";
import {useProximityGlow} from "./use-proximity-glow";
import type {Session} from "@supabase/supabase-js";
import {db} from "./backend-client";
import {url,key} from "./backend-config";
import BrandLogo from "./BrandLogo";
import SkeletonScreen from "./SkeletonScreen";
import StudentAvatarChooser from "./StudentAvatarChooser";
import {BookOpen,LayoutDashboard,BarChart3,Users,Layers3,UserRound,ChevronRight,ChevronDown,PanelLeftClose,PanelLeftOpen,Megaphone,ArrowLeft,Plus,Check,FileText,Menu,X,Flag,Calculator,Trophy,ShoppingBag} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Progress} from "@/components/ui/progress";
import {maskAccountEmail} from "./account-email";
import {clearPracticeDraft,draftScope,practiceDraftKey,practiceResumeKey,resumePracticeQuestion} from "./practice-resume";
import type {QuestionValues} from "./QuestionEditor";
import {answeredLessonQuestions,assignmentDeadline,automaticNextTask,extraTaskItems,requiredTaskQuestions,type TaskCourse,type LessonTask} from "./next-tasks";
import {practicePrompt,resolveLessonFlow,hasPracticeHelp} from "./lesson-template";
import {courseLessons as lessons,findTextbookCourse,type Course,type CourseModule as Module,type Lesson,type Question as Q} from "./courses";
import {latestLessonAttempts,restoreAnswers} from "./restore-answers";
import {savePracticeAttempt} from "./save-practice-attempt";
import ReportProblemButton from "./ReportProblemButton";
import QuestionFlagsProvider,{FlagQuestionButton} from "./QuestionFlagsProvider";
import {StudentNextTasks,useExtraTasks} from "./NextTasks";
import {lessonVideoEmbed as embed} from "./media-urls";
import {type ReviewAttempt} from "./mistake-review";
import {StudentAvatar} from "./StudentAvatar";
import type {ImageEdit} from "./LessonFlow";
import {lesson1AId} from "./lesson1a-support";
import {dashboardQuestions,tutorOverview,groupRows,idsInBatches,lessonProgress,listRows,questionIndex,lessonPracticeAttempts,type DashboardQuestion} from "./workspace-data";
import {fetchAllQuestions} from "./load-questions";
import {isGraphChoice,isShortAnswer,matchesShortAnswer,multipleChoiceOptions} from "./question-types";


const LessonPracticeTemplate=lazy(()=>import("./LessonPracticeTemplate"));
const QuestionWhiteboard=lazy(()=>import("./QuestionWhiteboard"));
const QuestionHelp=lazy(()=>import("./QuestionHelp"));
const MathText=lazy(()=>import("./MathText"));
const QuestionImage=lazy(()=>import("./QuestionImage"));
const ShortAnswerPractice=lazy(()=>import("./ShortAnswerPractice"));
const LinearGraph=lazy(()=>import("./LinearGraph"));
const ValueTableChoice=lazy(()=>import("./ValueTableChoice"));
const LinearRelationTablePrompt=lazy(()=>import("./LinearRelationTablePrompt"));
const LessonFlow=lazy(()=>import("./LessonFlow").then(module=>({default:module.LessonFlow})));
const LessonEditor=lazy(()=>import("./LessonFlow").then(module=>({default:module.LessonEditor})));
const FormattedQuestionDisplay=lazy(()=>import("./QuestionFormatting").then(module=>({default:module.FormattedQuestionDisplay})));
const FormattedQuestionPrompt=lazy(()=>import("./QuestionFormatting").then(module=>({default:module.FormattedQuestionPrompt})));
const QuestionEditor=lazy(()=>import("./QuestionEditor").then(module=>({default:module.default})));
const TutorAttention=lazy(()=>import("./TutorAttention"));
const PracticeTests=lazy(()=>import("./PracticeTests"));
const PdfViewer=lazy(()=>import("./PdfViewer"));
const NewCourseButton=lazy(()=>import("./NewCourseButton"));
const ContentWorkspace=lazy(()=>import("./ContentWorkspace"));
const AccountPasswordForm=lazy(()=>import("./AccountPasswordForm"));
const Announcements=lazy(()=>import("./Announcements"));
const TutorAnalytics=lazy(()=>import("./TutorAnalytics"));
const PracticeActivity=lazy(()=>import("./PracticeActivity"));
const PreviewLeaderboard=lazy(()=>import("./PreviewLeaderboard"));
const StudentLeaderboard=lazy(()=>import("./StudentLeaderboard"));
const StudentShop=lazy(()=>import("./StudentShop"));
const ReportedProblems=lazy(()=>import("./ReportedProblems"));
const FlaggedQuestions=lazy(()=>import("./FlaggedQuestions"));
const MistakeReview=lazy(()=>import("./MistakeReview"));
const Chapter1RolloutStatus=lazy(()=>import("./Chapter1RolloutStatus"));
const StudentsSection=lazy(()=>import("./StudentsSection").then(module=>({default:module.StudentsSection})));

const tabularChoiceQuestionIds=new Set(["4c000004-0000-4000-8000-650000000011","4c000004-0000-4000-8000-690000000012","0de976c8-6122-4e9a-ab64-15f11682ec2f","4c000004-0000-4000-8000-650000000024"]);
function tabularChoiceOption(q:Q,option:string){
 if(q.id==="0de976c8-6122-4e9a-ab64-15f11682ec2f"){
  const xValues=q.prompt.match(/x as ([−\-0-9,\s]+)\./i)?.[1];
  if(xValues)return `x: ${xValues}; y: ${option}`;
 }
 return option;
}
function courseYear(title:string):string|null{const match=title.match(/^year\s*(7|8|9|10|11|12)(?=\s|-|$)/i);return match?`Year ${match[1]}`:null}
const sample=(id:string,title:string,objective:string,notes:string,worked_example:string,questions:Q[],position:number):Lesson=>({id,module_id:"differentiation",title,objective,notes,worked_example,video_url:null,resources:[],position,questions});
const demo:Course[]=[{id:"methods",title:"Mathematical Methods 3/4",description:"A clear path through key VCE Mathematical Methods concepts.",modules:[{id:"differentiation",course_id:"methods",title:"Differentiation",position:0,lessons:[
 sample("introduction","Introduction to Differentiation","Understand the derivative as the gradient of a curve at a point.","Differentiation describes how quickly a function changes. The derivative f′(x) gives the gradient of the tangent at x. Positive derivatives mean a function is increasing; negative derivatives mean it is decreasing.","If f(x) = x², then f′(x) = 2x. At x = 2, the tangent gradient is f′(2) = 4.",[{id:"q1",prompt:"What does f′(3) represent?",options:["Area under the curve","Gradient of the tangent at x = 3","Value of f(3)","The x-intercept"],correct_index:1,explanation:"The derivative at a point is the instantaneous gradient there."},{id:"q2",prompt:"If f′(x) < 0, the function is…",options:["Increasing","Constant","Decreasing","Undefined"],correct_index:2,explanation:"A negative gradient means the function decreases as x increases."}],0),
 sample("power","Power Rule","Differentiate polynomial terms using the power rule.","For f(x) = xⁿ, the derivative is f′(x) = nxⁿ⁻¹. Multiply by the exponent, then reduce the exponent by one. Constants differentiate to zero.","If f(x) = 3x⁴ − 2x² + 7, then f′(x) = 12x³ − 4x.",[{id:"q3",prompt:"What is the derivative of 5x³?",options:["5x²","15x²","15x³","3x²"],correct_index:1,explanation:"Multiply 5 by 3 and reduce the exponent to 2."},{id:"q4",prompt:"What is the derivative of the constant 8?",options:["8","1","0","8x"],correct_index:2,explanation:"A constant has no change with x."}],1),
 sample("chain","Chain Rule","Differentiate a function inside another function.","Differentiate the outside function, leaving the inside in place, then multiply by the derivative of the inside. If y = [g(x)]ⁿ, then y′ = n[g(x)]ⁿ⁻¹g′(x).","For y = (3x + 1)⁴, differentiate the outside to get 4(3x + 1)³, then multiply by the inside derivative 3. Thus y′ = 12(3x + 1)³.",[{id:"q5",prompt:"Differentiate (2x + 5)³.",options:["3(2x + 5)²","6(2x + 5)²","6(2x + 5)³","2(2x + 5)²"],correct_index:1,explanation:"The outside contributes 3(2x + 5)² and the inside contributes 2."},{id:"q6",prompt:"In y = (x² + 1)⁵, what is the inside function?",options:["x² + 1","5","(x² + 1)⁵","x"],correct_index:0,explanation:"The expression inside the fifth power is x² + 1."}],2)
]}]}];
export type WorkspaceIdentity={session:Session|null;profile:any};
export default function Workspace({session,profile,initialRole}:WorkspaceIdentity&{initialRole:"student"|"tutor"}){
 const pendingSubmissions=useRef(new Set<string>());
 const submissionIds=useRef(new Map<string,string>());
 const [answerSaving,setAnswerSaving]=useState<Record<string,boolean>>({});
 const [answerErrors,setAnswerErrors]=useState<Record<string,string>>({});
 const courseOutlineAutoOpened=useRef(new Set<string>());
 const [role,setRole]=useState(initialRole),[page,setPageState]=useState("Dashboard"),[courses,setCourses]=useState<Course[]>(db?[]:demo),[students,setStudents]=useState<any[]>([]),[enrolments,setEnrolments]=useState<any[]>([]),[records,setRecords]=useState<any[]>([]),[attemptRecords,setAttemptRecords]=useState<any[]>([]),[completed,setCompleted]=useState<string[]>([]),[last,setLast]=useState<string|null>(null),[answers,setAnswers]=useState<Record<string,number>>({}),[shortAnswers,setShortAnswers]=useState<Record<string,{response:string;correct:boolean}>>({}),[courseId,setCourseId]=useState<string|null>(null),[lessonId,setLessonId]=useState<string|null>(null),[expanded,setExpanded]=useState<string|null>("differentiation"),[message,setMessage]=useState(""),[mobile,setMobile]=useState(false),[viewing,setViewing]=useState<{title:string;path:string}|null>(null),[editingLesson,setEditingLesson]=useState(false),[questionEditor,setQuestionEditor]=useState<string|null>(null),[studentTheme,setStudentTheme]=useState<"light"|"midnight">(process.env.NEXT_PUBLIC_LMS_TARGET==="preview"?"midnight":"light");
 const [sidebarCollapsed,setSidebarCollapsed]=useState(false);
 const menuTrigger=useRef<HTMLButtonElement>(null);
 const menuClose=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(mobile)menuClose.current?.focus();
 },[mobile]);
 useEffect(()=>{
  const narrow=window.matchMedia("(max-width: 800px)");
  const resetMenu=()=>{if(!narrow.matches)setMobile(false)};
  narrow.addEventListener("change",resetMenu);
  return()=>narrow.removeEventListener("change",resetMenu);
 },[]);
 function closeMobileMenu(){
  if(!mobile)return;
  setMobile(false);
  requestAnimationFrame(()=>menuTrigger.current?.focus());
 }

 const [reviewAttemptRecords,setReviewAttemptRecords]=useState<ReviewAttempt[]>([]);
 const [activityLoadError,setActivityLoadError]=useState("");
 const [catalogueReady,setCatalogueReady]=useState(false);
 const [catalogueVersion,setCatalogueVersion]=useState(0);
 const [openedLesson,setOpenedLesson]=useState<{id:string;version:number;revision:number;lesson?:Lesson;error?:string}>();
 const [targetQuestion,setTargetQuestion]=useState<string|null>(null);
 const [lessonRevision,setLessonRevision]=useState(0);
 const [dashboardProgress,setDashboardProgress]=useState<{scope:string;lessonIds:ReadonlySet<string>;index:DashboardQuestion[];error?:string}>();
 const [dashboardRevision,setDashboardRevision]=useState(0);
 const [reviewOpen,setReviewOpen]=useState(false);
 const [flagsOpen,setFlagsOpen]=useState(false);
 const [overview,setOverview]=useState<Awaited<ReturnType<typeof tutorOverview>>>();
 const [overviewError,setOverviewError]=useState(false);
 const [overviewRevision,setOverviewRevision]=useState(0);
 const [sectionRevision,setSectionRevision]=useState(0);
 const [sectionData,setSectionData]=useState<{scope:string;courses:Course[];attempts:ReviewAttempt[];progress:any[];error?:string}>();
 const loadRevision=useRef(0);
 const preview=!db,userId=session?.user?.id||"preview-student",isTutor=role==="tutor";
 const [homeworkId,setHomeworkId]=useState<string>();
 const homeworkEnabled=!isTutor;
 const studentHomework=useExtraTasks(homeworkEnabled&&session?db:null,userId,userId,true);
 const previousPage=useRef(page);
 function changePage(next:string){
  if(next==="Dashboard"&&previousPage.current!=="Dashboard")void studentHomework.reload();
  previousPage.current=next;
  setPageState(next);
 }
 const selection=openedLesson?.id===lessonId&&openedLesson.version===catalogueVersion&&openedLesson.revision===lessonRevision?openedLesson:undefined;
 const practiceQuestionsReady=!db||!!selection?.lesson;
 const practiceHistoryReady=practiceQuestionsReady;
 const themeStorageKey=`notation-theme:${userId}`;
 useEffect(()=>{const frame=window.requestAnimationFrame(()=>{try{const saved=window.localStorage.getItem(themeStorageKey);setStudentTheme(saved==="midnight"||!saved&&process.env.NEXT_PUBLIC_LMS_TARGET==="preview"?"midnight":"light")}catch{setStudentTheme("light")}});return()=>window.cancelAnimationFrame(frame)},[themeStorageKey]);
 function updateStudentTheme(value:"light"|"midnight"){setStudentTheme(value);try{window.localStorage.setItem(themeStorageKey,value)}catch{setMessage("This browser could not save your appearance preference.")}}
 const activeStudentId=useRef(userId);activeStudentId.current=userId;
 const visible=courses;

 const course=visible.find(c=>c.id===courseId),lesson=selection?.lesson??(course&&lessons(course).find(l=>l.id===lessonId)),module=course?.modules.find(m=>m.id===lesson?.module_id),ordered=course?lessons(course):[],index=ordered.findIndex(l=>l.id===lessonId);
 const sampleModuleGrid=process.env.NEXT_PUBLIC_LMS_TARGET==="preview"&&course?.id==="a1111111-1111-4111-8111-111111111111";
 useEffect(()=>{if(isTutor||page!=="Course"||!course||courseOutlineAutoOpened.current.has(course.id))return;courseOutlineAutoOpened.current.add(course.id);setExpanded(course.modules[0]?.id||null)},[isTutor,page,course?.id]);
 const [rollout9,setRollout9]=useState<typeof import("./year9-template-rollout").year9TemplateRollout>();
 const [rollout10,setRollout10]=useState<typeof import("./year10-template-rollout").year10TemplateRollout>();
 const [sourceError,setSourceError]=useState("");
 const needsRollout=page==="Lesson"||page==="Tutor Analytics"||page==="Dashboard"&&reviewOpen;
 const layoutCandidates=page==="Lesson"&&course?[course]:courses;
 const needsYear9=needsRollout&&layoutCandidates.some(c=>c.modules.some(m=>m.lessons.some(l=>l.id===lesson1AId)));
 const needsYear10=needsRollout&&layoutCandidates.some(c=>c.modules.some(m=>m.title==="Chapter 1: Linear relations"||m.lessons.some(l=>l.title==="1A Review of algebra")));
 useEffect(()=>{
  let active=true;
  const onError=()=>{if(active)setSourceError("Teaching resources could not be loaded.")};
  setSourceError("");
  if(needsYear9&&!rollout9)void import("./year9-template-rollout").then(module=>{if(active)setRollout9(()=>module.year9TemplateRollout)},onError);
  if(needsYear10&&!rollout10)void import("./year10-template-rollout").then(module=>{if(active)setRollout10(()=>module.year10TemplateRollout)},onError);
  return()=>{active=false};
 },[page,needsYear9,needsYear10]);
 const sectionKey=page==="Tutor Analytics"&&isTutor?"analytics":page==="Progress"&&!isTutor?"progress":page==="Dashboard"&&!isTutor&&reviewOpen?"review":page==="Leaderboard"&&process.env.NEXT_PUBLIC_LMS_TARGET==="preview"&&!isTutor?"leaderboard":null;
 const sectionScope=sectionKey?JSON.stringify([sectionKey,catalogueVersion,sectionRevision]):"";
 const activeSection=sectionData?.scope===sectionScope?sectionData:undefined;
 const reviewCourses=activeSection?.courses??(db?[]:visible);
 const rolloutCourses=useMemo(()=>activeSection?.courses??(selection?.lesson?courses.map(course=>({...course,modules:course.modules.map(module=>({...module,lessons:module.lessons.map(item=>item.id===selection.lesson?.id?selection.lesson:item)}))})):courses),[activeSection,courses,selection]);
 const year9Rollout=useMemo(()=>rollout9?.(rolloutCourses)??{courseId:undefined,flows:new Map(),reports:[]},[rolloutCourses,rollout9]);
 const year10Rollout=useMemo(()=>rollout10?.(rolloutCourses)??{courseId:undefined,flows:new Map(),reports:[],identificationIssue:undefined},[rolloutCourses,rollout10]);
 const flagCourseIds=new Set([year9Rollout.courseId,year10Rollout.courseId].filter(Boolean));
 const reviewEntries=useMemo(()=>reviewCourses.flatMap(course=>course.modules.flatMap(chapter=>chapter.lessons.filter(item=>item.questions.length>0).map(item=>({
  courseId:course.id,courseTitle:course.title,chapterId:chapter.id,chapterTitle:chapter.title,
  lesson:{...item,lesson_flow:resolveLessonFlow({...item,lesson_flow:year9Rollout.flows.get(item.id)||year10Rollout.flows.get(item.id)||item.lesson_flow})}
 })))),[reviewCourses,year9Rollout,year10Rollout]);
 const lessonFlow=lesson?resolveLessonFlow({...lesson,lesson_flow:year9Rollout.flows.get(lesson.id)||year10Rollout.flows.get(lesson.id)||lesson.lesson_flow}):{};
 const lessonLayoutReady=!(needsYear9&&!rollout9||needsYear10&&!rollout10)||!!sourceError;
 const structuredPractice=lessonFlow.template?.version===1&&lessonFlow.template.enabled!==false;
 const recentDashboardTask=useMemo(()=>last?visible.flatMap(course=>course.modules.flatMap(chapter=>chapter.lessons.map(lesson=>({course,chapter,lesson}))))
  .find(task=>task.lesson.id===last):undefined,[visible,last]);
 const dashboardTask=useMemo(()=>recentDashboardTask??automaticNextTask(visible,completed,last),[recentDashboardTask,visible,completed,last]);
 const continuationLessonId=page==="Dashboard"?dashboardTask?.lesson.id:undefined;
 const dashboardLessonIds=useMemo(()=>[...new Set([
  ...studentHomework.rows.filter(row=>!row.removed_at).map(row=>row.lesson_id),
  ...(continuationLessonId?[continuationLessonId]:[])
 ])].sort(),[studentHomework.rows,continuationLessonId]);
 const dashboardScope=JSON.stringify([userId,catalogueVersion,dashboardRevision]);
 const currentDashboard=dashboardProgress?.scope===dashboardScope&&
  dashboardLessonIds.every(id=>dashboardProgress.lessonIds.has(id))?dashboardProgress:undefined;
 // The lesson view can reuse the homework index. Only the dashboard needs the continuation card.
 const needsDashboardIndex=page==="Dashboard"||(!currentDashboard&&dashboardLessonIds.length>0);
 const dashboardIndex=useMemo(()=>groupRows(currentDashboard?.index??[],row=>row.lesson_id),[currentDashboard]);
 const homeworkCourses=useMemo(()=>visible.map(course=>({...course,modules:course.modules.map(chapter=>({...chapter,lessons:chapter.lessons.map(item=>({...item,questions:dashboardIndex.get(item.id)??item.questions}))}))})),[visible,dashboardIndex]);
 const lessonAnswers=useMemo(()=>answeredLessonQuestions(userId,attemptRecords),[userId,attemptRecords]);
 const homeworkAnswers=useMemo(()=>{
  const answered=new Set(lessonAnswers);
  for(const question of currentDashboard?.index??[])if(question.answered)answered.add(question.id);
  return answered;
 },[currentDashboard,lessonAnswers]);
 const dashboardProgressReady=!db||!!currentDashboard&&!currentDashboard.error;
 const assignedHomework=useMemo(()=>extraTaskItems(studentHomework.rows,userId,homeworkCourses,completed,undefined,homeworkAnswers),[studentHomework.rows,userId,homeworkCourses,completed,homeworkAnswers]);
 const primaryHomework=dashboardProgressReady?assignedHomework.find(item=>!item.completed):undefined;
 const [attentionHomework,setAttentionHomework]=useState<{studentId:string;taskId:string}>();
 const [attentionTest,setAttentionTest]=useState<import("./practice-tests").AttemptSummary>();
 const homework=lesson&&homeworkEnabled?assignedHomework.find(item=>item.row.id===homeworkId&&item.row.lesson_id===lesson.id):undefined;
 const homeworkGroup=homework?assignedHomework.filter(item=>item.row.assigned_at===homework.row.assigned_at&&item.row.assigned_by===homework.row.assigned_by):[];
 const nextHomework=homeworkGroup.find(item=>item.row.id!==homeworkId&&!item.completed);
 const practiceQuestions=lesson?(homework?requiredTaskQuestions(lesson,homework.row.question_scope??"lesson"):lesson.questions):[];
 const firstHomeworkQuestion=homework?practiceQuestions.find(q=>!lessonAnswers.has(q.id)):undefined;
 const coreQuestionCount=lesson?(structuredPractice?8:Math.min(8,lesson.questions.length)):0;
 const [resumeOnOpen,setResumeOnOpen]=useState(false);
 const resumeKey=db&&!isTutor&&lesson?practiceResumeKey(userId,lesson.id):undefined;
 const practiceAttemptIds=useMemo(()=>{
  const latest=!isTutor?latestLessonAttempts(attemptRecords,userId):new Map();
  return new Map<string,string>([...latest].map(([id,attempt])=>[id,attempt.id||attempt.attempted_at]));
 },[attemptRecords,userId,isTutor]);
 const coreAnsweredCount=lesson?lesson.questions.slice(0,8).filter(q=>db?lessonAnswers.has(q.id):answers[q.id]!==undefined||shortAnswers[q.id]!==undefined).length:0;
 const canCompleteCore=practiceQuestionsReady&&practiceHistoryReady&&coreQuestionCount>0&&coreAnsweredCount===coreQuestionCount;
 const practiceName=structuredPractice?"core":"standard";
 const firstUnansweredCore=lesson?.questions.slice(0,8).find(q=>db?!lessonAnswers.has(q.id):answers[q.id]===undefined&&shortAnswers[q.id]===undefined);
 const questionHelp=(q:Q)=>lessonFlow.practice_help?.[q.id];
 const completedSet=useMemo(()=>new Set(completed),[completed]);
 const pct=(c:Course)=>{
  const items=lessons(c);
  return items.length?Math.round(100*items.filter(l=>completedSet.has(l.id)).length/items.length):0;
 };
 const currentProfile=students.find(s=>s.id===userId)??profile;
 const accountEmail=page==="Account"?maskAccountEmail(session?.user?.email):"";
 const emailPrefix=(page==="Account"?accountEmail:session?.user?.email)?.split("@")[0];
 const sidebarProfileName=currentProfile?.full_name?.trim().replace(/(?:\s+[-–—]\s*student|\s+\(student\))$/i,"");
 const sidebarName=isTutor?(emailPrefix||"Preview account"):(sidebarProfileName||emailPrefix||"Student");
 const dashboardCoreQuestions=dashboardTask?dashboardIndex.get(dashboardTask.lesson.id)?.slice(0,8)??dashboardTask.lesson.questions.slice(0,8):[];
 const dashboardAnsweredCount=dashboardCoreQuestions.filter(q=>homeworkAnswers.has(q.id)).length;
 const textbookCourse=useMemo(()=>findTextbookCourse(courses),[courses]);
 const renderedTheme=isTutor?"light":studentTheme;
 const studentDashboardHome=!isTutor&&page==="Dashboard";
 const studentDashboardDarkPilot=studentDashboardHome&&studentTheme==="midnight";
 const studentGlowEnabled=renderedTheme==="midnight"&&(studentDashboardHome||page==="Progress"||page==="Account");
 const studentGlowRef=useProximityGlow(studentGlowEnabled);
 const year9CourseDarkPilot=!isTutor&&studentTheme==="midnight"&&page==="Course"&&course?.id===textbookCourse?.id;
 const year9LessonDarkPilot=!isTutor&&studentTheme==="midnight"&&page==="Lesson"&&course?.id===textbookCourse?.id&&lesson?.title==="1A Integer operations";
 const year9ChapterLessonOutlineDark=!isTutor&&studentTheme==="midnight"&&page==="Lesson"&&course?.id===textbookCourse?.id;
 const midnightStudentBrandPilot=!isTutor&&studentTheme==="midnight"&&(studentDashboardHome||year9CourseDarkPilot||year9LessonDarkPilot);
 const pilotShellClass=["shell",sidebarCollapsed&&"workspace-sidebar-collapsed",studentDashboardHome&&"student-dashboard-home",studentDashboardDarkPilot&&"student-dashboard-dark-pilot",year9CourseDarkPilot&&"year9-course-dark-pilot",year9LessonDarkPilot&&"year9-1a-dark-pilot",year9ChapterLessonOutlineDark&&"year9-chapter-outline-dark"].filter(Boolean).join(" ");
 function setPage(next:string,course?:string,lesson?:string,assignment?:string){
  const current=window.location;
  const target=workspaceLocation(current.href,next,course,lesson,assignment);
  if(target!==current.pathname+current.search+current.hash)history.pushState(null,"",target);
  changePage(next);
 }
 const restorePage=useEffectEvent(()=>{
  setLessonRevision(value=>value+1);
  const route=readWorkspaceLocation(window.location.search,isTutor);
  changePage(route.page);
  setCourseId(route.course??null);
  setLessonId(route.lesson??null);
  setHomeworkId(route.homework);
  setResumeOnOpen(!!route.homework);
  setTargetQuestion(null);
  setEditingLesson(false);
  setQuestionEditor(null);
  setAnswers({});
  setShortAnswers({});
  setMobile(false);
 });
 useEffect(()=>{
  const onPopState=()=>restorePage();
  onPopState();
  window.addEventListener("popstate",onPopState);
  return()=>window.removeEventListener("popstate",onPopState);
 },[isTutor]);
 const openCourse=(id:string)=>{setHomeworkId(undefined);setCourseId(id);setLessonId(null);setPage("Course",id);setExpanded(isTutor?null:courses.find(c=>c.id===id)?.modules[0]?.id||null)};
 function openFlaggedQuestion(flag:{course_id:string|null;lesson_id:string|null;question_id:string|null}){
  const c=courses.find(c=>c.id===flag.course_id),l=c&&lessons(c).find(l=>l.id===flag.lesson_id);
  if(!c||!l){setMessage("This question is no longer available. The flag history is kept.");return}
  void openLesson(c,l);
  setTargetQuestion(flag.question_id);
 }
 async function openLesson(c:TaskCourse,l:{id:string;title:string},assignmentId?:string,resume=false){
  setHomeworkId(assignmentId);setResumeOnOpen(resume||!!assignmentId);setTargetQuestion(null);
  if(l.id!==lessonId){setAnswers({});setShortAnswers({})}
  setCourseId(c.id);setLessonId(l.id);setLast(l.id);setEditingLesson(false);setQuestionEditor(null);setPage("Lesson",c.id,l.id,assignmentId);
  setLessonRevision(value=>value+1);
  if(db&&!isTutor){
   const {error}=await db.from("lesson_progress").upsert({student_id:userId,lesson_id:l.id,last_accessed_at:new Date().toISOString()},{onConflict:"student_id,lesson_id"});
   if(error)setMessage(error.message);
  }
 }
 function openHomework(task:LessonTask,id:string){void openLesson(task.course as Course,task.lesson as Lesson,id);window.scrollTo(0,0)}
 function backToHomework(){setPage("Dashboard");setHomeworkId(undefined);requestAnimationFrame(()=>document.getElementById("assigned-tasks-heading")?.scrollIntoView({block:"start"}))}
 async function load(roleOverride=role,profileOverride?:any){
  if(!db||activeStudentId.current!==userId)return;
  const client=db,requestedStudentId=userId,isTutorLoad=roleOverride==="tutor";
  const revision=++loadRevision.current;
  const isCurrent=()=>activeStudentId.current===requestedStudentId&&loadRevision.current===revision;
  setActivityLoadError("");
  try{
   const profilesRead=isTutorLoad?listRows<any>((from,to)=>client.from("profiles").select("*").order("id").range(from,to)):
    profileOverride!==undefined?Promise.resolve(profileOverride?[profileOverride]:[]):
    listRows<any>((from,to)=>client.from("profiles").select("*").eq("id",requestedStudentId).range(from,to));
   const enrolmentsRead=isTutorLoad?listRows<any>((from,to)=>client.from("enrolments").select("student_id,course_id")
    .order("student_id").order("course_id").range(from,to)):Promise.resolve([]);
   const progressRead=isTutorLoad?Promise.resolve([]):lessonProgress(client,requestedStudentId);
   const catalogueFields=`id,title,description,modules(id,course_id,title,position,lessons(id,module_id,title,position,questions(count)))`;
   const catalogue=client.from("courses").select(isTutorLoad?catalogueFields:`${catalogueFields},enrolments!inner()`);
   if(!isTutorLoad)catalogue.eq("enrolments.student_id",requestedStudentId);
   catalogue.order("created_at").order("id");
   const catalogueRead=listRows<any>((from,to)=>catalogue.range(from,to));
   const [profiles,tutorEnrolments,progressRows,courseRows]=await Promise.all([profilesRead,enrolmentsRead,progressRead,catalogueRead]);
   if(!isCurrent())return;
   const inPosition=(left:{id:string;position:number},right:{id:string;position:number})=>left.position-right.position||left.id.localeCompare(right.id);
   setCourses(courseRows.map(c=>({...c,modules:[...(c.modules??[])].sort(inPosition).map(m=>({...m,lessons:[...(m.lessons??[])].sort(inPosition).map(l=>({
    id:l.id,module_id:l.module_id,title:l.title,position:l.position,objective:"",notes:"",worked_example:"",video_url:null,resources:[],questions:[],questionCount:l.questions?.[0]?.count??0
   }))}))})));
   setStudents(profiles);setEnrolments(tutorEnrolments);setRecords(progressRows);
   setCompleted(progressRows.filter(row=>row.completed_at).map(row=>row.lesson_id));
   setLast([...progressRows].sort((a,b)=>String(b.last_accessed_at).localeCompare(String(a.last_accessed_at)))[0]?.lesson_id??null);
   setCatalogueReady(true);setCatalogueVersion(value=>value+1);
  }catch(error){if(isCurrent()){const message=error instanceof Error?error.message:"Your courses could not be loaded.";setActivityLoadError(message);setMessage(message)}}
 }
 const needsCatalogue=!isTutor||!["Dashboard","Account","Shop"].includes(page)||(page==="Dashboard"&&flagsOpen);
 useEffect(()=>{
  if(db&&session&&needsCatalogue&&!catalogueReady)void load(initialRole,profile);
 },[session?.user.id,initialRole,needsCatalogue,catalogueReady]);
 useEffect(()=>{
  if(!db||!session||!isTutor||catalogueReady||page!=="Dashboard"||readWorkspaceLocation(window.location.search,true).page!=="Dashboard")return;
  let active=true;
  setOverviewError(false);
  void tutorOverview(db).then(totals=>{if(active)setOverview(totals)},()=>{if(active)setOverviewError(true)});
  return()=>{active=false};
 },[session?.user.id,isTutor,page,catalogueReady,overviewRevision]);
 useEffect(()=>{
  if(!db||isTutor||!catalogueReady||studentHomework.loading||studentHomework.error||!needsDashboardIndex)return;
  let active=true;
  const client=db,scope=dashboardScope,lessonIds=new Set(dashboardLessonIds);
  void dashboardQuestions(client,dashboardLessonIds,userId).then(index=>{
   if(active)setDashboardProgress({scope,lessonIds,index});
  }).catch(error=>{if(active)setDashboardProgress({scope,lessonIds,index:[],error:error.message})});
  return()=>{active=false};
 },[dashboardScope,dashboardLessonIds,needsDashboardIndex,studentHomework.loading,studentHomework.error,isTutor,catalogueReady,userId]);
 useEffect(()=>{
  if(!db||page!=="Lesson"||!lessonId||index<0)return;
  let active=true;
  const client=db,id=lessonId,version=catalogueVersion;
  setOpenedLesson(undefined);
  void Promise.all([
   client.from("lessons").select("*").eq("id",id).single(),fetchAllQuestions(client,[id]),
   isTutor?Promise.resolve([]):lessonPracticeAttempts(client,id,userId)
  ]).then(([details,questions,rows])=>{
   if(details.error||questions.error)throw Error((details.error||questions.error)?.message);
   if(!active)return;
   const full:Lesson={...details.data,resources:details.data.resources??[],questions:questions.data??[],questionCount:questions.data?.length??0};
   if(!isTutor){
    const saved=restoreAnswers(full.questions,rows,userId);
    setAnswers(saved.answers);setShortAnswers(saved.shortAnswers);
    const ids=new Set(full.questions.map(question=>question.id));
    setAttemptRecords(previous=>[...previous.filter(row=>!ids.has(row.question_id)),...rows]);
   }
   setOpenedLesson({id,version,revision:lessonRevision,lesson:full});
  }).catch(error=>{if(active)setOpenedLesson({id,version,revision:lessonRevision,error:error.message})});
  return()=>{active=false};
 },[page,lessonId,index,lessonRevision,catalogueVersion,userId,isTutor]);
 useEffect(()=>{
  if(!db||!sectionKey||!catalogueReady)return;
  let active=true;
  const client=db,scope=sectionScope;
  const lessonIds=visible.flatMap(lessons).map(item=>item.id);
  const questions=sectionKey==="analytics"?listRows<import("./courses").Question & {lesson_id:string}>((from,to)=>
   client.from("questions").select("id,lesson_id,position,prompt").order("position").order("id").range(from,to)):
   (sectionKey==="progress"||sectionKey==="leaderboard")?questionIndex(client,lessonIds):
   idsInBatches(isTutor?undefined:lessonIds,ids=>fetchAllQuestions(client,ids).then(result=>{
    if(result.error)throw Error(result.error.message);
    return result.data??[];
   }));
  const activityFields="id,student_id,question_id,attempted_at,attempt_context";
  const attemptQuery=client.from("practice_attempts").select(sectionKey==="progress"?activityFields:sectionKey==="analytics"?activityFields+",is_correct":"*").order("attempted_at").order("id");
  if(!isTutor)attemptQuery.eq("student_id",userId);
  const attempts=sectionKey==="progress"||sectionKey==="analytics"||sectionKey==="leaderboard"?listRows<ReviewAttempt>((from,to)=>
   attemptQuery.range(from,to)):Promise.resolve([]);
  void Promise.all([questions,attempts,sectionKey==="analytics"?lessonProgress(client):Promise.resolve(records)]).then(([questions,attempts,progress])=>{
   if(!active)return;
   const index=groupRows(questions,row=>row.lesson_id);
   setSectionData({scope,attempts,progress,courses:visible.map(c=>({...c,modules:c.modules.map(m=>({...m,lessons:m.lessons.map(l=>({...l,questions:index.get(l.id)??[]}))}))}))});
  }).catch(error=>{if(active)setSectionData({scope,courses:[],attempts:[],progress:[],error:error.message})});
  return()=>{active=false};
 },[sectionScope,catalogueReady,isTutor,userId]);
 // Year 9 layout rollout never imports or replaces questions on login.
 // Incomplete sets remain untouched; deliberate imports remain in Content.
 // Year 10 also uses read-through layout defaults. Content imports are explicit.
 useEffect(()=>{const context=(document as any).modelContext;if(!context?.registerTool)return;const controller=new AbortController();Promise.resolve(context.registerTool({name:"open_enrolled_course",title:"Open course",description:"Open a course that is available to the current user.",inputSchema:{type:"object",properties:{courseId:{type:"string"}},required:["courseId"],additionalProperties:false},annotations:{readOnlyHint:true},execute(input:any){if(typeof input?.courseId!=="string"||!visible.some(c=>c.id===input.courseId))throw new Error("Course is unavailable");openCourse(input.courseId);return {opened:true,courseId:input.courseId}}},{signal:controller.signal})).catch(()=>{});return()=>controller.abort()},[visible]);
 async function save(table:string,data:any,id?:string){if(preview)return;const r=id?await db!.from(table).update(data).eq("id",id):await db!.from(table).insert(data);if(r.error)setMessage(r.error.message);else await load()}
 function updateDemo(change:(cs:Course[])=>Course[]){setCourses(cs=>change(cs))}
 async function addCourse(values:{title:string;description:string}){if(!isTutor)throw new Error("Tutor permission is required.");if(preview)updateDemo(cs=>[...cs,{id:crypto.randomUUID(),...values,modules:[]}]);else{const {error}=await db!.from("courses").insert(values);if(error)throw new Error(error.message);await load()}}
 async function editCourse(c:Course){const title=prompt("Course title",c.title);if(!title)return;const description=prompt("Description",c.description);if(description===null)return;if(preview)updateDemo(cs=>cs.map(x=>x.id===c.id?{...x,title,description}:x));else await save("courses",{title,description},c.id)}
 async function addModule(c:Course){const title=prompt("Module title")?.trim();if(!title)return;if(preview)updateDemo(cs=>cs.map(x=>x.id===c.id?{...x,modules:[...x.modules,{id:crypto.randomUUID(),course_id:x.id,title,position:x.modules.length,lessons:[]}]}:x));else await save("modules",{course_id:c.id,title,position:c.modules.length})}
 async function editModule(m:Module){const title=prompt("Module title",m.title)?.trim();if(!title)return;if(preview)updateDemo(cs=>cs.map(c=>({...c,modules:c.modules.map(x=>x.id===m.id?{...x,title}:x)})));else await save("modules",{title},m.id)}
 async function addLesson(m:Module){const title=prompt("Lesson title")?.trim();if(!title)return;const objective=prompt("Learning objective")||"";if(preview)updateDemo(cs=>cs.map(c=>({...c,modules:c.modules.map(x=>x.id===m.id?{...x,lessons:[...x.lessons,{id:crypto.randomUUID(),module_id:m.id,title,objective,notes:"",worked_example:"",video_url:null,resources:[],position:x.lessons.length,questions:[]}]}:x)})));else await save("lessons",{module_id:m.id,title,objective,position:m.lessons.length})}
 async function saveQuestion(l:Lesson,old:Q|null,values:QuestionValues,file:File|null,alt:string,remove:boolean){
  if(preview){if(file){setMessage("Image uploads require Supabase.");return false}const q={...values,id:old?.id||crypto.randomUUID()};updateDemo(cs=>cs.map(c=>({...c,modules:c.modules.map(m=>({...m,lessons:m.lessons.map(x=>x.id===l.id?{...x,questions:old?x.questions.map(item=>item.id===old.id?{...item,...values,image_path:remove?null:item.image_path,image_alt:remove?"":alt}:item):[...x.questions,q]}:x)}))})));setQuestionEditor(null);return true}
  let id=old?.id;
  if(old){const {error}=await db!.from("questions").update({...values,...(!file&&old.image_path&&!remove?{image_alt:alt}:{})}).eq("id",old.id);if(error){setMessage(error.message);return false}}
  else{const {data,error}=await db!.from("questions").insert({lesson_id:l.id,...values,position:l.questions.length}).select("id").single();if(error||!data){setMessage(error?.message||"Could not create question.");return false}id=data.id}
  if(file){const uploaded=await uploadQuestionImage({...values,id:id!,image_path:old?.image_path},file,alt);if(!uploaded){setMessage("Question text saved, but the image upload failed. Reopen this question to retry.");await load();setQuestionEditor(null);return true}}
  else if(remove&&old?.image_path)await removeQuestionImage(old);
  await load();setQuestionEditor(null);setMessage("Question saved.");return true;
 }
 async function uploadQuestionImage(q:Q,file:File,alt:string){if(!db){setMessage("Connect Supabase to upload diagrams.");return false}const types:{[key:string]:string}={"image/png":"png","image/jpeg":"jpg","image/webp":"webp"};if(!types[file.type]||!file.name.toLowerCase().match(/\.(png|jpe?g|webp)$/)){setMessage("Choose a PNG, JPEG or WebP image.");return false}if(file.size>8*1024*1024){setMessage("Question images must be 8 MB or smaller.");return false}const path=`${q.id}/${crypto.randomUUID()}.${types[file.type]}`;const uploaded=await db.storage.from("question-images").upload(path,file,{contentType:file.type,upsert:false});if(uploaded.error){setMessage(uploaded.error.message);return false}const saved=await db.from("questions").update({image_path:path,image_alt:alt}).eq("id",q.id);if(saved.error){await db.storage.from("question-images").remove([path]);setMessage(saved.error.message);return false}if(q.image_path)await db.storage.from("question-images").remove([q.image_path]);await load();setMessage("Diagram saved.");return true}
 async function updateQuestionAlt(q:Q,alt:string){if(!db)return false;const {error}=await db.from("questions").update({image_alt:alt}).eq("id",q.id);if(error){setMessage(error.message);return false}await load();return true}
 async function removeQuestionImage(q:Q){if(!db||!q.image_path)return false;const {error}=await db.from("questions").update({image_path:null,image_alt:""}).eq("id",q.id);if(error){setMessage(error.message);return false}await db.storage.from("question-images").remove([q.image_path]);await load();setMessage("Diagram removed.");return true}
 async function saveLessonImage(l:Lesson,kind:"notes"|"example",change:ImageEdit){if(!db)return !change.file;const pathKey=`${kind}_image_path` as const,altKey=`${kind}_image_alt` as const,oldPath=l[pathKey];if(change.file){const extension=change.file.type==="image/png"?"png":change.file.type==="image/jpeg"?"jpg":"webp";const path=`${l.id}/${kind}-${crypto.randomUUID()}.${extension}`;const uploaded=await db.storage.from("lesson-images").upload(path,change.file,{contentType:change.file.type,upsert:false});if(uploaded.error){setMessage(uploaded.error.message);return false}const saved=await db.from("lessons").update({[pathKey]:path,[altKey]:change.alt.trim()}).eq("id",l.id);if(saved.error){await db.storage.from("lesson-images").remove([path]);setMessage(saved.error.message);return false}if(oldPath)await db.storage.from("lesson-images").remove([oldPath]);return true}if(change.remove&&oldPath){const {error}=await db.from("lessons").update({[pathKey]:null,[altKey]:""}).eq("id",l.id);if(error){setMessage(error.message);return false}await db.storage.from("lesson-images").remove([oldPath]);return true}if(oldPath&&change.alt.trim()!==l[altKey]){const {error}=await db.from("lessons").update({[altKey]:change.alt.trim()}).eq("id",l.id);if(error){setMessage(error.message);return false}}return true}
 async function saveVideo(l:Lesson,url:string|null){if(url&&!embed(url)){setMessage("Use a valid YouTube or Vimeo video URL.");return false}if(preview){updateDemo(cs=>cs.map(c=>({...c,modules:c.modules.map(m=>({...m,lessons:m.lessons.map(x=>x.id===l.id?{...x,video_url:url}:x)}))})));return true}const {error}=await db!.from("lessons").update({video_url:url}).eq("id",l.id);if(error){setMessage(error.message);return false}await load();setMessage(url?"Video link saved.":"Video removed.");return true}
 async function uploadResource(l:Lesson,file:File){if(!db){setMessage("Connect Supabase to upload documents.");return}if(file.type!=="application/pdf"||!file.name.toLowerCase().endsWith(".pdf")){setMessage("Upload a PDF for in-portal viewing. Export other documents to PDF first.");return}if(file.size>20*1024*1024){setMessage("Files must be 20 MB or smaller.");return}setMessage("Uploading document…");const name=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");const path=`${l.id}/${crypto.randomUUID()}-${name}`;const result=await db.storage.from("lesson-resources").upload(path,file,{contentType:file.type,upsert:false});if(result.error){setMessage(result.error.message);return}const resources=[...l.resources,{title:file.name,path}];const saved=await db.from("lessons").update({resources}).eq("id",l.id);if(saved.error){await db.storage.from("lesson-resources").remove([path]);setMessage(saved.error.message);return}setMessage("Document uploaded.");await load()}
 function openResource(r:{title:string;url?:string;path?:string}){if(!r.path){setMessage("This external link cannot be protected inside the portal. Re-upload it as a PDF.");return}if(!r.path.toLowerCase().endsWith(".pdf")){setMessage("This file cannot be previewed. Upload a PDF version.");return}if(!db){setMessage("Connect Supabase to view documents.");return}setViewing({title:r.title,path:r.path})}
 async function submitAnswer(q:Q,selectedIndex:number,correct:boolean,response?:string){
  const studentId=userId,lock=`${studentId}:${q.id}`;
  if(db&&!practiceHistoryReady){setAnswerErrors(v=>({...v,[q.id]:"Saved answers are not available yet. Please wait or retry loading them."}));return;}
  if(pendingSubmissions.current.has(lock))return;
  pendingSubmissions.current.add(lock);setAnswerSaving(v=>({...v,[q.id]:true}));setAnswerErrors(v=>({...v,[q.id]:""}));
  const submissionKey=`${lock}:${JSON.stringify([selectedIndex,response??null])}`;
  try{
   let saved:any;
   if(db){
    const id=submissionIds.current.get(submissionKey)||crypto.randomUUID();submissionIds.current.set(submissionKey,id);
    saved=await savePracticeAttempt(db,{id,student_id:studentId,question_id:q.id,selected_index:selectedIndex,is_correct:correct,...(response===undefined?{}:{response_text:response})});
   }
   if(activeStudentId.current!==studentId)return;
   if(saved)setAttemptRecords(rows=>rows.some(a=>a.id===saved.id)?rows:[...rows,saved]);
   if(response===undefined)setAnswers(v=>({...v,[q.id]:selectedIndex}));
   else setShortAnswers(v=>({...v,[q.id]:{response,correct}}));
   submissionIds.current.delete(submissionKey);
   return true;
  }catch(error){if(activeStudentId.current===studentId)setAnswerErrors(v=>({...v,[q.id]:`Your answer was not confirmed as saved. ${error instanceof Error?error.message:"Please try again."}`}))}
  finally{pendingSubmissions.current.delete(lock);if(activeStudentId.current===studentId)setAnswerSaving(v=>({...v,[q.id]:false}))}
 }
 async function answer(q:Q,i:number){await submitAnswer(q,i,i===q.correct_index)}
 async function answerShort(q:Q,response:string){
  if(!isShortAnswer(q.options))return;
  const correct=matchesShortAnswer(response,q.options.accepted,q.options.exact);
  if(await submitAnswer(q,correct?0:1,correct,response.trim())&&resumeKey)clearPracticeDraft(practiceDraftKey(resumeKey,q.id));
 }
 async function saveStudentProfile(values:{full_name:string;year_level:string;avatar_key:string}){if(!db||!userId||userId==="preview-student")return;const profile=students.find(s=>s.id===userId);if(!profile||!("year_level" in profile)||!("avatar_key" in profile)){setMessage("Student profile choices need the one-time LMS analytics update in Supabase first.");return}const {error}=await db.from("profiles").update({full_name:values.full_name.trim(),year_level:values.year_level||null,avatar_key:values.avatar_key}).eq("id",userId);if(error){setMessage(error.message);return}await load();if(values.year_level){const {data:mine}=await db.from("enrolments").select("course_id").eq("student_id",userId);const courseIds=(mine||[]).map((row:any)=>row.course_id);const {data:enrolledCourses}=courseIds.length?await db.from("courses").select("id,title").in("id",courseIds):{data:[]};const matching=(enrolledCourses||[]).filter((c:any)=>courseYear(c.title)===values.year_level);if(matching.length===1){setMessage(`Profile saved. You’re enrolled in ${matching[0].title}. Any previous course enrolments and progress are kept.`);return}}setMessage(values.year_level?`Profile saved. A matching ${values.year_level} course will be added automatically when exactly one is available. Any previous course enrolments and progress are kept.`:"Profile saved. Your existing course enrolments and progress are kept.")}
 async function complete(){if(!lesson||isTutor)return;if(!canCompleteCore){setMessage(coreQuestionCount?`Answer all ${coreQuestionCount} ${practiceName} practice questions before marking this lesson complete.`:"This lesson needs standard practice questions before it can be completed.");return}const studentId=userId,completedLessonId=lesson.id;if(db){const timestamp=new Date().toISOString();const {data,error}=await db.from("lesson_progress").upsert({student_id:studentId,lesson_id:completedLessonId,completed_at:timestamp,last_accessed_at:timestamp},{onConflict:"student_id,lesson_id"}).select().single();if(activeStudentId.current!==studentId)return;if(error){setMessage(error.message);return}setRecords(rows=>[...rows.filter(row=>row.student_id!==studentId||row.lesson_id!==completedLessonId),data])}setCompleted(x=>[...new Set([...x,completedLessonId])]);setMessage("Lesson complete.")}
 async function enrol(student:string,course:string){await save("enrolments",{student_id:student,course_id:course})}
 const engagementNav=[["Leaderboard",Trophy] as const,["Shop",ShoppingBag] as const];
 const leaderboardAvailable=isTutor||visible.length>0;
 const nav: readonly (readonly [string, typeof LayoutDashboard])[] = isTutor?[["Dashboard",LayoutDashboard],["Courses",BookOpen],["Practice tests",FileText],["Tutor Analytics",BarChart3],["Reported Problems",Flag],["Students",Users],["Content",Layers3],...engagementNav,["Account",UserRound]]:[["Dashboard",LayoutDashboard],["Practice tests",FileText],["Progress",BarChart3],...engagementNav.filter(([name])=>name!=="Leaderboard"||leaderboardAvailable),["Account",UserRound]];
 const activeNavPage = page === "Course" || page === "Lesson" ? (isTutor ? "Courses" : "Dashboard") : page;
 const sectionLayout = page === "Lesson" ? "question" : page === "Tutor Analytics" ? "metrics" :
  ["Dashboard", "Courses", "Students", "Practice tests", "Shop"].includes(page) ? "cards" : "rows";
 const sectionLoading = <SkeletonScreen label={`Loading ${page.toLowerCase()}…`} layout={sectionLayout} heading/>;
 const catalogueStatus = db&&!catalogueReady ? (activityLoadError
  ? <section className="student-dashboard-empty"><p role="alert">Your courses could not be loaded.</p><Button onClick={()=>void load()}>Try loading again</Button></section>
  : sectionLoading) : null;
 const questionLoadError = selection?.error && <div><p role="alert">Practice questions could not be loaded.</p><Button variant="outline" onClick={()=>setLessonRevision(value=>value+1)}>Retry loading questions</Button></div>;
 const questionLoadStatus = questionLoadError || <SkeletonScreen label="Loading practice questions…" layout="compact"/>;
 const overviewLoading = !!db&&!catalogueReady&&!overview&&!overviewError;
 return <div className={pilotShellClass} data-student-theme={renderedTheme}>{mobile&&<div className="mobile-menu-backdrop" aria-hidden="true" onClick={closeMobileMenu}/>}<aside id="workspace-sidebar" className={`sidebar ${mobile?"open":""}`} onKeyDown={event=>{if(mobile&&event.key==="Escape"){event.preventDefault();closeMobileMenu()}}}>{mobile&&<button type="button" ref={menuClose} className="mobile-menu-close" aria-label="Close menu" onClick={closeMobileMenu}><X size={22} aria-hidden="true"/></button>}<div className={`brand${midnightStudentBrandPilot?" midnight-student-brand":""}`}>{midnightStudentBrandPilot?<BrandLogo/>:studentDashboardHome?<BrandLogo/>:year9CourseDarkPilot?<span className="course-brand-wordmark"><strong>notation</strong><span>education</span></span>:<BrandLogo/>}</div><button type="button" className="sidebar-collapse" aria-controls="workspace-sidebar" aria-expanded={!sidebarCollapsed} aria-label={sidebarCollapsed?"Expand sidebar":"Collapse sidebar"} title={sidebarCollapsed?"Expand sidebar":"Collapse sidebar"} onClick={()=>setSidebarCollapsed(value=>!value)}>{sidebarCollapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button>{isTutor&&<span className="side-label">TUTOR WORKSPACE</span>}<nav className={isTutor?"tutor-nav":"student-nav"} aria-label={isTutor?"Tutor pages":"Student pages"}>
  {nav.map(([name,Icon])=>{
   const active = activeNavPage === name;
   return <button type="button" key={name} aria-label={name} aria-current={active?(page===name?"page":"location"):undefined}
    title={sidebarCollapsed?name:undefined} className={active?"active":undefined} onClick={()=>{setPage(name);closeMobileMenu()}}>
    <Icon size={19} aria-hidden="true"/><span>{name}</span>
   </button>;
  })}
 </nav><div className="sidebar-footer"><nav className="announcements-nav" aria-label="Updates"><button type="button" aria-label="Announcements" title="Announcements" aria-current={page==="Announcements"?"page":undefined} className={page==="Announcements"?"active":undefined} onClick={()=>{setPage("Announcements");closeMobileMenu()}}><Megaphone size={19} aria-hidden="true"/><span>Announcements</span></button></nav><div className="side-foot">
  {isTutor?<span className="avatar">T</span>:<StudentAvatar avatarKey={currentProfile?.avatar_key} name={sidebarName}/>}
  <div><strong>{sidebarName}</strong><small>{isTutor?"Tutor":currentProfile?.year_level||"Year level not set"}</small></div>
 </div></div></aside><div className="workspace" inert={mobile}><header className="topbar"><button type="button" ref={menuTrigger} className="mobile-menu" onClick={()=>setMobile(true)} aria-label="Toggle menu" aria-controls="workspace-sidebar" aria-expanded={mobile}><Menu size={22} aria-hidden="true"/></button><span>{page==="Lesson"?`${course?.title} / ${lesson?.title}`:page==="Course"?course?.title:page}</span>{preview&&<div className="top-right"><span className="preview-badge">Preview mode</span><button onClick={()=>{setRole(isTutor?"student":"tutor");setPage("Dashboard")}}>View as {isTutor?"student":"tutor"}</button></div>}</header><main className="content" ref={studentGlowRef} data-student-glow={studentGlowEnabled?"":undefined}>{message&&<div className="notice" role="alert">{message}<button onClick={()=>setMessage("")}>Dismiss</button></div>}
 <Suspense fallback={sectionLoading}>
 {page==="Dashboard"&&!isTutor&&(catalogueStatus||<div className="student-dashboard-page"><section className="student-dashboard-hero" aria-labelledby="student-dashboard-title"><span className="eyebrow">Student workspace</span><h1 id="student-dashboard-title">Your learning</h1></section><div className="student-dashboard-body">{!primaryHomework&&!studentHomework.loading&&(!studentHomework.rows.length||dashboardProgressReady||!!currentDashboard?.error)&&<section className="student-dashboard-continue" aria-labelledby="continue-learning-heading"><div className="dashboard-section-heading"><div><h2 id="continue-learning-heading">Continue learning</h2><p>Pick up from your most recent lesson.</p></div></div>{dashboardTask?<div className="student-dashboard-lesson-card" data-proximity-glow=""><div className="dashboard-lesson-copy"><span className="dashboard-course-context">{dashboardTask.course.title} · {dashboardTask.chapter.title}</span><h3>{dashboardTask.lesson.title}</h3><p className="dashboard-lesson-description">{recentDashboardTask?"Core practice · Continue where you left off":"Core practice · Your next lesson is ready"}</p>{!practiceQuestionsReady?questionLoadStatus:dashboardCoreQuestions.length>0?<div className="dashboard-core-progress">{activityLoadError?<p role="status">Saved question progress is unavailable right now.</p>:!dashboardProgressReady?<p role="status">Loading saved question progress…</p>:<><div><span>Core questions answered</span><strong>{dashboardAnsweredCount} of {dashboardCoreQuestions.length}</strong></div><Progress value={Math.round(dashboardAnsweredCount/dashboardCoreQuestions.length*100)}/></>}</div>:<p className="dashboard-lesson-description">Practice questions will appear here when they are added.</p>}</div><Button className="dashboard-continue-button" onClick={()=>void openLesson(dashboardTask.course,dashboardTask.lesson,undefined,true)}>Continue lesson <ChevronRight size={17}/></Button></div>:<div className="student-dashboard-empty" data-proximity-glow="">{!practiceQuestionsReady?questionLoadStatus:<><strong>No lesson to continue yet</strong><p>{visible.length?"Your enrolled courses do not have an available practice lesson yet.":"Your enrolled courses will appear here once your tutor assigns them."}</p></>}</div>}</section>}<StudentNextTasks key={userId} client={db} sharedTasks={studentHomework} assignmentItems={assignedHomework} primaryTaskId={primaryHomework?.row.id} onHomeworkOpen={homeworkEnabled?openHomework:undefined} studentId={userId} courses={homeworkCourses} completed={completed} lastLessonId={last} progressReady={dashboardProgressReady} progressError={currentDashboard?.error} onRetryProgress={()=>setDashboardRevision(value=>value+1)} timezone={currentProfile?.review_timezone||"Australia/Sydney"} showAutomatic={false} onOpen={task=>{void openLesson(task.course as Course,task.lesson as Lesson)}}/><section className="student-dashboard-courses" aria-labelledby="my-courses-heading"><div className="dashboard-section-heading"><div><h2 id="my-courses-heading">My courses</h2><p>Your enrolled courses and overall progress.</p></div></div>{visible.length>0?<div className="student-dashboard-course-grid">{visible.map(c=><article className="student-dashboard-course-card" data-proximity-glow="" key={c.id}><div className="dashboard-course-card-top"><div><h3>{c.title}</h3><p>{c.description||"Your lessons are organised by chapter."}</p></div><span className="dashboard-course-icon" aria-hidden="true"><BookOpen size={20}/></span></div><div className="dashboard-course-progress"><div><span>Course progress</span><strong>{pct(c)}%</strong></div><Progress value={pct(c)}/></div><button className="dashboard-course-open" onClick={()=>openCourse(c.id)}>Open course <ChevronRight size={16}/></button></article>)}</div>:<div className="student-dashboard-empty" data-proximity-glow=""><strong>No courses assigned</strong><p>Courses assigned by your tutor will appear here.</p></div>}</section><section className="student-dashboard-review-empty" data-proximity-glow="">
 <strong>Practise my mistakes</strong>
 {!reviewOpen?<Button variant="outline" onClick={()=>setReviewOpen(true)}>Open mistake review</Button>:
 db&&(!activeSection||activeSection.error)?(activeSection?.error
  ?<p role="alert">{activeSection.error} <Button variant="outline" onClick={()=>setSectionRevision(value=>value+1)}>Try again</Button></p>
  :<SkeletonScreen label="Loading mistake reviews…"/>):
 <MistakeReview presentation="dashboard" onRefreshContent={load} key={userId} client={db} studentId={userId} entries={reviewEntries} onOpenLesson={entry=>{const c=visible.find(course=>course.id===entry.courseId),l=c&&lessons(c).find(item=>item.id===entry.lesson.id);if(c&&l)void openLesson(c,l)}} onSaved={result=>setReviewAttemptRecords(rows=>rows.some(row=>row.id===result.attempt.id)?rows:[...rows,result.attempt])}/>}
 </section></div></div>)}
 {page==="Dashboard"&&isTutor&&<><Heading eyebrow="TUTOR WORKSPACE" title="Overview" description="Manage lessons and follow student progress."/>{overviewLoading?<SkeletonScreen label="Loading overview totals…" layout="metrics"/>:<div className="stats">
 <div><strong>{catalogueReady||!db?courses.length:overview?.courses??"—"}</strong><span>Courses</span></div>
 <div><strong>{catalogueReady||!db?new Set(enrolments.map(row=>row.student_id)).size:overview?.students??"—"}</strong><span>Enrolled students</span></div>
 <div><strong>{catalogueReady||!db?courses.reduce((total,c)=>total+lessons(c).length,0):overview?.lessons??"—"}</strong><span>Lessons</span></div>
 </div>}{db&&(overview||catalogueReady)&&<Suspense fallback={<SkeletonScreen label="Checking My students…" layout="compact"/>}><TutorAttention key={userId} client={db} tutorId={userId}
 onHomework={(studentId,taskId)=>{setAttentionHomework({studentId,taskId});setPage("Students")}}
 onTest={attempt=>{setAttentionTest(attempt);setPage("Practice tests")}}/></Suspense>}{!catalogueReady&&overviewError&&<p role="alert">Overview totals could not be loaded. <Button variant="outline" onClick={()=>setOverviewRevision(value=>value+1)}>Try again</Button></p>}{db&&<details className="flagged-questions-disclosure" open={flagsOpen} onToggle={event=>setFlagsOpen(event.currentTarget.open)}><summary>Flagged questions</summary>{flagsOpen&&(catalogueStatus||<FlaggedQuestions key={userId} actorId={userId} client={db} students={students} courses={courses} attempts={attemptRecords} onOpen={openFlaggedQuestion}/>)}</details>}<section><div className="report-dashboard-link"><div><h2>Reported problems</h2><p>Review new student reports and access their full history.</p></div><Button variant="outline" onClick={()=>setPage("Reported Problems")}>Open reports</Button></div></section><section><div className="report-dashboard-link"><div><h2>Student tasks</h2><p>The next subchapter is automatic. Add extra practice from each student’s enrolled courses.</p></div><Button variant="outline" onClick={()=>setPage("Students")}>Manage student tasks</Button></div></section><section><div className="section-head"><h2>Courses</h2><NewCourseButton onCreate={addCourse}/></div><div className="cards">{courses.map(c=><CourseCard key={c.id} c={c} open={()=>openCourse(c.id)}/>)}</div></section></>}
 {page==="Courses"&&isTutor&&(catalogueStatus||<>{year10Rollout.identificationIssue&&<p className="muted">{year10Rollout.identificationIssue}</p>}<Heading eyebrow="COURSE LIBRARY" title="Courses" description="Create and organise your teaching content."/><NewCourseButton onCreate={addCourse}/><div className="cards spaced">{visible.map(c=><CourseCard key={c.id} c={c} open={()=>openCourse(c.id)}/>)}</div></>)}
 {(page==="Course"||page==="Lesson")&&(!course||page==="Lesson"&&index<0)&&
  (catalogueStatus||<section><h1>{page==="Lesson"?"Lesson unavailable":"Course unavailable"}</h1>
   <p>This link may be out of date or the course may no longer be available to you.</p>
   <Button onClick={()=>setPage(isTutor?"Courses":"Dashboard")}>{isTutor?"Back to courses":"Back to dashboard"}</Button>
  </section>)}
 {page==="Course"&&course&&<><button className="back" onClick={()=>setPage(isTutor?"Courses":"Dashboard")}><ArrowLeft size={16}/> {isTutor?"Courses":"Dashboard"}</button>{year9CourseDarkPilot||(!isTutor&&sampleModuleGrid&&renderedTheme==="midnight")?<h1 className="midnight-course-title">Courses</h1>:<div className="course-head"><Heading eyebrow="COURSE" title={course.title} description={course.description}/><div className="course-progress"><Progress value={pct(course)}/><span>{pct(course)}% complete</span></div>{isTutor&&<div className="buttons"><Button variant="outline" onClick={()=>editCourse(course)}>Edit course</Button><Button onClick={()=>addModule(course)}><Plus size={16}/> Add module</Button></div>}</div>}{isTutor&&year9Rollout.courseId===course.id&&<Chapter1RolloutStatus label="Year 9" reports={year9Rollout.reports} onOpen={id=>{const target=lessons(course).find(l=>l.id===id);if(target)void openLesson(course,target)}}/>}{isTutor&&year10Rollout.courseId===course.id&&<Chapter1RolloutStatus label="Year 10" reports={year10Rollout.reports} onOpen={id=>{const target=lessons(course).find(l=>l.id===id);if(target)void openLesson(course,target)}}/>}<section><h2>{year9CourseDarkPilot?"Learning path":"Modules"}</h2><div className={isTutor||sampleModuleGrid?"modules course-module-grid":"modules"}>{course.modules.map((m,i)=><div className="module" key={m.id}><div className="module-header"><button className="module-top" onClick={()=>setExpanded(expanded===m.id?null:m.id)} aria-expanded={expanded===m.id} aria-controls={(isTutor||sampleModuleGrid)&&expanded===m.id?`module-topics-${m.id}`:undefined}><span className="module-no">{String(i+1).padStart(2,"0")}</span><span><strong>{m.title}</strong><small>{m.lessons.length} lessons · {m.lessons.filter(l=>completed.includes(l.id)).length} complete</small></span>{expanded===m.id?<ChevronDown size={18}/>:<ChevronRight size={18}/>}</button>{isTutor&&<button className="module-edit" onClick={()=>editModule(m)}>Edit</button>}</div>{expanded===m.id&&<div className="module-lessons" id={isTutor||sampleModuleGrid?`module-topics-${m.id}`:undefined}>
 {sampleModuleGrid&&<h3>{m.title} topics</h3>}{m.lessons.map((l,j)=><button key={l.id} className="lesson-row" onClick={()=>openLesson(course,l)}><span className={`status ${completed.includes(l.id)?"done":""}`}>{completed.includes(l.id)?<Check size={15}/>:String(j+1).padStart(2,"0")}</span><span>{l.title}{assignedHomework.some(item=>item.row.lesson_id===l.id&&!item.completed)&&<span className="homework-topic-label">Homework</span>}</span><small>{isTutor?(l.video_url?"Video added":"Add video"):completed.includes(l.id)?"Completed":last===l.id?"In progress":"Lesson"}</small><ChevronRight size={16}/></button>)}{isTutor&&<button className="add-row" onClick={()=>addLesson(m)}><Plus size={16}/> Add lesson</button>}</div>}</div>)}
 {sampleModuleGrid&&Array.from({length:8},(_,i)=>{
  const id=`demo-module-${i}`;
  const isExpanded=expanded===id;
  const topics=["Introduction","Worked examples","Practice and review"];
  return <div className="module" key={id}>
   <div className="module-header"><button type="button" className="module-top" aria-expanded={isExpanded} aria-controls={isExpanded?id:undefined}
    onClick={()=>setExpanded(isExpanded?null:id)}>
    <span className="module-no">{String(course.modules.length+i+1).padStart(2,"0")}</span>
    <span><strong>Sample module {i+1}</strong><small>{topics.length} sample topics</small></span>
    {isExpanded?<ChevronDown size={18}/>:<ChevronRight size={18}/>}
   </button></div>
   {isExpanded&&<div className="module-lessons" id={id}>
    <h3>Sample module {i+1} topics</h3>
    <ul className="demo-module-topics">{topics.map((topic,j)=><li className="lesson-row" key={topic}>
     <span className="status">{String(j+1).padStart(2,"0")}</span><span>{topic}</span>
    </li>)}</ul>
   </div>}
  </div>;
 })}
 </div>{!course.modules.length&&!sampleModuleGrid&&<div className="empty">Add a module to begin this course.</div>}</section></>}
 {page==="Lesson"&&course&&lesson&&index>=0&&((!practiceQuestionsReady||!lessonLayoutReady)?<><button className="back" onClick={homeworkId?backToHomework:()=>openCourse(course.id)}><ArrowLeft size={16}/> Back</button><h1>{lesson.title}</h1>{questionLoadError||<SkeletonScreen label="Loading practice questions…" layout="question"/>}</>:<>{year9LessonDarkPilot&&<div className="lesson-study-banner" aria-hidden="true"/>}{homework?<div className="homework-view-links"><button className="back" onClick={backToHomework}><ArrowLeft size={16}/> Back to assigned tasks</button><button className="text-button" onClick={()=>{openCourse(course.id);courseOutlineAutoOpened.current.add(course.id);setExpanded(module?.id??null);window.scrollTo(0,0)}}>View full chapter</button></div>:<button className="back" onClick={()=>openCourse(course.id)}><ArrowLeft size={16}/> {course.title}</button>}<div className="lesson-layout"><article><div className="lesson-heading"><Heading eyebrow={homework?"Assigned homework":`${module?.title.toUpperCase()} · LESSON ${index+1} OF ${ordered.length}`} title={lesson.title} description={lesson.objective}/>{homework&&<section className="homework-notice" aria-label="Assigned homework details">
 <h3>Assigned homework</h3>
 <p>{assignmentDeadline(homework.row,currentProfile?.review_timezone)} · {homework.requiredCount===1?"Question 1 required":`Questions 1–${homework.requiredCount} required`}</p>
 <p role="status">{homework.answeredCount} of {homework.requiredCount} answered{homework.completed?" · Homework complete":""}</p>
 {homeworkGroup.length>1&&<label className="homework-mobile-topics">Assignment topic<select value={homeworkId} onChange={event=>{
  const item=homeworkGroup.find(item=>item.row.id===event.target.value);
  if(item)openHomework(item.task,item.row.id);
 }}>{homeworkGroup.map(item=><option key={item.row.id} value={item.row.id}>{item.task.lesson.title}{item.completed?" (complete)":""}</option>)}</select></label>}
 </section>}{!isTutor&&db&&session&&visible.some(c=>c.id===course.id)&&<ReportProblemButton key={`${userId}:${lesson.id}`} client={db} lessonId={lesson.id} contextLabel={lesson.title}/>} {isTutor&&<Button variant="outline" onClick={()=>setEditingLesson(!editingLesson)}>{editingLesson?"Close editor":"Edit lesson"}</Button>}</div>
 {editingLesson&&isTutor&&<LessonEditor key={lesson.id} lesson={{...lesson,lesson_flow:lessonFlow}} practiceQuestions={lesson.questions} onCancel={()=>setEditingLesson(false)} onSave={async (values,images)=>{if(preview){if(images.notes.file||images.example.file){setMessage("Image uploads require Supabase.");return}updateDemo(cs=>cs.map(c=>({...c,modules:c.modules.map(m=>({...m,lessons:m.lessons.map(x=>x.id===lesson.id?{...x,...values}:x)}))})));setEditingLesson(false)}else{const {error}=await db!.from("lessons").update(values).eq("id",lesson.id);if(error){setMessage(error.message);return}for(const kind of ["notes","example"] as const){if(!await saveLessonImage(lesson,kind,images[kind])){await load();setMessage("Lesson text saved, but an image could not be saved. Retry in the editor.");return}}await load();setEditingLesson(false);setMessage("Lesson saved.")}}}/>}
<LessonFlow videoReport={!isTutor&&db&&session&&lesson.video_url?<ReportProblemButton key={`video:${userId}:${lesson.id}`} client={db} lessonId={lesson.id} contextLabel={lesson.title} video/>:null} homework={!!homework} lesson={{...lesson,lesson_flow:lessonFlow}} video={lesson.video_url?embed(lesson.video_url):null} notesImage={lesson.notes_image_path?<QuestionImage client={db} bucket="lesson-images" path={lesson.notes_image_path} alt={lesson.notes_image_alt||""} tutor={false}/>:null} exampleImage={lesson.example_image_path?<QuestionImage client={db} bucket="lesson-images" path={lesson.example_image_path} alt={lesson.example_image_alt||""} tutor={false}/>:null} canEditVideo={isTutor} onSaveVideo={url=>saveVideo(lesson,url)} questionCount={isTutor?lesson.questions.length:coreQuestionCount} answeredCount={isTutor?0:coreAnsweredCount} commonMistakesAfterPractice={course?.id===year9Rollout.courseId||course?.id===year10Rollout.courseId} practice={!practiceQuestionsReady?questionLoadStatus:<>{!isTutor&&!practiceHistoryReady&&<div role="status">{activityLoadError?<><p>Saved answers could not be loaded. Practice is unavailable until they are restored.</p><Button onClick={()=>void load()}>Try loading saved answers again</Button></>:<p>Loading your saved answers…</p>}</div>} <div className="section-head">{isTutor&&<Button variant="outline" onClick={()=>setQuestionEditor(questionEditor==="new"?null:"new")}><Plus size={16}/> Add question</Button>}</div>{isTutor&&questionEditor==="new"&&<QuestionEditor onSave={(values,file,alt,remove)=>saveQuestion(lesson,null,values,file,alt,remove)} onCancel={()=>setQuestionEditor(null)}/>} <QuestionFlagsProvider key={`${userId}:${lesson.id}`} studentId={userId} lessonId={lesson.id} client={db} enabled={!isTutor&&!!db&&!!session&&flagCourseIds.has(course.id)&&visible.some(c=>c.id===course.id)}><LessonPracticeTemplate key={`${userId}:${lesson.id}`} resumeKey={resumeKey} initialQuestion={targetQuestion?()=>targetQuestion:resumeOnOpen?()=>homework?firstHomeworkQuestion?.id:resumeKey?resumePracticeQuestion(resumeKey,lesson.questions,practiceAttemptIds):undefined:undefined} config={lessonFlow.template} questions={practiceQuestions}
 homework={homework?{firstUnansweredId:firstHomeworkQuestion?.id,onNext:nextHomework?()=>openHomework(nextHomework.task,nextHomework.row.id):undefined,
 }:undefined} help={lessonFlow.practice_help||{}} workedExampleAvailable={!!(lesson.worked_example||lesson.example_image_path)} tutor={isTutor} answered={homework?.answeredCount??coreAnsweredCount} coreCount={homework?.requiredCount??coreQuestionCount} firstUnansweredId={firstUnansweredCore?.id} completed={completed.includes(lesson.id)} canComplete={canCompleteCore} hasNext={index<ordered.length-1} onComplete={complete} onNext={()=>{void openLesson(course,ordered[index+1])}}>{practiceQuestions.map((q,n)=><div className={`question ${tabularChoiceQuestionIds.has(q.id)?"question-value-table":""}`} key={q.id} id={`practice-question-${q.id}`} tabIndex={-1}>{isTutor&&<span className="eyebrow">QUESTION {n+1}</span>}{q.id==="5c000005-0000-4000-8000-670000000006"&&<span className="practice-calculator-label"><Calculator size={15} aria-hidden="true"/>Calculator allowed</span>}{!isTutor&&db&&session&&visible.some(c=>c.id===course.id)&&<ReportProblemButton key={`${userId}:${q.id}`} client={db} lessonId={lesson.id} questionId={q.id} contextLabel={`${lesson.title} · Question ${n+1}`}/>}{isTutor&&<button className="question-edit" onClick={()=>setQuestionEditor(questionEditor===q.id?null:q.id)}>Edit question</button>}{q.id==="4c000004-0000-4000-8000-650000000022"?<LinearRelationTablePrompt prompt={structuredPractice?practicePrompt(q.prompt):q.prompt}/>:<h3><FormattedQuestionPrompt question={q} text={structuredPractice?practicePrompt(q.prompt):q.prompt}/></h3>}{structuredPractice&&lessonFlow.template?.reasoning_prompts[q.id]&&<p className="sign-reasoning-hint"><MathText text={lessonFlow.template.reasoning_prompts[q.id]}/></p>}{structuredPractice&&hasPracticeHelp(questionHelp(q))&&<QuestionHelp key={q.id} id={`question-help-${q.id}`} help={questionHelp(q)!}/>}<QuestionImage key={`${q.id}-${q.image_path||"empty"}`} client={db} path={q.image_path||null} alt={q.image_alt||""} tutor={false} onUpload={(file,alt)=>uploadQuestionImage(q,file,alt)} onAlt={alt=>updateQuestionAlt(q,alt)} onRemove={()=>removeQuestionImage(q)}/><FormattedQuestionDisplay question={q}/>{isGraphChoice(q.options)&&<LinearGraph graph={q.options.graph}/>}
{!isTutor&&<QuestionWhiteboard/>}<>{multipleChoiceOptions(q.options)?<><div className={`options ${tabularChoiceQuestionIds.has(q.id)?"value-table-options":""}`}>{multipleChoiceOptions(q.options)!.map((o,i)=>tabularChoiceQuestionIds.has(q.id)?<ValueTableChoice key={i} letter={"ABCD"[i]} option={tabularChoiceOption(q,o)} disabled={answers[q.id]!==undefined||isTutor||!!answerSaving[q.id]||!practiceHistoryReady} className={answers[q.id]!==undefined&&i===q.correct_index?"correct":answers[q.id]===i?"incorrect":""} onSelect={()=>answer(q,i)}/>:<button key={i} disabled={answers[q.id]!==undefined||isTutor||!!answerSaving[q.id]||!practiceHistoryReady} className={answers[q.id]!==undefined&&i===q.correct_index?"correct":answers[q.id]===i?"incorrect":""} onClick={()=>answer(q,i)}><span>{"ABCD"[i]}</span><MathText text={o}/></button>)}</div>{answers[q.id]!==undefined&&<div className={`feedback ${answers[q.id]===q.correct_index?"right":"wrong"}`}><strong>{answers[q.id]===q.correct_index?"Correct":"Not quite"}</strong><p>Answer: {"ABCD"[q.correct_index]}. <MathText text={q.explanation}/></p></div>}{isTutor&&<div className="feedback right"><strong>Teaching key: {"ABCD"[q.correct_index]}</strong><p><MathText text={q.explanation}/></p></div>}</>:<ShortAnswerPractice q={q} draftScope={resumeKey?draftScope(resumeKey,q,practiceAttemptIds.get(q.id)??null):undefined} result={shortAnswers[q.id]} tutor={isTutor} disabled={!practiceHistoryReady} onAnswer={response=>answerShort(q,response)} onRetry={()=>setShortAnswers(a=>{const next={...a};delete next[q.id];return next})}/>}</>{isTutor&&questionEditor===q.id&&<QuestionEditor key={q.id} question={q} onSave={(values,file,alt,remove)=>saveQuestion(lesson,q,values,file,alt,remove)} onCancel={()=>setQuestionEditor(null)}/>} {answerSaving[q.id]&&<p className="answer-save-status" role="status">Saving answer…</p>}{answerErrors[q.id]&&<p className="answer-save-error" role="alert">{answerErrors[q.id]}</p>} {multipleChoiceOptions(q.options)&&answers[q.id]!==undefined&&!isTutor&&<button className="retry-question" onClick={()=>setAnswers(a=>{const next={...a};delete next[q.id];return next})}>Try again</button>}{!isTutor&&flagCourseIds.has(course.id)&&<FlagQuestionButton questionId={q.id} questionNumber={n+1}/>}</div>)}</LessonPracticeTemplate></QuestionFlagsProvider>{!lesson.questions.length&&<p className="muted">Your tutor can add practice questions here.</p>}</>} resources={lesson.resources.length||isTutor?<><div className="section-head">{isTutor&&<div className="resource-controls"><label className="upload-label">Upload PDF<input type="file" accept=".pdf,application/pdf" onChange={e=>{const f=e.target.files?.[0];if(f)uploadResource(lesson,f);e.target.value=""}} /></label></div>}</div>{lesson.resources.map((r,i)=><button type="button" key={i} onClick={()=>openResource(r)} className="resource"><FileText size={18}/>{r.title}<span>{r.path?.toLowerCase().endsWith(".pdf")?"View here":"PDF required"}</span></button>)}{!lesson.resources.length&&<p className="muted">No resources for this lesson.</p>}</>:null}/>
 {(!homework||homework.row.question_scope!=="all"&&homework.row.question_scope!=="core")&&<div className="lesson-actions">{!homework&&<Button variant="outline" disabled={index<=0} onClick={()=>openLesson(course,ordered[index-1])}>Previous lesson</Button>}<Button variant="outline" disabled={completed.includes(lesson.id)||isTutor||!canCompleteCore} title={!canCompleteCore&&!isTutor?`Answer all ${coreQuestionCount} ${practiceName} questions to unlock completion.`:undefined} onClick={complete}>{completed.includes(lesson.id)?"Completed ✓":"Mark complete"}</Button>{!homework&&<Button disabled={index>=ordered.length-1} onClick={()=>openLesson(course,ordered[index+1])}>Next lesson <ChevronRight size={16}/></Button>}</div>}{!homework&&!isTutor&&practiceHistoryReady&&!completed.includes(lesson.id)&&<p className="completion-requirement" role="status">{coreQuestionCount===0?`A tutor must add ${practiceName} practice questions before this lesson can be completed.`:canCompleteCore?`All ${practiceName} questions answered. You can mark this lesson complete.`:`Answer ${coreQuestionCount-coreAnsweredCount} more ${practiceName} question${coreQuestionCount-coreAnsweredCount===1?"":"s"} to unlock completion.`}</p>}</article><aside className={homework?"lesson-aside homework-view-aside":"lesson-aside"}>{homework?<div className="sticky homework-group"><h3>This assignment</h3><div className="outline">
 {homeworkGroup.map(item=><button key={item.row.id} type="button" className={item.row.id===homeworkId?"selected":undefined} aria-current={item.row.id===homeworkId?"step":undefined} onClick={()=>openHomework(item.task,item.row.id)}>{item.task.lesson.title}{item.completed&&<Check size={15} aria-label="Complete"/>}</button>)}
 </div></div>:<div className="sticky lesson-progress"><span className="eyebrow">YOUR PROGRESS</span><h3>{module?.title}</h3><Progress value={module?.lessons.length?Math.round(100*module.lessons.filter(l=>completed.includes(l.id)).length/module.lessons.length):0}/><p>{module?.lessons.filter(l=>completed.includes(l.id)).length} of {module?.lessons.length} lessons complete</p><div className={isTutor?"outline lesson-progress-list":"outline lesson-progress-list lesson-outline-compact"} role="region" aria-label="Chapter lessons" tabIndex={0}>
 {module?.lessons.map((entry,i)=>{
  const current=entry.id===lesson.id;
  const done=completed.includes(entry.id);
  const hasHomework=assignedHomework.some(item=>item.row.lesson_id===entry.id&&!item.completed);
  const compact=!isTutor&&!current;
  const code=compact?entry.title.match(/^\d+[A-Z]\b/)?.[0]:undefined;
  const shortTitle=code??(/^chapter \d+ overview\b/i.test(entry.title)?"Intro":String(i+1));
  const label=compact&&!code?`${shortTitle} — ${entry.title}`:entry.title;
  return <button type="button" key={entry.id} className={`${current?"selected ":""}${done?"completed":"upcoming"}`}
   aria-current={current?"step":undefined} aria-label={isTutor?undefined:`${label}${done?", complete":""}${hasHomework?", homework":""}`}
   title={compact?entry.title:undefined} onClick={()=>openLesson(course,entry)}>
   {!compact&&<span className="lesson-outline-number" aria-hidden={isTutor?undefined:true}>{done?"✓":i+1}</span>}
   <span className="lesson-outline-title">{compact?shortTitle:entry.title}</span>
   {compact&&done&&<Check size={12} aria-hidden="true"/>}
   {hasHomework&&<span className="homework-topic-label">Homework</span>}
  </button>;
 })}
 </div></div>}</aside></div></>)}
 {page==="Shop"&&<StudentShop key={userId} client={db} avatarKey={currentProfile?.avatar_key} tutor={isTutor}/>}
 {page==="Leaderboard"&&leaderboardAvailable&&(process.env.NEXT_PUBLIC_LMS_TARGET==="preview"?<PreviewLeaderboard tutor={isTutor?{students:students.filter(s=>s.role==="student"),enrolments}:undefined} key={userId} client={db} studentId={userId} avatar={currentProfile?.avatar_key}
  courses={activeSection?.courses??[]} attempts={activeSection?.attempts??[]} progress={records} ready={isTutor||!db||!!activeSection&&!activeSection.error}
  progressError={activeSection?.error??""} onRetryProgress={()=>setSectionRevision(value=>value+1)}
  onPractice={!isTutor&&dashboardTask?()=>void openLesson(dashboardTask.course,dashboardTask.lesson,undefined,true):undefined} onHomework={isTutor?undefined:backToHomework}/>:<StudentLeaderboard tutor={isTutor?{students:students.filter(s=>s.role==="student")}:undefined} key={userId} client={db} studentId={userId} avatar={currentProfile?.avatar_key}
   onPractice={!isTutor&&dashboardTask?()=>void openLesson(dashboardTask.course as Course,dashboardTask.lesson as Lesson):undefined}
   onHomework={isTutor?undefined:()=>{setPage("Dashboard");requestAnimationFrame(()=>document.getElementById("assigned-tasks-heading")?.scrollIntoView({block:"start"}))}}/>)}
 {page==="Progress"&&<><div className="progress-page-heading"><h1>Progress</h1><p>Track your practice activity and completed lessons across your courses.</p></div><PracticeActivity key={userId} studentId={userId} courses={activeSection?.courses??[]} attempts={[...(activeSection?.attempts??[]),...reviewAttemptRecords]} progress={records} timezone={students.find(s=>s.id===userId)?.review_timezone} loading={!!db&&!activeSection} error={activeSection?.error} onRetry={()=>setSectionRevision(value=>value+1)} title="Practice activity" layout="student-progress" showEyebrow={false}/>{visible.map(c=><div className="progress-card" data-proximity-glow="" key={c.id}><div><h3>{c.title}</h3><p>{lessons(c).filter(l=>completed.includes(l.id)).length} of {lessons(c).length} lessons completed</p></div><strong>{pct(c)}%</strong><Progress value={pct(c)}/></div>)}</>}
 {page==="Reported Problems"&&isTutor&&db&&<ReportedProblems key={userId} client={db} onOpen={report=>{const targetCourse=courses.find(c=>c.id===report.course_id);const targetLesson=targetCourse&&lessons(targetCourse).find(l=>l.id===report.lesson_id);if(!targetCourse||!targetLesson){setMessage("The reported content is no longer available. The ticket history is preserved.");return}void openLesson(targetCourse,targetLesson);setTargetQuestion(report.question_id)}}/>}
 {page==="Tutor Analytics"&&isTutor&&(db&&(!activeSection||activeSection.error)?(activeSection?.error?<p role="alert">{activeSection.error} <Button onClick={()=>setSectionRevision(value=>value+1)}>Try again</Button></p>:sectionLoading):<TutorAnalytics students={students} courses={activeSection?.courses??courses} enrolments={enrolments} progressRecords={activeSection?.progress??records} attempts={activeSection?.attempts??[]} client={db} tutorId={userId} onOpenQuestion={openFlaggedQuestion}/>)}
 {page==="Students"&&isTutor&&(catalogueStatus||<><Heading eyebrow="PEOPLE" title="Students" description="Manage course enrolments and assigned homework."/><StudentsSection key={userId} students={students.filter(student=>student.role==="student")} tutors={students.filter(profile=>profile.role==="tutor")} courses={courses} enrolments={enrolments} db={db} userId={userId} enrol={enrol} attention={attentionHomework} onAttentionOpened={()=>setAttentionHomework(undefined)}/></>)}
 {page==="Content"&&isTutor&&(catalogueStatus||<ContentWorkspace client={db} actorId={userId} courses={courses}
  catalogueVersion={catalogueVersion} onOpenCourse={openCourse} onCreateCourse={addCourse} onRefresh={load} onMessage={setMessage}
  onCourseRemoved={()=>{setCourseId(null);setPage("Courses")}}/>)}
 {page==="Practice tests"&&(catalogueStatus||<PracticeTests key={userId} client={db} userId={userId}
   tutor={isTutor} courses={visible} students={students} attention={attentionTest} onAttentionOpened={()=>setAttentionTest(undefined)} email={session?.user.email??""}/>)}
 {page==="Announcements"&&((isTutor&&catalogueStatus)||<Announcements key={userId} client={db} canPublish={isTutor&&currentProfile?.role==="tutor"} students={isTutor?students:[]}/>)}
 {page==="Account"&&<><Heading eyebrow="ACCOUNT" title="Your account"/><div className="account-card" data-proximity-glow={isTutor?undefined:""}>{isTutor?<span className="avatar">T</span>:<StudentAvatar avatarKey={currentProfile?.avatar_key} name={currentProfile?.full_name||"Student"}/>}<div><strong>{currentProfile?.full_name||(db?(isTutor?"Tutor account":"Student account"):"Preview account")}</strong><p>{isTutor?"Tutor":currentProfile?.year_level||"Student"}</p>{accountEmail&&<p className="break-all"><strong>Email</strong> {accountEmail}</p>}</div></div>{!isTutor&&<section className="appearance-card" data-proximity-glow="" aria-labelledby="appearance-heading"><div><h2 id="appearance-heading">Appearance</h2><p>Choose the study view that feels right for you.</p></div><label htmlFor="student-theme">Colour scheme<select id="student-theme" value={studentTheme} onChange={event=>updateStudentTheme(event.target.value as "light"|"midnight")}><option value="light">Classic light</option><option value="midnight">Midnight study</option></select></label></section>}{!isTutor&&<StudentProfileEditor key={students.find(s=>s.id===userId)?.id||"student-profile"} profile={students.find(s=>s.id===userId)} onSave={saveStudentProfile}/ >}{db&&url&&key&&<AccountPasswordForm key={"account-password:"+userId} client={db} backendUrl={url} publicKey={key} userId={userId}/>}
 {db?<Button variant="outline" onClick={()=>void db?.auth.signOut()}>Sign out</Button>:<p className="muted">Preview changes last only while this page is open. Connect Supabase for real accounts and saved progress.</p>}</>}
 </Suspense></main></div>{viewing&&db&&<Suspense fallback={<p role="status">Opening document…</p>}><PdfViewer client={db} path={viewing.path} title={viewing.title} onClose={()=>setViewing(null)}/></Suspense>}</div>
}
function Heading({eyebrow,title,description}:{eyebrow:string;title:string;description?:string}){return <div className="heading"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{description&&<p>{description}</p>}</div>}
function StudentProfileEditor({profile,onSave}:{profile:any;onSave:(values:{full_name:string;year_level:string;avatar_key:string})=>Promise<void>}){const [name,setName]=useState(profile?.full_name||""),[year,setYear]=useState(profile?.year_level||""),[avatar,setAvatar]=useState(profile?.avatar_key||"book"),[saving,setSaving]=useState(false);const ready=!!profile&&"year_level" in profile&&"avatar_key" in profile;return <section className="student-profile-editor" data-proximity-glow=""><div><span className="eyebrow">STUDENT PROFILE</span><h2>Profile details</h2><p>Choose a recognisable avatar and keep your year level up to date.</p></div><label>Full name<input value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/></label><label>Year level<select value={year} onChange={e=>setYear(e.target.value)}><option value="">Choose year level</option>{[7,8,9,10,11,12].map(n=><option key={n}>Year {n}</option>)}</select></label><StudentAvatarChooser value={avatar} onChange={setAvatar}/>{!ready&&<p className="migration-hint">Profile choices will save after the one-time LMS analytics update is applied in Supabase.</p>}<Button disabled={saving||!ready||!name.trim()} onClick={async()=>{setSaving(true);try{await onSave({full_name:name,year_level:year,avatar_key:avatar})}finally{setSaving(false)}}}>{saving?"Saving…":"Save profile"}</Button></section>}
function CourseCard({c,open}:{c:Course;open:()=>void}){return <div className="course-card"><div className="symbol"><BookOpen size={23}/></div><span className="eyebrow">COURSE</span><h3>{c.title}</h3><p>{c.description}</p><div className="card-end"><button onClick={open}>Manage course<ChevronRight size={17}/></button></div></div>}
