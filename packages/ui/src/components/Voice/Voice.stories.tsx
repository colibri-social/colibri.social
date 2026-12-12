/// <reference path="../../gifenc.d.ts" />
import { GIFEncoder } from "gifenc";
import { createSignal, For, type JSX, onCleanup } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectFocusRingVisible } from "../../foundations/focus-ring-test";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { HapticsProvider } from "../../utils/haptics";
import { storyImages } from "../Banner/story-images";
import {
	CALL_PERMISSION_COPY,
	CallControls,
	type CallMediaState,
} from "./CallControls";
import { CallScreen } from "./CallScreen";
import type { VoiceParticipant } from "./shared";
import {
	type FloatingCorner,
	VoiceFloatingWindow,
} from "./VoiceFloatingWindow";
import {
	DEFAULT_VOICE_STRIP_HEIGHT,
	MAX_VOICE_STRIP_HEIGHT,
	MIN_VOICE_STRIP_HEIGHT,
	VOICE_STRIP_COPY,
	VoiceGrid,
	VoiceTile,
	type VoiceTileData,
	voiceGridColumns,
	voiceGridFit,
} from "./VoiceGrid";
import {
	VoiceDrawer,
	VoiceJoinActions,
	VoiceJoinDrawer,
	VoiceJoinPanel,
	VoiceJoinPrompt,
	VoiceJoinRoster,
	VoiceParticipantRow,
	VoiceSheetHeader,
	VoiceStage,
} from "./VoiceJoin";
import {
	VoiceParticipantRowSkeleton,
	VoiceStatusPanelSkeleton,
	VoiceTileSkeleton,
} from "./VoiceSkeletons";
import {
	type VoiceConnectionQuality,
	type VoiceConnectionState,
	VoiceStatusPanel,
} from "./VoiceStatusPanel";

const meta = {
	title: "Voice/Call",
	parameters: { viewport: { defaultViewport: "iphone" }, layout: "fullscreen" },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const haptics = {
	impact: fn(),
	selection: fn(),
	notification: fn(),
};

const Screen = (props: { children: JSX.Element; class?: string }) => {
	return (
		<HapticsProvider haptics={haptics}>
			<div
				class={
					props.class ??
					"flex min-h-dvh flex-col gap-6 bg-popover p-4 text-foreground"
				}
			>
				{props.children}
			</div>
		</HapticsProvider>
	);
};

const Label = (props: { children: JSX.Element }) => {
	return (
		<p class="m-0 text-sm font-medium text-muted-foreground">
			{props.children}
		</p>
	);
};

const people: VoiceParticipant[] = [
	{
		id: "lou",
		name: "Lou",
		avatarSrc: storyImages.violetIcon(),
		color: "linear-gradient(135deg, #9c66ff, #5b21b6)",
		presence: "online",
		speaking: true,
	},
	{
		id: "lis",
		name: "Lis",
		avatarSrc: storyImages.tealIcon(),
		presence: "online",
		muted: true,
	},
	{
		id: "tim",
		name: "Tim",
		avatarSrc: storyImages.amberIcon(),
		presence: "idle",
		deafened: true,
		muted: true,
	},
	{ id: "kris", name: "Kris", presence: "online", serverMuted: true },
	{ id: "ana", name: "Ana", color: "#0f766e", presence: "online" },
	{ id: "ben", name: "Ben", color: "#7c2d12", presence: "dnd" },
	{ id: "cam", name: "Cam", presence: "online", speaking: true },
];

const fakeCamera = (label: string, hue: number) => {
	const canvas = document.createElement("canvas");

	canvas.width = 320;
	canvas.height = 180;

	const context = canvas.getContext("2d");
	let frame = 0;
	let raf = 0;

	const draw = () => {
		if (!context) return;

		frame += 1;

		const gradient = context.createLinearGradient(0, 0, 320, 180);

		gradient.addColorStop(0, `hsl(${(hue + frame) % 360} 70% 45%)`);
		gradient.addColorStop(1, `hsl(${(hue + frame + 60) % 360} 70% 25%)`);
		context.fillStyle = gradient;
		context.fillRect(0, 0, 320, 180);
		context.fillStyle = "rgba(255,255,255,0.9)";
		context.font = "600 20px sans-serif";
		context.fillText(label, 16, 32);
		raf = requestAnimationFrame(draw);
	};

	draw();

	const stream = canvas.captureStream(24);

	onCleanup(() => {
		cancelAnimationFrame(raf);

		for (const track of stream.getTracks()) track.stop();
	});

	return stream;
};

const toggles = {
	mute: fn(),
	deafen: fn(),
	camera: fn(),
	screen: fn(),
	chat: fn(),
	leave: fn(),
};

const ControlsDemo = () => {
	const [muted, setMuted] = createSignal(false);
	const [deafened, setDeafened] = createSignal(false);
	const [cameraOn, setCameraOn] = createSignal(false);
	const [sharing, setSharing] = createSignal(false);

	return (
		<Screen>
			<Label>Interactive</Label>
			<div data-testid="live-controls">
				<CallControls
					muted={muted()}
					deafened={deafened()}
					cameraOn={cameraOn()}
					screenSharing={sharing()}
					onToggleMute={() => {
						toggles.mute();
						setMuted((value) => !value);
					}}
					onToggleDeafen={() => {
						toggles.deafen();
						setDeafened((value) => !value);
					}}
					onToggleCamera={() => {
						toggles.camera();
						setCameraOn((value) => !value);
					}}
					onOpenChat={toggles.chat}
					onLeave={toggles.leave}
				/>
			</div>
			<Label>Desktop size with screen share</Label>
			<CallControls
				size="lg"
				onToggleMute={() => {}}
				onToggleDeafen={() => {}}
				onToggleCamera={() => {}}
				onToggleScreenShare={() => setSharing((value) => !value)}
				screenSharing={sharing()}
				onLeave={() => {}}
			/>
			<Label>Camera starting</Label>
			<div data-testid="pending-controls">
				<CallControls
					cameraOn
					cameraPending
					onToggleMute={() => {}}
					onToggleDeafen={() => {}}
					onToggleCamera={toggles.camera}
					onLeave={() => {}}
				/>
			</div>
			<Label>Moderator muted and deafened</Label>
			<div data-testid="server-controls">
				<CallControls
					serverMuted
					serverDeafened
					onToggleMute={() => {}}
					onToggleDeafen={() => {}}
					onLeave={() => {}}
				/>
			</div>
			<Label>No microphone</Label>
			<div data-testid="no-mic-controls">
				<CallControls
					micMissing
					onToggleMute={toggles.mute}
					onToggleDeafen={() => {}}
					onLeave={() => {}}
				/>
			</div>
		</Screen>
	);
};

export const Controls: Story = {
	render: () => <ControlsDemo />,
	play: async ({ canvasElement }) => {
		haptics.selection.mockClear();
		toggles.mute.mockClear();

		const live = within(within(canvasElement).getByTestId("live-controls"));
		const mute = live.getByRole("button", { name: "Mute" });

		await expect(mute).toHaveAttribute("aria-pressed", "false");

		await expect(mute.querySelector("[data-slashed]")).toHaveAttribute(
			"data-slashed",
			"off",
		);

		await userEvent.click(mute);

		const unmute = live.getByRole("button", { name: "Unmute" });

		await expect(unmute).toHaveAttribute("aria-pressed", "true");

		await expect(unmute.querySelector("[data-slashed]")).toHaveAttribute(
			"data-slashed",
			"on",
		);

		await expect(toggles.mute).toHaveBeenCalledTimes(1);
		await expect(haptics.selection).toHaveBeenCalledTimes(1);

		const deafen = live.getByRole("button", { name: "Deafen" });

		await userEvent.click(deafen);

		await expect(
			live.getByRole("button", { name: "Undeafen" }),
		).toHaveAttribute("aria-pressed", "true");

		await userEvent.click(live.getByRole("button", { name: "Turn on camera" }));

		await expect(
			live.getByRole("button", { name: "Turn off camera" }),
		).toHaveAttribute("aria-pressed", "true");

		const pending = within(
			within(canvasElement).getByTestId("pending-controls"),
		);

		const starting = pending.getByRole("button", { name: "Turn off camera" });

		await expect(starting).toHaveAttribute("aria-busy", "true");
		await expect(starting).toHaveAttribute("aria-disabled", "true");

		const cameraToggles = toggles.camera.mock.calls.length;

		await userEvent.click(starting);
		await expect(toggles.camera).toHaveBeenCalledTimes(cameraToggles);

		const server = within(within(canvasElement).getByTestId("server-controls"));

		const serverMic = server.getByRole("button", {
			name: "Muted by a moderator",
		});

		await expect(serverMic).toHaveAttribute("aria-disabled", "true");
		await expect(serverMic).toHaveAttribute("data-tone", "server");

		const serverDeafen = server.getByRole("button", {
			name: "Deafened by a moderator",
		});

		await expect(serverDeafen).toHaveAttribute("aria-disabled", "true");

		const selectionsBefore = haptics.selection.mock.calls.length;

		await userEvent.click(serverMic);
		await expect(haptics.selection).toHaveBeenCalledTimes(selectionsBefore);
		await userEvent.hover(serverMic);

		await waitFor(
			() =>
				expect(screen.getByRole("tooltip")).toHaveTextContent(
					"A moderator muted you. Your mic stays muted until they lift it.",
				),
			{ timeout: 3000 },
		);

		await userEvent.unhover(serverMic);
		await userEvent.hover(serverDeafen);

		await waitFor(
			() =>
				expect(screen.getByRole("tooltip")).toHaveTextContent(
					"A moderator deafened you. You stay deafened until they lift it.",
				),
			{ timeout: 2000 },
		);

		await userEvent.unhover(serverDeafen);

		const noMic = within(within(canvasElement).getByTestId("no-mic-controls"));
		const missingMic = noMic.getByRole("button", { name: "No microphone" });

		await expect(missingMic).toHaveAttribute("aria-disabled", "true");

		const mutesBefore = toggles.mute.mock.calls.length;

		await userEvent.click(missingMic);
		await expect(toggles.mute).toHaveBeenCalledTimes(mutesBefore);
		await userEvent.hover(missingMic);

		await waitFor(
			() =>
				expect(screen.getByRole("tooltip")).toHaveTextContent(
					"Colibri can't find a microphone. Plug one in and join the call again to talk.",
				),
			{ timeout: 3000 },
		);

		await userEvent.unhover(missingMic);
	},
};

const tilesFor = (count: number, withCamera = false): VoiceTileData[] => {
	return people.slice(0, count).map((person, index) => ({
		...person,
		stream:
			withCamera && index === 1
				? fakeCamera(`${person.name} camera`, 200)
				: undefined,
	}));
};

const GridFrame = (props: { count: number; camera?: boolean }) => {
	return (
		<section
			aria-label={`${props.count} participants`}
			data-testid={`grid-${props.count}`}
			class="flex flex-col gap-2"
		>
			<Label>{`${props.count} ${props.count === 1 ? "participant" : "participants"}`}</Label>
			<div class="h-64 rounded-surface border border-border bg-background p-3">
				<VoiceGrid tiles={tilesFor(props.count, props.camera)} />
			</div>
		</section>
	);
};

export const Grid: Story = {
	render: () => (
		<Screen>
			<GridFrame count={1} />
			<GridFrame count={2} camera />
			<GridFrame count={4} />
			<GridFrame count={7} />
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		for (const count of [1, 2, 4, 7]) {
			const grid = canvas
				.getByTestId(`grid-${count}`)
				.querySelector("[data-voice-grid]") as HTMLElement;

			const area = grid.querySelector("[data-voice-tiles]") as HTMLElement;
			const style = getComputedStyle(area);

			const inner = {
				width:
					area.clientWidth -
					Number.parseFloat(style.paddingLeft) -
					Number.parseFloat(style.paddingRight),
				height:
					area.clientHeight -
					Number.parseFloat(style.paddingTop) -
					Number.parseFloat(style.paddingBottom),
			};

			const expected = voiceGridFit({
				count,
				gap: 12,
				ratio: 16 / 9,
				...inner,
			});

			await waitFor(() =>
				expect(grid).toHaveAttribute("data-columns", String(expected)),
			);

			await expect(grid.querySelectorAll("[data-voice-tile]").length).toBe(
				count,
			);
		}

		await expect(voiceGridColumns(1)).toBe(1);
		await expect(voiceGridColumns(6)).toBe(2);
		await expect(voiceGridColumns(7)).toBe(3);

		const four = canvas.getByTestId("grid-4");
		const lou = within(four).getByRole("figure", { name: "Lou, speaking" });

		await expect(lou).toHaveAttribute("data-speaking");

		await expect(
			within(four).getByRole("figure", { name: "Lis" }),
		).not.toHaveAttribute("data-speaking");

		await waitFor(() => {
			const tile = lou.getBoundingClientRect();

			expect(Math.round((tile.width / tile.height) * 9)).toBe(16);
		});

		const camera = canvas
			.getByTestId("grid-2")
			.querySelector("video[data-video-surface]");

		await expect(camera).not.toBeNull();
	},
};

const StageFrame = (props: { testId: string; class: string }) => {
	return (
		<div
			data-testid={props.testId}
			class={`rounded-surface border border-border bg-background p-3 ${props.class}`}
		>
			<VoiceGrid tiles={tilesFor(3)} />
		</div>
	);
};

const tileTopsIn = (frame: HTMLElement) => {
	return Array.from(
		frame.querySelectorAll<HTMLElement>("[data-voice-tile]"),
	).map((tile) => Math.round(tile.getBoundingClientRect().top));
};

export const TallStage: Story = {
	render: () => (
		<Screen>
			<StageFrame testId="tall-stage" class="h-[900px] w-120" />
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const frame = within(canvasElement).getByTestId("tall-stage");
		const grid = frame.querySelector("[data-voice-grid]") as HTMLElement;

		await waitFor(() => expect(grid).toHaveAttribute("data-columns", "1"));

		await waitFor(() => {
			const [first, second, third] = tileTopsIn(frame);

			expect(second).toBeGreaterThan(first as number);
			expect(third).toBeGreaterThan(second as number);
		});

		await expectNoLayoutIssues(frame);
	},
};

export const WideStage: Story = {
	render: () => (
		<Screen>
			<StageFrame testId="wide-stage" class="h-28 w-90" />
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const frame = within(canvasElement).getByTestId("wide-stage");
		const grid = frame.querySelector("[data-voice-grid]") as HTMLElement;

		await waitFor(() => expect(grid).toHaveAttribute("data-columns", "3"));

		await waitFor(() => {
			const [first, ...rest] = tileTopsIn(frame);

			for (const top of rest) expect(top).toBe(first);
		});

		await expectNoLayoutIssues(frame);
	},
};

const ResizableStageDemo = () => {
	const [count, setCount] = createSignal(3);

	return (
		<Screen>
			<label class="flex items-center gap-3 text-sm text-foreground">
				{`${count()} ${count() === 1 ? "participant" : "participants"}`}
				<input
					type="range"
					min="1"
					max={String(people.length)}
					value={count()}
					onInput={(event) => setCount(Number(event.currentTarget.value))}
				/>
			</label>
			<div
				data-testid="resizable-stage"
				class="h-[480px] w-[720px] min-h-40 min-w-40 max-w-full resize overflow-hidden rounded-surface border border-border bg-background p-3"
			>
				<VoiceGrid tiles={tilesFor(count())} />
			</div>
		</Screen>
	);
};

export const ResizableStage: Story = {
	render: () => <ResizableStageDemo />,
	play: async ({ canvasElement }) => {
		const frame = within(canvasElement).getByTestId("resizable-stage");
		const grid = frame.querySelector("[data-voice-grid]") as HTMLElement;

		await waitFor(() => expect(grid).toHaveAttribute("data-columns", "2"));

		frame.style.width = "360px";
		frame.style.height = "900px";

		await waitFor(() => expect(grid).toHaveAttribute("data-columns", "1"));

		frame.style.width = "";
		frame.style.height = "";
	},
};

const JoinReflowDemo = () => {
	const [count, setCount] = createSignal(4);
	const camera = fakeCamera("Moving camera", 120);

	const tiles = (): VoiceTileData[] => {
		return people
			.slice(0, count())
			.map((person, index) =>
				index === 2 ? { ...person, stream: camera } : person,
			);
	};

	return (
		<Screen>
			<button type="button" onClick={() => setCount(7)}>
				Three people join
			</button>
			<div
				data-testid="reflow-grid"
				class="h-80 w-160 rounded-surface border border-border bg-background p-3"
			>
				<VoiceGrid tiles={tiles()} />
			</div>
		</Screen>
	);
};

export const KeepsVideoWhenRowsReflow: Story = {
	render: () => <JoinReflowDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const grid = canvas
			.getByTestId("reflow-grid")
			.querySelector("[data-voice-grid]") as HTMLElement;

		const tileTops = () => {
			return Array.from(
				grid.querySelectorAll<HTMLElement>("[data-voice-tile]"),
			).map((tile) => Math.round(tile.getBoundingClientRect().top));
		};

		await waitFor(() => expect(grid.querySelector("video")).not.toBeNull());

		const before = grid.querySelector("video");

		await waitFor(() => {
			const tops = tileTops();

			expect(tops[2]).toBeGreaterThan(tops[0] as number);
		});

		await userEvent.click(
			canvas.getByRole("button", { name: "Three people join" }),
		);

		await waitFor(() =>
			expect(grid.querySelectorAll("[data-voice-tile]").length).toBe(7),
		);

		await expect(grid).toHaveAttribute("data-columns", "3");
		await expect(grid.querySelector("video")).toBe(before);

		await waitFor(() => {
			const tops = tileTops();

			expect(tops[2]).toBe(tops[0]);
			expect(tops[3]).toBeGreaterThan(tops[0] as number);
			expect(tops[6]).toBeGreaterThan(tops[3] as number);
		});

		await expectNoLayoutIssues(grid);
	},
};

