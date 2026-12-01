import { createSignal } from "solid-js";
import { ProfileDrawer } from "../Profile/ProfileDrawer";
import { ProfilePopover } from "../Profile/ProfilePopover";

export const createOwnerProfile = (handle = "lou.gg") => {
	const [anchor, setAnchor] = createSignal<HTMLElement>();
	const [popoverOpen, setPopoverOpen] = createSignal(false);
	const [drawerOpen, setDrawerOpen] = createSignal(false);

	const profile = () => {
		return {
			displayName: "Lou",
			handle,
			avatarSeed: handle,
			presence: "online" as const,
			bio: "Builds Colibri. Watches herons on weekends.",
		};
	};

	const open = (target: HTMLElement) => {
		if (target.closest("[data-platform='mobile'], [role='dialog']")) {
			setDrawerOpen(true);

			return;
		}

		setAnchor(target);
		setPopoverOpen(true);
	};

	const view = () => {
		return (
			<>
				<ProfilePopover
					open={popoverOpen()}
					onOpenChange={setPopoverOpen}
					anchor={anchor}
					placement="right-start"
					profile={profile()}
				/>
				<ProfileDrawer
					open={drawerOpen()}
					onOpenChange={setDrawerOpen}
					profile={profile()}
				/>
			</>
		);
	};

	return { open, view };
};
