"""Dashboard settings, saved templates and the event log, in one small SQLite file, plus the routes that edit them."""

import asyncio
import ipaddress
import json
import logging
import os
import re
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional
from urllib.parse import parse_qsl, urlencode, urlsplit

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, Request

# The defaults below read .env, and this module is imported before main.py loads it.
load_dotenv(Path(__file__).parent / ".env")

import bot

logger = logging.getLogger(__name__)

DB_PATH = Path(__file__).parent / "data" / "panel.db"
STARTED = time.time()
EVENT_DAYS = 400  # events older than this are deleted
TEMPLATE_KINDS = ("dm", "email", "message")
WEBHOOK = re.compile(r"https://(?:canary\.|ptb\.)?discord(?:app)?\.com/api/webhooks/\d{15,22}/[\w-]{20,}")
SNOWFLAKE = re.compile(r"\d{15,22}")

# What every setting is before anyone saves it: the text and ids that used to be written in bot.py and .env.
RULES_TEXT = (
    "By joining this voice channel, in addition to the following rules, you agree to **abide by the main server rules** in <#1009920353604218930> "
    "and the [Berkeley Code of Student Conduct](https://conduct.berkeley.edu/code-of-conduct/).\n\n"
    "- Avoid spamming, echo effects, or annoying use of your microphone or soundboard.\n"
    "- Do not record or distribute any VC audio or video without the explicit, collective consent of all participants.\n"
    "- Moderators may join the VC randomly to perform checks. If a moderator is not present and you see any rule violations, you must ping a moderator and report immediately.\n"
    "- Only UC Berkeley students may join this voice channel. Misconduct may result in instant removal from the server and reporting to UC Berkeley administration.\n"
    "- Video, streaming, and soundboard are currently disabled and may be enabled in the future if the channel is proven to be a safe and responsible space."
)

DEFAULTS: Dict[str, Dict[str, Any]] = {
    "form": {
        "url": "",
        "entry": "",
        "reply": "Here is your verification form. Your Discord username is already filled in, please leave it as it is.",
        "button": "Open the form",
    },
    "welcome": {
        "dm_title": "<:bearWave:1105561126164504576> Welcome to the UC Berkeley Discord Server!",
        "dm_body": (
            "Hi {mention}! You're **officially verified** as `{role}`! "
            "We are incredibly delighted to welcome you into this community, built for students like you. Please kindly review the [server rules](https://discord.com/channels/1009918541601980496/1009920353604218930). 💛💙\n"
            "### **Ready to jump in? Here is your quick-start guide:**\n"
            "1. Head over to <#1106664283250626671> and drop a quick intro about yourself!\n"
            "2. Say hi in <#1009928284173242448> and chat with other students.\n"
            "3. Got questions about classes, housing, or campus life? Don't be shy to ask in chat or <#1383249847116759161>.\n\n"
        ),
        "dm_footer": "If you need any help, feel free to reach out to the moderators! Go Bears! 🐻",
        "dm_buttons": [
            {"emoji": "👋", "label": "Introduce Yourself", "url": "https://discord.com/channels/1009918541601980496/1106664283250626671"},
            {"emoji": "💬", "label": "Chat with Students", "url": "https://discord.com/channels/1009918541601980496/1009928284173242448"},
            {"emoji": "❓", "label": "Ask a Question", "url": "https://discord.com/channels/1009918541601980496/1383249847116759161"},
        ],
        "channel_id": "1009928284173242448",
        "channel_text": "<:bearWave:1105561126164504576> {mention} is our newest Golden Bear here! **Go Bears!** <:besties:1525744373906542714>",
    },
    "voice": {"rules": RULES_TEXT, "minutes": 5},
    "instagram": {
        "enabled": True,
        "feed_url": os.getenv("INSTAGRAM_FEED_URL") or "",
        "webhook_url": os.getenv("DISCORD_WEBHOOK_URL") or "",
        "minutes": 1,
    },
}

_conn: Optional[sqlite3.Connection] = None
_lock = threading.Lock()


