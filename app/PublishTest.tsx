import {useRef, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ExternalLink, Plus, Trash2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {driveLink} from "./test-drive";
import type {TestCourse, TestQuestion} from "./practice-tests";

type Props = {
  client: SupabaseClient;
  userId: string;
  email: string;
  courses: TestCourse[];
  initialCourse: string;
  onPublished: (course: string) => void;
};
type PartDraft = Pick<TestQuestion, "label" | "topic" | "subchapter" | "display"> & {marks: string};
const emptyPart: PartDraft = {label: "1", topic: "", marks: "1", display: {prompt: "", stem: ""}};
const responseFormats = new Set(["short", "long", "single", "multiple", "paper", "plot", "table"]);

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isText(value: unknown, max: number): value is string {
  return typeof value === "string" && !!value.trim() && value.trim().length <= max;
}

function readParts(input: unknown): PartDraft[] {
  const parts = record(input) ? input.questions : input;
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > 150) throw new Error();
  const labels = new Set<string>();
  return parts.map((part, i) => {
    if (!record(part)) throw new Error();
    const {label, topic, marks, display, subchapter} = part;
    if (!isText(label, 16) || !isText(topic, 80) || typeof marks !== "number" ||
        !Number.isInteger(marks) || marks < 1 || marks > 100 ||
        (subchapter !== undefined && !isText(subchapter, 120)) ||
        !record(display) || !isText(display.prompt, 6000) ||
        ((i === 0 || "stem" in display) && typeof display.stem !== "string") ||
        (display.response !== undefined && (typeof display.response !== "string" || !responseFormats.has(display.response)))) {
      throw new Error();
    }
    const normalizedLabel = label.trim();
    if (labels.has(normalizedLabel.toLowerCase())) throw new Error();
    labels.add(normalizedLabel.toLowerCase());
    // The publication RPC validates all rendering fields before storing this metadata.
    return {label: normalizedLabel, topic: topic.trim(), marks: String(marks),
      display: display as PartDraft["display"], subchapter: subchapter?.trim()};
  });
}

