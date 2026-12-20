import { afterEach, describe, expect, it } from "vitest";
import { DEV_PATH, menuItem, mount, TEXT, until } from "./desktop-test-kit";
import {
	closeMenu,
	findArticle,
	openMenu,
	resetMessageActions,
	TRAIL,
} from "./message-actions-test-kit";

afterEach(resetMessageActions);

describe("message rendering", () => {
	it("highlights role mentions, crowns the owner and renders Bluesky posts", async () => {
		await mount(`/app/c/${TRAIL}/${TEXT}/planning`);
		await findArticle("Route options");

		const mention = await findArticle("Route options");

		expect(
			mention
				.querySelector("[data-highlight]")
				?.getAttribute("data-highlight") ??
				mention.getAttribute("data-highlight"),
		).toBe("mention");

		expect(mention.querySelector("[data-owner-badge]")).not.toBeNull();

		const plain = await findArticle("In! I can drive");

		expect(plain.querySelector("[data-owner-badge]")).toBeNull();

		const post = await findArticle("Latest from the guides");

		await until(() => !!post.querySelector("[data-bluesky-embed]"));

		expect(post.querySelector("[data-bluesky-embed]")?.textContent).toContain(
			"Tre Cime loop is open again",
		);
	});

	it("keeps reply where the viewer can post", async () => {
		await mount(DEV_PATH);

		const article = await findArticle("Signals docs");

		await openMenu(article, "Reply");
		expect(menuItem("Reply")).toBeTruthy();
		await closeMenu();
	});
});
