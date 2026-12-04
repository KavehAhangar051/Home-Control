# Android release signing

Home Control uses one permanent JKS keystore for every distributable Android APK/AAB. The signing certificate is pinned in `docs/android-release-certificate.sha256`; CI refuses to build or publish a Native release if the configured key is missing or its certificate changes.

## One-time setup

1. Download the private signing bundle supplied for this project and store it in an encrypted location. Keep at least one secure offline backup of `release.jks`.
2. Configure all four repository Actions secrets in `KavehAhangar051/Home-Control-Dashboard`:
   - `ANDROID_KEYSTORE_BASE64`: one-line Base64 encoding of the JKS.
   - `ANDROID_KEYSTORE_PASSWORD`: keystore password.
   - `ANDROID_KEY_ALIAS`: private-key alias.
   - `ANDROID_KEY_PASSWORD`: private-key password.
3. Recommended: install GitHub CLI, authenticate with repository write access, extract the bundle, and run `./setup-github-secrets.sh`. The script uploads each secret from a file through standard input and does not print secret values.
4. Confirm the four secret names exist under Settings → Secrets and variables → Actions. GitHub does not reveal saved secret values.
5. The next Native release workflow validates the keystore, verifies its pinned certificate fingerprint, signs the APK and AAB, and checks that both artifacts use the expected certificate.

## Fail-closed release policy

There is no temporary signing-key fallback. If any secret is missing, the JKS is invalid, or its certificate fingerprint differs from the pinned fingerprint, the Native build stops before packaging. This prevents accidental distribution of an APK that cannot update the installed application.

The Gradle signing configuration reads credentials only from environment variables. Passwords and the keystore are never written into tracked project files or logs.

## One-time migration from the old APK

The previously published Native 1.1.1 APK was signed using a temporary CI key that was not persisted. Its private key is unavailable, so the new permanent certificate cannot match that installed APK. Users currently running that build will need one uninstall/reinstall when moving to the first permanently signed APK. This is a one-time migration; subsequent releases signed with this same keystore will update in place and preserve app data.

## Key custody

- Never commit `.jks`, `.keystore`, Base64 keystore data, or passwords.
- Keep encrypted offline backups in at least two secure locations.
- Do not regenerate, replace, or rotate this keystore after distributing the permanent-key APK.
- Restrict repository write access because collaborators with write access can use repository Actions secrets in workflows.
- If the keystore is lost, compromised, or replaced, future in-place updates may become impossible for existing installs.
