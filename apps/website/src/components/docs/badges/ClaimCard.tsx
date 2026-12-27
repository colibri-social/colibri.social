import {
	createNetworkLabeler,
	createSupporterLinkTransport,
	fetchSupporterAccount,
	formatVerifiedAt,
	openSharedSession,
	resolveDidToHandle,
	type SharedSession,
	signInFromBadgeDocs,
} from "@colibri-social/app/supporter";
import { classifyThrown, createLogger } from "@colibri-social/lib";
import {
	createSignal,
	Match,
	onCleanup,
	onMount,
	Show,
	Switch,
} from "solid-js";
import { BadgeChip } from "./BadgeChip";
import {
	CARD_CLASS,
	CardBody,
	CardButton,
	CardLink,
	CheckingSignIn,
} from "./card-parts";
import {
	CLAIM_SECTION_ID,
	type ClaimState,
	claimStateFor,
	type Notice,
	supporterBadge,
	takeNotice,
} from "./claim-state";

const log = createLogger("badges");

const OPEN_COLLECTIVE_URL = "https://opencollective.com/colibri-social";
const OPEN_COLLECTIVE_SIGN_IN_URL = "https://opencollective.com/signin";

const SIGN_IN_AGAIN: Notice = {
	tone: "error",
	text: "Your sign-in no longer works here. Sign in again to continue.",
};

const labeler = createNetworkLabeler();

const loadClaim = async (did: string) => {
	const [account, page, definitions, handle] = await Promise.all([
		fetchSupporterAccount(did),
		labeler.queryLabels([did]),
		labeler.definitions().catch(() => []),
		resolveDidToHandle(did),
	]);

	return claimStateFor({
		did,
		handle,
		account,
		badge: supporterBadge(page.labels, definitions),
	});
};

const transportFor = (session: SharedSession) => {
	return createSupporterLinkTransport({
		serviceAuth: session.serviceAuth,
		native: () => false,
	});
};

const SignedInAs = (props: { name: string }) => {
	return (
		<>
			Signed in as <strong>{props.name}</strong>. To sign out or switch
			accounts, <CardLink href="/app">open Colibri</CardLink>.
		</>
	);
};

