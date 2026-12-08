import { spaceRecordUri } from "@colibri-social/lib";
import { MESSAGE_COLLECTION } from "../events.js";
import type {
	AttachmentView,
	Datetime,
	Facet,
	MessageView,
	ProfileView,
	SpaceRef,
} from "../types.js";

/**
 * The fields of a message view that a write knows before the AppView sends the
 * real one.
 */
export type MessageViewInput = {
	channel: SpaceRef;
	rkey: string;
	text: string;
	facets?: Facet[];
	createdAt: string;
	attachments?: AttachmentView[];
	parent?: MessageView;
	forward?: MessageView["forward"];
};

/**
 * Builds a message view for a message the account just wrote, with empty
 * reactions and labels.
 */
export const messageViewOf = (
	author: ProfileView,
	input: MessageViewInput,
): MessageView => {
	const view: MessageView = {
		uri: (spaceRecordUri(
			input.channel,
			author.did,
			MESSAGE_COLLECTION,
			input.rkey,
		) ??
			`at://${author.did}/${MESSAGE_COLLECTION}/${input.rkey}`) as MessageView["uri"],
		rkey: input.rkey,
		channel: input.channel,
		author,
		text: input.text,
		createdAt: input.createdAt as Datetime,
		attachments: input.attachments ?? [],
		reactions: [],
		labels: [],
	};

	if (input.facets?.length) view.facets = input.facets;
	if (input.forward) view.forward = input.forward;

	if (input.parent) {
		const { parent: _nested, ...rest } = input.parent;

		view.parent = {
			...rest,
			$type: "social.colibri.beta.channel.defs#messageView",
		} as never;
	}

	return view;
};
