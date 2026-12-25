import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link, Navigate, useLocation, useNavigate, useParams, type NavigateFunction } from 'react-router';
import { addWish, buyWish, deletePiece, passWish, updatePiece } from '../data/actions';
import { saveSettings } from '../data/db';
import { daysBetween, today } from '../data/days';
import { spentIn } from '../data/stats';
import type { Piece } from '../data/types';
import { Modal, useDialogs } from '../components/dialog';
import { Page } from '../components/shell';
import { Bar, Row, Rows } from '../components/motion';
import { Badge, Button, Empty, Field, Head, Icon, IconButton, LookPic, Pic, SectionTitle, Select, useBack, type IconName } from '../components/ui';
import { dayMonth, dayMonthYear, money, monthName, plural, readPrice } from '../lib/format';
import { colours, pictures, readPhoto, toShot, type Shot } from '../lib/photos';
import { guessCategory, takeIncoming, type Arrival } from '../lib/shared';
import { useData, useWide, type Data } from '../lib/store';
import { readColour } from '../lib/tone';
import { looksWith, readLink, weighUp, type Verdict } from '../lib/wish';

const waited = (p: Piece) => { const n = daysBetween(p.wish!.on, today()); return n < 1 ? 'Added today' : `On the list for ${plural(n, 'day')}`; };
const list = (ps: Piece[]) => (ps.length > 2 ? `${ps[0].name}, ${ps[1].name} and ${ps.length - 2} more` : ps.map((p) => p.name).join(' and '));

/** The short answer, in words. */
function answer(v: Verdict, p: Pick<Piece, 'category' | 'colour'>): { icon: IconName; tone: 'dirty' | 'press' | 'clean'; title: string; text: string } {
  const n = v.twins.length + v.close.length;
  switch (v.kind) {
    case 'twin': return { icon: 'repeat', tone: 'dirty', title: v.twins.length > 1 ? `You own ${v.twins.length} like it.` : 'You already own one like it.', text: `${list(v.twins)} ${v.twins.length > 1 ? 'do' : 'does'} the same job${v.close.length ? `, and there ${v.close.length === 1 ? 'is 1 more' : `are ${v.close.length} more`} in other colours` : ''}.` };
    case 'many': return { icon: 'info', tone: 'press', title: `This would make ${n + 1}.`, text: `You have ${list(v.close)}, in other colours.` };
    case 'some': return { icon: 'info', tone: 'press', title: 'Close to something you own.', text: `${list(v.close)}, in ${v.close.length > 1 ? 'other colours' : v.close[0].colour?.toLowerCase() ?? 'another colour'}.` };
    case 'gap': return { icon: 'done', tone: 'clean', title: 'Nothing like it yet.', text: `You own nothing that does the same job${p.colour ? ` in ${p.colour.toLowerCase()} or any other colour` : ''}.` };
    default: return { icon: 'shirt', tone: 'press', title: 'Nothing to compare it with.', text: 'Add what you own, and this will tell you whether you need it.' };
  }
}

const monthSpend = (d: Data) => spentIn(today().slice(0, 7), d.piece.values());

/** What this month has cost so far, against what they meant to spend. */
function Budget() {
  const d = useData();
  const { open } = useDialogs();
  const { budget, currency } = d.settings, spent = monthSpend(d);
  const change = () => open(<BudgetForm />);
  if (!budget) return <button type="button" className="more" onClick={change}>Set a monthly budget <Icon name="arrow" /></button>;
  const left = budget - spent;
  return (
    <button type="button" className="budget" data-over={left < 0} onClick={change}>
      <span><strong>{left < 0 ? `${money(-left, currency)} over` : `${money(left, currency)} left`}</strong><small>{spent ? money(spent, currency) : 'Nothing'} of {money(budget, currency)} spent in {monthName(today())}</small></span>
      <span className="budget-bar"><Bar value={Math.min(100, (spent / budget) * 100)} /></span>
    </button>
  );
}

