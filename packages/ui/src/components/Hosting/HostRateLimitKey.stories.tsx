import { createSignal, type JSX } from "solid-js";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import {
	HostRateLimitKey,
	type RateLimitKeyFailure,
	type RateLimitKeyState,
} from "./HostRateLimitKey";

const meta = {
	title: "Surfaces/Space hosting/Rate limit key",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

type MockProps = {
	state: RateLimitKeyState;
	editing?: boolean;
	outcome?: "success" | RateLimitKeyFailure;
};

const desktop = { viewport: { defaultViewport: "reset" } };

const SPACE = "Night Owls";
const SERVER = "pds.nightowls.example.com";

const onSave = fn();
const onRemove = fn();

const wait = (ms: number) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

const Surface = (props: { children: JSX.Element }) => {
	return (
		<div class="flex min-h-dvh flex-col bg-popover p-4 text-foreground">
			{props.children}
		</div>
	);
};

const RateLimitKeyMock = (props: MockProps) => {
	const [state, setState] = createSignal(props.state);
	const [editing, setEditing] = createSignal(props.editing ?? false);
	const [busy, setBusy] = createSignal(false);
	const [failure, setFailure] = createSignal<RateLimitKeyFailure>();

	const save = async (key: string) => {
		onSave(key);
		setFailure(undefined);
		setBusy(true);

		await wait(400);

		setBusy(false);

		const outcome = props.outcome ?? "success";

		if (outcome !== "success") {
			setFailure(outcome);

			return;
		}

		setState("active");
		setEditing(false);
	};

	const remove = async () => {
		onRemove();
		setBusy(true);

		await wait(400);

		setBusy(false);
		setState("none");
	};

	return (
		<Surface>
			<HostRateLimitKey
				state={state()}
				spaceName={SPACE}
				server={SERVER}
				addedBy={state() === "none" ? undefined : "louis.example.com"}
				addedOn={state() === "none" ? undefined : "Dec 5, 2026"}
				rejectedOn={state() === "rejected" ? "Dec 9, 2026" : undefined}
				editing={editing()}
				busy={busy()}
				failure={failure()}
				onEdit={() => setEditing(true)}
				onCancel={() => {
					setEditing(false);
					setFailure(undefined);
				}}
				onSave={(key) => void save(key)}
				onRemove={() => void remove()}
			/>
		</Surface>
	);
};

const submitKey = async (canvasElement: HTMLElement, key: string) => {
	const canvas = within(canvasElement);

	await userEvent.type(canvas.getByLabelText("Bypass key"), key);
	await userEvent.click(canvas.getByRole("button", { name: "Save key" }));
};

export const NoKey: Story = {
	render: () => <RateLimitKeyMock state="none" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(
			canvas.getByText(/add its bypass key so Night Owls skips/),
		).toBeVisible();

		await expect(
			canvas.queryByRole("button", { name: "Remove key" }),
		).toBeNull();

		await expectNoLayoutIssues(canvasElement);
	},
};

export const AddKey: Story = {
	render: () => <RateLimitKeyMock state="none" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(canvas.getByRole("button", { name: "Add key" }));

		const field = canvas.getByLabelText("Bypass key");

		await waitFor(() => expect(field).toHaveFocus());
		await expect(field).toHaveAttribute("type", "password");

		await userEvent.click(canvas.getByRole("button", { name: "Save key" }));
		await expect(canvas.getByText("Enter the key.")).toBeVisible();
		await expect(field).toHaveFocus();

		await submitKey(canvasElement, "  s3cret-bypass  ");
		await expect(onSave).toHaveBeenLastCalledWith("s3cret-bypass");

		await waitFor(() => expect(canvas.getByText("Active")).toBeVisible());
		await expectNoLayoutIssues(canvasElement);
	},
};

export const Editing: Story = {
	parameters: desktop,
	render: () => <RateLimitKeyMock state="none" editing />,
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/The value of PDS_RATE_LIMIT_BYPASS_KEY/),
		).toBeVisible();

		await expectNoLayoutIssues(canvasElement);
	},
};

const failureStory = (outcome: RateLimitKeyFailure, message: RegExp): Story => {
	return {
		render: () => <RateLimitKeyMock state="none" editing outcome={outcome} />,
		play: async ({ canvasElement }) => {
			const canvas = within(canvasElement);

			await submitKey(canvasElement, "wrong-key");
			await waitFor(() => expect(canvas.getByText(message)).toBeVisible());

			await userEvent.type(canvas.getByLabelText("Bypass key"), "x");
			await expect(canvas.queryByText(message)).toBeNull();
			await expectNoLayoutIssues(canvasElement);
		},
	};
};

export const KeyRejected = failureStory(
	"keyRejected",
	/didn't accept this key/,
);

export const RateLimitsOff = failureStory(
	"rateLimitsOff",
	/has rate limits turned off/,
);

export const ServerUnreachable = failureStory(
	"unreachable",
	/couldn't reach pds\.nightowls\.example\.com/,
);

export const SaveFailed = failureStory("failed", /couldn't save the key/);

export const Active: Story = {
	parameters: desktop,
	render: () => <RateLimitKeyMock state="active" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(canvas.getByText("@louis.example.com")).toBeVisible();

		await expect(
			canvas.getByRole("button", { name: "Replace key" }),
		).toBeVisible();

		await expectNoLayoutIssues(canvasElement);
	},
};

export const RemoveKey: Story = {
	render: () => <RateLimitKeyMock state="active" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(canvas.getByRole("button", { name: "Remove key" }));
		await expect(onRemove).toHaveBeenCalled();

		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Add key" })).toBeVisible(),
		);

		await expectNoLayoutIssues(canvasElement);
	},
};

export const StoppedWorking: Story = {
	render: () => <RateLimitKeyMock state="rejected" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(canvas.getByRole("alert")).toHaveTextContent(
			"stopped accepting the key",
		);

		await expect(canvas.getByText("Stopped working")).toBeVisible();

		await expect(
			canvas.getByRole("button", { name: "Add new key" }),
		).toBeVisible();

		await expectNoLayoutIssues(canvasElement);
	},
};
