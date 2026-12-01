#!/usr/bin/env bash
# The Android apps' permanent signing key (mobile/apk/README.md, "Signing key").
# First run: makes the key, saves it ENCRYPTED in the repo and commits it.
# Every later run: only checks that the saved key opens with the password.
# The password is the GitHub secret ANDROID_KEY_PASSWORD (passed in as KEY_PASSWORD);
# only Earvin knows it (password manager). Android only installs an update signed with
# the SAME key, so this key must never change or be lost.
set -euo pipefail
ENC="mobile/apk/signing/sunnyfoods-release.p12.enc"
CIPHER=(-aes-256-cbc -pbkdf2 -iter 200000)
note() { echo "::error title=$1::$2"; exit 1; }

[ -n "${KEY_PASSWORD:-}" ] || note "Missing setting ANDROID_KEY_PASSWORD" \
  "Add the GitHub secret ANDROID_KEY_PASSWORD (repository Settings > Secrets and variables > Actions), then run the build again. See mobile/apk/README.md."
[ "${#KEY_PASSWORD}" -ge 20 ] || note "Signing password too short" "ANDROID_KEY_PASSWORD must be at least 20 characters."

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
if [ -f "$ENC" ]; then
  openssl enc -d "${CIPHER[@]}" -in "$ENC" -out "$TMP/k.p12" -pass env:KEY_PASSWORD 2>/dev/null \
    || note "Wrong signing password" "ANDROID_KEY_PASSWORD does not open the saved signing key. Use the password saved in the password manager."
  keytool -list -keystore "$TMP/k.p12" -storetype PKCS12 -storepass:env KEY_PASSWORD -alias sunnyfoods >/dev/null \
    || note "Signing key unreadable" "The saved signing key opened but could not be read."
  echo "Signing key found and opened."
else
  mkdir -p "$(dirname "$ENC")"
  keytool -genkeypair -keystore "$TMP/k.p12" -storetype PKCS12 -storepass:env KEY_PASSWORD -keypass:env KEY_PASSWORD \
    -alias sunnyfoods -keyalg RSA -keysize 4096 -validity 10000 \
    -dname "CN=Sunny Foods Inc., O=Sunny Foods Inc., L=Carmona, C=PH"
  openssl enc "${CIPHER[@]}" -salt -in "$TMP/k.p12" -out "$ENC" -pass env:KEY_PASSWORD
  # Prove the saved copy opens again before anything is signed with it.
  openssl enc -d "${CIPHER[@]}" -in "$ENC" -out "$TMP/check.p12" -pass env:KEY_PASSWORD
  cmp -s "$TMP/k.p12" "$TMP/check.p12" || note "Signing key not saved" "The encrypted key did not open again."
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  git add "$ENC"
  git commit -q -m "Android signing key (encrypted; made once by the GitHub build)"
  pushed=no
  for i in 1 2 3; do
    if git pull -q --rebase origin "$GITHUB_REF_NAME" && git push -q origin "HEAD:$GITHUB_REF_NAME"; then pushed=yes; break; fi
    sleep $((i * 5))
  done
  # Never sign apps with a key that is not saved: the next build would make a different one.
  [ "$pushed" = yes ] || note "Signing key not saved" "Could not save the new key to the repository. Nothing was signed; run the build again."
  echo "New signing key made and saved (encrypted) in $ENC."
fi
fp=$(keytool -list -v -keystore "$TMP/k.p12" -storetype PKCS12 -storepass:env KEY_PASSWORD -alias sunnyfoods | grep -m1 "SHA256:" | sed 's/^[[:space:]]*//')
echo "Signing certificate $fp" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
