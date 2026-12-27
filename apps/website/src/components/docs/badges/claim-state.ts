import {
	type BadgeDefinition,
	BOT_BADGE_DEFINITION,
	FALLBACK_BADGE_DEFINITIONS,
	OPEN_COLLECTIVE_BADGES,
} from "@colibri-social/app/badges";
import {
	definitionFor,
	indexDefinitions,
	type LinkOutcome,
	linkErrorMessage,
	linkSuccessMessage,
	readLinkOutcome,
	resolveActiveLabels,
	type SupporterAccount,
	sortBadges,
} from "@colibri-social/app/supporter";

export const CLAIM_SECTION_ID = "claim-your-badge";

type Labels = Parameters<typeof resolveActiveLabels>[0];

export type Notice = { tone: "success" | "error"; text: string };

export type ClaimState =
	| { step: "loading" }
	| { step: "signedOut" }
	| { step: "unreachable" }
	| { step: "unlinked"; name: string }
	| {
			step: "linked";
			name: string;
			account: SupporterAccount;
			badge?: BadgeDefinition;
	  };

export const supporterBadge = (
	labels: Labels,
	definitions: readonly BadgeDefinition[],
	now = Date.now(),
): BadgeDefinition | undefined => {
	const index = indexDefinitions(
		definitions.length > 0 ? definitions : FALLBACK_BADGE_DEFINITIONS,
		FALLBACK_BADGE_DEFINITIONS,
		BOT_BADGE_DEFINITION,
	);

	const earned = resolveActiveLabels(labels, now)
		.map((label) => label.val)
		.filter((val) => OPEN_COLLECTIVE_BADGES.has(val));

	const highest = sortBadges(index, earned, {})[0];

	return highest ? definitionFor(index, highest) : undefined;
};

export const claimStateFor = (input: {
	did: string;
	handle?: string;
	account: SupporterAccount | null;
	badge?: BadgeDefinition;
}): ClaimState => {
	const name = input.handle ? `@${input.handle}` : input.did;

	if (!input.account) return { step: "unlinked", name };

	return {
		step: "linked",
		name,
		account: input.account,
		badge: input.badge,
	};
};

const noticeFor = (outcome: LinkOutcome): Notice => {
	return outcome.status === "linked"
		? { tone: "success", text: linkSuccessMessage(outcome) }
		: { tone: "error", text: linkErrorMessage(outcome.reason) };
};

export const takeNotice = (
	location: Pick<Location, "hash" | "pathname" | "search">,
	history: Pick<History, "state" | "replaceState">,
): Notice | undefined => {
	const outcome = readLinkOutcome(new URLSearchParams(location.hash.slice(1)));

	if (!outcome) return undefined;

	history.replaceState(
		history.state,
		"",
		`${location.pathname}${location.search}#${CLAIM_SECTION_ID}`,
	);

	return noticeFor(outcome);
};
