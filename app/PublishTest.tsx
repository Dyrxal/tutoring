import {useRef, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Plus, Trash2} from "lucide-react";
import {Button} from "@/components/ui/button";
import type {TestCourse} from "./practice-tests";

type Props = {
  client: SupabaseClient;
  userId: string;
  email: string;
  courses: TestCourse[];
  initialCourse: string;
  onPublished: (course: string) => void;
};

export default function PublishTest({client, userId, email, courses, initialCourse, onPublished}: Props) {
  const [course, setCourse] = useState(initialCourse || courses[0].id);
  const [rows, setRows] = useState([{label: "1", topic: "", marks: "1", answer: ""}]);
  const [pdf, setPdf] = useState<{id: string; file: File}>();
  const uploadedId = useRef("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function change(index: number, key: keyof typeof rows[number], value: string) {
    setRows(rows.map((row, i) => i === index ? {...row, [key]: value} : row));
  }

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !pdf) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title")).trim();
    const address = String(form.get("email")).trim();
    const questions = rows.map(row => ({
      label: row.label.trim(), topic: row.topic.trim(), marks: Number(row.marks), answer: row.answer.trim()
    }));
    if (!title || questions.some(q => !q.label || !q.topic || (q.answer && q.answer.split("|").some(a => !a.trim())))) {
      setError("Check the title, question numbers, topics and answer alternatives.");
      return;
    }
    if (new Set(questions.map(q => q.label.toLowerCase())).size < rows.length) {
      setError("Give each question part a different number, such as 1a and 1b.");
      return;
    }
    if (!/^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,}$/.test(address)) {
      setError("Enter a valid email address for working.");
      return;
    }
    setSaving(true);
    setError("");
    const {file, id} = pdf;
    try {
      if (file.size > 10 * 1024 * 1024 || file.type !== "application/pdf" || !(await file.slice(0, 5).text()).startsWith("%PDF-")) {
        setError("Choose a PDF up to 10 MB.");
        return;
      }
      if (uploadedId.current !== id) {
        const {error} = await client.storage.from("practice-tests").upload(userId + "/" + id + ".pdf", file);
        if (error && Number(error.statusCode) !== 409) {
          setError("The PDF upload failed. Check your connection and try again.");
          return;
        }
        uploadedId.current = id;
      }
      const {error} = await client.rpc("publish_practice_test", {
        p_id: id, p_course: course, p_title: title, p_email: address, p_questions: questions
      });
      if (error && error.code !== "23505") throw error;
      onPublished(course);
    } catch {
      setError("Publication unconfirmed. Retry with this file to avoid creating a second test.");
    } finally {
      setSaving(false);
    }
  }

  return <form onSubmit={publish} className="test-editor">
    <div className="heading">
      <h1>Add practice test</h1>
      <p>Everyone enrolled in the selected course will see the published paper and the email for working.</p>
    </div>
    <fieldset disabled={saving}>
      <div className="test-panel test-pad test-fields">
        <label>Course<select value={course} onChange={e => setCourse(e.target.value)}>
          {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select></label>
        <label>Test title<input name="title" placeholder="e.g. Chapter 2 – Linear equations" required maxLength={140}/></label>
        <label>Student paper · PDF up to 10 MB<input type="file" accept="application/pdf" required onChange={e => {
          const file = e.target.files?.[0];
          setPdf(file ? {file, id: crypto.randomUUID()} : undefined);
        }}/></label>
        <label>Tutor email for working<input name="email" type="email" defaultValue={email} maxLength={254} required/></label>
      </div>
      <section className="test-panel test-pad">
        <h2>Marking guide</h2>
        <p>Add a row for each part in paper order. Use the same topic name to group marks. Separate accepted answers with | or leave the key blank for tutor marking.</p>
        <p>Text matches exactly, including units and case. Equivalent decimal values count as equal. Use tutor marking for working and partial credit.</p>
        <datalist id="test-topics">{[...new Set(rows.map(row => row.topic.trim()).filter(Boolean))].map(topic => <option key={topic} value={topic}/>)}</datalist>
        {rows.map((row, i) => <div className="test-edit-row" key={i}>
          <label>Part<input required maxLength={16} value={row.label} onChange={e => change(i, "label", e.target.value)}/></label>
          <label>Topic<input required list="test-topics" maxLength={80} value={row.topic} onChange={e => change(i, "topic", e.target.value)}/></label>
          <label>Marks<input required type="number" min={1} max={100} value={row.marks} onChange={e => change(i, "marks", e.target.value)}/></label>
          <label>Answer key<input maxLength={500} placeholder="Tutor marked" value={row.answer} onChange={e => change(i, "answer", e.target.value)}/></label>
          <Button type="button" variant="ghost" size="icon" disabled={rows.length === 1} aria-label={"Remove part " + row.label}
            onClick={() => setRows(rows.filter((_, index) => index !== i))}><Trash2/></Button>
        </div>)}
        <div className="test-row">
          <Button type="button" variant="outline" disabled={rows.length >= 150} onClick={() => {
            const last = rows[rows.length - 1];
            const label = /^\d+$/.test(last.label) ? String(Number(last.label) + 1) : "";
            setRows([...rows, {label, topic: last.topic, marks: "1", answer: ""}]);
          }}><Plus/> Add part</Button>
          <small>{rows.reduce((sum, q) => sum + Number(q.marks), 0)} marks · {rows.filter(q => !q.answer.trim()).length} tutor marked</small>
        </div>
      </section>
      {error && <p role="alert">{error}</p>}
      <Button type="submit">{saving ? "Publishing…" : "Publish test"}</Button>
    </fieldset>
  </form>;
}
