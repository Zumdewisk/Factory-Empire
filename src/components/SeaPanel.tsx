import { useI18n } from '../i18n/translations';
import { soundEngine } from '../audio/soundEngine';
import React, { useState } from 'react';
import { Anchor, X } from 'lucide-react';
import { getBuildingName, getItemName, getTechName } from '../i18n/gameContent';
import { seaText } from '../i18n/seaText';
import { ITEM_LIST } from '../data/items';
import { areaOf, busyRail, contains, distanceSquared, islandRail } from '../engine/siteArea';
import { maritimeModelUrl } from '../engine/maritimeModels';
import { menuSites } from '../data/buildMenu';
import { TECH_MAP } from '../data/technologies';
import { sites, sizes, slots, docks, handling, modules, processes, type Stock } from '../data/maritime';
import {
  planSite, PORT_RADIUS, servesPort, cancelJob,
  breakdown,
  requestMaterials,
  recover,
  ocean,
  sea,
  terrain,
  build,
  purchase,
  commission,
  used,
  upgradePort,
  recipes,
  upgrade,
  stats,
  explore,
  sum,
  keys,
  add,
  refuel,
  position,
  type Point,
  type Route,
  type Order,
} from '../engine/maritime';
import { MIN_ZOOM, stopCamera } from '../engine/cameraMotion';
import { isTileOwned } from '../engine/landExpansion';
import { recomputeGlobalStock } from '../engine/simulation';
import type { GameState, CameraState, ItemId } from '../types/game';
import { ItemIcon } from './ItemIcon';

