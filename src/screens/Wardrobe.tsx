import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { deletePiece } from '../data/actions';
import { costPerWear } from '../data/stats';
import type { Care, Piece } from '../data/types';
import { Modal, useDialogs } from '../components/dialog';
import { matches, QuickActions, SearchBox, useWear } from '../components/dialogs';
import { Cards, Pill } from '../components/motion';
import { Page } from '../components/shell';
import { Button, CareDot, Chip, Chips, Empty, Head, Icon, IconButton, Pic, PieceCard, Select, Toggle, useLongPress } from '../components/ui';
import { Link } from 'react-router';
import { careLabel, dayMonthYear, describe, money, plural, stateOf } from '../lib/format';
import { useData, useWide, type Data } from '../lib/store';

const sorts: [string, string][] = [['recent', 'Recently worn'], ['new', 'Newest first'], ['name', 'Name'], ['most', 'Most worn'], ['cost', 'Highest cost per wear'], ['forgotten', 'Longest unworn']];
const list = (v: string | null) => (v ? v.split(',') : []);

function select(d: Data, q: URLSearchParams) {
  const cats = list(q.get('cat')), care = list(q.get('care')), tags = q.getAll('tag');
  const w = (p: Piece) => d.wears.get(p.id);
  const cost = (p: Piece) => costPerWear(p.price, w(p)?.count ?? 0) ?? -1;
  const last = (p: Piece) => w(p)?.last ?? '';
  const by: Record<string, (a: Piece, b: Piece) => number> = {
    recent: (a, b) => last(b).localeCompare(last(a)) || b.createdAt - a.createdAt, new: (a, b) => b.createdAt - a.createdAt, name: (a, b) => a.name.localeCompare(b.name),
    most: (a, b) => (w(b)?.count ?? 0) - (w(a)?.count ?? 0), cost: (a, b) => cost(b) - cost(a), forgotten: (a, b) => last(a).localeCompare(last(b)) || a.createdAt - b.createdAt,
  };
  return d.pieces.filter((p) => (!cats.length || cats.includes(p.category)) && (!care.length || care.includes(p.away ? 'away' : p.status)) && tags.every((t) => p.tags.includes(t)) && (!q.has('fav') || p.favourite) && matches(p, q.get('q') ?? ''))
    .sort(by[q.get('sort') ?? 'recent'] ?? by.recent);
}

