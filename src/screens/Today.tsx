import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Link } from 'react-router';
import { updatePiece, saveOutfit } from '../data/actions';
import { fromDay, today } from '../data/days';
import { lookCost } from '../data/stats';
import { AccountDialog, CodeRow } from '../components/account';
import { Firsts } from '../components/firsts';
import { LookDialog, useWear } from '../components/dialogs';
import { FeelCard, useMended } from '../components/learn';
import { WeekDialog } from '../components/extras';
import { useDialogs } from '../components/dialog';
import { useEntering } from '../components/motion';
import { Page } from '../components/shell';
import { UpdateRow } from '../components/update';
import { Badge, Bar, Button, Empty, Icon, IconButton, LookPic, MoreLink, OutfitRow, SectionTitle } from '../components/ui';
import { awayText, dayMonth, inDays, lookName, money, nearDay, plural, range, weekday, weekdayLong } from '../lib/format';
import { useAccount } from '../lib/account';
import { useAi } from '../lib/ai';
import { useData, useWide } from '../lib/store';
import { swapDue, swapText } from '../lib/season';
import { bestDry, dryDays } from '../lib/dry';
import { todayLook } from '../lib/suggest';
import { clearSample, loadSample } from '../lib/sample';
import { EntryPic, SnapDialog } from '../components/diary';
import { ChallengeCard, OnThisDay } from '../components/play';
import { drawing } from '../lib/photos';
import { skyIcon, skyWord, useWeather } from '../lib/weather';

const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

const art = [['Trench', 'Outerwear', 'Sand'], ['Blouse', 'Tops', 'Cream'], ['Jeans', 'Bottoms', 'Indigo'], ['Boots', 'Shoes', 'Cognac']];

