const sections = new Map([
  ["dashboard", "Dashboard"], ["courses", "Courses"], ["course", "Course"], ["lesson", "Lesson"],
  ["practice-tests", "Practice tests"], ["progress", "Progress"], ["students", "Students"],
  ["tutor-analytics", "Tutor Analytics"], ["reported-problems", "Reported Problems"],
  ["content", "Content"], ["leaderboard", "Leaderboard"], ["shop", "Shop"],
  ["account", "Account"], ["announcements", "Announcements"],
]);
const tutorSections = new Set(["Courses", "Students", "Tutor Analytics", "Reported Problems", "Content"]);

export function readWorkspaceLocation(search: string, tutor: boolean) {
  const params = new URLSearchParams(search);
  const page = sections.get(params.get("view") ?? "") ?? "Dashboard";
  const course = params.get("course");
  const lesson = params.get("lesson");
  if ((tutorSections.has(page) && !tutor) || (page === "Progress" && tutor)
    || (page === "Course" && !course) || (page === "Lesson" && (!course || !lesson))) {
    return {page: "Dashboard"};
  }
  return {page, course: page === "Course" || page === "Lesson" ? course : null,
    lesson: page === "Lesson" ? lesson : null,
    homework: page === "Lesson" && !tutor ? params.get("homework") ?? undefined : undefined};
}

export function workspaceLocation(current: string, page: string, course?: string, lesson?: string, homework?: string) {
  const url = new URL(current);
  for (const key of ["view", "course", "lesson", "homework"]) url.searchParams.delete(key);
  if (page !== "Dashboard") url.searchParams.set("view", page.toLowerCase().replaceAll(" ", "-"));
  if (course) url.searchParams.set("course", course);
  if (lesson) url.searchParams.set("lesson", lesson);
  if (homework) url.searchParams.set("homework", homework);
  return url.pathname + url.search + url.hash;
}
