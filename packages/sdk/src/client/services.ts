import { Messages } from "../messages/messages.js";
import { Outbox } from "../outbox/outbox.js";
import { RateBudget } from "../outbox/rate-budget.js";
import type { Records } from "../records/records.js";
import { Spaces } from "../spaces/spaces.js";
import type { Transport } from "../transport.js";
import { AttachmentRegistry } from "../uploads/attachments.js";
import { Uploads } from "../uploads/uploads.js";

export type ClientServices = {
	messages: Messages;
	uploads: Uploads;
	spaces: Spaces;
	outbox: Outbox;
};

export const createServices = (
	transport: Transport,
	records: Records,
): ClientServices & { budget: RateBudget } => {
	const attachments = new AttachmentRegistry();
	const messages = new Messages({ transport, records, attachments });
	const uploads = new Uploads({ transport, records, attachments });
	const spaces = new Spaces({ transport, records });

	const budget = new RateBudget();

	const outbox = new Outbox({
		budget,
		target: {
			sendMessage: messages.send,
			editMessage: messages.edit,
			deleteMessage: messages.delete,
			react: messages.react,
			forwardMessage: messages.forward,
			deleteThread: spaces.threads.delete,
			uploadBlob: (file, options) => uploads.attach(file, options),
		},
	});

	void uploads.refreshLimit();

	return { messages, uploads, spaces, outbox, budget };
};
