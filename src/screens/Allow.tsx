import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Google, OrEmail } from '../components/account';
import { useDialogs } from '../components/dialog';
import { Brand } from '../components/shell';
import { Button, Field, Icon } from '../components/ui';
import { answerRequest, readRequest, visit, type Request } from '../lib/cloud';

/** Where an address leads, in words. A name can be made up, but this is where the answer really goes. */
function destination(back: string) {
  try {
    const u = new URL(back);
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) return { host: 'an app on this computer', local: true };
    return /^https?:$/.test(u.protocol) ? { host: u.hostname, local: false } : { host: 'an app on this device', local: true };
  } catch { return { host: 'an unknown place', local: false }; }
}

/** An assistant asks to use a wardrobe. Supabase sends people here, and the answer goes back to the assistant. */
export default function Allow() {
  const [q] = useSearchParams();
  const id = q.get('authorization_id') ?? '';
  const { attempt } = useDialogs();
  const [ask, setAsk] = useState<Request>();
  const [busy, setBusy] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const read = () => attempt(async () => {
    const r: Request = id ? await readRequest(id) : { kind: 'gone' };
    setAsk(r);
    if (r.kind === 'agreed') location.replace(r.to);
  });
  useEffect(() => { document.title = 'Connect an assistant · ClothCare'; void read(); }, [id]);
  const run = (what: string, job: () => Promise<unknown>) => { setBusy(what); void attempt(job).then((ok) => { if (!ok) setBusy(''); }); };
  const answer = (yes: boolean) => run(yes ? 'yes' : 'no', async () => { location.assign(await answerRequest(id, yes)); });
  const enter = () => run('enter', async () => {
    if (!email.trim() || !password) throw new Error('Enter your email and password.');
    await visit(email, password);
    await read();
    setBusy('');
  });
  const to = ask?.kind === 'ask' ? destination(ask.back) : undefined;
  return (
    <div className="allow">
      <main className="allow-in" id="main">
        <Brand />
        {!ask || ask.kind === 'agreed' ? <div className="start-says" aria-live="polite"><h1>One <em>moment.</em></h1><p>{ask ? 'Taking you back.' : 'Reading the request.'}</p></div>
          : ask.kind === 'gone' ? <><div className="start-says"><h1>This request has <em>run out.</em></h1><p>They only last a few minutes. Go back to your assistant and connect again.</p></div><p className="start-note"><Link to="/connect">How connecting works</Link></p></>
            : ask.kind === 'signed-out' ? <>
              <div className="start-says"><div className="kicker">Connect an assistant</div><h1>First, <em>sign in.</em></h1><p>Use your ClothCare account. The assistant never sees your password.</p></div>
              <form className="start-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) enter(); }}>
                <Google request={id} disabled={!!busy} />
                <OrEmail />
                <Field label="Email" type="email" name="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} />
                <Field label="Password" type="password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                <Button size="lg" arrow type="submit" disabled={!!busy}>{busy ? 'One moment…' : 'Sign in'}</Button>
              </form>
              <p className="start-note">No account yet? Open <Link to="/">ClothCare</Link>, make one there, then connect again. Signing in here doesn’t change the wardrobe on this device.</p>
            </> : <>
              <div className="start-says"><div className="kicker">Connect an assistant</div><h1>Let {ask.app} use <em>your wardrobe?</em></h1></div>
              <div className="allow-to"><Icon name={to!.local ? 'info' : 'link'} /><span>The answer goes to <b>{to!.host}</b>. Only allow it if that’s where you just came from.</span></div>
              <ul className="allow-can">
                <li data-can="true"><Icon name="check" />See your clothes, photos, looks, calendar and trips</li>
                <li data-can="true"><Icon name="check" />Add pieces, plan and log looks, and change details</li>
                <li data-can="false"><Icon name="x" />Not delete clothes or photos, change your password or close your account</li>
              </ul>
              <div className="allow-acts"><Button size="lg" tone="outline" disabled={!!busy} onClick={() => answer(false)}>Don’t allow</Button><Button size="lg" disabled={!!busy} onClick={() => answer(true)}>{busy === 'yes' ? 'One moment…' : 'Allow'}</Button></div>
              <p className="start-note">Signed in as {ask.email}. You can disconnect it any time in Settings.</p>
            </>}
      </main>
    </div>
  );
}
