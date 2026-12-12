import { createLogger, statusOf } from "@colibri-social/lib";
import type {
	BridgeLink,
	BridgePairingView,
	BridgeRegistrationView,
	BridgeRoomReport,
	CommunityView,
	Did,
	SpaceRef,
} from "@colibri-social/sdk";
import { batch, createRoot, createSignal, untrack } from "solid-js";
import { HostSignInError, waitForHostAuthorization } from "./hosting";
import type { CreateCommunityInput, DataSource } from "./source";

type Updatable<T> = { update: (change: (current: T) => T) => void };

type Refreshable<T> = Updatable<T> & {
	value: () => T | undefined;
	refresh: () => Promise<void>;
};

export type CreateSpaceRequest = CreateCommunityInput & {
	picture?: File;
	banner?: File;
	host?: {
		identifier: string;
		open: (url: string) => void;
		returnTo?: string;
		onSignedIn?: () => void;
		onSetUp?: () => void;
		signal?: AbortSignal;
	};
};

export type CreateSpaceResult = {
	community: CommunityView;
	imagesFailed: boolean;
};

const log = createLogger("space-directory");

export const CREATE_RECOVERY_WAIT_MS = 120_000;

export const IMAGES_NOT_SAVED =
	"Your picture and banner weren't saved. You can set them in Manage Space.";

const replaceCommunity = (
	list: readonly CommunityView[],
	community: CommunityView,
) => {
	return list.map((entry) => (entry.did === community.did ? community : entry));
};

const createLoadable = <T>(fetch: () => Promise<T>) => {
	const [value, setValue] = createSignal<T>();
	const [loading, setLoading] = createSignal(false);
	const [failed, setFailed] = createSignal(false);
	let started = false;

	const refresh = () => {
		started = true;
		setLoading(value() === undefined);
		setFailed(false);

		return fetch().then(
			(result) =>
				batch(() => {
					setValue(() => result);
					setLoading(false);
				}),
			() =>
				batch(() => {
					setFailed(true);
					setLoading(false);
				}),
		);
	};

	const ensure = () => {
		if (!started) void refresh();
	};

	return {
		value: () => {
			ensure();

			return value();
		},
		loading: () => {
			ensure();

			return loading();
		},
		failed,
		refresh,
		update: (change: (current: T) => T) =>
			setValue((current) =>
				current === undefined ? current : change(current),
			),
	};
};

export type BridgeData = {
	registrations: () => BridgeRegistrationView[] | undefined;
	loading: () => boolean;
	failed: () => boolean;
	refresh: () => Promise<void>;
	find: (registration: string) => BridgeRegistrationView | undefined;
	rooms: (registration: string) => Promise<BridgeRoomReport>;
	roomsVersion: (registration: string) => number;
	lookUp: (code: string) => Promise<BridgePairingView>;
	connect: (code: string) => Promise<BridgeRegistrationView>;
	install: (bridge: string) => Promise<BridgeRegistrationView>;
	update: (
		registration: string,
		changes: {
			links?: BridgeLink[];
			channels?: SpaceRef[];
			enabled?: boolean;
			mirrorModeration?: boolean;
		},
	) => Promise<BridgeRegistrationView>;
	disconnect: (registration: string) => Promise<void>;
};

const mayStillFinish = (error: unknown) => {
	const status = statusOf(error);

	return status === undefined || status >= 500;
};

const followProgress = (source: DataSource) => {
	let community: Did | undefined;
	let done = false;
	const waiters = new Set<() => void>();

	const stop = source.subscribe((event) => {
		if (event.$type !== "communityProgressEvent" || !event.community) return;
		if (community && event.community !== community) return;

		community = event.community;
		done = event.step === "done";

		if (done) for (const wake of waiters) wake();
	});

	const finished = (waitMs: number) => {
		return new Promise<Did | undefined>((resolve) => {
			if (done) {
				resolve(community);

				return;
			}

			const timer = setTimeout(() => {
				waiters.delete(wake);
				resolve(undefined);
			}, waitMs);

			const wake = () => {
				clearTimeout(timer);
				waiters.delete(wake);
				resolve(community);
			};

			waiters.add(wake);
		});
	};

	return { finished, stop };
};

