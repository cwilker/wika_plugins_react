import { describe, expect, it } from "vitest";
import { u8aToHex, u8aWrapBytes } from "@polkadot/util";
import { Keyring } from "@polkadot/api";
import { cryptoWaitReady } from "@polkadot/util-crypto";
import {
  decodePersonalShare, decodePersonalShareMessage, encodePersonalShare, personalShareMessage,
  verifyPersonalShareSignature, encodeCompactPersonalShare, decodeCompactPersonalShare, personalShareDigest, SHARE_LIFETIME_MS,
} from "../src/personal";
import { compactPersonalShareToken, expandCompactPersonalShareToken } from "../src/index";

describe("personal share authorizations", () => {
  it("round trips a wallet-signed link and binds the destination and network", async () => {
    await cryptoWaitReady();
    const pair = new Keyring({ type: "sr25519" }).addFromUri("//Dave");
    const share = {
      genesisHash: "0x" + "11".repeat(32), target: "https://example.org/story",
      sharer: pair.address, issuedAt: "1700000000000", expiresAt: "1700000300000",
    };
    const message = personalShareMessage(share);
    const signature = u8aToHex(pair.sign(u8aWrapBytes(message)));
    const token = encodePersonalShare({ share, signature });
    expect(decodePersonalShareMessage(message)).toEqual(share);
    expect(decodePersonalShare(token)).toEqual({ share, signature });
    expect(() => decodePersonalShare(token + "00")).toThrow();
    expect(await verifyPersonalShareSignature({ share, signature })).toBe(true);
    expect(await verifyPersonalShareSignature({ share: { ...share, target: "https://example.org/other" }, signature })).toBe(false);
    expect(await verifyPersonalShareSignature({ share: { ...share, genesisHash: "0x" + "22".repeat(32) }, signature })).toBe(false);
  });
});

describe("compact personal share transport", () => {
  async function signed(target = "https://epoch.ai/eci?view=graph&tab=release-date") {
    await cryptoWaitReady();
    const pair = new Keyring({ type: "sr25519" }).addFromUri("//Dave");
    const share = { genesisHash: "0x" + "11".repeat(32), target, sharer: pair.address,
      issuedAt: "1796000000123", expiresAt: (1796000000123n + SHARE_LIFETIME_MS).toString() };
    return { share, signature: u8aToHex(pair.sign(u8aWrapBytes(personalShareMessage(share)))) };
  }
  it("uses 187 URL-safe characters and reconstructs the exact chain bytes and receipt digest", async () => {
    const referral = await signed(), legacy = encodePersonalShare(referral);
    const token = encodeCompactPersonalShare(referral);
    expect(token).toMatch(/^c1\.[A-Za-z0-9_-]{184}$/);
    expect(token.length).toBe(187);
    const transport = Buffer.from(token.slice(3), 'base64url');
    expect(transport.length).toBe(138);
    expect('0x' + transport.subarray(0,32).toString('hex')).toBe(referral.share.genesisHash);
    expect(transport.readUIntBE(64,6)).toBe(Number(referral.share.issuedAt));
    expect(transport.readUInt32BE(70)).toBe(Number(SHARE_LIFETIME_MS));
    expect('0x' + transport.subarray(74).toString('hex')).toBe(referral.signature);
    expect(token.length).toBeLessThan(legacy.length * 0.5);
    const decoded = decodeCompactPersonalShare(token, referral.share.target);
    expect(decoded).toEqual(referral);
    expect(encodePersonalShare(decoded)).toBe(legacy);
    expect(personalShareDigest(decoded)).toBe(personalShareDigest(referral));
    expect(await verifyPersonalShareSignature(decoded)).toBe(true);
  });
  it("matches SCALE at one/two-byte URL length boundaries and the maximum page length", async () => {
    for (const size of [63,64,254]) {
      const target = 'https://example.org/' + 'a'.repeat(size - 'https://example.org/'.length);
      const referral = await signed(target), legacy = encodePersonalShare(referral);
      const compact = compactPersonalShareToken(legacy);
      expect(compact).toBe(encodeCompactPersonalShare(referral));
      expect(compact.length).toBe(187);
      expect(expandCompactPersonalShareToken(compact,target)).toBe(legacy);
      expect(await verifyPersonalShareSignature(decodeCompactPersonalShare(compact,target))).toBe(true);
      expect(()=>compactPersonalShareToken(legacy+'00')).toThrow();
      expect(()=>compactPersonalShareToken(legacy.slice(0,-2))).toThrow();
    }
    expect(()=>compactPersonalShareToken('0x00')).toThrow();
  });
  it("still authenticates the omitted destination, network, account, clock and signature", async () => {
    const referral = await signed(), token = encodeCompactPersonalShare(referral);
    expect(await verifyPersonalShareSignature(decodeCompactPersonalShare(token, "https://example.org/other"))).toBe(false);
    expect(await verifyPersonalShareSignature(decodeCompactPersonalShare(token, referral.share.target + "&changed=1"))).toBe(false);
    const bytes = Uint8Array.from(atob(token.slice(3).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    for (const offset of [0, 32, 64, 70, 74, 137]) {
      const changed = bytes.slice(); changed[offset] ^= 1;
      const bad = "c1." + btoa(String.fromCharCode(...changed)).replace(/\+/g, "-").replace(/\//g, "_");
      const accepted = await Promise.resolve().then(() => verifyPersonalShareSignature(decodeCompactPersonalShare(bad, referral.share.target))).catch(() => false);
      expect(accepted).toBe(false);
    }
  });
  it("rejects unknown versions, padding, truncation, extra bytes and invalid lifetimes", async () => {
    const referral = await signed(), token = encodeCompactPersonalShare(referral);
    for (const bad of [token.replace('c1.', 'c2.'), token + '=', token.slice(0, -1), token + 'AAAA', 'c1.' + 'A'.repeat(184), token.replace('.', '/')])
      expect(() => decodeCompactPersonalShare(bad, referral.share.target)).toThrow();
    for (const duration of [0n, -1n, SHARE_LIFETIME_MS + 1n])
      expect(() => encodeCompactPersonalShare({...referral, share: {...referral.share, expiresAt: (BigInt(referral.share.issuedAt) + duration).toString()}})).toThrow();
    expect(() => encodeCompactPersonalShare({...referral, share: {...referral.share, issuedAt: (1n << 48n).toString(), expiresAt: ((1n << 48n) + 1n).toString()}})).toThrow();
    expect(() => decodeCompactPersonalShare(token, 'javascript:alert(1)')).toThrow();
  });
});
