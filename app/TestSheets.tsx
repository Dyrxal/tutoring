import {useEffect, useRef, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import MathText from "./MathText";
import {ChevronLeft, ChevronRight, Mail} from "lucide-react";
import {Button} from "@/components/ui/button";
import {answered, displayResponse, TestAssets, TestPart, TestTable} from "./TestQuestions";
import {
  attemptDate, draftKey, emailWorking, hasPrompts, readDraft, totalMarks,
  type AttemptSummary, type Paper, type TestAttempt
} from "./practice-tests";

type SheetProps = {client: SupabaseClient; paper: Paper};

export function PaperEmail({client, paper, attempt, studentName}: SheetProps & {attempt?: TestAttempt; studentName?: string}) {
  const [recipient, setRecipient] = useState<string | null>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const attemptId = attempt?.id;
  useEffect(() => {
    let active = true;
    setRecipient(undefined);
    setFailed(false);
    void client.rpc("practice_test_working_recipient", {p_test: paper.id, p_attempt: attemptId ?? null})
      .then(({data, error}) => {
        if (!active) return;
        if (error) setFailed(true);
        else setRecipient(data);
      }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [client, paper.id, attemptId, retry]);

  if (failed) return <div role="alert">
    <p>Could not look up your tutor’s email.</p>
    <Button type="button" variant="outline" onClick={() => { setFailed(false); setRetry(n => n + 1); }}>Try again</Button>
  </div>;
  if (recipient === undefined) return <p role="status">Looking up your tutor’s email…</p>;

  return <>
    <p>Attach clear photos or scans of every numbered page in your email app. {recipient
      ? <>Your draft is addressed to the tutor who assigned this test, <strong>{recipient}</strong>.</>
      : paper.working_email === "tutor@example.test" ? "This test has no tutor address on record. Enter your tutor’s email address before sending."
        : <>Check that <strong>{paper.working_email}</strong> is your tutor’s address before sending.</>}</p>
    <Button asChild variant={attempt ? "default" : "outline"}>
      <a href={emailWorking(paper, attempt, studentName, recipient ?? undefined)}><Mail/> {attempt ? "Email my working" : "Email my completed test"}</a>
    </Button>
  </>;
}

export function AnswerSheet({client, paper, studentId, history, onSaved}: SheetProps & {
  studentId: string; history: AttemptSummary[]; onSaved: (attempt: TestAttempt) => void
}) {
  const key = draftKey(studentId, paper);
  const partCount = paper.questions.length;
  const [draft, setDraft] = useState(() => {
    const cached = readDraft(key, partCount);
    if (cached && !history.some(attempt => attempt.id === cached.id)) return cached;
    return {id: crypto.randomUUID(), answers: paper.questions.map(() => "")};
  });
  const [localError, setLocalError] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const submitted = useRef(false);
  const answeredParts = paper.questions.map((part, i) => answered(part, draft.answers[i]));
  const completed = answeredParts.filter(Boolean).length;
  const missing = partCount - completed;
  const hasResponses = draft.answers.some(answer => answer.trim());

  function change(index: number, value: string) {
    const answers = [...draft.answers];
    answers[index] = value;
    const next = {id: error ? crypto.randomUUID() : draft.id, answers};
    setDraft(next);
    setError(false);
    setConfirm(false);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setLocalError(false);
    } catch { setLocalError(true); }
  }

  async function submit() {
    if (submitted.current) return;
    submitted.current = true;
    setSaving(true);
    try {
      const {data, error} = await client.rpc("submit_practice_test", {
        p_id: draft.id, p_test: paper.id, p_answers: draft.answers.map(answer => answer.trim())
      }).single<TestAttempt>();
      if (error || !data) throw error;
      try {
        if (readDraft(key, partCount)?.id === draft.id) localStorage.removeItem(key);
      } catch { /* The server already has the attempt. */ }
      if (active.current) onSaved(data);
    } catch {
      submitted.current = false;
      setSaving(false);
      setError(true);
    }
  }

  const inline = hasPrompts(paper);
  const starts = paper.questions.flatMap((q,i) => q.display?.stem !== undefined ? [i] : []);
  const [current, setCurrent] = useState(() => {
    const unfinished = starts.findIndex((start,i) => answeredParts.slice(start, starts[i+1]).some(done => !done));
    return unfinished < 0 ? Math.max(0, starts.length - 1) : unfinished;
  });
  const deck = useRef<HTMLDivElement>(null);
  const review = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (confirm) review.current?.focus(); }, [confirm]);
  function select(index: number) {
    setCurrent(index);
    setConfirm(false);
    deck.current?.scrollIntoView({block: "start"});
  }
  const start = starts[current];
  const setup = paper.questions[start]?.display;

  return <section className="test-panel test-sheet" aria-label="Answer sheet">
    <header className="test-row">
      <h2>Answer sheet</h2><span>{completed} of {draft.answers.length} answered</span>
      <progress value={completed} max={draft.answers.length} aria-label="Parts answered"/>
      <p>Enter final answers here. Do all working on paper, number each question and email every page to your tutor after submitting.</p>
    </header>
    {inline && setup ? <div ref={deck} className="question-deck test-deck">
      <div className="question-deck-header">
        <nav className="question-deck-nav" aria-label="Jump to question">
          {starts.map((offset,i) => {
            const group = answeredParts.slice(offset, starts[i+1]);
            const status = group.every(Boolean) ? "answered"
              : draft.answers.slice(offset, starts[i+1]).some(answer => answer.trim()) ? "partial" : "unanswered";
            return <button key={offset} type="button" data-kind="core" data-status={status}
              aria-label={`Question ${i+1}, ${status === "partial" ? "partially answered" : status}`}
              aria-current={i === current ? "step" : undefined} onClick={() => select(i)}>
              <span>{i+1}</span>
            </button>;
          })}
        </nav>
      </div>
      <p className="test-deck-key"><span>✓ Answered</span><span>• Partly answered</span></p>
      <div className="question-deck-card" key={start}>
        <h3 aria-live="polite">Question {current+1}{setup.extension && " · Extension"}
          {setup.calculator !== undefined && <small> · {setup.calculator ? "Calculator allowed" : "No calculator"}</small>}
        </h3>
        {setup.stem && <MathText text={setup.stem}/>}
        {setup.groupTable && <TestTable rows={setup.groupTable}/>}
        {setup.groupAssets && <TestAssets items={setup.groupAssets}/>}
        {paper.questions.slice(start,starts[current+1]).map((q,j) => {
          const i = start+j;
          return <TestPart key={q.label} part={q} value={draft.answers[i]} disabled={saving} onChange={value => change(i,value)}/>;
        })}
      </div>
      <div className="question-deck-footer">
        {current > 0 && <Button variant="outline" onClick={() => select(current-1)}><ChevronLeft/> Previous question</Button>}
        {current+1 < starts.length && <Button variant="outline" onClick={() => select(current+1)}>Next question <ChevronRight/></Button>}
      </div>
    </div> : <div className="test-inputs">
      {paper.questions.map((q, index) => {
        const props = {
          value: draft.answers[index], disabled: saving, maxLength: 1000,
          "aria-label": "Answer " + q.label, autoComplete: "off",
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(index, event.target.value)
        };
        return <label key={q.label}>
          <span>{q.label}</span>
          {q.manual ? <textarea {...props} rows={2} placeholder="Answer or “See working”"/> : <input {...props} placeholder="Your answer"/>}
          <small>{q.marks} {q.marks === 1 ? "mark" : "marks"}</small>
        </label>;
      })}
    </div>}
    <footer>
      {localError ? <p role="alert">This device could not save your draft. Keep this page open.</p> :
        hasResponses && <p>Draft saved on this device</p>}
      {error && <p role="alert">Submission unconfirmed. Retry to check and save these answers.</p>}
      {confirm ? <>
        <h3 ref={review} tabIndex={-1}>Review your submission</h3>
        <p role="status">{missing ? `${missing} parts unanswered or incomplete. ` : ""}This submission is final. You still need to email your handwritten working to your tutor.</p>
        {inline && <ul className="test-review-list">{paper.questions.map((q,i) => <li key={q.label}>
          <span>{q.label} · {answeredParts[i] ? "Answered" : draft.answers[i].trim() ? "Incomplete" : "Unanswered"}</span>
          <Button variant="ghost" size="sm" aria-label={`Edit part ${q.label}`} disabled={saving}
            onClick={() => select(starts.findLastIndex(offset => offset <= i))}>Edit</Button>
        </li>)}</ul>}
        <div className="test-actions">
          <Button variant="outline" disabled={saving} onClick={() => setConfirm(false)}>Go back</Button>
          <Button disabled={saving} onClick={submit}>{saving ? "Saving…" : error ? "Retry submission" : "Confirm submission"}</Button>
        </div>
      </> : <Button disabled={!hasResponses} onClick={() => setConfirm(true)}>{inline ? "Review answers" : "Submit answers"}</Button>}
    </footer>
  </section>;
}

