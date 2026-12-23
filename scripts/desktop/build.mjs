#!/usr/bin/env node
// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// Offline desktop preview. The packager runs on Apple Silicon, member machines
// only need the installer. Use a fresh stage so member data is never copied.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareWindows } from '../build-member-windows.mjs';
import { buildProtectedGo, desktopGoEnv, readLicenseTrust } from '../lib/license-build.mjs';
import { extractBottle, prepareMacDatabase, seal } from './mac-database.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const work = path.join(root, '.tmp', 'desktop-setup');
const dist = path.join(root, 'dist', 'desktop-preview-v' + version);
const run = (cmd, args, env = process.env) => execFileSync(cmd, args, { stdio: 'inherit', cwd: root, env });
const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function publish(file) {
  const name = path.basename(file);
  const hash = digest(file);
  fs.renameSync(file, path.join(dist, name));
  fs.writeFileSync(path.join(dist, name + '.sha256'), hash + '  ' + name + '\n');
  console.log(name + '   SHA-256 ' + hash);
}

function app(stage, folder, name, executable, id) {
  const app = path.join(folder, name + '.app');
  const contents = path.join(app, 'Contents');
  const resources = path.join(contents, 'Resources');
  const programs = path.join(contents, 'MacOS');
  fs.mkdirSync(programs, { recursive: true });
  fs.mkdirSync(resources, { recursive: true });
  fs.copyFileSync(path.join(stage, 'ChatLoop.icns'), path.join(resources, 'ChatLoop.icns'));
  const info = {
    CFBundleIdentifier: 'id.ngertikode.chatloop.' + id, CFBundleName: name,
    CFBundleDisplayName: name, CFBundleExecutable: executable, CFBundleIconFile: 'ChatLoop',
    CFBundlePackageType: 'APPL', CFBundleVersion: version, CFBundleShortVersionString: version,
    CFBundleDevelopmentRegion: 'id', LSMinimumSystemVersion: '15.0', NSHighResolutionCapable: true,
  };
  const plist = path.join(contents, 'Info.plist');
  fs.writeFileSync(plist, JSON.stringify(info));
  run('plutil', ['-convert', 'xml1', plist]);
  run('swiftc', ['-parse-as-library', '-O', '-target', 'arm64-apple-macos15.0', path.join(here, executable + '.swift'),
    '-o', path.join(programs, executable)]);
  return { app, resources };
}

function mac(stage, sharedFrontend) {
  if (!sharedFrontend) run('npm', ['--prefix', 'frontend', 'run', 'build']);
  const image = path.join(stage, 'image');
  const setup = app(stage, image, 'Instal ChatLoop', 'Installer', 'installer');
  const program = app(stage, setup.resources, 'ChatLoop', 'ChatLoop', 'desktop');
  const runtime = path.join(program.resources, 'runtime');
  fs.mkdirSync(runtime, { recursive: true });
  prepareMacDatabase(path.join(work, 'vendor'), stage, path.join(runtime, 'mariadb'));
  fs.cpSync(path.join(root, 'frontend/dist'), path.join(runtime, 'frontend/dist'), { recursive: true });
  for (const file of ['EULA.md', 'INSTALL-DESKTOP.md']) {
    fs.copyFileSync(path.join(root, 'docs', file), path.join(program.resources, file));
  }
  for (const [pkg, target] of [['./backend', path.join(runtime, 'chatloop-server')],
    ['./cmd/member-launcher', path.join(program.resources, 'chatloop-launcher')]]) {
    buildProtectedGo(root, pkg, target, 'darwin');
    seal(target);
  }
  for (const file of fs.readdirSync(image, { recursive: true })) {
    if (fs.lstatSync(path.join(image, file)).isSymbolicLink() ||
        /(^|\/)(\.env(?:\.|$)|\.git|\.license-machine-id|runtime\.json|db-client\.ini|data\/|logs\/)|\.(?:key|pem|db|pfx|log|bak|map)$/i.test(file)) {
      throw Error('Isi paket Mac tidak sesuai ' + file);
    }
  }
  for (const bundle of [program.app, setup.app]) {
    seal(bundle);
    run('/usr/bin/codesign', ['--verify', '--strict', '--deep', bundle]);
  }
  const dmg = path.join(stage, 'ChatLoop-Setup-macOS-Apple-Silicon.dmg');
  run('hdiutil', ['create', '-quiet', '-volname', 'Instal ChatLoop', '-srcfolder', image, '-format', 'UDZO', '-fs', 'HFS+', dmg]);
  run('hdiutil', ['verify', '-quiet', dmg]);
  publish(dmg);
}

