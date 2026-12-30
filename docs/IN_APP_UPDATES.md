# GVONE In-App Update System (GitHub Releases)

GVONE includes a Play Store-style native Android in-app update system powered by **GitHub Releases** with zero hardcoded tokens or paid services.

## Architecture

- **Native Android updater (`android-native/java/app/gvone/chat/`)**:
  - `UpdateManager.java` — Fetches `version.json`, compares `versionCode`, downloads APKs via Android `DownloadManager` (with HTTPS streaming fallback), verifies SHA-256 + `applicationId` + version monotonicity + signing certificate match, manages `REQUEST_INSTALL_PACKAGES` permission, and launches Android's official Package Installer via `FileProvider`.
  - `GvoneUpdateBridge.java` — Restricted `@JavascriptInterface` registered as `window.GvoneUpdate` exposing only:
    - `checkForUpdates()`
    - `downloadUpdate()`
    - `getUpdateStatus()`
    - `installUpdate()`
  - `MainActivity.java` — Subclasses Capacitor `BridgeActivity`, preserves all existing plugins/navigation, attaches `window.GvoneUpdate`, forwards `onResume()` / `onDestroy()`, and runs a non-blocking update check on launch.
- **Setup & Manifest scripts (`scripts/`)**:
  - `scripts/setup-android-updater.mjs` — Copies Java sources, merges `REQUEST_INSTALL_PACKAGES` & `ACCESS_NETWORK_STATE`, configures `FileProvider` paths in `res/xml/file_paths.xml`, writes `gvone_update_repo` & `gvone_update_manifest_url` into `strings.xml`, and syncs `versionCode`/`versionName` in `build.gradle`.
  - `scripts/generate-version-json.mjs` — Computes the real SHA-256 hash of a built APK and generates `version.json`.
- **Frontend UI (`src/`)**:
  - `src/lib/updater.ts` — Typed wrapper around `window.GvoneUpdate` plus a safe HTTPS `version.json` web fallback.
  - `src/hooks/useAppUpdater.ts` — Subscribes to `gvone:update-status` events, polls active downloads, tracks dismissed ("Later") versions.
  - `src/components/UpdateModal.tsx` — Play Store-style update modal & floating notification banner.
  - `src/components/UpdateSettingsCard.tsx` — Integrated into **Profile → Settings → App updates**.

## Configuration (No Tokens in APK)

Set repository variables in GitHub (**Settings → Secrets and variables → Actions → Variables**):

| Variable | Example | Description |
| --- | --- | --- |
| `GVONE_UPDATE_REPO` | `owner/gvone` | Public GitHub repository hosting releases (defaults to current `github.repository`). |
| `GVONE_UPDATE_MANIFEST_URL` | *(optional)* | Override URL for `version.json`. Defaults to `https://github.com/<repo>/releases/latest/download/version.json`. |

For the web build, set matching `VITE_UPDATE_REPO` or `VITE_UPDATE_MANIFEST_URL` in `.env` (see `.env.example`).

## Signing Requirement

Android only allows in-place upgrades when the new APK has:
1. The exact same `applicationId` (`app.gvone.chat`).
2. A strictly higher `versionCode`.
3. The **same signing certificate** as the installed APK (configured via `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` secrets in `.github/workflows/build-apk.yml`).

`UpdateManager` verifies all three plus the SHA-256 checksum before invoking Android Package Installer.

If you see **"Update APK signing certificate does not match the installed app"**:
- Ensure all four signing secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) are set in GitHub Actions and never regenerated between releases. (Without them, CI signs debug APKs with a fresh ephemeral keystore every run.)
- Note that `.github/workflows/build-apk.yml` signs both `Gvone-debug.apk` and `Gvone-release.apk` with your release keystore when those secrets are configured.
- Because Android blocks upgrading across different certificates, uninstall the differently-signed app once and install the latest signed release APK. Future updates built with the same keystore will upgrade in place.

## `version.json` Format

See `version.json.example`. Each GitHub Release must include:
- The APK asset (`Gvone-release.apk` or `Gvone-debug.apk`)
- `version.json` containing `version`, `versionCode`, `downloadUrl`, `sha256`, `forceUpdate`, `releaseNotes`.

When pushing a git tag matching `v*` (e.g., `v1.1.0`), `.github/workflows/build-apk.yml` builds the APK, computes its SHA-256, generates `version.json`, and publishes both to the GitHub Release automatically.

## End-to-End Verification Checklist

1. Build and install an older APK (e.g., tag `v1.0.0`, `versionCode: 1`).
2. Commit changes, bump `versionCode` (e.g., `2`), and push tag `v1.1.0` so GitHub Actions publishes the newer APK + `version.json` on GitHub Releases.
3. Launch the older GVONE app (`v1.0.0`) on Android 8+ with internet access.
4. Confirm the update notification banner (or forced modal) appears automatically on launch.
5. Open the update modal and verify current version, latest version, and release notes match `version.json`.
6. Tap **Update Now** and confirm download progress advances accurately.
7. Confirm SHA-256 verification succeeds (tampering with `sha256` in `version.json` should reject & delete the APK).
8. If prompted for **Install unknown apps**, tap **Allow & Install**, enable permission in Android Settings, return to GVONE, and tap **Install Update**.
9. Confirm Android Package Installer opens, completes the in-place upgrade, and relaunches `v1.1.0` showing **You’re up to date** in **Profile → Settings → App updates**.