export default function ClaimCard() {
	const [state, setState] = createSignal<ClaimState>({ step: "loading" });
	const [notice, setNotice] = createSignal<Notice>();
	const [busy, setBusy] = createSignal(false);

	let session: SharedSession | undefined;

	const at = <Step extends ClaimState["step"]>(step: Step) => {
		const current = state();

		return current.step === step
			? (current as Extract<ClaimState, { step: Step }>)
			: undefined;
	};

	const refresh = async () => {
		setBusy(true);

		try {
			if (!session) {
				const opened = await openSharedSession();

				if (opened.status !== "signedIn") {
					setState({ step: opened.status });

					return;
				}

				session = opened.session;
			}

			setState(await loadClaim(session.did));
		} catch (error) {
			log.warn("loading the supporter badge failed", {
				code: classifyThrown(error).code,
			});

			setState({ step: "unreachable" });
		} finally {
			setBusy(false);
		}
	};

	const attempt = async (
		action: (session: SharedSession) => Promise<void>,
		failure: string,
	) => {
		if (!session) return;

		setBusy(true);
		setNotice(undefined);

		try {
			await action(session);
		} catch (error) {
			const { code, needsReauth } = classifyThrown(error);

			log.error("changing the Open Collective link failed", { code });
			setBusy(false);

			if (needsReauth) {
				session = undefined;
				setState({ step: "signedOut" });
				setNotice(SIGN_IN_AGAIN);

				return;
			}

			setNotice({ tone: "error", text: failure });
		}
	};

	const connect = () => {
		return attempt(async (current) => {
			window.location.assign(await transportFor(current).start("docs"));
		}, "Couldn't open Open Collective. Try again.");
	};

	const disconnect = () => {
		return attempt(async (current) => {
			const { negatedLabelVals } = await transportFor(current).unlink();

			await refresh();

			setNotice({
				tone: "success",
				text:
					negatedLabelVals.length > 0
						? "Disconnected. Your supporter badge is gone."
						: "Disconnected.",
			});
		}, "Couldn't disconnect. Try again.");
	};

	const checkAgain = () => {
		setNotice(undefined);

		return refresh();
	};

	onMount(() => {
		const onPageShow = (event: PageTransitionEvent) => {
			if (event.persisted) void refresh();
		};

		window.addEventListener("pageshow", onPageShow);
		onCleanup(() => window.removeEventListener("pageshow", onPageShow));

		const returned = takeNotice(window.location, window.history);

		if (returned) {
			setNotice(returned);
			document.getElementById(CLAIM_SECTION_ID)?.scrollIntoView();
		}

		void refresh();
	});

	return (
		<section
			aria-label="Claim your badge"
			aria-busy={busy()}
			data-claim-card={state().step}
			class={CARD_CLASS}
		>
			<div role="status" class="empty:hidden">
				<Show when={notice()}>
					{(current) => (
						<p
							class="text-sm font-semibold"
							classList={{
								"text-(--sl-color-green-high)": current().tone === "success",
								"text-(--sl-color-red-high)": current().tone === "error",
							}}
						>
							{current().text}
						</p>
					)}
				</Show>
			</div>
			<Switch>
				<Match when={at("loading")}>
					<CheckingSignIn />
				</Match>
				<Match when={at("signedOut")}>
					<CardBody
						title="Sign in to claim your badge"
						actions={
							<CardButton primary onClick={signInFromBadgeDocs}>
								Sign in
							</CardButton>
						}
						footer="This also signs you in to Colibri in this browser."
					>
						Use the account that should get the badge.
					</CardBody>
				</Match>
				<Match when={at("unreachable")}>
					<CardBody
						title="Your badge couldn't be loaded"
						actions={
							<CardButton primary disabled={busy()} onClick={checkAgain}>
								Try again
							</CardButton>
						}
					>
						Check your connection, then try again.
					</CardBody>
				</Match>
				<Match when={at("unlinked")}>
					{(current) => (
						<CardBody
							title="Connect Open Collective"
							actions={
								<CardButton primary disabled={busy()} onClick={connect}>
									Connect
								</CardButton>
							}
							footer={<SignedInAs name={current().name} />}
						>
							Use the account you contributed with. Contributed as a guest?{" "}
							<CardLink href={OPEN_COLLECTIVE_SIGN_IN_URL}>
								Claim your profile
							</CardLink>{" "}
							first.
						</CardBody>
					)}
				</Match>
				<Match when={at("linked")}>
					{(current) => (
						<CardBody
							title={
								<Show when={current().badge} fallback="No contribution found">
									{(badge) => (
										<span class="flex flex-wrap items-center gap-2">
											Your badge <BadgeChip definition={badge()} />
										</span>
									)}
								</Show>
							}
							actions={
								<>
									<CardButton disabled={busy()} onClick={checkAgain}>
										Check again
									</CardButton>
									<CardButton disabled={busy()} onClick={disconnect}>
										Disconnect
									</CardButton>
								</>
							}
							footer={<SignedInAs name={current().name} />}
						>
							Connected to{" "}
							<strong>
								{current().account.account
									? `@${current().account.account}`
									: "Open Collective"}
							</strong>
							<Show when={formatVerifiedAt(current().account.verifiedAt)}>
								{(date) => <> since {date()}</>}
							</Show>
							.
							<Show when={!current().badge}>
								{" "}
								<CardLink href={OPEN_COLLECTIVE_URL}>
									Contribute to Colibri
								</CardLink>{" "}
								to get a badge.
							</Show>
						</CardBody>
					)}
				</Match>
			</Switch>
		</section>
	);
}
