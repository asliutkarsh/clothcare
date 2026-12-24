import { useId, useState } from 'react';
import { Link } from 'react-router';
import { changePassword, closeAccount, enterAccount, leave, syncNow, useAccount } from '../lib/account';
import { useData } from '../lib/store';
import { Modal, useDialogs } from './dialog';
import { Pill } from './motion';
import { Badge, Button, Field, Icon, Toggle } from './ui';

type Account = NonNullable<ReturnType<typeof useAccount>>;
/** How syncing is going, in a few words. */
export const syncText = ({ state, at }: Account) => ({ busy: 'Syncing…', offline: 'Offline, syncs later', again: 'Sign in again', stuck: 'Sync paused', idle: at ? 'Synced' : 'Getting ready…' })[state];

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
          hint={fresh ? 'At least 8 characters. Keep it safe: a forgotten password can’t be reset by email yet.' : 'Forgot it? You can set a new one in Settings on a device that’s still signed in.'} />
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
      {entry.form}
      {settings.sample ? <p className="data-note"><Icon name="info" /><span>The sample wardrobe is cleared first, with anything you added to it.</span></p>
        : piece.size > 0 && <p className="data-note"><Icon name="shield" /><span>What’s on this device is kept and joins your account.</span></p>}
    </Modal>
  );
}

function LeaveDialog() {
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

function PasswordDialog({ email }: { email: string }) {
  const { attempt, close, toast } = useDialogs();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const ok = await attempt(async () => { if (password.length < 8) throw new Error('Use a password of at least 8 characters.'); await changePassword(password); });
    setBusy(false);
    if (ok) { close(); toast('Password changed.'); }
  };
  return (
    <Modal size="sm" title="New password" foot={<div className="mfoot-acts"><Button tone="ghost" onClick={close}>Cancel</Button><Button type="submit" form="password" disabled={busy}>{busy ? 'One moment…' : 'Change password'}</Button></div>}>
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
  const { state, email, reason } = account;
  const why = settings.sample ? 'The sample wardrobe stays on this device. Syncing starts once you clear it.' : { idle: 'Your wardrobe is the same on every device you’re signed in on.', busy: 'Bringing your devices together.', offline: 'Your account can’t be reached. Everything works, and changes sync once you’re back.', again: 'Your sign-in has run out. Nothing is lost.', stuck: reason }[state];
  return (
    <section className="scard" id="account-card">
      <div className="scard-head"><h3>Account and sync</h3><Badge tone={{ idle: 'clean', busy: 'accent', offline: 'butter', again: 'dirty', stuck: 'dirty' }[state] as 'clean'} dot>{settings.sample ? 'Paused' : state === 'offline' ? 'Offline' : syncText(account)}</Badge></div>
      <p className="data-desc"><b>{email}</b><br />{why}</p>
      <div className="data-actions">
        {state === 'again' ? <Button tone="ink" onClick={() => open(<AccountDialog start="signIn" email={email} />)}>Sign in again</Button> : <Button tone="ink" disabled={state === 'busy'} onClick={() => void syncNow()}>Sync now</Button>}
        <Button tone="outline" onClick={() => open(<LeaveDialog />)}>Sign out</Button>
      </div>
      <div className="scard-foot"><button type="button" className="sec-link" onClick={() => open(<PasswordDialog email={email} />)}>Change password</button><button type="button" className="danger-link" onClick={() => void remove()}>Delete account</button></div>
    </section>
  );
}
