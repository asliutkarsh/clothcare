import './landing.css';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { SiteLinks } from '../components/foot';
import { Brand } from '../components/shell';
import { Badge, Icon } from '../components/ui';
import { careLabel } from '../lib/format';
import { apk, enter as passed } from '../lib/front';
import { code, open } from '../lib/site';
import { applyTheme, savedTheme } from '../lib/native';
import { perform, type Stage } from './scenes';
import { photographed, Shot, type ShotName } from './shots';

const PRICE = 248, WEARS = 48, STITCHES = 60;
export const eachAfter = (wears: number) => { const n = PRICE / Math.max(1, wears); return `$${n >= 100 ? Math.round(n) : n.toFixed(2)}`; };

const hung: [ShotName, string, string, 'regular' | 'tall' | 'short'][] = [
  ['jacket', 'Denim Jacket', 'Clean, worn 22 times', 'regular'], ['cardigan', 'Red Cardigan', 'Clean, worn 14 times', 'tall'], ['loafers', 'Penny Loafers', 'Clean, worn 7 times', 'short'], ['oxford', 'Oxford Shirt', 'Needs pressing', 'regular'], ['slip', 'Printed Slip', 'In the wash', 'tall'],
  ['jeans', 'Straight Jeans', 'Clean, worn 39 times', 'regular'], ['boots', 'Chelsea Boots', 'Clean, worn 26 times', 'short'], ['tee', 'Pink Tee', 'In the wash', 'regular'],
];
const days: [string, ShotName, string, string][] = [['Mon', 'desk', 'Clean Desk', '14°, dry'], ['Tue', 'museum', 'Museum Morning', '12°, cloudy'], ['Wed', 'frost', 'First Frost', '3°, clear'], ['Thu', 'coffee', 'Slow Coffee', '17°, sunny'], ['Fri', 'harbour', 'Harbour Walk', '11°, windy'], ['Sat', 'late', 'Late Table', '15°, clear']];
const basket: [ShotName, string, string, 'clean' | 'press' | 'dirty'][] = [['cardigan', 'Red Cardigan', 'Tops · Hand wash, dry flat', 'clean'], ['oxford', 'Oxford Shirt', 'Tops · 40°, iron while damp', 'press'], ['denim', 'Straight Jeans', 'Bottoms · 30° inside out', 'dirty']];
const extras: [string, string, ShotName][] = [
  ['Add the whole pile', 'Choose sixty photos and get sixty pieces. Clear photos have their colour filled in for you, and one tap cleans every background.', 'denim'], ['Wishlist', 'Before you buy it, see what you own that’s like it, what it goes with and what each wear would cost.', 'sneakers'], ['Lent or in repair', 'Note who has it or where it is. Your suggestions leave it out until it’s back.', 'trench'],
  ['Ask Claude', 'Connect the assistant you already use. Ask what to wear tomorrow, or have it plan your whole week.', 'oxford'], ['Trips', 'Plan a look for each day away and the packing list writes itself.', 'bag'], ['Let it go', 'See what you haven’t worn in a year. Sell it or give it away, and keep the record of what it cost you.', 'tee'], ['Recap', 'Your month or your year in clothes, told as a short story you can share.', 'coffee'],
  ['Clean backgrounds', 'Photographed against a plain wall? Lift the piece off it, so your whole wardrobe matches.', 'cream'], ['On every device', 'Sign in on your phone and the website to share one wardrobe. Changes appear on the other within seconds.', 'jeans'], ['Works offline', 'In a changing room, on a plane, in the laundry basement. Only the forecast needs a signal.', 'folded'],
];
export const reels: ShotName[][] = [['dress', 'jacket', 'trench', 'linen'], ['cardigan', 'oxford', 'cream', 'tee'], ['jeans', 'denim', 'folded'], ['loafers', 'boots', 'sneakers']];
const COPIES = 4;

