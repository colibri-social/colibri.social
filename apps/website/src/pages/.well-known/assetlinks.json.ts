import type { APIRoute } from "astro";

const ANDROID_PACKAGE = "social.colibri.app";

const ANDROID_CERT_FINGERPRINTS: string[] = [
	"1D:91:49:E9:77:80:26:FD:A5:27:67:FC:1C:A4:F5:2F:F3:4F:E8:4D:02:19:BC:45:5E:2C:12:B0:DD:19:13:D0",
	"DE:D5:F2:60:70:66:74:2A:0F:CC:3E:F0:72:65:CB:5C:AA:6E:0E:32:C2:8E:EE:5C:B2:03:FB:CD:84:99:A5:B2",
];

export const GET: APIRoute = () => {
	const statements = [
		{
			relation: ["delegate_permission/common.handle_all_urls"],
			target: {
				namespace: "android_app",
				package_name: ANDROID_PACKAGE,
				sha256_cert_fingerprints: ANDROID_CERT_FINGERPRINTS,
			},
		},
	];

	return new Response(JSON.stringify(statements), {
		status: 200,
		headers: new Headers({
			"content-type": "application/json",
			"cache-control": "public, max-age=3600",
		}),
	});
};
