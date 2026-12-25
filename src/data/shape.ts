import { today, weekOf } from './days';
import { wearsByPiece, wearsSinceWash, type Wear } from './stats';
import type { Day, Entry, Load, Outfit, Piece, Settings, Trip } from './types';

/** The rows as stored, with entries by day, loads by when they finished and trips by when they start. */
export interface Rows { pieces: Piece[]; outfits: Outfit[]; entries: Entry[]; loads: Load[]; trips: Trip[]; settings: Settings }

export interface Data {
  /** Everything owned. */
  pieces: Piece[];
  /** What is here to wear or wash: owned, and not lent out, in repair or stored. */
  home: Piece[];
  /** Things to maybe buy, the longest wanted first. */
  wishes: Piece[];
  outfits: Outfit[];
  /** Oldest day first. */
  entries: Entry[];
  loads: Load[];
  trips: Trip[];
  settings: Settings;
  piece: Map<string, Piece>;
  outfit: Map<string, Outfit>;
  byDay: Map<Day, Entry[]>;
  wears: Map<string, Wear>;
  /** Wears since the last wash. */
  unwashed: Map<string, number>;
  /** Wears per saved outfit. */
  looks: Map<string, Wear>;
  week: Day[];
}

/** Everything the screens and the MCP server read, worked out from the stored rows. */
export function shape(raw: Rows, day: Day): Data {
  const byDay = new Map<Day, Entry[]>();
  const looks = new Map<string, Wear>();
  for (const e of raw.entries) {
    byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
    if (e.kind === 'worn' && e.outfitId) looks.set(e.outfitId, { count: (looks.get(e.outfitId)?.count ?? 0) + 1, last: e.day });
  }
  const pieces = raw.pieces.filter((p) => !p.archived), piece = new Map(raw.pieces.map((p) => [p.id, p]));
  return {
    ...raw, byDay, looks, pieces,
    home: pieces.filter((p) => !p.away),
    wishes: raw.pieces.filter((p) => p.wish).sort((a, b) => a.wish!.on.localeCompare(b.wish!.on) || a.createdAt - b.createdAt),
    piece,
    outfit: new Map(raw.outfits.map((o) => [o.id, o])),
    wears: wearsByPiece(raw.entries),
    unwashed: wearsSinceWash(raw.entries, piece),
    week: weekOf(day, raw.settings.weekStartsMonday),
  };
}

/** Pieces of a look that still exist, in order. */
export const lookPieces = (ids: string[], d: Data) => ids.map((id) => d.piece.get(id)).filter((p) => p !== undefined);
export const nextPlan = (outfitId: string, d: Data) => d.entries.find((e) => e.kind === 'planned' && e.outfitId === outfitId && e.day >= today());
