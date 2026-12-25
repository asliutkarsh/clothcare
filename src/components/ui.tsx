import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { motion } from 'motion/react';
import { Link, useNavigate, useViewTransitionState } from 'react-router';
import {
  Copy, Link2, MessageCircle, Archive, ArrowLeft, ArrowRight, ArrowUpRight, Bell, CalendarDays, CalendarPlus, Camera, ChartColumn, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock, Cloud, CloudFog, CloudRain, CloudSnow, CloudSun, Download, Droplet, Ellipsis, FileDown, FileJson, FileUp, HandHeart, House, ImagePlus, Info, KeyRound, LayoutGrid, Leaf, List, Lock, LockOpen, LogOut, Luggage, MapPin, Moon, Package, Pencil, Plane, Play, Plus, ReceiptText, RefreshCw, Repeat, Scissors, Search, Settings, Share2, ShieldCheck, Shirt, ShoppingBag, Shuffle, SlidersHorizontal, Sparkles, Sun, Tag as TagIcon, Trash2, Undo2, Upload, User, WandSparkles, WashingMachine, X, type LucideIcon,
} from 'lucide-react';
import { drawing, usePhoto } from '../lib/photos';
import { labelText } from '../data/care';
import type { Care, Outfit, Piece } from '../data/types';
import { costPerWear, lookCost } from '../data/stats';
import { agoText, describe, money, nearDay, plural, stateOf } from '../lib/format';
import { lookPieces, nextPlan, useData, type Data } from '../lib/store';
import { card, Count, ease, MotionLink, Pill, Pop, useEntering } from './motion';

export { Bar } from './motion';

