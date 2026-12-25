import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useNavigate } from 'react-router';
import { packPieces, updatePiece } from '../data/actions';
import { saveSettings } from '../data/db';
import { today } from '../data/days';
import { useDialogs, Modal } from '../components/dialog';
import { Count, ease, Pop } from '../components/motion';
import { Page } from '../components/shell';
import { Button, Chip, Chips, Empty, Head, Icon, LookPic, MenuRow, Pic, SectionTitle } from '../components/ui';
import { capsule, type Season } from '../lib/capsule';
import { plural, range } from '../lib/format';
import { slotName, slotOf } from '../lib/mix';
import { useData, useWide } from '../lib/store';

const seasons: [Season, string][] = [['any', 'All year'], ['warm', 'Warm days'], ['cold', 'Cold days']];
/** Kept while the app is open. */
let last = { size: 10, season: 'any' as Season, keep: [] as string[], not: [] as string[] };

export default function CapsuleMaker() {
  const d = useData();
  const wide = useWide();
  const go = useNavigate();
  const { open, attempt, toast, close } = useDialogs();
  const [ask, setAsk] = useState(last);
  useEffect(() => { last = ask; }, [ask]);
  const made = useMemo(() => capsule(d, ask), [d, ask]);
  const { pieces, count, looks } = made, ids = pieces.map((p) => p.id);
  const lock = (id: string) => setAsk((a) => ({ ...a, keep: a.keep.includes(id) ? a.keep.filter((x) => x !== id) : [...a.keep, id].slice(-a.size) }));
  const swap = (id: string) => setAsk((a) => ({ ...a, keep: a.keep.filter((x) => x !== id), not: [...a.not, id] }));
  const trips = d.trips.filter((t) => t.end >= today());
  const pack = (id: string, name: string) => attempt(async () => { await packPieces(id, ids); close(); toast(`Added to ${name}.`); void go(`/trips/${id}`); });
  const choose = () => open(<Modal size="sm" kicker="Pack it" title="Which" accent="trip?"><div className="rows">{trips.map((t) => <MenuRow key={t.id} icon="luggage" label={t.name || t.city} detail={range(t.start, t.end)} onClick={() => void pack(t.id, t.name || t.city)} />)}</div></Modal>);
  const tag = () => attempt(async () => {
    const fresh = pieces.filter((p) => !p.tags.includes('capsule'));
    for (const p of fresh) await updatePiece(p.id, { tags: [...p.tags, 'capsule'] });
    toast(fresh.length ? `Tagged ${plural(fresh.length, 'piece')} #capsule.` : 'They already have the tag.', fresh.length ? async () => { for (const p of fresh) await updatePiece(p.id, { tags: p.tags }); } : undefined);
  });
  const begin = () => attempt(async () => { await saveSettings({ challenge: { kind: 'ten', start: today(), pieceIds: ids } }); toast('Ten by ten starts today.'); void go('/ideas/challenge'); });

  return (
    <Page slug="capsule" title="Capsule maker" back={{ to: '/ideas', label: 'Capsule maker' }}>
      <Head kicker="Capsule maker" title="Fewer clothes," accent="more looks." sub={wide ? 'The pieces that go together in the most ways. Lock the ones you want in, and swap the ones you don’t.' : undefined} />
      <div className="capsbar">
        <label className="strength"><span>How many</span><input type="range" min="5" max="20" value={ask.size} aria-label="How many pieces" aria-valuetext={plural(ask.size, 'piece')} onChange={(e) => { const size = Number(e.target.value); setAsk((a) => ({ ...a, size, keep: a.keep.slice(-size) })); }} /><b>{ask.size}</b></label>
        <Chips role="group" aria-label="For which weather">{seasons.map(([k, label]) => <Chip key={k} pill="season" on={ask.season === k} onClick={() => setAsk((a) => ({ ...a, season: k }))}>{label}</Chip>)}</Chips>
      </div>
      {count > 0 ? <>
        <div className="capsum"><div><b><Count value={pieces.length} /></b><span>{pieces.length === 1 ? 'piece' : 'pieces'}</span></div><i aria-hidden="true">→</i><div className="big"><b><Count value={count} /></b><span>{count === 1 ? 'look' : 'looks'}</span></div>
          <div className="capsacts">{trips.length > 0 && <Button tone="outline" onClick={choose}>Pack for a trip</Button>}{pieces.length === 10 && !d.settings.challenge && <Button onClick={() => void begin()}>Live on these for ten days</Button>}<Button tone="outline" onClick={() => void tag()}>Tag them</Button></div></div>
        {ask.not.length > 0 && <button type="button" className="linkish capsnot" onClick={() => setAsk((a) => ({ ...a, not: [] }))}>Allow the {plural(ask.not.length, 'piece')} you swapped out</button>}
        <div className="capspieces"><AnimatePresence mode="popLayout" initial={false}>{pieces.map((p) => { const held = ask.keep.includes(p.id), slot = slotOf(p); return (
          <motion.article key={p.id} layout className="cap" data-locked={held} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.12 } }} transition={{ duration: 0.26, ease }}>
            <span className="cap-pic"><Pic piece={p} /></span>
            <button type="button" className="slot-lock" aria-pressed={held} aria-label={held ? `Unlock ${p.name}` : `Lock ${p.name}`} onClick={() => lock(p.id)}><Pop on={held}><Icon name={held ? 'lock' : 'unlock'} /></Pop></button>
            <button type="button" className="slot-lock cap-not" aria-label={`Swap ${p.name} for something else`} onClick={() => swap(p.id)}><Icon name="x" /></button>
            <small>{slot ? slotName[slot] : p.category}</small><strong>{p.name}</strong>
          </motion.article>
        ); })}</AnimatePresence></div>
        <section className="capslooks"><SectionTitle note={count > looks.length ? `${looks.length} of ${count}` : undefined}>What they make</SectionTitle>
          <div className="caplooks">{looks.map((l) => <button key={l.map((p) => p.id).join()} type="button" aria-label={`Save a look: ${l.map((p) => p.name).join(', ')}`} onClick={() => go(`/outfits/new?pieces=${l.map((p) => p.id).join()}`)}><LookPic pieces={l} /><span><Icon name="plus" />Save</span></button>)}</div></section>
      </> : <Empty icon="shirt" title="These don’t make a look yet" action={<Button arrow to="/wardrobe/new">Add a piece</Button>}>A capsule needs a top and bottoms that go together, or a dress. {ask.not.length > 0 && <button type="button" className="linkish" onClick={() => setAsk((a) => ({ ...a, not: [] }))}>Allow everything again</button>}</Empty>}
    </Page>
  );
}
