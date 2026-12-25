import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate, useNavigationType, useViewTransitionState } from 'react-router';
import { today } from '../data/days';
import { health } from '../data/stats';
import { awayText, inDays, initials, plural } from '../lib/format';
import { useAccount } from '../lib/account';
import { cached } from '../lib/forecast';
import { swapDue, swapText } from '../lib/season';
import { useData, useWide } from '../lib/store';
import { AccountDialog, LeaveDialog, syncText } from './account';
import { useDialogs } from './dialog';
import { Bar, Count, ease, Entering, Pill } from './motion';
import { Tour } from './tour';
import { Button, Icon, useBack, type IconName } from './ui';

const nav: { to: string; icon: IconName; label: string; count?: 'pieces' | 'waiting' }[] = [
  { to: '/', icon: 'home', label: 'Today' }, { to: '/wardrobe', icon: 'shirt', label: 'Wardrobe', count: 'pieces' }, { to: '/outfits', icon: 'sparkles', label: 'Outfits' }, { to: '/shuffle', icon: 'shuffle', label: 'Shuffle' }, { to: '/ideas', icon: 'wand', label: 'Ideas' },
  { to: '/calendar', icon: 'calendar', label: 'Calendar' }, { to: '/laundry', icon: 'wash', label: 'Laundry', count: 'waiting' }, { to: '/insights', icon: 'chart', label: 'Insights' }, { to: '/trips', icon: 'plane', label: 'Trips' }, { to: '/wishlist', icon: 'bag', label: 'Wishlist' },
];

export const Brand = () => (
  <span className="brand">
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden><rect x="3" y="4" width="26" height="6" rx="3" fill="var(--color-accent)" /><rect x="7" y="13" width="22" height="6" rx="3" fill="var(--color-ink)" /><rect x="3" y="22" width="18" height="6" rx="3" fill="var(--color-butter)" /><circle cx="26.5" cy="25" r="2.5" fill="var(--color-accent)" /></svg>
    <span className="brand-word"><span className="brand-a">Cloth</span><span className="brand-b">Care</span></span>
  </span>
);
export const Avatar = ({ name }: { name: string }) => <span className="avatar" data-tone="ink" aria-hidden><span>{initials(name)}</span></span>;

function Sidebar() {
  const d = useData();
  const counts = { pieces: d.pieces.length, waiting: d.home.filter((p) => p.status !== 'clean').length };
  const h = health(d.pieces, d.wears, today());
  const { name } = d.settings;
  const account = useAccount();
  return (
    <motion.aside className="sidebar" layoutRoot>
      <div className="sb-head"><Link className="sb-brand" to="/" aria-label="ClothCare, today"><Brand /></Link><span className="sb-ws">Personal wardrobe</span></div>
      <nav className="sb-nav" aria-label="Main">
        {nav.map((n) => <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => `sb-item${isActive ? ' on' : ''}`}>{({ isActive }) => <>{isActive && <Pill id="nav" />}<Icon name={n.icon} /><span className="sb-label">{n.label}</span>{n.count && counts[n.count] > 0 && <span className="sb-count">{counts[n.count]}</span>}</>}</NavLink>)}
      </nav>
      <div className="sb-foot">
        {counts.pieces > 0 && <div className="sb-health"><div className="sb-health-row"><span>Wardrobe health</span><strong><Count value={h.percent} />%</strong></div><div className="sb-bar"><Bar value={h.percent} /></div><p>{h.unworn.length ? `${plural(h.unworn.length, 'piece')} not worn this past year.` : 'Nothing has been left hanging.'}</p></div>}
        <Link className="sb-user" to="/settings"><Avatar name={name} /><span className="sb-user-txt"><strong>{name || 'Your profile'}</strong><small>{account && !d.settings.sample ? syncText(account) : 'Kept on this device'}</small></span><Icon name="right" /></Link>
      </div>
    </motion.aside>
  );
}