export default function Wardrobe() {
  const d = useData();
  const wide = useWide();
  const go = useNavigate();
  const { open, confirm, attempt, toast } = useDialogs();
  const { wash } = useWear();
  const [q, setQ] = useSearchParams();
  const [picked, setPicked] = useState<string[]>();
  const [view, setView] = useState(() => localStorage.getItem('wardrobe-view') ?? 'grid');
  const set = (k: string, v: string | null) => setQ((o) => { const n = new URLSearchParams(o); n.delete('find'); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const pieces = select(d, q);
  const n = (f: (p: Piece) => boolean) => d.pieces.filter(f).length, away = d.pieces.length - d.home.length;
  const cats = [...new Set([...d.settings.categories, ...d.pieces.map((p) => p.category)])].filter((c) => n((p) => p.category === c));
  const chosen = list(q.get('cat'));
  const filters = +q.has('care') + q.getAll('tag').length + +q.has('fav') + +(chosen.length > 1) + +q.has('sort');
  const show = (v: string) => { setView(v); localStorage.setItem('wardrobe-view', v); };
  const toggle = (id: string) => setPicked((v) => (v?.includes(id) ? v.filter((x) => x !== id) : [...(v ?? []), id]));
  const names = picked?.map((id) => d.piece.get(id)?.name).filter(Boolean) ?? [];
  const remove = async () => {
    if (!picked?.length || !(await confirm({ title: `Delete ${plural(picked.length, 'piece')}?`, body: 'They leave your wardrobe, looks and plans. Days you already logged stay on the calendar.', action: 'Delete', danger: true }))) return;
    if (await attempt(async () => { for (const id of picked) await deletePiece(id); })) { toast(`${plural(picked.length, 'piece')} deleted.`); setPicked(undefined); }
  };
  useEffect(() => { if (q.has('find')) document.querySelector<HTMLInputElement>('.s-wardrobe input[type=search]')?.focus(); }, [q]);
  const care = `${n((p) => !p.away && p.status === 'clean')} clean · ${n((p) => !p.away && p.status === 'press')} to press · ${n((p) => !p.away && p.status === 'dirty')} to wash${away ? ` · ${away} away` : ''}`;

  return (
    <Page slug="wardrobe" title="Wardrobe" foot={picked && bulk()}>
      {picked ? (
        <Head kicker={`${picked.length} of ${d.pieces.length} selected`} title="Pick pieces," accent="then act." sub={wide ? 'Build a look, send them to the wash, or remove them.' : undefined}><Button tone="outline" onClick={() => setPicked(undefined)}>Cancel</Button></Head>
      ) : (
        <Head kicker={wide ? `Collection · ${plural(d.pieces.length, 'piece')} · ${plural(cats.length, 'category', 'categories')}` : `${plural(d.pieces.length, 'piece')} · ${plural(cats.length, 'category', 'categories')}`} title={wide ? 'Everything you own,' : 'Your'} accent={wide ? 'in view.' : 'wardrobe.'} sub={wide ? care : undefined}>
          {wide ? <>{d.pieces.length > 0 && <Button tone="outline" onClick={() => setPicked([])}>Select</Button>}<Button tone="outline" to="/wardrobe/new/many">Add many</Button><Button tone="ink" to="/wardrobe/new">Add a piece</Button></>
            : <>{d.pieces.length > 0 && <span className="filter-dot"><IconButton icon="filter" label="Filters" onClick={() => open(<Filters />)} />{filters > 0 && <i />}</span>}<IconButton icon="plus" tone="ink" label="Add a piece" to="/wardrobe/new" /></>}
        </Head>
      )}
      {d.pieces.length > 0 && <div className="toolbar">
        <Find value={q.get('q') ?? ''} onChange={(v) => set('q', v)} label={`Search ${plural(d.pieces.length, 'piece')}`} />
        <Chips><Chip pill="cats" on={!chosen.length} count={d.pieces.length} onClick={() => set('cat', null)}>All</Chip>{cats.map((c) => <Chip key={c} pill={chosen.length > 1 ? undefined : 'cats'} on={chosen.includes(c)} count={n((p) => p.category === c)} onClick={() => set('cat', chosen.length === 1 && chosen[0] === c ? null : c)}>{c}</Chip>)}</Chips>
        {wide && <>
          <button type="button" className={`chip fav${q.has('fav') ? ' on' : ''}`} aria-pressed={q.has('fav')} onClick={() => set('fav', q.has('fav') ? null : '1')}><Icon name="heart" />Favourites</button>
          <div className="viewtoggle" role="group" aria-label="View"><button type="button" className={`vt${view === 'grid' ? ' on' : ''}`} aria-pressed={view === 'grid'} aria-label="Grid" onClick={() => show('grid')}>{view === 'grid' && <Pill id="view" />}<Icon name="grid" /></button><button type="button" className={`vt${view === 'list' ? ' on' : ''}`} aria-pressed={view === 'list'} aria-label="List" onClick={() => show('list')}>{view === 'list' && <Pill id="view" />}<Icon name="list" /></button></div>
          <button type="button" className="filter-btn" onClick={() => open(<Filters />)}><Icon name="filter" />Filters {filters > 0 && <i />}</button>
        </>}
      </div>}
      {!d.pieces.length ? <Empty icon="shirt" title="Your wardrobe is empty" action={<><Button arrow to="/wardrobe/new/many">Add from photos</Button> <Button tone="outline" to="/wardrobe/new">Add one piece</Button></>}>Photograph a few things you wear a lot, then pick all the photos at once.</Empty>
        : !pieces.length ? <Empty icon="search" title="Nothing matches" action={<Button tone="outline" onClick={() => setQ({}, { replace: true })}>Clear filters</Button>}>Try another word, or fewer filters.</Empty>
          : wide && view === 'list' && !picked ? (
            <div className="tablecard"><div className="thead"><span>Piece</span><span>Care</span><span>Wears</span><span>Cost / wear</span><span>Last worn</span><span /></div><div className="tbody">{pieces.map((p) => <Row key={p.id} piece={p} />)}</div><div className="tfoot"><span>{pieces.length === d.pieces.length ? plural(pieces.length, 'piece') : `${pieces.length} of ${plural(d.pieces.length, 'piece')}`}</span></div></div>
          ) : <Cards className="wgrid" count={pieces.length}>{pieces.map((p, i) => <PieceCard key={p.id} index={i} count={pieces.length} piece={p} selected={picked?.includes(p.id)} onSelect={picked && (() => toggle(p.id))} onHold={() => open(<QuickActions piece={p} />)} />)}</Cards>}
      {!wide && !picked && pieces.length > 0 && <p className="hint-line">Touch and hold a piece for quick actions. <button type="button" onClick={() => setPicked([])}>Select several</button></p>}
      {!picked && [...d.piece.values()].some((p) => p.gone) && <Link className="more gonelink" to="/let-go">See what you’ve let go <Icon name="arrow" /></Link>}
      {wide && picked && <div className="bulk">{bulk()}</div>}
    </Page>
  );

  function bulk() {
    const none = !picked?.length;
    return <>
      <div className="bulk-left"><span className="bulk-n">{picked!.length}</span><div className="bulk-txt"><strong>{picked!.length === 1 ? 'Piece' : 'Pieces'} selected</strong><span>{names.join(' · ') || 'Tap pieces to choose them'}</span></div></div>
      <div className="bulk-actions"><Button tone="danger" size="sm" disabled={none} onClick={() => void remove()}>Delete</Button><Button tone="outline" size="sm" disabled={none} onClick={() => void wash(picked!).then((ok) => ok && setPicked(undefined))}>{wide ? 'Send to laundry' : 'Wash'}</Button><Button arrow={wide} size={wide ? 'md' : 'sm'} disabled={none} onClick={() => void go(`/outfits/new?pieces=${picked!.join(',')}`)}>{wide ? 'Create outfit' : 'New look'}</Button></div>
    </>;
  }
}

/** The address follows what is typed, a moment behind, so the box keeps its own text while someone is in it. */
function Find({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [term, setTerm] = useState(value);
  useEffect(() => { if (!document.activeElement?.closest('.s-wardrobe .search-pill')) setTerm(value); }, [value]);
  return <SearchBox value={term} onChange={(v) => { setTerm(v); onChange(v); }} label={label} />;
}

function Row({ piece: p }: { piece: Piece }) {
  const d = useData();
  const { open } = useDialogs();
  const hold = useLongPress(() => open(<QuickActions piece={p} />));
  const w = d.wears.get(p.id);
  return (
    <Link className="card-link" to={`/wardrobe/${p.id}`} draggable={false} {...hold}><div className="wrow" data-status={stateOf(p).status} data-fav={p.favourite}>
      <div className="wrow-piece"><Pic piece={p} /><div className="wrow-name"><strong>{p.name}</strong><span>{describe(p)}</span></div></div>
      <span className="wrow-status"><i /><span>{stateOf(p).label}</span></span><span className="wrow-num">{plural(w?.count ?? 0, 'wear')}</span><span className="wrow-num">{money(costPerWear(p.price, w?.count ?? 0), d.settings.currency)}</span><span className="wrow-last">{w?.last ? dayMonthYear(w.last) : 'Never'}</span><span className="wrow-fav">{p.favourite && <Icon name="heart" filled />}</span>
    </div></Link>
  );
}

function Filters() {
  const d = useData();
  const { close } = useDialogs();
  const [q, setQ] = useSearchParams();
  const [f, setF] = useState(() => new URLSearchParams(q));
  const edit = (fn: (n: URLSearchParams) => void) => setF((o) => { const n = new URLSearchParams(o); n.delete('find'); fn(n); return n; });
  const flip = (k: string, v: string) => edit((n) => { const cur = list(n.get(k)); const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]; if (next.length) n.set(k, next.join(',')); else n.delete(k); });
  const count = pick(d.pieces, (p) => p.category);
  const tags = [...pick(d.pieces.flatMap((p) => p.tags), (t) => t)].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([t]) => t);
  const shown = select(d, f).length;
  const chip = (k: string, v: string, label: string, n: number, dot?: Care) => { const on = list(f.get(k)).includes(v); return <button key={v} type="button" className={`fchip2${on ? ' on' : ''}`} aria-pressed={on} onClick={() => flip(k, v)}>{dot && <CareDot status={dot} />}{label} <b>{n}</b></button>; };
  return (
    <Modal kicker="Wardrobe" title="Narrow" accent="the edit." foot={<><button type="button" className="linkish" onClick={() => setF(new URLSearchParams())}>Reset all</button><Button arrow onClick={() => { setQ(f, { replace: true }); close(); }}>Show {plural(shown, 'piece')}</Button></>}>
      <div className="fsec"><div className="flabel">Category</div><div className="fchips">{[...count].map(([c, n]) => chip('cat', c, c, n))}</div></div>
      <div className="fsec"><div className="flabel">Care</div><div className="fchips">{(['clean', 'press', 'dirty'] as Care[]).map((c) => chip('care', c, careLabel[c], d.home.filter((p) => p.status === c).length, c))}{d.home.length < d.pieces.length && chip('care', 'away', 'Away', d.pieces.length - d.home.length)}</div></div>
      {tags.length > 0 && <div className="fsec"><div className="flabel">Tags</div><div className="fchips">{tags.map((t) => { const on = f.getAll('tag').includes(t); return <button key={t} type="button" className={`tagchip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => edit((n) => (on ? n.delete('tag', t) : n.append('tag', t)))}>#{t}</button>; })}</div></div>}
      <Select label="Sort by" value={f.get('sort') ?? 'recent'} onChange={(v) => edit((n) => (v === 'recent' ? n.delete('sort') : n.set('sort', v)))} options={sorts} />
      <div className="autorow"><div className="autorow-txt"><strong>Favourites only</strong><span>Show the pieces you’ve hearted</span></div><Toggle on={f.has('fav')} onChange={(v) => edit((n) => (v ? n.set('fav', '1') : n.delete('fav')))} label="Favourites only" /></div>
    </Modal>
  );
}
function pick<T>(items: T[], key: (t: T) => string) { const m = new Map<string, number>(); for (const i of items) m.set(key(i), (m.get(key(i)) ?? 0) + 1); return m; }
