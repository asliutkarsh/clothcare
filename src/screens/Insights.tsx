import { useSearchParams } from 'react-router';
import { saveSettings } from '../data/db';
import { addDays, daysBetween, toDay, today } from '../data/days';
import { costPerWear, health } from '../data/stats';
import type { Entry, Piece } from '../data/types';
import { Modal, useDialogs } from '../components/dialog';
import { Count, Rise, Rising } from '../components/motion';
import { Page } from '../components/shell';
import { Bar, Button, Chip, Chips, Empty, Head, IconButton, Money, MoreLink, Pic, Toggle } from '../components/ui';
import { Link } from 'react-router';
import { leanText, taste } from '../lib/feel';
import { dayMonth, money, plural, range } from '../lib/format';
import { useData, useWide, type Data } from '../lib/store';

const cards: [string, string, string][] = [['weeks', 'Wears per week', 'The last 12 weeks'], ['mix', 'What you own', 'Pieces by category'], ['most', 'Most worn', 'Your top five for the period'], ['cost', 'Still earning their keep', 'Highest cost per wear'], ['feel', 'What feels right', 'From how your looks felt'], ['care', 'Care and use', 'Wardrobe in use, loads and water']];
const periods: [string, string, number][] = [['30', '30 days', 30], ['365', '12 months', 365], ['all', 'All time', 0]];

/** Total spent on priced pieces, spread over every wear they've had. */
const average = (d: Data) => {
  const priced = d.pieces.filter((p) => p.price !== undefined);
  const wears = priced.reduce((a, p) => a + (d.wears.get(p.id)?.count ?? 0), 0);
  return priced.length && wears ? priced.reduce((a, p) => a + p.price!, 0) / wears : undefined;
};
const wearsIn = (es: Entry[]) => es.reduce((a, e) => a + e.pieceIds.length, 0);

