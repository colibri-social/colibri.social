# @colibri-social/sdk

The data layer of the Colibri client, packaged for bots and integrations! It runs in Node 22+ and in the browser.

**This package is experimental. Until 1.0, minor versions can contain breaking changes.**

## Quick start

`ColibriClient` signs a bot in with an app password, opens the live connection and hands you typed events:

```ts
import { ColibriClient } from "@colibri-social/sdk";
import { FileStore } from "@colibri-social/sdk/file-store";

const client = await ColibriClient.login({
	identifier: "bot.example.com",
	password: process.env.COLIBRI_PASSWORD,
	store: new FileStore(".colibri-bot.json"),
});

client.on("message", async (message) => {
	if (message.text === "!ping") await message.reply("Pong!");
});
```

You can find a full example in [`examples/ping-bot.ts`](./examples/ping-bot.ts)!

## Documentation

- [Building a Bot](https://colibri.social/docs/developers/bots/building-a-bot): signing in, events, messages, joining Spaces, and catch-up after downtime
- [SDK Layers](https://colibri.social/docs/developers/bots/sdk-layers): the transport, live connection and record helpers `ColibriClient` uses

## Entry points

- `@colibri-social/sdk` exports `ColibriClient` and its `Space`, `Channel`, `Message`, `Reaction` and `Member` classes, `Transport`, `NodeDirectory`, `LiveConnection`, `Records`, `Messages`, `Outbox`, `Uploads`, `Spaces` and `Emoji`, the view types (`MessageView`, `ChannelView`, `CommunityView` and more), the `LiveEvent` union and the upload progress registry.
- `@colibri-social/sdk/transport` exports `Transport`, which sends XRPC calls through an authenticated session, proxies them to the AppView, and retries failed queries.
- `@colibri-social/sdk/nodes` exports `NodeDirectory`, which lists the AppView's nodes, measures their latency and picks the closest one for each role.
- `@colibri-social/sdk/live` exports `LiveConnection`, which keeps the event socket open across reconnects, node drains and other servers that manage a Space.
- `@colibri-social/sdk/emoji` exports `Emoji`, which reads and writes custom emoji and packs, the emoji providers, the emoji views and the decoders for the AppView's emoji responses.
- `@colibri-social/sdk/records` exports `Records`, which reads and writes records in Spaces and in the account's repository, and `HostMode`, which tracks whether the account's Space data lives on its PDS or with the AppView.
- `@colibri-social/sdk/messages` exports `Messages`, which reads channels and writes messages, reactions and labels, `MessageIndex`, which keeps the messages it has seen, and `placementOf` and `byPlacement`, which put messages in channel order.
- `@colibri-social/sdk/uploads` exports `Uploads`, which stores files as attachments, and `AttachmentRegistry`.
- `@colibri-social/sdk/outbox` exports `Outbox`, which queues writes and retries them, and the memory and key-value queues it stores them in.
- `@colibri-social/sdk/spaces` exports `Spaces` and its parts for communities, channels, categories, roles, members, access, threads and bridges.
- `@colibri-social/sdk/preferences` exports the synced preference types, their wire format, the preferences Space and the preference backend.
- `@colibri-social/sdk/federation` exports `Federation`, which records the Spaces an account joined on other AppViews and grants those AppViews access to its preferences.
- `@colibri-social/sdk/account` exports `AccountDeletion` and `transferOwnership`.
- `@colibri-social/sdk/read-cursors` exports `ReadCursorWriter`, which batches read positions and saves them to the AppView and the preferences Space.
- `@colibri-social/sdk/client` exports `ColibriClient` and the classes it hands to event handlers.
- `@colibri-social/sdk/file-store` exports `FileStore`, a store that keeps its values in a JSON file.
- `@colibri-social/sdk/testing` exports a fake session for testing code that uses a transport.
