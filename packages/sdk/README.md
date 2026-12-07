# @colibri-social/sdk

The data layer of the Colibri client, packaged for bots and integrations. It runs in Node 22+ and in the browser.

This package is experimental. Until 1.0, minor versions can contain breaking changes.

## Entry points

- `@colibri-social/sdk` exports the view types (`MessageView`, `ChannelView`, `CommunityView` and more), the `LiveEvent` union and the upload progress registry.
- `@colibri-social/sdk/transport` exports `createTransport`, which sends XRPC calls through an authenticated session, proxies them to the AppView, and retries failed queries.
- `@colibri-social/sdk/nodes` exports `createNodeDirectory`, which lists the AppView's nodes, measures their latency and picks the closest one for each role.
- `@colibri-social/sdk/live` exports `createLiveConnection` and `createLiveMesh`, which keep the event socket open across reconnects, node drains and other servers that manage a Space.
- `@colibri-social/sdk/emoji` exports the emoji views and the decoders for the AppView's emoji responses.
- `@colibri-social/sdk/preferences` exports the synced preference types and their wire format.
- `@colibri-social/sdk/testing` exports a fake session for testing code that uses a transport.

## Transport

`createTransport` takes a session with a `did` and a `fetchHandler`. An `@atproto/oauth-client` session has both, and an `@atproto/api` `Agent` has them on its `sessionManager`:

```ts
import { colibri } from "@colibri-social/lib";
import { createTransport } from "@colibri-social/sdk/transport";

const transport = createTransport({
	session: {
		did: agent.assertDid,
		fetchHandler: (path, init) => agent.sessionManager.fetchHandler(path, init),
	},
	appViewDid: "did:web:api.colibri.social",
});

const { channels } = await transport.query(colibri.community.listChannels.main, {
	params: { community: "did:plc:example" },
});
```

A failed call throws a `ColibriError` from `@colibri-social/lib`. Its `code` names the failure, and `retryable` tells you whether trying again can help.

## Live events

`createLiveConnection` opens the event socket with a service auth token from the agent, reconnects with backoff, and resubscribes after every reconnect. Pass `pickHost` and `refreshHosts` from a node directory to move between nodes when one stops answering or drains:

```ts
import { createNodeDirectory } from "@colibri-social/sdk/nodes";
import { createLiveConnection } from "@colibri-social/sdk/live";

const nodes = createNodeDirectory({
	mainUrl: "https://api.colibri.social",
	storage: null,
});

await nodes.refresh();

const live = createLiveConnection({
	agent,
	appViewHost: nodes.endpointFor("live") ?? "https://api.colibri.social",
	serviceRef: "did:web:api.colibri.social#colibri_appview",
	pickHost: (avoid) => nodes.endpointFor("live", avoid),
	refreshHosts: () => nodes.refresh(),
});

live.subscribe((event) => {
	if (event.$type === "messageEvent" && event.event === "create") {
		console.log(event.message?.text);
	}
});

live.on("status", (status) => console.log("socket", status));
live.watch({ communities: ["did:plc:example"] });
```

Each piece of connection state has a getter, such as `live.status()`, and `live.on(key, listener)` reports every change to it. `watch` returns a function that stops watching.
