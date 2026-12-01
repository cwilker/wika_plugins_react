import { canonicalPageUrl } from "./page-identity";

// A small URL-boundary codec: no chain client, type registry, cryptography or server lookup.
// Signature verification and transaction validation still use the original SCALE bytes.
export const SHARE_LIFETIME_MS = 30n * 24n * 60n * 60n * 1000n;
export const COMPACT_SHARE_PATTERN = /^c1\.[A-Za-z0-9_-]{184}$/;
const COMPACT_BYTES = 138;
const invalid = (): never => { throw new Error("Invalid compact Wika share encoding or lifetime."); };
function base64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function hex(bytes: Uint8Array): string {
  return "0x" + Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}
function write(bytes: Uint8Array, offset: number, length: number, value: bigint, little = false) {
  if (value < 0n || value >= (1n << BigInt(length * 8))) invalid();
  for (let i = 0; i < length; i++) { bytes[offset + (little ? i : length - i - 1)] = Number(value & 255n); value >>= 8n; }
}
function read(bytes: Uint8Array, offset: number, length: number, little = false): bigint {
  let value = 0n;
  for (let i = 0; i < length; i++) value = (value << 8n) | BigInt(bytes[offset + (little ? length - i - 1 : i)]!);
  return value;
}
function lifetime(issued: bigint, expires: bigint): bigint {
  const duration = expires - issued;
  if (duration <= 0n || duration > SHARE_LIFETIME_MS) invalid();
  return duration;
}
/** Convert a canonical hex SCALE authorization to compact transport, omitting its URL. */
export function compactPersonalShareToken(token: string): string {
  if (token.length > 802 || !/^0x(?:[a-f0-9]{2})+$/i.test(token)) invalid();
  const bytes = Uint8Array.from(token.slice(2).match(/../g)!, byte => parseInt(byte, 16));
  if (bytes.length < 146) invalid();
  const mode = bytes[32]! & 3;
  if (mode > 1) invalid();
  const prefix = mode === 0 ? 1 : 2;
  const size = mode === 0 ? bytes[32]! >> 2 : (bytes[32]! | bytes[33]! << 8) >> 2;
  if (mode === 1 && size < 64 || size > 254 || bytes.length !== 32 + prefix + size + 32 + 16 + 64) invalid();
  const target = new TextDecoder("utf-8", {fatal:true}).decode(bytes.subarray(32 + prefix, 32 + prefix + size));
  if (canonicalPageUrl(target) !== target) invalid();
  const account = 32 + prefix + size, clock = account + 32;
  const issued = read(bytes, clock, 8, true), duration = lifetime(issued, read(bytes, clock + 8, 8, true));
  const packed = new Uint8Array(COMPACT_BYTES);
  packed.set(bytes.subarray(0, 32), 0);
  packed.set(bytes.subarray(account, clock), 32);
  write(packed, 64, 6, issued);
  write(packed, 70, 4, duration);
  packed.set(bytes.subarray(clock + 16), 74);
  return "c1." + base64(packed);
}
/** Reconstruct canonical SCALE bytes; the signature must subsequently authenticate target. */
export function expandCompactPersonalShareToken(token: string, target: string): string {
  if (!COMPACT_SHARE_PATTERN.test(token)) invalid();
  const packed = Uint8Array.from(atob(token.slice(3).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  if (packed.length !== COMPACT_BYTES || "c1." + base64(packed) !== token) invalid();
  const page = new TextEncoder().encode(canonicalPageUrl(target));
  const prefix = page.length < 64 ? 1 : 2, account = 32 + prefix + page.length, clock = account + 32;
  const bytes = new Uint8Array(clock + 16 + 64);
  bytes.set(packed.subarray(0, 32));
  const size = page.length << 2 | (prefix === 2 ? 1 : 0);
  bytes[32] = size & 255;
  if (prefix === 2) bytes[33] = size >> 8;
  bytes.set(page, 32 + prefix);
  bytes.set(packed.subarray(32, 64), account);
  const issued = read(packed, 64, 6), duration = read(packed, 70, 4);
  lifetime(issued, issued + duration);
  write(bytes, clock, 8, issued, true);
  write(bytes, clock + 8, 8, issued + duration, true);
  bytes.set(packed.subarray(74), clock + 16);
  return hex(bytes);
}