const FocusDemo = () => {
	const [focused, setFocused] = createSignal<string | null>(null);
	const tiles = tilesFor(4);

	return (
		<Screen>
			<div class="h-96 rounded-surface border border-border bg-background p-3">
				<VoiceGrid
					tiles={tiles}
					focusedKey={focused()}
					onFocusChange={setFocused}
				/>
			</div>
		</Screen>
	);
};

export const FocusTile: Story = {
	render: () => <FocusDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(
			canvas.getByRole("button", { name: /^Lis\b(?!.*focused)/ }),
		);

		const focused = canvas.getByRole("button", { name: /^Lis\b.*focused/ });

		await expect(focused).toHaveAttribute("aria-pressed", "true");

		await expect(
			canvasElement.querySelectorAll("[data-voice-slot='strip']").length,
		).toBe(3);

		await waitFor(() => expectNoLayoutIssues(focused));
		await userEvent.click(focused);

		await expect(
			canvas.getByRole("button", { name: /^Lis\b(?!.*focused)/ }),
		).toHaveAttribute("aria-pressed", "false");

		await expectNoLayoutIssues(canvasElement);
	},
};

export const StripFocusRing: Story = {
	render: () => <FocusDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(
			canvas.getByRole("button", { name: /^Lis\b(?!.*focused)/ }),
		);

		const first = canvasElement.querySelector(
			"[data-voice-slot='strip']",
		) as HTMLElement;

		await expectFocusRingVisible(first);
		await expectNoLayoutIssues(first);

		await expectNoLayoutIssues(
			canvasElement.querySelector("[data-voice-slot='focused']") as HTMLElement,
		);
	},
};

const videoSurfaces = (root: HTMLElement) => {
	return new Map(
		Array.from(
			root.querySelectorAll<HTMLVideoElement>("video[data-video-surface]"),
		).map((video) => [video.srcObject, video]),
	);
};

const expectSameSurfaces = async (
	root: HTMLElement,
	before: Map<MediaProvider | null, HTMLVideoElement>,
) => {
	const after = videoSurfaces(root);

	await expect(after.size).toBe(before.size);

	for (const [stream, video] of before) {
		await expect(after.get(stream)).toBe(video);
		await expect(video.isConnected).toBe(true);
	}
};

const SwitchFocusDemo = () => {
	const [focused, setFocused] = createSignal<string | null>(null);

	const tiles: VoiceTileData[] = people.slice(0, 5).map((person, index) => ({
		...person,
		stream:
			index % 2 === 0
				? fakeCamera(`${person.name} camera`, 40 + index * 60)
				: undefined,
	}));

	return (
		<Screen>
			<output data-testid="focused-key">{focused() ?? "none"}</output>
			<div
				data-testid="switch-focus"
				class="h-[300px] w-[360px] overflow-hidden bg-background"
			>
				<VoiceGrid
					tiles={tiles}
					focusedKey={focused()}
					onFocusChange={setFocused}
				/>
			</div>
		</Screen>
	);
};

export const FocusKeepsVideo: Story = {
	name: "Focus keeps video",
	render: () => <SwitchFocusDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const frame = canvas.getByTestId("switch-focus");
		const focusedKey = canvas.getByTestId("focused-key");
		const area = frame.querySelector("[data-voice-tiles]") as HTMLElement;

		const tile = (name: string) => {
			return within(frame).getByRole("button", {
				name: new RegExp(`^${name}\\b`),
			});
		};

		await waitFor(() => expect(videoSurfaces(frame).size).toBe(3));

		const before = videoSurfaces(frame);

		await userEvent.click(tile("Lou"));
		await expect(focusedKey).toHaveTextContent("p:lou");
		await expect(tile("Lou")).toHaveAttribute("data-voice-slot", "focused");
		await expectSameSurfaces(frame, before);

		await userEvent.click(tile("Tim"));
		await expect(focusedKey).toHaveTextContent("p:tim");
		await expect(tile("Lou")).toHaveAttribute("data-voice-slot", "strip");
		await expect(tile("Tim")).toHaveAttribute("data-voice-slot", "focused");
		await expectSameSurfaces(frame, before);

		await userEvent.click(tile("Lis"));
		await expect(focusedKey).toHaveTextContent("p:lis");
		await expectSameSurfaces(frame, before);

		await waitFor(() =>
			expect(area.scrollWidth).toBeGreaterThan(area.clientWidth),
		);

		const focusedLeft = () => {
			return tile("Lis").getBoundingClientRect().left;
		};

		const firstStripLeft = () => {
			return tile("Lou").getBoundingClientRect().left;
		};

		const pinned = focusedLeft();
		const stripStart = firstStripLeft();

		area.scrollLeft = 120;

		await waitFor(() =>
			expect(firstStripLeft()).toBeCloseTo(stripStart - 120, 0),
		);

		await expect(focusedLeft()).toBeCloseTo(pinned, 0);
		area.scrollLeft = 0;

		await userEvent.click(tile("Lis"));
		await expect(focusedKey).toHaveTextContent("none");

		await expect(frame.querySelector("[data-voice-grid]")).toHaveAttribute(
			"data-columns",
		);

		await expectSameSurfaces(frame, before);
		await expectNoLayoutIssues(frame);
	},
};

const stripCommit = fn();
const videoSizes = fn();

const lastView = (key: string) => {
	return videoSizes.mock.calls.filter((call) => call[0] === key).at(-1)?.[1];
};

