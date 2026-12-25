import type { Did, ThreadView } from "@colibri-social/sdk";
import {
	ChannelInfoBar,
	ChannelInfoSummary,
	groupMembers,
	type Member,
	type MemberGroup,
	MemberList,
	MemberRowSkeleton,
	ThreadIcon,
} from "@colibri-social/ui";
import { VolumeSmallIcon } from "@solar-icons/solid/bold/volume-small";
import {
	createComputed,
	createEffect,
	createMemo,
	For,
	type JSX,
	on,
	Show,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { useBadges } from "../../data/badges";
import { canReadChannel } from "../../data/channel-permissions";
import { isVoiceChannel, skeyOf, threadRef } from "../../data/ids";
import { useData } from "../../data/store";
import { defineContract, slot } from "../../screen/define";
import { LoadErrorState } from "../../shell/load-error";
import { useStack } from "../../shell/stack";
import { canInSpace } from "../admin/space-admin";
import { ConversationUnavailable } from "../channel/conversation";
import { type ProfileAnchor, useProfileSheet } from "../profile/profile-sheet";
import { createThreadMenu } from "../threads/thread-menu";
import { hoistedRoles, toListMember } from "./member-adapter";
import { useMemberMenu } from "./member-menu";

const voiceIcon = (channel: { type: string } | undefined) => {
	return channel && isVoiceChannel(channel) ? <VolumeSmallIcon /> : undefined;
};

const managesThread = (view: ThreadView) => {
	return (
		view.viewer.canManage ||
		view.viewer.canEdit ||
		view.viewer.canClose ||
		view.viewer.canLock ||
		view.viewer.canDelete
	);
};

export type MembersArgs = { space: string; channel: string; thread?: string };

export const members = defineContract({
	id: "members",
	model: (args: MembersArgs) => {
		const data = useData();
		const stack = useStack();
		const profileSheet = useProfileSheet();
		const memberMenu = useMemberMenu();
		const badges = useBadges();

		const community = () => {
			return data.spaceByKey(args.space);
		};

		const space = createMemo(() => {
			const current = community();

			return current ? data.space(current) : undefined;
		});

		const channel = createMemo(() => space()?.channelBySlug(args.channel));

		const thread = createMemo(() => {
			const key = args.thread;
			const ref = channel()?.space;

			if (!key || !ref) return undefined;

			return data
				.channel(ref)
				.threads.value()
				?.find((entry) => skeyOf(entry.space) === key);
		});

		const roster = createMemo(() => {
			const current = thread();

			return current ? data.threadMembersOf(current.space) : undefined;
		});

		createEffect(
			on(roster, (current) => {
				void current?.refresh();
			}),
		);

		const unavailable = createMemo<"space" | "channel" | "thread" | undefined>(
			() => {
				if (data.communities.loading()) return undefined;

				const current = space();

				if (!current) return "space";

				if (current.channels.loading() || current.channels.error()) {
					return undefined;
				}

				const view = channel();

				if (!view) return "channel";
				if (!args.thread) return undefined;

				const threads = data.channel(view.space).threads;

				if (threads.loading() || !threads.value()) return undefined;

				return !thread() &&
					data.threads.isGone(threadRef(current.community.did, args.thread))
					? "thread"
					: undefined;
			},
		);

		const muteTarget = () => {
			return (args.thread ? thread() : channel())?.space;
		};

		const muted = () => {
			const ref = muteTarget();

			return ref ? data.isMuted(ref) : false;
		};

		const setMuted = (next: boolean) => {
			const ref = muteTarget();

			if (ref) data.setMuted(ref, next);
		};

		const threadMenu = createThreadMenu({
			space: args.space,
			channel: args.channel,
			channelType: channel()?.type,
			onDeleted: (deleted) => {
				const layers = stack.mounted();

				const index = layers.findIndex(
					(layer) =>
						layer.kind === "thread" && layer.thread === skeyOf(deleted.space),
				);

				if (index >= 0) stack.popTo(index);
				else stack.pop();
			},
		});

		const ownerRole = () => {
			return space()
				?.roles.value()
				?.find((role) => role.protected)?.rkey;
		};

		const groups = createMemo(() => {
			const current = space();
			const list = current?.members.value();
			const view = channel();

			if (!current || !list || !view) return undefined;

			const roles = current.roles.value() ?? [];

			const category = view.category
				? current.categories
						.value()
						?.find((entry) => entry.rkey === view.category)
				: undefined;

			const threadMembers = args.thread ? roster()?.value() : undefined;

			if (args.thread && !threadMembers) return undefined;

			const included = threadMembers
				? new Set<string>(threadMembers)
				: undefined;

			const readers = list.filter((member) => {
				return included
					? included.has(member.actor.did)
					: canReadChannel(view, category, roles, {
							did: member.actor.did,
							roles: member.roles ?? [],
						});
			});

			const mapped = readers.map((member) =>
				toListMember(member, {
					roles: current.roles.value() ?? [],
					presence: data.presenceOf(member.actor.did),
					ownerRole: community()?.hideOwnerBadge ? undefined : ownerRole(),
					emoji: data.emoji,
				}),
			);

			return groupMembers(mapped, hoistedRoles(current.roles.value() ?? []));
		});

		const [listed, setListed] = createStore<{ groups?: MemberGroup[] }>({});

		createComputed(() => {
			const next = groups();

			setListed("groups", next ? reconcile(next, { key: "id" }) : undefined);
		});

		const loadError = () => {
			const current = space();

			const membersError = current?.members.value()
				? undefined
				: current?.members.error();

			const list = roster();

			return membersError ?? (list?.value() ? undefined : list?.error());
		};

		const retryMembers = () => {
			space()?.members.retry();
			roster()?.retry();
		};

		return {
			unavailable,
			loadError,
			retryMembers,
			args,
			stack,
			channel,
			thread,
			threadMenu,
			groups: () => listed.groups,
			muted,
			setMuted,
			openSettings: () => {
				if (args.thread) {
					const view = thread();

					if (!view || !managesThread(view)) return undefined;

					return () => threadMenu.open(view);
				}

				if (!canInSpace(community(), "channel.update")) return undefined;

				return () =>
					stack.push({
						kind: "admin",
						space: args.space,
						page: "channel",
						id: args.channel,
					});
			},
			openProfile: (did: string, anchor?: ProfileAnchor) =>
				profileSheet.open(did, args.space, anchor),
			openMemberMenu: (did: string) => memberMenu.open(did, args.space),
			activeProfile: () => {
				const shown = profileSheet.shown();

				return shown?.anchor.closest("[data-member-list]")
					? shown.did
					: undefined;
			},
			memberContextMenu: (did: string, row: JSX.Element) =>
				memberMenu.contextMenu(did, args.space, row),
			badgeOf: (member: Member) => {
				const actor = space()?.memberByDid(member.id as Did)?.actor;

				return actor ? badges.primary(actor, { withoutBot: true }) : undefined;
			},
		};
	},
	slots: {
		Bar: slot((m) => (
			<Show
				when={m.args.thread}
				fallback={
					<ChannelInfoBar
						safeTop
						onBack={() => m.stack.pop()}
						backLabel={`Back to #${m.channel()?.name ?? m.args.channel}`}
						muted={m.muted()}
						onMutedChange={m.setMuted}
						onOpenSettings={m.openSettings()}
					/>
				}
			>
				<ChannelInfoBar
					safeTop
					onBack={() => m.stack.pop()}
					backLabel={`Back to ${m.thread()?.name ?? "thread"}`}
					muted={m.muted()}
					onMutedChange={m.thread() ? m.setMuted : undefined}
					muteSubject="thread"
					onOpenSettings={m.openSettings()}
					settingsLabel="Thread options"
				/>
			</Show>
		)),
		Info: slot((m) => (
			<Show
				when={m.args.thread}
				fallback={
					<ChannelInfoSummary
						name={m.channel()?.name ?? m.args.channel}
						description={m.channel()?.description}
						icon={voiceIcon(m.channel())}
					/>
				}
			>
				<ChannelInfoSummary
					name={m.thread()?.name ?? "Thread"}
					description={`in #${m.channel()?.name ?? m.args.channel}`}
					icon={<ThreadIcon />}
				/>
			</Show>
		)),
		Menu: slot((m) => <m.threadMenu.Overlay />),
		Unavailable: slot((m) => (
			<Show when={m.unavailable()}>
				{(kind) => (
					<ConversationUnavailable
						kind={kind()}
						actionLabel="Back to channels"
						onAction={() => m.stack.popTo(0)}
					/>
				)}
			</Show>
		)),
		List: slot((m, props: { variant?: "mobile" | "desktop" }) => {
			const desktop = () => {
				return props.variant === "desktop";
			};

			const loading = () => {
				return (
					<Show
						when={m.loadError()}
						keyed
						fallback={
							<Show
								when={desktop()}
								fallback={
									<div class="flex flex-col overflow-hidden rounded-surface bg-popover-highlight">
										<For each={Array.from({ length: 8 }, (_, index) => index)}>
											{() => <MemberRowSkeleton variant="mobile" />}
										</For>
									</div>
								}
							>
								<div class="flex flex-col px-2 py-4">
									<For each={Array.from({ length: 12 }, (_, index) => index)}>
										{() => <MemberRowSkeleton variant="desktop" />}
									</For>
								</div>
							</Show>
						}
					>
						{(error) => (
							<LoadErrorState
								variant="inline"
								title="Members didn't load"
								error={error}
								onRetry={m.retryMembers}
							/>
						)}
					</Show>
				);
			};

			return (
				<Show when={m.groups()} fallback={loading()}>
					{(groups) => (
						<Show
							when={desktop()}
							fallback={
								<MemberList
									groups={groups()}
									variant="mobile"
									onOpen={(member) => m.openProfile(member.id)}
									onMemberMenu={(member) => m.openMemberMenu(member.id)}
									badgeOf={m.badgeOf}
								/>
							}
						>
							<MemberList
								groups={groups()}
								variant="desktop"
								onOpen={(member, event) =>
									m.openProfile(member.id, {
										element: event.currentTarget as HTMLElement,
										placement: "left-start",
									})
								}
								wrapMember={(member, row) =>
									m.memberContextMenu(member.id, row)
								}
								badgeOf={m.badgeOf}
								activeMemberId={m.activeProfile()}
							/>
						</Show>
					)}
				</Show>
			);
		}),
	},
});
