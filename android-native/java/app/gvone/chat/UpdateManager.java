package app.gvone.chat;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.database.Cursor;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Log;
import androidx.core.content.FileProvider;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Play Store-style native Android updater backed by GitHub Releases.
 *
 * Responsibilities:
 *  - Fetches version.json from a configurable GitHub repository (no tokens/secrets).
 *  - Compares installed versionCode against remote versionCode.
 *  - Downloads APK using Android DownloadManager (with secure HTTPS fallback).
 *  - Verifies SHA-256 checksum, packageId, versionCode (> installed), and signing cert.
 *  - Guides the user through REQUEST_INSTALL_PACKAGES permission when required.
 *  - Launches Android's official Package Installer via FileProvider.
 *  - Persists download state across lifecycle events and interrupted downloads.
 */
public class UpdateManager {
    private static final String TAG = "GvoneUpdateManager";
    private static final String PREFS_NAME = "gvone_updater_prefs";
    private static final String KEY_DOWNLOAD_ID = "active_download_id";
    private static final String KEY_TARGET_VERSION = "target_version";
    private static final String KEY_TARGET_VERSION_CODE = "target_version_code";
    private static final String KEY_TARGET_SHA256 = "target_sha256";
    private static final String KEY_TARGET_DOWNLOAD_URL = "target_download_url";
    private static final String KEY_TARGET_RELEASE_NOTES = "target_release_notes";
    private static final String KEY_TARGET_FORCE_UPDATE = "target_force_update";
    private static final String KEY_DOWNLOADED_PATH = "downloaded_apk_path";
    private static final String KEY_VERIFIED_SHA256 = "verified_apk_sha256";
    private static final String KEY_VERIFIED_VERSION_CODE = "verified_version_code";
    private static final String KEY_LAST_CHECKED_AT = "last_checked_at";

    private static final int CONNECT_TIMEOUT_MS = 15_000;
    private static final int READ_TIMEOUT_MS = 20_000;
    private static final int MAX_MANIFEST_BYTES = 256 * 1024;
    private static final int MAX_REDIRECTS = 5;
    private static final long PROGRESS_POLL_INTERVAL_MS = 450L;
    private static final Pattern SHA256_HEX_PATTERN = Pattern.compile("^[0-9a-fA-F]{64}$");
    private static final Pattern REPO_SLUG_PATTERN = Pattern.compile("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$");

    private static final Set<String> TRUSTED_GITHUB_HOSTS = new HashSet<>(Arrays.asList(
            "github.com",
            "objects.githubusercontent.com",
            "release-assets.githubusercontent.com",
            "raw.githubusercontent.com"
    ));

    public interface StatusListener {
        void onStatusChanged(String statusJson);
    }

    private final Context appContext;
    private final SharedPreferences prefs;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Object stateLock = new Object();

    private StatusListener statusListener;
    private boolean receiverRegistered = false;
    private boolean isDestroyed = false;
    private boolean isPolling = false;
    private boolean pendingPermissionSettingsLaunch = false;

    private String configuredRepo = "";
    private String configuredManifestUrl = "";
    private String currentVersion = "0.0.0";
    private long currentVersionCode = 0L;

    // Live mutable status state (guarded by stateLock)
    private String state = "idle";
    private String latestVersion = "";
    private long latestVersionCode = 0L;
    private String releaseNotes = "";
    private String downloadUrl = "";
    private String expectedSha256 = "";
    private boolean forceUpdate = false;
    private boolean sha256Verified = false;
    private int progress = 0;
    private long bytesDownloaded = 0L;
    private long totalBytes = 0L;
    private long activeDownloadId = -1L;
    private String downloadedFilePath = "";
    private long lastCheckedAt = 0L;
    private String errorMessage = "";
    private String errorCode = "";
    private boolean isChecking = false;
    private boolean isDownloadingFallback = false;
    private volatile boolean cancelFallbackDownload = false;

