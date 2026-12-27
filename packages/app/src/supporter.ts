export { resolveDidToHandle } from "./auth/identity";
export {
	openSharedSession,
	type SharedSession,
	signInFromBadgeDocs,
} from "./auth/shared-session";
export { createNetworkLabeler } from "./data/badges/labeler";
export {
	definitionFor,
	indexDefinitions,
	resolveActiveLabels,
	sortBadges,
} from "./data/badges/parse";
export {
	createSupporterLinkTransport,
	fetchSupporterAccount,
	formatVerifiedAt,
	type LinkOutcome,
	linkErrorMessage,
	linkSuccessMessage,
	readLinkOutcome,
	type SupporterAccount,
} from "./data/supporter-link";
