import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useNavigate } from 'react-router';
import { addPieces, deletePiece } from '../data/actions';
import { today } from '../data/days';
import { useDialogs, useGuard } from '../components/dialog';
import { ease } from '../components/motion';
import { Page } from '../components/shell';
import { Button, Empty, Field, Head, Icon, useBack } from '../components/ui';
import { useAi } from '../lib/ai';
import { plural, readPrice } from '../lib/format';
import { colours, drawing, pictures, readPhoto, toShot, type Shot } from '../lib/photos';
import { readOrder } from '../lib/readers';
import { takeIncoming } from '../lib/shared';
import { useData, useWide } from '../lib/store';

interface Row { key: string; on: boolean; name: string; category: string; colour: string; size: string; price: string }

/** A receipt, or a screenshot of an order, becomes pieces with a price and a date. */
export default function Order() {
  const d = useData();
  const wide = useWide();
  const smart = useAi();
  const go = useNavigate();
  const back = useBack('/wardrobe');
  const { attempt, toast } = useDialogs();
  const [shots, setShots] = useState<Shot[]>([]), [text, setText] = useState('');
  const [rows, setRows] = useState<Row[]>(), [day, setDay] = useState(''), [shop, setShop] = useState('');
  const [busy, setBusy] = useState(false), [tried, setTried] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const leaving = useGuard(!!rows?.length);
  const add = (files: Iterable<File> | null) => attempt(async () => { const list = pictures(files).slice(0, 3 - shots.length); const got: Shot[] = []; for (const f of list) got.push(toShot(await readPhoto(f))); setShots((v) => [...v, ...got].slice(0, 3)); });
  const once = useRef(false);
  useEffect(() => { if (once.current) return; once.current = true; const files = takeIncoming(); if (files.length) void add(files); }, []);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const files = [...(e.clipboardData?.files ?? [])]; if (files.length && !rows) { e.preventDefault(); void add(files); } };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  });
  const read = () => attempt(async () => {
    if (!smart) return;
    setBusy(true);
    try {
      const got = await readOrder(smart, shots, text, d.settings.categories);
      if (!got.items.length) throw new Error('No clothes were found in it. Try a sharper picture, or paste the text.');
      setRows(got.items.map((x) => ({ key: crypto.randomUUID(), on: true, name: x.name, category: x.category, colour: x.colour, size: x.size, price: x.price?.toString() ?? '' })));
      setDay(got.day ?? ''); setShop(got.shop); scrollTo(0, 0);
    } finally { setBusy(false); }
  });
  const cats = d.settings.categories, on = rows?.filter((r) => r.on) ?? [];
  const change = (key: string, patch: Partial<Row>) => setRows((v) => v?.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const wrongPrice = (r: Row) => { const n = readPrice(r.price); return n !== undefined && !(n >= 0 && Number.isFinite(n)); };
  const save = () => attempt(async () => {
    setTried(true);
    if (on.some((r) => !r.name.trim())) throw new Error('One of them has no name yet.');
    if (on.some((r) => !r.category)) throw new Error('Choose a category for the marked ones.');
    if (on.some(wrongPrice)) throw new Error('Use a number for the price, like 45 or 45.50.');
    setBusy(true);
    try {
      const ids = await addPieces(on.map((r) => ({ input: { name: r.name, category: r.category, colour: r.colour || undefined, size: r.size.trim() || undefined, price: readPrice(r.price), boughtOn: day || undefined }, photos: [] })));
      leaving();
      toast(`${plural(ids.length, 'piece')} added.`, () => Promise.all(ids.map(deletePiece)));
      void go('/wardrobe?sort=new', { replace: true });
    } finally { setBusy(false); }
  });
  const nav = { to: '/wardrobe', label: 'From a receipt' };
  if (!smart) return <Page slug="order" title="From a receipt" back={nav}><Empty icon="receipt" title="Turn a receipt into pieces" action={<Button arrow to="/settings/ai">Choose an AI</Button>}>A photo of a receipt, or a screenshot of an order, becomes pieces with sizes, prices and the date. This uses an AI of your choice, with your own key.</Empty></Page>;
  if (!rows) {
    const label = busy ? `${smart.provider.name} is reading…` : 'Read it', ready = shots.length > 0 || text.trim().length > 10;
    return (
      <Page slug="order" title="From a receipt" back={nav} foot={<Button size="lg" disabled={!ready || busy} onClick={() => void read()}>{label}</Button>}>
        <Head kicker="Wardrobe / From a receipt" title="You bought it," accent="it writes it down." sub="A photo of the receipt, or a screenshot of your order. Pieces, sizes, prices and the date are read from it.">{wide && <><Button tone="outline" onClick={back}>Cancel</Button><Button arrow disabled={!ready || busy} onClick={() => void read()}>{label}</Button></>}</Head>
        <div className="ordergrid">
          <div className="manydrop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void add(e.dataTransfer.files); }}>
            {shots.length ? <div className="ordershots">{shots.map((s, i) => <figure key={s.url}><img src={s.url} alt={`Picture ${i + 1}`} /><button type="button" aria-label={`Remove picture ${i + 1}`} disabled={busy} onClick={() => setShots((v) => v.filter((x) => x !== s))}><Icon name="x" /></button></figure>)}</div> : <><span className="empty-ic"><Icon name="receipt" /></span><h2>A receipt or an order</h2><p>Cover your address and card number if they’re in the picture. Up to three pictures.</p></>}
            {shots.length < 3 && <Button tone={shots.length ? 'outline' : 'solid'} size={shots.length ? 'sm' : 'lg'} disabled={busy} onClick={() => input.current?.click()}>{shots.length ? 'Another picture' : 'Choose a picture'}</Button>}
            <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { const x = [...(e.target.files ?? [])]; e.target.value = ''; void add(x); }} />
          </div>
          <label className="field ordertext"><span className="field-label">Or paste the text of the email</span><textarea value={text} maxLength={6000} disabled={busy} placeholder={'1 × Wide leg jeans, W28, €59.95\n1 × Merino jumper, S, €79.00'} onChange={(e) => setText(e.target.value)} /></label>
        </div>
      </Page>
    );
  }
  const label = busy ? 'Saving…' : on.length ? `Add ${plural(on.length, 'piece')}` : 'Add';
  return (
    <Page slug="order" title="From a receipt" back={nav} foot={<Button size="lg" disabled={busy || !on.length} onClick={() => void save()}>{label}</Button>}>
      <Head kicker={[shop, plural(rows.length, 'piece')].filter(Boolean).join(' · ')} title="Is this" accent="right?" sub={wide ? 'Change what’s off, and untick what you sent back.' : undefined}>{wide && <><Button tone="outline" onClick={() => { setRows(undefined); setTried(false); }}>Read another</Button><Button arrow disabled={busy || !on.length} onClick={() => void save()}>{label}</Button></>}</Head>
      <div className="orderday"><Field label="Bought on" type="date" max={today()} value={day} onChange={(e) => setDay(e.target.value)} /></div>
      <ul className="orderlist"><AnimatePresence initial>{rows.map((r, i) => (
        <motion.li key={r.key} data-on={r.on} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease, delay: Math.min(i, 8) * 0.04 }}>
          <button type="button" role="checkbox" aria-checked={r.on} aria-label={`Add ${r.name || `piece ${i + 1}`}`} className="ordertick" onClick={() => change(r.key, { on: !r.on })}>{r.on && <Icon name="check" />}</button>
          <img src={drawing(r.name, r.category, r.colour, r.key)} alt="" />
          <div className="orderfields">
            <input value={r.name} maxLength={80} aria-label={`Name of piece ${i + 1}`} aria-invalid={tried && r.on && !r.name.trim()} disabled={!r.on} onChange={(e) => change(r.key, { name: e.target.value })} />
            <select value={r.category} aria-label={`Category of ${r.name}`} aria-invalid={tried && r.on && !r.category} disabled={!r.on} onChange={(e) => change(r.key, { category: e.target.value })}><option value="">Category</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
            <select value={r.colour} aria-label={`Colour of ${r.name}`} disabled={!r.on} onChange={(e) => change(r.key, { colour: e.target.value })}><option value="">Colour</option>{Object.keys(colours).map((c) => <option key={c}>{c}</option>)}</select>
            <input value={r.size} maxLength={20} placeholder="Size" aria-label={`Size of ${r.name}`} disabled={!r.on} onChange={(e) => change(r.key, { size: e.target.value })} />
            <input value={r.price} inputMode="decimal" placeholder={`Price (${d.settings.currency})`} aria-label={`Price of ${r.name}`} aria-invalid={tried && r.on && wrongPrice(r)} disabled={!r.on} onChange={(e) => change(r.key, { price: e.target.value })} />
          </div>
        </motion.li>
      ))}</AnimatePresence></ul>
      <p className="msub">You can add photos later, from each piece.</p>
    </Page>
  );
}
