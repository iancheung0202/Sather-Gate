import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, ExternalLink, Link2, Pencil, RefreshCw, Rows3, Table2, Unlink } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "./api";
import { Button, Card, inputClass, Sheet, Spinner, Tip, useToast, when } from "./ui";

const SERVICE_ACCOUNT = "calverify@calverify.iam.gserviceaccount.com";

export function DatabasesHead({ onAdd }: { onAdd: () => void }) {
  const { data } = useQuery({ queryKey: ["sheets"], queryFn: api.sheets });
  const n = Object.keys(data?.sheetFiles ?? {}).length;
  return (
    <>
      {data && (
        <ul className="stats" aria-label="Summary">
          <li><b>{n}</b> {n === 1 ? "sheet" : "sheets"}</li>
          <li><b>{(data.rows ?? 0).toLocaleString()}</b> rows</li>
        </ul>
      )}
      <div className="page-acts">
        <Button variant="primary" icon={<Link2 size={18} />} onPress={onAdd}>
          Link a sheet
        </Button>
      </div>
    </>
  );
}

export function Databases({ adding, onDone }: { adding: boolean; onDone: () => void }) {
  const toast = useToast();
  const client = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["sheets"], queryFn: api.sheets });
  const files = Object.entries(data?.sheetFiles ?? {});
  const [url, setUrl] = useState("");
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [unlinking, setUnlinking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = () => client.invalidateQueries({ queryKey: ["sheets"] });
  const shown = (file: string) => file.replace(/\.csv$/i, "");
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const refresh = async (file: string) => {
    setRefreshing(file);
    try {
      const res = await api.refreshSheet(file);
      toast(`${shown(file)} is up to date, ${res.rows.toLocaleString()} rows`, "ok");
      await reload();
    } catch (err) {
      toast((err as Error).message, "bad");
    } finally {
      setRefreshing(null);
    }
  };

  const link = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!url.includes("docs.google.com/spreadsheets")) return setError("Enter a Google Sheets link.");
    setLinking(true);
    try {
      const res = await api.linkSheet(url.trim());
      toast(`Linked ${shown(res.filename)}`, "ok");
      setUrl("");
      onDone();
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLinking(false);
    }
  };
  const run = async (work: () => Promise<unknown>, done: string, close: () => void) => {
    setBusy(true);
    try {
      await work();
      toast(done, "ok");
      close();
      await reload();
    } catch (err) {
      toast((err as Error).message, "bad");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <Card title="Linked sheets">
        {isLoading ? (
          <Spinner label="Loading" />
        ) : files.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">No sheets linked yet. Link one to search it from the Verify page.</p>
        ) : (
          <ul>
            {files.map(([file, m]) => (
              <li key={file} className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line-soft py-2 pr-2 pl-4 last:border-0">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate text-sm font-medium">{shown(file)}</p>
                  <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
                    <li className="flex items-center gap-1.5">
                      <Rows3 size={16} aria-hidden /> {(data?.meta?.[file]?.total_rows ?? 0).toLocaleString()} rows
                    </li>
                    <li className="flex min-w-0 items-center gap-1.5">
                      <Table2 size={16} className="shrink-0" aria-hidden /> <span className="truncate">Tab {m.sheetName || file}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Clock size={16} aria-hidden /> Read {read(data?.meta?.[file]?.last_modified_iso || m.uploadedAt)}
                    </li>
                  </ul>
                </div>
                <div className="flex shrink-0 gap-1 max-sm:-ml-2.5">
                  <Tip label="Read again from Google">
                    <Button variant="quiet" aria-label="Read again from Google" busy={refreshing === file} isDisabled={!!refreshing} icon={<RefreshCw size={18} />} onPress={() => refresh(file)} />
                  </Tip>
                  <Tip label="Rename">
                    <Button
                      variant="quiet"
                      aria-label="Rename"
                      icon={<Pencil size={18} />}
                      onPress={() => {
                        setRenaming(file);
                        setNewName(shown(file));
                      }}
                    />
                  </Tip>
                  <Tip label="Open in Google Sheets">
                    <a
                      aria-label="Open in Google Sheets"
                      href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(m.sheetId || "")}/edit#gid=${encodeURIComponent(m.gid || "0")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex size-9 items-center justify-center rounded-md hover:bg-sunken"
                    >
                      <ExternalLink size={18} />
                    </a>
                  </Tip>
                  <Tip label="Unlink">
                    <Button variant="quiet" aria-label="Unlink" icon={<Unlink size={18} />} onPress={() => setUnlinking(file)} />
                  </Tip>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Sheet title="Link a sheet" open={adding} onClose={onDone}>
        <form onSubmit={link} className="flex flex-col gap-4">
          <p className="rounded-md bg-warn/10 px-3 py-2 text-warn">
            First share the sheet with <span className="break-all font-mono text-[13px]">{SERVICE_ACCOUNT}</span> as Viewer. Only the first tab is read.
          </p>
          <label className="grid gap-1.5 font-medium">
            Google Sheet link
            <input required autoFocus value={url} onChange={(e) => setUrl(e.target.value)} className={inputClass} autoComplete="off" />
          </label>
          {linking && <p className="muted">Large sheets take a few seconds to import and index.</p>}
          {error && <p className="rounded-md bg-bad/10 px-3 py-2 text-bad">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button onPress={onDone}>Cancel</Button>
            <Button type="submit" variant="primary" busy={linking}>
              Link
            </Button>
          </div>
        </form>
      </Sheet>

      <Sheet title="Rename sheet" open={!!renaming} onClose={() => setRenaming(null)}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (renaming && newName.trim()) run(() => api.renameSheet(renaming, newName.trim()), "Sheet renamed", () => setRenaming(null));
          }}
        >
          <input aria-label="Sheet name" autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} className={inputClass} />
          <div className="flex justify-end gap-2">
            <Button onPress={() => setRenaming(null)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>
              Save
            </Button>
          </div>
        </form>
      </Sheet>
      <Sheet title="Unlink sheet" open={!!unlinking} onClose={() => setUnlinking(null)}>
        <p className="text-sm">{unlinking && shown(unlinking)} is removed from search. The Google Sheet itself is not touched.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onPress={() => setUnlinking(null)}>Cancel</Button>
          <Button variant="danger" busy={busy} onPress={() => unlinking && run(() => api.deleteSheet(unlinking), "Sheet unlinked", () => setUnlinking(null))}>
            Unlink
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function read(iso: string) {
  const t = Date.parse(iso);
  return isNaN(t) ? "at an unknown time" : when(t / 1000);
}
