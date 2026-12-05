# Wika website toolkit · public API V1

This is the developer pilot for a stable, framework-independent website API. It needs Wika Wallet **2.1.0 or newer (2.1.3 recommended)**. Public API major 1 is independent of the extension bridge protocol, SDK package version, and blockchain runtime. Wallet capabilities explicitly advertise the public API; the SDK never guesses public support from an older provider’s method names.

Ordinary top-level HTTPS websites need no Discovery listing, referral registration, account-sharing grant, chain connection in the page, or React dependency to request a manual Like, native Comments, or private Save picker. Localhost HTTP works for development. Browser-restricted pages and unavailable injection still require installing/enabling the extension and refreshing the page.

## Plain HTML, self-hosted

Download `wika.js`, `wika.css`, and `manifest.json` from `/sdk/0.2.0/` on Discovery, or run `npm run build:website-toolkit` at the workspace root. Copy the exact JS/CSS into your own static assets. The manifest provides SHA-384 integrity hashes. Keep an immutable full version; there is no `latest.js`. The ESM bundle contains no React, Polkadot chain API, inline handlers, eval, or credential-bearing requests.

```html
<link rel="stylesheet" href="/vendor/wika/0.2.0/wika.css">
<button data-wika-action="like" data-wika-url="https://example.com/article">Like with Wika</button>
<button data-wika-action="comments" data-wika-url="https://example.com/article">Comments</button>
<button data-wika-action="save" data-wika-url="https://example.com/article">Save with Wika</button>
<script type="module" src="/article-wika.js"></script>
```

```js
// article-wika.js — call prepare on load, before a reader clicks.
import {createWikaBrowser,mountWikaWidgets} from '/vendor/wika/0.2.0/wika.js';
const wallet=createWikaBrowser({appName:'My publication',genesisHash:YOUR_GENESIS});
await wallet.prepare(); // read-only; no account addresses
const unmount=mountWikaWidgets(document,wallet);
// For an SPA unmount: unmount(); wallet.dispose();
```

Without `data-wika-url`, a button targets the current page without its fragment. An aggregator should always supply the linked article explicitly. Preserve meaningful query parameters. `data-wika-title` provides optional Save metadata. The host owns layout and styles; binding does not inject untrusted HTML. Feedback has an accessible live status and distinct pending, confirmed, failed and unknown states. Save never returns library contents, collection names or already-saved state.

A click before preparation completes asks the reader to click again. Preparation never queues a write. An unavailable wallet must show install/update/reconnect guidance. Do not hide errors. All approval uses the normal extension popup. If Chrome refuses automatic opening, say **Open Wika Wallet from the browser toolbar**. Never open a separate approval window, extension tab, or Discovery redirect.

## JavaScript and React

The package imports below currently refer to workspace/local packages; npm publication has not been performed. An independent website can use the pinned self-hosted bundle now.

```js
import {createWikaBrowser} from '@wika/core/browser';
const wallet=createWikaBrowser({appName:'My site',genesisHash});
await wallet.prepare();
// Call from a fresh real click. An optional expectedPrincipal is an exact base-unit string.
const operation=await wallet.like({url,expectedPrincipal:'100000000'});
wallet.subscribeOperation(operation.id,update=>renderStatus(update));
```

Use `bindWikaButton(button,wallet,action,onOperation,onError)` for automatic duplicate-click and cleanup handling. For custom buttons eligible for an existing automatic-like policy, mark the real button `data-wika-action="like" data-wika-url="EXACT_TARGET"`. The marker is not consent; the isolated content script captures the genuine gesture and the worker rechecks the document, origin, signed referral, policy and spending bounds.

```jsx
import {WikaActionButton} from '@wika/react/browser';
<WikaActionButton wallet={wallet} action={{kind:'openComments',url}} onOperation={renderStatus} onError={showError}>Comments</WikaActionButton>
```

Actions:

| Method | Meaning |
| --- | --- |
| `like({url, units?:1, expectedPrincipal?, personalReferral?, hostReferral?})` | One paid like. Optional referrals must be existing valid signed tokens/envelopes, bound to the page/network/source. Never a plain payout address. |
| `openComments({url,draft?:{text,type?,quote?}})` | Open native discussion with a draft. Does not publish. Existing work has an explicit conflict choice. Quotes retain the existing immutable 1,000-byte format. |
| `savePage({url,title?,description?})` | Open the wallet’s private collection picker. Generic lifecycle feedback only. No account-sharing grant. |
| `connect({permissions?:['accounts']})` | Explicit, revocable account sharing for inline publishing or payer-bound checkout. No spending consent. |
| `connect({permissions:['accounts','personalLikes']})` | A separate, clearly described permission to check which requested pages the shared account liked. |
| `getLikes(urls)` | At most 50 targets, authorized account/network only. No private wallet scope IDs. |
| `publishComment({action})`, `editComment({action})`, `deleteComment({action})` | Exact native single-approval publishing, edit or deletion. Requires account grant; the wallet uses its own approved comment service. |
| `purchase({order})` | Existing immutable payer-bound purchase order. Connect first. Merchant/backend must independently verify finality, receipt and entitlement. |
| `openExplore({pages,position?})` | Explicitly open the optional floating toolbar over 1–200 HTTPS articles. Existing `@wika/core/explore` remains supported. |
| `getOperation(id)` | Origin-scoped status by operation handle or original intent ID. Read-only and safe to repeat. |
| `subscribeOperation(id,onUpdate,onError?)` | Bounded read-only status refresh, paused while hidden. Stops on final/rejected/failed/completed/unknown or two read failures; use explicit reconciliation for unknown. |
| `dispose()` | Clean up subscriptions. Does not cancel or undo an approved transaction. |

