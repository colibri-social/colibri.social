#!/bin/sh

PROFILE_SOURCE=/usr/share/colibri-social/apparmor-profile
PROFILE_TARGET=/etc/apparmor.d/colibri-social

if command -v apparmor_status >/dev/null 2>&1 \
	&& apparmor_status --enabled >/dev/null 2>&1 \
	&& command -v apparmor_parser >/dev/null 2>&1; then
	if apparmor_parser --skip-kernel-load --debug "$PROFILE_SOURCE" >/dev/null 2>&1; then
		cp -f "$PROFILE_SOURCE" "$PROFILE_TARGET" || true

		if ! { [ -x /usr/bin/ischroot ] && /usr/bin/ischroot; }; then
			apparmor_parser --replace --write-cache --skip-read-cache "$PROFILE_TARGET" || true
		fi
	fi
fi

exit 0
