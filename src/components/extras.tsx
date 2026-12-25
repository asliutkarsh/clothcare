import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useNavigate } from 'react-router';
import { letGo, planLook, removeEntry, setAway, type NewPhoto } from '../data/actions';
import { addDays, fromDay, today } from '../data/days';
import type { Away, Day, Gone, Piece } from '../data/types';
import { cleanBackground } from '../lib/cutout';
import { agoText, lookName, money, plural, readPrice, weekday } from '../lib/format';
import { canSharePictures, download, native, sharePicture } from '../lib/native';
import { boxes, LOOSE } from '../lib/season';
import { lookPieces, useData } from '../lib/store';
import { planWeek } from '../lib/suggest';
import { skyIcon, useWeather } from '../lib/weather';
import { Modal, useDialogs } from './dialog';
import { ease } from './motion';
import { Button, Field, Icon, IconButton, LookPic, Pic, type IconName } from './ui';

/** Fills the open days ahead with saved looks. Each day can be changed or left out before anything is saved. */
export function WeekDialog() {
  const d = useData();
  const go = useNavigate();
  const { attempt, close, toast } = useDialogs();
  const weather = useWeather(d.settings.place);
  const days = useMemo(() => { const start = d.byDay.get(today())?.length ? 1 : 0; return Array.from({ length: 7 }, (_, i) => addDays(today(), i + start)); }, []);
  const [not, setNot] = useState<Record<Day, string[]>>({});
  const [off, setOff] = useState<Day[]>([]);
  const week = planWeek(d, days, weather, not);
  const chosen = week.filter((x) => x.outfit && !off.includes(x.day));
  const empty = week.filter((x) => !x.outfit && !x.taken).length;
  const another = (day: Day, id: string) => {
    const next = { ...not, [day]: [...(not[day] ?? []), id] };
    // Once every look has been turned down for a day, start over.
    setNot(planWeek(d, days, weather, next).find((x) => x.day === day)?.outfit ? next : { ...not, [day]: [id] });
  };
  const save = () => attempt(async () => {
    const ids: string[] = [];
    for (const x of chosen) ids.push(await planLook(x.day, { outfitId: x.outfit!.id }));
    close();
    toast(`${plural(ids.length, 'day')} planned.`, () => Promise.all(ids.map(removeEntry)));
  });
  return (
    <Modal kicker="Plan ahead" title="The week," accent="dressed." sub={weather ? 'Chosen for the forecast from looks you haven’t worn lately.' : 'Chosen from looks you haven’t worn lately.'}
      foot={<><span className="mfoot-note">{empty > 0 && chosen.length > 0 ? `${plural(empty, 'day')} left open` : ''}</span><Button arrow disabled={!chosen.length} onClick={() => void save()}>{chosen.length ? `Plan ${plural(chosen.length, 'day')}` : 'Nothing to plan'}</Button></>}>
      <ul className="weekrows">{week.map(({ day, outfit, taken }) => {
        const w = weather?.days[day], on = !!outfit && !off.includes(day);
        const last = outfit && d.looks.get(outfit.id)?.last;
        return (
          <li key={day} data-off={!!outfit && !on} data-taken={!!taken}>
            <span className="wk-day"><b>{day === today() ? 'Today' : weekday(day)}</b><strong>{fromDay(day).getDate()}</strong>{w && <small><Icon name={skyIcon(w.code)} />{w.max}°</small>}</span>
            <span className="wk-look"><AnimatePresence mode="popLayout" initial={false}><motion.span key={outfit?.id ?? taken?.id ?? 'none'} initial={{ y: 26, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -26, opacity: 0 }} transition={{ duration: 0.22, ease }}>
              <LookPic pieces={lookPieces(outfit?.pieceIds ?? taken?.pieceIds ?? [], d)} />
              <span className="wk-txt"><strong>{outfit?.name ?? (taken ? lookName(taken, d.outfit, d.piece) : 'Open')}</strong><small>{taken ? (taken.kind === 'worn' ? 'Already worn' : 'Already planned') : outfit ? (last ? `Last worn ${agoText(last)}` : 'Not worn yet') : 'No look left that suits this day'}</small></span>
            </motion.span></AnimatePresence></span>
            {outfit && <span className="wk-acts"><IconButton icon="shuffle" size="sm" tone="ghost" label={`Another look for ${weekday(day)}`} onClick={() => another(day, outfit.id)} /><button type="button" className="wk-tick" role="checkbox" aria-checked={on} aria-label={`Plan ${outfit.name} for ${weekday(day)}`} onClick={() => setOff((v) => (on ? [...v, day] : v.filter((x) => x !== day)))}>{on && <span className="chkmark"><Icon name="check" /></span>}</button></span>}
          </li>
        );
      })}</ul>
      {empty > 0 && <button type="button" className="more" onClick={() => go('/shuffle')}>Need more looks? Shuffle a new one <Icon name="arrow" /></button>}
    </Modal>
  );
}

