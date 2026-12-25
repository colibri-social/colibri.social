import { describe, expect, it } from "vitest";
import { androidMicrophones, selectedMicrophone } from "./android-microphones";

const SPEAKERPHONE = { id: "speaker", label: "Speakerphone" };
const EARPIECE = { id: "earpiece", label: "Headset earpiece" };
const BLUETOOTH = { id: "bluetooth", label: "Bluetooth headset" };

describe("androidMicrophones", () => {
	it("lists the phone once next to a Bluetooth headset", () => {
		expect(androidMicrophones([SPEAKERPHONE, EARPIECE, BLUETOOTH])).toEqual([
			{ id: "speaker", label: "Phone microphone", aliases: ["earpiece"] },
			{ id: "bluetooth", label: "Bluetooth microphone" },
		]);
	});

	it("prefers the speakerphone in any order and falls back to the earpiece", () => {
		expect(androidMicrophones([EARPIECE, SPEAKERPHONE])[0]?.id).toBe("speaker");

		expect(androidMicrophones([EARPIECE])).toEqual([
			{ id: "earpiece", label: "Phone microphone", aliases: [] },
		]);
	});

	it("names wired and USB microphones and keeps unknown labels", () => {
		expect(
			androidMicrophones([
				{ id: "w", label: "Wired headset" },
				{ id: "u", label: "USB audio" },
				{ id: "x", label: "Studio mic" },
			]),
		).toEqual([
			{ id: "w", label: "Headset microphone" },
			{ id: "u", label: "USB microphone" },
			{ id: "x", label: "Studio mic" },
		]);

		expect(androidMicrophones([])).toEqual([]);
	});
});

describe("selectedMicrophone", () => {
	const microphones = androidMicrophones([SPEAKERPHONE, EARPIECE, BLUETOOTH]);

	it("shows a saved earpiece as the phone microphone", () => {
		expect(selectedMicrophone(microphones, "earpiece")).toBe("speaker");
	});

	it("keeps every other saved value", () => {
		expect(selectedMicrophone(microphones, "bluetooth")).toBe("bluetooth");
		expect(selectedMicrophone(microphones, "missing")).toBe("missing");
		expect(selectedMicrophone(microphones, undefined)).toBeUndefined();
	});
});
