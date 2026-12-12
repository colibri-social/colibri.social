export type AppViewErrorCode =
	| "ActorNotFound"
	| "AlreadyBanned"
	| "AlreadyExists"
	| "AlreadyMember"
	| "ApplicationNotFound"
	| "AuthRequired"
	| "Banned"
	| "BlobNotFound"
	| "CategoryNotFound"
	| "ChannelNotFound"
	| "CommunityNotFound"
	| "CredentialsRejected"
	| "CredentialsUnavailable"
	| "DestinationForbidden"
	| "Forbidden"
	| "GifsNotConfigured"
	| "HandOverUnavailable"
	| "HostedByColibri"
	| "HostIsSignedInAccount"
	| "HostSignInUnavailable"
	| "HostUnreachable"
	| "IdentityMismatch"
	| "ImageTooLarge"
	| "InsufficientPermissions"
	| "InvalidDelegationToken"
	| "InvalidRequest"
	| "InvitationNotFound"
	| "KeyRejected"
	| "LabelNotFound"
	| "MemberNotFound"
	| "MessageNotFound"
	| "NotAMember"
	| "NotAuthorized"
	| "NotBanned"
	| "NotFetchable"
	| "NotFound"
	| "NotInVoice"
	| "NotMigratable"
	| "PdsUnavailable"
	| "PushNotConfigured"
	| "RateLimited"
	| "RateLimitsOff"
	| "RequestNotFound"
	| "ReadOnly"
	| "RoleHierarchy"
	| "RoleNotFound"
	| "RoleProtected"
	| "SelfLockout"
	| "SoleOwner"
	| "SoleOwnerOfCommunity"
	| "SpaceNotFound"
	| "SpacesUnsupported"
	| "UnsupportedImage"
	| "UpstreamFailure"
	| "VoiceUnavailable";

export type SocketErrorCode = "InvalidFrame" | "NotJoined" | "NotVoiceChannel";

export type LabelerErrorCode = "InvalidState" | "NotEnabled";

export type ServerErrorCode = "InternalError";

export type TransportErrorCode =
	| "Offline"
	| "Timeout"
	| "Unreachable"
	| "NetworkFailed";

export type SessionErrorCode =
	| "InvalidToken"
	| "ExpiredToken"
	| "ScopesMissing"
	| "SpaceAuthRejected"
	| "StorageStalled"
	| "HandleNotFound"
	| "OAuthDenied"
	| "OAuthInteractionRequired"
	| "OAuthGrantExpired"
	| "OAuthConfigRejected"
	| "OAuthMetadataUnreachable"
	| "OAuthProviderUnavailable"
	| "SignInFailed";

export type NativeErrorCode =
	| "NativeCancelled"
	| "NativeUnavailable"
	| "NativeFailed";

export type MediaErrorCode =
	| "TooManyFiles"
	| "FileTooLarge"
	| "ServerFileTooLarge"
	| "FileTooSmall"
	| "UnsupportedFileType"
	| "UploadFailed"
	| "DevicePermissionDenied"
	| "DeviceUnavailable";

export type VoiceErrorCode =
	| "VoiceJoinFailed"
	| "VoiceConnectionLost"
	| "VoiceStreamFailed";

export type StorageErrorCode =
	| "CacheUnavailable"
	| "PreferencesUnavailable"
	| "DraftUnavailable";

export type ClientErrorCode = "MalformedResponse" | "Unexpected";

export type ColibriErrorCode =
	| AppViewErrorCode
	| SocketErrorCode
	| LabelerErrorCode
	| ServerErrorCode
	| TransportErrorCode
	| SessionErrorCode
	| NativeErrorCode
	| MediaErrorCode
	| VoiceErrorCode
	| StorageErrorCode
	| ClientErrorCode;

export type ErrorDomain =
	| "appview"
	| "transport"
	| "session"
	| "native"
	| "media"
	| "voice"
	| "storage"
	| "client";

const APPVIEW_CODES = new Set<string>([
	"ActorNotFound",
	"AlreadyBanned",
	"AlreadyExists",
	"AlreadyMember",
	"ApplicationNotFound",
	"AuthRequired",
	"Banned",
	"BlobNotFound",
	"CategoryNotFound",
	"ChannelNotFound",
	"CommunityNotFound",
	"CredentialsRejected",
	"CredentialsUnavailable",
	"DestinationForbidden",
	"Forbidden",
	"GifsNotConfigured",
	"HandOverUnavailable",
	"HostedByColibri",
	"HostIsSignedInAccount",
	"HostSignInUnavailable",
	"HostUnreachable",
	"IdentityMismatch",
	"ImageTooLarge",
	"InsufficientPermissions",
	"InvalidDelegationToken",
	"InvalidRequest",
	"InvitationNotFound",
	"KeyRejected",
	"LabelNotFound",
	"MemberNotFound",
	"MessageNotFound",
	"NotAMember",
	"NotAuthorized",
	"NotBanned",
	"NotFetchable",
	"NotFound",
	"NotInVoice",
	"NotMigratable",
	"PdsUnavailable",
	"PushNotConfigured",
	"RateLimited",
	"RateLimitsOff",
	"RequestNotFound",
	"ReadOnly",
	"RoleHierarchy",
	"RoleNotFound",
	"RoleProtected",
	"SelfLockout",
	"SoleOwner",
	"SoleOwnerOfCommunity",
	"SpaceNotFound",
	"SpacesUnsupported",
	"UnsupportedImage",
	"UpstreamFailure",
	"VoiceUnavailable",
	"InvalidFrame",
	"NotJoined",
	"NotVoiceChannel",
	"InvalidState",
	"NotEnabled",
]);

