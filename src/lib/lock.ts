/** Optional passphrase lock for backups: PBKDF2-SHA256 and AES-256-GCM from the browser's own crypto. */
const ROUNDS = 600_000;
const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function key(phrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(phrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function lockText(text: string, phrase: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(phrase, salt, ROUNDS), new TextEncoder().encode(text));
  return JSON.stringify({ app: 'clothcare-locked', rounds: ROUNDS, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) });
}

export const isLocked = (text: string) => /^\s*\{\s*"app"\s*:\s*"clothcare-locked"/.test(text);

export async function unlockText(text: string, phrase: string) {
  try {
    const f = JSON.parse(text);
    if (!(f.rounds > 0 && f.rounds <= 5_000_000)) throw new Error();
    const k = await key(phrase, bytes(f.salt), f.rounds);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(f.iv) }, k, bytes(f.data)));
  } catch { throw new Error('That passphrase doesn’t open this backup.'); }
}
