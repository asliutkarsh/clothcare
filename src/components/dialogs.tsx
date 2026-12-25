import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { essentials, logWear, packPieces, planLook, removeEntry, saveTrip, setAway, setCare } from '../data/actions';
import { exportBackup, readBackup, restoreBackup, type Backup } from '../data/backup';
import { addDays, daysBetween, toDay, today } from '../data/days';
import { saveSettings } from '../data/db';
import type { Day, Outfit, Piece, Place, Trip } from '../data/types';
import { agoText, awayText, dayMonth, dayMonthYear, money, nearDay, plural, stateOf, weekday } from '../lib/format';
import { useAccount } from '../lib/account';
import { native, saveFile } from '../lib/native';
import { lookPieces, useData } from '../lib/store';
import { lockText, unlockText, isLocked } from '../lib/lock';
import { useWeather, type Forecast } from '../lib/weather';
import { Modal, useDialogs } from './dialog';
import { AwayDialog } from './extras';
import { Pill } from './motion';
import { PlaceField } from './place';
import { Badge, Button, Chip, Empty, Field, Icon, LookPic, Pic, Toggle, outfitCost, pieceMeta } from './ui';

type Look = { outfitId: string } | { pieceIds: string[] };

/** Logging and planning, each with a message that can undo it. */
export function useWear() {
  const { toast, attempt, close } = useDialogs();
  const d = useData();
  return {
    wear: (look: Look, name: string, day: Day = today()) => attempt(async () => {
      const same = (d.byDay.get(day) ?? []).some((e) => e.kind === 'worn' && 'outfitId' in look && e.outfitId === look.outfitId);
      const id = await logWear(day, look);
      close();
      if (same) toast(`${name} is already logged for ${nearDay(day).toLowerCase()}.`);
      else toast(`${name} logged${day === today() ? '' : ` for ${nearDay(day)}`}.`, () => removeEntry(id));
    }),
    plan: (day: Day, look: Look, name: string) => attempt(async () => {
      const id = await planLook(day, look);
      close();
      toast(`${name} planned for ${nearDay(day)}.`, () => removeEntry(id));
    }),
    back: (p: Piece) => attempt(async () => { const undo = await setAway(p.id); close(); toast(`${p.name} is back.`, undo); }),
    wash: (ids: string[]) => attempt(async () => {
      const before = ids.map((id) => d.piece.get(id)).filter((p) => p !== undefined);
      const undo = await setCare(ids, 'dirty');
      close();
      toast(`${before.length === 1 ? before[0].name : plural(before.length, 'piece')} sent to laundry.`, undo);
    }),
  };
}

