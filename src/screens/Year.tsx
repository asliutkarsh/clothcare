import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { fromDay, today } from '../data/days';
import { useDialogs } from '../components/dialog';
import { EntryPic } from '../components/diary';
import { ShareDialog } from '../components/extras';
import { Page } from '../components/shell';
import { Button, Chip, Chips, Empty, Head, Icon, IconButton } from '../components/ui';
import { colours } from '../lib/colours';
import { dayMonth, dayMonthYear, lookName, monthName, plural } from '../lib/format';
import { yearPoster } from '../lib/poster';
import { useData, useWide } from '../lib/store';
import { spans, yearIn, type YearDay } from '../lib/year';

/** Side by side, from the top of the look down. */
export const bands = (names: string[]) => (names.length < 2 ? colours[names[0]] : `linear-gradient(90deg,${names.map((c, i) => `${colours[c]} ${(i / names.length) * 100}% ${((i + 1) / names.length) * 100}%`).join(',')})`);

/** Every day of a year in the colours that were worn. */
export default function YearInColour() {
  const d = useData();
  const wide = useWide();
  const { open } = useDialogs();
  const [q, setQ] = useSearchParams();
  const now = today(), all = useMemo(() => spans(d, now), [d, now]), span = all.find((s) => s.key === q.get('span')) ?? all[0];
  const y = useMemo(() => yearIn(d, span.start, span.end), [d, span]);
  const [day, setDay] = useState<string>();
  const first = +span.start.slice(5, 7) - 1, at = (x: YearDay) => (+x.day.slice(5, 7) - 1 - first + 12) % 12;
  const months = Array.from({ length: 12 }, (_, i) => fromDay(`2024-${String(((first + i) % 12) + 1).padStart(2, '0')}-01`));
  const picked = y.days.find((x) => x.day === day && x.entry), top = y.top.slice(0, 5);
  const title = span.key === '12' ? 'My year,' : `My ${span.key},`;
  const share = () => open(<ShareDialog title="A year in colour" file={`clothcare year in colour ${span.label}`} make={() => yearPoster({ title, accent: 'in colour.', first, days: y.days.map((x) => ({ month: at(x), date: +x.day.slice(8), colours: x.colours })), top, note: `${plural(y.dressed, 'day')} dressed` })} />);
  return (
    <Page slug="year" title="A year in colour" back={{ to: '/ideas', label: 'A year in colour' }}>
      <Head kicker={`${plural(y.dressed, 'day')} dressed`} title="A year" accent="in colour." sub={wide ? 'Every day in the colours you wore. Pick one to see the look.' : undefined}>
        {y.dressed > 0 && (wide ? <Button tone="ink" onClick={share}>Share as a picture</Button> : <IconButton icon="share" tone="ink" label="Share as a picture" onClick={share} />)}
      </Head>
      {all.length > 2 && <Chips role="group" aria-label="Which year">{all.map((s) => <Chip key={s.key} pill="span" on={s === span} onClick={() => { setDay(undefined); setQ(s.key === '12' ? {} : { span: s.key }, { replace: true }); }}>{s.label}</Chip>)}</Chips>}
      {!y.dressed ? <Empty icon="calendar" title="No colours yet" action={<Button arrow to="/calendar">Log what you wore</Button>}>Each day you log a look, this fills in with the colours of its pieces.</Empty> : <>
        <div className="yearbox">
          {/* A picture of the calendar, which has the same days to go through one by one. */}
          <div className="yeargrid" role="img" aria-label={`Mostly ${top.map((c) => `${c.name.toLowerCase()} on ${plural(c.days, 'day')}`).join(', ')}`}
            onClick={(e) => { const x = (e.target as HTMLElement).dataset.day; if (x) setDay(x === day ? undefined : x); }}>
            {months.map((m, i) => <span key={i} className="yg-m" style={{ '--m': i + 2 } as React.CSSProperties}>{wide ? m.toLocaleDateString('en-GB', { month: 'short' }) : m.toLocaleDateString('en-GB', { month: 'narrow' })}</span>)}
            {[1, 5, 10, 15, 20, 25, 31].map((n) => <span key={n} className="yg-d" style={{ '--d': n + 1 } as React.CSSProperties}>{n}</span>)}
            {y.days.map((x) => <i key={x.day} data-day={x.entry && x.day} data-on={x.day === day || undefined} title={x.entry && `${dayMonth(x.day)}: ${x.colours.join(', ') || 'no colours noted'}`} style={{ '--m': at(x) + 2, '--d': +x.day.slice(8) + 1, background: x.colours.length ? bands(x.colours) : undefined } as React.CSSProperties} data-worn={x.colours.length > 0 || undefined} />)}
          </div>
          <div className="yearside">
            <div className="yearday" aria-live="polite">{picked ? <Link to={`/calendar?day=${picked.day}`}><span className="yearday-pic"><EntryPic entry={picked.entry!} /></span><span><b>{lookName(picked.entry!, d.outfit, d.piece)}</b><small>{dayMonthYear(picked.day)}</small></span><Icon name="right" /></Link> : <p>{wide ? 'Pick a day to see the look.' : 'Tap a day to see the look.'}</p>}</div>
            <h2 className="sec-title">Your colours</h2>
            <ol className="yeartop">{top.map((c) => <li key={c.name}><i style={{ background: colours[c.name] }} /><span>{c.name}</span><b>{plural(c.days, 'day')}</b></li>)}</ol>
            {y.bright && <p className="yearsay">{monthName(`${y.bright.month}-01`)} was your brightest month, with a strong colour on {plural(y.bright.days, 'day')}.</p>}
          </div>
        </div>
      </>}
    </Page>
  );
}
