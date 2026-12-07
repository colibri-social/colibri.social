import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { Did } from "@colibri-social/sdk";
import { toast } from "@colibri-social/ui";
import { createSignal } from "solid-js";
import type { CommunityHosting } from "../../../data/community-hosting";
import { describeError } from "../../../data/error-copy";
import {
	type RateLimitKeyFailure,
	rateLimitKeyFailureOf,
} from "../../../data/hosting";

const log = createLogger("rate-limit-key");

export const createRateLimitKey = (
	hosting: CommunityHosting,
	community: () => Did | undefined,
) => {
	const [editing, setEditing] = createSignal(false);
	const [busy, setBusy] = createSignal(false);
	const [failure, setFailure] = createSignal<RateLimitKeyFailure>();

	const edit = () => {
		setFailure(undefined);
		setEditing(true);
	};

	const cancel = () => {
		setFailure(undefined);
		setEditing(false);
	};

	const save = async (key: string) => {
		const did = community();

		if (!did || busy()) return;

		setBusy(true);
		setFailure(undefined);

		try {
			await hosting.setRateLimitKey({ community: did, key });
			setEditing(false);
		} catch (error) {
			const reason = rateLimitKeyFailureOf(error);

			if (reason === "failed") {
				log.warn("saving the rate limit key failed", {
					code: classifyThrown(error).code,
				});
			}

			setFailure(reason);
		} finally {
			setBusy(false);
		}
	};

	const remove = async () => {
		const did = community();

		if (!did || busy()) return;

		setBusy(true);

		try {
			await hosting.removeRateLimitKey(did);
		} catch (error) {
			log.warn("removing the rate limit key failed", {
				code: classifyThrown(error).code,
			});

			const copy = describeError(error);

			toast.error(copy.title, { description: copy.description });
		} finally {
			setBusy(false);
		}
	};

	return { editing, busy, failure, edit, cancel, save, remove };
};