/** Shows a picture made on this device, then shares or saves it. */
export function ShareDialog({ title, file, make }: { title: string; file: string; make: () => Promise<Blob> }) {
  const { attempt, close, toast } = useDialogs();
  const [pic, setPic] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    let live = true, url = '';
    void attempt(async () => { const blob = await make(); url = URL.createObjectURL(blob); if (live) setPic({ blob, url }); else URL.revokeObjectURL(url); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, []);
  const name = `${file.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'look'}.png`;
  const save = () => { download(name, pic!.blob); close(); toast('Picture saved to your downloads.'); };
  const share = () => attempt(async () => { if (await sharePicture(name, title, pic!.blob)) close(); });
  return (
    <Modal kicker="Share" title="Ready to" accent="send." size="sm"
      foot={<>{!native && canSharePictures ? <Button tone="outline" disabled={!pic} onClick={save}>Save</Button> : <span />}{canSharePictures ? <Button arrow disabled={!pic} onClick={() => void share()}>Share picture</Button> : <Button disabled={!pic} onClick={save}>Save picture</Button>}</>}>
      <div className="poster">{pic ? <motion.img src={pic.url} alt={`Picture of ${title}`} initial={{ opacity: 0, scale: 0.94, rotate: -2 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 22 }} /> : <span className="pic-wait" />}</div>
      <p className="msub">Only this picture is shared, nothing else in your wardrobe.</p>
    </Modal>
  );
}

export const goneWord: Record<Gone['how'], string> = { sold: 'Sold', donated: 'Donated', given: 'Given away', worn: 'Worn out' };
const ways: [Gone['how'], IconName, string][] = [['donated', 'give', 'To a charity or a clothes bank'], ['given', 'user', 'To someone who’ll wear it'], ['sold', 'tag', 'It comes off what the piece cost you'], ['worn', 'repeat', 'Had a full life. Recycle it if you can']];

export function LetGoDialog({ piece, onDone, start = 'donated' }: { piece: Piece; onDone?: () => void; start?: Gone['how'] }) {
  const d = useData();
  const { attempt, close, toast } = useDialogs();
  const [how, setHow] = useState(start);
  const [got, setGot] = useState('');
  const n = d.wears.get(piece.id)?.count ?? 0;
  const amount = readPrice(got), wrong = how === 'sold' && amount !== undefined && !(amount >= 0 && Number.isFinite(amount));
  const save = () => attempt(async () => {
    if (wrong) throw new Error('Use a number, like 45 or 45.50.');
    const undo = await letGo(piece.id, how, amount);
    close(); onDone?.();
    toast(`${piece.name} has left your wardrobe.`, undo);
  });
  return (
    <Modal kicker="Let it go" title={n ? `${plural(n, 'wear')} later,` : 'Time to'} accent={n ? 'thank you.' : 'pass it on.'} sub="It leaves your wardrobe, looks and plans. Days you wore it stay on the calendar, and you can bring it back."
      foot={<><span /><div className="mfoot-acts"><Button tone="ghost" onClick={close}>Keep it</Button><Button onClick={() => void save()}>Let it go</Button></div></>}>
      <div className="gonehead"><Pic piece={piece} /><span><strong>{piece.name}</strong><small>{[piece.category, piece.price !== undefined && `Bought for ${money(piece.price, d.settings.currency)}`].filter(Boolean).join(' · ')}</small></span></div>
      <div className="opts" role="radiogroup" aria-label="Where it goes">{ways.map(([k, icon, text]) => <button key={k} type="button" role="radio" aria-checked={how === k} className={`opt way${how === k ? ' on' : ''}`} onClick={() => setHow(k)}><span className="act-ic"><Icon name={icon} /></span><span className="opt-txt"><strong className="opt-title">{goneWord[k]}</strong><span>{text}</span></span><span className="radio"><Icon name="check" /></span></button>)}</div>
      <AnimatePresence initial={false}>{how === 'sold' && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2, ease }} style={{ overflow: 'hidden' }}><Field label={`What it sold for (${d.settings.currency})`} value={got} inputMode="decimal" placeholder="Optional" error={wrong ? 'Use a number, like 45 or 45.50.' : ''} onChange={(e) => setGot(e.target.value)} /></motion.div>}</AnimatePresence>
    </Modal>
  );
}