const Go = ({ tone = 'solid', size = 'lg', arrow, children, ...rest }: { tone?: string; size?: string; arrow?: boolean; href: string; download?: boolean; onClick?: (e: MouseEvent) => void; children: ReactNode }) => <a className="btn" data-tone={tone} data-size={size} {...rest}><span>{children}</span>{arrow && <span className="btn-arrow"><Icon name="arrow" /></span>}</a>;

function Hanging({ shot, name, meta, ratio, tag = true, eager }: { shot: ShotName; name: string; meta: string; ratio: string; tag?: boolean; eager?: boolean }) {
  return (
    <article className="hang" data-ratio={ratio}>
      <svg className="hang-hook" viewBox="0 0 240 72" fill="none" aria-hidden="true"><path d="M120 44V31c0-7 11-8 11-18a11 11 0 1 0-22 0" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" /><path d="M36 46h168" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /><rect x="40" y="41" width="16" height="30" rx="4" fill="currentColor" /><rect x="184" y="41" width="16" height="30" rx="4" fill="currentColor" /></svg>
      <div className="hang-photo"><Shot name={shot} alt={name} eager={eager} /></div>
      {tag && <div className="hang-tag"><i /><b>{name}</b><span>{meta}</span></div>}
    </article>
  );
}

export default function Landing() {
  const go = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage>(undefined);
  const latest = useRef(() => {});
  const [picks, setPicks] = useState([2, 2, 2, 2]);
  const [locks, setLocks] = useState([true, false, false, false]);
  const [spinning, setSpinning] = useState(false);
  const [washed, setWashed] = useState(basket.length);
  const [wears, setWears] = useState(WEARS);

  // The page is drawn in its own light colours, whatever the app is set to.
  useLayoutEffect(() => { applyTheme('light', false); return () => applyTheme(savedTheme()); }, []);
  useEffect(() => { document.title = open['/'].title; }, []);
  useEffect(() => {
    let live = true;
    // Headlines are split into lines, so the type has to be there first.
    void Promise.race([document.fonts.ready, new Promise((ok) => setTimeout(ok, 1200))]).then(() => { if (live) stage.current = perform(root.current!, { washed: setWashed, worn: (share) => setWears(Math.round(share * WEARS)), first: () => latest.current() }); });
    return () => { live = false; stage.current?.end(); };
  }, []);

  const enter = (e: MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); passed(); scrollTo(0, 0); void go((e.currentTarget as HTMLAnchorElement).getAttribute('href')!); };
  const jump = (e: MouseEvent<HTMLAnchorElement>) => { e.preventDefault(); document.querySelector(e.currentTarget.hash)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  function spin() {
    if (spinning) return;
    const next = picks.map((p, i) => { const others = reels[i].map((_, n) => n).filter((n) => reels[i][n] !== reels[i][p]); return locks[i] ? p : others[Math.floor(Math.random() * others.length)]; });
    setPicks(next);
    setSpinning(true);
    void (stage.current?.spin(next.map((n, i) => (locks[i] ? 0 : (n - picks[i] + reels[i].length) % reels[i].length))) ?? Promise.resolve()).then(() => setSpinning(false));
  }

  latest.current = spin;

  return (
    <div className="land" ref={root}>
      <section className="lhero">
        <header className="lbar"><a href="/" aria-label="ClothCare" onClick={enter}><Brand /></a>
          <nav aria-label="On this page">{[['wardrobe', 'Wardrobe'], ['shuffle', 'Shuffle'], ['week', 'Week'], ['cost', 'Cost per wear'], ['android', 'Android']].map(([id, label]) => <a key={id} href={`#${id}`} onClick={jump}>{label}</a>)}</nav>
          <span className="lbar-acts"><a className="lsign" href="/start?sign-in" onClick={enter}>Sign in</a><Go href="/" tone="ink" size="md" onClick={enter}>Open<span className="wide-only"> ClothCare</span></Go></span>
        </header>
        <div className="rail" data-rail />
        <div className="hangers">
          <div className="hanger h1" data-hang="-2.4"><Hanging eager shot="trench" name="Everyday Trench" meta="Worn 48 times" ratio="regular" /></div>
          <div className="hanger h2" data-hang="1.4"><Hanging eager shot="frost" name="First Frost" meta="4 pieces, all clean" ratio="tall" /></div>
          <div className="hanger h3" data-hang="-1"><Hanging eager shot="sneakers" name="Court Sneaker" meta="Worn 31 times" ratio="regular" tag={false} /></div>
        </div>
        <div className="lhero-copy">
          <h1><span data-line>Wear more</span> <span data-line>of what</span> <em data-line>you own.</em></h1>
          <div data-after><p className="lead">ClothCare keeps every piece you own in one place, builds outfits from what’s clean, and shows what each wear really costs.</p>
            <div className="lacts"><Go href="/" arrow onClick={enter}>Start your wardrobe</Go><Go href="#android" tone="outline" onClick={jump as (e: MouseEvent) => void}><span className="wide-only">Get the </span>Android app</Go></div>
            <p className="fine">Free, and no account needed. Sign in only if you want it on several devices.</p></div>
        </div>
      </section>

      <section id="wardrobe" className="lward">
        <div className="lrow2"><h2 data-split>Everything you own, <em>in view.</em></h2><p>Photograph a piece once. After that you know what it is, whether it’s clean, and when you last wore it.</p></div>
        <div className="railbox"><div className="rail" /><div className="track" data-track>{hung.map(([shot, name, meta, ratio], i) => <div key={shot} className="hanger" data-swing={[-2.6, -1.8, -2.2, -1.4, -2, -1.6][i % 6]}><Hanging {...{ shot, name, meta, ratio }} /></div>)}</div></div>
      </section>

      <section id="shuffle" className="lshuf">
        <div className="lshuf-copy"><h2 data-split>Nothing to wear? <em>Shuffle.</em></h2><p className="lead">One tap builds an outfit from what’s clean and what suits the weather. Lock the piece you like and spin the rest.</p><button type="button" className="btn" data-tone="ink" data-size="lg" disabled={spinning || locks.every(Boolean)} onClick={spin}><span>Try a shuffle</span><span className="btn-arrow"><Icon name="shuffle" /></span></button></div>
        <div className="reels" data-reels data-spinning={spinning}>{reels.map((list, r) => (
          <div key={r} className="lreel" data-locked={locks[r]}>
            <div className="lstrip" style={{ '--k': list.length + picks[r] } as CSSProperties}>{Array.from({ length: COPIES }, (_, c) => list.map((shot, i) => <div key={`${c}-${i}`} className="ltile" data-on={c === 1 && i === picks[r]}><Shot name={shot} /></div>))}</div>
            <button type="button" className="llock" aria-pressed={locks[r]} aria-label={`${locks[r] ? 'Unlock' : 'Lock'} ${['the coat', 'the top', 'the jeans', 'the shoes'][r]}`} onClick={() => setLocks((l) => l.map((x, i) => (i === r ? !x : x)))}><Icon name={locks[r] ? 'lock' : 'unlock'} /></button>
          </div>
        ))}</div>
      </section>

      <section id="week" className="lweek">
        <div className="lrow2"><h2 data-split>A week of outfits <em>in one tap.</em></h2><p>ClothCare fills the empty days from the looks you’ve saved, follows the forecast, and gives your clothes a rest between wears.</p></div>
        <div className="ldays" data-days tabIndex={0} role="group" aria-label="A planned week">{days.map(([day, shot, look, sky]) => <article key={day} className="lday"><b>{day}</b><div><Shot name={shot} alt={look} /></div><strong>{look}</strong><span>{sky}</span></article>)}<article className="lday open"><b>Sun</b><div><Icon name="plus" /></div><strong>Left open</strong><span>Laundry day</span></article></div>
      </section>

      <section id="laundry" className="llaun">
        <div className="drumbox" aria-hidden="true"><div className="drum"><div className="tumble" data-tumble>{(['cardigan', 'tee', 'denim'] as ShotName[]).map((s) => <span key={s}><Shot name={s} /></span>)}</div><div className="water" data-water /></div></div>
        <div className="llaun-copy"><h2 data-split>Know what’s clean <em>before you need it.</em></h2><p className="lead">Log what you wore and it goes in the basket. Run a load, and it all comes back marked clean, or waiting for the iron.</p>
          <ul className="lbasket">{basket.map(([shot, name, text, end], i) => { const done = i < washed && end !== 'dirty', status = done ? end : 'dirty'; return <li key={shot} data-done={done}><span className="lbox">{done && <span className="chkmark"><Icon name="check" /></span>}</span><Shot name={shot} /><span className="lb-txt"><strong>{name}</strong><small>{text}</small></span><Badge key={status} tone={status} dot>{done ? careLabel[end] : 'To wash'}</Badge></li>; })}</ul></div>
      </section>

      <section id="cost" className="lcost">
        <div className="lcost-in">
          <div className="lcost-top"><div><h2>The coat cost ${PRICE}. <em><span className="nobr">Forty-eight</span> wears later:</em></h2><div className="lnum"><b aria-hidden="true" data-long={eachAfter(wears).length > 5}>{eachAfter(wears)}</b><span className="sr">{eachAfter(WEARS)}</span><span>a wear</span></div></div><div className="lcoat"><Shot name="trench" alt="A sand trench coat on a hanger" /></div></div>
          <div className="stitches" aria-hidden="true">{Array.from({ length: STITCHES }, (_, i) => <i key={i} data-on={i < wears} />)}</div>
          <p>One stitch for every time you wear it. ClothCare does the sum for each piece, so you can see what earns its place and what just hangs there.</p>
        </div>
      </section>

      <section id="more" className="lmore"><h2 data-split>And it <em>also does</em> this</h2><div className="lrows">{extras.map(([name, text, shot]) => <div key={name} className="lfrow" data-row><b>{name}</b><span>{text}</span><div><Shot name={shot} /></div></div>)}</div></section>

      <section id="android" className="lapp">
        <div className="lapp-copy"><h2 data-split>Take it <em>to the closet.</em></h2><p className="lead">{apk ? 'The Android app is a direct download. No Play Store, no sign-up.' : 'It works in your phone’s browser too, and keeps working when the signal doesn’t.'}</p>
          <div className="lacts">{apk && <Go href={apk} tone="ink" download>Download for Android</Go>}<Go href="/" tone={apk ? 'ghost' : 'ink'} arrow onClick={enter}>Use the website</Go></div>{apk && <p className="fine">For Android 7 and newer.</p>}
          {apk && <ol><li><b>Download</b>Open the file when it’s done.</li><li><b>Allow it once</b>Android asks before your browser may install an app.</li><li><b>Hang up a piece</b>Take the first photo and you’re going.</li></ol>}
          {apk && <p className="fine play">Google Play Protect may not know the app, because it isn’t from the Play Store. Let it scan, or choose “More details” and then “Install anyway”. <a href={`${code}/blob/main/SECURITY.md#check-the-android-app`} rel="noreferrer">Check that it’s ours</a></p>}</div>
        <div className="lphone" data-phone aria-hidden="true"><div>
          <div className="lp-status"><b>9:41</b><i /></div>
          <div className="lp-head"><span className="kicker">Thursday · 9°</span><strong>Good morning, <em>wear this.</em></strong></div>
          <div className="lp-card"><Badge tone="paper">Today</Badge><Shot name="frost" /></div>
          <div className="lp-txt"><strong>First Frost</strong><small>4 pieces · All clean</small></div>
          <div className="lp-tabs">{(['home', 'shirt', 'calendar', 'wash', 'more'] as const).map((n, i) => <span key={n} data-on={!i}><Icon name={n} /></span>)}</div>
        </div></div>
      </section>

      <footer className="lfoot"><p>Your wardrobe is kept on the device you use. Sign in to keep a copy in your account and share it between devices.</p><div><SiteLinks /><p>{photographed && <>Photos from <a href="https://www.pexels.com" rel="noreferrer">Pexels</a> · </>}© 2026 ClothCare</p></div></footer>
    </div>
  );
}
