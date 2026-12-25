/** Calendar day in the user's own time zone, as YYYY-MM-DD. */
export type Day = string;
export type Care = 'clean' | 'press' | 'dirty';

/** Every record has a stable id and timestamps so it can sync to a server later. */
export interface Row {
  id: string;
  createdAt: number;
  updatedAt: number;
}

export interface Gone {
  how: 'sold' | 'donated' | 'given' | 'worn';
  on: Day;
  /** What it sold for. */
  got?: number;
  /** Looks it was part of, so bringing it back can put it back. */
  looks: string[];
}

/** Something the person is thinking of buying. */
export interface Wish {
  on: Day;
  link?: string;
  /** The day they decided against it. */
  passed?: Day;
}

/** Owned, but not here to be worn. */
export interface Away {
  how: 'lent' | 'repair' | 'stored';
  since: Day;
  /** Who has it, or where it is. */
  where?: string;
  back?: Day;
}

/** How to wash something, as its care label says. */
export interface Label { how: 'machine' | 'hand' | 'dry'; temp?: number; gentle?: boolean }

/** Something small to fix. The piece is still here, but it isn't suggested until it's done. */
export interface Mend { what: string; on: Day }

/** How a worn look was. Without any answer, they were asked and didn't want to say. */
export interface Feel {
  warmth?: 'cold' | 'right' | 'warm';
  love?: 'yes' | 'fine' | 'no';
  /** How warm the day was, in °C, if that was known. */
  temp?: number;
}

/** A game with the clothes they own. How it's going is worked out from what they log. */
export interface Challenge { kind: 'ten' | 'fresh' | 'forgotten'; start: Day; pieceIds: string[] }
export interface Medal { kind: Challenge['kind']; on: Day }

export interface Piece extends Row {
  name: string;
  category: string;
  status: Care;
  favourite: boolean;
  colour?: string;
  size?: string;
  fabric?: string;
  careNotes?: string;
  /** Set by the person. Without it, the care notes are read for one. */
  label?: Label;
  price?: number;
  boughtOn?: Day;
  tags: string[];
  /** Goes to "press" instead of "clean" when a wash finishes. */
  needsPress: boolean;
  /** Wears before it goes to the wash, where that differs from its category. 0 leaves it to the person. */
  washEvery?: number;
  /** When it last came out of the wash. */
  washedAt?: number;
  /** Not in the wardrobe: either let go, with `gone`, or not bought yet, with `wish`. */
  archived: boolean;
  gone?: Gone;
  wish?: Wish;
  away?: Away;
  mend?: Mend;
  /** Up to four, the first is the cover. */
  photoIds: string[];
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
  /** When it was logged, which is after `createdAt` if it was planned first. */
  loggedAt?: number;
  /** A picture of the person wearing it. */
  photo?: string;
  feel?: Feel;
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

export interface Place { name: string; lat: number; lon: number }

export interface Trip extends Row {
  name: string;
  city: string;
  start: Day;
  end: Day;
  /** Titles only. Looks come from the calendar entries on the same days. */
  days: { day: Day; title?: string; note?: string }[];
  place?: Place;
  packing: PackItem[];
}

export interface Settings {
  id: 'me';
  name: string;
  email: string;
  place?: Place;
  currency: string;
  theme: 'light' | 'dark' | 'system';
  weekStartsMonday: boolean;
  autoCare: boolean;
  weatherEdits: boolean;
  nudges: boolean;
  /** Whether Today asks how a look felt. Asked unless switched off. */
  askFeel?: boolean;
  categories: string[];
  /** Wears before a wash, for the categories where they changed it. */
  washAfter?: Record<string, number>;
  challenge?: Challenge;
  /** Challenges they finished, oldest first. */
  medals?: Medal[];
  /** The last time they swapped seasons, or said it wasn't needed. */
  swapped?: { to: 'warm' | 'cold'; on: Day };
  /** Insight cards the person has switched off. */
  hiddenInsights: string[];
  /** True while the sample wardrobe is loaded. */
  sample: boolean;
  /** What they'd like to spend on clothes in a month. */
  budget?: number;
  /** Their time zone, so "today" means the same to an assistant asked from anywhere. */
  zone?: string;
  lastBackup?: number;
  updatedAt: number;
}

/** The account this device is signed in to. */
export interface Account {
  key: 'account';
  id: string;
  email: string;
  /** Signed in through Google, so there may be no password. */
  google?: 1;
  /** The last change number read from the account. */
  cursor: number;
  /** When the last full pass finished. */
  at?: number;
  /** Set once signed out. The rest stays, so signing back in to the same account carries on. */
  out?: 1;
}

/** A row as the account last had it. See sync.ts. */
export interface Synced {
  key: string;
  kind: 'pieces' | 'outfits' | 'entries' | 'loads' | 'trips' | 'settings' | 'photos';
  id: string;
  /** This device's `updatedAt` when they matched, or -1 if they don't. */
  local: number;
  /** The account's version. */
  edited: number;
}

/** A photo of a worn look that the account has, or might have when `local` is -1. */
export interface Sent { id: string; local: number }
