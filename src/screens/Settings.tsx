import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { saveSettings } from '../data/db';
import { saveCategories } from '../data/actions';
import { categoryWash, usualWash } from '../data/rules';
import type { Settings as Prefs } from '../data/types';
import { AccountCard } from '../components/account';
import { BackupDialog } from '../components/dialogs';
import { Modal, useDialogs } from '../components/dialog';
import { PlaceField } from '../components/place';
import { Avatar, Page } from '../components/shell';
import { Badge, Button, Field, Head, Icon, IconButton, Select, Toggle } from '../components/ui';
import { UpdateCard } from '../components/update';
import { dayMonthYear, plural, currencies, washChoices } from '../lib/format';
import { apk, askTour } from '../lib/front';
import { toDay } from '../data/days';
import { useAccount, wipeEverything } from '../lib/account';
import { useAi } from '../lib/ai';
import { applyTheme, native } from '../lib/native';
import { reminderAt, setReminder } from '../lib/reminder';
import { useData, useWide } from '../lib/store';
import { addWidget, widgetState } from '../lib/widget';

const prefs: ['weekStartsMonday' | 'autoCare' | 'weatherEdits' | 'askFeel' | 'nudges', string, string][] = [
  ['weekStartsMonday', 'Week starts on Monday', 'Used in the calendar and weekly charts.'],
  ['autoCare', 'Update care status for me', 'Pieces go to the wash pile once they’ve had enough wears.'],
  ['weatherEdits', 'Match looks to the weather', 'Today’s suggestion takes the temperature into account.'],
  ['askFeel', 'Ask how a look felt', 'A quick question the day after. Suggestions learn from your answers.'],
  ['nudges', 'Low-wear reminders', 'A note under the bell about pieces you haven’t worn this past year.'],
];
const themes: [Prefs['theme'], string, string, string][] = [['light', 'Light', 'light', 'Warm paper, carbon ink and chalk blue.'], ['dark', 'Dark', 'dark', 'Easy on the eyes in the evening.'], ['system', 'System', 'split', 'Follows your device.']];

