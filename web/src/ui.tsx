import { Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CircleAlert, CircleCheck, Info, Loader2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  Button as AriaButton,
  Dialog,
  Heading,
  Modal,
  ModalOverlay,
  Tooltip as AriaTooltip,
  TooltipTrigger,
  type ButtonProps as AriaButtonProps,
} from "react-aria-components";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

type Variant = "primary" | "quiet" | "outline" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent-hover",
  outline: "border border-line bg-surface text-text hover:bg-sunken",
  quiet: "text-text hover:bg-sunken",
  danger: "border border-line bg-surface text-bad hover:bg-sunken",
};

export function Button({
  variant = "outline",
  busy,
  icon,
  className,
  children,
  ...props
}: Omit<AriaButtonProps, "children" | "className"> & { variant?: Variant; busy?: boolean; icon?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <AriaButton
      {...props}
      isDisabled={props.isDisabled || busy}
      className={cx(
        "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md px-3 text-sm font-medium transition-colors [&>svg]:shrink-0",
        "disabled:cursor-default disabled:opacity-45",
        variants[variant],
        !children && "w-9 px-0",
        className,
      )}
    >
      {busy ? <Loader2 size={18} className="animate-[spin_0.8s_linear_infinite]" /> : icon}
      {children}
    </AriaButton>
  );
}

export function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TooltipTrigger delay={400} closeDelay={0}>
      {children}
      <AriaTooltip offset={6} className="rounded-md bg-text px-2 py-1 text-xs text-bg shadow-pop">
        {label}
      </AriaTooltip>
    </TooltipTrigger>
  );
}

