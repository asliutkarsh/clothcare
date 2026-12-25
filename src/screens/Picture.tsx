import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { Piece } from '../data/types';
import { DayDialog, useWear } from '../components/dialogs';
import { useDialogs } from '../components/dialog';
import { PhotoButtons } from '../components/diary';
import { ease } from '../components/motion';
import { Page } from '../components/shell';
import { Button, Empty, Head, Icon, Pic } from '../components/ui';
import { colours } from '../lib/colours';
import { lookKey, mix } from '../lib/mix';
import { readPhoto, toShot, type Shot } from '../lib/photos';
import { takeIncoming } from '../lib/shared';
import { lookPieces, useData, useWide, type Data } from '../lib/store';
import { CLOSE, match, pixels, toneAt, tones, type Tone } from '../lib/tone';

interface Seen { shot: Shot; image: ImageData; tones: Tone[] }
const best = (p: Piece, all: Tone[]) => all.map((t) => ({ t, m: match(p.colour, t.name) })).sort((a, b) => b.m - a.m)[0];

const list = (word: 'or' | 'and', ts: Tone[]) => new Intl.ListFormat('en-GB', { type: word === 'or' ? 'disjunction' : 'conjunction' }).format(ts.map((t) => t.name.toLowerCase()));

/** A look in the colours of a picture: each piece close to one of them, and as many of them in it as possible. */
function dress(d: Data, all: Tone[], seen: string[]): string[] {
  if (!all.length) return [];
  return mix(d, { seen, prefer: (ps) => {
    const found = new Map<string, number>();
    let sum = 0;
    for (const { t, m } of ps.map((p) => best(p, all))) { sum += m; found.set(t.name, Math.max(m, found.get(t.name) ?? 0)); }
    // All of it in one of the colours is easy. More of the picture in it is better.
    return (sum / Math.max(3, ps.length)) * 60 + ([...found.values()].reduce((a, m) => a + m, 0) / Math.min(all.length, 3)) * 170;
  } }).map((p) => p.id);
}

/** Kept while the app is open, so a piece can be looked at without starting over. */
let last: { seen: Seen; on: Tone[]; ids: string[]; shown: string[] } | undefined;

