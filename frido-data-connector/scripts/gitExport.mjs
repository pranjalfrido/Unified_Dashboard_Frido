// Export paths from a git ref into a folder without tar or a shell, so it runs the same from PowerShell, cmd and Git Bash.
// (The old `git archive | tar --force-local -x` needed GNU tar: from PowerShell `tar` is Windows' bsdtar, which has no
// --force-local, and `bash` can be the WSL launcher.) Uses only `git ls-tree` and one `git cat-file --batch`.
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';

export function exportFromGit(repo, ref, paths, destDir) {
  const out = execFileSync('git', ['ls-tree', '-r', '-z', ref, '--', ...paths], { cwd: repo, maxBuffer: 256 * 1024 * 1024 }).toString('utf8');
  const entries = out.split('\0').filter(Boolean).map(l => {
    const tab = l.indexOf('\t');
    const [mode, type, sha] = l.slice(0, tab).split(' ');
    return { mode, type, sha, file: l.slice(tab + 1) };
  }).filter(e => e.type === 'blob' && e.mode !== '120000');
  if (!entries.length) throw new Error(`git ls-tree found nothing for ${paths.join(' ')} at ${ref}`);
  const missing = paths.filter(p => !entries.some(e => e.file === p || e.file.startsWith(p.replace(/\/?$/, '/'))));
  if (missing.length) throw new Error(`not on ${ref}: ${missing.join(', ')}`);

  const r = spawnSync('git', ['cat-file', '--batch'], { cwd: repo, input: entries.map(e => e.sha + '\n').join(''), maxBuffer: 1024 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git cat-file failed: ${r.stderr}`);
  const buf = r.stdout;
  let pos = 0;
  for (const e of entries) {
    const nl = buf.indexOf(10, pos);
    const [sha, type, size] = buf.slice(pos, nl).toString('ascii').split(' ');
    if (sha !== e.sha || type !== 'blob') throw new Error(`unexpected cat-file answer for ${e.file}: ${buf.slice(pos, nl)}`);
    const n = Number(size);
    const dest = path.join(destDir, ...e.file.split('/'));
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, buf.subarray(nl + 1, nl + 1 + n));
    pos = nl + 1 + n + 1;
  }
  return entries.map(e => e.file);
}
