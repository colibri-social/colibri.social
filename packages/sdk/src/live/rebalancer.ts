import type { NodeDirectory } from "../nodes.js";
import type { SocketConnection } from "./types.js";

export const REBALANCE_MIN_MS = 10 * 60_000;
export const REBALANCE_MAX_MS = 15 * 60_000;

export type RebalancerOptions = {
	nodes: Pick<NodeDirectory, "refresh">;
	connection: Pick<SocketConnection, "rebalance">;
	random?: () => number;
};

export const startRebalancer = (options: RebalancerOptions): (() => void) => {
	const random = options.random ?? Math.random;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let stopped = false;

	const schedule = () => {
		const spread = REBALANCE_MAX_MS - REBALANCE_MIN_MS;

		timer = setTimeout(
			() => void check(),
			REBALANCE_MIN_MS + random() * spread,
		);
	};

	const check = async () => {
		await options.nodes.refresh();

		if (stopped) return;

		options.connection.rebalance();
		schedule();
	};

	schedule();

	return () => {
		stopped = true;
		clearTimeout(timer);
	};
};
