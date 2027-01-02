import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ANDROID_DIR = path.join(ROOT, 'android');
const JAVA_SRC_DIR = path.join(ROOT, 'android-native', 'java', 'app', 'gvone', 'chat');
const JAVA_DEST_DIR = path.join(ANDROID_DIR, 'app', 'src', 'main', 'java', 'app', 'gvone', 'chat');
const MANIFEST_PATH = path.join(ANDROID_DIR, 'app', 'src', 'main', 'AndroidManifest.xml');
const STRINGS_PATH = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
const FILE_PATHS_XML = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res', 'xml', 'file_paths.xml');
const ROOT_BUILD_GRADLE_PATH = path.join(ANDROID_DIR, 'build.gradle');
const BUILD_GRADLE_PATH = path.join(ANDROID_DIR, 'app', 'build.gradle');
const GOOGLE_SERVICES_JSON_PATH = path.join(ANDROID_DIR, 'app', 'google-services.json');
const FCM_JAVA_SRC_PATH = path.join(ROOT, 'android-native', 'fcm', 'GvoneFirebaseMessagingService.java');

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, "\\'");
}

function normalizeRepo(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://github.com/')) {
    const rest = trimmed.slice('https://github.com/'.length).replace(/\.git$/i, '');
    const parts = rest.split('/').filter(Boolean);
    if (parts.length >= 2) return `${parts[0]}/${parts[1]}`;
  }
  return trimmed.replace(/^\/+|\/+$/g, '');
}

function ensureAndroidProjectExists() {
  if (!fs.existsSync(ANDROID_DIR)) {
    console.error('Error: android/ directory not found. Run "npx cap add android && npx cap sync android" first.');
    process.exit(1);
  }
}

function copyNativeJavaFiles() {
  if (!fs.existsSync(JAVA_SRC_DIR)) {
    console.error(`Error: Native Java sources missing at ${JAVA_SRC_DIR}`);
    process.exit(1);
  }
  fs.mkdirSync(JAVA_DEST_DIR, { recursive: true });
  for (const file of fs.readdirSync(JAVA_SRC_DIR)) {
    if (!file.endsWith('.java')) continue;
    const src = path.join(JAVA_SRC_DIR, file);
    const dest = path.join(JAVA_DEST_DIR, file);
    fs.copyFileSync(src, dest);
    console.log(`Copied ${file} -> ${path.relative(ROOT, dest)}`);
  }
}

function upsertStringResource(xml, name, value) {
  const escaped = escapeXml(value);
  const entry = `    <string name="${name}" translatable="false">${escaped}</string>`;
  const re = new RegExp(`<string\\s+name="${name}"[^>]*>[\\s\\S]*?<\\/string>`, 'm');
  if (re.test(xml)) {
    return xml.replace(re, entry);
  }
  return xml.replace(/<\/resources>/, `${entry}\n</resources>`);
}

function updateStringsXml() {
  if (!fs.existsSync(STRINGS_PATH)) {
    console.warn(`Warning: ${STRINGS_PATH} not found, skipping strings.xml update.`);
    return;
  }
  const repo = normalizeRepo(process.env.GVONE_UPDATE_REPO || process.env.VITE_UPDATE_REPO || process.env.GITHUB_REPOSITORY || '');
  const explicitManifest = (process.env.GVONE_UPDATE_MANIFEST_URL || process.env.VITE_UPDATE_MANIFEST_URL || '').trim();
  const manifestUrl = explicitManifest || (repo ? `https://github.com/${repo}/releases/latest/download/version.json` : '');

  let xml = fs.readFileSync(STRINGS_PATH, 'utf8');
  xml = upsertStringResource(xml, 'gvone_update_repo', repo);
  xml = upsertStringResource(xml, 'gvone_update_manifest_url', manifestUrl);
  fs.writeFileSync(STRINGS_PATH, xml, 'utf8');
  console.log(`Updated strings.xml (repo="${repo}", manifestUrl="${manifestUrl}")`);
}

function updateAndroidManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    console.warn(`Warning: ${MANIFEST_PATH} not found, skipping AndroidManifest.xml update.`);
    return;
  }
  let xml = fs.readFileSync(MANIFEST_PATH, 'utf8');

  const requiredPermissions = [
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.REQUEST_INSTALL_PACKAGES',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.VIBRATE',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_REMOTE_MESSAGING',
    'android.permission.WAKE_LOCK',
    'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  ];
  const toInsert = requiredPermissions
    .filter((perm) => !xml.includes(`android:name="${perm}"`))
    .map((perm) => `    <uses-permission android:name="${perm}" />`);

  if (toInsert.length > 0) {
    xml = xml.replace(/<application\b/, `${toInsert.join('\n')}\n    <application`);
    console.log(`Added manifest permissions: ${toInsert.length}`);
  }

  // Ensure Capacitor's FileProvider is declared for APK sharing
  if (!xml.includes('androidx.core.content.FileProvider')) {
    const providerXml = `
        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>`;
    xml = xml.replace(/<\/application>/, `${providerXml}\n    </application>`);
    console.log('Added FileProvider declaration to AndroidManifest.xml');
  }

  // Register native background message alert service (no Firebase/FCM required)
  if (!xml.includes('android:name=".GvoneBackgroundService"') && !xml.includes('app.gvone.chat.GvoneBackgroundService')) {
    const serviceXml = `
        <service
            android:name=".GvoneBackgroundService"
            android:enabled="true"
            android:exported="false"
            android:stopWithTask="false"
            android:foregroundServiceType="remoteMessaging" />`;
    xml = xml.replace(/<\/application>/, `${serviceXml}\n    </application>`);
    console.log('Added GvoneBackgroundService declaration to AndroidManifest.xml');
  } else {
    const patchedService = xml.replace(
      /<service\b[^>]*android:name="(?:\.GvoneBackgroundService|app\.gvone\.chat\.GvoneBackgroundService)"[^>]*?(\/?>)/,
      (match, close) => {
        if (match.includes('android:stopWithTask=')) return match;
        return match.slice(0, match.length - close.length) + `\n            android:stopWithTask="false" ${close}`;
      },
    );
    if (patchedService !== xml) {
      xml = patchedService;
      console.log('Added android:stopWithTask="false" to existing GvoneBackgroundService declaration');
    }
  }

  // Restart background message alert service after reboot or app update
  if (!xml.includes('android:name=".GvoneBootReceiver"') && !xml.includes('app.gvone.chat.GvoneBootReceiver')) {
    const receiverXml = `
        <receiver
            android:name=".GvoneBootReceiver"
            android:enabled="true"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>`;
    xml = xml.replace(/<\/application>/, `${receiverXml}\n    </application>`);
    console.log('Added GvoneBootReceiver declaration to AndroidManifest.xml');
  }

  // Internal AlarmManager wakeup receiver so alerts survive task swipe-away
  if (!xml.includes('android:name=".GvoneRestartReceiver"') && !xml.includes('app.gvone.chat.GvoneRestartReceiver')) {
    const restartReceiverXml = `
        <receiver
            android:name=".GvoneRestartReceiver"
            android:enabled="true"
            android:exported="false" />`;
    xml = xml.replace(/<\/application>/, `${restartReceiverXml}\n    </application>`);
    console.log('Added GvoneRestartReceiver declaration to AndroidManifest.xml');
  }

  // Backup persisted JobScheduler service for background message checks
  if (!xml.includes('android:name=".GvoneSyncJobService"') && !xml.includes('app.gvone.chat.GvoneSyncJobService')) {
    const jobServiceXml = `
        <service
            android:name=".GvoneSyncJobService"
            android:permission="android.permission.BIND_JOB_SERVICE"
            android:enabled="true"
            android:exported="false" />`;
    xml = xml.replace(/<\/application>/, `${jobServiceXml}\n    </application>`);
    console.log('Added GvoneSyncJobService declaration to AndroidManifest.xml');
  }

  // Ensure MainActivity points to our custom subclass
  if (!xml.includes('android:name=".MainActivity"') && !xml.includes('android:name="app.gvone.chat.MainActivity"')) {
    console.warn('Warning: MainActivity entry not found in AndroidManifest.xml; verify launcher activity.');
  }

  fs.writeFileSync(MANIFEST_PATH, xml, 'utf8');
}

