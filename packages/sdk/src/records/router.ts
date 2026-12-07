import type { Transport } from "../transport.js";
import { type HostMode, isHostMismatch, isRepoNotHosted } from "./host-mode.js";

export type RouteTarget = { repo?: string; space?: string };

export class SpaceRouter {
	private transport: Transport;
	private host: HostMode | null;
	private onSpaceWrite: ((space: string) => void) | undefined;

	constructor(
		transport: Transport,
		host: HostMode | null,
		onSpaceWrite?: (space: string) => void,
	) {
		this.transport = transport;
		this.host = host;
		this.onSpaceWrite = onSpaceWrite;
	}

	repoOf = (target: { repo?: string }): string => {
		return target.repo ?? this.transport.did;
	};

	hinted = async <T>(space: string, write: () => Promise<T>): Promise<T> => {
		const result = await write();

		this.onSpaceWrite?.(space);

		return result;
	};

	routed = async <T>(
		target: RouteTarget,
		pds: () => Promise<T>,
		appView: () => Promise<T>,
	): Promise<T> => {
		const run = async () => {
			return (await this.hosted(target)) ? appView() : pds();
		};

		try {
			return await run();
		} catch (error) {
			const host = this.host;

			if (!host || !this.ownRepo(target) || !isHostMismatch(error)) {
				throw error;
			}

			if (
				target.space &&
				isRepoNotHosted(error) &&
				host.mode() === "migrating"
			) {
				host.markMoved(target.space);
			} else {
				await host.refresh();
			}

			return run();
		}
	};

	private ownRepo = (target: { repo?: string }): boolean => {
		return this.repoOf(target) === this.transport.did;
	};

	private hosted = async (target: RouteTarget): Promise<boolean> => {
		if (!this.host || !this.ownRepo(target)) return false;

		return (await this.host.route(target.space)) === "appview";
	};
}
