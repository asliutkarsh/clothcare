import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from 'react-router';
import { setBox } from '../data/actions';
import { today } from '../data/days';
import { saveSettings } from '../data/db';
import type { Piece } from '../data/types';
import { Modal, useDialogs } from '../components/dialog';
import { ease } from '../components/motion';
import { Page } from '../components/shell';
import { Button, Chip, Chips, Empty, Field, Head, Icon, Pic } from '../components/ui';
import { plural } from '../lib/format';
import { boxes, LOOSE, swap, swapDue, turning, type Box, type Turn } from '../lib/season';
import { useData, useWide } from '../lib/store';
import { useWeather } from '../lib/weather';

const say: Record<Turn, { title: string; accent: string; out: string; pack: string }> = {
  cold: { title: 'It’s getting', accent: 'colder.', out: 'Bring out what’s warm', pack: 'Put the summer clothes away' },
  warm: { title: 'It’s getting', accent: 'warmer.', out: 'Bring out what’s light', pack: 'Put the winter clothes away' },
};

/** When the weather turns: what comes out of its box, what goes in, and where everything is. */
export default function Season() {
  const d = useData();
  const wide = useWide();
  const { attempt, toast, open } = useDialogs();
  const weather = useWeather(d.settings.place);
  const [picked, setPicked] = useState<Turn>();
  const now = turning(today(), d.settings.place, weather), to = picked ?? now;
  const s = useMemo(() => swap(d, to), [d, to]), all = useMemo(() => boxes(d), [d]);
  const names = all.filter((b) => b.name !== LOOSE).map((b) => b.name);
  /** Notes that this season is dealt with, so the bell stays quiet. Taking a single thing out of a box doesn't count. */
  const done = async () => { const { swapped } = d.settings; await saveSettings({ swapped: { to, on: today() } }); return () => saveSettings({ swapped }); };
  const bring = (list: Piece[], counts = true) => attempt(async () => {
    const undo = await setBox(list.map((p) => p.id)), before = counts ? await done() : undefined;
    toast(`${list.length === 1 ? `${list[0].name} is` : `${plural(list.length, 'piece')} are`} back in the wardrobe.`, async () => { await undo(); await before?.(); });
  });
  const skip = () => attempt(async () => { const before = await done(); toast('Fine. You’ll hear about it when the season turns again.', before); });
  const pack = (list: Piece[], box: string) => attempt(async () => {
    const undo = await setBox(list.map((p) => p.id), box), before = await done();
    toast(`${list.length === 1 ? list[0].name : plural(list.length, 'piece')} packed away${box ? ` in ${box}` : ''}.`, async () => { await undo(); await before(); });
  });
  if (!d.pieces.length) return <Page slug="season" title="Season swap" back={{ to: '/ideas', label: 'Season swap' }}><Empty icon="box" title="Add your clothes first" action={<Button arrow to="/wardrobe/new/many">Add your clothes</Button>}>Then this lists what to pack away when the weather turns, and remembers which box it’s in.</Empty></Page>;
  const nothing = !s.out.length && !s.pack.length;
  return (
    <Page slug="season" title="Season swap" back={{ to: '/ideas', label: 'Season swap' }}>
      <Head kicker={['Season swap', weather && `${weather.temp}° in ${d.settings.place!.name}`].filter(Boolean).join(' · ')} title={say[to].title} accent={say[to].accent} sub={wide ? 'Suggested by fabric, name and tags. Tag a piece “summer” or “winter” to put it right.' : undefined}>
        <div className="turnpick" role="group" aria-label="Which way the weather is going">{(['warm', 'cold'] as const).map((t) => <button key={t} type="button" aria-pressed={to === t} onClick={() => setPicked(t)}><Icon name={t === 'warm' ? 'sun' : 'snow'} />{t === 'warm' ? 'Warmer' : 'Colder'}</button>)}</div>
      </Head>
      {nothing ? <section className="seasonok"><span className="empty-ic"><Icon name="checks" /></span><div><h2>You’re ready for {to === 'cold' ? 'the cold' : 'warm days'}</h2><p>Nothing out here is for the other season, and nothing for this one is in a box.</p></div></section> : (
        <div className="seasongrid">
          <Side key={`out${to}`} icon="undo" title={say[to].out} pieces={s.out} none={all.length ? 'Nothing in your boxes is for this season.' : 'Nothing is in a box yet. What you pack away now shows up here when the season turns.'} note={(p) => p.away?.where ? `In ${p.away.where}` : 'No box noted'} action={(list, n) => <Button disabled={!n} onClick={() => void bring(list)}>{n ? `Bring out ${n}` : 'Bring out'}</Button>} />
          <Side key={`pack${to}`} icon="box" title={say[to].pack} pieces={s.pack} none="Nothing out here is for the other season." start={(p) => p.status === 'clean' && !p.favourite} note={(p) => p.status !== 'clean' ? (p.status === 'dirty' ? 'Wash it first' : 'Press it first') : p.favourite ? 'A favourite. Keep it out?' : undefined}
            after={<>{s.pack.some((p) => p.status === 'dirty') && <p className="seasontip"><Icon name="info" />Stains set and moths like worn clothes, so wash before you pack.</p>}{s.soon.length > 0 && <p className="seasontip"><Icon name="calendar" />{s.soon.length === 1 ? `${s.soon[0].name} stays out: it’s` : `${plural(s.soon.length, 'piece')} stay out: they’re`} planned or packed for a trip.</p>}</>}
            action={(list, n) => <Button disabled={!n} onClick={() => open(<BoxDialog title="Which" accent="box?" count={n} names={names} onPick={(box) => pack(list, box)} />)}>{n ? `Pack away ${n}` : 'Pack away'}</Button>} />
        </div>
      )}
      {swapDue(d, weather)?.to === to && <p className="seasonskip">Today reminds you of this. <button type="button" className="inlink" onClick={() => void skip()}>Not this time</button></p>}
      {all.length > 0 && <section className="boxes"><h2 className="sec-title">Where everything is <small>{plural(all.reduce((n, b) => n + b.pieces.length, 0), 'piece')} in {plural(all.length, 'place')}</small></h2><div className="boxgrid">{all.map((b) => <BoxCard key={b.name} box={b} names={names} onBring={(l) => void bring(l, false)} />)}</div></section>}
    </Page>
  );
}

