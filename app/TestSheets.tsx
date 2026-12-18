import {useEffect, useRef, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import MathText from "./MathText";
import {ChevronLeft, ChevronRight, Mail} from "lucide-react";
import {Button} from "@/components/ui/button";
import {
  attemptDate, draftKey, emailWorking, hasPrompts, readDraft, totalMarks,
  type AttemptSummary, type Paper, type TestAttempt
} from "./practice-tests";

type SheetProps = {client: SupabaseClient; paper: Paper};

export function PaperEmail({paper, attempt}: {paper: Paper; attempt?: TestAttempt}) {
  return <>
    <p>Attach clear photos or scans of every numbered page in your email app. {paper.working_email === "tutor@example.test" ? "Enter your tutor’s email address." : <>Check that <strong>{paper.working_email}</strong> is your tutor’s address before sending.</>}</p>
    <Button asChild variant={attempt ? "default" : "outline"}>
      <a href={emailWorking(paper, attempt)}><Mail/> {attempt ? "Email my working" : "Email my completed test"}</a>
    </Button>
  </>;
}

export function AnswerSheet({client, paper, studentId, history, onSaved}: SheetProps & {
  studentId: string; history: AttemptSummary[]; onSaved: (attempt: TestAttempt) => void
}) {
  const key = draftKey(studentId, paper);
  const [draft, setDraft] = useState(() => {
    const cached = readDraft(key, paper);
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
  const completed = draft.answers.filter(a => a.trim()).length;
  const missing = draft.answers.length - completed;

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
        if (readDraft(key, paper)?.id === draft.id) localStorage.removeItem(key);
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
  const [current, setCurrent] = useState(() => Math.max(0, starts.findIndex((start,i) =>
    draft.answers.slice(start, starts[i+1]).some(a => !a.trim()))));
  const deck = useRef<HTMLDivElement>(null);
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
            const done = draft.answers.slice(offset,starts[i+1]).every(a => a.trim());
            return <button key={offset} type="button" data-kind="core" data-done={done}
              aria-label={`Question ${i+1}, ${done ? "answered" : "incomplete"}`}
              aria-current={i === current ? "step" : undefined} onClick={() => select(i)}>
              <span>{i+1}</span>
            </button>;
          })}
        </nav>
      </div>
      <div className="question-deck-card" key={start}>
        <h3 aria-live="polite">Question {current+1}{setup.extension && " · Extension"}
          {setup.calculator !== undefined && <small> · {setup.calculator ? "Calculator allowed" : "No calculator"}</small>}
        </h3>
        {setup.stem && <MathText text={setup.stem}/>}
        {paper.questions.slice(start,starts[current+1]).map((q,j) => {
          const i = start+j;
          const {prompt,table,ratio} = q.display!;
          return <div key={q.label} className="short-answer-form test-part">
            {table && <table><thead><tr>{table[0].map(cell => <th key={cell}>{cell}</th>)}</tr></thead>
              <tbody>{table.slice(1).map(row => <tr key={row[0]}>{row.map((cell,k) => <td key={k}>{cell}</td>)}</tr>)}</tbody></table>}
            <label htmlFor={`part-${i}`}><strong>{q.label}</strong> <MathText text={prompt}/> <small>({q.marks} {q.marks === 1 ? "mark" : "marks"})</small></label>
            {ratio && <figure><div>{ratio.map((v,k) => <span key={k}>{v}</span>)}</div>
              <figcaption>B = blue paint, W = white paint. Each box represents one equal part.</figcaption></figure>}
            <div><input id={`part-${i}`} placeholder="Type your answer" autoComplete="off" maxLength={1000}
              value={draft.answers[i]} disabled={saving} onChange={e => change(i,e.target.value)}/></div>
          </div>;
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
        completed > 0 && <p>Draft saved on this device</p>}
      {error && <p role="alert">Submission unconfirmed. Retry to check and save these answers.</p>}
      {confirm ? <>
        <p role="status">{missing ? `${missing} unanswered. ` : ""}This submission is final. You still need to email your handwritten working to your tutor.</p>
        <div className="test-actions">
          <Button variant="outline" disabled={saving} onClick={() => setConfirm(false)}>Go back</Button>
          <Button disabled={saving} onClick={submit}>{saving ? "Saving…" : error ? "Retry submission" : "Confirm submission"}</Button>
        </div>
      </> : <Button disabled={!completed} onClick={() => setConfirm(true)}>Submit answers</Button>}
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

export function TestResult({client, paper, id, initial, onRetry}: SheetProps & {
  id: string; initial?: TestAttempt; onRetry: () => void
}) {
  const {attempt, failed} = useAttempt(client, id, initial);
  const total = totalMarks(paper);
  if (failed) return <p role="alert">Could not load this result. Reopen it from Practice tests.</p>;
  if (!attempt) return <p role="status">Loading result…</p>;
  return <div className="test-results">
    <section className="test-panel test-pad">
      <small>Submitted {attemptDate(attempt)}</small>
      <h2 className="test-score">{attempt.score === null ? "Awaiting tutor marks" :
        <>{attempt.score} / {total} <span>{Math.round(100 * attempt.score / total)}%</span></>}</h2>
      <h3>Topic breakdown</h3>
      {attempt.topics.map(row => <div className="test-topic" key={row.topic}>
        <div className="test-row"><strong>{row.topic}</strong><span>{row.pending ? `${row.pending} pending` : `${row.score} / ${row.total}`}</span></div>
        {!row.pending && <progress value={row.score} max={row.total} aria-label={row.topic}/>}
      </div>)}
      <details>
        <summary>Review answers</summary>
        {paper.questions.map((q, i) => <div key={q.label} className="test-answer">
          <strong>{q.label}</strong><span>{attempt.answers[i] || "Unanswered"}</span>
          <span>{attempt.marks[i] === null ? "Pending" : `${attempt.marks[i]} / ${q.marks}`}</span>
        </div>)}
      </details>
    </section>
    <aside className="test-panel test-pad">
      <h2>Answers saved. Email your working.</h2>
      <p>Skip this step if you’ve already sent your working for this attempt.</p>
      <PaperEmail paper={paper} attempt={attempt}/>
      <p>Include reference <strong>{attempt.id.slice(0, 8)}</strong> if you compose the email yourself.</p>
      <Button variant="outline" onClick={onRetry}>Retake test</Button>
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
  const marks = paper.questions.map((q, i) => edits[i] ?? String(attempt?.marks[i] ?? ""));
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
      <h2>Mark answers</h2>
      <p>{attemptDate(summary)} · {summary.id.slice(0, 8)}</p>
    </header>
    {failed ? <p role="alert">Unable to open the marking sheet. Reopen the test to try again.</p> :
      !attempt ? <p role="status">Loading marking sheet…</p> :
      <div className="test-inputs">
        {paper.questions.map((q, i) => <div className="test-mark" key={q.label}>
          <strong>{q.label} · {q.topic}</strong>
          <p>{attempt.answers[i] || "Unanswered"}</p>
          <label><input aria-label={"Marks for " + q.label} type="number" min={0} max={q.marks} required
            value={marks[i]} disabled={saving} onChange={e => setEdits({...edits, [i]: e.target.value})}/> / {q.marks}</label>
        </div>)}
      </div>}
    {attempt && <footer>
      {message && <p role="alert">{message}</p>}
      <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save marks"}</Button>
    </footer>}
  </form>;
}
