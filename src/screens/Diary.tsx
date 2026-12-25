import { EntryPic, SnapView } from '../components/diary';
import { useDialogs } from '../components/dialog';
import { OnThisDay } from '../components/play';
import { Page } from '../components/shell';
import { Button, Empty, Head, IconButton, SectionTitle } from '../components/ui';
import { fromDay } from '../data/days';
import { dayMonth, lookName, monthYear, plural, weekday } from '../lib/format';
import { useData, useWide } from '../lib/store';

/** Every photo of a worn look, newest first. */
export default function Diary() {
  const d = useData();
  const wide = useWide();
  const { open } = useDialogs();
  const all = d.entries.filter((e) => e.kind === 'worn' && e.photo).reverse();
  const months = [...new Set(all.map((e) => e.day.slice(0, 7)))].map((m) => [m, all.filter((e) => e.day.startsWith(m))] as const);
  return (
    <Page slug="diary" title="Outfit diary" back={{ to: '/calendar', label: 'Outfit diary' }} actions={all.length > 0 && <IconButton icon="plus" tone="ghost" label="Add today" to="/diary/new" />}>
      <Head kicker={all.length ? plural(all.length, 'photo') : 'Outfit diary'} title="What you" accent="really wore." sub={wide ? 'One photo a day is enough to see what you reach for, and what works.' : undefined}>{wide && all.length > 0 && <Button arrow to="/diary/new">Add today</Button>}</Head>
      {all.length > 0 && <OnThisDay />}
      {months.map(([month, list]) => (
        <section key={month} className="diarymonth"><SectionTitle note={plural(list.length, 'photo')}>{monthYear(`${month}-01`)}</SectionTitle>
          <div className="diarygrid">{list.map((e) => { const name = lookName(e, d.outfit, d.piece); return (
            <button key={e.id} type="button" className="diaryday" aria-label={`${weekday(e.day)} ${dayMonth(e.day)}, ${name}`} onClick={() => open(<SnapView entry={e} all={all} />)}><EntryPic entry={e} /><span className="diary-when"><b>{fromDay(e.day).getDate()}</b>{weekday(e.day)}</span><span className="diary-name">{name}</span></button>
          ); })}</div>
        </section>
      ))}
      {!all.length && <Empty icon="camera" title="Your diary starts with one photo" action={<Button arrow to="/diary/new">Add today</Button>}>Take a mirror photo, tick what you have on, and the wear is logged too.</Empty>}
    </Page>
  );
}
