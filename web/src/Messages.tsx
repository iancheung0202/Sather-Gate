import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Copy, Download, FolderOpen, Plus, Send, Trash2, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { api, type Block, type Payload, type Template } from "./api";
import { convert, empty, emojiFrom, emojiText, isV2, KINDS, label, linkButton, make, problems, starter, T, VERIFY_ID, verifyButton, type Btn } from "./blocks";
import { ChannelSelect } from "./Bot";
import { useBrand } from "./brand";
import { MessagePreview } from "./MessagePreview";
import { areaClass, Button, cx, inputClass, Labeled, Sheet, Tip, useToast, when } from "./ui";

/* The draft lives outside React so the page header's buttons and the page share it, and it survives a reload. */
type Target = { channel_id: string; message_id: string; editable: boolean };
type Draft = { payload: Payload; target: Target | null };
type Dialog = "send" | "load" | "templates" | "clear" | null;
const KEY = "sg-message-draft";
const read = (): Draft => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "");
    if (d && typeof d.payload === "object") return { payload: d.payload, target: d.target ?? null };
  } catch {}
  return { payload: empty(), target: null };
};
let state: Draft & { dialog: Dialog } = { ...read(), dialog: null };
const listeners = new Set<() => void>();
function set(change: Partial<typeof state>) {
  state = { ...state, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify({ payload: state.payload, target: state.target }));
  } catch {}
  listeners.forEach((l) => l());
}
const useDraft = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state);

export function MessagesHead() {
  const { payload } = useDraft();
  const blank = !payload.content && !payload.embeds?.length && !payload.components?.length;
  return (
    <div className="page-acts">
      <Button icon={<FolderOpen size={18} className="max-sm:hidden" />} onPress={() => set({ dialog: "templates" })}>
        Templates
      </Button>
      <Button aria-label="Load from Discord" icon={<Download size={18} className="max-sm:hidden" />} onPress={() => set({ dialog: "load" })}>
        Load from Discord
      </Button>
      <Button variant="primary" icon={<Send size={18} />} isDisabled={blank} onPress={() => set({ dialog: "send" })}>
        Send
      </Button>
    </div>
  );
}

