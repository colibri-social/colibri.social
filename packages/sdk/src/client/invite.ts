import { ColibriError, colibri } from "@colibri-social/lib";
import type { Federation } from "../federation/federation.js";
import type { CommunityView, InvitationView, MemberView } from "../types.js";
import type { ClientContext } from "./context.js";
import { Member, type Space } from "./space.js";

/**
 * An invite code, with the Space DID if the link carries it.
 */
export type InviteRef = {
	code: string;
	community?: string;
};

/**
 * `pending` means the Space reviews new members before letting them in.
 */
export type JoinStatus = "joined" | "pending";

/**
 * The outcome of `ColibriClient.join()`.
 */
export type JoinResult = {
	space: Space;
	status: JoinStatus;
	/**
	 * The account's new membership. Missing while the join is pending.
	 */
	member: Member | undefined;
};

/**
 * A Space and invitation.
 */
export type InvitePreview = {
	space: Space;
	community: CommunityView;
	invitation: InvitationView;
};

type JoinOutput = {
	status: JoinStatus;
	member?: MemberView;
};

const invalid = (input: string) => {
	return new ColibriError({
		code: "InvitationNotFound",
		method: "invite.parse",
		message: "this isn't an invite code or invite link",
		context: { input },
	});
};

const decode = (part: string) => {
	try {
		return decodeURIComponent(part);
	} catch {
		return part;
	}
};

const fromSegments = (input: string, segments: string[]): InviteRef => {
	const at = segments.indexOf("invite");
	const rest = segments.slice(at + 1).map(decode);

	if (rest.length === 1 && rest[0]) return { code: rest[0] };

	if (rest.length === 2 && rest[0]?.startsWith("did:") && rest[1]) {
		return { community: rest[0], code: rest[1] };
	}

	throw invalid(input);
};

/**
 * Reads an invite code, an invite link (`/invite/<code>`,
 * `/invite/<did>/<code>`,
 * `colibri://invite/...`) or a `did/code` pair.
 *
 * @throws `ColibriError` with code `InvitationNotFound` when `input` holds no
 * invite.
 */
export const parseInvite = (input: string): InviteRef => {
	const trimmed = input.trim();

	if (!trimmed) throw invalid(input);
	if (!trimmed.includes("/")) return { code: trimmed };

	if (trimmed.startsWith("did:")) {
		return fromSegments(input, trimmed.split("/").filter(Boolean));
	}

	try {
		const url = new URL(trimmed);
		const segments = [url.host, ...url.pathname.split("/")].filter(Boolean);

		return fromSegments(input, segments);
	} catch (error) {
		if (error instanceof ColibriError) throw error;

		return fromSegments(input, trimmed.split("/").filter(Boolean));
	}
};

export const previewInvite = async (
	context: ClientContext,
	invite: string | InviteRef,
): Promise<InvitePreview> => {
	const ref = typeof invite === "string" ? parseInvite(invite) : invite;

	const output = await context.transport.query(
		colibri.community.getInvitation.main,
		{
			params: {
				code: ref.code,
				...(ref.community ? { community: ref.community } : {}),
			},
		},
	);

	const community = output.community as CommunityView;

	return {
		space: context.space(community.did),
		community,
		invitation: output.invitation as InvitationView,
	};
};

export const joinWithInvite = async (
	context: ClientContext,
	federation: Federation,
	invite: string | InviteRef,
): Promise<JoinResult> => {
	const ref = typeof invite === "string" ? parseInvite(invite) : invite;

	const community =
		ref.community ?? (await previewInvite(context, ref)).space.did;

	const output = (await context.transport.procedure(
		colibri.community.join.main,
		{
			body: { community, invitation: ref.code },
		},
	)) as JoinOutput;

	const space = context.space(community);

	if (output.status === "joined") await federation.joined(community);

	return {
		space,
		status: output.status,
		member: output.member ? new Member(space, output.member) : undefined,
	};
};
