import type { ReactNode } from "react";

/** Discord's message formatting, close enough to judge a message before posting it. */

const INLINE: [RegExp, (m: RegExpExecArray, names: Names, key: number) => ReactNode][] = [
  [/`([^`\n]+)`/, (m, _, k) => <code key={k}>{m[1]}</code>],
  [/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/, (m, n, k) => <a key={k} href={m[2]} target="_blank" rel="noreferrer">{inline(m[1], n)}</a>],
  [/<(a?):(\w+):(\d+)>/, (m, _, k) => <img key={k} className="dc-emoji" alt={`:${m[2]}:`} title={`:${m[2]}:`} src={`https://cdn.discordapp.com/emojis/${m[3]}.${m[1] ? "gif" : "webp"}?size=48`} referrerPolicy="no-referrer" />],
  [/<#(\d+)>/, (m, n, k) => <span key={k} className="dc-mention">#{n.channels[m[1]] ?? "channel"}</span>],
  [/<@&(\d+)>/, (m, n, k) => <span key={k} className="dc-mention">@{n.roles[m[1]] ?? "role"}</span>],
  [/<@!?(\d+)>/, (_, __, k) => <span key={k} className="dc-mention">@member</span>],
  [/\{mention\}/, (_, __, k) => <span key={k} className="dc-mention">@member</span>],
  [/\*\*([^\n]+?)\*\*/, (m, n, k) => <strong key={k}>{inline(m[1], n)}</strong>],
  [/__([^\n]+?)__/, (m, n, k) => <u key={k}>{inline(m[1], n)}</u>],
  [/~~([^\n]+?)~~/, (m, n, k) => <s key={k}>{inline(m[1], n)}</s>],
  [/\|\|([^\n]+?)\|\|/, (m, n, k) => <span key={k} className="dc-spoiler">{inline(m[1], n)}</span>],
  [/\*([^*\n]+?)\*/, (m, n, k) => <em key={k}>{inline(m[1], n)}</em>],
  [/(?<![\w])_([^_\n]+?)_(?![\w])/, (m, n, k) => <em key={k}>{inline(m[1], n)}</em>],
  [/https?:\/\/[^\s<>)]+/, (m, _, k) => <a key={k} href={m[0]} target="_blank" rel="noreferrer">{m[0]}</a>],
];

export type Names = { channels: Record<string, string>; roles: Record<string, string> };

function inline(text: string, names: Names): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let key = 0;
  while (rest) {
    let first: { at: number; m: RegExpExecArray; render: (typeof INLINE)[number][1] } | null = null;
    for (const [re, render] of INLINE) {
      const m = re.exec(rest);
      if (m && (!first || m.index < first.at)) first = { at: m.index, m, render };
    }
    if (!first) break;
    if (first.at) out.push(rest.slice(0, first.at));
    out.push(first.render(first.m, names, key++));
    rest = rest.slice(first.at + first.m[0].length);
  }
  if (rest) out.push(rest);
  return out;
}

export function Markdown({ text, names }: { text: string; names: Names }) {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m: RegExpExecArray | null;
    if (line.startsWith("```")) {
      const end = lines.indexOf("```", i + 1);
      const stop = end === -1 ? lines.length : end;
      out.push(<pre key={i}>{lines.slice(i + 1, stop).join("\n")}</pre>);
      i = stop;
    } else if ((m = /^(#{1,3}) (.+)/.exec(line))) {
      const H = (["h1", "h2", "h3"] as const)[m[1].length - 1];
      out.push(<H key={i}>{inline(m[2], names)}</H>);
    } else if ((m = /^-# (.+)/.exec(line))) {
      out.push(<small key={i}>{inline(m[1], names)}</small>);
    } else if ((m = /^> ?(.*)/.exec(line))) {
      out.push(<blockquote key={i}>{inline(m[1], names)}</blockquote>);
    } else if ((m = /^(\s*)([-*]|\d+\.) (.+)/.exec(line))) {
      out.push(
        <div key={i} className="dc-li" style={{ marginLeft: m[1].length * 8 }}>
          <span>{/\d/.test(m[2]) ? m[2] : "•"}</span>
          <span>{inline(m[3], names)}</span>
        </div>,
      );
    } else if (!line.trim()) {
      out.push(<div key={i} className="h-[0.6em]" />);
    } else {
      out.push(<div key={i}>{inline(line, names)}</div>);
    }
  }
  return <div className="dc-md">{out}</div>;
}
