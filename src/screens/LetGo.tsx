import { bringBack } from '../data/actions';
import { addDays, today } from '../data/days';
import { health } from '../data/stats';
import type { Piece } from '../data/types';
import { DayDialog } from '../components/dialogs';
import { useDialogs } from '../components/dialog';
import { goneWord, LetGoDialog } from '../components/extras';
import { Row, Rows } from '../components/motion';
import { ListingDialog } from '../components/play';
import { Page } from '../components/shell';
import { Button, Empty, Head, IconButton, Pic, SectionTitle } from '../components/ui';
import { agoText, dayMonthYear, money, plural } from '../lib/format';
import { useData, useWide } from '../lib/store';
import { Link } from 'react-router';

export default function LetGo() {
  const d = useData();
  const wide = useWide();
  const { open, attempt, toast } = useDialogs();
  const cur = d.settings.currency;
  const idle = health(d.pieces, d.wears, today()).unworn.sort((a, b) => (d.wears.get(a.id)?.last ?? '').localeCompare(d.wears.get(b.id)?.last ?? '') || a.createdAt - b.createdAt);
  const gone = [...d.piece.values()].filter((p) => p.gone).sort((a, b) => b.gone!.on.localeCompare(a.gone!.on) || b.updatedAt - a.updatedAt);
  const back = gone.reduce((a, p) => a + (p.gone!.got ?? 0), 0);
  const year = gone.filter((p) => p.gone!.on >= addDays(today(), -365)).length;
  const returns = (p: Piece) => attempt(async () => { await bringBack(p.id); toast(`${p.name} is back in your wardrobe.`); });
  return (
    <Page slug="letgo" title="Let it go" back={{ to: '/wardrobe', label: 'Let it go' }}>
      <Head kicker={idle.length ? `${plural(idle.length, 'piece')} not worn in 12 months` : 'Nothing left hanging'} title="Keep it," accent="or let it go?" sub="Plan a day for the ones you miss. Pass on the rest, and what each one cost you per wear is kept here." />
      {idle.length ? <div className="idle">{idle.map((p) => { const w = d.wears.get(p.id); return (
        <article key={p.id} className="idlecard">
          <Link className="idle-pic" to={`/wardrobe/${p.id}`} aria-label={p.name}><Pic piece={p} /></Link>
          <div className="idle-txt"><strong>{p.name}</strong><small>{w?.last ? `Last worn ${agoText(w.last)}` : 'No wear logged'}{p.price !== undefined && ` · ${money(p.price, cur)}`}</small></div>
          <div className="idle-acts"><Button size="sm" tone="outline" onClick={() => open(<DayDialog look={{ pieceIds: [p.id] }} name={p.name} />)}>Plan it</Button><Button size="sm" tone="outline" onClick={() => open(<ListingDialog piece={p} />)}>Sell it</Button><Button size="sm" tone="ink" onClick={() => open(<LetGoDialog piece={p} />)}>Let it go</Button></div>
        </article>
      ); })}</div> : <Empty icon="give" title="Everything earns its place" action={<Button tone="outline" to="/wardrobe">Open wardrobe</Button>}>Pieces you haven’t worn for 12 months show up here. You can let any other piece go from its own page.</Empty>}
      {gone.length > 0 && <section className="gonelist">
        <SectionTitle note={[year ? `${year} this year` : '', back ? `${money(back, cur)} back` : ''].filter(Boolean).join(' · ') || undefined}>Moved on</SectionTitle>
        <div className="rows"><Rows>{gone.map((p) => { const n = d.wears.get(p.id)?.count ?? 0, paid = p.price === undefined ? undefined : p.price - (p.gone!.got ?? 0); return (
          <Row key={p.id}><div className="gonerow">
            <Link className="gone-pic" to={`/wardrobe/${p.id}`} aria-label={p.name}><Pic piece={p} /></Link>
            <div className="gone-txt"><strong>{p.name}</strong><small>{goneWord[p.gone!.how]} {dayMonthYear(p.gone!.on)}{p.gone!.got ? ` for ${money(p.gone!.got, cur)}` : ''}</small></div>
            <div className="gone-num"><b>{n && paid !== undefined ? money(Math.max(0, paid) / n, cur) : plural(n, 'wear')}</b><small>{n && paid !== undefined ? `a wear, over ${n}` : 'in all'}</small></div>
            {wide ? <Button size="sm" tone="ghost" onClick={() => void returns(p)}>Bring back</Button> : <IconButton icon="undo" size="sm" tone="ghost" label={`Bring back ${p.name}`} onClick={() => void returns(p)} />}
          </div></Row>
        ); })}</Rows></div>
      </section>}
    </Page>
  );
}