function useNotices() {
  const d = useData();
  const dirty = d.home.filter((p) => p.status === 'dirty').length;
  const press = d.home.filter((p) => p.status === 'press').length;
  const trip = d.trips.find((t) => t.end >= today());
  const left = trip?.packing.filter((p) => !p.packed).length ?? 0;
  const idle = d.settings.nudges ? health(d.pieces, d.wears, today()).unworn : [];
  const out: { icon: IconName; title: string; text: string; to: string }[] = [];
  if (dirty) out.push({ icon: 'wash', title: `${plural(dirty, 'piece')} to wash`, text: press ? `${press} more to press` : 'Open the laundry room', to: '/laundry' });
  else if (press) out.push({ icon: 'iron', title: `${plural(press, 'piece')} to press`, text: 'Open the laundry room', to: '/laundry' });
  if (trip) out.push({ icon: 'luggage', title: `${trip.name || trip.city}: ${inDays(trip.start).toLowerCase()}`, text: left ? `${plural(left, 'thing')} left to pack` : 'Open the trip', to: `/trips/${trip.id}` });
  for (const p of d.pieces) if (p.away?.back && p.away.back <= today()) out.push({ icon: 'undo', title: `${p.name} is due back`, text: awayText(p.away), to: `/wardrobe/${p.id}` });
  const { place } = d.settings, turn = useMemo(() => swapDue(d, place && cached(place)), [d]);
  if (turn) out.push({ icon: 'box', title: turn.to === 'cold' ? 'It’s getting colder' : 'It’s getting warmer', text: swapText(turn.swap), to: '/ideas/season' });
  if (idle.length && d.entries.length) out.push({ icon: 'shirt', title: `${plural(idle.length, 'piece')} not worn this past year`, text: 'Plan one, or let it go', to: '/let-go' });
  return out;
}

const Drop = ({ show, className = '', children }: { show: boolean; className?: string; children: ReactNode }) => (
  <AnimatePresence>{show && <motion.div className={`notes ${className}`} initial={{ opacity: 0, y: -8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.1 } }} transition={{ duration: 0.18, ease }}>{children}</motion.div>}</AnimatePresence>
);

function TopBar() {
  const { settings } = useData();
  const { pathname, key } = useLocation();
  const go = useNavigate();
  const notices = useNotices();
  const account = useAccount();
  const dialogs = useDialogs();
  const [open, setOpen] = useState<'notes' | 'me'>();
  const acts = useRef<HTMLDivElement>(null);
  const here = nav.find((n) => n.to !== '/' && pathname.startsWith(n.to))?.label ?? (pathname.startsWith('/settings') ? 'Settings' : pathname.startsWith('/let-go') ? 'Let it go' : pathname.startsWith('/diary') ? 'Outfit diary' : pathname === '/shared' ? 'Shared' : pathname === '/privacy' ? 'Privacy' : pathname === '/connect' ? 'Assistants' : 'Today');
  useEffect(() => setOpen(undefined), [key]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); void go('/wardrobe?find=1'); }
      if (e.key === 'Escape') setOpen(undefined);
    };
    const away = (e: PointerEvent) => { if (!acts.current?.contains((e.target as Element).closest('.tb-bellbox'))) setOpen(undefined); };
    addEventListener('keydown', down); addEventListener('pointerdown', away);
    return () => { removeEventListener('keydown', down); removeEventListener('pointerdown', away); };
  }, [go]);
  return (
    <header className="topbar">
      <div className="tb-crumb"><span className="tb-dot" /><span>Workspace / {here}</span></div>
      <div className="tb-actions" ref={acts}>
        <Link className="tb-search" to="/wardrobe?find=1"><Icon name="search" /><span>Search wardrobe</span><kbd>{/Mac/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></Link>
        <div className="tb-bellbox">
          <button className="tb-bell" type="button" aria-label={notices.length ? `Notes, ${notices.length}` : 'Notes'} aria-expanded={open === 'notes'} onClick={() => setOpen(open === 'notes' ? undefined : 'notes')}><Icon name="bell" />{notices.length > 0 && <span className="tb-ping" />}</button>
          <Drop show={open === 'notes'}>{notices.length ? notices.map((n) => <Link key={n.to} to={n.to}><span className="mrow-ic"><Icon name={n.icon} /></span><span><strong>{n.title}</strong><small>{n.text}</small></span></Link>) : <p>All caught up.</p>}</Drop>
        </div>
        <span className="tb-add"><Button tone="ink" size="sm" to="/wardrobe/new">Add piece</Button></span>
        <div className="tb-bellbox">
          <button type="button" className="tb-avatar" aria-label="You and your account" aria-expanded={open === 'me'} onClick={() => setOpen(open === 'me' ? undefined : 'me')}><Avatar name={settings.name} /></button>
          <Drop show={open === 'me'} className="me">
            <div className="me-who"><strong>{settings.name || 'Your profile'}</strong><small>{account ? <>{account.email}<br />{settings.sample ? 'Sample wardrobe, not synced' : syncText(account)}</> : 'Not signed in. Kept on this device.'}</small></div>
            <Link to="/settings"><Icon name="settings" />Settings</Link>
            {account ? <button type="button" onClick={() => { setOpen(undefined); dialogs.open(<LeaveDialog />); }}><Icon name="leave" />Sign out</button>
              : account === null && <button type="button" onClick={() => { setOpen(undefined); dialogs.open(<AccountDialog start="signIn" />); }}><Icon name="user" />Sign in or make an account</button>}
          </Drop>
        </div>
      </div>
    </header>
  );
}

