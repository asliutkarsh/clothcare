import { useEffect, useState } from 'react';
import { useDialogs } from '../components/dialog';
import { Page } from '../components/shell';
import { Badge, Button, Field, Head, Icon, MenuRow, Select } from '../components/ui';
import { forgetKey, handedOn, providerOf, providers, savedKey, switchOff, useAi, useKey, useKeys, type ProviderId } from '../lib/ai';
import type { Model } from '../lib/ask';
import { useWide } from '../lib/store';

const does: [string, string, string, 'sparkles' | 'photo' | 'camera' | 'receipt' | 'grid'][] = [
  ['Ask for a look', 'Or say what you wore, and it’s logged', '/ideas/ask', 'sparkles'],
  ['Fill in a piece from its photo', 'Name, category, colour and fabric', '/wardrobe/new', 'photo'],
  ['Fill in a whole pile', 'Every photo in one go', '/wardrobe/new/many', 'grid'],
  ['Find what you’re wearing', 'From a mirror photo, in the diary', '/diary/new', 'camera'],
  ['Read a receipt or an order', 'Pieces, sizes, prices and the date', '/wardrobe/new/order', 'receipt'],
];
const ending = (key: string) => key.slice(-4);

/** Where someone brings their own key for the AI features. */
export default function Helpers() {
  const wide = useWide();
  const on = useAi();
  const { keys } = useKeys();
  const { attempt, confirm, toast } = useDialogs();
  const [id, setId] = useState<ProviderId>(on?.provider.id ?? 'gemini');
  const p = providerOf(id), had = keys[id], live = on?.provider.id === id;
  const [f, setF] = useState({ key: '', at: had?.at ?? '', model: had?.model ?? '' });
  const [list, setList] = useState<Model[]>();
  const [busy, setBusy] = useState<'check' | 'model'>();
  const [show, setShow] = useState(false);
  const [wrong, setWrong] = useState('');
  const choose = (next: ProviderId) => { const s = savedKey(next); setId(next); setF({ key: '', at: s?.at ?? '', model: s?.model ?? '' }); setList(undefined); setWrong(''); setShow(false); };

  // The other models on the key that's in use, to pick from.
  useEffect(() => {
    if (!live || p.named || list) return;
    let here = true;
    void import('../lib/ask').then(({ models }) => models(id, on.saved)).then((l) => { if (here) setList(l); }, () => {});
    return () => { here = false; };
  }, [id, live]);

  const check = async (model?: string) => {
    setWrong(''); setBusy(model ? 'model' : 'check');
    try {
      const key = f.key.trim() || had?.key || '', at = p.at ? p.at.read(f.at) : undefined;
      if (p.at && !at) throw new Error(p.at.wrong);
      if (!key) throw new Error('Paste your key first.');
      if (/\s/.test(key) || key.length < 8) throw new Error('That doesn’t look like a key. Copy it again, without spaces.');
      if (p.named && !f.model.trim()) throw new Error(`Fill in the ${p.named.label.toLowerCase()}.`);
      const { choose: best, models, tryOut } = await import('../lib/ask');
      let use = model ?? f.model.trim();
      if (!p.named) {
        const all = list ?? await models(id, { key, at });
        setList(all);
        use = model ?? best(id, all, f.key.trim() ? undefined : had?.model) ?? '';
        if (!use) throw new Error(`${p.name} has no model on this key that can see pictures.`);
        setF((o) => ({ ...o, model: use }));
      }
      await tryOut({ provider: p, saved: { key, at, model: use } });
      useKey(id, { key, at, model: use });
      setF({ key: '', at: at ?? '', model: use });
      toast(model ? 'Changed. It works.' : `${p.name} works, and it’s on.`);
    } catch (e) {
      if (!(e instanceof Error) || e.name !== 'Error') console.error(e);
      setWrong(e instanceof Error && e.name === 'Error' ? e.message : 'Something went wrong. Please try again.');
    } finally { setBusy(undefined); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Remove the ${p.name} key?`, body: `It’s deleted from this device. To make sure nobody can use it any more, delete it with ${p.to} as well.`, action: 'Remove key', danger: true }))) return;
    if (await attempt(async () => forgetKey(id))) { choose(id); toast('The key is gone from this device.'); }
  };
  const options = [...(list ?? []), ...(f.model && !list?.some((m) => m.id === f.model) ? [{ id: f.model, label: f.model }] : [])].map((m): [string, string] => [m.id, m.label]);

  return (
    <Page slug="helpers" title="AI features" back={{ to: wide ? '/settings' : '/more', label: 'AI features' }}>
      <Head kicker="AI features" title="A sharp eye," accent="with your own key." sub="ClothCare can recognise your clothes, read labels and receipts, and answer when you ask what to wear. It uses the AI you choose, on your own key." />
      <div className="connect">
        <div>
          {on && <section className="scard aion" role="status"><span className="act-ic"><Icon name="sparkles" /></span><div><strong>{on.provider.name} is on</strong><span>{on.saved.model}</span></div><Button size="sm" tone="outline" onClick={() => void attempt(async () => { switchOff(); toast('Off. Your key is still here.'); })}>Switch off</Button></section>}
          <section className="scard">
            <h2>Who should help?</h2>
            <div className="aipick" role="radiogroup" aria-label="Who should help?">{providers.map((x) => (
              <button key={x.id} type="button" role="radio" aria-checked={x.id === id} className={x.id === id ? 'on' : ''} disabled={!!busy} onClick={() => choose(x.id)}><strong>{x.name}</strong><small>{on?.provider.id === x.id ? 'In use' : keys[x.id] ? 'Key saved' : x.about}</small>{x.id === id && <Icon name="check" />}</button>
            ))}</div>
          </section>
          <section className="scard">
            <h2>Your {p.name} key</h2>
            <p>{p.how} <a className="inlink" href={p.keys} target="_blank" rel="noreferrer">Get a key</a></p>
            {p.note && <p className="ainote" data-warn={id === 'opencode-go'}><Icon name="info" />{p.note}</p>}
            <form className="aiform" onSubmit={(e) => { e.preventDefault(); void check(); }}>
              {p.at && <Field label={p.at.label} value={f.at} placeholder={p.at.like} hint={p.at.hint} spellCheck={false} autoCapitalize="none" onChange={(e) => setF({ ...f, at: e.target.value })} />}
              <Field label="API key" type={show ? 'text' : 'password'} value={f.key} placeholder={had ? `Saved, ends in ${ending(had.key)}` : p.like} autoComplete="off" spellCheck={false} autoCapitalize="none" data-1p-ignore data-lpignore="true" onChange={(e) => setF({ ...f, key: e.target.value })}
                suffix={f.key ? <button type="button" className="field-show" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button> : undefined} />
              {p.named ? <Field label={p.named.label} value={f.model} placeholder={p.named.like} hint={p.named.hint} spellCheck={false} autoCapitalize="none" onChange={(e) => setF({ ...f, model: e.target.value })} />
                : options.length > 0 && <Select label="Model" value={f.model} options={options} hint={busy === 'model' ? 'Trying it…' : 'Larger models see more and cost more. Only those that can see pictures are listed.'} onChange={(m) => { setF({ ...f, model: m }); void check(m); }} />}
              {wrong && <p className="aiwrong" role="alert"><Icon name="info" />{wrong}</p>}
              <div className="aiacts"><Button type="submit" arrow={!live} tone={live && !f.key ? 'outline' : 'solid'} disabled={!!busy}>{busy === 'check' ? `Asking ${p.name}…` : live && !f.key ? 'Check again' : 'Check and switch on'}</Button>{had && <Button type="button" tone="ghost" disabled={!!busy} onClick={() => void remove()}>Remove key</Button>}</div>
            </form>
          </section>
        </div>
        <div>
          <section className="scard"><div className="scard-head"><h2>What it does</h2>{!on && <Badge>Off</Badge>}</div><div className="rows aidoes">{does.map(([label, detail, to, icon]) => <MenuRow key={to} icon={icon} label={label} detail={detail} to={to} />)}</div><p>It reads care labels, too, when you add or edit a piece. It only looks when you ask it to, and nothing is saved before you’ve seen it.</p></section>
          <section className="scard"><h2>Where your key is</h2>
            <p>In this {wide ? 'browser' : 'device'}’s own storage, and nowhere else. It isn’t in your account, in a backup or on your other devices. Anyone who can use this browser profile can use it, so leave it off a shared computer and set a spending limit with {p.to}.</p>
            {handedOn(p) ? <p>{p.name} doesn’t answer web pages, so on this website your key and question pass through ClothCare’s own address on the way to {p.to}. It hands them on and keeps nothing. In the Android app they go straight there.</p> : <p>Your key and questions go straight from this device to {p.to}.</p>}
          </section>
          <section className="scard"><h2>What {p.to} gets to see</h2><p>The photo you ask about, or the names, colours and fabrics of your clothes with what you wore lately. To find what you’re wearing, small pictures of your clothes go along too. Never your name, email, town or prices.</p><p>It’s handled under their terms, and they charge you for it. A photo usually costs a cent or less.</p></section>
        </div>
      </div>
    </Page>
  );
}
