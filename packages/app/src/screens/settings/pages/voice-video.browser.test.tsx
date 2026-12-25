import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DEVICE_KEYS } from "../../../data/device-prefs";
import {
	AUTOMATIC_SCREEN_CODEC,
	screenCodecOverride,
} from "../../../data/screen-codec-override";
import { voiceSettings } from "../../../data/voice-settings";
import { cleanup, mountPage } from "./page-test-kit";
import VoiceVideoPage from "./voice-video";

const original = navigator.mediaDevices;
const deviceListeners = new Set<() => void>();

const fakeStream = (kind: "audio" | "video") => {
	if (kind === "video") {
		const canvas = document.createElement("canvas");

		canvas.width = 64;
		canvas.height = 48;
		canvas.getContext("2d")?.fillRect(0, 0, 64, 48);

		return canvas.captureStream(10);
	}

	const context = new AudioContext();
	const tone = context.createOscillator();
	const out = context.createMediaStreamDestination();

	tone.connect(out);
	tone.start();

	return out.stream;
};

const stubDevices = (
	options: {
		cameraDenied?: boolean;
		locked?: boolean;
		microphoneDenied?: boolean;
	} = {},
) => {
	let locked = !!options.locked;

	const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
		if (constraints.video && options.cameraDenied) {
			throw new DOMException("Permission denied", "NotAllowedError");
		}

		if (constraints.audio && options.microphoneDenied) {
			throw new DOMException("Permission denied", "NotAllowedError");
		}

		if (constraints.audio) locked = false;

		return fakeStream(constraints.video ? "video" : "audio");
	});

	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: {
			getUserMedia,
			enumerateDevices: async () =>
				locked
					? [{ deviceId: "", kind: "audioinput", label: "" }]
					: [
							{ deviceId: "mic-1", kind: "audioinput", label: "Desk mic" },
							{ deviceId: "mic-2", kind: "audioinput", label: "Headset" },
							{
								deviceId: "out-1",
								kind: "audiooutput",
								label: "Desk speakers",
							},
							{ deviceId: "cam-1", kind: "videoinput", label: "Webcam" },
						],
			addEventListener: (_: string, listener: () => void) =>
				deviceListeners.add(listener),
			removeEventListener: (_: string, listener: () => void) =>
				deviceListeners.delete(listener),
		},
	});

	return getUserMedia;
};

afterEach(() => {
	vi.restoreAllMocks();
	cleanup();
	deviceListeners.clear();
	voiceSettings().update({ microphone: undefined, speaker: undefined });
	localStorage.removeItem(DEVICE_KEYS.voiceSettings);
	screenCodecOverride()[1](AUTOMATIC_SCREEN_CODEC);
	localStorage.removeItem(DEVICE_KEYS.screenCodec);

	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: original,
	});
});

it("tests the microphone, previews the camera and syncs voice view options", async () => {
	const getUserMedia = stubDevices();
	const { store } = await mountPage(() => <VoiceVideoPage platform="mobile" />);

	const video = () => {
		return document.querySelector<HTMLVideoElement>("video[data-camera-video]");
	};

	await expect
		.element(page.getByRole("button", { name: "Preview camera" }))
		.toBeVisible();

	expect(
		getUserMedia.mock.calls.some(([constraints]) => !!constraints.video),
	).toBe(false);

	await userEvent.click(page.getByRole("button", { name: "Preview camera" }));
	await expect.poll(() => video()?.srcObject).toBeTruthy();

	const preview = video()?.srcObject as MediaStream;

	await userEvent.click(page.getByRole("button", { name: "Stop preview" }));
	await expect.poll(() => video()?.srcObject ?? null).toBeNull();

	expect(
		preview.getTracks().every((track) => track.readyState === "ended"),
	).toBe(true);

	await expect
		.element(page.getByRole("button", { name: "Preview camera" }))
		.toBeVisible();

	await userEvent.click(page.getByRole("button", { name: "Test microphone" }));

	await expect
		.element(page.getByRole("button", { name: "Stop test" }))
		.toBeVisible();

	expect(getUserMedia).toHaveBeenCalledWith(
		expect.objectContaining({
			audio: expect.objectContaining({ noiseSuppression: true }),
		}),
	);

	await userEvent.click(page.getByRole("button", { name: "Stop test" }));

	await expect
		.element(page.getByRole("button", { name: "Test microphone" }))
		.toBeVisible();

	await userEvent.click(page.getByText("Noise suppression"));

	await expect
		.poll(() =>
			JSON.parse(localStorage.getItem(DEVICE_KEYS.voiceSettings) ?? "{}"),
		)
		.toMatchObject({ noiseSuppression: false });

	await userEvent.click(page.getByText("Confirm before joining"));

	await expect
		.poll(() => store.preferences.client().voiceView.confirmJoin)
		.toBe(true);

	await userEvent.click(page.getByText("Show your own camera"));

	await expect
		.poll(() => store.preferences.client().voiceView.showOwnCamera)
		.toBe(false);
});

