const now = new Map<string, string>();
/** Small notes about this device. In a private window they last until the tab closes. */
const note = (key: string) => { try { return now.get(key) ?? localStorage.getItem(key); } catch { return now.get(key); } };
const keep = (key: string, value: string) => { now.set(key, value); try { localStorage.setItem(key, value); } catch { /* private mode */ } };

/** Whether this browser has gone past the front page before. */
export const entered = () => note('entered') === '1';
export const enter = () => keep('entered', '1');

/** Whether someone has been through the first steps here, or chose to skip them. */
export const started = () => note('started') === '1';
/** Ends the first steps. The tour follows for people who are new. */
export function start(isNew: boolean) { enter(); keep('started', '1'); if (isNew && !note('tour')) keep('tour', 'due'); }

export const tourDue = () => note('tour') === 'due';
export const askTour = () => keep('tour', 'due');
export const endTour = () => keep('tour', 'done');

/** The short list of first things to do, until it's done or put away. */
export const firstsHidden = () => note('firsts') === 'off';
export const hideFirsts = () => keep('firsts', 'off');

/** Where the website serves the Android app from. Not set in the app itself. */
export const apk: string | undefined = import.meta.env.VITE_APK || undefined;
