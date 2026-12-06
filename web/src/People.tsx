import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus, Search } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { api } from "./api";
import { Avatar, Button, Card, Highlight, inputClass, Sheet, Spinner, useToast } from "./ui";

const VERIFIED = "#d9ead3";
const SHOWN = 50;

const OWNER = "iancheung@berkeley.edu";

export function PeopleHead({ onAdd }: { onAdd: () => void }) {
  const { data } = useQuery({ queryKey: ["roles"], queryFn: api.roles });
  const n = data ? new Set([OWNER, ...data.emails]).size : 0;
  const entries = useQuery({ queryKey: ["entries"], queryFn: async () => (await api.entries()).entries }).data;
  const members = entries?.filter((e) => e.background_color?.toLowerCase() === VERIFIED).length;
  return (
    <>
      {data && (
        <ul className="stats" aria-label="Summary">
          <li><b>{n}</b> staff</li>
          {members && <li><b>{members.toLocaleString()}</b> verified members</li>}
        </ul>
      )}
      <div className="page-acts">
        <Button variant="primary" icon={<Plus size={16} />} onPress={onAdd}>
          Add staff
        </Button>
      </div>
    </>
  );
}

export function People({ me, adding: open, onDone, onOpen }: { me: string; adding: boolean; onDone: () => void; onOpen: (row: number) => void }) {
  const toast = useToast();
  const client = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["roles"], queryFn: api.roles });
  const [email, setEmail] = useState("");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emails = [OWNER, ...(data?.emails ?? []).filter((e) => e !== OWNER)];
  const reload = () => client.invalidateQueries({ queryKey: ["roles"] });

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setAdding(true);
    try {
      await api.addRole(email.trim());
      setEmail("");
      onDone();
      toast("Staff added", "ok");
      await reload();
    } catch (err) {
      toast((err as Error).message, "bad");
    } finally {
      setAdding(false);
    }
  };
  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      await api.removeRole(removing);
      toast("Staff removed", "ok");
      setRemoving(null);
      await reload();
    } catch (err) {
      toast((err as Error).message, "bad");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <Card title="Staff">
        {isLoading ? (
          <Spinner label="Loading" />
        ) : (
          <ul>
            {emails.map((e) => (
              <li key={e} className="flex min-h-12 items-center justify-between gap-3 border-b border-line-soft px-4 last:border-0">
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar email={e} picture={data?.pictures?.[e]} />
                  <span className="min-w-0 truncate text-sm">{e}</span>
                </span>
                {e === OWNER ? (
                  <span className="rounded-full bg-sunken px-2.5 py-1 text-xs font-medium text-muted">Owner</span>
                ) : e === me ? (
                  <span className="rounded-full bg-sunken px-2.5 py-1 text-xs font-medium text-muted">You</span>
                ) : (
                  <Button variant="danger" className="h-8" onPress={() => setRemoving(e)}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Members onOpen={onOpen} />
      <Sheet title="Add staff" open={open} onClose={onDone}>
        <form onSubmit={add} className="flex flex-col gap-4">
          <p className="muted">They can log in with this Google account and do everything you can.</p>
          <label className="grid gap-1.5 font-medium">
            Google email
            <input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} autoComplete="off" />
          </label>
          <div className="flex justify-end gap-2">
            <Button onPress={onDone}>Cancel</Button>
            <Button type="submit" variant="primary" busy={adding}>
              Add
            </Button>
          </div>
        </form>
      </Sheet>
      <Sheet title="Remove staff" open={!!removing} onClose={() => setRemoving(null)}>
        <p className="text-sm">{removing} loses access immediately.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onPress={() => setRemoving(null)}>Cancel</Button>
          <Button variant="danger" busy={busy} onPress={remove}>
            Remove
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

/** Everyone staff have verified, straight from the form sheet. Nothing is stored for this list. */
function Members({ onOpen }: { onOpen: (row: number) => void }) {
  const { data: entries, isLoading } = useQuery({ queryKey: ["entries"], queryFn: async () => (await api.entries()).entries });
  const [q, setQ] = useState("");
  const all = useMemo(() => (entries ?? []).filter((e) => e.background_color?.toLowerCase() === VERIFIED).sort((a, b) => b.row_index - a.row_index), [entries]);
  const term = q.trim().toLowerCase();
  const found = useMemo(() => (term ? all.filter((e) => [e.name, e.email, e.discord_username, e.student_id, e.graduating_class].some((v) => v?.toLowerCase().includes(term))) : all), [all, term]);
  return (
    <Card title="Verified members" aside={entries ? <span className="muted text-[13px]">{term ? `${found.length} of ${all.length}` : "Newest first"}</span> : undefined}>
      <div className="border-b border-line-soft p-3">
        <label className="relative block">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" aria-label="Search verified members" placeholder="Search verified members" value={q} onChange={(e) => setQ(e.target.value)} className={inputClass + " pl-9"} />
        </label>
      </div>
      {isLoading ? (
        <Spinner label="Loading" />
      ) : !all.length ? (
        <p className="muted p-4 text-sm">Nobody is verified yet. Students appear here once staff mark their submission as verified on the Verify page.</p>
      ) : !found.length ? (
        <p className="muted p-4 text-sm">No verified member matches "{q.trim()}". Someone who is not verified yet is on the Verify page.</p>
      ) : (
        <>
          <ul>
            {found.slice(0, SHOWN).map((e) => (
              <li key={e.row_index} className="border-b border-line-soft last:border-0">
                <button type="button" onClick={() => onOpen(e.row_index)} aria-label={`Open ${e.name}'s submission on the Verify page`} className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-left text-sm outline-none hover:bg-sunken focus-visible:bg-sunken focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-inset">
                  <b className="truncate font-medium"><Highlight text={e.name} query={term} /></b>
                  <span className="muted row-span-2 text-right text-[13px]"><Highlight text={e.graduating_class} query={term} /></span>
                  <ChevronRight size={16} className="row-span-2 text-muted" aria-hidden />
                  <span className="muted truncate text-[13px]">
                    <Highlight text={e.email} query={term} />
                    {e.discord_username && <>, <Highlight text={e.discord_username} query={term} /></>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {found.length > SHOWN && <p className="muted border-t border-line-soft px-4 py-2.5 text-[13px]">Showing the first {SHOWN}. Search to narrow the list.</p>}
        </>
      )}
    </Card>
  );
}
