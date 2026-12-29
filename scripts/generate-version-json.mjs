import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[key] = val;
    }
  }
  return args;
}

function computeFileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex').toLowerCase();
}

const args = parseArgs(process.argv.slice(2));
const apkPath = args.apk || process.env.GVONE_APK_PATH;
const version = (args.version || process.env.GVONE_VERSION_NAME || '').replace(/^v/i, '').trim();
const versionCode = Number.parseInt(args.versionCode || process.env.GVONE_VERSION_CODE || '', 10);
const downloadUrl = (args.downloadUrl || process.env.GVONE_DOWNLOAD_URL || '').trim();
const forceUpdate = String(args.forceUpdate ?? process.env.GVONE_FORCE_UPDATE ?? 'false').toLowerCase() === 'true';
const releaseNotes = (args.releaseNotes ?? process.env.GVONE_RELEASE_NOTES ?? '').trim();
const outPath = args.out || path.join(process.cwd(), 'build-artifacts', 'version.json');

if (!apkPath || !fs.existsSync(apkPath)) {
  console.error(`Error: APK file not found at "${apkPath || ''}". Pass --apk path/to/app.apk`);
  process.exit(1);
}
if (!version) {
  console.error('Error: Missing --version (e.g. 1.2.0)');
  process.exit(1);
}
if (!Number.isFinite(versionCode) || versionCode <= 0) {
  console.error('Error: --versionCode must be a positive integer');
  process.exit(1);
}
if (!downloadUrl || !downloadUrl.startsWith('https://')) {
  console.error('Error: --downloadUrl must be a valid https:// URL');
  process.exit(1);
}

const sha256 = computeFileSha256(apkPath);
const manifest = {
  version,
  versionCode,
  downloadUrl,
  sha256,
  forceUpdate,
  releaseNotes: releaseNotes || `Gvone v${version} includes performance improvements and bug fixes.`,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`Generated ${outPath}`);
console.log(JSON.stringify(manifest, null, 2));