const FocusResizeDemo = () => {
	const [focused, setFocused] = createSignal<string | null>("p:lou");

	const [stripHeight, setStripHeight] = createSignal(
		DEFAULT_VOICE_STRIP_HEIGHT,
	);

	const [stripHidden, setStripHidden] = createSignal(false);

	const tiles: VoiceTileData[] = people.slice(0, 6).map((person, index) => ({
		...person,
		stream:
			index === 0 || index === 2 || index === 4
				? fakeCamera(`${person.name} camera`, 20 + index * 50)
				: undefined,
	}));

	return (
		<Screen class="flex h-dvh flex-col gap-3 bg-popover p-4 text-foreground">
			<p class="m-0 text-sm text-muted-foreground">
				Drag the bottom edge of the big tile to resize the row of people.
				<output data-testid="strip-height" class="ml-2 font-semibold">
					{stripHidden() ? "Row hidden" : `Row height ${stripHeight()}px`}
				</output>
			</p>
			<div
				data-testid="focus-resize"
				class="min-h-0 flex-1 rounded-surface border border-border bg-background p-3"
			>
				<VoiceGrid
					portrait={false}
					tiles={tiles}
					focusedKey={focused()}
					onFocusChange={setFocused}
					stripHeight={stripHeight()}
					onStripHeightChange={setStripHeight}
					onStripHeightCommit={stripCommit}
					stripHidden={stripHidden()}
					onStripHiddenChange={setStripHidden}
					onVideoSize={videoSizes}
				/>
			</div>
		</Screen>
	);
};

const dragPointer = (target: EventTarget, type: string, clientY: number) => {
	return target.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			composed: true,
			pointerId: 1,
			pointerType: "mouse",
			isPrimary: true,
			button: 0,
			buttons: type === "pointerup" ? 0 : 1,
			clientX: 200,
			clientY,
		}),
	);
};

export const FocusResize: Story = {
	name: "Focus resize",
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => <FocusResizeDemo />,
	play: async ({ canvasElement }) => {
		stripCommit.mockClear();

		const canvas = within(canvasElement);
		const frame = canvas.getByTestId("focus-resize");

		await waitFor(() => {
			const height = (
				frame.querySelector("[data-voice-slot='focused']") as HTMLElement
			).clientHeight;

			expect(lastView("p:lou")).toEqual({ height, visible: true });
			expect(lastView("p:tim")?.visible).toBe(true);
		});

		await expect(lastView("p:lis")).toBeUndefined();

		const readout = canvas.getByTestId("strip-height");
		const area = frame.querySelector("[data-voice-tiles]") as HTMLElement;

		const resizer = () => {
			return canvas.queryByRole("separator", { name: VOICE_STRIP_COPY.resize });
		};

		const handle = await waitFor(() => {
			const found = resizer();

			if (!found) throw new Error("missing strip resizer");

			return found;
		});

		const focusedTile = () => {
			return frame.querySelector("[data-voice-slot='focused']") as HTMLElement;
		};

		const stripTiles = () => {
			return Array.from(
				frame.querySelectorAll<HTMLElement>("[data-voice-slot='strip']"),
			);
		};

		const value = () => {
			return Number(handle.getAttribute("aria-valuenow"));
		};

		const root = document.documentElement.style;
		const padding = Number.parseFloat(getComputedStyle(area).paddingTop);

		const limit = Math.min(
			MAX_VOICE_STRIP_HEIGHT,
			Math.floor((area.clientHeight - padding * 2 - 12) / 2),
		);

		await expect(handle).toHaveAttribute("aria-orientation", "horizontal");

		await expect(handle).toHaveAttribute(
			"aria-valuemin",
			String(MIN_VOICE_STRIP_HEIGHT),
		);

		await expect(handle).toHaveAttribute(
			"aria-valuemax",
			String(MAX_VOICE_STRIP_HEIGHT),
		);

		await expect(getComputedStyle(handle).cursor).toBe("row-resize");
		await expect(readout).toHaveTextContent("Row height 88px");

		await waitFor(() => {
			const box = handle.getBoundingClientRect();
			const bottom = focusedTile().getBoundingClientRect().bottom;

			expect(Math.abs(box.top + box.height / 2 - bottom)).toBeLessThanOrEqual(
				0.5,
			);
		});

		handle.focus();
		await userEvent.keyboard("{ArrowUp}");
		await expect(value()).toBe(DEFAULT_VOICE_STRIP_HEIGHT + 16);

		await expect(stripCommit).toHaveBeenLastCalledWith(
			DEFAULT_VOICE_STRIP_HEIGHT + 16,
		);

		await userEvent.keyboard("{ArrowDown}{ArrowDown}");
		await expect(value()).toBe(DEFAULT_VOICE_STRIP_HEIGHT - 16);

		for (let step = 0; step < 4; step++) {
			await userEvent.keyboard("{ArrowDown}");
		}

		await expect(value()).toBe(MIN_VOICE_STRIP_HEIGHT);

		for (let step = 0; step < 20; step++) await userEvent.keyboard("{ArrowUp}");

		await expect(value()).toBe(limit);
		await userEvent.keyboard("{Home}");
		await expect(value()).toBe(DEFAULT_VOICE_STRIP_HEIGHT);
		handle.blur();

		stripCommit.mockClear();

		const startY = focusedTile().getBoundingClientRect().bottom;

		dragPointer(handle, "pointerdown", startY);
		await expect(handle).toHaveAttribute("data-resizing");
		await expect(root.userSelect).toBe("none");
		await expect(root.cursor).toBe("row-resize");

		for (let offset = 1; offset <= 30; offset++) {
			dragPointer(window, "pointermove", startY - offset);
		}

		await expect(value()).toBe(DEFAULT_VOICE_STRIP_HEIGHT + 30);
		await expect(stripCommit).not.toHaveBeenCalled();
		dragPointer(window, "pointermove", startY + 400);
		await expect(value()).toBe(MIN_VOICE_STRIP_HEIGHT);
		dragPointer(window, "pointermove", startY - 1000);
		await expect(value()).toBe(limit);
		dragPointer(window, "pointermove", startY - 40);
		dragPointer(window, "pointerup", startY - 40);
		await expect(stripCommit).toHaveBeenCalledTimes(1);

		await expect(stripCommit).toHaveBeenLastCalledWith(
			DEFAULT_VOICE_STRIP_HEIGHT + 40,
		);

		await expect(handle).not.toHaveAttribute("data-resizing");
		await expect(root.userSelect).toBe("");

		await expect(readout).toHaveTextContent(
			`Row height ${DEFAULT_VOICE_STRIP_HEIGHT + 40}px`,
		);

		await waitFor(() => {
			const focusedBox = focusedTile().getBoundingClientRect();

			for (const tile of stripTiles()) {
				const box = tile.getBoundingClientRect();

				expect(Math.round(box.height)).toBe(DEFAULT_VOICE_STRIP_HEIGHT + 40);
				expect(Math.round(box.top - focusedBox.bottom)).toBe(12);
			}
		});

		stripCommit.mockClear();

		const dragFrom = focusedTile().getBoundingClientRect().bottom;

		dragPointer(handle, "pointerdown", dragFrom);
		dragPointer(window, "pointermove", dragFrom + 20);
		await expect(value()).toBe(DEFAULT_VOICE_STRIP_HEIGHT + 20);
		await userEvent.keyboard("{Escape}");
		await expect(value()).toBe(DEFAULT_VOICE_STRIP_HEIGHT + 40);
		await expect(handle).not.toHaveAttribute("data-resizing");
		await expect(stripCommit).not.toHaveBeenCalled();

		handle.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
		await expect(value()).toBe(DEFAULT_VOICE_STRIP_HEIGHT);

		await expect(stripCommit).toHaveBeenLastCalledWith(
			DEFAULT_VOICE_STRIP_HEIGHT,
		);

		await expectNoLayoutIssues(frame);

		const shownHeight = focusedTile().getBoundingClientRect().height;

		await userEvent.click(
			canvas.getByRole("button", { name: VOICE_STRIP_COPY.hide }),
		);

		await expect(readout).toHaveTextContent("Row hidden");
		await expect(resizer()).toBeNull();

		await waitFor(() =>
			expect(lastView("p:tim")).toEqual({ height: 0, visible: false }),
		);

		const keys = new Set(videoSizes.mock.calls.map((call) => call[0]));

		for (const key of keys) {
			const views = videoSizes.mock.calls
				.filter((call) => call[0] === key)
				.map((call) => JSON.stringify(call[1]));

			for (let index = 1; index < views.length; index++) {
				await expect(views[index]).not.toBe(views[index - 1]);
			}
		}

		for (const tile of stripTiles()) {
			await expect(tile.getBoundingClientRect().height).toBe(0);
		}

		await waitFor(() => {
			const width = area.clientWidth - padding * 2;
			const height = area.clientHeight - padding * 2;
			const fullWidth = Math.floor(Math.min(width, (height * 16) / 9));
			const box = focusedTile().getBoundingClientRect();

			expect(box.width).toBe(fullWidth);
			expect(box.height).toBe(Math.floor((fullWidth * 9) / 16));
			expect(box.height).toBeGreaterThanOrEqual(shownHeight);
		});

		const showButton = canvas.getByRole("button", {
			name: VOICE_STRIP_COPY.show,
		});

		const focusedBox = focusedTile().getBoundingClientRect();
		const toggleBox = showButton.getBoundingClientRect();

		await expect(toggleBox.right).toBeCloseTo(focusedBox.right - 8, 0);
		await expect(toggleBox.top).toBeCloseTo(focusedBox.top + 8, 0);
		await expectNoLayoutIssues(frame);
		await userEvent.click(showButton);
		await expect(readout).toHaveTextContent("Row height 88px");

		await waitFor(() =>
			expect(focusedTile().getBoundingClientRect().height).toBeCloseTo(
				shownHeight,
				0,
			),
		);

		await expect(stripTiles().length).toBe(5);
		await expect(resizer()).not.toBeNull();
	},
};

const join = { onJoin: fn(), onOpenChat: fn(), onOpenSettings: fn() };

const JoinDemo = (props: { participants?: VoiceParticipant[] }) => {
	const [joinMuted, setJoinMuted] = createSignal(false);

	return (
		<VoiceJoinPanel
			channelName="Hangout"
			participants={props.participants}
			joinMuted={joinMuted()}
			onJoinMutedChange={setJoinMuted}
			onJoin={join.onJoin}
			onOpenChat={join.onOpenChat}
			onOpenSettings={join.onOpenSettings}
			onClose={() => {}}
		/>
	);
};

export const JoinPanels: Story = {
	render: () => (
		<Screen>
			<Label>Empty</Label>
			<div data-testid="join-empty" class="rounded-t-sheet bg-popover">
				<JoinDemo />
			</div>
			<Label>With participants</Label>
			<div data-testid="join-full" class="rounded-t-sheet bg-popover">
				<JoinDemo participants={people.slice(0, 3)} />
			</div>
			<Label>Loading</Label>
			<div class="flex flex-col gap-2">
				<VoiceParticipantRowSkeleton />
				<VoiceParticipantRowSkeleton nameWidth="30%" />
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		join.onJoin.mockClear();

		const empty = within(within(canvasElement).getByTestId("join-empty"));

		await expect(
			empty.getByText(
				"This voice channel is empty. Join to get the conversation started!",
			),
		).toBeInTheDocument();

		const toggle = empty.getByRole("button", { name: "Join muted" });

		await expect(toggle).toHaveAttribute("aria-pressed", "false");
		await userEvent.click(toggle);
		await expect(toggle).toHaveAttribute("aria-pressed", "true");

		await expect(toggle.querySelector("[data-slashed]")).toHaveAttribute(
			"data-slashed",
			"on",
		);

		await userEvent.click(empty.getByRole("button", { name: "Join voice" }));
		await expect(join.onJoin).toHaveBeenCalledTimes(1);

		const full = within(within(canvasElement).getByTestId("join-full"));
		const list = full.getByRole("list", { name: "In Hangout" });

		await expect(within(list).getAllByRole("listitem")).toHaveLength(3);
		await expect(list.querySelector("[data-speaking]")).toBeNull();

		await expect(
			full.getAllByRole("img", { name: "Muted" }).length,
		).toBeGreaterThan(0);
	},
};

