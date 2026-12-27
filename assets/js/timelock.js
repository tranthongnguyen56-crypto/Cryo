/*
 * Cyro time-lock (ES module, loaded on demand by app.js).
 *
 * How a capsule is sealed:
 *   1. A random 256-bit key encrypts the message and every photo / voice note (AES-GCM).
 *   2. That key is time-lock encrypted to the drand "quicknet" round for the unlock date
 *      (tlock: identity-based encryption to a future drand signature).
 *   3. Only the encrypted pieces are stored. The key itself is thrown away.
 *
 * The drand network (League of Entropy: Cloudflare, Protocol Labs, universities…) publishes a
 * signature every 3 seconds. The signature for the unlock round doesn't exist until that moment,
 * so nobody (the user, Cyro, anyone with the device or its storage) can decrypt early.
 * Changing the device clock doesn't help: the signature simply hasn't been published yet.
 *
 * Sealing works offline (it only needs drand's public key, bundled below). Opening needs
 * the internet, once, to fetch that round's signature.
 */
import {
  timelockEncrypt, timelockDecrypt, mainnetClient, roundAt, roundTime, defaultChainInfo, Buffer
} from '../vendor/tlock-js-0.9.0.mjs';

const CHAIN = defaultChainInfo; // drand quicknet: 3s rounds, bls-unchained-g1-rfc9380
// Encryption only needs the chain's public info, which never changes. No network needed.
const OFFLINE_CLIENT = { chain: () => ({ info: async () => CHAIN }) };
let network = null;
const client = () => network || (network = mainnetClient()); // verifies beacons against the chain key

// ── bytes helpers ──
function toB64(bytes) {
  const a = new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }

// ── AES-GCM (12-byte IV prepended to the ciphertext) ──
function aesKey(raw) { return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
export async function encryptBytes(rawKey, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(rawKey), bytes));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return out;
}
export async function decryptBytes(rawKey, data) {
  data = new Uint8Array(data);
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: data.subarray(0, 12) }, await aesKey(rawKey), data.subarray(12)));
}

// ── rounds ──
export function roundFor(date) { return roundAt(new Date(date).getTime(), CHAIN); }
export function openTimeOf(round) { return new Date(roundTime(CHAIN, round)); }

function lockError(code, message) { const e = new Error(message); e.code = code; return e; }

/**
 * Seal a message for a date.
 * Returns { key, lock }: `key` (raw bytes) is for encrypting media right now and must not be stored;
 * `lock` is what gets saved with the capsule.
 */
export async function sealContent({ message, unlockDate }) {
  if (!(window.crypto && crypto.subtle)) throw lockError('insecure', 'Sealing needs a secure connection (https or localhost).');
  const key = crypto.getRandomValues(new Uint8Array(32));
  const ct = await encryptBytes(key, new TextEncoder().encode(JSON.stringify({ message: message || '' })));
  const round = roundFor(unlockDate);
  const tlock = await timelockEncrypt(round, Buffer.from(key), OFFLINE_CLIENT);
  return {
    key,
    lock: { v: 1, scheme: 'tlock', chain: CHAIN.hash, round, tlock, ct: toB64(ct) }
  };
}

/**
 * Open a sealed capsule. Fetches the drand signature for its round.
 * Resolves { key, message }. Rejects with code 'too-early', 'offline' or 'failed'.
 */
export async function openContent(lock) {
  let key;
  try {
    key = new Uint8Array(await timelockDecrypt(lock.tlock, client()));
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (/too early/i.test(msg)) throw lockError('too-early', 'It is not time yet.');
    // The device clock may say it's time while drand hasn't reached the round: ask drand.
    try {
      const latest = await client().latest();
      if (latest && latest.round < lock.round) throw lockError('too-early', 'It is not time yet.');
    } catch (e2) {
      if (e2 && e2.code === 'too-early') throw e2;
      throw lockError('offline', 'Could not reach the drand network.');
    }
    throw lockError('failed', 'Could not open this capsule: ' + msg);
  }
  const pt = await decryptBytes(key, fromB64(lock.ct));
  return { key, message: JSON.parse(new TextDecoder().decode(pt)).message };
}
