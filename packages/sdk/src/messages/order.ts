import type { MessageView } from "../types.js";

/**
 * Returns the key a message sorts by in its channel.
 *
 * This is the `placement` the AppView assigns, or the record key when the
 * view has none. Page cursors and read positions are placements too.
 */
export const placementOf = (
	message: Pick<MessageView, "rkey" | "placement">,
): string => {
	return message.placement ?? message.rkey;
};

/**
 * Compares two messages by their place in the channel, oldest first. Pass it
 * to `Array.prototype.sort`.
 */
export const byPlacement = (
	left: Pick<MessageView, "rkey" | "placement">,
	right: Pick<MessageView, "rkey" | "placement">,
): number => {
	const a = placementOf(left);
	const b = placementOf(right);

	return a < b ? -1 : a > b ? 1 : 0;
};
