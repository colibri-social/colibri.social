import { classifyThrown } from "@colibri-social/lib";

/**
 * Reasons an emoji call fails. `OwnEmoji` means the account tried to
 * follow its own emoji. `ImageTooLarge` and `UnsupportedImage` mean the
 * provider rejects the file.
 */
export type EmojiErrorCode =
	| "Forbidden"
	| "InvalidName"
	| "NameTaken"
	| "EmojiNotFound"
	| "PackNotFound"
	| "UploadFailed"
	| "UnsupportedProvider"
	| "ImageTooLarge"
	| "UnsupportedImage"
	| "OwnEmoji"
	| "UpstreamFailure";

/**
 * An emoji call failed for a reason in `EmojiErrorCode`.
 */
export class EmojiError extends Error {
	constructor(readonly code: EmojiErrorCode) {
		super(code);
		this.name = "EmojiError";
	}
}

const EMOJI_CODES: ReadonlySet<string> = new Set<EmojiErrorCode>([
	"Forbidden",
	"InvalidName",
	"NameTaken",
	"EmojiNotFound",
	"PackNotFound",
	"UploadFailed",
	"UnsupportedProvider",
	"ImageTooLarge",
	"UnsupportedImage",
	"OwnEmoji",
	"UpstreamFailure",
]);

const isEmojiCode = (code: unknown): code is EmojiErrorCode => {
	return typeof code === "string" && EMOJI_CODES.has(code);
};

/**
 * Turns a thrown value into an `EmojiError` when its code is an emoji
 * code, and into a `ColibriError` otherwise.
 */
export const emojiFailure = (error: unknown, method: string) => {
	if (error instanceof EmojiError) return error;

	const failure = classifyThrown(error, { method });

	if (isEmojiCode(failure.code)) return new EmojiError(failure.code);

	const unknownCode = failure.context.unknownCode;

	if (isEmojiCode(unknownCode)) return new EmojiError(unknownCode);

	return failure;
};
