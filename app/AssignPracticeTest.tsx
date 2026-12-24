import SkeletonScreen from "./SkeletonScreen";
import {useEffect, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Button} from "@/components/ui/button";

export default function AssignPracticeTest({client, testId, names}: {client: SupabaseClient; testId: string; names: Map<string, string>}) {
  const [students, setStudents] = useState<{id: string; full_name: string}[]>();
  const [assigned, setAssigned] = useState<string[]>([]);
  const [studentId, setStudentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [rosterError, setRosterError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.all([
      client.rpc("practice_test_students", {p_test: testId}),
      client.from("practice_test_assignments").select("student_id").eq("test_id", testId),
    ]).then(([roster, assignments]) => {
      if (!active) return;
      if (roster.error || assignments.error) {
        setRosterError(true);
        return;
      }
      setStudents(roster.data);
      setAssigned(assignments.data.map(row => row.student_id));
    }).catch(() => { if (active) setRosterError(true); });
    return () => { active = false; };
  }, [client, testId, retry]);

  const available = students?.filter(student => !assigned.includes(student.id));
  async function unassign(id: string, name: string) {
    if (busy || !window.confirm(`Unassign this test for ${name}? Past submissions will be kept.`)) return;
    setBusy(true);
    setMessage("");
    try {
      const {error} = await client.from("practice_test_assignments").delete()
        .eq("test_id", testId).eq("student_id", id);
      if (error) throw error;
      setAssigned(previous => previous.filter(student => student !== id));
      setMessage("Test unassigned.");
    } catch {
      setMessage("Could not unassign the test. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="test-assign" onSubmit={async event => {
    event.preventDefault();
    if (!studentId || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const {error} = await client.rpc("assign_practice_test", {p_test: testId, p_student: studentId});
      if (error) throw error;
      setAssigned(previous => [...previous, studentId]);
      setStudentId("");
      setMessage("Test assigned.");
    } catch {
      setMessage("Could not assign the test. Try again.");
    } finally {
      setBusy(false);
    }
  }}>
    {rosterError ? <div role="alert">
      <p>Could not load students for this test.</p>
      <Button type="button" variant="outline" onClick={() => { setRosterError(false); setRetry(n => n + 1); }}>Try again</Button>
    </div> : available?.length ? <div className="test-actions">
      <label>Student
        <select value={studentId} onChange={event => setStudentId(event.target.value)} required disabled={busy}>
          <option value="">Choose an enrolled student</option>
          {available.map(student => <option key={student.id} value={student.id}>{student.full_name || "Student"}</option>)}
        </select>
      </label>
      <Button type="submit" disabled={busy || !studentId}>Assign test</Button>
    </div> : students ? <p>{students.length ? "All enrolled students have this test." : "No students are enrolled in this course."}</p> :
      !message && <SkeletonScreen label="Loading enrolled students…" layout="compact"/>}
    {assigned.length > 0 && <details>
      <summary>{assigned.length} assigned</summary>
      <ul>
        {assigned.map(id => {
          const name = students?.find(student => student.id === id)?.full_name || names.get(id) || `Student (${id.slice(0, 8)})`;
          return <li className="test-row" key={id}>
            <span>{name}</span>
            <Button type="button" variant="outline" size="sm" aria-label={`Unassign ${name}`}
              disabled={busy} onClick={() => void unassign(id, name)}>Unassign</Button>
          </li>;
        })}
      </ul>
    </details>}
    {message && <p role="status">{message}</p>}
  </form>;
}
