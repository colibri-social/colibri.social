import { ColibriError, colibri } from "@colibri-social/lib";
import { describe, expect, it, vi } from "vitest";
import { createFakeSession, json, xrpcError } from "./testing/fake-session.js";
import { encodeParams, RETRY_AFTER_CAP_MS, Transport } from "./transport.js";
import { progressCallbackFor, UPLOAD_ID_HEADER } from "./upload-progress.js";

const APPVIEW = "did:web:api.colibri.social";

const rateLimited = (retryAfter: string) => {
	return new Response(JSON.stringify({ error: "RateLimitExceeded" }), {
		status: 429,
		headers: {
			"content-type": "application/json",
			"retry-after": retryAfter,
		},
	});
};

const setup = () => {
	const fake = createFakeSession();

	const transport = new Transport({
		nodes: false,
		session: fake.session,
		appViewDid: APPVIEW,
	});

	return { fake, transport };
};

const UPLOAD = colibri.polyfill.uploadBlob.main.nsid;

const uploadSetup = (
	answer: () => Promise<Response>,
	option: "fetch" | "uploadFetch" = "uploadFetch",
) => {
	const fake = createFakeSession();
	const direct = vi.fn<typeof fetch>(answer);

	const transport = new Transport({
		nodes: false,
		session: fake.session,
		appViewDid: APPVIEW,
		[option]: direct,
	});

	fake.on("com.atproto.server.getServiceAuth", json({ token: "token-1" }));
	fake.on(UPLOAD, json({ via: "pds" }));

	const upload = (init: { signal?: AbortSignal } = {}) => {
		return transport.appViewUpload(UPLOAD, {
			params: { space: "at:space/x" },
			raw: { data: new Blob(["png"]), encoding: "image/png" },
			onProgress: () => {},
			...init,
		});
	};

	const sentHeaders = () => {
		return new Headers(direct.mock.calls[0]?.[1]?.headers);
	};

	return { fake, direct, upload, sentHeaders };
};

describe("encodeParams", () => {
	it("skips undefined values and repeats arrays", () => {
		expect(encodeParams({ a: "x", b: undefined, c: ["1", "2"], d: 3 })).toBe(
			"?a=x&c=1&c=2&d=3",
		);

		expect(encodeParams({})).toBe("");
	});
});

