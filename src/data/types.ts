/** Calendar day in the user's own time zone, as YYYY-MM-DD. */
export type Day = string;
export type Care = 'clean' | 'press' | 'dirty';

/** Every record has a stable id and timestamps so it can sync to a server later. */
export interface Row {
  id: string;
  createdAt: number;
  updatedAt: number;
}

export interface Piece extends Row {
  name: string;
  category: string;
  status: Care;
  favourite: boolean;
  colour?: string;
  size?: string;
  fabric?: string;
  careNotes?: string;
  price?: number;
  boughtOn?: Day;
  tags: string[];
  /** Goes to "press" instead of "clean" when a wash finishes. */
  needsPress: boolean;
  archived: boolean;
  photoId?: string;
}

export interface Photo extends Row {
  type: string;
  data: ArrayBuffer;
}

export interface Outfit extends Row {
  name: string;
  occasion?: string;
  tags: string[];
  pieceIds: string[];
  favourite: boolean;
  draft: boolean;
}

export interface Entry extends Row {
  day: Day;
  kind: 'planned' | 'worn';
  outfitId?: string;
  pieceIds: string[];
  /** Care status of each piece before it was worn, so logging can be undone. */
  before?: Record<string, Care>;
}

export interface Load extends Row {
  pieceIds: string[];
  litres: number;
  finishedAt: number;
}

export interface PackItem {
  id: string;
  label: string;
  detail?: string;
  pieceId?: string;
  packed: boolean;
}

export interface Trip extends Row {
  name: string;
  city: string;
  start: Day;
  end: Day;
  days: { day: Day; title?: string; outfitId?: string }[];
  packing: PackItem[];
}

export interface Settings {
  id: 'me';
  name: string;
  email: string;
  place?: { name: string; lat: number; lon: number };
  currency: string;
  theme: 'light' | 'dark' | 'system';
  weekStartsMonday: boolean;
  autoCare: boolean;
  weatherEdits: boolean;
  nudges: boolean;
  categories: string[];
  updatedAt: number;
}
