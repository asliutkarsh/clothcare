import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Link, useSearchParams } from 'react-router';
import { finishWash, setCare } from '../data/actions';
import { sortWash, type WashLoad } from '../data/care';
import { washEvery } from '../data/rules';
import type { Piece } from '../data/types';
import { useDialogs } from '../components/dialog';
import { LookDialog } from '../components/dialogs';
import { DryStrip, useMended } from '../components/learn';
import { Count, Row, Rows } from '../components/motion';
import { Page } from '../components/shell';
import { Badge, Button, Empty, Head, Icon, LaundryRow, LookPic, MoreLink, type IconName } from '../components/ui';
import { addDays, toDay, today } from '../data/days';
import { agoText, plural } from '../lib/format';
import { lookPieces, useData, useWide } from '../lib/store';
import { useWeather } from '../lib/weather';

export default function Laundry() {
  const d = useData();
  const wide = useWide();
  const { attempt, toast } = useDialogs();
  const weather = useWeather(d.settings.place), mended = useMended();
  const mend = d.pieces.filter((p) => p.mend && !p.away).sort((a, b) => a.mend!.on.localeCompare(b.mend!.on));
  const [q, setQ] = useSearchParams();
  const [off, setOff] = useState<string[]>([]);
  const lane = (s: Piece['status']) => d.home.filter((p) => p.status === s).sort((a, b) => (d.wears.get(b.id)?.last ?? '').localeCompare(d.wears.get(a.id)?.last ?? ''));
  const dirty = lane('dirty'), press = lane('press'), clean = lane('clean');
  // Worn, with wears to go before they're due. They can fill up a load.
  const every = (p: Piece) => washEvery(p, d.settings), worn = (p: Piece) => d.unwashed.get(p.id) ?? 0;
  const soon = d.settings.autoCare ? clean.filter((p) => worn(p) > 0 && every(p) > 1).sort((a, b) => every(a) - worn(a) - (every(b) - worn(b))) : [];
  const [also, setAlso] = useState<string[]>([]);
  const chosen = [...dirty.filter((p) => !off.includes(p.id)), ...soon.filter((p) => also.includes(p.id))];
  const loads = useMemo(() => sortWash(dirty), [d]);
  const load = d.loads.find((l) => l.id === q.get('done'));

  if (load) return <Washed ids={load.pieceIds} litres={load.litres} />;
  if (!d.pieces.length) return <Page slug="laundry" title="Laundry"><Head kicker="Laundry room" title="The wash," accent="sorted." /><Empty icon="wash" title="Nothing to wash yet" action={<Button arrow to="/wardrobe/new">Add a piece</Button>}>Pieces land here after you log wearing them.</Empty></Page>;

  const wash = () => attempt(async () => { const id = await finishWash(chosen.map((p) => p.id)); setOff([]); setAlso([]); setQ({ done: id }); });
  const pressed = (ps: Piece[]) => attempt(async () => { const undo = await setCare(ps.map((p) => p.id), 'clean'); toast(`${ps.length === 1 ? ps[0].name : plural(ps.length, 'piece')} pressed and ready.`, undo); });
  const washRow = (p: Piece) => <Row key={p.id}><LaundryRow piece={p} checked={!off.includes(p.id)} onToggle={() => setOff((v) => (v.includes(p.id) ? v.filter((x) => x !== p.id) : [...v, p.id]))} /></Row>;
  const top = clean.slice(0, wide ? 6 : 0);
  const laneBox = (kind: string, icon: IconName, title: string, count: number, sub: string, body: React.ReactNode, foot?: React.ReactNode) => (
    <section className={`lane ${kind}`}><div className="lane-head"><div className="lane-title"><span className="lane-ic"><Icon name={icon} /></span><h3>{title}</h3><span className="lane-count">{count}</span></div></div><p className="lane-sub">{sub}</p>{body}{foot && <div className="lane-foot">{foot}</div>}</section>
  );
  return (
    <Page slug="laundry" title="Laundry">
      <Head kicker={wide ? `Laundry room · ${dirty.length} to wash · ${press.length} to press · ${clean.length} ready` : `${dirty.length} to wash · ${press.length} to press`} title="The wash," accent="sorted." sub={wide ? 'Choose what goes in, follow each piece’s care notes, and mark it done when it’s dry.' : undefined}>
        {!wide && <Badge tone={dirty.length || press.length ? 'dirty' : 'clean'} dot>{dirty.length + press.length ? `${dirty.length + press.length} waiting` : 'All clean'}</Badge>}
      </Head>
      {!wide && <div className="msum"><Link className="tile t-clean" to="/wardrobe?care=clean"><span className="tl">Clean</span><span className="tv"><Count value={clean.length} /></span></Link><Link className="tile t-press" to="/wardrobe?care=press"><span className="tl">To press</span><span className="tv"><Count value={press.length} /></span></Link><Link className="tile t-dirty" to="/wardrobe?care=dirty"><span className="tl">To wash</span><span className="tv"><Count value={dirty.length} /></span></Link></div>}
      {weather && <DryStrip forecast={weather} />}
      {!d.settings.place && dirty.length > 0 && <Link className="askrow" to="/settings#place"><Icon name="sun" /><span>Set your town to see good drying days</span><Icon name="arrow" /></Link>}
      <div className="lanes">
        {laneBox('dirty', 'wash', 'In the wash', dirty.length, loads.length > 1 ? 'Sorted by care label and colour. Do one load, or untick what waits.' : dirty.length ? 'Untick anything that isn’t going in this time.' : 'Nothing waiting.',
          <div className="lane-list">{loads.length > 1 ? loads.map((l) => { const only = chosen.length === l.pieces.length && l.pieces.every((p) => chosen.includes(p)); return (
              <section className="wload" key={l.key} data-on={l.pieces.some((p) => chosen.includes(p))}><div className="wload-head"><i data-shade={l.key.split('-')[0]} /><div><h4>{l.title}</h4><small>{loadNote(l)}</small></div><button type="button" aria-pressed={only} onClick={() => { setAlso([]); setOff(only ? [] : dirty.filter((p) => !l.pieces.includes(p)).map((p) => p.id)); }}>{only ? 'Everything' : 'Only these'}</button></div><Rows>{l.pieces.map(washRow)}</Rows></section>
            ); }) : <Rows>{dirty.map(washRow)}</Rows>}
            {soon.length > 0 && <details className="soonlist" open={!dirty.length}><summary>Room for more? <span>{plural(soon.length, 'piece')} worn, not due yet</span></summary><Rows>{soon.map((p) => <Row key={p.id}><LaundryRow piece={p} checked={also.includes(p.id)} note={every(p) > worn(p) ? `${plural(every(p) - worn(p), 'wear')} to go` : 'Due a wash'} onToggle={() => setAlso((v) => (v.includes(p.id) ? v.filter((x) => x !== p.id) : [...v, p.id]))} /></Row>)}</Rows></details>}</div>,
          dirty.length + chosen.length > 0 && <><span className="mono">About {chosen.length * 12} L of water</span><Button arrow size={wide ? 'sm' : 'md'} disabled={!chosen.length} onClick={() => void wash()}>{chosen.length ? `Washed ${plural(chosen.length, 'piece')}` : 'Choose pieces'}</Button></>)}
        {laneBox('press', 'iron', 'Needs pressing', press.length, press.length ? 'Clean but creased. Tap a piece when it’s done.' : 'Nothing to iron.',
          <div className="lane-list"><Rows>{press.map((p) => <Row key={p.id}><LaundryRow piece={p} onToggle={() => void pressed([p])} /></Row>)}</Rows>
            {mend.length > 0 && <section className="wload mendlist"><div className="wload-head"><span className="mend-ic"><Icon name="scissors" /></span><div><h4>To mend</h4><small>Tap one when it’s fixed</small></div></div><Rows>{mend.map((p) => <Row key={p.id}><LaundryRow piece={p} note={p.mend!.what} onToggle={() => void mended(p)} /></Row>)}</Rows></section>}</div>,
          press.length > 1 && <><span className="mono">{plural(press.length, 'piece')}</span><Button arrow size={wide ? 'sm' : 'md'} tone="outline" onClick={() => void pressed(press)}>Pressed all {press.length}</Button></>)}
        {wide && laneBox('clean', 'shirt', 'Clean and ready', clean.length, 'Ready for the week ahead.', <div className="lane-list"><Rows>{top.map((p) => <Row key={p.id}><LaundryRow piece={p} /></Row>)}</Rows>{clean.length > top.length && <div className="lane-more"><Icon name="checks" />{clean.length - top.length} more in the wardrobe</div>}</div>, <><span className="mono">{clean.length} of {d.home.length}</span><MoreLink to="/wardrobe?care=clean">Open wardrobe</MoreLink></>)}
      </div>
    </Page>
  );
}

