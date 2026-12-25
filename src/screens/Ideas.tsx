import { useMemo } from 'react';
import { Link } from 'react-router';
import { addDays, today } from '../data/days';
import { progress } from '../data/challenge';
import { DareCard, Dots, gameName, OnThisDay, standing } from '../components/play';
import { Page } from '../components/shell';
import { Button, Empty, Head, Icon, Pic } from '../components/ui';
import { capsule } from '../lib/capsule';
import { useAi } from '../lib/ai';
import { colours } from '../lib/colours';
import { missing } from '../lib/missing';
import { yearIn } from '../lib/year';
import { bands } from './Year';
import { boxes, swap, swapText, turning } from '../lib/season';
import { useWeather } from '../lib/weather';
import { plural } from '../lib/format';
import { useData, useWide } from '../lib/store';

const dusk = ['Navy', 'Purple', 'Pink', 'Orange', 'Yellow'];

/** New ways to use what's already hanging there. */
export default function Ideas() {
  const d = useData();
  const wide = useWide();
  const ten = useMemo(() => capsule(d, { size: 10 }), [d]);
  const lack = useMemo(() => missing(d), [d]), gap = lack.enough ? undefined : lack.gaps[0];
  const lately = useMemo(() => yearIn(d, addDays(today(), -69), today()).days, [d]);
  const smart = useAi(), sky = useWeather(d.settings.place), to = turning(today(), d.settings.place, sky);
  const turn = useMemo(() => { const s = swap(d, to); return { ...s, stored: boxes(d).length }; }, [d, to]);
  const c = d.settings.challenge, p = useMemo(() => c && progress(c, d, today()), [d]);
  return (
    <Page slug="ideas" title="Ideas" back={wide ? undefined : { to: '/more', label: 'Ideas' }}>
      <Head kicker="Nothing to buy" title="New ideas," accent="same clothes." sub={wide ? 'Different ways into the wardrobe you already have.' : undefined} />
      {d.home.length < 4 ? <Empty icon="wand" title="Add a few clothes first" action={<Button arrow to="/wardrobe/new/many">Add your clothes</Button>}>With a top, bottoms and shoes in here, these start to work.</Empty> : <>
        <DareCard big />
        <div className="ideagrid">
          <Link className="idea" to="/ideas/ask"><span className="idea-art talks" aria-hidden="true"><b>Dinner tonight?</b><i>Your black slip dress.</i></span><strong>Ask <em>for a look</em></strong><p>{smart ? 'Say where you’re going, or tell it what you wore.' : 'Say where you’re going. It uses an AI of your choice.'}</p><Icon name="arrow" /></Link>
          <Link className="idea" to="/ideas/season"><span className="idea-art turns" data-to={to} aria-hidden="true"><Icon name="sun" /><Icon name="box" /><Icon name="snow" /></span><strong>Season <em>swap</em></strong><p>{turn.out.length + turn.pack.length ? `${swapText(turn)}.` : turn.stored ? 'What’s in which box, for when the weather turns.' : 'What to pack away, and which box it’s in.'}</p><Icon name="arrow" /></Link>
          <Link className="idea" to="/ideas/picture"><span className="idea-art dusk" aria-hidden="true">{dusk.map((n) => <i key={n} style={{ background: colours[n] }} />)}</span><strong>Look from a <em>picture</em></strong><p>A sunset, a film still, someone’s outfit. Get dressed in its colours.</p><Icon name="arrow" /></Link>
          <Link className="idea" to="/ideas/capsule"><span className="idea-art caps" aria-hidden="true">{ten.pieces.slice(0, 10).map((x) => <Pic key={x.id} piece={x} />)}</span><strong>Capsule <em>maker</em></strong><p>{ten.count > 1 ? `Ten of your pieces make ${ten.count} looks. See which ones.` : 'The fewest pieces that make the most looks.'}</p><Icon name="arrow" /></Link>
          <Link className="idea" to="/ideas/challenge"><span className="idea-art game">{p ? <Dots p={p} /> : <b aria-hidden="true">10<i>×</i>10</b>}</span><strong>{c ? <>{gameName[c.kind].title} <em>{gameName[c.kind].accent}</em></> : <>Take a <em>challenge</em></>}</strong><p>{p ? standing(p) : 'Ten pieces for ten days, a week without repeats, or five you forgot.'}</p><Icon name="arrow" /></Link>
          <Link className="idea" to="/ideas/missing"><span className="idea-art lacks" aria-hidden="true">{(gap?.looks[0] ?? ten.pieces).filter((x) => x.id !== gap?.piece.id).slice(0, 2).map((x) => <Pic key={x.id} piece={x} />)}<span>{lack.enough ? <Icon name="check" /> : '?'}</span></span><strong>The missing <em>piece</em></strong><p>{gap ? `One thing would add ${plural(gap.more, 'look')} to what you have.` : lack.enough ? 'You have all you need. See for yourself.' : 'What would go with the most of your clothes.'}</p><Icon name="arrow" /></Link>
          <Link className="idea" to="/ideas/year"><span className="idea-art hues" aria-hidden="true">{lately.map((x) => <i key={x.day} style={x.colours.length ? { background: bands(x.colours) } : undefined} />)}</span><strong>A year in <em>colour</em></strong><p>Every day in the colours you wore, to keep or to share.</p><Icon name="arrow" /></Link>
          <Link className="idea" to="/shuffle"><span className="idea-art spin" aria-hidden="true"><Icon name="shuffle" /></span><strong>Shuffle <em>a look</em></strong><p>Lock what you like, and spin the rest.</p><Icon name="arrow" /></Link>
        </div>
        <OnThisDay />
      </>}
    </Page>
  );
}
