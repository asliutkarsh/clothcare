import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useNavigate, useSearchParams } from 'react-router';
import { logWear, removeEntry } from '../data/actions';
import { addDays, today } from '../data/days';
import { useDialogs, useGuard } from '../components/dialog';
import { matches, PickGrid, SearchBox } from '../components/dialogs';
import { PhotoButtons } from '../components/diary';
import { Page } from '../components/shell';
import { Button, Chip, Chips, Empty, Head, Icon, Pic, useBack } from '../components/ui';
import { dayMonth, nearDay, plural } from '../lib/format';
import { takeIncoming } from '../lib/shared';
import { useAi } from '../lib/ai';
import { readPhoto, toShot, type Shot } from '../lib/photos';
import { readWorn } from '../lib/readers';
import { lookPieces, useData, useWide } from '../lib/store';

/** Logs a day from a photo: take it, then tick what is in it. */
export default function Snap() {
  const d = useData();
  const wide = useWide();
  const go = useNavigate();
  const back = useBack('/calendar');
  const [q] = useSearchParams();
  const { attempt, toast } = useDialogs();
  const asked = q.get('day') ?? '';
  const [day, setDay] = useState(/^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= today() ? asked : today());
  const [shot, setShot] = useState<Shot>();
  const [ids, setIds] = useState<string[]>([]);
  const [cat, setCat] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const leaving = useGuard(!!shot || ids.length > 0);
  const read = (file: File) => attempt(async () => { setBusy(true); try { setShot(toShot(await readPhoto(file))); setOthers([]); } finally { setBusy(false); } });
  // A photo shared from another app comes along.
  const once = useRef(false);
  useEffect(() => { if (once.current) return; once.current = true; const [file] = takeIncoming(); if (file) void read(file); }, []);

  // What is planned that day comes first, then what was worn lately.
  const planned = new Set((d.byDay.get(day) ?? []).flatMap((e) => e.pieceIds)), last = (id: string) => d.wears.get(id)?.last ?? '';
  const cats = [...new Set(d.home.map((p) => p.category))];
  const list = d.home.filter((p) => (!cat || p.category === cat) && matches(p, query)).sort((a, b) => +planned.has(b.id) - +planned.has(a.id) || last(b.id).localeCompare(last(a.id)) || a.name.localeCompare(b.name));
  const pieces = lookPieces(ids, d);
  const toggle = (id: string) => setIds((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
  // The same pieces as a saved look count as that look.
  const saved = d.outfits.find((o) => !o.draft && o.pieceIds.length === ids.length && o.pieceIds.every((x) => ids.includes(x)));
  const smart = useAi();
  const [looking, setLooking] = useState(false), [others, setOthers] = useState<string[]>([]);
  const find = () => attempt(async () => {
    if (!smart || !shot) return;
    setLooking(true);
    try {
      const got = await readWorn(smart, shot, [...d.home].sort((a, b) => +planned.has(b.id) - +planned.has(a.id) || last(b.id).localeCompare(last(a.id))));
      setOthers(got.others);
      const fresh = got.ids.filter((x) => !ids.includes(x)), was = ids;
      if (!got.ids.length) throw new Error('None of your pieces were recognised. Tick them yourself, or try a photo that shows the whole look.');
      if (!fresh.length) return toast('That’s what you already ticked.');
      setIds([...ids, ...fresh]);
      toast(`Ticked ${plural(fresh.length, 'piece')}. Is that right?`, () => setIds(was));
    } finally { setLooking(false); }
  });
  const save = () => attempt(async () => {
    if (!ids.length) throw new Error('Tick what you’re wearing first.');
    setBusy(true);
    try {
      const had = d.byDay.get(day)?.some((e) => e.kind === 'worn');
      const id = await logWear(day, saved ? { outfitId: saved.id } : { pieceIds: ids }, shot && { type: shot.type, data: shot.data });
      leaving();
      void go(`/calendar?day=${day}`, { replace: true });
      toast(`${saved?.name ?? plural(ids.length, 'piece')} logged${day === today() ? '' : ` for ${nearDay(day)}`}.`, had ? undefined : () => removeEntry(id));
    } finally { setBusy(false); }
  });
  const label = busy ? 'Working…' : ids.length ? `Log ${saved?.name ?? plural(ids.length, 'piece')}` : 'Log it';
  if (!d.home.length) return <Page slug="snap" title="Outfit diary" back={{ to: '/calendar', label: 'Outfit diary' }}><Empty icon="camera" title="Add your clothes first" action={<Button arrow to="/wardrobe/new/many">Add your clothes</Button>}>Then a photo of what you’re wearing can say which pieces it was.</Empty></Page>;
  return (
    <Page slug="snap" title="Outfit diary" back={{ to: '/calendar', label: day === today() ? 'What you’re wearing' : `What you wore, ${dayMonth(day)}` }} foot={<Button size="lg" disabled={busy || !ids.length} onClick={() => void save()}>{label}</Button>}>
      {wide && <Head kicker="Outfit diary" title="What are you" accent="wearing?" sub="Add a photo, tick the pieces, and the day is logged."><Button tone="outline" onClick={back}>Cancel</Button><Button arrow disabled={busy || !ids.length} onClick={() => void save()}>{label}</Button></Head>}
      <div className="snapgrid">
        <section className="snapcard">
          <div className="snapshot" data-empty={!shot} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void read(f); }}>
            {shot ? <motion.img key={shot.url} src={shot.url} alt="What you’re wearing" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3 }} /> : <span className="dz-ic"><Icon name="camera" /></span>}
            {!shot && <p>A mirror photo is plenty. It’s only for you, and you can leave it out.</p>}
            <PhotoButtons onFile={(f) => void read(f)} busy={busy} again={!!shot} />
          </div>
          {smart && shot && <Button tone="ink" disabled={looking || busy} onClick={() => void find()}><span className="spinlabel"><Icon name="sparkles" />{looking ? `${smart.provider.name} is looking…` : 'Find my pieces'}</span></Button>}
          {others.length > 0 && <p className="msub">Not in your wardrobe yet: {new Intl.ListFormat('en-GB').format(others.map((x) => x.toLowerCase()))}.</p>}
          <label className="daterow"><span className="dl"><Icon name="calendar" />{nearDay(day)} · {dayMonth(day)}</span><span className="date-change">Change day</span>
            <input type="date" value={day} max={today()} min={addDays(today(), -3650)} aria-label="Day" onChange={(e) => { if (e.target.value) setDay(e.target.value); }} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* opens by itself */ } }} />
          </label>
        </section>
        <section className="snappick">
          <div className="sec-head"><h2 className="sec-title">{ids.length ? saved?.name ?? `${plural(ids.length, 'piece')} on` : 'Tick what you have on'}</h2>{ids.length > 0 && <button type="button" className="linkish" onClick={() => setIds([])}>Clear</button>}</div>
          <AnimatePresence initial={false}>{pieces.length > 0 && <motion.div className="snapon" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}>{pieces.map((p) => <button key={p.id} type="button" aria-label={`Take ${p.name} off`} onClick={() => toggle(p.id)}><Pic piece={p} /><Icon name="x" /></button>)}</motion.div>}</AnimatePresence>
          {d.home.length > 8 && <SearchBox value={query} onChange={setQuery} label="Search by name or tag" />}
          <Chips><Chip pill="snap" on={!cat} onClick={() => setCat('')}>All</Chip>{cats.map((c) => <Chip key={c} pill="snap" on={cat === c} onClick={() => setCat(cat === c ? '' : c)}>{c}</Chip>)}</Chips>
          {list.length ? <PickGrid pieces={list} picked={ids} onToggle={toggle} /> : <p className="msub">Nothing matches that.</p>}
        </section>
      </div>
    </Page>
  );
}
