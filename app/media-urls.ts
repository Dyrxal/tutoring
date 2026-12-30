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

export function lessonVideoEmbed(input: string) {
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

    if (/^[a-zA-Z0-9_-]{11}$/.test(id)) {
      const start = youtubeStart(url.searchParams.get("start"))
        ?? youtubeStart(url.searchParams.get("t"))
        ?? youtubeStart(new URLSearchParams(url.hash.slice(1)).get("t"));
      const embed = `https://www.youtube-nocookie.com/embed/${id}`;
      return start ? `${embed}?start=${start}` : embed;
    }

    if (["vimeo.com", "www.vimeo.com"].includes(host) && /^\/\d+\/?$/.test(url.pathname)) {
      return `https://player.vimeo.com/video/${url.pathname.replaceAll("/", "")}`;
    }
  } catch {
    return null;
  }
  return null;
}
