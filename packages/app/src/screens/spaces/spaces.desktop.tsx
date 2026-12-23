import {
	CategorySkeleton,
	ChannelListHeaderSkeleton,
	motionScale,
	prefersReducedMotion,
	SpaceRail,
} from "@colibri-social/ui";
import { createEffect, on, onCleanup, Show } from "solid-js";
import { Outlet } from "../../shell/desktop/context";
import { desktopRailPaddingTop } from "../../shell/desktop/window-chrome";
import InboxScreen from "../inbox/inbox.screen";
import { spaces } from "./spaces.contract";

// Move only the selection surface. The rows and their hit targets stay put.
const ChannelHighlight = (props: { channel?: string; animate?: boolean }) => {
	let marker!: HTMLDivElement;
	let motion: Animation | undefined;

	createEffect(
		on(
			() => props.channel,
			(channel, last) => {
				if (channel === last) return;

				const list = marker.parentElement;

				if (!list) return;

				const button = (id: string | undefined) => {
					return id
						? list.querySelector<HTMLElement>(
								`[data-channel-id="${CSS.escape(id)}"] [data-channel-row] > .ripple, [data-channel-thread="${CSS.escape(id)}"] > .ripple`,
							)
						: undefined;
				};

				const row = button(channel);
				const previous = button(last);
				const from = motion ? marker : previous;
				const start = from?.getBoundingClientRect();

				motion?.cancel();
				motion = undefined;
				marker.hidden = true;

				if (
					!props.animate ||
					!row ||
					!start?.height ||
					from?.closest("[data-collapsed]") ||
					prefersReducedMotion() ||
					row.closest("[data-collapsed]")
				) {
					return;
				}

				const end = row.getBoundingClientRect();
				const shift = start.top - end.top;

				if (!shift || Math.abs(shift) > end.height * 4) return;

				// A reversed CSS transition can be shorter than the full glide.
				const fade = row
					.closest("[data-channel-row], [data-channel-thread]")
					?.getAnimations({ subtree: true })
					.find(
						(animation) =>
							animation instanceof CSSTransition &&
							(animation.transitionProperty === "color" ||
								animation.transitionProperty === "opacity"),
					);

				const duration = fade?.effect?.getTiming().duration;
				const fullDuration = 240 * motionScale();
				const bounds = list.getBoundingClientRect();

				marker.style.top = `${end.top - bounds.top + list.scrollTop}px`;
				marker.style.left = `${end.left - bounds.left}px`;
				marker.style.width = `${end.width}px`;
				marker.style.height = `${end.height}px`;
				marker.hidden = false;

				motion = marker.animate(
					[
						{
							translate: `${start.left - end.left}px ${shift}px`,
							width: `${start.width}px`,
							height: `${start.height}px`,
						},
						{
							translate: "0 0",
							width: `${end.width}px`,
							height: `${end.height}px`,
						},
					],
					{
						duration: typeof duration === "number" ? duration : fullDuration,
						easing: "cubic-bezier(0.4,0,0.2,1)",
					},
				);

				if (typeof duration === "number" && duration < fullDuration) {
					motion.startTime = fade?.startTime ?? document.timeline.currentTime;
				}

				motion.onfinish = (event) => {
					if (motion !== event.target) return;

					motion = undefined;
					marker.hidden = true;
				};
			},
		),
	);

	onCleanup(() => motion?.cancel());

	return (
		<div
			ref={marker}
			data-channel-highlight=""
			hidden
			aria-hidden="true"
			class="pointer-events-none absolute -z-10 rounded-control-sm bg-popover"
		/>
	);
};

export default spaces.view({
	hidden: ["Missing"],
	render: ({ slots: s, model: m }) => (
		<>
			<Outlet name="rail">
				<SpaceRail
					platform="desktop"
					paddingTop={desktopRailPaddingTop()}
					leading={<InboxScreen args={{}} />}
					onCreate={m.openCreateSpace}
					onDiscover={m.openDiscover}
					onReorder={m.reorderSpaces}
				>
					<s.RailItems platform="desktop" />
				</SpaceRail>
			</Outlet>
			<Show when={m.empty()}>
				<Outlet name="main">
					<s.NoSpaces />
				</Outlet>
			</Show>
			<div
				ref={m.sidebarScroll.ref}
				data-spaces-desktop=""
				data-keyboard-navigation={m.keyboardSelection() || undefined}
				class="relative isolate min-h-0 flex-1 overflow-y-auto overscroll-contain"
			>
				<ChannelHighlight
					animate={m.keyboardSelection()}
					channel={m.activeRow()}
				/>
				<Show
					when={!m.missing()}
					fallback={
						<div class="flex min-h-full flex-col">
							<s.Missing />
						</div>
					}
				>
					<Show
						when={m.community()}
						fallback={<ChannelListHeaderSkeleton platform="desktop" />}
					>
						<s.Header platform="desktop" />
					</Show>
					<Show
						when={!m.space()?.categories.loading()}
						fallback={
							<>
								<CategorySkeleton
									platform="desktop"
									density={
										m.data.controls().showMessagePreviews
											? "default"
											: "compact"
									}
								/>
								<CategorySkeleton
									platform="desktop"
									density={
										m.data.controls().showMessagePreviews
											? "default"
											: "compact"
									}
								/>
							</>
						}
					>
						<s.Channels platform="desktop" />
					</Show>
				</Show>
			</div>
		</>
	),
});