export default function Insights() {
  const d = useData();
  const wide = useWide();
  const { open } = useDialogs();
  const [q, setQ] = useSearchParams();
  const now = today(), cur = d.settings.currency;
  const [key, name, days] = periods.find(([k]) => k === q.get('period')) ?? periods[0];
  const worn = d.entries.filter((e) => e.kind === 'worn');
  const start = days ? addDays(now, 1 - days) : '';
  const inside = worn.filter((e) => e.day >= start && e.day <= now);
  const before = days ? worn.filter((e) => e.day >= addDays(start, -days) && e.day < start) : [];
  const count = new Map<string, number>();
  for (const e of inside) for (const id of e.pieceIds) count.set(id, (count.get(id) ?? 0) + 1);
  const top = [...count].map(([id, n]) => ({ p: d.piece.get(id), n })).filter((x): x is { p: Piece; n: number } => !!x.p).sort((a, b) => b.n - a.n || a.p.name.localeCompare(b.p.name)).slice(0, 5);
  const costs = d.pieces.map((p) => ({ p, n: d.wears.get(p.id)?.count ?? 0, c: costPerWear(p.price, d.wears.get(p.id)?.count ?? 0) })).filter((x): x is { p: Piece; n: number; c: number } => x.c !== undefined).sort((a, b) => b.c - a.c).slice(0, 5);
  const cats = [...d.pieces.reduce((m, p) => m.set(p.category, (m.get(p.category) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const weeks = Array.from({ length: 12 }, (_, i) => { const from = addDays(d.week[0], (i - 11) * 7), to = addDays(from, 6); return { from, to, n: wearsIn(worn.filter((e) => e.day >= from && e.day <= to)) }; });
  const peak = Math.max(1, ...weeks.map((w) => w.n));
  const loads = d.loads.filter((l) => toDay(new Date(l.finishedAt)) >= start);
  const h = health(d.pieces, d.wears, now);
  const total = wearsIn(inside), prior = wearsIn(before);
  const change = !prior ? `${plural(inside.length, 'look')} logged` : total === prior ? 'Same as the period before' : `${Math.abs(total - prior)} ${total > prior ? 'more' : 'fewer'} than the period before`;
  const avg = average(d);
  const show = (k: string) => !d.settings.hiddenInsights.includes(k);
  const t = taste(d), loved = [...t.piece].map(([id, x]) => ({ p: d.piece.get(id), ...x })).filter((x): x is typeof x & { p: Piece } => !!x.p && !x.p.archived && x.yes > 0).sort((a, b) => b.score - a.score || b.n - a.n).slice(0, 4);
  const left = daysBetween(now, d.week[6]);
  const water = loads.reduce((a, l) => a + l.litres, 0);

  return (
    <Page slug="insights" title="Insights">
      <Head kicker={`Insights · ${plural(d.pieces.length, 'piece')} tracked`} title="Your wardrobe," accent={wide ? 'in numbers.' : 'counted.'} sub={wide ? 'What you wear, what it costs and how it’s cared for.' : undefined}>
        {inside.length > 0 && (wide ? <Button tone="ink" to={`/recap?period=${key}`}>Play recap</Button> : <IconButton icon="play" tone="ink" label="Play recap" to={`/recap?period=${key}`} />)}
        {wide ? <Button tone="outline" onClick={() => open(<Customize />)}>Customize</Button> : <IconButton icon="filter" label="Choose cards" onClick={() => open(<Customize />)} />}
      </Head>
      {!worn.length ? <Empty icon="chart" title="No wears logged yet" action={<Button arrow to="/">Go to today</Button>}>Log what you wear for a week and this page starts to fill in.</Empty> : <>
        <Chips role="group" aria-label="Period">{periods.map(([k, label]) => <Chip key={k} pill="period" on={k === key} onClick={() => setQ(k === '30' ? {} : { period: k }, { replace: true })}>{label}</Chip>)}</Chips>
        <div className="kpis">
          <Stat tone="paper" label="Wears" value={<Count value={total} />} note={change} />
          <Stat tone="ink" label="Average cost per wear" value={<Money value={avg} currency={cur} />} note={avg === undefined ? 'Add prices to see this' : 'All priced pieces, all time'} />
          <Stat tone="clean" label="Wardrobe in use" value={<><Count value={h.percent} />%</>} note={h.unworn.length ? `${plural(h.unworn.length, 'piece')} unworn in 12 months` : 'Nothing left hanging'} />
          <Stat tone="butter" label="Washing water" value={<><Count value={water} /> L</>} note={`${plural(loads.length, 'load')}, about 12 L a piece`} />
        </div>
        <div className="cards">
          {show('weeks') && <section className="card wide"><div className="card-head"><div><span className="mono">Wear frequency</span><h2 className="ctitle">Wears per week</h2></div></div>
            <Rising className="barchart" role="img" aria-label={`Pieces worn each week: ${weeks.map((w) => `${range(w.from, w.to)}, ${w.n}`).join('; ')}`}>{weeks.map((w, i) => <div key={w.from} className={`barcol${i === 11 ? ' nowcol' : ''}`} title={`${range(w.from, w.to)}: ${plural(w.n, 'wear')}`}><span className="barval">{w.n}</span><Rise className={`bar ${i === 11 ? 'now' : 'ink'}`} to={`${(w.n / peak) * 74}%`} /><span className="barlbl">{i === 11 ? 'Now' : wide || i % 3 === 0 ? dayMonth(w.from) : ''}</span></div>)}</Rising>
            <p className="chart-note">Each bar counts every piece worn. This week is in blue{left > 0 && `, with ${plural(left, 'day')} to go`}.</p></section>}
          {show('mix') && <section className="card"><div className="card-head"><div><span className="mono">Wardrobe mix</span><h2 className="ctitle">What you own</h2></div><span className="mono">{plural(d.pieces.length, 'piece')}</span></div>
            <div className="mix">{cats.map(([c, n]) => <Link key={c} to={`/wardrobe?cat=${encodeURIComponent(c)}`} className="mixrow"><span>{c}</span><span className="mixbar"><Bar value={(n / cats[0][1]) * 100} /></span><b>{n}<small>{Math.round((n / d.pieces.length) * 100)}%</small></b></Link>)}</div></section>}
          {show('most') && <section className="card"><div className="card-head"><div><span className="mono">{name}</span><h2 className="ctitle">Most worn</h2></div></div>
            {top.length ? <div className="rank-list">{top.map(({ p, n }, i) => <Link key={p.id} className="rank" to={`/wardrobe/${p.id}`}><span className="rank-n">{i + 1}</span><Pic piece={p} /><div className="rank-body"><div className="rank-top"><span className="rank-name">{p.name}</span><span className="rank-val">{plural(n, 'wear')}</span></div><div className="rank-bar"><Bar value={(n / top[0].n) * 100} /></div></div></Link>)}</div> : <p className="chart-note">Nothing worn in this period.</p>}</section>}
          {show('cost') && <section className="card"><div className="card-head"><div><span className="mono">Cost per wear</span><h2 className="ctitle">Still earning their keep</h2></div></div>
            {costs.length ? <div className="watch-list">{costs.map(({ p, n, c }) => <Link key={p.id} className="wrow2" to={`/wardrobe/${p.id}`}><div className="wrow2-top"><span className="wrow2-name">{p.name}</span><span className="wrow2-val">{money(c, cur)} · {n ? plural(n, 'wear') : 'not worn'}</span></div><div className="wrow2-bar"><Bar value={(c / costs[0].c) * 100} /></div></Link>)}</div> : <p className="chart-note">Add what you paid to see which pieces need more wear.</p>}
            <div className="card-foot"><span>Average <b>{money(avg, cur)}</b></span><MoreLink to="/wardrobe?sort=cost">All pieces</MoreLink></div></section>}
          {show('feel') && (loved.length > 0 || t.answers > 0) && <section className="card"><div className="card-head"><div><span className="mono">How your looks felt</span><h2 className="ctitle">What feels right</h2></div></div>
            {loved.length > 0 && <div className="rank-list">{loved.map(({ p, yes, n }, i) => <Link key={p.id} className="rank" to={`/wardrobe/${p.id}`}><span className="rank-n">{i + 1}</span><Pic piece={p} /><div className="rank-body"><div className="rank-top"><span className="rank-name">{p.name}</span><span className="rank-val">Loved {yes} of {n}</span></div><div className="rank-bar"><Bar value={(yes / n) * 100} /></div></div></Link>)}</div>}
            {leanText(t) && <p className="chart-note">{leanText(t)}</p>}</section>}
          {show('care') && <section className="card impact"><div className="card-head"><div><span className="mono">Care and use · {name}</span><h2 className="ctitle">A wardrobe that <em>works for you.</em></h2></div></div>
            <div className="impact-big"><b><Count value={count.size} /></b><span>of {plural(d.pieces.length, 'piece')} worn</span></div>
            <div className="impact-rows"><div className="irow"><span>Looks logged</span><b>{inside.length}</b></div><div className="irow"><span>Loads washed</span><b>{loads.length}</b></div><div className="irow"><span>Pieces washed</span><b>{loads.reduce((a, l) => a + l.pieceIds.length, 0)}</b></div><div className="irow"><span>Not worn in 12 months</span><b>{h.unworn.length}</b></div></div>
            {h.unworn.length > 0 && <div className="impact-foot"><p>Plan one this week, or pass it on.</p><Link className="impact-link" to="/let-go">See them</Link></div>}</section>}
        </div>
      </>}
    </Page>
  );
}

const Stat = ({ tone, label, value, note }: { tone: string; label: string; value: React.ReactNode; note: string }) => <article className="stat" data-tone={tone}><span className="stat-label">{label}</span><span className="stat-value">{value}</span><span className="stat-note">{note}</span></article>;

function Customize() {
  const { settings } = useData();
  const { close, attempt } = useDialogs();
  const flip = (k: string, on: boolean) => attempt(() => saveSettings({ hiddenInsights: on ? settings.hiddenInsights.filter((x) => x !== k) : [...settings.hiddenInsights, k] }));
  return <Modal kicker="Insights" title="Show what" accent="matters." foot={<><span /><Button onClick={close}>Done</Button></>}>{cards.map(([k, t, s]) => <div className="autorow" key={k}><div className="autorow-txt"><strong>{t}</strong><span>{s}</span></div><Toggle on={!settings.hiddenInsights.includes(k)} onChange={(v) => void flip(k, v)} label={t} /></div>)}</Modal>;
}