export default function Today() {
  const d = useData();
  const wide = useWide();
  const { open, attempt } = useDialogs();
  const { wear, back: home } = useWear();
  const mended = useMended();
  const account = useAccount();
  const smart = useAi();
  const weather = useWeather(d.settings.place);
  const [busy, setBusy] = useState(false);
  const turn = useMemo(() => swapDue(d, weather), [d, weather]);
  const now = today();
  const first = d.settings.name.split(' ')[0];

  if (!d.piece.size) return (
    <Page slug="today" title="ClothCare">
      <section className="welcome">
        <div className="kicker">Welcome to ClothCare</div>
        <h1 className="greeting">Everything you own, <em>cared for.</em></h1>
        <p className="sub">Photograph your clothes once. Then plan looks, keep laundry moving and see what each piece really costs per wear. It stays on this device unless you sign in.</p>
        <div className="welcome-acts">
          <Button size="lg" arrow to="/wardrobe/new/many">Add your clothes</Button>
          <Button size="lg" tone="outline" disabled={busy} onClick={() => { setBusy(true); void attempt(loadSample).finally(() => setBusy(false)); }}>{busy ? 'Loading…' : 'Look around with samples'}</Button>
        </div>
        {account ? <p className="welcome-link">{account.state === 'offline' ? 'Signed in. Your wardrobe arrives once you’re online.' : account.at ? `Signed in as ${account.email}. Your account is empty so far.` : 'Bringing your wardrobe over…'}</p> : <button type="button" className="welcome-link" onClick={() => open(<AccountDialog start="signIn" />)}>Already have an account? Sign in.</button>}
      </section>
      {wide && <div className="welcome-art" aria-hidden="true">{art.map(([n, c, k]) => <img key={n} src={drawing(n, c, k, n)} alt="" />)}</div>}
    </Page>
  );

  const look = todayLook(d, weather?.temp);
  const name = look && (look.outfit?.name ?? (look.entry ? lookName(look.entry, d.outfit, d.piece) : ''));
  const wears = look?.outfit ? d.looks.get(look.outfit.id) : undefined;
  const cost = look && lookCost(look.pieces, d.wears);
  const absent = look?.pieces.find((p) => p.away), press = look?.pieces.find((p) => !p.away && p.status !== 'clean');
  const again = d.outfits.filter((o) => !o.draft && o.id !== look?.outfit?.id && (d.looks.has(o.id) || o.favourite)).sort((a, b) => +b.favourite - +a.favourite || (d.looks.get(b.id)?.count ?? 0) - (d.looks.get(a.id)?.count ?? 0)).slice(0, 3);
  const dirty = d.home.filter((p) => p.status === 'dirty').length;
  const toPress = d.home.filter((p) => p.status === 'press').length;
  const torn = !absent && !press ? look?.pieces.find((p) => p.mend) : undefined, dry = dirty > 0 && weather ? bestDry(dryDays(weather, now)) : undefined;
  const trip = d.trips.find((t) => t.end >= now);
  const packed = trip?.packing.filter((p) => p.packed).length ?? 0;
  const week = d.week.map((day) => {
    const list = d.byDay.get(day) ?? [];
    const entry = list.findLast((e) => e.kind === 'worn') ?? list.at(-1);
    return { day, entry, kind: entry?.kind === 'worn' ? 'worn' : entry && day >= now ? 'plan' : 'open' };
  });
  const count = (k: string) => week.filter((w) => w.kind === k).length;
  const status = look?.kind === 'worn' ? 'Worn today' : look?.kind === 'planned' ? 'Planned for today' : 'Ready to wear';

  return (
    <Page slug="today" title="ClothCare">
      {d.settings.sample && <SampleNote />}
      <div className="page-head">
        <div>
          <div className="kicker">{weekdayLong(now)} · {fromDay(now).getDate()} {fromDay(now).toLocaleDateString('en-GB', { month: 'long' })}</div>
          <h1 className="greeting">{wide ? greeting() : greeting().replace('Good ', '').replace(/^./, (c) => c.toUpperCase())}{first && <>, <em>{first}.</em></>}{!first && '.'}</h1>
          {wide && <p className="sub">{look?.kind === 'worn' ? 'Today’s look is logged.' : look?.kind === 'planned' ? (absent || press || torn ? 'One thing to sort out before you go.' : 'Your look for today is ready.') : 'Here is what fits the day.'}</p>}
        </div>
        {weather ? <div className="weather"><span className="wic"><Icon name={skyIcon(weather.code)} /></span><div><b>{weather.temp}°C</b><span>{d.settings.place!.name} · {skyWord(weather.code)}</span></div></div>
          : !d.settings.place && <Link className="weather" to="/settings#place"><span className="wic"><Icon name="cloud-sun" /></span><div><b>Add weather</b><span>Set your town</span></div></Link>}
      </div>
      <UpdateRow />
      <CodeRow />
      <Firsts />
      {smart && <Link className="askrow" to="/ideas/ask"><Icon name="sparkles" /><span>{wide ? 'What’s the occasion? Or say what you wore' : 'What’s the occasion?'}</span><Icon name="arrow" /></Link>}
      {turn && <Link className="askrow turnrow" to="/ideas/season"><Icon name={turn.to === 'cold' ? 'snow' : 'sun'} /><span><b>It’s getting {turn.to === 'cold' ? 'colder' : 'warmer'}.</b> {swapText(turn.swap)}</span><Icon name="arrow" /></Link>}
      <div className="grid">
        <div className="col">
          {look ? (
            <section className="hero">
              <div className="hero-media">{look.entry?.photo ? <EntryPic lively entry={look.entry} label={name} /> : <LookPic lively pieces={look.pieces} label={name} />}{look.kind === 'worn' && <Stamp day={now} />}{weather && <span className="hero-index">{weather.temp}°C · {skyWord(weather.code)}</span>}</div>
              <div className="hero-body">
                <div className="hero-top"><span className="kicker">Today’s edit</span><span className="hero-acts"><IconButton icon="shuffle" size="sm" label="Shuffle a new look" to="/shuffle" />{look.outfit && <IconButton icon="heart" size="sm" filled={look.outfit.favourite} label={look.outfit.favourite ? 'Remove from favourites' : 'Add to favourites'} onClick={() => void attempt(() => saveOutfit({ ...look.outfit!, favourite: !look.outfit!.favourite }))} />}</span></div>
                <h2>{name}.</h2>
                <p>{[status, wears && `worn ${wears.count}×, last ${dayMonth(wears.last!)}`, cost !== undefined && `${money(cost, d.settings.currency)} per wear`].filter(Boolean).join(' · ')}</p>
                {absent && look.kind !== 'worn' && <button type="button" className="hero-care" onClick={() => void home(absent)}><Icon name="luggage" /><span>{absent.name}: {awayText(absent.away!).replace(/ since [^ ]+ [^ ]+$/, '').replace(/^./, (c) => c.toLowerCase())}</span><b>It’s back</b></button>}
                {press && look.kind !== 'worn' && <button type="button" className="hero-care" onClick={() => void attempt(() => updatePiece(press.id, { status: 'clean' }))}><Icon name={press.status === 'press' ? 'iron' : 'wash'} /><span>{press.name} {press.status === 'press' ? 'needs pressing' : 'needs a wash'}</span><b>Done</b></button>}
                {torn && look.kind !== 'worn' && <button type="button" className="hero-care" onClick={() => void mended(torn)}><Icon name="scissors" /><span>{torn.name}: {torn.mend!.what.replace(/^./, (c) => c.toLowerCase())}</span><b>Fixed</b></button>}
                <div className="hero-pieces">{look.pieces.map((p, i) => <Link key={p.id} to={`/wardrobe/${p.id}`}>{String(i + 1).padStart(2, '0')} {p.name}</Link>)}</div>
                <div className="hero-actions">
                  {look.kind === 'worn' ? <>{look.entry && !look.entry.photo && <Button onClick={() => open(<SnapDialog entry={look.entry!} />)}>Add a photo</Button>}<Button tone={look.entry?.photo ? 'solid' : 'outline'} onClick={() => open(<LookDialog mode="wear" />)}>Log another look</Button></>
                    : <Button onClick={() => void wear(look.outfit ? { outfitId: look.outfit.id } : { pieceIds: look.pieces.map((p) => p.id) }, name!)}>Wear this today</Button>}
                  {look.kind === 'worn' ? look.outfit && <Link className="hero-link" to={`/outfits/${look.outfit.id}`}>See the full look <Icon name="open" /></Link>
                    : <button type="button" className="hero-link" onClick={() => open(<LookDialog mode="wear" />)}>Something else <Icon name="arrow" /></button>}
                </div>
              </div>
            </section>
          ) : (
            <section className="nolook"><Empty icon="sparkles" title={d.outfits.length ? 'No look is ready to wear' : 'Build your first look'} action={<><Button arrow to="/shuffle">Shuffle a look</Button><Button tone="outline" to="/outfits/new">Build a look</Button>{dirty > 0 && <Button tone="outline" to="/laundry">Open laundry</Button>}</>}>{d.outfits.length ? 'The pieces in your saved looks are waiting for a wash.' : 'Put a few pieces together and they’ll be suggested here when they suit the day.'}</Empty></section>
          )}
          <FeelCard />
          <OnThisDay />
          {again.length > 0 && <section className="repeat"><SectionTitle note="Saved and loved" action={<MoreLink to="/outfits">All outfits</MoreLink>}>Wear again</SectionTitle><div className="repeat-list">{again.map((o) => <OutfitRow key={o.id} outfit={o} />)}</div></section>}
        </div>
        <div className="col">
          <section className="week">
            <SectionTitle note={range(d.week[0], d.week[6])} action={<MoreLink to="/calendar">Open calendar</MoreLink>}>This week</SectionTitle>
            <div className="week-days">
              {week.map(({ day, entry, kind }) => (
                <Link key={day} to={`/calendar?day=${day}`} className={`wd ${kind}${day === now ? ' today' : ''}`} aria-label={`${nearDay(day)}${entry ? `: ${kind === 'worn' ? 'wore' : 'planned'} ${lookName(entry, d.outfit, d.piece)}` : ''}`}>
                  <b>{weekday(day)}</b><strong>{fromDay(day).getDate()}</strong><span className="wd-thumb">{entry && <EntryPic entry={entry} />}</span>
                </Link>
              ))}
            </div>
            <div className="week-foot"><div className="week-legend"><span><i className="dot-worn" />{count('worn')} worn</span><span><i className="dot-plan" />{count('plan')} planned</span><span><i className="dot-open" />{count('open')} open</span></div>{d.outfits.some((o) => !o.draft) && <button type="button" className="sec-link week-plan" onClick={() => open(<WeekDialog />)}>Plan my week <Icon name="arrow" /></button>}</div>
          </section>
          <ChallengeCard />
          <section className="laundry" data-calm={!dirty && !toPress}>
            <div className="laundry-top"><span className="laundry-ic"><Icon name="wash" /></span><Badge tone={dirty ? 'dirty' : toPress ? 'press' : 'clean'} dot>{dirty ? 'To wash' : toPress ? 'To press' : 'All clean'}</Badge></div>
            <h3>{dirty ? `${plural(dirty, 'piece')} ready for a wash.` : toPress ? `${plural(toPress, 'piece')} to press.` : 'Nothing waiting.'}</h3>
            <p>{dirty ? `${toPress ? `${toPress} more need pressing. ` : ''}${dry?.good === 2 && dry.day === now ? 'It’s a good day to dry outside.' : 'Pick what goes in, and mark it done when it’s dry.'}` : toPress ? 'A quick iron and they’re back in rotation.' : 'Everything you own is clean and ready to wear.'}</p>
            <div className="laundry-foot"><Button arrow tone="ink" size="sm" to="/laundry">Open laundry</Button></div>
          </section>
          {trip ? (
            <Link className="trip" to={`/trips/${trip.id}`}>
              <div className="trip-top"><Badge tone="paper">{trip.start <= now ? 'On now' : 'Up next'}</Badge><span className="trip-days">{trip.start <= now ? `Until ${dayMonth(trip.end)}` : inDays(trip.start)}</span></div>
              <h3>{trip.name || trip.city}</h3>
              <div className="trip-foot"><div className="trip-pack"><span>{range(trip.start, trip.end)}{trip.packing.length > 0 && ` · ${packed} of ${trip.packing.length} packed`}</span><div className="trip-bar"><Bar value={trip.packing.length ? (packed / trip.packing.length) * 100 : 0} /></div></div><span className="trip-go"><Icon name="open" /></span></div>
            </Link>
          ) : (
            <Link className="trip" to="/trips?new=1"><div className="trip-top"><Badge tone="paper">Trips</Badge></div><h3>Going somewhere?</h3><div className="trip-foot"><div className="trip-pack"><span>Plan looks and a packing list</span></div><span className="trip-go"><Icon name="plus" /></span></div></Link>
          )}
        </div>
      </div>
    </Page>
  );
}

/** Lands on the picture when today's look is logged. */
const Stamp = ({ day }: { day: string }) => {
  const entering = useEntering();
  return <motion.span className="stamp" aria-hidden initial={entering ? { opacity: 0, scale: 2.1, rotate: -22 } : false} animate={{ opacity: 1, scale: 1, rotate: -9 }} transition={{ type: 'spring', stiffness: 420, damping: 19, delay: 0.12 }}><b>Worn</b><small>{dayMonth(day)}</small></motion.span>;
};

function SampleNote() {
  const { confirm, attempt } = useDialogs();
  return <div className="samplenote"><Icon name="info" /><span>You’re looking at a sample wardrobe.</span><button type="button" onClick={async () => { if (await confirm({ title: 'Clear the samples?', body: 'This removes the sample pieces, looks and trips, along with anything you added while looking around.', action: 'Clear and start mine', danger: true })) void attempt(clearSample); }}>Start mine</button></div>;
}
