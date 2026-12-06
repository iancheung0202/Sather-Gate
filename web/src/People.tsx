import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { AtSign, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, GraduationCap, Plus, Search } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { Avatar, Button, Card, cx, Highlight, IndexInput, inputClass, Sheet, Spinner, Tip, useToast } from "./ui";

const VERIFIED = "#d9ead3";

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
        <Button variant="primary" icon={<Plus size={18} />} onPress={onAdd}>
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
              <li key={e} className="flex min-h-10 items-center justify-between gap-3 border-b border-line-soft px-4 py-1 last:border-0">
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar email={e} picture={data?.pictures?.[e]} small />
                  <span className="min-w-0 truncate text-sm">{e}</span>
                </span>
                {e === OWNER ? (
                  <span className="rounded-full bg-sunken px-2.5 py-0.5 text-xs font-medium text-muted">Owner</span>
                ) : e === me ? (
                  <span className="rounded-full bg-sunken px-2.5 py-0.5 text-xs font-medium text-muted">You</span>
                ) : (
                  <Button variant="danger" className="h-7 px-2.5 text-[13px]" onPress={() => setRemoving(e)}>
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

const SORTS = [
  ["newest", "Newest first"],
  ["oldest", "Oldest first"],
  ["name", "Name"],
  ["email", "Email"],
  ["discord", "Discord username"],
  ["role", "Class role"],
];
const LIMITS = [25, 50, 100];

/** Everyone staff have verified, a page at a time, straight from the form sheet. */
function Members({ onOpen }: { onOpen: (row: number) => void }) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [sort, setSort] = useState("newest");
  const [limit, setLimit] = useState(25);
  const [page, setPage] = useState(1);
  useEffect(() => {
    const t = setTimeout(() => (setTerm(q.trim()), setPage(1)), 250);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error, isFetching } = useQuery({
    queryKey: ["members", term, sort, page, limit],
    queryFn: () => api.members(term, sort, page, limit),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
  const pages = data?.pages ?? 1;
  const selectClass = "h-9 cursor-pointer rounded-md border border-line bg-surface px-2 text-sm text-text outline-none focus:border-accent focus:ring-2 focus:ring-accent/25";
  return (
    <Card title="Verified members" aside={data ? <span className="muted text-[13px] tabular-nums">{term ? `${data.matches.toLocaleString()} of ${data.total.toLocaleString()}` : data.total.toLocaleString()}</span> : undefined}>
      <div className="flex flex-wrap gap-2 border-b border-line-soft p-3">
        <label className="relative block min-w-0 flex-1 basis-56">
          <Search size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" aria-label="Search verified members" placeholder="Search verified members" value={q} onChange={(e) => setQ(e.target.value)} className={inputClass + " pl-10"} />
        </label>
        <select aria-label="Sort by" value={sort} onChange={(e) => (setSort(e.target.value), setPage(1))} className={selectClass + " max-sm:flex-1"}>
          {SORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
              <select aria-label="Members per page" value={limit} onChange={(e) => (setLimit(Number(e.target.value)), setPage(1))} className={selectClass + " max-sm:flex-1"}>
          {LIMITS.map((n) => (
            <option key={n} value={n}>
              {n} per page
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <p className="p-4 text-sm text-bad">{(error as Error).message}</p>
      ) : !data ? (
        <Spinner label="Loading" />
      ) : !data.total ? (
        <p className="muted p-4 text-sm">Nobody is verified yet. Students appear here once staff mark their submission as verified on the Verify page.</p>
      ) : !data.matches ? (
        <p className="muted p-4 text-sm">No verified member matches "{term}". Someone who is not verified yet is on the Verify page.</p>
      ) : (
        <>
          <ul className={cx("transition-opacity", isFetching && "opacity-60")}>
            {data.members.map((e) => (
              <li key={e.row_index} className="border-b border-line-soft">
                <button type="button" onClick={() => onOpen(e.row_index)} aria-label={`Open ${e.name}'s submission on the Verify page`} className="flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left text-sm outline-none hover:bg-sunken focus-visible:bg-sunken">
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-baseline gap-2">
                      <b className="max-w-[70%] shrink-0 truncate font-medium"><Highlight text={e.name} query={term} /></b>
                      <span className="muted truncate text-[13px]"><Highlight text={e.email} query={term} /></span>
                    </span>
                    <span className="muted mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px]">
                      <AtSign size={14} className="shrink-0" aria-hidden />
                      {e.discord_username ? (
                        <span className="truncate">
                          <Highlight text={e.discord_username} query={term} />
                          {e.discord_user_id && <span className="tabular-nums"> (<Highlight text={e.discord_user_id} query={term} />)</span>}
                        </span>
                      ) : (
                        "No Discord username"
                      )}
                    </span>
                  </span>
                  {e.role ? (
                    <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1 text-xs font-medium">
                      <GraduationCap size={14} aria-hidden /> {e.role}
                    </span>
                  ) : (
                    e.role === "" && <span className="muted shrink-0 text-xs">No class role</span>
                  )}
                  <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-2 p-3">
            <div className="flex gap-1">
              <Tip label="First page">
                <Button aria-label="First page" icon={<ChevronsLeft size={20} />} isDisabled={page <= 1} onPress={() => setPage(1)} />
              </Tip>
              <Tip label="Previous page">
                <Button aria-label="Previous page" icon={<ChevronLeft size={20} />} isDisabled={page <= 1} onPress={() => setPage(page - 1)} />
              </Tip>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted">
              <span className="max-sm:hidden">Page</span>
              <IndexInput label="Page number" value={Math.min(page, pages)} max={pages} onChange={setPage} />
              <span className="whitespace-nowrap tabular-nums">of {pages}</span>
            </div>
            <div className="flex gap-1">
              <Tip label="Next page">
                <Button aria-label="Next page" icon={<ChevronRight size={20} />} isDisabled={page >= pages} onPress={() => setPage(page + 1)} />
              </Tip>
              <Tip label="Last page">
                <Button aria-label="Last page" icon={<ChevronsRight size={20} />} isDisabled={page >= pages} onPress={() => setPage(pages)} />
              </Tip>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
