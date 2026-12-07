import { classifyThrown, colibri } from "@colibri-social/lib";
import type { MemberView } from "@colibri-social/sdk";
import type { Transport } from "@colibri-social/sdk/transport";
import {
	TransferOwnershipError,
	type TransferOwnershipErrorCode,
	type TransferOwnershipInput,
	type TransferOwnershipOutput,
} from "../source";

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

export const createTransferOwnership = (transport: Transport) => {
	return async (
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
};
