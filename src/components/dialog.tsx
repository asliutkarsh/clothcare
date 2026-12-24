import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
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
  const [node, setNode] = useState<ReactNode>(null);
  const [toast, setToast] = useState<Toast>();
  const answer = useRef<(ok: boolean) => void>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const close = useCallback(() => { answer.current?.(false); answer.current = undefined; setNode(null); }, []);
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
  }), [close, show]);

  const { key } = useLocation();
  useEffect(close, [key, close]);

  return (
    <Ctx value={api}>
      {children}
      {node}
      <div className="toasts" role="status" aria-live="polite">
        {toast && (
          <div className="toast" key={toast.id}>
            <span className="toast-ic"><Icon name={toast.undo ? 'check' : 'info'} /></span><span>{toast.text}</span>
            {toast.undo && <button type="button" onClick={() => { const { undo } = toast; setToast(undefined); void api.attempt(() => undo!()); }}>Undo</button>}
          </div>
        )}
      </div>
    </Ctx>
  );
}

export function Modal({ kicker, title, accent, sub, children, foot, size = 'md' }: { kicker?: string; title: string; accent?: string; sub?: string; children?: ReactNode; foot?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  const { close } = useDialogs();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
    const cancel = (e: Event) => { e.preventDefault(); close(); };
    el.addEventListener('cancel', cancel);
    document.documentElement.classList.add('locked');
    return () => { el.removeEventListener('cancel', cancel); document.documentElement.classList.remove('locked'); };
  }, [close]);
  return (
    <dialog ref={ref} className="modal" data-size={size} aria-label={[title, accent].filter(Boolean).join(' ')} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal-in">
        <div className="m-head">
          <div>{kicker && <div className="kick">{kicker}</div>}<h2 className="mtitle">{title}{accent && <> <em>{accent}</em></>}</h2>{sub && <p className="msub">{sub}</p>}</div>
          <IconButton icon="x" label="Close" size="sm" onClick={close} />
        </div>
        <div className="mbody">{children}</div>
        {foot && <div className="mfoot">{foot}</div>}
      </div>
    </dialog>
  );
}
