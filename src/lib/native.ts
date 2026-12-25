import { App } from '@capacitor/app';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const native = Capacitor.isNativePlatform();

/** On Android, back closes an open dialog first, then goes back, then leaves the app. */
export function handleBackButton() {
  if (!native) return;
  void App.addListener('backButton', ({ canGoBack }) => {
    const open = [...document.querySelectorAll('dialog')].filter((d) => d.open).at(-1);
    if (open) open.dispatchEvent(new Event('cancel', { cancelable: true }));
    else if (canGoBack && history.state?.idx > 0) history.back();
    else void App.exitApp();
  });
}

type Theme = 'light' | 'dark' | 'system';
export const savedTheme = () => { try { return localStorage.getItem('theme') as Theme | null ?? 'system'; } catch { return 'system'; } };
/** `keep` is off for a page that is always drawn one way. */
export function applyTheme(theme: Theme, keep = true) {
  if (keep) try { localStorage.setItem('theme', theme); } catch { /* private mode: the choice lasts for this visit */ }
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#151612' : '#F1EDE4');
  if (native) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
}

const cancelled = (e: unknown) => /cancel|abort/i.test(String((e as Error)?.name) + String((e as Error)?.message));

/** Saves a file: a download on the web, the share sheet on Android. Returns false if the person backed out. */
export async function saveFile(name: string, text: string) {
  if (!native) { download(name, new Blob([text], { type: 'application/json' })); return true; }
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  try { await Share.share({ title: name, files: [uri], dialogTitle: 'Save your backup' }); return true; } catch (e) { if (cancelled(e)) return false; throw e; }
}

const toBase64 = (blob: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(blob); });

/** Whether this device can hand a picture to another app. Elsewhere it can only be saved. */
export const canSharePictures = native || (typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }));

/** Passes a picture to the share sheet. */
export async function sharePicture(name: string, title: string, blob: Blob): Promise<boolean> {
  try {
    if (native) {
      const { uri } = await Filesystem.writeFile({ path: name, data: await toBase64(blob), directory: Directory.Cache });
      await Share.share({ title, files: [uri], dialogTitle: title });
    } else await navigator.share({ title, files: [new File([blob], name, { type: blob.type })] });
    return true;
  } catch (e) { if (cancelled(e)) return false; throw e; }
}

/** Hands an advert to the share sheet, with its photos where the other app takes them. */
export async function shareListing(title: string, text: string, photos: File[]): Promise<boolean> {
  try {
    if (native) {
      const files = await Promise.all(photos.map(async (f, i) => (await Filesystem.writeFile({ path: `listing-${i + 1}.${f.name.split('.').at(-1)}`, data: await toBase64(f), directory: Directory.Cache })).uri));
      await Share.share({ title, text, ...(files.length && { files }), dialogTitle: title });
    } else await navigator.share({ title, text, ...(photos.length && navigator.canShare?.({ files: photos }) && { files: photos }) });
    return true;
  } catch (e) { if (cancelled(e)) return false; throw e; }
}

export function download(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
