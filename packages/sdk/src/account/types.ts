import type { CommunityView, Did, MemberView } from "../types.js";

export type DeletionHost = { name?: string; contactEmail?: string };

export type DeletionStatus = {
	soleOwned: CommunityView[];
	host: DeletionHost;
};

export type DeletionProgress =
	| { step: "records"; done: number; total: number }
	| { step: "server" };

export type DeletionResult = { incomplete: boolean };

export type TransferOwnershipInput = { community: Did; subject: Did };

export type TransferOwnershipOutput = {
	owner: MemberView;
	previousOwner: MemberView;
};

export type TransferOwnershipErrorCode =
	| "Forbidden"
	| "CommunityNotFound"
	| "MemberNotFound"
	| "Banned"
	| "AlreadyOwner";

export class TransferOwnershipError extends Error {
	constructor(readonly code: TransferOwnershipErrorCode) {
		super(code);
		this.name = "TransferOwnershipError";
	}
}