const openRosterParticipant = fn();

export const StableAvatars: Story = {
	render: () => {
		const [speaking, setSpeaking] = createSignal(false);

		const tiles = (): VoiceTileData[] => {
			return people.slice(0, 3).map((person, index) => ({
				...person,
				speaking: index === 0 && speaking(),
			}));
		};

		const roster = (): VoiceParticipant[] => {
			return [
				...tiles(),
				{ id: "did:plc:loading", name: "did:plc:loading", pending: true },
			];
		};

		return (
			<Screen class="flex flex-col gap-3">
				<button type="button" onClick={() => setSpeaking((on) => !on)}>
					Toggle speaking
				</button>
				<div data-testid="stage" class="h-80">
					<VoiceStage tiles={tiles()} />
				</div>
				<VoiceJoinRoster
					channelName="Hangout"
					participants={roster()}
					onOpenParticipant={openRosterParticipant}
				/>
			</Screen>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const stage = canvas.getByTestId("stage");
		const list = canvas.getByRole("list", { name: "In Hangout" });

		const stageImages = () => {
			return Array.from(stage.querySelectorAll("img"));
		};

		const rosterImages = () => {
			return Array.from(list.querySelectorAll("img"));
		};

		await waitFor(() => expect(stageImages().length).toBeGreaterThan(0));

		const stageBefore = stageImages();
		const rosterBefore = rosterImages();

		await userEvent.click(
			canvas.getByRole("button", { name: "Toggle speaking" }),
		);

		await waitFor(() =>
			expect(stage.querySelector("[data-speaking]")).not.toBeNull(),
		);

		await expect(stageImages()).toEqual(stageBefore);
		await expect(rosterImages()).toEqual(rosterBefore);
		await expect(list.querySelector("[data-pending]")).not.toBeNull();
		await expect(list.textContent).not.toContain("did:plc:loading");

		const first = people[0] as VoiceParticipant;

		await userEvent.click(
			within(list).getByRole("button", { name: new RegExp(first.name) }),
		);

		await expect(openRosterParticipant).toHaveBeenCalledWith(first.id);
		await expectNoLayoutIssues(list as HTMLElement);
	},
};

export const JoinDrawer: Story = {
	render: () => (
		<Screen>
			<VoiceJoinDrawer
				initialOpen
				channelName="Hangout"
				participants={people.slice(0, 2)}
				onJoin={() => {}}
				onOpenChat={() => {}}
				onOpenSettings={() => {}}
			/>
		</Screen>
	),
	play: async () => {
		const dialog = await screen.findByRole("dialog", { name: "Join Hangout" });

		await waitFor(() =>
			expect(
				within(dialog).getByRole("button", { name: "Join voice" }),
			).toBeVisible(),
		);

		await expectNoLayoutIssues(dialog);
	},
};

const morphLeave = fn();

const MorphDemo = (props: { participants: VoiceParticipant[] }) => {
	const [open, setOpen] = createSignal(true);
	const [joined, setJoined] = createSignal(false);
	const [joinMuted, setJoinMuted] = createSignal(false);
	const [muted, setMuted] = createSignal(false);
	const [deafened, setDeafened] = createSignal(false);
	const [cameraOn, setCameraOn] = createSignal(false);
	const self: VoiceParticipant = { id: "you", name: "You", presence: "online" };

	const tiles = (): VoiceTileData[] => {
		return [
			...props.participants,
			{ ...self, muted: muted(), deafened: deafened() },
		];
	};

	return (
		<Screen>
			<button type="button" onClick={() => setOpen(true)}>
				Reopen
			</button>
			<VoiceDrawer
				open={open()}
				onOpenChange={setOpen}
				joined={joined()}
				label={joined() ? "Voice call" : "Join Hangout"}
				header={
					<VoiceSheetHeader
						title="Hangout"
						closeLabel={joined() ? "Minimize call" : "Close"}
						onClose={() => setOpen(false)}
						onOpenSettings={() => {}}
					/>
				}
				footer={
					joined() ? (
						<CallControls
							muted={muted()}
							deafened={deafened()}
							cameraOn={cameraOn()}
							onToggleCamera={() => setCameraOn((value) => !value)}
							onToggleMute={() => setMuted((value) => !value)}
							onToggleDeafen={() => setDeafened((value) => !value)}
							onOpenChat={() => {}}
							onLeave={() => {
								morphLeave();
								setJoined(false);
								setOpen(false);
							}}
						/>
					) : (
						<VoiceJoinActions
							joinMuted={joinMuted()}
							onJoinMutedChange={setJoinMuted}
							onJoin={() => {
								setMuted(joinMuted());
								setJoined(true);
							}}
							onOpenChat={() => {}}
						/>
					)
				}
			>
				{joined() ? (
					<VoiceStage tiles={tiles()} />
				) : (
					<VoiceJoinRoster
						channelName="Hangout"
						participants={props.participants}
					/>
				)}
			</VoiceDrawer>
		</Screen>
	);
};

const settledHeight = async (element: HTMLElement, expected: number) => {
	return waitFor(
		() => {
			expect(element.hasAttribute("data-height-transition")).toBe(false);

			expect(
				Math.abs(element.getBoundingClientRect().height - expected),
			).toBeLessThan(1);
		},
		{ timeout: 3000 },
	);
};

export const DrawerMorph: Story = {
	render: () => <MorphDemo participants={[]} />,
	play: async () => {
		morphLeave.mockClear();

		const prompt = await screen.findByRole("dialog", { name: "Join Hangout" });

		await waitFor(() =>
			expect(
				within(prompt).getByText(
					"This voice channel is empty. Join to get the conversation started!",
				),
			).toBeVisible(),
		);

		await expectNoLayoutIssues(prompt);

		await expect(prompt.getBoundingClientRect().height).toBeLessThan(
			window.innerHeight / 2,
		);

		const micToggle = within(prompt).getByRole("button", {
			name: "Join muted",
		});

		await userEvent.click(micToggle);
		await expect(micToggle).toHaveAttribute("aria-pressed", "true");

		await userEvent.click(
			within(prompt).getByRole("button", { name: "Join voice" }),
		);

		const call = await screen.findByRole("dialog", { name: "Voice call" });

		await expect(call).toBe(prompt);
		await expect(call).toHaveAttribute("data-fill");
		await settledHeight(call, window.innerHeight);

		await expect(
			within(call).getByRole("button", { name: "Unmute" }),
		).toHaveAttribute("aria-pressed", "true");

		const tile = call.querySelector("[data-voice-tile]") as HTMLElement;
		const box = tile.getBoundingClientRect();

		await expect(Math.abs(box.width - box.height)).toBeLessThan(1);
		await expectNoLayoutIssues(call);

		await userEvent.click(
			within(call).getByRole("button", { name: "Leave call" }),
		);

		await expect(morphLeave).toHaveBeenCalledTimes(1);

		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Voice call" })).toBeNull(),
		);
	},
};

export const DrawerMorphCrowded: Story = {
	render: () => <MorphDemo participants={people.slice(0, 5)} />,
	play: async () => {
		const prompt = await screen.findByRole("dialog", { name: "Join Hangout" });

		await waitFor(() =>
			expect(prompt.querySelectorAll("[data-voice-participant]").length).toBe(
				5,
			),
		);

		await expectNoLayoutIssues(prompt);

		await userEvent.click(
			within(prompt).getByRole("button", { name: "Join voice" }),
		);

		const call = await screen.findByRole("dialog", { name: "Voice call" });

		await settledHeight(call, window.innerHeight);

		await waitFor(() =>
			expect(call.querySelectorAll("[data-voice-tile]").length).toBe(6),
		);

		await expect(
			call.querySelector("[data-voice-grid]")?.getAttribute("data-columns"),
		).toBe("2");

		await expectNoLayoutIssues(call);

		await userEvent.click(
			within(call).getByRole("button", { name: "Minimize call" }),
		);

		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Voice call" })).toBeNull(),
		);
	},
};

const CallDemo = () => {
	const [muted, setMuted] = createSignal(false);
	const [deafened, setDeafened] = createSignal(false);
	const [cameraOn, setCameraOn] = createSignal(false);
	const [focused, setFocused] = createSignal<string | null>(null);

	return (
		<HapticsProvider haptics={haptics}>
			<div class="h-dvh">
				<CallScreen
					channelName="Hangout"
					tiles={[people[0] as VoiceTileData]}
					focusedKey={focused()}
					onFocusChange={setFocused}
					muted={muted()}
					deafened={deafened()}
					cameraOn={cameraOn()}
					onToggleMute={() => setMuted((value) => !value)}
					onToggleDeafen={() => setDeafened((value) => !value)}
					onToggleCamera={() => setCameraOn((value) => !value)}
					onOpenChat={() => {}}
					onLeave={toggles.leave}
					onClose={() => {}}
					onOpenSettings={() => {}}
				/>
			</div>
		</HapticsProvider>
	);
};

export const MobileCallScreen: Story = {
	render: () => <CallDemo />,
	play: async ({ canvasElement }) => {
		toggles.leave.mockClear();

		const canvas = within(canvasElement);

		await expect(
			canvas.getByRole("toolbar", { name: "Call controls" }),
		).toBeInTheDocument();

		await userEvent.click(canvas.getByRole("button", { name: "Leave call" }));
		await expect(toggles.leave).toHaveBeenCalledTimes(1);

		await expect(
			canvas.getByRole("heading", { name: "Hangout" }),
		).toBeVisible();
	},
};

export const SmallPhoneCallControls: Story = {
	parameters: { viewport: { defaultViewport: "android" } },
	render: () => (
		<HapticsProvider haptics={haptics}>
			<div class="-mx-6 h-dvh">
				<CallScreen
					channelName="Lounge"
					tiles={people.slice(0, 4) as VoiceTileData[]}
					onToggleMute={() => {}}
					onToggleDeafen={() => {}}
					onToggleCamera={() => {}}
					onToggleScreenShare={() => {}}
					onOpenChat={() => {}}
					onLeave={() => {}}
					onClose={() => {}}
					onOpenSettings={() => {}}
				/>
			</div>
		</HapticsProvider>
	),
	play: async ({ canvasElement }) => {
		const toolbar = within(canvasElement).getByRole("toolbar", {
			name: "Call controls",
		});

		await expect(within(toolbar).getAllByRole("button")).toHaveLength(6);
		await expectNoLayoutIssues(toolbar);

		const bar = toolbar.getBoundingClientRect();

		for (const button of within(toolbar).getAllByRole("button")) {
			const box = button.getBoundingClientRect();

			await expect(box.left).toBeGreaterThanOrEqual(bar.left - 0.5);
			await expect(box.right).toBeLessThanOrEqual(bar.right + 0.5);
		}

		await expect(bar.right).toBeLessThanOrEqual(window.innerWidth);
	},
};

const statuses: {
	state: VoiceConnectionState;
	quality: VoiceConnectionQuality;
	latency?: number;
}[] = [
	{ state: "connected", quality: "excellent", latency: 24 },
	{ state: "connected", quality: "good", latency: 68 },
	{ state: "connected", quality: "poor", latency: 310 },
	{ state: "reconnecting", quality: "lost" },
	{ state: "connecting", quality: "unknown" },
	{ state: "disconnected", quality: "lost" },
];

