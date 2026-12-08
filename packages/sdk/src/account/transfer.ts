import { classifyThrown, colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import type { MemberView } from "../types.js";
import {
	TransferOwnershipError,
	type TransferOwnershipErrorCode,
	type TransferOwnershipInput,
	type TransferOwnershipOutput,
} from "./types.js";

const TRANSFER_CODES: ReadonlySet<string> = new Set<TransferOwnershipErrorCode>(
	[
		"Forbidden",
		"CommunityNotFound",
		"MemberNotFound",
		"Banned",
		"AlreadyOwner",
	],
);

const isTransferCode = (code: unknown): code is TransferOwnershipErrorCode => {
	return typeof code === "string" && TRANSFER_CODES.has(code);
};

const transferOwnershipFailure = (error: unknown) => {
	const failure = classifyThrown(error, {
		method: colibri.community.transferOwnership.main.nsid,
	});

	const unknownCode = failure.context.unknownCode;

	if (isTransferCode(failure.code)) {
		return new TransferOwnershipError(failure.code);
	}

	if (isTransferCode(unknownCode)) {
		return new TransferOwnershipError(unknownCode);
	}

	return failure;
};

/**
 * Makes another member an owner of a Space. Limited to users with the
 * owner role.
 *
 * @throws {TransferOwnershipError} For the reasons in
 * `TransferOwnershipErrorCode`, and a `ColibriError` for anything else.
 */
export const transferOwnership = async (
	transport: Transport,
	input: TransferOwnershipInput,
): Promise<TransferOwnershipOutput> => {
	try {
		const result = await transport.procedure(
			colibri.community.transferOwnership.main,
			{ body: input },
		);

		return {
			owner: result.owner as MemberView,
			previousOwner: result.previousOwner as MemberView,
		};
	} catch (error) {
		throw transferOwnershipFailure(error);
	}
};
