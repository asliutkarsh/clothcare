import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useSearchParams } from 'react-router';
import { daysBetween, today } from '../data/days';
import type { Piece } from '../data/types';
import { DayDialog, useWear } from '../components/dialogs';
import { useDialogs } from '../components/dialog';
import { ease, Pop, spring } from '../components/motion';
import { Page } from '../components/shell';
import { Button, Chip, Chips, Empty, Head, Icon, IconButton, Pic, type IconName } from '../components/ui';
import { plural } from '../lib/format';
import { lookKey, mix, slotName, slotOf, swapOne, type Sky, type Slot } from '../lib/mix';
import { useData, useWide, type Data } from '../lib/store';
import { useWeather } from '../lib/weather';

interface Turn { ids: string[]; locked: string[]; want: Slot[]; skip: Slot[] }
/** What was on show, so opening a piece and coming back doesn't lose the look. */
let last: { turns: Turn[]; at: number } | undefined;

export default function Mix() {
  const d = useData();
  const wide = useWide();
  const { open } = useDialogs();
  const { wear } = useWear();
  const weather = useWeather(d.settings.place);
  const use = d.settings.weatherEdits;
  const sky: Sky = use && weather ? { temp: weather.temp, rain: (weather.days[today()]?.rain ?? 0) >= 50 } : {};
  const pieces = (ids: string[]) => ids.map((id) => d.piece.get(id)).filter((p) => p && !p.archived && !p.away) as Piece[];
  const deal = (t?: Turn): Turn => ({ locked: [], want: [], skip: [], ...t, ids: mix(d, { ...sky, keep: t && pieces(t.locked), want: t?.want, skip: t?.skip, seen: seen() }).map((p) => p.id) });
  // Opened from a piece: that one is locked in, and the rest is dealt round it.
  const [q] = useSearchParams(), round = pieces([q.get('with') ?? ''])[0];
  const [{ turns, at }, setState] = useState(() => (round ? { turns: [deal({ ids: [], locked: [round.id], want: [], skip: [] })], at: 0 } : last && pieces(last.turns[last.at].ids).length ? last : { turns: [deal()], at: 0 }));
  function seen() { return (last?.turns ?? []).map((t) => lookKey(pieces(t.ids))); }
  const now = turns[at];
  const look = pieces(now.ids);
  const fresh = useRef(!last && !round);
  useEffect(() => { last = { turns, at }; }, [turns, at]);
  // The forecast can arrive after the first look. It gets one say, as long as nothing has been touched.
  useEffect(() => {
    if (sky.temp === undefined || !fresh.current) return;
    fresh.current = false;
    if (turns.length === 1 && !now.locked.length) setState({ turns: [deal()], at: 0 });
  }, [sky.temp]);
  const show = (t: Turn) => setState((s) => { const next = [...s.turns.slice(0, s.at + 1), t].slice(-30); return { turns: next, at: next.length - 1 }; });
  const edit = (t: Partial<Turn>) => setState((s) => ({ ...s, turns: s.turns.map((x, i) => (i === s.at ? { ...x, ...t } : x)) }));

  const shuffle = () => { navigator.vibrate?.(8); show(deal(now)); };
  const swap = (p: Piece) => { const next = swapOne(look, p, d, sky, turns.flatMap((t) => t.ids)); if (next) show({ ...now, ids: now.ids.map((id) => (id === p.id ? next.id : id)) }); };
  const lock = (p: Piece) => edit({ locked: now.locked.includes(p.id) ? now.locked.filter((x) => x !== p.id) : [...now.locked, p.id] });
  const flip = (slot: Slot) => {
    const worn = look.find((p) => slotOf(p) === slot);
    const rest = { want: now.want.filter((s) => s !== slot), skip: now.skip.filter((s) => s !== slot) };
    if (worn) return show({ ids: now.ids.filter((id) => id !== worn.id), locked: now.locked.filter((id) => id !== worn.id), want: rest.want, skip: [...rest.skip, slot] });
    const others = (['layer', 'extra'] as Slot[]).filter((s) => s !== slot && !look.some((p) => slotOf(p) === s));
    show({ ...now, want: [...rest.want, slot], skip: rest.skip, ids: mix(d, { ...sky, keep: look, want: [slot], skip: others }).map((p) => p.id) });
  };

  const count = (slot: Slot) => d.home.filter((p) => p.status !== 'dirty' && !p.mend && slotOf(p) === slot).length;
  const saved = d.outfits.find((o) => !o.draft && o.pieceIds.length === look.length && lookKey(pieces(o.pieceIds)) === lookKey(look));
  const what = saved ? { outfitId: saved.id } : { pieceIds: look.map((p) => p.id) };
  const name = saved?.name ?? 'Shuffled look';
  const free = look.some((p) => !now.locked.includes(p.id) && count(slotOf(p)!) > 1);
  const spin = <Button size={wide ? 'md' : 'lg'} disabled={!free} onClick={shuffle}><span className="spinlabel"><Icon name="shuffle" />Shuffle</span></Button>;

  if (!look.length) return <Page slug="mix" title="Shuffle" back={{ to: '/', label: 'Shuffle' }}><Nothing d={d} /></Page>;
  return (
    <Page slug="mix" title="Shuffle" back={{ to: '/', label: 'Shuffle' }} actions={<IconButton icon="back" tone="ghost" label="Previous look" disabled={!at} onClick={() => setState((s) => ({ ...s, at: s.at - 1 }))} />}
      foot={<><Button size="lg" tone="outline" onClick={() => void wear(what, name)}>Wear today</Button>{spin}</>}>
      <Head kicker={weather && use ? `${weather.temp}°C · from what’s clean` : 'From what’s clean'} title="Nothing to wear?" accent="Shuffle." sub={wide ? 'Lock the pieces you like and shuffle the rest. Tap a picture to change just that one.' : undefined}>
        {wide && <><Button tone="outline" disabled={!at} onClick={() => setState((s) => ({ ...s, at: s.at - 1 }))}>Previous</Button>{spin}</>}
      </Head>
      <div className="mixopts"><Chips role="group" aria-label="What to include">{(['layer', 'extra'] as Slot[]).filter(count).map((s) => { const on = look.some((p) => slotOf(p) === s); return <Chip key={s} on={on} onClick={() => flip(s)}><Icon name={on ? 'check' : 'plus'} />{slotName[s]}</Chip>; })}</Chips></div>
      <div className="slots" data-n={look.length} aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          {look.map((p, i) => { const slot = slotOf(p)!, held = now.locked.includes(p.id); return (
            <motion.article key={slot} layout className="slot" data-locked={held} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }} transition={{ duration: 0.28, ease, layout: spring }}>
              <button type="button" className="slot-pic" disabled={count(slot) < 2} aria-label={`Change ${p.name}`} onClick={() => swap(p)}><Reel piece={p} order={i} from={d.pieces.filter((x) => slotOf(x) === slot && x.id !== p.id)} /><span className="slot-swap"><Icon name="repeat" />Change</span></button>
              <button type="button" className="slot-lock" aria-pressed={held} aria-label={held ? `Unlock ${p.name}` : `Lock ${p.name}`} onClick={() => lock(p)}><Pop on={held}><Icon name={held ? 'lock' : 'unlock'} /></Pop></button>
              <div className="slot-txt"><small>{slotName[slot]}</small><strong>{p.name}</strong></div>
            </motion.article>
          ); })}
        </AnimatePresence>
      </div>
      <div className="mixfoot">
        <ul className="why">{reasons(look, d, sky, saved?.name).map(([icon, text]) => <motion.li key={text} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease, delay: 0.55 }}><Icon name={icon} />{text}</motion.li>)}</ul>
        <div className="mixacts">
          {wide && <Button tone="ink" onClick={() => void wear(what, name)}>Wear today</Button>}
          <Button tone="outline" onClick={() => open(<DayDialog look={what} name={name} />)}>Plan a day</Button>
          {saved ? <Button tone="outline" to={`/outfits/${saved.id}`}>Open the look</Button> : <Button tone="outline" to={`/outfits/new?pieces=${look.map((p) => p.id).join()}`}>Save look</Button>}
        </div>
      </div>
    </Page>
  );
}

