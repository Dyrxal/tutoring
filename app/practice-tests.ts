import type {SupabaseClient} from "@supabase/supabase-js";
import type {GraphPlotSpec} from "./graph-plot";
import {listRows} from "./workspace-data";

export type TestAsset = {src: string; alt: string};
export type TestPlot = Omit<GraphPlotSpec, "coefficients"> & {curve: "line" | "quadratic"; points: string[]};
export type TestQuestion = {
  label: string;
  topic: string;
  marks: number;
  manual: boolean;
  subchapter?: string;
  display?: {
    prompt: string;
    stem?: string;
    calculator?: boolean;
    extension?: boolean;
    table?: string[][];
    groupTable?: string[][];
    ratio?: string[];
    assets?: TestAsset[];
    groupAssets?: TestAsset[];
    response?: "short" | "long" | "single" | "multiple" | "paper" | "plot" | "table";
    options?: {id: string; text: string}[];
    plot?: TestPlot;
    entryTable?: (string | null)[][];
    instructions?: string[];
    readingMinutes?: number;
    writingMinutes?: number;
  };
};

export function hasPrompts(paper: Paper) {
  return paper.questions[0]?.display?.stem !== undefined && paper.questions.every(q => q.display?.prompt);
}
export type Paper = {
  id: string;
  course_id: string;
  title: string;
  pdf_path: string | null;
  drive_url: string | null;
  working_email: string;
  questions: TestQuestion[];
};
export type PaperSummary = Pick<Paper, "id" | "course_id" | "title"> & {
  part_count: number;
  total_marks: number;
  topic_count: number;
};
export type AttemptSummary = {
  id: string;
  student_id: string;
  test_id: string;
  submitted_at: string;
  score: number | null;
  source?: "online" | "handwritten";
};
export type TestAttempt = AttemptSummary & {
  answers: string[];
  marks: (number | null)[];
  topics: {topic: string; score: number; total: number; pending: number}[];
  reviewed_at: string | null;
};
export type TestCourse = {id: string; title: string};

export function totalMarks(paper: Paper) {
  return paper.questions.reduce((sum, item) => sum + item.marks, 0);
}

export function attemptDate(attempt: AttemptSummary) {
  return new Date(attempt.submitted_at).toLocaleString("en-AU", {dateStyle: "medium", timeStyle: "short"});
}

export function draftKey(student: string, paper: Pick<Paper, "id">) {
  return "practice-test:" + student + ":" + paper.id;
}

export function readDraft(key: string, partCount: number) {
  try {
    const draft = JSON.parse(localStorage.getItem(key) ?? "null");
    if (typeof draft?.id === "string" && Array.isArray(draft.answers) &&
      draft.answers.length === partCount && draft.answers.every((a: unknown) => typeof a === "string")) {
      return draft as {id: string; answers: string[]};
    }
  } catch { /* Storage may be unavailable in private browsing. */ }
}

export async function loadTests(client: SupabaseClient, studentId?: string) {
  const [papers, history, assignments] = await Promise.all([
    loadCatalogue(client),
    loadHistory(client, studentId),
    studentId ? listRows<{test_id: string}>((from,to) => client.from("practice_test_assignments")
      .select("test_id").eq("student_id",studentId).order("test_id").range(from,to)) : [],
  ]);
  return {papers, history, assigned: new Set(assignments.map(row => row.test_id))};
}

function loadCatalogue(client: SupabaseClient) {
  return listRows<PaperSummary>((from, to) => client.from("practice_test_catalogue")
    .select("id,course_id,title,part_count,total_marks,topic_count")
    .order("published_at", {ascending: false}).order("id").range(from, to));
}

function loadHistory(client: SupabaseClient, studentId?: string) {
  return listRows<AttemptSummary>((from, to) => {
    const query = client.from("practice_test_attempts").select("id,test_id,student_id,submitted_at,score,source");
    return (studentId ? query.eq("student_id", studentId) : query)
      .order("submitted_at", {ascending: false}).order("id").range(from, to);
  });
}

export function emailWorking(paper: Paper, attempt?: TestAttempt, studentName?: string, assignedTutorEmail?: string) {
  const subject = paper.title + (attempt ? " – working" : " – completed paper");
  const message = attempt ? "Hi,\n\nHere is my working for " + paper.title + ", submitted " + attemptDate(attempt) +
    ".\nReference " + attempt.id.slice(0, 8) + "\n\n" :
    "Hi,\n\nI completed " + paper.title + " on paper. My answers and working are attached.\n\n";
  const recipient = assignedTutorEmail ?? (paper.working_email === "tutor@example.test" ? "" : paper.working_email);
  return "mailto:" + recipient + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(message + (studentName ?? ""));
}
