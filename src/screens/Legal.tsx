import { useEffect, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { SiteLinks } from '../components/foot';
import { Brand } from '../components/shell';
import { IconButton, useBack } from '../components/ui';
import { code, contact, open, owner, updated } from '../lib/site';

type Part = [title: string, text: ReactNode[], id?: string];
const Owner = () => <a href={owner.url} rel="noreferrer">{owner.name}</a>;
const Mail = () => <a href={`mailto:${contact}`}>{contact}</a>;
const Issues = () => <a href={`${code}/issues`} rel="noreferrer">an issue on GitHub</a>;

const privacy: Part[] = [
  ['Who runs ClothCare', [<>ClothCare is made and run by <Owner />, who is responsible for the data described here and answers questions about it. <a href="#contact">How to get in touch</a></>]],
  ['Without an account', ['Your clothes, photos, outfits, calendar and trips stay on your device. Nobody else can see them, and that includes whoever makes ClothCare.', 'Clearing the site’s data or removing the app deletes them, so save a backup now and then.']],
  ['With an account', ['Your wardrobe is also kept in your account, so your other devices can show it. That covers everything you enter, your photos, and the email address you sign in with. Your password and your recovery code are kept only in a scrambled form that can’t be turned back. The address is used to sign you in, and for nothing else.', 'It is stored by Supabase in Ireland, encrypted on the way there and on their disks. Only someone signed in as you can open it through ClothCare. Whoever runs the service could technically read it, so don’t keep anything secret in your notes.', 'It isn’t sold, shared or used for advertising.']],
  ['The website itself', ['Cloudflare hosts the website and the Android download. Like any host, it sees your internet address and which page you ask for, and uses that to deliver the page and to keep attacks away. ClothCare keeps no list of visitors.']],
  ['Children', ['Accounts are for people aged 18 and over. If you’re younger, use ClothCare without an account, so your wardrobe stays on your device.', <>If you think a child has made an account, <a href="#contact">say so</a> and it will be deleted.</>]],
  ['If you use Google to sign in', ['Google tells ClothCare your name, your email address and where your profile picture is. ClothCare uses the address to find your account and suggests your first name. It can’t see anything else in your Google account, and Google isn’t told what’s in your wardrobe.', 'Google knows that you signed in here. If your account had a password before, it stops working, because Google has now shown the address is yours.']],
  ['With Claude or another assistant', ['Only if you connect one, and only after you say yes on a ClothCare page. It can then read your clothes, photos, looks, calendar, trips, name and town, and it can add and change things. It can’t delete clothes or photos, open the photos in your outfit diary, change how you sign in or close your account.', 'What it reads goes to the company that runs it, and their privacy terms apply there. ClothCare’s own part keeps no copy. You can disconnect it at any time, and that takes effect straight away.']],
  ['With the AI features', ['They are off until you add a key of your own from Google, Anthropic, OpenAI, OpenCode, Microsoft or Cloudflare. The key is kept in this browser’s or this app’s own storage. It isn’t put in your account, in a backup or on your other devices. “Delete everything” removes it, and so does taking your wardrobe off this device.', 'Something is sent only when you press a button that asks for it. That is the photo you ask about, or the names, categories, colours and fabrics of your clothes, how clean they are, whether they need mending, what you wore lately and the temperature outside. To find what you’re wearing, small pictures of your clothes go along. Your name, email address, town, prices and notes don’t.', 'It goes to the company whose key you use, and their terms say what they do with it. OpenAI, Azure, OpenCode and Cloudflare don’t answer web pages, so on the website the key and the question pass through ClothCare’s address on the way. It hands them on without keeping or writing down either. The Android app talks to all of them directly.']],
  ['The weather', ['If you set a town, its name and position go to Open-Meteo to get a forecast. Nothing about your wardrobe goes with them.']],
  ['Photos, reminders and the widget', ['Backgrounds are cleaned and colours are read on your device. Photos aren’t sent anywhere for that.', 'A picture you use for a look is only looked at on your device, and isn’t kept.', 'What you share to ClothCare from another app stays on your device until you save it. Links aren’t opened: only the text the other app sent is read.', 'The Android app’s daily reminder is written and scheduled on your phone, and only if you switch it on. If you add the widget, today’s look can be seen by anyone who sees your home screen.']],
  ['New versions of the Android app', ['Once a day the Android app asks this website whether there’s a newer version. Nothing about you or your wardrobe goes with the question. It downloads one only when you choose to, and you can switch the looking off in Settings.']],
  ['No tracking', ['ClothCare has no ads, no analytics and no cookies. It uses your browser’s storage to keep your wardrobe, your settings and your sign-in.']],
  ['Taking it with you, or deleting it', ['“Save a backup” in Settings gives you everything in one file.', '“Delete everything” empties your wardrobe here and in your account. “Delete account” removes the account itself, with every record and photo in it, straight away.']],
  ['Questions and complaints', [contact ? <>Write to <Mail /> to ask what’s kept about you, to have it corrected or deleted, or to complain about how your data is handled. If the answer doesn’t help, you can also go to the data protection authority where you live.</>
    : <>Open <Issues /> to ask a question or to complain about how your data is handled. Issues are public, so leave out anything private and say that you’d like to talk privately. If the answer doesn’t help, you can also go to the data protection authority where you live.</>, 'You can see, correct, save and delete everything yourself in the app, at any time.'], 'contact'],
  ['When this page changes', [<>The date at the top changes with it, and anything that matters is in the notes of that version. <a href={`${code}/commits/main/src/screens/Legal.tsx`} rel="noreferrer">Earlier versions</a> stay readable on GitHub.</>]],
];

const terms: Part[] = [
  ['In short', [<>ClothCare is a free wardrobe app, made and run by <Owner />. Using it means you agree to what’s on this page. What happens with your data is on the <Link to="/privacy">privacy page</Link>.</>]],
  ['Who can use it', ['Anyone can use ClothCare without an account. To make an account you have to be 18 or over.']],
  ['Your clothes are yours', ['Everything you add stays yours. With an account, you let ClothCare store it and show it on your devices and to assistants you connect. It isn’t used for anything else.', 'Only add photos you’re allowed to use.']],
  ['What isn’t allowed', ['Don’t try to get into someone else’s account or data. Don’t break or overload the service, or get around its limits. Don’t use it to store or pass on anything illegal, or as storage for things that aren’t a wardrobe. Don’t pretend to be ClothCare.', 'An account used for any of that can be closed. If it’s possible, you’ll hear about it first, so you can save your wardrobe.', <>If you find a security problem, please <a href={`${code}/security/policy`} rel="noreferrer">report it</a>. Looking at your own account to find one is fine.</>]],
  ['No guarantees', ['ClothCare is free, and offered as it is. It can be down, change or go wrong, and something could be lost. Save a backup of what you wouldn’t want to lose.', 'Looks, laundry loads, prices and anything an AI fills in are suggestions. Check the care label before you wash.', 'As far as the law allows, whoever runs ClothCare isn’t liable for damage that comes from using it. This doesn’t take away rights you have by law.']],
  ['Other companies', ['Signing in with Google, an assistant you connect and an AI you add a key for each have their own terms. What an AI company charges for your key is between you and them.']],
  ['If ClothCare stops', ['If accounts or the website are ever shut down, that’s announced on the website and in the app’s release notes at least 30 days ahead, unless something makes that impossible. You can save a backup until then, and after that the accounts are deleted.', <>The Android app keeps working on your phone without an account. The code is also <a href={code} rel="noreferrer">open</a>, so anyone can run their own copy and open a backup in it.</>]],
  ['Leaving', ['You can stop at any time. “Delete account” in Settings removes your account and everything in it.']],
  ['The code', [<>ClothCare’s code is under the <a href={`${code}/blob/main/LICENSE`} rel="noreferrer">MIT licence</a>, which covers what you may do with it. This page is about the website, the app and accounts.</>]],
  ['Changes and contact', [<>When this page changes, the date at the top does too. If it matters to you, it’s in the notes of that version. Questions? <Link to="/privacy#contact">Get in touch</Link>.</>]],
];

/** A page anyone can read, with or without a wardrobe. It's also saved as plain HTML, see scripts/prerender.mjs. */
function Legal({ at, kicker, title, accent, parts }: { at: '/privacy' | '/terms'; kicker: string; title: string; accent: string; parts: Part[] }) {
  const back = useBack('/');
  const { hash } = useLocation();
  useEffect(() => { document.title = open[at].title; }, [at]);
  useEffect(() => { const to = hash && document.getElementById(hash.slice(1)); if (to) to.scrollIntoView(); else scrollTo(0, 0); }, [at, hash]);
  return (
    <div className="legal">
      <header className="legal-top"><IconButton icon="back" label="Back" tone="ghost" onClick={back} /><Link to="/" aria-label="ClothCare"><Brand /></Link></header>
      <main id="main">
        <div className="legal-head"><div className="kicker">{kicker}</div><h1>{title} <em>{accent}</em></h1><p>Last updated {updated}</p></div>
        <div className="prose">{parts.map(([name, text, id]) => <section key={name} id={id}><h2>{name}</h2>{text.map((t, i) => <p key={i}>{t}</p>)}</section>)}</div>
      </main>
      <footer><SiteLinks /><p>© 2026 ClothCare</p></footer>
    </div>
  );
}
export const Privacy = () => <Legal at="/privacy" kicker="Privacy" title="Your clothes are" accent="your business." parts={privacy} />;
export const Terms = () => <Legal at="/terms" kicker="Terms of use" title="Fair on you," accent="fair on us." parts={terms} />;
