import { useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams, useSearchParams } from 'react-router';
import { addPiece, MAX_PHOTOS, updatePiece, type NewPhoto, type PieceInput } from '../data/actions';
import { today } from '../data/days';
import { db } from '../data/db';
import { useDialogs } from '../components/dialog';
import { CleanDialog } from '../components/extras';
import { Page } from '../components/shell';
import { Badge, Button, Field, Head, Icon, Pic, Select, Toggle, useBack } from '../components/ui';
import { cleanTag, plural, readPrice } from '../lib/format';
import { colours, readPhoto } from '../lib/photos';
import { useAccount } from '../lib/account';
import { useData, useWide } from '../lib/store';

type Shot = string | (NewPhoto & { url: string });
const sizes = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'One size'];

export default function PieceEdit() {
  const { id } = useParams();
  // A new form for each piece, so nothing carries over between them.
  return <Form key={id ?? 'new'} id={id} />;
}

function Form({ id }: { id?: string }) {
  const d = useData();
  const wide = useWide();
  const go = useNavigate();
  const [q] = useSearchParams();
  const account = useAccount();
  const { attempt, toast, confirm, open } = useDialogs();
  const old = id ? d.piece.get(id) : undefined;
  const back = useBack(id ? `/wardrobe/${id}` : '/wardrobe');
  const [f, setF] = useState(() => ({
    name: old?.name ?? '', category: old?.category ?? q.get('category') ?? '', colour: old?.colour ?? '', size: old?.size ?? '', fabric: old?.fabric ?? '', careNotes: old?.careNotes ?? '',
    price: old?.price?.toString() ?? '', boughtOn: old?.boughtOn ?? '', tags: old?.tags ?? [], favourite: old?.favourite ?? false, needsPress: old?.needsPress ?? false, clean: (old?.status ?? 'clean') === 'clean',
  }));
  const [shots, setShots] = useState<Shot[]>(old?.photoIds ?? []);
  const [tag, setTag] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const saved = useRef(false);
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setDirty(true); setF((o) => ({ ...o, [k]: v })); };

  const blocker = useBlocker(() => dirty && !saved.current);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirm({ title: 'Leave without saving?', body: 'What you’ve added here will be lost.', action: 'Leave', danger: true }).then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker.state]);

  const add = (files: Iterable<File>) => attempt(async () => {
    const room = MAX_PHOTOS - shots.length;
    const list = [...files].filter((x) => x.type.startsWith('image/') || /\.(heic|heif)$/i.test(x.name));
    if (!list.length) return;
    if (room <= 0) throw new Error(`A piece can have up to ${MAX_PHOTOS} photos.`);
    setBusy(true);
    try {
      for (const file of list.slice(0, room)) {
        const p = await readPhoto(file);
        setDirty(true);
        setShots((s) => [...s, { ...p, url: URL.createObjectURL(new Blob([p.data], { type: p.type })) }]);
      }
      if (list.length > room) toast(`Added ${plural(room, 'photo')}. A piece can have up to ${MAX_PHOTOS}.`);
    } finally { setBusy(false); }
  });
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const files = [...(e.clipboardData?.files ?? [])]; if (files.length) { e.preventDefault(); void add(files); } };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  });

  const clean = (s: Shot) => attempt(async () => {
    const row = typeof s === 'string' ? await db.photos.get(s) : s;
    if (!row) throw new Error('This photo isn’t on this device.');
    open(<CleanDialog photo={new Blob([row.data], { type: row.type })} onDone={(p) => { setDirty(true); setShots((v) => v.map((x) => (x === s ? { ...p, url: URL.createObjectURL(new Blob([p.data], { type: p.type })) } : x))); }} />);
  });

  const price = readPrice(f.price);
  const errors = { name: f.name.trim() ? '' : 'Give it a name.', category: f.category ? '' : 'Choose a category.', price: price === undefined || (price >= 0 && Number.isFinite(price)) ? '' : 'Use a number, like 45 or 45.50.' };
  const addTag = (t: string) => { const c = cleanTag(t); if (c && !f.tags.includes(c)) set('tags', [...f.tags, c]); setTag(''); };
  const save = (again: boolean) => attempt(async () => {
    setTried(true);
    const wrong = Object.values(errors).find(Boolean);
    if (wrong) {
      setTimeout(() => document.querySelector<HTMLElement>(errors.name ? '.s-edit [aria-invalid=true]' : errors.category ? '.s-edit [data-empty=true] select' : '.s-edit [aria-invalid=true]')?.focus());
      throw new Error(wrong);
    }
    setBusy(true);
    try {
      const tags = tag.trim() ? [...new Set([...f.tags, cleanTag(tag)])] : f.tags;
      const input: PieceInput = {
        name: f.name, category: f.category, colour: f.colour || undefined, size: f.size.trim() || undefined, fabric: f.fabric.trim() || undefined, careNotes: f.careNotes.trim() || undefined,
        price, boughtOn: f.boughtOn || undefined, tags, favourite: f.favourite, needsPress: f.needsPress,
        status: f.clean ? 'clean' : old && old.status !== 'clean' ? old.status : 'dirty',
      };
      const photos = shots.map((s) => (typeof s === 'string' ? s : { type: s.type, data: s.data }));
      const pid = id ?? (await addPiece(input, photos as NewPhoto[]));
      if (id) await updatePiece(id, input, photos);
      saved.current = true;
      // Asks the browser not to clear this wardrobe when space runs low.
      void navigator.storage?.persist?.();
      toast(`${f.name.trim()} saved.`);
      if (again) void go(`/wardrobe/new?category=${encodeURIComponent(f.category)}&n=${Date.now()}`, { replace: true }); else if (id) back(); else void go(`/wardrobe/${pid}`, { replace: true });
    } finally { setBusy(false); }
  });

  const seen = [...new Set(d.pieces.flatMap((p) => p.tags))];
  const ideas = [...new Set([...seen, 'workwear', 'weekend', 'capsule', 'evening', 'transitional'])].filter((t) => !f.tags.includes(t)).slice(0, 5);
  const cats = [...new Set([...d.settings.categories, ...(f.category ? [f.category] : [])])];
  const usual = [...new Set([...d.pieces.filter((p) => p.category === f.category).flatMap((p) => p.size ?? []), ...(/shoe/i.test(f.category) ? [] : sizes)])];
  const title = id ? 'Edit piece' : 'Add a piece';
  if (id && !old) return <Page slug="edit" title={title} back={{ to: '/wardrobe', label: title }}><p>This piece isn’t here any more.</p></Page>;
  const saveLabel = busy ? 'Working…' : id ? 'Save changes' : 'Save piece';

  return (
    <Page slug="edit" title={title} back={{ to: id ? `/wardrobe/${id}` : '/wardrobe', label: title }} foot={<Button size="lg" disabled={busy} onClick={() => void save(false)}>{saveLabel}</Button>}>
      {wide && <Head kicker={id ? 'Wardrobe / Edit' : 'Wardrobe / New piece'} title={id ? 'Keep it' : 'Add a piece,'} accent={id ? 'up to date.' : 'with care.'} sub="Only the name and category are required. The rest makes looks, laundry and insights smarter."><Button tone="outline" onClick={back}>Cancel</Button><Button arrow disabled={busy} onClick={() => void save(false)}>{saveLabel}</Button></Head>}
      <div className="editor">
        <aside className="photo-card">
          <div className="pc-head"><span className="mono">Photos · <b>{shots.length} of {MAX_PHOTOS}</b></span><Badge tone="butter">Optional</Badge></div>
          {shots.length > 0 && <div className="shots">{shots.map((s, i) => <figure key={typeof s === 'string' ? s : s.url}>{typeof s === 'string' ? <Pic piece={old!} photoId={s} alt={`Photo ${i + 1}`} /> : <img src={s.url} alt={`Photo ${i + 1}`} />}
            {i === 0 ? <figcaption>Cover</figcaption> : <button type="button" className="mk-cover" onClick={() => { setDirty(true); setShots((v) => [s, ...v.filter((x) => x !== s)]); }}>Make cover</button>}
            <button type="button" className="wand" aria-label={`Clean the background of photo ${i + 1}`} title="Clean background" onClick={() => void clean(s)}><Icon name="wand" /></button>
            <button type="button" className="rm" aria-label={`Remove photo ${i + 1}`} onClick={() => { setDirty(true); setShots((v) => v.filter((x) => x !== s)); }}><Icon name="x" /></button></figure>)}</div>}
          {shots.length < MAX_PHOTOS && <div className="dropzone" data-small={shots.length > 0} onDragOver={(e) => { e.preventDefault(); e.currentTarget.dataset.over = 'true'; }} onDragLeave={(e) => { delete e.currentTarget.dataset.over; }} onDrop={(e) => { e.preventDefault(); delete e.currentTarget.dataset.over; void add(e.dataTransfer.files); }}>
            {!shots.length && <><span className="dz-ic"><Icon name={wide ? 'photo' : 'camera'} /></span><h3>{wide ? 'Drop photos here' : 'Start with a photo'}</h3><p>{wide ? 'JPG, PNG or WebP. A plain background and daylight look best.' : 'Lay it flat or hang it up, in daylight if you can.'}</p></>}
            <div className="dz-btn">{!wide && <Button size={shots.length ? 'md' : 'lg'} disabled={busy} onClick={() => camera.current?.click()}>Take photo</Button>}<Button size={wide || shots.length ? 'md' : 'lg'} tone={wide ? 'solid' : 'outline'} disabled={busy} onClick={() => gallery.current?.click()}>{wide ? 'Choose photos' : 'Gallery'}</Button></div>
            {wide && !shots.length && <small>or drag, drop and paste</small>}
          </div>}
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const x = [...(e.target.files ?? [])]; e.target.value = ''; void add(x); }} />
          <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => { const x = [...(e.target.files ?? [])]; e.target.value = ''; void add(x); }} />
        </aside>
        <section className="form-card">
          <div className="form-sec">The basics</div>
          <div className="fgrid">
            <Field label="Piece name" value={f.name} maxLength={80} hint="A name you’ll recognise at a glance." error={tried ? errors.name : ''} onChange={(e) => set('name', e.target.value)} />
            <Select label="Category" value={f.category} onChange={(v) => set('category', v)} placeholder="Choose a category" options={cats} error={tried ? errors.category : ''} hint="Name and category are all you need." />
          </div>
          <div className="form-sec">Details <small>Optional</small></div>
          <div className="fgrid pairs">
            <Select label="Colour" value={f.colour} onChange={(v) => set('colour', v)} placeholder="Choose" options={[...new Set([...Object.keys(colours), ...(f.colour ? [f.colour] : [])])]} />
            <Field label="Size" value={f.size} maxLength={20} list="sizes" placeholder="M, 28, EU 39" onChange={(e) => set('size', e.target.value)} />
            <Field label={`Price paid (${d.settings.currency})`} value={f.price} inputMode="decimal" placeholder="0.00" error={tried ? errors.price : ''} onChange={(e) => set('price', e.target.value)} />
            <Field label="Bought on" type="date" max={today()} value={f.boughtOn} onChange={(e) => set('boughtOn', e.target.value)} />
            <Field label="Fabric" value={f.fabric} maxLength={80} placeholder="100% cotton" onChange={(e) => set('fabric', e.target.value)} />
            <Field label="Care notes" value={f.careNotes} maxLength={160} placeholder="30° gentle, line dry" onChange={(e) => set('careNotes', e.target.value)} />
            <datalist id="sizes">{usual.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
          <div className="form-sec">Tags</div>
          <div className="tagbox">
            {f.tags.map((t) => <button key={t} type="button" className="tag" data-tone="accent" aria-label={`Remove tag ${t}`} onClick={() => set('tags', f.tags.filter((x) => x !== t))}>#{t} <Icon name="x" /></button>)}
            <input value={tag} maxLength={30} placeholder={f.tags.length ? 'Add another' : 'Type a tag, then press enter'} aria-label="Add a tag" enterKeyHint="done" onChange={(e) => (/[,\s]$/.test(e.target.value) ? addTag(e.target.value.slice(0, -1)) : setTag(e.target.value))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(tag); } else if (e.key === 'Backspace' && !tag && f.tags.length) set('tags', f.tags.slice(0, -1)); }} onBlur={() => addTag(tag)} />
          </div>
          {ideas.length > 0 && <div className="tag-suggest"><span>Suggested:</span>{ideas.map((t) => <button key={t} type="button" onClick={() => addTag(t)}>#{t}</button>)}</div>}
          <div className="toggles">
            {([['favourite', 'Favourite', 'Easy to find with the Favourites filter'], ['clean', 'Clean and ready', 'Turn off if it needs a wash'], ['needsPress', 'Press after washing', 'Goes to the ironing pile when a wash is done']] as const).map(([k, t, s]) => <div className="trow" key={k}><Toggle on={f[k]} onChange={(v) => set(k, v)} label={t} /><div className="trow-txt"><strong>{t}</strong><span>{s}</span></div></div>)}
          </div>
          <div className="form-foot"><p><Icon name="shield" />{account ? 'Kept in your account. Only you can see it.' : 'Kept on this device. Nobody else can see it.'}</p>{!id && <Button tone="ghost" size="sm" disabled={busy} onClick={() => void save(true)}>Save and add another</Button>}</div>
        </section>
      </div>
    </Page>
  );
}
