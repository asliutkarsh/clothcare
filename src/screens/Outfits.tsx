import { useSearchParams } from 'react-router';
import { Cards } from '../components/motion';
import { Page } from '../components/shell';
import { NoLooks } from '../components/dialogs';
import { Button, Chip, Chips, Empty, Head, Icon, IconButton, outfitCost, OutfitCard } from '../components/ui';
import { plural } from '../lib/format';
import { nextPlan, useData, useWide } from '../lib/store';
import type { Outfit } from '../data/types';

export default function Outfits() {
  const d = useData();
  const wide = useWide();
  const [q, setQ] = useSearchParams();
  const tab = q.get('show') ?? 'all', sort = q.get('sort') ?? 'recent';
  const set = (k: string, v: string, none: string) => setQ((o) => { const n = new URLSearchParams(o); if (v === none) n.delete(k); else n.set(k, v); return n; }, { replace: true });
  const tabs: [string, string, (o: Outfit) => boolean][] = [['all', 'All', () => true], ['planned', 'Planned', (o) => !!nextPlan(o.id, d)], ['fav', 'Favourites', (o) => o.favourite], ['new', 'Never worn', (o) => !o.draft && !d.looks.has(o.id)], ['draft', 'Drafts', (o) => o.draft]];
  const last = (o: Outfit) => d.looks.get(o.id)?.last ?? '';
  const by: Record<string, (a: Outfit, b: Outfit) => number> = {
    recent: (a, b) => last(b).localeCompare(last(a)) || b.createdAt - a.createdAt, new: (a, b) => b.createdAt - a.createdAt, name: (a, b) => a.name.localeCompare(b.name),
    cost: (a, b) => (outfitCost(a, d) ?? Infinity) - (outfitCost(b, d) ?? Infinity),
  };
  const shown = d.outfits.filter(tabs.find(([k]) => k === tab)?.[2] ?? (() => true)).sort(by[sort] ?? by.recent);
  const saved = d.outfits.filter((o) => !o.draft).length, planned = d.outfits.filter(tabs[1][2]).length;
  return (
    <Page slug="outfits" title="Outfits">
      <Head kicker={`${plural(saved, 'look')} · ${planned} planned`} title={wide ? 'Outfits,' : 'Ready'} accent={wide ? 'ready when you are.' : 'when you are.'} sub={wide ? 'Saved combinations and planned looks, all built from pieces you already own.' : undefined}>
        {wide ? <><Button tone="outline" to="/shuffle">Shuffle</Button><Button arrow to="/outfits/new">Create outfit</Button></> : <><IconButton icon="shuffle" label="Shuffle a look" to="/shuffle" /><IconButton icon="plus" tone="ink" label="Create outfit" to="/outfits/new" /></>}
      </Head>
      {!d.outfits.length ? <NoLooks /> : <>
        <div className="otabs">
          <Chips>{tabs.map(([k, label, f]) => { const n = d.outfits.filter(f).length; return (n > 0 || k === 'all' || k === tab) && <Chip key={k} pill="looks" on={k === tab} count={n} onClick={() => set('show', k, 'all')}>{label}</Chip>; })}</Chips>
          <label className="sort"><span>Sort:</span><select value={sort} onChange={(e) => set('sort', e.target.value, 'recent')}><option value="recent">Recently worn</option><option value="new">Newest first</option><option value="name">Name</option><option value="cost">Lowest cost per wear</option></select><Icon name="down" /></label>
        </div>
        {shown.length ? <Cards className="ogrid" count={shown.length}>{shown.map((o, i) => <OutfitCard key={o.id} index={i} count={shown.length} outfit={o} />)}</Cards> : <Empty icon="sparkles" title="None here yet" action={<Button tone="outline" onClick={() => set('show', 'all', 'all')}>Show all</Button>} />}
      </>}
    </Page>
  );
}
