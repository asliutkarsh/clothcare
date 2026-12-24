import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { deletePiece, setCare, updatePiece } from '../data/actions';
import { daysBetween, today } from '../data/days';
import { costPerWear } from '../data/stats';
import { DayDialog, useWear } from '../components/dialogs';
import { useDialogs } from '../components/dialog';
import { Page } from '../components/shell';
import { Badge, Bar, Button, Empty, Icon, IconButton, LookPic, Metric, OutfitRow, Pic, Tags, useBack } from '../components/ui';
import { agoText, careLabel, dayMonth, dayMonthYear, money, nearDay, plural } from '../lib/format';
import { lookPieces, useData, useWide } from '../lib/store';

export default function PieceScreen() {
  const { id = '' } = useParams();
  const d = useData();
  const wide = useWide();
  const go = useNavigate();
  const back = useBack('/wardrobe');
  const { open, confirm, attempt, toast } = useDialogs();
  const { wear, wash } = useWear();
  const [shot, setShot] = useState(0);
  const p = d.piece.get(id);
  if (!p) return <Page slug="item" title="Piece" back={{ to: '/wardrobe', label: 'Wardrobe' }}><Empty icon="shirt" title="This piece isn’t here" action={<Button to="/wardrobe">Open wardrobe</Button>}>It may have been deleted.</Empty></Page>;

  const cur = d.settings.currency;
  const w = d.wears.get(id);
  const cost = costPerWear(p.price, w?.count ?? 0);
  const looks = d.outfits.filter((o) => !o.draft && o.pieceIds.includes(id));
  const worn = d.entries.filter((e) => e.kind === 'worn' && e.pieceIds.includes(id));
  const months = Array.from({ length: 12 }, (_, i) => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - 11 + i); const key = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; return { key, letter: x.toLocaleDateString('en', { month: 'narrow' }), name: x.toLocaleDateString('en-GB', { month: 'long' }), n: worn.filter((e) => e.day.startsWith(key)).length }; });
  const peak = Math.max(1, ...months.map((m) => m.n));
  const planned = d.entries.find((e) => e.kind === 'planned' && e.day >= today() && e.pieceIds.includes(id));
  const facts: [string, string | undefined][] = [['Category', p.category], ['Size', p.size], ['Colour', p.colour], ['Fabric', p.fabric], ['Bought', p.boughtOn && dayMonthYear(p.boughtOn)], ['Price', p.price === undefined ? undefined : money(p.price, cur)], ['Care', p.careNotes], ['After washing', p.needsPress ? 'Needs pressing' : undefined]];
  const known = facts.filter(([, v]) => v);
  const fav = () => attempt(() => updatePiece(id, { favourite: !p.favourite }));
  const remove = async () => { if (await confirm({ title: `Delete ${p.name}?`, body: 'It leaves your wardrobe, looks and plans. Days you already logged stay on the calendar.', action: 'Delete', danger: true }) && await attempt(() => deletePiece(id))) { back(); toast(`${p.name} deleted.`); } };
  const wearIt = () => void wear({ pieceIds: [id] }, p.name);
  const careText = p.status === 'clean' ? 'Clean and ready to wear' : p.status === 'press' ? 'Needs pressing' : 'Waiting for a wash';
  const heart = <IconButton icon="heart" filled={p.favourite} label={p.favourite ? 'Remove from favourites' : 'Add to favourites'} onClick={() => void fav()} />;

  return (
    <Page slug="item" title={p.name} back={{ to: '/wardrobe', label: 'Wardrobe' }} actions={<><IconButton icon="edit" tone="ghost" label="Edit" to={`/wardrobe/${id}/edit`} /></>}
      foot={<><Button size="lg" tone="outline" onClick={() => void go(`/outfits/new?pieces=${id}`)}>Style it</Button><Button size="lg" onClick={wearIt}>Wear today</Button></>}>
      <div className="detail">
        <div className="media">
          <div className="heroimg"><Pic piece={p} photoId={p.photoIds[shot]} alt={p.name} /><div className="img-top"><Badge tone={p.status === 'clean' ? 'clean' : p.status} dot>{careLabel[p.status]}</Badge>{heart}</div></div>
          {p.photoIds.length > 1 && <div className="thumbs">{p.photoIds.map((ph, i) => <button key={ph} type="button" className={`thumb${i === shot ? ' on' : ''}`} aria-label={`Photo ${i + 1}`} aria-pressed={i === shot} onClick={() => setShot(i)}><Pic piece={p} photoId={ph} /></button>)}</div>}
        </div>
        <div className="info">
          {wide && <div className="topline"><button type="button" className="backlink" onClick={back}><Icon name="back" />Back to wardrobe</button><span className="itemno">{p.category}</span></div>}
          <h1>{p.name}.</h1>
          {planned && <p className="tagline">Planned for {planned.day === today() ? 'today' : nearDay(planned.day)}.</p>}
          <div className="metrics">
            <Metric value={w?.count ?? 0} label="Times worn" /><Metric value={money(cost, cur)} label="Cost per wear" /><Metric value={w?.last ? dayMonth(w.last) : '—'} label={w?.last && wide ? `Last worn · ${agoText(w.last)}` : 'Last worn'} />{wide && <Metric value={looks.length} label={looks.length === 1 ? 'Look' : 'Looks'} />}
          </div>
          <div className="care" data-status={p.status}><span className="care-ic"><Icon name={p.status === 'press' ? 'iron' : 'wash'} /></span><div className="care-body"><strong>{careText}</strong>{p.careNotes && <span>{p.careNotes}</span>}</div>
            {p.status === 'clean' ? <button type="button" className="care-link" onClick={() => void wash([id])}>Send to laundry <Icon name="arrow" /></button> : <button type="button" className="care-link" onClick={() => void attempt(async () => { const was = p.status; await setCare([id], 'clean'); toast(`${p.name} is clean.`, () => setCare([id], was)); })}>Mark clean <Icon name="check" /></button>}
          </div>
          {wide && <div className="actions"><Button onClick={wearIt}>Wear today</Button><Button tone="outline" to={`/wardrobe/${id}/edit`}>Edit piece</Button><IconButton icon="plus" tone="ink" label="Start a look with this" to={`/outfits/new?pieces=${id}`} /><IconButton icon="calendar" label="Plan for a day" onClick={() => open(<DayDialog look={{ pieceIds: [id] }} name={p.name} />)} /></div>}
          <Tags tags={p.tags} />
          {known.length > 0 ? <div className="facts">{known.map(([k, v]) => <div className="fact" key={k}><span>{k}</span><b>{v}</b></div>)}</div> : <Link className="addfacts" to={`/wardrobe/${id}/edit`}>Add size, price and care notes <Icon name="arrow" /></Link>}
          {looks.length > 0 && <div className="styling"><div className="styling-head"><span className="mini-label">Styled in <b>{plural(looks.length, 'look')}</b></span></div>
            {wide ? <div className="looks">{looks.slice(0, 6).map((o) => <Link key={o.id} className="look" to={`/outfits/${o.id}`}><LookPic pieces={lookPieces(o.pieceIds, d)} />{o.name}</Link>)}</div> : <div className="rows">{looks.slice(0, 6).map((o) => <OutfitRow key={o.id} outfit={o} />)}</div>}
          </div>}
          <div className="history">
            <div className="mini"><span className="mini-label">Wear history · <b>last 12 months</b></span><div className="chart" role="img" aria-label={`Wears by month: ${months.map((m) => `${m.name} ${m.n}`).join(', ')}`}>{months.map((m, i) => <i key={m.key} title={`${m.name}: ${plural(m.n, 'wear')}`} className={i === 11 ? 'now' : m.n === peak && m.n ? 'hot' : ''} style={{ height: `${Math.max(4, (m.n / peak) * 100)}%` }} />)}</div><div className="chart-x" aria-hidden>{months.map((m) => <span key={m.key}>{m.letter}</span>)}</div></div>
            <div className="mini"><span className="mini-label">Cost per wear</span><div className="cpw-val">{money(cost, cur)} <small>/ wear</small></div><p className="cpw-note">{p.price === undefined ? 'Add a price to see what each wear costs.' : (w?.count ?? 0) < 2 ? 'Every wear brings this down.' : `Down from ${money(p.price, cur)}. One more wear makes it ${money(p.price / (w!.count + 1), cur)}.`}</p>{p.price !== undefined && <div className="cpw-bar"><Bar value={(1 - 1 / Math.max(1, w?.count ?? 0)) * 100} /></div>}</div>
          </div>
          {worn.length > 0 && <details className="log"><summary>Every wear ({worn.length})</summary><ul>{worn.toReversed().map((e) => <li key={e.id}><Link to={`/calendar?day=${e.day}`}>{dayMonthYear(e.day)}<span>{daysBetween(e.day, today()) < 31 ? agoText(e.day) : ''}</span></Link></li>)}</ul></details>}
          {!wide && <Button tone="outline" onClick={() => open(<DayDialog look={{ pieceIds: [id] }} name={p.name} />)}>Plan for a day</Button>}
          <button type="button" className="danger-link" onClick={() => void remove()}>Delete this piece</button>
        </div>
      </div>
    </Page>
  );
}
