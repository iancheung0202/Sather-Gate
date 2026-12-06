import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Clock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, type BotStatus, type Channel, type LinkButton, type Voice, type Welcome } from "./api";
import { areaClass, Button, cx, inputClass, Labeled, SaveSection, when } from "./ui";

/** How the bot shows up in Discord's member list. */
const presence = (s: BotStatus) =>
  !s.connected
    ? { label: "Offline", dot: "bg-muted" }
    : s.presence === "idle"
      ? { label: "Idle", dot: "bg-warn" }
      : s.presence === "dnd"
        ? { label: "Do not disturb", dot: "bg-bad" }
        : s.presence === "offline" || s.presence === "invisible"
          ? { label: "Appears offline", dot: "bg-muted" }
          : { label: "Online", dot: "bg-ok" };

const useStatus = () => useQuery({ queryKey: ["bot-status"], queryFn: api.botStatus, refetchInterval: 30000 });

export function BotHead() {
  const { data } = useStatus();
  if (!data) return null;
  return (
    <ul className="stats">
      <li>
        <span className={cx("size-2 rounded-full", data.connected ? "bg-ok" : "bg-bad")} />
        {data.connected ? "Connected" : "Not connected"}
      </li>
      {data.connected && data.latency_ms != null && (
        <li>
          <b>{data.latency_ms}</b> ms
        </li>
      )}
      {data.connected && (
        <li>
          <b>{data.members?.toLocaleString()}</b> members
        </li>
      )}
    </ul>
  );
}