function BudgetForm() {
  const { settings: s } = useData();
  const { attempt, close, toast } = useDialogs();
  const [text, setText] = useState(s.budget?.toString() ?? '');
  const save = () => attempt(async () => {
    const budget = readPrice(text);
    if (budget !== undefined && !(budget >= 0 && Number.isFinite(budget))) throw new Error('Use a number, like 150.');
    await saveSettings({ budget: budget || undefined });
    close();
    toast(budget ? `Your budget is ${money(budget, s.currency)} a month.` : 'No budget set.');
  });
  return (
    <Modal size="sm" title="Clothes budget" sub="Counts what you bought this month, from the price and date on each piece." foot={<div className="mfoot-acts"><Button tone="ghost" onClick={close}>Cancel</Button><Button type="submit" form="budget">Save</Button></div>}>
      <form id="budget" onSubmit={(e) => { e.preventDefault(); void save(); }}><Field label={`A month (${s.currency})`} value={text} inputMode="decimal" autoFocus placeholder="0" hint="Leave it empty for no budget." onChange={(e) => setText(e.target.value)} /></form>
    </Modal>
  );
}

export default function Wishlist() {
  const d = useData();
  const { open, attempt, toast } = useDialogs();
  const wide = useWide();
  const cur = d.settings.currency;
  const wants = d.wishes.filter((p) => !p.wish!.passed), passed = d.wishes.filter((p) => p.wish!.passed).sort((a, b) => b.wish!.passed!.localeCompare(a.wish!.passed!) || b.updatedAt - a.updatedAt);
  const sum = (ps: Piece[]) => ps.reduce((a, p) => a + (p.price ?? 0), 0), total = sum(wants), kept = sum(passed);
  const add = () => open(<WishForm />);
  // Something shared from another app opens the form, once.
  const go = useNavigate();
  const { shared, start } = (useLocation().state ?? {}) as Arrival;
  const coming = useRef<{ start: Arrival['start']; file?: File }>(undefined);
  useEffect(() => {
    // Forgotten by the address first, so going back here doesn't open it again. Any change of address closes dialogs.
    if (shared) { coming.current = { start, file: takeIncoming()[0] }; void go('/wishlist', { replace: true }); return; }
    const form = coming.current;
    if (form) { coming.current = undefined; setTimeout(() => open(<WishForm {...form} />), 0); }
  }, [shared]);
  const again = (p: Piece) => attempt(async () => { await passWish(p.id, false); toast(`${p.name} is back on the list.`); });
  return (
    <Page slug="wish" title="Wishlist" back={wide ? undefined : { to: '/more', label: 'Wishlist' }} actions={<IconButton icon="plus" tone="ghost" label="Add a wish" onClick={add} />}>
      <Head kicker={wants.length ? [plural(wants.length, 'wish', 'wishes'), total ? money(total, cur) : ''].filter(Boolean).join(' · ') : 'Wishlist'} title="Want it," accent="or need it?" sub="Put it here before you buy it. See what you own that’s like it, what it goes with, and what each wear would cost.">
        {wide && wants.length > 0 && <Button onClick={add}>Add a wish</Button>}
      </Head>
      <Budget />
      {wants.length ? <div className="wishes">{wants.map((p) => { const a = answer(weighUp(p, d), p); return (
        <Link key={p.id} className="wishcard" to={`/wishlist/${p.id}`}>
          <span className="wish-pic"><Pic piece={p} /></span>
          <span className="wish-txt"><strong>{p.name}</strong><small>{[p.price !== undefined && money(p.price, cur), waited(p)].filter(Boolean).join(' · ')}</small><span className="wish-say" data-tone={a.tone}><Icon name={a.icon} />{a.title}</span></span>
        </Link>
      ); })}</div> : <Empty icon="bag" title={passed.length ? 'Nothing on the list' : 'Before you buy the next thing'} action={<Button arrow onClick={add}>Add a wish</Button>}>Put it here first. If you still want it in a month, it’s probably worth it.</Empty>}
      {passed.length > 0 && <section className="gonelist">
        <SectionTitle note={kept ? `${money(kept, cur)} not spent` : undefined}>Decided against</SectionTitle>
        <div className="rows"><Rows>{passed.map((p) => (
          <Row key={p.id}><div className="gonerow">
            <Link className="gone-pic" to={`/wishlist/${p.id}`} aria-label={p.name}><Pic piece={p} /></Link>
            <div className="gone-txt"><strong>{p.name}</strong><small>{dayMonthYear(p.wish!.passed!)}</small></div>
            {p.price !== undefined && <div className="gone-num"><b>{money(p.price, cur)}</b><small>not spent</small></div>}
            <IconButton icon="undo" size="sm" tone="ghost" label={`Put ${p.name} back on the list`} onClick={() => void again(p)} />
          </div></Row>
        ))}</Rows></div>
      </section>}
    </Page>
  );
}

