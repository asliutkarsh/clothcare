import { useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { changePassword, closeAccount, enterAccount, leave, syncNow, useAccount } from '../lib/account';
import { onReturn, toGoogle } from '../lib/google';
import { useData } from '../lib/store';
import { Modal, useDialogs } from './dialog';
import { Pill } from './motion';
import { Badge, Button, Field, Icon, Toggle } from './ui';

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
/** Signing in or signing up. `enter` does it, and `done` runs once it worked. */
export function useEntry({ start = 'signUp', known = '', focus = true, enter = enterAccount, done }: { start?: How; known?: string; focus?: boolean; enter?: (how: How, email: string, password: string) => Promise<void>; done: (how: How) => void }) {
  const { attempt } = useDialogs();
  const [how, setHow] = useState(start);
  const [email, setEmail] = useState(known);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const pill = useId();
  const fresh = how === 'signUp';
  const go = async () => {
    setBusy(true);
    const ok = await attempt(async () => {
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Enter your email address.');
      if (fresh && password.length < 8) throw new Error('Use a password of at least 8 characters.');
      if (!password) throw new Error('Enter your password.');
      await enter(how, email, password);
    });
    setBusy(false);
    if (ok) done(how);
  };
  const tab = (k: How, label: string) => <button type="button" role="tab" aria-selected={how === k} className={how === k ? 'on' : ''} onClick={() => setHow(k)}>{how === k && <Pill id={pill} tone="surface" />}{label}</button>;
  return {
    busy, label: busy ? 'One moment…' : fresh ? 'Create account' : 'Sign in',
    form: <>
      <div className="tabs2" role="tablist" aria-label="Account">{tab('signUp', 'New account')}{tab('signIn', 'Sign in')}</div>
      <form id="account" className="unlock" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void go(); }}>
        <Field label="Email" type="email" name="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} autoFocus={focus && !known} value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Password" type="password" name="password" autoComplete={fresh ? 'new-password' : 'current-password'} autoFocus={focus && !!known} value={password} onChange={(e) => setPassword(e.target.value)}
          hint={fresh ? 'At least 8 characters. Keep it safe: it can’t be reset by email yet.' : 'Forgot it? If this is your Google address, continue with Google instead.'} />
      </form>
    </>,
  };
}

export function AccountDialog({ start, email }: { start?: How; email?: string }) {
  const { settings, piece } = useData();
  const { close, toast } = useDialogs();
  const entry = useEntry({ start, known: email, done: (how) => { close(); toast(how === 'signUp' ? 'Account created. Sign in on your other devices too.' : 'Signed in. Your wardrobe is on its way.'); } });
  return (
    <Modal kicker="Account" title="One wardrobe," accent="every device." sub="Sign in on your phone and on the website to keep them the same. Everything still works without a connection."
      foot={<><Link className="mfoot-note" to="/privacy">How your data is kept</Link><Button arrow type="submit" form="account" disabled={entry.busy}>{entry.label}</Button></>}>
      <div className="entry-google"><Google email={email} disabled={entry.busy} /><OrEmail /></div>
      {entry.form}
      {settings.sample ? <p className="data-note"><Icon name="info" /><span>The sample wardrobe is cleared first, with anything you added to it.</span></p>
        : piece.size > 0 && <p className="data-note"><Icon name="shield" /><span>What’s on this device is kept and joins your account.</span></p>}
    </Modal>
  );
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
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const ok = await attempt(async () => { if (password.length < 8) throw new Error('Use a password of at least 8 characters.'); await changePassword(password); });
    setBusy(false);
    if (ok) { close(); toast(first ? 'Password saved. You can use it or Google.' : 'Password changed.'); }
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
  if (account === undefined) return null;
  if (!account) return (
    <section className="scard" id="account-card">
      <div className="scard-head"><h3>Account and sync</h3><Badge>Optional</Badge></div>
      <p className="data-desc">Use one wardrobe on your phone and on the website. Changes show up on the other within seconds.</p>
      <div className="data-actions"><Button tone="ink" onClick={() => open(<AccountDialog />)}>Create an account</Button><Button tone="outline" onClick={() => open(<AccountDialog start="signIn" />)}>Sign in</Button></div>
    </section>
  );
  const remove = async () => {
    if (!(await confirm({ title: 'Delete your account?', body: 'The account and its copy of your wardrobe are deleted for good, and your other devices stop syncing. The wardrobe on this device stays.', action: 'Delete account', danger: true }))) return;
    if (await attempt(closeAccount)) toast('Your account is deleted. Your wardrobe is still on this device.');
  };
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
      <div className="scard-foot"><button type="button" className="sec-link" onClick={() => open(<PasswordDialog email={email} first={google} />)}>{google ? 'Set a password' : 'Change password'}</button><button type="button" className="danger-link" onClick={() => void remove()}>Delete account</button></div>
    </section>
  );
}