export default function Settings() {
  const d = useData();
  const s = d.settings;
  const wide = useWide();
  const { open, attempt, confirm, toast } = useDialogs();
  const go = useNavigate();
  const account = useAccount();
  const smart = useAi();
  const [name, setName] = useState(s.name);
  const [town, setTown] = useState(s.place?.name ?? '');
  const save = (patch: Partial<Omit<Prefs, 'id'>>) => void attempt(() => saveSettings(patch));
  const pick = (theme: Prefs['theme']) => { applyTheme(theme); save({ theme }); };
  useEffect(() => { if (location.hash === '#account') document.getElementById('account-card')?.scrollIntoView({ block: 'center' }); if (location.hash === '#place') document.querySelector<HTMLInputElement>('.s-settings .placefield input')?.focus(); }, []);
  const wipe = async () => {
    if (!(await confirm({ title: 'Delete everything?', body: `Every piece, photo, look, plan and trip goes${account ? ', here, in your account and on your other devices' : ' from this device'}. This can’t be undone. Save a backup first if you might want them back.`, action: 'Delete everything', danger: true }))) return;
    if (await attempt(wipeEverything)) { applyTheme('system'); void go('/'); toast('Everything was deleted.'); }
  };
  const count = (c: string) => d.pieces.filter((p) => p.category === c).length;
  const theme = themes.find(([k]) => k === s.theme)!;
  return (
    <Page slug="settings" title="Settings" back={wide ? undefined : { to: '/more', label: 'Settings' }}>
      <Head kicker="Settings" title="Make it" accent="yours." sub={wide ? 'Your details, defaults and data. Changes save as you make them.' : undefined} />
      <div className="sgrid">
        <div className="scol">
          <section className="scard">
            <div className="scard-head"><h3>Your profile</h3></div>
            <div className="profile-row"><Avatar name={name} /><div className="profile-txt"><strong>{name || 'Hello there'}</strong><span>{plural(d.pieces.length, 'piece')} · {plural(d.outfits.length, 'look')}</span></div></div>
            <div className="fgrid2">
              <Field label="Name" value={name} maxLength={60} autoComplete="name" placeholder="What should we call you?" onChange={(e) => { setName(e.target.value); save({ name: e.target.value.trim() }); }} />
              <PlaceField label="Location" value={town} hint="Used only for the weather." onText={(t) => { setTown(t); if (!t.trim()) save({ place: undefined }); }} onPlace={(place) => { setTown(place.name); save({ place }); toast(`Weather set to ${place.name}.`); }} />
              <Select label="Currency" value={s.currency} onChange={(currency) => save({ currency })} hint="Changes the symbol, not the amounts." options={currencies} />
            </div>
          </section>
          <section className="scard">
            <div className="scard-head"><h3>Preferences</h3></div>
            <div className="pref-list">{prefs.map(([k, t, sub]) => <div className="pref" key={k}><Toggle on={s[k] !== false} onChange={(v) => save({ [k]: v })} label={t} /><div className="pref-txt"><strong>{t}</strong><span>{sub}{k === 'autoCare' && s.autoCare && <> <button type="button" className="inlink" onClick={() => open(<WashAfter />)}>Choose how many</button></>}</span></div></div>)}</div>
          </section>
        </div>
        <div className="scol">
          <AccountCard />
          <section className="scard">
            <div className="scard-head"><h3>AI features</h3>{smart ? <Badge tone="clean" dot>{smart.provider.name}</Badge> : <Badge>New</Badge>}</div>
            <p className="data-desc">Recognises your clothes in photos, reads labels and receipts, and answers when you ask what to wear. You bring the key, and it stays on this device.</p>
            <div className="data-actions"><Button tone={smart ? 'outline' : 'ink'} arrow={!smart} to="/settings/ai">{smart ? 'Change' : 'Add your key'}</Button>{smart && <Button tone="ink" to="/ideas/ask">Ask something</Button>}</div>
          </section>
          <section className="scard">
            <div className="scard-head"><h3>Claude and other assistants</h3></div>
            <p className="data-desc">Ask Claude what to wear, plan your week in a sentence, or check a coat before you buy it.</p>
            <div className="data-actions"><Button tone="ink" arrow to="/connect">Connect one</Button></div>
          </section>
          {native && <><UpdateCard /><Reminder /><HomeScreen /></>}
          <section className="scard">
            <div className="scard-head"><h3>Appearance</h3></div>
            <div className="themes" role="radiogroup" aria-label="Appearance">{themes.map(([k, label, look]) => (
              <button key={k} type="button" role="radio" aria-checked={s.theme === k} className={`theme-card${s.theme === k ? ' on' : ''}`} onClick={() => pick(k)}><span className={`tp ${look}`}><span className="tp-side" /><span className="tp-main"><span className="tp-line" /><span className="tp-card" /></span><span className="tp-dot" /></span><span className="theme-label">{label} <i>{s.theme === k && <Icon name="check" />}</i></span></button>
            ))}</div>
            <div className="theme-note"><Icon name={s.theme === 'dark' ? 'moon' : 'sun'} /><span>{theme[3]}</span></div>
          </section>
          <section className="scard">
            <div className="scard-head"><h3>Categories</h3><button type="button" className="sec-link" onClick={() => open(<Categories />)}>Manage</button></div>
            <div className="cat-tree"><div className="cat-row">{s.categories.map((c) => <span key={c} className="cat-parent">{c} <b>{count(c)}</b></span>)}</div></div>
          </section>
          <section className="scard">
            <div className="scard-head"><h3>Data and privacy</h3><span className="legal-links"><Link className="sec-link" to="/privacy">Privacy</Link><Link className="sec-link" to="/terms">Terms</Link></span></div>
            <p className="data-desc">{account ? 'A backup is one file with everything in it, handy before a big clear-out or if you ever leave.' : `Your wardrobe is stored here and nowhere else, so clearing this ${wide ? 'browser’s site data' : 'app’s data'} removes it. Save a backup now and then.`}</p>
            <div className="data-actions"><Button tone="ink" onClick={() => open(<BackupDialog start="export" />)}>Save a backup</Button><Button tone="outline" onClick={() => open(<BackupDialog start="import" />)}>Import a backup</Button></div>
            <div className="data-note"><Icon name="shield" /><span><b>Last backup:</b> {s.lastBackup ? dayMonthYear(toDay(new Date(s.lastBackup))) : 'none yet'}</span></div>
            <div className="scard-foot"><span className="mono">Version {__VERSION__}</span><button type="button" className="sec-link" onClick={() => { askTour(); void go('/'); }}>Show me around</button>{apk && <a className="sec-link" href={apk} download>Get the Android app</a>}<button type="button" className="danger-link" onClick={() => void wipe()}>Delete everything</button></div>
          </section>
        </div>
      </div>
    </Page>
  );
}

/** The Android app only: a website can't remind anyone while it's closed. */
function Reminder() {
  const d = useData();
  const { attempt, toast } = useDialogs();
  const [time, setTime] = useState(reminderAt);
  const set = (t?: string) => attempt(async () => { await setReminder(d, t); setTime(t); toast(t ? `You’ll hear from us around ${t}.` : 'The reminder is off.'); });
  return (
    <section className="scard">
      <div className="scard-head"><h3>Daily reminder</h3><Toggle on={!!time} onChange={(v) => void set(v ? '20:00' : undefined)} label="Daily reminder" /></div>
      <p className="data-desc">{time ? 'What you’ve planned and whether it’s ready, or a nudge to plan something. Before noon it’s about today, after that about tomorrow.' : 'A short note each day about what you’ve planned, and whether it’s clean.'}</p>
      {time && <Field label="Around" type="time" value={time} hint="Android may bring it a few minutes late." onChange={(e) => { if (e.target.value) void set(e.target.value); }} />}
    </section>
  );
}