function TabBar() {
  const d = useData();
  const { pathname } = useLocation();
  const waiting = d.home.filter((p) => p.status !== 'clean').length;
  const tabs: [string, IconName, string][] = [['/', 'home', 'Today'], ['/wardrobe', 'shirt', 'Wardrobe'], ['/calendar', 'calendar', 'Calendar'], ['/laundry', 'wash', 'Laundry'], ['/more', 'more', 'More']];
  const at = tabs.find(([to]) => to !== '/' && pathname.startsWith(to))?.[0] ?? (pathname === '/' ? '/' : '/more');
  return (
    <motion.nav className="tabbar" aria-label="Main" layoutRoot initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.22, ease }}><div className="mtabs">
      {tabs.map(([to, icon, label]) => <Link key={to} to={to} className={`mtab${to === at ? ' on' : ''}`} aria-current={to === at ? 'page' : undefined}><span className="mt-ic">{to === at && <Pill id="tab" />}<Icon name={icon} />{to === '/laundry' && waiting > 0 && <i className="mt-badge">{waiting}</i>}</span><span className="mt-lbl">{label}</span></Link>)}
    </div></motion.nav>
  );
}

/** Screens say whether the phone's tab bar belongs under them, so it can stay put from one to the next. */
const Tabs = createContext<(show: boolean) => void>(() => {});
let started = false;

export function Shell() {
  const wide = useWide();
  const [tabs, setTabs] = useState(true);
  useEffect(() => { started = true; }, []);
  return (
    <div className="app">
      <a className="skip" href="#main">Skip to content</a>
      {wide && <Sidebar />}
      <div className="main">{wide && <TopBar />}<main id="main" tabIndex={-1}><Tabs value={setTabs}><Outlet /></Tabs></main></div>
      <AnimatePresence initial={false}>{!wide && tabs && <TabBar />}</AnimatePresence>
      <Tour />
      {/* A fresh load always has the same key, so it goes by its address instead of taking the last page's position. */}
      <ScrollRestoration getKey={(l) => (l.key === 'default' ? l.pathname + l.search : l.key)} />
    </div>
  );
}

/** One screen. `back` makes it a sub-page: phones get a back bar and `foot` actions in place of the tabs. */
export function Page({ slug, title, back, foot, actions, children }: { slug: string; title: string; back?: { to: string; label: string }; foot?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const wide = useWide();
  const goBack = useBack(back?.to ?? '/');
  const setTabs = useContext(Tabs);
  const morphing = useViewTransitionState(useLocation().pathname);
  const returning = useNavigationType() === 'POP' && started;
  const [entering] = useState(!morphing && !returning);
  useLayoutEffect(() => setTabs(!back && !foot), [setTabs, !back && !foot]);
  useEffect(() => { document.title = title === 'ClothCare' ? title : `${title} · ClothCare`; }, [title]);
  return (
    <div className={`screen s-${slug}`} data-sub={!!back} data-foot={!!foot}>
      {!wide && back && <header className="mnav"><button className="mnav-back" type="button" aria-label="Back" onClick={goBack}><Icon name="back" /></button><span className="mnav-t">{back.label}</span><div className="mnav-a">{actions}</div></header>}
      <Entering value={entering}><motion.div className="page" initial={entering ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease }}>{children}</motion.div></Entering>
      {!wide && foot && <motion.footer className="mfooter" initial={entering ? { y: '100%' } : false} animate={{ y: 0 }} transition={{ duration: 0.26, ease }}>{foot}</motion.footer>}
    </div>
  );
}