const disconnect = fn();

export const StatusPanel: Story = {
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => (
		<Screen class="flex min-h-dvh flex-col gap-4 bg-background p-4 text-foreground">
			<div class="flex w-72 flex-col gap-4">
				<For each={statuses}>
					{(status) => (
						<div
							data-testid={`status-${status.state}-${status.quality}`}
							class="rounded-control-lg bg-card"
						>
							<VoiceStatusPanel
								{...status}
								channelName="Hangout"
								spaceName="Colibri Social Flock"
								muted={status.quality === "good"}
								deafened={status.quality === "poor"}
								cameraOn={status.quality === "excellent"}
								onDisconnect={disconnect}
								onToggleMute={() => {}}
								onToggleDeafen={() => {}}
								onToggleCamera={() => {}}
								onToggleScreenShare={() => {}}
							/>
						</div>
					)}
				</For>
				<div data-testid="status-server" class="rounded-control-lg bg-card">
					<VoiceStatusPanel
						state="connected"
						quality="excellent"
						latency={30}
						channelName="Hangout"
						spaceName="Colibri Social Flock"
						serverMuted
						serverDeafened
						onDisconnect={() => {}}
						onShowOverlay={() => {}}
					/>
				</div>
				<div class="rounded-control-lg bg-card">
					<VoiceStatusPanelSkeleton />
				</div>
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		disconnect.mockClear();

		const canvas = within(canvasElement);
		const excellent = within(canvas.getByTestId("status-connected-excellent"));

		await expect(excellent.getByRole("status")).toHaveTextContent(
			"Voice connected",
		);

		await expect(
			excellent.getByText("Hangout · Colibri Social Flock"),
		).toBeVisible();

		await userEvent.click(
			excellent.getByRole("button", { name: "Disconnect" }),
		);

		await expect(disconnect).toHaveBeenCalledTimes(1);

		await expect(
			within(canvas.getByTestId("status-reconnecting-lost")).getByRole(
				"status",
			),
		).toHaveTextContent("Connecting...");

		for (const id of [
			"status-connecting-unknown",
			"status-reconnecting-lost",
		]) {
			await expect(
				canvas
					.getByTestId(id)
					.querySelector("[data-quality-tile] [data-spinner]"),
			).toBeVisible();
		}

		await expect(
			canvas
				.getByTestId("status-connected-excellent")
				.querySelector("[data-quality-tile] [data-spinner]"),
		).toBeNull();

		await expect(
			within(canvas.getByTestId("status-disconnected-lost")).getByRole(
				"status",
			),
		).toHaveTextContent("Voice disconnected");

		const server = within(canvas.getByTestId("status-server"));

		const serverMic = server.getByRole("button", {
			name: "Muted by a moderator",
		});

		await expect(serverMic).toHaveAttribute("aria-disabled", "true");
		await userEvent.hover(serverMic);

		await waitFor(
			() =>
				expect(screen.getByRole("tooltip")).toHaveTextContent(
					"A moderator muted you. Your mic stays muted until they lift it.",
				),
			{ timeout: 3000 },
		);

		await userEvent.unhover(serverMic);
	},
};

const SizeRow = (props: { real: JSX.Element; skeleton: JSX.Element }) => {
	return (
		<div class="flex flex-col gap-2">
			<div data-real="">{props.real}</div>
			<div data-skeleton-copy="">{props.skeleton}</div>
		</div>
	);
};

export const SkeletonParity: Story = {
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => (
		<Screen class="flex w-80 flex-col gap-6 bg-popover p-4 text-foreground">
			<div data-testid="pair-row">
				<SizeRow
					real={
						<ul class="m-0 list-none p-0">
							<VoiceParticipantRow
								participant={people[1] as VoiceParticipant}
							/>
						</ul>
					}
					skeleton={<VoiceParticipantRowSkeleton />}
				/>
			</div>
			<div data-testid="pair-tile">
				<SizeRow
					real={
						<VoiceTile
							tile={people[2] as VoiceTileData}
							class="h-[158px] w-[280px]"
						/>
					}
					skeleton={<VoiceTileSkeleton class="h-[158px] w-[280px]" />}
				/>
			</div>
			<div data-testid="pair-status">
				<SizeRow
					real={
						<VoiceStatusPanel
							state="connected"
							quality="good"
							channelName="Hangout"
							spaceName="Colibri"
						/>
					}
					skeleton={<VoiceStatusPanelSkeleton />}
				/>
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		for (const id of ["pair-row", "pair-tile", "pair-status"]) {
			const pair = within(canvasElement).getByTestId(id);

			const real = (pair.querySelector("[data-real]") as HTMLElement)
				.firstElementChild as HTMLElement;

			const copy = (pair.querySelector("[data-skeleton-copy]") as HTMLElement)
				.firstElementChild as HTMLElement;

			const a = real.getBoundingClientRect();
			const b = copy.getBoundingClientRect();

			await expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(1);
			await expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
		}
	},
};

const manyPeople: VoiceParticipant[] = Array.from(
	{ length: 12 },
	(_, index) => {
		const base = people[index % people.length] as VoiceParticipant;

		return {
			...base,
			id: `${base.id}-${index}`,
			name: `${base.name} ${index + 1}`,
		};
	},
);

const insideTile = (
	tile: Element,
	padding: number,
): { avatar: boolean; label: boolean } => {
	const box = tile.getBoundingClientRect();

	const avatar = tile
		.querySelector("[data-tile-avatar-area] > span")
		?.getBoundingClientRect();

	const label = tile
		.querySelector("[data-tile-label]")
		?.getBoundingClientRect();

	const within = (rect: DOMRect | undefined, inset: number) => {
		return (
			!!rect &&
			rect.left >= box.left + inset - 0.5 &&
			rect.right <= box.right - inset + 0.5 &&
			rect.top >= box.top + inset - 0.5 &&
			rect.bottom <= box.bottom - inset + 0.5
		);
	};

	return { avatar: within(avatar, padding), label: within(label, 0) };
};

const TinyFocusDemo = () => {
	const tiles = tilesFor(5);
	const [focused, setFocused] = createSignal<string | null>("p:lou");

	return (
		<div
			data-testid="tiny-focus"
			class="h-[300px] w-[360px] overflow-hidden bg-background"
		>
			<VoiceGrid
				tiles={tiles}
				focusedKey={focused()}
				onFocusChange={setFocused}
			/>
		</div>
	);
};

export const TileAvatarFit: Story = {
	render: () => (
		<Screen>
			<Label>Seven tiles in 360 by 240</Label>
			<div
				data-testid="tiny-grid"
				class="h-[240px] w-[360px] overflow-hidden bg-background"
			>
				<VoiceGrid tiles={tilesFor(7)} />
			</div>
			<Label>Focus strip</Label>
			<TinyFocusDemo />
			<Label>Large tile</Label>
			<div data-testid="large-tile">
				<VoiceTile
					tile={people[0] as VoiceTileData}
					class="h-[220px] w-[370px]"
				/>
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const grid = canvas.getByTestId("tiny-grid");

		await waitFor(() => {
			const tiles = grid.querySelectorAll("[data-voice-tile]");

			expect(tiles.length).toBe(7);

			for (const tile of tiles) {
				const fit = insideTile(tile, 12);

				expect(fit.avatar).toBe(true);
				expect(fit.label).toBe(true);
			}
		});

		const strip = canvas.getByTestId("tiny-focus");

		await waitFor(() => {
			const tiles = strip.querySelectorAll("[data-voice-slot='strip']");

			expect(tiles.length).toBe(4);

			for (const tile of tiles) {
				expect(insideTile(tile, 8).avatar).toBe(true);
			}
		});

		await expectNoLayoutIssues(grid);

		await expectNoLayoutIssues(
			strip.querySelector("[data-voice-slot='focused']") as HTMLElement,
		);

		const large = canvas
			.getByTestId("large-tile")
			.querySelector("[data-tile-avatar-area] > span") as HTMLElement;

		await waitFor(() =>
			expect(Math.round(large.getBoundingClientRect().width)).toBe(88),
		);
	},
};

const animatedAvatar = (() => {
	const size = 256;

	const palette = [
		[142, 81, 255],
		[255, 255, 255],
	];

	const encoder = GIFEncoder();

	for (let frame = 0; frame < 2; frame++) {
		const index = new Uint8Array(size * size);

		for (let pixel = 0; pixel < index.length; pixel++) {
			index[pixel] = (pixel % size) / size < (frame + 1) / 3 ? 1 : 0;
		}

		encoder.writeFrame(index, size, size, { palette, delay: 120 });
	}

	encoder.finish();

	let binary = "";

	for (const byte of encoder.bytes()) binary += String.fromCharCode(byte);

	return `data:image/gif;base64,${btoa(binary)}`;
})();

const GrowingAvatarTile = () => {
	const [large, setLarge] = createSignal(false);

	return (
		<Screen>
			<Label>Tile that grows after its animated avatar loads</Label>
			<button type="button" onClick={() => setLarge(true)}>
				Grow tile
			</button>
			<div data-testid="animated-avatar-tile">
				<VoiceTile
					tile={
						{
							...people[0],
							avatarSrc: animatedAvatar,
						} as VoiceTileData
					}
					class={large() ? "h-[220px] w-[370px]" : "h-[72px] w-[128px]"}
				/>
			</div>
		</Screen>
	);
};

const pausedFrame = (root: HTMLElement) => {
	return root.querySelector<HTMLCanvasElement>(
		'canvas[data-animated-image="paused"]',
	);
};

export const SharpAnimatedAvatar: Story = {
	name: "Sharp animated avatar",
	render: () => <GrowingAvatarTile />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const tile = canvas.getByTestId("animated-avatar-tile");

		const small = await waitFor(
			() => {
				const width = pausedFrame(tile)?.width ?? 0;

				expect(width).toBeGreaterThan(0);

				return width;
			},
			{ timeout: 3000 },
		);

		await userEvent.click(canvas.getByRole("button", { name: "Grow tile" }));

		const expected = Math.min(256, Math.round(88 * devicePixelRatio));

		await expect(expected).toBeGreaterThan(small);
		await waitFor(() => expect(pausedFrame(tile)?.width).toBe(expected));
	},
};

const setInsets = (insets: Record<string, number> | null) => {
	const style = document.documentElement.style;

	for (const side of ["top", "bottom", "left", "right"]) {
		if (insets) {
			style.setProperty(`--safe-area-${side}`, `${insets[side] ?? 0}px`);
		} else style.removeProperty(`--safe-area-${side}`);
	}
};