The exact connected comment action body is `{action:'publish',page,parent:null,address,text,type:null,quote?}`, `{action:'edit',page,id,revision,address,text,type:null,quote?}`, or `{action:'delete',page,id,revision,address}`. Use base-10 string IDs/revisions and the existing comment intent types. The wallet checks the author, body commitment, quote, revision, fee and network. A finalized connected comment can return `operation.result.comment`; purchase receipt coordinates can return `operation.result.purchase`. Those identity-revealing results require the original account-sharing grant still to exist. Revocation removes access to those details; the generic operation state remains available to its originating site.

## Recovery and duplicate prevention

For custom integrations, create and retain an immutable intent **before** starting the request:

```js
const intent=wallet.createIntent({kind:'like',url,units:1});
// Store the intent in your existing scoped draft/recovery store, subject to its privacy rules.
try {
  const operation=await wallet.request(intent);
  // retain operation.id for read-only reconciliation
} catch (error) {
  // error.intent preserves the original terms on transport uncertainty.
  // Never call like() again automatically: that creates a new intent.
  // A fresh user click may request EXACTLY the same intent to recover its handle.
}
```

A same-origin retry of identical intent terms returns the same handle. Changed terms under that ID fail. New unresolved same-action intents are blocked locally. An accepted request remains queryable after its 15-minute first-acceptance deadline; an unknown expired intent cannot be accepted as a fresh write. This is installation-local protection, not global chain idempotency across devices or extension reinstalls. Purchase runtime order-reference protection is separate.

The wallet journals intent hashes before opening approval, binds Activity identity before broadcast, and never resends after transport loss or worker restart. Pending is displayed after approval/signing, not while merely awaiting approval. Unknown is not failed and must not offer a blind retry. The site receives monotonic revisions; discard older updates. Wallet Activity is authoritative for payment recovery. A restored draft is not renewed approval.

Limits: five unresolved operations per origin, fifty globally, one outstanding approval per origin; detail records up to 30 days/200 per origin/1,000 globally; content-free tombstones up to 90 days/1,000 per origin/10,000 globally. Capacity rejection preserves unresolved records and unexpired tombstones. Untouched reviews cancel on navigation. Sensitive request payloads live in session while locked and enter the encrypted vault when unlocked; closing the whole browser while locked may require reattaching the original intent, without approving or broadcasting again. Successful handoff drafts use the existing encrypted workspace system.

## Public discussion reads

```js
import {createDiscussionReader} from '@wika/core/discussion-browser';
const reader=createDiscussionReader({serviceUrl:'https://discover.wikapilot.com',genesisHash});
const {comments,nextCursor}=await reader.discussion({url,sort:'oldest',period:'all'});
```

No wallet needed. The reader checks the service network, uses bounded 10-second reads, at most 600KB and 20 comments per page, public CORS, omitted credentials and no redirects. Text remains off-chain. The wallet posts only to its configured approved service; a website cannot pass an arbitrary upload server or borrow private Discovery bookmark APIs. A Discovery browser tab is not needed when that service is reachable and its HTTPS certificate is trusted.

## Purchases and compatibility

Use the merchant/content-access tools and game demo already in `wika_commerce`. An optimistic wallet callback or included transaction never unlocks protected bytes; the backend verifies a matching finalized chain receipt and entitlement. Keep payment pending, confirmed, access processing and unlocked separate. Membership entitlements do not authorize future automatic charges.

Public major 1 stays supported through subsequent supported wallet releases. A replaced public major receives at least twelve months of documented overlap, except explicit security retirement. Archived pinned website fixtures and actual supported developer packages belong in the release matrix. `npm run build:website-toolkit` checks bundle budgets and immutable artifact hashes; `devnet/website-toolkit-browser.mjs` uses real Chrome on a separate origin without sending funds. Store-managed update timing/identity and Firefox certification remain release gates; this pilot is not store publication. Mobile browser/deep-link transport and alternate comment providers need separate platform work.

The durable journal retains transaction identity independently of the rolling Activity list; unresolved public actions remain visible even after that list rolls over. The recorder must finish before broadcast. For new journal entries, a restart with neither an Activity record nor recovery identity proves no broadcast occurred and permits a fresh, explicitly clicked request. Older journals retain conservative unknown status. Comment text/quotes are not copied into the plaintext recovery index.

A like with no explicit referral can use the wallet’s existing verified referral cache. That default is pinned for the native review. Explicit supplied referral terms stay intact; cached referrals suppress automatic signing so the user reviews any conflict.
