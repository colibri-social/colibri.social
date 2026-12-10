import {
	type RichTextExternalLink,
	WebtileCard,
	WebtileCardSkeleton,
	WebtileCardUnavailable,
} from "@colibri-social/ui";
import type { Tile } from "@dasl/tile-loader";
import { tileLinks } from "@dasl/tile-loader/link";
import { tileSize } from "@dasl/tile-loader/size";
import {
	createSignal,
	ErrorBoundary,
	Match,
	onCleanup,
	onMount,
	Switch,
} from "solid-js";
import { isChromium } from "../../../data/browser";
import { failureOf, forgetWebtile, getWebtile } from "../../../data/webtiles";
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

export const WebtileEmbed = (props: {
	uri: WebtileUri;
	onExternalLink?: (href: string, link: RichTextExternalLink) => void;
}) => {
	const cached = getWebtile(props.uri);
	const cachedTile = cached.loadedTile || undefined;

	const initialState = (): State => {
		if (cachedTile) return "ready";
		if (cached.loadedTile === false) return "missing";
		return cached.failure ?? "loading";
	};

	const [state, setState] = createSignal<State>(initialState());
	const [tile, setTile] = createSignal<Tile | undefined>(cachedTile);
	const [banner, setBanner] = createSignal(cached.loadedImages?.banner);
	const [icon, setIcon] = createSignal(cached.loadedImages?.icon);

	const load = async () => {
		const entry = getWebtile(props.uri);

		try {
			const loadedTile = await entry.tile;
			if (!loadedTile) return setState("missing");
			setTile(loadedTile);
			setState("ready");

			const images = await entry.images;
			setBanner(images.banner);
			setIcon(images.icon);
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

	const start = (host: HTMLDivElement) => {
		const t = tile();
		if (!t) return;

		const frame = t.renderContent();
		host.append(frame);
		const size = tileSize(t, frame, {
			limits: { maxHeight: maxFrameHeight() },
		});

		const onResize = () => size.setLimits({ maxHeight: maxFrameHeight() });
		window.addEventListener("resize", onResize);

		const links = tileLinks(t, {
			frame,
			open: (url, request) => {
				if (!request.activated || !props.onExternalLink) return false;

				props.onExternalLink(url.href, {
					label: url.href,
					disguised: false,
					fromTile: true,
				});
				return true;
			},
		});

		onCleanup(() => {
			window.removeEventListener("resize", onResize);
			size.stop();
			links.stop();
			void t.close(); // remove the frame, wipe its origin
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
					<Match when={tile()}>
						{(t) => (
							<WebtileCard
								name={t().manifest.name}
								description={t().manifest.description}
								banner={banner()}
								icon={icon()}
								color={
									t().manifest.background_color ?? t().manifest.theme_color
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
