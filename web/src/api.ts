export type Entry = {
  row_index: number;
  name: string;
  email: string;
  graduating_class: string;
  discord_username: string;
  student_id: string;
  notes: string;
  discord_user_id: string;
  background_color: string | null;
};

export type Profile = {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string;
  avatar_decoration: string | null;
  created_at: string | null;
  joined_at: string | null;
  raw_status: string;
  desktop_status: string | null;
  mobile_status: string | null;
  web_status: string | null;
  roles: string[];
  existing_class_role: string | null;
};

export type SheetResult = { rows: Record<string, unknown>[]; match_count: number; last_modified_iso: string; total_rows: number };
export type SearchResult = { results: Record<string, SheetResult>; query: string; total_matches?: number; total_database_rows: number };
export type SheetFile = { sheetId: string; gid: string; sheetName: string; spreadsheetName: string; uploadedAt: string };

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

async function call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== "/login" && path !== "/me") onUnauthorized();
    throw new ApiError(res.status, typeof data.detail === "string" ? data.detail : "Request failed");
  }
  return data as T;
}

export type ClassRole = { name: string; role_id: string };
export type DiscordRole = { id: string; name: string };
export type Brand = { name: string; icon: string };

export type FormSettings = { url: string; entry: string; reply: string; button: string };
export type LinkButton = { emoji: string; label: string; url: string };
export type Welcome = { dm_title: string; dm_body: string; dm_footer: string; dm_buttons: LinkButton[]; channel_id: string; channel_text: string };
export type Voice = { rules: string; minutes: number };
export type Instagram = { enabled: boolean; feed_url: string; webhook_url: string; has_webhook: boolean; minutes: number };
export type SiteSettings = { form: FormSettings; welcome: Welcome; voice: Voice; instagram: Instagram };
export type TemplateKind = "dm" | "email" | "message";
export type Template<B = { subject: string; text: string }> = { id: number; name: string; body: B; updated_at: number; updated_by: string };
export type Channel = { id: string; name: string; category: string };
/** A verified student. `role` is the class role they hold in Discord: "" for none, null when Discord could not be asked. */
export type Member = { row_index: number; name: string; email: string; discord_username: string; discord_user_id: string; role: string | null };
export type BotStatus = {
  connected: boolean; guild_id?: string; name?: string; avatar?: string; guild?: string; members?: number; latency_ms?: number | null; online_since?: number; presence?: string; voice_channel?: string | null;
};
export type FeedState = { checked_at: number | null; ok: boolean | null; message: string; next_at?: number };
export type Payload = { flags?: number; content?: string; embeds?: unknown[]; components?: Block[] };
export type Block = { type: number; [key: string]: unknown };
export type LoadedMessage = { payload: Payload; channel_id: string; message_id: string; editable: boolean };
export type Activity = {
  timeframe_days: number; timezone: string; total_messages: number; unique_active_members: number; channels_scanned: number;
  hour_of_day: { counts_by_hour: number[]; peak_hour: number | null };
  day_of_week: { counts: Record<string, number>; peak_day: string | null };
  daily_trend: { counts_by_date: Record<string, number>; avg_messages_per_day: number };
  channel_breakdown: Record<string, number>;
  top_active_members: { name: string; message_count: number }[];
};
export type Analytics = {
  days: number;
  daily: { date: string; kind: string; count: number }[];
  staff: { email: string; kind: string; count: number }[];
  health: BotStatus & { uptime: number; memory_mb: number | null; commit: string | null; events: number; feed: FeedState; sheets_ok_at: number | null; sheets_error: number | null };
  activity: { at: number; by: string; stats: Activity } | null;
  activity_running: boolean;
};

export type Stage = "none" | "waiting" | "not_found" | "banned" | "verified";
/** Someone who pressed the Verify button. `row_index` is their submission, when one matches their Discord account. */
export type Presser = { user_id: string; username: string; presses: number; first: number; last: number; joined_at: number | null; channel: string; stage: Stage; row_index: number | null };
export type Presses = {
  days: number; presses: number; pressed: number; stages: Record<Stage, number>; typical_wait: number | null;
  sources: { channel: string; count: number }[]; matches: number; page: number; pages: number; people: Presser[];
};

type Ok = { success: boolean; message?: string; error?: string };

