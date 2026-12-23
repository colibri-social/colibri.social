import {
	classifyThrown,
	createLogger,
	spaceAuthority,
	spaceSkey,
} from "@colibri-social/lib";
import { placementOf, type SpaceRef } from "@colibri-social/sdk";
import type { MessageIndex } from "@colibri-social/sdk/messages";

const log = createLogger("remote/message-read");

const latestOrNone = async (
	fetchLatest: () => Promise<string | undefined>,
): Promise<string | undefined> => {
	try {
		return await fetchLatest();
	} catch (thrown) {
		const method = "channel.listMessages";

		log.warn("read cursor lookup failed", {
			method,
			code: classifyThrown(thrown, { method }).code,
		});

		return undefined;
	}
};

export const createMarkRead = (index: MessageIndex) => {
	const placed = (channel: SpaceRef, rkey: string | undefined) => {
		const message = rkey ? index.get(channel, rkey) : undefined;

		return message && placementOf(message);
	};

	return async (
		channel: SpaceRef,
		fetchLatest: () => Promise<string | undefined>,
		record: (community: string, channel: string, cursor: string) => void,
		through?: string,
	) => {
		const community = spaceAuthority(channel);
		const skey = spaceSkey(channel);

		if (!community || !skey) return;

		const cursor =
			placed(channel, through ?? index.latest(channel)) ??
			through ??
			(await latestOrNone(fetchLatest));

		if (!cursor) return;

		record(community, skey, cursor);
	};
};
