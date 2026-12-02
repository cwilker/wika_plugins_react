# Optional floating toolbar

Serve this directory locally, with the updated Wika extension installed:

```sh
python3 -m http.server 5175 --bind 127.0.0.1
```

Open http://localhost:5175 and click **Explore these pages**. No wallet creation,
unlock, signing or payment is required for navigation. The example uses the Wika
Pilot testnet identity for optional wallet actions. Replace the example URLs and
network identity in your application.

The plain provider integration has no dependencies. For a bundled application,
use `bindExploreToolbar` or `openExploreToolbar` from `@wika/core/explore`; see
[the developer guide](../../docs/floating-toolbar.html).
The SDK is built from the workspace; this change does not publish an npm release.