const icons = {
  archive: Archive, back: ArrowLeft, arrow: ArrowRight, open: ArrowUpRight, bell: Bell, calendar: CalendarDays, plan: CalendarPlus, camera: Camera, chart: ChartColumn, check: Check, checks: CheckCheck, down: ChevronDown, left: ChevronLeft, right: ChevronRight, done: CircleCheck, clock: Clock, cloud: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, 'cloud-sun': CloudSun, droplet: Droplet, more: Ellipsis, export: FileDown, json: FileJson, import: FileUp, home: House, photo: ImagePlus, info: Info, grid: LayoutGrid, leaf: Leaf, list: List, luggage: Luggage, pin: MapPin, moon: Moon, edit: Pencil, plane: Plane, plus: Plus, repeat: Repeat, search: Search, settings: Settings, share: Share2, shield: ShieldCheck, shirt: Shirt, filter: SlidersHorizontal, sparkles: Sparkles, sun: Sun, tag: TagIcon, trash: Trash2, undo: Undo2, shuffle: Shuffle, lock: Lock, unlock: LockOpen, wand: WandSparkles, key: KeyRound, box: Package, receipt: ReceiptText, play: Play, give: HandHeart, download: Download, upload: Upload, user: User, bag: ShoppingBag, scissors: Scissors, sync: RefreshCw, wash: WashingMachine, x: X, chat: MessageCircle, copy: Copy, link: Link2, leave: LogOut,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof icons | 'heart' | 'iron';

export function Icon({ name, filled }: { name: IconName; filled?: boolean }) {
  if (name === 'heart') return <svg className="ic" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden><path d="M20.8 5.6a5.3 5.3 0 0 0-7.6 0L12 6.8l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6L12 22l8.8-8.8a5.4 5.4 0 0 0 0-7.6Z" /></svg>;
  if (name === 'iron') return <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 18h20l-2.4-9.2A2.4 2.4 0 0 0 17.3 7H8M19.8 13H9.5C5.5 13 2.5 15 2 18" /></svg>;
  const I = icons[name];
  return <I className="ic" size="1.15em" aria-hidden />;
}

type Tone = 'solid' | 'ink' | 'outline' | 'ghost' | 'danger';
interface BtnProps { tone?: Tone; size?: 'sm' | 'md' | 'lg'; arrow?: boolean; to?: string }
export function Button({ tone = 'solid', size = 'md', arrow, to, children, ...rest }: BtnProps & ButtonHTMLAttributes<HTMLButtonElement>) {
  const inner = <><span>{children}</span>{arrow && <span className="btn-arrow"><Icon name="arrow" /></span>}</>;
  return to ? <Link className="btn" data-tone={tone} data-size={size} to={to}>{inner}</Link>
    : <button type="button" className="btn" data-tone={tone} data-size={size} {...rest}>{inner}</button>;
}

interface IconBtnProps { icon: IconName; label: string; tone?: 'outline' | 'ghost' | 'ink' | 'soft'; size?: 'sm' | 'md' | 'lg'; filled?: boolean; to?: string }
export function IconButton({ icon, label, tone = 'outline', size = 'md', filled, to, ...rest }: IconBtnProps & ButtonHTMLAttributes<HTMLButtonElement>) {
  const props = { className: 'icon-btn', 'data-tone': tone, 'data-size': size, 'aria-label': label, title: label };
  return to ? <Link {...props} to={to}><Icon name={icon} /></Link> : <button type="button" {...props} {...rest}>{filled === undefined ? <Icon name={icon} /> : <Pop on={filled}><Icon name={icon} filled={filled} /></Pop>}</button>;
}

export const Badge = ({ tone = 'neutral', dot = false, children }: { tone?: 'neutral' | 'accent' | 'clean' | 'press' | 'dirty' | 'butter' | 'paper'; dot?: boolean; children: ReactNode }) =>
  <span className="badge" data-tone={tone}>{dot && <i className="badge-dot" />}<span>{children}</span></span>;

export const Tags = ({ tags }: { tags: string[] }) => tags.length ? <div className="tags">{tags.map((t, i) => <Link key={t} className="tag" data-tone={i ? 'neutral' : 'accent'} to={`/wardrobe?tag=${encodeURIComponent(t)}`}>#{t}</Link>)}</div> : null;

/** `pill` names a group where only one chip can be on, so the highlight slides between them. */
export const Chip = ({ on, count, pill, children, ...rest }: { on?: boolean; count?: number; pill?: string } & ButtonHTMLAttributes<HTMLButtonElement>) =>
  <button type="button" className={`chip${on ? ' on' : ''}${pill ? ' slides' : ''}`} aria-pressed={!!on} {...rest}>{pill && on && <Pill id={pill} />}{children}{count !== undefined && <b>{count}</b>}</button>;

export const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) =>
  <button className="toggle" type="button" role="switch" data-state={on ? 'on' : 'off'} aria-checked={on} aria-label={label} onClick={() => onChange(!on)}><span className="toggle-thumb" /></button>;

export const Chips = ({ children, ...rest }: { children: ReactNode; role?: string; 'aria-label'?: string }) => <motion.div layoutScroll className="chips" {...rest}>{children}</motion.div>;

export function Field({ label, hint, error, suffix, autoFocus, ...rest }: { label: string; hint?: string; error?: string; suffix?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <label className="field" data-error={!!error}>
      <span className="field-label">{label}</span>
      <span className="field-box"><input className="field-input" aria-describedby={id} aria-invalid={!!error} autoComplete="off" autoFocus={autoFocus} data-focus={autoFocus || undefined} {...rest} />{suffix}</span>
      {(error || hint) && <span className="field-hint" id={id}>{error || hint}</span>}
    </label>
  );
}

export const Select = ({ label, hint, error, value, onChange, options, placeholder }: { label: string; hint?: string; error?: string; value: string; onChange: (v: string) => void; options: (string | [string, string])[]; placeholder?: string }) => (
  <label className="field" data-error={!!error}>
    <span className="field-label">{label}</span>
    <span className="select-box" data-empty={!value}>
      <select value={value} aria-invalid={!!error} onChange={(e) => onChange(e.target.value)}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => { const [v, t] = typeof o === 'string' ? [o, o] : o; return <option key={v} value={v}>{t}</option>; })}
      </select>
      <Icon name="down" />
    </span>
    {(error || hint) && <span className="field-hint">{error || hint}</span>}
  </label>
);

