import { useEffect, useRef, useState } from 'react';
import { toDay } from '../data/days';
import { agoText } from '../lib/format';
import { native } from '../lib/native';
import { allowed, apkPage, cameBack, check, getUpdate, later, lookForUpdates, openUpdate, stopUpdate, useUpdate, type Release } from '../lib/update';
import { Modal, useDialogs } from './dialog';
import { Button, Icon, IconButton, Toggle } from './ui';

/** What's new, and the way to get it. Android's installer does the last step and asks before it changes anything. */
export function UpdateDialog({ release }: { release: Release }) {
  const { attempt, close } = useDialogs();
  const [step, setStep] = useState<'offer' | 'getting' | 'here'>('offer');
  const [percent, setPercent] = useState(0);
  const [may, setMay] = useState(true);
  const getting = useRef(false);
  useEffect(() => { void allowed().then(setMay, () => {}); return () => { if (getting.current) stopUpdate(); }; }, []);
  const install = () => attempt(openUpdate);
  const get = async () => {
    setPercent(0); setStep('getting'); getting.current = true;
    let done = false;
    await attempt(async () => { done = await getUpdate(release, setPercent); });
    getting.current = false; setMay(await allowed().catch(() => true)); setStep(done ? 'here' : 'offer');
    if (done) await install();
  };
  const size = `${(release.size / 1048576).toFixed(1)} MB`;
  return (
    <Modal kicker="New version" title="ClothCare" accent={release.version} sub={`You have ${__VERSION__}. Your wardrobe stays as it is.`} foot={<>
      <span className="mfoot-note">{step === 'offer' ? size : step === 'here' ? 'Downloaded' : ''}</span>
      <div className="mfoot-acts">{step === 'getting' ? <Button tone="ghost" onClick={stopUpdate}>Stop</Button> : <><Button tone="ghost" onClick={() => { later(); close(); }}>Later</Button><Button onClick={() => void (step === 'here' ? install() : get())}>{step === 'here' ? 'Install' : 'Update'}</Button></>}</div></>}>
      {release.news.length > 0 && <ul className="upnews">{release.news.map((n) => <li key={n}><Icon name="check" /><span>{n}</span></li>)}</ul>}
      {step === 'getting' ? <div className="upbar"><div role="progressbar" aria-label="Download" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percent}%` }} /></div><span aria-hidden="true">{percent} %</span></div>
        : <p className="upsay">{step === 'here' ? 'Android asks whether you want to update. When it’s done, choose Open.' : !may ? 'The first time, Android asks whether ClothCare may install apps. Switch it on and come back here.' : 'It downloads here, and then Android asks if you want to update.'} <a className="inlink" href={apkPage} target="_blank" rel="noreferrer">Use your browser instead</a></p>}
    </Modal>
  );
}

/** On Today, until it's installed or put off. */
export function UpdateRow() {
  const { found, later: put } = useUpdate();
  const { open } = useDialogs();
  useEffect(() => { void cameBack().then((yes) => { if (yes && found) open(<UpdateDialog release={found} />); }); }, []);
  if (!found || put === found.version) return null;
  return <div className="uprow"><button type="button" className="askrow turnrow" onClick={() => open(<UpdateDialog release={found} />)}><Icon name="download" /><span><b>Version {found.version} is here.</b> What’s new</span><Icon name="arrow" /></button><IconButton icon="x" label="Not now" tone="ghost" size="sm" onClick={later} /></div>;
}

/** In Settings, in the Android app only. */
export function UpdateCard() {
  const { found, at, off } = useUpdate();
  const { open, attempt } = useDialogs();
  const [busy, setBusy] = useState(false);
  if (!native) return null;
  const look = async () => { setBusy(true); await attempt(() => check(true)); setBusy(false); };
  return (
    <section className="scard" id="updates">
      <div className="scard-head"><h3>New versions</h3><Toggle on={!off} onChange={lookForUpdates} label="Look for new versions once a day" /></div>
      <p className="data-desc">{found ? <><b>ClothCare {found.version} is here.</b> You have {__VERSION__}.</> : at ? <>You have {__VERSION__}, the newest version. Checked {agoText(toDay(new Date(at)))}.</> : <>You have {__VERSION__}.</>}{' '}{off ? 'You only hear about new ones when you check yourself.' : 'ClothCare looks once a day and tells you on Today.'}</p>
      <div className="data-actions">{found ? <Button tone="ink" onClick={() => open(<UpdateDialog release={found} />)}>See what’s new</Button> : <Button tone="outline" disabled={busy} onClick={() => void look()}>{busy ? 'Checking…' : 'Check now'}</Button>}</div>
    </section>
  );
}
