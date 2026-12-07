import type { Did, LegacyCommunityView } from "@colibri-social/sdk";
import {
	LegacySpaceContextMenu,
	LegacySpaceDrawer,
	SpaceRailItem,
} from "@colibri-social/ui";
import { createSignal, Show } from "solid-js";
import { useData } from "../../data/store";
import { handlerWhen } from "../../screen/handler-when";
import { removeLegacyFromSidebar } from "./remove-from-sidebar";

export const LegacyRailItem = (props: {
	legacy: LegacyCommunityView;
	desktop: boolean;
	onSelect: () => void;
}) => {
	const data = useData();
	const [drawerOpen, setDrawerOpen] = createSignal(false);

	const remove = () => {
		void removeLegacyFromSidebar(data, props.legacy.did as Did);
	};

	const item = () => {
		return (
			<SpaceRailItem
				name={props.legacy.name}
				iconSrc={props.legacy.picture}
				locked={props.legacy.state === "migrating" ? "moving" : "waiting"}
				onSelect={props.onSelect}
				onMenu={handlerWhen(!props.desktop, () => setDrawerOpen(true))}
			/>
		);
	};

	return (
		<Show
			when={props.desktop}
			fallback={
				<>
					{item()}
					<LegacySpaceDrawer
						name={props.legacy.name}
						open={drawerOpen()}
						onOpenChange={setDrawerOpen}
						onRemove={remove}
					/>
				</>
			}
		>
			<LegacySpaceContextMenu
				name={props.legacy.name}
				class="contents"
				onRemove={remove}
			>
				{item()}
			</LegacySpaceContextMenu>
		</Show>
	);
};
