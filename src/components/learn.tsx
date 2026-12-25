import { useState } from 'react';
import { Link } from 'react-router';
import { setFeel, setMend } from '../data/actions';
import { addDays, today } from '../data/days';
import type { Entry, Feel, Piece } from '../data/types';
import { bestDry, dryDays } from '../lib/dry';
import { feelText, leanText, loveWord, taste, toAsk, warmthWord } from '../lib/feel';
import { daytime, type Forecast } from '../lib/forecast';
import { dayMonth, lookName, nearDay, weekday, weekdayLong } from '../lib/format';
import { useData } from '../lib/store';
import { skyIcon, useWeather } from '../lib/weather';
import { Modal, useDialogs } from './dialog';
import { EntryPic } from './diary';
import { Button, Chip, Field, Icon, IconButton, type IconName } from './ui';

const warmths: [NonNullable<Feel['warmth']>, IconName][] = [['cold', 'snow'], ['right', 'check'], ['warm', 'sun']];
const loves: [NonNullable<Feel['love']>, IconName | undefined][] = [['yes', 'heart'], ['fine', undefined], ['no', undefined]];

/** Two quick questions about a worn look. Each answer is kept as it's given, and tapping it again takes it back. */
function Asks({ entry }: { entry: Entry }) {
  const d = useData();
  const { attempt } = useDialogs();
  const w = useWeather(d.settings.place)?.days[entry.day], f = entry.feel ?? {};
  const say = (patch: Feel) => { const temp = f.temp ?? (w && Math.round(daytime(w))), next = { ...f, ...(temp !== undefined && { temp }), ...patch }; return attempt(() => setFeel(entry.id, next.warmth || next.love ? next : undefined)); };
  return (
    <div className="feel-asks">
      <div className="feel-ask" role="group" aria-label="How warm it was">{warmths.map(([k, icon]) => <button key={k} type="button" aria-pressed={f.warmth === k} onClick={() => void say({ warmth: f.warmth === k ? undefined : k })}><Icon name={icon} />{warmthWord[k]}</button>)}</div>
      <div className="feel-ask" role="group" aria-label="Whether you’d wear it again">{loves.map(([k, icon]) => <button key={k} type="button" aria-pressed={f.love === k} onClick={() => void say({ love: f.love === k ? undefined : k })}>{icon && <Icon name={icon} filled={f.love === k} />}{loveWord[k]}</button>)}</div>
    </div>
  );
}

/** On Today: yesterday's look, or today's in the evening. It stays until it's answered or waved away. */
export function FeelCard() {
  const d = useData();
  const { attempt } = useDialogs();
  const now = today(), ask = d.settings.askFeel === false || d.settings.sample && !d.entries.length ? undefined : toAsk(d, now, addDays(now, -1), new Date().getHours());
  const [held, hold] = useState<string>();
  if (ask && !held) hold(ask.id);
  const entry = d.entries.find((e) => e.id === (held ?? ask?.id)), f = entry?.feel;
  if (!entry || (f && !f.warmth && !f.love)) return null;
  const name = lookName(entry, d.outfit, d.piece), done = !!f?.warmth && !!f.love, t = done ? taste(d) : undefined;
  return (
    <section className="feelcard" data-done={done}>
      <Link className="feel-pic" to={`/calendar?day=${entry.day}`} aria-label={name}><EntryPic entry={entry} /></Link>
      <div className="feel-body">
        <span className="kicker">{nearDay(entry.day)} · {name}</span>
        <h3>{done ? <>Noted. <em>Thanks.</em></> : <>How did it <em>feel?</em></>}</h3>
        <Asks entry={entry} />
        {done && <p role="status">{t?.lean ? leanText(t) : 'Suggestions take it into account from now on.'}</p>}
      </div>
      {!done && <IconButton icon="x" size="sm" tone="ghost" label="Don’t ask about this one" onClick={() => void attempt(() => setFeel(entry.id, {}))} />}
    </section>
  );
}

