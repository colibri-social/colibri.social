import {
	buildMessageRecord,
	nextTid,
	spaceAuthority,
} from "@colibri-social/lib";
import { MESSAGE_COLLECTION } from "../events.js";
import type { Records } from "../records/records.js";
import type { AttachmentView, Did, MessageView, SpaceRef } from "../types.js";
import { type Attached, downloadAttachment } from "../uploads/attachments.js";
import type { MessageIndex } from "./message-index.js";
import type { ForwardInput } from "./types.js";
import type { MessageViewInput } from "./view.js";

export const createMessageForward = (deps: {
	records: Records;
	index: MessageIndex;
	require: (channel: SpaceRef, rkey: string, method: string) => MessageView;
	viewOf: (input: MessageViewInput) => MessageView;
}) => {
	const { records, index, require, viewOf } = deps;

	return async (input: ForwardInput) => {
		const message =
			index.get(input.from, input.rkey) ??
			input.message ??
			require(input.from, input.rkey, "message.forward");

		const carried = message.forward;

		const snapshot = carried
			? {
					source: carried.source,
					createdAt: carried.createdAt,
					text: carried.text,
					facets: carried.facets,
					attachments: carried.attachments,
				}
			: {
					source: {
						space: input.from,
						did: message.author.did,
						rkey: message.rkey,
					},
					createdAt: message.createdAt,
					text: message.text,
					facets: message.facets,
					attachments: message.attachments,
				};

		const files = await Promise.all(
			snapshot.attachments.map(downloadAttachment),
		);

		const blobs = await Promise.all(
			files.map(async (file, position): Promise<Attached> => {
				const original = snapshot.attachments[position] as
					| AttachmentView
					| undefined;

				return {
					blob: await records.upload(file),
					name: file.name,
					...(original?.width && original.height
						? { width: original.width, height: original.height }
						: {}),
					...(original?.spoiler ? { spoiler: true } : {}),
					...(original?.alt ? { alt: original.alt } : {}),
				};
			}),
		);

		const rkey = input.forwardRkey ?? nextTid();
		const createdAt = new Date().toISOString();
		const text = input.text ?? "";
		const facets = input.facets?.length ? input.facets : undefined;

		const record = buildMessageRecord({
			text,
			facets: facets as never,
			createdAt,
			forward: {
				source: snapshot.source,
				createdAt: snapshot.createdAt,
				text: snapshot.text,
				...(snapshot.facets?.length ? { facets: snapshot.facets } : {}),
				attachments: blobs,
			} as never,
		});

		await records.space.create(
			{ space: input.to, collection: MESSAGE_COLLECTION, rkey },
			record as unknown as Record<string, unknown>,
		);

		const view = viewOf({
			channel: input.to,
			rkey,
			text,
			facets,
			createdAt,
			forward: {
				source: snapshot.source,
				sourceCommunity: spaceAuthority(input.from) as Did,
				createdAt: snapshot.createdAt,
				text: snapshot.text,
				facets: snapshot.facets,
				attachments: snapshot.attachments,
			} as MessageView["forward"],
		});

		index.put(view);

		return view;
	};
};
