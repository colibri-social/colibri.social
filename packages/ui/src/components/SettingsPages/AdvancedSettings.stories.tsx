import { createSignal, type JSX } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import type { RecordExplorerChoice } from "../DeveloperMode/record-explorer";
import { AdvancedSettings, type UpdateState } from "./AdvancedSettings";
import { FEEDBACK_URL } from "./links";

type Args = {
	onRecordExplorerChange?: (explorer: RecordExplorerChoice) => void;
	onCustomExplorerTemplateSave?: (template: string) => void;
	onDeveloperModeChange?: (value: boolean) => void;
	onErrorReportsChange?: (enabled: boolean) => void;
	onDeleteAccount?: () => void;
	onCheck?: () => void;
	onRestart?: () => void;
};

const meta: Meta<Args> = {
	title: "Surfaces/Advanced settings",
	parameters: { viewport: { defaultViewport: "iphone" } },
};

export default meta;

type Story = StoryObj<Args>;

type Platform = "mobile" | "desktop";

const desktop = {
	viewport: {
		defaultViewport: "desktop",
		options: {
			desktop: {
				name: "Desktop",
				styles: { width: "1200px", height: "900px" },
				type: "desktop",
			},
		},
	},
};

const Frame = (props: { platform: Platform; children: JSX.Element }) => {
	return (
		<div
			data-frame={props.platform}
			class={
				props.platform === "mobile"
					? "w-[402px] max-w-full bg-background px-4 py-6"
					: "w-[720px] bg-background px-8 py-8"
			}
		>
			{props.children}
		</div>
	);
};

const frameOf = (canvasElement: HTMLElement) => {
	return canvasElement.querySelector<HTMLElement>(
		"[data-frame]",
	) as HTMLElement;
};

const AdvancedStory = (props: {
	platform: Platform;
	windowControls?: boolean;
	errorReports?: boolean;
	onDeveloperModeChange?: (value: boolean) => void;
	onErrorReportsChange?: (enabled: boolean) => void;
	onDeleteAccount?: () => void;
	onRecordExplorerChange?: (explorer: RecordExplorerChoice) => void;
	onCustomExplorerTemplateSave?: (template: string) => void;
}) => {
	const [developer, setDeveloper] = createSignal(false);
	const [explorer, setExplorer] = createSignal<RecordExplorerChoice>("pdsls");
	const [template, setTemplate] = createSignal("");

	const [errorReports, setErrorReports] = createSignal(
		props.errorReports ?? true,
	);

	const [reports, setReports] = createSignal(false);
	const [windowControls, setWindowControls] = createSignal(false);

	return (
		<Frame platform={props.platform}>
			<AdvancedSettings
				platform={props.platform}
				developerMode={developer()}
				onDeveloperModeChange={(value) => {
					setDeveloper(value);
					props.onDeveloperModeChange?.(value);
				}}
				recordExplorer={explorer()}
				onRecordExplorerChange={(value) => {
					setExplorer(value);
					props.onRecordExplorerChange?.(value);
				}}
				customExplorerTemplate={template()}
				onCustomExplorerTemplateSave={(value) => {
					setTemplate(value);
					props.onCustomExplorerTemplateSave?.(value);
				}}
				errorReports={errorReports()}
				onErrorReportsChange={(value) => {
					setErrorReports(value);
					props.onErrorReportsChange?.(value);
				}}
				includeAccountInReports={reports()}
				onIncludeAccountInReportsChange={setReports}
				systemWindowControls={
					props.windowControls ? windowControls() : undefined
				}
				onSystemWindowControlsChange={setWindowControls}
				onDeleteAccount={props.onDeleteAccount ?? fn()}
			/>
		</Frame>
	);
};

export const AdvancedMobile: Story = {
	render: (args) => (
		<AdvancedStory
			platform="mobile"
			onDeveloperModeChange={args.onDeveloperModeChange}
			onDeleteAccount={args.onDeleteAccount}
		/>
	),
	args: { onDeveloperModeChange: fn(), onDeleteAccount: fn() },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);

		await expect(canvas.queryByText("Use system window controls")).toBeNull();
		await expect(canvas.queryByText("Open records in")).toBeNull();

		const developer = canvas.getByRole("switch", { name: /Developer mode/ });

		await userEvent.click(developer);
		await expect(developer).toBeChecked();
		await expect(args.onDeveloperModeChange).toHaveBeenCalledWith(true);
		await expect(canvas.getByText("Open records in")).toBeVisible();
		await expect(canvas.getByText("Danger zone")).toBeVisible();

		await userEvent.click(
			canvas.getByRole("button", { name: "Delete my Colibri data" }),
		);

		await expect(args.onDeleteAccount).toHaveBeenCalledOnce();
		await expectNoLayoutIssues(frameOf(canvasElement));
	},
};

export const AdvancedErrorReportsOff: Story = {
	render: (args) => (
		<AdvancedStory
			platform="mobile"
			onErrorReportsChange={args.onErrorReportsChange}
		/>
	),
	args: { onErrorReportsChange: fn() },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const reports = canvas.getByRole("switch", { name: /Send error reports/ });

		await expect(reports).toBeChecked();

		await expect(
			canvas.getByRole("switch", { name: /Include my account/ }),
		).toBeVisible();

		await userEvent.click(reports);
		await expect(reports).not.toBeChecked();
		await expect(args.onErrorReportsChange).toHaveBeenCalledWith(false);

		await expect(
			canvas.queryByText("Include my account in error reports"),
		).toBeNull();

		await expectNoLayoutIssues(frameOf(canvasElement));
	},
};