/** Runs a few pieces past the window and stops on the one picked. */
function Reel({ piece, from, order }: { piece: Piece; from: Piece[]; order: number }) {
  const [run, setRun] = useState({ strip: [piece], n: 0 });
  if (run.strip.at(-1)!.id !== piece.id) {
    const between = [...from].sort(() => Math.random() - 0.5).slice(0, 5).filter((p) => p.id !== run.strip.at(-1)!.id);
    setRun({ strip: [run.strip.at(-1)!, ...between, piece], n: run.n + 1 });
  }
  const steps = run.strip.length - 1;
  return (
    <motion.span key={run.n} className="reel" initial={{ y: '0%' }} animate={{ y: `${-steps * 100}%` }} transition={{ duration: steps ? 0.55 + steps * 0.07 + order * 0.11 : 0, ease: [0.16, 0.9, 0.22, 1.015] }}>
      {run.strip.map((p, i) => <span key={i} aria-hidden={i < steps}><Pic piece={i === steps ? piece : p} alt={i === steps ? piece.name : ''} /></span>)}
    </motion.span>
  );
}

/** Two or three plain facts about the look, all of them from the wardrobe and the forecast. */
function reasons(look: Piece[], d: Data, { temp, rain }: Sky, saved?: string): [IconName, string][] {
  const out: [IconName, string][] = [];
  const layer = look.find((p) => slotOf(p) === 'layer');
  if (rain) out.push(['rain', 'Rain is likely today']);
  else if (temp !== undefined) out.push(['cloud-sun', layer ? `${temp}° today, so there’s a layer` : `${temp}° today`]);
  const rest = look.map((p) => { const l = d.wears.get(p.id)?.last; return { p, days: l ? daysBetween(l, today()) : Infinity }; }).sort((a, b) => b.days - a.days)[0];
  if (rest.days === Infinity) out.push(['sparkles', `${rest.p.name} is still waiting for its first wear`]);
  else if (rest.days > 13) out.push(['clock', `${rest.p.name} hasn’t been out for ${plural(rest.days, 'day')}`]);
  for (const p of look.filter((x) => x.status === 'press').slice(0, 1)) out.push(['iron', `${p.name} needs pressing first`]);
  if (saved) out.push(['check', `This is your saved look ${saved}`]);
  return out;
}

function Nothing({ d }: { d: Data }) {
  const dirty = d.home.filter((p) => p.status === 'dirty').length;
  if (dirty) return <Empty icon="wash" title="Too much is in the wash" action={<Button arrow to="/laundry">Open laundry</Button>}>A look needs a clean top and bottoms, or a dress. {plural(dirty, 'piece')} {dirty === 1 ? 'is' : 'are'} waiting for a wash.</Empty>;
  return <Empty icon="shuffle" title="Not enough to shuffle yet" action={<Button arrow to="/wardrobe/new">Add a piece</Button>}>Add a top and bottoms, or a dress, and shuffle builds looks from them.</Empty>;
}
