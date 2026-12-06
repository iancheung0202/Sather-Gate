import { useQuery, useQueryClient } from "@tanstack/react-query";
import { History, RefreshCw } from "lucide-react";
import { useState } from "react";
import { api, type Instagram as Config } from "./api";
import { Button, cx, inputClass, Labeled, SaveSection, Tip, useToast, when } from "./ui";

const useFeed = () => useQuery({ queryKey: ["instagram"], queryFn: api.instagram, refetchInterval: 60000 });

export function InstagramHead() {
  const site = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const feed = useFeed();
  const toast = useToast();
  const client = useQueryClient();
  const [checking, setChecking] = useState(false);
  const cfg = site.data?.instagram;
  if (!cfg) return null;
  const check = async () => {
    setChecking(true);
    try {
      const { result } = await api.checkFeed();
      toast(result === "posted" ? "New post sent to Discord" : result === "nothing new" ? "Nothing new in the feed" : result, result === "posted" || result === "nothing new" ? "ok" : "bad");
      client.invalidateQueries({ queryKey: ["instagram"] });
    } catch (err) {
      toast((err as Error).message, "bad");
    } finally {
      setChecking(false);
    }
  };
  const state = feed.data?.state;
  const ready = !!cfg.feed_url && cfg.has_webhook;
  return (
    <>
      <ul className="stats">
        <li>
          <span className={cx("size-2 rounded-full", !ready ? "bg-warn" : !cfg.enabled ? "bg-muted" : state?.ok === false ? "bg-bad" : "bg-ok")} />
          {!ready ? "Not set up" : !cfg.enabled ? "Not posting" : state?.ok === false ? "Failing" : "Posting"}
        </li>
        {state?.checked_at && <li>Checked {when(state.checked_at)}</li>}
      </ul>
      <div className="page-acts">
        <Tip label={!cfg.feed_url || !cfg.has_webhook ? "Save a feed link and a webhook first" : cfg.enabled ? "Read the feed now and send a new post to Discord" : "Posting is off, so this reads the feed once and sends a new post to Discord"}>
          <span>
            <Button icon={<RefreshCw size={18} />} busy={checking} isDisabled={!cfg.feed_url || !cfg.has_webhook} onPress={check}>
              Check now
            </Button>
          </span>
        </Tip>
      </div>
    </>
  );
}

export function Instagram() {
  const site = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const feed = useFeed();
  const toast = useToast();
  const client = useQueryClient();
  const [importing, setImporting] = useState(false);
  const state = feed.data?.state;
  const cfg = site.data?.instagram;
  const importPosts = async () => {
    setImporting(true);
    try {
      const { added } = await api.importPosts();
      toast(added ? `${added} earlier ${added === 1 ? "post" : "posts"} added` : "No earlier posts to add", "ok");
      client.invalidateQueries({ queryKey: ["instagram"] });
    } catch (err) {
      toast((err as Error).message, "bad");
    } finally {
      setImporting(false);
    }
  };
  return (
    <div className="panel">
      {site.data && <Posting saved={site.data.instagram} />}
      {state?.ok === false && <p className="rounded-md bg-bad/10 px-3 py-2 text-bad">The check at {when(state.checked_at!)} failed. {state.message}. It will try again {state.next_at && state.next_at > state.checked_at! ? `at ${when(state.next_at)}` : "at the next check"}.</p>}
      <section className="sect">
        <div className="flex items-center justify-between gap-3">
          <h2>Recent posts</h2>
          <Tip label="Read the posts the webhook already sent to its channel in Discord">
            <Button icon={<History size={18} />} busy={importing} isDisabled={!cfg?.has_webhook} onPress={importPosts}>
              Import earlier posts
            </Button>
          </Tip>
        </div>
        {feed.data?.posts.length ? (
          <ul className="divide-y divide-line-soft rounded-md border border-line">
            {[...feed.data.posts].sort((a, b) => b.ts - a.ts).map((p) => (
              <li key={p.ts + p.link} className="flex flex-wrap items-center justify-between gap-x-3 px-3 max-sm:py-1.5">
                <a href={p.link} target="_blank" rel="noreferrer" className="min-w-0 break-all py-1 text-accent underline sm:py-2.5">
                  {p.link.replace(/^https:\/\/(www\.)?/, "")}
                </a>
                <span className="muted shrink-0 text-[13px]">{when(p.ts)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Posts sent to Discord from now on are listed here.</p>
        )}
      </section>
    </div>
  );
}

function Posting({ saved }: { saved: Config }) {
  const client = useQueryClient();
  const [enabled, setEnabled] = useState(saved.enabled);
  const [feed, setFeed] = useState(saved.feed_url);
  const [webhook, setWebhook] = useState(saved.webhook_url);
  const [minutes, setMinutes] = useState(String(saved.minutes));
  const n = Number(minutes);
  return (
    <SaveSection
      title="Posting"
      hint="The bot reads an RSS feed of the Instagram account and sends each new post to a Discord channel through that channel's webhook."
      dirty={enabled !== saved.enabled || feed.trim() !== saved.feed_url || webhook.trim() !== saved.webhook_url || n !== saved.minutes}
      valid={Number.isInteger(n) && n >= 1 && n <= 1440}
      why="Minutes must be a whole number from 1 to 1440"
      onSave={async () => {
        client.setQueryData(["settings"], await api.saveSettings("instagram", { enabled, feed_url: feed.trim(), webhook_url: webhook.trim(), minutes: n }));
      }}
    >
      <label className="flex items-center justify-between gap-3">
        Send new posts to Discord
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-5 shrink-0 accent-(--accent)" />
      </label>
      <Labeled label="Feed link" hint="The RSS link for the Instagram account, from a service such as rss.app.">
        <input value={feed} maxLength={500} inputMode="url" name="feed-link" autoComplete="off" data-1p-ignore data-lpignore="true" onChange={(e) => setFeed(e.target.value)} className={inputClass} />
      </Labeled>
      <Labeled
        label="Discord webhook"
        hint="In Discord, open the channel's settings, then Integrations, then Webhooks, and copy the webhook URL. Anyone holding this link can post in that channel."
      >
        <input value={webhook} maxLength={300} inputMode="url" name="discord-webhook" autoComplete="off" data-1p-ignore data-lpignore="true" onChange={(e) => setWebhook(e.target.value)} className={inputClass} />
      </Labeled>
      <Labeled label="Minutes between checks" hint="From 1 to 1440, which is once a day.">
        <input type="number" min={1} max={1440} value={minutes} onChange={(e) => setMinutes(e.target.value)} className={cx(inputClass, "!w-24")} />
      </Labeled>
    </SaveSection>
  );
}
