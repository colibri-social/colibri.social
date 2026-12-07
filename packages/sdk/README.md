# @colibri-social/sdk

The data layer of the Colibri client, packaged for bots and integrations. It runs in Node 22+ and in the browser.

This package is experimental. Until 1.0, minor versions can contain breaking changes.

## Entry points

- `@colibri-social/sdk` exports the view types (`MessageView`, `ChannelView`, `CommunityView` and more) and the upload progress registry.
- `@colibri-social/sdk/transport` exports `createTransport`, which sends XRPC calls through an authenticated session, proxies them to the AppView, and retries failed queries.
- `@colibri-social/sdk/nodes` exports `createNodeDirectory`, which lists the AppView's nodes, measures their latency and picks the closest one for each role.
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
