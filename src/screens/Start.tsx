import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { addPieces } from '../data/actions';
import { saveSettings } from '../data/db';
import { here } from '../data/days';
import { Agree, Google, OrEmail, useEntry } from '../components/account';
import { useDialogs } from '../components/dialog';
import { Bar, ease } from '../components/motion';
import { PlaceField } from '../components/place';
import { Brand } from '../components/shell';
import { Button, Field, Icon, IconButton, Select } from '../components/ui';
import { useAccount } from '../lib/account';
import { basics, likelyCurrency } from '../lib/basics';
import { currencies, plural } from '../lib/format';
import { enter, start } from '../lib/front';
import { drawing } from '../lib/photos';
import { loadSample } from '../lib/sample';
import { useData } from '../lib/store';

const steps = ['account', 'you', 'clothes'] as const;
type Step = (typeof steps)[number];

/** The first steps: an account or not, a few details, and some clothes to begin with. Every step can be skipped. */
export default function Start() {
  const d = useData();
  const account = useAccount();
  const { toast } = useDialogs();
  const go = useNavigate();
  const [q] = useSearchParams();
  const step: Step = steps.find((s) => s === q.get('step')) ?? 'account';
  /** Set while a wardrobe may be on its way from an account that already existed. */
  const from = useLocation().state as { arriving?: boolean; name?: string } | null;
  const [waiting, setWaiting] = useState(!!from?.arriving);
  const [name] = useState(from?.name?.split(' ')[0] ?? '');
  const known = useRef(waiting);
  const to = (s: Step) => void go(`/start?step=${s}`);
  useEffect(enter, []);
  useEffect(() => { document.title = 'Welcome · ClothCare'; }, []);
  useEffect(() => { scrollTo(0, 0); }, [step]);
  useEffect(() => {
    if (!waiting || !account || !(account.at || account.state === 'offline' || account.state === 'stuck')) return;
    setWaiting(false);
    if (!d.piece.size) void go(`/start?step=${d.settings.name ? 'clothes' : 'you'}`, { replace: true });
  }, [waiting, account?.at, account?.state, d.piece.size]);

  // Clothes are here, however they got here, so the first steps are over.
  if (d.piece.size) return <Done isNew={!known.current} say={known.current ? () => toast('Welcome back. Your wardrobe is here.') : undefined} />;
  if (step === 'account' && account && !waiting) return <Navigate to="/start?step=you" replace />;
  const skip = () => { start(true); void go('/'); };
  const at = steps.indexOf(step);
  return (
    <div className="start" data-step={step}>
      <div className="start-main">
        <header className="start-top">
          {at > 0 ? <IconButton icon="back" label="Back" tone="ghost" onClick={() => (at === 1 && account ? skip() : to(steps[at - 1]))} /> : <Brand />}
          <div className="start-bar" role="progressbar" aria-label="First steps" aria-valuemin={1} aria-valuemax={3} aria-valuenow={at + 1}><Bar value={((at + 1) / 3) * 100} /></div>
          {at > 0 ? <button type="button" className="sec-link" onClick={() => (step === 'you' ? to('clothes') : skip())}>Skip</button> : <span />}
        </header>
        <AnimatePresence mode="wait" initial={false}>
          <motion.main key={waiting ? 'waiting' : step} id="main" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14, transition: { duration: 0.12 } }} transition={{ duration: 0.26, ease }}>
            {waiting ? <Says kicker="Signed in" title="Bringing your" accent="wardrobe over." sub="This takes a moment the first time." /> : step === 'account' ? <AccountStep first={q.has('sign-in') ? 'signIn' : 'signUp'} done={(how) => { if (how === 'signIn') { known.current = true; setWaiting(true); } else to('you'); }} next={() => to('you')} />
              : step === 'you' ? <YouStep called={name} next={() => to('clothes')} /> : <ClothesStep skip={skip} />}
          </motion.main>
        </AnimatePresence>
      </div>
      <Art />
    </div>
  );
}

function Done({ isNew, say }: { isNew: boolean; say?: () => void }) {
  const go = useNavigate();
  useEffect(() => { start(isNew); void go('/', { replace: true }); say?.(); }, []);
  return <div className="boot" />;
}

const Says = ({ kicker, title, accent, sub }: { kicker: string; title: string; accent: string; sub: ReactNode }) => <div className="start-says"><div className="kicker">{kicker}</div><h1>{title} <em>{accent}</em></h1><p>{sub}</p></div>;

function AccountStep({ first, done, next }: { first: 'signUp' | 'signIn'; done: (how: 'signUp' | 'signIn') => void; next: () => void }) {
  const entry = useEntry({ start: first, focus: false, done });
  return (
    <>
      <Says kicker="Welcome to ClothCare" title="Your wardrobe," accent="wherever you are." sub="Make an account and it’s the same on your phone and on the website." />
      <div className="start-form">
        <Google disabled={entry.busy} />
        <OrEmail />
        {entry.form}
        <Button size="lg" arrow type="submit" form="account" disabled={entry.busy}>{entry.label}</Button>
        <Button size="lg" tone="ghost" disabled={entry.busy} onClick={next}>Continue without an account</Button>
        <p className="start-note">Without one, everything stays on this device. You can make one later in Settings.</p>
        <p className="start-note"><Agree /></p>
      </div>
    </>
  );
}