export function Messages() {
  const { payload, target, dialog } = useDraft();
  const brand = useBrand();
  const channels = useQuery({ queryKey: ["channels"], queryFn: api.channels }).data?.channels ?? [];
  const roles = useQuery({ queryKey: ["class-roles"], queryFn: api.classRoles }).data?.discord_roles ?? [];
  const names = useMemo(() => ({ channels: Object.fromEntries(channels.map((c) => [c.id, c.name])), roles: Object.fromEntries(roles.map((r) => [r.id, r.name])) }), [channels, roles]);
  const guild = useQuery({ queryKey: ["bot-status"], queryFn: api.botStatus }).data?.guild_id;
  const [tab, setTab] = useState<"blocks" | "json">("blocks");
  // Phones have no room for the preview beside the editor, so there it is a third view.
  const [peek, setPeek] = useState(false);
  const [json, setJson] = useState("");
  const [jsonError, setJsonError] = useState("");
  const blank = !payload.content && !payload.embeds?.length && !payload.components?.length;
  const issues = problems(payload);
  const close = () => set({ dialog: null });

  const openJson = () => {
    // Text that does not parse yet is kept as typed, so a look at the preview never throws it away.
    if (!(tab === "json" && jsonError)) {
      setJson(JSON.stringify(payload, null, 2));
      setJsonError("");
    }
    setTab("json");
  };
  // The message as it was before the last block was removed, for one Undo.
  const [removed, setRemoved] = useState<{ before: Payload; after: Payload } | null>(null);
  const undo = removed?.after === payload ? removed.before : null;
  const count = (list: Block[] = []): number => list.reduce((n, b) => n + 1 + count(Array.isArray(b.components) ? (b.components as Block[]) : []), 0);
  const edit = (components: Block[]) => {
    const after = { ...payload, components };
    setRemoved(count(components) < count(payload.components) ? { before: payload, after } : null);
    set({ payload: after });
  };
  const editJson = (text: string) => {
    setJson(text);
    try {
      const p = JSON.parse(text);
      if (!p || typeof p !== "object" || Array.isArray(p)) throw new Error("The message must be a JSON object, starting with {");
      setJsonError("");
      set({ payload: p });
    } catch (err) {
      setJsonError((err as Error).message);
    }
  };
  // A template or a loaded message replaces the draft while the JSON tab is open: show the new one.
  useEffect(() => {
    if (tab === "json" && !jsonError) setJson((old) => (sameJson(old, payload) ? old : JSON.stringify(payload, null, 2)));
  }, [payload, tab, jsonError]);

  return (
    <div className="mx-auto grid w-full max-w-6xl items-start gap-[18px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className={cx("grid min-w-0 gap-3", peek && "max-lg:[&>*:not(:first-child)]:hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Editor" className="seg">
            <button type="button" aria-pressed={tab === "blocks" && !peek} disabled={!!jsonError} title={jsonError ? "Fix the JSON first" : undefined} className={cx("disabled:opacity-45", peek && tab === "blocks" && "lg:border-line lg:bg-surface lg:text-text")} onClick={() => (setTab("blocks"), setPeek(false))}>
              Blocks
            </button>
            <button type="button" aria-pressed={tab === "json" && !peek} className={cx(peek && tab === "json" && "lg:border-line lg:bg-surface lg:text-text")} onClick={() => (openJson(), setPeek(false))}>
              <span className="uppercase">JSON</span>
            </button>
            <button type="button" aria-pressed={peek} className="lg:hidden" onClick={() => setPeek(true)}>
              Preview
            </button>
          </div>
          {!blank && (
            <Button variant="quiet" icon={<Trash2 size={18} />} onPress={() => set({ dialog: "clear" })}>
              Start over
            </Button>
          )}
        </div>

        {target && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line bg-surface px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              {target.editable ? "Editing a message in" : "A copy of a message in"} <b>#{names.channels[target.channel_id] ?? "a channel"}</b>
              {!target.editable && ". It was not posted by the bot, so it can only be sent as a new message"}
            </span>
            <a className="text-accent underline" target="_blank" rel="noreferrer" href={`https://discord.com/channels/${guild ?? "@me"}/${target.channel_id}/${target.message_id}`}>
              Open in Discord
            </a>
          </p>
        )}

        {undo && tab === "blocks" && (
          <p className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface py-1 pr-1 pl-3 text-sm">
            Block removed
            <Button variant="quiet" icon={<Undo2 size={18} />} onPress={() => set({ payload: undo })}>
              Undo
            </Button>
          </p>
        )}
        {tab === "json" ? (
          <div className="grid gap-2">
            <textarea aria-label="Message JSON" spellCheck={false} rows={24} value={json} onChange={(e) => editJson(e.target.value)} className={cx(areaClass, "font-mono text-[13px] leading-snug", jsonError && "border-bad focus:border-bad")} />
            {jsonError ? (
              <p className="rounded-md bg-bad/10 px-3 py-2 text-sm text-bad">Not valid JSON yet, so the preview shows the last valid version. {jsonError}</p>
            ) : (
              <p className="muted text-[13px]">Exactly what is sent to Discord. Changes here show up in Blocks and in the preview.</p>
            )}
          </div>
        ) : blank ? (
          <div className="sect justify-items-start">
            <h2>New message</h2>
            <p className="muted">Build a message from blocks and see it as Discord will show it. Post it in a channel as the bot, or load a message the bot already posted and change it in place.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onPress={() => set({ payload: starter() })}>
                Start from a verification message
              </Button>
              <Button onPress={() => set({ payload: { ...empty(), components: [make(T.text)] } })}>Start empty</Button>
            </div>
          </div>
        ) : !isV2(payload) ? (
          <div className="sect justify-items-start">
            <h2>Older message format</h2>
            <p className="muted">This message is plain text with embeds, which blocks cannot edit. Convert it to blocks (it will look nearly the same), or edit it under JSON.</p>
            <Button variant="primary" onPress={() => set({ payload: convert(payload) })}>
              Convert to blocks
            </Button>
          </div>
        ) : (
          <BlockList blocks={payload.components ?? []} onChange={edit} />
        )}

        {!blank && tab === "blocks" && issues.length > 0 && (
          <ul className="grid gap-1 rounded-md bg-warn/10 px-3 py-2 text-sm text-warn">
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        )}
      </div>

      <div className={cx("grid min-w-0 gap-2 lg:sticky lg:top-5", !peek && "max-lg:hidden")}>
        <h2 className="group-title m-0 flex h-10 items-center max-lg:hidden">Preview</h2>
        <div className="rounded-xl border border-line">
          <MessagePreview payload={payload} brand={brand} names={names} />
        </div>
      </div>

      {dialog === "send" && <SendDialog payload={payload} target={target} channels={channels} issues={jsonError ? ["The JSON is not valid yet. Fix it on the JSON tab, then send."] : issues} blocked={!!jsonError} onClose={close} />}
      {dialog === "load" && <LoadDialog onClose={close} />}
      {dialog === "templates" && <TemplatesDialog payload={payload} blank={blank} onClose={close} />}
      <Sheet title="Start over?" open={dialog === "clear"} onClose={close}>
        <p className="muted">This clears the message you are working on. Messages already posted in Discord and saved templates are not touched.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onPress={close}>Cancel</Button>
          <Button variant="primary" onPress={() => (set({ payload: empty(), target: null, dialog: null }), setTab("blocks"), setJsonError(""))}>
            Start over
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function sameJson(text: string, payload: Payload) {
  try {
    return JSON.stringify(JSON.parse(text)) === JSON.stringify(payload);
  } catch {
    return false;
  }
}

/* ---- Blocks ---- */

function AddBlock({ nested, onAdd }: { nested?: boolean; onAdd: (b: Block) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 inline-flex items-center gap-1 text-[13px] font-medium text-muted">
        <Plus size={14} /> {nested ? "Add inside the box" : "Add"}
      </span>
      {KINDS.filter((k) => !(nested && k.type === T.container)).map((k) => (
        <Tip key={k.type} label={k.hint}>
          <Button className="h-8 px-2.5 text-[13px]" onPress={() => onAdd(make(k.type))}>
            {k.label}
          </Button>
        </Tip>
      ))}
    </div>
  );
}

function BlockList({ blocks, onChange, nested }: { blocks: Block[]; onChange: (b: Block[]) => void; nested?: boolean }) {
  const move = (i: number, by: number) => {
    const next = [...blocks];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  return (
    <div className="grid gap-2.5">
      {blocks.map((b, i) => (
        <div key={i} className="blk">
          <div className="blk-head">
            <span>{label(b.type)}</span>
            <Tip label="Move up">
              <Button variant="quiet" className="size-8" aria-label={`Move ${label(b.type)} up`} isDisabled={i === 0} icon={<ArrowUp size={18} />} onPress={() => move(i, -1)} />
            </Tip>
            <Tip label="Move down">
              <Button variant="quiet" className="size-8" aria-label={`Move ${label(b.type)} down`} isDisabled={i === blocks.length - 1} icon={<ArrowDown size={18} />} onPress={() => move(i, 1)} />
            </Tip>
            <Tip label="Duplicate">
              <Button variant="quiet" className="size-8" aria-label={`Duplicate ${label(b.type)}`} icon={<Copy size={18} />} onPress={() => onChange([...blocks.slice(0, i + 1), structuredClone(b), ...blocks.slice(i + 1)])} />
            </Tip>
            <Tip label="Remove">
              <Button variant="quiet" className="size-8" aria-label={`Remove ${label(b.type)}`} icon={<Trash2 size={18} />} onPress={() => onChange(blocks.filter((_, j) => j !== i))} />
            </Tip>
          </div>
          <div className="blk-body">
            <BlockEditor b={b} nested={nested} onChange={(nb) => onChange(blocks.map((x, j) => (j === i ? nb : x)))} />
          </div>
        </div>
      ))}
      <AddBlock nested={nested} onAdd={(b) => onChange([...blocks, b])} />
    </div>
  );
}

const Small = ({ children }: { children: ReactNode }) => <span className="text-[13px] font-medium">{children}</span>;

function BlockEditor({ b, onChange, nested }: { b: Block; onChange: (b: Block) => void; nested?: boolean }) {
  const kids = (Array.isArray(b.components) ? b.components : []) as Block[];
  switch (b.type) {
    case T.text:
      return <textarea aria-label="Text" rows={Math.min(12, Math.max(3, String(b.content ?? "").split("\n").length + 1))} value={String(b.content ?? "")} onChange={(e) => onChange({ ...b, content: e.target.value })} className={areaClass} />;
    case T.separator:
      return (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={b.divider !== false} onChange={(e) => onChange({ ...b, divider: e.target.checked })} className="size-4 accent-(--accent)" />
            Show a line
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={b.spacing === 2} onChange={(e) => onChange({ ...b, spacing: e.target.checked ? 2 : 1 })} className="size-4 accent-(--accent)" />
            Extra space around it
          </label>
        </div>
      );
    case T.gallery: {
      const items = (b.items ?? []) as { media?: { url?: string }; description?: string }[];
      const edit = (i: number, change: object) => onChange({ ...b, items: items.map((x, j) => (j === i ? { ...x, ...change } : x)) });
      return (
        <>
          {items.map((it, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <input aria-label="Image link" placeholder="Link to an image" inputMode="url" value={it.media?.url ?? ""} onChange={(e) => edit(i, { media: { url: e.target.value.trim() } })} className={inputClass} />
              <Button variant="quiet" aria-label="Remove image" isDisabled={items.length === 1} icon={<Trash2 size={18} />} onPress={() => onChange({ ...b, items: items.filter((_, j) => j !== i) })} />
              <input aria-label="Image description, optional" placeholder="Description, optional" title="Read aloud to people who cannot see the image" maxLength={1024} value={it.description ?? ""} onChange={(e) => edit(i, { description: e.target.value || undefined })} className={cx(inputClass, "col-span-2")} />
            </div>
          ))}
          {items.length < 10 && (
            <div>
              <Button className="h-8 px-2.5 text-[13px]" icon={<Plus size={14} />} onPress={() => onChange({ ...b, items: [...items, { media: { url: "" } }] })}>
                Add image
              </Button>
            </div>
          )}
        </>
      );
    }
    case T.row: {
      if (kids.some((k) => k.type !== T.button)) return <Raw b={b} onChange={onChange} />;
      const set = (i: number, nb: Btn) => onChange({ ...b, components: kids.map((x, j) => (j === i ? nb : x)) as Block[] });
      return (
        <>
          {(kids as unknown as Btn[]).map((k, i) => (
            <ButtonEditor key={i} b={k} onChange={(nb) => set(i, nb)} onRemove={kids.length > 1 ? () => onChange({ ...b, components: kids.filter((_, j) => j !== i) }) : undefined} />
          ))}
          {kids.length < 5 && (
            <div className="flex flex-wrap gap-2">
              <Button className="h-8 px-2.5 text-[13px]" icon={<Plus size={14} />} onPress={() => onChange({ ...b, components: [...kids, linkButton() as unknown as Block] })}>
                Add link button
              </Button>
              <Button className="h-8 px-2.5 text-[13px]" icon={<Plus size={14} />} onPress={() => onChange({ ...b, components: [...kids, verifyButton() as unknown as Block] })}>
                Add Verify button
              </Button>
            </div>
          )}
        </>
      );
    }
    case T.section: {
      const acc = b.accessory as Block | undefined;
      const text = kids.map((k) => String(k.content ?? "")).join("\n");
      return (
        <>
          <textarea aria-label="Text" rows={Math.min(12, Math.max(3, text.split("\n").length + 1))} placeholder="Text beside the image or button" value={text} onChange={(e) => onChange({ ...b, components: [{ type: T.text, content: e.target.value }] })} className={areaClass} />
          <div className="flex flex-wrap items-center gap-2">
            <Small>On the right</Small>
            <div role="group" aria-label="On the right" className="seg">
              <button type="button" aria-pressed={acc?.type !== T.button} onClick={() => acc?.type === T.button && onChange({ ...b, accessory: { type: T.thumbnail, media: { url: "" } } })}>
                Image
              </button>
              <button type="button" aria-pressed={acc?.type === T.button} onClick={() => acc?.type !== T.button && onChange({ ...b, accessory: linkButton() as unknown as Block })}>
                Button
              </button>
            </div>
          </div>
          {acc?.type === T.button ? (
            <ButtonEditor b={acc as unknown as Btn} onChange={(nb) => onChange({ ...b, accessory: nb as unknown as Block })} />
          ) : (
            <input aria-label="Image link" placeholder="Link to an image" inputMode="url" value={(acc?.media as { url?: string })?.url ?? ""} onChange={(e) => onChange({ ...b, accessory: { ...acc, type: T.thumbnail, media: { url: e.target.value.trim() } } })} className={inputClass} />
          )}
        </>
      );
    }
    case T.container: {
      if (nested) return <Raw b={b} onChange={onChange} />;
      const color = typeof b.accent_color === "number" ? `#${b.accent_color.toString(16).padStart(6, "0")}` : null;
      const { accent_color: _, ...rest } = b;
      return (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!!color} onChange={(e) => onChange(e.target.checked ? { ...b, accent_color: 0xfdb515 } : (rest as Block))} className="size-4 accent-(--accent)" />
              Colour stripe
            </label>
            {color && (
              <label className="flex items-center gap-2">
                <input type="color" aria-label="Stripe colour" value={color} onChange={(e) => onChange({ ...b, accent_color: parseInt(e.target.value.slice(1), 16) })} className="h-8 w-10 cursor-pointer rounded border border-line bg-surface p-0.5" />
                <span className="font-mono text-[13px] text-muted">{color}</span>
              </label>
            )}
          </div>
          <BlockList nested blocks={kids} onChange={(components) => onChange({ ...b, components })} />
        </>
      );
    }
    default:
      return <Raw b={b} onChange={onChange} />;
  }
}

function ButtonEditor({ b, onChange, onRemove }: { b: Btn; onChange: (b: Btn) => void; onRemove?: () => void }) {
  const kind = b.style === 5 ? "link" : b.custom_id === VERIFY_ID ? "verify" : "other";
  const pick = (k: string) => onChange(k === "link" ? { type: 2, style: 5, label: b.label, emoji: b.emoji, url: "https://" } : { type: 2, style: 3, label: b.label, emoji: b.emoji, custom_id: VERIFY_ID });
  return (
    <div className="grid gap-2 rounded-md border border-line-soft p-2 grid-cols-[3.5rem_minmax(0,1fr)_auto] sm:grid-cols-[8.5rem_3.5rem_minmax(0,1fr)_auto]">
      <select aria-label="Button type" value={kind} onChange={(e) => pick(e.target.value)} className={cx(inputClass, "max-sm:col-span-3")}>
        <option value="link">Link</option>
        <option value="verify">Verify</option>
        {kind === "other" && <option value="other">Other</option>}
      </select>
      <input aria-label="Emoji" placeholder="Emoji" value={emojiText(b.emoji)} onChange={(e) => onChange({ ...b, emoji: emojiFrom(e.target.value) })} className={cx(inputClass, "px-2 text-center")} />
      <input aria-label="Label" placeholder="Label" maxLength={80} value={b.label ?? ""} onChange={(e) => onChange({ ...b, label: e.target.value })} className={inputClass} />
      {onRemove ? <Button variant="quiet" aria-label={`Remove button ${b.label ?? ""}`} icon={<Trash2 size={18} />} onPress={onRemove} /> : <span />}
      {kind === "link" ? (
        <input aria-label="Link" placeholder="Link" inputMode="url" maxLength={512} value={b.url ?? ""} onChange={(e) => onChange({ ...b, url: e.target.value.trim() })} className={cx(inputClass, "col-span-3 sm:col-span-4")} />
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm col-span-3 sm:col-span-4">
          <label className="flex items-center gap-2">
            Colour
            <select aria-label="Button colour" value={b.style} onChange={(e) => onChange({ ...b, style: Number(e.target.value) })} className={cx(inputClass, "w-28")}>
              <option value={3}>Green</option>
              <option value={1}>Blue</option>
              <option value={2}>Grey</option>
              <option value={4}>Red</option>
            </select>
          </label>
          <span className="muted min-w-0 basis-full text-[13px] sm:flex-1 sm:basis-0">
            {kind === "verify" ? "Pressing it gives the person a private link to the verification form with their Discord username filled in." : `The bot does not answer this button (id ${b.custom_id}).`}
          </span>
        </div>
      )}
    </div>
  );
}

/** A part the blocks do not cover, edited as its own JSON so nothing is lost. */
function Raw({ b, onChange }: { b: Block; onChange: (b: Block) => void }) {
  const [text, setText] = useState(() => JSON.stringify(b, null, 2));
  const [error, setError] = useState("");
  return (
    <>
      <p className="muted text-[13px]">Blocks cannot edit this part, so it is shown as JSON.</p>
      <textarea
        aria-label="JSON"
        spellCheck={false}
        rows={Math.min(14, text.split("\n").length + 1)}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            const p = JSON.parse(e.target.value);
            if (!p || typeof p.type !== "number") throw new Error("It needs a numeric type");
            setError("");
            onChange(p);
          } catch (err) {
            setError((err as Error).message);
          }
        }}
        className={cx(areaClass, "font-mono text-[13px]", error && "border-bad")}
      />
      {error && <p className="text-[13px] text-bad">{error}</p>}
    </>
  );
}

