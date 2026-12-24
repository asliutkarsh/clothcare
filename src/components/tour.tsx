import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useLocation } from 'react-router';
import { endTour, tourDue } from '../lib/front';
import { useWide } from '../lib/store';
import { ease } from './motion';
import { Button, IconButton } from './ui';

interface Stop { at: string; title: string; text: string }
const stops = (wide: boolean): Stop[] => [
  { at: '.s-today .hero, .s-today .nolook, .s-today .welcome', title: 'A look for today', text: 'Picked from what’s clean and what suits the weather. Wear it, or shuffle for another.' },
  { at: '.s-today .week', title: 'Your week', text: 'Tap a day to plan it. Planned looks show up here, and on the day itself.' },
  { at: '.s-today .laundry', title: 'Laundry looks after itself', text: 'What you wear goes on the wash pile. Mark it done once it’s dry.' },
  wide ? { at: '.topbar .tb-add', title: 'Add as you go', text: 'One piece, or a whole pile of photos at once. Colours are read from the picture.' }
    : { at: '.tabbar a[href="/wardrobe"]', title: 'Everything you own', text: 'Add one piece here, or a whole pile of photos at once. Colours are read from the picture.' },
  wide ? { at: '.sidebar a[href="/wishlist"]', title: 'Before you buy', text: 'Put it on the wishlist first. You’ll see what you own that’s like it and what each wear would cost.' }
    : { at: '.tabbar a[href="/more"]', title: 'The rest is here', text: 'Outfits, shuffle, trips and settings. And a wishlist that tells you whether you already own one.' },
];

const seen = (at: string) => [...document.querySelectorAll<HTMLElement>(at)].find((e) => e.offsetParent || getComputedStyle(e).position === 'fixed');

/** Shows someone new around the real screen, once. Settings can ask for it again. */
export function Tour() {
  const { pathname, key } = useLocation();
  const wide = useWide();
  const [list, setList] = useState<Stop[]>();
  useEffect(() => {
    if (pathname !== '/' || !tourDue()) return;
    // Lets the screen settle first, and never lands on top of something that is already open.
    const t = setTimeout(() => { if (!document.querySelector('dialog[open]')) setList(stops(wide).filter((s) => seen(s.at))); }, 900);
    return () => clearTimeout(t);
  }, [pathname, key]);
  if (!list?.length) return null;
  return <Walk key={String(wide)} list={list} end={() => { endTour(); setList(undefined); }} />;
}

interface Box { x: number; y: number; w: number; h: number }
const GAP = 14, EDGE = 16, PAD = 8, TOP = 84;

function Walk({ list, end }: { list: Stop[]; end: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), card = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box>();
  const [spot, setSpot] = useState<{ x: number; y: number }>();
  const still = useReducedMotion();
  const stop = list[Math.min(i, list.length - 1)], last = i >= list.length - 1;

  const measure = useCallback(() => {
    const el = seen(stop.at), c = card.current;
    if (!el || !c) return;
    const r = el.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = innerHeight;
    const top = Math.max(EDGE / 2, r.top - PAD), left = Math.max(EDGE / 2, r.left - PAD);
    const b = { x: left, y: top, w: Math.min(vw - EDGE / 2, r.right + PAD) - left, h: Math.min(vh - EDGE / 2, r.bottom + PAD, top + vh * 0.56) - top };
    const cw = c.offsetWidth, ch = c.offsetHeight, x = Math.min(Math.max(EDGE, b.x), vw - cw - EDGE);
    const inside = (y: number) => Math.min(Math.max(EDGE, y), vh - ch - EDGE);
    setBox(b);
    setSpot(b.w < 320 && b.x + b.w + GAP + cw + EDGE < vw && b.x < vw / 3 ? { x: b.x + b.w + GAP, y: inside(b.y) }
      : b.y + b.h + GAP + ch + EDGE <= vh ? { x, y: b.y + b.h + GAP }
        : b.y - GAP - ch >= EDGE ? { x, y: b.y - GAP - ch } : { x, y: inside(vh) });
  }, [stop]);

  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  useLayoutEffect(() => {
    const el = seen(stop.at);
    if (el && !el.closest('.tabbar,.sidebar,.topbar')) {
      const r = el.getBoundingClientRect(), room = (card.current?.offsetHeight ?? 200) + GAP + PAD + EDGE;
      // Only moves the page when the thing or the note about it wouldn't fit as it is.
      if (r.top < TOP || r.bottom > innerHeight - EDGE || (r.bottom + room > innerHeight && r.top - room < 0)) scrollBy({ top: r.top - TOP, behavior: 'instant' });
    }
    measure();
    const frame = requestAnimationFrame(measure);
    card.current?.querySelector<HTMLElement>('.btn')?.focus({ preventScroll: true });
    addEventListener('resize', measure); addEventListener('scroll', measure, { passive: true });
    return () => { cancelAnimationFrame(frame); removeEventListener('resize', measure); removeEventListener('scroll', measure); };
  }, [measure]);

  const next = () => (last ? end() : setI(i + 1));
  const keys = (e: React.KeyboardEvent) => { if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft' && i) setI(i - 1); };
  const move = still ? { duration: 0 } : { duration: 0.38, ease };
  return (
    <dialog ref={ref} className="tour" aria-label="A look around" onCancel={(e) => { e.preventDefault(); end(); }} onKeyDown={keys}>
      {box && <motion.div className="tour-hole" initial={false} animate={{ left: box.x, top: box.y, width: box.w, height: box.h }} transition={move} />}
      <motion.div ref={card} className="tour-card" data-ready={!!spot} initial={false} animate={spot ? { left: spot.x, top: spot.y } : {}} transition={move}>
        <div className="tour-top"><span className="kicker">{i + 1} of {list.length}</span><IconButton icon="x" size="sm" tone="ghost" label="Close" onClick={end} /></div>
        <div aria-live="polite"><h2>{stop.title}</h2><p>{stop.text}</p></div>
        <div className="tour-foot">{i > 0 ? <Button size="sm" tone="ghost" onClick={() => setI(i - 1)}>Back</Button> : <Button size="sm" tone="ghost" onClick={end}>Skip</Button>}<Button size="sm" onClick={next}>{last ? 'Got it' : 'Next'}</Button></div>
      </motion.div>
    </dialog>
  );
}