/** A piece's cover photo, or a drawing of it until there is one. */
export function Pic({ piece, photoId, alt = '', className }: { piece: Pick<Piece, 'id' | 'name' | 'category' | 'colour' | 'photoIds'>; photoId?: string; alt?: string; className?: string }) {
  const id = photoId ?? piece.photoIds[0];
  const url = usePhoto(id);
  if (id && url === undefined) return <span className={`pic-wait ${className ?? ''}`} />;
  return <img className={className} src={url || drawing(piece.name, piece.category, piece.colour, piece.id)} alt={alt} loading="lazy" decoding="async" draggable={false} />;
}

/** Up to four pieces of a look in one picture. */
export function LookPic({ pieces, className = '', label, lively }: { pieces: Piece[]; className?: string; label?: string; lively?: boolean }) {
  const some = pieces.slice(0, 4);
  const entering = useEntering();
  return (
    <span className={`collage ${className}`} data-n={some.length} role={label ? 'img' : undefined} aria-label={label}>
      {some.length ? some.map((p, i) => lively ? <motion.span key={p.id} initial={entering ? { opacity: 0, scale: 1.12 } : false} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease, delay: 0.06 + i * 0.07 }}><Pic piece={p} /></motion.span> : <span key={p.id}><Pic piece={p} /></span>) : <Icon name="sparkles" />}
    </span>
  );
}

export const Head = ({ kicker, title, accent, sub, children }: { kicker: string; title: string; accent?: string; sub?: string; children?: ReactNode }) => (
  <div className="phead">
    <div><div className="kicker">{kicker}</div><h1 className="htitle">{title}{accent && <> <em>{accent}</em></>}</h1>{sub && <p className="hsub">{sub}</p>}</div>
    {children && <div className="hactions">{children}</div>}
  </div>
);
export const SectionTitle = ({ children, note, action }: { children: ReactNode; note?: string; action?: ReactNode }) => (
  <div className="sec-head"><h2 className="sec-title">{children}{note && <small>{note}</small>}</h2>{action}</div>
);
export const MoreLink = ({ to, children }: { to: string; children: ReactNode }) => <Link className="sec-link" to={to}>{children} <Icon name="arrow" /></Link>;

export function useBack(fallback: string) {
  const go = useNavigate();
  return () => (window.history.state?.idx > 0 ? go(-1) : go(fallback, { replace: true }));
}

export const Empty = ({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="empty"><span className="empty-ic"><Icon name={icon} /></span><h2>{title}</h2>{children && <p>{children}</p>}{action && <div className="empty-act">{action}</div>}</div>
);

/** A press-and-hold that leaves normal taps alone. */
export function useLongPress(onHold: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef([0, 0]);
  const held = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button) return;
      held.current = false; start.current = [e.clientX, e.clientY]; stop();
      timer.current = setTimeout(() => { held.current = true; navigator.vibrate?.(12); onHold(); }, 480);
    },
    onPointerMove: (e: React.PointerEvent) => { if (Math.hypot(e.clientX - start.current[0], e.clientY - start.current[1]) > 10) stop(); },
    onPointerUp: stop, onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); if (!held.current) { held.current = true; stop(); onHold(); } },
    onClickCapture: (e: React.MouseEvent) => { if (held.current) { e.preventDefault(); e.stopPropagation(); held.current = false; } },
  };
}

export const pieceMeta = (p: Piece, d: Data) => {
  const n = d.wears.get(p.id)?.count ?? 0;
  const cost = costPerWear(p.price, n);
  return [n ? `Worn ${n}×` : 'Not worn yet', cost !== undefined && `${money(cost, d.settings.currency)}/wear`].filter(Boolean).join(' · ');
};