/* ---- Dialogs ---- */

function SendDialog({ payload, target, channels, issues, blocked, onClose }: { blocked: boolean; payload: Payload; target: Target | null; channels: { id: string; name: string; category: string }[]; issues: string[]; onClose: () => void }) {
  const toast = useToast();
  const canEdit = !!target?.editable;
  const [update, setUpdate] = useState(canEdit);
  const [channel, setChannel] = useState(target?.channel_id ?? "");
  const [pings, setPings] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const name = (id: string) => channels.find((c) => c.id === id)?.name ?? "the channel";

  const send = async () => {
    setSending(true);
    setError("");
    try {
      const to = update && target ? target.channel_id : channel;
      const res = await api.sendMessage({ payload, channel_id: to, pings, ...(update && target ? { message_id: target.message_id } : {}) });
      set({ target: { channel_id: to, message_id: res.message_id, editable: true }, dialog: null });
      toast(update ? `Message in #${name(to)} updated` : `Posted in #${name(to)}`, "ok");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet title="Send message" open onClose={onClose}>
      <div className="grid gap-4 text-sm">
        {canEdit && (
          <div role="group" aria-label="What to do" className="grid gap-2">
            {[true, false].map((u) => (
              <label key={String(u)} className={cx("flex items-start gap-2.5 rounded-md border px-3 py-2", update === u ? "border-accent" : "border-line")}>
                <input type="radio" name="how" checked={update === u} onChange={() => setUpdate(u)} className="mt-0.5 size-4 accent-(--accent)" />
                <span>
                  <b className="block font-medium">{u ? `Update the message in #${name(target!.channel_id)}` : "Post as a new message"}</b>
                  <span className="muted text-[13px]">{u ? "The existing message changes in place. Nobody is notified." : "The existing message stays as it is."}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        {!(canEdit && update) && (
          <Labeled label="Channel" hint={channels.length ? "Only channels the bot can post in are listed." : "The bot is not connected, so there are no channels to choose from."}>
            <ChannelSelect label="Channel" channels={channels} value={channel} onChange={setChannel} />
          </Labeled>
        )}
        {!(canEdit && update) && (
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={pings} onChange={(e) => setPings(e.target.checked)} className="mt-0.5 size-4 accent-(--accent)" />
            <span>
              Notify the people and roles mentioned in the message
              <span className="muted block text-[13px]">{pings ? "Mentioned people and roles get a ping." : "Mentions are shown but nobody gets a ping."} @everyone and @here never ping.</span>
            </span>
          </label>
        )}
        {issues.length > 0 && (
          <ul className="grid gap-1 rounded-md bg-warn/10 px-3 py-2 text-warn">
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        )}
        {error && <p className="rounded-md bg-bad/10 px-3 py-2 text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button onPress={onClose}>Cancel</Button>
          <Button variant="primary" busy={sending} isDisabled={blocked || issues.length > 0 || (!(canEdit && update) && !channel)} icon={<Send size={18} />} onPress={send}>
            {canEdit && update ? "Update message" : channel ? `Post in #${name(channel)}` : "Post"}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

function LoadDialog({ onClose }: { onClose: () => void }) {
  const [link, setLink] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const m = await api.loadMessage(link.trim());
      set({ payload: m.payload, target: { channel_id: m.channel_id, message_id: m.message_id, editable: m.editable }, dialog: null });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };
  return (
    <Sheet title="Load from Discord" open onClose={onClose}>
      <form
        className="grid gap-4 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (link.trim()) load();
        }}
      >
        <Labeled label="Message link" hint="In Discord, right click the message and choose Copy Message Link. A message the bot posted can be changed in place; any other message is loaded as a copy.">
          <input autoFocus value={link} inputMode="url" onChange={(e) => setLink(e.target.value)} className={inputClass} />
        </Labeled>
        <p className="muted text-[13px]">This replaces the message you are working on.</p>
        {error && <p className="rounded-md bg-bad/10 px-3 py-2 text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button onPress={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={loading} isDisabled={!link.trim()}>
            Load
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

function TemplatesDialog({ payload, blank, onClose }: { payload: Payload; blank: boolean; onClose: () => void }) {
  const client = useQueryClient();
  const toast = useToast();
  const list = useQuery({ queryKey: ["templates", "message"], queryFn: () => api.templates<Payload>("message") });
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [error, setError] = useState("");
  const all = list.data?.templates ?? [];
  const existing = all.find((t) => t.name.toLowerCase() === name.trim().toLowerCase());
  const store = (res: { templates: Template<Payload>[] }) => client.setQueryData(["templates", "message"], res);

  const [replacing, setReplacing] = useState<number | null>(null);
  const use = (t: Template<Payload>) => (set({ payload: t.body, target: null, dialog: null }), toast(`Loaded ${t.name}`, "ok"));
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      store(await api.saveTemplate("message", { id: existing?.id, name: name.trim(), body: payload }));
      toast(existing ? "Template replaced" : "Template saved", "ok");
      setName("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title="Templates" open onClose={onClose}>
      <div className="grid gap-4 text-sm">
        <p className="muted">Templates are shared. Every staff member sees, uses and can change the same list.</p>
        {all.length ? (
          <ul className="divide-y divide-line-soft rounded-md border border-line">
            {all.map((t) => (
              <li key={t.id} className="flex items-center gap-2 py-1.5 pl-3 pr-1.5">
                <span className="min-w-0 flex-1">
                  <b className="block truncate font-medium">{t.name}</b>
                  <span className="block truncate text-[13px] text-muted">
                    {when(t.updated_at)} by {t.updated_by.split("@")[0]}
                  </span>
                </span>
                {removing === t.id ? (
                  <>
                    <Button onPress={() => setRemoving(null)}>Keep</Button>
                    <Button variant="danger" onPress={async () => (store(await api.deleteTemplate("message", t.id)), setRemoving(null))}>
                      Delete
                    </Button>
                  </>
                ) : (
                  <>
                    {replacing === t.id ? (
                      <>
                        <Button onPress={() => setReplacing(null)}>Keep draft</Button>
                        <Button variant="primary" onPress={() => use(t)}>Replace draft</Button>
                      </>
                    ) : (
                      <Button onPress={() => (blank ? use(t) : setReplacing(t.id))}>Use</Button>
                    )}
                    {replacing !== t.id && <Button variant="quiet" aria-label={`Delete ${t.name}`} icon={<Trash2 size={18} />} onPress={() => setRemoving(t.id)} />}
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{list.isLoading ? "Loading" : "No templates yet. Save the message you are working on to reuse it later."}</p>
        )}
        <form
          className="grid gap-2 border-t border-line-soft pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && !blank) save();
          }}
        >
          <Labeled label="Save the current message as" hint={blank ? "There is no message to save yet." : existing ? `This replaces the template ${existing.name}.` : undefined}>
            <span className="flex gap-2">
              <input value={name} maxLength={80} placeholder="Name" onChange={(e) => setName(e.target.value)} className={inputClass} />
              <Button type="submit" busy={saving} isDisabled={!name.trim() || blank}>
                {existing ? "Replace" : "Save"}
              </Button>
            </span>
          </Labeled>
          {error && <p className="rounded-md bg-bad/10 px-3 py-2 text-bad">{error}</p>}
        </form>
      </div>
    </Sheet>
  );
}