function useAttempt(client: SupabaseClient, id: string, initial?: TestAttempt) {
  const [attempt, setAttempt] = useState(initial);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (initial) return;
    let cancelled = false;
    void client.from("practice_test_attempts").select("*").eq("id", id).single<TestAttempt>().then(({data, error}) => {
      if (cancelled) return;
      if (error) setFailed(true);
      else setAttempt(data);
    });
    return () => { cancelled = true; };
  }, [client, id, initial]);
  return {attempt, failed};
}

function SubchapterResults({paper, marks}: {paper: Paper; marks: TestAttempt["marks"]}) {
  const results = new Map<string, {score: number; total: number; pending: number}>();
  paper.questions.forEach((q,i) => {
    if (!q.subchapter) return;
    const row = results.get(q.subchapter) ?? {score: 0, total: 0, pending: 0};
    row.total += q.marks;
    const mark = marks[i];
    if (mark == null) row.pending += 1;
    else row.score += mark;
    results.set(q.subchapter, row);
  });
  return results.size > 0 && <details>
    <summary>Marks by subchapter</summary>
    {[...results].map(([name,row]) => <div className="test-topic test-row" key={name}>
      <strong>{name}</strong><span>{row.pending ? `${row.pending} pending` : `${row.score} / ${row.total}`}</span>
    </div>)}
  </details>;
}

