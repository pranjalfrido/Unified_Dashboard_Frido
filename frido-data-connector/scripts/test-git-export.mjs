// exportFromGit (used by build-pnl-bundle.mjs) must copy files byte-for-byte from a git ref with no tar/shell, and fail loudly on a missing path.
//   node scripts/test-git-export.mjs
import { execFileSync } from 'child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { exportFromGit } from './gitExport.mjs';

let failed = 0;
const check = (n, ok) => { if (!ok) failed++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${n}`); };
const g = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: 'pipe' });
const repo = mkdtempSync(path.join(tmpdir(), 'gx-repo-'));
const dest = mkdtempSync(path.join(tmpdir(), 'gx-out-'));
try {
  g(repo, 'init', '-q'); g(repo, 'config', 'core.autocrlf', 'false'); g(repo, 'config', 'user.email', 'a@b.c'); g(repo, 'config', 'user.name', 'x');
  mkdirSync(path.join(repo, 'src', 'deep dir'), { recursive: true }); mkdirSync(path.join(repo, 'api'));
  const bin = Buffer.from([0, 255, 10, 13, 10, 200, 0]);
  writeFileSync(path.join(repo, 'src', 'a.js'), 'export const a = 1;\r\nline2\r\n');
  writeFileSync(path.join(repo, 'src', 'deep dir', 'ünï.png'), bin);
  writeFileSync(path.join(repo, 'src', 'big.txt'), 'x'.repeat(300000));
  writeFileSync(path.join(repo, 'api', '_one.js'), 'one\n'); writeFileSync(path.join(repo, 'api', 'other.js'), 'other\n');
  g(repo, 'add', '-A'); g(repo, 'commit', '-q', '-m', 'c');
  writeFileSync(path.join(repo, 'src', 'a.js'), 'changed in working tree only');   // the export reads the ref, not the working tree
  const files = exportFromGit(repo, 'HEAD', ['src', 'api/_one.js'], dest);
  check('lists 4 files', files.length === 4);
  check('CRLF text byte-for-byte', readFileSync(path.join(dest, 'src', 'a.js'), 'utf8') === 'export const a = 1;\r\nline2\r\n');
  check('binary byte-for-byte (space + accents in the path)', readFileSync(path.join(dest, 'src', 'deep dir', 'ünï.png')).equals(bin));
  check('300 kB file complete', readFileSync(path.join(dest, 'src', 'big.txt'), 'utf8').length === 300000);
  check('single file path', readFileSync(path.join(dest, 'api', '_one.js'), 'utf8') === 'one\n');
  check('other api file not copied', (() => { try { readFileSync(path.join(dest, 'api', 'other.js')); return false; } catch { return true; } })());
  let msg = ''; try { exportFromGit(repo, 'HEAD', ['src', 'api/_missing.js'], dest); } catch (e) { msg = e.message; }
  check('missing path fails loudly', /not on HEAD: api\/_missing\.js/.test(msg));
} finally { rmSync(repo, { recursive: true, force: true }); rmSync(dest, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
