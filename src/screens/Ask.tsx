import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from 'react-router';
import { logWear, planLook, removeEntry, setCare } from '../data/actions';
import { today } from '../data/days';
import { DayDialog, useWear } from '../components/dialogs';
import { useDialogs } from '../components/dialog';
import { ease } from '../components/motion';
import { Page } from '../components/shell';
import { Button, Chip, Chips, Empty, Head, Icon, LookPic, Pic } from '../components/ui';
import { useAi } from '../lib/ai';
import { dayMonth, nearDay, plural } from '../lib/format';
import { talk, type Idea, type Said, type Told, type Turn } from '../lib/readers';
import { lookPieces, useData, useWide } from '../lib/store';
import { useWeather } from '../lib/weather';

const starts = ['Dinner tonight, a bit dressed up', 'Comfortable, for a long day on my feet', 'Something I haven’t worn in ages', 'I wore jeans and a white tee today', 'What should I wash next?'];

interface Row extends Turn { id: number; /** What has been done with it. */ done?: boolean }
/** Kept while the app is open, so a look can be opened without losing the rest. */
let kept: Row[] = [];
let count = 0;

/** One box for both: asking what to wear, and telling what you wore. */
export default function Ask() {
  const d = useData();
  const wide = useWide();
  const smart = useAi();
  const { attempt } = useDialogs();
  const sky = useWeather(d.settings.place);
  const [rows, setRows] = useState(kept);
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState('');
  const box = useRef<HTMLTextAreaElement>(null), end = useRef<HTMLDivElement>(null);
  useEffect(() => { kept = rows; }, [rows]);
  useEffect(() => { if (waiting || rows.length) end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [waiting, rows.length]);
  const say = (words: string) => {
    const asked = words.trim();
    if (!asked || waiting || !smart) return;
    setText(''); setWaiting(asked);
    void attempt(async () => {
      const t = sky?.days[today()];
      const said = await talk(smart, asked, d, sky && { temp: sky.temp, low: t?.min, high: t?.max, rain: t?.rain }, rows);
      setRows((v) => [...v, { id: ++count, asked, said }]);
    }).then((ok) => { setWaiting(''); if (!ok) setText((now) => now || asked); if (wide) box.current?.focus(); });
  };
  const back = { to: '/ideas', label: 'Ask' };
  if (!d.home.length) return <Page slug="ask" title="Ask" back={back}><Empty icon="sparkles" title="Add your clothes first" action={<Button arrow to="/wardrobe/new/many">Add your clothes</Button>}>Then you can ask what to wear, and say what you wore.</Empty></Page>;
  if (!smart) return <Page slug="ask" title="Ask" back={back}><Empty icon="sparkles" title="Ask what to wear" action={<Button arrow to="/settings/ai">Choose an AI</Button>}>“Dinner tonight, it’s cold.” Or tell it what you wore, and it’s logged. This uses an AI of your choice, with your own key.</Empty></Page>;

  const bar = (
    <form className="askbar" onSubmit={(e) => { e.preventDefault(); say(text); }}>
      <textarea ref={box} rows={1} value={text} maxLength={600} placeholder={rows.length ? 'Another colour, other shoes, or something new' : 'What’s the occasion? Or: what did you wear?'} aria-label="Ask or tell" enterKeyHint="send" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); say(text); } }} />
      <Button type="submit" disabled={!text.trim() || !!waiting}>Ask</Button>
    </form>
  );
  return (
    <Page slug="ask" title="Ask" back={back} foot={bar}>
      <Head kicker={`Ask ${smart.provider.name}`} title="What’s it" accent="going to be?" sub={wide || !rows.length ? 'Ask for a look, or just say what you wore. It only knows your own clothes.' : undefined}>{rows.length > 0 && <Button size="sm" tone="outline" onClick={() => setRows([])}>Start over</Button>}</Head>
      <div className="talk" aria-live="polite">
        {!rows.length && !waiting && <Chips role="group" aria-label="Things to say">{starts.map((s) => <Chip key={s} onClick={() => say(s)}>{s}</Chip>)}</Chips>}
        {rows.map((r) => <section key={r.id} className="exchange"><p className="asked">{r.asked}</p><Answer said={r.said} done={!!r.done} onDone={() => setRows((v) => v.map((x) => (x.id === r.id ? { ...x, done: true } : x)))} onUndone={() => setRows((v) => v.map((x) => (x.id === r.id ? { ...x, done: false } : x)))} /></section>)}
        {waiting && <section className="exchange"><p className="asked">{waiting}</p><p className="thinking"><i /><i /><i /><span>Looking through your wardrobe</span></p></section>}
        <div ref={end} className="talkend" />
      </div>
      {wide && bar}
    </Page>
  );
}

