# @colibri-social/sdk

The data layer of the Colibri client, packaged for bots and integrations. It runs in Node 22+ and in the browser.

This package is experimental. Until 1.0, minor versions can contain breaking changes.

## Entry points

- `@colibri-social/sdk` exports `Transport`, `NodeDirectory` and `LiveConnection`, the view types (`MessageView`, `ChannelView`, `CommunityView` and more), the `LiveEvent` union and the upload progress registry.
- `@colibri-social/sdk/transport` exports `Transport`, which sends XRPC calls through an authenticated session, proxies them to the AppView, and retries failed queries.
- `@colibri-social/sdk/nodes` exports `NodeDirectory`, which lists the AppView's nodes, measures their latency and picks the closest one for each role.
- `@colibri-social/sdk/live` exports `LiveConnection`, which keeps the event socket open across reconnects, node drains and other servers that manage a Space.
- `@colibri-social/sdk/emoji` exports the emoji views and the decoders for the AppView's emoji responses.
- `@colibri-social/sdk/records` exports `Records`, which reads and writes records in Spaces and in the account's repository, and `HostMode`, which tracks whether the account's Space data lives on its PDS or with the AppView.
- `@colibri-social/sdk/preferences` exports the synced preference types, their wire format, the preferences Space and the preference backend.
- `@colibri-social/sdk/federation` exports `Federation`, which records the Spaces an account joined on other AppViews and grants those AppViews access to its preferences.
- `@colibri-social/sdk/account` exports `AccountDeletion` and `transferOwnership`.
- `@colibri-social/sdk/read-cursors` exports `ReadCursorWriter`, which batches read positions and saves them to the AppView and the preferences Space.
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

## Records

`Records` writes records into a Space or into the account's repository. Some accounts keep their Space data with the AppView because their PDS can't hold Spaces yet. `Records` checks where the data lives and sends every Space call to the right place, so the same code works for both.

```ts
import { nextTid } from "@colibri-social/lib";
import { Records } from "@colibri-social/sdk";

const records = new Records({ transport });

await records.space.create(
	{ space: channel, collection: "social.colibri.beta.message", rkey: nextTid() },
	{ text: "Pong", createdAt: new Date().toISOString() },
);

const profile = await records.repo.get("social.colibri.beta.actor.profile", "self");
const blob = await records.upload(file, { space: channel });
```

`records.space` has `create`, `put`, `get`, `delete`, `list` and `find`, and each takes a `{ space, collection, rkey }` target. `records.repo` has `get`, `put`, `delete`, `list` and `upload` for the account's own repository. `records.upload` stores a file for a Space and returns the blob reference to put into a record.