/** A card's picture flies to the top of its own screen when it is opened. Only one element may carry this name at a time. */
const flies = { viewTransitionName: 'hero' };

export function PieceCard({ piece, selected, onSelect, onHold, index, count, ref }: { piece: Piece; selected?: boolean; onSelect?: () => void; onHold?: () => void; index?: number; count?: number; ref?: Ref<HTMLElement> }) {
  const d = useData();
  const hold = useLongPress(() => onHold?.());
  const to = `/wardrobe/${piece.id}`;
  const leaving = useViewTransitionState(to);
  const state = stateOf(piece);
  const inner = (
    <article className="item-card" data-status={state.status} data-fav={piece.favourite} data-selected={!!selected}>
      <div className="item-media" style={leaving ? flies : undefined}>
        <Pic piece={piece} />
        {selected && <span className="item-check"><Icon name="check" /></span>}
        {piece.favourite && <span className="item-fav"><Icon name="heart" filled /></span>}
        <span className="item-status"><span className="item-status-dot" /><span>{state.label}</span></span>
      </div>
      <div className="item-info"><h3 className="item-name">{piece.name}</h3><p className="item-sub">{pieceMeta(piece, d)}</p></div>
    </article>
  );
  return onSelect ? <motion.button ref={ref as Ref<HTMLButtonElement>} {...card(index, count)} type="button" className="card-link" aria-pressed={!!selected} onClick={onSelect}>{inner}</motion.button>
    : <MotionLink ref={ref as Ref<HTMLAnchorElement>} {...card(index, count)} className="card-link" to={to} viewTransition draggable={false} {...(onHold ? hold : {})}>{inner}</MotionLink>;
}

export function outfitBadge(o: Outfit, d: Data): { kind: string; label: string } {
  const plan = nextPlan(o.id, d);
  const n = d.looks.get(o.id)?.count ?? 0;
  if (o.draft) return { kind: 'draft', label: 'Draft' };
  if (plan) return { kind: 'planned', label: nearDay(plan.day) };
  if (o.favourite) return { kind: 'favorite', label: 'Favourite' };
  return n ? { kind: 'worn', label: `Worn ${n}×` } : { kind: 'none', label: '' };
}
export const outfitCost = (o: { pieceIds: string[] }, d: Data) => lookCost(lookPieces(o.pieceIds, d), d.wears);

export function OutfitCard({ outfit, index, count, ref }: { outfit: Outfit; index?: number; count?: number; ref?: Ref<HTMLAnchorElement> }) {
  const d = useData();
  const to = outfit.draft ? `/outfits/${outfit.id}/edit` : `/outfits/${outfit.id}`;
  const leaving = useViewTransitionState(to) && !outfit.draft;
  const pieces = lookPieces(outfit.pieceIds, d);
  const badge = outfitBadge(outfit, d);
  const cost = outfitCost(outfit, d);
  return (
    <MotionLink ref={ref} {...card(index, count)} className="card-link" to={to} viewTransition={!outfit.draft}>
      <article className="ocard" data-badge={badge.kind}>
        <div className="ocard-media" style={leaving ? flies : undefined}><LookPic pieces={pieces} />{badge.label && <span className="ocard-badge"><span>{badge.label}</span></span>}<span className="ocard-go"><Icon name="open" /></span></div>
        <div className="ocard-info"><h3 className="ocard-title">{outfit.name || 'Untitled look'}</h3><p className="ocard-meta"><span>{plural(pieces.length, 'piece')}</span>{cost !== undefined && <><span>·</span><span>{money(cost, d.settings.currency)} / wear</span></>}</p></div>
      </article>
    </MotionLink>
  );
}

