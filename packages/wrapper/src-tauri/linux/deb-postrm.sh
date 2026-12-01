#!/bin/sh

PROFILE_TARGET=/etc/apparmor.d/colibri-social

case "$1" in
	remove | purge)
		if [ -f "$PROFILE_TARGET" ]; then
			if command -v apparmor_parser >/dev/null 2>&1; then
				apparmor_parser --remove "$PROFILE_TARGET" >/dev/null 2>&1 || true
			fi

			rm -f "$PROFILE_TARGET"
		fi
		;;
esac

exit 0
