import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { daysBetween, fromDay, today } from '../data/days';
import type { Trip } from '../data/types';
import { useDialogs } from '../components/dialog';
import { TripDialog } from '../components/dialogs';
import { Page } from '../components/shell';
import { Badge, Bar, Button, Empty, Head, Icon, IconButton, LookPic, SectionTitle } from '../components/ui';
import { inDays, lookName, plural, range, weekday } from '../lib/format';
import { lookPieces, useData, useWide, type Data } from '../lib/store';
import { skyIcon, useWeather } from '../lib/weather';

export const tripEntries = (t: Trip, d: Data) => t.days.map((x) => ({ ...x, entry: d.byDay.get(x.day)?.at(-1) }));
export const packedOf = (t: Trip) => t.packing.filter((p) => p.packed).length;

export default function Trips() {
  const d = useData();
  const wide = useWide();
  const { open } = useDialogs();
  const [q, setQ] = useSearchParams();
  const now = today();
  const ahead = d.trips.filter((t) => t.end >= now), past = d.trips.filter((t) => t.end < now).toReversed();
  const [next, ...later] = ahead;
  const plan = () => open(<TripDialog />);
  useEffect(() => { if (q.has('new')) { setQ({}, { replace: true }); setTimeout(plan, 0); } }, []);
  return (
    <Page slug="trips" title="Trips">
      <Head kicker={`${ahead.length} upcoming · ${past.length} past`} title="Pack light," accent="plan well." sub={wide ? 'Looks and packing lists for wherever you’re headed, built from the clothes you already own.' : undefined}>{wide ? <Button arrow onClick={plan}>Plan a trip</Button> : <IconButton icon="plus" tone="ink" label="Plan a trip" onClick={plan} />}</Head>
      {!d.trips.length && <Empty icon="plane" title="No trips yet" action={<Button arrow onClick={plan}>Plan a trip</Button>}>Pick a place and dates. You’ll get the forecast, a look for each day and a packing list.</Empty>}
      {next && <Featured trip={next} />}
      {(later.length > 0 || past.length > 0) && <div className="bottomrow">
        {later.length > 0 && <section className="pastcard"><SectionTitle note={plural(later.length, 'trip')}>Later</SectionTitle><div className="past-list">{later.map((t) => <Row key={t.id} trip={t} />)}</div></section>}
        {past.length > 0 && <section className="pastcard"><SectionTitle note={plural(past.length, 'trip')}>Past journeys</SectionTitle><div className="past-list">{past.map((t) => <Row key={t.id} trip={t} past />)}</div></section>}
      </div>}
    </Page>
  );
}

function Featured({ trip: t }: { trip: Trip }) {
  const d = useData();
  const { open } = useDialogs();
  const weather = useWeather(t.place);
  const days = tripEntries(t, d), looks = days.filter((x) => x.entry), done = packedOf(t);
  const span = t.days.map((x) => weather?.days[x.day]).filter((w) => w !== undefined);
  const now = t.start <= today();
  return (
    <section className="featured">
      <div className="f-media"><TripArt /><div className="f-top"><Badge tone="paper">{now ? 'On now' : `Up next · ${inDays(t.start)}`}</Badge></div><div className="f-bottom"><div><span>{range(t.start, t.end)}</span><strong>{t.city}</strong></div><span className="f-chip">{plural(t.days.length, 'day')}</span></div></div>
      <div className="f-body">
        <div className="sec-head"><span className="mono">{now ? 'On now' : 'Upcoming trip'}</span>{span.length > 0 && <span className="mono">{Math.min(...span.map((w) => w.min))}–{Math.max(...span.map((w) => w.max))}°C</span>}</div>
        <h2>{t.name || t.city}</h2>
        <div className="f-stats"><div className="fstat"><b>{t.days.length}</b><span>Days</span></div><div className="fstat"><b>{looks.length}</b><span>Looks</span></div><div className="fstat"><b>{t.packing.length}</b><span>Items</span></div><div className="fpack"><div className="fpack-top"><span>Packing</span><b>{done} of {t.packing.length}</b></div><div className="fpack-bar"><Bar value={t.packing.length ? (done / t.packing.length) * 100 : 0} /></div></div></div>
        <div className="daystrip">{days.slice(0, 7).map((x) => { const w = weather?.days[x.day]; return <Link key={x.day} to={`/trips/${t.id}`} className={`dtile${x.day === today() ? ' on' : ''}`}><span className="dtile-img">{x.entry ? <LookPic pieces={lookPieces(x.entry.pieceIds, d)} label={lookName(x.entry, d.outfit, d.piece)} /> : <Icon name={w ? skyIcon(w.code) : 'plus'} />}</span><span>{weekday(x.day)} {fromDay(x.day).getDate()}</span></Link>; })}</div>
        <div className="f-actions"><Button arrow to={`/trips/${t.id}`}>Open trip</Button><Button tone="outline" onClick={() => open(<TripDialog trip={t} />)}>Edit trip</Button></div>
      </div>
    </section>
  );
}

function Row({ trip: t, past }: { trip: Trip; past?: boolean }) {
  const d = useData();
  const worn = d.entries.filter((e) => e.kind === 'worn' && e.day >= t.start && e.day <= t.end);
  const looks = tripEntries(t, d).filter((x) => x.entry);
  return <Link className="pastrow" to={`/trips/${t.id}`}><span className="mrow-ic"><Icon name="luggage" /></span><div className="pastrow-body"><strong>{t.name || t.city}</strong><span>{range(t.start, t.end)}{past && ` ${fromDay(t.end).getFullYear()}`} · {plural(daysBetween(t.start, t.end) + 1, 'day')}</span></div><div className="pastrow-stats"><b>{past ? plural(worn.reduce((a, e) => a + e.pieceIds.length, 0), 'wear') : `${looks.length} of ${t.days.length} looks`}</b><span>{plural(t.packing.length, 'item')}</span></div><Icon name="right" /></Link>;
}

/** A quiet drawn landscape, in the theme's own colours. */
export const TripArt = () => (
  <svg className="tripart" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden>
    <rect width="400" height="300" fill="#2B3A66" /><circle cx="292" cy="92" r="38" fill="#EBD27A" /><path d="M0 190q70-52 132-20t120-22 148 24v128H0z" fill="#4B5E92" /><path d="M0 226q90-44 176-14t224-18v106H0z" fill="#8A4A38" /><path d="M0 262q120-34 220-8t180-14v60H0z" fill="#171813" /><path d="M58 236v-52h30v44M104 232v-74h26v70M146 228v-46h34v44" fill="none" stroke="#F1EDE4" strokeWidth="2" opacity=".5" />
  </svg>
);
