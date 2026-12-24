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

export function applyTheme(theme: 'light' | 'dark' | 'system') {
  try { localStorage.setItem('theme', theme); } catch { /* private mode: the choice lasts for this visit */ }
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#151612' : '#F1EDE4');
  if (native) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
}

const cancelled = (e: unknown) => /cancel|abort/i.test(String((e as Error)?.name) + String((e as Error)?.message));

/** Saves a file: a download on the web, the share sheet on Android. Returns false if the person backed out. */
export async function saveFile(name: string, text: string) {
  if (!native) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    return true;
  }
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  try { await Share.share({ title: name, files: [uri], dialogTitle: 'Save your backup' }); return true; } catch (e) { if (cancelled(e)) return false; throw e; }
}

/** Opens the share sheet, or copies the text where there is none. */
export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  try {
    if (native) await Share.share({ title, text });
    else if (navigator.share) await navigator.share({ title, text });
    else { await navigator.clipboard.writeText(text); return 'copied'; }
    return 'shared';
  } catch (e) { if (cancelled(e)) return 'cancelled'; throw e; }
}
