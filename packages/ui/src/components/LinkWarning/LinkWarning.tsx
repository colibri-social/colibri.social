import { createEffect, createSignal, type JSX, on, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { Button, buttonVariants } from "../Button/Button";
import { Checkbox } from "../Checkbox/Checkbox";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { Modal, ModalContent } from "../Modal/Modal";

export type LinkWarningPlatform = "mobile" | "desktop";

export type LinkWarningConfirm = {
	trustHost: boolean;
	opened?: boolean;
};

export type LinkWarningProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	url: string;
	disguised?: boolean;
	fromTile?: boolean;
	platform?: LinkWarningPlatform;
	openAsAnchor?: boolean;
	onConfirm: (options: LinkWarningConfirm) => void;
};

export const linkWarningHost = (url: string) => {
	try {
		return new URL(url).hostname;
	} catch {
		return "";
	}
};

const UrlPreview = (props: { url: string }) => {
	return (
		<p
			data-link-warning-url=""
			class="m-0 rounded-control border border-border bg-secondary px-3 py-2.5 text-sm break-all text-foreground select-text"
		>
			{props.url}
		</p>
	);
};

export const LinkWarning = (props: LinkWarningProps) => {
	const [trust, setTrust] = createSignal(false);

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (open) setTrust(false);
			},
		),
	);

	const host = () => {
		return linkWarningHost(props.url);
	};

	const description = () => {
		if (props.fromTile) {
			return "This tile wants to open a site outside of Colibri. Check the address before you continue.";
		}

		return props.disguised
			? "The link text shows a different address than where it goes. Check the real address before you continue."
			: "This link takes you to a site outside of Colibri. Check that you trust it before you continue.";
	};

	const confirm = (opened?: boolean) => {
		props.onConfirm(
			opened ? { trustHost: trust(), opened } : { trustHost: trust() },
		);

		props.onOpenChange(false);
	};

	const body = (): JSX.Element => {
		return (
			<div
				data-link-warning=""
				class={cx(
					"flex flex-col gap-4",
					props.platform !== "desktop" && "-mb-2",
				)}
			>
				<UrlPreview url={props.url} />
				<Show when={host() && !props.fromTile}>
					<Checkbox
						checked={trust()}
						onChange={setTrust}
						label={`Always trust ${host()}`}
					/>
				</Show>
			</div>
		);
	};

	const actions = (block: boolean): JSX.Element => {
		return (
			<>
				<Button
					variant="secondary"
					block={block}
					onClick={() => props.onOpenChange(false)}
				>
					Cancel
				</Button>
				<Show
					when={props.openAsAnchor}
					fallback={
						<Button block={block} onClick={() => confirm()}>
							Open link
						</Button>
					}
				>
					<a
						data-link-warning-open=""
						href={props.url}
						target="_blank"
						rel="noreferrer noopener"
						class={cx(
							buttonVariants({ block }),
							"no-underline hover:bg-primary-fill-highlight active:bg-primary-fill-highlight",
						)}
						onClick={() => confirm(true)}
					>
						Open link
					</a>
				</Show>
			</>
		);
	};

	return (
		<Show
			when={props.platform === "desktop"}
			fallback={
				<Drawer
					open={props.open}
					onOpenChange={props.onOpenChange}
					initialFocus="content"
				>
					<DrawerContent
						title="Open external link?"
						description={<span class="-mb-2 block">{description()}</span>}
						footer={<div class="grid grid-cols-2 gap-2">{actions(true)}</div>}
					>
						{body()}
					</DrawerContent>
				</Drawer>
			}
		>
			<Modal open={props.open} onOpenChange={props.onOpenChange}>
				<ModalContent
					title="Open external link?"
					description={description()}
					footer={actions(false)}
				>
					{body()}
				</ModalContent>
			</Modal>
		</Show>
	);
};
