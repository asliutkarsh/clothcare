import { useEffect, useRef, useState } from 'react';
import type { Place } from '../data/types';
import { findPlaces } from '../lib/weather';
import { Field, Icon } from './ui';

/** A town search. Only the text typed here is sent to the weather service, to find matches. */
export function PlaceField({ label, value, hint, onText, onPlace }: { label: string; value: string; hint?: string; onText: (t: string) => void; onPlace: (p: Place) => void }) {
  const [found, setFound] = useState<Awaited<ReturnType<typeof findPlaces>>>([]);
  const [note, setNote] = useState('');
  const typed = useRef(false);
  useEffect(() => {
    if (!typed.current || value.trim().length < 2) { setFound([]); setNote(''); return; }
    let live = true;
    const t = setTimeout(() => {
      findPlaces(value.trim()).then((r) => { if (live) { setFound(r); setNote(r.length ? '' : 'No match. You can still use this name, without a forecast.'); } }, () => live && setNote('Can’t look up places right now. You can still use this name.'));
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [value]);
  return (
    <div className="placefield">
      <Field label={label} value={value} hint={note || hint} maxLength={80} placeholder="Town or city" onChange={(e) => { typed.current = true; onText(e.target.value); }} />
      {found.length > 0 && (
        <ul className="places">
          {found.map((p) => <li key={`${p.lat},${p.lon}`}><button type="button" onClick={() => { typed.current = false; setFound([]); onPlace({ name: p.name, lat: p.lat, lon: p.lon }); }}><Icon name="pin" /><span><strong>{p.name}</strong> {p.detail}</span></button></li>)}
        </ul>
      )}
    </div>
  );
}