const loadNote = (l: WashLoad) => (l.key === 'dry' ? 'These can’t go in at home' : l.key === 'hand' ? 'Cool water and a little soap' : l.key === 'wipe' ? 'A damp cloth will do' : [`Wash at ${l.temp}°`, l.unsure > 0 && (l.unsure === l.pieces.length ? 'no labels, so on the safe side' : `${l.unsure} without a label`)].filter(Boolean).join(', '));

function Washed({ ids, litres }: { ids: string[]; litres: number }) {
  const d = useData();
  const { open, attempt, toast } = useDialogs();
  const pieces = lookPieces(ids, d);
  const press = pieces.filter((p) => p.status === 'press'), fresh = pieces.filter((p) => p.status !== 'press');
  const waiting = d.home.filter((p) => p.status !== 'clean').length, ready = d.home.length - waiting;
  const year = d.loads.filter((l) => l.finishedAt > Date.now() - 365 * 86_400_000);
  const pressed = () => attempt(async () => { await setCare(press.map((p) => p.id), 'clean'); toast('Pressed and ready.'); });
  return (
    <Page slug="washed" title="Laundry done" back={{ to: '/laundry', label: 'Laundry' }} foot={<><Button size="lg" tone="outline" to="/laundry">Laundry</Button><Button size="lg" to="/">Back to today</Button></>}>
      <Head kicker="Laundry room · Done" title="Laundry day," accent="handled." />
      <section className="hero"><div className="hero-copy"><span className="kicker">{waiting ? `${waiting} still waiting` : 'All caught up'}</span><h2>Fresh, folded, <em>back in rotation.</em></h2><p>{plural(pieces.length, 'piece')} washed. {press.length ? `${plural(press.length, 'piece')} ${press.length === 1 ? 'needs' : 'need'} pressing before ${press.length === 1 ? 'it’s' : 'they’re'} ready.` : 'Everything in this load is ready to wear.'}</p><div className="hero-actions"><Button onClick={() => open(<LookDialog mode="plan" day={addDays(today(), 1)} />)}>Plan tomorrow’s look</Button><Link className="hero-link" to="/wardrobe?care=clean">See what’s clean <Icon name="arrow" /></Link></div></div><div className="hero-media strip"><LookPic pieces={pieces} /><Bubbles /><span className="hero-stat"><i />{ready} of {d.home.length} ready to wear</span></div></section>
      <div className="done-grid">
        {fresh.length > 0 && <section className="dcard"><div className="sec-head"><h2 className="sec-title">Washed and fresh<small>{plural(fresh.length, 'piece')}</small></h2><Badge tone="clean" dot>Clean</Badge></div><div className="dlist">{fresh.map((p) => <LaundryRow key={p.id} piece={p} />)}</div></section>}
        {press.length > 0 && <section className="dcard"><div className="sec-head"><h2 className="sec-title">To press<small>{plural(press.length, 'piece')}</small></h2><Badge tone="press" dot>Press</Badge></div><div className="dlist">{press.map((p) => <LaundryRow key={p.id} piece={p} />)}</div><div className="dfoot"><span className="mono">Best done in one go</span><Button size="sm" tone="outline" onClick={() => void pressed()}>Pressed them</Button></div></section>}
        <section className="dcard"><div className="sec-head"><h2 className="sec-title">This load</h2></div>
          <div className="statline"><span className="stat-ic"><Icon name="droplet" /></span><div className="st-txt"><strong>Water</strong><span>Estimate, 12 L a piece</span></div><span className="st-val">{litres} L</span></div>
          <div className="statline"><span className="stat-ic"><Icon name="repeat" /></span><div className="st-txt"><strong>Loads this year</strong><span>{year.length > 1 ? `Before this, ${agoText(toDay(new Date(year.at(-2)!.finishedAt)))}` : 'Your first one here'}</span></div><span className="st-val">{year.length}</span></div>
          <div className="dfoot"><span className="mono">Tracked in insights</span><Button arrow size="sm" tone="outline" to="/insights">View insights</Button></div></section>
      </div>
    </Page>
  );
}

/** A few soap bubbles for a finished load. */
const Bubbles = () => <span className="bubbles" aria-hidden>{Array.from({ length: 14 }, (_, i) => {
  const size = 10 + ((i * 37) % 30);
  return <motion.i key={i} style={{ left: `${(i * 53) % 96}%`, width: size, height: size }} initial={{ y: 40, opacity: 0, scale: 0.4 }} animate={{ y: -260 - ((i * 29) % 90), x: [0, i % 2 ? 14 : -14, 0], opacity: [0, 0.9, 0.9, 0], scale: 1 }} transition={{ duration: 2.2 + ((i * 17) % 12) / 10, delay: (i % 7) * 0.13, ease: 'easeOut' }} />;
})}</span>;