function Answer({ said, done, onDone, onUndone }: { said: Said; done: boolean; onDone: () => void; onUndone: () => void }) {
  return (
    <motion.div className="answer" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease }}>
      {said.reply && <p className="reply">{said.reply}</p>}
      {said.ideas.length > 0 && <div className="ideas" data-n={said.ideas.length}>{said.ideas.map((x) => <LookIdea key={x.ids.join()} idea={x} />)}</div>}
      {(said.days.length > 0 || said.wash.length > 0) && <Note said={said} done={done} onDone={onDone} onUndone={onUndone} />}
    </motion.div>
  );
}

function LookIdea({ idea }: { idea: Idea }) {
  const d = useData();
  const { open } = useDialogs();
  const { wear } = useWear();
  const pieces = lookPieces(idea.ids, d), look = { pieceIds: pieces.map((p) => p.id) };
  if (!pieces.length) return null;
  return (
    <article className="askidea">
      <LookPic pieces={pieces} label={idea.name} />
      <h3>{idea.name}</h3>
      {idea.why && <p>{idea.why}</p>}
      <ul>{pieces.map((p) => <li key={p.id}><Link to={`/wardrobe/${p.id}`}>{p.name}</Link></li>)}</ul>
      <div className="askacts"><Button size="sm" onClick={() => void wear(look, idea.name)}>Wear today</Button><Button size="sm" tone="outline" onClick={() => open(<DayDialog look={look} name={idea.name} />)}>Plan</Button><Button size="sm" tone="ghost" to={`/outfits/new?pieces=${look.pieceIds.join()}`}>Save</Button></div>
    </article>
  );
}

/** What was told, to check before it goes in the diary. Tapping a piece leaves it out. */
function Note({ said, done, onDone, onUndone }: { said: Said; done: boolean; onDone: () => void; onUndone: () => void }) {
  const d = useData();
  const { attempt, toast } = useDialogs();
  const [days, setDays] = useState<Told[]>(said.days), [wash, setWash] = useState(said.wash), [busy, setBusy] = useState(false);
  const now = today(), full = days.filter((x) => x.ids.length);
  const flip = (i: number, id: string) => setDays((v) => v.map((x, j) => (j === i ? { ...x, ids: x.ids.includes(id) ? x.ids.filter((y) => y !== id) : [...x.ids, id] } : x)));
  const save = () => attempt(async () => {
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const x of full) ids.push(await (x.day > now ? planLook : logWear)(x.day, { pieceIds: x.ids }));
      const dry = wash.length ? await setCare(wash, 'dirty') : undefined;
      onDone();
      toast(full.length ? `${full.some((x) => x.day <= now) ? 'Logged' : 'Planned'}${wash.length ? `, and ${plural(wash.length, 'piece')} sent to the laundry` : ''}.` : `${plural(wash.length, 'piece')} sent to the laundry.`, async () => { await dry?.(); for (const id of ids) await removeEntry(id); onUndone(); });
    } finally { setBusy(false); }
  });
  const chip = (id: string, on: boolean, tap: () => void) => { const p = d.piece.get(id); return p && <button key={id} type="button" aria-pressed={on} disabled={done} onClick={tap}><Pic piece={p} /><span>{p.name}</span><Icon name={on ? 'check' : 'plus'} /></button>; };
  return (
    <div className="told" data-done={done}>
      {said.days.map((x, i) => <div key={x.day + i}><h3><Icon name={x.day > now ? 'plan' : 'calendar'} />{x.day > now ? 'Plan for' : 'Worn'} {nearDay(x.day).toLowerCase() === dayMonth(x.day).toLowerCase() ? dayMonth(x.day) : nearDay(x.day).toLowerCase()}</h3><div className="toldpics">{x.ids.map((id) => chip(id, days[i].ids.includes(id), () => flip(i, id)))}</div></div>)}
      {said.wash.length > 0 && <div><h3><Icon name="wash" />To the laundry</h3><div className="toldpics">{said.wash.map((id) => chip(id, wash.includes(id), () => setWash((v) => (v.includes(id) ? v.filter((y) => y !== id) : [...v, id]))))}</div></div>}
      <AnimatePresence initial={false} mode="wait">{done ? <motion.p key="done" className="tolddone" initial={{ opacity: 0 }} animate={{ opacity: 1 }}><Icon name="done" />Done</motion.p> : <motion.div key="save" exit={{ opacity: 0 }}><Button disabled={busy || (!full.length && !wash.length)} onClick={() => void save()}>{full.length ? (full.every((x) => x.day > now) ? 'Plan it' : 'Log it') : 'Send to laundry'}</Button></motion.div>}</AnimatePresence>
    </div>
  );
}
