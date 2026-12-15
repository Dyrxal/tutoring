const driveOrigin = "https://drive.google.com";

// Keep resource keys required by some shared files. Discard account selectors
// and tracking parameters so the same link works for other Drive users.
export function driveLink(input: string) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.origin !== driveOrigin || url.username || url.password) return null;
  const folder = url.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)\/?$/);
  const file = url.pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/(?:view|preview|edit))?\/?$/);
  const legacy = ["/open", "/uc"].includes(url.pathname) ? url.searchParams.get("id") : null;
  const id = folder?.[1] ?? file?.[1] ?? legacy;
  if (!id || !/^[\w-]{10,200}$/.test(id)) return null;
  const key = url.searchParams.get("resourcekey");
  if (key !== null && !/^[\w-]{1,200}$/.test(key)) return null;
  const query = key ? "?resourcekey=" + key : "";
  const extra = key ? "&resourcekey=" + key : "";
  return folder ? {
    id, folder: true,
    url: driveOrigin + "/drive/folders/" + id + query,
    preview: driveOrigin + "/embeddedfolderview?id=" + id + extra + "#list",
    download: null
  } : {
    id, folder: false,
    url: driveOrigin + "/file/d/" + id + "/view" + query,
    preview: driveOrigin + "/file/d/" + id + "/preview" + query,
    download: driveOrigin + "/uc?export=download&id=" + id + extra
  };
}