it("explains a blocked camera", async () => {
	stubDevices({ cameraDenied: true });
	await mountPage(() => <VoiceVideoPage platform="mobile" />);
	await userEvent.click(page.getByRole("button", { name: "Preview camera" }));

	await expect
		.element(
			page
				.getByText("Allow access in your device settings", { exact: false })
				.first(),
		)
		.toBeVisible();

	await expect
		.element(page.getByRole("button", { name: "Try again" }))
		.toBeVisible();
});

it("keeps the microphone test running when the device list refreshes", async () => {
	const getUserMedia = stubDevices();

	voiceSettings().update({ microphone: "mic-2" });
	await mountPage(() => <VoiceVideoPage platform="desktop" />);

	await expect
		.element(page.getByRole("button", { name: /Microphone/ }).first())
		.toMatchTextContent("Headset");

	await userEvent.click(page.getByRole("button", { name: "Test microphone" }));

	await expect
		.element(page.getByRole("button", { name: "Stop test" }))
		.toBeVisible();

	for (const listener of deviceListeners) listener();

	await new Promise((resolve) => setTimeout(resolve, 300));

	const audioCalls = getUserMedia.mock.calls.filter(
		([constraints]) => !!constraints.audio,
	);

	expect(audioCalls).toHaveLength(1);

	expect(audioCalls[0]?.[0].audio).toMatchObject({
		deviceId: { exact: "mic-2" },
	});

	await expect
		.element(page.getByRole("button", { name: "Stop test" }))
		.toBeVisible();
});

it("offers the screen codec override only in developer mode", async () => {
	stubDevices();

	Object.assign(navigator.mediaDevices, {
		getDisplayMedia: async () => fakeStream("video"),
	});

	const { store } = await mountPage(
		() => <VoiceVideoPage platform="desktop" />,
		{
			width: 1280,
			height: 900,
		},
	);

	await expect.element(page.getByText("Screen sharing")).toBeVisible();
	expect(document.querySelector("[data-screen-codec]")).toBeNull();

	await store.preferences.setClient({ developerMode: true });

	const codec = page.getByRole("button", { name: /Codec/ });

	await expect.element(codec).toBeVisible();
	await codec.click();
	await page.getByRole("option", { name: "VP9" }).click();

	await expect
		.poll(() => localStorage.getItem(DEVICE_KEYS.screenCodec))
		.toBe(JSON.stringify("video/vp9"));

	await store.preferences.setClient({ developerMode: false });

	await expect
		.poll(() => document.querySelector("[data-screen-codec]"))
		.toBeNull();
});

const desktopSize = { width: 1280, height: 900 };

const mountDesktop = () => {
	return mountPage(() => <VoiceVideoPage platform="desktop" />, desktopSize);
};

it("returns to the system default microphone", async () => {
	stubDevices();
	await mountDesktop();

	const microphone = page.getByRole("button", { name: /^Microphone/ });

	await expect.element(microphone).toBeEnabled();
	await microphone.click();
	await page.getByRole("option", { name: "Headset" }).click();
	await expect.poll(() => voiceSettings().settings().microphone).toBe("mic-2");
	await microphone.click();
	await page.getByRole("option", { name: "System default" }).click();

	await expect
		.poll(() => voiceSettings().settings().microphone)
		.toBeUndefined();

	expect(
		JSON.parse(localStorage.getItem(DEVICE_KEYS.voiceSettings) ?? "{}"),
	).not.toHaveProperty("microphone");

	await expect.element(microphone).toMatchTextContent("System default");
});