export const isAppViewErrorCode = (
	value: string,
): value is AppViewErrorCode | SocketErrorCode | LabelerErrorCode => {
	return APPVIEW_CODES.has(value);
};

const DOMAIN_BY_CODE: Partial<Record<ColibriErrorCode, ErrorDomain>> = {
	InternalError: "appview",

	Offline: "transport",
	Timeout: "transport",
	Unreachable: "transport",
	NetworkFailed: "transport",

	InvalidToken: "session",
	ExpiredToken: "session",
	ScopesMissing: "session",
	SpaceAuthRejected: "session",
	StorageStalled: "session",
	HandleNotFound: "session",
	OAuthDenied: "session",
	OAuthInteractionRequired: "session",
	OAuthGrantExpired: "session",
	OAuthConfigRejected: "session",
	OAuthMetadataUnreachable: "session",
	OAuthProviderUnavailable: "session",
	SignInFailed: "session",

	NativeCancelled: "native",
	NativeUnavailable: "native",
	NativeFailed: "native",

	TooManyFiles: "media",
	FileTooLarge: "media",
	ServerFileTooLarge: "media",
	FileTooSmall: "media",
	UnsupportedFileType: "media",
	UploadFailed: "media",
	DevicePermissionDenied: "media",
	DeviceUnavailable: "media",

	VoiceJoinFailed: "voice",
	VoiceConnectionLost: "voice",
	VoiceStreamFailed: "voice",
	NotJoined: "voice",
	NotVoiceChannel: "voice",
	NotInVoice: "voice",
	DestinationForbidden: "voice",
	VoiceUnavailable: "voice",

	CacheUnavailable: "storage",
	PreferencesUnavailable: "storage",
	DraftUnavailable: "storage",

	MalformedResponse: "client",
	Unexpected: "client",
};

const NON_APPVIEW_CODES = (
	Object.keys(DOMAIN_BY_CODE) as Array<ColibriErrorCode>
).filter((code) => !APPVIEW_CODES.has(code));

export const ALL_ERROR_CODES: ReadonlyArray<ColibriErrorCode> = [
	...([...APPVIEW_CODES].sort() as Array<ColibriErrorCode>),
	...NON_APPVIEW_CODES,
];

export const domainOf = (code: ColibriErrorCode): ErrorDomain => {
	return (
		DOMAIN_BY_CODE[code] ?? (isAppViewErrorCode(code) ? "appview" : "client")
	);
};

const RETRYABLE_CODES = new Set<ColibriErrorCode>([
	"Offline",
	"Timeout",
	"Unreachable",
	"NetworkFailed",
	"RateLimited",
	"UpstreamFailure",
	"ReadOnly",
	"PdsUnavailable",
	"InternalError",
	"OAuthMetadataUnreachable",
	"VoiceConnectionLost",
	"UploadFailed",
]);

export const isRetryableCode = (code: ColibriErrorCode): boolean => {
	return RETRYABLE_CODES.has(code);
};

export const GONE_CODES: ReadonlyArray<ColibriErrorCode> = [
	"NotFound",
	"Forbidden",
	"CommunityNotFound",
	"ChannelNotFound",
	"MessageNotFound",
	"MemberNotFound",
	"NotAMember",
	"CategoryNotFound",
	"RoleNotFound",
	"ActorNotFound",
	"SpaceNotFound",
	"InvitationNotFound",
	"Banned",
];

export const isGoneCode = (code: ColibriErrorCode): boolean => {
	return GONE_CODES.includes(code);
};

const PDS_SESSION_CODES = new Set<string>(["ExpiredToken", "InvalidToken"]);

export const isPdsSessionErrorCode = (
	value: string,
): value is ColibriErrorCode => {
	return PDS_SESSION_CODES.has(value);
};

const SESSION_RECOVERY_CODES = new Set<ColibriErrorCode>([
	"InvalidToken",
	"ExpiredToken",
	"AuthRequired",
	"ScopesMissing",
]);

export const needsReauthentication = (code: ColibriErrorCode): boolean => {
	return SESSION_RECOVERY_CODES.has(code);
};

const UNREPORTED_CODES = new Set<ColibriErrorCode>([
	"DevicePermissionDenied",
	"DeviceUnavailable",
	"NativeCancelled",
	"HandleNotFound",
	"OAuthDenied",
	"Offline",
]);

export const isReportableCode = (code: ColibriErrorCode): boolean => {
	return !UNREPORTED_CODES.has(code);
};
