import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useDialogs } from '../components/dialog';
import { land, tripBack } from '../lib/google';

/** Google sends people back here. It finishes the sign-in and goes on to wherever they were. */
export default function SignedIn() {
  const [q] = useSearchParams();
  const go = useNavigate();
  const { attempt, toast } = useDialogs();
  const once = useRef(false);
  useEffect(() => {
    document.title = 'Signing in · ClothCare';
    if (once.current) return;
    once.current = true;
    const trip = tripBack();
    if (!trip) { void go('/', { replace: true }); return; }
    const { to, visiting } = trip;
    void attempt(async () => {
      const user = await land(visiting, q);
      if (!user) toast('You weren’t signed in. Nothing has changed.');
      else if (!visiting && to.startsWith('/start')) return void go('/start', { replace: true, state: { arriving: true, name: user.name } });
      else if (!visiting) toast(`Signed in as ${user.email}.`);
      void go(to, { replace: true });
    }).then((ok) => { if (!ok) void go(to, { replace: true }); });
  }, []);
  return <div className="allow"><main className="allow-in" id="main"><div className="start-says" aria-live="polite"><h1>One <em>moment.</em></h1><p>Signing you in.</p></div></main></div>;
}
