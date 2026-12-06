import { ExternalLink } from "lucide-react";
import type { Block, Brand, Payload } from "./api";
import { T, type Btn } from "./blocks";
import { Markdown, type Names } from "./md";

const hex = (n: unknown) => (typeof n === "number" ? `#${n.toString(16).padStart(6, "0")}` : undefined);

function Picture({ url, className, alt }: { url?: string; className: string; alt?: string }) {
  return url && /^https:\/\//.test(url) ? <img src={url} alt={alt ?? ""} referrerPolicy="no-referrer" className={className} /> : <div className={`dc-missing ${className}`}>No image yet</div>;
}

function ButtonView({ b }: { b: Btn }) {
  const e = b.emoji;
  return (
    <span className="dc-btn" data-style={b.style}>
      {e?.id ? <img className="dc-emoji" alt="" src={`https://cdn.discordapp.com/emojis/${e.id}.webp?size=48`} referrerPolicy="no-referrer" /> : e?.name}
      {b.label}
      {b.style === 5 && <ExternalLink size={14} />}
    </span>
  );
}

function BlockView({ b, names }: { b: Block; names: Names }) {
  const kids = (Array.isArray(b.components) ? b.components : []) as Block[];
  switch (b.type) {
    case T.text:
      return <Markdown text={String(b.content ?? "")} names={names} />;
    case T.separator:
      return <div className={b.divider === false ? "" : "dc-sep"} style={{ marginBlock: b.spacing === 2 ? 12 : 2 }} />;
    case T.gallery: {
      const items = (b.items ?? []) as { media?: { url?: string }; description?: string }[];
      return (
        <div className="dc-gallery" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, items.length === 4 ? 2 : 3) || 1}, 1fr)` }}>
          {items.map((i, k) => (
            <Picture key={k} url={i.media?.url} alt={i.description} className="" />
          ))}
        </div>
      );
    }
    case T.row:
      return (
        <div className="dc-row">
          {(kids as unknown as Btn[]).map((k, i) => (k.type === T.button ? <ButtonView key={i} b={k} /> : <span key={i} className="dc-missing px-3">Menu</span>))}
        </div>
      );
    case T.section: {
      const acc = b.accessory as Block | undefined;
      return (
        <div className="dc-section">
          <div className="dc-stack flex-1">
            {kids.map((k, i) => (
              <BlockView key={i} b={k} names={names} />
            ))}
          </div>
          {acc?.type === T.thumbnail ? <Picture url={(acc.media as { url?: string })?.url} className="dc-thumb" /> : acc?.type === T.button ? <ButtonView b={acc as unknown as Btn} /> : null}
        </div>
      );
    }
    case T.container: {
      const accent = hex(b.accent_color);
      return (
        <div className="dc-box" data-accent={accent ? "" : undefined} style={accent ? ({ "--dc-accent": accent } as React.CSSProperties) : undefined}>
          {kids.map((k, i) => (
            <BlockView key={i} b={k} names={names} />
          ))}
        </div>
      );
    }
    default:
      return <div className="dc-missing">This part has no preview. It is sent as written in JSON.</div>;
  }
}

function Embed({ e, names }: { e: Record<string, any>; names: Names }) {
  const accent = hex(e.color);
  return (
    <div className="dc-box" data-accent={accent ? "" : undefined} style={accent ? ({ "--dc-accent": accent } as React.CSSProperties) : undefined}>
      {e.title && <Markdown text={`### ${e.title}`} names={names} />}
      {e.description && <Markdown text={e.description} names={names} />}
      {e.image?.url && <Picture url={e.image.url} className="rounded-lg" />}
      {e.footer?.text && <Markdown text={`-# ${e.footer.text}`} names={names} />}
    </div>
  );
}

export function MessagePreview({ payload, brand, names }: { payload: Payload; brand: Brand; names: Names }) {
  const blocks = payload.components ?? [];
  const nothing = !payload.content && !payload.embeds?.length && !blocks.length;
  return (
    <div className="dc" aria-label="Preview">
      <div className="dc-author">
        {brand.icon ? <img src={brand.icon} alt="" referrerPolicy="no-referrer" /> : <span className="brand-dot" />}
        <b>{brand.name}</b>
        <i>APP</i>
      </div>
      <div className="dc-stack">
        {nothing && <p style={{ color: "var(--dc-dim)" }}>Blocks you add appear here as Discord will show them.</p>}
        {payload.content && <Markdown text={payload.content} names={names} />}
        {(payload.embeds as Record<string, any>[] | undefined)?.map((e, i) => <Embed key={i} e={e} names={names} />)}
        {blocks.map((b, i) => (
          <BlockView key={i} b={b} names={names} />
        ))}
      </div>
    </div>
  );
}
