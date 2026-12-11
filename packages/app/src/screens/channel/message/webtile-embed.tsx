import {
	type RichTextExternalLink,
	WebtileCard,
	WebtileCardSkeleton,
	WebtileCardUnavailable,
} from "@colibri-social/ui";
import type { Tile } from "@dasl/tile-loader";
import { guardFocus } from "@dasl/tile-loader/guard";
import { tileLinks } from "@dasl/tile-loader/link";
import { tileSize } from "@dasl/tile-loader/size";
import {
	type Accessor,
	createMemo,
	createSignal,
	ErrorBoundary,
	Match,
	onCleanup,
	onMount,
	Switch,
} from "solid-js";
import { isChromium } from "../../../data/browser";
import {
	failureOf,
	forgetWebtile,
	getWebtileCard,
	runWebtile,
	type WebtileCard as WebtileCardData,
} from "../../../data/webtiles";
import type { WebtileUri } from "./link-targets";

type State = "loading" | "missing" | "failed" | "ready" | "playing";

const MAX_FRAME_HEIGHT = 800;
const MAX_FRAME_VIEWPORT_SHARE = 0.6;

const maxFrameHeight = () => {
	return Math.min(
		MAX_FRAME_HEIGHT,
		Math.round(window.innerHeight * MAX_FRAME_VIEWPORT_SHARE),
	);
};

const objectUrl = (blob: Accessor<Blob | undefined>) => {
	return createMemo(() => {
		const b = blob();

		if (!b) return undefined;

		const url = URL.createObjectURL(b);

		onCleanup(() => URL.revokeObjectURL(url));

		return url;
	});
};

const mountTile = (
	host: HTMLDivElement,
	t: Tile,
	open: (url: URL, request: { activated: boolean }) => boolean,
	onStopped: () => void,
) => {
	const frame = t.renderContent();

	host.append(frame);

	const size = tileSize(t, frame, {
		limits: { maxHeight: maxFrameHeight() },
	});

	const onResize = () => {
		return size.setLimits({ maxHeight: maxFrameHeight() });
	};

	window.addEventListener("resize", onResize);

	const links = tileLinks(t, { frame, open });

	const focus = guardFocus(t, frame);

	t.addEventListener("stopped", onStopped);

	return () => {
		window.removeEventListener("resize", onResize);
		t.removeEventListener("stopped", onStopped);
		focus.stop();
		size.stop();
		links.stop();
		void t.close();
	};
};

export const WebtileEmbed = (props: {
	uri: WebtileUri;
	onExternalLink?: (href: string, link: RichTextExternalLink) => void;
}) => {
	const cached = getWebtileCard(props.uri);

	const initialState = (): State => {
		if (cached.loaded) return "ready";
		if (cached.loaded === false) return "missing";

		return cached.failure ?? "loading";
	};

	const [state, setState] = createSignal<State>(initialState());

	const [card, setCard] = createSignal<WebtileCardData | undefined>(
		cached.loaded || undefined,
	);

	const banner = objectUrl(() => card()?.banner);
	const icon = objectUrl(() => card()?.icon);

	const load = async () => {
		try {
			const loaded = await getWebtileCard(props.uri).card;

			if (!loaded) return setState("missing");

			setCard(loaded);
			setState("ready");
		} catch (error) {
			setState(failureOf(error));
		}
	};

	const retry = () => {
		forgetWebtile(props.uri);
		setState("loading");
		void load();
	};

	onMount(() => {
		void load();
	});

	const openLink = (url: URL, request: { activated: boolean }) => {
		if (!request.activated || !props.onExternalLink) return false;

		props.onExternalLink(url.href, {
			label: url.href,
			disguised: false,
			fromTile: true,
		});

		return true;
	};

	const start = (host: HTMLDivElement) => {
		let stopped = false;

		const unmount = runWebtile(props.uri).then(
			(t) => {
				if (!t) {
					setState("missing");

					return;
				}

				if (stopped) return void t.close();

				return mountTile(host, t, openLink, () => setState("ready"));
			},
			(error: unknown) => {
				if (!stopped) setState(failureOf(error));
			},
		);

		onCleanup(() => {
			stopped = true;
			void unmount.then((teardown) => teardown?.());
		});
	};

	return (
		<div data-webtile-embed="" class="flex min-w-0 flex-col">
			<ErrorBoundary
				fallback={(error) => {
					console.error("webtile embed crashed", error);

					return <WebtileCardUnavailable reason="failed" />;
				}}
			>
				<Switch>
					<Match when={state() === "loading"}>
						<WebtileCardSkeleton leakWarning={!isChromium()} />
					</Match>
					<Match when={state() === "failed"}>
						<WebtileCardUnavailable
							reason="failed"
							onRetry={retry}
						></WebtileCardUnavailable>
					</Match>
					<Match when={state() === "missing"}>
						<WebtileCardUnavailable
							reason="missing"
							onRetry={retry}
						></WebtileCardUnavailable>
					</Match>
					<Match when={card()}>
						{(c) => (
							<WebtileCard
								name={c().manifest.name}
								description={c().manifest.description}
								banner={banner()}
								icon={icon()}
								color={
									c().manifest.background_color ?? c().manifest.theme_color
								}
								playing={state() === "playing"}
								onPlay={() => setState("playing")}
								onStop={() => setState("ready")}
								frameHost={start}
								webtileWarning={!isChromium()}
							/>
						)}
					</Match>
				</Switch>
			</ErrorBoundary>
		</div>
	);
};
