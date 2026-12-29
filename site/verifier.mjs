// Lancé par Cloudflare avant chaque mise en ligne : un site incomplet, ou qui contient une clé, n'est jamais publié.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const R = new URL('./public/', import.meta.url).pathname, mal = [];
const l = fs.readdirSync(R, { recursive: true }).map(String).filter(f => fs.statSync(path.join(R, f)).isFile());
for (const f of ['index.html', 'confidentialite.html', '_headers', 'app/index.html', 'app/app.js', 'app/coque.js', 'app/pont-site.js', 'app/lib/site.js', 'api/index.html']) if (!l.includes(f)) mal.push('manque ' + f);
if (l.length < 100) mal.push(`seulement ${l.length} fichiers`);
if (!/Content-Security-Policy/.test(fs.readFileSync(path.join(R, '_headers'), 'utf8'))) mal.push('_headers sans protection');
for (const f of l) {
  if (/(^|\/)\.env|\.pem$|\.key$/.test(f)) mal.push('fichier interdit ' + f);
  if (!/\.(js|html|css|json|txt|svg)$/.test(f)) continue; const t = fs.readFileSync(path.join(R, f), 'utf8');
  if (/AIza[\w-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bgh[pousr]_\w{36}|\bsk-ant-[\w-]{20}/.test(t)) mal.push('clé trouvée dans ' + f);
  if (/\.js$/.test(f)) { try { execFileSync(process.execPath, ['--input-type=module', '--check'], { input: t, stdio: ['pipe', 'ignore', 'pipe'] }); } catch (e) { mal.push('erreur dans ' + f + ' : ' + String(e.stderr).split('\n').find(x => /Error/.test(x))); } }
}
if (mal.length) { console.error('Site pas publié :\n- ' + mal.join('\n- ')); process.exit(1); }
console.log(`Site vérifié : ${l.length} fichiers.`);
