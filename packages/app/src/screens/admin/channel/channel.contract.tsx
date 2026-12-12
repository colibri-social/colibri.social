import type { ChannelView, Did, PermissionOverride } from "@colibri-social/sdk";
import {
	AudiencePicker,
	Button,
	Drawer,
	DrawerContent,
	ListGroup,
	Modal,
	ModalContent,
	NavRow,
	RadioRow,
	RadioRowGroup,
	Select,
	StatusScreen,
	TextArea,
	TextField,
	ToggleRow,
	toast,
} from "@colibri-social/ui";
import { ChatSquareDotsIcon } from "@solar-icons/solid/bold/chat-square-dots";
import { DangerTriangleIcon } from "@solar-icons/solid/bold/danger-triangle";
import { FolderWithFilesIcon } from "@solar-icons/solid/bold/folder-with-files";
import { ShieldUserIcon } from "@solar-icons/solid/bold/shield-user";
import { VolumeLoudIcon } from "@solar-icons/solid/bold/volume-loud";
import {
	batch,
	createEffect,
	createMemo,
	createSignal,
	For,
	onCleanup,
	Show,
} from "solid-js";
import { viewerSees } from "../../../data/channel-permissions";
import { copyForCode, permissionFailureCopy } from "../../../data/error-copy";
import { channelSlug, isVoiceChannel } from "../../../data/ids";
import type {
	CreateChannelInput,
	UpdateChannelInput,
} from "../../../data/source";
import { defineContract, slot } from "../../../screen/define";
import type { Platform } from "../../../screen/platform";
import type { AdminArgs } from "../../../shell/registry";
import { useStack } from "../../../shell/stack";
import { useUnsavedChanges } from "../../../shell/unsaved-changes";
import { createUnsavedForm, UnsavedBar } from "../../settings/unsaved-form";
import {
	audienceWithCreator,
	isRestricted,
} from "../category/category-audience";
import { AdminNavHeader } from "../desktop/page-header";
import { AdminDeveloper } from "../developer";
import { createOverrideTargets } from "../permissions/override-targets";
import {
	cleanOverrides,
	openPermissions,
	providePermissionDraft,
	sameOverrides,
} from "../permissions/permissions";
import { useAdminSpace } from "../space-admin";
import { type Audience, createAudienceOptions } from "./audience";
import { parseEntryId } from "./channel-target";

export const CHANNEL_NAME_MAX = 32;
const CHANNEL_DESCRIPTION_MAX = 256;

const TEXT_TYPE = "social.colibri.beta.channel.text";
const VOICE_TYPE = "social.colibri.beta.channel.voice";
const NO_CATEGORY = "";
const UNCATEGORIZED_OPTION = "/none";

type ChannelKind = "text" | "voice";

export type LinkPreviewChoice = "space" | "on" | "off";

const linkPreviewChoiceOf = (
	view: ChannelView | undefined,
): LinkPreviewChoice => {
	return view?.linkEmbeds === undefined
		? "space"
		: view.linkEmbeds
			? "on"
			: "off";
};

const linkPreviewChange = (
	choice: LinkPreviewChoice,
): Pick<UpdateChannelInput, "linkEmbeds" | "removeLinkEmbeds"> => {
	return choice === "space"
		? { removeLinkEmbeds: true }
		: { linkEmbeds: choice === "on" };
};

const NO_AUDIENCE: Audience = { roles: [], members: [] };

const channelLabel = (view: ChannelView) => {
	return isVoiceChannel(view) ? view.name : `#${view.name}`;
};

const overridesOf = (view: ChannelView | undefined): PermissionOverride[] => {
	return (view?.permissionOverrides ?? []).map((override) => ({ ...override }));
};

export const privateOverrides = (
	defaultRole: string,
	audience: Audience,
): PermissionOverride[] => {
	return [
		{ role: defaultRole, allow: [], deny: ["channel.view"] },
		...audience.roles
			.filter((role) => role !== defaultRole)
			.map((role) => ({ role, allow: ["channel.view"], deny: [] })),
		...audience.members.map((member) => ({
			member: member as Did,
			allow: ["channel.view"],
			deny: [],
		})),
	];
};

