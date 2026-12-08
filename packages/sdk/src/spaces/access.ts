import { colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import type {
	ApplicationView,
	Did,
	InvitationView,
	MemberView,
} from "../types.js";
import type {
	AccessSubjectInput,
	CreateInvitationInput,
	InvitationPreview,
	InvitationTarget,
	ListApplicationsInput,
} from "./types.js";

/**
 * Join applications and invitations. Get it from `spaces.access`.
 */
export class Access {
	private transport: Transport;

	constructor(transport: Transport) {
		this.transport = transport;
	}

	/**
	 * Lists the requests to join a Space that reviews new members.
	 * Needs the `approval.manage` permission.
	 */
	applications = async (
		input: ListApplicationsInput,
	): Promise<ApplicationView[]> => {
		const result = await this.transport.query(
			colibri.community.listApplications.main,
			{
				params: {
					community: input.community,
					includeDismissed: input.includeDismissed,
				},
			},
		);

		return result.applications;
	};

	/**
	 * Lets an applicant in. Needs the `approval.manage` permission.
	 */
	approve = async (input: AccessSubjectInput): Promise<MemberView> => {
		const result = await this.transport.procedure(
			colibri.community.approveApplication.main,
			{ body: input },
		);

		return result.member as MemberView;
	};

	/**
	 * Turns an application down. Needs the `approval.manage` permission.
	 */
	dismiss = async (input: AccessSubjectInput): Promise<void> => {
		await this.transport.procedure(colibri.community.dismissApplication.main, {
			body: input,
		});
	};

	/**
	 * Puts a dismissed application back in the list. Needs the
	 * `approval.manage` permission.
	 */
	undismiss = async (input: AccessSubjectInput): Promise<void> => {
		await this.transport.procedure(
			colibri.community.undismissApplication.main,
			{ body: input },
		);
	};

	/**
	 * Lists a Space's invitations.
	 */
	invitations = async (community: Did): Promise<InvitationView[]> => {
		const result = await this.transport.query(
			colibri.community.listInvitations.main,
			{ params: { community } },
		);

		return result.invitations;
	};

	/**
	 * Creates an invitation. Needs the `invitation.create` permission.
	 */
	invite = async (input: CreateInvitationInput): Promise<InvitationView> => {
		const result = await this.transport.procedure(
			colibri.community.createInvitation.main,
			{ body: input },
		);

		return result.invitation;
	};

	/**
	 * Deletes an invitation. Needs the `invitation.delete` permission.
	 */
	revokeInvitation = async (input: InvitationTarget): Promise<void> => {
		await this.transport.procedure(colibri.community.deleteInvitation.main, {
			body: input,
		});
	};

	/**
	 * Looks up an invitation and its Space without joining.
	 *
	 * @param community The Space's DID, for a code that isn't unique across
	 * Spaces.
	 */
	invitation = async (
		code: string,
		community?: string,
	): Promise<InvitationPreview> => {
		const result = await this.transport.query(
			colibri.community.getInvitation.main,
			{ params: { code, ...(community ? { community } : {}) } },
		);

		return result as InvitationPreview;
	};
}
