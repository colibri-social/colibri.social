import { CheckIcon } from "@solar-icons/solid/bold/check";
import { CopyIcon } from "@solar-icons/solid/bold/copy";
import {
	createResource,
	createSignal,
	onCleanup,
	Show,
	Suspense,
} from "solid-js";
import { copyText } from "../../utils/clipboard";
import { cx } from "../../utils/cx";
import type { RichTextResolvers } from "./context";

const COPIED_MS = 1500;
const HIGHLIGHT_CACHE_LIMIT = 200;

type Highlighter = NonNullable<RichTextResolvers["highlight"]>;

const highlightCache = new WeakMap<Highlighter, Map<string, string | null>>();

const highlightKey = (lang: string | undefined, code: string) => {
	return `${lang ?? ""}\u0000${code}`;
};

const cachedHighlight = (
	highlight: Highlighter,
	lang: string | undefined,
	code: string,
) => {
	return highlightCache.get(highlight)?.get(highlightKey(lang, code));
};

const storeHighlight = (
	highlight: Highlighter,
	lang: string | undefined,
	code: string,
	html: string | null,
) => {
	let entries = highlightCache.get(highlight);

	if (!entries) {
		entries = new Map();
		highlightCache.set(highlight, entries);
	}

	if (entries.size >= HIGHLIGHT_CACHE_LIMIT) {
		const oldest = entries.keys().next().value;

		if (oldest !== undefined) entries.delete(oldest);
	}

	entries.set(highlightKey(lang, code), html);
};

export const CodeBlock = (props: {
	lang?: string;
	code: string;
	highlight?: RichTextResolvers["highlight"];
}) => {
	const [copied, setCopied] = createSignal(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	onCleanup(() => clearTimeout(timer));

	const cached = () => {
		return props.highlight
			? cachedHighlight(props.highlight, props.lang, props.code)
			: undefined;
	};

	const [fetched] = createResource(
		() => {
			if (!props.highlight || cached() !== undefined) return false;

			return { highlight: props.highlight, lang: props.lang, code: props.code };
		},
		async ({ highlight, lang, code }) => {
			let html: string | null = null;

			try {
				html = (await highlight(lang, code)) ?? null;
			} catch {
				html = null;
			}

			storeHighlight(highlight, lang, code, html);

			return html;
		},
	);

	const highlighted = () => {
		return cached() ?? fetched();
	};

	const copy = async () => {
		const ok = await copyText(props.code);

		if (!ok) return;

		setCopied(true);
		clearTimeout(timer);
		timer = setTimeout(() => setCopied(false), COPIED_MS);
	};

	return (
		<div
			data-facet-type="codeblock"
			class="group/codeblock relative my-1 rounded-control-sm border border-border bg-card"
		>
			<Show when={props.lang}>
				<div class="px-3 pt-2 font-mono text-xs leading-4 text-muted-foreground">
					{props.lang}
				</div>
			</Show>
			<button
				type="button"
				data-codeblock-copy=""
				aria-label={copied() ? "Copied" : "Copy code"}
				onClick={copy}
				class={cx(
					"absolute top-1.5 right-1.5 inline-flex size-7 cursor-pointer items-center justify-center rounded-control-sm border border-border bg-secondary text-foreground outline-none",
					"opacity-0 group-hover/codeblock:opacity-100 focus-visible:opacity-100 focus-ring hover:bg-secondary-highlight [@media(hover:none)]:opacity-100",
					copied() && "opacity-100",
				)}
			>
				<Show when={copied()} fallback={<CopyIcon class="size-4" />}>
					<CheckIcon class="size-4" />
				</Show>
			</button>
			<pre
				class={cx(
					"m-0 overflow-x-auto px-3 pr-11 font-mono text-sm leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]",
					props.lang ? "pt-1 pb-2" : "py-2.5",
				)}
			>
				<Suspense fallback={<code class="font-mono">{props.code}</code>}>
					<Show
						when={highlighted()}
						fallback={<code class="font-mono">{props.code}</code>}
					>
						{(html) => <code class="font-mono" innerHTML={html()} />}
					</Show>
				</Suspense>
			</pre>
		</div>
	);
};
