import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useSearchParams } from 'react-router';
import { addDays, today } from '../data/days';
import type { Piece } from '../data/types';
import { useDialogs } from '../components/dialog';
import { ShareDialog } from '../components/extras';
import { Count, ease, Entering } from '../components/motion';
import { Button, Empty, Icon, LookPic, Pic, useBack } from '../components/ui';
import { dayMonth, dayMonthYear, money, plural } from '../lib/format';
import { colours } from '../lib/photos';
import { recapPoster } from '../lib/poster';
import { recap } from '../lib/recap';
import { lookPieces, useData } from '../lib/store';

const spans: Record<string, { days: number; title: string; accent: string; label: string }> = {
  30: { days: 30, title: 'Your month,', accent: 'in clothes.', label: '30 days' }, 365: { days: 365, title: 'Your year,', accent: 'in clothes.', label: '12 months' }, all: { days: 0, title: 'The whole story,', accent: 'so far.', label: 'All time' },
};
const up = (i: number) => ({ initial: { opacity: 0, y: 46 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.6, ease, delay: 0.1 + i * 0.09 } });

/** What was worn, told a page at a time. Tap or use the arrow keys to move, hold to stay. */
export default function Recap() {
  const d = useData();
  const [q] = useSearchParams();
  const back = useBack('/insights');
  const { open } = useDialogs();
  const span = spans[q.get('period') ?? '30'] ?? spans[30], now = today();
  const from = span.days ? addDays(now, 1 - span.days) : '';
  const [r] = useState(() => recap(d, from, now, span.days ? Date.now() - span.days * 86_400_000 : 0));
  const [[at, way], move] = useState([0, 1]);
  const [held, setHeld] = useState(false);
  const down = useRef(0);
  const cur = d.settings.currency;

  const pages: { key: string; tone: string; body: ReactNode }[] = [];
  if (r) {
    const hero = r.top.map((x) => x.piece), dates = `${dayMonth(r.from)} – ${dayMonthYear(r.to)}`;
    pages.push({ key: 'cover', tone: 'accent', body: <><div className="rc-fan">{hero.slice(0, 3).map((p, i) => <motion.div key={p.id} initial={{ opacity: 0, y: 120, rotate: 0 }} animate={{ opacity: 1, y: 0, rotate: [-9, 2, 11][i] }} transition={{ type: 'spring', stiffness: 120, damping: 15, delay: 0.15 + i * 0.12 }}><Pic piece={p} /></motion.div>)}</div><div className="rc-end"><motion.span className="rc-kick" {...up(1)}>{dates}</motion.span><motion.h1 {...up(2)}>{span.title} <em>{span.accent}</em></motion.h1></div></> });
    pages.push({ key: 'looks', tone: 'ink', body: <><motion.span className="rc-kick" {...up(0)}>Looks logged</motion.span><motion.div className="rc-num" {...up(1)}><Count value={r.looks} /></motion.div><motion.p {...up(2)}>On {plural(r.days, 'day')}, with {plural(r.pieces, 'different piece')}.{r.streak > 1 && <> Your longest run was <b>{plural(r.streak, 'day')} in a row.</b></>}</motion.p>{r.loads > 0 && <motion.p className="rc-side" {...up(3)}><Icon name="wash" />{plural(r.loads, 'load')} of washing along the way</motion.p>}</> });
    if (r.top[0]) pages.push({ key: 'most', tone: 'butter', body: <><motion.span className="rc-kick" {...up(0)}>Most worn</motion.span><motion.div className="rc-pic" initial={{ opacity: 0, scale: 0.8, rotate: -6 }} animate={{ opacity: 1, scale: 1, rotate: -2 }} transition={{ type: 'spring', stiffness: 150, damping: 14, delay: 0.15 }}><Pic piece={r.top[0].piece} alt={r.top[0].piece.name} /></motion.div><motion.h2 {...up(2)}>{r.top[0].piece.name}. <em>{plural(r.top[0].n, 'wear')}.</em></motion.h2></> });
    if (r.top.length > 2) pages.push({ key: 'five', tone: 'ground', body: <><motion.span className="rc-kick" {...up(0)}>On repeat</motion.span><motion.h2 {...up(1)}>The ones you <em>reached for.</em></motion.h2><ol className="rc-list">{r.top.map(({ piece, n }, i) => <motion.li key={piece.id} initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.45, ease, delay: 0.25 + i * 0.1 }}><Pic piece={piece} /><strong>{piece.name}</strong><b>{n}×</b></motion.li>)}</ol></> });
    if (r.outfit) { const { outfit, n } = r.outfit; if (n > 1) pages.push({ key: 'outfit', tone: 'clean', body: <><motion.span className="rc-kick" {...up(0)}>Your go-to look</motion.span><motion.div className="rc-look" initial={{ opacity: 0, scale: 0.86 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease, delay: 0.15 }}><LookPic pieces={lookPieces(outfit.pieceIds, d)} label={outfit.name} /></motion.div><motion.h2 {...up(2)}>{outfit.name}, <em>{n} times over.</em></motion.h2></> }); }
    const other = 1 - r.colours.reduce((a, c) => a + c.share, 0);
    if (r.colours.length > 1) pages.push({ key: 'colours', tone: 'ground', body: <><motion.span className="rc-kick" {...up(0)}>Your colours</motion.span><motion.h2 {...up(1)}>Mostly <em>{r.colours[0].name.toLowerCase()}.</em></motion.h2><ul className="rc-cols">{r.colours.map((c, i) => <motion.li key={c.name} initial={{ flexGrow: 0.001 }} animate={{ flexGrow: Math.max(c.share, 0.07) }} transition={{ duration: 0.8, ease, delay: 0.2 + i * 0.08 }} style={{ background: colours[c.name] ?? 'var(--color-line-strong)' }} data-light={['White', 'Cream', 'Oat', 'Sand', 'Yellow', 'Pink', 'Grey', 'Multi', 'Orange'].includes(c.name)}><span>{c.name}</span><b>{Math.round(c.share * 100)}%</b></motion.li>)}{other > 0.005 && <motion.li data-rest initial={{ flexGrow: 0.001 }} animate={{ flexGrow: Math.max(other, 0.07) }} transition={{ duration: 0.8, ease, delay: 0.2 + r.colours.length * 0.08 }}><span>Everything else</span><b>{Math.round(other * 100)}%</b></motion.li>}</ul></> });
    if (r.value) { const v = r.value; pages.push({ key: 'value', tone: 'ink', body: <><motion.span className="rc-kick" {...up(0)}>Best value</motion.span><div className="rc-val"><motion.div className="rc-thumb" {...up(1)}><Pic piece={v.piece} /></motion.div><motion.p {...up(2)}>{v.piece.name} cost {money(v.price, cur)}. After {plural(v.n, 'wear')} it’s down to</motion.p></div><motion.div className="rc-num" {...up(3)}><Count value={v.each} format={(n) => money(n, cur)} /></motion.div><motion.p {...up(4)}>a wear.</motion.p></> }); }
    const facts: [string, string][] = [[String(r.looks), r.looks === 1 ? 'look logged' : 'looks logged'], [String(r.pieces), 'pieces worn'], [String(r.streak), r.streak === 1 ? 'day in a row' : 'days in a row'], ...(r.value ? [[money(r.value.each, cur), 'best cost per wear'] as [string, string]] : [[String(r.days), 'days dressed'] as [string, string]])];
    pages.push({ key: 'end', tone: 'accent', body: <><motion.span className="rc-kick" {...up(0)}>{dates}</motion.span><motion.h2 {...up(1)}>{span.title} <em>{span.accent}</em></motion.h2><dl className="rc-facts">{facts.map(([v, l], i) => <motion.div key={l} {...up(2 + i)}><dt>{l}</dt><dd>{v}</dd></motion.div>)}</dl>
      <motion.div className="rc-acts" {...up(6)}><Button size="lg" tone="ink" onClick={() => open(<ShareDialog title={`${span.title} ${span.accent}`} file={`clothcare ${span.label}`} make={() => recapPoster({ title: span.title, accent: span.accent, facts, pieces: r.top.map((x) => x.piece) as Piece[], note: dates })} />)}>Share as a picture</Button><button type="button" className="rc-again" onClick={() => move([0, -1])}><Icon name="repeat" />Play again</button></motion.div></> });
  }
  const end = pages.length - 1;
  const step = (by: number) => move(([i]) => { const to = Math.max(0, Math.min(end, i + by)); return [to, by]; });

  useEffect(() => { document.title = 'Recap · ClothCare'; }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'ArrowRight' || (e.key === ' ' && !(e.target as Element).closest('button,a'))) { e.preventDefault(); step(1); } else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'Escape') back();
    };
    const away = () => setHeld(document.hidden);
    addEventListener('keydown', key); document.addEventListener('visibilitychange', away);
    return () => { removeEventListener('keydown', key); document.removeEventListener('visibilitychange', away); };
  });

  if (!r) return <div className="recap" data-tone="ground"><button type="button" className="rc-x" aria-label="Close" onClick={back}><Icon name="x" /></button><div className="rc-none"><Empty icon="play" title="Nothing to play yet" action={<Button to="/">Go to today</Button>}>Log a few looks and your recap fills itself in.</Empty></div></div>;
  const page = pages[at];
  return (
    <main className="recap" data-tone={page.tone} data-held={held}>
      <div className="rc-bars" role="progressbar" aria-label="Page" aria-valuemin={1} aria-valuemax={pages.length} aria-valuenow={at + 1}>{pages.map((p, i) => <span key={p.key} data-at={i < at ? 'done' : i === at ? 'on' : undefined}><i key={i === at ? `on${at}${way}` : 'x'} onAnimationEnd={() => i === at && at < end && step(1)} /></span>)}</div>
      <div className="rc-top"><span>ClothCare · {span.label}</span><button type="button" className="rc-x" aria-label="Close" onClick={back}><Icon name="x" /></button></div>
      <div className="rc-stage"
        onPointerDown={(e) => { if (!(e.target as Element).closest('button,a')) { down.current = Date.now(); setHeld(true); } }}
        onPointerUp={(e) => { setHeld(false); if (!down.current || Date.now() - down.current > 260) { down.current = 0; return; } down.current = 0; step(e.clientX < innerWidth / 3 ? -1 : 1); }}
        onPointerCancel={() => { down.current = 0; setHeld(false); }}>
        <Entering value><AnimatePresence mode="wait" initial={false} custom={way}><motion.section key={page.key} className={`rc-page rc-${page.key}`} aria-live="polite" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.2 }}>{page.body}</motion.section></AnimatePresence></Entering>
      </div>
      <div className="rc-nav"><button type="button" aria-label="Back a page" disabled={!at} onClick={() => step(-1)}><Icon name="left" /></button><button type="button" aria-label="Next page" disabled={at === end} onClick={() => step(1)}><Icon name="right" /></button></div>
    </main>
  );
}