it("lists the devices outside a call after a click and releases the microphone", async () => {
	const getUserMedia = stubDevices({ locked: true });

	await mountDesktop();

	const unlock = page.getByRole("button", {
		name: "Speaker Choose a device",
	});

	await expect.element(unlock).toBeVisible();
	expect(getUserMedia).not.toHaveBeenCalled();
	await unlock.click();

	const speaker = page.getByRole("button", { name: /^Speaker/ });

	await expect.element(speaker).toMatchTextContent("System default");
	await speaker.click();
	await page.getByRole("option", { name: "Desk speakers" }).click();
	await expect.poll(() => voiceSettings().settings().speaker).toBe("out-1");
	expect(getUserMedia).toHaveBeenCalledTimes(1);

	const stream = await getUserMedia.mock.results[0]?.value;

	expect(
		stream.getTracks().every((track: MediaStreamTrack) => {
			return track.readyState === "ended";
		}),
	).toBe(true);
});

it("keeps the unlock button when microphone access is blocked", async () => {
	stubDevices({ locked: true, microphoneDenied: true });
	await mountDesktop();

	const unlock = page.getByRole("button", {
		name: "Microphone Choose a device",
	});

	await unlock.click();

	await expect
		.element(page.getByText("Couldn't list your devices").first())
		.toBeVisible();

	await expect.element(unlock).toBeEnabled();
});

it("keeps the speaker volume where the speaker can't be picked", async () => {
	const setSinkId = Object.getOwnPropertyDescriptor(
		HTMLMediaElement.prototype,
		"setSinkId",
	);

	Reflect.deleteProperty(HTMLMediaElement.prototype, "setSinkId");

	try {
		stubDevices();
		await mountDesktop();

		await expect
			.element(page.getByText("Speaker volume", { exact: true }))
			.toBeVisible();

		await expect
			.element(
				page.getByText("Your system chooses the speaker on this device."),
			)
			.toBeVisible();

		expect(
			page.getByRole("button", { name: /^Speaker/ }).elements(),
		).toHaveLength(0);
	} finally {
		if (setSinkId) {
			Object.defineProperty(HTMLMediaElement.prototype, "setSinkId", setSinkId);
		}
	}
});

const androidRoutes = [
	{ deviceId: "default", kind: "audioinput", label: "" },
	{ deviceId: "speaker", kind: "audioinput", label: "Speakerphone" },
	{ deviceId: "earpiece", kind: "audioinput", label: "Headset earpiece" },
	{ deviceId: "bluetooth", kind: "audioinput", label: "Bluetooth headset" },
];

it("lists each microphone once on Android", async () => {
	stubDevices();

	Object.assign(navigator.mediaDevices, {
		enumerateDevices: async () => androidRoutes,
	});

	vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
		"Mozilla/5.0 (Linux; Android 15) Chrome/150.0 Mobile",
	);

	voiceSettings().update({ microphone: "earpiece" });
	await mountDesktop();

	const microphone = page.getByRole("button", { name: /^Microphone/ });

	await expect.element(microphone).toMatchTextContent("Phone microphone");
	await microphone.click();

	await expect
		.poll(() =>
			page
				.getByRole("option")
				.elements()
				.map((option) => option.textContent?.trim()),
		)
		.toEqual(["System default", "Phone microphone", "Bluetooth microphone"]);

	await page.getByRole("option", { name: "Bluetooth microphone" }).click();

	await expect
		.poll(() => voiceSettings().settings().microphone)
		.toBe("bluetooth");

	await microphone.click();
	await page.getByRole("option", { name: "Phone microphone" }).click();

	await expect
		.poll(() => voiceSettings().settings().microphone)
		.toBe("speaker");
});
