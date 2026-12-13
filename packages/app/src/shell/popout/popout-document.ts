import {
	clearDelegatedEvents,
	DelegatedEvents,
	delegateEvents,
} from "solid-js/web";

const STYLE_SELECTOR = 'style, link[rel="stylesheet"]';
const ROOT_ATTRIBUTES = ["lang", "class", "data-theme", "data-reduced-motion"];

const syncAttributes = (source: Element, target: Element, names: string[]) => {
	for (const name of names) {
		const value = source.getAttribute(name);

		if (value === null) target.removeAttribute(name);
		else if (target.getAttribute(name) !== value) {
			target.setAttribute(name, value);
		}
	}
};

const mirrorStyles = (target: Document) => {
	const clones = new Map<Element, Element>();

	const sync = () => {
		const sources = new Set(document.head.querySelectorAll(STYLE_SELECTOR));

		for (const [source, clone] of clones) {
			if (sources.has(source)) continue;

			clone.remove();
			clones.delete(source);
		}

		for (const source of sources) {
			const clone = clones.get(source);

			if (!clone) {
				const created = target.importNode(source, true);

				target.head.append(created);
				clones.set(source, created);

				continue;
			}

			if (clone.textContent !== source.textContent) {
				clone.textContent = source.textContent;
			}

			syncAttributes(source, clone, ["href", "media", "disabled"]);
		}
	};

	sync();

	const observer = new MutationObserver(sync);

	observer.observe(document.head, {
		childList: true,
		subtree: true,
		characterData: true,
		attributes: true,
	});

	return () => observer.disconnect();
};

const mirrorRoot = (target: Document) => {
	const sync = () => {
		syncAttributes(
			document.documentElement,
			target.documentElement,
			ROOT_ATTRIBUTES,
		);
	};

	sync();

	const observer = new MutationObserver(sync);

	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ROOT_ATTRIBUTES,
	});

	return () => observer.disconnect();
};

export const preparePopoutDocument = (target: Document) => {
	const base = target.createElement("base");

	base.href = document.baseURI;
	target.head.append(base);

	const stopStyles = mirrorStyles(target);
	const stopRoot = mirrorRoot(target);

	delegateEvents([...DelegatedEvents], target);

	const mount = target.createElement("div");

	mount.dataset.popoutRoot = "";
	mount.className = "fixed inset-0 overflow-hidden";
	target.body.append(mount);

	return {
		mount,
		dispose: () => {
			stopStyles();
			stopRoot();
			clearDelegatedEvents(target);
		},
	};
};