export function OutfitRow({ outfit, badge, meta }: { outfit: Outfit; badge?: { kind: string; label: string }; meta?: string }) {
  const d = useData();
  const b = badge ?? outfitBadge(outfit, d);
  const pieces = lookPieces(outfit.pieceIds, d);
  const n = d.looks.get(outfit.id)?.count ?? 0;
  return (
    <Link className="card-link" to={`/outfits/${outfit.id}`}>
      <div className="orow" data-badge={b.kind}>
        <LookPic className="orow-img" pieces={pieces} />
        <div className="orow-body"><span className="orow-title">{outfit.name}</span><span className="orow-meta">{meta ?? `${plural(pieces.length, 'piece')} · ${n ? `Worn ${n}×` : 'Not worn yet'}`}</span></div>
        {b.label && <span className="orow-badge"><span>{b.label}</span></span>}
        <span className="orow-arrow"><Icon name="right" /></span>
      </div>
    </Link>
  );
}

export function LookPieceRow({ piece, index, sub, meta }: { piece: Piece; index: number; sub?: string; meta?: string }) {
  const d = useData();
  const n = d.wears.get(piece.id)?.count ?? 0, state = stateOf(piece);
  return (
    <Link className="card-link" to={`/wardrobe/${piece.id}`}>
      <div className="lprow" data-status={state.status}>
        <span className="lp-idx">{index}</span><Pic piece={piece} />
        <div className="lp-body"><strong>{piece.name}</strong><span>{sub ?? describe(piece)}</span></div>
        <span className="lp-meta"><i /><span>{meta ?? `${state.label}${n ? ` · Worn ${n}×` : ''}`}</span></span>
      </div>
    </Link>
  );
}

export function LaundryRow({ piece, checked, onToggle, note }: { piece: Piece; checked?: boolean; onToggle?: () => void; /** Said instead of when it was last worn. */ note?: string }) {
  const d = useData();
  const last = d.wears.get(piece.id)?.last;
  const inner = (
    <div className="lrow" data-status={piece.status} data-checked={!!checked}>
      {onToggle && <span className="lcheck">{checked && <span className="lcheck-on"><Icon name="check" /></span>}</span>}<Pic className="lthumb" piece={piece} />
      <div className="lbody"><span className="lname">{piece.name}</span><span className="lmeta"><span>{note ?? (last ? `Worn ${agoText(last)}` : 'Not worn yet')}</span>{(piece.careNotes || piece.label) && <><span className="lsep">·</span><span>{piece.careNotes || labelText(piece.label!)}</span></>}</span></div>
    </div>
  );
  return onToggle ? <button type="button" className="card-link" role="checkbox" aria-checked={!!checked} onClick={onToggle}>{inner}</button> : <Link className="card-link" to={`/wardrobe/${piece.id}`}>{inner}</Link>;
}

export const MenuRow = ({ icon, label, detail, meta, trail, to, onClick }: { icon: IconName; label: string; detail?: string; meta?: string; trail?: ReactNode; to?: string; onClick?: () => void }) => {
  const inner = <><span className="mrow-ic"><Icon name={icon} /></span><span className="mrow-b"><strong>{label}</strong>{detail && <span>{detail}</span>}</span>{meta && <span className="mrow-m">{meta}</span>}<span className="mrow-t">{trail ?? <Icon name="right" />}</span></>;
  return to ? <Link className="mrow" to={to}>{inner}</Link> : onClick ? <button type="button" className="mrow" onClick={onClick}>{inner}</button> : <div className="mrow">{inner}</div>;
};

export const Metric = ({ value, label, format }: { value: ReactNode; label: string; format?: (n: number) => string }) => <div className="metric"><b>{typeof value === 'number' ? <Count value={value} format={format} /> : value}</b><span>{label}</span></div>;
/** An amount of money that counts to its value, or a dash when there isn't one. */
export const Money = ({ value, currency }: { value: number | undefined; currency: string }) => value === undefined ? <>{money(value, currency)}</> : <Count value={value} format={(n) => money(n >= 100 && Number.isInteger(value) ? Math.round(n) : n, currency)} />;
export const CareDot = ({ status }: { status: Care }) => <i className={`c-${status}`} />;
