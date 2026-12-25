import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { setSnap } from '../data/actions';
import type { Entry } from '../data/types';
import { dayMonth, dayMonthYear, lookName, nearDay } from '../lib/format';
import { sharePicture, canSharePictures, download } from '../lib/native';
import { pictures, readPhoto, storedPhoto, usePhoto } from '../lib/photos';
import { lookPieces, useData, useWide } from '../lib/store';
import { Modal, useDialogs } from './dialog';
import { Button, Icon, IconButton, LookPic, Pic } from './ui';

/** A worn look: the photo of it if there is one, its pieces otherwise. */
export function EntryPic({ entry, className = '', label, lively }: { entry: Pick<Entry, 'photo' | 'pieceIds'>; className?: string; label?: string; lively?: boolean }) {
  const d = useData();
  const url = usePhoto(entry.photo);
  if (!entry.photo || url === '') return <LookPic pieces={lookPieces(entry.pieceIds, d)} className={className} label={label} lively={lively} />;
  return <span className={`collage snap ${className}`} data-n={1}><span>{url ? <img src={url} alt={label ?? ''} decoding="async" draggable={false} /> : <span className="pic-wait" />}</span></span>;
}

/** Buttons that end in one photo. A phone gets the camera as well. */
export function PhotoButtons({ onFile, busy, again }: { onFile: (file: File) => void; busy?: boolean; again?: boolean }) {
  const wide = useWide();
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null);
  const got = (e: React.ChangeEvent<HTMLInputElement>) => { const [file] = pictures(e.target.files); e.target.value = ''; if (file) onFile(file); };
  return (
    <div className="photobtns">
      {!wide && <Button tone={again ? 'outline' : 'solid'} disabled={busy} onClick={() => camera.current?.click()}>{busy ? 'Reading…' : again ? 'Take another' : 'Take photo'}</Button>}
      <Button tone={wide && !again ? 'solid' : 'outline'} disabled={busy} onClick={() => gallery.current?.click()}>{wide ? (busy ? 'Reading…' : again ? 'Change photo' : 'Choose a photo') : 'Gallery'}</Button>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={got} />
      <input ref={gallery} type="file" accept="image/*" hidden onChange={got} />
    </div>
  );
}

/** Adds a photo to a worn look. */
export function SnapDialog({ entry }: { entry: Entry }) {
  const d = useData();
  const { attempt, close, toast } = useDialogs();
  const [busy, setBusy] = useState(false);
  const add = async (file: File) => {
    setBusy(true);
    await attempt(async () => { const undo = await setSnap(entry.id, await readPhoto(file)); close(); toast(entry.photo ? 'Photo changed.' : 'In your diary.', undo); });
    setBusy(false);
  };
  return (
    <Modal size="sm" kicker={dayMonth(entry.day)} title="How did it" accent="look?" sub={`A mirror photo of ${lookName(entry, d.outfit, d.piece)} is plenty. It’s only for you.`}>
      <PhotoButtons onFile={(f) => void add(f)} busy={busy} />
    </Modal>
  );
}

/** One photo from the diary, with what was worn. The arrows go through the rest. */
export function SnapView({ entry: first, all }: { entry: Entry; all?: Entry[] }) {
  const d = useData();
  const { attempt, close, toast, open } = useDialogs();
  const [id, setId] = useState(first.id);
  const [busy, setBusy] = useState(false);
  const entry = d.entries.find((e) => e.id === id) ?? first;
  const url = usePhoto(entry.photo);
  const i = all?.findIndex((e) => e.id === id) ?? -1, older = all?.[i + 1], newer = i > 0 ? all![i - 1] : undefined;
  const name = lookName(entry, d.outfit, d.piece), pieces = lookPieces(entry.pieceIds, d);
  const change = async (file: File) => { setBusy(true); await attempt(async () => toast('Photo changed.', await setSnap(entry.id, await readPhoto(file)))); setBusy(false); };
  const remove = () => attempt(async () => { const undo = await setSnap(entry.id); close(); toast('Photo removed. The wear stays logged.', undo); });
  const share = () => attempt(async () => {
    const p = await storedPhoto(entry.photo!);
    if (!p) throw new Error('This photo isn’t on this device yet.');
    const blob = new Blob([p.data], { type: p.type }), file = `clothcare-${entry.day}.jpg`;
    if (canSharePictures) await sharePicture(file, name, blob); else download(file, blob);
  });
  return (
    <Modal kicker={nearDay(entry.day) === dayMonth(entry.day) ? dayMonthYear(entry.day) : `${nearDay(entry.day)} · ${dayMonthYear(entry.day)}`} title={name}
      foot={<><span className="turner">{all && all.length > 1 && <><IconButton icon="left" size="sm" label="Newer" disabled={!newer} onClick={() => setId(newer!.id)} /><IconButton icon="right" size="sm" label="Older" disabled={!older} onClick={() => setId(older!.id)} /></>}</span><div className="mfoot-acts"><Button tone="ghost" onClick={() => void remove()}>Remove</Button><Button onClick={() => void share()}>{canSharePictures ? 'Share' : 'Save'}</Button></div></>}>
      <div className="snapview">{url ? <img src={url} alt={`You in ${name}`} /> : url === '' ? <p>This photo isn’t on this device yet.</p> : <span className="pic-wait" />}</div>
      <div className="snappieces">{pieces.map((p) => <Link key={p.id} to={`/wardrobe/${p.id}`}><Pic piece={p} /><span>{p.name}</span></Link>)}</div>
      <div className="snapacts"><PhotoButtons onFile={(f) => void change(f)} busy={busy} again /><Link className="more" to={`/calendar?day=${entry.day}`} onClick={() => open(null)}>Open the day <Icon name="arrow" /></Link></div>
    </Modal>
  );
}