export function Sheet({
  title,
  open,
  onClose,
  wide,
  sticky,
  children,
}: { title: string; open: boolean; onClose: () => void; wide?: boolean; /** Holds unsaved writing: only its own buttons close it. */ sticky?: boolean; children: ReactNode }) {
  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={(o) => !o && onClose()}
      isDismissable={!sticky}
      isKeyboardDismissDisabled={sticky}
      className="fixed inset-0 z-40 flex items-end justify-center bg-scrim p-0 animate-[fade_160ms_ease-out] sm:items-center sm:p-6"
    >
      <Modal
        className={cx(
          "max-h-[92dvh] w-full overflow-auto rounded-t-xl border border-line bg-surface shadow-pop animate-[pop_200ms_cubic-bezier(0.23,1,0.32,1)] sm:rounded-xl",
          wide ? "sm:max-w-2xl" : "sm:max-w-md",
        )}
      >
        <Dialog className="outline-none">
          <div className="flex items-center justify-between border-b border-line-soft px-5 py-3">
            <Heading slot="title" className="text-base font-semibold">
              {title}
            </Heading>
            <Button variant="quiet" aria-label="Close" icon={<X size={20} />} onPress={onClose} />
          </div>
          <div className="p-5">{children}</div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

export function Card({ title, aside, children, className }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("flex min-h-0 flex-col rounded-xl border border-line bg-surface", className)}>
      {title && (
        <header className="flex min-h-12 items-center justify-between gap-3 border-b border-line-soft px-4 py-2">
          <h2 className="text-sm font-semibold">{title}</h2>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

/** A settings section with its own Save button: nothing is stored until it is pressed. */
export function SaveSection({
  title,
  hint,
  dirty,
  valid = true,
  why,
  onSave,
  children,
}: { title: string; hint?: ReactNode; dirty: boolean; valid?: boolean; /** What to fix before Save works. */ why?: string; onSave: () => Promise<unknown>; children: ReactNode }) {
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await onSave();
      setDone(true);
    } catch (err) {
      setDone(false);
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="sect" onChange={() => error && setError("")}>
      <h2>{title}</h2>
      {hint && <p className="muted">{hint}</p>}
      {children}
      {error && <p className="rounded-md bg-bad/10 px-3 py-2 text-bad">{error}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Button variant="primary" icon={<Check size={18} />} busy={saving} isDisabled={!dirty || !valid} onPress={save}>
          Save
        </Button>
        {dirty && !valid && why ? <span className="text-warn">{why}</span> : done && !dirty && !error && <span className="muted">Saved</span>}
      </div>
    </section>
  );
}

export function Labeled({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="grid grid-cols-1 gap-1.5 font-medium">
      {label}
      {children}
      {hint && <small className="muted font-normal">{hint}</small>}
    </label>
  );
}

export const areaClass =
  "w-full min-w-0 resize-y rounded-md border border-line bg-surface px-3 py-2 text-sm leading-relaxed text-text outline-none placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/25";

export const when = (ts: number) => new Date(ts * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export const selectClass = "h-9 cursor-pointer rounded-md border border-line bg-surface px-2 text-sm text-text outline-none focus:border-accent focus:ring-2 focus:ring-accent/25";
export const inputClass =
  "h-9 w-full min-w-0 rounded-md border border-line bg-surface px-3 text-sm text-text outline-none placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/25";

export function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
      <Loader2 size={20} className="animate-[spin_0.8s_linear_infinite]" />
      {label}
    </div>
  );
}

type ToastKind = "ok" | "bad" | "info";
type ToastItem = { id: number; text: string; kind: ToastKind };
const ToastContext = createContext<(text: string, kind?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, kind: ToastKind = "info") => {
    const id = Date.now() + Math.random();
    // One at a time: a newer message replaces the older one, so they never pile up over a dialog.
    setItems([{ id, text, kind }]);
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), 3200);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-4 sm:top-auto sm:bottom-4">
        {items.map((t) => (
          <div
            key={t.id}
            className="flex max-w-md items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-pop animate-[pop_200ms_cubic-bezier(0.23,1,0.32,1)]"
          >
            {t.kind === "ok" ? <CircleCheck size={18} className="shrink-0 text-ok" aria-hidden /> : t.kind === "bad" ? <CircleAlert size={18} className="shrink-0 text-bad" aria-hidden /> : <Info size={18} className="shrink-0 text-accent" aria-hidden />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const lower = text.toLowerCase();
  const q = query.toLowerCase();
  const out: ReactNode[] = [];
  let at = 0;
  for (let i = lower.indexOf(q); i !== -1; i = lower.indexOf(q, at)) {
    out.push(text.slice(at, i), <mark key={i}>{text.slice(i, i + q.length)}</mark>);
    at = i + q.length;
  }
  out.push(text.slice(at));
  return <>{out}</>;
}

/** A staff member's Google account picture, or their initial until they have logged in once. */
export function Avatar({ email, picture, small }: { email: string; picture?: string; small?: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={cx("avatar", small && "avatar-sm")} aria-hidden>
      {picture && !broken ? <img src={picture} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : email[0]}
    </span>
  );
}

/** A number box that jumps to that position when you press Enter or leave it. */
export function IndexInput({ value, max, onChange, label = "Entry number" }: { value: number; max: number; onChange: (n: number) => void; label?: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = parseInt(text, 10);
    if (n >= 1 && n <= max) onChange(n);
    else setText(String(value));
  };
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className="h-9 w-14 rounded-md border border-line bg-surface px-2 text-center text-sm tabular-nums text-text outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
    />
  );
}

/** First, previous, a page box, next and last, under a long list. */
export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 p-3">
      <div className="flex gap-1">
        <Tip label="First page">
          <Button aria-label="First page" icon={<ChevronsLeft size={20} />} isDisabled={page <= 1} onPress={() => onChange(1)} />
        </Tip>
        <Tip label="Previous page">
          <Button aria-label="Previous page" icon={<ChevronLeft size={20} />} isDisabled={page <= 1} onPress={() => onChange(page - 1)} />
        </Tip>
      </div>
      <div className="flex items-center gap-2 text-sm text-muted">
        <span className="max-sm:hidden">Page</span>
        <IndexInput label="Page number" value={Math.min(page, pages)} max={pages} onChange={onChange} />
        <span className="whitespace-nowrap tabular-nums">of {pages}</span>
      </div>
      <div className="flex gap-1">
        <Tip label="Next page">
          <Button aria-label="Next page" icon={<ChevronRight size={20} />} isDisabled={page >= pages} onPress={() => onChange(page + 1)} />
        </Tip>
        <Tip label="Last page">
          <Button aria-label="Last page" icon={<ChevronsRight size={20} />} isDisabled={page >= pages} onPress={() => onChange(pages)} />
        </Tip>
      </div>
    </div>
  );
}
