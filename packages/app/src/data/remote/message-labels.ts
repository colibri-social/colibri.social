import { ColibriError, colibri } from "@colibri-social/lib";
import type { MessageView } from "@colibri-social/sdk";
import { MESSAGE_COLLECTION } from "@colibri-social/sdk";
import type { Transport } from "@colibri-social/sdk/transport";

export type Label = MessageView["labels"][number];

export const createMessageLabels = (transport: Transport) => {
	const label = async (
		message: MessageView,
		val: string,
		scope?: string[],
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
					...(scope ? { scope } : {}),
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