export function ChannelSelect({ channels, value, onChange, label }: { channels: Channel[]; value: string; onChange: (id: string) => void; label: string }) {
  const groups = [...new Set(channels.map((c) => c.category))];
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
      <option value="">Choose a channel</option>
      {value && !channels.some((c) => c.id === value) && <option value={value}>Channel {value}</option>}
      {groups.map((g) => (
        <optgroup key={g} label={g || "No category"}>
          {channels.filter((c) => c.category === g).map((c) => (
            <option key={c.id} value={c.id}>
              #{c.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export function Bot() {
  const status = useStatus();
  const site = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const channels = useQuery({ queryKey: ["channels"], queryFn: api.channels });
  const s = status.data;
  return (
    <div className="panel">
      <section className="sect">
        <h2>Status</h2>
        {!s ? (
          <p className="muted">Loading</p>
        ) : !s.connected ? (
          <p className="rounded-md bg-bad/10 px-3 py-2 text-bad">The bot is not connected to Discord. Role assignment, messages and the Verify button do not work until it reconnects. It retries by itself.</p>
        ) : (
          <div className="flex items-center gap-3">
            <span className="relative shrink-0">
              {s.avatar ? <img src={s.avatar} alt="" referrerPolicy="no-referrer" className="size-11 rounded-full" /> : <span className="block size-11 rounded-full bg-sunken" />}
              <span className={cx("absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-2 border-surface", presence(s).dot)} />
            </span>
            <div className="min-w-0">
              <b className="block truncate font-semibold">{s.name}</b>
              <ul className="muted mt-0.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                <li>{presence(s).label}</li>
                {!!s.online_since && (
                  <li className="flex items-center gap-1.5">
                    <Clock size={16} aria-hidden /> Since {when(s.online_since)}
                  </li>
                )}
                {s.latency_ms != null && (
                  <li className="flex items-center gap-1.5">
                    <Activity size={16} aria-hidden /> Ping {s.latency_ms} ms
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}
      </section>
      {site.data && (
        <>
          <WelcomeDm saved={site.data.welcome} />
          <WelcomePost saved={site.data.welcome} channels={channels.data?.channels ?? []} />
          <VoiceRules saved={site.data.voice} channel={s?.voice_channel} />
        </>
      )}
    </div>
  );
}

const Placeholders = () => (
  <>
    <code>{"{mention}"}</code> becomes the student and <code>{"{role}"}</code> their class role.
  </>
);

function WelcomeDm({ saved }: { saved: Welcome }) {
  const client = useQueryClient();
  const [v, setV] = useState(saved);
  const set = (change: Partial<Welcome>) => setV({ ...v, ...change });
  const button = (i: number, change: Partial<LinkButton>) => set({ dm_buttons: v.dm_buttons.map((b, j) => (j === i ? { ...b, ...change } : b)) });
  const pick = (w: Welcome) => [w.dm_title, w.dm_body, w.dm_footer, w.dm_buttons];
  return (
    <SaveSection
      title="Welcome message"
      hint={<>Sent privately to a student the moment staff verify them. <Placeholders /></>}
      dirty={JSON.stringify(pick(v)) !== JSON.stringify(pick(saved))}
      valid={!!v.dm_body.trim() && v.dm_buttons.every((b) => b.label.trim() && b.url.trim())}
      why={!v.dm_body.trim() ? "Write a message first" : "Each button needs a label and a link"}
      onSave={async () => {
        const res = await api.saveSettings("welcome", { ...saved, ...v, channel_id: saved.channel_id, channel_text: saved.channel_text });
        client.setQueryData(["settings"], res);
        setV(res.welcome);
      }}
    >
      <Labeled label="Title">
        <input value={v.dm_title} maxLength={256} onChange={(e) => set({ dm_title: e.target.value })} className={inputClass} />
      </Labeled>
      <Labeled label="Message" hint="Discord formatting works here, such as **bold**, ### headings and [links](address).">
        <textarea rows={9} maxLength={4000} value={v.dm_body} onChange={(e) => set({ dm_body: e.target.value })} className={areaClass} />
      </Labeled>
      <Labeled label="Small print under the message">
        <input value={v.dm_footer} maxLength={2000} onChange={(e) => set({ dm_footer: e.target.value })} className={inputClass} />
      </Labeled>
      <div className="grid gap-2">
        <span className="font-medium">Link buttons</span>
        {v.dm_buttons.map((b, i) => (
          <div key={i} className="grid max-sm:pb-1.5 grid-cols-[3.5rem_minmax(0,1fr)_auto] gap-2 sm:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1.4fr)_auto]">
            <input aria-label="Emoji" placeholder="Emoji" value={b.emoji} maxLength={80} onChange={(e) => button(i, { emoji: e.target.value })} className={cx(inputClass, "px-2 text-center")} />
            <input aria-label="Label" placeholder="Label" value={b.label} maxLength={80} onChange={(e) => button(i, { label: e.target.value })} className={inputClass} />
            <input aria-label="Link" placeholder="Link" inputMode="url" value={b.url} maxLength={500} onChange={(e) => button(i, { url: e.target.value })} className={cx(inputClass, "max-sm:col-span-3 max-sm:row-start-2")} />
            <Button variant="quiet" aria-label={`Remove ${b.label || "button"}`} icon={<Trash2 size={18} />} onPress={() => set({ dm_buttons: v.dm_buttons.filter((_, j) => j !== i) })} />
          </div>
        ))}
        {v.dm_buttons.length < 5 && (
          <div>
            <Button icon={<Plus size={18} />} onPress={() => set({ dm_buttons: [...v.dm_buttons, { emoji: "", label: "", url: "" }] })}>
              Add button
            </Button>
          </div>
        )}
      </div>
    </SaveSection>
  );
}

function WelcomePost({ saved, channels }: { saved: Welcome; channels: Channel[] }) {
  const client = useQueryClient();
  const [channel, setChannel] = useState(saved.channel_id);
  const [text, setText] = useState(saved.channel_text);
  return (
    <SaveSection
      title="Welcome post"
      hint={<>Posted in a channel when staff verify a student with "Send welcome message" ticked. <Placeholders /></>}
      dirty={channel !== saved.channel_id || text !== saved.channel_text}
      valid={!!text.trim()}
      why="Write the post first"
      onSave={async () => {
        const res = await api.saveSettings("welcome", { ...saved, channel_id: channel, channel_text: text });
        client.setQueryData(["settings"], res);
        setText(res.welcome.channel_text);
      }}
    >
      <Labeled label="Channel" hint={channel ? undefined : "With no channel chosen, nothing is posted."}>
        <ChannelSelect label="Channel" channels={channels} value={channel} onChange={setChannel} />
      </Labeled>
      <Labeled label="Text">
        <textarea rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} className={areaClass} />
      </Labeled>
    </SaveSection>
  );
}

function VoiceRules({ saved, channel }: { saved: Voice; channel?: string | null }) {
  const client = useQueryClient();
  const [rules, setRules] = useState(saved.rules);
  const [minutes, setMinutes] = useState(String(saved.minutes));
  const n = Number(minutes);
  return (
    <SaveSection
      title="Voice channel rules"
      hint={`Shown to a member the first time they join ${channel ? `the voice channel ${channel}` : "the voice channel"}. They must agree, or they are removed from the channel.`}
      dirty={rules !== saved.rules || n !== saved.minutes}
      valid={!!rules.trim() && Number.isInteger(n) && n >= 1 && n <= 14}
      why={!rules.trim() ? "Write the rules first" : "Minutes must be a whole number from 1 to 14"}
      onSave={async () => {
        const res = await api.saveSettings("voice", { rules, minutes: n });
        client.setQueryData(["settings"], res);
        setRules(res.voice.rules);
      }}
    >
      <Labeled label="Rules">
        <textarea rows={10} maxLength={4000} value={rules} onChange={(e) => setRules(e.target.value)} className={areaClass} />
      </Labeled>
      <Labeled label="Minutes to agree" hint="From 1 to 14. After that they are removed from the channel.">
        <input type="number" min={1} max={14} value={minutes} onChange={(e) => setMinutes(e.target.value)} className={cx(inputClass, "!w-24")} />
      </Labeled>
    </SaveSection>
  );
}
