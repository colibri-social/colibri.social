import type { RemoteSession } from "../transport.js";

export type RecordedCall = {
	nsid: string;
	method: string;
	params: URLSearchParams;
	headers: Headers;
	body: unknown;
};

type Reply = Response | ((call: RecordedCall) => Response | Promise<Response>);

export const json = (body: unknown, status = 200) => {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
};

export const xrpcError = (status: number, error: string, message?: string) => {
	return json({ error, ...(message ? { message } : {}) }, status);
};

export const createFakeSession = (did = "did:plc:viewer") => {
	const routes = new Map<string, Reply[]>([
		[
			"social.colibri.beta.polyfill.getStatus",
			[json({ mode: "native", pdsSupportsSpaces: true })],
		],
	]);

	const calls: RecordedCall[] = [];

	const session: RemoteSession = {
		did,
		fetchHandler: async (path, init = {}) => {
			const url = new URL(path, "https://pds.test");
			const nsid = url.pathname.replace("/xrpc/", "");
			const headers = new Headers(init.headers);
			let body: unknown;

			if (typeof init.body === "string") body = JSON.parse(init.body);
			else if (init.body !== undefined) body = init.body;

			const call: RecordedCall = {
				nsid,
				method: init.method ?? "GET",
				params: url.searchParams,
				headers,
				body,
			};

			calls.push(call);

			const queue = routes.get(nsid);
			const reply = queue && queue.length > 1 ? queue.shift() : queue?.[0];

			if (!reply) return xrpcError(501, "MethodNotImplemented", nsid);

			return typeof reply === "function" ? reply(call) : reply.clone();
		},
	};

	return {
		session,
		calls,
		on: (nsid: string, ...replies: Reply[]) => {
			routes.set(nsid, replies);
		},
		callsTo: (nsid: string) => calls.filter((call) => call.nsid === nsid),
	};
};
