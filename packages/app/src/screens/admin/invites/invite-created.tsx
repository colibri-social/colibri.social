import type { CommunityView } from "@colibri-social/sdk";
import {
	Button,
	describeInviteUses,
	InviteLinkPanel,
	inviteExpiryLabel,
	inviteLinkAccessCopy,
} from "@colibri-social/ui";
import { Show } from "solid-js";
import { type InvitationView, inviteUrl } from "../../../data/access";
import { toInviteSummary } from "../access-shared";

export const INVITE_CREATE_COPY = {
	title: "Create invite link",
	intro: "Choose how long the link works and how often it can be used.",
	created: "Give this link to anyone you want to join this Space!",
	error: "The invite link couldn't be created. Try again.",
	discard: "This invite link won't be created.",
} as const;

export const InviteCreated = (props: {
	invitation: InvitationView;
	community: CommunityView | undefined;
	onCopy?: () => void;
	onDone?: () => void;
}) => {
	const limits = () => {
		const summary = toInviteSummary(props.invitation);
		const expiry = inviteExpiryLabel(summary, new Date(), true);

		return `${expiry}. ${describeInviteUses(summary)}.`;
	};

	return (
		<div
			data-invite-created={props.invitation.code}
			class="flex flex-col gap-4"
		>
			<p class="m-0 text-base text-pretty text-foreground">
				{INVITE_CREATE_COPY.created}
			</p>
			<InviteLinkPanel
				url={inviteUrl(props.invitation.code, props.community?.did)}
				title={`Join ${props.community?.name ?? "this Space"} on Colibri`}
				onCopy={() => props.onCopy?.()}
			/>
			<p class="m-0 text-sm text-pretty text-muted-foreground">{limits()}</p>
			<Show when={props.community?.requiresApprovalToJoin}>
				<p
					data-invite-link-access={
						props.invitation.skipApproval ? "skips" : "reviews"
					}
					class="m-0 text-sm text-pretty text-muted-foreground"
				>
					{inviteLinkAccessCopy(props.invitation.skipApproval)}
				</p>
			</Show>
			<Show when={props.onDone}>
				<Button block variant="secondary" onClick={() => props.onDone?.()}>
					Done
				</Button>
			</Show>
		</div>
	);
};
