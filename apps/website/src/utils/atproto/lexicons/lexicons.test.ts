import { readFileSync } from "node:fs";
import type {
	LexiconDoc,
	LexXrpcProcedure,
	LexXrpcQuery,
} from "@atproto/lexicon";
import { describe, expect, it } from "vitest";
import {
	isUnderPrefix,
	isXrpcMethod,
	XRPC_PREFIXES,
} from "../../../components/docs/xrpc-methods.ts";
import { LEXICON_DOCS, lexicon } from "./index.ts";

/**
 * Methods that legitimately have no output schema, with the reason. Anything
 * not listed here must declare one: `assertValidXrpcOutput` returns quietly
 * when a schema is absent, so an undeclared output turns every validation of
 * that method into a silent pass.
 */
const SCHEMALESS_METHODS: Record<string, string> = {
	"social.colibri.beta.blob.get": "Streams bytes, encoding is */*.",
	"social.colibri.beta.embed.getImage": "Streams bytes, encoding is image/*.",
	"social.colibri.beta.embed.getVideo": "Streams bytes, encoding is video/*.",
	"social.colibri.beta.polyfill.getBlob": "Streams bytes, encoding is */*.",
};

const METHOD_TYPES = new Set(["query", "procedure"]);

const methodDocs = LEXICON_DOCS.filter((doc) =>
	METHOD_TYPES.has(doc.defs.main?.type ?? ""),
);

const APPVIEW_PAGE = new URL(
	"../../../content/docs/docs/developers/specification/appview.mdx",
	import.meta.url,
);

const mainOf = (doc: LexiconDoc) => {
	return doc.defs.main as LexXrpcQuery | LexXrpcProcedure;
};

const docFor = (nsid: string) => {
	return LEXICON_DOCS.find((doc) => doc.id === nsid) as LexiconDoc | undefined;
};

const collectRefs = (node: unknown, into: Array<string>): void => {
	if (Array.isArray(node)) {
		for (const item of node) collectRefs(item, into);

		return;
	}

	if (!node || typeof node !== "object") return;

	const record = node as Record<string, unknown>;

	if (record.type === "ref" && typeof record.ref === "string") {
		into.push(record.ref);
	}

	if (record.type === "union" && Array.isArray(record.refs)) {
		for (const ref of record.refs) if (typeof ref === "string") into.push(ref);
	}

	for (const value of Object.values(record)) collectRefs(value, into);
};

describe("lexicon documents", () => {
	it("resolve every ref they declare", () => {
		const unresolved: Array<string> = [];

		for (const doc of LEXICON_DOCS) {
			const refs: Array<string> = [];

			collectRefs(doc.defs, refs);

			for (const raw of refs) {
				const stripped = raw.replace(/^lex:/, "");

				const uri = stripped.startsWith("#")
					? `${doc.id}${stripped}`
					: stripped;

				if (!lexicon.getDef(uri)) unresolved.push(`${doc.id} → ${raw}`);
			}
		}

		expect(unresolved).toEqual([]);
	});

	it("declare an output schema on every method", () => {
		const missing = methodDocs
			.filter((doc) => !mainOf(doc).output?.schema)
			.map((doc) => doc.id)
			.filter((id) => !(id in SCHEMALESS_METHODS));

		expect(missing).toEqual([]);
	});

	it("keep the schemaless exemptions honest", () => {
		const stale = Object.keys(SCHEMALESS_METHODS).filter((id) => {
			const doc = docFor(id);

			return !doc || Boolean(mainOf(doc).output?.schema);
		});

		expect(stale).toEqual([]);
	});
});

describe("AppView reference page", () => {
	it("places every method under exactly one rendered prefix", () => {
		const prefixes = Object.values(XRPC_PREFIXES);

		const misplaced = LEXICON_DOCS.filter(isXrpcMethod)
			.filter((doc) => {
				const owners = prefixes.filter((prefix) =>
					isUnderPrefix(doc.id, prefix),
				);

				return owners.length !== 1;
			})
			.map((doc) => doc.id);

		expect(misplaced).toEqual([]);
	});

	it("renders every prefix exactly once", () => {
		const page = readFileSync(APPVIEW_PAGE, "utf8");

		const wrong = Object.keys(XRPC_PREFIXES).filter((key) => {
			const uses = page.split(`<XRPCMethods prefix={XRPC_PREFIXES.${key}}`);

			return uses.length !== 2;
		});

		expect(wrong).toEqual([]);
	});
});
