import {
	CategorySkeleton,
	SpaceRail,
	spaceRailMobilePanelClass,
} from "@colibri-social/ui";
import { Show } from "solid-js";
import { sideColumn } from "../../shell/display-geometry";
import { spaces } from "./spaces.contract";

const TAB_BAR_CLEARANCE = 112;

const SIDE_COLUMN_CLEARANCE = 16;

export default spaces.view({
	render: ({ slots: s, model: m }) => (
		<div class="flex min-h-0 flex-1 pt-[max(var(--safe-area-top),--spacing(2))]">
			<SpaceRail
				platform="mobile"
				paddingBottom={sideColumn() ? SIDE_COLUMN_CLEARANCE : TAB_BAR_CLEARANCE}
				onCreate={m.openCreateSpace}
				onDiscover={m.openDiscover}
				onReorder={m.reorderSpaces}
			>
				<s.RailItems />
			</SpaceRail>
			<div
				ref={m.sidebarScroll.ref}
				data-scroll-y=""
				class={`${spaceRailMobilePanelClass} min-w-0 flex-1 overflow-y-auto overscroll-contain pb-28 in-data-side-column:pb-safe-offset-4`}
			>
				<Show
					when={!m.empty() && !m.missing()}
					fallback={
						<div class="flex min-h-full flex-col">
							<Show when={m.empty()} fallback={<s.Missing />}>
								<s.NoSpaces />
							</Show>
						</div>
					}
				>
					<s.Header />
					<div class="h-2" />
					<div class="pr-safe">
						<Show
							when={!m.space()?.categories.loading()}
							fallback={
								<>
									<CategorySkeleton
										platform="mobile"
										density={
											m.data.controls().showMessagePreviews
												? "default"
												: "compact"
										}
									/>
									<CategorySkeleton
										platform="mobile"
										density={
											m.data.controls().showMessagePreviews
												? "default"
												: "compact"
										}
									/>
								</>
							}
						>
							<s.Channels />
						</Show>
					</div>
				</Show>
			</div>
		</div>
	),
});
