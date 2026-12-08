import { clientOrigin } from "@colibri-social/lib";
import type {
	ApplicationView,
	BannedActorView,
	Did,
	InvitationView,
	MemberView,
} from "@colibri-social/sdk";
import type {
	AccessSubjectInput,
	CreateInvitationInput,
	InvitationPreview,
	JoinResult,
} from "@colibri-social/sdk/spaces";

export type {
	ApplicationView,
	BannedActorView,
	InvitationView,
} from "@colibri-social/sdk";
export type {
	CreateInvitationInput,
	InvitationPreview,
	JoinResult,
} from "@colibri-social/sdk/spaces";

export class AccessError extends Error {
	constructor(
		readonly code:
			| "InvitationNotFound"
			| "AlreadyMember"
			| "Banned"
			| "Forbidden"
			| "ApplicationNotFound"
			| "NotBanned",
	) {
		super(code);
		this.name = "AccessError";
	}
}

export type AccessSource = {
	listApplications: (input: {
		community: Did;
		includeDismissed?: boolean;
	}) => Promise<ApplicationView[]>;
	approveApplication: (input: AccessSubjectInput) => Promise<MemberView>;
	dismissApplication: (input: AccessSubjectInput) => Promise<void>;
	undismissApplication: (input: AccessSubjectInput) => Promise<void>;
	listBans: (community: Did) => Promise<BannedActorView[]>;
	unban: (input: AccessSubjectInput & { reason?: string }) => Promise<void>;
	listInvitations: (community: Did) => Promise<InvitationView[]>;
	createInvitation: (input: CreateInvitationInput) => Promise<InvitationView>;
	deleteInvitation: (input: { community: Did; code: string }) => Promise<void>;
	getInvitation: (
		code: string,
		community?: string,
	) => Promise<InvitationPreview>;
	joinCommunity: (input: {
		community: Did;
		invitation?: string;
	}) => Promise<JoinResult>;
};

export const inviteUrl = (
	code: string,
	community?: string,
	origin = clientOrigin(),
) => {
	return community
		? `${origin}/invite/${community}/${encodeURIComponent(code)}`
		: `${origin}/invite/${encodeURIComponent(code)}`;
};
