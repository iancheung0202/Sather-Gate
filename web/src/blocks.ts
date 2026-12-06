import type { Block, Payload } from "./api";

/** Discord's Components V2 message format: the editor's model is the payload itself, so nothing is lost between blocks and JSON. */
export const V2 = 1 << 15;
export const VERIFY_ID = "sg:verify";
export const T = { row: 1, button: 2, section: 9, text: 10, thumbnail: 11, gallery: 12, separator: 14, container: 17 } as const;

export const KINDS: { type: number; label: string; hint: string }[] = [
  { type: T.text, label: "Text", hint: "Paragraphs, headings and lists" },
  { type: T.gallery, label: "Images", hint: "One image or a small gallery" },
  { type: T.section, label: "Text with side image", hint: "Text with a small image or a button on the right" },
  { type: T.row, label: "Buttons", hint: "Up to five link or Verify buttons" },
  { type: T.separator, label: "Divider", hint: "A line or extra space" },
  { type: T.container, label: "Box", hint: "A bordered box with a colour stripe that holds other blocks" },
];
export const label = (type: number) => KINDS.find((k) => k.type === type)?.label ?? `Component ${type}`;

export type Btn = { type: 2; style: number; label?: string; emoji?: { id?: string; name?: string; animated?: boolean }; url?: string; custom_id?: string };
export const linkButton = (): Btn => ({ type: 2, style: 5, label: "Open link", url: "https://" });
export const verifyButton = (): Btn => ({ type: 2, style: 3, label: "Verify", custom_id: VERIFY_ID });

export function make(type: number): Block {
  switch (type) {
    case T.text:
      return { type, content: "" };
    case T.gallery:
      return { type, items: [{ media: { url: "" } }] };
    case T.section:
      return { type, components: [{ type: T.text, content: "" }], accessory: { type: T.thumbnail, media: { url: "" } } };
    case T.row:
      return { type, components: [linkButton()] };
    case T.separator:
      return { type, divider: true, spacing: 1 };
    default:
      return { type: T.container, accent_color: 0xfdb515, components: [{ type: T.text, content: "" }] };
  }
}

export const emojiText = (e?: Btn["emoji"]) => (!e ? "" : e.id ? `<${e.animated ? "a" : ""}:${e.name}:${e.id}>` : (e.name ?? ""));
export function emojiFrom(text: string): Btn["emoji"] | undefined {
  const t = text.trim();
  const m = /^<(a?):(\w+):(\d+)>$/.exec(t);
  return m ? { id: m[3], name: m[2], ...(m[1] ? { animated: true } : {}) } : t ? { name: t } : undefined;
}

export const isV2 = (p: Payload) => ((p.flags ?? 0) & V2) !== 0;
export const empty = (): Payload => ({ flags: V2, components: [] });

export const starter = (): Payload => ({
  flags: V2,
  components: [
    {
      type: T.container,
      accent_color: 0xfdb515,
      components: [
        { type: T.text, content: "# Verify to get access\nTo see the rest of the server, confirm that you are a UC Berkeley student." },
        { type: T.separator, divider: true, spacing: 1 },
        { type: T.text, content: "1. Press **Verify** below\n2. Fill in the form with your berkeley.edu account\n3. Staff check it, usually within a day" },
        { type: T.row, components: [verifyButton()] },
      ],
    },
  ],
});

/** An older message (text and embeds) as blocks that look the same. */
export function convert(p: Payload): Payload {
  const out: Block[] = [];
  if (p.content) out.push({ type: T.text, content: p.content });
  for (const e of (p.embeds ?? []) as Record<string, any>[]) {
    const inner: Block[] = [];
    const head = [e.author?.name && `-# ${e.author.name}`, e.title && `### ${e.url ? `[${e.title}](${e.url})` : e.title}`, e.description].filter(Boolean).join("\n");
    if (head) inner.push(e.thumbnail?.url ? { type: T.section, components: [{ type: T.text, content: head }], accessory: { type: T.thumbnail, media: { url: e.thumbnail.url } } } : { type: T.text, content: head });
    for (const f of e.fields ?? []) inner.push({ type: T.text, content: `**${f.name}**\n${f.value}` });
    if (e.image?.url) inner.push({ type: T.gallery, items: [{ media: { url: e.image.url } }] });
    if (e.footer?.text) inner.push({ type: T.text, content: `-# ${e.footer.text}` });
    if (inner.length) out.push({ type: T.container, ...(typeof e.color === "number" ? { accent_color: e.color } : {}), components: inner });
  }
  out.push(...(p.components ?? []));
  return { flags: V2, components: out };
}

/** What Discord would refuse, in words, before it is sent. */
export function problems(p: Payload): string[] {
  const out: string[] = [];
  if (!isV2(p)) return out;
  let count = 0;
  let chars = 0;
  const walk = (list: Block[], inBox: boolean) => {
    for (const b of list) {
      count++;
      const kids = (Array.isArray(b.components) ? b.components : []) as Block[];
      if (b.type === T.text) {
        const text = String(b.content ?? "");
        chars += text.length;
        if (!text.trim()) out.push("A text block is empty.");
      } else if (b.type === T.gallery) {
        const items = (b.items ?? []) as { media?: { url?: string } }[];
        if (!items.length || items.some((i) => !/^https:\/\/\S+$/.test(i.media?.url ?? ""))) out.push("Every image needs an https link.");
      } else if (b.type === T.row) {
        if (!kids.length) out.push("A buttons block has no buttons.");
        for (const k of kids as unknown as Btn[]) {
          if (k.type !== T.button) continue;
          if (!k.label?.trim() && !k.emoji) out.push("A button needs a label or an emoji.");
          if (k.style === 5 && !/^https:\/\/\S+$/.test(k.url ?? "")) out.push(`The button ${k.label || ""} needs an https link.`.replace("  ", " "));
        }
        count += kids.length;
      } else if (b.type === T.section) {
        const acc = b.accessory as Block | undefined;
        if (acc?.type === T.thumbnail && !/^https:\/\/\S+$/.test((acc.media as { url?: string })?.url ?? "")) out.push("The side image needs an https link.");
        count++;
        walk(kids, inBox);
      } else if (b.type === T.container) {
        if (inBox) out.push("A box cannot be inside another box.");
        if (!kids.length) out.push("A box is empty.");
        walk(kids, true);
      }
    }
  };
  walk(p.components ?? [], false);
  if (!count) out.push("The message is empty.");
  if (count > 40) out.push(`Discord allows 40 components in a message; this one has ${count}.`);
  if (chars > 4000) out.push(`Discord allows 4,000 characters of text in a message; this one has ${chars.toLocaleString()}.`);
  return [...new Set(out)];
}
