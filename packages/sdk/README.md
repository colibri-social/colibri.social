# @colibri-social/sdk

The data layer of the Colibri client, packaged for bots and integrations. It runs in Node 22+ and in the browser.

This package is experimental. Until 1.0, minor versions can contain breaking changes.

## Entry points

- `@colibri-social/sdk` exports `Transport`, `NodeDirectory` and `LiveConnection`, the view types (`MessageView`, `ChannelView`, `CommunityView` and more), the `LiveEvent` union and the upload progress registry.
- `@colibri-social/sdk/transport` exports `Transport`, which sends XRPC calls through an authenticated session, proxies them to the AppView, and retries failed queries.
- `@colibri-social/sdk/nodes` exports `NodeDirectory`, which lists the AppView's nodes, measures their latency and picks the closest one for each role.
- `@colibri-social/sdk/live` exports `LiveConnection`, which keeps the event socket open across reconnects, node drains and other servers that manage a Space.
- `@colibri-social/sdk/emoji` exports the emoji views and the decoders for the AppView's emoji responses.
- `@colibri-social/sdk/preferences` exports the synced preference types and their wire format.
- `@colibri-social/sdk/testing` exports a fake session for testing code that uses a transport.

## Transport

`Transport` takes a signed-in session. An `@atproto/api` `Agent` works as it is:

```ts
import { AtpAgent } from "@atproto/api";
import { colibri } from "@colibri-social/lib";
import { Transport } from "@colibri-social/sdk";

const agent = new AtpAgent({ service: "https://bsky.social" });

await agent.login({ identifier: "bot.example.com", password: "app-password" });

const transport = new Transport({ session: agent });

const { channels } = await transport.query(colibri.community.listChannels.main, {
	params: { community: "did:plc:example" },
});
```

The transport talks to `https://api.colibri.social` unless you pass `appView`. It lists that AppView's nodes as soon as it's created, measures them, and keeps the result in `transport.nodes`. `transport.ready` resolves once the first measurement is done.

A failed call throws a `ColibriError` from `@colibri-social/lib`. Its `code` names the failure, and `retryable` tells you whether trying again can help.

## Live events

`LiveConnection` opens the event socket on the closest node, using a service auth token from the transport. It reconnects with backoff, moves to another node when one drains or stops answering, and opens extra sockets for Spaces that another AppView manages.

```ts
import { LiveConnection } from "@colibri-social/sdk";

const live = new LiveConnection({ transport });

live.on("message", ({ channel, message }) => {
	console.log(channel, message.text);
});

live.on("reactionAdd", ({ emoji, actor }) => console.log(actor, emoji));
live.on("status", (status) => console.log("socket", status));
```

The connection watches every Space the account belongs to, and follows the account when it joins or leaves one. Pass `watch` to narrow that down:

- `watch: "all"` watches every Space (default).
- `watch: ["did:plc:example"]` watches only the listed Spaces.
- `watch: "none"` watches nothing until you call `live.watch({ communities, channels })`, which returns a function that stops watching.

`on` takes an event name or a state key. The events are `message`, `messageUpdate`, `messageDelete`, `reactionAdd`, `reactionRemove`, `memberJoin`, `memberUpdate` and `memberLeave`. Each piece of connection state has a getter, such as `live.status()`, and `live.on(key, listener)` reports every change to it. `live.subscribe(listener)` receives every `LiveEvent`, including the ones without a name of their own. Messages that a bridge imports from earlier history arrive through `subscribe` only.

Call `live.close()` to close every socket.
