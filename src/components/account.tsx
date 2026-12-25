import { useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { changePassword, closeAccount, enterAccount, enterByCode, enterByRecovery, lacksCode, leave, newRecoveryCode, syncNow, useAccount, useByCode, useRecovery } from '../lib/account';
import { toDay } from '../data/days';
import { byCode, sendCode } from '../lib/cloud';
import { onReturn, toGoogle } from '../lib/google';
import { dayMonthYear } from '../lib/format';
import { download, native, shareListing } from '../lib/native';
import { useData } from '../lib/store';
import { Modal, useDialogs } from './dialog';
import { Pill } from './motion';
import { Badge, Button, Field, Icon, IconButton, Toggle } from './ui';

type Account = NonNullable<ReturnType<typeof useAccount>>;
/** How syncing is going, in a few words. */
export const syncText = ({ state, at }: Account) => ({ busy: 'Syncing…', offline: 'Offline, syncs later', again: 'Sign in again', stuck: 'Sync paused', idle: at ? 'Synced' : 'Getting ready…' })[state];

/** Google asks for its mark to be shown in these colours. */
const GoogleMark = () => <svg className="g-mark" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>;
/** Signs in or signs up through Google, which leaves the page. `request` is an assistant's, answered on the way back. */
export function Google({ request, email, disabled }: { request?: string; email?: string; disabled?: boolean }) {
  const { attempt } = useDialogs();
  const { pathname, search } = useLocation();
  const [away, setAway] = useState(false);
  useEffect(() => onReturn(() => setAway(false)), []);
  const go = async () => { setAway(true); if (!(await attempt(() => toGoogle({ from: pathname + search, request }, email)))) setAway(false); };
  return <Button size="lg" tone="outline" disabled={disabled || away} onClick={() => void go()}><GoogleMark />{away ? 'Opening Google…' : 'Continue with Google'}</Button>;
}
export const OrEmail = () => <div className="start-or"><span>or use your email</span></div>;

export type How = 'signUp' | 'signIn';
/** How long a code is, and how long it works. scripts/email-on.mjs sets the project up the same way. */
const DIGITS = 6, MINUTES = 15;
/** The things that sign someone in. `code` says whether it made the account. */
export interface Ways { password: (how: How, email: string, password: string) => Promise<void>; send: (email: string) => Promise<void>; code: (email: string, code: string) => Promise<boolean>; recover: (email: string, code: string, password: string) => Promise<void> }
const own: Ways = { password: enterAccount, send: sendCode, code: enterByCode, recover: enterByRecovery };

/** An address a code was sent to. Reading the email can mean leaving the app, and that shouldn't lose your place. */
const sent = {
  get: () => { try { const x = JSON.parse(localStorage.getItem('code-sent') ?? 'null') as { email: string; at: number } | null; return x && Date.now() - x.at < MINUTES * 60_000 ? x : undefined; } catch { return undefined; } },
  set: (x?: { email: string; at: number }) => { try { if (x) localStorage.setItem('code-sent', JSON.stringify(x)); else localStorage.removeItem('code-sent'); } catch { /* private mode */ } },
};

/** Signing in or signing up, with a code from an email or, where emails can't be sent yet, a password. `done` runs once it worked. */
export function useEntry({ start = 'signUp', known = '', focus = true, ways = own, visiting, done }: { start?: How; known?: string; focus?: boolean; ways?: Ways; /** Only signs in, and leaves no trace on this device. */ visiting?: boolean; done: (how: How) => void }) {
  const { attempt } = useDialogs();
  const codes = useByCode();
  const [how, setHow] = useState(start);
  const [waiting, setWaiting] = useState(() => (visiting || known ? undefined : sent.get()));
  const [email, setEmail] = useState(known || waiting?.email || '');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [lost, setLost] = useState(false);
  const [busy, setBusy] = useState(false);
  const pill = useId();
  const typing = codes !== false && !!waiting, fresh = how === 'signUp' && !visiting;
  const left = useCountdown(typing ? waiting.at + 60_000 : 0);
  const run = async (job: () => Promise<How | undefined>) => {
    if (busy) return;
    setBusy(true);
    let end: How | undefined;
    const ok = await attempt(async () => { end = await job(); });
    setBusy(false);
    if (ok && end) done(end);
  };
  const send = async () => {
    await ways.send(email);
    const x = { email: email.trim(), at: Date.now() };
    if (!visiting) sent.set(x);
    setCode('');
    setWaiting(x);
    return undefined;
  };
  const take = (digits: string) => run(async () => {
    if (digits.length < DIGITS) throw new Error(`The code has ${DIGITS} digits.`);
    try { const made = await ways.code(waiting!.email, digits); sent.set(); return made ? 'signUp' : 'signIn'; } catch (e) { setCode(''); throw e; }
  });
  const go = () => (typing ? take(code) : run(async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Enter your email address.');
    if (codes ?? (await byCode())) return send();
    if (lost) {
      if (!code.trim()) throw new Error('Enter your recovery code.');
      if (password.length < 8) throw new Error('Use a password of at least 8 characters.');
      await ways.recover(email, code, password);
      return 'signIn';
    }
    if (fresh && password.length < 8) throw new Error('Use a password of at least 8 characters.');
    if (!password) throw new Error('Enter your password.');
    await ways.password(how, email, password);
    return how;
  }));
  const swap = (on: boolean) => { setLost(on); setCode(''); setPassword(''); };
  const tab = (k: How, label: string) => <button type="button" role="tab" aria-selected={how === k} className={how === k ? 'on' : ''} onClick={() => { setHow(k); if (lost) swap(false); }}>{how === k && <Pill id={pill} tone="surface" />}{label}</button>;
  return {
    busy, label: busy ? 'One moment…' : typing ? 'Continue' : codes ? 'Email me a code' : codes === undefined ? 'Continue' : lost ? 'Set the new password' : fresh ? 'Create account' : 'Sign in',
    form: <>
      {codes === false && !visiting && <div className="tabs2" role="tablist" aria-label="Account">{tab('signUp', 'New account')}{tab('signIn', 'Sign in')}</div>}
      <form id="account" className="unlock" noValidate onSubmit={(e) => { e.preventDefault(); void go(); }}>
        {typing ? <>
          <p className="code-to" role="status">We emailed a code to <b>{waiting.email}</b>. It works for {MINUTES} minutes. If you don’t see it, look in your spam folder.</p>
          <Field label="Code" name="code" className="field-input code-in" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]*" maxLength={DIGITS} autoFocus placeholder={'0'.repeat(DIGITS)} value={code} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, DIGITS); setCode(v); if (v.length === DIGITS && v !== code) void take(v); }} />
          <div className="code-acts"><button type="button" className="sec-link" disabled={busy || left > 0} onClick={() => void run(send)}>{left > 0 ? `Send it again in ${left} s` : 'Send it again'}</button><button type="button" className="sec-link" disabled={busy} onClick={() => { sent.set(); setWaiting(undefined); }}>Use another email</button></div>
        </> : <>
          <Field label="Email" type="email" name="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} autoFocus={focus && !known} value={email} onChange={(e) => setEmail(e.target.value)} hint={codes ? 'You get a code to sign in with. There’s no password to remember.' : undefined} />
          {codes === false && lost && <Field label="Recovery code" name="recovery" className="field-input code-rec" autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus maxLength={40} placeholder="XXXXX-XXXXX-XXXXX-XXXXX" value={code} onChange={(e) => setCode(e.target.value)} />}
          {codes === false && <Field key={lost ? 'new' : 'now'} label={lost ? 'New password' : 'Password'} type="password" name="password" autoComplete={fresh || lost ? 'new-password' : 'current-password'} autoFocus={focus && !!known && !lost} value={password} onChange={(e) => setPassword(e.target.value)}
            hint={lost || fresh ? 'At least 8 characters.' : undefined} />}
          {codes === false && !fresh && <div className="code-acts"><button type="button" className="sec-link" disabled={busy} onClick={() => swap(!lost)}>{lost ? 'Back to signing in' : 'Forgot your password?'}</button></div>}
          {lost && <p className="code-to">It’s the code you saved from Today or Settings. Without one, continue with Google if this is your Google address, or change your password in Settings on a device that’s still signed in.</p>}
        </>}
      </form>
    </>,
  };
}
/** Whole seconds until a moment, counting down. */
function useCountdown(to: number) {
  const [now, setNow] = useState(Date.now);
  const left = Math.max(0, Math.ceil((to - now) / 1000));
  useEffect(() => { setNow(Date.now()); if (to <= Date.now()) return; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [to]);
  return left;
}
/** What someone agrees to by making an account. */
export const Agree = () => <>By making an account you agree to the <Link to="/terms">terms</Link>. Accounts are for people aged 18 and over. <Link to="/privacy">How your data is kept</Link></>;

export function AccountDialog({ start, email }: { start?: How; email?: string }) {
  const { settings, piece } = useData();
  const { close, toast } = useDialogs();
  const entry = useEntry({ start, known: email, done: (how) => { close(); toast(how === 'signUp' ? 'Account created. Sign in on your other devices too.' : 'Signed in. Your wardrobe is on its way.'); void lacksCode().then((yes) => { if (yes) void make(); }); } });
  const make = useCodeMaker();
  return (
    <Modal kicker="Account" title="One wardrobe," accent="every device." sub="Sign in on your phone and on the website to keep them the same. Everything still works without a connection."
      foot={<><Button arrow type="submit" form="account" disabled={entry.busy}>{entry.label}</Button></>}>
      <div className="entry-google"><Google email={email} disabled={entry.busy} /><OrEmail /></div>
      {entry.form}
      {settings.sample ? <p className="data-note"><Icon name="info" /><span>The sample wardrobe is cleared first, with anything you added to it.</span></p>
        : piece.size > 0 && <p className="data-note"><Icon name="shield" /><span>What’s on this device is kept and joins your account.</span></p>}
      <p className="agree"><Agree /></p>
    </Modal>
  );
}

/** Makes a recovery code and shows it, this once. */
export function useCodeMaker() {
  const { attempt, open } = useDialogs();
  return () => attempt(async () => { const code = await newRecoveryCode(); open(<CodeDialog code={code} />); });
}
function CodeDialog({ code }: { code: string }) {
  const { attempt, close, toast } = useDialogs();
  const parts = code.match(/.{5}/g) ?? [code], text = parts.join('-');
  const note = `ClothCare recovery code\n\n${text}\n\nIt sets a new password once, together with your email address. Keep it private.\n`;
  const copy = () => attempt(async () => { await navigator.clipboard.writeText(text); toast('Copied. Paste it somewhere safe.'); });
  const save = () => attempt(async () => { if (native) await shareListing('ClothCare recovery code', note, []); else download('clothcare-recovery-code.txt', new Blob([note], { type: 'text/plain' })); });
  return (
    <Modal kicker="Recovery code" title="Keep this" accent="somewhere safe." sub="If you ever forget your password, this code lets you set a new one. ClothCare can’t show it again."
      foot={<><span /><Button onClick={close}>I’ve saved it</Button></>}>
      <p className="reccode" aria-label={`Your code: ${text}`}>{parts.map((p, i) => <span key={i} aria-hidden="true">{p}</span>)}</p>
      <div className="data-actions recacts"><Button tone="ink" onClick={() => void copy()}>Copy</Button><Button tone="outline" onClick={() => void save()}>{native ? 'Send to another app' : 'Save as a file'}</Button></div>
    </Modal>
  );
}
/** On Today, for an account that a forgotten password would lock. */
export function CodeRow() {
  const code = useRecovery(), make = useCodeMaker();
  if (!code || code.at || code.later) return null;
  return <div className="uprow"><button type="button" className="askrow turnrow" onClick={() => void make()}><Icon name="key" /><span><b>Save a recovery code.</b> It gets you back in if you forget your password</span><Icon name="arrow" /></button><IconButton icon="x" label="Not now" tone="ghost" onClick={code.putOff} /></div>;
}

export function LeaveDialog() {
  const { attempt, close, toast } = useDialogs();
  const [wipe, setWipe] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const ok = await attempt(() => leave(wipe));
    setBusy(false);
    if (ok) { close(); toast(wipe ? 'Signed out, and your wardrobe is off this device.' : 'Signed out. Your wardrobe is still on this device.'); }
  };
  return (
    <Modal size="sm" title="Sign out?" sub="Your account keeps its copy. Changes made here stop syncing until you sign in again." foot={<div className="mfoot-acts"><Button tone="ghost" onClick={close}>Cancel</Button><Button disabled={busy} onClick={() => void go()}>{busy ? 'One moment…' : 'Sign out'}</Button></div>}>
      <div className="autorow"><Toggle on={wipe} onChange={setWipe} label="Remove the wardrobe from this device" /><div className="autorow-txt"><strong>Remove the wardrobe from this device</strong><span>For a device you share or are giving away.</span></div></div>
    </Modal>
  );
}

