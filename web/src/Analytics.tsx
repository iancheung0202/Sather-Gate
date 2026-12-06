import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useState, type ReactNode } from "react";
import { api, type Activity, type Analytics as Data } from "./api";
import { Button, cx, inputClass, Spinner, useToast, when } from "./ui";

const RANGES = [7, 30, 90] as const;
const useData = (days: number) =>
  useQuery({ queryKey: ["analytics", days], queryFn: () => api.analytics(days), refetchInterval: (q) => (q.state.data?.activity_running ? 4000 : 60000) });

export function AnalyticsHead() {
  const { data } = useData(30);
  if (!data) return null;
  const h = data.health;
  const sheetsDown = h.sheets_error != null && h.sheets_error >= (h.sheets_ok_at ?? 0);
  const feedDown = h.feed.ok === false;
  const problems = [!h.connected && "bot", sheetsDown && "Google Sheets", feedDown && "Instagram feed"].filter(Boolean);
  const unknown = [!sheetsDown && h.sheets_ok_at == null && "Google Sheets"].filter(Boolean);
  return (
    <ul className="stats">
      <li>
        <span className={cx("size-2 rounded-full", problems.length ? "bg-bad" : unknown.length ? "bg-muted" : "bg-ok")} />
        {problems.length ? `Problem with ${problems.join(", ")}` : unknown.length ? `No problems seen, ${unknown.join(" and ")} not checked yet` : "All systems working"}
      </li>
    </ul>
  );
}

const OUTCOMES = [
  { kind: "verified", label: "Verified", color: "var(--ok)" },
  { kind: "not_found", label: "Not found", color: "var(--warn)" },
  { kind: "banned", label: "Banned", color: "var(--bad)" },
] as const;

function duration(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

export function Analytics() {
  const [days, setDays] = useState<number>(30);
  const { data, isLoading } = useData(days);
  if (isLoading || !data) return <Spinner label="Loading analytics" />;

  const total = (kind: string) => data.daily.reduce((n, d) => n + (d.kind === kind ? d.count : 0), 0);
  const found = total("lookup_found");
  const missing = total("lookup_missing");

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="group-title m-0">What happened in the last {days} days</h2>
        <div role="group" aria-label="Period" className="seg">
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={days === r} onClick={() => setDays(r)}>
              <span className="normal-case">{r} days</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Verified" value={total("verified")} />
        <Tile label="Not found" value={total("not_found")} />
        <Tile label="Banned" value={total("banned")} />
        <Tile label="Verify button presses" value={total("verify_click")} />
        <Tile
          label="Usernames not in the server"
          value={found + missing ? `${Math.round((missing / (found + missing)) * 100)}%` : "–"}
          note={found + missing ? `${missing} of ${found + missing} lookups` : "No lookups yet"}
        />
        <Tile label="Students messaged" value={total("dm_sent")} note={total("dm_failed") ? `${total("dm_failed")} could not be delivered` : undefined} />
        <Tile label="Welcome messages" value={total("welcome_sent")} />
        <Tile label="Instagram posts" value={total("instagram_post")} />
      </div>

      <section className="sect">
        <h2>Submissions handled per day</h2>
        <Outcomes data={data} />
      </section>

      <div className="grid items-start gap-[18px] lg:grid-cols-2">
        <section className="sect">
          <h2>By staff member</h2>
          <StaffTable data={data} />
        </section>
        <Health data={data} />
      </div>

      <ServerActivity data={data} />
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="grid content-start gap-0.5 rounded-[10px] border border-line bg-surface px-4 py-3">
      <span className="text-[13px] text-muted">{label}</span>
      <b className="text-2xl font-semibold tabular-nums">{typeof value === "number" ? value.toLocaleString() : value}</b>
      {note && <span className="text-[13px] text-muted">{note}</span>}
    </div>
  );
}

