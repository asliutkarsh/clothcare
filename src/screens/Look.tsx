import { Link, useParams } from 'react-router';
import { deleteOutfit, saveOutfit, setCare } from '../data/actions';
import { lookCost } from '../data/stats';
import { DayDialog, useWear } from '../components/dialogs';
import { ShareDialog } from '../components/extras';
import { useDialogs } from '../components/dialog';
import { Page } from '../components/shell';
import { Badge, Bar, Button, Empty, Icon, IconButton, LookPic, LookPieceRow, Metric, Money, MoreLink, outfitBadge, Tags, useBack } from '../components/ui';
import { awayText, dayMonth, dayMonthYear, money, plural } from '../lib/format';
import { lookPoster } from '../lib/poster';
import { lookPieces, nextPlan, useData, useWide } from '../lib/store';

export default function Look() {
  const { id = '' } = useParams();
  const d = useData();
  const wide = useWide();
  const back = useBack('/outfits');
  const { open, attempt, confirm, toast } = useDialogs();
  const { wear, back: home } = useWear();
  const o = d.outfit.get(id);
  if (!o) return <Page slug="look" title="Outfit" back={{ to: '/outfits', label: 'Outfits' }}><Empty icon="sparkles" title="This look isn’t here" action={<Button to="/outfits">Open outfits</Button>}>It may have been deleted.</Empty></Page>;
  const cur = d.settings.currency;
  const pieces = lookPieces(o.pieceIds, d);
  const w = d.looks.get(id);
  const cost = lookCost(pieces, d.wears);
  const priced = pieces.filter((p) => p.price !== undefined);
  const total = priced.reduce((a, p) => a + p.price!, 0);
  const badge = outfitBadge(o, d);
  const plan = nextPlan(id, d);
  const waiting = pieces.filter((p) => !p.away && p.status !== 'clean'), absent = pieces.filter((p) => p.away);
  const worn = d.entries.filter((e) => e.kind === 'worn' && e.outfitId === id).toReversed();
  const wearIt = () => void wear({ outfitId: id }, o.name);
  const planIt = () => open(<DayDialog look={{ outfitId: id }} name={o.name} />);
  const share = () => open(<ShareDialog title={o.name} file={o.name} make={() => lookPoster(o.name, [o.occasion, w && `Worn ${w.count}×`].filter(Boolean).join(' · '), pieces)} />);
  const remove = async () => { if (await confirm({ title: `Delete ${o.name}?`, body: 'Its plans go too. The pieces and the days you wore it stay.', action: 'Delete', danger: true }) && await attempt(() => deleteOutfit(id))) { back(); toast(`${o.name} deleted.`); } };
  const heart = <IconButton icon="heart" tone={wide ? 'outline' : 'ghost'} filled={o.favourite} label={o.favourite ? 'Remove from favourites' : 'Add to favourites'} onClick={() => void attempt(() => saveOutfit({ ...o, favourite: !o.favourite }))} />;
  return (
    <Page slug="look" title={o.name} back={{ to: '/outfits', label: 'Outfits' }} actions={<>{heart}<IconButton icon="edit" tone="ghost" label="Edit look" to={`/outfits/${id}/edit`} /></>}
      foot={<><Button size="lg" tone="outline" onClick={planIt}>Plan a day</Button><Button size="lg" disabled={!pieces.length} onClick={wearIt}>Wear today</Button></>}>
      {wide && <div className="odet-top"><button type="button" className="backlink" onClick={back}><Icon name="back" />Back to outfits</button><div className="odet-nav">{heart}<Button tone="outline" onClick={planIt}>Plan for a day</Button><Button tone="outline" to={`/outfits/${id}/edit`}>Edit look</Button><Button disabled={!pieces.length} onClick={wearIt}>Wear today</Button></div></div>}
      <div className="odet-body">
        <div className="look-img" style={{ viewTransitionName: 'hero' }}><LookPic pieces={pieces} label={o.name} /><div className="look-top">{badge.label ? <Badge tone="paper">{plan ? `Planned · ${badge.label}` : badge.label}</Badge> : <span />}{pieces.length > 0 && <IconButton icon="share" label="Share as a picture" onClick={share} />}</div></div>
        <div className="info">
          {wide && <div className="eyebrow-row"><span className="kicker">Saved outfit{o.occasion && ` · ${o.occasion}`}</span></div>}
          <h1>{o.name}.</h1>
          {!wide && o.occasion && <p className="tagline">{o.occasion}</p>}
          <div className="metrics"><Metric value={w?.count ?? 0} label="Times worn" /><Metric value={<Money value={cost} currency={cur} />} label="Cost per wear" />{wide && <Metric value={pieces.length} label="Pieces" />}<Metric value={w?.last ? dayMonth(w.last) : '—'} label="Last worn" /></div>
          {absent.map((p) => <div key={p.id} className="care" data-status="away"><span className="care-ic"><Icon name="luggage" /></span><div className="care-body"><strong>{p.name} isn’t here</strong><span>{awayText(p.away!)}</span></div><button type="button" className="care-link" onClick={() => void home(p)}>It’s back <Icon name="check" /></button></div>)}
          {waiting.length > 0 && <div className="care" data-status={waiting[0].status}><span className="care-ic"><Icon name={waiting[0].status === 'press' ? 'iron' : 'wash'} /></span><div className="care-body"><strong>{waiting.length > 1 ? `${plural(waiting.length, 'piece')} not ready yet` : `${waiting[0].name} ${waiting[0].status === 'press' ? 'needs pressing' : 'needs a wash'}`}</strong><span>{waiting.length > 1 ? waiting.map((p) => p.name).join(', ') : 'Sort it before you head out.'}</span></div><button type="button" className="care-link" onClick={() => void attempt(async () => { await setCare(waiting.map((p) => p.id), 'clean'); toast('Marked clean.', () => Promise.all(waiting.map((p) => setCare([p.id], p.status)))); })}>Mark clean <Icon name="check" /></button></div>}
          <Tags tags={o.tags} />
          <div className="pieces-head"><h2 className="pieces-title">The pieces<small>{plural(pieces.length, 'item')}{total > 0 && ` · ${money(total, cur)}${priced.length < pieces.length ? ' so far' : ' total'}`}</small></h2>{wide && <MoreLink to="/wardrobe">Open wardrobe</MoreLink>}</div>
          <div className="piece-list">{pieces.map((p, i) => <LookPieceRow key={p.id} piece={p} index={i + 1} />)}{!pieces.length && <p>The pieces in this look have been deleted.</p>}</div>
          <div className="botrow">
            <div className="mini"><span className="mini-label">Wear log <b>{plural(worn.length, 'wear')}</b></span>{worn.length ? <div className="wear-dates">{worn.slice(0, 8).map((e) => <Link key={e.id} to={`/calendar?day=${e.day}`} title={dayMonthYear(e.day)}>{dayMonth(e.day)}</Link>)}{worn.length > 8 && <span>+{worn.length - 8}</span>}</div> : <p className="wear-note">Not worn yet.</p>}</div>
            {total > 0 && <div className="mini"><span className="mini-label">Cost per wear</span><div className="cpw-val">{money(cost, cur)} <small>/ wear</small></div><p className="cpw-note">Down from {money(total, cur)} for the pieces with a price.</p><div className="cpw-bar"><Bar value={(1 - (cost ?? 0) / total) * 100} /></div></div>}
          </div>
          <button type="button" className="danger-link" onClick={() => void remove()}>Delete this look</button>
        </div>
      </div>
    </Page>
  );
}
