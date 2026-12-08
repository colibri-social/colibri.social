import { ColibriError, colibri } from "@colibri-social/lib";
import { MESSAGE_COLLECTION } from "../events.js";
import type { Transport } from "../transport.js";
import type { MessageView } from "../types.js";

export type Label = MessageView["labels"][number];

type LabelOptions = { scope?: string[]; reason?: string };

export const createMessageLabels = (transport: Transport) => {
	const label = async (
		message: MessageView,
		val: string,
		options: LabelOptions = {},
	): Promise<Label> => {
		const result = await transport.procedure(
			colibri.community.applyLabel.main,
			{
				body: {
					space: message.channel,
					subject: {
						did: message.author.did,
						collection: MESSAGE_COLLECTION,
						rkey: message.rkey,
					},
					val,
					...(options.scope ? { scope: options.scope } : {}),
					...(options.reason ? { reason: options.reason } : {}),
				},
			},
		);

		return result.label as Label;
	};

	const unlabel = async (message: MessageView, val: string) => {
		try {
			await transport.procedure(colibri.community.negateLabel.main, {
				body: {
					space: message.channel,
					subject: {
						did: message.author.did,
						collection: MESSAGE_COLLECTION,
						rkey: message.rkey,
					},
					val,
				},
			});
		} catch (error) {
			if (error instanceof ColibriError && error.code === "LabelNotFound") {
				return;
			}

			throw error;
		}
	};

	return { label, unlabel };
};
