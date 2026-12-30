"use client";

import SkeletonScreen from "./SkeletonScreen";
import {lazy, Suspense, useEffect, useRef, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ArrowLeft, ArrowRight, ChevronDown, Plus} from "lucide-react";
import {Button} from "@/components/ui/button";
import {groupRows} from "./workspace-data";
import {
  attemptDate, draftKey, hasPrompts, loadTests, readDraft, totalMarks,
  type AttemptSummary, type Paper, type PaperSummary, type TestAttempt, type TestCourse
} from "./practice-tests";
import {DrivePaper, TutorFolder} from "./TestDrive";
import AssignPracticeTest from "./AssignPracticeTest";
import "./practice-tests.css";

const AnswerSheet = lazy(() => import("./TestSheets").then(module => ({default: module.AnswerSheet})));
const MarkSheet = lazy(() => import("./TestSheets").then(module => ({default: module.MarkSheet})));
const PaperEmail = lazy(() => import("./TestSheets").then(module => ({default: module.PaperEmail})));
const TestResult = lazy(() => import("./TestSheets").then(module => ({default: module.TestResult})));
const MathText = lazy(() => import("./MathText"));
const PdfViewer = lazy(() => import("./PdfViewer"));
const PublishTest = lazy(() => import("./PublishTest"));
const HandwrittenResult = lazy(() => import("./HandwrittenResult"));
const TutorSolution = lazy(() => import("./HandwrittenResult").then(module => ({default: module.TutorSolution})));

type Props = {
  attention?: AttemptSummary;
  onAttentionOpened?: () => void;
  client: SupabaseClient | null;
  userId: string;
  tutor: boolean;
  email: string;
  courses: TestCourse[];
  students: {id: string; full_name: string}[];
};
type View = "library" | "create" | {paper: Paper; attempt?: AttemptSummary; saved?: TestAttempt};

const chapterOf = (paper: PaperSummary) => Number(paper.title.match(/\bChapter (?:Test )?(\d+)\b/i)?.[1] ?? 0);
const kindOf = (paper: PaperSummary) => /\bChapter Test\b/i.test(paper.title) ? "tests" : /\b(?:Knowledge )?Checkpoint\b/i.test(paper.title) ? "checkpoints" : "";
const checkpointOf = (paper: PaperSummary) => Number(paper.title.match(/\bCheckpoint (\d+)\b/i)?.[1] ?? 0);