function Outcomes({ data }: { data: Data }) {
  const [picked, setPicked] = useState("");
  // Days are counted in Pacific time on the server; list every day so quiet days show as gaps.
  const dates: string[] = [];
  const end = new Date(Date.now() - 8 * 3600e3);
  for (let i = data.days - 1; i >= 0; i--) dates.push(new Date(end.getTime() - i * 86400e3).toISOString().slice(0, 10));
  const at = (date: string, kind: string) => data.daily.find((d) => d.date === date && d.kind === kind)?.count ?? 0;
  const rows = dates.map((date) => ({ date, counts: OUTCOMES.map((o) => at(date, o.kind)) }));
  const max = Math.max(1, ...rows.map((r) => r.counts.reduce((a, b) => a + b, 0)));
  if (rows.every((r) => r.counts.every((c) => !c))) return <p className="muted">Nothing has been marked in this period.</p>;
  const short = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const say = (r: (typeof rows)[number]) => `${short(r.date)}, ${r.counts.some(Boolean) ? r.counts.map((c, i) => c && `${c} ${OUTCOMES[i].label.toLowerCase()}`).filter(Boolean).join(", ") : "nothing marked"}`;
  const day = rows.find((r) => r.date === picked);
  return (
    <>
      <div className="flex h-44 items-end gap-px sm:gap-0.5" role="group" aria-label="Submissions handled per day, by outcome">
        {rows.map((r) => (
          <button key={r.date} type="button" aria-label={say(r)} aria-pressed={picked === r.date} onClick={() => setPicked(picked === r.date ? "" : r.date)} onMouseEnter={() => setPicked(r.date)} onFocus={() => setPicked(r.date)} className={cx("flex h-full min-w-0 flex-1 flex-col justify-end rounded-t-sm hover:bg-sunken", picked === r.date && "bg-sunken")}>
            {OUTCOMES.map((o, i) => r.counts[i] > 0 && <div key={o.kind} style={{ height: `${(r.counts[i] / max) * 100}%`, background: o.color }} className="first:rounded-t-sm" />).reverse()}
          </button>
        ))}
      </div>
      <div className="flex justify-between gap-3 text-[13px] text-muted">
        <span>{short(dates[0])}</span>
        <span aria-live="polite" className="text-center text-text">{day ? say(day) : ""}</span>
        <span>{short(dates[dates.length - 1])}</span>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {OUTCOMES.map((o) => (
          <li key={o.kind} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: o.color }} /> {o.label}
          </li>
        ))}
        <li className="text-muted">Most in one day: {max}</li>
      </ul>
    </>
  );
}

