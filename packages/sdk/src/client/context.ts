import type { LiveConnection } from "../live/live-connection.js";
import type { Records } from "../records/records.js";
import type { Transport } from "../transport.js";
import type { ChannelViews } from "./channel-views.js";
import type { ClientServices } from "./services.js";
import type { Channel, Space } from "./space.js";

export type ClientContext = ClientServices & {
	readonly did: string;
	readonly transport: Transport;
	readonly records: Records;
	readonly live: LiveConnection;
	readonly channelViews: ChannelViews;
	space: (did: string) => Space;
	channel: (ref: string) => Channel;
};
