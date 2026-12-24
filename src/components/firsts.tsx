import { useState } from 'react';
import { Link } from 'react-router';
import { useAccount } from '../lib/account';
import { firstsHidden, hideFirsts } from '../lib/front';
import { useData } from '../lib/store';
import { AccountDialog } from './account';
import { useDialogs } from './dialog';
import { Bar, Row, Rows } from './motion';
import { Icon, IconButton } from './ui';

/** The first few things worth doing. What's done is worked out from the wardrobe itself, so nothing has to be ticked off by hand. */
export function Firsts() {
  const d = useData();
  const account = useAccount();
  const { open } = useDialogs();
  const [off, setOff] = useState(firstsHidden);
  const worn = d.entries.filter((e) => e.kind === 'worn').length;
  const list: { done: boolean; title: string; text: string; to?: string; act?: () => void }[] = [
    { done: d.pieces.length >= 5, title: 'Add five pieces', text: d.pieces.length < 5 ? `${d.pieces.length} so far` : 'Enough to make a look', to: '/wardrobe/new/many' },
    { done: d.outfits.some((o) => !o.draft), title: 'Save a look', text: 'Shuffle until you like one', to: '/shuffle' },
    { done: d.entries.some((e) => e.kind === 'planned') || worn > 1, title: 'Plan a day', text: 'So tomorrow is sorted tonight', to: '/calendar' },
    { done: worn > 0, title: 'Log what you wear', text: 'It starts counting cost per wear', to: '/' },
    { done: !!account, title: 'Keep it on every device', text: 'Make an account to sync', act: () => open(<AccountDialog />) },
  ];
  const left = list.filter((x) => !x.done), done = list.length - left.length;
  // People who already know their way around never see this.
  const show = !off && !d.settings.sample && left.length > 0 && worn < 10 && account !== undefined;
  return (
    <Rows>{show && <Row key="firsts">
      <section className="firsts" aria-label="First things to do">
        <div className="firsts-top"><h2>Getting started</h2><span>{done} of {list.length}</span><IconButton icon="x" size="sm" tone="ghost" label="Hide this list" onClick={() => { hideFirsts(); setOff(true); }} /></div>
        <div className="firsts-bar"><Bar value={(done / list.length) * 100} /></div>
        <ul>{list.map(({ done, title, text, to, act }) => {
          const inner = <><i>{done && <Icon name="check" />}</i><span><strong>{title}</strong>{!done && <small>{text}</small>}</span>{!done && (to !== '/' || act) && <Icon name="right" />}</>;
          return <li key={title} data-done={done}>{done || (!act && to === '/') ? <div>{inner}</div> : act ? <button type="button" onClick={act}>{inner}</button> : <Link to={to!}>{inner}</Link>}</li>;
        })}</ul>
      </section>
    </Row>}</Rows>
  );
}
