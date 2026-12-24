import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { Did, ProfileView } from "@colibri-social/sdk";
import { onCleanup, untrack } from "solid-js";
import { stripRole, upsertRole, viewerFrom, withoutRole } from "../role-store";
import type { Communities } from "./communities";
import type { StoreCore } from "./core";
import { sameRoleSet } from "./helpers";
import type { Invalidation } from "./types";

const INVALIDATION_DELAY_MS = 50;

const log = createLogger("store");

type InvalidationDeps = {
	communities: Communities["communities"];
	loadSummaries: (community: Did) => Promise<void>;
	loadUnread: (community: Did) => Promise<void>;
	applyViewer: (next: ProfileView) => void;
};

export const createInvalidation = (core: StoreCore, deps: InvalidationDeps) => {
	const { source, roleLoads, memberLoads, viewer } = core;
	const { communities } = deps;

	const syncViewer = (community: Did, viewerRoles?: readonly string[]) => {
		const list = roleLoads.get(community)?.value();

		if (!list) return;

		communities.update((views) =>
			views.map((view) =>
				view.did === community ? viewerFrom(view, list, viewerRoles) : view,
			),
		);
	};

	const viewerRolesIn = (community: Did) => {
		return untrack(() => communities.value())?.find(
			(view) => view.did === community,
		)?.viewer.roles;
	};

	const refetchCommunity = (community: Did) => {
		return source.getCommunity(community).then(
			(view) =>
				communities.update((list) =>
					list.map((entry) => (entry.did === community ? view : entry)),
				),
			(thrown: unknown) =>
				log.warn("community refetch failed", {
					code: classifyThrown(thrown, { method: "community.get" }).code,
				}),
		);
	};

	const invalidated = new Map<Did, Invalidation>();
	let invalidationTimer: ReturnType<typeof setTimeout> | undefined;

	const flushInvalidations = () => {
		invalidationTimer = undefined;

		const pending = [...invalidated];

		invalidated.clear();

		for (const [community, scope] of pending) {
			if (scope.community) void refetchCommunity(community);

			if (scope.roles) {
				void roleLoads
					.get(community)
					?.refresh()
					.then(() => syncViewer(community));
			}

			if (!scope.layout) continue;

			void core.categoryLoads.get(community)?.refresh();
			void core.channelLoads.get(community)?.refresh();

			if (!core.spaces.has(community)) continue;

			void deps.loadSummaries(community);
			void deps.loadUnread(community);
		}
	};

	const invalidate = (community: Did, scope: keyof Invalidation) => {
		const entry = invalidated.get(community) ?? {
			layout: false,
			roles: false,
			community: false,
		};

		entry[scope] = true;
		invalidated.set(community, entry);

		invalidationTimer ??= setTimeout(flushInvalidations, INVALIDATION_DELAY_MS);
	};

	onCleanup(() => clearTimeout(invalidationTimer));

	const applyViewerRoles = (community: Did, roles: readonly string[]) => {
		const changed = !sameRoleSet(viewerRolesIn(community), roles);

		syncViewer(community, roles);

		if (!changed) return;

		const known = roleLoads.get(community)?.value();

		const resolved =
			!!known &&
			roles.every((rkey) => known.some((role) => role.rkey === rkey));

		invalidate(community, "layout");

		if (!resolved) invalidate(community, "community");
	};

	source.subscribe((event) => {
		if (event.$type === "layoutInvalidatedEvent") {
			invalidate(event.community, "layout");

			return;
		}

		if (event.$type === "rolesInvalidatedEvent") {
			invalidate(event.community, "roles");

			return;
		}

		if (event.$type === "communityInvalidatedEvent") {
			invalidate(event.community, "community");

			return;
		}

		if (event.$type === "roleRemovedEvent") {
			const roles = roleLoads.get(event.community);

			if (!roles) return;

			roles.update((list) => withoutRole(list, event.rkey));

			memberLoads
				.get(event.community)
				?.update((list) => stripRole(list, event.rkey));

			syncViewer(event.community);

			return;
		}

		if (event.$type === "roleEvent") {
			const roles = roleLoads.get(event.community);

			if (!roles) return;

			if (event.event === "delete") {
				roles.update((list) => withoutRole(list, event.role.rkey));

				memberLoads
					.get(event.community)
					?.update((list) => stripRole(list, event.role.rkey));
			} else {
				roles.update((list) => upsertRole(list, event.role));
			}

			syncViewer(event.community);

			return;
		}

		if (event.$type === "memberRolesEvent") {
			memberLoads
				.get(event.community)
				?.update((list) =>
					list.map((member) =>
						member.actor.did === event.subject
							? { ...member, roles: event.roles }
							: member,
					),
				);

			if (event.subject === viewer.did) {
				applyViewerRoles(event.community, event.roles);
			}

			return;
		}

		if (event.$type === "memberUpdateEvent") {
			const subject = event.member.actor.did;

			memberLoads
				.get(event.community)
				?.update((list) =>
					list.some((member) => member.actor.did === subject)
						? list.map((member) =>
								member.actor.did === subject ? event.member : member,
							)
						: [...list, event.member],
				);

			if (subject === viewer.did) {
				applyViewerRoles(event.community, event.member.roles);
				deps.applyViewer(event.member.actor);
			}
		}
	});

	return { syncViewer, refetchCommunity, invalidate };
};