export const createSpaceDirectory = (
	source: DataSource,
	communities: Refreshable<CommunityView[]>,
) => {
	return createRoot(() => {
		const discoverable = createLoadable(() => source.listDiscoverable());
		const bridgeData = new Map<Did, BridgeData>();

		const [roomVersions, setRoomVersions] = createSignal<
			Record<string, number>
		>({});

		source.subscribe((event) => {
			if (event.$type !== "bridgeUpdateEvent") return;

			const data = bridgeData.get(event.community);

			if (!data) return;

			if (event.event === "rooms") {
				setRoomVersions((current) => ({
					...current,
					[event.registration]: (current[event.registration] ?? 0) + 1,
				}));
			}

			void data.refresh();
		});

		const remember = (community: CommunityView) => {
			communities.update((list) =>
				list.some((entry) => entry.did === community.did)
					? replaceCommunity(list, community)
					: [...list, community],
			);

			discoverable.update((list) => replaceCommunity(list, community));
		};

		source.subscribe((event) => {
			if (event.$type !== "communityEvent") return;

			if (event.event === "delete") {
				discoverable.update((list) =>
					list.filter((entry) => entry.did !== event.community.did),
				);

				return;
			}

			if (event.event === "create" && event.community.viewer.isMember) {
				remember(event.community);

				return;
			}

			discoverable.update((list) => replaceCommunity(list, event.community));
		});

		const adopt = async (
			input: CreateCommunityInput,
			host: NonNullable<CreateSpaceRequest["host"]>,
		): Promise<CommunityView> => {
			const { authorizeUrl, request } = await source.authorizeCommunityHost({
				intent: "adopt",
				identifier: host.identifier,
				name: input.name,
				description: input.description,
				requiresApprovalToJoin: input.requiresApprovalToJoin,
				returnTo: host.returnTo,
			});

			host.open(authorizeUrl);

			const outcome = await waitForHostAuthorization(source, request, {
				signal: host.signal,
				onSignedIn: host.onSignedIn,
			});

			if (outcome.status === "failed") {
				throw new HostSignInError(outcome.failure, outcome.signedInAs);
			}

			host.onSetUp?.();

			return source.getCommunity(outcome.community);
		};

		const createOnColibri = async (
			input: CreateCommunityInput,
		): Promise<CommunityView> => {
			const progress = followProgress(source);

			try {
				return await source.createCommunity(input);
			} catch (error) {
				if (!mayStillFinish(error)) throw error;

				const community = await progress.finished(CREATE_RECOVERY_WAIT_MS);

				if (!community) throw error;

				log.info("create finished after the request failed");

				return await source.getCommunity(community);
			} finally {
				progress.stop();
			}
		};

		const watchCreated = async (community: CommunityView) => {
			remember(community);
			await communities.refresh();

			const listed = untrack(communities.value)?.some(
				(entry) => entry.did === community.did,
			);

			if (!listed) remember(community);
		};

		const create = async (
			request: CreateSpaceRequest,
		): Promise<CreateSpaceResult> => {
			const { picture, banner, host, ...input } = request;

			let community = host
				? await adopt(input, host)
				: await createOnColibri(input);

			await watchCreated(community);

			let imagesFailed = false;

			for (const [kind, file] of [
				["picture", picture],
				["banner", banner],
			] as const) {
				if (!file) continue;

				try {
					community = await source.putCommunityImage({
						community: community.did,
						kind,
						file,
					});

					remember(community);
				} catch {
					imagesFailed = true;
				}
			}

			return { community, imagesFailed };
		};

		const join = async (community: Did) => {
			const result = await source.joinCommunity({ community });

			if (result.status === "pending") {
				discoverable.update((list) =>
					list.map((entry) =>
						entry.did === community
							? {
									...entry,
									viewer: { ...entry.viewer, applicationPending: true },
								}
							: entry,
					),
				);
			} else {
				const fresh = await source.getCommunity(community);

				remember(fresh);
			}

			return result;
		};

		const bridges = (community: Did): BridgeData => {
			const existing = bridgeData.get(community);

			if (existing) return existing;

			const list = createLoadable(() => source.listBridges(community));

			const replace = (registration: BridgeRegistrationView) => {
				return list.update((entries) =>
					entries.some((entry) => entry.id === registration.id)
						? entries.map((entry) =>
								entry.id === registration.id ? registration : entry,
							)
						: [registration, ...entries],
				);
			};

			const data: BridgeData = {
				registrations: list.value,
				loading: list.loading,
				failed: list.failed,
				refresh: list.refresh,
				find: (registration) =>
					list.value()?.find((entry) => entry.id === registration),
				rooms: (registration) =>
					source.listBridgeRooms({ community, registration }),
				roomsVersion: (registration) => roomVersions()[registration] ?? 0,
				lookUp: (code) => source.getBridgePairing(code),
				connect: async (code) => {
					const registration = await source.redeemBridgePairing({
						community,
						code,
					});

					replace(registration);

					return registration;
				},
				install: async (bridge) => {
					const registration = await source.installBridge({
						community,
						bridge,
					});

					replace(registration);

					return registration;
				},
				update: async (registration, changes) => {
					const next = await source.updateBridge({
						community,
						registration,
						...changes,
					});

					replace(next);

					return next;
				},
				disconnect: async (registration) => {
					await source.revokeBridge({ community, registration });

					list.update((entries) =>
						entries.filter((entry) => entry.id !== registration),
					);
				},
			};

			bridgeData.set(community, data);

			return data;
		};

		return {
			discoverable: {
				value: discoverable.value,
				loading: discoverable.loading,
				failed: discoverable.failed,
				refresh: discoverable.refresh,
			},
			create,
			join,
			bridges,
		};
	});
};
