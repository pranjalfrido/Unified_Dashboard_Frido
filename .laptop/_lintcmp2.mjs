import { execSync } from 'node:child_process'
const files = process.argv.slice(2)
const run = (cmd, input) => { let o; try { o = execSync(cmd, { input, maxBuffer: 1e9, stdio: ['pipe', 'pipe', 'ignore'] }).toString() } catch (e) { o = e.stdout.toString() } const r = JSON.parse(o)[0]; return [r.errorCount, r.warningCount, r.messages.filter(m => m.severity === 2).map(m => `${m.line}:${m.ruleId}`).join(' ')] }
let te = 0, tw = 0, ne = 0
for (const f of files) {
  let old = [0, 0, '']; try { old = run(`npx eslint -f json --stdin --stdin-filename ${f}`, execSync(`git show ed980165:${f}`, { maxBuffer: 1e9, stdio: ['pipe', 'pipe', 'ignore'] })) } catch { old = ['new', 'new', ''] }
  const now = run(`npx eslint -f json ${f}`)
  te += now[0]; tw += now[1]
  if (now[0] || now[1]) console.log(f, 'ed98 e/w', old[0] + '/' + old[1], 'now e/w', now[0] + '/' + now[1], now[0] > (old[0] === 'new' ? 0 : old[0]) ? 'NEW-ERR ' + now[2] : '')
}
console.log('TOTAL now errors', te, 'warnings', tw)
