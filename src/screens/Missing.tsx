import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { addWish } from '../data/actions';
import type { Piece } from '../data/types';
import { useDialogs } from '../components/dialog';
import { Count } from '../components/motion';
import { Page } from '../components/shell';
import { Button, Empty, Head, Icon, LookPic, Pic, SectionTitle } from '../components/ui';
import { plural } from '../lib/format';
import { missing, type Gap } from '../lib/missing';
import { useData, useWide } from '../lib/store';

/** Kept while the app is open. */
let turnedDown: string[] = [];

/** The one thing that would make the most looks with what they own, or word that nothing is missing. */
export default function MissingPiece() {
  const d = useData();
  const wide = useWide();
  const { attempt, toast } = useDialogs();
  const [not, setNot] = useState(turnedDown);
  const m = useMemo(() => missing(d, not), [d, not]);
  const turn = (list: string[]) => { turnedDown = list; setNot(list); };
  const wanted = (p: Piece) => d.wishes.find((w) => w.name.toLowerCase() === p.name.toLowerCase());
  const want = (p: Piece) => attempt(async () => { await addWish({ name: p.name, category: p.category, colour: p.colour }); toast(`${p.name} is on your wishlist.`); });
  const [first, ...others] = m.gaps;
  const acts = (g: Gap) => <div className="miss-acts">{wanted(g.piece) ? <Button tone="outline" to={`/wishlist/${wanted(g.piece)!.id}`}>On your wishlist</Button> : <Button tone={m.enough ? 'outline' : 'solid'} onClick={() => void want(g.piece)}>Add to wishlist</Button>}<Button tone="ghost" onClick={() => turn([...not, g.piece.name])}>Not for me</Button></div>;
  if (m.now < 1 && !first) return (
    <Page slug="missing" title="The missing piece" back={{ to: '/ideas', label: 'The missing piece' }}>
      <Head kicker="The missing piece" title="One thing," accent="many looks." />
      <Empty icon="shirt" title="Add a few clothes first" action={<Button arrow to="/wardrobe/new/many">Add your clothes</Button>}>With a top and bottoms in here, this finds what would go with the most of them.</Empty>
    </Page>
  );
  return (
    <Page slug="missing" title="The missing piece" back={{ to: '/ideas', label: 'The missing piece' }}>
      <Head kicker={`Your clothes make ${plural(m.now, 'look')}`} title={m.enough ? 'Nothing is' : 'One thing,'} accent={m.enough ? 'missing.' : 'many looks.'} sub={m.enough ? 'That’s a different look for every day of the year. If you still buy one thing, make it count.' : wide ? 'What would go with the most of what you already own. It’s a kind of piece, not a product.' : undefined} />
      {first && <section className="miss">
        <div className="miss-pic"><Pic piece={first.piece} /></div>
        <div className="miss-body">
          <span className="kicker">{m.enough ? 'If you buy anything' : 'The missing piece'}</span>
          <h2>{first.piece.name}.</h2>
          <p className="miss-n"><b><Count value={first.more} /></b><span>more {first.more === 1 ? 'look' : 'looks'} from the clothes you have</span></p>
          {acts(first)}
        </div>
        {first.looks.length > 0 && <div className="miss-looks" aria-label="Some of them">{first.looks.map((l) => <LookPic key={l.map((p) => p.id).join()} pieces={l} label={l.map((p) => p.name).join(', ')} />)}</div>}
      </section>}
      {not.length > 0 && <button type="button" className="linkish missback" onClick={() => turn([])}>Bring back the {plural(not.length, 'idea')} you turned down</button>}
      {others.length > 0 && <section><SectionTitle>Or one of these</SectionTitle><div className="missmore">{others.map((g) => <article key={g.piece.id}><span className="missmore-pic"><Pic piece={g.piece} /></span><div><strong>{g.piece.name}</strong><p>{plural(g.more, 'more look')}</p>{acts(g)}</div></article>)}</div></section>}
      {m.alone.length > 0 && <section><SectionTitle note="Before you buy anything">Hard to match</SectionTitle><div className="alone">{m.alone.map((x) => (
        <article key={x.piece.id}><Link className="alone-pic" to={`/wardrobe/${x.piece.id}`} aria-label={x.piece.name}><Pic piece={x.piece} /></Link>
          <div><strong>{x.piece.name}</strong><p>{x.looks ? `Only ${plural(x.looks, 'look')} so far.` : 'Goes with nothing here yet.'}{x.help && ` ${x.help.name} would make it ${x.then}.`}</p>{x.looks > 0 && <Link className="more" to={`/shuffle?with=${x.piece.id}`}>Build a look round it <Icon name="arrow" /></Link>}</div></article>
      ))}</div></section>}
      <p className="wnote">Looks are tops with bottoms, or a dress, with shoes and with or without a layer. One strong colour each, and nothing for snow with something for the beach.</p>
    </Page>
  );
}
