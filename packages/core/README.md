# @wika/core

Framework-independent TypeScript client for Wika Node 4.x. Exports `WikaClient`, `createInjectedWallet`, `WikaError`, `formatAmount`, URL/count validation, and public wallet/client interfaces. Token amounts use `bigint`; signing stays in the wallet. Builds ESM, CommonJS, declarations, and source maps.

See the repository README for usage, wallet adapters, lifecycle, and live tests. The initial package is available through local workspaces or `npm pack`; it has not been published.

## Safe page claims (runtime 402)

`client.supportsSafeClaims` detects the new protocol; `client.claims` returns a stable `WikaClaimsClient`. Its `getPage` and `getPeriod` read one node snapshot and preserve integer base units. Current, historical and frozen earnings are distinguished. `createProof` uses wallet message signing and exact genesis/page/account/nonce/chain-time bindings; unsupported `signRaw` fails explicitly. Keep the accepted tag in the server-delivered HTML head for later withdrawal checks.

Use `claims.quote(address, action)` before `claims.submit(account, signer, action, options)`. Actions cover claim, verification, withdrawal, replacement final check, cooperative approval, objection, cancellation, expiry and no-quorum retry. Network fee estimate, verification charge and refundable bond are separate. Submission rechecks authorization and pricing; `maxTotal` rejects a larger quote before signing, not changes to actual network fees after inclusion. Finalized transaction receipts do not imply that a separate website verification has completed.

Page identity v1 uses the Rust fixture corpus: ASCII URIs, A-label hostnames, percent-encoded Unicode text, preserved semantic queries and trailing slashes. Ambiguous numeric hosts, encoded dot segments, trailing-dot hosts and IPv6 literals are rejected. Network destination safety is enforced separately by verifiers. The like client uses the node's new canonical identity when safe-claim storage is present and retains the legacy byte behavior for older nodes.

`WikaPortfolioClient` discovers account-filtered ownership periods, pending replacements and unfinished verification requests from the financial GraphQL indexer. It verifies chain identity and replay start, pins cursor batches to a finalized indexed snapshot, normalizes Wika SS58 addresses and preserves exact period ids. The default browser fetch retains its required global receiver; metadata processing timestamps normalize to ISO whether the query service returns milliseconds, numeric strings or ISO text. Invalid/missing times remain unavailable. Discovery records are hints; read node state through `claims.getPage` / `getPeriod` before displaying balances and use normal quotes/submissions for actions. `claims.getFinalizedHeight()` supplies the snapshot cap. The owners example implements pagination, lag labels and node confirmation.

The complete release still needs the remaining Linux/AMD64 integration, benchmarking and production configuration/review. Automatic portfolio discovery in the native extension remains future work. The node's old marker claim call is disabled on runtime 402.

### Purchases and access

The commerce exports provide canonical version-1 order/terms hashing, validation,
`createCommerceClient`, typed `PurchaseOrder`/`PurchaseTerms` and the opt-in plain
JavaScript `bindPurchaseButtons` integration. They use dedicated native wallet
checkout, never paid likes. Authenticate through the merchant before creating an
order; verify finalized payment and enforce content access on the server.
See [working Studio and backend toolkit](../../../wika_commerce/README.md).

### Compact personal referral URLs

`encodeCompactPersonalShare(referral)` produces a 187-character `c1.` Base64url transport. `decodeCompactPersonalShare(token, target)` reconstructs the original signed authorization using the surrounding canonical article address (or the explicit target on a Discovery fallback link). Always verify it with `verifyPersonalShareSignature`; decoding alone does not authenticate the target or referrer. Wrong destinations or modified fields fail verification. No server lookup is used.

Keep `encodePersonalShare` / `decodePersonalShare` for the original hex SCALE authorization and chain receipt digests. Compact transport retains the full genesis hash, AccountId32, exact millisecond timestamps and signature. Lifetime is positive and at most 30 days; issued time must fit 48 bits. Existing hex links remain supported by the wallet; old wallet builds need an update to read compact links.

For small browser bundles, import `compactPersonalShareToken(hexToken)` and `expandCompactPersonalShareToken(compactToken, target)` from `@wika/core/personal-transport`. These convert transport bytes without loading a chain client, type registry or cryptography. They do not verify signatures; the normal wallet verification remains required.


### Fixed-price automatic billing (workspace pilot, runtime 411)

The frozen self-hosted browser SDK 0.2.0 does not include these new chain helpers. In the workspace core package, use `hashBillingTerms`, `authorizeBilling`, `readBilling`, `cancelBilling`, `billingCycle`, `billingSchedule`, and `broadcastBilling`. Do not infer payment permission from a purchase, login or automatic-like policy.

```ts
const terms = {version: 1 as const, origin: location.origin,
  productId: 'monthly', resourceId: 'publication', title: 'Monthly access',
  policy: 'Fixed price. Cancel future payments at any time.'};
const tx = authorizeBilling(api, terms, merchantAddress, '20000000000000', {
  firstDue, interval: 2592000, retryWindow: 86400, maxPayments: 12,
});
// Review the price, schedule, maximum total and fee in your UI first.
await tx.signAsync(address, {signer: injected.signer, nonce: -1, era: 64});
// Persist tx.toHex(), tx.hash and the account/network scope before broadcasting.
await broadcastBilling(tx, showPendingStatus);
const permissions = await readBilling(api, address); // finalized chain state
// Cancellation also needs an explicit review, signature and finalized result:
const cancellation = cancelBilling(api, permissions.mandates[0].id);
```

Run a merchant worker with only the merchant signing key. Store immutable terms by their hash, verify finalized `SubscriptionPaid` events, deduplicate by mandate/cycle, and grant only the event's scheduled `accessUntil`. Never unlock from a browser callback. Never automatically replay an uncertain approval or charge. `wika_commerce/server/billing.mjs` and `/subscriptions` provide the complete pilot example, including a bounded one-minute test plan. See `docs/automatic-billing-spec.html` in the parent workspace for contract limits and cancellation races.
