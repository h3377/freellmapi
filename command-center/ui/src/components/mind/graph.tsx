import { useEffect, useMemo, useRef, useState } from 'react';
import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide, type SimulationNodeDatum } from 'd3-force';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { Plus, Minus, Maximize2, Network, X, ArrowUpRight } from 'lucide-react';
import type { getBrain, BrainNode } from '@/lib/api';

type Data = Awaited<ReturnType<typeof getBrain>>;
type Node = BrainNode & SimulationNodeDatum;
const W = 730, H = 570, CX = 365, CY = 285;
const ORDER = ['claude', 'rule', 'skill', 'agent', 'command', 'doc'];

export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'never';
  const diff = Math.max(0, now - new Date(iso).getTime());
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function Graph({ data, focused, onFocus }: { data: Data; focused: string | null; onFocus: (id: string | null) => void }) {
  const svg = useRef<SVGSVGElement>(null), layer = useRef<SVGGElement>(null), zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const clusters = useMemo(() => {
    const seen = Array.from(new Set(data.nodes.map((n) => n.cluster)));
    return seen.sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  }, [data]);
  const [positions, setPositions] = useState<Node[]>([]), [filters, setFilters] = useState<string[]>(clusters), [hover, setHover] = useState<string | null>(null);
  useEffect(() => setFilters(clusters), [clusters]);
  const hubId = useMemo(() => [...data.nodes].sort((a, b) => b.links - a.links)[0]?.id ?? null, [data]);
  const isHub = (n: BrainNode) => n.links > 0 && (n.id === hubId || n.links >= 6);
  const showLabels = data.nodes.length <= 40;

  useEffect(() => {
    const linked = data.nodes.filter((n) => n.links);
    const connected: Node[] = linked.map((n, i) => ({ ...n, x: CX + Math.cos(i * 2.4) * 145, y: CY + Math.sin(i * 2.4) * 150 }));
    const sim = forceSimulation(connected)
      .force('link', forceLink<Node, { source: string; target: string }>(data.edges.map((e) => ({ ...e }))).id((n) => n.id).distance(linked.length > 30 ? 70 : 120))
      .force('charge', forceManyBody().strength(linked.length > 30 ? -160 : -380))
      .force('center', forceCenter(CX, CY))
      .force('collide', forceCollide(linked.length > 30 ? 20 : 38));
    const hub = connected.find((n) => n.id === hubId);
    if (hub) { hub.fx = CX; hub.fy = CY; }
    sim.stop();
    for (let i = 0; i < 260; i++) sim.tick();
    // keep the connected cluster inside the inner area
    for (const n of connected) {
      const dx = (n.x ?? CX) - CX, dy = (n.y ?? CY) - CY, r = Math.hypot(dx, dy), max = 200;
      if (r > max) { n.x = CX + (dx / r) * max; n.y = CY + (dy / r) * max; }
    }
    const lonely = data.nodes.filter((n) => !n.links);
    const perRing = 24;
    const orphan: Node[] = lonely.map((n, i) => {
      const ring = Math.floor(i / perRing), inRing = Math.min(perRing, lonely.length - ring * perRing);
      const a = -Math.PI / 2 + ((i % perRing) * 2 * Math.PI) / inRing + ring * 0.13;
      return { ...n, x: CX + Math.cos(a) * (290 + ring * 22), y: CY + Math.sin(a) * (235 + ring * 18) };
    });
    setPositions([...connected, ...orphan]);
    return () => { sim.stop(); };
  }, [data, hubId]);

  useEffect(() => {
    if (!svg.current || !layer.current) return;
    const el = svg.current, g = layer.current;
    const z = zoom<SVGSVGElement, unknown>().scaleExtent([0.45, 3]).extent([[0, 0], [W, H]]).on('zoom', (e) => select(g).attr('transform', e.transform.toString()));
    select(el).call(z).on('dblclick.zoom', null);
    zoomRef.current = z;
    return () => { select(el).on('.zoom', null); };
  }, []);

  const byId = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data]);
  const posById = useMemo(() => new Map(positions.map((n) => [n.id, n])), [positions]);
  const selected = focused ? byId.get(focused) : undefined;
  const adjacent = new Set(data.edges.filter((e) => e.source === focused || e.target === focused).flatMap((e) => [e.source, e.target]));
  const adjust = (factor: number) => { if (svg.current && zoomRef.current) select(svg.current).call(zoomRef.current.scaleBy, factor); };
  const m = data.metrics;
  const trend = m.changed_7d - m.changed_prev_7d;
  const hovered = hover ? byId.get(hover) : undefined;

  return (
    <section className="panel graph-panel">
      <div className="panel-head">
        <h2><Network size={15} /> KNOWLEDGE GRAPH <span lang="ar" dir="rtl">العقل</span></h2>
        <span className="micro text-primary"><i className="status-dot" /> MIND ONLINE</span>
      </div>
      <div className="graph-intro">
        <div>
          <h1>{m.orphans ? `${m.orphans} note${m.orphans === 1 ? '' : 's'} waiting for a link.` : 'Everything is connected.'}</h1>
          <p>Your knowledge, taking shape. <span lang="ar" dir="rtl">معرفتك، تتشكّل</span></p>
        </div>
        <span className="micro graph-tag">LOCAL KNOWLEDGE</span>
      </div>
      <div className="legend">
        {clusters.map((c) => (
          <button key={c} className={`legend-chip ${filters.includes(c) ? '' : 'inactive'}`} aria-pressed={filters.includes(c)}
            onClick={() => setFilters((f) => (f.includes(c) ? f.filter((x) => x !== c) : [...f, c]))}>
            <i className={`cluster-dot ${c}`} />{c}<span>{data.nodes.filter((n) => n.cluster === c).length}</span>
          </button>
        ))}
      </div>
      <div className="graph-space">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} aria-label="Interactive knowledge graph">
          <defs>
            <filter id="glow"><feGaussianBlur stdDeviation="7" /></filter>
            <radialGradient id="hubFill"><stop offset="0%" stopColor="#2dd4bf" stopOpacity=".3" /><stop offset="100%" stopColor="#2dd4bf" stopOpacity=".08" /></radialGradient>
          </defs>
          <circle cx={CX} cy={CY} r="235" className="orbit" />
          <circle cx={CX} cy={CY} r="150" className="orbit inner" />
          <path d={`M${CX} 35 V535 M65 ${CY} H665`} className="crosshair" />
          <g ref={layer}>
            {data.edges.map((e) => {
              const a = posById.get(e.source), b = posById.get(e.target);
              if (!a || !b) return null;
              const on = !!focused && adjacent.has(e.source) && adjacent.has(e.target) && (e.source === focused || e.target === focused);
              const dim = !filters.includes(a.cluster) || !filters.includes(b.cluster) || (!!focused && !on);
              return <line key={`${e.source}|${e.target}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`graph-link ${on ? 'active' : ''}`} opacity={dim ? 0.12 : 1} />;
            })}
            {positions.map((n) => {
              const dim = !filters.includes(n.cluster) || (!!focused && n.id !== focused && !adjacent.has(n.id));
              const hub = isHub(n);
              const label = showLabels || hub || n.links >= 3 || n.id === hover || n.id === focused;
              return (
                <g key={n.id} transform={`translate(${n.x},${n.y})`} className={`graph-node ${n.cluster}`} opacity={dim ? 0.12 : 1}
                  role="button" tabIndex={0} aria-label={`Focus ${n.label}`}
                  onClick={() => onFocus(focused === n.id ? null : n.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFocus(n.id); } }}
                  onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)}>
                  {hub && n.id === hubId && <circle r="43" className="hub-glow" filter="url(#glow)" />}
                  <circle r={n.id === hubId ? 34 : hub ? 18 : 6 + Math.min(n.links, 6) * 1.6} className={n.id === hubId ? 'hub' : 'node-core'} />
                  {n.id === hubId && <><circle r="26" className="hub-ring" /><text y="10" className="hub-symbol">◉</text></>}
                  {label && <text y={n.id === hubId ? 55 : hub ? 34 : 24} textAnchor="middle">{n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label}</text>}
                  {n.id === hubId && <text y="71" className="hub-sub">CENTRAL CONTEXT</text>}
                </g>
              );
            })}
          </g>
        </svg>
        {!data.nodes.length && <div className="graph-empty">No notes found yet · لا توجد ملاحظات بعد</div>}
        {hovered && <div className="graph-tooltip">{hovered.label}<span>{hovered.cluster} · {hovered.links} link{hovered.links === 1 ? '' : 's'}</span></div>}
        <span className="graph-hint micro">DRAG TO EXPLORE · SCROLL TO ZOOM</span>
        <div className="zoom-controls">
          <button aria-label="Zoom in" onClick={() => adjust(1.2)}><Plus size={15} /></button>
          <button aria-label="Zoom out" onClick={() => adjust(1 / 1.2)}><Minus size={15} /></button>
          <button aria-label="Reset graph view" onClick={() => { if (svg.current && zoomRef.current) select(svg.current).call(zoomRef.current.transform, zoomIdentity); onFocus(null); }}><Maximize2 size={14} /></button>
        </div>
        {selected && (
          <aside className="node-drawer">
            <button className="drawer-close" aria-label="Close note details" onClick={() => onFocus(null)}><X size={16} /></button>
            <span className={`cluster-text ${selected.cluster}`}>{selected.cluster.toUpperCase()}</span>
            <h3>{selected.label}</h3>
            <code>{selected.path}</code>
            <p>{selected.links} connection{selected.links === 1 ? '' : 's'} · changed {relativeTime(selected.mtime)}</p>
            <h4 className="micro">LINKED NOTES</h4>
            {data.edges.filter((e) => e.source === selected.id || e.target === selected.id).map((e) => {
              const id = e.source === selected.id ? e.target : e.source;
              return <button className="link-note" key={id} onClick={() => onFocus(id)}>{byId.get(id)?.label ?? id}<ArrowUpRight size={13} /></button>;
            })}
            {!selected.links && <p className="text-muted-foreground">An orphan note. Ready for its first connection.</p>}
          </aside>
        )}
      </div>
      <div className="graph-stats">
        {([['NOTES', m.notes], ['LINKS', m.links], ['ORPHANS', m.orphans]] as const).map(([label, value]) => (
          <div key={label}><strong>{value}</strong><span>{label}</span></div>
        ))}
        <div className="maturity">
          <strong>{m.maturity}<small>%</small></strong><span>MATURITY</span>
          <div className="progress-track"><progress value={Math.min(100, Math.max(0, m.maturity))} max={100} aria-label="Maturity" /></div>
        </div>
        <p>{m.links_per_note} links / note <span>target 3</span></p>
      </div>
      <div className="graph-footer">
        <span><i className="status-dot" /> {m.changed_7d} note{m.changed_7d === 1 ? '' : 's'} changed this week</span>
        <span className={trend >= 0 ? 'text-primary' : 'text-warning'}>{trend > 0 ? '↗' : trend < 0 ? '↘' : '→'} <span className="text-muted-foreground">vs {m.changed_prev_7d} last week</span></span>
      </div>
    </section>
  );
}
