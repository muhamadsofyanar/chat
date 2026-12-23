// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// Apple Silicon macOS 15+. Only the build machine needs Command Line Tools.
// Pin the actual Homebrew bottles, not a mutable formula or local brew install.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const bottles = [
  ['mariadb@11.4', '11.4.14', 'a2ab3ccb6e557f21d17c091794805893bd03f3118b4701bb35145aef544768d8'],
  ['openssl@4', '4.1.1', '5113ce59c9aa7434c1bc3fd30e0c6d8d37454e345d1dba5fbe2d0492a88fc8b9'],
  ['pcre2', '10.49', '0ec47d18c50f5770db2b3f07b5b85644284cc6ee8e07e23b11d2727e95932b77'],
];

export function seal(file) {
  // Local integrity signature only. No identity, keychain certificate or notarization.
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', '--timestamp=none', file]);
}

export function extractBottle(cache, stage, [name, version, sha]) {
  fs.mkdirSync(cache, { recursive: true });
  const archive = path.join(cache, name + '.tar.gz');
  const verify = file => {
    if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== sha) {
      throw Error('Checksum komponen macOS tidak cocok. Periksa ' + file);
    }
  };
  if (!fs.existsSync(archive)) {
    const temp = archive + '.' + randomUUID();
    try {
      const url = 'https://ghcr.io/v2/homebrew/core/' + name.replace('@', '/') + '/blobs/sha256:' + sha;
      execFileSync('/usr/bin/curl', ['--fail', '--silent', '--show-error', '--location', '--proto', '=https',
        '--max-time', '1800', '--retry', '3', '-H', 'Authorization: Bearer QQ==', '-o', temp, url], { stdio: 'inherit' });
      verify(temp);
      fs.renameSync(temp, archive);
    } finally { fs.rmSync(temp, { force: true }); }
  } else verify(archive);
  execFileSync('/usr/bin/tar', ['-xzf', archive, '-C', stage]);
  return path.join(stage, name, version);
}

function imports(file) {
  return execFileSync('otool', ['-L', file], { encoding: 'utf8' }).split('\n').slice(1)
    .map(line => line.trim().split(' (compatibility version')[0])
    .filter(lib => lib && !lib.startsWith('/usr/lib/') && !lib.startsWith('/System/Library/'));
}

export function prepareMacDatabase(cache, stage, target) {
  const [db, ssl, pcre] = bottles.map(b => extractBottle(cache, stage, b));
  const shared = new Set(['libssl.4.dylib', 'libcrypto.4.dylib', 'libpcre2-8.0.dylib']);
  const copy = (from, name) => {
    const dst = path.join(target, name);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(from, dst, fs.constants.COPYFILE_EXCL);
    return dst;
  };
  const binary = (from, name, library) => {
    const file = copy(from, name);
    fs.chmodSync(file, 0o755);
    const id = path.basename(file);
    const args = library ? ['-id', '@loader_path/' + id] : [];
    for (const old of imports(file)) {
      const dep = path.basename(old);
      if (!shared.has(dep)) throw Error('Pustaka macOS tidak dikenali ' + dep);
      if (dep !== id) args.push('-change', old, '@loader_path/' + (library ? '' : '../lib/') + dep);
    }
    if (args.length) execFileSync('install_name_tool', [...args, file]);
    if (imports(file).some(lib => !lib.startsWith('@loader_path/') || !shared.has(path.basename(lib)))) {
      throw Error('Masih ada dependensi di luar aplikasi ' + name);
    }
    seal(file);
  };
  for (const name of shared) binary(path.join(name.startsWith('libpcre') ? pcre : ssl, 'lib', name), 'lib/' + name, true);
  for (const name of ['mariadbd', 'mariadb', 'mariadb-admin', 'my_print_defaults', 'resolveip']) {
    binary(path.join(db, 'bin', name), 'bin/' + name, false);
  }
  fs.chmodSync(copy(path.join(db, 'bin/mariadb-install-db'), 'bin/mariadb-install-db'), 0o755);
  fs.mkdirSync(path.join(target, 'lib/plugin'), { recursive: true });
  const share = path.join(db, 'share/mysql');
  for (const folder of ['charsets', 'english']) {
    fs.cpSync(path.join(share, folder), path.join(target, 'share/mysql', folder), { recursive: true });
  }
  for (const name of fs.readdirSync(share).filter(name => name.endsWith('.sql'))) {
    copy(path.join(share, name), 'share/mysql/' + name);
  }
  for (const file of ['COPYING', 'CREDITS', 'THIRDPARTY', 'README.md']) copy(path.join(db, file), file);
  copy(path.join(ssl, 'LICENSE.txt'), 'OpenSSL-LICENSE.txt');
  copy(path.join(pcre, 'LICENCE.md'), 'PCRE2-LICENCE.md');
  fs.writeFileSync(path.join(target, 'components.txt'), bottles.map(b => b.join(' ')).join('\n') +
    '\nhttps://archive.mariadb.org/mariadb-11.4.14/source/\nhttps://github.com/Homebrew/homebrew-core\n');
  execFileSync(path.join(target, 'bin/mariadbd'), ['--no-defaults', '--version']);
}
