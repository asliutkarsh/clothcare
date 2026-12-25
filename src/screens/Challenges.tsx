import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Link } from 'react-router';
import { forgotten, progress } from '../data/challenge';
import { saveSettings } from '../data/db';
import { today } from '../data/days';
import type { Challenge } from '../data/types';
import { useDialogs, Modal } from '../components/dialog';
import { matches, PickGrid, SearchBox, useWear } from '../components/dialogs';
import { Page } from '../components/shell';
import { Dots, gameDays, gameName, standing } from '../components/play';
import { Button, Empty, Head, Icon, LookPic, Pic, SectionTitle } from '../components/ui';
import { capsule } from '../lib/capsule';
import { agoText, dayMonth, plural } from '../lib/format';
import { mix } from '../lib/mix';
import { lookPieces, useData, useWide } from '../lib/store';

const kinds = Object.keys(gameName) as Challenge['kind'][];

export default function Challenges() {
  const d = useData();
  const wide = useWide();
  const { attempt, open, confirm, toast } = useDialogs();
  const { wear } = useWear();
  const now = today(), c = d.settings.challenge, p = useMemo(() => c && progress(c, d, now), [d]);
  const medals = d.settings.medals ?? [];
  const old = useMemo(() => forgotten(d, now), [d]);
  // What to wear for it today. The same all day, unless something in it changes.
  const idea = useMemo(() => {
    if (!c || !p || p.won || p.over || d.byDay.get(now)?.some((e) => e.kind === 'worn')) return [];
    let s = Number(now.replaceAll('-', '')) % 2147483647;
    const random = () => (s = (s * 48271) % 2147483647) / 2147483647;
    if (c.kind === 'ten') return mix({ ...d, home: d.home.filter((x) => c.pieceIds.includes(x.id)) }, { random });
    if (c.kind === 'fresh') { const used = new Set(p.marks.flatMap((m) => (d.byDay.get(m.day) ?? []).filter((e) => e.kind === 'worn').flatMap((e) => e.pieceIds))); return mix({ ...d, home: d.home.filter((x) => !used.has(x.id) || /shoe|boot|outer|coat|jacket|access/i.test(x.category)) }, { random }); }
    const next = d.home.find((x) => c.pieceIds.includes(x.id) && !p.worn.has(x.id) && x.status !== 'dirty' && !x.mend);
    return next ? mix(d, { keep: [next], random }) : [];
  }, [d]);
  const begin = (kind: Challenge['kind'], pieceIds: string[]) => attempt(async () => { await saveSettings({ challenge: { kind, start: now, pieceIds } }); toast(`${gameName[kind].title} ${gameName[kind].accent} starts today.`); });
  const start = (kind: Challenge['kind']) => {
    if (kind === 'fresh') return void begin(kind, []);
    const n = kind === 'ten' ? 10 : Math.min(5, old.length);
    open(<Choose kind={kind} n={n} first={kind === 'ten' ? capsule(d, { size: 10 }).pieces.map((x) => x.id) : old.slice(0, n).map((x) => x.piece.id)} onDone={(ids) => begin(kind, ids)} />);
  };
  const stop = async () => { if (await confirm({ title: 'Stop this challenge?', body: 'What you wore stays logged. You can start again whenever you like.', action: 'Stop it' })) await attempt(async () => { await saveSettings({ challenge: undefined }); toast('Stopped.', () => saveSettings({ challenge: c })); }); };
  const collect = () => attempt(async () => { await saveSettings({ challenge: undefined, medals: [...medals, { kind: c!.kind, on: now }] }); toast('That one’s yours.'); });

  return (
    <Page slug="challenge" title="Challenges" back={{ to: '/ideas', label: 'Challenges' }}>
      {c && p ? <>
        <Head kicker={p.won || p.over ? 'Finished' : `Until ${dayMonth(p.end)}`} title={gameName[c.kind].title} accent={`${gameName[c.kind].accent}.`} sub={wide ? gameName[c.kind].text : undefined}>{!p.won && <Button tone="ghost" onClick={() => void stop()}>{p.over ? 'Close it' : 'Stop'}</Button>}</Head>
        <section className="gboard" data-won={p.won}>
          <motion.div className="gbig" key={p.got} initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 20 }}><b>{p.got}</b><span>of {p.target}</span></motion.div>
          <div className="gside"><strong>{standing(p)}</strong><Dots p={p} />{p.won ? <Button arrow onClick={() => void collect()}>Collect it</Button> : p.over ? <p>Life happens. {c.kind === 'ten' ? 'The same ten will do fine next time.' : 'Try it again when you like.'}</p> : <p>{c.kind === 'forgotten' ? 'Log what you wear and they tick themselves off.' : 'Log what you wear each day. A day that doesn’t count isn’t the end, there are days to spare.'}</p>}</div>
        </section>
        {idea.length > 0 && <section className="gidea"><SectionTitle note="Counts for today">An idea for today</SectionTitle><div className="gidea-in"><LookPic pieces={idea} /><div><p>{idea.map((x) => x.name).join(', ')}</p><div className="mixacts"><Button onClick={() => void wear({ pieceIds: idea.map((x) => x.id) }, 'Today’s look')}>Wear this</Button><Button tone="outline" to={`/outfits/new?pieces=${idea.map((x) => x.id).join()}`}>Save look</Button></div></div></div></section>}
        {c.pieceIds.length > 0 && <section><SectionTitle note={plural(p.worn.size, 'piece') + ' worn so far'}>{c.kind === 'ten' ? 'Your ten' : 'The forgotten ones'}</SectionTitle><div className="gpieces">{lookPieces(c.pieceIds, d).map((x) => <Link key={x.id} to={`/wardrobe/${x.id}`} data-on={p.worn.has(x.id)}><span><Pic piece={x} />{p.worn.has(x.id) && <i><Icon name="check" /></i>}</span><small>{x.name}</small></Link>)}</div></section>}
      </> : <>
        <Head kicker="Challenges" title="Wear more" accent="of what you own." sub={wide ? 'Your log keeps the score. One at a time.' : undefined} />
        <div className="games">{kinds.map((k) => { const g = gameName[k], can = k === 'ten' ? d.home.length >= 10 : k === 'forgotten' ? old.length > 1 : d.home.length > 5, done = medals.filter((m) => m.kind === k).length; return (
          <article key={k} className="game"><span className="game-ic"><Icon name={g.icon} /></span><h3>{g.title} <em>{g.accent}</em></h3><p>{g.text}</p><div className="game-foot"><Button size="sm" tone={k === 'ten' ? 'solid' : 'outline'} disabled={!can} onClick={() => start(k)}>Start today</Button><small>{done ? `Done ${done === 1 ? 'once' : `${done} times`}` : can ? `${gameDays(k)} days` : k === 'forgotten' ? 'Nothing forgotten. Good.' : 'Needs more clothes'}</small></div></article>
        ); })}</div>
        {!d.home.length && <Empty icon="shirt" title="Add your clothes first" action={<Button arrow to="/wardrobe/new/many">Add your clothes</Button>} />}
      </>}
      {medals.length > 0 && <section><SectionTitle>Collected</SectionTitle><ul className="medals">{[...medals].reverse().map((m, i) => <li key={`${m.on}${i}`}><span><Icon name={gameName[m.kind].icon} /></span><strong>{gameName[m.kind].title} {gameName[m.kind].accent}</strong><small>{agoText(m.on)}</small></li>)}</ul></section>}
    </Page>
  );
}

