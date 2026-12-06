import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Mail, MessageSquare, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type Entry, type Profile, type Template, type TemplateKind } from "./api";
import { areaClass, Button, cx, inputClass, Labeled, Sheet, Spinner, useToast } from "./ui";

type Via = "dm" | "email";
const LIMIT = 1900;

/** Templates may say {name}: it becomes the student's first name when the template is picked. */
const fill = (text: string, entry: Entry) => text.replaceAll("{name}", entry.name.trim().split(/\s+/)[0] || "there");

const useTemplates = (kind: TemplateKind) => useQuery({ queryKey: ["templates", kind], queryFn: () => api.templates<{ subject: string; text: string }>(kind) });

/** Gmail's own compose window, in the account the staff member is logged in with here. Nothing is sent by this site. */
function gmailLink(from: string, to: string, subject: string, body: string) {
  return `https://mail.google.com/mail/?${new URLSearchParams({ authuser: from, view: "cm", fs: "1", to, su: subject, body })}`;
}

export function ContactDialog({ entry, onClose, onNote }: { entry: Entry; onClose: () => void; onNote: (line: string) => Promise<void> }) {
  const toast = useToast();
  const me = useQueryClient().getQueryData<{ email: string }>(["me"])?.email ?? "";
  const [profile, setProfile] = useState<Profile | null>(null);
  const [looking, setLooking] = useState(true);
  const [via, setVia] = useState<Via>("dm");
  const [closed, setClosed] = useState(false);
  const [subject, setSubject] = useState("UC Berkeley Discord verification");
  const [text, setText] = useState("");
  const [note, setNote] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  // Gmail sends the email, not this site, so the note waits until staff say it went out.
  const [drafted, setDrafted] = useState(false);
  const templates = useTemplates(via).data?.templates ?? [];
  // What the last template put in the box, to tell it apart from staff's own writing.
  const [applied, setApplied] = useState("");
  const [picked, setPicked] = useState("");
  const [pending, setPending] = useState<Template | null>(null);
  const apply = (t: Template) => {
    const filled = fill(t.body.text, entry);
    setText(filled);
    setApplied(filled);
    setPicked(String(t.id));
    setPending(null);
    if (via === "email" && t.body.subject) setSubject(fill(t.body.subject, entry));
  };

  useEffect(() => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    api
      .profile(entry.discord_username, ctl.signal)
      .then((res) => (res.success && res.profile ? setProfile(res.profile) : setVia("email")))
      .catch(() => setVia("email"))
      .finally(() => (clearTimeout(timer), setLooking(false)));
    return () => (clearTimeout(timer), ctl.abort());
  }, [entry.discord_username]);

  const finish = async (line: string, message: string) => {
    if (note) await onNote(line).catch(() => toast("The note could not be saved", "bad"));
    toast(message, "ok");
    onClose();
  };
  const today = new Date().toLocaleDateString(undefined, { month: "numeric", day: "numeric" });

  const send = async () => {
    setError("");
    if (via === "email") {
      window.open(gmailLink(me, entry.email, subject, text), "_blank", "noopener");
      return setDrafted(true);
    }
    if (!profile) return;
    setSending(true);
    try {
      const { result } = await api.dm(profile.user_id, text);
      if (result === "sent") return finish(`Messaged on Discord ${today}`, "Message sent");
      if (result === "closed") {
        setClosed(true);
        setVia("email");
      } else setError("The bot could not send the message. Try again, or email instead.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet title={`Contact ${entry.name}`} open onClose={onClose} wide sticky={!!text.trim() && text !== applied}>
      {looking ? (
        <Spinner label="Looking for their Discord account" />
      ) : (
        <div className="grid gap-4 text-sm">
          <div role="group" aria-label="Send by" className="seg justify-self-start">
            <button type="button" aria-pressed={via === "dm"} disabled={!profile || closed} className="disabled:opacity-45" onClick={() => setVia("dm")}>
              <span className="inline-flex items-center gap-1.5 normal-case">
                <MessageSquare size={15} /> Discord message
              </span>
            </button>
            <button type="button" aria-pressed={via === "email"} onClick={() => setVia("email")}>
              <span className="inline-flex items-center gap-1.5 normal-case">
                <Mail size={15} /> Email
              </span>
            </button>
          </div>

          {closed ? (
            <p className="rounded-md bg-warn/10 px-3 py-2 text-warn">@{profile?.username} does not accept direct messages, so nothing was sent. Your text is kept below to email instead.</p>
          ) : !profile ? (
            <p className="rounded-md bg-warn/10 px-3 py-2 text-warn">
              No one in the server has the username <b>{entry.discord_username || "(empty)"}</b>, so the bot cannot message them. Email them instead.
            </p>
          ) : null}

          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1">
            <dt className="text-muted">To</dt>
            <dd className="flex min-w-0 items-center gap-2">
              {via === "dm" && profile ? (
                <>
                  <img src={profile.avatar_url} alt="" referrerPolicy="no-referrer" className="size-6 rounded-full" />
                  <span className="truncate">
                    {profile.display_name} <span className="text-muted">@{profile.username}</span>
                  </span>
                </>
              ) : (
                <span className="truncate">{entry.email}</span>
              )}
            </dd>
            <dt className="text-muted">From</dt>
            <dd className="truncate">{via === "dm" ? "The bot, as a direct message" : `${me}, in Gmail`}</dd>
          </dl>

          {templates.length > 0 && (
            <Labeled label="Start from a template">
              <select
                value={text === applied ? picked : ""}
                className={inputClass}
                onChange={(e) => {
                  const t = templates.find((t) => String(t.id) === e.target.value);
                  if (!t) return;
                  if (text.trim() && text !== applied) return setPending(t);
                  apply(t);
                }}
              >
                <option value="">{applied && text !== applied ? "Your own message" : "Choose a template"}</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Labeled>
          )}
          {pending && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-warn/10 px-3 py-2.5">
              <p className="min-w-0 flex-1 basis-56 text-warn">Replace what you wrote with the template {pending.name}?</p>
              <div className="flex gap-2">
                <Button onPress={() => setPending(null)}>Keep mine</Button>
                <Button onPress={() => apply(pending)}>Replace</Button>
              </div>
            </div>
          )}
          {via === "email" && (
            <Labeled label="Subject">
              <input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} className={inputClass} />
            </Labeled>
          )}
          <Labeled label="Message" hint={via === "dm" ? "Sent exactly as written. They can reply to the bot, but replies are not shown here, so say how to reach you." : "Opens in Gmail, where you can still edit it before sending."}>
            <textarea autoFocus rows={7} maxLength={LIMIT} value={text} onChange={(e) => setText(e.target.value)} className={areaClass} />
          </Labeled>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={note} onChange={(e) => setNote(e.target.checked)} className="size-4 accent-(--accent)" />
            {via === "dm" ? `Add "Messaged on Discord ${today}" to this submission's notes` : `After sending, add "Emailed ${today}" to this submission's notes`}
          </label>
          {error && <p className="rounded-md bg-bad/10 px-3 py-2 text-bad">{error}</p>}
          {drafted ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-sunken px-3 py-2.5">
              <p className="min-w-0 flex-1 basis-56">The draft is open in a new Gmail tab. Press Send there, then come back.</p>
              <div className="flex gap-2">
                <Button onPress={onClose}>I did not send it</Button>
                <Button variant="primary" onPress={() => finish(`Emailed ${today}`, note ? "Noted as emailed" : "Done")}>
                  I sent it
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <Button onPress={onClose}>Cancel</Button>
              <Button variant="primary" busy={sending} isDisabled={!text.trim() || (via === "email" && !entry.email)} icon={via === "dm" ? <Send size={16} /> : <ExternalLink size={16} />} onPress={send}>
                {via === "dm" ? "Send message" : "Open in Gmail"}
              </Button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}

/** Settings section: the saved messages staff start from when contacting a student. */
export function ContactTemplates() {
  const client = useQueryClient();
  const toast = useToast();
  const [kind, setKind] = useState<Via>("dm");
  const list = useTemplates(kind);
  const [editing, setEditing] = useState<Partial<Template> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const body = editing?.body ?? { subject: "", text: "" };

  const store = (res: { templates: Template[] }) => client.setQueryData(["templates", kind], res);
  const save = async () => {
    if (!editing) return;
    setSaving(true);
    setError("");
    try {
      store(await api.saveTemplate(kind, { id: editing.id, name: editing.name ?? "", body }));
      setEditing(null);
      toast("Template saved", "ok");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!editing?.id) return;
    store(await api.deleteTemplate(kind, editing.id));
    setEditing(null);
    setAsking(false);
    toast("Template deleted", "ok");
  };

  return (
    <section className="sect">
      <h2>Contact templates</h2>
      <p className="muted">
        Messages staff can start from when they contact a student from the Verify page. Write <code>{"{name}"}</code> where the student's first name goes.
      </p>
      <div role="group" aria-label="Template type" className="seg justify-self-start">
        {(["dm", "email"] as Via[]).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
            <span className="normal-case">{k === "dm" ? "Discord message" : "Email"}</span>
          </button>
        ))}
      </div>
      {list.data?.templates.length ? (
        <ul className="divide-y divide-line-soft rounded-md border border-line">
          {list.data.templates.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1">
                <b className="block truncate font-medium">{t.name}</b>
                <span className="block truncate text-[13px] text-muted">{t.body.text}</span>
              </span>
              <Button variant="quiet" aria-label={`Edit ${t.name}`} icon={<Pencil size={15} />} onPress={() => (setError(""), setEditing(t))} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{list.isLoading ? "Loading" : `No ${kind === "dm" ? "Discord message" : "email"} templates yet.`}</p>
      )}
      <div>
        <Button icon={<Plus size={16} />} onPress={() => (setError(""), setEditing({ name: "", body: { subject: "", text: "" } }))}>
          New template
        </Button>
      </div>

      <Sheet title={editing?.id ? "Edit template" : "New template"} open={!!editing} onClose={() => setEditing(null)} wide sticky={!editing?.id && !!(editing?.name || body.text || body.subject)}>
        <div className="grid gap-4 text-sm">
          <Labeled label="Name" hint="Only staff see this.">
            <input autoFocus value={editing?.name ?? ""} maxLength={80} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={inputClass} />
          </Labeled>
          {kind === "email" && (
            <Labeled label="Subject">
              <input value={body.subject} maxLength={200} onChange={(e) => setEditing({ ...editing, body: { ...body, subject: e.target.value } })} className={inputClass} />
            </Labeled>
          )}
          <Labeled label="Message">
            <textarea rows={8} maxLength={LIMIT} value={body.text} onChange={(e) => setEditing({ ...editing, body: { ...body, text: e.target.value } })} className={areaClass} />
          </Labeled>
          {error && <p className="rounded-md bg-bad/10 px-3 py-2 text-bad">{error}</p>}
          <div className={cx("flex gap-2", editing?.id ? "justify-between" : "justify-end")}>
            {editing?.id && (
              <Button variant="danger" icon={<Trash2 size={16} />} onPress={() => setAsking(true)}>
                Delete
              </Button>
            )}
            <span className="flex gap-2">
              <Button onPress={() => setEditing(null)}>Cancel</Button>
              <Button variant="primary" busy={saving} isDisabled={!editing?.name?.trim() || !body.text.trim()} onPress={save}>
                Save
              </Button>
            </span>
          </div>
        </div>
      </Sheet>
      <Sheet title="Delete template" open={asking} onClose={() => setAsking(false)}>
        <p className="text-sm">{editing?.name} is deleted for all staff.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onPress={() => setAsking(false)}>Keep</Button>
          <Button variant="danger" onPress={remove}>
            Delete
          </Button>
        </div>
      </Sheet>
    </section>
  );
}