def conn() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        DB_PATH.parent.mkdir(exist_ok=True)
        _conn = sqlite3.connect(DB_PATH, check_same_thread=False, isolation_level=None)
        _conn.executescript(
            """
            PRAGMA journal_mode=WAL;
            PRAGMA synchronous=NORMAL;
            PRAGMA cache_size=-256;
            CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS templates (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
                body TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT NOT NULL,
                actor TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '');
            CREATE INDEX IF NOT EXISTS events_kind_ts ON events (kind, ts);
            CREATE TABLE IF NOT EXISTS members (user_id TEXT PRIMARY KEY, role TEXT NOT NULL, at INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS presses (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, user_id TEXT NOT NULL, username TEXT NOT NULL,
                channel_id TEXT NOT NULL DEFAULT '', joined_at INTEGER);
            CREATE INDEX IF NOT EXISTS presses_ts ON presses (ts);
            """
        )
        old = int(time.time()) - EVENT_DAYS * 86400
        _conn.execute("DELETE FROM events WHERE ts < ?", (old,))
        _conn.execute("DELETE FROM presses WHERE ts < ?", (old,))
    return _conn


def get(key: str) -> Any:
    """A setting, with the defaults filled in under whatever has been saved."""
    with _lock:
        row = conn().execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    saved = json.loads(row[0]) if row else None
    default = DEFAULTS.get(key)
    if isinstance(default, dict):
        return {**default, **(saved or {})}
    return saved


