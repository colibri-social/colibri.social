import type { CommunityView } from "@colibri-social/sdk";
import {
	Drawer,
	DrawerContent,
	InviteSettingsForm,
	type InviteSettingsValue,
	inviteRequestFrom,
	inviteSettingsFor,
	Modal,
	ModalContent,
	toast,
} from "@colibri-social/ui";
import { createSignal, Show } from "solid-js";
import type { InvitationView } from "../../../data/access";
import { useData } from "../../../data/store";
import { usePlatform } from "../../../screen/platform";
import { canInSpace, SPACE_PERMISSIONS } from "../space-admin";
import { INVITE_CREATE_COPY, InviteCreated } from "./invite-created";

export const createInviteDrawer = () => {
	const data = useData();
	const platform = usePlatform();
	const [target, setTarget] = createSignal<CommunityView>();
	const [open, setOpen] = createSignal(false);
	const [edited, setEdited] = createSignal<InviteSettingsValue>();
	const [invitation, setInvitation] = createSignal<InvitationView>();
	const [generating, setGenerating] = createSignal(false);
	const [error, setError] = createSignal<string>();
	let generation = 0;

	const canSkipApproval = () => {
		const community = target();

		return (
			!!community?.requiresApprovalToJoin &&
			canInSpace(community, SPACE_PERMISSIONS.approvals)
		);
	};

	const defaults = () => {
		return inviteSettingsFor(canSkipApproval());
	};

	const settings = () => {
		return edited() ?? defaults();
	};

	const dirty = () => {
		return (
			!invitation() &&
			!generating() &&
			JSON.stringify(settings()) !== JSON.stringify(defaults())
		);
	};

	const create = async () => {
		const community = target();

		if (!community || generating()) return;

		const current = generation;

		setGenerating(true);
		setError(undefined);

		try {
			const next = await data.access.createInvitation({
				community: community.did,
				...inviteRequestFrom(settings()),
			});

			if (current === generation) setInvitation(next);
		} catch {
			if (current === generation) setError(INVITE_CREATE_COPY.error);
		} finally {
			if (current === generation) setGenerating(false);
		}
	};

	const show = (community: CommunityView) => {
		generation++;
		setTarget(community);
		setEdited(undefined);
		setInvitation(undefined);
		setGenerating(false);
		setError(undefined);
		setOpen(true);
	};

	const description = () => {
		return invitation() ? undefined : INVITE_CREATE_COPY.intro;
	};

	const content = () => {
		return (
			<div data-invite-drawer="">
				<Show
					when={invitation()}
					fallback={
						<InviteSettingsForm
							platform={platform()}
							value={settings()}
							onChange={(value) => {
								setError(undefined);
								setEdited(value);
							}}
							onGenerate={() => void create()}
							canSkipApproval={canSkipApproval()}
							generating={generating()}
							error={error()}
						/>
					}
				>
					{(current) => (
						<InviteCreated
							invitation={current()}
							community={target()}
							onCopy={() => toast.success("Invite link copied")}
							onDone={() => setOpen(false)}
						/>
					)}
				</Show>
			</div>
		);
	};

	const Overlay = () => {
		return (
			<Show
				when={platform() === "desktop"}
				fallback={
					<Drawer
						open={open()}
						onOpenChange={setOpen}
						dirty={dirty()}
						discardDescription={INVITE_CREATE_COPY.discard}
					>
						<DrawerContent
							title={INVITE_CREATE_COPY.title}
							description={description()}
						>
							{content()}
						</DrawerContent>
					</Drawer>
				}
			>
				<Modal open={open()} onOpenChange={setOpen}>
					<ModalContent
						title={INVITE_CREATE_COPY.title}
						description={description()}
						class="md:w-[440px]"
					>
						{content()}
					</ModalContent>
				</Modal>
			</Show>
		);
	};

	return { show, Overlay };
};
