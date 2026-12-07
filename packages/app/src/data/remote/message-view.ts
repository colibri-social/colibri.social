import { spaceRecordUri } from "@colibri-social/lib";
import type {
	AttachmentView,
	Datetime,
	Facet,
	MessageView,
	ProfileView,
	SpaceRef,
} from "@colibri-social/sdk";
import { MESSAGE_COLLECTION } from "@colibri-social/sdk";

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