export const adminChannel = defineContract({
	id: "adminChannel",
	model: (args: AdminArgs) => {
		const stack = useStack();
		const admin = useAdminSpace(args.space);
		const { data, community, can } = admin;
		const target = parseEntryId(args.id);
		const creating = target.creating;

		const space = createMemo(() => {
			const current = community();

			return current ? data.space(current) : undefined;
		});

		const channel = createMemo(() =>
			target.creating ? undefined : space()?.channelBySlug(target.key ?? ""),
		);

		const categories = createMemo(() => space()?.categories.value() ?? []);

		const loading = () => {
			return data.communities.loading() || !!space()?.channels.loading();
		};

		const unavailable = () => {
			return !loading() && (!community() || (!creating && !channel()));
		};

		const canEdit = () => {
			return can("channel.update");
		};

		const canDelete = () => {
			return can("channel.delete");
		};

		const allowed = () => {
			return creating ? can("channel.create") : canEdit() || canDelete();
		};

		const isOwner = () => {
			return !!community()?.viewer.isOwner;
		};

		const developerMode = () => {
			return data.controls().developerMode;
		};

		const [step, setStep] = createSignal<1 | 2>(1);
		const [kind, setKind] = createSignal<ChannelKind>("text");
		const [name, setName] = createSignal("");
		const [description, setDescription] = createSignal("");
		const [category, setCategory] = createSignal(NO_CATEGORY);
		const [restricted, setRestricted] = createSignal(false);

		const [linkPreviews, setLinkPreviews] =
			createSignal<LinkPreviewChoice>("space");

		const [visible, setVisible] = createSignal<Audience>(NO_AUDIENCE);
		const [overrides, setOverrides] = createSignal<PermissionOverride[]>([]);
		const [categoryOpen, setCategoryOpen] = createSignal(false);
		const [saving, setSaving] = createSignal(false);
		const [attempted, setAttempted] = createSignal(false);
		const [deleteOpen, setDeleteOpen] = createSignal(false);
		const [confirmation, setConfirmation] = createSignal("");
		const [deleting, setDeleting] = createSignal(false);

		const seedFrom = (view: ChannelView) => {
			batch(() => {
				setName(view.name);
				setDescription(view.description ?? "");
				setCategory(view.category ?? NO_CATEGORY);
				setLinkPreviews(linkPreviewChoiceOf(view));
				setOverrides(overridesOf(view));
				setAttempted(false);
			});
		};

		let seeded = false;

		createEffect(() => {
			if (seeded) return;

			if (creating) {
				if (space()?.categories.loading()) return;

				const preset = categories().find(
					(entry) => entry.rkey === target.category,
				);

				setCategory(preset?.rkey ?? NO_CATEGORY);
				seeded = true;

				return;
			}

			const view = channel();

			if (!view) return;

			seedFrom(view);
			seeded = true;
		});

		const isVoice = () => {
			const view = channel();

			return !!view && isVoiceChannel(view);
		};

		const options = createAudienceOptions(community, space);
		const targets = createOverrideTargets(community, space);

		const canOverride = () => {
			return can("role.manage");
		};

		const canRestrict = () => {
			return canOverride() && !!targets.defaultRole();
		};

		const trimmedName = () => {
			return name().trim();
		};

		const nameError = () => {
			return attempted() && !trimmedName()
				? "Give the channel a name."
				: undefined;
		};

		const categoryName = () => {
			return (
				categories().find((entry) => entry.rkey === category())?.name ??
				"No category"
			);
		};

		const changes = (): Omit<UpdateChannelInput, "channel"> => {
			const view = channel();

			if (!view) return {};

			const patch: Omit<UpdateChannelInput, "channel"> = {};

			if (trimmedName() !== view.name) patch.name = trimmedName();

			if (description() !== (view.description ?? "")) {
				patch.description = description();
			}

			if (category() !== (view.category ?? NO_CATEGORY)) {
				if (category() === NO_CATEGORY) patch.removeCategory = true;
				else patch.category = category();
			}

			if (linkPreviews() !== linkPreviewChoiceOf(view)) {
				Object.assign(patch, linkPreviewChange(linkPreviews()));
			}

			if (!sameOverrides(overrides(), overridesOf(view))) {
				patch.permissionOverrides = cleanOverrides(overrides());
			}

			return patch;
		};

		const dirty = createMemo(() => {
			if (creating) return !!trimmedName() || restricted();

			const view = channel();

			if (!view) return false;

			return Object.keys(changes()).length > 0;
		});

		const depth = () => {
			return (
				stack
					.mounted()
					.findIndex(
						(layer) =>
							layer.kind === "admin" &&
							layer.page === "channel" &&
							layer.space === args.space &&
							layer.id === args.id,
					) + 1
			);
		};

		onCleanup(
			stack.setPopGuard({
				get depth() {
					return depth();
				},
				blocked: () => !saving() && !deleting() && step() === 2,
				onBlocked: () => setStep(1),
			}),
		);

		if (creating) {
			useUnsavedChanges({
				depth,
				dirty: () => !saving() && !deleting() && dirty(),
				description: () => "This channel won't be created.",
			});
		}

		const leave = () => {
			return stack.forcePop();
		};

		const sees = (
			permissionOverrides: PermissionOverride[],
			categoryKey: string,
		) => {
			return viewerSees(
				community(),
				data.viewer.did,
				space()?.roles.value() ?? [],
				{ permissionOverrides },
				categories().find((entry) => entry.rkey === categoryKey),
			);
		};

		const pickedAudience = (fallback: string) => {
			return audienceWithCreator(visible(), data.viewer.did, (picked) =>
				sees(privateOverrides(fallback, picked), category()),
			);
		};

		const locksViewerOut = (view: ChannelView) => {
			return (
				sees(overridesOf(view), view.category ?? NO_CATEGORY) &&
				!sees(cleanOverrides(overrides()), category())
			);
		};

		const create = async () => {
			const current = community();

			if (!current) return;

			const input: CreateChannelInput = {
				community: current.did,
				type: kind() === "voice" ? VOICE_TYPE : TEXT_TYPE,
				name: trimmedName(),
			};

			if (category()) input.category = category();

			const fallback = targets.defaultRole();

			if (restricted() && fallback) {
				input.permissionOverrides = privateOverrides(
					fallback,
					pickedAudience(fallback),
				);
			}

			const created = await data.channels.create(input);

			toast.success(`Created ${channelLabel(created)}`);

			if (isVoiceChannel(created)) {
				leave();

				return;
			}

			stack.replaceTop({
				kind: "chat",
				space: args.space,
				channel: channelSlug(created),
				channelType: created.type,
			});
		};

		const run = async (work: () => Promise<void>, failure: string) => {
			setSaving(true);

			try {
				await work();
			} catch (error) {
				const copy = permissionFailureCopy(error, failure);

				toast.error(copy.title, { description: copy.description });
			} finally {
				setSaving(false);
			}
		};

		const submitDetails = () => {
			setAttempted(true);

			if (saving() || !trimmedName()) return;

			if (restricted()) {
				setStep(2);

				return;
			}

			void run(create, "Couldn't create the channel");
		};

		const submitAudience = () => {
			if (saving()) return;

			void run(create, "Couldn't create the channel");
		};

		const save = () => {
			setAttempted(true);

			const view = channel();

			if (saving() || !view || !trimmedName() || !dirty()) return;

			if (locksViewerOut(view)) {
				const copy = copyForCode("SelfLockout");

				toast.error(copy.title, { description: copy.description });

				return;
			}

			void run(async () => {
				const updated = await data.channels.update({
					channel: view.space,
					...changes(),
				});

				seedFrom(updated);
				toast.success("Channel settings saved");
			}, "Couldn't save the channel settings");
		};

		const unsaved = creating
			? undefined
			: createUnsavedForm({
					depth,
					dirty: () => canEdit() && !deleting() && dirty(),
					saving,
					save,
					reset: () => {
						const view = channel();

						if (view) seedFrom(view);
					},
				});

		if (!creating) {
			providePermissionDraft("channel", args.space, args.id ?? "", {
				overrides,
				setOverrides,
				targets,
				scope: () => (isVoice() ? "voice" : "text"),
				canChange: can,
				disabled: () => saving() || !canEdit() || !canOverride(),
				form: unsaved,
			});
		}

		const matches = () => {
			const view = channel();

			return !!view && confirmation() === view.name;
		};

		const remove = async () => {
			const view = channel();

			if (!view || !matches() || deleting()) return;

			setDeleting(true);

			try {
				await data.channels.remove(view);
				setDeleteOpen(false);
				toast.success(`Deleted ${channelLabel(view)}`);
				leave();
			} catch {
				setDeleting(false);
				toast.error("Couldn't delete the channel");
			}
		};

		const hasSelection = () => {
			return isRestricted(visible());
		};

		const createTitle = () => {
			return step() === 2 ? "Add members and roles" : "Create new channel";
		};

		const submitLabel = () => {
			return step() === 2
				? hasSelection()
					? "Create"
					: "Skip"
				: restricted()
					? "Next"
					: "Create";
		};

		const submit = () => {
			return step() === 2 ? submitAudience() : submitDetails();
		};

		return {
			...admin,
			creating,
			step,
			channel,
			categories,
			categoryName,
			loading,
			unavailable,
			allowed,
			canEdit,
			canDelete,
			isOwner,
			developerMode,
			kind,
			setKind,
			isVoice,
			name,
			setName,
			description,
			setDescription,
			category,
			setCategory,
			restricted,
			setRestricted,
			canRestrict,
			linkPreviews,
			setLinkPreviews,
			spaceLinkPreviews: () => community()?.linkEmbeds !== false,
			visible,
			setVisible,
			hasSelection,
			options,
			openPermissions: () =>
				openPermissions(stack, "channel", args.space, args.id ?? ""),
			categoryOpen,
			setCategoryOpen,
			saving,
			dirty,
			nameError,
			submitDetails,
			submitAudience,
			createTitle,
			submitLabel,
			submit,
			ready: () => allowed() && !unavailable(),
			save,
			unsaved,
			back: () => stack.pop(),
			deleteOpen,
			setDeleteOpen,
			confirmation,
			setConfirmation,
			matches,
			deleting,
			remove,
		};
	},
	slots: {
		Header: slot((m) => (
			<Show
				when={m.creating}
				fallback={
					<AdminNavHeader
						safeTop
						kind="close"
						navigateLabel="Close channel settings"
						onNavigate={m.back}
						title="Channel settings"
					/>
				}
			>
				<AdminNavHeader
					safeTop
					kind="back"
					onNavigate={m.back}
					title={m.createTitle()}
					action={
						m.ready()
							? {
									type: "text",
									label: m.submitLabel(),
									onClick: m.submit,
									loading: m.saving(),
								}
							: undefined
					}
				/>
			</Show>
		)),
		Bar: slot((m) => <UnsavedBar form={m.unsaved} />),
		Unavailable: slot((m) => (
			<Show
				when={m.unavailable()}
				fallback={
					<StatusScreen
						tone="neutral"
						icon={<DangerTriangleIcon />}
						title={
							m.creating
								? "You can't create channels here"
								: "You can't manage this channel"
						}
						description="Only members with permission to manage channels can do this."
					/>
				}
			>
				<StatusScreen
					tone="neutral"
					icon={<ChatSquareDotsIcon />}
					title={
						m.community()
							? "This channel doesn't exist anymore"
							: "This Space isn't available"
					}
					description={
						m.community()
							? "It may have been deleted, or you no longer have access to it."
							: "It may have been deleted, or you're no longer a member."
					}
				/>
			</Show>
		)),
		Details: slot((m) => (
			<div data-channel-create="" class="flex flex-col gap-6">
				<TextField
					label="Channel name"
					placeholder="New channel"
					value={m.name()}
					onChange={m.setName}
					maxLength={CHANNEL_NAME_MAX}
					error={m.nameError()}
					disabled={m.saving()}
					autocomplete="off"
				/>
				<RadioRowGroup
					aria-label="Channel type"
					value={m.kind()}
					onChange={(value) => m.setKind(value as ChannelKind)}
					disabled={m.saving()}
				>
					<RadioRow
						value="text"
						icon={<ChatSquareDotsIcon />}
						title="Text"
						description="Normal group chat conversations, images, and bird facts."
					/>
					<RadioRow
						value="voice"
						icon={<VolumeLoudIcon />}
						title="Voice"
						description="Hang out together with voice, video, and screen share."
					/>
				</RadioRowGroup>
				<Show when={m.canRestrict()}>
					<ListGroup>
						<ToggleRow
							title="Make channel private?"
							description="Private channels can only be seen by certain members and roles."
							checked={m.restricted()}
							onChange={m.setRestricted}
							disabled={m.saving()}
						/>
					</ListGroup>
				</Show>
			</div>
		)),
		Audience: slot((m) => (
			<AudiencePicker
				searchLabel="Search members and roles"
				roles={m.options.roles()}
				members={m.options.members()}
				selectedRoles={m.visible().roles}
				selectedMembers={m.visible().members}
				onRolesChange={(roles) => m.setVisible({ ...m.visible(), roles })}
				onMembersChange={(members) => m.setVisible({ ...m.visible(), members })}
				canSelectRole={m.options.canSelectRole}
				canSelectMember={m.options.canSelectMember}
			/>
		)),
		General: slot((m) => (
			<div class="flex flex-col gap-6">
				<TextField
					label="Channel name"
					value={m.name()}
					onChange={m.setName}
					maxLength={CHANNEL_NAME_MAX}
					error={m.nameError()}
					disabled={m.saving() || !m.canEdit()}
					autocomplete="off"
				/>
				<TextArea
					label="Channel description"
					placeholder="What's this channel about?"
					rows={4}
					maxLength={CHANNEL_DESCRIPTION_MAX}
					value={m.description()}
					onChange={m.setDescription}
					disabled={m.saving() || !m.canEdit()}
				/>
			</div>
		)),
		LinkPreviews: slot((m) => (
			<RadioRowGroup
				label="Link previews"
				value={m.linkPreviews()}
				onChange={(value) => m.setLinkPreviews(value as LinkPreviewChoice)}
				disabled={m.saving() || !m.canEdit()}
			>
				<RadioRow
					value="space"
					title="Follow the Space"
					description={
						m.spaceLinkPreviews()
							? "Use the Space setting. Previews are on there right now."
							: "Use the Space setting. Previews are off there right now."
					}
				/>
				<RadioRow
					value="on"
					title="Show previews"
					description={
						m.isVoice()
							? "Messages in the voice chat show a preview card for the links they contain."
							: "Messages here show a preview card for the links they contain."
					}
				/>
				<RadioRow
					value="off"
					title="Hide previews"
					description={
						m.isVoice()
							? "Messages in the voice chat never show a preview card for links."
							: "Messages here never show a preview card for links."
					}
				/>
			</RadioRowGroup>
		)),
		Options: slot((m, p: { platform?: Platform }) => (
			<Show
				when={p.platform !== "desktop"}
				fallback={
					<Show when={m.categories().length > 0}>
						<Select
							platform="desktop"
							label="Category"
							options={[
								{ value: UNCATEGORIZED_OPTION, label: "No category" },
								...m.categories().map((entry) => ({
									value: entry.rkey,
									label: entry.name,
								})),
							]}
							value={m.category() || UNCATEGORIZED_OPTION}
							onChange={(value) =>
								m.setCategory(
									value === UNCATEGORIZED_OPTION ? NO_CATEGORY : value,
								)
							}
							disabled={m.saving() || !m.canEdit()}
						/>
					</Show>
				}
			>
				<ListGroup>
					<NavRow
						icon={<FolderWithFilesIcon />}
						label="Category"
						value={m.categoryName()}
						disabled={m.saving() || !m.canEdit() || m.categories().length === 0}
						onClick={() => m.setCategoryOpen(true)}
					/>
					<NavRow
						icon={<ShieldUserIcon />}
						label="Channel permissions"
						disabled={m.saving() || !m.canEdit()}
						onClick={m.openPermissions}
					/>
				</ListGroup>
			</Show>
		)),
		Developer: slot((m) => (
			<AdminDeveloper
				target={(() => {
					const view = m.channel();

					return m.developerMode() && view
						? { copyValue: view.space }
						: undefined;
				})()}
			/>
		)),
		Delete: slot((m) => (
			<Show when={m.canDelete()}>
				<Button
					variant="destructive"
					block
					onClick={() => {
						m.setConfirmation("");
						m.setDeleteOpen(true);
					}}
				>
					Delete channel
				</Button>
				<Modal open={m.deleteOpen()} onOpenChange={m.setDeleteOpen}>
					<ModalContent
						title={(() => {
							const view = m.channel();

							return `Delete ${view ? channelLabel(view) : ""}?`;
						})()}
						description={
							m.isVoice()
								? "Type the channel's name to confirm. Messages members wrote in its chat stay in their own repos, but nobody except their authors can read them afterward. This can't be undone."
								: "Type the channel's name to confirm. Messages members wrote here stay in their own repos, but nobody except their authors can read them afterward. This can't be undone."
						}
						footer={
							<>
								<Button
									variant="secondary"
									onClick={() => m.setDeleteOpen(false)}
								>
									Cancel
								</Button>
								<Button
									variant="destructive"
									disabled={!m.matches()}
									loading={m.deleting()}
									onClick={() => void m.remove()}
								>
									Delete channel
								</Button>
							</>
						}
					>
						<TextField
							label="Channel name"
							value={m.confirmation()}
							onChange={m.setConfirmation}
							placeholder={m.channel()?.name}
							maxLength={CHANNEL_NAME_MAX}
							disabled={m.deleting()}
							autocomplete="off"
						/>
					</ModalContent>
				</Modal>
			</Show>
		)),
		Sheets: slot((m) => (
			<>
				<Drawer open={m.categoryOpen()} onOpenChange={m.setCategoryOpen}>
					<DrawerContent title="Category">
						<RadioRowGroup
							aria-label="Category"
							value={m.category()}
							onChange={(value) => {
								m.setCategory(value);
								m.setCategoryOpen(false);
							}}
						>
							<RadioRow value={NO_CATEGORY} title="No category" />
							<For each={m.categories()}>
								{(entry) => <RadioRow value={entry.rkey} title={entry.name} />}
							</For>
						</RadioRowGroup>
					</DrawerContent>
				</Drawer>
			</>
		)),
	},
});
