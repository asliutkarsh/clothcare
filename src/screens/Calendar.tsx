import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link, useSearchParams } from 'react-router';
import { removeEntry } from '../data/actions';
import { addDays, daysBetween, fromDay, today, weekOf } from '../data/days';
import type { Day, Entry } from '../data/types';
import { LookDialog, useWear } from '../components/dialogs';
import { FeelNote } from '../components/learn';
import { EntryPic, SnapDialog, SnapView } from '../components/diary';
import { WeekDialog } from '../components/extras';
import { useDialogs } from '../components/dialog';
import { ease, Row, Rows } from '../components/motion';
import { Page } from '../components/shell';
import { Badge, Bar, Button, Head, Icon, IconButton, LookPic, MoreLink, outfitCost, OutfitRow, SectionTitle } from '../components/ui';
import { dayMonth, lookName, money, monthName, monthYear, nearDay, plural, weekday, weekdayLong } from '../lib/format';
import { lookPieces, useData, useWide } from '../lib/store';
import { skyIcon, useWeather } from '../lib/weather';

const slide = { from: (way: number) => ({ x: `${way * 22}%`, opacity: 0 }), here: { x: 0, opacity: 1 }, gone: (way: number) => ({ x: `${way * -22}%`, opacity: 0, transition: { duration: 0.14 } }) };
const monthOf = (d: Day) => d.slice(0, 7);
const shift = (m: string, n: number) => { const x = fromDay(`${m}-01`); x.setMonth(x.getMonth() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };

export default function Calendar() {
  const d = useData();
  const wide = useWide();
  const { open, attempt, toast } = useDialogs();
  const { wear } = useWear();
  const [q, setQ] = useSearchParams();
  const now = today();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q.get('day') ?? '') ? q.get('day')! : now;
  const [{ month, way }, setView] = useState({ month: monthOf(day), way: 0 });
  const setMonth = (m: string) => setView((v) => ({ month: m, way: m === v.month ? v.way : m > v.month ? 1 : -1 }));
  const weather = useWeather(d.settings.place);
  const pick = (x: Day) => { setQ({ day: x }, { replace: true }); setMonth(monthOf(x)); };

  const first = `${month}-01`;
  const start = weekOf(first, d.settings.weekStartsMonday)[0];
  const length = daysBetween(first, `${shift(month, 1)}-01`);
  const cells = Array.from({ length: Math.ceil((daysBetween(start, first) + length) / 7) * 7 }, (_, i) => addDays(start, i));
  const main = (x: Day) => { const l = d.byDay.get(x) ?? []; return l.findLast((e) => e.kind === 'worn') ?? l.at(-1); };
  const kind = (x: Day) => { const e = main(x); return e?.kind === 'worn' ? 'worn' : e && x >= now ? 'planned' : 'rest'; };
  const inMonth = cells.filter((x) => monthOf(x) === month);
  const logged = inMonth.filter((x) => kind(x) === 'worn').length, planned = inMonth.filter((x) => kind(x) === 'planned').length;
  const so = inMonth.filter((x) => x <= now).length;

  const entries = d.byDay.get(day) ?? [];
  const next = d.entries.filter((e) => e.kind === 'planned' && e.day >= now && e.day !== day).slice(0, 4);
  const w = weather?.days[day];
  const remove = (e: Entry) => attempt(async () => { const name = lookName(e, d.outfit, d.piece); await removeEntry(e.id); toast(e.kind === 'worn' ? `${name} is no longer logged. Its pieces are back to how they were.` : `${name} is off the calendar.`); });

  return (
    <Page slug="calendar" title="Calendar">
      <Head kicker={`Activity · ${monthYear(first)}`} title={wide ? 'A month of' : 'What you'} accent={wide ? 'what you wore.' : 'wore.'} sub={wide ? 'Every logged look sharpens your cost per wear, wear counts and laundry.' : undefined}>
        {d.outfits.some((o) => !o.draft) && (wide ? <Button tone="outline" onClick={() => open(<WeekDialog />)}>Plan my week</Button> : <IconButton icon="wand" label="Plan my week" onClick={() => open(<WeekDialog />)} />)}
        {wide ? <Button tone="outline" to="/diary">Diary</Button> : <IconButton icon="camera" label="Outfit diary" to="/diary" />}
        {wide ? <Button arrow onClick={() => open(<LookDialog mode="wear" day={day <= now ? day : now} />)}>Log outfit</Button> : <IconButton icon="plus" tone="ink" label="Log outfit" onClick={() => open(<LookDialog mode="wear" day={day <= now ? day : now} />)} />}
      </Head>
      <div className="content">
        <section className="cal">
          <div className="cal-top"><div className="cal-month"><h2>{monthName(first)}</h2><em>{month.slice(0, 4)}</em></div><div className="cal-nav"><button type="button" className="today-btn" onClick={() => pick(now)}>Today</button><IconButton icon="left" size="sm" tone="ghost" label="Previous month" onClick={() => setMonth(shift(month, -1))} /><IconButton icon="right" size="sm" label="Next month" onClick={() => setMonth(shift(month, 1))} /></div></div>
          <div className="dow" aria-hidden>{cells.slice(0, 7).map((x) => <span key={x}>{wide ? weekday(x) : weekday(x)[0]}</span>)}</div>
          <div className="daysbox"><AnimatePresence mode="popLayout" initial={false} custom={way}><motion.div key={month} className="days" custom={way} variants={slide} initial="from" animate="here" exit="gone" transition={{ duration: 0.26, ease }}
            drag={wide ? false : 'x'} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.2} onDragEnd={(_, { offset, velocity }) => { if (Math.abs(offset.x) > 60 || Math.abs(velocity.x) > 500) setMonth(shift(month, offset.x < 0 ? 1 : -1)); }}>
            {cells.map((x) => {
              const out = monthOf(x) !== month, e = main(x), k = kind(x);
              const name = e && lookName(e, d.outfit, d.piece);
              const more = (d.byDay.get(x)?.length ?? 0) - 1;
              return (
                <button key={x} type="button" className={`day ${out ? 'out' : k}${x === now ? ' today' : ''}${x === day ? ' sel' : ''}`} aria-pressed={x === day} aria-label={`${weekdayLong(x)} ${dayMonth(x)}${e ? `, ${k === 'worn' ? 'wore' : 'planned'} ${name}` : ''}`} onClick={() => pick(x)}>
                  <span className="dnum"><b>{fromDay(x).getDate()}</b>{x === now ? <em className="planmark">Today</em> : k === 'planned' && !out && <em className="planmark">Plan</em>}</span>
                  {e && !out && k !== 'rest' && <><span className="dimg"><EntryPic entry={e} /></span><span className="dlabel">{name}{more > 0 && ` +${more}`}</span></>}
                </button>
              );
            })}
          </motion.div></AnimatePresence></div>
          <div className="cal-foot"><div className="legend"><span><i className="lg-worn" />Worn</span><span><i className="lg-plan" />Planned</span></div><div className="month-stats"><span><b>{logged}</b> logged · <b>{planned}</b> planned</span>{so > 0 && <div className="mbar"><Bar value={(logged / so) * 100} /></div>}</div></div>
        </section>
        <aside className="sidecol">
          <section className="daycard">
            <div className="eyebrow-row"><span className="kicker">{weekdayLong(day)} {dayMonth(day)}</span>{w ? <span className="daywx"><Icon name={skyIcon(w.code)} />{w.min}–{w.max}°</span> : day === now && <Badge tone="accent">Today</Badge>}</div>
            <Rows key={day}>{entries.map((e) => {
              const o = d.outfit.get(e.outfitId ?? ''), pieces = lookPieces(e.pieceIds, d), name = lookName(e, d.outfit, d.piece), cost = outfitCost(e, d);
              const look = o ? { outfitId: o.id } : { pieceIds: e.pieceIds };
              return (
                <Row key={e.id} className="entryrow"><div className="dayentry">
                  <div className={`dayimg strip${e.photo ? ' has-snap' : ''}`}>{e.photo ? <button type="button" className="snapopen" aria-label={`Open the photo of ${name}`} onClick={() => open(<SnapView entry={e} />)}><EntryPic entry={e} label={name} /></button> : <LookPic pieces={pieces} label={name} />}<span className="badge-slot"><Badge tone="paper">{e.kind === 'worn' ? 'Worn' : day < now ? 'Was planned' : 'Planned'}</Badge></span></div>
                  <div className="daytext"><h2>{name}</h2>
                    <div className="daymeta"><span>{plural(pieces.length, 'piece')}</span>{o?.occasion && <><i /><span>{o.occasion}</span></>}{cost !== undefined && <><i /><span>{money(cost, d.settings.currency)} / wear</span></>}</div>
                    <div className="dayactions">{e.kind === 'planned' && day <= now && <Button size={wide ? 'md' : 'sm'} onClick={() => void wear(look, name, day)}>{day === now ? 'Wear today' : 'I wore this'}</Button>}{e.kind === 'worn' && !e.photo && <Button size={wide ? 'md' : 'sm'} onClick={() => open(<SnapDialog entry={e} />)}>Add a photo</Button>}{o && <Button size={wide ? 'md' : 'sm'} tone="outline" to={`/outfits/${o.id}`}>Open look</Button>}<button type="button" className="linkish" onClick={() => void remove(e)}>{e.kind === 'worn' ? 'Undo' : 'Remove'}</button></div>
                    {e.kind === 'worn' && <FeelNote entry={e} />}
                  </div>
                </div></Row>
              );
            })}</Rows>
            {!entries.length && <div className="dayempty"><h2>{day < now ? 'Nothing logged.' : day === now ? 'Nothing yet.' : 'Open day.'}</h2><p>{day < now ? 'What did you wear?' : day === now ? 'Log what you’re wearing, or plan it.' : 'Choose a look for it.'}</p></div>}
            <div className="dayadd">{day <= now && <Button tone={entries.length ? 'outline' : 'solid'} size="sm" onClick={() => open(<LookDialog mode="wear" day={day} />)}>{entries.length ? 'Log another' : 'Log a look'}</Button>}{day >= now && <Button tone={entries.length || day === now ? 'outline' : 'solid'} size="sm" onClick={() => open(<LookDialog mode="plan" day={day} />)}>Plan a look</Button>}</div>
          </section>
          {next.length > 0 && <section className="upnext"><SectionTitle note={plural(next.length, 'plan')} action={<MoreLink to="/outfits">Outfits</MoreLink>}>Coming up</SectionTitle><div className="upnext-list">{next.map((e) => { const o = d.outfit.get(e.outfitId ?? ''); const badge = { kind: 'planned', label: nearDay(e.day) }; return o ? <OutfitRow key={e.id} outfit={o} badge={badge} /> : <Link key={e.id} className="card-link" to={`/calendar?day=${e.day}`}><div className="orow" data-badge="planned"><LookPic className="orow-img" pieces={lookPieces(e.pieceIds, d)} /><div className="orow-body"><span className="orow-title">{lookName(e, d.outfit, d.piece)}</span></div><span className="orow-badge"><span>{badge.label}</span></span></div></Link>; })}</div></section>}
        </aside>
      </div>
    </Page>
  );
}