/** The Android app only: today's look on the home screen. */
function HomeScreen() {
  const { attempt } = useDialogs();
  const [state, setState] = useState<{ widgets: number; canAdd: boolean }>();
  useEffect(() => {
    const look = () => void widgetState().then(setState, () => {});
    look();
    // Android adds it in its own window, after which this one comes back.
    document.addEventListener('visibilitychange', look); window.addEventListener('focus', look);
    return () => { document.removeEventListener('visibilitychange', look); window.removeEventListener('focus', look); };
  }, []);
  if (!state) return null;
  return (
    <section className="scard">
      <div className="scard-head"><h3>Home screen widget</h3>{state.widgets > 0 && <Badge tone="clean" dot>Added</Badge>}</div>
      <p className="data-desc">Today’s look on your home screen, with a “Wore it” button. {!state.widgets && !state.canAdd && 'Hold an empty spot on your home screen, choose Widgets, then ClothCare.'}</p>
      {!state.widgets && state.canAdd && <div className="data-actions"><Button tone="outline" onClick={() => void attempt(addWidget)}>Add to home screen</Button></div>}
    </section>
  );
}

/** How many wears each category gets before a wash. A single piece can still differ. */
function WashAfter() {
  const d = useData();
  const { attempt, close, toast } = useDialogs();
  const cats = [...new Set([...d.settings.categories, ...d.pieces.map((p) => p.category)])];
  const [after, setAfter] = useState(() => Object.fromEntries(cats.map((c) => [c, categoryWash(c, d.settings)])));
  const own = d.pieces.filter((p) => p.washEvery !== undefined);
  const save = () => attempt(async () => { await saveSettings({ washAfter: Object.fromEntries(Object.entries(after).filter(([c, n]) => n !== usualWash(c))) }); close(); toast('Saved. It counts from the next wear.'); });
  return (
    <Modal kicker="Laundry" title="When does it" accent="need a wash?" sub="Jeans and knitwear can usually go a few wears. You can set a single piece apart when you edit it." foot={<><span className="mfoot-note">{own.length ? `${plural(own.length, 'piece has', 'pieces have')} a number of ${own.length === 1 ? 'its' : 'their'} own` : ''}</span><Button onClick={() => void save()}>Save</Button></>}>
      <div className="washafter">{cats.map((c) => <Select key={c} label={c} value={String(after[c])} onChange={(v) => setAfter((o) => ({ ...o, [c]: Number(v) }))} options={washChoices(after[c])} />)}</div>
    </Modal>
  );
}

function Categories() {
  const d = useData();
  const { attempt, close, toast } = useDialogs();
  const [list, setList] = useState(() => d.settings.categories.map((c) => ({ was: c as string | undefined, name: c, key: c })));
  const [added, setAdded] = useState('');
  const n = (c?: string) => (c ? d.pieces.filter((p) => p.category === c).length : 0);
  const add = () => { const name = added.trim(); if (name) setList([...list, { was: undefined, name, key: crypto.randomUUID() }]); setAdded(''); };
  const up = (i: number) => setList((v) => { const c = [...v]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; });
  const save = () => attempt(async () => { await saveCategories(added.trim() ? [...list, { name: added }] : list); close(); toast('Categories saved.'); });
  return (
    <Modal kicker="Wardrobe" title="Your" accent="categories." sub="Rename one and its pieces follow. A category can go once it’s empty." foot={<><span /><Button onClick={() => void save()}>Save</Button></>}>
      <ul className="catlist">{list.map((c, i) => (
        <li key={c.key}><input value={c.name} maxLength={30} aria-label={`Category ${i + 1}`} onChange={(e) => setList(list.map((x) => (x === c ? { ...x, name: e.target.value } : x)))} /><span className="mono">{n(c.was) || ''}</span><span className="turn"><IconButton icon="down" size="sm" tone="ghost" label={`Move ${c.name} up`} disabled={!i} onClick={() => up(i)} /></span><IconButton icon="trash" size="sm" tone="ghost" label={`Remove ${c.name}`} disabled={n(c.was) > 0} onClick={() => setList(list.filter((x) => x !== c))} /></li>
      ))}</ul>
      <form className="pack-add" onSubmit={(e) => { e.preventDefault(); add(); }}><input value={added} maxLength={30} placeholder="Add a category" aria-label="Add a category" enterKeyHint="done" onChange={(e) => setAdded(e.target.value)} /><IconButton icon="plus" size="sm" label="Add" type="submit" /></form>
    </Modal>
  );
}