export function WishScreen() {
  const { id = '' } = useParams();
  const d = useData();
  const p = d.piece.get(id);
  const wide = useWide();
  const go = useNavigate();
  // Bought, here or on another device.
  if (p && !p.wish) return <Navigate to={`/wardrobe/${id}`} replace />;
  if (!p) return <Page slug="wish" title="Wishlist" back={{ to: '/wishlist', label: 'Wishlist' }}><Empty icon="bag" title="This isn’t on your list" action={<Button to="/wishlist">Open wishlist</Button>}>It may have been deleted.</Empty></Page>;
  return <Wish key={id} p={p} d={d} wide={wide} go={go} />;
}

/** `go` comes from the screen, because this part is gone as soon as the wish is. */
function Wish({ p, d, wide, go }: { p: Piece; d: Data; wide: boolean; go: NavigateFunction }) {
  const back = useBack('/wishlist');
  const { open, attempt, toast, confirm } = useDialogs();
  const cur = d.settings.currency, passed = p.wish!.passed, link = readLink(p.wish!.link ?? '');
  const v = useMemo(() => weighUp(p, d), [p, d]);
  const looks = useMemo(() => looksWith(p, d), [p, d]);
  const a = answer(v, p);
  const alike = [...v.twins, ...v.close];
  const guess = Math.min(100, Math.max(1, v.rate ?? 12));
  const [wears, setWears] = useState(guess);
  const each = p.price === undefined ? undefined : p.price / wears;
  const even = p.price !== undefined && v.usual ? Math.ceil(p.price / v.usual) : undefined;
  const over = d.settings.budget && p.price ? monthSpend(d) + p.price - d.settings.budget : 0;
  const edit = () => open(<WishForm wish={p} />);
  const buy = () => void attempt(async () => { const undo = await buyWish(p.id); toast(`${p.name} is in your wardrobe.`, undo); });
  const pass = () => void attempt(async () => { await passWish(p.id, true); void go('/wishlist', { replace: true }); toast(p.price ? `${money(p.price, cur)} not spent.` : `${p.name} is off the list.`, () => passWish(p.id, false)); });
  const again = () => void attempt(async () => { await passWish(p.id, false); toast(`${p.name} is back on the list.`); });
  const remove = async () => { if (await confirm({ title: `Delete ${p.name}?`, body: 'It leaves your wishlist for good.', action: 'Delete', danger: true }) && await attempt(() => deletePiece(p.id))) { void go('/wishlist', { replace: true }); toast(`${p.name} deleted.`); } };
  const acts = passed ? <Button size={wide ? 'md' : 'lg'} onClick={again}>Put it back on the list</Button> : <><Button size={wide ? 'md' : 'lg'} tone="outline" onClick={pass}>Not this one</Button><Button size={wide ? 'md' : 'lg'} onClick={buy}>I bought it</Button></>;
  return (
    <Page slug="wish" title={p.name} back={{ to: '/wishlist', label: 'Wishlist' }} actions={<IconButton icon="edit" tone="ghost" label="Edit" onClick={edit} />} foot={acts}>
      <div className="wishone">
        <div className="wishleft">
          <div className="wish-hero"><Pic piece={p} alt={p.name} />{passed && <span className="wish-badge"><Badge tone="paper">Decided against</Badge></span>}</div>
          {link && <a className="btn" data-tone="outline" data-size="md" href={link} target="_blank" rel="noreferrer noopener"><span>Open {new URL(link).hostname.replace(/^www\./, '')}</span></a>}
        </div>
        <div className="wishinfo">
          {wide && <button type="button" className="backlink" onClick={back}><Icon name="back" />Back to wishlist</button>}
          <h1>{p.name}.</h1>
          <p className="tagline">{[p.price !== undefined && money(p.price, cur), p.category, p.colour, passed ? `Decided against on ${dayMonth(passed)}` : waited(p)].filter(Boolean).join(' · ')}</p>
          {wide && <div className="actions">{acts}<IconButton icon="edit" label="Edit" onClick={edit} /></div>}

          <section className="wsec">
            <div className="verdict" data-tone={a.tone}><span className="care-ic"><Icon name={a.icon} /></span><div><strong>{a.title}</strong><p>{a.text}</p></div></div>
            {alike.length > 0 && <div className="alike">{alike.slice(0, 8).map((x) => { const w = d.wears.get(x.id); return <Link key={x.id} to={`/wardrobe/${x.id}`}><span><Pic piece={x} /></span><strong>{x.name}</strong><small>{w ? `Worn ${w.count}×` : 'Not worn yet'}</small></Link>; })}</div>}
          </section>

          <section className="wsec">
            <h2 className="sec-title">What each wear would cost</h2>
            {each === undefined ? <button type="button" className="more" onClick={edit}>Add a price to see it <Icon name="arrow" /></button> : <>
              <div className="wcost"><b>{money(each, cur)}</b><span>a wear, after {wears === 1 ? 'one wear' : `${wears} wears`} in the first year</span></div>
              <label className="strength"><span>1</span><input type="range" min="1" max="100" value={wears} aria-label="Wears in the first year" aria-valuetext={`${wears} wears, ${money(each, cur)} each`} onChange={(e) => setWears(Number(e.target.value))} /><span>100</span></label>
              {over > 0 && !passed && <p className="wnote over"><Icon name="info" />Buying it now puts you {money(over, cur)} over this month’s budget.</p>}
              <p className="wnote">{v.rate === undefined ? 'Log what you wear for six weeks and this will start from your own habits.' : v.rate === 0 ? `You haven’t worn ${alike.length ? 'the ones like it' : `your ${p.category.toLowerCase()}`} this past year.` : `${alike.length ? 'The ones like it get' : `Your ${p.category.toLowerCase()} get`} about ${plural(v.rate, 'wear')} a year each.`}{even !== undefined && ` Your ${p.category.toLowerCase()} usually cost ${money(v.usual, cur)} a wear, and this gets there after ${plural(even, 'wear')}.`}</p>
            </>}
          </section>

          {v.of > 0 && <section className="wsec">
            <h2 className="sec-title">What it goes with<small>{v.goes} of {plural(v.of, 'piece')}</small></h2>
            {looks.length > 0 ? <><div className="wlooks">{looks.map((l) => <figure key={l.map((x) => x.id).join()}><LookPic pieces={[p, ...l.filter((x) => x.id !== p.id)]} label={l.map((x) => x.name).join(', ')} /><figcaption>{l.filter((x) => x.id !== p.id).map((x) => x.name).join(', ')}</figcaption></figure>)}</div><p className="wnote">{looks.length > 2 ? 'Three different looks from what you already own.' : `${plural(looks.length, 'look')} from what you already own.`}</p></> : <p className="wnote">There isn’t enough in your wardrobe to build a look around it yet.</p>}
          </section>}
          <button type="button" className="danger-link" onClick={() => void remove()}>Delete this wish</button>
        </div>
      </div>
    </Page>
  );
}