const LookOption = ({ outfit, on, onPick, mark }: { outfit: Outfit; on: boolean; onPick: () => void; mark?: string }) => {
  const d = useData();
  const pieces = lookPieces(outfit.pieceIds, d);
  const n = d.looks.get(outfit.id)?.count ?? 0;
  const cost = outfitCost(outfit, d);
  return (
    <button type="button" className={`opt${on ? ' on' : ''}`} role="radio" aria-checked={on} onClick={onPick}>
      <LookPic pieces={pieces} />
      <span className="opt-txt">
        <span className="opt-title"><strong>{outfit.name}</strong>{mark && <span className="opt-mark">{mark}</span>}</span>
        <span>{[plural(pieces.length, 'piece'), n ? `Worn ${n}×` : 'Not worn yet', cost !== undefined && `${money(cost, d.settings.currency)} / wear`].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="radio"><Icon name="check" /></span>
    </button>
  );
};

/** Choose a saved look for a day: to log it as worn, or to plan it. */
export function LookDialog({ day: first = today(), mode, outfitId, onPick }: { day?: Day; mode: 'wear' | 'plan'; outfitId?: string; onPick?: (id: string) => void }) {
  const d = useData();
  const go = useNavigate();
  const { wear, plan } = useWear();
  const [day, setDay] = useState(first);
  const [query, setQuery] = useState('');
  const planned = new Set((d.byDay.get(day) ?? []).filter((e) => e.kind === 'planned').map((e) => e.outfitId));
  const options = useMemo(() => {
    const last = (o: Outfit) => d.looks.get(o.id)?.last ?? '';
    return d.outfits.filter((o) => !o.draft && o.pieceIds.length && o.name.toLowerCase().includes(query.trim().toLowerCase()))
      .sort((a, b) => +planned.has(b.id) - +planned.has(a.id) || +(b.id === outfitId) - +(a.id === outfitId) || last(b).localeCompare(last(a)) || a.name.localeCompare(b.name));
  }, [d, day, query]);
  const [picked, setPicked] = useState<string>();
  const choice = options.find((o) => o.id === (picked ?? outfitId)) ?? options[0];
  const wearing = mode === 'wear';
  const press = choice ? lookPieces(choice.pieceIds, d).filter((p) => p.away || p.status !== 'clean') : [];
  const save = () => {
    if (!choice) return;
    if (onPick) return onPick(choice.id);
    void (wearing ? wear({ outfitId: choice.id }, choice.name, day) : plan(day, { outfitId: choice.id }, choice.name));
  };
  return (
    <Modal kicker={wearing ? 'Log outfit' : 'Plan a look'} title={wearing ? (day === today() ? 'What are you' : 'What did you') : 'What will you'} accent={wearing ? (day === today() ? 'wearing?' : 'wear?') : 'wear?'}
      sub={wearing ? 'Worn pieces update their wear count, cost per wear and care status.' : 'It shows on your calendar, ready for the day.'}
      foot={<><span className="mfoot-note">{press.length ? `${press[0].name}${press.length > 1 ? ` and ${press.length - 1} more` : ''}: ${stateOf(press[0]).label.toLowerCase()}` : ''}</span><Button arrow disabled={!choice} onClick={save}>{choice ? `${wearing ? 'Log' : 'Plan'} ${choice.name}` : 'Choose a look'}</Button></>}>
      {!onPick && (
        <label className="daterow"><span className="dl"><Icon name="calendar" />{nearDay(day)} · {dayMonth(day)}</span><span className="date-change">Change day</span>
          <input type="date" value={day} max={wearing ? today() : undefined} min={wearing ? undefined : today()} aria-label="Day" onChange={(e) => { if (e.target.value) setDay(e.target.value); }} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* opens by itself */ } }} />
        </label>
      )}
      {d.outfits.filter((o) => !o.draft).length > 6 && <SearchBox value={query} onChange={setQuery} label="Search looks" />}
      <div className="opts" role="radiogroup" aria-label="Saved looks">
        {options.map((o) => <LookOption key={o.id} outfit={o} on={o === choice} onPick={() => setPicked(o.id)} mark={planned.has(o.id) ? 'Planned' : undefined} />)}
        {!options.length && <p className="msub">{query ? 'No saved look matches that.' : 'You don’t have any saved looks yet.'}</p>}
      </div>
      <button type="button" className="more" onClick={() => go(`/outfits/new?${wearing ? 'wear' : 'plan'}=${day}`)}>{options.length ? 'None of these? ' : ''}Build a look <Icon name="arrow" /></button>
      {wearing && !onPick && <button type="button" className="more" onClick={() => go(`/diary/new?day=${day}`)}><Icon name="camera" />Start from a photo</button>}
    </Modal>
  );
}

/** Choose a day for a look or a single piece. */
export function DayDialog({ look, name }: { look: Look; name: string }) {
  const d = useData();
  const { plan } = useWear();
  const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i));
  const [day, setDay] = useState(days[1]);
  const weather = useWeather(d.settings.place);
  const taken = (d.byDay.get(day) ?? []).filter((e) => e.kind === 'planned');
  return (
    <Modal kicker="Plan for a day" title="When will you" accent="wear it?" sub={name}
      foot={<><span className="mfoot-note">{taken.length ? `Already planned: ${plural(taken.length, 'look')}` : ''}</span><Button arrow onClick={() => void plan(day, look, name)}>Plan for {nearDay(day)}</Button></>}>
      <div className="daypick" role="radiogroup" aria-label="Day">
        {days.map((x) => {
          const w = weather?.days[x];
          return <button key={x} type="button" role="radio" aria-checked={x === day} className={x === day ? 'on' : ''} onClick={() => setDay(x)}><span>{x === today() ? 'Today' : weekday(x)}</span><b>{Number(x.slice(8))}</b><small>{w ? `${w.max}°` : ''}</small>{d.byDay.get(x)?.some((e) => e.kind === 'planned') && <i />}</button>;
        })}
      </div>
      <label className="more">Another date <input className="date-inline" type="date" min={today()} value={day} onChange={(e) => { if (e.target.value) setDay(e.target.value); }} /></label>
    </Modal>
  );
}