function Choose({ kind, n, first, onDone }: { kind: Challenge['kind']; n: number; first: string[]; onDone: (ids: string[]) => Promise<unknown> }) {
  const d = useData();
  const { close } = useDialogs();
  const [ids, setIds] = useState(first);
  const [query, setQuery] = useState('');
  const pool = kind === 'ten' ? d.home : forgotten(d, today()).map((x) => x.piece);
  const list = pool.filter((p) => matches(p, query)).sort((a, b) => +first.includes(b.id) - +first.includes(a.id));
  return (
    <Modal size="lg" kicker={`${gameName[kind].title} ${gameName[kind].accent}`} title="Which" accent={kind === 'ten' ? 'ten?' : 'ones?'} sub={kind === 'ten' ? 'These go together in the most ways. Change any you like.' : 'The longest unworn come first.'}
      foot={<><span className="mfoot-note">{ids.length} of {n}</span><Button arrow disabled={ids.length !== n} onClick={() => { close(); void onDone(ids); }}>Start today</Button></>}>
      {pool.length > 12 && <SearchBox value={query} onChange={setQuery} label="Search by name or tag" />}
      <PickGrid pieces={list} picked={ids} onToggle={(id) => setIds((v) => (v.includes(id) ? v.filter((x) => x !== id) : v.length < n ? [...v, id] : v))} />
    </Modal>
  );
}