export default function Picture() {
  const d = useData();
  const wide = useWide();
  const { attempt, open } = useDialogs();
  const { wear } = useWear();
  const [now, setNow] = useState(last);
  const [busy, setBusy] = useState(false);
  useEffect(() => { last = now; }, [now]);
  const show = (seen: Seen, on: Tone[], shown: string[] = []) => { const ids = dress(d, on, shown); setNow({ seen, on, ids, shown: [...shown, lookKey(lookPieces(ids, d))] }); };
  const read = (file: File) => attempt(async () => {
    setBusy(true);
    try { const p = await readPhoto(file), image = await pixels(p), t = tones(image); show({ shot: toShot(p), image, tones: t }, t); } finally { setBusy(false); }
  });
  const once = useRef(false);
  useEffect(() => { if (once.current) return; once.current = true; const [file] = takeIncoming(); if (file) void read(file); }, []);

  if (!d.home.length) return <Page slug="picture" title="Look from a picture" back={{ to: '/ideas', label: 'Look from a picture' }}><Empty icon="photo" title="Add your clothes first" action={<Button arrow to="/wardrobe/new/many">Add your clothes</Button>}>Then a picture can be matched with what you own.</Empty></Page>;
  if (!now) return (
    <Page slug="picture" title="Look from a picture" back={{ to: '/ideas', label: 'Look from a picture' }}>
      <Head kicker="Look from a picture" title="Wear the colours" accent="of anything." />
      <div className="snapshot pickpic" data-empty onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void read(f); }}>
        <span className="pickpic-art" aria-hidden="true">{['Navy', 'Purple', 'Pink', 'Orange', 'Yellow'].map((n) => <i key={n} style={{ background: colours[n] }} />)}</span>
        <p>A sunset, a painting, a film still, or someone’s outfit you liked. It stays on this device and isn’t kept.</p>
        <PhotoButtons onFile={(f) => void read(f)} busy={busy} />
      </div>
    </Page>
  );

  const { seen, on, shown } = now, look = lookPieces(now.ids, d), all = [...seen.tones, ...on.filter((t) => !seen.tones.includes(t))];
  const missing = on.filter((t) => !d.home.some((p) => match(p.colour, t.name) > CLOSE));
  const dirty = on.filter((t) => !missing.includes(t) && !d.home.some((p) => p.status !== 'dirty' && match(p.colour, t.name) > CLOSE));
  const saved = d.outfits.find((o) => !o.draft && lookKey(lookPieces(o.pieceIds, d)) === lookKey(look));
  const what = saved ? { outfitId: saved.id } : { pieceIds: now.ids }, name = saved?.name ?? 'Look from a picture';
  const flip = (t: Tone) => { const next = on.includes(t) ? on.filter((x) => x !== t) : [...on, t]; if (next.length) show(seen, next); };
  const tap = (e: React.MouseEvent<HTMLButtonElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), { width: w, height: h } = seen.image, k = Math.max(box.width / w, box.height / h);
    // A tall picture is cropped on a phone, so a spot is counted from the middle.
    const at = (from: number, size: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor((from - size / 2) / k + n / 2)));
    if (!e.detail) return;
    const t = toneAt(seen.image, at(e.clientX - box.left, box.width, w), at(e.clientY - box.top, box.height, h));
    if (!on.some((x) => x.name === t.name)) show(seen, [t, ...on].slice(0, 6));
  };
  const again = <Button size={wide ? 'md' : 'lg'} onClick={() => show(seen, on, shown)}><span className="spinlabel"><Icon name="shuffle" />Another one</span></Button>;
  return (
    <Page slug="picture" title="Look from a picture" back={{ to: '/ideas', label: 'Look from a picture' }} foot={look.length > 0 && <><Button size="lg" tone="outline" onClick={() => void wear(what, name)}>Wear today</Button>{again}</>}>
      <Head kicker="Look from a picture" title="Wear the colours" accent="of this." sub={wide ? 'Tap the picture to add a colour. Tap a colour to leave it out.' : undefined}>{wide && <><Button tone="outline" onClick={() => setNow(undefined)}>Another picture</Button>{look.length > 0 && again}</>}</Head>
      <div className="picgrid">
        <div className="picside">
          <button type="button" className="picture" aria-label="Pick a colour from the picture" onClick={tap}><img src={seen.shot.url} alt="" /></button>
          <div className="tones" role="group" aria-label="Colours to use">{all.map((t) => <button key={t.name + t.hex} type="button" aria-pressed={on.includes(t)} onClick={() => flip(t)}><i style={{ background: t.hex }} />{t.name}</button>)}</div>
          {!wide && <Button tone="outline" size="sm" onClick={() => setNow(undefined)}>Another picture</Button>}
        </div>
        <div className="piclook">
          {look.length ? <div className="slots" data-n={look.length} aria-live="polite"><AnimatePresence mode="popLayout" initial={false}>{look.map((p, i) => { const { t, m } = best(p, on); return (
            <motion.article key={p.id} layout className="slot" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12 } }} transition={{ duration: 0.3, ease, delay: i * 0.05 }}>
              <span className="slot-pic"><Pic piece={p} alt={p.name} /></span>
              <div className="slot-txt">{m > CLOSE ? <small className="from"><i style={{ background: t.hex }} />{t.name}</small> : m >= 0.4 ? <small className="from"><i style={{ background: t.hex }} />Near {t.name.toLowerCase()}</small> : <small>To go with it</small>}<strong>{p.name}</strong></div>
            </motion.article>
          ); })}</AnimatePresence></div> : <Empty icon="wash" title="Nothing clean to make it from" action={<Button arrow to="/laundry">Open laundry</Button>}>A look needs a clean top and bottoms, or a dress.</Empty>}
          <ul className="why">
            {missing.length > 0 && <li><Icon name="info" />You own nothing in {list('or', missing)}.</li>}
            {dirty.length > 0 && <li><Icon name="wash" />Your {list('and', dirty)} is in the wash.</li>}
          </ul>
          {look.length > 0 && <div className="mixacts">{wide && <Button tone="ink" onClick={() => void wear(what, name)}>Wear today</Button>}<Button tone="outline" onClick={() => open(<DayDialog look={what} name={name} />)}>Plan a day</Button>{saved ? <Button tone="outline" to={`/outfits/${saved.id}`}>Open the look</Button> : <Button tone="outline" to={`/outfits/new?pieces=${now.ids.join()}`}>Save look</Button>}</div>}
        </div>
      </div>
    </Page>
  );
}
