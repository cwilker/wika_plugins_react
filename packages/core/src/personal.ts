import type { ApiPromise } from "@polkadot/api";
import { TypeRegistry } from "@polkadot/types";
import { hexToU8a, stringToU8a, u8aConcat, u8aToHex, u8aWrapBytes } from "@polkadot/util";
import { blake2AsHex, cryptoWaitReady, sr25519Verify } from "@polkadot/util-crypto";
import { hashEconomicTerms, quoteEconomics, registerEconomics } from "./economics";
import { canonicalPageUrl } from "./page-identity";
import { SHARE_LIFETIME_MS, compactPersonalShareToken, expandCompactPersonalShareToken } from "./personal-transport";

export const SHARE_DOMAIN = "WIKA_SHARE_V1";
export { SHARE_LIFETIME_MS } from "./personal-transport";
const SHARE_TYPE = "WikaShareAuthorizationV1";
const SIGNATURE_TYPE = "[u8;64]";
const DOMAIN_TYPE = "[u8;13]";
const SHARE_TOKEN = `(${SHARE_TYPE},${SIGNATURE_TYPE})`;
const MAX_TOKEN = 2 + 2 * (32 + 2 + 254 + 32 + 8 + 8 + 64);

export interface PersonalShare {
  genesisHash: string;
  target: string;
  sharer: string;
  issuedAt: string;
  expiresAt: string;
}
export interface PersonalReferral {
  share: PersonalShare;
  signature: string;
}
function registerShare(registry: ApiPromise["registry"]) {
  registry.register({ [SHARE_TYPE]: {
    genesisHash: "[u8;32]", target: "Bytes", sharer: "AccountId32",
    issuedAt: "u64", expiresAt: "u64",
  } });
}
export function personalShareForCall(share: PersonalShare) {
  if (canonicalPageUrl(share.target) !== share.target || !/^https?:/.test(share.target))
    throw new Error("Invalid share destination.");
  return { ...share, target: u8aToHex(stringToU8a(share.target)) };
}
export function personalShareMessage(share: PersonalShare): Uint8Array {
  const registry = new TypeRegistry();
  registerShare(registry);
  return u8aConcat(stringToU8a(SHARE_DOMAIN), registry.createType(SHARE_TYPE, personalShareForCall(share)).toU8a());
}
export function encodePersonalShare(referral: PersonalReferral): string {
  const registry = new TypeRegistry();
  registerShare(registry);
  return registry.createType(SHARE_TOKEN, [personalShareForCall(referral.share), referral.signature]).toHex();
}
/** Compact links are transport only; signed messages and receipt digests stay unchanged. */
export function encodeCompactPersonalShare(referral: PersonalReferral): string {
  return compactPersonalShareToken(encodePersonalShare(referral));
}
export function decodeCompactPersonalShare(token: string, target: string): PersonalReferral {
  return decodePersonalShare(expandCompactPersonalShareToken(token, target));
}
export function personalShareDigest(referral: PersonalReferral): string {
  return blake2AsHex(hexToU8a(encodePersonalShare(referral)));
}
export function decodePersonalShare(token: string): PersonalReferral {
  if (token.length > MAX_TOKEN || !/^0x(?:[a-f0-9]{2})+$/i.test(token)) throw new Error("Invalid Wika share link.");
  const registry = new TypeRegistry();
  registerShare(registry);
  const tuple = registry.createType(SHARE_TOKEN, token);
  if (tuple.toHex() !== token.toLowerCase()) throw new Error("Invalid Wika share encoding.");
  const [fields, signature] = tuple.toJSON() as [PersonalShare, string];
  const share = { ...fields, target: new TextDecoder("utf-8", { fatal: true }).decode(hexToU8a(fields.target)),
    issuedAt: BigInt(fields.issuedAt).toString(), expiresAt: BigInt(fields.expiresAt).toString() };
  personalShareForCall(share);
  return { share, signature };
}
export function decodePersonalShareMessage(message: Uint8Array): PersonalShare | undefined {
  const domain = stringToU8a(SHARE_DOMAIN);
  if (domain.some((byte, index) => message[index] !== byte)) return;
  if (message.length - domain.length + 64 > (MAX_TOKEN - 2) / 2) throw new Error("Wika share message is too large.");
  return decodePersonalShare(u8aToHex(u8aConcat(message.subarray(domain.length), new Uint8Array(64)))).share;
}
export async function verifyPersonalShareSignature(referral: PersonalReferral): Promise<boolean> {
  const registry = new TypeRegistry();
  const account = registry.createType("AccountId32", referral.share.sharer);
  return /^0x[a-f0-9]{128}$/i.test(referral.signature) && await cryptoWaitReady()
    && sr25519Verify(u8aWrapBytes(personalShareMessage(referral.share)), hexToU8a(referral.signature), account.toU8a());
}
export function personalReferralReceipt(data: ArrayLike<{ toString(): string; toHex?(): string }>) {
  return { sharer: data[2].toString(), amount: data[3].toString(), shareDigest: data[4].toHex!() };
}
export async function quotePersonalReferral(api: ApiPromise, payer: string, referral: PersonalReferral, count: number, expiry?: string, at?: string) {
  const { share, signature } = referral;
  if (!api.tx.likes?.likeWithPersonalReferral) throw new Error("This network does not support personal referrals.");
  const base = await quoteEconomics(api, payer, share.target, "", count, "0", at);
  const now = BigInt(base.chainTime);
  const end = BigInt(share.expiresAt);
  const quoteExpiry = expiry ?? (end < now + 120_000n ? end : now + 120_000n).toString();
  if (BigInt(quoteExpiry) <= now || BigInt(quoteExpiry) > end || BigInt(quoteExpiry) - now > 300_000n
    || BigInt(share.issuedAt) > now || end - BigInt(share.issuedAt) > SHARE_LIFETIME_MS)
    throw new Error("This share link or quote has expired or is not yet valid.");
  const id = (address: string) => api.registry.createType("AccountId32", address).toHex();
  if (api.genesisHash.toHex() !== share.genesisHash || id(share.sharer) === id(payer)
    || !await verifyPersonalShareSignature(referral))
    throw new Error("This share link has an invalid signature, network, or referrer.");
  const economics = { ...base.economics!, recipient: share.sharer, referralToTarget: false,
    retainedOwner: id(base.economics!.targetOwner) === id(payer) ? base.economics!.ownerAmount : "0" };
  registerEconomics(api);
  registerShare(api.registry);
  const args = api.registry.createType(`(AccountId32,${SHARE_TYPE},${SIGNATURE_TYPE},u32,u64)`, [
    payer, personalShareForCall(share), signature, count, quoteExpiry,
  ]);
  const raw = await api.rpc.state.call("PersonalReferralApi_quote", u8aToHex(args.toU8a()), base.blockHash);
  const decoded = api.registry.createType("Result<(WikaEconomicTermsV2,[u8;32]),DispatchError>", raw.toHex());
  if (decoded.isErr) throw new Error("This payment is ineligible for a personal referral.");
  const [terms, hash] = decoded.asOk;
  const expected = blake2AsHex(api.registry.createType(
    `(${DOMAIN_TYPE},${SHARE_TYPE},${SIGNATURE_TYPE},u64,WikaEconomicTermsV2)`,
    [u8aToHex(stringToU8a(SHARE_DOMAIN)), personalShareForCall(share), signature, quoteExpiry, terms],
  ).toU8a());
  if (hash.toHex() !== expected || hashEconomicTerms(api, economics) !== blake2AsHex(terms.toU8a()))
    throw new Error("Personal referral quote does not match the payment terms.");
  return { ...base, quoteExpiry, termsHash: expected, economics, terms: { ...base.terms, ...economics } };
}
