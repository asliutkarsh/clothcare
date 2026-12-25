import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { MAX_PHOTOS } from '../data/actions';
import { Page } from '../components/shell';
import { Button, Empty, Head, Icon, MenuRow } from '../components/ui';
import { useAi } from '../lib/ai';
import { money, plural } from '../lib/format';
import { giveIncoming, readShare, takeShared, type Shared as Got } from '../lib/shared';
import { useData } from '../lib/store';

/** Where photos and links from other apps arrive: what are they? */
export default function Shared() {
  const [q] = useSearchParams();
  // Something new shared while this is open starts over.
  return <Arrived key={q.get('n') ?? ''} />;
}

// Kept outside the screen, so coming back to it with the back button still shows it.
let last: Got | undefined;

function Arrived() {
  const { settings } = useData();
  const smart = useAi();
  const go = useNavigate();
  const [got, setGot] = useState<Got | null>();
  useEffect(() => { let live = true; void takeShared().catch(() => undefined).then((g) => { if (g) last = g; if (live) setGot(last ?? null); }); return () => { live = false; }; }, []);
  const said = useMemo(() => got && readShare(got, settings.currency), [got, settings.currency]);
  const urls = useMemo(() => got?.photos.slice(0, 8).map((f) => URL.createObjectURL(f)) ?? [], [got]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  if (got === undefined) return <Page slug="shared" title="Shared" back={{ to: '/', label: 'Shared with ClothCare' }}><span className="pic-wait shared-wait" /></Page>;
  const n = got?.photos.length ?? 0;
  if (!got || !said || (!n && !said.link && !said.name)) return (
    <Page slug="shared" title="Shared" back={{ to: '/', label: 'Shared with ClothCare' }}>
      <Empty icon="share" title="Nothing arrived" action={<Button to="/wardrobe/new">Add a piece</Button>}>Share a photo from your gallery or a link from a shop, and choose ClothCare.</Empty>
    </Page>
  );
  const start = { name: said.name, colour: said.colour, price: said.price, link: said.link };
  const to = (path: string, photos = got.photos) => () => { giveIncoming(photos); void go(path, { state: { shared: true, start } }); };
  const wish = <MenuRow icon="bag" label="I’m thinking of buying it" detail="See what you own that’s like it" onClick={to('/wishlist', got.photos.slice(0, 1))} />;
  const bill = <MenuRow icon="receipt" label={n > 1 ? 'A receipt or an order, in parts' : 'A receipt or an order'} detail="Read the pieces and prices from it" onClick={to('/wardrobe/new/order')} />;
  const own = <MenuRow icon="shirt" label="It’s mine" detail="Add it to your wardrobe" onClick={to('/wardrobe/new', got.photos.slice(0, MAX_PHOTOS))} />;
  return (
    <Page slug="shared" title="Shared" back={{ to: '/', label: 'Shared with ClothCare' }}>
      <Head kicker={n ? plural(n, 'photo') : new URL(said.link ?? 'https://x').hostname.replace(/^www\./, '')} title={n > 1 ? 'What are' : 'What is'} accent={n > 1 ? 'these?' : 'this?'} />
      <div className="sharedgrid">
        {n > 0 ? <div className="sharedpics" data-n={Math.min(urls.length, 4)}>{urls.slice(0, 4).map((u, i) => <span key={u}><img src={u} alt={`Photo ${i + 1}`} />{i === 3 && n > 4 && <b>+{n - 4}</b>}</span>)}</div>
          : <div className="sharedlink"><span className="mrow-ic"><Icon name="link" /></span><div><strong>{said.name || 'A link'}</strong><small>{[said.price !== undefined && money(said.price, settings.currency), said.link].filter(Boolean).join(' · ')}</small></div></div>}
        <div className="rows">
          {n > 1 ? <>
            <MenuRow icon="shirt" label={`${plural(n, 'piece')} of mine`} detail="Each photo becomes one" onClick={to('/wardrobe/new/many')} />
            {n <= MAX_PHOTOS && <MenuRow icon="photo" label="One piece, seen from all sides" detail="All of them on the same piece" onClick={to('/wardrobe/new')} />}
            {smart && n <= 3 && bill}
          </> : n ? <>{own}<MenuRow icon="camera" label="It’s what I wore" detail="Put it in your outfit diary" onClick={to('/diary/new')} /><MenuRow icon="wand" label="Dress me in its colours" detail="A look like this from what you own" onClick={to('/ideas/picture')} />{smart && bill}{wish}</> : <>{wish}{own}</>}
        </div>
      </div>
    </Page>
  );
}