const places: [Away['how'], IconName, string, string, string][] = [['lent', 'user', 'Lent out', 'Someone else is wearing it', 'Who has it?'], ['repair', 'scissors', 'In repair', 'At the tailor or the cobbler', 'Where is it?'], ['stored', 'archive', 'Stored', 'Out of season, or in a box', 'Where is it?']];

/** Takes a piece out of suggestions and the laundry for a while, without it leaving the wardrobe. */
export function AwayDialog({ piece }: { piece: Piece }) {
  const d = useData();
  const { attempt, close, toast } = useDialogs();
  const [f, setF] = useState<Away>(() => piece.away ?? { how: 'lent', since: today() });
  const now = places.find(([k]) => k === f.how)!;
  const save = () => attempt(async () => {
    const undo = await setAway(piece.id, { ...f, where: f.where?.trim() || undefined, back: f.back || undefined });
    close();
    toast(`${piece.name} is marked as ${now[2].toLowerCase()}.`, undo);
  });
  return (
    <Modal kicker="Away for now" title="Not here" accent="to wear." sub="It stays in your wardrobe, but suggestions and the laundry leave it out until it’s back."
      foot={<><span /><Button onClick={() => void save()}>Save</Button></>}>
      <div className="opts" role="radiogroup" aria-label="Where it is">{places.map(([k, icon, title, text]) => <button key={k} type="button" role="radio" aria-checked={f.how === k} className={`opt way${f.how === k ? ' on' : ''}`} onClick={() => setF({ ...f, how: k })}><span className="act-ic"><Icon name={icon} /></span><span className="opt-txt"><strong className="opt-title">{title}</strong><span>{text}</span></span><span className="radio"><Icon name="check" /></span></button>)}</div>
      <div className="fgrid pairs">
        <Field label={now[4]} value={f.where ?? ''} maxLength={40} placeholder="Optional" list={f.how === 'stored' ? 'boxes' : undefined} onChange={(e) => setF({ ...f, where: e.target.value })} />
        <Field label="Due back" type="date" min={today()} value={f.back ?? ''} onChange={(e) => setF({ ...f, back: e.target.value })} />
        <datalist id="boxes">{boxes(d).map((b) => b.name !== LOOSE && <option key={b.name} value={b.name} />)}</datalist>
      </div>
    </Modal>
  );
}

/** Takes the background off a photo, with a before and after to judge by. */
export function CleanDialog({ photo, onDone }: { photo: Blob; onDone: (p: NewPhoto) => void }) {
  const { close } = useDialogs();
  const [strength, setStrength] = useState(50);
  const [before] = useState(() => URL.createObjectURL(photo));
  const [out, setOut] = useState<{ photo?: NewPhoto; url?: string; error?: string }>();
  useEffect(() => () => URL.revokeObjectURL(before), [before]);
  useEffect(() => {
    let live = true, url = '';
    const timer = setTimeout(async () => {
      try {
        const p = await cleanBackground(photo, strength / 100);
        url = URL.createObjectURL(new Blob([p.data], { type: p.type }));
        if (live) setOut({ photo: p, url });
      } catch (e) { if (live) setOut({ error: e instanceof Error && e.name === 'Error' ? e.message : 'This photo couldn’t be changed. Try another one.' }); }
    }, out ? 180 : 320);
    return () => { live = false; clearTimeout(timer); setTimeout(() => url && URL.revokeObjectURL(url), 1000); };
  }, [strength]);
  const side = (label: string, body: ReactNode) => <figure><div>{body}</div><figcaption>{label}</figcaption></figure>;
  return (
    <Modal kicker="Photo" title="Just the" accent="piece." sub="Takes away a plain background, on this device."
      foot={<><span className="mfoot-note" /><div className="mfoot-acts"><Button tone="ghost" onClick={close}>Keep the original</Button><Button disabled={!out?.photo} onClick={() => { onDone(out!.photo!); close(); }}>Use this</Button></div></>}>
      <div className="sides">{side('Before', <img src={before} alt="The photo as it was" />)}{side('After', out?.url ? <motion.img key={out.url} src={out.url} alt="The photo without its background" initial={{ clipPath: 'inset(0 100% 0 0)' }} animate={{ clipPath: 'inset(0 0% 0 0)' }} transition={{ duration: 0.5, ease }} /> : out?.error ? <p>{out.error}</p> : <span className="pic-wait" />)}</div>
      <label className="strength"><span>Take away less</span><input type="range" min="0" max="100" step="5" value={strength} aria-label="How much to take away" onChange={(e) => setStrength(Number(e.target.value))} /><span>More</span></label>
    </Modal>
  );
}
