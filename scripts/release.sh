#!/usr/bin/env bash
set -euo pipefail
: "${KEYSTORE_BASE64:?}" "${KEYSTORE_PASSWORD:?}" "${KEY_ALIAS:?}" "${KEY_PASSWORD:?}" "${FOLIO_BUILD:?}" "${ANDROID_HOME:?}"
umask 077
keydir=$(mktemp -d)
trap 'rm -f "$keydir/release.keystore"; rmdir "$keydir"' EXIT
export FOLIO_KEYSTORE="$keydir/release.keystore"
printf '%s' "$KEYSTORE_BASE64" | base64 --decode > "$FOLIO_KEYSTORE"
unset KEYSTORE_BASE64
cd "$(dirname "$0")/../android"
./gradlew --no-daemon --max-workers=4 :app:assembleRelease
apk=app/build/outputs/apk/release/app-release.apk
signer=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1)
"$signer" verify --print-certs "$apk"
expected=$(keytool -exportcert -keystore "$FOLIO_KEYSTORE" -alias "$KEY_ALIAS" -storepass:env KEYSTORE_PASSWORD | sha256sum | cut -d' ' -f1)
actual=$("$signer" verify --print-certs "$apk" | awk '/Signer #1 certificate SHA-256 digest:/ {print $NF}')
test "$actual" = "$expected"