export default function PublishTest({client, userId, email, courses, initialCourse, onPublished}: Props) {
  const [course, setCourse] = useState(initialCourse || courses[0].id);
  const [rows, setRows] = useState<PartDraft[]>([emptyPart]);
  const [interactive, setInteractive] = useState(false);
  const [source, setSource] = useState("drive");
  const [link, setLink] = useState("");
  const [driveId, setDriveId] = useState(() => crypto.randomUUID());
  const drive = source === "drive" ? driveLink(link) : null;
  const [pdf, setPdf] = useState<{id: string; file: File}>();
  const uploadedId = useRef("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);

  function change(index: number, key: "label" | "topic" | "marks", value: string) {
    setRows(rows.map((row, i) => i === index ? {...row, [key]: value} : row));
  }

  function display(index: number, change: Partial<NonNullable<PartDraft["display"]>>) {
    setRows(rows.map((row, i) => i === index ? {...row, display: {prompt: "", ...row.display, ...change}} : row));
  }

  function removePart(index: number) {
    setRows(previous => {
      const next = previous.filter((_, i) => index !== i);
      const removed = previous[index].display;
      const successor = next[index];
      if (!successor || !removed) return next;
      const {stem, groupAssets, groupTable, calculator, extension, instructions, readingMinutes, writingMinutes} = removed;
      const group = stem !== undefined && successor.display?.stem === undefined
        ? {stem, groupAssets, groupTable, calculator, extension} : {};
      const directions = index === 0 ? {instructions, readingMinutes, writingMinutes} : {};
      next[index] = {...successor, display: {prompt: "", ...successor.display, ...group, ...directions}};
      return next;
    });
  }

  async function importParts(file: File) {
    setError("");
    setImporting(true);
    try {
      if (file.size > 750000) throw new Error();
      setRows(readParts(JSON.parse(await file.text())));
      setInteractive(true);
    } catch {
      setError("Choose a valid assessment JSON file with labelled interactive questions, topics and marks.");
    } finally {
      setImporting(false);
    }
  }

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || importing) return;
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
    const displays = rows.map(({display, subchapter}) => ({display, ...(subchapter && {subchapter})}));
    if (!title || questions.some(q => !q.label || !q.topic)) {
      setError("Check the title, question numbers and topics.");
      return;
    }
    if (new Set(questions.map(q => q.label.toLowerCase())).size < rows.length) {
      setError("Give each question part a different number, such as 1a and 1b.");
      return;
    }
    if (interactive && (rows.some(row => !row.display?.prompt?.trim()) || rows[0].display?.stem === undefined)) {
      setError("Add a prompt for each part and mark the first part as the start of Question 1.");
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
        ...(interactive ? {p_drive_url: drive?.url ?? null, p_display: displays} : drive && {p_drive_url: drive.url})
      });
      if (error?.message.includes("tutor folder cannot")) {
        setError("That is the shared tutor folder. Choose a student paper or folder.");
        return;
      }
      if (error?.message.includes("Invalid question display") || error?.message.includes("Invalid assessment display")) {
        setError("Review the imported question format. Each part needs a prompt and graphics need descriptive text.");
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
    <fieldset disabled={saving || importing}>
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
        <div className="test-import">
          <label className="test-choice"><input type="checkbox" checked={interactive} onChange={e => setInteractive(e.target.checked)}/>
            Show questions beside answers
          </label>
          <label>Import prepared assessment JSON<input type="file" accept=".json,application/json" onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importParts(file);
          }}/></label>
          {importing && <p role="status">Reading assessment…</p>}
        </div>
        <datalist id="test-topics">{[...new Set(rows.map(row => row.topic.trim()).filter(Boolean))].map(topic => <option key={topic} value={topic}/>)}</datalist>
        {rows.map((row, i) => <div className="test-edit-row" key={i}>
          <label>Part<input required maxLength={16} value={row.label} onChange={e => change(i, "label", e.target.value)}/></label>
          <label>Topic<input required list="test-topics" maxLength={80} value={row.topic} onChange={e => change(i, "topic", e.target.value)}/></label>
          <label>Marks<input required type="number" min={1} max={100} value={row.marks} onChange={e => change(i, "marks", e.target.value)}/></label>
          <Button type="button" variant="ghost" size="icon" disabled={rows.length === 1} aria-label={"Remove part " + row.label}
            onClick={() => removePart(i)}><Trash2/></Button>
          {interactive && <div className="test-edit-content">
            <label>Question prompt<textarea value={row.display?.prompt ?? ""} required rows={2} maxLength={6000}
              onChange={e => display(i,{prompt:e.target.value})}/></label>
            {i > 0 && !row.display?.groupAssets && !row.display?.groupTable &&
              row.display?.calculator === undefined && row.display?.extension === undefined && <label className="test-choice">
              <input type="checkbox" checked={row.display?.stem !== undefined}
                onChange={e => display(i,{stem:e.target.checked ? "" : undefined})}/> Starts a new question
            </label>}
            {(i === 0 || row.display?.stem !== undefined) && <label>Shared setup for this question (optional)
              <textarea value={row.display?.stem ?? ""} rows={2} maxLength={6000} onChange={e => display(i,{stem:e.target.value})}/>
            </label>}
            <label>Answer format
              <select value={row.display?.response ?? "short"} onChange={e => display(i,{
                response:e.target.value as NonNullable<PartDraft["display"]>["response"],
                options: undefined, plot: undefined, entryTable: undefined
              })}>
                <option value="short">Short answer</option>
                <option value="long">Written response</option>
                <option value="paper">Complete on paper</option>
                {row.display?.response && !["short","long","paper"].includes(row.display.response) &&
                  <option value={row.display.response}>Imported {row.display.response} format</option>}
              </select>
            </label>
          </div>}
        </div>)}
        <div className="test-row">
          <Button type="button" variant="outline" disabled={rows.length >= 150} onClick={() => {
            const last = rows[rows.length - 1];
            const label = /^\d+$/.test(last.label) ? String(Number(last.label) + 1) : "";
            setRows([...rows, {label, topic: last.topic, marks: "1", display: {prompt: "", ...(label && {stem: ""})}}]);
          }}><Plus/> Add part</Button>
          <small>{rows.reduce((sum, q) => sum + Number(q.marks), 0)} marks in total</small>
        </div>
      </section>
      {error && <p role="alert">{error}</p>}
      <Button type="submit">{saving ? "Publishing…" : "Publish test"}</Button>
    </fieldset>
  </form>;
}