export const JoinDrawerCrowded: Story = {
	render: () => (
		<Screen>
			<VoiceJoinDrawer
				initialOpen
				channelName="Lounge"
				participants={manyPeople}
				onJoin={() => {}}
				onOpenChat={() => {}}
				onOpenSettings={() => {}}
			/>
		</Screen>
	),
	play: async () => {
		setInsets({ top: 62, bottom: 34 });

		try {
			const dialog = await screen.findByRole("dialog", { name: "Join Lounge" });

			const joinButton = within(dialog).getByRole("button", {
				name: "Join voice",
			});

			const chat = within(dialog).getByRole("button", { name: "Open chat" });

			await waitFor(() => {
				const join = joinButton.getBoundingClientRect();

				expect(join.height).toBeGreaterThan(0);
				expect(join.bottom).toBeLessThanOrEqual(window.innerHeight - 34 + 0.5);
				expect(join.top).toBeGreaterThanOrEqual(62);

				expect(chat.getBoundingClientRect().right).toBeLessThanOrEqual(
					window.innerWidth + 0.5,
				);
			});

			const list = dialog.querySelector(
				"[data-voice-join-list]",
			) as HTMLElement;

			await expect(list.querySelectorAll("li").length).toBe(12);

			const scroller = dialog.querySelector(
				"[data-drawer-scroll]",
			) as HTMLElement;

			scroller.scrollTop = scroller.scrollHeight;

			await waitFor(() => {
				const join = joinButton.getBoundingClientRect();

				expect(join.bottom).toBeLessThanOrEqual(window.innerHeight - 34 + 0.5);
			});

			const footer = dialog.querySelector(
				"[data-drawer-footer]",
			) as HTMLElement;

			await expect(footer).not.toBeNull();
			await expect(footer.contains(joinButton)).toBe(true);
			await expect(scroller.contains(footer)).toBe(false);

			const footerBox = footer.getBoundingClientRect();
			const scrollBox = scroller.getBoundingClientRect();

			await expect(scrollBox.bottom).toBeLessThanOrEqual(footerBox.top + 0.5);

			const sampleXs = [
				footerBox.left + 24,
				footerBox.left + footerBox.width / 2,
			];

			for (let y = footerBox.top + 1; y < window.innerHeight; y += 6) {
				for (const x of sampleXs) {
					const hit = document.elementFromPoint(x, y);

					if (!hit) continue;

					await expect(hit.closest("[data-voice-participant]")).toBeNull();
					await expect(list.contains(hit)).toBe(false);
				}
			}
		} finally {
			setInsets(null);
		}
	},
};

export const JoinPanelNarrow: Story = {
	render: () => (
		<Screen class="w-[320px] bg-popover p-4 text-foreground">
			<div data-testid="narrow-join">
				<JoinDemo participants={people.slice(0, 2)} />
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const box = within(canvasElement).getByTestId("narrow-join");
		const frame = box.getBoundingClientRect();

		for (const name of ["Join muted", "Join voice", "Open chat"]) {
			const rect = within(box)
				.getByRole("button", { name })
				.getBoundingClientRect();

			await expect(rect.left).toBeGreaterThanOrEqual(frame.left - 0.5);
			await expect(rect.right).toBeLessThanOrEqual(frame.right + 0.5);
		}
	},
};

const openCall = fn();

export const StatusPanelOpensCall: Story = {
	name: "Status panel opens call",
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => (
		<Screen class="flex min-h-dvh flex-col gap-4 bg-background p-4 text-foreground">
			<div class="w-72 rounded-control-lg bg-card">
				<VoiceStatusPanel
					state="connected"
					quality="good"
					latency={42}
					channelName="Hangout"
					spaceName="Colibri Social Flock"
					onDisconnect={() => {}}
					onOpenCall={openCall}
				/>
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		openCall.mockClear();

		const canvas = within(canvasElement);

		const link = canvas.getByRole("button", {
			name: "Open call, Hangout · Colibri Social Flock",
		});

		await userEvent.click(link);
		await expect(openCall).toHaveBeenCalledTimes(1);
		link.focus();
		await expectFocusRingVisible(link);
		await expectNoLayoutIssues(canvasElement);
	},
};

const qualityClick = fn();

export const StatusPanelQualityDetails: Story = {
	name: "Status panel quality details",
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => (
		<Screen class="flex min-h-dvh flex-col gap-4 bg-background p-4 text-foreground">
			<div data-testid="clickable" class="w-72 rounded-control-lg bg-card">
				<VoiceStatusPanel
					state="connected"
					quality="good"
					latency={42}
					channelName="Hangout"
					spaceName="Colibri Social Flock"
					onDisconnect={() => {}}
					onQualityClick={qualityClick}
				/>
			</div>
			<div data-testid="plain" class="w-72 rounded-control-lg bg-card">
				<VoiceStatusPanel
					state="connected"
					quality="good"
					latency={42}
					channelName="Hangout"
					spaceName="Colibri Social Flock"
					onDisconnect={() => {}}
				/>
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		qualityClick.mockClear();

		const canvas = within(canvasElement);

		const tile = within(canvas.getByTestId("clickable")).getByRole("button", {
			name: "Connection details, 42 ms",
		});

		await expect(tile).toHaveAttribute("data-clickable");
		await expect(getComputedStyle(tile).cursor).toBe("pointer");
		await userEvent.hover(tile);

		await waitFor(
			() => expect(screen.getByRole("tooltip")).toHaveTextContent("42 ms"),
			{ timeout: 3000 },
		);

		await userEvent.click(tile);
		await expect(qualityClick).toHaveBeenCalledTimes(1);
		await userEvent.unhover(tile);

		const plain = within(canvas.getByTestId("plain")).getByRole("button", {
			name: "Connection: 42 ms",
		});

		await expect(plain).not.toHaveAttribute("data-clickable");
		await expect(getComputedStyle(plain).cursor).toBe("default");
		tile.focus();
		await expectFocusRingVisible(tile);
		await expectNoLayoutIssues(canvasElement);
	},
};

export const LandscapeStage: Story = {
	name: "Landscape stage",
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => (
		<Screen class="flex h-[480px] w-[960px] flex-col bg-card p-4 text-foreground">
			<VoiceStage tiles={people.slice(0, 4)} portrait={false} />
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const tiles = Array.from(
			canvasElement.querySelectorAll<HTMLElement>("[data-voice-tile]"),
		);

		await expect(tiles.length).toBe(4);

		await waitFor(() => {
			const rect = (tiles[0] as HTMLElement).getBoundingClientRect();

			expect(rect.height).toBeGreaterThan(100);
			expect(rect.width / rect.height).toBeCloseTo(16 / 9, 1);
		});
	},
};

const ChatToggleDemo = () => {
	const [open, setOpen] = createSignal(false);

	return (
		<Screen class="flex flex-col gap-6 bg-popover p-4 text-foreground">
			<div data-testid="join-actions" class="w-[360px]">
				<VoiceJoinActions
					onJoin={() => {}}
					onOpenChat={() => setOpen(!open())}
					chatOpen={open()}
				/>
			</div>
			<div data-testid="call-controls">
				<CallControls
					onToggleMute={() => {}}
					onToggleDeafen={() => {}}
					onOpenChat={() => setOpen(!open())}
					chatOpen={open()}
					onLeave={() => {}}
				/>
			</div>
		</Screen>
	);
};

export const ChatToggle: Story = {
	name: "Chat toggle",
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => <ChatToggleDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const join = within(canvas.getByTestId("join-actions"));
		const controls = within(canvas.getByTestId("call-controls"));
		const joinChat = join.getByRole("button", { name: "Open chat" });

		await expect(joinChat).toHaveAttribute("aria-pressed", "false");
		await expect(joinChat).toHaveAttribute("data-tone", "default");
		await userEvent.click(joinChat);

		for (const scope of [join, controls]) {
			const close = scope.getByRole("button", { name: "Close chat" });

			await expect(close).toHaveAttribute("aria-pressed", "true");
			await expect(close).toHaveAttribute("data-tone", "active");

			await expect(getComputedStyle(close).backgroundColor).not.toBe(
				getComputedStyle(scope.getAllByRole("button")[0] as HTMLElement)
					.backgroundColor,
			);
		}

		await userEvent.click(controls.getByRole("button", { name: "Close chat" }));

		await expect(
			join.getByRole("button", { name: "Open chat" }),
		).toHaveAttribute("aria-pressed", "false");

		await expect(
			controls.getByRole("button", { name: "Open chat" }),
		).toBeInTheDocument();
	},
};

type ChatMarker = {
	id: string;
	unread?: boolean;
	mentions?: number;
	open?: boolean;
};

const chatMarkers: ChatMarker[] = [
	{ id: "none" },
	{ id: "unread", unread: true },
	{ id: "mentions", unread: true, mentions: 3 },
	{ id: "many", unread: true, mentions: 12 },
	{ id: "open", unread: true, mentions: 3, open: true },
];

const ChatButtonPingsDemo = () => {
	return (
		<Screen class="flex flex-col gap-6 bg-popover p-4 text-foreground">
			<For each={chatMarkers}>
				{(marker) => (
					<div class="flex flex-col gap-4">
						<div data-testid={`join-${marker.id}`} class="w-[360px]">
							<VoiceJoinActions
								onJoin={() => {}}
								onOpenChat={() => {}}
								chatOpen={marker.open}
								chatUnread={marker.unread}
								chatMentions={marker.mentions}
							/>
						</div>
						<div data-testid={`call-${marker.id}`}>
							<CallControls
								onToggleMute={() => {}}
								onToggleDeafen={() => {}}
								onOpenChat={() => {}}
								chatOpen={marker.open}
								chatUnread={marker.unread}
								chatMentions={marker.mentions}
								onLeave={() => {}}
							/>
						</div>
					</div>
				)}
			</For>
		</Screen>
	);
};

export const ChatButtonPings: Story = {
	name: "Chat button pings",
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <ChatButtonPingsDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const expected: Record<string, [string, string | null, boolean]> = {
			none: ["Open chat", null, false],
			unread: ["Open chat, unread", null, true],
			mentions: ["Open chat, 3 mentions", "3", false],
			many: ["Open chat, 12 mentions", "9+", false],
			open: ["Close chat", null, false],
		};

		for (const [id, [label, count, dot]] of Object.entries(expected)) {
			for (const prefix of ["join", "call"]) {
				const scope = canvas.getByTestId(`${prefix}-${id}`);
				const button = within(scope).getByRole("button", { name: label });

				const badge = scope.querySelector(
					"[data-voice-chat-mentions]",
				) as HTMLElement | null;

				await expect(badge?.textContent ?? null).toBe(count);

				await expect(!!scope.querySelector("[data-voice-chat-unread]")).toBe(
					dot,
				);

				if (badge) {
					const badgeBox = badge.getBoundingClientRect();
					const buttonBox = button.getBoundingClientRect();

					await expect(badgeBox.top).toBeLessThan(buttonBox.top + 8);
					await expect(badgeBox.right).toBeGreaterThan(buttonBox.right - 8);
					await expect(getComputedStyle(badge).pointerEvents).toBe("none");
				}

				await expectNoLayoutIssues(scope);
			}
		}
	},
};

const restrictedToggles = {
	mute: fn(),
	deafen: fn(),
	camera: fn(),
	screen: fn(),
	chat: fn(),
};

const clearRestrictedToggles = () => {
	for (const toggle of Object.values(restrictedToggles)) toggle.mockClear();
};

const RestrictedCall = (
	props: CallMediaState & {
		channelName?: string;
		chatAvailable?: boolean;
		screenShare?: boolean;
	},
) => {
	return (
		<HapticsProvider haptics={haptics}>
			<div class="fixed inset-0">
				<CallScreen
					channelName={props.channelName ?? "Hangout"}
					tiles={tilesFor(3)}
					micDenied={props.micDenied}
					listenDenied={props.listenDenied}
					cameraDenied={props.cameraDenied}
					screenshareDenied={props.screenshareDenied}
					chatAvailable={props.chatAvailable}
					onToggleMute={restrictedToggles.mute}
					onToggleDeafen={restrictedToggles.deafen}
					onToggleCamera={restrictedToggles.camera}
					onToggleScreenShare={
						props.screenShare ? restrictedToggles.screen : undefined
					}
					onOpenChat={restrictedToggles.chat}
					onLeave={() => {}}
					onClose={() => {}}
					onOpenSettings={() => {}}
				/>
			</div>
		</HapticsProvider>
	);
};

