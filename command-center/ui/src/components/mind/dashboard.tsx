import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSuspenseQuery, queryOptions } from '@tanstack/react-query';
import { Sun, Moon, Activity, Sparkles, Repeat2, FileText, Layers, Search, ChevronDown, ChevronRight, ArrowUpRight, Play, Square, RotateCw, Command, Check, Clock, Terminal, Loader2, Plus, ShieldCheck } from 'lucide-react';
import * as api from '@/lib/api';
import { Graph, relativeTime } from './graph';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export const cockpitQuery = queryOptions({
  queryKey: ['cockpit'],
  queryFn: async () => {
    const [today, note, brain, health, skills, routines, artifacts] = await Promise.all([
      api.getToday(), api.getNote(), api.getBrain(), api.getStatus(), api.getSkills(), api.getRoutines(), api.getArtifacts(),
    ]);
    return { today, note, brain, health, skills, routines, artifacts };
  },
});

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
const OK = new Set(['done', 'enabled']);
const WARN = new Set(['failed', 'error', 'timeout', 'stopped']);

function Heading({ icon, english, arabic, extra }: { icon: ReactNode; english: string; arabic: string; extra?: ReactNode }) {
  return <div className="panel-head"><h2>{icon}{english}<span lang="ar" dir="rtl">{arabic}</span></h2>{extra}</div>;
}

function Pill({ status }: { status: string | null }) {
  const s = status ?? 'not yet';
  return <span className={`pill ${OK.has(s) ? 'success' : WARN.has(s) ? 'warning' : ''}`}>{s === 'done' && <Check size={10} />} {s}</span>;
}

/** Poll a job until it leaves "running"; returns elapsed seconds and the last output. */
function useJob(jobId: string | null, onDone: (status: string, output: string) => void) {
  const [seconds, setSeconds] = useState(0);
  const [output, setOutput] = useState('');
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (!jobId) return;
    let active = true;
    const started = Date.now();
    setSeconds(0);
    const timer = setInterval(() => {
      setSeconds(Math.floor((Date.now() - started) / 1000));
      api.getJob(jobId).then((j) => {
        if (!active) return;
        setOutput(j.output);
        if (j.status !== 'running') { active = false; clearInterval(timer); doneRef.current(j.status, j.output); }
      }).catch((e) => { if (active) { active = false; clearInterval(timer); doneRef.current('error', errText(e)); } });
    }, 800);
    return () => { active = false; clearInterval(timer); };
  }, [jobId]);
  return { seconds, output, setOutput };
}

