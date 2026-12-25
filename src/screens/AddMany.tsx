import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useLocation, useNavigate } from 'react-router';
import { addPieces, deletePiece, MAX_PHOTOS, type NewPhoto } from '../data/actions';
import { useDialogs, useGuard } from '../components/dialog';
import { ease } from '../components/motion';
import { Page } from '../components/shell';
import { Button, Chip, Chips, Head, Icon, IconButton, useBack } from '../components/ui';
import { cleanBackground } from '../lib/cutout';
import { plural } from '../lib/format';
import { slotOf, type Slot } from '../lib/mix';
import { useAi } from '../lib/ai';
import { AskError } from '../lib/ask';
import { colours, pictures, readPhoto, toShot, type Shot } from '../lib/photos';
import { readPiece } from '../lib/readers';
import { guessCategory, takeIncoming, type Arrival } from '../lib/shared';
import { useData, useWide } from '../lib/store';
import { readColour } from '../lib/tone';

interface Draft { key: string; shots: Shot[]; /** The photos before their backgrounds were taken off. */ before?: Shot[]; name: string; category: string; colour: string; fabric?: string; tags?: string[]; /** Has been filled in from its photos. */ read?: boolean }
const MOST = 60;
const one: Record<Slot, string> = { layer: 'layer', top: 'top', dress: 'dress', bottom: 'bottoms', shoes: 'shoes', extra: 'accessory' };

