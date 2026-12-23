import {
	InviteSettingsForm,
	type InviteSettingsValue,
	inviteRequestFrom,
	inviteSettingsFor,
	StatusScreen,
} from "@colibri-social/ui";
import { UnlinkIcon } from "@solar-icons/solid/bold/unlink";
import { createMemo, createSignal, Match, Switch } from "solid-js";
import type { InvitationView } from "../../../data/access";
import { defineContract, slot } from "../../../screen/define";
import { usePlatform } from "../../../screen/platform";
import { NEW_ENTRY } from "../../../shell/layers";
import type { AdminArgs } from "../../../shell/registry";
import { useStack } from "../../../shell/stack";
import { useUnsavedChanges } from "../../../shell/unsaved-changes";
import { SpaceMissing } from "../access-shared";
import { AdminNavHeader } from "../desktop/page-header";
import { INVITE_CREATE_COPY, InviteCreated } from "../invites/invite-created";
import { SPACE_PERMISSIONS, useAdminSpace } from "../space-admin";

export const invite = defineContract({
	id: "adminInvite",
	model: (args: AdminArgs) => {
		const stack = useStack();
		const admin = useAdminSpace(args.space);
		const { data, community, can } = admin;

		const isNew = () => {
			return !args.id || args.id === NEW_ENTRY;
		};

		const canSkipApproval = () => {
			return (
				!!community()?.requiresApprovalToJoin &&
				can(SPACE_PERMISSIONS.approvals)
			);
		};

		const defaults = () => {
			return inviteSettingsFor(canSkipApproval());
		};

		const [edited, setEdited] = createSignal<InviteSettingsValue>();

		const settings = () => {
			return edited() ?? defaults();
		};

		const [generating, setGenerating] = createSignal(false);
		const [error, setError] = createSignal<string>();
		const [created, setCreated] = createSignal<InvitationView>();

		const existing = createMemo(() => {
			if (isNew()) return undefined;

			const current = community();

			if (!current) return undefined;

			return data.access
				.invitations(current.did)
				.value()
				?.find((entry) => entry.code === args.id);
		});

		const loadingExisting = () => {
			const current = community();

			return (
				!isNew() && !!current && !data.access.invitations(current.did).value()
			);
		};

		const shown = () => {
			return created() ?? existing();
		};

		useUnsavedChanges({
			depth: () =>
				stack
					.mounted()
					.findIndex(
						(layer) =>
							layer.kind === "admin" &&
							layer.page === "invite" &&
							layer.space === args.space &&
							layer.id === args.id,
					) + 1,
			dirty: () =>
				isNew() &&
				!created() &&
				!generating() &&
				JSON.stringify(settings()) !== JSON.stringify(defaults()),
			description: () => INVITE_CREATE_COPY.discard,
		});

		const generate = async () => {
			const current = community();

			if (!current || generating()) return;

			setGenerating(true);
			setError(undefined);

			try {
				const next = await data.access.createInvitation({
					community: current.did,
					...inviteRequestFrom(settings()),
				});

				setCreated(next);
			} catch {
				setError(INVITE_CREATE_COPY.error);
			} finally {
				setGenerating(false);
			}
		};

		return {
			...admin,
			back: () => stack.pop(),
			isNew,
			canCreate: () => can(SPACE_PERMISSIONS.createInvite),
			canSkipApproval,
			settings,
			setSettings: (value: InviteSettingsValue) => {
				setError(undefined);
				setEdited(value);
			},
			generating,
			error,
			generate,
			shown,
			loadingExisting,
		};
	},
	slots: {
		Header: slot((m) => (
			<AdminNavHeader
				safeTop
				kind="back"
				onNavigate={m.back}
				title={m.isNew() ? INVITE_CREATE_COPY.title : "Invite link"}
			/>
		)),
		Missing: slot(() => <SpaceMissing />),
		Body: slot((m) => (
			<Switch>
				<Match when={m.shown()}>
					{(current) => (
						<InviteCreated
							invitation={current()}
							community={m.community()}
							onDone={m.isNew() ? m.back : undefined}
						/>
					)}
				</Match>
				<Match when={!m.isNew() && !m.loadingExisting()}>
					<StatusScreen
						tone="neutral"
						icon={<UnlinkIcon />}
						title="This invite link doesn't exist anymore"
						description="It may have been deleted."
					/>
				</Match>
				<Match when={m.isNew() && !m.canCreate()}>
					<p class="m-0 text-sm text-muted-foreground">
						You don't have permission to create invite links.
					</p>
				</Match>
				<Match when={m.isNew()}>
					<div class="flex flex-col gap-4">
						<p class="m-0 text-sm text-pretty text-muted-foreground">
							{INVITE_CREATE_COPY.intro}
						</p>
						<InviteSettingsForm
							platform={usePlatform()()}
							value={m.settings()}
							onChange={m.setSettings}
							onGenerate={() => void m.generate()}
							canSkipApproval={m.canSkipApproval()}
							generating={m.generating()}
							error={m.error()}
						/>
					</div>
				</Match>
			</Switch>
		)),
	},
});
