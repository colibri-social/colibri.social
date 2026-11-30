import { StatusScreen } from "@colibri-social/ui";
import { HourglassLineIcon } from "@solar-icons/solid/bold/hourglass-line";
import { type Component, createMemo, type JSX, lazy } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { AdminPage } from "./layers";
import {
	type AdminArgs,
	adminModules,
	appModules,
	type ScreenModule,
} from "./screen-modules";

export type { AdminArgs };

const folderOf = (path: string) => {
	return path.split("/").at(-2) ?? "";
};

const lazyByFolder = <A,>(
	modules: Record<string, () => Promise<ScreenModule<A>>>,
) => {
	const screens = new Map<string, Component<{ args: A }>>();

	for (const [path, load] of Object.entries(modules)) {
		screens.set(folderOf(path), lazy(load));
	}

	return screens;
};

const adminScreens = lazyByFolder(adminModules);
const appScreens = lazyByFolder(appModules);

const Pending = () => {
	return (
		<StatusScreen
			tone="neutral"
			icon={<HourglassLineIcon />}
			title="Not available yet"
			description="This page arrives later in the Space management round."
		/>
	);
};

export const AdminScreen = (props: {
	page: AdminPage;
	args: AdminArgs;
}): JSX.Element => {
	const screen = createMemo(() => adminScreens.get(props.page));

	return <Dynamic component={screen() ?? Pending} args={props.args} />;
};

export type AppScreenName =
	| "create-space"
	| "legacy-space"
	| "discover"
	| "join"
	| "pack";

export const AppScreen = (props: {
	name: AppScreenName;
	args: Record<string, string>;
}): JSX.Element => {
	const screen = createMemo(() => appScreens.get(props.name));

	return <Dynamic component={screen() ?? Pending} args={props.args} />;
};