function SkillCard({ skill, open, onOpen, onRefresh }: { skill: api.Skill; open: boolean; onOpen: () => void; onRefresh: () => void }) {
  const [model, setModel] = useState('sonnet'), [effort, setEffort] = useState('medium'), [task, setTask] = useState('');
  const [allow, setAllow] = useState(false), [confirm, setConfirm] = useState(false), [saving, setSaving] = useState(false);
  const [job, setJob] = useState<string | null>(null), [message, setMessage] = useState(''), [error, setError] = useState('');
  const [routineName, setRoutineName] = useState(`${skill.name}-routine`), [schedule, setSchedule] = useState('Daily 08:00');
  const canWrite = skill.edit_bash || skill.write_tools.length > 0;
  const writeList = [...(skill.edit_bash ? ['Edit', 'Bash'] : []), ...skill.write_tools].join(', ');
  const { seconds, output, setOutput } = useJob(job, (status, out) => { setJob(null); setOutput(out || `Finished: ${status}`); onRefresh(); });
  const running = job !== null;

  const run = async () => {
    setError(''); setMessage(''); setOutput('Starting…');
    try { const j = await api.runSkill({ skill: skill.name, model, effort, task, allow_write: allow }); setJob(j.job_id); }
    catch (e) { setOutput(''); setError(errText(e)); }
  };
  const stop = async () => { if (job) { try { await api.stopJob(job); } catch (e) { setError(errText(e)); } } };
  const save = async (overwrite = false) => {
    setError('');
    try {
      await api.saveRoutine({ name: routineName.trim(), skill: skill.name, model, effort, task, schedule: schedule.trim(), overwrite });
      setSaving(false); setMessage('Routine saved · تم الحفظ'); onRefresh();
    } catch (e) {
      const msg = errText(e);
      if (/exists/i.test(msg) && window.confirm(`A routine named "${routineName}" already exists. Replace it?`)) return save(true);
      setError(msg);
    }
  };

  return (
    <div className={`skill-card ${open ? 'expanded' : ''}`}>
      <button className="skill-summary" onClick={onOpen} aria-expanded={open}>
        <span className="skill-icon"><Sparkles size={15} /></span>
        <span><strong>{skill.name}</strong><p>{skill.description}</p></span>
        <ChevronRight size={14} className={open ? 'rotate' : ''} />
      </button>
      {open && (
        <div className="skill-body">
          <div className="form-row">
            <label>Model<select aria-label={`${skill.name} model`} value={model} onChange={(e) => setModel(e.target.value)}>{['sonnet', 'opus', 'haiku'].map((m) => <option key={m}>{m}</option>)}</select></label>
            <label>Effort<select aria-label={`${skill.name} effort`} value={effort} onChange={(e) => setEffort(e.target.value)}>{['low', 'medium', 'high'].map((m) => <option key={m}>{m}</option>)}</select></label>
          </div>
          <label className="task-label">What would you like to do? · المهمة
            <textarea aria-label={`${skill.name} task`} maxLength={2000} dir="auto" placeholder="Describe a task…" value={task} onChange={(e) => setTask(e.target.value)} />
            <span className="counter">{task.length} / 2000</span>
          </label>
          {canWrite ? (
            <label className="allow-label"><input type="checkbox" checked={allow} disabled={running} onChange={(e) => (e.target.checked ? setConfirm(true) : setAllow(false))} />Allow changes ({writeList})<ShieldCheck size={12} /></label>
          ) : (
            <span className="allow-label unavailable"><ShieldCheck size={12} />Read-only skill</span>
          )}
          <div className="skill-actions">
            {running
              ? <Button size="sm" variant="outline" onClick={() => void stop()}><Square size={12} /> Stop</Button>
              : <Button size="sm" onClick={() => void run()}><Play size={12} /> Run</Button>}
            {running
              ? <span className="micro"><Loader2 size={12} className="spinner" /> {seconds}s</span>
              : <button className="text-button" onClick={() => setSaving(true)}><Plus size={12} />Save as routine</button>}
          </div>
          {output && <pre className="output-box">{output}</pre>}
          {message && <p className="text-primary">{message}</p>}
          {error && <p className="text-warning">{error}</p>}
        </div>
      )}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogTitle>Allow changes? · السماح بالتعديل؟</DialogTitle>
          <DialogDescription>This run of {skill.name} may also use: {writeList}. It can change files on your computer. Only this run is affected.</DialogDescription>
          <div className="dialog-actions">
            <Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button onClick={() => { setAllow(true); setConfirm(false); }}>Allow for this run</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={saving} onOpenChange={setSaving}>
        <DialogContent>
          <DialogTitle>Save as routine · حفظ كروتين</DialogTitle>
          <DialogDescription>Saves this skill, model, effort and task as a routine file. Routines always run read-only. The schedule is a label; Task Scheduler does the timing.</DialogDescription>
          <label className="dialog-field">Routine name<input aria-label="Routine name" value={routineName} onChange={(e) => setRoutineName(e.target.value)} /></label>
          <label className="dialog-field">Schedule<input aria-label="Routine schedule" value={schedule} onChange={(e) => setSchedule(e.target.value)} /></label>
          {error && <p className="text-warning">{error}</p>}
          <Button disabled={!routineName.trim()} onClick={() => void save()}>Save routine</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RoutineCard({ routine, onRefresh }: { routine: api.Routine; onRefresh: () => void }) {
  const [job, setJob] = useState<string | null>(null), [error, setError] = useState('');
  const { output } = useJob(job, () => { setJob(null); onRefresh(); });
  const running = job !== null;
  const usable = routine.enabled && !routine.error;
  const [editCap, setEditCap] = useState(false), [capText, setCapText] = useState(routine.weekly_cap_usd ? String(routine.weekly_cap_usd) : '');
  const cap = routine.weekly_cap_usd, week = routine.week;
  const saveCap = async (value: number | null) => {
    setError('');
    if (value !== null && !(value > 0 && value <= 1000)) { setError('Cap must be above $0 and at most $1000.'); return; }
    try { await api.setRoutineCap(routine.name, value); setEditCap(false); onRefresh(); } catch (e) { setError(errText(e)); }
  };
  return (
    <div className={`routine-card ${!usable ? 'disabled-routine' : ''}`}>
      <div className="routine-title"><strong>{routine.name}</strong><span className={`enabled-dot ${usable ? 'on' : ''}`} /></div>
      <p className="routine-skill">{routine.skill || '—'}</p>
      {routine.error && <p className="routine-error">{routine.error}</p>}
      <div className="routine-meta">
        <span><Clock size={11} />{routine.schedule || 'manual'}</span>
        <Pill status={routine.error ? 'invalid' : routine.enabled ? 'enabled' : 'disabled'} />
      </div>
      {!routine.error && (
        <div className="routine-cost">
          <div className="routine-cost-line">
            <span title={`${week.tokens} tokens in the last 7 days`}><strong>{api.usd(week.cost_usd)}</strong> this week · {week.runs} {week.runs === 1 ? 'run' : 'runs'} · {api.compact(week.tokens)} tokens</span>
            <button className="text-button" aria-label={`Weekly cap for ${routine.name}`} onClick={() => setEditCap((v) => !v)}>
              {cap ? `cap ${api.usd(cap)}` : 'Set cap'}
            </button>
          </div>
          {cap !== null && (
            <div className={`progress-track ${routine.cap_reached ? 'over' : ''}`}>
              <progress aria-label={`${routine.name} weekly cost against its cap`} max={cap} value={Math.min(week.cost_usd, cap)} />
            </div>
          )}
          {routine.cap_reached && <p className="routine-error">Weekly cap reached. Runs are blocked until older runs leave the 7-day window, or you raise the cap.<br /><span dir="rtl">بلغ الحد الأسبوعي.</span></p>}
          {editCap && (
            <form className="cap-editor" onSubmit={(e) => { e.preventDefault(); void saveCap(Number(capText)); }}>
              <label>$<input aria-label={`Cap in dollars for ${routine.name}`} inputMode="decimal" value={capText} onChange={(e) => setCapText(e.target.value)} placeholder="4.00" /></label>
              <span className="micro">/ week</span>
              <button className="text-button" type="submit">Save</button>
              {cap !== null && <button className="text-button" type="button" onClick={() => void saveCap(null)}>Remove</button>}
            </form>
          )}
        </div>
      )}
      <div className="routine-actions">
        <Pill status={running ? 'running' : routine.last_run?.status ?? null} />
        {routine.last_run && !running && <span className="micro">{routine.last_run.time}</span>}
        <button className="text-button" disabled={running || !usable || routine.cap_reached} aria-label={`Run ${routine.name} now`}
          onClick={async () => { setError(''); try { setJob((await api.runRoutine(routine.name)).job_id); } catch (e) { setError(errText(e)); } }}>
          <Play size={10} />Run now
        </button>
        <button className="icon-button" aria-label={`Stop ${routine.name}`} disabled={!running}
          onClick={async () => { if (job) { try { await api.stopJob(job); } catch (e) { setError(errText(e)); } } }}>
          <Square size={10} />
        </button>
      </div>
      {error && <p className="routine-error">{error}</p>}
      {output && <details><summary>View output</summary><pre className="output-box">{output}</pre></details>}
    </div>
  );
}

export function Dashboard() {
  const { data } = useSuspenseQuery(cockpitQuery);
  const [today, setToday] = useState(data.today), [health, setHealth] = useState(data.health), [routines, setRoutines] = useState(data.routines.routines), [weekTotal, setWeekTotal] = useState(data.routines.week_total);
  const [artifacts, setArtifacts] = useState(data.artifacts.items), [note, setNote] = useState(data.note.text), [saved, setSaved] = useState(data.note.saved);
  const [clock, setClock] = useState(() => new Date()), [focused, setFocused] = useState<string | null>(null);
  const [skillSearch, setSkillSearch] = useState(''), [openSkill, setOpenSkill] = useState<string | null>(null), [artifactSearch, setArtifactSearch] = useState('');
  const [artifact, setArtifact] = useState<Awaited<ReturnType<typeof api.getArtifact>> | null>(null), [palette, setPalette] = useState(false), [command, setCommand] = useState('');
  const [bottom, setBottom] = useState(true), [checking, setChecking] = useState(false), [isSaving, setIsSaving] = useState(false), [banner, setBanner] = useState('');
  const noteRef = useRef<HTMLTextAreaElement>(null), skillSearchRef = useRef<HTMLInputElement>(null);
  const noteValue = useRef(note), lastSaved = useRef(data.note.text);
  noteValue.current = note;

  const refresh = async () => {
    try {
      const [t, r, a] = await Promise.all([api.getToday(), api.getRoutines(), api.getArtifacts(artifactSearch)]);
      setToday(t); setRoutines(r.routines); setWeekTotal(r.week_total); setArtifacts(a.items);
    } catch (e) { setBanner(errText(e)); }
  };
  const save = async () => {
    if (noteValue.current === lastSaved.current) return;
    setIsSaving(true);
    try {
      const text = noteValue.current;
      const n = await api.putNote(text);
      lastSaved.current = text; setSaved(n.saved); setToday((t) => ({ ...t, todos: n.todos }));
    } catch (e) { setBanner(`Note not saved: ${errText(e)}`); }
    setIsSaving(false);
  };

  useEffect(() => {
    const tick = setInterval(() => setClock(new Date()), 1000);
    const poll = setInterval(() => void refresh(), 60000);
    const key = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); }
      if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) { e.preventDefault(); skillSearchRef.current?.focus(); }
      if (e.key === 'Escape') setFocused(null);
    };
    const leave = (e: BeforeUnloadEvent) => { if (noteValue.current !== lastSaved.current) e.preventDefault(); };
    window.addEventListener('keydown', key);
    window.addEventListener('beforeunload', leave);
    return () => { clearInterval(tick); clearInterval(poll); window.removeEventListener('keydown', key); window.removeEventListener('beforeunload', leave); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    let active = true;
    const t = setTimeout(() => { api.getArtifacts(artifactSearch).then((a) => { if (active) setArtifacts(a.items); }).catch((e) => active && setBanner(errText(e))); }, 250);
    return () => { active = false; clearTimeout(t); };
  }, [artifactSearch]);

  const hour = clock.getHours();
  const greeting = hour < 12 ? ['Good morning', 'صباح الخير'] : hour < 18 ? ['Good afternoon', 'مساء الخير'] : ['Good evening', 'مساء الخير'];
  const todos = api.countTodos(note);
  const groups = useMemo(() => {
    const order = ['Core files', 'Agents', 'Integrations', 'Hooks'];
    const names = Array.from(new Set(health.items.map((i) => i.group)));
    return names.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }, [health]);
  const total = health.present + health.missing;
  const enabledRoutines = today.routines.filter((r) => r.enabled);
  const skillMatches = data.skills.skills.filter((s) => `${s.name} ${s.description}`.toLowerCase().includes(skillSearch.toLowerCase()));
  const q = command.toLowerCase();
  const focusNote = () => { setBottom(true); setPalette(false); requestAnimationFrame(() => noteRef.current?.focus()); };
  let hijri = '';
  try { hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(clock); } catch { hijri = ''; }

  return (
    <main className="cockpit">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">◉</span><strong>MIND <span>·</span> <b lang="ar" dir="rtl">العقل</b></strong><span className="version micro">PERSONAL OS / 01</span></div>
        <div className="top-date">
          <span className="live-clock" data-testid="live-clock">{clock.toLocaleTimeString('en-GB')}</span>
          <div><span>{clock.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span><span lang="ar" dir="rtl">{hijri}</span></div>
        </div>
        <div className="top-actions">
          <button className="command-trigger" onClick={() => setPalette(true)}><Search size={13} /><span>Find anything</span><kbd>Ctrl K</kbd></button>
          <span className="local-status micro"><i className="status-dot" />local <span>· 127.0.0.1</span></span>
        </div>
      </header>
      {banner && <div className="error-banner" role="alert"><span>{banner}</span><button aria-label="Dismiss" onClick={() => setBanner('')}>×</button></div>}
      <div className="workspace-label"><span className="micro"><span className="text-primary">⌁</span> YOUR MIND, AT A GLANCE</span><span className="micro">ONE SPACE. A CLEARER HEAD.</span></div>
      <div className="main-grid">
        <div className="left-column">
          <section className="panel today-panel">
            <Heading icon={<Sun size={15} />} english="TODAY" arabic="اليوم" extra={<span className="micro">{clock.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()}</span>} />
            <div className="greeting">
              <h3>{greeting[0]}<span className="sun-glyph">{hour >= 6 && hour < 18 ? '☀' : <Moon size={18} />}</span></h3>
              <p lang="ar" dir="rtl">{greeting[1]}</p>
              <span>{todos.open ? `${todos.open} open to-do${todos.open === 1 ? '' : 's'} today.` : 'Make room for what matters.'}</span>
            </div>
            <div className="today-tiles">
              {([
                ['Runs today', today.runs.total, ''],
                ['Done', today.runs.done, 'text-primary'],
                ['Failed', today.runs.failed + today.runs.error + today.runs.timeout, 'text-warning'],
                ['Routines ran', `${enabledRoutines.filter((r) => r.ran_today).length}/${enabledRoutines.length}`, ''],
                ['Notes changed', today.notes_changed_today, ''],
                ['Open to-dos', todos.open, ''],
              ] as const).map(([label, value, color]) => <div key={label}><strong className={color}>{value}</strong><span>{label}</span></div>)}
            </div>
            <div className="section-divider micro">ROUTINE ACTIVITY</div>
            <div className="today-routines">
              {today.routines.map((r) => <div key={r.name}><span><i className={`small-dot ${r.ran_today ? 'on' : ''}`} />{r.name}</span><Pill status={!r.enabled ? 'disabled' : r.ran_today ? r.last_status : null} /></div>)}
              {!today.routines.length && <p className="empty">No routines yet. Save one from a skill.</p>}
            </div>
          </section>
          <section className="panel health-panel">
            <Heading icon={<Activity size={15} />} english="HEALTH" arabic="الحالة"
              extra={health.available ? <span className={`health-tag ${health.missing ? '' : 'ok'}`}>{health.missing ? 'Needs attention' : 'All good'}</span> : <span className="health-tag">No report</span>} />
            <div className="health-summary">
              <div className="gauge">
                <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" /><circle cx="50" cy="50" r="42" className="gauge-fill" strokeDasharray={`${total ? (health.present / total) * 264 : 0} 264`} /></svg>
                <strong>{health.present}<small>/{total}</small></strong>
              </div>
              <div>
                <strong>Checks present</strong>
                <p>{health.available ? `Updated ${relativeTime(health.updated, clock.getTime())}` : 'MASTERMIND_STATUS.md not found'}</p>
                <button className="check-button" disabled={checking}
                  onClick={async () => { setChecking(true); try { setHealth(await api.rerunStatus()); } catch (e) { setBanner(`Re-run check: ${errText(e)}`); } setChecking(false); }}>
                  <RotateCw size={12} className={checking ? 'spinner' : ''} />{checking ? 'Checking…' : 'Re-run check'}
                </button>
              </div>
            </div>
            <div className="health-groups">
              {groups.map((g) => {
                const items = health.items.filter((i) => i.group === g);
                const present = items.filter((i) => i.state === 'present').length;
                return (
                  <details key={g}>
                    <summary><ChevronRight size={12} /><span>{g}</span><span className={present === items.length ? 'text-primary' : 'text-warning'}>{present}<span className="text-muted-foreground">/{items.length}</span></span></summary>
                    <div className="check-items">{items.map((i) => <div key={i.name} className={i.state === 'missing' ? 'text-warning' : 'text-primary'}><span>{i.name}</span><span>{i.state === 'present' ? '✓' : '–'}</span></div>)}</div>
                  </details>
                );
              })}
            </div>
            {health.missing > 0 && <div className="health-foot"><i className="warning-dot" />{health.missing} check{health.missing === 1 ? '' : 's'} missing</div>}
          </section>
        </div>
        <Graph data={data.brain} focused={focused} onFocus={setFocused} />
        <div className="right-column">
          <section className="panel skills-panel">
            <Heading icon={<Sparkles size={15} />} english="SKILLS" arabic="المهارات" extra={<span className="count-badge">{data.skills.skills.length}</span>} />
            <div className="search-box"><Search size={13} /><input ref={skillSearchRef} aria-label="Search skills" placeholder="Find a skill…" value={skillSearch} onChange={(e) => setSkillSearch(e.target.value)} /><kbd>/</kbd></div>
            <div className="skill-list">
              {skillMatches.map((s) => <SkillCard key={s.name} skill={s} open={openSkill === s.name} onOpen={() => setOpenSkill((o) => (o === s.name ? null : s.name))} onRefresh={() => void refresh()} />)}
              {!skillMatches.length && <p className="empty">No matching skills.</p>}
            </div>
            <div className="skills-foot micro"><ShieldCheck size={12} /> READ-ONLY BY DEFAULT</div>
          </section>
          <section className="panel routines-panel">
            <Heading icon={<Repeat2 size={15} />} english="ROUTINES" arabic="الروتين" extra={<span className="count-badge">{routines.length}</span>} />
            <p className="routines-total micro" title="All runs in the last 7 days, routines and manual skills">
              Last 7 days · {api.usd(weekTotal.cost_usd)} · {weekTotal.runs} runs · {api.compact(weekTotal.tokens)} tokens · most expensive first
            </p>
            <div className="routine-list">
              {routines.map((r) => <RoutineCard key={r.name} routine={r} onRefresh={() => void refresh()} />)}
              {!routines.length && <p className="empty">No routines yet.</p>}
            </div>
          </section>
        </div>
      </div>
      <section className={`panel bottom-strip ${!bottom ? 'collapsed' : ''}`}>
        <div className="bottom-title">
          <span className="micro"><FileText size={13} /> THE WORKBENCH <span lang="ar" dir="rtl">مساحة العمل</span></span>
          <button aria-label={bottom ? 'Collapse workbench' : 'Expand workbench'} onClick={() => setBottom((b) => !b)}><ChevronDown size={15} className={!bottom ? 'rotate' : ''} /></button>
        </div>
        {bottom && (
          <div className="bottom-grid">
            <div className="note-panel">
              <Heading icon={<FileText size={14} />} english="TODAY’S NOTE" arabic="ملاحظة اليوم" extra={<span className="saved"><i className="status-dot" />{isSaving ? 'Saving…' : note !== lastSaved.current ? 'Unsaved' : `Saved ${saved ?? '—'}`}</span>} />
              <textarea ref={noteRef} aria-label="Today's note" dir="auto" maxLength={20000} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => void save()} spellCheck={false}
                placeholder={'Notes for today. Use - [ ] for a to-do and - [x] when done.\nملاحظات اليوم'} />
              <div className="note-footer"><span>{todos.open} open <span>·</span> {todos.done} done</span><span>Saved on this computer only. <kbd>Ctrl S</kbd></span></div>
            </div>
            <div className="artifacts-panel">
              <Heading icon={<Layers size={14} />} english="RECENT OUTPUTS" arabic="المخرجات الأخيرة" extra={<span className="micro">ARTIFACTS</span>} />
              <div className="artifact-search"><Search size={12} /><input aria-label="Search outputs" placeholder="Search outputs…" value={artifactSearch} onChange={(e) => setArtifactSearch(e.target.value)} /></div>
              <div className="artifact-list">
                {artifacts.map((a) => (
                  <button key={a.id} onClick={async () => { try { setArtifact(await api.getArtifact(a.id)); } catch (e) { setBanner(errText(e)); } }}>
                    <span className="artifact-time">{a.time}</span><Terminal size={13} />
                    <span className="artifact-name">{a.skill}<small>{a.routine ?? a.preview ?? 'Manual run'}</small></span>
                    <Pill status={a.status} /><ArrowUpRight size={13} />
                  </button>
                ))}
                {!artifacts.length && <p className="empty">No outputs yet.</p>}
              </div>
            </div>
          </div>
        )}
      </section>
      <footer className="page-footer"><span><i className="status-dot" />All systems local. All thoughts yours.</span><span>127.0.0.1 <span>·</span> NO EXTERNAL CONNECTIONS</span></footer>
      <Dialog open={palette} onOpenChange={(o) => { setPalette(o); if (!o) setCommand(''); }}>
        <DialogContent className="palette">
          <DialogTitle><Command size={17} /> Command center · مركز الأوامر</DialogTitle>
          <DialogDescription>Jump to a note, open a skill, run a routine, or focus today’s note.</DialogDescription>
          <div className="search-box"><Search size={15} /><input autoFocus aria-label="Search commands" placeholder="What’s on your mind?" value={command} onChange={(e) => setCommand(e.target.value)} /></div>
          <div className="command-results">
            {'today note ملاحظة'.includes(q) && <button onClick={focusNote}><FileText size={14} /><span>Focus today’s note</span><kbd>↵</kbd></button>}
            {data.brain.nodes.filter((n) => n.label.toLowerCase().includes(q)).slice(0, 12).map((n) => (
              <button key={n.id} onClick={() => { setFocused(n.id); setPalette(false); }}><span className={`cluster-dot ${n.cluster}`} /><span>{n.label}</span><small>Jump to note</small></button>
            ))}
            {data.skills.skills.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 8).map((s) => (
              <button key={s.name} onClick={() => { setOpenSkill(s.name); setSkillSearch(''); setPalette(false); }}><Sparkles size={14} /><span>{s.name}</span><small>Open skill</small></button>
            ))}
            {routines.filter((r) => r.name.toLowerCase().includes(q) && r.enabled && !r.error).map((r) => (
              <button key={r.name} onClick={async () => {
                setPalette(false);
                try { await api.runRoutine(r.name); setBanner(`Started routine ${r.name}. Its result appears in Recent outputs.`); setTimeout(() => void refresh(), 3000); }
                catch (e) { setBanner(errText(e)); }
              }}><Repeat2 size={14} /><span>{r.name}</span><small>Run routine</small></button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!artifact} onOpenChange={(o) => { if (!o) setArtifact(null); }}>
        <DialogContent className="artifact-viewer max-w-3xl">
          <DialogTitle>{artifact?.meta.skill || 'Output'}</DialogTitle>
          <DialogDescription>{[artifact?.meta.time, artifact?.meta.routine, artifact?.meta.status].filter(Boolean).join(' · ')}</DialogDescription>
          <pre>{artifact?.body}</pre>
        </DialogContent>
      </Dialog>
    </main>
  );
}
