# Android release signing

The Android APK must use the same signing certificate for every in-place app upgrade. The release workflow supports a persistent JKS keystore through repository Actions secrets.

## One-time setup

Create a release keystore and keep a secure offline backup. Do not commit it to Git.

Add these four repository secrets under Settings → Secrets and variables → Actions:

- ANDROID_KEYSTORE_BASE64: Base64-encoded JKS file (single-line output of base64 -w 0 release.jks).
- ANDROID_KEYSTORE_PASSWORD: Keystore password.
- ANDROID_KEY_ALIAS: Alias of the release key.
- ANDROID_KEY_PASSWORD: Private-key password.

The workflow validates the keystore and configures the generated Gradle project to sign the Release APK with it.

## Temporary fallback

If one or more secrets are not configured, CI generates a temporary key so an APK can still be built for testing. Such an APK cannot update an APK signed with a different temporary key; uninstall the old app before installing it. Configure all four secrets before distributing upgrades to existing users.

Never rotate or replace the persistent keystore after distributing production APKs. Losing it prevents future in-place APK upgrades under the same Android package ID.