export default function PracticeTests({client, userId, tutor, email, courses, students, attention, onAttentionOpened}: Props) {
  const [view, setView] = useState<View>("library");
  const [courseId, setCourseId] = useState("");
  const [kind, setKind] = useState("");
  const [recentChapter, setRecentChapter] = useState("");
  const [version, setVersion] = useState(0);
  const [catalogue, setCatalogue] = useState<Awaited<ReturnType<typeof loadTests>>>();
  const [failed, setFailed] = useState(false);
  const [showSheet, setShowSheet] = useState(false);
  const [hasOpenedPaper, setHasOpenedPaper] = useState(false);
  const [openingPaper, setOpeningPaper] = useState("");
  const [allowRetake, setAllowRetake] = useState(false);
  const [paperError, setPaperError] = useState(false);
  const request = useRef<AbortController>(undefined);
  const knownCourses = new Map(courses.map(course => [course.id, course]));
  if (!tutor) for (const paper of catalogue?.papers ?? []) {
    if (!knownCourses.has(paper.course_id)) {
      const year = paper.title.match(/^Year \d+/)?.[0];
      knownCourses.set(paper.course_id, {id: paper.course_id, title: year ? year + " past tests" : "Past course"});
    }
  }
  const libraryCourses = [...knownCourses.values()].filter(course =>
    tutor || !catalogue || catalogue.papers.some(paper => paper.course_id === course.id));
  const selectedCourse = libraryCourses.some(course => course.id === courseId) ? courseId : libraryCourses[0]?.id;
  const inLibrary = view === "library";

  useEffect(() => {
    if (!client || !inLibrary) return;
    let cancelled = false;
    loadTests(client, tutor ? undefined : userId).then(data => {
      if (!cancelled) setCatalogue(data);
    }).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => { cancelled = true; };
  }, [client, tutor, userId, inLibrary, version]);

  useEffect(() => () => request.current?.abort(), []);

  function open(next: View) {
    request.current?.abort();
    setOpeningPaper("");
    setPaperError(false);
    setView(next);
    setShowSheet(!tutor && typeof next === "object" && hasPrompts(next.paper));
    setHasOpenedPaper(false);
    if (next === "library") setCatalogue(undefined);
    setFailed(false);
    window.scrollTo(0, 0);
  }

  async function openPaper(id: string, attempt?: AttemptSummary) {
    if (!client) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setOpeningPaper(id);
    setPaperError(false);
    try {
      const {data, error} = await client.from("practice_tests").select("*").eq("id", id)
        .abortSignal(controller.signal).single<Paper>();
      if (controller.signal.aborted) return;
      if (error || !data) throw error;
      setAllowRetake(!!catalogue?.assigned.has(id));
      open({paper: data, attempt});
    } catch {
      if (!controller.signal.aborted) {
        setOpeningPaper("");
        setPaperError(true);
      }
    }
  }

  useEffect(() => {
    if (!client || !tutor || !attention) return;
    void openPaper(attention.test_id, attention).finally(() => onAttentionOpened?.());
  }, [client, tutor, attention]);

  const names = new Map(students.map(s => [s.id, s.full_name || "Student"]));
  const studentName = names.get(userId);
  const courseNames = new Map([...knownCourses.values()].map(c => [c.id, c.title]));
  const back = <button className="back" onClick={() => open("library")}><ArrowLeft size={16}/> Practice tests</button>;
  if (!client) return <p>Sign in to access course tests and saved results.</p>;
  if (view === "create") return <div className="test-workspace">{back}
    <PublishTest client={client} userId={userId} email={email} courses={courses} initialCourse={selectedCourse ?? ""}
      onPublished={id => { setCourseId(id); open("library"); }}/>
  </div>;

  if (typeof view === "object") {
    const {paper, attempt, saved} = view;
    const student = attempt && names.get(attempt.student_id);
    const studentResult = !tutor && (attempt || saved);
    const inline = !tutor && hasPrompts(paper);
    const previewOnly = tutor && !attempt;
    const conditions = paper.questions[0]?.display;
    const statedTime = [
      conditions?.readingMinutes === undefined ? null : `${conditions.readingMinutes} min reading`,
      conditions?.writingMinutes === undefined ? null : `${conditions.writingMinutes} min writing`
    ].filter(Boolean).join(" · ");
    return <div className={inline ? "test-workspace test-inline" : "test-workspace"}>
      <div className="test-row test-paper-nav">
        {back}
        {tutor && <div className="test-row"><TutorFolder client={client}/>
          <Suspense><TutorSolution client={client} testId={paper.id}/></Suspense>
        </div>}
      </div>
      <div className="heading">
        <span className="eyebrow">{courseNames.get(paper.course_id)}</span>
        <h1>{paper.title}</h1>
        <p>{tutor && student && <>{student} · </>}{paper.questions.length} parts · {totalMarks(paper)} marks
          {statedTime && ` · ${statedTime}`}</p>
      </div>
      {previewOnly && <details className="test-panel test-pad test-assignment-controls">
        <summary>Manage assignments</summary>
        <AssignPracticeTest key={paper.id} client={client} testId={paper.id} names={names}/>
      </details>}
      {studentResult ? <TestResult client={client} paper={paper} id={studentResult.id} initial={saved}
        studentName={studentName} onRetry={allowRetake ? () => open({paper}) : undefined}/> : <>
        {!tutor && <section className="test-panel test-pad test-instructions">
          <h2>Show all working on paper</h2>
          <p><strong>Answering online?</strong> Submit your final answers here for tutor review. Then email your tutor photos or scans of every page of working.</p>
          <details>
            <summary><span>Doing the whole test on paper?</span><ChevronDown size={16}/></summary>
            <p>Email your tutor all answers and working together. You can skip the online answer sheet.</p>
            <PaperEmail client={client} paper={paper} studentName={studentName}/>
          </details>
          {!!conditions?.instructions?.length && <details>
            <summary><span>Paper instructions</span><ChevronDown size={16}/></summary>
            <ol>{conditions.instructions.map((instruction,i) => <li key={i}><MathText text={instruction}/></li>)}</ol>
          </details>}
        </section>}
        {!previewOnly && <div className="test-switch">
          <Button variant={showSheet ? "outline" : "default"} aria-pressed={!showSheet} onClick={() => {
            setShowSheet(false);
            setHasOpenedPaper(true);
          }}>Full paper</Button>
          <Button variant={showSheet ? "default" : "outline"} aria-pressed={showSheet} onClick={() => setShowSheet(true)}>
            {tutor ? "Marking" : inline ? "Questions & answers" : "Answers"}
          </Button>
        </div>}
        <div className={previewOnly ? "test-preview" : "test-desk"} data-sheet={showSheet}>
          {(!inline || hasOpenedPaper) && (paper.drive_url ? <DrivePaper url={paper.drive_url} title={paper.title}/> :
            paper.pdf_path ? <Suspense fallback={<SkeletonScreen label="Loading paper…" layout="paper"/>}>
              <PdfViewer key={paper.id} client={client} path={paper.pdf_path} title={paper.title} paper/>
            </Suspense> : <p role="alert">Paper unavailable. Please contact your tutor.</p>)}
          {tutor && attempt && <MarkSheet client={client} paper={paper} attempt={attempt} onDone={() => open("library")}/>}
          {!tutor && <AnswerSheet client={client} paper={paper} studentId={userId} history={catalogue?.history ?? []} onSaved={result => open({paper, saved: result})}/>}
        </div>
        {previewOnly && <Suspense fallback={<p role="status">Loading marking options…</p>}>
          <HandwrittenResult client={client} paper={paper} onSaved={() => open("library")}/>
        </Suspense>}
      </>}
    </div>;
  }

  const papers = catalogue?.papers.filter(p => p.course_id === selectedCourse && (!kind || kindOf(p) === kind));
  const chapters = [...groupRows(papers ?? [], paper => String(chapterOf(paper)))].sort(([a], [b]) => (Number(a) || Infinity) - (Number(b) || Infinity));
  const defaultChapter = chapters.find(([chapter]) => recentChapter === selectedCourse + ":" + chapter)?.[0];
  const attempts = groupRows(catalogue?.history ?? [], row => row.test_id);
  return <div className="test-workspace">
    <div className="test-row test-heading">
      <div className="heading">
        <span className="eyebrow">{tutor ? "TUTOR WORKSPACE" : "STUDENT WORKSPACE"}</span>
        <h1>Practice tests</h1>
        <p>{tutor ? "Publish papers to a course and review student answers." : "Answer online or on paper. Either way, do all working on paper and email it to your tutor."}</p>
      </div>
      {tutor && <div className="test-row">
        <TutorFolder client={client} editable/>
        <Button disabled={!courses.length} onClick={() => open("create")}><Plus/> Add test</Button>
      </div>}
    </div>
    <div className="test-library-filters">
      {libraryCourses.length > 1 && <div className="test-course-switch" role="group" aria-label="Course">
        {libraryCourses.map(course => <Button key={course.id} variant={course.id === selectedCourse ? "default" : "outline"}
          aria-pressed={course.id === selectedCourse} onClick={() => setCourseId(course.id)}>
          {course.title.replace(/^(Year \d+) MM acceptance$/, "$1")}
        </Button>)}
      </div>}
      <label className="test-type-filter">Assessment type
        <select value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">All assessments</option>
          <option value="tests">Chapter Tests</option>
          <option value="checkpoints">Knowledge Checkpoints</option>
        </select>
      </label>
    </div>
    {paperError && <p role="alert">Could not open the assessment. Select it again to retry.</p>}
    {failed ? <div role="alert">Unable to load practice tests. <Button variant="outline" onClick={() => {
      setFailed(false); setVersion(v => v + 1);
    }}>Try again</Button></div> :
    !papers ? <SkeletonScreen label="Loading tests…" layout="cards"/> :
    !papers.length ? <p className="test-panel test-pad">{tutor && !courses.length ? "Create a course to add a test." : kind ? "No assessments match this filter." : tutor ? "No practice tests published here yet." : "No assigned tests or past submissions for this course."}</p> :
    <div className="test-chapter-grid">{chapters.map(([chapter, items]) => <details className="test-panel test-chapter"
      key={selectedCourse + ":" + chapter + ":" + kind} open={chapter === defaultChapter}>
      <summary><span>{chapter !== "0" ? "Chapter " + chapter : "Other assessments"}</span><small>{items.length} {items.length === 1 ? "paper" : "papers"}</small><ChevronDown size={16}/></summary>
      {items.sort((a, b) => Number(kindOf(b) === "tests") - Number(kindOf(a) === "tests") ||
        checkpointOf(a) - checkpointOf(b) || a.title.localeCompare(b.title)).map(paper => {
      const rows = attempts.get(paper.id) ?? [];
      const pending = rows.filter(a => a.score === null).length;
      const assigned = !!catalogue?.assigned.has(paper.id);
      const draft = !tutor && assigned && readDraft(draftKey(userId, paper), paper.part_count);
      const resume = draft && draft.answers.some(a => a.trim()) && !rows.some(row => row.id === draft.id);
      const {part_count: parts, total_marks: total} = paper;
      const latest = rows[0];
      const title = paper.title.replace(/^Year \d+ Chapter \d+ (?=Knowledge Checkpoint)/, "").replace(/^Year \d+ /, "");
      function showPaper(attempt?: AttemptSummary) {
        setRecentChapter(selectedCourse + ":" + chapter);
        void openPaper(paper.id, attempt);
      }
      return <article className="test-card test-compact-card" key={paper.id}>
        <div className="test-compact-row">
          <div>
            <h2>{title}</h2>
            <p>{parts} parts · {total} marks
              {tutor && rows.length > 0 ? ` · ${rows.length} submitted${pending ? ` · ${pending} to mark` : ""}` :
                !tutor && resume ? " · Draft saved" : !tutor && latest ? (latest.score === null ? " · Awaiting marks" : ` · ${latest.score}/${total}`) : ""}
            </p>
          </div>
          <Button size="sm" variant="outline" disabled={!!openingPaper} onClick={() => showPaper(!tutor && !resume ? latest : undefined)}>
            {openingPaper === paper.id ? "Opening…" : tutor ? "View paper" : resume ? "Resume" : latest ? "View result" : "Start"}
          </Button>
        </div>
        {rows.length > 0 && <details>
          <summary>
            <span>{tutor ? "Submissions" : "Attempt history"}</span>
            {!tutor && <strong>{rows[0].score === null ? "Awaiting marks" : `Latest  ${rows[0].score}/${total}`}</strong>} <ChevronDown size={17}/>
          </summary>
          {!tutor && assigned && !resume && <Button size="sm" variant="outline" className="test-retake" disabled={!!openingPaper} onClick={() => showPaper()}>Retake test</Button>}
          {rows.map(row => <button key={row.id} disabled={!!openingPaper} className="test-row test-history"
            onClick={() => showPaper(row)}>
            <div>{tutor && <strong>{names.get(row.student_id) || "Student"}</strong>}<small>{attemptDate(row)} · {row.source === "handwritten" ? "Handwritten" : "Online"} · {row.id.slice(0, 8)}</small></div>
            <span>{row.score === null ? (tutor ? "Mark answers" : "Awaiting marks") : `${row.score}/${total}`} <ArrowRight size={15}/></span>
          </button>)}
        </details>}
      </article>;
    })}</details>)}</div>}
  </div>;
}