function Side({ icon, title, pieces, none, note, start, action, after }: { icon: 'undo' | 'box'; title: string; pieces: Piece[]; none: string; note: (p: Piece) => string | undefined; start?: (p: Piece) => boolean; action: (list: Piece[], n: number) => React.ReactNode; after?: React.ReactNode }) {
  // What was changed by hand, so a piece that turns up later still starts the right way.
  const [flipped, setFlipped] = useState<string[]>([]);
  const on = (p: Piece) => (start?.(p) ?? true) !== flipped.includes(p.id), list = pieces.filter(on);
  return (
    <section className="seasonside">
      <div className="seasonhead"><span className="act-ic"><Icon name={icon} /></span><h2>{title}</h2></div>
      {pieces.length ? <ul><AnimatePresence initial={false}>{pieces.map((p) => { const extra = note(p); return (
        <motion.li key={p.id} layout="position" exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }} transition={{ duration: 0.2, ease }}>
          <button type="button" role="checkbox" aria-checked={on(p)} onClick={() => setFlipped((v) => (v.includes(p.id) ? v.filter((x) => x !== p.id) : [...v, p.id]))}><Pic piece={p} /><span><strong>{p.name}</strong><small>{extra ?? [p.category, p.fabric].filter(Boolean).join(' · ')}</small></span><i>{on(p) && <Icon name="check" />}</i></button>
        </motion.li>
      ); })}</AnimatePresence></ul> : <p className="msub">{none}</p>}
      {after}
      {pieces.length > 0 && <div className="seasonact">{action(list, list.length)}</div>}
    </section>
  );
}

function BoxCard({ box, names, onBring }: { box: Box; names: string[]; onBring: (list: Piece[]) => void }) {
  const { open, attempt, toast } = useDialogs();
  const rename = () => open(<BoxDialog title="Where is" accent="it now?" count={box.pieces.length} names={names.filter((n) => n !== box.name)} onPick={(to) => attempt(async () => { const undo = await setBox(box.pieces.map((p) => p.id), to); toast(to ? `Now in ${to}.` : 'The box is cleared.', undo); })} />);
  return (
    <article className="boxcard">
      <div className="boxhead"><Icon name={box.name === LOOSE ? 'info' : 'box'} /><h3>{box.name}</h3><button type="button" className="linkish" onClick={rename}>{box.name === LOOSE ? 'Say where' : 'Change'}</button></div>
      <ul>{box.pieces.map((p) => <li key={p.id}><Link to={`/wardrobe/${p.id}`}><Pic piece={p} /><span>{p.name}</span></Link><button type="button" aria-label={`Bring ${p.name} out`} title="Bring it out" onClick={() => onBring([p])}><Icon name="undo" /></button></li>)}</ul>
    </article>
  );
}

function BoxDialog({ title, accent, count, names, onPick }: { title: string; accent: string; count: number; names: string[]; onPick: (box: string) => Promise<unknown> }) {
  const { close } = useDialogs();
  const [name, setName] = useState('');
  const some = [...new Set([...names, ...(names.length ? [] : ['Under the bed', 'Top shelf', 'Attic'])])].slice(0, 8);
  const pick = (box: string) => { close(); void onPick(box.trim()); };
  return (
    <Modal size="sm" kicker={plural(count, 'piece')} title={title} accent={accent} sub="Write the same name on the box, and you’ll find it again." foot={<><Button tone="ghost" onClick={() => pick('')}>Leave it open</Button><Button disabled={!name.trim()} onClick={() => pick(name)}>Save</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) pick(name); }}><Field label="Name of the box" value={name} maxLength={40} autoFocus placeholder="Blue box, top shelf" onChange={(e) => setName(e.target.value)} /></form>
      <div className="boxnames"><Chips role="group" aria-label="Boxes">{some.map((n) => <Chip key={n} on={n === name} onClick={() => setName(n)}>{n}</Chip>)}</Chips></div>
    </Modal>
  );
}