export const api = {
  config: () => call<{ google_client_id: string; sheet_url: string | null }>("GET", "/config"),
  brand: () => call<Brand>("GET", "/brand"),
  setBrand: (brand: Brand) => call<Brand>("POST", "/brand", brand),
  classRoles: () => call<{ roles: ClassRole[]; discord_roles: DiscordRole[] }>("GET", "/class-roles"),
  setClassRoles: (roles: ClassRole[]) => call<{ roles: ClassRole[] }>("POST", "/class-roles", { roles }),
  me: () => call<{ email: string; picture: string }>("GET", "/me"),
  login: (credential: string) => call<{ email: string }>("POST", "/login", { credential }),
  logout: () => call<Ok>("POST", "/logout"),
  entries: () => call<{ entries: Entry[] }>("GET", "/student-entries"),
  members: (q: string, sort: string, page: number, limit: number) =>
    call<{ members: Member[]; matches: number; total: number; page: number; pages: number }>("GET", `/verified-members?${new URLSearchParams({ q, sort, page: String(page), limit: String(limit) })}`),
  search: (q: string) => call<SearchResult>("POST", `/search?q=${encodeURIComponent(q)}`),
  setColor: (row_index: number, color_hex: string, discord_user_id?: string) =>
    call<Ok>("POST", "/update-entry-color", { row_index, color_hex, ...(discord_user_id ? { discord_user_id } : {}) }),
  setNotes: (row_index: number, notes_text: string) => call<Ok>("POST", "/update-entry-notes", { row_index, notes_text }),
  setUsername: (row_index: number, discord_username: string) =>
    call<Ok>("POST", "/update-entry-discord-username", { row_index, discord_username }),
  profile: (discord_username: string, signal?: AbortSignal) =>
    call<Ok & { profile?: Profile }>("POST", "/discord/user-profile", { discord_username }, signal),
  assignRole: (user_id: string, role_name: string, send_welcome_msg: boolean) =>
    call<Ok>("POST", "/discord/assign-role", { user_id, role_name, send_welcome_msg }),
  roles: () => call<{ emails: string[]; pictures: Record<string, string> }>("GET", "/roles"),
  addRole: (email: string) => call<Ok>("POST", "/roles", { email }),
  removeRole: (email: string) => call<Ok>("DELETE", "/roles", { email }),
  sheets: () => call<{ sheetFiles: Record<string, SheetFile>; rows: number; meta?: Record<string, { last_modified_iso: string; total_rows: number }> }>("GET", "/sheet-manifest"),
  refreshSheet: (filename: string) => call<Ok & { rows: number }>("POST", "/refresh-sheet", { filename }),
  linkSheet: (sheet_url: string) => call<Ok & { filename: string }>("POST", "/link-sheet", { sheet_url }),
  deleteSheet: (filename: string) => call<Ok>("DELETE", "/delete-sheet", { filename }),
  settings: () => call<SiteSettings>("GET", "/settings/all"),
  saveSettings: (part: "form" | "welcome" | "voice" | "instagram", body: unknown) => call<SiteSettings>("POST", `/settings/${part}`, body),
  templates: <B,>(kind: TemplateKind) => call<{ templates: Template<B>[] }>("GET", `/templates/${kind}`),
  saveTemplate: <B,>(kind: TemplateKind, t: { id?: number; name: string; body: B }) => call<{ templates: Template<B>[] }>("POST", `/templates/${kind}`, t),
  deleteTemplate: <B,>(kind: TemplateKind, id: number) => call<{ templates: Template<B>[] }>("DELETE", `/templates/${kind}/${id}`),
  dm: (user_id: string, text: string) => call<{ result: "sent" | "closed" | "failed" }>("POST", "/contact/dm", { user_id, text }),
  botStatus: () => call<BotStatus>("GET", "/bot/status"),
  channels: () => call<{ channels: Channel[] }>("GET", "/bot/channels"),
  loadMessage: (link: string) => call<LoadedMessage>("POST", "/messages/load", { link }),
  sendMessage: (body: { payload: Payload; channel_id: string; message_id?: string; pings: boolean }) => call<{ link: string; message_id: string }>("POST", "/messages/send", body),
  importPosts: () => call<{ added: number }>("POST", "/instagram/import"),
  instagram: () => call<{ state: FeedState; posts: { ts: number; link: string }[] }>("GET", "/instagram/state"),
  checkFeed: () => call<{ result: string; state: FeedState }>("POST", "/instagram/check"),
  analytics: (days: number) => call<Analytics>("GET", `/analytics/data?days=${days}`),
  presses: (days: number, q: string, stage: string, page: number) =>
    call<Presses>("GET", `/analytics/presses?${new URLSearchParams({ days: String(days), q, stage, page: String(page) })}`),
  runActivity: (days: number) => call<{ started: boolean }>("POST", "/analytics/activity", { days }),
  renameSheet: (filename: string, newName: string) => call<Ok>("POST", "/rename-sheet", { filename, newName }),
};
