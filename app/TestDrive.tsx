import {useEffect, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Download, ExternalLink, FolderOpen, Pencil, Printer} from "lucide-react";
import {Button} from "@/components/ui/button";
import {driveLink} from "./test-drive";

export function DrivePaper({url, title}: {url: string; title: string}) {
  const link = driveLink(url);
  if (!link) return <p role="alert">This Drive link is invalid. Ask your tutor for the paper.</p>;
  return <section className="test-paper test-panel" aria-label="Test paper">
    <div className="test-row test-tools">
      <h2>{link.folder ? "Test files" : "Test paper"}</h2>
      <div className="test-actions">
        <a href={link.url} target="_blank" rel="noopener noreferrer">
          {link.folder ? <><FolderOpen size={16}/> Open folder</> : <><Printer size={16}/> Open PDF to print</>}
        </a>
        {link.download && <a href={link.download} target="_blank" rel="noopener noreferrer" aria-label="Download PDF" title="Download PDF">
          <Download size={17}/>
        </a>}
      </div>
    </div>
    <iframe title={title + " in Google Drive"} src={link.preview} referrerPolicy="no-referrer" allowFullScreen/>
  </section>;
}

export function TutorFolder({client, editable = false}: {client: SupabaseClient; editable?: boolean}) {
  const [url, setUrl] = useState<string | null>();
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const table = "practice_test_tutor_folder";

  useEffect(() => {
    let cancelled = false;
    void client.from(table).select("folder_url").eq("singleton", true).single().then(({data, error}) => {
      if (cancelled) return;
      if (error) setError("Could not load the tutor folder.");
      else setUrl(data.folder_url);
    });
    return () => { cancelled = true; };
  }, [client, retry]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const folder = driveLink(draft);
    if (draft.trim() && !folder?.folder) {
      setError("Paste a Google Drive folder link.");
      return;
    }
    setSaving(true);
    setError("");
    const update = client.from(table).update({folder_url: folder?.url ?? null}).eq("singleton", true);
    const {data, error} = await (url ? update.eq("folder_url", url) : update.is("folder_url", null))
      .select("folder_url").maybeSingle();
    setSaving(false);
    if (error) {
      setError(error.message.includes("already shared with students")
        ? "Choose a different folder. This one is shared with students."
        : "Unable to save the tutor folder. Try again.");
    } else if (!data) {
      setError("Another tutor changed this link. Reload the page to see their update.");
    } else {
      setUrl(data.folder_url);
      setEditing(false);
    }
  }

  const folder = url && driveLink(url);
  if (url === undefined) return error && editable ? <div role="alert">{error} <Button variant="outline" onClick={() => {
    setError(""); setRetry(n => n + 1);
  }}>Retry</Button></div> : null;
  if (editing) return <form className="test-folder-editor test-panel test-pad" onSubmit={save}>
    <label>Shared tutor folder
      <input type="url" value={draft} placeholder="https://drive.google.com/drive/folders/…" disabled={saving}
        onChange={e => setDraft(e.target.value)} autoFocus/>
    </label>
    <p>All tutors can open this folder from Practice tests. Access to the files depends on the folder’s sharing settings in Google Drive.</p>
    {error && <p role="alert">{error}</p>}
    <div className="test-actions">
      <Button type="submit" disabled={saving || (!draft.trim() && !url)}>
        {saving ? "Saving…" : draft.trim() ? "Save folder" : "Remove shortcut"}
      </Button>
      <Button type="button" variant="outline" disabled={saving} onClick={() => setEditing(false)}>Cancel</Button>
    </div>
  </form>;
  if (!folder && !editable) return null;
  return <div className="test-actions">
    {folder && <Button asChild variant="outline"><a href={folder.url} target="_blank" rel="noopener noreferrer">
      <FolderOpen/> Tutor folder <ExternalLink/>
    </a></Button>}
    {editable && <Button variant="outline" size={folder ? "icon" : "default"}
      aria-label={folder ? "Edit tutor folder" : "Set tutor folder"} onClick={() => {
        setDraft(url ?? ""); setError(""); setEditing(true);
      }}>
      {folder ? <Pencil/> : <><FolderOpen/> Set tutor folder</>}
    </Button>}
  </div>;
}