function YouStep({ called, next }: { called: string; next: () => void }) {
  const { settings: s } = useData();
  const { attempt } = useDialogs();
  const [name, setName] = useState(s.name || called);
  const [town, setTown] = useState(s.place?.name ?? '');
  const [place, setPlace] = useState(s.place);
  // Nothing has been chosen yet, so the clock is the best guess there is.
  const [currency, setCurrency] = useState(s.currency === 'USD' ? likelyCurrency(here()) : s.currency);
  const save = () => attempt(async () => { await saveSettings({ name: name.trim(), place, currency }); next(); });
  return (
    <>
      <Says kicker="About you" title="Make it" accent="yours." sub="All of it is optional, and you can change it in Settings." />
      <form className="start-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Name" value={name} maxLength={60} autoComplete="given-name" placeholder="What should we call you?" onChange={(e) => setName(e.target.value)} />
        <PlaceField label="Where you live" value={town} hint="For the weather, so looks suit the day." onText={(t) => { setTown(t); setPlace(undefined); }} onPlace={(p) => { setTown(p.name); setPlace(p); }} />
        <Select label="Currency" value={currency} onChange={setCurrency} hint="For what your clothes cost per wear." options={currencies} />
        <Button size="lg" arrow type="submit">Next</Button>
      </form>
    </>
  );
}

function ClothesStep({ skip }: { skip: () => void }) {
  const { attempt } = useDialogs();
  const go = useNavigate();
  const [on, setOn] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState('');
  const flip = (name: string) => setOn((s) => { const n = new Set(s); if (!n.delete(name)) n.add(name); return n; });
  const run = (what: string, job: () => Promise<unknown>) => { setBusy(what); void attempt(job).finally(() => setBusy('')); };
  const save = () => run('save', () => addPieces(Object.entries(basics).flatMap(([category, list]) => list.filter(([name]) => on.has(name)).map(([name, colour]) => ({ input: { name, category, colour }, photos: [] })))));
  return (
    <>
      <Says kicker="Your clothes" title="Tap what you" accent="already own." sub="Near enough is fine. You can rename them and add photos later." />
      <div className="start-ways">
        <button type="button" onClick={() => { start(true); void go('/wardrobe/new/many'); }}><span className="mrow-ic"><Icon name="camera" /></span><span><strong>Use photos instead</strong><small>Up to 60 at once</small></span></button>
        <button type="button" disabled={!!busy} onClick={() => run('sample', loadSample)}><span className="mrow-ic"><Icon name="sparkles" /></span><span><strong>{busy === 'sample' ? 'Loading…' : 'Look around first'}</strong><small>With a sample wardrobe</small></span></button>
      </div>
      <div className="basics">{Object.entries(basics).map(([category, list]) => (
        <section key={category} aria-label={category}><h2 className="sec-title">{category}</h2>
          <div className="basic-grid">{list.map(([name, colour]) => <button key={name} type="button" className="basic" aria-pressed={on.has(name)} onClick={() => flip(name)}><span className="basic-pic"><img src={drawing(name, category, colour, name)} alt="" draggable={false} /><i><Icon name="check" /></i></span><span>{name}</span></button>)}</div>
        </section>
      ))}</div>
      <div className="start-foot">
        <button type="button" className="sec-link" onClick={skip}>Start empty</button>
        <Button size="lg" arrow disabled={!on.size || !!busy} onClick={save}>{busy === 'save' ? 'Adding…' : on.size ? `Add ${plural(on.size, 'piece')}` : 'Tap a few'}</Button>
      </div>
    </>
  );
}

type Shown = [name: string, category: string, colour: string];
const looks: { title: string; note: string; pieces: Shown[] }[] = [
  { title: 'Rainy errands', note: '9° and rain', pieces: [['Trench', 'Outerwear', 'Sand'], ['Knit', 'Tops', 'Oat'], ['Jeans', 'Bottoms', 'Indigo'], ['Boots', 'Shoes', 'Cognac']] },
  { title: 'Slow coffee', note: 'Worn 6 times', pieces: [['Tee', 'Tops', 'White'], ['Jeans', 'Bottoms', 'Blue'], ['Sneakers', 'Shoes', 'Cream'], ['Tote', 'Accessories', 'Olive']] },
  { title: 'Late table', note: 'Planned for Friday', pieces: [['Dress', 'Dresses', 'Burgundy'], ['Blazer', 'Outerwear', 'Black'], ['Boots', 'Shoes', 'Black'], ['Bag', 'Accessories', 'Cognac']] },
  { title: 'Clean desk', note: 'Everything is clean', pieces: [['Blazer', 'Outerwear', 'Navy'], ['Oxford', 'Tops', 'White'], ['Chinos', 'Bottoms', 'Sand'], ['Loafers', 'Shoes', 'Brown']] },
];
/** A few looks going by, on screens with room for it. */
function Art() {
  const still = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => { if (still) return; const t = setInterval(() => setI((n) => (n + 1) % looks.length), 3200); return () => clearInterval(t); }, [still]);
  const look = looks[i];
  return (
    <aside className="start-art" aria-hidden="true">
      <div className="start-cards">{look.pieces.map(([name, category, colour], n) => (
        <div key={n}><AnimatePresence initial={false}><motion.img key={i} src={drawing(name, category, colour, name)} alt="" initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.5, ease, delay: n * 0.07 }} /></AnimatePresence></div>
      ))}</div>
      <div className="start-cap"><strong>{look.title}</strong><span>{look.note}</span></div>
    </aside>
  );
}
