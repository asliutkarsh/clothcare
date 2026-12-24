import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useBlocker, useNavigate, useParams, useSearchParams } from 'react-router';
import { logWear, planLook, saveOutfit } from '../data/actions';
import { lookCost } from '../data/stats';
import { useDialogs } from '../components/dialog';
import { matches, PickGrid, planForTrip, SearchBox } from '../components/dialogs';
import { ease, spring } from '../components/motion';
import { Page } from '../components/shell';
import { Button, Chip, Chips, Empty, Field, Head, Icon, Metric, Pic, Select, useBack } from '../components/ui';
import { cleanTag, money, nearDay, plural } from '../lib/format';
import { lookPieces, useData, useWide } from '../lib/store';

const occasions = ['Everyday', 'Workday', 'Weekend', 'Evening', 'Special occasion', 'Travel', 'Active'];
const order = ['Outerwear', 'Tops', 'Dresses', 'Bottoms', 'Shoes', 'Accessories'];
const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default function Builder() {
  const { id } = useParams();
  return <Form key={id ?? 'new'} id={id} />;
}

function Form({ id }: { id?: string }) {
  const d = useData();
  const wide = useWide();
  const go = useNavigate();
  const [q] = useSearchParams();
  const { attempt, toast, confirm } = useDialogs();
  const old = id ? d.outfit.get(id) : undefined;
  const back = useBack(id ? `/outfits/${id}` : '/outfits');
  const [ids, setIds] = useState<string[]>(() => (old?.pieceIds ?? (q.get('pieces')?.split(',') ?? [])).filter((x) => d.piece.has(x)));
  const [name, setName] = useState(old?.name ?? '');
  const [occasion, setOccasion] = useState(old?.occasion ?? '');
  const [tags, setTags] = useState((old?.tags ?? []).map((t) => `#${t}`).join(' '));
  const [cat, setCat] = useState('');
  const [query, setQuery] = useState('');
  const [swap, setSwap] = useState<string>();
  const [tried, setTried] = useState(false);
  const [dirty, setDirty] = useState(false);
  const saved = useRef(false);
  const picker = useRef<HTMLDivElement>(null);
  const pieces = lookPieces(ids, d);
  const cost = lookCost(pieces, d.wears);
  const wearDay = q.get('wear'), planDay = q.get('plan'), tripId = q.get('trip');

  const blocker = useBlocker(() => dirty && !saved.current);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirm({ title: 'Leave without saving?', body: 'The changes to this look will be lost.', action: 'Leave', danger: true }).then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker.state]);

  const toggle = (pid: string) => {
    setDirty(true);
    if (swap && !ids.includes(pid)) { setIds(ids.map((x) => (x === swap ? pid : x))); setSwap(undefined); return; }
    setIds(ids.includes(pid) ? ids.filter((x) => x !== pid) : [...ids, pid]);
  };
  const drop = (pid: string) => { setDirty(true); setSwap(undefined); setIds(ids.filter((x) => x !== pid)); };
  const move = (from: string, to: string) => { if (from === to) return; setDirty(true); setIds((v) => { const n = v.filter((x) => x !== from); n.splice(v.indexOf(to), 0, from); return n; }); };
  const startSwap = (pid: string) => {
    if (swap === pid) return setSwap(undefined);
    setSwap(pid); setCat(d.piece.get(pid)!.category); setQuery('');
    picker.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const save = (draft = false) => attempt(async () => {
    setTried(true);
    if (!ids.length) throw new Error('Add at least one piece first.');
    if (!draft && !name.trim()) { setTimeout(() => document.querySelector<HTMLElement>('.s-builder [aria-invalid=true]')?.focus()); throw new Error('Give this look a name.'); }
    const list = [...new Set(tags.split(/[\s,]+/).map(cleanTag).filter(Boolean))];
    const oid = await saveOutfit({ id: old?.id, name, pieceIds: ids, occasion: occasion || undefined, tags: list, draft });
    saved.current = true;
    const label = name.trim() || 'Draft';
    const trip = d.trips.find((t) => t.id === tripId);
    if (draft) toast('Draft saved.');
    else if (isDay(wearDay)) { await logWear(wearDay, { outfitId: oid }); toast(`${label} saved and logged for ${nearDay(wearDay).toLowerCase()}.`); }
    else if (isDay(planDay)) { if (trip) await planForTrip(trip, planDay, d.outfit.get(oid) ?? { ...old!, id: oid, pieceIds: ids }); else await planLook(planDay, { outfitId: oid }); toast(`${label} saved and planned for ${nearDay(planDay)}.`); }
    else toast(`${label} saved.`);
    if (id && !old?.draft) back(); else void go(draft ? '/outfits?show=draft' : trip ? `/trips/${trip.id}` : `/outfits/${oid}`, { replace: true });
  });

  if (id && !old) return <Page slug="builder" title="Outfit" back={{ to: '/outfits', label: 'Outfits' }}><Empty icon="sparkles" title="This look isn’t here">It may have been deleted.</Empty></Page>;
  const cats = [...new Set(d.pieces.map((p) => p.category))].sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99);
  const list = d.pieces.filter((p) => (!cat || p.category === cat) && matches(p, query)).sort((a, b) => +(a.status === 'dirty') - +(b.status === 'dirty') || a.name.localeCompare(b.name));
  const title = old && !old.draft ? 'Edit look' : 'New look';
  return (
    <Page slug="builder" title={title} back={{ to: id ? `/outfits/${id}` : '/outfits', label: title }} foot={<><Metric label="Per wear" value={money(cost, d.settings.currency)} /><Button size="lg" onClick={() => void save()}>Save look</Button></>}>
      {wide && <Head kicker={`Outfit builder · ${plural(pieces.length, 'piece')} on the table`} title="Build the look," accent="piece by piece." sub="Add a layer, swap a shoe, then save it for a day that fits."><Button tone="outline" onClick={back}>Cancel</Button>{(!old || old.draft) && <Button tone="outline" onClick={() => void save(true)}>Save draft</Button>}<Button arrow onClick={() => void save()}>Save outfit</Button></Head>}
      <div className="builder">
        <section className="canvas-card">
          <div className="canvas-head"><div className="canvas-head-left"><span className="mono">The table · <b>{plural(pieces.length, 'piece')}</b></span></div>{pieces.length > 0 && <button type="button" className="clear-btn" onClick={() => { setDirty(true); setSwap(undefined); setIds([]); }}><Icon name="trash" />Clear</button>}</div>
          <div className="stage" data-n={Math.min(pieces.length, 6)}>
            <AnimatePresence mode="popLayout" initial={false}>{pieces.map((p, i) => (
              <motion.div key={p.id} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.14 } }} transition={{ duration: 0.24, ease, layout: spring }}
                className={`piece${swap === p.id ? ' swapping' : ''}`} draggable={wide} onDragStartCapture={(e) => e.dataTransfer.setData('text/plain', p.id)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const from = e.dataTransfer.getData('text/plain'); if (ids.includes(from)) move(from, p.id); }}>
                <button type="button" className="piece-pick" aria-label={`Swap ${p.name}`} aria-pressed={swap === p.id} onClick={() => startSwap(p.id)}><Pic piece={p} /></button>
                <span className="num">{String(i + 1).padStart(2, '0')} · {p.category}</span><button type="button" className="rm" aria-label={`Remove ${p.name}`} onClick={() => drop(p.id)}><Icon name="x" /></button><div className="piece-name"><span>{swap === p.id ? 'Choose a swap' : p.name}</span></div>
              </motion.div>
            ))}</AnimatePresence>
            {!pieces.length && <div className="stage-empty"><Icon name="shirt" /><strong>The table is empty</strong><span>Choose pieces {wide ? 'on the right' : 'below'} to start.</span></div>}
          </div>
          <div className="canvas-foot"><span className="mono">{pieces.length ? wide ? 'Tap a piece to swap it · drag to reorder' : 'Tap a piece to swap it' : ''}</span>{cost !== undefined && <span className="mono"><b>{money(cost, d.settings.currency)} / wear</b></span>}</div>
        </section>
        <aside className="panel">
          <section className="topcard">
            <Field label="Outfit name" value={name} maxLength={60} placeholder="First Frost" hint="A name you’ll recognise in the calendar." error={tried && !name.trim() ? 'Give this look a name.' : ''} onChange={(e) => { setDirty(true); setName(e.target.value); }} />
            <div className="grid2"><Select label="Occasion" value={occasion} onChange={(v) => { setDirty(true); setOccasion(v); }} placeholder="Any" options={[...new Set([...occasions, ...(occasion ? [occasion] : [])])]} /><Field label="Tags" value={tags} placeholder="#workwear" maxLength={120} onChange={(e) => { setDirty(true); setTags(e.target.value); }} /></div>
          </section>
          <section className="pickcard" ref={picker}>
            <div className="sec-head"><h2 className="sec-title">{swap ? `Swap ${d.piece.get(swap)?.name}` : 'Add from wardrobe'}</h2>{swap ? <button type="button" className="linkish" onClick={() => setSwap(undefined)}>Cancel swap</button> : <span className="mono">{plural(d.pieces.length, 'piece')}</span>}</div>
            <SearchBox value={query} onChange={setQuery} label="Search by name or tag" />
            <Chips><Chip pill="pick" on={!cat} onClick={() => setCat('')}>All</Chip>{cats.map((c) => <Chip key={c} pill="pick" on={cat === c} onClick={() => setCat(cat === c ? '' : c)}>{c}</Chip>)}</Chips>
            {list.length ? <PickGrid pieces={swap ? list.filter((p) => !ids.includes(p.id)) : list} picked={ids} onToggle={toggle} /> : <p className="msub">{d.pieces.length ? 'Nothing matches that.' : 'Add some pieces to your wardrobe first.'}</p>}
          </section>
          {!wide && (!old || old.draft) && <Button tone="ghost" onClick={() => void save(true)}>Save as a draft</Button>}
        </aside>
      </div>
    </Page>
  );
}
