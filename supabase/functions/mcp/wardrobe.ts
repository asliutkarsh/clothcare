import { inZone, today } from '../../../src/data/days';
import { defaults } from '../../../src/data/rules';
import { shape, type Data, type Rows } from '../../../src/data/shape';
import type { Entry, Load, Outfit, Piece, Settings, Trip } from '../../../src/data/types';

/** Talks to the account with the caller's own token, so the rules in the database decide what it may see and change. */
export type Ask = (path: string, init?: RequestInit) => Promise<Response>;

interface Kinds { pieces: Piece; outfits: Outfit; entries: Entry; loads: Load; trips: Trip; settings: Settings }
type Kind = keyof Kinds;
interface Stored { kind: Kind; id: string; body: Record<string, unknown> | null; edited: number; seq: number }
/** One row to change. `make` gets the row as it is now, and may run again if a device changed it in the meantime. */
export type Edit = { [K in Kind]: { kind: K; id: string; make: (now?: Kinds[K]) => Kinds[K] | null } }[Kind];

const PAGE = 1000;
const key = (kind: string, id: string) => `${kind}:${id}`;
async function json<T>(res: Response): Promise<T> {
  if (res.ok) return res.json() as Promise<T>;
  const body = await res.text();
  if (body.includes('"54000"')) throw new Error('This account is full. Something has to be deleted in the app first.');
  console.error(res.status, new URL(res.url).pathname, body.slice(0, 200));
  throw new Error('The wardrobe can’t be reached right now. Try again in a minute.');
}

/** A person's wardrobe as it is at this moment. One is opened for every call, and nothing is kept between them. */
export class Wardrobe {
  private rows = new Map<string, Stored>();
  readonly d: Data;
  private constructor(private ask: Ask, private me: string, stored: Stored[]) {
    for (const s of stored) this.rows.set(key(s.kind, s.id), s);
    const of = <K extends Kind>(kind: K) => stored.filter((s) => s.kind === kind).map((s) => s.body as unknown as Kinds[K]);
    const raw: Rows = {
      pieces: of('pieces'), outfits: of('outfits'), loads: of('loads').sort((a, b) => a.finishedAt - b.finishedAt),
      entries: of('entries').sort((a, b) => a.day.localeCompare(b.day) || a.createdAt - b.createdAt), trips: of('trips').sort((a, b) => a.start.localeCompare(b.start)), settings: { ...defaults, ...of('settings')[0] },
    };
    this.d = inZone(raw.settings.zone, () => shape(raw, today()));
  }

  static async open(ask: Ask, me: string): Promise<Wardrobe> {
    const all: Stored[] = [];
    for (let seq = 0; ;) {
      const page = await json<Stored[]>(await ask(`/rest/v1/records?select=kind,id,body,edited,seq&body=not.is.null&seq=gt.${seq}&order=seq&limit=${PAGE}`));
      all.push(...page);
      if (page.length < PAGE) return new Wardrobe(ask, me, all);
      seq = page.at(-1)!.seq;
    }
  }

  /** Works something out with the person's own "today". */
  here<T>(job: () => T): T { return inZone(this.d.settings.zone, job); }

  /** Saves changes the way a device does. A row that moved on since it was read is changed again from how it is now. */
  async write(edits: Edit[]): Promise<void> {
    let todo = edits.map((e) => { const s = this.rows.get(key(e.kind, e.id)); return { e, now: s?.body, base: s?.edited }; });
    for (let tries = 0; tries < 4 && todo.length; tries++) {
      const changes = todo.map(({ e, now, base }) => {
        const body = (e.make as (now?: unknown) => object | null)(now ? structuredClone(now) : undefined);
        const edited = Math.max(Date.now(), (base ?? 0) + 1);
        return { kind: e.kind, id: e.id, body: body && { ...body, updatedAt: edited }, edited, base };
      });
      const { refused } = await json<{ refused: Omit<Stored, 'seq'>[] }>(await this.ask('/rest/v1/rpc/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ changes }) }));
      todo = refused.map((r) => ({ e: edits.find((e) => e.kind === r.kind && e.id === r.id)!, now: r.body, base: r.edited }));
    }
    if (todo.length) throw new Error('The wardrobe is being changed somewhere else right now. Try again in a moment.');
  }

  async photo(id: string): Promise<{ data: string; mimeType: string } | undefined> {
    const res = await this.ask(`/storage/v1/object/authenticated/photos/${this.me}/${id}`);
    if (!res.ok) return undefined;
    const bytes = new Uint8Array(await res.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { data: btoa(text), mimeType: res.headers.get('Content-Type') ?? 'image/jpeg' };
  }
}
