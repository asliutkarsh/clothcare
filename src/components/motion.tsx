import { createContext, useContext, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { animate, AnimatePresence, motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import { Link } from 'react-router';

export const ease = [0.2, 0.8, 0.3, 1] as const;
export const spring = { type: 'spring', stiffness: 460, damping: 38 } as const;
export const MotionLink = motion.create(Link);

/** False when a screen is shown again by going back, or when its picture is already flying in from the last one. */
export const Entering = createContext(true);
export const useEntering = () => useContext(Entering);

/** A number that counts to its value, and on to the next one when it changes. */
export function Count({ value, format = (n) => Math.round(n).toLocaleString('en') }: { value: number; format?: (n: number) => string }) {
  const el = useRef<HTMLDataElement>(null);
  const entering = useEntering(), still = useReducedMotion();
  const at = useRef(entering && !still ? 0 : value);
  const say = useRef(format);
  say.current = format;
  useLayoutEffect(() => {
    const show = (n: number) => { at.current = n; el.current!.textContent = say.current(n); };
    if (still || at.current === value) { show(value); return; }
    const run = animate(at.current, value, { duration: 0.75, ease, onUpdate: show, onComplete: () => show(value) });
    show(at.current);
    return () => run.stop();
  }, [value, still]);
  return <data ref={el} value={value}>{format(value)}</data>;
}

/** A filled track that grows to `value` percent. */
export function Bar({ value }: { value: number }) {
  const entering = useEntering(), still = useReducedMotion();
  return <motion.i initial={entering && !still ? { width: '0%' } : false} animate={{ width: `${Math.max(0, Math.min(100, value))}%` }} transition={still ? { duration: 0 } : { duration: 0.75, ease }} />;
}

/** Bars that rise when they come into view. Put `Rise` inside. */
export const Rising = ({ children, ...rest }: HTMLMotionProps<'div'>) => {
  const entering = useEntering(), still = useReducedMotion();
  return <motion.div initial={entering && !still ? 'down' : false} whileInView="up" viewport={{ once: true, amount: 0.3 }} transition={{ staggerChildren: 0.035 }} {...rest}>{children}</motion.div>;
};
export const Rise = ({ to, ...rest }: { to: string } & HTMLMotionProps<'i'>) => <motion.i variants={{ down: { height: '0%' }, up: { height: to, transition: { duration: 0.6, ease } } }} {...rest} />;

/** The highlight behind the chosen tab or chip. Those sharing an `id` pass one highlight between them. */
export const Pill = ({ id, tone }: { id: string; tone?: 'surface' }) => <motion.span layoutId={id} className="pill" data-tone={tone} transition={spring} aria-hidden />;

/** Cards that settle in one after another and slide when the order changes. They leave at once: sliding and fading out together can strand a card when someone types quickly. Very long lists stay still. */
const LONG = 90;
export function Cards({ className, count, children }: { className: string; count: number; children: ReactNode }) {
  const entering = useEntering();
  return <div className={className}>{count > LONG ? children : <AnimatePresence initial={entering}>{children}</AnimatePresence>}</div>;
}
export const card = (index: number | undefined, count = 0) => index === undefined || count > LONG ? {} : {
  layout: 'position' as const, initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 },
  transition: { duration: 0.34, ease, delay: Math.min(index, 11) * 0.028, layout: { ...spring, delay: 0 } },
};

/** Rows that open and close their own space as they come and go. */
export const Rows = ({ children }: { children: ReactNode }) => <AnimatePresence initial={false}>{children}</AnimatePresence>;
export const Row = ({ ref, children, ...rest }: HTMLMotionProps<'div'> & { ref?: Ref<HTMLDivElement> }) => (
  <motion.div ref={ref} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto', transitionEnd: { overflow: 'visible' } }} exit={{ opacity: 0, height: 0, overflow: 'hidden' }} style={{ overflow: 'hidden' }} transition={{ duration: 0.24, ease }} {...rest}>{children}</motion.div>
);

/** Gives its child a small bounce each time `on` changes, but not the first time it is drawn. */
export function Pop({ on, children }: { on: unknown; children: ReactNode }) {
  const first = useRef(on);
  const moved = first.current !== on;
  if (moved) first.current = NaN;
  return <motion.span key={String(on)} className="pop" initial={moved ? { scale: 0.55 } : false} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 620, damping: 13 }}>{children}</motion.span>;
}