export const AdvancedDesktop: Story = {
	parameters: desktop,
	render: () => <AdvancedStory platform="desktop" windowControls />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(
			canvas.getByRole("switch", { name: /Use system window controls/ }),
		).not.toBeChecked();

		await expectNoLayoutIssues(frameOf(canvasElement));
	},
};

export const AdvancedRecordExplorer: Story = {
	parameters: desktop,
	render: (args) => (
		<AdvancedStory
			platform="desktop"
			onRecordExplorerChange={args.onRecordExplorerChange}
			onCustomExplorerTemplateSave={args.onCustomExplorerTemplateSave}
		/>
	),
	args: { onRecordExplorerChange: fn(), onCustomExplorerTemplateSave: fn() },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);

		await userEvent.click(
			canvas.getByRole("switch", { name: /Developer mode/ }),
		);

		await userEvent.click(
			canvas.getByRole("button", { name: /Open records in/ }),
		);

		const listbox = await screen.findByRole("listbox");

		await userEvent.click(
			within(listbox).getByRole("option", { name: /atproto\.at/ }),
		);

		await waitFor(() =>
			expect(args.onRecordExplorerChange).toHaveBeenCalledWith("atprotoAt"),
		);

		await expect(
			canvas.getByRole("link", { name: "feedback board" }),
		).toHaveAttribute("href", FEEDBACK_URL);

		await expectNoLayoutIssues(frameOf(canvasElement));
	},
};

export const AdvancedCustomRecordExplorer: Story = {
	parameters: desktop,
	render: (args) => (
		<AdvancedStory
			platform="desktop"
			onRecordExplorerChange={args.onRecordExplorerChange}
			onCustomExplorerTemplateSave={args.onCustomExplorerTemplateSave}
		/>
	),
	args: { onRecordExplorerChange: fn(), onCustomExplorerTemplateSave: fn() },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);

		await userEvent.click(
			canvas.getByRole("switch", { name: /Developer mode/ }),
		);

		await userEvent.click(
			canvas.getByRole("button", { name: /Open records in/ }),
		);

		const listbox = await screen.findByRole("listbox");

		await userEvent.click(
			within(listbox).getByRole("option", { name: /Custom/ }),
		);

		await waitFor(() =>
			expect(args.onRecordExplorerChange).toHaveBeenCalledWith("custom"),
		);

		const field = await canvas.findByRole("textbox", {
			name: /Explorer link/,
		});

		await userEvent.type(field, "https://explorer.example/");
		await userEvent.click(canvas.getByRole("button", { name: "Save" }));
		await expect(canvas.getByText(/Add \{uri\}/)).toBeVisible();
		await expect(args.onCustomExplorerTemplateSave).not.toHaveBeenCalled();
		await userEvent.type(field, "{{uri:bare}");
		await userEvent.click(canvas.getByRole("button", { name: "Save" }));

		await expect(args.onCustomExplorerTemplateSave).toHaveBeenCalledWith(
			"https://explorer.example/{uri:bare}",
		);

		await expectNoLayoutIssues(frameOf(canvasElement));
	},
};

const UpdatesStory = (props: {
	initial: UpdateState;
	onCheck?: () => void;
	onRestart?: () => void;
}) => {
	const [state, setState] = createSignal<UpdateState>(props.initial);

	return (
		<Frame platform="desktop">
			<AdvancedSettings
				developerMode={false}
				updates={{
					version: "0.18.2",
					state: state(),
					onCheck: () => {
						props.onCheck?.();
						setState({ status: "ready", version: "0.18.3" });
					},
					onRestart: props.onRestart,
				}}
			/>
		</Frame>
	);
};

export const AdvancedUpdates: Story = {
	parameters: desktop,
	render: (args) => (
		<UpdatesStory
			initial={{ status: "idle" }}
			onCheck={args.onCheck}
			onRestart={args.onRestart}
		/>
	),
	args: { onCheck: fn(), onRestart: fn() },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);

		await expect(canvas.getByText("Version 0.18.2")).toBeVisible();
		await expect(canvas.getByText("Beta")).toBeVisible();

		await userEvent.click(
			canvas.getByRole("button", { name: "Check for updates" }),
		);

		await expect(args.onCheck).toHaveBeenCalledOnce();

		await expect(
			canvas.getByText("Version 0.18.3 is ready. Restart to finish."),
		).toBeVisible();

		await userEvent.click(
			canvas.getByRole("button", { name: "Restart to update" }),
		);

		await expect(args.onRestart).toHaveBeenCalledOnce();
		await expectNoLayoutIssues(frameOf(canvasElement));
	},
};

export const AdvancedUpdatesDownloading: Story = {
	parameters: desktop,
	render: () => (
		<UpdatesStory initial={{ status: "downloading", version: "0.18.3" }} />
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(
			canvas.getByRole("button", { name: "Check for updates" }),
		).toBeDisabled();

		await expectNoLayoutIssues(frameOf(canvasElement));
	},
};

export const AdvancedUpdatesHomebrew: Story = {
	parameters: desktop,
	render: () => (
		<UpdatesStory
			initial={{
				status: "managed",
				version: "0.18.3",
				command: "brew upgrade --cask colibri-social",
			}}
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(
			canvas.getByText("brew upgrade --cask colibri-social"),
		).toBeVisible();

		await expectNoLayoutIssues(frameOf(canvasElement));
	},
};

export const AdvancedUpdatesError: Story = {
	parameters: desktop,
	render: () => <UpdatesStory initial={{ status: "error" }} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(
			canvas.getByText(
				"Couldn't check for updates. Check your connection and try again.",
			),
		).toBeVisible();

		await expectNoLayoutIssues(frameOf(canvasElement));
	},
};