/** Adds or edits a wish. The answer changes as it's filled in, since that is often all someone needs. */
export function WishForm({ wish, start, file }: { wish?: Piece; start?: Arrival['start']; file?: File }) {
  const d = useData();
  const go = useNavigate();
  const { attempt, close, toast } = useDialogs();
  const [f, setF] = useState({ name: wish?.name ?? start?.name ?? '', category: wish?.category ?? guessCategory(start?.name, d.settings.categories), colour: wish?.colour ?? start?.colour ?? '', price: (wish?.price ?? start?.price)?.toString() ?? '', link: wish?.wish?.link ?? start?.link ?? '' });
  const [shot, setShot] = useState<Shot>();
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<typeof f>) => setF((o) => ({ ...o, ...patch }));
  const price = readPrice(f.price), link = readLink(f.link);
  const errors = { name: f.name.trim() ? '' : 'Give it a name.', category: f.category ? '' : 'Choose a category.', price: price === undefined || (price >= 0 && Number.isFinite(price)) ? '' : 'Use a number, like 45 or 45.50.', link: !f.link.trim() || link ? '' : 'This doesn’t look like a web address.' };
  const draft = { id: wish?.id ?? 'new', name: f.name, category: f.category, colour: f.colour || undefined, price };
  const a = f.name.trim() && f.category && d.pieces.length ? answer(weighUp(draft, d), draft) : undefined;
  const photo = (files: Iterable<File> | null) => attempt(async () => {
    const [file] = pictures(files);
    if (!file) return;
    setBusy(true);
    try { const p = await readPhoto(file); setShot(toShot(p)); const colour = f.colour ? undefined : await readColour(p); if (colour) setF((o) => (o.colour ? o : { ...o, colour })); } finally { setBusy(false); }
  });
  const save = () => attempt(async () => {
    setTried(true);
    const wrong = Object.values(errors).find(Boolean);
    if (wrong) throw new Error(wrong);
    const input = { name: f.name, category: f.category, colour: f.colour || undefined, price }, photos = shot ? [{ type: shot.type, data: shot.data }] : [];
    const id = wish?.id ?? (await addWish(input, link, photos));
    if (wish) await updatePiece(id, { ...input, wish: { ...wish.wish!, link } }, shot ? [...photos, ...wish.photoIds.slice(1)] : undefined);
    close();
    toast(wish ? `${f.name.trim()} saved.` : `${f.name.trim()} is on your list.`);
    if (!wish) void go(`/wishlist/${id}`);
  });
  const read = useRef(false);
  useEffect(() => { if (file && !read.current) { read.current = true; void photo([file]); } }, []);
  const cats = [...new Set([...d.settings.categories, ...(f.category ? [f.category] : [])])];
  return (
    <Modal kicker="Wishlist" title={wish ? 'Still' : 'Thinking of'} accent={wish ? 'wanted?' : 'buying it?'} foot={<><span /><Button arrow={!wish} disabled={busy} onClick={() => void save()}>{wish ? 'Save' : 'Weigh it up'}</Button></>}>
      <div className="wishform">
        <button type="button" className="wishshot" disabled={busy} aria-label={shot || wish?.photoIds.length ? 'Change the photo' : 'Add a photo'} onClick={() => input.current?.click()}>{shot ? <img src={shot.url} alt="" /> : wish?.photoIds.length ? <Pic piece={wish} /> : <span><Icon name="camera" />{busy ? 'Reading…' : 'Photo'}</span>}</button>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { const x = [...(e.target.files ?? [])]; e.target.value = ''; void photo(x); }} />
        <div className="wishfields">
          <Field label="What is it?" value={f.name} maxLength={80} placeholder="Camel Wool Coat" error={tried ? errors.name : ''} onChange={(e) => set({ name: e.target.value })} />
          <Select label="Category" value={f.category} onChange={(category) => set({ category })} placeholder="Choose" options={cats} error={tried ? errors.category : ''} />
        </div>
      </div>
      <div className="fgrid pairs">
        <Select label="Colour" value={f.colour} onChange={(colour) => set({ colour })} placeholder="Choose" options={[...new Set([...Object.keys(colours), ...(f.colour ? [f.colour] : [])])]} />
        <Field label={`Price (${d.settings.currency})`} value={f.price} inputMode="decimal" placeholder="0.00" error={tried ? errors.price : ''} onChange={(e) => set({ price: e.target.value })} />
      </div>
      <Field label="Link" type="url" value={f.link} maxLength={500} placeholder="Optional" error={tried ? errors.link : ''} onChange={(e) => set({ link: e.target.value })} />
      <AnimatePresence initial={false}>{a && <motion.div key={a.title} className="verdict" data-tone={a.tone} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, position: 'absolute' }} transition={{ duration: 0.18 }}><span className="care-ic"><Icon name={a.icon} /></span><div><strong>{a.title}</strong><p>{a.text}</p></div></motion.div>}</AnimatePresence>
    </Modal>
  );
}