/** "blue-linen-shirt.jpg" says what it is. "IMG_2041.jpg" doesn't. */
export function fileName(file: string): string {
  const words = file.replace(/\.\w+$/, '').replace(/[_\-+.]+/g, ' ').replace(/\b\w*\d\w*\b/g, ' ').replace(/\s+/g, ' ').trim();
  return slotOf({ name: words, category: '' }) ? words.charAt(0).toUpperCase() + words.slice(1, 60) : '';
}
/** What a piece is called when nobody has named it: "Navy top", then "Navy top 2". */
export function nameAll(list: Pick<Draft, 'name' | 'category' | 'colour'>[], taken: string[]): string[] {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  for (const x of list) if (x.name.trim()) used.add(x.name.trim().toLowerCase());
  return list.map((x) => {
    if (x.name.trim()) return x.name.trim();
    const slot = slotOf({ name: '', category: x.category }), kind = slot ? one[slot] : x.category.toLowerCase() || 'piece';
    const base = x.colour && x.colour !== 'Multi' ? `${x.colour} ${kind}` : kind.charAt(0).toUpperCase() + kind.slice(1);
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`;
    used.add(name.toLowerCase());
    return name;
  });
}

export default function AddMany() {
  const d = useData();
  const wide = useWide();
  const go = useNavigate();
  const back = useBack('/wardrobe');
  const { attempt, toast } = useDialogs();
  const [list, setList] = useState<Draft[]>([]);
  const [busy, setBusy] = useState<{ what: string; n: number; of: number }>();
  const [tried, setTried] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const live = useRef(true);
  const { shared } = (useLocation().state ?? {}) as Arrival;
  const leaving = useGuard(list.length > 0);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  const cats = d.settings.categories;
  const names = nameAll(list, [...d.piece.values()].map((p) => p.name));
  const blank = list.filter((x) => !x.category).length;
  const change = (key: string, patch: Partial<Draft>) => setList((v) => v.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const drop = (key: string) => setList((v) => v.filter((x) => x.key !== key));
  /** Puts a photo with the piece before it, for a second view of the same thing. */
  const join = (key: string) => setList((v) => { const i = v.findIndex((x) => x.key === key), into = v[i - 1]; return v.flatMap((x) => (x.key === key ? [] : x === into ? [{ ...x, shots: [...x.shots, ...v[i].shots], before: undefined }] : [x])); });

  const add = (files: Iterable<File> | null) => attempt(async () => {
    const found = pictures(files), room = MOST - list.length, some = found.slice(0, room);
    if (!some.length) { if (found.length) throw new Error(`Save these first. You can add ${MOST} at a time.`); return; }
    let bad = 0;
    try {
      for (const [i, file] of some.entries()) {
        if (!live.current) return;
        setBusy({ what: 'Reading photos', n: i + 1, of: some.length });
        try {
          const p = await readPhoto(file), colour = (await readColour(p)) ?? '', name = fileName(file.name);
          setList((v) => [...v, { key: crypto.randomUUID(), shots: [toShot(p)], name, colour, category: guessCategory(name, cats) }]);
        } catch { bad++; }
      }
    } finally { setBusy(undefined); }
    if (bad) toast(`${plural(bad, 'photo')} couldn’t be opened here. JPG and PNG always work.`);
    else if (found.length > room) toast(`Added ${room}. Save these, then add the rest.`);
  });
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const files = [...(e.clipboardData?.files ?? [])]; if (files.length) { e.preventDefault(); void add(files); } };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  });

  // Photos shared from another app come along.
  const arrived = useRef(false);
  useEffect(() => { if (!shared || arrived.current) return; arrived.current = true; const files = takeIncoming(); if (files.length) void add(files); }, []);

  const cleaned = list.some((x) => x.before);
  const clean = () => attempt(async () => {
    const todo = list.filter((x) => !x.before);
    let kept = 0;
    try {
      for (const [i, x] of todo.entries()) {
        if (!live.current) return;
        setBusy({ what: 'Cleaning backgrounds', n: i + 1, of: todo.length });
        const shots: Shot[] = [];
        for (const s of x.shots) {
          let out: NewPhoto | undefined;
          try { out = await cleanBackground(new Blob([s.data], { type: s.type }), 0.5); } catch { kept++; }
          shots.push(out ? toShot(out) : s);
          // Leaves the screen a moment to breathe between photos.
          await new Promise((ok) => setTimeout(ok));
        }
        change(x.key, { shots, before: x.shots });
      }
    } finally { setBusy(undefined); }
    if (kept) toast(`${plural(kept, 'photo')} stayed as ${kept === 1 ? 'it was' : 'they were'}. ${kept === 1 ? 'Its background wasn’t' : 'Their backgrounds weren’t'} plain enough.`);
  });

  const smart = useAi(), unread = list.filter((x) => !x.read);
  /** Three at a time, and slower when the company asks for that. What the person typed stays. */
  const fill = () => attempt(async () => {
    if (!smart) return;
    const todo = [...unread], of = todo.length;
    let n = 0, blind = 0, stop: unknown;
    setBusy({ what: `${smart.provider.name} is looking`, n: 0, of });
    const work = async () => {
      for (let x = todo.shift(); x && !stop && live.current; x = todo.shift()) {
        for (let tries = 0; ; tries++) {
          try {
            const got = await readPiece(smart, x.shots, cats), { key } = x;
            if (got) setList((v) => v.map((y) => (y.key === key ? { ...y, name: y.name.trim() || got.name, category: y.category || got.category, colour: got.colour || y.colour, fabric: got.fabric || undefined, tags: got.tags, read: true } : y))); else blind++;
            break;
          } catch (e) {
            if (e instanceof AskError && e.kind === 'limit' && tries < 4 && live.current) { await new Promise((ok) => setTimeout(ok, 12_000)); continue; }
            if (e instanceof AskError && (e.kind === 'refused' || e.kind === 'muddle')) { blind++; break; }
            stop = e; break;
          }
        }
        setBusy({ what: `${smart.provider.name} is looking`, n: ++n, of });
      }
    };
    try { await Promise.all([work(), work(), work()]); } finally { setBusy(undefined); }
    if (stop) throw stop;
    toast(blind ? `${plural(blind, 'photo')} couldn’t be recognised. The rest is filled in.` : 'Filled in. Check the names before you save.');
  });

  const save = () => attempt(async () => {
    setTried(true);
    if (blank) {
      document.querySelector('.s-many [data-blank=true]')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      throw new Error(`Choose a category for ${blank === 1 ? 'the last one' : `the ${blank} marked ones`}.`);
    }
    setBusy({ what: 'Saving', n: 0, of: 0 });
    let ids: string[];
    try {
      ids = await addPieces(list.map((x, i) => ({ input: { name: names[i], category: x.category, colour: x.colour || undefined, fabric: x.fabric, tags: x.tags ?? [] }, photos: x.shots.map(({ type, data }) => ({ type, data })) })));
    } finally { setBusy(undefined); }
    leaving();
    void navigator.storage?.persist?.();
    toast(`${plural(ids.length, 'piece')} added.`, () => Promise.all(ids.map(deletePiece)));
    void go('/wardrobe?sort=new', { replace: true });
  });

  const label = busy ? (busy.of ? `${busy.what}, ${busy.n} of ${busy.of}` : `${busy.what}…`) : list.length ? `Save ${plural(list.length, 'piece')}` : 'Save';
  const pick = <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { const x = [...(e.target.files ?? [])]; e.target.value = ''; void add(x); }} />;
  const over = { onDragOver: (e: React.DragEvent) => { e.preventDefault(); (e.currentTarget as HTMLElement).dataset.over = 'true'; }, onDragLeave: (e: React.DragEvent) => { delete (e.currentTarget as HTMLElement).dataset.over; }, onDrop: (e: React.DragEvent) => { e.preventDefault(); delete (e.currentTarget as HTMLElement).dataset.over; void add(e.dataTransfer.files); } };

  return (
    <Page slug="many" title="Add many" back={{ to: '/wardrobe', label: 'Add many' }} foot={list.length > 0 && <Button size="lg" disabled={!!busy} onClick={() => void save()}>{label}</Button>}>
      <Head kicker={list.length ? `${plural(list.length, 'piece')}${blank ? ` · ${blank} to sort` : ' · all sorted'}` : 'Wardrobe / Many at once'} title="The whole pile," accent="in one go." sub={wide || !list.length ? 'Each photo becomes a piece. Colours are read from the photos, and anything you leave unnamed gets a name.' : undefined}>
        {wide && <><Button tone="outline" onClick={back}>Cancel</Button><Button arrow disabled={!list.length || !!busy} onClick={() => void save()}>{label}</Button></>}
      </Head>
      {pick}
      {!list.length && <div className="manydrop" {...over}><span className="empty-ic"><Icon name="photo" /></span><h2>{busy ? label : wide ? 'Drop your photos here' : 'Choose your photos'}</h2><p>One photo for each piece works best, on a bed or against a wall. Up to {MOST} at a time.</p><Button size="lg" disabled={!!busy} onClick={() => input.current?.click()}>Choose photos</Button></div>}
      {list.length > 0 && <>
        <div className="manybar">
          {blank > 0 ? <div className="manyset"><span id="set-all">Put {blank === list.length ? 'all of them' : blank === 1 ? 'the last one' : `the other ${blank}`} in</span><Chips role="group" aria-labelledby="set-all">{cats.map((c) => <Chip key={c} onClick={() => setList((v) => v.map((x) => (x.category ? x : { ...x, category: c })))}>{c}</Chip>)}</Chips></div> : <span className="manyset"><Icon name="checks" />Everything has a place.</span>}
          <div className="manytools">{smart && <Button size="sm" tone="ink" disabled={!!busy || !unread.length} onClick={() => void fill()}><span className="spinlabel"><Icon name="sparkles" />{unread.length ? 'Fill in for me' : 'Filled in'}</span></Button>}<Button size="sm" tone="outline" disabled={!!busy} onClick={() => input.current?.click()}>More photos</Button>{cleaned ? <Button size="sm" tone="outline" disabled={!!busy} onClick={() => setList((v) => v.map((x) => (x.before ? { ...x, shots: x.before, before: undefined } : x)))}>Put backgrounds back</Button> : <Button size="sm" tone="outline" disabled={!!busy} onClick={() => void clean()}>Clean backgrounds</Button>}</div>
        </div>
        {busy && busy.of > 0 && <div className="manybusy" role="status"><span>{label}</span><i><b style={{ width: `${(busy.n / busy.of) * 100}%` }} /></i></div>}
        <ul className="many" {...over}><AnimatePresence initial={false} mode="popLayout">{list.map((x, i) => (
          <motion.li key={x.key} layout="position" data-blank={!x.category} data-wrong={tried && !x.category} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12 } }} transition={{ duration: 0.2, ease }}>
            <div className="many-pic"><img src={x.shots[0].url} alt={`Photo of ${names[i]}`} />{x.shots.length > 1 && <span className="many-n">{x.shots.length} photos</span>}<IconButton icon="x" size="sm" label={`Leave out ${names[i]}`} disabled={!!busy} onClick={() => drop(x.key)} /></div>
            <div className="many-txt">
              <input value={x.name} maxLength={80} placeholder={names[i]} aria-label={`Name of piece ${i + 1}`} enterKeyHint="next" onChange={(e) => change(x.key, { name: e.target.value })} />
              <div className="many-sel">
                <select value={x.category} aria-label={`Category of ${names[i]}`} aria-invalid={tried && !x.category} onChange={(e) => change(x.key, { category: e.target.value })}><option value="">Category</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
                <label className="many-col"><i style={{ background: colours[x.colour] ?? 'transparent' }} data-none={!x.colour} /><select value={x.colour} aria-label={`Colour of ${names[i]}`} onChange={(e) => change(x.key, { colour: e.target.value })}><option value="">Colour</option>{Object.keys(colours).map((c) => <option key={c}>{c}</option>)}</select></label>
              </div>
              {i > 0 && list[i - 1].shots.length + x.shots.length <= MAX_PHOTOS && <button type="button" className="more" disabled={!!busy} onClick={() => join(x.key)}>Same as {wide ? 'the one before' : 'the one above'}</button>}
            </div>
          </motion.li>
        ))}</AnimatePresence></ul>
      </>}
    </Page>
  );
}
