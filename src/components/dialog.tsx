import { createContext, Fragment, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useDragControls, useIsPresent } from 'motion/react';
import { useBlocker, useLocation } from 'react-router';
import { useWide } from '../lib/store';
import { ease } from './motion';
import { Button, Icon, IconButton } from './ui';

interface Toast { id: number; text: string; undo?: () => unknown }
interface Dialogs {
  open: (node: ReactNode) => void;
  close: () => void;
  toast: (text: string, undo?: () => unknown) => void;
  /** Runs something that can fail and shows why if it does. Returns whether it worked. */
  attempt: (job: () => unknown) => Promise<boolean>;
  confirm: (o: { title: string; body: string; action: string; danger?: boolean }) => Promise<boolean>;
}
const Ctx = createContext<Dialogs | null>(null);
export const useDialogs = () => useContext(Ctx)!;

/** Our own errors are written for people. Anything else is a fault, so it goes to the console and gets a plain sentence. */
function explain(e: unknown) {
  if (e instanceof Error && e.name === 'Error' && e.message) return e.message;
  console.error(e);
  return /quota/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`) ? 'This device is out of space. Free some up, then try again.' : 'Something went wrong. Please try again.';
}

export function DialogHost({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<{ id: number; node: ReactNode }>();
  const [toast, setToast] = useState<Toast>();
  const answer = useRef<(ok: boolean) => void>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toasts = useRef<HTMLDivElement>(null);
  const count = useRef(0);
  const setNode = useCallback((node: ReactNode) => setDialog(node ? { id: ++count.current, node } : undefined), []);

  const close = useCallback(() => { answer.current?.(false); answer.current = undefined; setNode(null); }, [setNode]);
  const show = useCallback((text: string, undo?: () => unknown) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), text, undo });
    timer.current = setTimeout(() => setToast(undefined), undo ? 6500 : 3800);
  }, []);
  const api = useMemo<Dialogs>(() => ({
    close, toast: show,
    open: (n) => { answer.current?.(false); answer.current = undefined; setNode(n); },
    attempt: async (job) => {
      try { await job(); return true; } catch (e) { show(explain(e)); return false; }
    },
    confirm: ({ title, body, action, danger }) => new Promise((ok) => {
      answer.current?.(false);
      answer.current = ok;
      const pick = (v: boolean) => { answer.current = undefined; setNode(null); ok(v); };
      setNode(
        <Modal title={title} size="sm" foot={<div className="mfoot-acts"><Button tone="ghost" onClick={() => pick(false)}>Cancel</Button><Button tone={danger ? 'danger' : 'solid'} onClick={() => pick(true)}>{action}</Button></div>}>
          <p className="msub">{body}</p>
        </Modal>,
      );
    }),
  }), [close, show, setNode]);

  const { key } = useLocation();
  useEffect(close, [key, close]);
  useEffect(() => { document.documentElement.classList.toggle('locked', !!dialog); }, [dialog]);
  // A message has to be put back on top of any dialog that opened after it was last shown.
  useLayoutEffect(() => {
    const el = toasts.current!;
    if (!el.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    el.showPopover();
  }, [toast?.id]);

  return (
    <Ctx value={api}>
      {children}
      <AnimatePresence>{dialog && <Fragment key={dialog.id}>{dialog.node}</Fragment>}</AnimatePresence>
      <div className="toasts" role="status" aria-live="polite" popover="manual" ref={toasts}>
        <AnimatePresence mode="popLayout">
          {toast && (
            <motion.div className="toast" key={toast.id} initial={{ opacity: 0, y: 24, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.97, transition: { duration: 0.15 } }} transition={{ type: 'spring', stiffness: 480, damping: 30 }}>
              <span className="toast-ic"><Icon name={toast.undo ? 'check' : 'info'} /></span><span>{toast.text}</span>
              {toast.undo && <button type="button" onClick={() => { const { undo } = toast; setToast(undefined); void api.attempt(() => undo!()); }}>Undo</button>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Ctx>
  );
}

/** Asks before leaving a form that hasn't been saved. Call what it returns just before leaving on purpose. */
export function useGuard(dirty: boolean) {
  const { confirm } = useDialogs();
  const done = useRef(false);
  const blocker = useBlocker(() => dirty && !done.current);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirm({ title: 'Leave without saving?', body: 'What you’ve added here will be lost.', action: 'Leave', danger: true }).then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker.state]);
  return () => { done.current = true; };
}

export function Modal({ kicker, title, accent, sub, children, foot, size = 'md' }: { kicker?: string; title: string; accent?: string; sub?: string; children?: ReactNode; foot?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  const { close } = useDialogs();
  const wide = useWide();
  const here = useIsPresent();
  const grip = useDragControls();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
    el.querySelector<HTMLElement>('[data-focus]')?.focus();
    const cancel = (e: Event) => { e.preventDefault(); close(); };
    el.addEventListener('cancel', cancel);
    // Closing before it leaves the page hands focus back to whatever opened it.
    return () => { el.removeEventListener('cancel', cancel); el.close(); };
  }, [close]);
  const moves = wide
    ? { initial: { opacity: 0, y: 16, scale: 0.975 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: 8, scale: 0.985, transition: { duration: 0.14 } }, transition: { duration: 0.24, ease } }
    : { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%', transition: { duration: 0.2, ease: [0.4, 0, 1, 1] as const } }, transition: { type: 'spring' as const, stiffness: 400, damping: 40 } };
  return (
    <motion.dialog ref={ref} className="modal" data-size={size} data-leaving={!here} aria-label={[title, accent].filter(Boolean).join(' ')} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}
      {...moves} drag={wide ? false : 'y'} dragControls={grip} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.85 }} onDragEnd={(_, { offset, velocity }) => { if (offset.y > 110 || velocity.y > 600) close(); }}>
      <div className="modal-in">
        <div className="m-head" onPointerDown={(e) => { if (!wide && !(e.target as Element).closest('button')) grip.start(e); }}>
          <div>{kicker && <div className="kick">{kicker}</div>}<h2 className="mtitle">{title}{accent && <> <em>{accent}</em></>}</h2>{sub && <p className="msub">{sub}</p>}</div>
          <IconButton icon="x" label="Close" size="sm" onClick={close} />
        </div>
        <div className="mbody">{children}</div>
        {foot && <div className="mfoot">{foot}</div>}
      </div>
    </motion.dialog>
  );
}