const money = (n: number) => '$' + n.toLocaleString();
function numberField(n: number, update: (value: number) => void, max = 100000) {
  return (
    <input
      type="number"
      min={0}
      max={max}
      value={n}
      onChange={(e) => update(Math.max(0, Math.min(max, Math.floor(+e.target.value))))}
    />
  );
}
function orders(rows: Order[], refresh: () => void, lang: 'sv' | 'en') {
  return (
    <>
      {rows.map((o, i) => (
        <div className="flex gap-1 items-center" key={i}>
          <select
            aria-label={seaText('Cargo',lang)}
            value={o.item}
            onChange={(e) => {
              o.item = e.target.value as ItemId;
              refresh();
            }}
          >
            {ITEM_LIST.map((it) => (
              <option key={it.id} value={it.id}>
                {getItemName(it.id, lang)}
              </option>
            ))}
          </select>
          {numberField(o.qty, (n) => {
            o.qty = n;
            refresh();
          })}
          {numberField(o.reserve, (n) => {
            o.reserve = n;
            refresh();
          })}
          <button
            onClick={() => {
              rows.splice(i, 1);
              refresh();
            }}
          >
            ×
          </button>
        </div>
      ))}
      <button
        onClick={() => {
          rows.push({ item: 'steel', qty: 100, reserve: 0 });
          refresh();
        }}
      >
        + Cargo
      </button>
    </>
  );
}
export function SeaPanel({
  preview,
  initialKind,
  state: s,
  camera,
  point,
  select,
  close,
  follow,
}: {
  preview: React.MutableRefObject<ReturnType<typeof planSite> | null>;
  initialKind: string;
  state: GameState;
  camera: CameraState;
  point: Point | null;
  select: (p: Point) => void;
  close: () => void;
  follow: (id: string) => void;
}) {
  const { lang } = useI18n();
  const tr = (text: string) => seaText(text, lang);
  const list = (stock: Stock) => keys(stock).map(k => stock[k] + ' ' + getItemName(k, lang)).join(', ');
  const name = (value: string) => value.replace(/^(.*) (\d+)$/, (_, kind, n) => (islandRail(kind) ? getBuildingName(kind,lang) : tr(kind)) + ' ' + n);
  const service = ['Cargo Warehouse','Cargo Crane','Automated Cargo Terminal','Harbor Fuel Depot'];
  const [tab, setTab] = useState('Build'),
    [error, setError] = useState(''),
    [rotated, setRotated] = useState(false),
    [kind, setKind] = useState(initialKind),
    [home, setHome] = useState(''),
    [, update] = useState(0);
  const refresh = () => update((n) => n + 1);
  const m = sea(s),
    map = ocean(s),
    ports = m.buildings.filter((b) => b.kind === 'Harbor'),
    yards = m.buildings.filter((b) => b.kind === 'Shipyard');
  const underway = m.ships.filter((v) => v.phase === 'sailing').length;
  const previous = React.useRef(underway);
  React.useEffect(() => {
    if (underway > previous.current) soundEngine.playShipHorn();
    previous.current = underway;
  }, [underway]);
  const homes = ports.filter((b) => !b.tropical),
    away = ports.filter((b) => b.tropical);
  const current = homes.find((b) => b.id === home) || homes[0];
  const cell = point && terrain(s, point.x, point.y),
    selected = point && m.buildings.find(b => contains(areaOf(b), point.x, point.y));
  const stations = Object.values(s.buildings).filter(
    (b) => b.defId === 'train_station' && b.constructionProgress >= 1,
  );
  const unlocked = (tech: string) => s.unlockedTechs.includes(tech);
  const act = (msg = '') => {
    if (msg) soundEngine.playError();
    setError(msg);
    recomputeGlobalStock(s);
    refresh();
  };
  const go = (p: Point, id = '', zoom = 1) => {
    stopCamera(camera);
    follow(id);
    Object.assign(camera, { x: p.x, y: p.y, zoom });
    select({ x: Math.round(p.x), y: Math.round(p.y) });
    setError('');
  };
  const shore = map.east
    .map((x, y) => ({ x, y }))
    .filter(
      (p) =>
        p.x >= 0 &&
        isTileOwned(s, p.x, p.y) &&
        !s.tiles[p.y * s.width + p.x].buildingId &&
        !m.buildings.some((b) => contains(areaOf(b),p.x,p.y)),
    );
  const landing = () => {
    for (const dy of [0,-1,1,-2,2,-3,3,-4,4,-5,5,-6]) {
      const y = map.center + dy, x = map.rows[y].west;
      if (!planSite(s,x,y,'Harbor').error) return { x, y };
    }
    return { x: map.x, y: map.center };
  };
  const newRoute = (source?: Route) => {
    if (!homes.length || !away.length) return act('Build a harbor on each shore first');
    const id = 'route' + s.nextEntityNum++;
    m.routes.push(
      source
        ? { ...structuredClone(source), id, name: source.name + (lang === 'sv' ? ' kopia' : ' copy'), paused: true }
        : {
            id,
            name: (lang === 'sv' ? 'Rutt ' : 'Pacific ') + (m.routes.length + 1),
            from: homes[0].id,
            to: away[0].id,
            out: [{ item: 'steel', qty: 100, reserve: 0 }],
            back: [],
            minimum: 10,
            wait: 60,
            auto: false,
            paused: false,
            reserve: 0,
            refuel: true,
            priority: false,
          },
    );
    setTab('Routes');
    act();
  };
  const goal = [
    [
      (s.producedLifetime.marine_fuel || 0) >= 100,
      'Select Marine Fuel at an Oil Refinery. Produce 100 units.',
    ],
    [homes.length, 'Acquire an eastern coastal sector. Build a harbor on a gold marker.'],
    [yards.length, 'Build a shipyard on a second gold marker.'],
    [m.ships.length, 'Commission a small ship under Ports.'],
    [m.discovered, 'Research Overseas Expansion and launch a survey from Fleet.'],
    [away.length, 'Select Landing and build a harbor on Tropica.'],
    [m.housing, 'Build a workers’ house near the landing.'],
    [m.power, 'Start a diesel generator.'],
    [m.deliveries, 'Create a route, assign a ship and dispatch it from Fleet.'],
    [unlocked('forestry'), 'Research Tropical Forestry.'],
    [s.producedLifetime.mahogany_planks, 'Build a lumber mill in a forest and a sawmill.'],
    [unlocked('freight'), 'Hold $1M and research Heavy Industrial Shipping.'],
    [m.routes.some((r) => r.auto), 'Enable automatic departures in Routes.'],
    [m.railSales, 'Return tropical cargo, then forward it to a train in Stock.'],
    [homes.some((b) => b.level >= 2), 'Upgrade a mainland harbor under Ports.'],
    [m.ships.some((v) => v.size === 1), 'Commission a medium ship.'],
    [
      s.producedLifetime.refined_cobalt && s.producedLifetime.tungsten_ingot,
      'Mine cobalt and tungsten, then refine both metals.',
    ],
    [s.producedLifetime.titanium_alloy, 'Produce titanium alloy at an Alloy Foundry.'],
    [m.ships.some((v) => v.size === 2), 'Build a large ship at a level 3 port.'],
    [s.producedLifetime.volcanic_crystal, 'Extract volcanic crystals with a Deep Core Miner.'],
    [s.producedLifetime.quantum_core, 'Develop volcanic energy and manufacture a Quantum Core.'],
  ].find(([done]) => !done)?.[1];
  const def = sites[kind];
  const canRotate = def.width !== def.height && kind !== 'Harbor' && kind !== 'Shipyard';
  const rotation = canRotate && rotated ? 1 : 0;
  const plan = point && !selected && tab === 'Build' ? planSite(s, point.x, point.y, kind, rotation) : null;
  React.useLayoutEffect(() => {
    preview.current = plan;
    return () => { preview.current = null; };
  }, [plan, preview]);
  return (
    <aside
      className="sea-panel absolute right-2 top-12 z-30 w-[345px] max-w-[94%] max-h-[76%] overflow-y-auto rounded-lg border-2 border-line bg-panel text-ice text-xs shadow-2xl p-3"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header className="flex gap-2 items-center text-signal font-bold uppercase">
        <Anchor size={16} />
        {tr('Maritime industry')}
        <button className="ml-auto" onClick={close}>
          <X size={15} />
        </button>
      </header>
      <nav className="flex flex-wrap gap-1 my-2">
        {['Build', 'Ports', 'Fleet', 'Routes', 'Stock'].map((k) => (
          <button
            key={k}
            aria-pressed={tab === k}
            onClick={() => {
              setTab(k);
              act();
            }}
          >
            {tr(k)}
          </button>
        ))}
      </nav>
      <div className="flex flex-wrap gap-1">
        <button
          onClick={() =>
            go(
              { x: map.width / 2, y: map.center },
              '',
              Math.max(
                MIN_ZOOM,
                Math.min(0.2, (window.innerWidth * 0.68) / (32 * (map.width + map.height))),
              ),
            )
          }
        >
          {tr('World')}
        </button>
        <button onClick={() => go({ x: s.width / 2, y: s.height / 2 })}>{tr('Home')}</button>
        <button
          onClick={() =>
            go(
              shore.find(p => !planSite(s,p.x,p.y,kind === 'Shipyard' ? kind : 'Harbor').error) ||
              shore[Math.floor(shore.length / 2)] || {
                x: map.east[Math.floor(s.height / 2)],
                y: Math.floor(s.height / 2),
              },
            )
          }
        >
          {tr('East coast')}
        </button>
        {m.discovered && <button onClick={() => go(landing())}>{tr('Landing')}</button>}
      </div>
      {error && (
        <p role="alert" className="text-signal py-2">
          {tr(error)}
        </p>
      )}
      {tab === 'Build' && (
        <>
          <p className="my-2 text-signal">
            {tr(String(goal || 'Quantum Core manufactured · Maritime objectives complete'))}
          </p>
          <section>
            <strong>Tropica · {m.discovered ? m.owned.length + ' ' + tr('sectors') : tr('Uncharted')}</strong>
            {m.discovered && (
              <p>
                {Math.floor(m.people)} / {m.housing} {tr('residents')} · {m.jobsNeeded} {tr('jobs')} ·{' '}
                {Math.round(m.happiness * 100)}% {tr('satisfaction')}
                <br />
                {m.power} / {m.demand} {tr('MW supplied / needed')} · {Math.round(m.charge)} {tr('MJ stored')}
                <br />
                {lang === 'sv' ? 'Vattenkapacitet' : 'Water capacity'} · {m.waterCapacity ?? 0} {tr('residents')}<br />
                {tr('Food')} {Math.ceil(m.food)}s · {m.island.marine_fuel || 0} {tr('fuel')}
              </p>
            )}
          </section>
          <section>
            <b>{point ? tr('Tile') + ' ' + point.x + ' / ' + point.y : tr('Select a map tile')}</b>
            {cell && m.discovered && (
              <p>
                {cell.coastal ? tr('Coast') + ' · ' : ''}
                {cell.volcano ? (lang === 'sv' ? 'Vulkan · Byggförbud' : 'Volcano · Construction prohibited') : cell.resource ? getItemName(cell.resource, lang) + ' × ' + cell.left : tr('Land')} ·{' '}
                {cell.owned ? (
                  tr('Owned')
                ) : (
                  <button disabled={!cell.adjacent} onClick={() => act(purchase(s, point!.x, point!.y))}>
                    {tr('Buy')} {money(cell.price)}
                  </button>
                )}
              </p>
            )}
            {cell?.owned && !selected && <p className="text-mist">
              {lang === 'sv' ? 'Välj Järnvägsspår och Tågstation under Logistik i byggmenyn.' :
                'Choose Railway Track and Train Station under Logistics in the build menu.'}
            </p>}
            {selected ? (
              <>
                <h3>
                   {name(selected.name)} · {['Harbor','Shipyard'].includes(selected.kind)
                     ? `${areaOf(selected).h}×${areaOf(selected).w}`
                     : `${areaOf(selected).w}×${areaOf(selected).h}`} · {tr(selected.status)}
                  {service.includes(selected.kind) && <small className="block">
                    {lang === 'sv' ? 'Hamnar inom räckhåll' : 'Harbors in range'} · {ports.filter(port => servesPort(selected,port)).map(port => name(port.name)).join(', ') || '—'}
                  </small>}
                </h3>
                {islandRail(selected.kind) && <p>{tr(selected.kind === 'railway'
                  ? 'Lay a continuous line from a freight station to a harbor.'
                  : 'Place beside a producer. Its train carries batches to port, saving 20% of each connected production cycle.')}</p>}
                {selected.output && (
                  <select
                    value={selected.output}
                    onChange={(e) => {
                      selected.output = e.target.value as ItemId;
                      selected.progress = 0;
                      act();
                    }}
                  >
                    {recipes(s, selected).map((p) => (
                      <option key={p.item} value={p.item}>
                        {getItemName(p.item, lang)}
                      </option>
                    ))}
                  </select>
                )}
                {selected.kind !== 'Harbor' && (
                  <button
                    onClick={() => {
                      selected.paused = !selected.paused;
                      act();
                    }}
                  >
                    {selected.paused ? tr('Resume') : tr('Pause')}
                  </button>
                )}
                <button
                  disabled={
                    !!(
                      busyRail(selected,m.buildings) ||
                      used(m, selected.id) ||
                      m.jobs.some((j) => j.yard === selected.id) ||
                      m.ships.some((v) => [v.port, v.target].includes(selected.id)) ||
                      m.routes.some((r) => [r.from, r.to].includes(selected.id))
                    )
                  }
                  onClick={() => {
                    if (confirm(lang === 'sv' ? 'Ta bort ' + name(selected.name) + ' utan återbetalning?' : 'Remove ' + selected.name + ' without refund?')) {
                      m.buildings.splice(m.buildings.indexOf(selected), 1);
                      act();
                    }
                  }}
                >
                  {tr('Remove')}
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between mb-2">
                  <b>{rotation ? def.height : def.width}×{rotation ? def.width : def.height}</b>
                  {canRotate && <button onClick={() => setRotated(!rotated)}>↻ {lang === 'sv' ? 'Rotera' : 'Rotate'}</button>}
                </div>
                <img className="build-model mx-auto mb-2" src={maritimeModelUrl(kind)} alt="" width={96} height={96} />
                <select className="w-full" value={kind} onChange={(e) => { setKind(e.target.value); setRotated(false); setError(''); }}>
                  {menuSites.map(([k, d]) => (
                    <option key={k} value={k}>
                      Era {TECH_MAP[d.tech].era} · {tr(k)}
                      {unlocked(d.tech) ? '' : ' · ' + getTechName(d.tech, lang)}
                    </option>
                  ))}
                </select>
                <p>
                  {tr({
                    'Cargo Warehouse': 'Adds 10% handling speed.',
                    'Cargo Crane': 'Adds 25% handling speed.',
                    'Automated Cargo Terminal': 'Adds 75% handling speed.',
                    'Harbor Fuel Depot': 'Refuel for four legs instead of two.',
                    'Small Diesel Generator': 'Uses 1 Marine Fuel per minute.',
                    'Industrial Fuel Generator': 'Uses 3 Marine Fuel per minute.',
                    'Advanced Energy Storage Facility': 'Stores 18,000 MJ of surplus power.',
                    'Water Supply Station': 'Supplies up to 100 residents at full power.',
                    'Food Distribution Center': 'Requires bread to improve happiness.',
                    'Medical Center': 'Healthcare depends on the water supply.',
                  }[kind] || '')}
                  {service.includes(kind) && <span> {lang === 'sv' ? 'Räckvidd till hamn' : 'Harbor range'} · {PORT_RADIUS} {lang === 'sv' ? 'rutor' : 'tiles'}</span>}
                </p>
                <p>
                  {def.where === 'tropic'
                    ? 'Tropica'
                    : def.where === 'home'
                      ? tr('Mainland')
                      : tr('Either island')}{' '}
                  · {def.mw} MW · {def.workers} {tr('tropical jobs')}
                  <br />
                  {list(def.bill)}
                </p>
                {processes
                  .filter((p) => p.site === kind)
                  .map((p) => (
                    <p key={p.item}>
                      {list(p.input)} → {p.qty} {getItemName(p.item, lang)} / {p.seconds}s
                    </p>
                  ))}
                {plan && service.includes(kind) && !ports.some(port =>
                  distanceSquared(areaOf(port),plan.area) <= PORT_RADIUS ** 2
                ) && <p className="text-signal">{lang === 'sv' ? 'Ingen hamn inom räckhåll. Byggnaden ger ingen bonus här ännu.' : 'No harbor in range. This building will have no effect here yet.'}</p>}
                {plan?.error && <p className="text-signal">{tr(plan.error)}</p>}
                <button
                  disabled={!point || !!plan?.error || !unlocked(def.tech)}
                  onClick={() => act(build(s, point!.x, point!.y, kind, rotation))}
                >
                  {tr('Build')} · {money(def.price)}
                </button>
                {cell?.owned && !cell.volcano &&
                  keys(def.bill).some((k) => (m.island[k] || 0) < def.bill[k]!) &&
                  m.routes.map((r) => (
                    <button key={r.id} onClick={() => act(requestMaterials(s, def.bill, r))}>
                      {tr('Request materials via')} {r.name}
                    </button>
                  ))}
              </>
            )}
          </section>
        </>
      )}
      {tab === 'Ports' && (
        <>
          {!ports.length && tr('Choose Build to place your first harbor.')}
          {ports.map((b) => (
            <section key={b.id}>
              <input
                value={name(b.name)}
                onChange={(e) => {
                  b.name = e.target.value;
                  refresh();
                }}
              />
              <button onClick={() => go(b)}>{tr('Locate')}</button>
              <p>
                {b.tropical ? 'Tropica' : tr('Home')} · {tr('Lv')} {b.level} · {used(m, b.id)}/{slots[b.level]} {tr('slots')}
                · {docks[b.level]} {tr('docks')} · {handling[b.level]}×
              </p>
              {b.level < 5 && (
                <button onClick={() => act(upgradePort(s, b))}>
                  {tr('Upgrade')} · {money(250000 * b.level ** 2)} + {100 * b.level} {tr('steel')}
                </button>
              )}
            </section>
          ))}
          {yards.map((y) => (
            <section key={y.id}>
              <b>{name(y.name)} · {tr('Home berth')}</b>
              <select value={current?.id || ''} onChange={(e) => setHome(e.target.value)}>
                {homes.map((b) => (
                  <option key={b.id} value={b.id}>
                    {name(b.name)}
                  </option>
                ))}
              </select>
              {sizes.map((d, i) => (
                <div className="my-2" key={i}>
                  <button
                    disabled={!current || !unlocked(d.tech)}
                    onClick={() => act(commission(s, y, current, i))}
                  >
                    {tr(d.name)} · {money(d.price)} · {d.seconds / 60} min
                  </button>
                  <svg width="104" height="32" viewBox="0 0 104 32" aria-label={tr(d.name) + (lang === 'sv' ? ' fraktfartyg' : ' cargo ship')}>
                    <path d={'M3 19 H' + (61 + 20 * i) + ' l-9 10 H10Z'} fill="#83969e" />
                    <path d="M7 18V7H21V18Z" fill="#ecddc4" />
                    <path d="M9 10h10" stroke="#262f37" strokeWidth="3" />
                    {Array.from({ length: 3 + i * 2 }, (_, j) => (
                      <rect
                        key={j}
                        x={24 + j * 10}
                        y={11 - i * 3}
                        width={9}
                        height={7 + i * 3}
                        fill={['#be6436', '#daab49', '#46848d'][j % 3]}
                      />
                    ))}
                  </svg>
                  <p>
                    {tr('Lv')} {i + 1} · {d.capacity} {tr('units')} · {d.fuel} {tr('fuel')} · {d.time}s<br />
                    {list(d.bill)}
                  </p>
                  {keys(d.bill).map((k) => {
                    const missing = d.bill[k]! - breakdown(s, k).home;
                    return missing > 0 ? (
                      <span className="text-signal" key={k}>
                        −{missing} {getItemName(k, lang)}{' '}
                      </span>
                    ) : null;
                  })}
                </div>
              ))}
              {m.jobs
                .filter((j) => j.yard === y.id)
                .map((j, i) => (
                  <div key={i}>
                    {tr(sizes[j.size].name)} → {name(ports.find((b) => b.id === j.home)?.name || '')} ·{' '}
                    {Math.ceil(j.time)}s
                    <progress max={sizes[j.size].seconds} value={sizes[j.size].seconds - j.time} />
                    <button onClick={() => act(cancelJob(s, j))}>
                      {tr('Cancel · recover')} {Math.floor((j.time * 100) / sizes[j.size].seconds)}% {tr('unused')}
                    </button>
                  </div>
                ))}
            </section>
          ))}
        </>
      )}
      {tab === 'Fleet' && (
        <>
          {!m.ships.length && tr('Build a ship at a shipyard under Ports.')}
          {m.ships.map((v) => {
            const a = stats(v),
              idle = v.phase === 'idle',
              at = ports.find((b) => b.id === v.port);
            return (
              <section key={v.id}>
                <input
                  value={name(v.name)}
                  onChange={(e) => {
                    v.name = e.target.value;
                    refresh();
                  }}
                />
                <button onClick={() => go(position(s, v), v.id)}>{tr('Follow')}</button>
                <p>
                  {tr(v.status)} · {at ? name(at.name) : tr('Survey')}{' '}
                  {v.target ? '→ ' + name(ports.find((b) => b.id === v.target)?.name || 'Tropica') : ''} ·{' '}
                  {Math.ceil(v.time)}s<br />
                  {sum(v.cargo)} / {a.capacity} {tr('units')} · {v.tank} {tr('fuel')} · {a.fuel} {tr('per leg')}
                  <br />
                  {list(v.cargo)}
                </p>
                {!m.discovered && !v.size && (
                  <button disabled={!idle} onClick={() => act(explore(s, v))}>
                    {tr('Survey · $5M + 2,500 RP + 500 steel, 250 logs, 100 fuel')}
                  </button>
                )}
                <select
                  disabled={!idle}
                  value={v.route}
                  onChange={(e) => {
                    v.route = e.target.value;
                    v.wait = 0;
                    v.depart = false;
                    act();
                  }}
                >
                  <option value="">{tr('Unassigned')}</option>
                  {m.routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!idle || !v.route}
                  onClick={() => {
                    v.depart = true;
                    act();
                  }}
                >
                  {tr('Depart')}
                </button>
                <button disabled={!idle} onClick={() => act(refuel(s, v))}>
                  {tr('Refuel')}
                </button>
                {idle && at && at.id !== v.home && (
                  <button
                    disabled={used(m, at.id) >= slots[at.level] || v.tank < 2 * a.fuel}
                    onClick={() => {
                      v.home = at.id;
                      act();
                    }}
                  >
                    {tr('Transfer home here')}
                  </button>
                )}
                {idle && v.home !== v.port && (
                  <button onClick={() => act(recover(s, v))}>
                    {tr('Tow home')} · {money(150000 * (v.size + 1))} · {a.seconds * 3}s
                  </button>
                )}
                {idle && v.home === v.port && (
                  <button
                    onClick={() => {
                      if (confirm(tr('Retire ship without refund?'))) {
                        m.ships.splice(m.ships.indexOf(v), 1);
                        act();
                      }
                    }}
                  >
                    {tr('Retire')}
                  </button>
                )}
                <details>
                  <summary>
                    {tr('Upgrades')} · {a.seconds}s / {a.speed.toFixed(0)} {tr('units per second')}
                  </summary>
                  {modules.map((k) => {
                    const l = v.up[k],
                      next = stats({ ...v, up: { ...v.up, [k]: l + 1 } });
                    return (
                      <button key={k} disabled={!idle || l >= 3} onClick={() => act(upgrade(s, v, k))}>
                        {tr(k)} {l}{' '}
                        {l < 3
                          ? '→ ' +
                            (l + 1) +
                            ' · ' +
                            money(100000 * (l + 1)) +
                            ' + ' +
                            [tr('5 machinery'), tr('15 titanium alloy'), tr('1 core')][l] +
                            ' · ' +
                            next.seconds +
                            's / ' +
                            next.capacity +
                            ' ' + tr('units') + ' / ' +
                            next.fuel +
                            ' ' + tr('fuel') + ' / ' +
                            next.speed.toFixed(0) +
                            (lang === 'sv' ? ' enh/s' : ' u/s')
                          : 'MAX'}
                      </button>
                    );
                  })}
                </details>
              </section>
            );
          })}
        </>
      )}
      {tab === 'Routes' && (
        <>
          <button onClick={() => newRoute()}>{tr('+ New route')}</button>
          <p>{tr('Assign ships in Fleet. Cargo loads in list order. Set quantity and local reserve.')}</p>
          {m.routes.map((r) => {
            const assigned = m.ships.filter((v) => v.route === r.id);
            return (
              <section key={r.id}>
                <input
                  value={r.name}
                  onChange={(e) => {
                    r.name = e.target.value;
                    refresh();
                  }}
                />
                <button
                  onClick={() => {
                    r.paused = !r.paused;
                    refresh();
                  }}
                >
                  {r.paused ? tr('Resume') : tr('Pause')}
                </button>
                <p>{assigned.map((v) => name(v.name) + ' · ' + tr(v.status)).join(', ') || tr('No ships assigned')}</p>
                {(['from', 'to'] as const).map((k) => (
                  <div key={k}>
                    <select
                      disabled={!!assigned.length}
                      value={r[k]}
                      onChange={(e) => {
                        r[k] = e.target.value;
                        refresh();
                      }}
                    >
                      {(k === 'from' ? homes : away).map((b) => (
                        <option key={b.id} value={b.id}>
                          {name(b.name)}
                        </option>
                      ))}
                    </select>
                    <b>{k === 'from' ? tr('Outbound') : tr('Return')}</b>
                    {orders(k === 'from' ? r.out : r.back, refresh, lang)}
                  </div>
                ))}
                <div>
                  Min %{' '}
                  {numberField(
                    r.minimum,
                    (n) => {
                      r.minimum = n;
                      refresh();
                    },
                    100,
                  )}{' '}
                  {tr('Wait sec')}{' '}
                  {numberField(r.wait, (n) => {
                    r.wait = n;
                    refresh();
                  })}
                </div>
                <div>
                  {tr('Keep fuel')}{' '}
                  {numberField(r.reserve, (n) => {
                    r.reserve = n;
                    refresh();
                  })}
                </div>
                {(['auto', 'refuel', 'priority'] as const).map((k, i) => (
                  <label className="block" key={k}>
                    <input
                      type="checkbox"
                      checked={r[k]}
                      disabled={k === 'auto' && !unlocked('freight')}
                      onChange={() => {
                        r[k] = !r[k];
                        refresh();
                      }}
                    />{' '}
                    {
                      [
                        tr('Repeat automatically · Era 10'),
                        tr('Automatic refueling'),
                        tr('Depart on first priority'),
                      ][i]
                    }
                  </label>
                ))}
                <button onClick={() => newRoute(r)}>{tr('Duplicate')}</button>
                <button
                  disabled={assigned.some((v) => v.phase !== 'idle')}
                  onClick={() => {
                    assigned.forEach((v) => {
                      v.route = '';
                      v.depart = false;
                    });
                    m.routes.splice(m.routes.indexOf(r), 1);
                    act();
                  }}
                >
                  {tr('Delete')}
                </button>
              </section>
            );
          })}
        </>
      )}
      {tab === 'Stock' && (
        <>
          <p>
            {lang === 'sv' ? 'Under Ekonomi ser du var varorna finns. Skicka importen till en tågstation på huvudön nedan.' : 'See totals by location in Economy. Forward imports to a mainland station below.'}
          </p>
          {keys(m.home).map((k) => (
            <section key={k}>
              <ItemIcon itemId={k} />
              {getItemName(k, lang)} × {m.home[k]}
              {stations.map((b) => (
                <button
                  key={b.id}
                  onClick={() => {
                    const qty = Math.min(m.home[k] || 0, b.storageLimit - sum(b.storageInventory));
                    if (qty <= 0) return act('Station full');
                    add(m.home, k, -qty);
                    add(b.storageInventory, k, qty);
                    act();
                  }}
                >
                  → {tr('Rail')} {b.x},{b.y}
                </button>
              ))}
            </section>
          ))}
          <section>Tropica · {list(m.island)}</section>
        </>
      )}
    </aside>
  );
}
