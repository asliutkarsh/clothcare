import { labelOf, labelText } from '../data/care';
import { daysBetween, today } from '../data/days';
import type { Data } from '../data/shape';
import type { Piece } from '../data/types';
import { monthYear, plural } from './format';

export interface Listing { title: string; text: string; /** A place to start, not a valuation. */ price?: number }

/** An advert from what is known about a piece. It says nothing about its condition beyond how often it was worn. */
export function listing(p: Piece, d: Data): Listing {
  const n = d.wears.get(p.id)?.count ?? 0, label = labelOf(p);
  const colour = p.colour && p.colour !== 'Multi' && !p.name.toLowerCase().includes(p.colour.toLowerCase()) ? `${p.colour} ` : '';
  const title = `${colour}${p.name}${p.size ? `, size ${p.size}` : ''}`;
  const facts = [
    p.size && `Size: ${p.size}`, p.colour && `Colour: ${p.colour === 'Multi' ? 'Several' : p.colour}`, p.fabric && `Fabric: ${p.fabric}`,
    label && `Care: ${labelText(label)}`, p.boughtOn && `Bought: ${monthYear(p.boughtOn)}`,
    `Worn: ${n === 0 ? 'never, as far as I logged' : n === 1 ? 'once' : plural(n, 'time')}`,
  ].filter(Boolean);
  // People ask more for what is new, and less for what has seen a few years.
  const years = p.boughtOn ? Math.max(0, daysBetween(p.boughtOn, today())) / 365 : 1, part = (n === 0 ? 0.6 : n < 6 ? 0.48 : n < 21 ? 0.36 : n < 61 ? 0.26 : 0.18) * Math.max(0.5, 1 - years * 0.08);
  const raw = p.price ? p.price * part : 0, step = raw > 200 ? 10 : raw > 20 ? 5 : 1, price = raw >= 1 ? Math.round(raw / step) * step || step : undefined;
  return { title, text: [title, '', ...facts, '', 'Message me for more photos or measurements.'].join('\n'), price };
}
