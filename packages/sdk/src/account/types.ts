import type { CommunityView, Did, MemberView } from "../types.js";

/**
 * The PDS that hosts the account, so people know whom to contact about
 * deleting the account itself.
 */
export type DeletionHost = { name?: string; contactEmail?: string };

/**
 * What deleting Colibri data affects. `soleOwned` lists the Spaces the
 * account owns alone.
 */
export type DeletionStatus = {
	soleOwned: CommunityView[];
	host: DeletionHost;
};

/**
 * Progress of `deleteColibriData`. `records` counts deleted records, and
 * `server` means the AppView is deleting its copy.
 */
export type DeletionProgress =
	| { step: "records"; done: number; total: number }
	| { step: "server" };

/**
 * `incomplete` is `true` when some records on the PDS couldn't be deleted.
 */
export type DeletionResult = { incomplete: boolean };

/**
 * Input for `transferOwnership`. `subject` is the member who becomes the
 * owner.
 */
export type TransferOwnershipInput = { community: Did; subject: Did };

export type TransferOwnershipOutput = {
	owner: MemberView;
	previousOwner: MemberView;
};

/**
 * Reasons an ownership transfer fails. `Banned` and `MemberNotFound` refer
 * to the new owner.
 */
export type TransferOwnershipErrorCode =
	| "Forbidden"
	| "CommunityNotFound"
	| "MemberNotFound"
	| "Banned"
	| "AlreadyOwner";

/**
 * An ownership transfer failed for a reason in
 * `TransferOwnershipErrorCode`.
 */
export class TransferOwnershipError extends Error {
	constructor(readonly code: TransferOwnershipErrorCode) {
		super(code);
		this.name = "TransferOwnershipError";
	}
}
