function youtubeStart(value: string | null) {
  if (!value) return null;
  if (/^\d+$/.test(value)) {
    const seconds = Number(value);
    return Number.isSafeInteger(seconds) ? seconds : null;
  }

  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!match) return null;
  const seconds = Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return Number.isSafeInteger(seconds) ? seconds : null;
}

function videoSource(input: string) {
  try {
    const url = new URL(input);
    const host = url.hostname.toLowerCase();
    let id = "";
    if (["youtu.be", "www.youtu.be"].includes(host)) {
      id = url.pathname.split("/")[1] || "";
    } else if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"].includes(host)) {
      if (url.pathname === "/watch") id = url.searchParams.get("v") || "";
      else if (/^\/(shorts|live|embed)\//.test(url.pathname)) id = url.pathname.split("/")[2] || "";
    }

    if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return {platform: "youtube" as const, id, url};
    if (["vimeo.com", "www.vimeo.com"].includes(host) && /^\/\d+\/?$/.test(url.pathname)) {
      return {platform: "vimeo" as const, id: url.pathname.replaceAll("/", ""), url};
    }
  } catch {
    return null;
  }
  return null;
}

export const videoNoteLimit = 240;

export function lessonVideo(input: string) {
  const source = videoSource(input);
  if (!source) return null;
  if (source.platform === "vimeo") return {
    platform: source.platform, id: source.id,
    embed: `https://player.vimeo.com/video/${source.id}`,
    start: null, stop: null, note: "", link: input,
  };

  const {url, id} = source;
  const metadata = new URLSearchParams(url.hash.slice(1));
  const start = youtubeStart(url.searchParams.get("start"))
    ?? youtubeStart(url.searchParams.get("t"))
    ?? youtubeStart(metadata.get("t"));
  // LMS guidance belongs to the saved link. Only start is passed to YouTube.
  const stop = youtubeStart(metadata.get("lms-stop"));
  const embed = `https://www.youtube-nocookie.com/embed/${id}`;
  const note = (metadata.get("lms-note") ?? "").trim().slice(0, videoNoteLimit);
  metadata.delete("lms-note");
  metadata.delete("lms-stop");
  url.hash = metadata.toString();
  return {
    platform: source.platform, id, embed: start ? `${embed}?start=${start}` : embed,
    start, stop: stop !== null && stop > (start ?? 0) ? stop : null,
    note, link: url.toString(),
  };
}

export function lessonVideoEmbed(input: string) {
  return lessonVideo(input)?.embed ?? null;
}

export function parseVideoTime(value: string) {
  const time = value.trim();
  if (/^\d+$/.test(time)) return youtubeStart(time);
  if (!/^\d+:[0-5]\d(?::[0-5]\d)?$/.test(time)) return null;
  const seconds = time.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  return Number.isSafeInteger(seconds) ? seconds : null;
}

export function formatVideoTime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}` : `${minutes}:${remainder}`;
}

export function saveLessonVideoLink(input: string, start: number | null, stop: number | null, note: string) {
  const source = videoSource(input);
  if (!source || source.platform !== "youtube") return input;
  const {url} = source;
  const metadata = new URLSearchParams(url.hash.slice(1));
  url.searchParams.delete("t");
  url.searchParams.delete("start");
  metadata.delete("t");
  metadata.delete("lms-stop");
  metadata.delete("lms-note");
  if (start !== null) url.searchParams.set("start", String(start));
  if (stop !== null) metadata.set("lms-stop", String(stop));
  const guidance = note.trim();
  if (guidance) metadata.set("lms-note", guidance);
  url.hash = metadata.toString();
  return url.toString();
}