    private final BroadcastReceiver downloadCompleteReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || !DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) {
                return;
            }
            long completedId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
            long trackedId;
            synchronized (stateLock) {
                trackedId = activeDownloadId;
            }
            if (completedId != -1L && completedId == trackedId) {
                stopProgressPolling();
                executor.execute(() -> inspectDownloadManagerStatus(completedId, true));
            }
        }
    };

    private final Runnable progressPollRunnable = new Runnable() {
        @Override
        public void run() {
            long trackedId;
            synchronized (stateLock) {
                if (isDestroyed || !isPolling || activeDownloadId <= 0L) {
                    isPolling = false;
                    return;
                }
                trackedId = activeDownloadId;
            }
            executor.execute(() -> {
                boolean keepPolling = inspectDownloadManagerStatus(trackedId, false);
                synchronized (stateLock) {
                    if (keepPolling && !isDestroyed && activeDownloadId == trackedId) {
                        mainHandler.postDelayed(progressPollRunnable, PROGRESS_POLL_INTERVAL_MS);
                    } else {
                        isPolling = false;
                    }
                }
            });
        }
    };

    public UpdateManager(Context context) {
        this.appContext = context.getApplicationContext();
        this.prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        loadAppVersionInfo();
        loadConfiguration();
        restorePersistedState();
        registerDownloadReceiver();
    }

    public void setStatusListener(StatusListener listener) {
        this.statusListener = listener;
        emitStatus();
    }

    public void onResume() {
        if (isDestroyed) return;
        registerDownloadReceiver();

        long trackedId;
        String currentState;
        boolean launchedSettings;
        synchronized (stateLock) {
            trackedId = activeDownloadId;
            currentState = state;
            launchedSettings = pendingPermissionSettingsLaunch;
            pendingPermissionSettingsLaunch = false;
        }

        // Reconcile any active or completed DownloadManager task after returning from background
        if (trackedId > 0L) {
            executor.execute(() -> inspectDownloadManagerStatus(trackedId, true));
            startProgressPolling();
        } else if ("permission_required".equals(currentState) || launchedSettings) {
            if (canInstallPackages()) {
                synchronized (stateLock) {
                    if (sha256Verified && !TextUtils.isEmpty(downloadedFilePath) && new File(downloadedFilePath).exists()) {
                        state = "ready_to_install";
                        errorMessage = "";
                        errorCode = "";
                    }
                }
                emitStatus();
            } else {
                emitStatus();
            }
        } else {
            emitStatus();
        }
    }

    public void onDestroy() {
        isDestroyed = true;
        cancelFallbackDownload = true;
        stopProgressPolling();
        unregisterDownloadReceiver();
        executor.shutdownNow();
    }

    private void loadAppVersionInfo() {
        try {
            PackageManager pm = appContext.getPackageManager();
            PackageInfo info = pm.getPackageInfo(appContext.getPackageName(), 0);
            currentVersion = info.versionName != null ? info.versionName : "0.0.0";
            currentVersionCode = getPackageVersionCode(info);
        } catch (Exception e) {
            Log.w(TAG, "Unable to read installed package version", e);
            currentVersion = "0.0.0";
            currentVersionCode = 0L;
        }
    }

    private void loadConfiguration() {
        String repo = readStringResource("gvone_update_repo").trim();
        String manifestUrl = readStringResource("gvone_update_manifest_url").trim();

        // Normalize repo if user pasted a full GitHub URL into gvone_update_repo
        if (repo.startsWith("https://github.com/")) {
            String path = repo.substring("https://github.com/".length());
            if (path.endsWith(".git")) path = path.substring(0, path.length() - 4);
            String[] parts = path.split("/");
            if (parts.length >= 2) {
                repo = parts[0] + "/" + parts[1];
            }
        }
        if (manifestUrl.isEmpty() && REPO_SLUG_PATTERN.matcher(repo).matches()) {
            manifestUrl = "https://github.com/" + repo + "/releases/latest/download/version.json";
        }

        configuredRepo = repo;
        configuredManifestUrl = manifestUrl;
    }

    private String readStringResource(String name) {
        try {
            int resId = appContext.getResources().getIdentifier(name, "string", appContext.getPackageName());
            if (resId == 0) return "";
            String value = appContext.getString(resId);
            return value != null ? value : "";
        } catch (Exception e) {
            return "";
        }
    }

    private void restorePersistedState() {
        synchronized (stateLock) {
            lastCheckedAt = prefs.getLong(KEY_LAST_CHECKED_AT, 0L);
            long savedVersionCode = prefs.getLong(KEY_TARGET_VERSION_CODE, 0L);
            long savedDownloadId = prefs.getLong(KEY_DOWNLOAD_ID, -1L);
            String savedPath = prefs.getString(KEY_DOWNLOADED_PATH, "");
            String savedVerifiedSha = prefs.getString(KEY_VERIFIED_SHA256, "");
            long verifiedVersionCode = prefs.getLong(KEY_VERIFIED_VERSION_CODE, 0L);

            // Clean up obsolete update artifacts if the app was already updated past them
            if (savedVersionCode > 0L && savedVersionCode <= currentVersionCode) {
                clearPersistedDownloadArtifacts();
                state = "up_to_date";
                return;
            }

            if (savedVersionCode > currentVersionCode) {
                latestVersion = prefs.getString(KEY_TARGET_VERSION, "");
                latestVersionCode = savedVersionCode;
                expectedSha256 = prefs.getString(KEY_TARGET_SHA256, "");
                downloadUrl = prefs.getString(KEY_TARGET_DOWNLOAD_URL, "");
                releaseNotes = prefs.getString(KEY_TARGET_RELEASE_NOTES, "");
                forceUpdate = prefs.getBoolean(KEY_TARGET_FORCE_UPDATE, false);

                if (savedDownloadId > 0L) {
                    activeDownloadId = savedDownloadId;
                    state = "downloading";
                } else if (!TextUtils.isEmpty(savedPath)
                        && new File(savedPath).exists()
                        && verifiedVersionCode == savedVersionCode
                        && !TextUtils.isEmpty(savedVerifiedSha)
                        && savedVerifiedSha.equalsIgnoreCase(expectedSha256)) {
                    downloadedFilePath = savedPath;
                    sha256Verified = true;
                    progress = 100;
                    state = canInstallPackages() ? "ready_to_install" : "permission_required";
                } else {
                    state = "update_available";
                }
            }
        }
    }

    private void registerDownloadReceiver() {
        if (receiverRegistered) return;
        try {
            IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                appContext.registerReceiver(downloadCompleteReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                appContext.registerReceiver(downloadCompleteReceiver, filter);
            }
            receiverRegistered = true;
        } catch (Exception e) {
            Log.w(TAG, "Failed to register DownloadManager receiver", e);
        }
    }

    private void unregisterDownloadReceiver() {
        if (!receiverRegistered) return;
        try {
            appContext.unregisterReceiver(downloadCompleteReceiver);
        } catch (Exception ignored) {
        }
        receiverRegistered = false;
    }

    private void startProgressPolling() {
        synchronized (stateLock) {
            if (isDestroyed || isPolling || activeDownloadId <= 0L) return;
            isPolling = true;
        }
        mainHandler.removeCallbacks(progressPollRunnable);
        mainHandler.post(progressPollRunnable);
    }

    private void stopProgressPolling() {
        synchronized (stateLock) {
            isPolling = false;
        }
        mainHandler.removeCallbacks(progressPollRunnable);
    }

    public String getStatusJson() {
        JSONObject obj = new JSONObject();
        try {
            boolean fileExists;
            synchronized (stateLock) {
                fileExists = !TextUtils.isEmpty(downloadedFilePath) && new File(downloadedFilePath).exists();
                obj.put("supported", true);
                obj.put("configured", !TextUtils.isEmpty(configuredManifestUrl));
                obj.put("state", state);
                obj.put("updateAvailable", latestVersionCode > currentVersionCode);
                obj.put("currentVersion", currentVersion);
                obj.put("currentVersionCode", currentVersionCode);
                obj.put("latestVersion", latestVersion);
                obj.put("latestVersionCode", latestVersionCode);
                obj.put("releaseNotes", releaseNotes);
                obj.put("forceUpdate", forceUpdate);
                obj.put("sha256", expectedSha256);
                obj.put("sha256Verified", sha256Verified && fileExists);
                obj.put("progress", progress);
                obj.put("bytesDownloaded", bytesDownloaded);
                obj.put("totalBytes", totalBytes);
                obj.put("canInstallPackages", canInstallPackages());
                obj.put("downloadedFileExists", fileExists);
                obj.put("lastCheckedAt", lastCheckedAt);
                obj.put("error", errorMessage);
                obj.put("errorCode", errorCode);
                obj.put("repository", configuredRepo);
                obj.put("manifestUrl", configuredManifestUrl);
                obj.put("downloadUrl", downloadUrl);
            }
        } catch (Exception e) {
            Log.e(TAG, "Failed to serialize update status", e);
        }
        return obj.toString();
    }

    private void emitStatus() {
        final StatusListener listener = this.statusListener;
        if (listener == null || isDestroyed) return;
        final String json = getStatusJson();
        mainHandler.post(() -> {
            if (!isDestroyed) {
                listener.onStatusChanged(json);
            }
        });
    }

    public void checkForUpdates(boolean manual) {
        synchronized (stateLock) {
            if (isDestroyed) return;
            if (isChecking) return;
            if ("downloading".equals(state) || "verifying".equals(state)) {
                emitStatus();
                return;
            }
            if (TextUtils.isEmpty(configuredManifestUrl)) {
                state = "error";
                errorCode = "NOT_CONFIGURED";
                errorMessage = "GitHub update repository is not configured in this build.";
                emitStatus();
                return;
            }
            isChecking = true;
            errorMessage = "";
            errorCode = "";
            if (manual || "idle".equals(state) || "error".equals(state) || "up_to_date".equals(state)) {
                state = "checking";
            }
        }
        emitStatus();

        executor.execute(() -> {
            try {
                if (!isNetworkAvailable()) {
                    throw new UpdateException("NO_NETWORK", "No internet connection. Please check your network and try again.");
                }

                String manifestUrl = configuredManifestUrl;
                ManifestData manifest = fetchManifest(manifestUrl);

                long now = System.currentTimeMillis();
                prefs.edit().putLong(KEY_LAST_CHECKED_AT, now).apply();

                synchronized (stateLock) {
                    lastCheckedAt = now;
                    isChecking = false;

                    if (manifest.versionCode > currentVersionCode) {
                        boolean sameVerifiedApkReady =
                                latestVersionCode == manifest.versionCode
                                        && sha256Verified
                                        && expectedSha256.equalsIgnoreCase(manifest.sha256)
                                        && !TextUtils.isEmpty(downloadedFilePath)
                                        && new File(downloadedFilePath).exists();

                        latestVersion = manifest.version;
                        latestVersionCode = manifest.versionCode;
                        releaseNotes = manifest.releaseNotes;
                        downloadUrl = manifest.downloadUrl;
                        expectedSha256 = manifest.sha256;
                        forceUpdate = manifest.forceUpdate;
                        errorMessage = "";
                        errorCode = "";

                        persistManifestMetadata(manifest);

                        if (sameVerifiedApkReady) {
                            progress = 100;
                            state = canInstallPackages() ? "ready_to_install" : "permission_required";
                        } else {
                            // Clear outdated download metadata if a newer version superseded it
                            if (activeDownloadId <= 0L) {
                                sha256Verified = false;
                                downloadedFilePath = "";
                                progress = 0;
                                bytesDownloaded = 0L;
                                totalBytes = 0L;
                                state = "update_available";
                            }
                        }
                    } else {
                        latestVersion = manifest.version;
                        latestVersionCode = manifest.versionCode;
                        releaseNotes = manifest.releaseNotes;
                        downloadUrl = "";
                        expectedSha256 = manifest.sha256;
                        forceUpdate = false;
                        sha256Verified = false;
                        progress = 0;
                        bytesDownloaded = 0L;
                        totalBytes = 0L;
                        errorMessage = "";
                        errorCode = "";
                        clearPersistedDownloadArtifacts();
                        state = "up_to_date";
                    }
                }
            } catch (UpdateException ue) {
                synchronized (stateLock) {
                    isChecking = false;
                    // Keep previously ready APK state intact on transient offline manual checks
                    if (latestVersionCode > currentVersionCode && !manual && sha256Verified) {
                        state = canInstallPackages() ? "ready_to_install" : "permission_required";
                    } else {
                        state = "error";
                        errorCode = ue.code;
                        errorMessage = ue.getMessage() != null ? ue.getMessage() : "Unable to check for updates.";
                    }
                }
            } catch (Exception e) {
                Log.e(TAG, "Unexpected error while checking for updates", e);
                synchronized (stateLock) {
                    isChecking = false;
                    state = "error";
                    errorCode = "CHECK_FAILED";
                    errorMessage = "Could not check for updates. Please try again later.";
                }
            }
            emitStatus();
        });
    }

    public void downloadUpdate() {
        String urlToDownload;
        long targetCode;
        String targetSha;
        synchronized (stateLock) {
            if (isDestroyed) return;
            if ("downloading".equals(state) || "verifying".equals(state) || isDownloadingFallback) {
                emitStatus();
                return;
            }
            if (latestVersionCode <= currentVersionCode) {
                state = "up_to_date";
                errorMessage = "";
                errorCode = "";
                emitStatus();
                return;
            }
            if (sha256Verified && !TextUtils.isEmpty(downloadedFilePath) && new File(downloadedFilePath).exists()) {
                state = canInstallPackages() ? "ready_to_install" : "permission_required";
                progress = 100;
                emitStatus();
                return;
            }
            if (TextUtils.isEmpty(downloadUrl) || !isAllowedHttpsUrl(downloadUrl, true)) {
                state = "error";
                errorCode = "INVALID_DOWNLOAD_URL";
                errorMessage = "The release download URL is missing or untrusted.";
                emitStatus();
                return;
            }
            if (!SHA256_HEX_PATTERN.matcher(expectedSha256).matches()) {
                state = "error";
                errorCode = "INVALID_SHA256";
                errorMessage = "Release metadata is missing a valid SHA-256 checksum.";
                emitStatus();
                return;
            }
            urlToDownload = downloadUrl;
            targetCode = latestVersionCode;
            targetSha = expectedSha256;
            errorMessage = "";
            errorCode = "";
            sha256Verified = false;
            progress = 0;
            bytesDownloaded = 0L;
            totalBytes = 0L;
            state = "downloading";
        }
        emitStatus();

        executor.execute(() -> {
            if (!isNetworkAvailable()) {
                setError("NO_NETWORK", "No internet connection. Download could not start.");
                return;
            }

            cleanupOldUpdateFiles();
            String fileName = "gvone-update-" + targetCode + ".apk";

            // Prefer Android DownloadManager when external app-private downloads dir is available
            File externalDownloads = appContext.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (externalDownloads != null) {
                try {
                    File updatesDir = new File(externalDownloads, "updates");
                    if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                        throw new Exception("Unable to create updates directory");
                    }
                    File destFile = new File(updatesDir, fileName);
                    if (destFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        destFile.delete();
                    }

                    DownloadManager dm = (DownloadManager) appContext.getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        // Cancel any stale prior download
                        cancelTrackedDownloadManagerTask(dm);

                        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(urlToDownload));
                        request.setTitle("Gvone " + (TextUtils.isEmpty(latestVersion) ? "Update" : "v" + latestVersion));
                        request.setDescription("Downloading verified application update...");
                        request.setMimeType("application/vnd.android.package-archive");
                        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE);
                        request.setAllowedOverMetered(true);
                        request.setAllowedOverRoaming(false);
                        request.setDestinationInExternalFilesDir(
                                appContext,
                                Environment.DIRECTORY_DOWNLOADS,
                                "updates/" + fileName
                        );

                        long id = dm.enqueue(request);
                        synchronized (stateLock) {
                            activeDownloadId = id;
                            downloadedFilePath = destFile.getAbsolutePath();
                            prefs.edit()
                                    .putLong(KEY_DOWNLOAD_ID, id)
                                    .putString(KEY_DOWNLOADED_PATH, destFile.getAbsolutePath())
                                    .remove(KEY_VERIFIED_SHA256)
                                    .remove(KEY_VERIFIED_VERSION_CODE)
                                    .apply();
                        }
                        emitStatus();
                        startProgressPolling();
                        return;
                    }
                } catch (Exception e) {
                    Log.w(TAG, "DownloadManager unavailable, using secure HTTPS downloader fallback", e);
                }
            }

            // Secure HTTPS streaming fallback into internal app-private storage (also FileProvider-backed)
            downloadViaHttpsFallback(urlToDownload, fileName, targetCode, targetSha);
        });
    }

    private void downloadViaHttpsFallback(String urlString, String fileName, long targetCode, String targetSha) {
        synchronized (stateLock) {
            isDownloadingFallback = true;
            cancelFallbackDownload = false;
        }
        File updatesDir = new File(appContext.getFilesDir(), "updates");
        if (!updatesDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            updatesDir.mkdirs();
        }
        File destFile = new File(updatesDir, fileName);
        if (destFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            destFile.delete();
        }

        HttpURLConnection conn = null;
        try {
            conn = openTrustedHttpsConnection(urlString, true);
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new UpdateException("DOWNLOAD_HTTP_ERROR", "Download failed with server status HTTP " + code + ".");
            }

            long contentLen = conn.getContentLengthLong();
            synchronized (stateLock) {
                totalBytes = Math.max(0L, contentLen);
            }

            try (InputStream in = new BufferedInputStream(conn.getInputStream());
                 FileOutputStream out = new FileOutputStream(destFile)) {
                byte[] buffer = new byte[32 * 1024];
                long downloaded = 0L;
                int lastReportedPct = -1;
                long lastEmitAt = 0L;
                int read;
                while ((read = in.read(buffer)) != -1) {
                    if (cancelFallbackDownload || isDestroyed) {
                        throw new UpdateException("DOWNLOAD_CANCELED", "Download was interrupted.");
                    }
                    out.write(buffer, 0, read);
                    downloaded += read;
                    int pct = contentLen > 0 ? (int) Math.min(100L, (downloaded * 100L) / contentLen) : 0;
                    long now = System.currentTimeMillis();
                    if (pct != lastReportedPct || now - lastEmitAt > 400L) {
                        lastReportedPct = pct;
                        lastEmitAt = now;
                        synchronized (stateLock) {
                            bytesDownloaded = downloaded;
                            progress = pct;
                        }
                        emitStatus();
                    }
                }
                out.flush();
            }

            synchronized (stateLock) {
                isDownloadingFallback = false;
                downloadedFilePath = destFile.getAbsolutePath();
                bytesDownloaded = destFile.length();
                if (totalBytes <= 0L) totalBytes = destFile.length();
                progress = 100;
            }
            verifyAndPrepareApk(destFile, targetCode, targetSha);
        } catch (UpdateException ue) {
            //noinspection ResultOfMethodCallIgnored
            destFile.delete();
            synchronized (stateLock) {
                isDownloadingFallback = false;
            }
            setError(ue.code, ue.getMessage() != null ? ue.getMessage() : "APK download failed.");
        } catch (Exception e) {
            //noinspection ResultOfMethodCallIgnored
            destFile.delete();
            Log.e(TAG, "HTTPS fallback download failed", e);
            synchronized (stateLock) {
                isDownloadingFallback = false;
            }
            setError("DOWNLOAD_FAILED", "Download interrupted or failed. Please try again.");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private boolean inspectDownloadManagerStatus(long downloadId, boolean allowVerify) {
        DownloadManager dm = (DownloadManager) appContext.getSystemService(Context.DOWNLOAD_SERVICE);
        if (dm == null) return false;

        DownloadManager.Query query = new DownloadManager.Query().setFilterById(downloadId);
        try (Cursor cursor = dm.query(query)) {
            if (cursor == null || !cursor.moveToFirst()) {
                synchronized (stateLock) {
                    if (activeDownloadId == downloadId) {
                        activeDownloadId = -1L;
                        prefs.edit().remove(KEY_DOWNLOAD_ID).apply();
                        if (!sha256Verified) {
                            state = latestVersionCode > currentVersionCode ? "update_available" : "idle";
                            errorCode = "DOWNLOAD_INTERRUPTED";
                            errorMessage = "Download was canceled or interrupted. Tap Update Now to retry.";
                        }
                    }
                }
                emitStatus();
                return false;
            }

            int statusIdx = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
            int downloadedIdx = cursor.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR);
            int totalIdx = cursor.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES);
            int reasonIdx = cursor.getColumnIndex(DownloadManager.COLUMN_REASON);

            int dmStatus = statusIdx >= 0 ? cursor.getInt(statusIdx) : DownloadManager.STATUS_FAILED;
            long downloaded = downloadedIdx >= 0 ? Math.max(0L, cursor.getLong(downloadedIdx)) : 0L;
            long total = totalIdx >= 0 ? Math.max(0L, cursor.getLong(totalIdx)) : 0L;
            int reason = reasonIdx >= 0 ? cursor.getInt(reasonIdx) : 0;

            if (dmStatus == DownloadManager.STATUS_RUNNING
                    || dmStatus == DownloadManager.STATUS_PENDING
                    || dmStatus == DownloadManager.STATUS_PAUSED) {
                int pct = total > 0L ? (int) Math.min(100L, (downloaded * 100L) / total) : 0;
                synchronized (stateLock) {
                    state = "downloading";
                    bytesDownloaded = downloaded;
                    totalBytes = total;
                    progress = pct;
                    if (dmStatus == DownloadManager.STATUS_PAUSED && reason == DownloadManager.PAUSED_WAITING_FOR_NETWORK) {
                        errorMessage = "Waiting for network connection...";
                        errorCode = "WAITING_FOR_NETWORK";
                    } else {
                        errorMessage = "";
                        errorCode = "";
                    }
                }
                emitStatus();
                return true;
            }

            if (dmStatus == DownloadManager.STATUS_SUCCESSFUL) {
                String path;
                long targetCode;
                String targetSha;
                synchronized (stateLock) {
                    if (activeDownloadId != downloadId) return false;
                    activeDownloadId = -1L;
                    prefs.edit().remove(KEY_DOWNLOAD_ID).apply();
                    path = downloadedFilePath;
                    targetCode = latestVersionCode;
                    targetSha = expectedSha256;
                    bytesDownloaded = downloaded;
                    totalBytes = total > 0L ? total : downloaded;
                    progress = 100;
                }
                stopProgressPolling();

                if (allowVerify || !TextUtils.isEmpty(path)) {
                    File apkFile = !TextUtils.isEmpty(path) ? new File(path) : null;
                    if (apkFile == null || !apkFile.exists()) {
                        // Fall back to resolving DownloadManager local URI path
                        Uri localUri = dm.getUriForDownloadedFile(downloadId);
                        if (localUri != null && "file".equals(localUri.getScheme()) && localUri.getPath() != null) {
                            apkFile = new File(localUri.getPath());
                            synchronized (stateLock) {
                                downloadedFilePath = apkFile.getAbsolutePath();
                            }
                        }
                    }
                    if (apkFile == null || !apkFile.exists()) {
                        setError("FILE_MISSING", "Downloaded APK could not be located. Please retry.");
                        return false;
                    }
                    verifyAndPrepareApk(apkFile, targetCode, targetSha);
                }
                return false;
            }

            if (dmStatus == DownloadManager.STATUS_FAILED) {
                synchronized (stateLock) {
                    activeDownloadId = -1L;
                    prefs.edit().remove(KEY_DOWNLOAD_ID).apply();
                }
                stopProgressPolling();
                setError("DOWNLOAD_FAILED", mapDownloadFailureReason(reason));
                return false;
            }
        } catch (Exception e) {
            Log.e(TAG, "Error inspecting DownloadManager status", e);
        }
        return false;
    }

    private void verifyAndPrepareApk(File apkFile, long targetCode, String targetSha) {
        synchronized (stateLock) {
            state = "verifying";
            errorMessage = "";
            errorCode = "";
            sha256Verified = false;
        }
        emitStatus();

        try {
            if (!apkFile.exists() || apkFile.length() == 0L) {
                throw new UpdateException("FILE_MISSING", "Downloaded APK file is empty or missing.");
            }
            if (!SHA256_HEX_PATTERN.matcher(targetSha).matches()) {
                throw new UpdateException("INVALID_SHA256", "Expected SHA-256 checksum is invalid.");
            }

            // 1. Verify SHA-256 digest in constant time
            String actualSha = computeSha256Hex(apkFile);
            byte[] expectedBytes = hexToBytes(targetSha);
            byte[] actualBytes = hexToBytes(actualSha);
            if (!MessageDigest.isEqual(expectedBytes, actualBytes)) {
                //noinspection ResultOfMethodCallIgnored
                apkFile.delete();
                throw new UpdateException(
                        "SHA256_MISMATCH",
                        "Security check failed: APK SHA-256 checksum does not match the release manifest. File deleted."
                );
            }

            // 2. Verify APK structure, packageId, versionCode, and signing certificate match
            validateApkArchive(apkFile, targetCode);

            synchronized (stateLock) {
                downloadedFilePath = apkFile.getAbsolutePath();
                sha256Verified = true;
                progress = 100;
                prefs.edit()
                        .putString(KEY_DOWNLOADED_PATH, apkFile.getAbsolutePath())
                        .putString(KEY_VERIFIED_SHA256, actualSha)
                        .putLong(KEY_VERIFIED_VERSION_CODE, targetCode)
                        .apply();
                state = canInstallPackages() ? "ready_to_install" : "permission_required";
                errorMessage = "";
                errorCode = "";
            }
        } catch (UpdateException ue) {
            //noinspection ResultOfMethodCallIgnored
            apkFile.delete();
            clearVerifiedArtifactPrefs();
            synchronized (stateLock) {
                downloadedFilePath = "";
                sha256Verified = false;
                progress = 0;
                state = "error";
                errorCode = ue.code;
                errorMessage = ue.getMessage() != null ? ue.getMessage() : "APK verification failed.";
            }
        } catch (Exception e) {
            //noinspection ResultOfMethodCallIgnored
            apkFile.delete();
            clearVerifiedArtifactPrefs();
            Log.e(TAG, "Unexpected APK verification error", e);
            synchronized (stateLock) {
                downloadedFilePath = "";
                sha256Verified = false;
                progress = 0;
                state = "error";
                errorCode = "VERIFY_FAILED";
                errorMessage = "Could not verify the downloaded APK. Please try again.";
            }
        }
        emitStatus();
    }

    public void installUpdate() {
        final File apkFile;
        final long targetCode;
        final String targetSha;
        final boolean alreadyVerified;

        synchronized (stateLock) {
            if (isDestroyed) return;
            if (TextUtils.isEmpty(downloadedFilePath)) {
                state = latestVersionCode > currentVersionCode ? "update_available" : "error";
                errorCode = "FILE_MISSING";
                errorMessage = "No downloaded update APK is ready. Please download the update first.";
                emitStatus();
                return;
            }
            apkFile = new File(downloadedFilePath);
            if (!apkFile.exists() || apkFile.length() == 0L) {
                downloadedFilePath = "";
                sha256Verified = false;
                progress = 0;
                state = latestVersionCode > currentVersionCode ? "update_available" : "error";
                errorCode = "FILE_MISSING";
                errorMessage = "Update APK was removed or missing. Please download it again.";
                emitStatus();
                return;
            }
            targetCode = latestVersionCode;
            targetSha = expectedSha256;
            alreadyVerified = sha256Verified;
        }

        executor.execute(() -> {
            // Always re-verify SHA-256 right before launching installer if not verified in this session
            if (!alreadyVerified) {
                verifyAndPrepareApk(apkFile, targetCode, targetSha);
                synchronized (stateLock) {
                    if (!sha256Verified) return;
                }
            } else {
                // Quick defense-in-depth hash check before handing to Package Installer
                try {
                    String recheckSha = computeSha256Hex(apkFile);
                    if (!MessageDigest.isEqual(hexToBytes(recheckSha), hexToBytes(targetSha))) {
                        //noinspection ResultOfMethodCallIgnored
                        apkFile.delete();
                        clearVerifiedArtifactPrefs();
                        setError("SHA256_MISMATCH", "Downloaded APK was modified before installation and has been deleted.");
                        return;
                    }
                } catch (Exception e) {
                    setError("VERIFY_FAILED", "Could not re-verify APK integrity before installing.");
                    return;
                }
            }

            // Check Android 8+ unknown app sources permission
            if (!canInstallPackages()) {
                synchronized (stateLock) {
                    state = "permission_required";
                    errorCode = "INSTALL_PERMISSION_REQUIRED";
                    errorMessage = "Allow Gvone to install unknown apps in Android Settings, then return and tap Install Update.";
                    pendingPermissionSettingsLaunch = true;
                }
                emitStatus();
                openInstallPermissionSettings();
                return;
            }

            launchPackageInstaller(apkFile);
        });
    }

    private void openInstallPermissionSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        mainHandler.post(() -> {
            try {
                Intent settingsIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + appContext.getPackageName())
                );
                settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                appContext.startActivity(settingsIntent);
            } catch (Exception e) {
                Log.w(TAG, "Unable to open unknown app sources settings directly", e);
                try {
                    Intent fallback = new Intent(Settings.ACTION_SECURITY_SETTINGS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    appContext.startActivity(fallback);
                } catch (Exception ex) {
                    setError("SETTINGS_UNAVAILABLE", "Open Android Settings → Apps → Gvone → Install unknown apps to allow installation.");
                }
            }
        });
    }

    private void launchPackageInstaller(File apkFile) {
        mainHandler.post(() -> {
            try {
                String authority = appContext.getPackageName() + ".fileprovider";
                Uri contentUri = FileProvider.getUriForFile(appContext, authority, apkFile);

                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                installIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
                installIntent.putExtra(Intent.EXTRA_INSTALLER_PACKAGE_NAME, appContext.getPackageName());

                synchronized (stateLock) {
                    state = "installing";
                    errorMessage = "";
                    errorCode = "";
                }
                emitStatus();

                appContext.startActivity(installIntent);
            } catch (IllegalArgumentException e) {
                Log.e(TAG, "FileProvider path misconfiguration", e);
                setError("FILE_PROVIDER_ERROR", "FileProvider is not configured for update APKs.");
            } catch (Exception e) {
                Log.e(TAG, "Failed to launch Android package installer", e);
                setError("INSTALLER_LAUNCH_FAILED", "Could not open Android Package Installer. Please try again.");
            }
        });
    }

    private boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return appContext.getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private void validateApkArchive(File apkFile, long expectedVersionCode) throws UpdateException {
        PackageManager pm = appContext.getPackageManager();
        int flags;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            flags = PackageManager.GET_SIGNING_CERTIFICATES;
        } else {
            //noinspection deprecation
            flags = PackageManager.GET_SIGNATURES;
        }

        PackageInfo archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), flags);
        if (archiveInfo == null) {
            throw new UpdateException("INVALID_APK", "Downloaded file is not a valid Android APK package.");
        }

        String installedPkg = appContext.getPackageName();
        if (!installedPkg.equals(archiveInfo.packageName)) {
            throw new UpdateException(
                    "PACKAGE_MISMATCH",
                    "APK package ID (" + archiveInfo.packageName + ") does not match installed app (" + installedPkg + ")."
            );
        }

        long archiveVersionCode = getPackageVersionCode(archiveInfo);
        if (archiveVersionCode <= currentVersionCode) {
            throw new UpdateException(
                    "VERSION_DOWNGRADE",
                    "Downloaded APK versionCode (" + archiveVersionCode + ") is not newer than installed (" + currentVersionCode + ")."
            );
        }
        if (expectedVersionCode > 0L && archiveVersionCode != expectedVersionCode) {
            Log.w(TAG, "APK versionCode (" + archiveVersionCode + ") differs from manifest (" + expectedVersionCode + ")");
        }

        // Verify signing certificate matches installed APK so Android will accept the upgrade
        try {
            PackageInfo installedInfo = pm.getPackageInfo(installedPkg, flags);
            Set<String> installedCerts = getSigningCertSha256Set(installedInfo);
            Set<String> archiveCerts = getSigningCertSha256Set(archiveInfo);
            if (!installedCerts.isEmpty() && !archiveCerts.isEmpty()) {
                boolean hasCommonSigner = false;
                for (String cert : archiveCerts) {
                    if (installedCerts.contains(cert)) {
                        hasCommonSigner = true;
                        break;
                    }
                }
                if (!hasCommonSigner) {
                    String installedFp = installedCerts.iterator().next().substring(0, 12);
                    String archiveFp = archiveCerts.iterator().next().substring(0, 12);
                    throw new UpdateException(
                            "SIGNATURE_MISMATCH",
                            "Update APK signing certificate does not match the installed app (installed: "
                                    + installedFp + "…, update: " + archiveFp
                                    + "…). Both APKs must be signed with the same keystore."
                    );
                }
            }
        } catch (UpdateException ue) {
            throw ue;
        } catch (Exception e) {
            Log.w(TAG, "Unable to compare APK signing certificates prior to installer handoff", e);
        }
    }

    private Set<String> getSigningCertSha256Set(PackageInfo pkgInfo) throws Exception {
        Set<String> certs = new HashSet<>();
        if (pkgInfo == null) return certs;
        Signature[] signatures = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            SigningInfo signingInfo = pkgInfo.signingInfo;
            if (signingInfo != null) {
                signatures = signingInfo.hasMultipleSigners()
                        ? signingInfo.getApkContentsSigners()
                        : signingInfo.getSigningCertificateHistory();
            }
        } else {
            //noinspection deprecation
            signatures = pkgInfo.signatures;
        }
        if (signatures != null) {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            for (Signature sig : signatures) {
                if (sig != null) {
                    md.reset();
                    certs.add(bytesToHex(md.digest(sig.toByteArray())));
                }
            }
        }
        return certs;
    }

    private ManifestData fetchManifest(String manifestUrl) throws UpdateException {
        HttpURLConnection conn = null;
        try {
            conn = openTrustedHttpsConnection(manifestUrl, false);
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_NOT_FOUND) {
                throw new UpdateException("MANIFEST_NOT_FOUND", "No version.json release manifest found on GitHub Releases.");
            }
            if (code < 200 || code >= 300) {
                throw new UpdateException("HTTP_ERROR", "Update server returned HTTP " + code + ".");
            }

            String rawBody = readBoundedString(conn.getInputStream(), MAX_MANIFEST_BYTES);
            return parseManifestJson(rawBody);
        } catch (UpdateException ue) {
            throw ue;
        } catch (java.net.SocketTimeoutException ste) {
            throw new UpdateException("TIMEOUT", "Update check timed out. Please try again.");
        } catch (java.io.IOException ioe) {
            throw new UpdateException("NETWORK_ERROR", "Could not reach GitHub Releases. Please check your connection.");
        } catch (Exception e) {
            throw new UpdateException("INVALID_RESPONSE", "Invalid update manifest received from server.");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private ManifestData parseManifestJson(String rawJson) throws UpdateException {
        try {
            JSONObject json = new JSONObject(rawJson);
            String version = json.optString("version", "").trim();
            long versionCode = json.optLong("versionCode", -1L);
            String dlUrl = json.optString("downloadUrl", "").trim();
            String sha256 = json.optString("sha256", "").trim().toLowerCase(Locale.US);
            boolean force = json.optBoolean("forceUpdate", false);
            String notes = json.optString("releaseNotes", "").trim();

            if (version.isEmpty() || versionCode <= 0L) {
                throw new UpdateException("INVALID_MANIFEST", "Update manifest is missing valid version or versionCode.");
            }
            if (versionCode > currentVersionCode) {
                if (dlUrl.isEmpty() || !isAllowedHttpsUrl(dlUrl, true)) {
                    throw new UpdateException("INVALID_DOWNLOAD_URL", "Update manifest downloadUrl is missing or not a trusted HTTPS GitHub URL.");
                }
                if (!SHA256_HEX_PATTERN.matcher(sha256).matches()) {
                    throw new UpdateException("INVALID_SHA256", "Update manifest is missing a valid 64-character SHA-256 checksum.");
                }
            }

            return new ManifestData(version, versionCode, dlUrl, sha256, force, notes);
        } catch (UpdateException ue) {
            throw ue;
        } catch (Exception e) {
            throw new UpdateException("INVALID_JSON", "Could not parse version.json from GitHub Releases.");
        }
    }

    private HttpURLConnection openTrustedHttpsConnection(String initialUrl, boolean isAssetDownload) throws Exception {
        String currentUrl = initialUrl;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            if (!isAllowedHttpsUrl(currentUrl, isAssetDownload)) {
                throw new UpdateException("UNTRUSTED_URL", "Blocked redirect or request to an untrusted URL.");
            }
            HttpURLConnection conn = (HttpURLConnection) new URL(currentUrl).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestMethod("GET");
            conn.setUseCaches(false);
            conn.setRequestProperty("Accept", isAssetDownload ? "application/octet-stream, application/vnd.android.package-archive" : "application/json");
            conn.setRequestProperty("User-Agent", "GvoneAndroidUpdater/" + currentVersion);
            conn.setRequestProperty("Cache-Control", "no-cache");

            int status = conn.getResponseCode();
            if (status == HttpURLConnection.HTTP_MOVED_PERM
                    || status == HttpURLConnection.HTTP_MOVED_TEMP
                    || status == HttpURLConnection.HTTP_SEE_OTHER
                    || status == 307
                    || status == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (TextUtils.isEmpty(location)) {
                    throw new UpdateException("BAD_REDIRECT", "Update server returned an empty redirect.");
                }
                currentUrl = new URI(currentUrl).resolve(location).toString();
                continue;
            }
            return conn;
        }
        throw new UpdateException("TOO_MANY_REDIRECTS", "Too many redirects while contacting update server.");
    }

    private boolean isAllowedHttpsUrl(String urlStr, boolean isAssetDownload) {
        try {
            URI uri = new URI(urlStr);
            if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
            if (!TextUtils.isEmpty(uri.getUserInfo())) return false;
            String host = uri.getHost();
            if (TextUtils.isEmpty(host)) return false;
            String lowerHost = host.toLowerCase(Locale.US);
            if (TRUSTED_GITHUB_HOSTS.contains(lowerHost)) return true;

            // Allow configured manifest host (supports custom self-hosted mirrors if explicitly set at build time)
            if (!TextUtils.isEmpty(configuredManifestUrl)) {
                URI manifestUri = new URI(configuredManifestUrl);
                String manifestHost = manifestUri.getHost();
                if (!TextUtils.isEmpty(manifestHost) && manifestHost.equalsIgnoreCase(lowerHost)) {
                    return true;
                }
            }
            // GitHub Releases CDN redirects sometimes use *.githubusercontent.com
            if (isAssetDownload && lowerHost.endsWith(".githubusercontent.com")) {
                return true;
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    private static String readBoundedString(InputStream in, int maxBytes) throws Exception {
        try (InputStream bis = new BufferedInputStream(in);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int total = 0;
            int n;
            while ((n = bis.read(buf)) != -1) {
                total += n;
                if (total > maxBytes) {
                    throw new UpdateException("MANIFEST_TOO_LARGE", "Update manifest exceeds maximum allowed size.");
                }
                out.write(buf, 0, n);
            }
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }

    private static String computeSha256Hex(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new BufferedInputStream(new FileInputStream(file))) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
        }
        return bytesToHex(digest.digest());
    }

    private static String bytesToHex(byte[] bytes) {
        char[] hexArray = "0123456789abcdef".toCharArray();
        char[] hexChars = new char[bytes.length * 2];
        for (int i = 0; i < bytes.length; i++) {
            int v = bytes[i] & 0xFF;
            hexChars[i * 2] = hexArray[v >>> 4];
            hexChars[i * 2 + 1] = hexArray[v & 0x0F];
        }
        return new String(hexChars);
    }

    private static byte[] hexToBytes(String hex) {
        int len = hex.length();
        byte[] data = new byte[len / 2];
        for (int i = 0; i < len; i += 2) {
            data[i / 2] = (byte) ((Character.digit(hex.charAt(i), 16) << 4)
                    + Character.digit(hex.charAt(i + 1), 16));
        }
        return data;
    }

    private static long getPackageVersionCode(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return info.getLongVersionCode();
        }
        //noinspection deprecation
        return info.versionCode;
    }

    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) appContext.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            android.net.Network activeNetwork = cm.getActiveNetwork();
            if (activeNetwork == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(activeNetwork);
            if (caps == null) return false;
            return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) {
            return true;
        }
    }

    private void cancelTrackedDownloadManagerTask(DownloadManager dm) {
        long oldId;
        synchronized (stateLock) {
            oldId = activeDownloadId;
            activeDownloadId = -1L;
        }
        if (oldId > 0L) {
            try {
                dm.remove(oldId);
            } catch (Exception ignored) {
            }
        }
    }

    private void cleanupOldUpdateFiles() {
        File externalDownloads = appContext.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (externalDownloads != null) {
            deleteApkFilesInDir(new File(externalDownloads, "updates"));
        }
        deleteApkFilesInDir(new File(appContext.getFilesDir(), "updates"));
    }

    private void deleteApkFilesInDir(File dir) {
        if (!dir.exists() || !dir.isDirectory()) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.isFile() && f.getName().endsWith(".apk")) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
    }

    private void persistManifestMetadata(ManifestData m) {
        prefs.edit()
                .putString(KEY_TARGET_VERSION, m.version)
                .putLong(KEY_TARGET_VERSION_CODE, m.versionCode)
                .putString(KEY_TARGET_DOWNLOAD_URL, m.downloadUrl)
                .putString(KEY_TARGET_SHA256, m.sha256)
                .putString(KEY_TARGET_RELEASE_NOTES, m.releaseNotes)
                .putBoolean(KEY_TARGET_FORCE_UPDATE, m.forceUpdate)
                .apply();
    }

    private void clearVerifiedArtifactPrefs() {
        prefs.edit()
                .remove(KEY_DOWNLOADED_PATH)
                .remove(KEY_VERIFIED_SHA256)
                .remove(KEY_VERIFIED_VERSION_CODE)
                .apply();
    }

    private void clearPersistedDownloadArtifacts() {
        cleanupOldUpdateFiles();
        prefs.edit()
                .remove(KEY_DOWNLOAD_ID)
                .remove(KEY_DOWNLOADED_PATH)
                .remove(KEY_VERIFIED_SHA256)
                .remove(KEY_VERIFIED_VERSION_CODE)
                .remove(KEY_TARGET_VERSION)
                .remove(KEY_TARGET_VERSION_CODE)
                .remove(KEY_TARGET_DOWNLOAD_URL)
                .remove(KEY_TARGET_SHA256)
                .remove(KEY_TARGET_RELEASE_NOTES)
                .remove(KEY_TARGET_FORCE_UPDATE)
                .apply();
    }

    private void setError(String code, String message) {
        synchronized (stateLock) {
            state = "error";
            errorCode = code;
            errorMessage = message;
        }
        emitStatus();
    }

    private static String mapDownloadFailureReason(int reason) {
        switch (reason) {
            case DownloadManager.ERROR_INSUFFICIENT_SPACE:
                return "Not enough storage space to download the update.";
            case DownloadManager.ERROR_CANNOT_RESUME:
                return "Download was interrupted and could not resume. Tap Retry.";
            case DownloadManager.ERROR_DEVICE_NOT_FOUND:
                return "Download storage is unavailable.";
            case DownloadManager.ERROR_HTTP_DATA_ERROR:
                return "Network error while downloading the update APK.";
            case DownloadManager.ERROR_TOO_MANY_REDIRECTS:
                return "Too many redirects from the download server.";
            default:
                return "Download failed. Please check your connection and try again.";
        }
    }

    private static final class ManifestData {
        final String version;
        final long versionCode;
        final String downloadUrl;
        final String sha256;
        final boolean forceUpdate;
        final String releaseNotes;

        ManifestData(String version, long versionCode, String downloadUrl, String sha256, boolean forceUpdate, String releaseNotes) {
            this.version = version;
            this.versionCode = versionCode;
            this.downloadUrl = downloadUrl;
            this.sha256 = sha256;
            this.forceUpdate = forceUpdate;
            this.releaseNotes = releaseNotes;
        }
    }

    private static final class UpdateException extends Exception {
        final String code;

        UpdateException(String code, String message) {
            super(message);
            this.code = code;
        }
    }
}
