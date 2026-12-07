import { ColibriClient } from "@colibri-social/sdk";
import { FileStore } from "@colibri-social/sdk/file-store";

const identifier = process.env.COLIBRI_IDENTIFIER;
const password = process.env.COLIBRI_PASSWORD;

if (!identifier || !password) {
	console.error(
		"Set COLIBRI_IDENTIFIER and COLIBRI_PASSWORD to the bot's handle and app password.",
	);

	process.exit(1);
}

const client = await ColibriClient.login({
	identifier,
	password,
	appView: process.env.COLIBRI_APPVIEW,
	plc: process.env.COLIBRI_PLC,
	store: new FileStore(process.env.COLIBRI_STATE ?? ".colibri-bot.json"),
});

client.on("message", async (message) => {
	if (message.text.trim() !== "!ping") return;

	await message.reply("Pong!");
});

client.on("error", (error) => {
	console.error("A handler failed:", error);
});

process.on("SIGINT", () => {
	client.close();
	process.exit(0);
});

console.log(
	`Signed in as ${client.did}. Send !ping in any Space the bot is in.`,
);
