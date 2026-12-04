// Builds the Site Buddy extension and zips it for people to load unpacked, as
// release/site-buddy-browser-<version>.zip. The zip holds one folder, site-buddy-browser, which is the folder to pick
// in chrome://extensions ("Load unpacked").
//
//   node scripts/package-site-buddy.mjs
//
// It differs from the working build in dist/ in three ways:
//   - the manifest keeps `key`, so the unpacked extension has the ID a cell's relay admits;
//   - only the Site Buddy panel (PANEL) may open the pairing page: a development panel's address, which the source
//     manifest also lists, is left out;
//   - nothing of this checkout goes in: no pairing code, no build stamp, no source maps.
// The version is the manifest's, which follows the Browse release the fork is cut from: a cell's relay speaks that
// version's protocol.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PANEL = 'https://buddy.mysitebuddy.ai/*';
const FOLDER = 'site-buddy-browser';
/** Never in a release: a development address or a machine's own path. */
const PRIVATE = /ddev\.site|192\.168\.|localhost:|\/home\/[a-z]/;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const release = join(root, 'release');
const staging = join(release, 'staging');
const folder = join(staging, FOLDER);
const vite = join(root, 'node_modules', '.bin', 'vite');

rmSync(join(root, 'dist'), { recursive: true, force: true });
execFileSync(vite, ['build'], { cwd: root, stdio: 'inherit' });
execFileSync(vite, ['build', '-c', 'vite.content.config.ts'], { cwd: root, stdio: 'inherit' });

rmSync(staging, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
cpSync(join(root, 'dist'), folder, { recursive: true });
for (const stray of ['relay-pairing.json', 'build.json']) {
  rmSync(join(folder, stray), { force: true });
}

const manifestPath = join(folder, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (typeof manifest.key !== 'string' || manifest.key === '') {
  throw new Error('The manifest has no key: an unpacked build would get an ID no relay admits.');
}
manifest.web_accessible_resources = (manifest.web_accessible_resources ?? []).map((entry) => ({
  ...entry,
  matches: (entry.matches ?? []).filter((match) => match === PANEL),
}));
if (manifest.web_accessible_resources.some((entry) => entry.matches.length === 0)) {
  throw new Error(`The manifest no longer lets ${PANEL} open the pairing page.`);
}
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

const files = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : [path];
});
for (const path of files(folder)) {
  if (path.endsWith('.map')) {
    rmSync(path);
  } else if (/\.(js|json|html|css)$/.test(path) && PRIVATE.test(readFileSync(path, 'utf8'))) {
    throw new Error(`${path.slice(folder.length + 1)} names a development address or a local path.`);
  }
}

const zip = join(release, `${FOLDER}-${manifest.version}.zip`);
rmSync(zip, { force: true });
execFileSync('zip', ['-qrX', zip, FOLDER], { cwd: staging });
rmSync(staging, { recursive: true, force: true });
console.log(zip);
