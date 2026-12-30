export type LegalDocument = {
	id: "privacy" | "tos";
	name: string;
	path: "/policy" | "/tos";
	summary: string[];
};

export const UPCOMING_EFFECTIVE_DATE = "January 30, 2027";

export const PRIVACY_POLICY: LegalDocument = {
	id: "privacy",
	name: "Privacy Policy",
	path: "/policy",
	summary: [
		"You will be able to create an account through Colibri. Protobase, a service of Social Dept LLC in the United States, hosts these accounts for us.",
		"The new Section 3.19 lists what is stored for these accounts. Section 8 says for how long.",
		"Protobase can check media in these accounts, including media shared in private Spaces, for child sexual abuse material. It doesn't scan the text of private messages.",
		"If you use an account from another provider, it stays with that provider.",
	],
};

export const TERMS_OF_SERVICE: LegalDocument = {
	id: "tos",
	name: "Terms of Service",
	path: "/tos",
	summary: [
		"You will be able to create an account through Colibri, hosted by Protobase. The Terms apply to these accounts, including what you store in them with other apps.",
		"Illegal content can be removed from these accounts, and the accounts can be suspended or removed.",
		"If we stop hosting these accounts, we announce it at least 30 days in advance where circumstances allow, so that you can move yours to another provider.",
		"If you use an account from another provider, that provider's terms still apply to it.",
	],
};