async function windows(stage) {
  // Homebrew bottles can run from a private stage without a global installation.
  // NSIS needs its resource directory and the 7zz wrapper assumes a Homebrew prefix.
  const cache = path.join(work, 'vendor');
  let nsis = 'makensis', seven = '7zz';
  const nsisEnv = { ...process.env };
  if (spawnSync(nsis, ['-VERSION']).status !== 0) {
    const dir = extractBottle(cache, stage, ['makensis', '3.13', '02605964f5fb05003331867c10cf89dbfa0bf4eeeca7ee397787a4d8084837ac']);
    nsis = path.join(dir, 'bin/makensis');
    nsisEnv.NSISDIR = path.join(dir, 'share/nsis');
    execFileSync(nsis, ['-VERSION'], { env: nsisEnv });
  }
  if (spawnSync(seven, ['i']).status !== 0) {
    const dir = extractBottle(cache, stage, ['sevenzip', '26.06_1', 'fa89c774500f79f27c4d50c5808f5c71b35343100781a0bceb8229c1f5097398']);
    seven = path.join(dir, 'libexec/7zz');
    execFileSync(seven, ['i']);
  }
  const folder = path.join(stage, 'windows');
  fs.mkdirSync(folder);
  await prepareWindows(folder, path.join(stage, 'verified.zip'), version);
  const installer = path.join(stage, 'ChatLoop-Setup-Windows-x64.exe');
  run(nsis, ['-V2', '-DOUTPUT=' + installer, '-DPAYLOAD=' + folder, '-DICON=' + path.join(stage, 'ChatLoop.ico'),
    '-DVERSION=' + version, path.join(here, 'Windows.nsi')], nsisEnv);
  const archive = path.join(stage, 'inspect');
  run(seven, ['x', '-y', '-o' + archive, installer]);
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'runtime-manifest.json'), 'utf8'));
  const payload = manifest.files.filter(item => item.path.startsWith('runtime/') || item.path === 'ChatLoop.exe');
  // 7-Zip represents the temporary NSIS destination variable as a folder.
  const roots = fs.readdirSync(archive).map(name => path.join(archive, name))
    .filter(dir => fs.existsSync(path.join(dir, 'ChatLoop.exe')));
  if (roots.length !== 1 || !fs.existsSync(path.join(roots[0], 'Uninstall.exe'))) throw Error('Struktur installer Windows tidak valid.');
  for (const item of payload) {
    if (digest(path.join(roots[0], item.path)) !== item.sha256) throw Error('Isi installer Windows berubah ' + item.path);
  }
  console.log('Installer Windows cocok dengan ' + payload.length + ' file runtime.');
  publish(installer);
}

const platform = process.argv[2] || 'all';
if (!['all', 'macos', 'windows'].includes(platform) || !/^\d+\.\d+\.\d+$/.test(version)) throw Error('Target atau versi tidak valid.');
if (process.platform !== 'darwin' || process.arch !== 'arm64') throw Error('Gunakan mesin build macOS Apple Silicon.');
readLicenseTrust(root);
Object.assign(process.env, desktopGoEnv(root, work));
fs.mkdirSync(work, { recursive: true });
fs.mkdirSync(dist, { recursive: true });
const stage = fs.mkdtempSync(path.join(work, 'build-'));
try {
  run('swift', [path.join(here, 'Brand.swift'), stage]);
  run('iconutil', ['--convert', 'icns', path.join(stage, 'ChatLoop.iconset'), '-o', path.join(stage, 'ChatLoop.icns')]);
  if (platform !== 'macos') await windows(stage);
  if (platform !== 'windows') mac(stage, platform === 'all');
  // Plain text also opens in Notepad on a new PC without a Markdown viewer.
  const guide = fs.readFileSync(path.join(root, 'docs', 'INSTALL-DESKTOP.md'), 'utf8')
    .replace(/^#+ /gm, '').replace(/\*\*|`/g, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)').replace(/\r?\n/g, '\r\n');
  fs.writeFileSync(path.join(dist, 'BACA-DULU.txt'), guide);
} finally { fs.rmSync(stage, { recursive: true, force: true }); }
