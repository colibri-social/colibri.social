import type { HostMoveStep } from "@colibri-social/ui";
import type { HostingView } from "../../../data/hosting";

export const moveStepOf = (
	hosted: HostingView | undefined,
	local: HostMoveStep,
	now: number,
): HostMoveStep => {
	if (hosted?.kind === "own" && !hosted.needsSignIn) return "done";
	if (hosted?.needsSignIn && local !== "done") return 4;

	if (
		hosted?.handOverExpiresAt &&
		Date.parse(hosted.handOverExpiresAt) > now &&
		(local === 1 || local === 2)
	) {
		return 3;
	}

	return local;
};