def put(key: str, value: Any) -> None:
    with _lock:
        conn().execute("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, json.dumps(value)))


def member_roles() -> Dict[str, str]:
    """The class role each Discord account holds, as last seen. Missing means not looked up yet."""
    with _lock:
        return dict(conn().execute("SELECT user_id, role FROM members").fetchall())


def remember_role(user_id: Any, role: str) -> None:
    with _lock:
        conn().execute("INSERT INTO members (user_id, role, at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, at = excluded.at", (str(user_id), role, int(time.time())))


def record(kind: str, actor: str = "", detail: str = "") -> None:
    """Note that something happened. Never holds student data: an event is a kind, a time, the staff member, and a Discord id or link."""
    try:
        with _lock:
            conn().execute("INSERT INTO events (ts, kind, actor, detail) VALUES (?, ?, ?, ?)", (int(time.time()), kind, actor, detail[:300]))
    except Exception as e:
        logger.error(f"Could not record {kind}: {e}")


def record_press(user_id: int, username: str, channel_id: Any, joined_at: Optional[int]) -> None:
    """Note who pressed the Verify button, where and when, so staff can see who started verifying and never finished."""
    try:
        with _lock:
            conn().execute(
                "INSERT INTO presses (ts, user_id, username, channel_id, joined_at) VALUES (?, ?, ?, ?, ?)",
                (int(time.time()), str(user_id), username[:40], str(channel_id or ""), joined_at),
            )
    except Exception as e:
        logger.error(f"Could not record a Verify button press: {e}")


# How far someone who pressed the Verify button got, from the colour staff gave their submission. Later in the list wins.
STAGES = ("none", "waiting", "not_found", "banned", "verified")
STAGE_OF = {"#fff2cc": 2, "#f4cccc": 3, "#d9ead3": 4}


def press_report(entries: List[Dict[str, Any]], days: int, q: str, stage: str, page: int, limit: int) -> Dict[str, Any]:
    """Everyone who pressed the Verify button in the period, newest first, each with how far their submission got."""
    with _lock:
        rows = conn().execute("SELECT user_id, username, ts, channel_id, joined_at FROM presses WHERE ts >= ? ORDER BY ts", (int(time.time()) - days * 86400,)).fetchall()
    people: Dict[str, Dict[str, Any]] = {}
    for user_id, username, ts, channel_id, joined_at in rows:
        person = people.setdefault(user_id, {"user_id": user_id, "first": ts, "presses": 0})
        person["presses"] += 1
        person.update(username=username, last=ts, channel_id=channel_id, joined_at=joined_at)
    # Submissions are matched by Discord ID where staff have looked one up, and by the username the form was filled in with otherwise.
    best: Dict[str, tuple] = {}
    for e in entries:
        rank = STAGE_OF.get((e.get("background_color") or "").lower(), 1)
        for key in (e["discord_user_id"], "@" + e["discord_username"].lower()):
            if len(key) > 1 and rank > best.get(key, (0, 0))[0]:
                best[key] = (rank, e["row_index"])
    names = {c["id"]: c["name"] for c in bot.list_channels()}
    waits, sources = [], {}
    for person in people.values():
        rank, row = max(best.get(person["user_id"], (0, None)), best.get("@" + person["username"].lower(), (0, None)), key=lambda found: found[0])
        channel = names.get(person.pop("channel_id"), "")
        person.update(stage=STAGES[rank], row_index=row, channel=channel)
        sources[channel] = sources.get(channel, 0) + 1
        if person["joined_at"] and person["first"] >= person["joined_at"]:
            waits.append(person["first"] - person["joined_at"])
    waits.sort()
    everyone = sorted(people.values(), key=lambda person: -person["last"])
    q = q.strip().lower().lstrip("@")
    found = [person for person in everyone if (not stage or person["stage"] == stage) and (not q or q in person["username"].lower() or q in person["user_id"])]
    pages = max(1, -(-len(found) // limit))
    page = max(1, min(page, pages))
    return {
        "days": days,
        "presses": len(rows),
        "pressed": len(everyone),
        "stages": {name: sum(person["stage"] == name for person in everyone) for name in STAGES},
        "typical_wait": waits[len(waits) // 2] if waits else None,
        "sources": sorted(({"channel": name, "count": n} for name, n in sources.items()), key=lambda s: -s["count"]),
        "matches": len(found),
        "page": page,
        "pages": pages,
        "people": found[(page - 1) * limit : page * limit],
    }


def remember_picture(email: str, url: Any) -> None:
    """Keep the Google account picture seen at login, so staff are recognisable in the sidebar and on People."""
    if not isinstance(url, str) or len(url) > 500 or not public_https(url) or not (urlsplit(url).hostname or "").endswith(".googleusercontent.com"):
        return
    pictures = get("pictures") or {}
    if pictures.get(email) != url:
        pictures[email] = url
        put("pictures", pictures)


def form_link(username: str) -> Optional[str]:
    """The verification form with the person's Discord username already typed in."""
    form = get("form")
    if not form["url"] or not form["entry"]:
        return None
    return f"{form['url']}?{urlencode({'usp': 'pp_url', 'entry.' + form['entry']: username})}"


def public_https(url: str) -> bool:
    """An https link to a named host on the internet, never an address or this machine."""
    try:
        parts = urlsplit(url)
        host = parts.hostname or ""
        if parts.scheme != "https" or not host or parts.username or len(url) > 500 or re.search(r"\s", url):
            return False
        try:
            ipaddress.ip_address(host)
            return False
        except ValueError:
            return "." in host and not host.endswith((".local", ".internal", ".localhost"))
    except ValueError:
        return False


def text(data: Dict[str, Any], key: str, limit: int, required: bool = False) -> str:
    value = data.get(key, "")
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        raise HTTPException(status_code=400, detail=f"{key.replace('_', ' ').capitalize()} must be {'1 to' if required else 'at most'} {limit} characters")
    return value.strip()


def public_feed(url: str) -> bool:
    """A feed link: like public_https, and also plain http or a public IP address, since self-hosted feed bridges use both."""
    try:
        parts = urlsplit(url)
        host = parts.hostname or ""
        if parts.scheme not in ("http", "https") or not host or parts.username or len(url) > 500 or re.search(r"\s", url):
            return False
        try:
            return ipaddress.ip_address(host).is_global
        except ValueError:
            return "." in host and not host.endswith((".local", ".internal", ".localhost"))
    except ValueError:
        return False


def build(staff: Callable, entries: Callable) -> APIRouter:
    router = APIRouter()

    async def body(request: Request) -> Dict[str, Any]:
        try:
            data = await request.json()
        except Exception:
            data = None
        if not isinstance(data, dict):
            raise HTTPException(status_code=400, detail="Invalid request")
        return data

    # ---- Settings ----

    def shown() -> Dict[str, Any]:
        insta = get("instagram")
        return {
            "form": get("form"),
            "welcome": get("welcome"),
            "voice": get("voice"),
            "instagram": {**insta, "has_webhook": bool(insta["webhook_url"])},
        }

    @router.get("/settings/all")
    async def read_settings(email: str = Depends(staff)):
        return shown()

    @router.post("/settings/form")
    async def save_form(request: Request, email: str = Depends(staff)):
        data = await body(request)
        link = text(data, "link", 600)
        url, entry = "", ""
        if link:
            parts = urlsplit(link)
            entries = [k[6:] for k, _ in parse_qsl(parts.query, keep_blank_values=True) if re.fullmatch(r"entry\.\d+", k)]
            if parts.scheme != "https" or parts.hostname != "docs.google.com" or not re.fullmatch(r"/forms/d/e/[\w-]+/viewform", parts.path):
                raise HTTPException(status_code=400, detail="Paste a prefilled link from Google Forms (it starts with https://docs.google.com/forms/d/e/)")
            if len(entries) != 1:
                raise HTTPException(status_code=400, detail="Prefill only the Discord username question, so the link has exactly one entry")
            url, entry = f"https://docs.google.com{parts.path}", entries[0]
        put("form", {"url": url, "entry": entry, "reply": text(data, "reply", 500, True), "button": text(data, "button", 80, True)})
        logger.info(f"Verification form settings updated by {email}")
        return shown()

    @router.post("/settings/welcome")
    async def save_welcome(request: Request, email: str = Depends(staff)):
        data = await body(request)
        buttons = data.get("dm_buttons")
        if not isinstance(buttons, list) or len(buttons) > 5:
            raise HTTPException(status_code=400, detail="Keep at most 5 buttons")
        clean = []
        for b in buttons:
            if not isinstance(b, dict):
                raise HTTPException(status_code=400, detail="Invalid request")
            b = {"emoji": text(b, "emoji", 80), "label": text(b, "label", 80, True), "url": text(b, "url", 500, True)}
            if not re.fullmatch(r"https://[^\s\"'<>]+", b["url"]):
                raise HTTPException(status_code=400, detail=f"The link for {b['label']} must be an https link")
            clean.append(b)
        channel = text(data, "channel_id", 22)
        if channel and not SNOWFLAKE.fullmatch(channel):
            raise HTTPException(status_code=400, detail="Choose a channel for the welcome post")
        put("welcome", {
            "dm_title": text(data, "dm_title", 256), "dm_body": text(data, "dm_body", 4000, True), "dm_footer": text(data, "dm_footer", 2000),
            "dm_buttons": clean, "channel_id": channel, "channel_text": text(data, "channel_text", 2000, True),
        })
        logger.info(f"Welcome messages updated by {email}")
        return shown()

    @router.post("/settings/voice")
    async def save_voice(request: Request, email: str = Depends(staff)):
        data = await body(request)
        minutes = data.get("minutes")
        if not isinstance(minutes, int) or isinstance(minutes, bool) or not 1 <= minutes <= 14:
            raise HTTPException(status_code=400, detail="The time to agree must be 1 to 14 minutes")
        put("voice", {"rules": text(data, "rules", 4000, True), "minutes": minutes})
        logger.info(f"Voice channel rules updated by {email}")
        return shown()

    @router.post("/settings/instagram")
    async def save_instagram(request: Request, email: str = Depends(staff)):
        data = await body(request)
        old = get("instagram")
        feed, minutes, enabled = text(data, "feed_url", 500), data.get("minutes"), data.get("enabled")
        webhook = text(data, "webhook_url", 300) or old["webhook_url"]  # empty means "keep the one saved"
        if feed and not public_feed(feed):
            raise HTTPException(status_code=400, detail="The feed must be an http or https link to a public address")
        if webhook and not WEBHOOK.fullmatch(webhook):
            raise HTTPException(status_code=400, detail="That is not a Discord webhook link")
        if not isinstance(minutes, int) or isinstance(minutes, bool) or not 1 <= minutes <= 1440:
            raise HTTPException(status_code=400, detail="Check between every 1 and 1440 minutes")
        if not isinstance(enabled, bool):
            raise HTTPException(status_code=400, detail="Invalid request")
        if enabled and not (feed and webhook):
            raise HTTPException(status_code=400, detail="Add the feed link and the webhook before turning posting on")
        put("instagram", {"enabled": enabled, "feed_url": feed, "webhook_url": webhook, "minutes": minutes})
        logger.info(f"Instagram settings updated by {email}")
        return shown()

    # ---- Templates ----

    def template_list(kind: str) -> List[Dict[str, Any]]:
        with _lock:
            rows = conn().execute("SELECT id, name, body, updated_at, updated_by FROM templates WHERE kind = ? ORDER BY name COLLATE NOCASE", (kind,)).fetchall()
        return [{"id": r[0], "name": r[1], "body": json.loads(r[2]), "updated_at": r[3], "updated_by": r[4]} for r in rows]

    @router.get("/templates/{kind}")
    async def read_templates(kind: str, email: str = Depends(staff)):
        if kind not in TEMPLATE_KINDS:
            raise HTTPException(status_code=404, detail="Not found")
        return {"templates": template_list(kind)}

    @router.post("/templates/{kind}")
    async def save_template(kind: str, request: Request, email: str = Depends(staff)):
        if kind not in TEMPLATE_KINDS:
            raise HTTPException(status_code=404, detail="Not found")
        data = await body(request)
        name, content, tid = text(data, "name", 80, True), data.get("body"), data.get("id")
        if kind == "message":
            if not isinstance(content, dict):
                raise HTTPException(status_code=400, detail="Invalid request")
        else:
            if not isinstance(content, dict):
                raise HTTPException(status_code=400, detail="Invalid request")
            content = {"subject": text(content, "subject", 200), "text": text(content, "text", 1900, True)}
        packed = json.dumps(content)
        if len(packed) > 60000:
            raise HTTPException(status_code=400, detail="That template is too large")
        with _lock:
            c = conn()
            if isinstance(tid, int):
                c.execute("UPDATE templates SET name = ?, body = ?, updated_at = ?, updated_by = ? WHERE id = ? AND kind = ?", (name, packed, int(time.time()), email, tid, kind))
            else:
                if c.execute("SELECT COUNT(*) FROM templates WHERE kind = ?", (kind,)).fetchone()[0] >= 100:
                    raise HTTPException(status_code=400, detail="Keep at most 100 templates")
                c.execute("INSERT INTO templates (kind, name, body, updated_at, updated_by) VALUES (?, ?, ?, ?, ?)", (kind, name, packed, int(time.time()), email))
        return {"templates": template_list(kind)}

    @router.delete("/templates/{kind}/{tid}")
    async def delete_template(kind: str, tid: int, email: str = Depends(staff)):
        with _lock:
            conn().execute("DELETE FROM templates WHERE id = ? AND kind = ?", (tid, kind))
        return {"templates": template_list(kind)}

    # ---- Contact ----

    @router.post("/contact/dm")
    async def contact_dm(request: Request, email: str = Depends(staff)):
        data = await body(request)
        user_id, message = text(data, "user_id", 22), text(data, "text", 1900, True)
        if not SNOWFLAKE.fullmatch(user_id):
            raise HTTPException(status_code=400, detail="Invalid request")
        result = await bot.send_dm(int(user_id), message)
        record("dm_sent" if result == "sent" else "dm_failed", email, user_id)
        logger.info(f"Direct message to {user_id} by {email}: {result}")
        return {"result": result}

    # ---- Bot, messages ----

    @router.get("/bot/status")
    async def bot_status(email: str = Depends(staff)):
        return bot.status()

    @router.get("/bot/channels")
    async def bot_channels(email: str = Depends(staff)):
        return {"channels": bot.list_channels()}

    @router.post("/messages/load")
    async def load_message(request: Request, email: str = Depends(staff)):
        data = await body(request)
        found = re.search(r"/channels/(\d{15,22})/(\d{15,22})/(\d{15,22})\s*$", text(data, "link", 200, True))
        if not found or int(found.group(1)) != bot.GUILD:
            raise HTTPException(status_code=400, detail="Paste a message link from this server (right click the message, Copy Message Link)")
        try:
            return await bot.fetch_raw_message(int(found.group(2)), int(found.group(3)))
        except bot.BotError as e:
            raise HTTPException(status_code=400, detail=str(e))

    @router.post("/messages/send")
    async def send_message(request: Request, email: str = Depends(staff)):
        data = await body(request)
        payload, channel, message_id, pings = data.get("payload"), text(data, "channel_id", 22), text(data, "message_id", 22), data.get("pings") is True
        if not isinstance(payload, dict) or not SNOWFLAKE.fullmatch(channel) or (message_id and not SNOWFLAKE.fullmatch(message_id)):
            raise HTTPException(status_code=400, detail="Invalid request")
        if channel not in {c["id"] for c in bot.list_channels()}:
            raise HTTPException(status_code=400, detail="Choose a channel in this server")
        payload = {k: v for k, v in payload.items() if k in ("content", "embeds", "components", "flags")}
        payload["allowed_mentions"] = {"parse": ["users", "roles"] if pings else []}  # never @everyone
        try:
            sent = await bot.send_raw_message(int(channel), payload, message_id=int(message_id) if message_id else None)
        except Exception as e:
            raise HTTPException(status_code=400, detail=bot.explain(e))
        link = f"https://discord.com/channels/{bot.GUILD}/{channel}/{sent['id']}"
        record("message_edited" if message_id else "message_posted", email, link)
        logger.info(f"Message {'edited' if message_id else 'posted'} by {email}: {link}")
        return {"link": link, "message_id": str(sent["id"])}

    # ---- Instagram ----

    @router.get("/instagram/state")
    async def instagram(email: str = Depends(staff)):
        with _lock:
            rows = conn().execute("SELECT ts, detail FROM events WHERE kind = 'instagram_post' ORDER BY ts DESC LIMIT 25").fetchall()
        return {"state": bot.feed_state, "posts": [{"ts": r[0], "link": r[1]} for r in rows]}

    @router.post("/instagram/import")
    async def instagram_import(email: str = Depends(staff)):
        """List the posts the webhook already sent to its channel, read from Discord."""
        try:
            found = await bot.sent_posts()
        except bot.BotError as e:
            raise HTTPException(status_code=400, detail=str(e))
        with _lock:
            have = {r[0] for r in conn().execute("SELECT detail FROM events WHERE kind = 'instagram_post'").fetchall()}
            new = [(ts, link) for ts, link in found if link not in have]
            conn().executemany("INSERT INTO events (ts, kind, actor, detail) VALUES (?, 'instagram_post', '', ?)", new)
        logger.info(f"{len(new)} earlier Instagram posts imported by {email}")
        return {"added": len(new)}

    @router.post("/instagram/check")
    async def instagram_check(email: str = Depends(staff)):
        return {"result": await bot.check_feed(), "state": bot.feed_state}

    # ---- Analytics ----

    @router.get("/analytics/data")
    async def analytics(days: int = 30, email: str = Depends(staff)):
        days = max(1, min(days, EVENT_DAYS))
        since = int(time.time()) - days * 86400
        with _lock:
            c = conn()
            daily = c.execute("SELECT date(ts, 'unixepoch', '-8 hours') AS d, kind, COUNT(*) FROM events WHERE ts >= ? GROUP BY d, kind ORDER BY d", (since,)).fetchall()
            by_staff = c.execute(
                "SELECT actor, kind, COUNT(*) FROM events WHERE ts >= ? AND actor != '' AND kind IN ('verified', 'not_found', 'banned', 'dm_sent') GROUP BY actor, kind", (since,)
            ).fetchall()
            total_events = c.execute("SELECT COUNT(*) FROM events").fetchone()[0]
        return {
            "days": days,
            "daily": [{"date": d, "kind": k, "count": n} for d, k, n in daily],
            "staff": [{"email": a, "kind": k, "count": n} for a, k, n in by_staff],
            "health": {**bot.status(), "uptime": int(time.time() - STARTED), "memory_mb": memory_mb(), "commit": commit(), "events": total_events, "feed": bot.feed_state, **HEALTH},
            "activity": get("activity"),
            "activity_running": activity_task is not None and not activity_task.done(),
        }

    @router.get("/analytics/presses")
    async def presses(days: int = 30, q: str = "", stage: str = "", page: int = 1, limit: int = 25, email: str = Depends(staff)):
        if (stage and stage not in STAGES) or len(q) > 100:
            raise HTTPException(status_code=400, detail="Invalid request")
        rows = json.loads(await entries())
        return await asyncio.to_thread(press_report, rows, max(1, min(days, EVENT_DAYS)), q, stage, page, max(1, min(limit, 100)))

    activity_task: Optional[asyncio.Task] = None

    @router.post("/analytics/activity")
    async def run_activity(request: Request, email: str = Depends(staff)):
        nonlocal activity_task
        days = (await body(request)).get("days")
        if not isinstance(days, int) or isinstance(days, bool) or not 1 <= days <= 365:
            raise HTTPException(status_code=400, detail="Choose between 1 and 365 days")
        if activity_task and not activity_task.done():
            raise HTTPException(status_code=409, detail="A scan is already running")

        async def scan():
            stats = await bot.get_message_activity(days=days)
            if stats:
                stats.pop("heatmap_day_by_hour", None)
                put("activity", {"at": int(time.time()), "by": email, "stats": stats})

        activity_task = asyncio.create_task(scan())
        logger.info(f"Server activity scan of {days} days started by {email}")
        return {"started": True}

    return router


# Filled in by main.py as things happen, shown under Analytics.
HEALTH: Dict[str, Any] = {"sheets_ok_at": None, "sheets_error": None}


def memory_mb() -> Optional[float]:
    try:
        with open("/proc/self/status") as f:
            for line in f:
                if line.startswith("VmRSS:"):
                    return round(int(line.split()[1]) / 1024, 1)
    except OSError:
        pass
    return None


def commit() -> Optional[str]:
    try:
        git = Path(__file__).parent / ".git"
        head = (git / "HEAD").read_text().strip()
        if head.startswith("ref: "):
            head = (git / head[5:]).read_text().strip()
        return head[:7] if re.fullmatch(r"[0-9a-f]{40}", head) else None
    except OSError:
        return None
