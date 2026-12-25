import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { dare, games, onThisDay, progress, type Progress } from '../data/challenge';
import { today } from '../data/days';
import type { Challenge, Piece } from '../data/types';
import { dayMonthYear, dayMonth, lookName, money, plural } from '../lib/format';
import { listing } from '../lib/listing';
import { canSharePictures, shareListing } from '../lib/native';
import { storedPhoto } from '../lib/photos';
import { useData } from '../lib/store';
import { Modal, useDialogs } from './dialog';
import { EntryPic, SnapView } from './diary';
import { useWear } from './dialogs';
import { LetGoDialog } from './extras';
import { Button, Icon, Pic, type IconName } from './ui';

export const gameName: Record<Challenge['kind'], { title: string; accent: string; icon: IconName; text: string; unit: string }> = {
  ten: { title: 'Ten', accent: 'by ten', icon: 'grid', text: 'Pick ten pieces and get dressed from nothing else, ten times in two weeks. Accessories are free.', unit: 'day' },
  fresh: { title: 'A fresh', accent: 'week', icon: 'repeat', text: 'Seven days without wearing the same top, bottoms or dress twice. Shoes and coats may come back.', unit: 'day' },
  forgotten: { title: 'Forgotten', accent: 'five', icon: 'clock', text: 'Five pieces you haven’t touched in a month. Wear each of them once within three weeks.', unit: 'piece' },
};

/** Where a challenge stands, one dot a day. */
export const Dots = ({ p }: { p: Progress }) => (
  <ol className="gdots" aria-label={`${p.got} of ${p.target}`}>{p.marks.map((m) => <li key={m.day} data-state={m.state} data-now={m.day === today()} title={`${dayMonth(m.day)}${m.because.length ? `: ${m.because.map((x) => x.name).join(', ')} didn’t count` : ''}`}>{m.state === 'done' && <Icon name="check" />}</li>)}</ol>
);
export const standing = (p: Progress) => (p.won ? 'You did it.' : p.over ? `It ended at ${p.got} of ${p.target}.` : `${p.target - p.got} to go, ${plural(p.left, 'day')} left`);

/** One forgotten piece, dared to be worn today. */
export function DareCard({ big }: { big?: boolean }) {
  const d = useData();
  const { wear } = useWear();
  const it = useMemo(() => dare(d, today()), [d]);
  if (!it) return null;
  const { piece: p, last, done } = it;
  return (
    <section className={`dare${big ? ' big' : ''}`} data-done={done}>
      <Link className="dare-pic" to={`/wardrobe/${p.id}`} aria-label={p.name}><Pic piece={p} /></Link>
      <div className="dare-txt">
        <span className="kicker">Today’s dare</span>
        <h3>{done ? <>You wore the <em>{p.name}.</em></> : <>Wear the <em>{p.name}.</em></>}</h3>
        <p>{done ? 'Dare done. There’s another one tomorrow.' : last ? `It hasn’t been out since ${dayMonthYear(last)}.` : 'It hasn’t been worn yet, as far as your log goes.'}</p>
        {!done && <div className="dare-acts"><Button to={`/shuffle?with=${p.id}`}>Build a look round it</Button><button type="button" className="more" onClick={() => void wear({ pieceIds: [p.id] }, p.name)}>I’m wearing it <Icon name="arrow" /></button></div>}
      </div>
    </section>
  );
}

/** What they wore a year ago, if anything. */
export function OnThisDay() {
  const d = useData();
  const { open } = useDialogs();
  const it = useMemo(() => onThisDay(d, today()), [d]);
  if (!it) return null;
  const { entry, ago } = it, body = <><span className="otd-pic"><EntryPic entry={entry} /></span><span className="otd-txt"><span className="kicker">{ago}</span><strong>You wore {lookName(entry, d.outfit, d.piece)}.</strong><small>{dayMonthYear(entry.day)}</small></span><Icon name="right" /></>;
  return entry.photo ? <button type="button" className="otd" onClick={() => open(<SnapView entry={entry} />)}>{body}</button> : <Link className="otd" to={`/calendar?day=${entry.day}`}>{body}</Link>;
}

/** The challenge that is on, for Today. */
export function ChallengeCard() {
  const d = useData();
  const c = d.settings.challenge;
  const p = useMemo(() => c && progress(c, d, today()), [d]);
  if (!c || !p) return null;
  const { title, accent } = gameName[c.kind];
  return <Link className="gcard" to="/ideas/challenge"><div className="gcard-top"><strong>{title} <em>{accent}</em></strong><span>{p.got} of {p.target}</span></div><Dots p={p} /><small>{standing(p)}</small></Link>;
}
export const gameDays = (kind: Challenge['kind']) => games[kind].days;

/** An advert for a piece, ready to paste wherever they sell things. */
export function ListingDialog({ piece }: { piece: Piece }) {
  const d = useData();
  const { open, attempt, toast } = useDialogs();
  const made = useMemo(() => listing(piece, d), []);
  const [text, setText] = useState(made.text);
  const cur = d.settings.currency, photos = piece.photoIds.length;
  const copy = () => attempt(async () => { await navigator.clipboard.writeText(text); toast('Copied. Paste it where you sell.'); });
  const share = () => attempt(async () => {
    const all = (await Promise.all(piece.photoIds.map(storedPhoto))).filter((p) => p !== undefined);
    await shareListing(made.title, text, all.map((p, i) => new File([p.data], `${i + 1}.${p.type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg'}`, { type: p.type })));
  });
  return (
    <Modal kicker="Sell it" title="Ready to" accent="list." sub="Written from what you’ve logged. Add anything a buyer should know, like marks or repairs."
      foot={<><Button tone="ghost" onClick={() => open(<LetGoDialog piece={piece} start="sold" />)}>It’s sold</Button><div className="mfoot-acts"><Button tone={canSharePictures ? 'outline' : 'solid'} onClick={() => void copy()}>Copy text</Button>{canSharePictures && <Button arrow onClick={() => void share()}>{photos ? 'Share with photos' : 'Share'}</Button>}</div></>}>
      <div className="gonehead"><Pic piece={piece} /><span><strong>{piece.name}</strong><small>{made.price ? `You could start around ${money(made.price, cur).replace(/[.,]00(?=\D*$)/, '')}` : photos ? plural(photos, 'photo') : 'A photo helps it sell'}</small></span></div>
      <label className="area"><span className="flabel">Your listing</span><textarea value={text} rows={11} maxLength={2000} onChange={(e) => setText(e.target.value)} /></label>
      {made.price !== undefined && <p className="msub">The price is a rule of thumb from what you paid, its age and how often you wore it. Look at what others ask before you decide.</p>}
    </Modal>
  );
}