describe("Transport", () => {
	it("sends queries through the AppView proxy with encoded params", async () => {
		const { fake, transport } = setup();

		fake.on(colibri.community.listChannels.main.nsid, json({ channels: [] }));

		await transport.query(colibri.community.listChannels.main, {
			params: { community: "did:plc:space" },
		});

		const [call] = fake.callsTo(colibri.community.listChannels.main.nsid);

		expect(call?.method).toBe("GET");
		expect(call?.params.get("community")).toBe("did:plc:space");

		expect(call?.headers.get("atproto-proxy")).toBe(
			`${APPVIEW}#colibri_appview`,
		);
	});

	it("posts procedure payloads as a JSON body", async () => {
		const { fake, transport } = setup();

		fake.on(colibri.community.kick.main.nsid, json({}));

		await transport.procedure(colibri.community.kick.main, {
			body: { community: "did:plc:space", subject: "did:plc:other" },
		});

		const [call] = fake.callsTo(colibri.community.kick.main.nsid);

		expect(call?.method).toBe("POST");
		expect(call?.headers.get("content-type")).toBe("application/json");

		expect(call?.body).toEqual({
			community: "did:plc:space",
			subject: "did:plc:other",
		});
	});

	it("sends push procedures through the notification service proxy", async () => {
		const { fake, transport } = setup();

		fake.on(colibri.notification.registerPush.main.nsid, json({}));

		await transport.notifProcedure(colibri.notification.registerPush.main, {
			body: { provider: "fcm", platform: "android", token: "t" },
		});

		const [call] = fake.callsTo(colibri.notification.registerPush.main.nsid);

		expect(call?.method).toBe("POST");

		expect(call?.headers.get("atproto-proxy")).toBe(
			`${APPVIEW}#colibri_notifs`,
		);
	});

	it("leaves the proxy header off PDS calls", async () => {
		const { fake, transport } = setup();

		fake.on("com.atproto.space.getRecord", json({ uri: "at://x", value: {} }));

		await transport.pdsQuery("com.atproto.space.getRecord", {
			params: { space: "at://x/space/y/z" },
		});

		const [call] = fake.callsTo("com.atproto.space.getRecord");

		expect(call?.headers.has("atproto-proxy")).toBe(false);
	});

	it("retries a query after a transient failure", async () => {
		const { fake, transport } = setup();

		fake.on(
			colibri.actor.listCommunities.main.nsid,
			xrpcError(502, "UpstreamFailure"),
			json({ communities: [] }),
		);

		const result = await transport.query(colibri.actor.listCommunities.main);

		expect(result.communities).toEqual([]);

		expect(fake.callsTo(colibri.actor.listCommunities.main.nsid)).toHaveLength(
			2,
		);
	});

	it("sends a procedure once and throws a classified error", async () => {
		const { fake, transport } = setup();

		fake.on(colibri.community.ban.main.nsid, xrpcError(502, "UpstreamFailure"));

		const failure = await transport
			.procedure(colibri.community.ban.main, {
				body: { community: "did:plc:space", subject: "did:plc:other" },
			})
			.catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(ColibriError);
		expect((failure as ColibriError).code).toBe("UpstreamFailure");
		expect(fake.callsTo(colibri.community.ban.main.nsid)).toHaveLength(1);
	});

	it("does not retry a permission error", async () => {
		const { fake, transport } = setup();

		fake.on(
			colibri.community.listBans.main.nsid,
			xrpcError(403, "Forbidden", "not allowed"),
		);

		const failure = await transport
			.query(colibri.community.listBans.main, {
				params: { community: "did:plc:space" },
			})
			.then(
				() => undefined,
				(error: unknown) => error as ColibriError,
			);

		expect(failure?.code).toBe("Forbidden");
		expect(failure?.serverMessage).toBe("not allowed");
		expect(fake.callsTo(colibri.community.listBans.main.nsid)).toHaveLength(1);
	});

	it("reports a missing permission with the method that hit it", async () => {
		const fake = createFakeSession();
		const onScopesRejected = vi.fn<(method: string) => void>();

		const transport = new Transport({
			nodes: false,
			session: fake.session,
			appViewDid: APPVIEW,
			onScopesRejected,
		});

		const method = colibri.emoji.getCatalog.main;

		fake.on(method.nsid, xrpcError(403, "ScopeMissingError", "missing"));

		const failure = await transport
			.query(method, { params: { community: "did:plc:space" } })
			.then(
				() => undefined,
				(error: unknown) => error as ColibriError,
			);

		expect(failure?.code).toBe("ScopesMissing");
		expect(onScopesRejected).toHaveBeenCalledExactlyOnceWith(method.nsid);
	});

	it("reports nothing for other failures", async () => {
		const fake = createFakeSession();
		const onScopesRejected = vi.fn<(method: string) => void>();

		const transport = new Transport({
			nodes: false,
			session: fake.session,
			appViewDid: APPVIEW,
			onScopesRejected,
		});

		fake.on(
			colibri.community.listBans.main.nsid,
			xrpcError(403, "Forbidden", "not allowed"),
		);

		await transport
			.query(colibri.community.listBans.main, {
				params: { community: "did:plc:space" },
			})
			.catch(() => undefined);

		expect(onScopesRejected).not.toHaveBeenCalled();
	});

	it("sends raw bodies with their encoding", async () => {
		const { fake, transport } = setup();

		fake.on(colibri.community.putImage.main.nsid, json({ community: {} }));

		const file = new Blob(["png"], { type: "image/png" });

		await transport.procedure(colibri.community.putImage.main, {
			params: { community: "did:plc:space", kind: "picture" },
			raw: { data: file, encoding: "image/png" },
		});

		const [call] = fake.callsTo(colibri.community.putImage.main.nsid);

		expect(call?.headers.get("content-type")).toBe("image/png");
		expect(call?.params.get("kind")).toBe("picture");
		expect(call?.body).toBe(file);
	});

	it("tags uploads with a progress id and releases it afterwards", async () => {
		const { fake, transport } = setup();
		const fractions: number[] = [];
		let id: string | null = null;

		fake.on("com.atproto.repo.uploadBlob", (call) => {
			id = call.headers.get(UPLOAD_ID_HEADER);
			progressCallbackFor(id ?? "")?.(0.5);

			return json({ blob: {} });
		});

		await transport.pdsProcedure("com.atproto.repo.uploadBlob", {
			raw: { data: new Blob(["png"]), encoding: "image/png" },
			onProgress: (fraction) => fractions.push(fraction),
		});

		expect(id).not.toBeNull();
		expect(fractions).toEqual([0.5]);
		expect(progressCallbackFor(id ?? "")).toBeUndefined();
	});

	it("sends no progress id without a progress callback", async () => {
		const { fake, transport } = setup();

		fake.on("com.atproto.repo.uploadBlob", json({ blob: {} }));

		await transport.pdsProcedure("com.atproto.repo.uploadBlob", {
			raw: { data: new Blob(["png"]), encoding: "image/png" },
		});

		const [call] = fake.callsTo("com.atproto.repo.uploadBlob");

		expect(call?.headers.has(UPLOAD_ID_HEADER)).toBe(false);
	});
});

