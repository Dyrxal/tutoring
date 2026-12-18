import {useEffect, useId, useRef, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ChevronDown, ExternalLink} from "lucide-react";
import {Button} from "@/components/ui/button";
import {driveLink} from "./test-drive";
import type {Paper} from "./practice-tests";

type Student = {id: string; full_name: string};

export default function HandwrittenResult({client, paper, onSaved}: {
  client: SupabaseClient; paper: Paper; onSaved: () => void
}) {
  const [started, setStarted] = useState(false);
  return <details className="test-panel" onToggle={event => { if (event.currentTarget.open) setStarted(true); }}>
    <summary><span>Record a handwritten test</span><ChevronDown size={16}/></summary>
    {started && <HandwrittenForm client={client} paper={paper} onSaved={onSaved}/>}
  </details>;
}

function HandwrittenForm({client, paper, onSaved}: {
  client: SupabaseClient; paper: Paper; onSaved: () => void
}) {
  const [students, setStudents] = useState<Student[]>();
  const [studentId, setStudentId] = useState("");
  const studentField = useId();
  const [id] = useState(() => crypto.randomUUID());
  const [marks, setMarks] = useState(() => paper.questions.map(() => ""));
  const [saving, setSaving] = useState(false);
  const submitted = useRef(false);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void client.rpc("practice_test_students", {p_test: paper.id}).then(({data, error}) => {
      if (!active) return;
      if (error || !Array.isArray(data)) setLoadError(true);
      else setStudents(data as Student[]);
    });
    return () => { active = false; };
  }, [client, paper.id]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!studentId || marks.some(mark => mark === "") || submitted.current) return;
    submitted.current = true;
    setMessage("");
    setSaving(true);
    try {
      const {error} = await client.rpc("record_handwritten_practice_test", {
        p_id: id, p_test: paper.id, p_student: studentId, p_marks: marks.map(Number)
      });
      if (error) throw error;
      onSaved();
    } catch {
      setMessage("Unable to confirm the result. Retry with the same marks or check the test history before recording another.");
      submitted.current = false;
      setSaving(false);
    }
  }

  if (loadError) return <p className="test-pad" role="alert">Could not load the enrolled students. Reopen the paper to retry.</p>;
  if (!students) return <p className="test-pad" role="status">Loading enrolled students…</p>;
  if (!students.length) return <p className="test-pad">No students are enrolled in this course.</p>;

  const nameCounts = new Map<string, number>();
  for (const student of students) {
    const name = student.full_name.trim();
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }
  return <form className="test-sheet" onSubmit={save}>
    <header>
      <p>Enter marks for a test you received by email.</p>
      <label htmlFor={studentField}>Student</label>
      <select id={studentField} value={studentId} onChange={e => setStudentId(e.target.value)} disabled={saving} required>
        <option value="">Select an enrolled student</option>
        {students.map(student => {
          const name = student.full_name.trim();
          const needsId = !name || (nameCounts.get(name) ?? 0) > 1;
          return <option key={student.id} value={student.id}>
            {name || "Student"}{needsId && ` (${student.id.slice(0, 8)})`}
          </option>;
        })}
      </select>
    </header>
    <div className="test-inputs">
      {paper.questions.map((q,i) => <div className="test-mark" key={q.label}>
        <strong>{q.label} · {q.topic}</strong>
        <label>
          <input aria-label={`Marks for ${q.label}`} type="number" min={0} max={q.marks} required
            value={marks[i]} disabled={saving} onChange={e => {
              const value = e.target.value;
              setMarks(old => old.map((mark, position) => position === i ? value : mark));
            }}/> / {q.marks}
        </label>
      </div>)}
    </div>
    <footer>
      {message && <p role="alert">{message}</p>}
      <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save handwritten result"}</Button>
    </footer>
  </form>;
}

export function TutorSolution({client, testId}: {client: SupabaseClient; testId: string}) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let active = true;
    setUrl(undefined);
    void client.from("practice_test_solutions").select("drive_url").eq("test_id", testId).maybeSingle()
      .then(({data}) => { if (active && data?.drive_url) setUrl(data.drive_url); });
    return () => { active = false; };
  }, [client, testId]);
  const link = url && driveLink(url);
  return link && !link.folder ? <Button asChild variant="outline">
    <a href={link.url} target="_blank" rel="noopener noreferrer">Worked solutions <ExternalLink/></a>
  </Button> : null;
}
