import { TypeRegistry } from "@polkadot/types";
import { stringToHex } from "@polkadot/util";
import { blake2AsHex, decodeAddress } from "@polkadot/util-crypto";

/** Purchase protocol v1. Fixed SCALE tuples are shared with pallet-purchases. */
export type AccessKind =
  | "permanent"
  | "timed"
  | "membership"
  | "credits"
  | "item";
export interface PurchaseTerms {
  version: 1;
  origin: string;
  productId: string;
  title: string;
  resourceId: string;
  kind: AccessKind;
  durationSeconds: number;
  quantity: number;
  policy: string;
  policyVersion: number;
  productVersion: number;
}
export interface PurchaseOrder {
  version: 1;
  genesisHash: string;
  payer: string;
  merchant: string;
  amount: string;
  expiresAt: number;
  salt: string;
  termsHash: string;
  orderRef: string;
  terms: PurchaseTerms;
}
const registry = new TypeRegistry();
const kinds: AccessKind[] = [
  "permanent",
  "timed",
  "membership",
  "credits",
  "item",
];
const hash = /^0x[0-9a-f]{64}$/;
export function hashPurchaseTerms(t: PurchaseTerms): string {
  if (t.version !== 1 || !kinds.includes(t.kind))
    throw Error("Unsupported purchase terms");
  for (const [name, value, max] of [
    ["origin", t.origin, 256],
    ["productId", t.productId, 128],
    ["title", t.title, 180],
    ["resourceId", t.resourceId, 128],
    ["policy", t.policy, 512],
  ] as const) {
    if (
      typeof value !== "string" ||
      !value.length ||
      new TextEncoder().encode(value).length > max ||
      new TextDecoder("utf-8", { fatal: true }).decode(
        new TextEncoder().encode(value)
      ) !== value
    )
      throw Error(`Invalid ${name}`);
  }
  const origin = new URL(t.origin);
  if (
    origin.origin !== t.origin ||
    !["https:", "http:"].includes(origin.protocol)
  )
    throw Error("Invalid storefront origin");
  if (!t.policy.startsWith(t.origin + "/"))
    throw Error("Policy must be on the storefront");
  for (const n of [
    t.durationSeconds,
    t.quantity,
    t.policyVersion,
    t.productVersion,
  ])
    if (!Number.isSafeInteger(n) || n < 0 || n > 0xffffffff)
      throw Error("Invalid purchase integer");
  if (t.quantity < 1 || t.productVersion < 1 || t.policyVersion < 1)
    throw Error("Invalid product version or quantity");
  if (["timed", "membership"].includes(t.kind) !== t.durationSeconds > 0)
    throw Error("Invalid access duration");
  return blake2AsHex(
    registry
      .createType("(u8,Bytes,Bytes,Bytes,Bytes,u8,u32,u32,Bytes,u32,u32)", [
        1,
        ...[t.origin, t.productId, t.title, t.resourceId].map(stringToHex),
        kinds.indexOf(t.kind),
        t.durationSeconds,
        t.quantity,
        stringToHex(t.policy),
        t.policyVersion,
        t.productVersion,
      ])
      .toU8a(),
    256
  );
}
export function purchaseReference(
  o: Omit<PurchaseOrder, "orderRef" | "terms">
): string {
  if (
    o.version !== 1 ||
    !hash.test(o.genesisHash) ||
    !hash.test(o.salt) ||
    !hash.test(o.termsHash) ||
    !/^[1-9]\d{0,38}$/.test(o.amount) ||
    BigInt(o.amount) > (1n << 128n) - 1n ||
    !Number.isSafeInteger(o.expiresAt) ||
    o.expiresAt < 1 ||
    o.expiresAt >= 0xffffffff
  )
    throw Error("Invalid purchase order");
  return blake2AsHex(
    registry
      .createType("([u8;16],H256,AccountId,AccountId,u128,u32,[u8;32],H256)", [
        stringToHex("WIKA_PURCHASE_V1"),
        o.genesisHash,
        decodeAddress(o.payer),
        decodeAddress(o.merchant),
        o.amount,
        o.expiresAt,
        o.salt,
        o.termsHash,
      ])
      .toU8a(),
    256
  );
}
export function validatePurchaseOrder(
  o: PurchaseOrder,
  origin?: string
): PurchaseOrder {
  if (
    !o ||
    !o.terms ||
    hashPurchaseTerms(o.terms) !== o.termsHash ||
    purchaseReference(o) !== o.orderRef ||
    (origin !== undefined && o.terms.origin !== origin)
  )
    throw Error("Purchase terms changed or wrong storefront");
  if (BufferlessEqual(decodeAddress(o.payer), decodeAddress(o.merchant)))
    throw Error("Cannot purchase from your own wallet");
  return o;
}
function BufferlessEqual(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
export interface CommerceAccess {
  resourceId: string;
  allowed: boolean;
  balance: number;
  expiresAt: number | null;
  via: "membership" | "purchase";
}
export interface PurchaseReceipt {
  id: string;
  genesisHash: string;
  orderRef: string;
  blockHash: string;
  txHash: string;
  eventIndex: number;
  blockNumber: number;
  paidAt: number;
  amount: string;
  merchant: string;
}
export interface MerchantOrderStatus {
  order: PurchaseOrder;
  status: "created" | "paid";
  receipt: PurchaseReceipt | null;
  access: CommerceAccess;
}

export interface CommerceWallet {
  enable(name: string): Promise<{
    accounts: { get(): Promise<{ address: string; name?: string }[]> };
    signer: {
      signRaw(payload: {
        address: string;
        data: string;
        type: "bytes";
      }): Promise<{ signature: string }>;
    };
  }>;
  purchase(order: PurchaseOrder): Promise<{
    orderRef: string;
    blockHash: string;
    txHash: string;
    eventIndex: number;
  }>;
  reopenApproval(): Promise<unknown>;
}
export function createCommerceClient(base = "/commerce-api") {
  async function request(path: string, body?: unknown) {
    const res = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const value = await res.json();
    if (!res.ok) throw Error(value.error ?? "Merchant unavailable");
    return value;
  }
  return {
    async connect(wallet: CommerceWallet) {
      const injected = await wallet.enable("Wika checkout");
      const accounts = await injected.accounts.get();
      if (!accounts[0]) throw Error("Share a wallet account to continue");
      const address = accounts[0].address;
      const challenge = await request("/auth/challenge", { address });
      const signed = await injected.signer.signRaw({
        address,
        data: stringToHex(challenge.message),
        type: "bytes",
      });
      await request("/auth/verify", {
        id: challenge.id,
        signature: signed.signature,
      });
      return accounts[0];
    },
    catalog: () => request("/catalog"),
    session: () => request("/session"),
    createOrder: (
      productId: string,
      idempotencyKey: string
    ): Promise<PurchaseOrder> =>
      request("/orders", { productId, idempotencyKey }),
    getOrder: (orderRef: string): Promise<MerchantOrderStatus> =>
      request("/orders/" + encodeURIComponent(orderRef)),
    async checkout(
      wallet: CommerceWallet,
      order: PurchaseOrder
    ): Promise<MerchantOrderStatus> {
      validatePurchaseOrder(order, location.origin);
      const receipt = await wallet.purchase(order);
      return request("/orders/" + order.orderRef + "/reconcile", receipt);
    },
    recover: (
      orderRef: string,
      receipt?: unknown
    ): Promise<MerchantOrderStatus> =>
      request(
        "/orders/" + encodeURIComponent(orderRef) + "/reconcile",
        receipt ?? {}
      ),
    access: (resourceId: string): Promise<CommerceAccess> =>
      request("/access?resourceId=" + encodeURIComponent(resourceId)),
    consume: (
      resourceId: string,
      idempotencyKey: string
    ): Promise<{ balance: number }> =>
      request("/credits/consume", { resourceId, idempotencyKey }),
    logout: () => request("/auth/logout", {}),
  };
}
/** Opt-in plain JavaScript binding. Call connect explicitly before checkout. */
export function bindPurchaseButtons(
  root: ParentNode,
  wallet: CommerceWallet,
  base?: string
) {
  const client = createCommerceClient(base),
    listeners: Array<() => void> = [];
  for (const button of Array.from(
    root.querySelectorAll<HTMLButtonElement>("button[data-wika-product]")
  )) {
    const click = async () => {
      if (button.disabled) return;
      button.disabled = true;
      try {
        const order = await client.createOrder(
          button.dataset.wikaProduct!,
          crypto.randomUUID()
        );
        const result = await client.checkout(wallet, order);
        button.dispatchEvent(
          new CustomEvent("wika:purchase", { detail: result, bubbles: true })
        );
      } catch (error) {
        button.dispatchEvent(
          new CustomEvent("wika:error", { detail: error, bubbles: true })
        );
      } finally {
        button.disabled = false;
      }
    };
    button.addEventListener("click", click);
    listeners.push(() => button.removeEventListener("click", click));
  }
  return () => listeners.forEach((remove) => remove());
}