function PasswordDialog({ email, first }: { email: string; first: boolean }) {
  const { attempt, close, toast } = useDialogs();
  const make = useCodeMaker();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const ok = await attempt(async () => { if (password.length < 8) throw new Error('Use a password of at least 8 characters.'); await changePassword(password); });
    setBusy(false);
    if (ok) { close(); toast(first ? 'Password saved. You can use it or Google.' : 'Password changed. Your old recovery code has ended, so here’s a new one.'); if (!first) void make(); }
  };
  return (
    <Modal size="sm" title={first ? 'Set a password' : 'New password'} sub={first ? 'You sign in with Google. With a password, your email works too.' : undefined} foot={<div className="mfoot-acts"><Button tone="ghost" onClick={close}>Cancel</Button><Button type="submit" form="password" disabled={busy}>{busy ? 'One moment…' : first ? 'Save password' : 'Change password'}</Button></div>}>
      <form id="password" className="unlock" onSubmit={(e) => { e.preventDefault(); if (!busy) void go(); }}>
        <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
        <Field label="New password" type="password" name="password" autoComplete="new-password" autoFocus value={password} hint="At least 8 characters." onChange={(e) => setPassword(e.target.value)} />
      </form>
    </Modal>
  );
}

/** The account part of Settings. */
export function AccountCard() {
  const account = useAccount();
  const { settings } = useData();
  const { open, attempt, confirm, toast } = useDialogs();
  const codes = useByCode(), code = useRecovery(), make = useCodeMaker();
  if (account === undefined) return null;
  if (!account) return (
    <section className="scard" id="account-card">
      <div className="scard-head"><h3>Account and sync</h3><Badge>Optional</Badge></div>
      <p className="data-desc">Use one wardrobe on your phone and on the website. Changes show up on the other within seconds.</p>
      <div className="data-actions">{codes ? <Button tone="ink" onClick={() => open(<AccountDialog />)}>Sign in or make an account</Button> : <><Button tone="ink" onClick={() => open(<AccountDialog />)}>Create an account</Button><Button tone="outline" onClick={() => open(<AccountDialog start="signIn" />)}>Sign in</Button></>}</div>
    </section>
  );
  const remove = async () => {
    if (!(await confirm({ title: 'Delete your account?', body: 'The account and its copy of your wardrobe are deleted for good, and your other devices stop syncing. The wardrobe on this device stays.', action: 'Delete account', danger: true }))) return;
    if (await attempt(closeAccount)) toast('Your account is deleted. Your wardrobe is still on this device.');
  };
  const renew = async (old: string | null) => { if (!old || await confirm({ title: 'Make a new code?', body: 'The one you have stops working.', action: 'Make a new code' })) void make(); };
  const { state, email, google, reason } = account;
  const why = settings.sample ? 'The sample wardrobe stays on this device. Syncing starts once you clear it.' : { idle: 'Your wardrobe is the same on every device you’re signed in on.', busy: 'Bringing your devices together.', offline: 'Your account can’t be reached. Everything works, and changes sync once you’re back.', again: 'Your sign-in has run out. Nothing is lost.', stuck: reason }[state];
  return (
    <section className="scard" id="account-card">
      <div className="scard-head"><h3>Account and sync</h3><Badge tone={{ idle: 'clean', busy: 'accent', offline: 'butter', again: 'dirty', stuck: 'dirty' }[state] as 'clean'} dot>{settings.sample ? 'Paused' : state === 'offline' ? 'Offline' : syncText(account)}</Badge></div>
      <p className="data-desc"><b>{email}</b>{google && ' through Google'}<br />{why}</p>
      <div className="data-actions">
        {state === 'again' ? <Button tone="ink" onClick={() => open(<AccountDialog start="signIn" email={email} />)}>Sign in again</Button> : <Button tone="ink" disabled={state === 'busy'} onClick={() => void syncNow()}>Sync now</Button>}
        <Button tone="outline" onClick={() => open(<LeaveDialog />)}>Sign out</Button>
      </div>
      {code && <div className="autorow recrow"><div className="autorow-txt"><strong>Recovery code</strong><span>{code.at ? `Made ${dayMonthYear(toDay(new Date(code.at)))}. It sets a new password if you forget yours.` : 'None yet. Without one, a forgotten password can’t be reset.'}</span></div><Button size="sm" tone={code.at ? 'outline' : 'ink'} onClick={() => void renew(code.at)}>{code.at ? 'New code' : 'Make one'}</Button></div>}
      <div className="scard-foot">{codes ? <span /> : <button type="button" className="sec-link" onClick={() => open(<PasswordDialog email={email} first={google} />)}>{google ? 'Set a password' : 'Change password'}</button>}<button type="button" className="danger-link" onClick={() => void remove()}>Delete account</button></div>
    </section>
  );
}