function StaffTable({ data }: { data: Data }) {
  const emails = [...new Set(data.staff.map((s) => s.email))];
  const n = (email: string, kind: string) => data.staff.find((s) => s.email === email && s.kind === kind)?.count ?? 0;
  const rows = emails.map((email) => ({ email, v: n(email, "verified"), nf: n(email, "not_found"), b: n(email, "banned"), dm: n(email, "dm_sent") })).sort((a, b) => b.v + b.nf + b.b - (a.v + a.nf + a.b));
  if (!rows.length) return <p className="muted">No staff activity in this period.</p>;
  return (
    <>
      <ul className="grid divide-y divide-line-soft text-sm sm:hidden">
        {rows.map((r) => (
          <li key={r.email} className="grid gap-0.5 py-2 first:pt-0 last:pb-0">
            <b className="truncate font-medium">{r.email.split("@")[0]}</b>
            <span className="muted tabular-nums">
              {r.v} verified, {r.nf} not found, {r.b} banned, {r.dm} messaged
            </span>
          </li>
        ))}
      </ul>
      <table className="w-full text-left text-sm tabular-nums max-sm:hidden">
        <thead className="text-[13px] text-muted">
          <tr>
            <th className="py-1.5 pr-3 font-medium">Staff</th>
            <th className="px-2 py-1.5 text-right font-medium">Verified</th>
            <th className="px-2 py-1.5 text-right font-medium">Not found</th>
            <th className="px-2 py-1.5 text-right font-medium">Banned</th>
            <th className="py-1.5 pl-2 text-right font-medium">Messaged</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.email} className="border-t border-line-soft">
              <td className="max-w-40 truncate py-1.5 pr-3" title={r.email}>{r.email.split("@")[0]}</td>
              <td className="px-2 py-1.5 text-right">{r.v}</td>
              <td className="px-2 py-1.5 text-right">{r.nf}</td>
              <td className="px-2 py-1.5 text-right">{r.b}</td>
              <td className="py-1.5 pl-2 text-right">{r.dm}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Health({ data }: { data: Data }) {
  const h = data.health;
  const sheetsDown = h.sheets_error != null && h.sheets_error >= (h.sheets_ok_at ?? 0);
  const rows: { name: string; ok: boolean | null; text: string }[] = [
    { name: "Discord bot", ok: h.connected, text: h.connected ? `Connected${h.latency_ms != null ? `, ${h.latency_ms} ms` : ""}` : "Not connected" },
    {
      name: "Google Sheets",
      ok: sheetsDown ? false : h.sheets_ok_at ? true : null,
      text: sheetsDown ? `Failed ${when(h.sheets_error!)}` : h.sheets_ok_at ? `Last read ${when(h.sheets_ok_at)}` : "Not read since the last restart",
    },
    { name: "Instagram feed", ok: h.feed.ok, text: h.feed.checked_at ? `${h.feed.ok ? "Checked" : "Failed"} ${when(h.feed.checked_at)}${h.feed.ok ? "" : `: ${h.feed.message}`}` : "Not checked since the last restart" },
  ];
  return (
    <section className="sect">
      <h2>System health</h2>
      <ul className="grid gap-2">
        {rows.map((r) => (
          <li key={r.name} className="flex items-baseline gap-2">
            <span className={cx("size-2 shrink-0 translate-y-[-1px] rounded-full", r.ok == null ? "bg-muted" : r.ok ? "bg-ok" : "bg-bad")} />
            <span className="w-32 shrink-0 font-medium">{r.name}</span>
            <span className={cx("min-w-0", r.ok === false ? "text-bad" : "text-muted")}>{r.text}</span>
          </li>
        ))}
      </ul>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-line-soft pt-3 text-[13px]">
        <dt className="text-muted">Running for</dt>
        <dd>{duration(h.uptime)}</dd>
        {h.memory_mb != null && (
          <>
            <dt className="text-muted">Memory in use</dt>
            <dd>{h.memory_mb} MB</dd>
          </>
        )}
        {h.commit && (
          <>
            <dt className="text-muted">Version</dt>
            <dd className="font-mono">{h.commit}</dd>
          </>
        )}
        <dt className="text-muted">Events kept</dt>
        <dd>{h.events.toLocaleString()}, deleted after 400 days</dd>
      </dl>
    </section>
  );
}

function Bars({ items, label }: { items: { name: string; value: number }[]; label: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="flex h-28 items-end gap-0.5" role="img" aria-label={label}>
      {items.map((i) => (
        <div key={i.name} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1 text-center" title={`${i.name}: ${i.value.toLocaleString()}`}>
          <div className="rounded-t-sm bg-accent" style={{ height: `${(i.value / max) * 100}%`, minHeight: i.value ? 2 : 0 }} />
        </div>
      ))}
    </div>
  );
}

function ServerActivity({ data }: { data: Data }) {
  const client = useQueryClient();
  const toast = useToast();
  const [days, setDays] = useState("30");
  const [starting, setStarting] = useState(false);
  const n = Number(days);
  const run = async () => {
    setStarting(true);
    try {
      await api.runActivity(n);
      await client.invalidateQueries({ queryKey: ["analytics"] });
    } catch (err) {
      toast((err as Error).message, "bad");
    } finally {
      setStarting(false);
    }
  };
  const a: Activity | undefined = data.activity?.stats;
  const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
  return (
    <section className="sect">
      <h2>Server activity</h2>
      <p className="muted">Counts the messages in every channel the bot can read, the same numbers as the /activity command. A scan reads the whole period from Discord, so it can take several minutes.</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          Last
          <input type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} className={cx(inputClass, "w-20")} aria-label="Days to scan" />
          days
        </label>
        <Button icon={<Play size={16} />} busy={starting || data.activity_running} isDisabled={!Number.isInteger(n) || n < 1 || n > 365 || !data.health.connected} onPress={run}>
          {data.activity_running ? "Scanning" : "Scan"}
        </Button>
        {data.activity && !data.activity_running && <span className="muted text-[13px]">Last scan {when(data.activity.at)} by {data.activity.by.split("@")[0]}</span>}
      </div>
      {a && (
        <div className="grid gap-5 border-t border-line-soft pt-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Fact label={`Messages in ${a.timeframe_days} days`} value={a.total_messages.toLocaleString()} />
            <Fact label="Members who wrote" value={a.unique_active_members.toLocaleString()} />
            <Fact label="Messages per day" value={Math.round(a.daily_trend.avg_messages_per_day).toLocaleString()} />
            <Fact label="Busiest" value={a.day_of_week.peak_day && a.hour_of_day.peak_hour != null ? `${a.day_of_week.peak_day}s, ${hour(a.hour_of_day.peak_hour)}` : "–"} />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="grid gap-1.5">
              <b className="text-[13px] font-medium">By hour of day ({a.timezone.split("/")[1]?.replace("_", " ")} time)</b>
              <Bars label="Messages by hour of day" items={a.hour_of_day.counts_by_hour.map((value, h) => ({ name: hour(h), value }))} />
              <div className="flex justify-between text-[13px] text-muted">
                <span>12 am</span>
                <span>12 pm</span>
                <span>11 pm</span>
              </div>
            </div>
            <div className="grid gap-1.5">
              <b className="text-[13px] font-medium">By day of week</b>
              <Bars label="Messages by day of week" items={Object.entries(a.day_of_week.counts).map(([name, value]) => ({ name, value }))} />
              <div className="flex text-center text-[13px] text-muted">
                {Object.keys(a.day_of_week.counts).map((d) => (
                  <span key={d} className="flex-1">{d.slice(0, 3)}</span>
                ))}
              </div>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <Ranked title="Busiest channels" items={Object.entries(a.channel_breakdown).slice(0, 8).map(([name, value]) => ({ name: `#${name}`, value }))} />
            <Ranked title="Most active members" items={a.top_active_members.slice(0, 8).map((m) => ({ name: m.name, value: m.message_count }))} />
          </div>
        </div>
      )}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-[13px] text-muted">{label}</span>
      <b className="text-lg font-semibold tabular-nums">{value}</b>
    </div>
  );
}

function Ranked({ title, items }: { title: string; items: { name: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="grid content-start gap-1.5">
      <b className="text-[13px] font-medium">{title}</b>
      <ul className="grid gap-1 text-sm">
        {items.map((i) => (
          <li key={i.name} className="relative flex justify-between gap-3 px-2 py-1">
            <span className="absolute inset-y-0 left-0 rounded-sm bg-accent/12" style={{ width: `${(i.value / max) * 100}%` }} />
            <span className="relative min-w-0 truncate">{i.name}</span>
            <span className="relative tabular-nums text-muted">{i.value.toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
