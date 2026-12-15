import {useRef, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ExternalLink, Plus, Trash2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {driveLink} from "./test-drive";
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
  const [rows, setRows] = useState([{label: "1", topic: "", marks: "1"}]);
  const [source, setSource] = useState("drive");
  const [link, setLink] = useState("");
  const [driveId, setDriveId] = useState(() => crypto.randomUUID());
  const drive = source === "drive" ? driveLink(link) : null;
  const [pdf, setPdf] = useState<{id: string; file: File}>();
  const uploadedId = useRef("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function change(index: number, key: keyof typeof rows[number], value: string) {
    setRows(rows.map((row, i) => i === index ? {...row, [key]: value} : row));
  }

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (source === "drive" && !drive) {
      setError("Paste a Google Drive link to the student PDF or its folder.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title")).trim();
    const address = String(form.get("email")).trim();
    // The publishing RPC uses an empty answer to designate a tutor-marked part.
    const questions = rows.map(row => ({
      label: row.label.trim(), topic: row.topic.trim(), marks: Number(row.marks), answer: ""
    }));
    if (!title || questions.some(q => !q.label || !q.topic)) {
      setError("Check the title, question numbers and topics.");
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
    try {
      let id = driveId;
      if (!drive) {
        if (!pdf) return;
        id = pdf.id;
        const file = pdf.file;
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
      }
      const {error} = await client.rpc("publish_practice_test", {
        p_id: id, p_course: course, p_title: title, p_email: address, p_questions: questions,
        ...(drive && {p_drive_url: drive.url})
      });
      if (error?.message.includes("tutor folder cannot")) {
        setError("That is the shared tutor folder. Choose a student paper or folder.");
        return;
      }
      if (error && error.code !== "23505") throw error;
      onPublished(course);
    } catch {
      setError("Publication unconfirmed. Retry with the same paper to avoid creating a second test.");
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
        <label>Tutor email for working<input name="email" type="email" defaultValue={email} maxLength={254} required/></label>
        <label>Student paper<select value={source} onChange={e => { setSource(e.target.value); setError(""); }}>
          <option value="drive">Google Drive link</option>
          <option value="upload">Upload PDF</option>
        </select></label>
        {source === "drive" ? <div className="test-drive-source">
          <label>Student PDF or folder link
            <input type="url" placeholder="https://drive.google.com/…" value={link} required
              onChange={e => { setLink(e.target.value); setDriveId(crypto.randomUUID()); setError(""); }}/>
          </label>
          <p>In Drive, choose “Anyone with the link” and “Viewer”. A folder shares every file inside it.</p>
          {drive && <a href={drive.url} target="_blank" rel="noopener noreferrer">
            Check student {drive.folder ? "folder" : "paper"} <ExternalLink size={15}/>
          </a>}
        </div> : <label className="test-drive-source">Student PDF · up to 10 MB<input type="file" accept="application/pdf" required onChange={e => {
          const file = e.target.files?.[0];
          setPdf(file ? {file, id: crypto.randomUUID()} : undefined);
        }}/></label>}
      </div>
      <section className="test-panel test-pad">
        <h2>Question parts</h2>
        <p>Add each part in paper order. Group parts by topic for the score breakdown. You’ll award marks after students submit.</p>
        <datalist id="test-topics">{[...new Set(rows.map(row => row.topic.trim()).filter(Boolean))].map(topic => <option key={topic} value={topic}/>)}</datalist>
        {rows.map((row, i) => <div className="test-edit-row" key={i}>
          <label>Part<input required maxLength={16} value={row.label} onChange={e => change(i, "label", e.target.value)}/></label>
          <label>Topic<input required list="test-topics" maxLength={80} value={row.topic} onChange={e => change(i, "topic", e.target.value)}/></label>
          <label>Marks<input required type="number" min={1} max={100} value={row.marks} onChange={e => change(i, "marks", e.target.value)}/></label>
          <Button type="button" variant="ghost" size="icon" disabled={rows.length === 1} aria-label={"Remove part " + row.label}
            onClick={() => setRows(rows.filter((_, index) => index !== i))}><Trash2/></Button>
        </div>)}
        <div className="test-row">
          <Button type="button" variant="outline" disabled={rows.length >= 150} onClick={() => {
            const last = rows[rows.length - 1];
            const label = /^\d+$/.test(last.label) ? String(Number(last.label) + 1) : "";
            setRows([...rows, {label, topic: last.topic, marks: "1"}]);
          }}><Plus/> Add part</Button>
          <small>{rows.reduce((sum, q) => sum + Number(q.marks), 0)} marks in total</small>
        </div>
      </section>
      {error && <p role="alert">{error}</p>}
      <Button type="submit">{saving ? "Publishing…" : "Publish test"}</Button>
    </fieldset>
  </form>;
}