const expectDeniedControl = async (
	canvasElement: HTMLElement,
	label: string,
	tooltip: string,
	toggle: ReturnType<typeof fn>,
) => {
	const controls = within(
		within(canvasElement).getByRole("toolbar", { name: "Call controls" }),
	);

	const button = controls.getByRole("button", { name: label });

	await expect(button).toHaveAttribute("aria-disabled", "true");
	await expect(button).toHaveAttribute("data-tone", "server");
	await userEvent.click(button);
	await expect(toggle).not.toHaveBeenCalled();
	await userEvent.hover(button);

	await waitFor(
		() => expect(screen.getByRole("tooltip")).toHaveTextContent(tooltip),
		{ timeout: 3000 },
	);

	await userEvent.unhover(button);
};

const expectCallLayout = async (canvasElement: HTMLElement) => {
	const call = canvasElement.querySelector("[data-call-screen]");

	await expect(call).not.toBeNull();
	await expectNoLayoutIssues(call as HTMLElement);

	await expectNoLayoutIssues(
		canvasElement.querySelector("[data-call-controls]") as HTMLElement,
	);
};

export const SpeakDenied: Story = {
	name: "Speak denied",
	render: () => <RestrictedCall micDenied />,
	play: async ({ canvasElement }) => {
		clearRestrictedToggles();

		await expectDeniedControl(
			canvasElement,
			CALL_PERMISSION_COPY.speakLabel,
			CALL_PERMISSION_COPY.speakTooltip,
			restrictedToggles.mute,
		);

		await expectCallLayout(canvasElement);
	},
};

export const ListenDenied: Story = {
	name: "Listen denied",
	render: () => <RestrictedCall listenDenied />,
	play: async ({ canvasElement }) => {
		clearRestrictedToggles();

		await expectDeniedControl(
			canvasElement,
			CALL_PERMISSION_COPY.listenLabel,
			CALL_PERMISSION_COPY.listenTooltip,
			restrictedToggles.deafen,
		);

		await expectCallLayout(canvasElement);
	},
};

export const CameraDenied: Story = {
	name: "Camera denied",
	render: () => <RestrictedCall cameraDenied />,
	play: async ({ canvasElement }) => {
		clearRestrictedToggles();

		await expectDeniedControl(
			canvasElement,
			CALL_PERMISSION_COPY.cameraLabel,
			CALL_PERMISSION_COPY.cameraTooltip,
			restrictedToggles.camera,
		);

		await expectCallLayout(canvasElement);
	},
};

export const ScreenShareDenied: Story = {
	name: "Screen share denied",
	parameters: { viewport: { defaultViewport: "desktop" } },
	render: () => <RestrictedCall screenShare screenshareDenied />,
	play: async ({ canvasElement }) => {
		clearRestrictedToggles();

		await expectDeniedControl(
			canvasElement,
			CALL_PERMISSION_COPY.screenshareLabel,
			CALL_PERMISSION_COPY.screenshareTooltip,
			restrictedToggles.screen,
		);

		await expectCallLayout(canvasElement);
	},
};

export const AllDenied: Story = {
	name: "All denied",
	parameters: { viewport: { defaultViewport: "desktop" } },
	render: () => (
		<RestrictedCall
			screenShare
			micDenied
			listenDenied
			cameraDenied
			screenshareDenied
			chatAvailable={false}
		/>
	),
	play: async ({ canvasElement }) => {
		clearRestrictedToggles();

		const denied = [
			[
				CALL_PERMISSION_COPY.speakLabel,
				CALL_PERMISSION_COPY.speakTooltip,
				restrictedToggles.mute,
			],
			[
				CALL_PERMISSION_COPY.listenLabel,
				CALL_PERMISSION_COPY.listenTooltip,
				restrictedToggles.deafen,
			],
			[
				CALL_PERMISSION_COPY.cameraLabel,
				CALL_PERMISSION_COPY.cameraTooltip,
				restrictedToggles.camera,
			],
			[
				CALL_PERMISSION_COPY.screenshareLabel,
				CALL_PERMISSION_COPY.screenshareTooltip,
				restrictedToggles.screen,
			],
		] as const;

		for (const [label, tooltip, toggle] of denied) {
			await expectDeniedControl(canvasElement, label, tooltip, toggle);
		}

		await expect(
			within(canvasElement).queryByRole("button", { name: "Open chat" }),
		).toBeNull();

		await expectCallLayout(canvasElement);
	},
};

const expectNoChatEntry = async (canvasElement: HTMLElement) => {
	const toolbar = within(canvasElement).getByRole("toolbar", {
		name: "Call controls",
	});

	await expect(
		within(toolbar).queryByRole("button", { name: /chat/i }),
	).toBeNull();

	const buttons = within(toolbar).getAllByRole("button");
	const rects = buttons.map((button) => button.getBoundingClientRect());

	const gaps = rects
		.slice(1)
		.map((rect, index) => rect.left - (rects[index] as DOMRect).right);

	for (const gap of gaps) {
		await expect(Math.abs(gap - (gaps[0] as number))).toBeLessThan(1);
	}
};

const NoChatDemo = () => {
	return (
		<Screen>
			<Label>Call without chat</Label>
			<div data-testid="no-chat-controls">
				<CallControls
					chatAvailable={false}
					onToggleMute={() => {}}
					onToggleDeafen={() => {}}
					onToggleCamera={() => {}}
					onOpenChat={restrictedToggles.chat}
					onLeave={() => {}}
				/>
			</div>
			<Label>Join without chat</Label>
			<div data-testid="no-chat-join">
				<VoiceJoinActions
					chatAvailable={false}
					onJoin={() => {}}
					onJoinMutedChange={() => {}}
					onOpenChat={restrictedToggles.chat}
				/>
			</div>
		</Screen>
	);
};

export const NoChat: Story = {
	name: "No chat",
	render: () => <NoChatDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const controls = canvas.getByTestId("no-chat-controls");

		await expectNoChatEntry(controls);
		await expectNoLayoutIssues(controls);

		const join = canvas.getByTestId("no-chat-join");

		await expect(
			within(join).queryByRole("button", { name: /chat/i }),
		).toBeNull();

		const joinButton = within(join).getByRole("button", {
			name: "Join voice",
		});

		const actions = join.querySelector(
			"[data-voice-join-actions]",
		) as HTMLElement;

		await expect(
			Math.abs(
				joinButton.getBoundingClientRect().right -
					actions.getBoundingClientRect().right,
			),
		).toBeLessThan(1);

		await expectNoLayoutIssues(join);
	},
};

export const NoChatCall: Story = {
	name: "No chat call",
	render: () => <RestrictedCall chatAvailable={false} />,
	play: async ({ canvasElement }) => {
		await expectNoChatEntry(canvasElement);
		await expectCallLayout(canvasElement);
	},
};

export const MovedIntoHiddenChannel: Story = {
	name: "Moved into hidden channel",
	render: () => (
		<RestrictedCall channelName="Staff room" chatAvailable={false} />
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(
			canvas.getByRole("heading", { name: "Staff room" }),
		).toBeVisible();

		await expect(canvas.getByRole("button", { name: "Mute" })).toBeEnabled();
		await expectNoChatEntry(canvasElement);
		await expectCallLayout(canvasElement);
	},
};

const DeniedStatusPanel = () => {
	return (
		<Screen class="flex min-h-dvh flex-col gap-4 bg-background p-4 text-foreground">
			<div data-testid="status-denied" class="w-72 rounded-control-lg bg-card">
				<VoiceStatusPanel
					state="connected"
					quality="excellent"
					latency={30}
					channelName="Hangout"
					spaceName="Colibri Social Flock"
					micDenied
					listenDenied
					cameraDenied
					screenshareDenied
					onDisconnect={() => {}}
					onToggleMute={restrictedToggles.mute}
					onToggleDeafen={restrictedToggles.deafen}
					onToggleCamera={restrictedToggles.camera}
					onToggleScreenShare={restrictedToggles.screen}
				/>
			</div>
		</Screen>
	);
};

export const StatusPanelDenied: Story = {
	name: "Status panel denied",
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => <DeniedStatusPanel />,
	play: async ({ canvasElement }) => {
		clearRestrictedToggles();

		const panel = within(canvasElement).getByTestId("status-denied");

		for (const label of [
			CALL_PERMISSION_COPY.speakLabel,
			CALL_PERMISSION_COPY.listenLabel,
			CALL_PERMISSION_COPY.cameraLabel,
			CALL_PERMISSION_COPY.screenshareLabel,
		]) {
			const button = within(panel).getByRole("button", { name: label });

			await expect(button).toHaveAttribute("aria-disabled", "true");
			await expect(button).toHaveAttribute("data-tone", "server");
			await userEvent.click(button);
		}

		for (const toggle of Object.values(restrictedToggles)) {
			await expect(toggle).not.toHaveBeenCalled();
		}

		await expectNoLayoutIssues(panel);
	},
};

const floatingReturn = fn();
const floatingDismiss = fn();
const floatingDisconnect = fn();

const FloatingDemo = () => {
	const [corner, setCorner] = createSignal<FloatingCorner>("br");
	const [camera, setCamera] = createSignal(true);

	return (
		<Screen class="relative h-dvh w-full bg-background text-foreground">
			<output data-testid="corner">{corner()}</output>
			<VoiceFloatingWindow
				tile={people[0] as VoiceTileData}
				channelName="Hangout"
				corner={corner()}
				onCornerChange={setCorner}
				cameraOn={camera()}
				onToggleCamera={() => setCamera(!camera())}
				onReturn={floatingReturn}
				onDismiss={floatingDismiss}
				onDisconnect={floatingDisconnect}
			/>
		</Screen>
	);
};

const settleTransform = () => {
	return new Promise((r) => setTimeout(r, 700));
};

export const FloatingWindow: Story = {
	name: "Floating window",
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => <FloatingDemo />,
	play: async ({ canvasElement }) => {
		floatingReturn.mockClear();
		floatingDismiss.mockClear();
		floatingDisconnect.mockClear();

		const win = await waitFor(() => {
			const found = document.querySelector<HTMLElement>(
				"[data-voice-floating]",
			);

			if (!found) throw new Error("missing floating window");

			return found;
		});

		const corner = within(canvasElement).getByTestId("corner");

		await settleTransform();

		const rect = () => {
			return win.getBoundingClientRect();
		};

		await expect(Math.round(rect().right)).toBe(window.innerWidth - 16);
		await expect(Math.round(rect().bottom)).toBe(window.innerHeight - 16);
		await expect(rect().width / rect().height).toBeCloseTo(16 / 9, 1);

		const surface = win.querySelector("[data-floating-surface]") as HTMLElement;
		const start = rect();
		const from = { x: start.left + 40, y: start.top + 40 };

		surface.dispatchEvent(
			new PointerEvent("pointerdown", {
				bubbles: true,
				button: 0,
				pointerId: 7,
				clientX: from.x,
				clientY: from.y,
			}),
		);

		for (let step = 1; step <= 10; step++) {
			win.dispatchEvent(
				new PointerEvent("pointermove", {
					bubbles: true,
					pointerId: 7,
					clientX: from.x - step * 90,
					clientY: from.y - step * 50,
				}),
			);
		}

		await expect(win).toHaveAttribute("data-dragging");

		win.dispatchEvent(
			new PointerEvent("pointerup", { bubbles: true, pointerId: 7 }),
		);

		await expect(corner).toHaveTextContent("tl");
		surface.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
		await expect(floatingReturn).not.toHaveBeenCalled();
		await settleTransform();
		await expect(Math.round(rect().left)).toBe(16);
		await expect(Math.round(rect().top)).toBe(16);

		surface.focus();
		await expectFocusRingVisible(surface);
		await userEvent.keyboard("{ArrowRight}");
		await expect(corner).toHaveTextContent("tr");
		await userEvent.keyboard("{ArrowDown}");
		await expect(corner).toHaveTextContent("br");
		await userEvent.keyboard("{Enter}");
		await expect(floatingReturn).toHaveBeenCalledTimes(1);
		await userEvent.dblClick(surface);
		await expect(floatingReturn).toHaveBeenCalledTimes(2);

		await userEvent.hover(surface);

		const chrome = within(win);

		await userEvent.click(
			chrome.getByRole("button", { name: /^Hangout.*back to call$/ }),
		);

		await expect(floatingReturn).toHaveBeenCalledTimes(3);

		await userEvent.click(
			chrome.getByRole("button", { name: "Turn off camera" }),
		);

		await expect(
			chrome.queryByRole("button", { name: "Turn off camera" }),
		).toBeNull();

		await userEvent.click(
			chrome.getByRole("button", { name: "Hide floating window" }),
		);

		await expect(floatingDismiss).toHaveBeenCalledTimes(1);
		await userEvent.click(chrome.getByRole("button", { name: "Disconnect" }));
		await expect(floatingDisconnect).toHaveBeenCalledTimes(1);
		await expect(corner).toHaveTextContent("br");

		const floatingChrome = win.querySelector(
			"[data-floating-chrome]",
		) as HTMLElement;

		const chromeOpacity = () => {
			return Number(getComputedStyle(floatingChrome).opacity);
		};

		(document.activeElement as HTMLElement | null)?.blur();

		document.dispatchEvent(
			new PointerEvent("pointerdown", { pointerType: "mouse" }),
		);

		surface.focus();
		await new Promise((resolve) => setTimeout(resolve, 300));
		await expect(win).not.toHaveAttribute("data-keyboard-focus");
		await expect(chromeOpacity()).toBe(0);
		surface.blur();
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
		surface.focus();
		await expect(win).toHaveAttribute("data-keyboard-focus");
		await waitFor(() => expect(chromeOpacity()).toBe(1));
		surface.blur();
		await expect(win).not.toHaveAttribute("data-keyboard-focus");
		await expectNoLayoutIssues(win);
	},
};

