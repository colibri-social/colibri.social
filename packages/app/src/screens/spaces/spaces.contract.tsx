import {
	ColibriError,
	classifyThrown,
	clientOrigin,
	createLogger,
} from "@colibri-social/lib";
import {
	type CategoryView,
	type ChannelView,
	type CommunityView,
	type Did,
	type SpaceRef,
	type ThreadView,
	VOICE_CHANNEL,
} from "@colibri-social/sdk";
import {
	afterSpaceRailMotion,
	Button,
	CategoryContextMenu,
	CategoryDrawer,
	ChannelContextMenu,
	ChannelDrawer,
	ChannelList,
	type ChannelListCategory,
	ChannelListHeader,
	type ChannelListItemState,
	type ChannelPlatform,
	type ChannelReorder,
	ChannelRow,
	ChannelThreadRow,
	ChannelThreads,
	copyText,
	type DeveloperModeCardProps,
	recordExplorerHref,
	type SpaceAttention,
	SpaceAttentionNotice,
	SpaceContextMenu,
	SpaceDrawer,
	type SpaceMenuActions,
	SpaceRailItem,
	SpaceUnavailable,
	StatusScreen,
	toast,
	useHaptics,
	VoiceChannelContextMenu,
	VoiceChannelRow,
	type VoiceParticipant,
} from "@colibri-social/ui";
import { DangerTriangleIcon } from "@solar-icons/solid/bold/danger-triangle";
import { UsersGroupRoundedIcon } from "@solar-icons/solid/bold/users-group-rounded";
import { VolumeSmallIcon } from "@solar-icons/solid/bold/volume-small";
import {
	type Accessor,
	batch,
	createEffect,
	createMemo,
	createSignal,
	For,
	type JSX,
	onCleanup,
	Show,
	untrack,
} from "solid-js";
import { displayNameOf } from "../../data/adapters/authors";
import { summaryAuthor } from "../../data/adapters/display-name";
import { blueskyUrlRewriter } from "../../data/bluesky-client";
import { type ChannelSummary, summaryParts } from "../../data/channel-summary";
import {
	CHANNEL_ORDER_NOT_SAVED,
	copyForCode,
	SPACE_ORDER_NOT_SAVED,
} from "../../data/error-copy";
import { channelSlug, isVoiceChannel, skeyOf, spaceKey } from "../../data/ids";
import { mutedTotals, spaceNotificationPrefs } from "../../data/notifications";
import { spaceNameOf } from "../../data/space-name";
import { type DataStore, type SpaceData, useData } from "../../data/store";
import { voice } from "../../data/voice";
import { openInRecordExplorer } from "../../native/open-in-explorer";
import { defineContract, slot } from "../../screen/define";
import { handlerWhen } from "../../screen/handler-when";
import { usePlatform } from "../../screen/platform";
import { lastViewedSpace } from "../../shell/cold-start";
import { useOptionalDesktopShell } from "../../shell/desktop/context";
import { installKeyboardNavigation } from "../../shell/desktop/keyboard-navigation";
import { DISCOVERY_ENABLED } from "../../shell/features";
import {
	channelPath,
	isChannelLayer,
	NEW_ENTRY,
	type ThreadLayer,
} from "../../shell/layers";
import { LoadErrorState } from "../../shell/load-error";
import { useStack } from "../../shell/stack";
import { newEntryId } from "../admin/channel/channel-target";
import { createHostSignIn } from "../admin/hosting/host-sign-in";
import { createInviteDrawer } from "../admin/invites/invite-drawer";
import { createLeaveSpace } from "../admin/overview/leave-space";
import { pendingJoinRequests, SPACE_PERMISSIONS } from "../admin/space-admin";
import { whenOverlaysClosed } from "../channel/forward/overlay-wait";
import { LegacyRailItem } from "../legacy-space/legacy-rail-item";
import { useMemberMenu } from "../members/member-menu";
import { useProfileSheet } from "../profile/profile-sheet";
import { createThreadMenu } from "../threads/thread-menu";
import { canModerateVoiceMember, moderateVoice } from "../voice/member-voice";
import { voiceChatAvailable } from "../voice/voice-chat";
import { canJoinVoice, clickVoiceChannel } from "../voice/voice-click";
import { openVoicePrompt } from "../voice/voice-prompt";
import { createCategoryCollapse } from "./category-collapse";
import { createDeleteDialogs } from "./delete-dialogs";
import NotificationSettingsScreen from "./notification-settings/notification-settings.screen";
import { createSidebarScroll } from "./sidebar-scroll";
import { sidebarThreadsFor } from "./sidebar-threads";

export type SpacesArgs = { slug?: string };

const log = createLogger("spaces");

const comingSoon = (label: string) => {
	return () => toast.info(`${label} arrives in a later round`);
};

const SETTINGS_PERMISSIONS = Object.values(SPACE_PERMISSIONS);

const spaceDeveloperCard = (did: string): DeveloperModeCardProps => {
	return {
		copyLabel: "Copy DID",
		copyValue: did,
		explorerHref: recordExplorerHref(did),
	};
};

const keyedByDid = <T extends { did: string }>(
	list: Accessor<readonly T[]>,
) => {
	const index = createMemo(
		() => new Map(list().map((entry) => [entry.did, entry])),
	);

	const dids = () => {
		return list().map((entry) => entry.did);
	};

	const view = (did: string): Accessor<T> => {
		let last = untrack(index).get(did) as T;

		return () => {
			last = index().get(did) ?? last;

			return last;
		};
	};

	return { dids, view };
};

const attentionNotice = (attention: SpaceAttention | undefined) => {
	return attention
		? (close: () => void) => (
				<SpaceAttentionNotice attention={attention} onAction={close} />
			)
		: undefined;
};

export const hasNoSpaces = (data: DataStore) => {
	return (
		!data.communities.loading() &&
		data.communities.value()?.length === 0 &&
		data.unavailableSpaces().length === 0
	);
};

