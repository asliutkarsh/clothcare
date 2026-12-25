import { Page } from '../components/shell';
import { Head } from '../components/ui';

const parts: [string, string[]][] = [
  ['Without an account', ['Your clothes, photos, outfits, calendar and trips stay on your device. Nobody else can see them, and that includes the people who make ClothCare.', 'Clearing the site’s data or removing the app deletes them, so save a backup now and then.']],
  ['With an account', ['Your wardrobe is also kept in your account, so your other devices can show it. That covers everything you enter, your photos, and the email address you sign in with.', 'It is stored by Supabase in Ireland, encrypted on the way there and on their disks. Only someone signed in as you can open it through ClothCare. Whoever runs the service could technically read it, so don’t keep anything secret in your notes.', 'It isn’t sold, shared or used for advertising.']],
  ['If you use Google to sign in', ['Google tells ClothCare your name, your email address and where your profile picture is. ClothCare uses the address to find your account and suggests your first name. It can’t see anything else in your Google account, and Google isn’t told what’s in your wardrobe.', 'Google knows that you signed in here. If your account had a password before, it stops working, because Google has now shown the address is yours. You can set a new one in Settings.']],
  ['With Claude or another assistant', ['Only if you connect one, and only after you say yes on a ClothCare page. It can then read your clothes, photos, looks, calendar, trips, name and town, and it can add and change things. It can’t delete clothes or photos, open the photos in your outfit diary, change your password or close your account.', 'What it reads goes to the company that runs it, and their privacy terms apply there. ClothCare’s own part keeps no copy. You can disconnect it at any time, and that takes effect straight away.']],
  ['The weather', ['If you set a town, its name and position go to Open-Meteo to get a forecast. Nothing about your wardrobe goes with them.']],
  ['Photos, reminders and the widget', ['Backgrounds are cleaned and colours are read on your device. Photos aren’t sent anywhere for that.', 'A picture you use for a look is only looked at on your device, and isn’t kept.', 'What you share to ClothCare from another app stays on your device until you save it. Links aren’t opened: only the text the other app sent is read.', 'The Android app’s daily reminder is written and scheduled on your phone, and only if you switch it on. If you add the widget, today’s look can be seen by anyone who sees your home screen.']],
  ['No tracking', ['ClothCare has no ads and no analytics.']],
  ['Taking it with you, or deleting it', ['“Save a backup” in Settings gives you everything in one file.', '“Delete everything” empties your wardrobe here and in your account. “Delete account” removes the account itself, with every record and photo in it, straight away.']],
];

export default function Privacy() {
  return (
    <Page slug="privacy" title="Privacy" back={{ to: '/settings', label: 'Privacy' }}>
      <Head kicker="Privacy" title="Your clothes are" accent="your business." />
      <div className="prose">{parts.map(([title, text]) => <section key={title}><h2>{title}</h2>{text.map((t) => <p key={t}>{t}</p>)}</section>)}</div>
    </Page>
  );
}
