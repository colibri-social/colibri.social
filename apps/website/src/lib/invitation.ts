import { DEFAULT_APPVIEW_URL, didWebForHost } from "@colibri-social/lib";
import { documentUrl, resolveHandle } from "@/lib/handle";

const REQUEST_TIMEOUT_MS = 3000;
const HOST_COLLECTION = "social.colibri.beta.community.host";
const OWN_APPVIEW = didWebForHost(new URL(DEFAULT_APPVIEW_URL).host);

export type InvitationPreview = {
	name: string;
	description?: string;
	picture?: string;
	banner?: string;
	memberCount?: number;
	active: boolean;
	requestToJoin: boolean;
	inviterHandle?: string;
};

type GetInvitationResponse = {
	invitation: {
		active: boolean;
		expiresAt?: string;
		createdBy: string;
		skipApproval?: boolean;
	};
	community: {
		name: string;
		description?: string;
		picture?: string;
		banner?: string;
		memberCount?: number;
		requiresApprovalToJoin?: boolean;
	};
};

type DidDocument = {
	service?: { id?: string; serviceEndpoint?: unknown }[];
};

type HostRecord = { value?: { managingApp?: unknown } };

export type InviteTarget = { code: string; community?: string };

export const parseInvite = (path: string | undefined): InviteTarget | null => {
	const parts = (path ?? "").split("/").filter(Boolean);

	if (parts.length === 1 && parts[0]) return { code: parts[0] };

	const [community, code] = parts;

	if (parts.length !== 2 || !community?.startsWith("did:") || !code) {
		return null;
	}

	return { code, community };
};

export const invitePath = ({ code, community }: InviteTarget): string => {
	return community
		? `${encodeURIComponent(community)}/${encodeURIComponent(code)}`
		: encodeURIComponent(code);
};

const fetchJson = async <T>(url: string | URL): Promise<T | null> => {
	try {
		const res = await fetch(url, {
			headers: { accept: "application/json" },
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});

		return res.ok ? ((await res.json()) as T) : null;
	} catch {
		return null;
	}
};

const pdsOf = async (did: string): Promise<string | null> => {
	const url = documentUrl(did);
	const doc = url ? await fetchJson<DidDocument>(url) : null;

	const endpoint = doc?.service?.find((service) => {
		return service.id?.endsWith("#atproto_pds");
	})?.serviceEndpoint;

	return typeof endpoint === "string" ? endpoint : null;
};

const managingAppOf = async (community: string): Promise<string | null> => {
	const pds = await pdsOf(community);

	if (!pds) return null;

	const url = new URL("/xrpc/com.atproto.repo.getRecord", pds);

	url.searchParams.set("repo", community);
	url.searchParams.set("collection", HOST_COLLECTION);
	url.searchParams.set("rkey", "self");

	const record = await fetchJson<HostRecord>(url);
	const managingApp = record?.value?.managingApp;

	return typeof managingApp === "string" ? managingApp : null;
};

export const nativeInvitePath = async (
	target: InviteTarget,
): Promise<string> => {
	if (!target.community) return invitePath(target);

	const managingApp = await managingAppOf(target.community);

	return managingApp && managingApp !== OWN_APPVIEW
		? invitePath(target)
		: encodeURIComponent(target.code);
};

export const getInvitationPreview = async ({
	code,
	community,
}: InviteTarget): Promise<InvitationPreview | null> => {
	const url = new URL(
		"/xrpc/social.colibri.beta.community.getInvitation",
		DEFAULT_APPVIEW_URL,
	);

	url.searchParams.set("code", code);

	if (community) url.searchParams.set("community", community);

	try {
		const res = await fetch(url, {
			headers: { accept: "application/json" },
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});

		if (!res.ok) return null;

		const { invitation, community } =
			(await res.json()) as GetInvitationResponse;

		const expired =
			invitation.expiresAt !== undefined &&
			new Date(invitation.expiresAt).getTime() < Date.now();

		const inviterHandle = await resolveHandle(invitation.createdBy);

		return {
			name: community.name,
			description: community.description,
			picture: community.picture,
			banner: community.banner,
			memberCount: community.memberCount,
			active: invitation.active && !expired,
			requestToJoin:
				!!community.requiresApprovalToJoin && !invitation.skipApproval,
			inviterHandle: inviterHandle ?? undefined,
		};
	} catch {
		return null;
	}
};
