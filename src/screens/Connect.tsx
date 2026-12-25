import { useEffect, useState } from 'react';
import { AccountDialog } from '../components/account';
import { useDialogs } from '../components/dialog';
import { Page } from '../components/shell';
import { Button, Head, Icon } from '../components/ui';
import { toDay } from '../data/days';
import { apps, disconnect, useAccount } from '../lib/account';
import type { App } from '../lib/cloud';
import { dayMonthYear } from '../lib/format';
import { useWide } from '../lib/store';

export const address = 'https://clothcare.pages.dev/mcp';
const asks = ['What should I wear tomorrow? It’s a client meeting.', 'Plan my outfits for next week, and don’t repeat a top.', 'I’m looking at a camel coat in a shop. Do I need it?', 'I wore the navy blazer and grey trousers today. Log it.', 'Which clothes have I barely worn this year?'];

/** How to let Claude, or another assistant that speaks MCP, use the wardrobe. */
export default function Connect() {
  const account = useAccount();
  const wide = useWide();
  const { open, attempt, confirm, toast } = useDialogs();
  const [list, setList] = useState<App[]>();
  const [note, setNote] = useState('');
  const id = account?.id;
  useEffect(() => {
    if (!id) return;
    let live = true;
    const look = () => { if (document.visibilityState === 'visible') apps().then((l) => { if (live) { setList(l); setNote(''); } }, (e: Error) => live && setNote(e.message)); };
    look();
    // Connecting happens somewhere else, so look again on the way back.
    document.addEventListener('visibilitychange', look);
    return () => { live = false; document.removeEventListener('visibilitychange', look); };
  }, [id]);
  const copy = (text: string) => attempt(async () => { await navigator.clipboard.writeText(text).catch(() => { throw new Error('Copying didn’t work here. Select the address and copy it yourself.'); }); toast('Copied.'); });
  const remove = async (a: App) => {
    if (!(await confirm({ title: `Disconnect ${a.name}?`, body: 'It can’t see or change your wardrobe from now on. What it already did stays.', action: 'Disconnect', danger: true }))) return;
    if (await attempt(() => disconnect(a.id))) { setList((l) => l?.filter((x) => x.id !== a.id)); toast(`${a.name} is disconnected.`); }
  };
  return (
    <Page slug="connect" title="Assistants" back={{ to: wide ? '/settings' : '/more', label: 'Assistants' }}>
      <Head kicker="Claude and other assistants" title="Ask about" accent="your clothes." sub="Connect the assistant you already use, and it can look through your wardrobe, plan looks and log what you wear." />
      <div className="connect">
        <div>
          {account === null ? (
            <section className="scard"><h2>First, an account</h2><p>An assistant reads your wardrobe from your account, so it needs one. What’s on this device moves into it.</p><Button arrow onClick={() => open(<AccountDialog />)}>Create an account</Button></section>
          ) : null}
          <section className="scard">
            <h2>Add this address to your assistant</h2>
            <p>It opens a ClothCare page where you sign in and say yes. How you sign in stays with ClothCare.</p>
            <div className="addr"><code>{address}</code><Button tone="ink" size="sm" onClick={() => void copy(address)}>Copy</Button></div>
            <div className="hows">
              <details open><summary>Claude <Icon name="down" /></summary><ol><li>On claude.ai or in the desktop app, open <b>Customize</b>, then <b>Connectors</b>.</li><li>Choose <b>Add custom connector</b>, paste the address and add it.</li><li>Choose <b>Connect</b>, then sign in here and allow it.</li></ol><p className="hows-note">On a Team or Enterprise plan, an owner adds it for the organisation first.</p></details>
              <details><summary>Claude Code <Icon name="down" /></summary><pre>claude mcp add --transport http clothcare {address}</pre></details>
              <details><summary>ChatGPT <Icon name="down" /></summary><ol><li>Open <b>Settings</b>, then <b>Connectors</b>, and turn on developer mode.</li><li>Add a connector and paste the address.</li></ol></details>
              <details><summary>Cursor, VS Code and others <Icon name="down" /></summary><ol><li>Add a remote MCP server over HTTP with the address above. Signing in happens in your browser.</li></ol></details>
            </div>
          </section>
        </div>
        <div>
          {account && <section className="scard">
            <h2>Connected</h2>
            {note ? <p>{note}</p> : list?.length ? <ul className="grants">{list.map((a) => <li key={a.id}><span className="mrow-ic"><Icon name="link" /></span><span><strong>{a.name}</strong><small>Since {dayMonthYear(toDay(new Date(a.since)))}</small></span><Button size="sm" tone="outline" onClick={() => void remove(a)}>Disconnect</Button></li>)}</ul> : <p>{list ? 'Nothing yet. Whatever you connect is listed here, and you can take it off again at any time.' : 'Looking…'}</p>}
          </section>}
          <section className="scard"><h2>Things to ask</h2><ul className="asks">{asks.map((a) => <li key={a}>{a}</li>)}</ul></section>
          <section className="scard"><h2>What it can and can’t do</h2><p>It can see your clothes, photos, looks, calendar and trips, and it can add to them and change them. It can’t delete clothes or photos, change how you sign in or close your account.</p><p>What it reads goes to the company that runs it, under their terms.</p></section>
        </div>
      </div>
    </Page>
  );
}
