import { createSignal } from "solid-js";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { LinkWarning } from "../LinkWarning/LinkWarning";
import { RichTextProvider } from "./context";
import { build, f, mark } from "./fixtures";
import { RichTextRenderer } from "./RichText";
import {
	Frame,
	onChannelOpen,
	onExternalLink,
	onLinkConfirm,
	onLinkOpen,
	onNavigate,
	resolvers,
} from "./story-setup";

const meta = {
	title: "Messaging/Rich text/Links",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const LINKS = build([
	mark("Docs", f.link("https://colibri.social/docs")),
	"\n",
	mark("https://bsky.app/profile/lou", f.link("https://bsky.app/profile/lou")),
	"\n",
	mark("Join us", f.link("https://colibri.social/invite/abc123")),
	"\n",
	mark("this channel", f.link("https://colibri.social/c/general")),
	"\n",
	mark("click me", f.link("javascript:alert(1)")),
	"\n",
	mark("google.com", f.link("https://evil.example/login")),
	"\n",
	mark("Mail us", f.link("mailto:hi@colibri.social")),
]);

export const Links: Story = {
	render: () => <Frame value={LINKS} />,
	play: async ({ canvasElement }) => {
		onLinkOpen.mockClear();
		onNavigate.mockClear();

		const canvas = within(canvasElement);
		const docs = canvas.getByRole("link", { name: "Docs" });

		await expect(docs).toHaveAttribute("target", "_blank");
		await expect(docs).toHaveAttribute("rel", "noreferrer noopener");
		await expect(docs).not.toHaveAttribute("title");
		await userEvent.hover(docs);

		await waitFor(
			() =>
				expect(screen.getByRole("tooltip")).toHaveTextContent(
					"https://colibri.social/docs",
				),
			{ timeout: 2000 },
		);

		await userEvent.click(docs);

		await waitFor(() =>
			expect(screen.queryByRole("tooltip")).not.toBeInTheDocument(),
		);

		await userEvent.unhover(docs);

		await expect(onLinkOpen).toHaveBeenCalledWith(
			"https://colibri.social/docs",
			expect.anything(),
		);

		const bare = canvas.getByRole("link", {
			name: "https://witchsky.app/profile/lou",
		});

		await expect(bare).toHaveAttribute(
			"href",
			"https://witchsky.app/profile/lou",
		);

		const invite = canvas.getByRole("link", { name: "Join us" });

		await expect(invite).toHaveAttribute("href", "/app/invite/abc123");
		await expect(invite).not.toHaveAttribute("target");
		await userEvent.click(invite);

		await expect(onNavigate).toHaveBeenCalledWith(
			"/app/invite/abc123",
			expect.anything(),
		);

		await expect(
			canvasElement.querySelector("[data-channel='general']"),
		).toHaveTextContent("#general");

		const unsafe = canvasElement.querySelectorAll(
			"[data-facet-type='unsafe-link']",
		);

		await expect(unsafe.length).toBe(2);

		await expect(unsafe[0]).toHaveTextContent(
			"[click me](javascript:alert(1))",
		);

		await expect(unsafe[1]).toHaveTextContent(
			"[google.com](https://evil.example/login)",
		);

		await expect(canvas.getByRole("link", { name: "Mail us" })).toHaveAttribute(
			"href",
			"mailto:hi@colibri.social",
		);
	},
};

const ConfirmedLinks = () => {
	const [pending, setPending] = createSignal<{
		url: string;
		disguised: boolean;
	}>();

	const [open, setOpen] = createSignal(false);

	return (
		<RichTextProvider
			value={{
				...resolvers,
				platform: "mobile",
				onExternalLink: (url, link) => {
					onExternalLink(url, link);
					setPending({ url, disguised: link.disguised });
					setOpen(true);
				},
			}}
		>
			<div class="min-h-dvh bg-background p-4 text-base leading-message text-foreground">
				<RichTextRenderer value={LINKS} />
			</div>
			<LinkWarning
				open={open()}
				onOpenChange={setOpen}
				url={pending()?.url ?? ""}
				disguised={pending()?.disguised}
				platform="mobile"
				onConfirm={onLinkConfirm}
			/>
		</RichTextProvider>
	);
};

const THREAD_LINKS = build([
	"See ",
	mark("spring", f.link("https://colibri.social/c/general/t/spring-tuning")),
	"\n",
	mark("unknown", f.link("https://colibri.social/c/rules/t/missing")),
	"\n",
	mark("hidden", f.link("https://colibri.social/c/secret/t/spring-tuning")),
	"\n",
	mark("waiting", f.link("https://colibri.social/c/pending/t/spring-tuning")),
]);

export const ThreadLinks: Story = {
	render: () => <Frame value={THREAD_LINKS} platform="desktop" />,
	play: async ({ canvasElement }) => {
		onNavigate.mockClear();
		onChannelOpen.mockClear();

		const chips = () => {
			return Array.from(
				canvasElement.querySelectorAll<HTMLElement>(
					"[data-facet-type='thread']",
				),
			);
		};

		await expect(chips()).toHaveLength(4);

		const [spring, unknown, hidden, waiting] = chips();

		await expect(spring).toHaveTextContent("#general");
		await expect(spring).toHaveTextContent("Spring tuning");
		await expect(spring.querySelector("[data-icon='thread']")).not.toBeNull();

		await expect(spring).toHaveAttribute(
			"href",
			"https://colibri.social/c/general/t/spring-tuning",
		);

		await expect(unknown).toHaveTextContent("Info");
		await expect(unknown).toHaveTextContent("#rules");
		await expect(unknown).toHaveTextContent("Thread");
		await expect(hidden).toHaveAttribute("data-locked");
		await expect(hidden).toHaveTextContent("No access");
		await expect(waiting).toHaveAttribute("data-loading");
		await userEvent.click(spring);

		await expect(onNavigate).toHaveBeenCalledWith(
			"https://colibri.social/c/general/t/spring-tuning",
			expect.anything(),
		);

		await expect(onChannelOpen).not.toHaveBeenCalled();
	},
};

const MESSAGE_LINKS = build([
	"See ",
	mark("this", f.link("https://colibri.social/c/general/m/3kmsg")),
	"\n",
	mark(
		"that",
		f.link("https://colibri.social/c/general/t/spring-tuning/m/3kreply"),
	),
	"\n",
	mark("hidden", f.link("https://colibri.social/c/secret/m/3kmsg")),
	"\n",
	mark("waiting", f.link("https://colibri.social/c/pending/m/3kmsg")),
]);

export const MessageLinks: Story = {
	render: () => <Frame value={MESSAGE_LINKS} platform="desktop" />,
	play: async ({ canvasElement }) => {
		onNavigate.mockClear();
		onChannelOpen.mockClear();

		const chips = () => {
			return Array.from(
				canvasElement.querySelectorAll<HTMLElement>(
					"[data-facet-type='message']",
				),
			);
		};

		await expect(chips()).toHaveLength(4);

		const [plain, threaded, hidden, waiting] = chips();

		await expect(plain).toHaveTextContent("#general");
		await expect(plain).toHaveAccessibleName("#general Message");
		await expect(plain.querySelector(".sr-only")).toHaveTextContent("Message");
		await expect(plain).toHaveAttribute("data-message", "3kmsg");
		await expect(plain.querySelector("[data-icon='thread']")).toBeNull();
		await expect(threaded).toHaveTextContent("Spring tuning");
		await expect(threaded).toHaveTextContent("Spring tuning");
		await expect(threaded.querySelector("[data-icon='thread']")).not.toBeNull();

		await expect(threaded).toHaveAttribute(
			"href",
			"https://colibri.social/c/general/t/spring-tuning/m/3kreply",
		);

		await expect(hidden).toHaveAttribute("data-locked");
		await expect(waiting).toHaveAttribute("data-loading");
		await userEvent.click(plain);

		await expect(onNavigate).toHaveBeenCalledWith(
			"https://colibri.social/c/general/m/3kmsg",
			expect.anything(),
		);

		await expect(onChannelOpen).not.toHaveBeenCalled();
	},
};

export const LinksWithConfirmation: Story = {
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <ConfirmedLinks />,
	play: async ({ canvasElement }) => {
		onExternalLink.mockClear();
		onLinkConfirm.mockClear();

		const canvas = within(canvasElement);
		const disguised = canvas.getByRole("link", { name: "google.com" });

		await expect(disguised).toHaveAttribute("data-disguised", "true");
		await userEvent.click(disguised);

		await expect(onExternalLink).toHaveBeenCalledWith(
			"https://evil.example/login",
			{ label: "google.com", disguised: true },
		);

		const drawer = await screen.findByRole("dialog", {
			name: "Open external link?",
		});

		await expect(drawer).toHaveTextContent("different address");

		await expect(
			drawer.querySelector("[data-link-warning-url]"),
		).toHaveTextContent("https://evil.example/login");

		await userEvent.click(
			within(drawer).getByRole("button", { name: "Cancel" }),
		);

		await expect(onLinkConfirm).not.toHaveBeenCalled();

		await expect(
			canvasElement.querySelectorAll("[data-facet-type='unsafe-link']").length,
		).toBe(1);
	},
};
