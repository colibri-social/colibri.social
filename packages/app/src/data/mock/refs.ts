import type {
	CommunityView,
	Datetime,
	Did,
	MessageView,
	SpaceRef,
} from "@colibri-social/sdk";

export const asDid = (value: string) => {
	return value as Did;
};

export const asHandle = (value: string) => {
	return value as CommunityView["handle"];
};

export const asDatetime = (time: number) => {
	return new Date(time).toISOString() as Datetime;
};

export const asUri = (value: string) => {
	return value as NonNullable<CommunityView["picture"]>;
};

const TEXT_TYPE = "social.colibri.beta.channel.text";
const VOICE_TYPE = "social.colibri.beta.channel.voice";

export type ChannelKind = "text" | "voice";

export const spaceRef = (community: Did, kind: ChannelKind, skey: string) => {
	return `at:space/${community}/${kind === "voice" ? VOICE_TYPE : TEXT_TYPE}/${skey}` as SpaceRef;
};

const TID_ALPHABET = "234567abcdefghijklmnopqrstuvwxyz";

export const tidFor = (time: number, clock = 0) => {
	let micros = BigInt(Math.floor(time)) * 1000n + BigInt(clock % 1000);
	let out = "";

	for (let index = 0; index < 11; index++) {
		out = TID_ALPHABET[Number(micros & 31n)] + out;
		micros >>= 5n;
	}

	const clockId = clock % 1024;

	return `${out}${TID_ALPHABET[(clockId >> 5) & 31]}${TID_ALPHABET[clockId & 31]}`;
};

export const messageUri = (author: Did, rkey: string) => {
	return `at://${author}/social.colibri.beta.message/${rkey}` as MessageView["uri"];
};