function FeelDialog({ id }: { id: string }) {
  const d = useData();
  const { close } = useDialogs();
  const entry = d.entries.find((e) => e.id === id);
  if (!entry) return null;
  return (
    <Modal size="sm" kicker={dayMonth(entry.day)} title="How did it" accent="feel?" sub={`${lookName(entry, d.outfit, d.piece)}. Your answers shape what’s suggested next.`} foot={<><span /><Button onClick={close}>Done</Button></>}>
      <Asks entry={entry} />
    </Modal>
  );
}
/** With a worn look on the calendar: the answer, or the question. */
export function FeelNote({ entry }: { entry: Entry }) {
  const { open } = useDialogs();
  const text = entry.feel && feelText(entry.feel);
  return <button type="button" className="feelnote" onClick={() => open(<FeelDialog id={entry.id} />)}><Icon name={text ? 'done' : 'chat'} />{text ? <span>{text}{entry.feel?.temp !== undefined && `, at ${entry.feel.temp}°`}</span> : 'How did it feel?'}</button>;
}

/** Things that go wrong with clothes, roughly by how often. */
const faults = ['Loose button', 'Small hole', 'Open seam', 'Hem coming down', 'Stuck zip', 'Stain', 'Pilling', 'Worn heels'];
/** Notes what a piece needs. */
export function MendDialog({ piece }: { piece: Piece }) {
  const { attempt, close, toast } = useDialogs();
  const [what, setWhat] = useState(piece.mend?.what ?? '');
  const save = () => attempt(async () => {
    if (!what.trim()) throw new Error('Say what needs doing.');
    const undo = await setMend(piece.id, what);
    close();
    toast(`${piece.name} is on your mending list.`, undo);
  });
  return (
    <Modal size="sm" kicker="Mending" title="What needs" accent="fixing?" sub="It goes on the list in your laundry room, and suggestions leave it out until it’s done." foot={<><span /><Button type="submit" form="mend">Add to the list</Button></>}>
      <form id="mend" className="mendform" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="mendpick">{faults.map((x) => <Chip key={x} on={what === x} onClick={() => setWhat(x)}>{x}</Chip>)}</div>
        <Field label="Or in your own words" value={what} maxLength={80} placeholder="Left cuff is fraying" onChange={(e) => setWhat(e.target.value)} />
      </form>
    </Modal>
  );
}
/** Takes a piece off the mending list. */
export function useMended() {
  const { attempt, toast } = useDialogs();
  return (p: Piece) => attempt(async () => { const undo = await setMend(p.id); toast(`${p.name} is as good as new.`, undo); });
}

const words = { 2: 'Good', 1: 'OK', 0: 'Inside' } as const;
/** When to hang the wash out. */
export function DryStrip({ forecast }: { forecast: Forecast }) {
  const now = today(), days = dryDays(forecast, now), best = bestDry(days);
  if (days.length < 2) return null;
  const when = best && (best.day === now ? 'today' : best.day === addDays(now, 1) ? 'tomorrow' : weekdayLong(best.day)), cap = when?.replace(/^./, (c) => c.toUpperCase());
  return (
    <section className="dry" data-good={best?.good ?? 0} aria-label="Drying outside">
      <div className="dry-say"><span className="dry-ic"><Icon name={best ? 'sun' : 'home'} /></span><div>
        <h3>{!best ? <>Dry it <em>inside</em> this week.</> : best.good === 2 ? <>Hang it out <em>{when}.</em></> : <>{cap} <em>will do.</em></>}</h3>
        <p>{!best ? 'No day ahead is dry enough to hang the wash out.' : best.good === 2 ? `${best.why}, up to ${best.max}°.` : `The best chance to dry outside, but it’s slow. Up to ${best.max}°.`}</p>
      </div></div>
      <ol className="dry-days">{days.map((x) => <li key={x.day} data-good={x.good} data-best={x === best} title={`${weekdayLong(x.day)}: ${x.why}`}><b>{x.day === now ? 'Today' : weekday(x.day)}</b><Icon name={skyIcon(x.code)} /><span>{words[x.good]}</span></li>)}</ol>
    </section>
  );
}