export function QuickActions({ piece }: { piece: Piece }) {
  const go = useNavigate();
  const { open } = useDialogs();
  const { wear, wash, back } = useWear();
  const d = useData();
  const act = (icon: Parameters<typeof Icon>[0]['name'], title: string, text: string, onClick: () => unknown, primary = false) => (
    <button type="button" className={`act${primary ? ' primary' : ''}`} onClick={() => void onClick()}><span className="act-ic"><Icon name={icon} /></span><span className="act-txt"><strong>{title}</strong><span>{text}</span></span><span className="chev"><Icon name="right" /></span></button>
  );
  return (
    <Modal kicker="Quick actions" title={piece.name} sub={`${stateOf(piece).label} · ${pieceMeta(piece, d)}`}>
      <div className="acts">
        {act('check', 'Mark worn today', 'Adds one wear and updates cost per wear', () => wear({ pieceIds: [piece.id] }, piece.name), true)}
        {act('calendar', 'Plan for a day', 'Put it on your calendar', () => open(<DayDialog look={{ pieceIds: [piece.id] }} name={piece.name} />))}
        {piece.away ? act('undo', 'It’s back', awayText(piece.away), () => back(piece)) : act('luggage', 'It’s away', 'Lent out, in repair or stored', () => open(<AwayDialog piece={piece} />))}
        {!piece.away && piece.status !== 'dirty' && act('wash', 'Send to laundry', 'Moves it to the wash', () => wash([piece.id]))}
        {act('sparkles', 'Style it', 'Start a new look with this piece', () => go(`/outfits/new?pieces=${piece.id}`))}
        {act('open', 'Open full details', 'Care notes, wear history and cost per wear', () => go(`/wardrobe/${piece.id}`))}
      </div>
    </Modal>
  );
}

export const SearchBox = ({ value, onChange, label, autoFocus }: { value: string; onChange: (v: string) => void; label: string; autoFocus?: boolean }) => (
  <label className="search-pill"><Icon name="search" /><input type="search" enterKeyHint="search" value={value} placeholder={`${label}…`} aria-label={label} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />{value && <button type="button" aria-label="Clear search" onClick={() => onChange('')}><Icon name="x" /></button>}</label>
);

export const matches = (p: Piece, q: string) => {
  const words = q.toLowerCase().replaceAll('#', '').split(/\s+/).filter(Boolean);
  const text = [p.name, p.category, p.colour, p.fabric, p.size, ...p.tags].join(' ').toLowerCase();
  return words.every((w) => text.includes(w));
};

