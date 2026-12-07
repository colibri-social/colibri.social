import type { Did } from "@colibri-social/sdk";
import { toast } from "@colibri-social/ui";
import type { DataStore } from "../../data/store";

export const removeLegacyFromSidebar = async (
	data: Pick<DataStore, "legacy">,
	did: Did,
) => {
	const saved = await data.legacy.dismiss(did);

	if (!saved) {
		toast.error("Colibri couldn't remove it", {
			description: "Give it another try in a moment.",
		});
	}

	return saved;
};