export const spaces = defineContract({
	id: "spaces",
	model: (args: SpacesArgs) => {
		const data = useData();
		const hostSignIn = createHostSignIn(data);
		const stack = useStack();
		const platform = usePlatform();
		const desktopShell = useOptionalDesktopShell();

		const communities = () => {
			return data.communities.value() ?? [];
		};

		const [pendingSpace, setPendingSpace] = createSignal<Did>();
		let cancelPendingSwitch: (() => void) | undefined;

		const cancelSwitch = () => {
			cancelPendingSwitch?.();
			cancelPendingSwitch = undefined;
			setPendingSpace(undefined);
		};

		onCleanup(cancelSwitch);

		const selectSpace = (target: Pick<CommunityView, "did">) => {
			const origin = desktopShell?.stack.route();

			cancelPendingSwitch?.();
			setPendingSpace(target.did);

			cancelPendingSwitch = afterSpaceRailMotion(() => {
				cancelPendingSwitch = undefined;

				batch(() => {
					if (origin === desktopShell?.stack.route()) {
						stack.setRoot({ tab: "spaces", space: spaceKey(target) });
					}

					setPendingSpace(undefined);
				});
			});
		};

		const railSpace = () => {
			return pendingSpace() ?? community()?.did;
		};

		const keyboard = desktopShell
			? installKeyboardNavigation(data, desktopShell, {
					pendingSpace,
					selectSpace,
					cancelSwitch,
				})
			: undefined;

		const community = createMemo<CommunityView | undefined>(() => {
			const preview = keyboard?.preview();

			if (preview) return preview.community;

			const list = communities();

			if (args.slug) return data.spaceByKey(args.slug);

			return lastViewedSpace(data, list) ?? list[0];
		});

		const missing = () => {
			return !!args.slug && !data.communities.loading() && !community();
		};

		const unavailableSpace = createMemo(() =>
			args.slug
				? data.unavailableSpaces().find((entry) => entry.did === args.slug)
				: undefined,
		);

		createEffect(() => {
			if (args.slug) return;

			const current = community() ?? data.unavailableSpaces()[0];

			if (current) stack.setRoot({ tab: "spaces", space: spaceKey(current) });
		});

		const space = createMemo<SpaceData | undefined>(() => {
			const current = community();

			return current ? data.space(current) : undefined;
		});

		const sidebarScroll = createSidebarScroll(
			data,
			() => {
				const current = community();

				return current ? spaceKey(current) : undefined;
			},
			() => !!space() && !space()?.categories.loading(),
		);

		const viewedThread = createMemo<ThreadLayer | undefined>((previous) => {
			if (platform() === "desktop") {
				const pane = stack.mounted().find((layer) => layer.kind === "thread");

				return pane?.kind === "thread" ? pane : undefined;
			}

			const top = stack.top();

			if (!isChannelLayer(top)) return previous;

			return top.kind === "thread" ? top : undefined;
		}, undefined);

		const viewedThreadHere = () => {
			const current = community();
			const viewed = viewedThread();

			return current && viewed?.space === spaceKey(current)
				? viewed
				: undefined;
		};

		const activeChannel = () => {
			const current = community();

			if (!current) return undefined;

			if (platform() === "desktop") {
				const preview = keyboard?.preview()?.chat;

				if (preview) {
					return preview.kind === "chat" ? preview.channel : undefined;
				}

				if (viewedThreadHere()?.presentation === "full") return undefined;

				const chat = stack.mounted().find((layer) => layer.kind === "chat");

				return chat?.kind === "chat" && chat.space === spaceKey(current)
					? chat.channel
					: undefined;
			}

			if (viewedThreadHere()) return undefined;

			return data.lastChannel(spaceKey(current));
		};

		const reorderSpaces = async (ids: string[]) => {
			const store = data.preferences;
			const previous = communities().map((entry) => entry.did);
			const order = ids as Did[];

			if (await store.setCommunityOrder(order)) return;

			const current = store.preferences();

			const unchanged =
				current.communityOrder.length === order.length &&
				current.communityOrder.every((did, index) => did === order[index]);

			if (unchanged) store.adopt({ ...current, communityOrder: previous });

			toast.error(SPACE_ORDER_NOT_SAVED.title, {
				description: SPACE_ORDER_NOT_SAVED.description,
			});

			throw new ColibriError({
				code: "Unexpected",
				message: "the Space order wasn't saved",
			});
		};

		const openChannel = (channel: ChannelView) => {
			const current = community();

			if (!current) return;

			if (isVoiceChannel(channel) && platform() !== "desktop") {
				openVoicePrompt({ space: spaceKey(current), channel: channel.space });

				return;
			}

			if (isVoiceChannel(channel)) {
				clickVoiceChannel({
					space: spaceKey(current),
					channel,
					stack,
					confirmJoin: data.controls().confirmVoiceJoin,
				});

				return;
			}

			stack.push({
				kind: "chat",
				channelType: isVoiceChannel(channel) ? VOICE_CHANNEL : channel.type,
				space: spaceKey(current),
				channel: channelSlug(channel),
			});
		};

		const profileSheet = useProfileSheet();

		const participants = (channel: ChannelView): VoiceParticipant[] => {
			return voice.participants(channel.space);
		};

		const memberMenu = useMemberMenu();

		const participantMenu = (did: string, row: JSX.Element) => {
			const current = community();

			return current
				? memberMenu.contextMenu(did, spaceKey(current), row, "contents")
				: row;
		};

		const openParticipantMenu = (did: string) => {
			const current = community();

			if (current) memberMenu.open(did, spaceKey(current));
		};

		const canMoveParticipant = (did: string) => {
			const current = community();

			return (
				!!current &&
				did !== data.viewer.did &&
				canModerateVoiceMember(data, { did, space: spaceKey(current) })
			);
		};

		const acceptsParticipants = (channel: ChannelView) => {
			return isVoiceChannel(channel) && channel.viewer.canRead;
		};

		const moveParticipant = (
			did: string,
			from: ChannelView,
			to: ChannelView,
		) => {
			return void moderateVoice(
				data,
				{ channel: from.space, subject: did },
				{ moveTo: to.space as SpaceRef },
			);
		};

		const openParticipant = (did: string) => {
			const current = community();

			profileSheet.open(did, current ? spaceKey(current) : undefined);
		};

		const ownerOf = (target: CommunityView | undefined) => {
			const current = target ? data.space(target) : undefined;
			const ownerRole = current?.roles.value()?.find((role) => role.protected);

			if (!current || !ownerRole) return undefined;

			return current.members
				.value()
				?.find((member) => member.roles.includes(ownerRole.rkey))?.actor;
		};

		const headerHandle = (target = community()) => {
			if (!target || target.handleChip === "none") return undefined;

			if (target.handleChip === "host") {
				return target.handle === "handle.invalid"
					? undefined
					: { handle: target.handle, role: "host" as const };
			}

			const owner = ownerOf(target);

			return owner
				? { handle: owner.handle, role: "owner" as const }
				: undefined;
		};

		const openOwner = (target: CommunityView, anchor: HTMLElement) => {
			const owner = ownerOf(target);

			if (!owner) return;

			profileSheet.open(owner.did, spaceKey(target), { element: anchor });
		};

		const headerHandleClick = (target: CommunityView) => {
			if (headerHandle(target)?.role !== "owner") return undefined;

			return (anchor: HTMLElement) => openOwner(target, anchor);
		};

		const authorName = (
			summary: Pick<ChannelSummary, "author" | "authorProfile">,
		) => {
			if (summary.author === data.viewer.did) {
				return displayNameOf(data.viewer);
			}

			return summaryAuthor(
				summary.authorProfile,
				space()?.memberByDid(summary.author),
			).name;
		};

		const joinedVoice = (channel: ChannelView) => {
			return voice.current()?.channel === channel.space;
		};

		const collapse = createCategoryCollapse();

		const categories = createMemo((): ChannelListCategory<ChannelView>[] => {
			const did = community()?.did ?? "";

			return (space()?.categories.value() ?? []).map((category) => ({
				id: category.rkey,
				name: category.name,
				channels: category.channels,
				collapsed: collapse.collapsed(did, category.rkey),
			}));
		});

		const setCategoryCollapsed = (rkey: string, collapsed: boolean) => {
			const current = community();

			if (current) collapse.setCollapsed(current.did, rkey, collapsed);
		};

		const uncategorized = createMemo(() =>
			(space()?.channels.value() ?? []).filter((channel) => !channel.category),
		);

		const prefs = spaceNotificationPrefs(data);

		const spaceMuted = (target?: CommunityView) => {
			return !!target && prefs.isMuted(target.did);
		};

		const [notificationTarget, setNotificationTarget] =
			createSignal<CommunityView>();

		const [notificationOpen, setNotificationOpen] = createSignal(false);

		const openNotificationSettings = (target: CommunityView) => {
			setNotificationTarget(target);
			void whenOverlaysClosed().then(() => setNotificationOpen(true));
		};

		const activeThread = (channel: ChannelView) => {
			const viewed = viewedThreadHere();

			return viewed?.channel === channelSlug(channel)
				? viewed.thread
				: undefined;
		};

		const selectedThread = () => {
			const pending = keyboard?.preview()?.chat;

			if (pending) return pending.kind === "thread" ? pending : undefined;

			return viewedThreadHere();
		};

		const isActiveThread = (channel: ChannelView, thread: SpaceRef) => {
			const viewed = selectedThread();

			return (
				viewed?.channel === channelSlug(channel) &&
				viewed.thread === skeyOf(thread)
			);
		};

		const activeRow = createMemo(() => {
			const thread = selectedThread();

			if (thread?.presentation !== "full") {
				return space()?.channelBySlug(activeChannel() ?? "")?.space;
			}

			const channel = space()?.channelBySlug(thread.channel);

			return (
				channel &&
				data
					.cachedThreads(channel.space)
					?.find((item) => skeyOf(item.space) === thread.thread)?.space
			);
		});

		const keyboardSelection = createMemo(
			() => keyboard?.keyboardSelection() ?? false,
		);

		createEffect(() => {
			if (
				keyboardSelection() &&
				!space()?.categories.loading() &&
				activeRow()
			) {
				sidebarScroll.followChannel();
			}
		});

		const sidebarThreads = (channel: ChannelView) => {
			return sidebarThreadsFor(
				data,
				space(),
				channel.space,
				activeThread(channel),
			);
		};

		const [reorderingSpace, setReorderingSpace] = createSignal<Did>();

		const reorderMode = () => {
			const did = reorderingSpace();

			return did !== undefined && did === community()?.did;
		};

		createEffect(() => {
			if (reorderingSpace() !== railSpace()) setReorderingSpace(undefined);
		});

		const persistReorder = async (did: Did, change: ChannelReorder) => {
			if (change.type === "category") {
				await data.categories.reorder(
					did,
					change.layout.categories.map((category) => category.id),
				);

				return;
			}

			const target = change.to.categoryId;

			if (change.from.categoryId !== target) {
				await data.channels.update(
					target === null
						? { channel: change.id as SpaceRef, removeCategory: true }
						: { channel: change.id as SpaceRef, category: target },
				);
			}

			const order =
				target === null
					? change.layout.uncategorized
					: (change.layout.categories.find((category) => category.id === target)
							?.channels ?? []);

			await data.channels.reorder(did, target ?? undefined, order.map(skeyOf));
		};

		const saveReorder = async (change: ChannelReorder) => {
			const current = community();

			if (!current) return;

			try {
				await persistReorder(current.did, change);
			} catch (thrown) {
				const error = classifyThrown(thrown, {
					method:
						change.type === "category"
							? "community.reorderCategories"
							: "channel.reorder",
				});

				log.warn("saving the channel order failed", { code: error.code });

				const copy =
					error.code === "Forbidden"
						? copyForCode("Forbidden")
						: CHANNEL_ORDER_NOT_SAVED;

				toast.error(copy.title, { description: copy.description });

				throw error;
			}
		};

		const [held, setHeld] = createSignal<ChannelView>();
		const [drawerOpen, setDrawerOpen] = createSignal(false);

		const canIn = (target: CommunityView | undefined, permission: string) => {
			const viewer = target?.viewer;

			return !!viewer?.isOwner || !!viewer?.permissions?.includes(permission);
		};

		const can = (permission: string) => {
			return canIn(community(), permission);
		};

		const [heldSpace, setHeldSpace] = createSignal<CommunityView>();
		const [spaceDrawerOpen, setSpaceDrawerOpen] = createSignal(false);

		const holdSpace = (target: CommunityView) => {
			setHeldSpace(target);
			setSpaceDrawerOpen(true);
		};

		const holdChannel = (channel: ChannelView) => {
			setHeld(channel);
			setDrawerOpen(true);
		};

		const voiceCallFor = (channel: ChannelView) => {
			const current = community();

			return current
				? { space: spaceKey(current), channel: channel.space }
				: undefined;
		};

		const joinVoice = (channel: ChannelView) => {
			if (!canJoinVoice(channel)) return;

			const call = voiceCallFor(channel);

			if (call) voice.join(call);
		};

		const canOpenVoiceChat = (channel: ChannelView) => {
			return voiceChatAvailable(data, community(), channel);
		};

		const openVoiceChat = (channel: ChannelView) => {
			const current = community();

			if (!current || !canOpenVoiceChat(channel)) return;

			void whenOverlaysClosed().then(() =>
				stack.push({
					kind: "chat",
					channelType: channel.type,
					space: spaceKey(current),
					channel: channelSlug(channel),
				}),
			);
		};

		const openVoiceChatPane = (channel: ChannelView) => {
			const current = community();

			if (!current || !canOpenVoiceChat(channel)) return;

			stack.push({
				kind: "chat",
				channelType: VOICE_CHANNEL,
				space: spaceKey(current),
				channel: channelSlug(channel),
			});

			desktopShell?.setVoiceChatOpen(true);
		};

		const startThread = (channel: ChannelView) => {
			const current = community();

			if (!current) return;

			const target = {
				space: spaceKey(current),
				channel: channelSlug(channel),
				channelType: channel.type,
			};

			stack.push({ kind: "chat", ...target });
			stack.push({ kind: "threadDraft", ...target });
		};

		const markChannelRead = (channel: ChannelView) => {
			const feed = data.channel(channel.space);
			const loaded = feed.ready();

			feed.markRead();
			feed.clearUnreadMarker();

			if (!loaded) void data.source.markRead(channel.space).catch(() => {});

			const ids = data.notifications
				.items()
				.filter(
					(entry) =>
						!entry.seenAt && !entry.thread && entry.channel === channel.space,
				)
				.map((entry) => entry.id);

			if (ids.length) void data.notifications.markRead(ids).catch(() => {});
		};

		const showThreads = (channel: ChannelView) => {
			const current = community();

			if (!current) return;

			const target = {
				space: spaceKey(current),
				channel: channelSlug(channel),
				channelType: channel.type,
			};

			stack.push({ kind: "chat", ...target });
			stack.push({ kind: "threads", ...target });
		};

		const duplicateChannel = (channel: ChannelView) => {
			return void data.channels.duplicate(channel).then(
				(created) => toast.success(`Created #${created.name}`),
				() => toast.error("Couldn't duplicate the channel"),
			);
		};

		const openAdmin = (
			target: CommunityView,
			page: "channel" | "category",
			id: string,
		) => {
			return void whenOverlaysClosed().then(() =>
				stack.push({ kind: "admin", space: spaceKey(target), page, id }),
			);
		};

		const editChannel = (channel: ChannelView) => {
			const current = community();

			if (current) openAdmin(current, "channel", channelSlug(channel));
		};

		const [heldCategory, setHeldCategory] = createSignal<CategoryView>();
		const [categoryDrawerOpen, setCategoryDrawerOpen] = createSignal(false);

		const holdCategory = (rkey: string) => {
			const category = space()
				?.categories.value()
				?.find((entry) => entry.rkey === rkey);

			if (!category) return;

			setHeldCategory(category);
			setCategoryDrawerOpen(true);
		};

		const createChannelIn = (rkey?: string) => {
			const current = community();

			if (current) openAdmin(current, "channel", newEntryId(rkey));
		};

		const editCategory = (rkey: string) => {
			const current = community();

			if (current) openAdmin(current, "category", rkey);
		};

		const markCategoryRead = (category: CategoryView) => {
			for (const channel of category.channels) markChannelRead(channel);
		};

		const copyChannelLink = (channel: ChannelView) => {
			const current = community();

			if (!current) return;

			const url = `${clientOrigin()}${channelPath({
				space: spaceKey(current),
				channel: channelSlug(channel),
				channelType: channel.type,
			})}`;

			void copyText(url).then(() => toast.success("Channel link copied"));
		};

		const setSpaceMuted = (did: string, muted: boolean) => {
			return prefs.setMuted(did, muted);
		};

		const deleteDialogs = createDeleteDialogs({
			onChannelDeleted: (view) => {
				const chat = stack.mounted().find((layer) => layer.kind === "chat");

				if (chat?.kind === "chat" && chat.channel === channelSlug(view)) {
					stack.popTo(0);
				}
			},
		});

		const deleteChannel = (channel: ChannelView) => {
			return deleteDialogs.requestChannel(channel);
		};

		const deleteCategory = (rkey: string) => {
			const current = community();

			const category = space()
				?.categories.value()
				?.find((entry) => entry.rkey === rkey);

			if (current && category) {
				deleteDialogs.requestCategory(current.did, category);
			}
		};

		const openThread = (
			channel: ChannelView,
			thread: ThreadView,
			presentation?: "full",
		) => {
			const current = community();

			if (!current) return;

			const target = {
				space: spaceKey(current),
				channel: channelSlug(channel),
				channelType: channel.type,
			};

			stack.push({
				kind: "thread",
				...target,
				thread: skeyOf(thread.space),
				...(presentation ? { presentation } : {}),
			});
		};

		const leaveSpace = createLeaveSpace();
		const inviteDrawer = createInviteDrawer();

		const spaceMenu = (target: CommunityView): SpaceMenuActions => {
			const allowed = (permission: string, action: () => void) => {
				return canIn(target, permission) ? action : undefined;
			};

			return {
				get developerMode() {
					return data.controls().developerMode;
				},
				onCopyAtUri: () =>
					void copyText(target.did).then(() => toast.success("DID copied")),
				onShowInExplorer: () => openInRecordExplorer(target.did),
				get muted() {
					return prefs.isMuted(target.did);
				},
				onMutedChange: (muted) => setSpaceMuted(target.did, muted),
				onReorderChannels: allowed("channel.update", () => {
					if (community()?.did !== target.did) selectSpace(target);

					setReorderingSpace(target.did);
				}),
				onInvite: allowed("invitation.create", () => {
					void whenOverlaysClosed().then(() => inviteDrawer.show(target));
				}),
				onOpenSettings: SETTINGS_PERMISSIONS.some((permission) =>
					canIn(target, permission),
				)
					? () =>
							stack.push({
								kind: "admin",
								space: spaceKey(target),
								page: "overview",
							})
					: undefined,
				get settingsBadge() {
					return pendingJoinRequests(data, target);
				},
				onOpenNotificationSettings: () => openNotificationSettings(target),
				onMarkAsRead: () =>
					void data.community.markRead(target.did).catch(() => {}),
				onCreateChannel: allowed("channel.create", () =>
					openAdmin(target, "channel", newEntryId()),
				),
				onCreateCategory: allowed("category.create", () =>
					openAdmin(target, "category", NEW_ENTRY),
				),
				onLeave: target.viewer.isOwner
					? undefined
					: () => leaveSpace.open(target),
			};
		};

		return {
			data,
			platform,
			authorName,
			headerHandle,
			headerHandleClick,
			missing,
			unavailableSpace,
			empty: () => hasNoSpaces(data),
			inviteDrawer,
			openCreateSpace: () => stack.push({ kind: "createSpace" }),
			legacyCommunities: () => data.legacy.list(),
			openLegacy: (did: string) => stack.push({ kind: "legacySpace", did }),
			openDiscover: DISCOVERY_ENABLED
				? () => stack.push({ kind: "discover" })
				: undefined,
			fallbackSpace: () => communities()[0],
			haptics: useHaptics(),
			spaceMenu,
			hostAttention: hostSignIn.attention,
			leaveSpace,
			heldSpace,
			spaceDrawerOpen,
			setSpaceDrawerOpen,
			holdSpace,
			reorderMode,
			held,
			drawerOpen,
			setDrawerOpen,
			can,
			holdChannel,
			joinVoice,
			canOpenVoiceChat,
			openVoiceChat,
			openVoiceChatPane,
			copyChannelLink,
			editChannel,
			heldCategory,
			categoryDrawerOpen,
			setCategoryDrawerOpen,
			holdCategory,
			createChannelIn,
			editCategory,
			markCategoryRead,
			startThread,
			showThreads,
			markChannelRead,
			duplicateChannel,
			setReorderMode: (enabled: boolean) =>
				setReorderingSpace(enabled ? community()?.did : undefined),
			saveReorder,
			communities,
			community,
			space,
			sidebarScroll,
			activeChannel,
			activeRow,
			keyboardSelection,
			selectSpace,
			railSpace,
			reorderSpaces,
			openChannel,
			participants,
			openParticipant,
			participantMenu,
			openParticipantMenu,
			canMoveParticipant,
			acceptsParticipants,
			moveParticipant,
			joinedVoice,
			categories,
			setCategoryCollapsed,
			uncategorized,
			comingSoon,
			spaceMuted,
			notificationTarget,
			notificationOpen,
			setNotificationOpen,
			deleteChannel,
			deleteCategory,
			deleteDialogs,
			sidebarThreads,
			isActiveThread,
			openThread,
		};
	},
	slots: {
		Missing: slot((m) => (
			<Show
				when={m.unavailableSpace()}
				fallback={
					<StatusScreen
						tone="destructive"
						icon={<DangerTriangleIcon />}
						title="This Space isn't available"
						description="It may have been deleted, or you're no longer a member."
						actions={
							<Show when={m.fallbackSpace()}>
								{(space) => (
									<Button block onClick={() => m.selectSpace(space())}>
										{`Go to ${spaceNameOf(space())}`}
									</Button>
								)}
							</Show>
						}
					/>
				}
			>
				{(space) => (
					<SpaceUnavailable
						name={spaceNameOf(space())}
						host={space().host}
						onRetry={m.data.retryUnavailable}
						onLeave={() =>
							m.leaveSpace.open({
								did: space().did,
								name: spaceNameOf(space()),
								unreachable: true,
							})
						}
					/>
				)}
			</Show>
		)),
		NoSpaces: slot((m) => (
			<StatusScreen
				tone="neutral"
				icon={<UsersGroupRoundedIcon />}
				title="You're not in any Spaces yet"
				description="Create one to start chatting with your friends. If someone sends you an invite link, open it and you'll land right in their Space."
				actions={
					<>
						<Button block onClick={m.openCreateSpace}>
							Create a Space
						</Button>
						<Show when={m.openDiscover}>
							{(open) => (
								<Button block variant="secondary" onClick={open()}>
									Discover Spaces
								</Button>
							)}
						</Show>
					</>
				}
			/>
		)),
		RailItems: slot((m, props: { platform?: ChannelPlatform }) => {
			const desktop = () => {
				return props.platform === "desktop";
			};

			const communities = keyedByDid(m.communities);
			const unavailable = keyedByDid(m.data.unavailableSpaces);

			return (
				<>
					<For each={communities.dids()}>
						{(did) => {
							const community = communities.view(did);

							const totals = () => {
								return mutedTotals(
									m.data.space(community()).totals(),
									m.spaceMuted(community()),
								);
							};

							const voiceActivity = createMemo(() => {
								const channels =
									m.data.space(community()).channels.value() ?? [];

								return voice.activityIn(
									channels
										.filter(isVoiceChannel)
										.map((channel) => channel.space),
								);
							});

							const item = () => {
								return (
									<SpaceRailItem
										id={did}
										name={spaceNameOf(community())}
										iconSrc={community().picture}
										active={m.railSpace() === did}
										unread={totals().hasUnread}
										mentions={totals().mentions || undefined}
										attention={!!m.hostAttention(community())}
										voice={voiceActivity()}
										onSelect={() => m.selectSpace(community())}
										onMenu={handlerWhen(!desktop(), () =>
											m.holdSpace(community()),
										)}
									/>
								);
							};

							return (
								<Show when={desktop()} fallback={item()}>
									<SpaceContextMenu
										{...m.spaceMenu(community())}
										name={spaceNameOf(community())}
										class="contents"
									>
										{item()}
									</SpaceContextMenu>
								</Show>
							);
						}}
					</For>
					<For each={unavailable.dids()}>
						{(did) => {
							const space = unavailable.view(did);

							return (
								<SpaceRailItem
									name={spaceNameOf(space())}
									iconSrc={space().picture}
									unavailable
									active={m.railSpace() === did}
									onSelect={() => m.selectSpace(space())}
								/>
							);
						}}
					</For>
					<For each={m.legacyCommunities()}>
						{(legacy) => (
							<LegacyRailItem
								legacy={legacy}
								desktop={desktop()}
								onSelect={() => m.openLegacy(legacy.did)}
							/>
						)}
					</For>
					<m.leaveSpace.Dialog />
					<m.inviteDrawer.Overlay />
					<NotificationSettingsScreen
						args={{
							space: m.notificationTarget(),
							open: m.notificationOpen(),
							onOpenChange: m.setNotificationOpen,
						}}
					/>
					<Show when={!desktop() && m.heldSpace()}>
						{(community) => (
							<SpaceDrawer
								{...m.spaceMenu(community())}
								open={m.spaceDrawerOpen()}
								onOpenChange={m.setSpaceDrawerOpen}
								ownerHandle={m.headerHandle(community())?.handle}
								handleRole={m.headerHandle(community())?.role}
								onOwnerClick={m.headerHandleClick(community())}
								name={spaceNameOf(community())}
								iconSrc={community().picture}
								bannerSrc={community().banner}
								memberCount={community().memberCount ?? 0}
								description={community().description}
								developer={spaceDeveloperCard(community().did)}
								notice={attentionNotice(m.hostAttention(community()))}
							/>
						)}
					</Show>
				</>
			);
		}),
		Header: slot((m, props: { platform?: ChannelPlatform }) => (
			<Show when={m.community()}>
				{(community) => (
					<ChannelListHeader
						platform={props.platform ?? "mobile"}
						ownerHandle={m.headerHandle()?.handle}
						handleRole={m.headerHandle()?.role}
						onOwnerClick={m.headerHandleClick(community())}
						name={spaceNameOf(community())}
						iconSrc={community().picture}
						bannerSrc={community().banner}
						memberCount={community().memberCount ?? 0}
						description={community().description}
						developer={
							m.data.controls().developerMode
								? spaceDeveloperCard(community().did)
								: undefined
						}
						menu={m.spaceMenu(community())}
						attention={m.hostAttention(community())}
						badge={pendingJoinRequests(m.data, community())}
					/>
				)}
			</Show>
		)),
		Channels: slot((m, props: { platform?: ChannelPlatform }) => {
			const desktop = () => {
				return props.platform === "desktop";
			};

			const platform = () => {
				return props.platform ?? "mobile";
			};

			const density = () => {
				return m.data.controls().showMessagePreviews ? "default" : "compact";
			};

			const developer = (ref: string) => {
				return {
					developerMode: m.data.controls().developerMode,
					onCopyAtUri: () =>
						void copyText(ref).then(() => toast.success("AT-URI copied")),
					onShowInExplorer: () => openInRecordExplorer(ref),
				};
			};

			const voiceRow = (channel: ChannelView) => {
				const unread = () => {
					return m.space()?.unread(channelSlug(channel));
				};

				return (
					<VoiceChannelRow
						name={channel.name}
						platform={platform()}
						density={density()}
						private={channel.private}
						unread={unread()?.hasUnread}
						mentions={unread()?.mentions || undefined}
						muted={m.data.isMuted(channel.space)}
						joined={m.joinedVoice(channel)}
						active={desktop() && m.activeChannel() === channelSlug(channel)}
						participants={m.participants(channel)}
						onOpenParticipant={m.openParticipant}
						participantMenu={
							desktop()
								? (participant, row) => m.participantMenu(participant.id, row)
								: undefined
						}
						onParticipantMenu={
							desktop() ? undefined : (id) => m.openParticipantMenu(id)
						}
						canMoveParticipant={m.canMoveParticipant}
						onClick={() => m.openChannel(channel)}
						onOpenChat={
							desktop() && channel.viewer.canRead && m.canOpenVoiceChat(channel)
								? () => m.openVoiceChatPane(channel)
								: undefined
						}
						onOpenSettings={
							desktop() && m.can("channel.update")
								? () => m.editChannel(channel)
								: undefined
						}
					/>
				);
			};

			const textRow = (channel: ChannelView) => {
				const slug = channelSlug(channel);

				const unread = () => {
					return m.space()?.unread(slug);
				};

				const summary = () => {
					return m.data.controls().showMessagePreviews
						? m.data.lastMessage(channel.space)
						: undefined;
				};

				const blockedSummary = () => {
					const current = summary();

					return !!current && m.data.preferences.isBlocked(current.author);
				};

				return (
					<ChannelRow
						name={channel.name}
						platform={platform()}
						density={density()}
						private={channel.private}
						active={m.activeChannel() === slug}
						unread={unread()?.hasUnread}
						mentions={unread()?.mentions || undefined}
						muted={m.data.isMuted(channel.space)}
						preview={(() => {
							const current = summary();

							if (blockedSummary()) {
								return { author: "", text: "", blocked: true };
							}

							return current
								? {
										author: m.authorName(current),
										text: current.text,
										parts: summaryParts(
											current,
											(feature) =>
												m.data.emoji.mention(m.community()?.did, feature),
											blueskyUrlRewriter(m.data.preferences),
										),
									}
								: undefined;
						})()}
						attachment={blockedSummary() ? undefined : summary()?.attachment}
						onClick={() => m.openChannel(channel)}
						onOpenSettings={
							desktop() && m.can("channel.update")
								? () => m.editChannel(channel)
								: undefined
						}
					/>
				);
			};

			const desktopChannel = (channel: ChannelView): JSX.Element => {
				return isVoiceChannel(channel) ? (
					<VoiceChannelContextMenu
						name={channel.name}
						onMarkAsRead={() => m.markChannelRead(channel)}
						muted={m.data.isMuted(channel.space)}
						onMutedChange={(muted) => m.data.setMuted(channel.space, muted)}
						connected={m.joinedVoice(channel)}
						onConnectedChange={
							canJoinVoice(channel) || m.joinedVoice(channel)
								? (connected) => {
										if (connected) m.joinVoice(channel);
										else voice.leave();
									}
								: undefined
						}
						onOpenChat={
							m.canOpenVoiceChat(channel)
								? () => m.openVoiceChatPane(channel)
								: undefined
						}
						onCopyLink={() => m.copyChannelLink(channel)}
						onDuplicate={
							m.can("channel.create")
								? () => m.duplicateChannel(channel)
								: undefined
						}
						onEdit={
							m.can("channel.update") ? () => m.editChannel(channel) : undefined
						}
						onDelete={
							m.can("channel.delete")
								? () => m.deleteChannel(channel)
								: undefined
						}
						{...developer(channel.space)}
					>
						{voiceRow(channel)}
					</VoiceChannelContextMenu>
				) : (
					<ChannelContextMenu
						name={channel.name}
						onMarkAsRead={() => m.markChannelRead(channel)}
						muted={m.data.isMuted(channel.space)}
						onMutedChange={(muted) => m.data.setMuted(channel.space, muted)}
						onStartThread={
							m.can("thread.create") ? () => m.startThread(channel) : undefined
						}
						onShowThreads={() => m.showThreads(channel)}
						onCopyLink={() => m.copyChannelLink(channel)}
						onDuplicate={
							m.can("channel.create")
								? () => m.duplicateChannel(channel)
								: undefined
						}
						onEdit={
							m.can("channel.update") ? () => m.editChannel(channel) : undefined
						}
						onDelete={
							m.can("channel.delete")
								? () => m.deleteChannel(channel)
								: undefined
						}
						{...developer(channel.space)}
					>
						{textRow(channel)}
					</ChannelContextMenu>
				);
			};

			const threadRows = (channel: ChannelView) => {
				const current = m.community();

				if (!current) return undefined;

				const menu = createThreadMenu({
					space: spaceKey(current),
					channel: channelSlug(channel),
					channelType: channel.type,
				});

				const states = () => {
					return m.sidebarThreads(channel);
				};

				const refs = createMemo(
					() => states().map((state) => state.thread.space),
					undefined,
					{
						equals: (a, b) =>
							a.length === b.length && a.every((ref, at) => ref === b[at]),
					},
				);

				const stateOf = (ref: SpaceRef) => {
					return states().find((state) => state.thread.space === ref);
				};

				return (
					<Show when={refs().length > 0}>
						<ChannelThreads>
							<For each={refs()}>
								{(ref) => (
									<Show when={stateOf(ref)}>
										{(state) => {
											const row = () => {
												return (
													<ChannelThreadRow
														threadId={ref}
														name={state().thread.name}
														platform={platform()}
														private={state().thread.private}
														active={m.isActiveThread(channel, ref)}
														unread={state().unread}
														mentions={state().mentions || undefined}
														muted={m.data.isMuted(ref)}
														onClick={(event) =>
															m.openThread(
																channel,
																state().thread,
																desktop() && !event.shiftKey
																	? "full"
																	: undefined,
															)
														}
														onLongPress={
															desktop()
																? undefined
																: () => menu.open(state().thread)
														}
													/>
												);
											};

											return (
												<Show when={desktop()} fallback={row()}>
													<menu.ContextMenu thread={state().thread}>
														{row()}
													</menu.ContextMenu>
												</Show>
											);
										}}
									</Show>
								)}
							</For>
						</ChannelThreads>
						<menu.Overlay />
					</Show>
				);
			};

			const withThreads = (
				channel: ChannelView,
				row: JSX.Element,
				state: ChannelListItemState,
			) => {
				return (
					<div data-channel-entry="" class="flex min-w-0 flex-col gap-0.5">
						{row}
						<Show when={!state.reorderMode()}>{threadRows(channel)}</Show>
					</div>
				);
			};

			const renderChannel = (
				channel: ChannelView,
				state: ChannelListItemState,
			): JSX.Element => {
				if (isVoiceChannel(channel)) {
					return desktop() ? desktopChannel(channel) : voiceRow(channel);
				}

				return withThreads(
					channel,
					desktop() ? desktopChannel(channel) : textRow(channel),
					state,
				);
			};

			const categoryOf = (rkey: string) => {
				return m
					.space()
					?.categories.value()
					?.find((entry) => entry.rkey === rkey);
			};

			const categoryUri = (rkey: string) => {
				return `at://${m.community()?.did}/social.colibri.beta.category/${rkey}`;
			};

			const categoryMenu = (rkey: string, header: JSX.Element) => {
				const category = () => {
					return categoryOf(rkey);
				};

				return (
					<CategoryContextMenu
						name={category()?.name ?? ""}
						disabled={!category()}
						onMarkAsRead={() => {
							const current = category();

							if (current) m.markCategoryRead(current);
						}}
						muted={
							(category()?.channels.length ?? 0) > 0 &&
							(category()?.channels ?? []).every((channel) =>
								m.data.isMuted(channel.space),
							)
						}
						onMutedChange={(muted) => {
							for (const channel of category()?.channels ?? []) {
								m.data.setMuted(channel.space, muted);
							}
						}}
						onCreateChannel={
							m.can("channel.create")
								? () => m.createChannelIn(rkey)
								: undefined
						}
						onEdit={
							m.can("category.update") ? () => m.editCategory(rkey) : undefined
						}
						onDelete={
							m.can("category.delete")
								? () => m.deleteCategory(rkey)
								: undefined
						}
						{...developer(categoryUri(rkey))}
					>
						{header}
					</CategoryContextMenu>
				);
			};

			const listError = () => {
				return m.space()?.channels.error() ?? m.space()?.categories.error();
			};

			const retryList = () => {
				const current = m.space();

				if (!current) return;
				if (current.channels.error()) current.channels.retry();
				if (current.categories.error()) current.categories.retry();
			};

			return (
				<>
					<Show when={listError()} keyed>
						{(error) => (
							<LoadErrorState
								variant="inline"
								error={error}
								onRetry={retryList}
							/>
						)}
					</Show>
					<ChannelList
						categories={m.categories()}
						uncategorized={m.uncategorized()}
						getId={(channel) => channel.space}
						density={density()}
						reorderMode={m.reorderMode()}
						onReorderModeChange={m.setReorderMode}
						canReorder={m.reorderMode()}
						canReorderCategories={m.can("category.update")}
						onReorder={m.saveReorder}
						onChannelLongPress={handlerWhen(
							!desktop(),
							(channel: ChannelView) => m.holdChannel(channel),
						)}
						onCategoryLongPress={handlerWhen(!desktop(), (rkey: string) =>
							m.holdCategory(rkey),
						)}
						acceptsParticipants={m.acceptsParticipants}
						onMoveParticipant={m.moveParticipant}
						onParticipantLongPress={(id) => m.openParticipantMenu(id)}
						onCreateChannel={
							desktop() && m.can("channel.create")
								? (rkey) => m.createChannelIn(rkey)
								: undefined
						}
						onOpenCategorySettings={
							desktop() && m.can("category.update")
								? (rkey) => m.editCategory(rkey)
								: undefined
						}
						wrapCategoryHeader={desktop() ? categoryMenu : undefined}
						onCollapsedChange={m.setCategoryCollapsed}
						haptics={m.haptics}
						channelName={(channel) => channel.name}
						renderChannel={renderChannel}
					/>
					<Show when={!desktop() && m.held()}>
						{(channel) => (
							<ChannelDrawer
								open={m.drawerOpen()}
								onOpenChange={m.setDrawerOpen}
								name={channel().name}
								icon={
									isVoiceChannel(channel()) ? <VolumeSmallIcon /> : undefined
								}
								onJoinVoice={
									isVoiceChannel(channel()) && canJoinVoice(channel())
										? () => m.joinVoice(channel())
										: undefined
								}
								onOpenCall={
									isVoiceChannel(channel()) && m.joinedVoice(channel())
										? () => voice.expand()
										: undefined
								}
								onOpenChat={
									isVoiceChannel(channel()) && m.canOpenVoiceChat(channel())
										? () => m.openVoiceChat(channel())
										: undefined
								}
								onMarkAsRead={() => m.markChannelRead(channel())}
								muted={m.data.isMuted(channel().space)}
								onMutedChange={(muted) =>
									m.data.setMuted(channel().space, muted)
								}
								onStartThread={
									!isVoiceChannel(channel()) && m.can("thread.create")
										? () => m.startThread(channel())
										: undefined
								}
								onShowThreads={
									isVoiceChannel(channel())
										? undefined
										: () => m.showThreads(channel())
								}
								onCopyLink={() => m.copyChannelLink(channel())}
								onDuplicate={
									m.can("channel.create")
										? () => m.duplicateChannel(channel())
										: undefined
								}
								onEdit={
									m.can("channel.update")
										? () => m.editChannel(channel())
										: undefined
								}
								onDelete={
									m.can("channel.delete")
										? () => m.deleteChannel(channel())
										: undefined
								}
								developerMode={m.data.controls().developerMode}
								developer={{
									copyLabel: "Copy AT-URI",
									copyValue: channel().space,
									explorerHref: recordExplorerHref(channel().space),
								}}
							/>
						)}
					</Show>
					<Show when={!desktop() && m.heldCategory()}>
						{(category) => (
							<CategoryDrawer
								open={m.categoryDrawerOpen()}
								onOpenChange={m.setCategoryDrawerOpen}
								name={category().name}
								onMarkAsRead={() => m.markCategoryRead(category())}
								muted={
									category().channels.length > 0 &&
									category().channels.every((channel) =>
										m.data.isMuted(channel.space),
									)
								}
								onMutedChange={(muted) => {
									for (const channel of category().channels) {
										m.data.setMuted(channel.space, muted);
									}
								}}
								onCreateChannel={
									m.can("channel.create")
										? () => m.createChannelIn(category().rkey)
										: undefined
								}
								onEdit={
									m.can("category.update")
										? () => m.editCategory(category().rkey)
										: undefined
								}
								onDelete={
									m.can("category.delete")
										? () => m.deleteCategory(category().rkey)
										: undefined
								}
								developerMode={m.data.controls().developerMode}
								developer={{
									copyLabel: "Copy AT-URI",
									copyValue: `at://${m.community()?.did}/social.colibri.beta.category/${category().rkey}`,
									explorerHref: recordExplorerHref(
										`at://${m.community()?.did}/social.colibri.beta.category/${category().rkey}`,
									),
								}}
							/>
						)}
					</Show>
					<m.deleteDialogs.Dialogs />
				</>
			);
		}),
	},
});
