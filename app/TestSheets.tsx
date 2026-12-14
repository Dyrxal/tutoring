import {useEffect, useRef, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Mail} from "lucide-react";
import {Button} from "@/components/ui/button";
import {
  attemptDate, draftKey, emailWorking, readDraft, totalMarks,
  type AttemptSummary, type Paper, type TestAttempt
} from "./practice-tests";

type SheetProps = {client: SupabaseClient; paper: Paper};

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

  return <section className="test-panel test-sheet" aria-label="Answer sheet">
    <header className="test-row">
      <h2>Answer sheet</h2><span>{completed} of {draft.answers.length} answered</span>
      <progress value={completed} max={draft.answers.length} aria-label="Parts answered"/>
      <p>Use the question numbers on the paper. Email photos of your working after you submit.</p>
    </header>
    <div className="test-inputs">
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
    </div>
    <footer>
      {localError ? <p role="alert">This device could not save your draft. Keep this page open.</p> :
        completed > 0 && <p>Draft saved on this device</p>}
      {error && <p role="alert">Submission unconfirmed. Retry to check and save these answers.</p>}
      {confirm ? <>
        <p role="status">{missing ? `${missing} unanswered. ` : ""}Submit now? You can take the test again, but this attempt will be final.</p>
        <div className="test-actions">
          <Button variant="outline" disabled={saving} onClick={() => setConfirm(false)}>Go back</Button>
          <Button disabled={saving} onClick={submit}>{saving ? "Saving…" : error ? "Retry submission" : "Confirm submission"}</Button>
        </div>
      </> : <Button disabled={!completed} onClick={() => setConfirm(true)}>Submit answers</Button>}
    </footer>
  </section>;
}

function useAttempt(client: SupabaseClient, id?: string, initial?: TestAttempt) {
  const [attempt, setAttempt] = useState(initial);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!id || initial) return;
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
      <h2>Send your working</h2>
      <p>Attach clear photos of your numbered pages in your email app. {paper.working_email === "tutor@example.test" ? "Enter your tutor’s address for this sample paper." : <>Send them to <strong>{paper.working_email}</strong>.</>}</p>
      <Button asChild><a href={emailWorking(paper, attempt)}><Mail/> Email my tutor</a></Button>
      <p>Include reference <strong>{attempt.id.slice(0, 8)}</strong> if you compose the email yourself.</p>
      <Button variant="outline" onClick={onRetry}>Retake test</Button>
    </aside>
  </div>;
}

export function MarkSheet({client, paper, attempt: summary, onDone}: SheetProps & {
  attempt?: AttemptSummary; onDone: () => void
}) {
  const {attempt, failed} = useAttempt(client, summary?.id);
  const [keys, setKeys] = useState<string[]>();
  const [keyError, setKeyError] = useState(false);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let cancelled = false;
    void client.from("practice_test_keys").select("answers").eq("test_id", paper.id).single().then(({data, error}) => {
      if (cancelled) return;
      if (error) setKeyError(true);
      else setKeys(data.answers);
    });
    return () => { cancelled = true; };
  }, [client, paper.id]);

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
      <h2>{summary ? "Mark answers" : "Answer key"}</h2>
      {summary && <p>{attemptDate(summary)} · {summary.id.slice(0, 8)}</p>}
    </header>
    {failed || keyError ? <p role="alert">Unable to open the marking sheet. Reopen the test to try again.</p> :
      !keys || (summary && !attempt) ? <p role="status">Loading marking sheet…</p> :
      <div className="test-inputs">
        {paper.questions.map((q, i) => <div className="test-mark" key={q.label}>
          <strong>{q.label} · {q.topic}</strong>
          {attempt && <p>{attempt.answers[i] || "Unanswered"}</p>}
          <small>{q.manual ? "Tutor marked" : "Key · " + keys[i].split("|").join(" or ")}</small>
          {attempt ? <label><input aria-label={"Marks for " + q.label} type="number" min={0} max={q.marks} required
            value={marks[i]} disabled={saving} onChange={e => setEdits({...edits, [i]: e.target.value})}/> / {q.marks}</label> :
            <span>{q.marks} {q.marks === 1 ? "mark" : "marks"}</span>}
        </div>)}
      </div>}
    {attempt && keys && <footer>
      {message && <p role="alert">{message}</p>}
      <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save marks"}</Button>
    </footer>}
  </form>;
}
