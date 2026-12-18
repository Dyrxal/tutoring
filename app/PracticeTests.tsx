"use client";

import {lazy, Suspense, useEffect, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ArrowLeft, ArrowRight, ChevronDown, FileText, Plus} from "lucide-react";
import {Button} from "@/components/ui/button";
import {groupRows} from "./workspace-data";
import {
  attemptDate, draftKey, hasPrompts, loadTests, readDraft, totalMarks,
  type AttemptSummary, type Paper, type TestAttempt, type TestCourse
} from "./practice-tests";
import {AnswerSheet, MarkSheet, PaperEmail, TestResult} from "./TestSheets";
import {DrivePaper, TutorFolder} from "./TestDrive";
import "./practice-tests.css";

const PdfViewer = lazy(() => import("./PdfViewer"));
const PublishTest = lazy(() => import("./PublishTest"));

type Props = {
  client: SupabaseClient | null;
  userId: string;
  tutor: boolean;
  email: string;
  courses: TestCourse[];
  students: {id: string; full_name: string}[];
};
type View = "library" | "create" | {paper: Paper; attempt?: AttemptSummary; saved?: TestAttempt};

export default function PracticeTests({client, userId, tutor, email, courses, students}: Props) {
  const [view, setView] = useState<View>("library");
  const [courseId, setCourseId] = useState("");
  const [version, setVersion] = useState(0);
  const [catalogue, setCatalogue] = useState<Awaited<ReturnType<typeof loadTests>>>();
  const [failed, setFailed] = useState(false);
  const [showSheet, setShowSheet] = useState(false);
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

  function open(next: View) {
    setView(next);
    setShowSheet(!tutor && typeof next === "object" && hasPrompts(next.paper));
    if (next === "library") setCatalogue(undefined);
    setFailed(false);
    window.scrollTo(0, 0);
  }

  const names = new Map(students.map(s => [s.id, s.full_name || "Student"]));
  const courseNames = new Map(courses.map(c => [c.id, c.title]));
  const back = <button className="back" onClick={() => open("library")}><ArrowLeft size={16}/> Practice tests</button>;
  if (!client) return <p>Sign in to access course tests and saved results.</p>;
  if (view === "create") return <div className="test-workspace">{back}
    <PublishTest client={client} userId={userId} email={email} courses={courses} initialCourse={courseId}
      onPublished={id => { setCourseId(id); open("library"); }}/>
  </div>;

  if (typeof view === "object") {
    const {paper, attempt, saved} = view;
    const student = attempt && names.get(attempt.student_id);
    const studentResult = !tutor && (attempt || saved);
    const inline = !tutor && hasPrompts(paper);
    const previewOnly = tutor && !attempt;
    return <div className={inline ? "test-workspace test-inline" : "test-workspace"}>
      <div className="test-row test-paper-nav">
        {back}
        {tutor && <TutorFolder client={client}/>}
      </div>
      <div className="heading">
        <span className="eyebrow">{courseNames.get(paper.course_id)}</span>
        <h1>{paper.title}</h1>
        <p>{tutor && student && <>{student} · </>}{paper.questions.length} parts · {totalMarks(paper)} marks</p>
      </div>
      {studentResult ? <TestResult client={client} paper={paper} id={studentResult.id} initial={saved}
        onRetry={() => open({paper})}/> : <>
        {!tutor && <section className="test-panel test-pad test-instructions">
          <h2>Show all working on paper</h2>
          <p><strong>Answering online?</strong> Submit your final answers here for tutor review. Then email your tutor photos or scans of every page of working.</p>
          <details>
            <summary><span>Doing the whole test on paper?</span><ChevronDown size={16}/></summary>
            <p>Email your tutor all answers and working together. You can skip the online answer sheet.</p>
            <PaperEmail paper={paper}/>
          </details>
        </section>}
        {!previewOnly && <div className="test-switch">
          <Button variant={showSheet ? "outline" : "default"} aria-pressed={!showSheet} onClick={() => setShowSheet(false)}>Full paper</Button>
          <Button variant={showSheet ? "default" : "outline"} aria-pressed={showSheet} onClick={() => setShowSheet(true)}>
            {tutor ? "Marking" : inline ? "Questions & answers" : "Answers"}
          </Button>
        </div>}
        <div className={previewOnly ? "test-preview" : "test-desk"} data-sheet={showSheet}>
          {paper.drive_url ? <DrivePaper url={paper.drive_url} title={paper.title}/> :
            paper.pdf_path ? <Suspense fallback={<p role="status">Loading paper…</p>}>
              <PdfViewer key={paper.id} client={client} path={paper.pdf_path} title={paper.title} paper/>
            </Suspense> : <p role="alert">Paper unavailable. Please contact your tutor.</p>}
          {tutor && attempt && <MarkSheet client={client} paper={paper} attempt={attempt} onDone={() => open("library")}/>}
          {!tutor && <AnswerSheet client={client} paper={paper} studentId={userId} history={catalogue?.history ?? []} onSaved={result => open({paper, saved: result})}/>}
        </div>
      </>}
    </div>;
  }

  const papers = catalogue?.papers.filter(p => !courseId || p.course_id === courseId);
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
    {courses.length > 1 && <select className="test-filter" aria-label="Filter by course" value={courseId} onChange={e => setCourseId(e.target.value)}>
      <option value="">All courses</option>
      {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
    </select>}
    {failed ? <div role="alert">Unable to load practice tests. <Button variant="outline" onClick={() => {
      setFailed(false); setVersion(v => v + 1);
    }}>Try again</Button></div> :
    !papers ? <p role="status">Loading tests…</p> :
    !papers.length ? <p className="test-panel test-pad">{tutor && !courses.length ? "Create a course to add a test." : "No practice tests published here yet."}</p> :
    papers.map(paper => {
      const rows = attempts.get(paper.id) ?? [];
      const pending = rows.filter(a => a.score === null).length;
      const draft = !tutor && readDraft(draftKey(userId, paper), paper);
      const resume = draft && draft.answers.some(a => a.trim()) && !rows.some(row => row.id === draft.id);
      const total = totalMarks(paper);
      const topicCount = new Set(paper.questions.map(q => q.topic)).size;
      return <article className="test-panel test-card" key={paper.id}>
        <div className="test-row test-pad">
          <div className="test-title">
            <span className="test-icon"><FileText size={24}/></span>
            <div>
              <small>{courseNames.get(paper.course_id)}</small>
              <h2>{paper.title}</h2>
              <p>{paper.questions.length} {paper.questions.length === 1 ? "part" : "parts"} · {total} {total === 1 ? "mark" : "marks"} · {topicCount} {topicCount === 1 ? "topic" : "topics"}</p>
            </div>
          </div>
          <Button onClick={() => open({paper})}>{tutor ? "View paper" : resume ? "Resume test" : rows.length ? "Retake test" : "Start test"} <ArrowRight/></Button>
        </div>
        {rows.length > 0 && <details>
          <summary>
            <span>{tutor ? `${rows.length} submitted` : "My results"}{tutor && pending > 0 && ` · ${pending} to mark`}</span>
            {!tutor && <strong>{rows[0].score === null ? "Awaiting marks" : `Latest  ${rows[0].score}/${total}`}</strong>} <ChevronDown size={17}/>
          </summary>
          {rows.map(row => <button key={row.id} className="test-row test-history" onClick={() => open({paper, attempt: row})}>
            <div>{tutor && <strong>{names.get(row.student_id) || "Student"}</strong>}<small>{attemptDate(row)} · {row.id.slice(0, 8)}</small></div>
            <span>{row.score === null ? (tutor ? "Mark answers" : "Awaiting marks") : `${row.score}/${total}`} <ArrowRight size={15}/></span>
          </button>)}
        </details>}
      </article>;
    })}
  </div>;
}
