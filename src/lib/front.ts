let now = false;
/** Whether this browser has gone past the front page before. */
export const entered = () => { try { return now || localStorage.getItem('entered') === '1'; } catch { return now; } };
export const enter = () => { now = true; try { localStorage.setItem('entered', '1'); } catch { /* private mode: it holds until the tab closes */ } };
/** Where the website serves the Android app from. Not set in the app itself. */
export const apk: string | undefined = import.meta.env.VITE_APK || undefined;