export const FloatingWindowResize: Story = {
	name: "Floating window resize",
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => {
		const [width, setWidth] = createSignal(320);

		return (
			<Screen class="relative h-dvh w-full bg-background text-foreground">
				<output data-testid="width">{width()}</output>
				<VoiceFloatingWindow
					tile={people[1] as VoiceTileData}
					channelName="Hangout"
					width={width()}
					onWidthChange={setWidth}
					onReturn={() => {}}
					onDismiss={() => {}}
					onDisconnect={() => {}}
				/>
			</Screen>
		);
	},
	play: async ({ canvasElement }) => {
		const output = within(canvasElement).getByTestId("width");

		const win = await waitFor(() => {
			const found = document.querySelector<HTMLElement>(
				"[data-voice-floating]",
			);

			if (!found) throw new Error("missing floating window");

			return found;
		});

		const surface = win.querySelector("[data-floating-surface]") as HTMLElement;

		surface.focus();
		await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
		await expect(output).toHaveTextContent("336");
		await userEvent.keyboard("{Shift>}{ArrowUp}{/Shift}");
		await expect(output).toHaveTextContent("352");
		await expect(win.getBoundingClientRect().width).toBeCloseTo(352, 0);
		await expect(win).toHaveAttribute("data-corner", "br");
		await userEvent.keyboard("{Shift>}{ArrowDown}{ArrowLeft}{/Shift}");
		await expect(output).toHaveTextContent("320");

		for (let step = 0; step < 12; step++) {
			await userEvent.keyboard("{Shift>}{ArrowLeft}{/Shift}");
		}

		await expect(output).toHaveTextContent("220");

		for (let step = 0; step < 30; step++) {
			await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
		}

		const max = Math.min(
			560,
			window.innerWidth - 32,
			((window.innerHeight - 32) * 16) / 9,
		);

		await expect(Number(output.textContent)).toBeCloseTo(max, 0);
		await userEvent.keyboard("{ArrowLeft}");
		await expect(win).toHaveAttribute("data-corner", "bl");
		await expect(Number(output.textContent)).toBeCloseTo(max, 0);
	},
};

const joinFromPrompt = fn();

export const DesktopJoinPrompt: Story = {
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => (
		<Screen class="flex min-h-dvh flex-col items-center justify-center gap-12 bg-card p-6 text-foreground">
			<div data-testid="empty" class="flex w-full justify-center">
				<VoiceJoinPrompt channelName="Lounge" onJoin={joinFromPrompt} />
			</div>
			<div data-testid="two" class="flex w-full justify-center">
				<VoiceJoinPrompt
					channelName="Lounge"
					participants={people.slice(0, 2)}
					onJoin={joinFromPrompt}
				/>
			</div>
			<div data-testid="many" class="flex w-full justify-center">
				<VoiceJoinPrompt
					channelName="Lounge"
					participants={people}
					onJoin={joinFromPrompt}
				/>
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const text = (id: string) => {
			return canvasElement.querySelector(
				`[data-testid="${id}"] [data-voice-join-text]`,
			)?.textContent;
		};

		await expect(text("empty")).toBe(
			"This voice channel is empty. Join to get the conversation started!",
		);

		await expect(text("two")).toBe("Lou and Lis are here.");

		await expect(text("many")).toBe(
			`Lou, Lis and ${people.length - 2} others are here.`,
		);

		const button = within(
			canvasElement.querySelector('[data-testid="two"]') as HTMLElement,
		).getByRole("button", { name: "Join voice" });

		const prompt = button.closest("[data-voice-join-prompt]") as HTMLElement;
		const buttonBox = button.getBoundingClientRect();
		const promptBox = prompt.getBoundingClientRect();

		await expect(buttonBox.height).toBe(36);

		await expect(
			Math.abs(
				buttonBox.left +
					buttonBox.width / 2 -
					(promptBox.left + promptBox.width / 2),
			),
		).toBeLessThan(1);

		await userEvent.click(button);
		await expect(joinFromPrompt).toHaveBeenCalledTimes(1);
		await expectNoLayoutIssues(canvasElement);
	},
};

const lockedJoin = fn();
const lockedChat = fn();

export const JoinDisabled: Story = {
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => (
		<Screen class="flex min-h-dvh flex-col items-center justify-center gap-12 bg-card p-6 text-foreground">
			<div data-testid="prompt-empty" class="flex w-full justify-center">
				<VoiceJoinPrompt
					channelName="Lounge"
					joinDisabled
					onJoin={lockedJoin}
				/>
			</div>
			<div data-testid="prompt-full" class="flex w-full justify-center">
				<VoiceJoinPrompt
					channelName="Lounge"
					participants={people.slice(0, 2)}
					joinDisabled
					onJoin={lockedJoin}
				/>
			</div>
			<div
				data-testid="panel"
				class="w-full max-w-[400px] rounded-t-sheet bg-popover"
			>
				<VoiceJoinPanel
					channelName="Hangout"
					participants={people.slice(0, 3)}
					joinDisabled
					onJoin={lockedJoin}
					onOpenChat={lockedChat}
					onClose={() => {}}
				/>
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		lockedJoin.mockClear();
		lockedChat.mockClear();

		const canvas = within(canvasElement);

		await expect(
			canvas.queryByRole("button", { name: "Join voice" }),
		).toBeNull();

		await expect(
			canvas.queryByRole("button", { name: "Join muted" }),
		).toBeNull();

		await expect(
			canvasElement.querySelectorAll("[data-voice-join-disabled]"),
		).toHaveLength(3);

		await expect(
			canvas.getAllByText("You can't join this voice channel."),
		).toHaveLength(3);

		await expect(
			canvasElement.querySelector(
				'[data-testid="prompt-empty"] [data-voice-join-text]',
			)?.textContent,
		).toBe("This voice channel is empty.");

		const panel = within(canvas.getByTestId("panel"));

		await expect(
			within(panel.getByRole("list", { name: "In Hangout" })).getAllByRole(
				"listitem",
			),
		).toHaveLength(3);

		await userEvent.click(panel.getByRole("button", { name: "Open chat" }));
		await expect(lockedChat).toHaveBeenCalledTimes(1);
		await expect(lockedJoin).not.toHaveBeenCalled();
		await expectNoLayoutIssues(canvasElement);
	},
};

export const JoinDrawerDisabled: Story = {
	render: () => (
		<Screen>
			<VoiceJoinDrawer
				initialOpen
				channelName="Hangout"
				joinDisabled
				onJoin={lockedJoin}
				onOpenChat={() => {}}
			/>
		</Screen>
	),
	play: async () => {
		const dialog = await screen.findByRole("dialog", { name: "Join Hangout" });

		await waitFor(() =>
			expect(
				within(dialog).getByText("You can't join this voice channel."),
			).toBeVisible(),
		);

		await expect(
			within(dialog).getByText("This voice channel is empty."),
		).toBeVisible();

		await expect(
			within(dialog).queryByRole("button", { name: "Join voice" }),
		).toBeNull();

		await expectNoLayoutIssues(dialog);
	},
};

export const TileBannerFill: Story = {
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => (
		<Screen class="flex min-h-dvh bg-background p-4">
			<div class="h-60 w-96">
				<VoiceTile
					tile={{
						id: "banner",
						name: "Banner",
						avatarSrc: storyImages.tealIcon(),
						bannerFill: "linear-gradient(135deg, #112233, #445566)",
					}}
					class="size-full"
				/>
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const tile = canvasElement.querySelector(
			"[data-voice-tile]",
		) as HTMLElement;

		await expect(tile.style.background).toContain("linear-gradient");
		await expect(tile.style.background).toContain("rgb(17, 34, 51)");
	},
};

const silentCamera = () => {
	const canvas = document.createElement("canvas");
	const stream = canvas.captureStream(0);

	onCleanup(() => {
		for (const track of stream.getTracks()) track.stop();
	});

	return stream;
};

export const AvatarUntilFirstFrame: Story = {
	parameters: { viewport: { defaultViewport: "responsive" } },
	render: () => (
		<Screen class="flex min-h-dvh gap-4 bg-background p-4">
			<div data-story-tile="waiting" class="h-60 w-96">
				<VoiceTile
					tile={{
						id: "waiting",
						name: "Waiting",
						color: "#0f766e",
						stream: silentCamera(),
					}}
					class="size-full"
				/>
			</div>
			<div data-story-tile="live" class="h-60 w-96">
				<VoiceTile
					tile={{
						id: "live",
						name: "Live",
						color: "#7c2d12",
						stream: fakeCamera("Live", 30),
					}}
					class="size-full"
				/>
			</div>
		</Screen>
	),
	play: async ({ canvasElement }) => {
		const tile = (name: string) => {
			return canvasElement.querySelector(
				`[data-story-tile="${name}"]`,
			) as HTMLElement;
		};

		await waitFor(() =>
			expect(
				tile("live").querySelector("video[data-video-surface][data-painted]"),
			).not.toBeNull(),
		);

		await expect(
			tile("live").querySelector("[data-tile-avatar-area]"),
		).toBeNull();

		const waiting = tile("waiting");

		const video = waiting.querySelector(
			"video[data-video-surface]",
		) as HTMLVideoElement;

		await expect(
			waiting.querySelector("[data-tile-avatar-area]"),
		).not.toBeNull();

		await expect(video.hasAttribute("data-painted")).toBe(false);
		await expect(getComputedStyle(video).opacity).toBe("0");

		const shell = waiting.querySelector("[data-voice-tile]") as HTMLElement;

		await expect(shell.style.background).toContain("rgb(15, 118, 110)");

		const box = shell.getBoundingClientRect();
		const avatar = waiting.querySelector("[data-tile-avatar-area] > *");

		await expect(Math.round(box.width)).toBe(384);
		await expect(Math.round(box.height)).toBe(240);

		await expect(avatar?.getBoundingClientRect().height ?? 0).toBeGreaterThan(
			40,
		);
	},
};
