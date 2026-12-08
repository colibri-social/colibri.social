import { colibri } from "@colibri-social/lib";
import type { Transport } from "../transport.js";
import type {
	BridgePairingView,
	BridgeRegistrationView,
	BridgeRoomReport,
	Did,
} from "../types.js";
import type {
	BridgeTarget,
	InstallBridgeInput,
	RedeemBridgePairingInput,
	UpdateBridgeInput,
} from "./types.js";

/**
 * Bridges that mirror a Space's channels to chats on other platforms.
 * Get it from `spaces.bridges`.
 */
export class Bridges {
	private transport: Transport;

	constructor(transport: Transport) {
		this.transport = transport;
	}

	/**
	 * Lists the bridges installed in a Space. Needs the `community.manage`
	 * permission.
	 */
	list = async (community: Did): Promise<BridgeRegistrationView[]> => {
		const result = await this.transport.query(
			colibri.bridge.listRegistrations.main,
			{ params: { community } },
		);

		return result.registrations;
	};

	/**
	 * Lists the rooms a bridge can see on the other platform. Needs the
	 * `community.manage` permission.
	 */
	rooms = async (input: BridgeTarget): Promise<BridgeRoomReport> => {
		const { rooms, updatedAt } = await this.transport.query(
			colibri.bridge.listRemoteRooms.main,
			{ params: input },
		);

		return updatedAt ? { rooms, updatedAt } : { rooms };
	};

	/**
	 * Looks up a pairing code a bridge handed out.
	 */
	pairing = async (code: string): Promise<BridgePairingView> => {
		const result = await this.transport.query(colibri.bridge.getPairing.main, {
			params: { code },
		});

		return result.pairing;
	};

	/**
	 * Installs a bridge with a pairing code. Needs the `community.manage`
	 * permission.
	 */
	redeemPairing = async (
		input: RedeemBridgePairingInput,
	): Promise<BridgeRegistrationView> => {
		const result = await this.transport.procedure(
			colibri.bridge.redeemPairing.main,
			{ body: input },
		);

		return result.registration;
	};

	/**
	 * Installs a bridge by its DID. Needs the `community.manage` permission.
	 */
	install = async (
		input: InstallBridgeInput,
	): Promise<BridgeRegistrationView> => {
		const result = await this.transport.procedure(colibri.bridge.install.main, {
			body: input,
		});

		return result.registration;
	};

	/**
	 * Changes which channels a bridge mirrors and how. Needs the
	 * `community.manage` permission.
	 */
	update = async (
		input: UpdateBridgeInput,
	): Promise<BridgeRegistrationView> => {
		const result = await this.transport.procedure(colibri.bridge.update.main, {
			body: input,
		});

		return result.registration;
	};

	/**
	 * Removes a bridge from a Space. Needs the `community.manage` permission.
	 */
	revoke = async (input: BridgeTarget): Promise<void> => {
		await this.transport.procedure(colibri.bridge.revoke.main, { body: input });
	};
}