function updateFilePathsXml() {
  fs.mkdirSync(path.dirname(FILE_PATHS_XML), { recursive: true });
  const requiredEntries = [
    {
      check: 'name="gvone_updates"',
      line: '    <external-files-path name="gvone_updates" path="Download/updates/" />',
    },
    {
      check: 'name="gvone_internal_updates"',
      line: '    <files-path name="gvone_internal_updates" path="updates/" />',
    },
  ];

  if (!fs.existsSync(FILE_PATHS_XML)) {
    const content = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-path name="my_images" path="." />
    <cache-path name="my_cache_images" path="." />
${requiredEntries.map((e) => e.line).join('\n')}
</paths>
`;
    fs.writeFileSync(FILE_PATHS_XML, content, 'utf8');
    console.log('Created file_paths.xml with FileProvider update paths.');
    return;
  }

  let xml = fs.readFileSync(FILE_PATHS_XML, 'utf8');
  const additions = requiredEntries.filter((e) => !xml.includes(e.check)).map((e) => e.line);
  if (additions.length > 0) {
    xml = xml.replace(/<\/paths>/, `${additions.join('\n')}\n</paths>`);
    fs.writeFileSync(FILE_PATHS_XML, xml, 'utf8');
    console.log(`Merged ${additions.length} FileProvider update path(s) into file_paths.xml`);
  }
}

function updateBuildGradleVersion() {
  if (!fs.existsSync(BUILD_GRADLE_PATH)) return;
  const versionName = (process.env.GVONE_VERSION_NAME || '').trim();
  const versionCodeRaw = (process.env.GVONE_VERSION_CODE || '').trim();
  const versionCode = Number.parseInt(versionCodeRaw, 10);

  let gradle = fs.readFileSync(BUILD_GRADLE_PATH, 'utf8');
  let changed = false;

  if (Number.isFinite(versionCode) && versionCode > 0) {
    const next = gradle.replace(/(\bversionCode\s+)\d+/, `$1${versionCode}`);
    if (next !== gradle) {
      gradle = next;
      changed = true;
      console.log(`Set Android versionCode = ${versionCode}`);
    }
  }
  if (versionName && /^[A-Za-z0-9._-]+$/.test(versionName)) {
    const next = gradle.replace(/(\bversionName\s+")[^"]*(")/, `$1${versionName}$2`);
    if (next !== gradle) {
      gradle = next;
      changed = true;
      console.log(`Set Android versionName = "${versionName}"`);
    }
  }

  if (changed) {
    fs.writeFileSync(BUILD_GRADLE_PATH, gradle, 'utf8');
  }
}

function configureFcmIfPresent() {
  if (!fs.existsSync(GOOGLE_SERVICES_JSON_PATH)) {
    console.log('FCM skipped: android/app/google-services.json not found (building without Firebase dependency).');
    return;
  }
  if (!fs.existsSync(FCM_JAVA_SRC_PATH)) {
    console.warn(`Warning: ${FCM_JAVA_SRC_PATH} missing; skipping FCM setup.`);
    return;
  }

  fs.mkdirSync(JAVA_DEST_DIR, { recursive: true });
  const fcmDest = path.join(JAVA_DEST_DIR, 'GvoneFirebaseMessagingService.java');
  fs.copyFileSync(FCM_JAVA_SRC_PATH, fcmDest);
  console.log(`Copied GvoneFirebaseMessagingService.java -> ${path.relative(ROOT, fcmDest)}`);

  if (fs.existsSync(ROOT_BUILD_GRADLE_PATH)) {
    let rootGradle = fs.readFileSync(ROOT_BUILD_GRADLE_PATH, 'utf8');
    if (!rootGradle.includes('com.google.gms:google-services')) {
      const next = rootGradle.replace(
        /(dependencies\s*\{)/,
        `$1\n        classpath 'com.google.gms:google-services:4.4.2'`
      );
      if (next !== rootGradle) {
        fs.writeFileSync(ROOT_BUILD_GRADLE_PATH, next, 'utf8');
        console.log('Added google-services classpath to android/build.gradle');
      }
    }
  }

  if (fs.existsSync(BUILD_GRADLE_PATH)) {
    let appGradle = fs.readFileSync(BUILD_GRADLE_PATH, 'utf8');
    let changed = false;
    if (!appGradle.includes('com.google.firebase:firebase-messaging')) {
      const next = appGradle.replace(
        /(dependencies\s*\{)/,
        `$1\n    implementation 'com.google.firebase:firebase-messaging:24.1.0'`
      );
      if (next !== appGradle) {
        appGradle = next;
        changed = true;
        console.log('Added firebase-messaging dependency to android/app/build.gradle');
      }
    }
    if (!appGradle.includes('com.google.gms.google-services')) {
      appGradle = `${appGradle.trimEnd()}\n\napply plugin: 'com.google.gms.google-services'\n`;
      changed = true;
      console.log('Applied com.google.gms.google-services plugin to android/app/build.gradle');
    }
    if (changed) {
      fs.writeFileSync(BUILD_GRADLE_PATH, appGradle, 'utf8');
    }
  }

  if (fs.existsSync(MANIFEST_PATH)) {
    let xml = fs.readFileSync(MANIFEST_PATH, 'utf8');
    let changed = false;
    if (!xml.includes('android:name=".GvoneFirebaseMessagingService"') && !xml.includes('app.gvone.chat.GvoneFirebaseMessagingService')) {
      const fcmServiceXml = `
        <service
            android:name=".GvoneFirebaseMessagingService"
            android:exported="false">
            <intent-filter>
                <action android:name="com.google.firebase.MESSAGING_EVENT" />
            </intent-filter>
        </service>
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_channel_id"
            android:value="gvone_messages" />
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_icon"
            android:resource="@drawable/ic_stat_gvone" />`;
      xml = xml.replace(/<\/application>/, `${fcmServiceXml}\n    </application>`);
      changed = true;
      console.log('Added GvoneFirebaseMessagingService declaration to AndroidManifest.xml');
    }
    if (changed) {
      fs.writeFileSync(MANIFEST_PATH, xml, 'utf8');
    }
  }
}

ensureAndroidProjectExists();
copyNativeJavaFiles();
updateStringsXml();
updateAndroidManifest();
updateFilePathsXml();
updateBuildGradleVersion();
configureFcmIfPresent();
console.log('Gvone native Android updater setup complete.');