export function TestResult({client, paper, id, initial, onRetry, studentName}: SheetProps & {
  id: string; initial?: TestAttempt; onRetry?: () => void; studentName?: string
}) {
  const {attempt, failed} = useAttempt(client, id, initial);
  const total = totalMarks(paper);
  if (failed) return <p role="alert">Could not load this result. Reopen it from Practice tests.</p>;
  if (!attempt) return <p role="status">Loading result…</p>;
  const handwritten = attempt.source === "handwritten";
  return <div className="test-results">
    <section className="test-panel test-pad">
      <small>{handwritten ? "Handwritten · Recorded " : "Online · Submitted "}{attemptDate(attempt)}</small>
      <h2 className="test-score">{attempt.score === null ? "Awaiting tutor marks" :
        <>{attempt.score} / {total} <span>{Math.round(100 * attempt.score / total)}%</span></>}</h2>
      <h3>Topic breakdown</h3>
      {attempt.topics.map(row => <div className="test-topic" key={row.topic}>
        <div className="test-row"><strong>{row.topic}</strong><span>{row.pending ? `${row.pending} pending` : `${row.score} / ${row.total}`}</span></div>
        {!row.pending && <progress value={row.score} max={row.total} aria-label={row.topic}/>}
      </div>)}
      <SubchapterResults paper={paper} marks={attempt.marks}/>
      <details>
        <summary>{handwritten ? "Review marks by part" : "Review answers"}</summary>
        {paper.questions.map((q, i) => <div key={q.label} className="test-answer">
          <strong>{q.label}</strong><span>{handwritten ? q.topic : displayResponse(q, attempt.answers[i]) || "Unanswered"}</span>
          <span>{attempt.marks[i] === null ? "Pending" : `${attempt.marks[i]} / ${q.marks}`}</span>
        </div>)}
      </details>
    </section>
    <aside className="test-panel test-pad">
      {handwritten ? <p>Your tutor recorded these marks from your handwritten paper.</p> : <>
        <h2>Answers saved. Email your working.</h2>
        <p>Skip this step if you’ve already sent your working for this attempt.</p>
        <PaperEmail client={client} paper={paper} attempt={attempt} studentName={studentName}/>
        <p>Include reference <strong>{attempt.id.slice(0, 8)}</strong> if you compose the email yourself.</p>
      </>}
      {onRetry && <Button variant="outline" onClick={onRetry}>Retake test</Button>}
    </aside>
  </div>;
}

export function MarkSheet({client, paper, attempt: summary, onDone}: SheetProps & {
  attempt: AttemptSummary; onDone: () => void
}) {
  const {attempt, failed} = useAttempt(client, summary.id);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const marks = paper.questions.map((_, i) => edits[i] ?? String(attempt?.marks[i] ?? ""));
  const handwritten = (attempt?.source ?? summary.source) === "handwritten";
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!attempt || saving) return;
    setSaving(true);
    setMessage("");
    const {error} = await client.rpc("mark_practice_test", {
      p_id: attempt.id, p_marks: marks.map(Number), p_version: attempt.reviewed_at
    });
    setSaving(false);
    if (!error) onDone();
    else setMessage(error.message.includes("Refresh this submission")
      ? "This result has changed. Reopen it before marking."
      : "Unable to confirm marks. Please try again.");
  }

  return <form className="test-panel test-sheet" onSubmit={save}>
    <header>
      <h2>{handwritten ? "Edit handwritten marks" : "Mark answers"}</h2>
      <p>{handwritten ? "Handwritten" : "Online"} · {attemptDate(summary)} · {summary.id.slice(0, 8)}</p>
    </header>
    {failed ? <p role="alert">Unable to open the marking sheet. Reopen the test to try again.</p> :
      !attempt ? <p role="status">Loading marking sheet…</p> :
      <div className="test-inputs">
        {paper.questions.map((q, i) => <div className="test-mark" key={q.label}>
          <strong>{q.label} · {q.topic}</strong>
          {q.display?.prompt && <p><MathText text={q.display.prompt}/></p>}
          {!handwritten && <p>{displayResponse(q, attempt.answers[i]) || "Unanswered"}</p>}
          <label><input aria-label={"Marks for " + q.label} type="number" min={0} max={q.marks} required
            value={marks[i]} disabled={saving} onChange={e => setEdits({...edits, [i]: e.target.value})}/> / {q.marks}</label>
        </div>)}
      </div>}
    {attempt && <footer>
      <p>Marks entered {marks.reduce((sum, mark) => sum + Number(mark), 0)} / {totalMarks(paper)}</p>
      {message && <p role="alert">{message}</p>}
      <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save marks"}</Button>
    </footer>}
  </form>;
}
