import { Navigate } from 'react-router';
import { today } from '../data/days';
import { health } from '../data/stats';
import { AccountDialog, LeaveDialog, syncText } from '../components/account';
import { BackupDialog } from '../components/dialogs';
import { useDialogs } from '../components/dialog';
import { Avatar, Page } from '../components/shell';
import { Bar, Head, MenuRow } from '../components/ui';
import { dayMonthYear, inDays, plural } from '../lib/format';
import { toDay } from '../data/days';
import { useAccount } from '../lib/account';
import { useAi } from '../lib/ai';
import { useData, useWide } from '../lib/store';

export default function More() {
  const d = useData();
  const wide = useWide();
  const { open } = useDialogs();
  const account = useAccount();
  const smart = useAi();
  if (wide) return <Navigate to="/" replace />;
  const h = health(d.pieces, d.wears, today());
  const trip = d.trips.find((t) => t.end >= today());
  const { name, place, lastBackup } = d.settings;
  const photos = d.entries.filter((e) => e.photo).length;
  const wants = d.wishes.filter((p) => !p.wish!.passed).length;
  return (
    <Page slug="more" title="More">
      <Head kicker={[place?.name, name].filter(Boolean).join(' · ') || 'Your wardrobe'} title="More" accent="for you."><Avatar name={name} /></Head>
      {d.pieces.length > 0 && <section className="healthcard"><div><span className="kicker">Wardrobe health</span><p>{h.unworn.length ? `${plural(h.unworn.length, 'piece')} not worn this past year.` : 'Nothing has been left hanging.'}</p></div><strong>{h.percent}%</strong><div className="sb-bar"><Bar value={h.percent} /></div></section>}
      <div className="rows"><MenuRow icon="sparkles" label="Outfits" detail={plural(d.outfits.length, 'look')} to="/outfits" />{smart && <MenuRow icon="chat" label="Ask what to wear" detail="Or say what you wore" to="/ideas/ask" />}<MenuRow icon="shuffle" label="Shuffle" detail="A look from what’s clean" to="/shuffle" /><MenuRow icon="wand" label="Ideas" detail={d.settings.challenge ? 'A challenge is on' : 'Pictures, capsules and season swap'} to="/ideas" /><MenuRow icon="camera" label="Outfit diary" detail={photos ? `${plural(photos, 'photo')} of what you wore` : 'A photo of what you wore'} to="/diary" /><MenuRow icon="plane" label="Trips" detail={trip ? `${trip.name || trip.city}, ${inDays(trip.start).toLowerCase()}` : 'Looks and packing lists'} to="/trips" /><MenuRow icon="bag" label="Wishlist" detail={wants ? `${plural(wants, 'thing')} you’re thinking about` : 'Weigh it up before you buy'} to="/wishlist" /><MenuRow icon="chart" label="Insights" detail="Wears, costs and care" to="/insights" /><MenuRow icon="give" label="Let it go" detail={h.unworn.length ? `${plural(h.unworn.length, 'piece')} not worn in 12 months` : 'What left your wardrobe'} to="/let-go" /></div>
      <div className="rows">{account ? <MenuRow icon="sync" label="Account" detail={`${account.email} · ${syncText(account)}`} to="/settings#account" /> : <MenuRow icon="sync" label="Account and sync" detail="One wardrobe on every device" onClick={() => open(<AccountDialog />)} />}<MenuRow icon="key" label="AI features" detail={smart ? `${smart.provider.name} is on` : 'With your own key'} to="/settings/ai" /><MenuRow icon="link" label="Claude and other assistants" detail="Ask about your wardrobe" to="/connect" /><MenuRow icon="settings" label="Settings" detail="Profile, appearance, categories" to="/settings" /><MenuRow icon="export" label="Backup" detail={lastBackup ? `Last saved ${dayMonthYear(toDay(new Date(lastBackup)))}` : 'Nothing saved yet'} onClick={() => open(<BackupDialog />)} />{account && <MenuRow icon="leave" label="Sign out" detail="Your account keeps its copy" onClick={() => open(<LeaveDialog />)} />}</div>
    </Page>
  );
}
