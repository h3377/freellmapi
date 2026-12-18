// The only data boundary: every call goes to the local command-center server (same origin, 127.0.0.1).
// The per-run token comes from the page's <meta name="cc-token">, filled in by server.py.
export type JobStatus = 'running' | 'done' | 'failed' | 'timeout' | 'stopped' | 'error';
export type Cluster = string;
export type BrainNode = { id: string; label: string; cluster: Cluster; path: string; links: number; mtime: string };
export type Skill = { name: string; description: string; write_tools: string[]; edit_bash: boolean };
export type Routine = {
  name: string; skill: string; model: string; effort: string; schedule: string; enabled: boolean;
  error: string | null; last_run: { status: string; time: string; exit: string | number | null } | null;
  week: Usage; weekly_cap_usd: number | null; cap_reached: boolean;
};
export type Usage = { cost_usd: number; tokens: number; runs: number };
export type RunInput = { skill: string; model: string; effort: string; task: string; allow_write: boolean };
export type HealthItem = { name: string; group: string; state: 'present' | 'missing' };

function token(): string {
  if (typeof document === 'undefined') return '';
  return document.querySelector('meta[name="cc-token"]')?.getAttribute('content') ?? '';
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'X-Token': token(), ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (data as { detail?: unknown; error?: unknown }).detail ?? (data as { error?: unknown }).error;
    throw new Error(typeof detail === 'string' ? detail : `Request failed (${res.status})`);
  }
  return data as T;
}
const post = <T,>(path: string, body: unknown) => call<T>(path, { method: 'POST', body: JSON.stringify(body) });

export function hhmm(value: string | null | undefined): string {
  if (!value) return '—';
  if (/^\d{2}:\d{2}$/.test(value)) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function countTodos(text: string) {
  const lines = text.split('\n');
  const open_items = lines.filter((l) => /^\s*[-*+]\s+\[ \]\s+/.test(l)).map((l) => l.replace(/^\s*[-*+]\s+\[ \]\s+/, ''));
  return { open: open_items.length, done: lines.filter((l) => /^\s*[-*+]\s+\[[xX]\]\s+/.test(l)).length, open_items };
}

type Todos = { open: number; done: number; open_items: string[] };
type TodayRaw = {
  date: string;
  runs: { total: number; done: number; failed: number; error: number; timeout: number; stopped: number;
    items: { id: string; time: string; skill: string; routine: string; status: string }[] };
  routines: { name: string; schedule: string; enabled: boolean; ran_today: boolean; last_status: string | null }[];
  notes_changed_today: number; todos: Todos;
};
export async function getToday() {
  const t = await call<TodayRaw>('/api/today');
  return { ...t, runs: { ...t.runs, items: t.runs.items.map((r) => ({ ...r, routine: r.routine || null })) } };
}

export const getNote = () => call<{ date: string; text: string; saved: string | null; todos: Todos }>('/api/note');
export const putNote = (text: string) =>
  call<{ date: string; saved: string; todos: Todos }>('/api/note', { method: 'PUT', body: JSON.stringify({ text }) });

type BrainRaw = {
  nodes: { id: string; label: string; kind: string; degree: number; mtime: number }[];
  edges: [number, number][];
  metrics: { notes: number; links: number; orphans: number; maturity: number; avg_links: number; recent_7d: number; prev_7d?: number };
};
export async function getBrain() {
  const b = await call<BrainRaw>('/api/brain');
  const nodes: BrainNode[] = b.nodes.map((n) => ({
    id: n.id, label: n.label, cluster: n.kind, path: n.id, links: n.degree, mtime: new Date(n.mtime * 1000).toISOString(),
  }));
  const edges = b.edges.filter(([a, c]) => nodes[a] && nodes[c]).map(([a, c]) => ({ source: nodes[a].id, target: nodes[c].id }));
  const m = b.metrics;
  return {
    nodes, edges,
    metrics: { notes: m.notes, links: m.links, orphans: m.orphans, maturity: m.maturity, links_per_note: m.avg_links,
      changed_7d: m.recent_7d, changed_prev_7d: m.prev_7d ?? 0 },
  };
}

export function healthGroup(name: string): string {
  if (/^agent\b/i.test(name)) return 'Agents';
  if (/hook/i.test(name)) return 'Hooks';
  if (/mcp|server|plugin|integration|github|copilot|connector|api|gateway|extension/i.test(name)) return 'Integrations';
  return 'Core files';
}
type StatusRaw = { available?: boolean; present: number; missing: number; updated?: string; items: { name: string; state: string }[] };
export async function getStatus() {
  const s = await call<StatusRaw>('/api/status');
  const items: HealthItem[] = s.items.map((i) => {
    const name = i.name.replace(/\s*:\s*(present|missing)\s*$/i, '').trim();
    return { name, group: healthGroup(name), state: i.state === 'present' ? 'present' : 'missing' };
  });
  return { available: s.available !== false, present: s.present, missing: s.missing, updated: s.updated ?? null, items };
}
export async function rerunStatus() {
  await post('/api/status/rerun', {});
  return getStatus();
}

export const getSkills = () => call<{ skills: Skill[] }>('/api/skills');
export const runSkill = (input: RunInput) =>
  post<{ job_id: string }>('/api/skills/run', { ...input, confirm_write: input.allow_write });

type RoutineRaw = Omit<Routine, 'last_run'> & { last_run: { status: string; time: string; exit_code: string } | null };
export async function getRoutines() {
  const r = await call<{ routines: RoutineRaw[]; week_total: Usage }>('/api/routines');
  return {
    week_total: r.week_total,
    routines: r.routines.map((x) => ({
      ...x, error: x.error || null,
      last_run: x.last_run ? { status: x.last_run.status, time: hhmm(x.last_run.time), exit: x.last_run.exit_code } : null,
    })) as Routine[],
  };
}
export const setRoutineCap = (name: string, weekly_cap_usd: number | null) =>
  post<{ name: string; weekly_cap_usd: number | null }>('/api/routines/cap', { name, weekly_cap_usd });
export const usd = (n: number) => (n > 0 && n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`);
export const compact = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`);
export const runRoutine = (name: string) => post<{ job_id: string }>('/api/routines/run', { name });
export const saveRoutine = (input: { name: string; skill: string; model: string; effort: string; task: string; schedule: string; overwrite?: boolean }) =>
  post<{ name: string }>('/api/routines/save', input);

export const getJob = (id: string) =>
  call<{ status: JobStatus; output: string; exit_code: number | string | null }>(`/api/jobs/${encodeURIComponent(id)}`);
export const stopJob = (id: string) => post<{ status: string }>(`/api/jobs/${encodeURIComponent(id)}/stop`, {});

type ArtifactRaw = { id: string; time: string; skill: string; routine: string; status: string; snippet: string };
export async function getArtifacts(q = '') {
  const a = await call<{ artifacts: ArtifactRaw[] }>(`/api/artifacts?q=${encodeURIComponent(q)}&limit=40`);
  return { items: a.artifacts.map((x) => ({ id: x.id, time: hhmm(x.time), skill: x.skill || 'run', routine: x.routine || null, status: x.status, preview: x.snippet })) };
}
export async function getArtifact(id: string) {
  const a = await call<{ id: string; meta: Record<string, string>; body: string }>(`/api/artifacts/${encodeURIComponent(id)}`);
  const meta: Record<string, string> = { ...a.meta, time: hhmm(a.meta.time) };
  return { id: a.id, meta, body: a.body };
}
