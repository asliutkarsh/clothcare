import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { deleteTrip, packPieces, removeEntry, setPacking, setTripDay } from '../data/actions';
import { fromDay, today } from '../data/days';
import type { Day, PackItem } from '../data/types';
import { Modal, useDialogs } from '../components/dialog';
import { LookDialog, PiecePicker, planForTrip, TripDialog } from '../components/dialogs';
import { Pill, Pop, Row, Rows } from '../components/motion';
import { Page } from '../components/shell';
import { Badge, Bar, Button, Chip, Chips, Empty, Field, Head, Icon, IconButton, LookPic, MoreLink, useBack } from '../components/ui';
import { dayMonth, inDays, lookName, plural, range, weekday, weekdayLong } from '../lib/format';
import { lookPieces, useData, useWide } from '../lib/store';
import { skyIcon, skyWord, useWeather } from '../lib/weather';
import { packedOf } from './Trips';

export default function TripScreen() {
  const { id = '' } = useParams();
  const d = useData();
  const wide = useWide();
  const go = useNavigate();
  const back = useBack('/trips');
  const [q, setQ] = useSearchParams();
  const { open, attempt, confirm, toast } = useDialogs();
  const [kind, setKind] = useState('All');
  const [extra, setExtra] = useState('');
  const t = d.trips.find((x) => x.id === id);
  const weather = useWeather(t?.place);
  if (!t) return <Page slug="trip" title="Trip" back={{ to: '/trips', label: 'Trips' }}><Empty icon="plane" title="This trip isn’t here" action={<Button to="/trips">Open trips</Button>}>It may have been deleted.</Empty></Page>;

  const tab = q.get('show') === 'packing' ? 'packing' : 'days';
  const looks = t.days.filter((x) => d.byDay.has(x.day)).length, done = packedOf(t);
  const groupOf = (p: PackItem) => { const piece = p.pieceId && d.piece.get(p.pieceId); return !piece ? 'Essentials' : /shoe|boot/i.test(piece.category) ? 'Shoes' : /access|bag/i.test(piece.category) ? 'Accessories' : 'Clothes'; };
  const groups = ['Clothes', 'Shoes', 'Accessories', 'Essentials'].map((g) => ({ g, items: t.packing.filter((p) => groupOf(p) === g) })).filter((x) => x.items.length);
  const wet = t.days.filter((x) => (weather?.days[x.day]?.rain ?? 0) >= 50);
  const choose = (day: Day) => open(<LookDialog mode="plan" day={day} onPick={(oid) => void attempt(async () => { await planForTrip(t, day, d.outfit.get(oid)!); open(null); toast(`${d.outfit.get(oid)!.name} planned. Its pieces are on the packing list.`); })} />);
  const tick = (p: PackItem) => attempt(() => setPacking(t.id, (v) => v.map((x) => (x.id === p.id ? { ...x, packed: !x.packed } : x))));
  const drop = (p: PackItem) => attempt(async () => { const at = t.packing.indexOf(p); await setPacking(t.id, (v) => v.filter((x) => x.id !== p.id)); toast(`${p.label} removed.`, () => setPacking(t.id, (v) => v.toSpliced(at, 0, p))); });
  const add = () => { const label = extra.trim(); if (label) void attempt(() => setPacking(t.id, (v) => [...v, { id: crypto.randomUUID(), label, packed: false }])); setExtra(''); };
  const fromWardrobe = () => open(<PiecePicker title="What else" accent="comes along?" action="Add to list" have={t.packing.flatMap((p) => p.pieceId ?? [])} onDone={(ids) => packPieces(t.id, ids)} />);
  const remove = async () => { if (await confirm({ title: `Delete ${t.name || t.city}?`, body: 'The packing list and day notes go. Looks planned on the calendar stay.', action: 'Delete', danger: true }) && await attempt(() => deleteTrip(t.id))) { back(); toast('Trip deleted.'); } };
  const edit = () => open(<TripDialog trip={t} />);

  const days = (
    <section className="itin">
      {wide && <div className="itin-head"><h2 className="sec-title">Day by day<small>{plural(t.days.length, 'day')} · {looks} planned</small></h2><MoreLink to={`/calendar?day=${t.start}`}>Open calendar</MoreLink></div>}
      <div className="days">{t.days.map((x) => {
        const list = d.byDay.get(x.day) ?? [], e = list.at(-1), w = weather?.days[x.day], pieces = e ? lookPieces(e.pieceIds, d) : [];
        return (
          <div className={`dayrow${x.day === today() ? ' now' : ''}`} key={x.day}>
            <div className="daydate"><span className="dw">{weekday(x.day)}</span><b>{fromDay(x.day).getDate()}</b><span className="dm">{dayMonth(x.day).split(' ')[1]}</span></div>
            <div className="daymain">
              <button type="button" className="daytitle-row" aria-label={`Edit ${x.title || weekdayLong(x.day)}`} onClick={() => open(<DayNote tripId={t.id} day={x.day} title={x.title} note={x.note} />)}><h3 className="daytitle">{x.title || weekdayLong(x.day)}</h3><Icon name="edit" /></button>
              {(w || x.note) && <p className="daymeta">{[w && `${w.min}–${w.max}°C, ${skyWord(w.code).toLowerCase()}`, x.note].filter(Boolean).join(' · ')}</p>}
              {e ? <div className="daylook"><i /><b>{lookName(e, d.outfit, d.piece)}</b><button type="button" className="linkish" onClick={() => choose(x.day)}>Change</button>{e.kind === 'planned' && <button type="button" className="linkish" onClick={() => void attempt(() => removeEntry(e.id))}>Remove</button>}</div> : <button type="button" className="pickday" onClick={() => choose(x.day)}><Icon name="plus" />Choose a look</button>}
            </div>
            <div className="dayimg strip2">{e ? <LookPic pieces={pieces} /> : <Icon name={w ? skyIcon(w.code) : 'shirt'} />}</div>
          </div>
        );
      })}</div>
      {weather && <div className="itin-note"><Icon name={wet.length ? 'rain' : 'cloud-sun'} /><span>{wet.length ? <><b>Rain likely</b> on {wet.map((x) => weekday(x.day)).join(', ')}. Pack a layer that can take it.</> : t.days.some((x) => weather.days[x.day]) ? <><b>No rain expected</b> on the days we can see so far.</> : <>The forecast appears within 16 days of the trip.</>}</span></div>}
    </section>
  );
  const pack = (
    <aside className="pack">
      <div className="sec-head"><span className="mono">Packing list</span>{t.packing.length > 0 && <Pop on={done === t.packing.length}><Badge tone={done === t.packing.length ? 'clean' : 'neutral'} dot>{done === t.packing.length ? 'All packed' : `${t.packing.length - done} to go`}</Badge></Pop>}</div>
      <h2>{t.packing.length ? <>Everything, <em>{plural(t.packing.length, 'thing')}.</em></> : <>Nothing on the list <em>yet.</em></>}</h2>
      {t.packing.length > 0 && <div className="pack-progress"><div className="pack-top"><span><b>{done} of {t.packing.length}</b> packed</span></div><div className="pack-bar"><Bar value={(done / t.packing.length) * 100} /></div></div>}
      {groups.length > 1 && <Chips><Chip pill="pack" on={kind === 'All'} count={t.packing.length} onClick={() => setKind('All')}>All</Chip>{groups.map(({ g, items }) => <Chip key={g} pill="pack" on={kind === g} count={items.length} onClick={() => setKind(g)}>{g}</Chip>)}</Chips>}
      <div className="pack-list">{groups.filter(({ g }) => kind === 'All' || kind === g || !groups.some((x) => x.g === kind)).map(({ g, items }) => <div key={g}><div className="pgroup">{g}</div><Rows>{items.map((p) => (
        <Row key={p.id}><div className="chkrow" data-checked={p.packed}><button type="button" className="chk" role="checkbox" aria-checked={p.packed} onClick={() => void tick(p)}><span className="chkbox">{p.packed && <span className="chkmark"><Icon name="check" /></span>}</span><span className="chkbody"><span className="chklabel">{p.label}</span>{p.detail && <span className="chkdetail">{p.detail}</span>}</span></button><button type="button" className="chkx" aria-label={`Remove ${p.label}`} onClick={() => void drop(p)}><Icon name="x" /></button></div></Row>
      ))}</Rows></div>)}</div>
      <form className="pack-add" onSubmit={(e) => { e.preventDefault(); add(); }}><input value={extra} maxLength={60} placeholder="Add something else" aria-label="Add something else" enterKeyHint="done" onChange={(e) => setExtra(e.target.value)} /><IconButton icon="plus" size="sm" label="Add" type="submit" /></form>
      {wide && <div className="pack-foot"><span className="mono">From your wardrobe</span><Button size="sm" tone="outline" onClick={fromWardrobe}>Add pieces</Button></div>}
    </aside>
  );
  const open1 = t.days.find((x) => !d.byDay.has(x.day))?.day;
  return (
    <Page slug="trip" title={t.name || t.city} back={{ to: '/trips', label: 'Trips' }} actions={<IconButton icon="edit" tone="ghost" label="Edit trip" onClick={edit} />}
      foot={tab === 'packing' ? <Button size="lg" onClick={fromWardrobe}>Add from wardrobe</Button> : open1 ? <Button size="lg" onClick={() => choose(open1)}>Choose a look for {weekday(open1)}</Button> : <Button size="lg" onClick={() => setQ({ show: 'packing' }, { replace: true })}>Open packing list</Button>}>
      <Head kicker={wide ? `Trip · ${t.city} · ${inDays(t.start)}` : t.city} title={t.name || t.city} sub={`${range(t.start, t.end)}, ${looks} of ${plural(t.days.length, 'day')} planned`}>{wide && <><Button tone="outline" onClick={edit}>Edit trip</Button>{open1 ? <Button arrow onClick={() => choose(open1)}>Choose a look</Button> : <Button arrow tone="outline" onClick={() => void go('/outfits/new')}>Build a look</Button>}</>}</Head>
      {wide ? <div className="content">{days}{pack}</div> : <><div className="ttabs" role="tablist" data-active={tab}>{(['days', 'packing'] as const).map((k) => <button key={k} type="button" role="tab" data-t={k} aria-selected={tab === k} onClick={() => setQ(k === 'days' ? {} : { show: k }, { replace: true })}>{tab === k && <Pill id="trip" />}{k === 'days' ? 'Days' : 'Packing'}</button>)}</div>{tab === 'days' ? days : pack}</>}
      <SectionEnd onDelete={() => void remove()} />
    </Page>
  );
}
const SectionEnd = ({ onDelete }: { onDelete: () => void }) => <button type="button" className="danger-link" onClick={onDelete}>Delete this trip</button>;

function DayNote({ tripId, day, title, note }: { tripId: string; day: Day; title?: string; note?: string }) {
  const { attempt, close } = useDialogs();
  const [a, setA] = useState(title ?? ''), [b, setB] = useState(note ?? '');
  const save = () => attempt(async () => { await setTripDay(tripId, day, { title: a.trim() || undefined, note: b.trim() || undefined }); close(); });
  return <Modal kicker={`${weekdayLong(day)} ${dayMonth(day)}`} title="What’s the" accent="plan?" foot={<><span /><Button onClick={() => void save()}>Save</Button></>}><Field label="Title" value={a} maxLength={60} placeholder="Old town walk" autoFocus onChange={(e) => setA(e.target.value)} /><Field label="Note" value={b} maxLength={160} placeholder="Dinner at eight, lots of walking" onChange={(e) => setB(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void save(); }} /></Modal>;
}