/** Pick several pieces from the wardrobe. */
export function PiecePicker({ title, accent, action, have, onDone }: { title: string; accent: string; action: string; have: string[]; onDone: (ids: string[]) => unknown }) {
  const d = useData();
  const { attempt, close } = useDialogs();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const list = d.pieces.filter((p) => !have.includes(p.id) && matches(p, query));
  return (
    <Modal kicker="From your wardrobe" title={title} accent={accent} size="lg" foot={<><span className="mfoot-note">{plural(picked.length, 'piece')} chosen</span><Button arrow disabled={!picked.length} onClick={() => void attempt(async () => { await onDone(picked); close(); })}>{action}</Button></>}>
      <SearchBox value={query} onChange={setQuery} label="Search by name or tag" />
      <PickGrid pieces={list} picked={picked} onToggle={(id) => setPicked((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]))} />
      {!list.length && <p className="msub">{query ? 'Nothing matches that search.' : 'Every piece is already here.'}</p>}
    </Modal>
  );
}
export const PickGrid = ({ pieces, picked, onToggle }: { pieces: Piece[]; picked: string[]; onToggle: (id: string) => void }) => (
  <div className="pgrid">
    {pieces.map((p) => {
      const on = picked.includes(p.id);
      return <button key={p.id} type="button" className={`pick${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onToggle(p.id)}><span className="pick-img"><Pic piece={p} /><span className="pick-badge"><Icon name={on ? 'check' : 'plus'} /></span></span><span className="pick-name">{p.name}</span><span className="pick-sub">{p.category} · {stateOf(p).label}</span></button>;
    })}
  </div>
);

const wet = (f: Forecast | undefined, a: Day, b: Day) => Object.entries(f?.days ?? {}).some(([x, w]) => x >= a && x <= b && w.rain >= 50);

export function TripDialog({ trip }: { trip?: Trip }) {
  const go = useNavigate();
  const { close, attempt, toast } = useDialogs();
  const [place, setPlace] = useState<Place | undefined>(trip?.place);
  const [city, setCity] = useState(trip?.city ?? '');
  const [name, setName] = useState(trip?.name ?? '');
  const [start, setStart] = useState(trip?.start ?? addDays(today(), 7));
  const [end, setEnd] = useState(trip?.end ?? addDays(today(), 10));
  const [auto, setAuto] = useState(true);
  const forecast = useWeather(place);
  const nights = daysBetween(start, end);
  const span = Object.entries(forecast?.days ?? {}).filter(([x]) => x >= start && x <= end).map(([, w]) => w);
  const save = () => attempt(async () => {
    const input = { name: name.trim(), city: city.trim(), start, end, place };
    const id = await saveTrip(trip || !auto ? input : { ...input, packing: essentials(nights, wet(forecast, start, end)) }, trip?.id);
    close();
    if (trip) toast('Trip updated.'); else go(`/trips/${id}`);
  });
  return (
    <Modal kicker={trip ? 'Edit trip' : 'New trip'} title={trip ? 'Change the' : 'Where to'} accent={trip ? 'plan.' : 'next?'} sub={trip ? 'Day notes and your packing list stay as they are.' : 'Pick a place and dates, then choose looks from what you already own.'}
      foot={<><span className="mfoot-note">{nights >= 0 ? plural(nights + 1, 'day') : ''}</span><div className="mfoot-acts"><Button tone="ghost" onClick={close}>Cancel</Button><Button arrow onClick={() => void save()}>{trip ? 'Save trip' : 'Create trip'}</Button></div></>}>
      <PlaceField label="Destination" value={city} onText={(t) => { setCity(t); setPlace(undefined); }} onPlace={(p) => { setCity(p.name); setPlace(p); }}
        hint={span.length ? `Forecast: ${Math.min(...span.map((w) => w.min))}–${Math.max(...span.map((w) => w.max))}°C${wet(forecast, start, end) ? ', rain likely' : ''}` : place ? 'The forecast appears within 16 days of the trip.' : 'Choose a match to see its forecast.'} />
      <div className="grid2">
        <Field label="Start date" type="date" value={start} onChange={(e) => { const v = e.target.value; if (!v) return; if (end < v) setEnd(addDays(v, Math.max(0, nights))); setStart(v); }} />
        <Field label="End date" type="date" value={end} min={start} onChange={(e) => e.target.value && setEnd(e.target.value)} />
      </div>
      <Field label="Trip name" placeholder={city || 'Optional'} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      {!trip && <div className="autorow"><Toggle on={auto} onChange={setAuto} label="Start a packing list" /><div className="autorow-txt"><strong>Start a packing list</strong><span>Everyday essentials, sized to your trip. Pieces join as you choose looks.</span></div></div>}
    </Modal>
  );
}

const kb = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function BackupDialog({ start = 'export' }: { start?: 'export' | 'import' }) {
  const d = useData();
  const account = useAccount();
  const { attempt, toast, close } = useDialogs();
  const [tab, setTab] = useState(start);
  const [photos, setPhotos] = useState(true);
  const [lock, setLock] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState<string>();
  const [found, setFound] = useState<{ name: string; size: number; data: Backup }>();
  const input = useRef<HTMLInputElement>(null);
  const run = async (job: () => Promise<unknown>) => { setBusy(true); await attempt(job); setBusy(false); };

  const save = () => run(async () => {
    if (lock && phrase.length < 8) throw new Error('Use a passphrase of at least 8 characters.');
    const text = JSON.stringify(await exportBackup(photos));
    const ok = await saveFile(`clothcare-${today()}.json`, lock ? await lockText(text, phrase) : text);
    if (!ok) return;
    await saveSettings({ lastBackup: Date.now() });
    close(); toast('Backup saved.');
  });
  const read = (file: File) => run(async () => {
    const text = await file.text();
    setFound(undefined); setLocked(undefined); setPhrase('');
    if (isLocked(text)) setLocked(text); else setFound({ name: file.name, size: file.size, data: readBackup(text) });
  });
  const unlock = () => run(async () => {
    const text = await unlockText(locked!, phrase);
    setFound({ name: 'Locked backup', size: text.length, data: readBackup(text) }); setLocked(undefined);
  });
  const restore = () => run(async () => { await restoreBackup(found!.data); close(); toast('Backup restored.'); });
  const rows = (a: ReactNode, b: ReactNode, c?: ReactNode) => <tr><th scope="row">{a}</th><td>{b}</td>{c !== undefined && <td>{c}</td>}</tr>;

  return (
    <Modal kicker="Data & privacy" title="Your wardrobe," accent="portable." sub="Take everything with you, or restore a backup on another device. One file, yours to keep."
      foot={tab === 'export' ? <><span className="mfoot-note">{d.settings.lastBackup ? `Last backup ${agoText(toDay(new Date(d.settings.lastBackup)))}` : 'No backup yet'}</span><Button arrow disabled={busy} onClick={() => void save()}>{busy ? 'Preparing…' : 'Save backup'}</Button></>
        : found ? <><span className="mfoot-note">This replaces what’s on this device{account ? ' and in your account' : ''}</span><Button tone="danger" disabled={busy} onClick={() => void restore()}>{busy ? 'Restoring…' : 'Replace and restore'}</Button></> : undefined}>
      <div className="tabs2" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'export'} className={tab === 'export' ? 'on' : ''} onClick={() => { setTab('export'); setPhrase(''); }}>{tab === 'export' && <Pill id="backup" tone="surface" />}<Icon name="export" />Export</button>
        <button type="button" role="tab" aria-selected={tab === 'import'} className={tab === 'import' ? 'on' : ''} onClick={() => { setTab('import'); setPhrase(''); }}>{tab === 'import' && <Pill id="backup" tone="surface" />}<Icon name="import" />Import</button>
      </div>
      {tab === 'export' ? <>
        <div className="filecard"><span className="fic"><Icon name="json" /></span><div className="ftxt"><strong>clothcare-{today()}.json</strong><span>{plural(d.piece.size, 'piece')} · {plural(d.outfits.length, 'look')} · {plural(d.trips.length, 'trip')} · {plural(d.entries.filter((e) => e.kind === 'worn').length, 'logged look')}</span></div><Badge tone="clean">Ready</Badge></div>
        <div className="autorow"><Toggle on={photos} onChange={setPhotos} label="Include photos" /><div className="autorow-txt"><strong>Include photos</strong><span>Needed to move to another device. Makes the file bigger.</span></div></div>
        <div className="autorow"><Toggle on={lock} onChange={setLock} label="Lock with a passphrase" /><div className="autorow-txt"><strong>Lock with a passphrase</strong><span>If you forget it, the file can’t be opened.</span></div></div>
        {lock && <Field label="Passphrase" type="password" autoComplete="new-password" value={phrase} hint="At least 8 characters." onChange={(e) => setPhrase(e.target.value)} />}
      </> : <>
        <button type="button" className="import" disabled={busy} onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void read(f); }}>
          <span className="iic"><Icon name="upload" /></span><span className="itxt"><strong>Choose a backup file</strong><span>You’ll see what’s inside before anything changes.</span></span>
        </button>
        <input ref={input} type="file" accept={native ? '*/*' : '.json,application/json'} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
        {locked && <form className="unlock" onSubmit={(e) => { e.preventDefault(); void unlock(); }}><Field label="Passphrase" type="password" autoFocus value={phrase} hint="This backup is locked." onChange={(e) => setPhrase(e.target.value)} /><Button type="submit" disabled={busy || !phrase}>Unlock</Button></form>}
        {found && <>
          <div className="filecard"><span className="fic"><Icon name="json" /></span><div className="ftxt"><strong>{found.name}</strong><span>{kb(found.size)} · made {dayMonthYear(found.data.exportedAt.slice(0, 10))}</span></div><Badge tone="clean">Checked</Badge></div>
          <table className="compare"><thead><tr><th scope="col" /><th scope="col">Now</th><th scope="col">After</th></tr></thead><tbody>
            {rows('Pieces', d.piece.size, found.data.pieces.length)}{rows('Looks', d.outfits.length, found.data.outfits.length)}{rows('Calendar entries', d.entries.length, found.data.entries.length)}{rows('Trips', d.trips.length, found.data.trips.length)}
          </tbody></table>
        </>}
      </>}
    </Modal>
  );
}

/** Bring looks' pieces onto a trip's packing list when they are planned for one of its days. */
export async function planForTrip(trip: Trip, day: Day, outfit: Outfit) {
  await planLook(day, { outfitId: outfit.id });
  await packPieces(trip.id, outfit.pieceIds);
}

export const NoLooks = () => <Empty icon="sparkles" title="No looks yet" action={<Button to="/outfits/new" arrow>Build a look</Button>}>Combine pieces you own into looks you can plan, wear and repeat.</Empty>;
export { Chip };
