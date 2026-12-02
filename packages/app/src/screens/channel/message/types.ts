import { tidMillis } from "@colibri-social/lib";
import { toTextValue } from "../../../data/adapters/facets";
import { OUTBOX_UNSENT_KEY_MAX_AGE_MS } from "../../../data/outbox/outbox";
import type {
	AttachmentView,
	DeletedMessageView,
	Facet,
	MessageView,
	ProfileView,
	ThreadView,
} from "../../../data/types";

export type MessageParent = NonNullable<MessageView["parent"]>;

type ChatMessageState = "sent" | "pending" | "failed";

export type ChatMessage = {
	key: string;
	author: string;
	groupKey?: string;
	timestamp: string;
	reply?: boolean;
	forward?: boolean;
	failed?: boolean;
	system?: boolean;
	state: ChatMessageState;
	rkey?: string;
	text: string;
	facets: Facet[];
	parent?: MessageParent;
	view?: MessageView;
	thread?: ThreadView;
	anchor?: boolean;
	attachments?: AttachmentView[];
	uploadProgress?: (number | undefined)[];
};

export const isVisibleParent = (
	parent: MessageParent | undefined,
): parent is MessageView & { $type: string } => {
	return !!parent && "author" in parent && "text" in parent;
};

export const isDeletedParent = (
	parent: MessageParent | undefined,
): parent is DeletedMessageView & { $type: string } => {
	return !!parent && !isVisibleParent(parent);
};

export const authorGroupKey = (author: Pick<ProfileView, "did" | "bridge">) => {
	return author.bridge
		? `${author.did} ${author.bridge.registration} ${author.bridge.remoteId}`
		: author.did;
};

export const orderedTimestamp = (
	view: Pick<MessageView, "rkey" | "createdAt">,
) => {
	const keyed = tidMillis(view.rkey);
	const created = Date.parse(view.createdAt);

	if (keyed === undefined || Number.isNaN(created)) return view.createdAt;
	if (created - keyed <= OUTBOX_UNSENT_KEY_MAX_AGE_MS) return view.createdAt;

	return new Date(keyed).toISOString();
};

export const toChatMessage = (
	view: MessageView,
	options: { key?: string; thread?: ThreadView } = {},
): ChatMessage => {
	return {
		key: options.key ?? view.rkey,
		author: view.author.did,
		groupKey: authorGroupKey(view.author),
		timestamp: orderedTimestamp(view),
		reply: !!view.parent,
		forward: !!view.forward,
		state: "sent",
		rkey: view.rkey,
		text: view.text,
		facets: view.facets ?? [],
		parent: view.parent,
		view,
		thread: options.thread,
	};
};

export const pendingChatMessage = (input: {
	nonce: string;
	author: string;
	text: string;
	facets?: Facet[];
	parent?: MessageView;
	createdAt?: string;
	attachments?: AttachmentView[];
	uploadProgress?: (number | undefined)[];
}): ChatMessage => {
	return {
		key: input.nonce,
		attachments: input.attachments,
		uploadProgress: input.uploadProgress,
		author: input.author,
		timestamp: input.createdAt ?? new Date().toISOString(),
		reply: !!input.parent,
		state: "pending",
		text: input.text,
		facets: input.facets ?? [],
		parent: input.parent
			? {
					...input.parent,
					$type: "social.colibri.beta.channel.defs#messageView",
				}
			: undefined,
	};
};

export const failChatMessage = (message: ChatMessage): ChatMessage => {
	return {
		...message,
		state: "failed",
		failed: true,
	};
};

export const editValueOf = (message: ChatMessage) => {
	const value = toTextValue(message.text, message.facets);
	const suppressedEmbeds = message.view?.suppressedEmbeds;

	return suppressedEmbeds?.length
		? { ...value, suppressedEmbeds: [...suppressedEmbeds] }
		: value;
};

export const isHiddenMessage = (message: Pick<MessageView, "labels">) => {
	return message.labels.some((label) => label.val === "hidden");
};