describe("space URI forms", () => {
	const SPACE =
		"at:space/did:plc:space/social.colibri.beta.channel.text/general";

	const LEGACY =
		"at://did:plc:space/space/social.colibri.beta.channel.text/general";

	it("hands the app the new form whichever form the server sends", async () => {
		const { fake, transport } = setup();

		fake.on(
			"com.atproto.space.getRecord",
			json({ space: LEGACY, byRef: { [LEGACY]: 1 } }),
		);

		await expect(
			transport.pdsQuery("com.atproto.space.getRecord"),
		).resolves.toEqual({ space: SPACE, byRef: { [SPACE]: 1 } });
	});

	it("sends params and bodies in the new form", async () => {
		const { fake, transport } = setup();

		fake.on("com.atproto.space.listRecords", json({}));
		fake.on("com.atproto.space.createRecord", json({}));

		await transport.pdsQuery("com.atproto.space.listRecords", {
			params: { space: LEGACY },
		});

		await transport.pdsProcedure("com.atproto.space.createRecord", {
			body: { space: LEGACY },
		});

		const [list] = fake.callsTo("com.atproto.space.listRecords");
		const [create] = fake.callsTo("com.atproto.space.createRecord");

		expect(list?.params.get("space")).toBe(SPACE);
		expect(create?.body).toEqual({ space: SPACE });
	});

	it("surfaces a rate limit with a long Retry-After without retrying", async () => {
		const { fake, transport } = setup();
		const seconds = RETRY_AFTER_CAP_MS / 1000 + 28;

		fake.on(
			colibri.actor.listCommunities.main.nsid,
			rateLimited(String(seconds)),
			json({ communities: [] }),
		);

		const failure = await transport
			.query(colibri.actor.listCommunities.main)
			.then(
				() => undefined,
				(error: unknown) => error as ColibriError,
			);

		expect(failure?.code).toBe("RateLimited");
		expect(failure?.retryAfterMs).toBe(seconds * 1000);

		expect(fake.callsTo(colibri.actor.listCommunities.main.nsid)).toHaveLength(
			1,
		);
	});

	it("waits out a short Retry-After before retrying", async () => {
		vi.useFakeTimers();

		try {
			const { fake, transport } = setup();

			fake.on(
				colibri.actor.listCommunities.main.nsid,
				rateLimited("1"),
				json({ communities: [] }),
			);

			const result = transport.query(colibri.actor.listCommunities.main);

			await vi.advanceTimersByTimeAsync(999);

			expect(
				fake.callsTo(colibri.actor.listCommunities.main.nsid),
			).toHaveLength(1);

			await vi.advanceTimersByTimeAsync(1);

			await expect(result).resolves.toEqual({ communities: [] });

			expect(
				fake.callsTo(colibri.actor.listCommunities.main.nsid),
			).toHaveLength(2);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("Transport defaults", () => {
	it("targets the main Colibri AppView without options", () => {
		const transport = new Transport({
			session: createFakeSession().session,
			nodes: false,
		});

		expect(transport.appView).toBe("https://api.colibri.social");
		expect(transport.appViewDid).toBe("did:web:api.colibri.social");
	});

	it("derives the AppView DID from its URL and the URL from its DID", () => {
		const session = createFakeSession().session;

		expect(
			new Transport({
				session,
				appView: "http://127.0.0.1:3000/",
				nodes: false,
			}).appViewDid,
		).toBe("did:web:localhost%3A3000");

		expect(
			new Transport({
				session,
				appViewDid: "did:web:localhost%3A3000",
				nodes: false,
			}).appView,
		).toBe("http://127.0.0.1:3000");
	});

	it("refuses a session without a DID", () => {
		expect(
			() =>
				new Transport({
					session: { fetchHandler: async () => json({}) },
					nodes: false,
				}),
		).toThrow(ColibriError);
	});

	it("discovers the AppView's nodes as soon as it is created", async () => {
		const request = vi.fn(async (_input: unknown) => json({ nodes: [] }));

		const transport = new Transport({
			session: createFakeSession().session,
			appView: "https://api.colibri.test",
			fetch: request as unknown as typeof fetch,
		});

		await transport.ready;

		expect(String(request.mock.calls[0]?.[0])).toBe(
			"https://api.colibri.test/xrpc/social.colibri.beta.server.listNodes",
		);

		expect(transport.nodes?.main).toBe("https://api.colibri.test");
	});

	it("keeps one node directory per AppView", () => {
		const transport = new Transport({
			session: createFakeSession().session,
			fetch: (async () => json({ nodes: [] })) as unknown as typeof fetch,
		});

		const remote = transport.nodesFor("did:web:other.example");

		expect(transport.nodesFor(transport.appViewDid)).toBe(transport.nodes);
		expect(remote?.main).toBe("https://other.example");
		expect(transport.nodesFor("did:web:other.example")).toBe(remote);
		expect(transport.nodesFor("did:plc:notaserver")).toBeNull();
	});

	it("asks the PDS for service auth without a proxy", async () => {
		const { fake, transport } = setup();

		fake.on("com.atproto.server.getServiceAuth", json({ token: "token-1" }));

		await expect(
			transport.serviceAuth({ aud: `${APPVIEW}#colibri_appview`, lxm: "x.y" }),
		).resolves.toBe("token-1");

		const [call] = fake.callsTo("com.atproto.server.getServiceAuth");

		expect(call?.headers.get("atproto-proxy")).toBeNull();
		expect(call?.params.get("lxm")).toBe("x.y");
	});
});

describe("appViewUpload", () => {
	it("sends the file straight to the AppView with a service token", async () => {
		const { fake, direct, upload, sentHeaders } = uploadSetup(async () =>
			json({ via: "direct" }),
		);

		await expect(upload()).resolves.toEqual({ via: "direct" });

		const url = new URL(String(direct.mock.calls[0]?.[0]));
		const [mint] = fake.callsTo("com.atproto.server.getServiceAuth");
		const lifetime = Number(mint?.params.get("exp")) - Date.now() / 1000;

		expect(url.origin).toBe("https://api.colibri.social");
		expect(url.pathname).toBe(`/xrpc/${UPLOAD}`);
		expect(url.searchParams.get("space")).toBe("at:space/x");
		expect(direct.mock.calls[0]?.[1]?.body).toBeInstanceOf(Blob);
		expect(sentHeaders().get("authorization")).toBe("Bearer token-1");
		expect(sentHeaders().get("content-type")).toBe("image/png");
		expect(sentHeaders().has("atproto-proxy")).toBe(false);
		expect(sentHeaders().has(UPLOAD_ID_HEADER)).toBe(true);
		expect(mint?.params.get("aud")).toBe(`${APPVIEW}#colibri_appview`);
		expect(mint?.params.get("lxm")).toBe(UPLOAD);
		expect(lifetime).toBeGreaterThan(200);
		expect(lifetime).toBeLessThan(300);
		expect(fake.callsTo(UPLOAD)).toHaveLength(0);
	});

	it("leaves the upload ID off a fetch that doesn't report progress", async () => {
		const { upload, sentHeaders } = uploadSetup(
			async () => json({ via: "direct" }),
			"fetch",
		);

		await upload();

		expect(sentHeaders().has(UPLOAD_ID_HEADER)).toBe(false);
	});

	it.each([
		[
			"can't be reached",
			() => Promise.reject(new TypeError("Failed to fetch")),
		],
		["rejects the token", async () => xrpcError(401, "AuthRequired")],
	])("goes through the PDS when the AppView %s", async (_, answer) => {
		const { fake, upload } = uploadSetup(answer);

		await expect(upload()).resolves.toEqual({ via: "pds" });

		expect(fake.callsTo(UPLOAD)[0]?.headers.get("atproto-proxy")).toBe(
			`${APPVIEW}#colibri_appview`,
		);
	});

	it("goes through the PDS when it issues no token", async () => {
		const { fake, direct, upload } = uploadSetup(async () => json({}));

		fake.on(
			"com.atproto.server.getServiceAuth",
			xrpcError(400, "InvalidRequest"),
		);

		await expect(upload()).resolves.toEqual({ via: "pds" });
		expect(direct).not.toHaveBeenCalled();
	});

	it("doesn't send the file again after a rejection or an abort", async () => {
		const rejected = uploadSetup(async () => xrpcError(413, "BlobTooLarge"));

		await expect(rejected.upload()).rejects.toMatchObject({ status: 413 });
		expect(rejected.fake.callsTo(UPLOAD)).toHaveLength(0);

		const controller = new AbortController();

		const aborted = uploadSetup(async () => {
			controller.abort();

			throw new TypeError("Failed to fetch");
		});

		await expect(
			aborted.upload({ signal: controller.signal }),
		).rejects.toBeInstanceOf(ColibriError);

		expect(aborted.fake.callsTo(UPLOAD)).toHaveLength(0);
	});
});
