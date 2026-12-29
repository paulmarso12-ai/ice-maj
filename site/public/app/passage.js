// Site ICE : passage des lots de l'ICE du dossier (canal « zip ») vers celui du Chrome Web Store (« store »).
// L'ancien n'est jamais modifié : on l'arrête, on copie, on compare chaque annonce et chaque photo, puis le nouveau redémarre.
// Le retrait de l'ancien (sans retour possible) est un clic à part, une fois le site relié au nouveau.
import { modal, demander, toast, plur, esc } from './v7/ui.js';
const site = window.iceSite, FAIT = 'ice-passage', PAR = 25;
// Tant que le passage n'est pas fait, l'ICE du Store ne doit rien faire tout seul : deux ICE enverraient deux messages au même acheteur
const SEUL = ['envoiAuto', 'autoFavoris', 'autoPostVente', 'autoAvis', 'autoReponses', 'autoAccepter', 'negoAuto', 'relanceAuto', 'convientPasAuto', 'repostAuto', 'baisseAuto', 'autoChaine', 'autoGemini', 'sauvegardeVintedAuto', 'sauvegardeAuto', 'notifVentes', 'notifOffres', 'notifPourToi'];
const tous = () => (document.documentElement.dataset.iceTous || '').split(' ').map(x => x.split('|')).filter(x => /^[a-p]{32}$/.test(x[0]) && x.length === 3);
const pause = ms => new Promise(r => setTimeout(r, ms));
let ancien, nouveau, enCours = false;

// Un lien vers un ICE précis, en plus de celui du site
function lienVers(id, delai = 10000) {
  return new Promise((ok, ko) => {
    const f = document.createElement('iframe'), attente = new Map(); let n = 0, lie = false;
    const rpc = (op, args = [], max = 120000) => new Promise((o, k) => { const i = ++n; attente.set(i, { o, k }); f.contentWindow ? p.postMessage({ id: i, op, args }) : k(new Error('lien coupé')); setTimeout(() => { if (attente.delete(i)) k(new Error('ICE ne répond plus')); }, max); });
    const c = new MessageChannel(), p = c.port1;
    p.onmessage = ({ data: d }) => { if (d.pret) { lie = true; return ok({ rpc, fermer: () => f.remove() }); } const a = attente.get(d.id); if (!a) return; attente.delete(d.id); d.err !== undefined ? a.k(new Error(d.err)) : a.o(d.r); };
    f.src = `chrome-extension://${id}/pont.html`; f.hidden = true; f.title = 'Lien avec l\'extension ICE';
    f.onload = () => f.contentWindow.postMessage({ ice: 'pont' }, `chrome-extension://${id}`, [c.port2]);
    document.documentElement.append(f); setTimeout(() => { if (!lie) f.remove(); ko(new Error('ICE ne répond pas')); }, delai);
  });
}
async function relier(id) { for (let k = 0; ; k++) { try { return await lienVers(id, 4000); } catch (e) { if (k >= 20) throw e; await pause(1500); } } }

async function endormir(l) {
  const { settings = {}, iceEndormi } = await l.rpc('stock.get', ['local', ['settings', 'iceEndormi']]); if (iceEndormi) return;
  const avant = Object.fromEntries([...SEUL, 'stockAuto'].map(k => [k, settings[k]]));
  await l.rpc('stock.set', ['local', { iceEndormi: { avant }, settings: { ...settings, ...Object.fromEntries(SEUL.map(k => [k, false])), stockAuto: { ...(settings.stockAuto || {}), actif: false } } }]);
}
// L'ancien a été retiré à la main sans passage : le nouveau retrouve ses réglages
async function reveiller() {
  const { settings = {}, iceEndormi } = await chrome.storage.local.get(['settings', 'iceEndormi']); if (!iceEndormi) return;
  const s = { ...settings }; for (const [k, v] of Object.entries(iceEndormi.avant || {})) if (v === undefined) delete s[k]; else s[k] = v;
  for (const k of [...SEUL, 'stockAuto']) if (!(k in (iceEndormi.avant || {}))) delete s[k];
  await chrome.storage.local.set({ settings: s }); await chrome.storage.local.remove('iceEndormi');
}

// ---------- Comparer : mêmes champs, et mêmes octets pour les photos ----------
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function empreinte(v) {
  if (v instanceof Blob) return `B${v.size}|${v.type}|${hex(await crypto.subtle.digest('SHA-256', await v.arrayBuffer()))}`;
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return 'O' + hex(await crypto.subtle.digest('SHA-256', v));
  if (v instanceof Date) return 'D' + +v;
  if (Array.isArray(v)) return '[' + (await Promise.all(v.map(empreinte))).join(',') + ']';
  if (v && typeof v === 'object') return '{' + (await Promise.all(Object.keys(v).sort().map(async k => JSON.stringify(k) + ':' + await empreinte(v[k])))).join(',') + '}';
  return v === undefined ? 'u' : JSON.stringify(v);
}

// ---------- Le passage ----------
const ETAT = { pret: ['La nouvelle version d\'ICE est installée', 'Tes lots sont encore dans l\'ancienne. ICE les copie dans la nouvelle, puis vérifie tout. Rien ne change sur Vinted.', 'Passer mes lots'], arrete: ['Le passage de tes lots s\'est arrêté en route', 'Rien n\'est perdu : tout est encore dans l\'ancienne version. En attendant, ICE ne publie plus et n\'envoie rien.', 'Reprendre'] };
function carte([titre, texte, bouton], faire, second) {
  document.getElementById('passage')?.remove(); const b = document.createElement('div'); b.id = 'passage'; b.setAttribute('role', 'status');
  b.innerHTML = `<span><b></b><small></small></span>${second ? '<button type="button" class="vf-lien"></button>' : ''}<button type="button" class="btn primary"></button>`;
  b.querySelector('b').textContent = titre; b.querySelector('small').textContent = texte; const go = b.querySelector('.btn'); go.textContent = bouton; go.onclick = () => faire(go);
  if (second) { const s = b.querySelector('.vf-lien'); s.textContent = second[0]; s.onclick = () => { s.disabled = true; second[1](); }; }
  document.querySelector('header').after(b); return b;
}
const sortie = e => { e.preventDefault(); e.returnValue = ''; };

async function passer() {
  if (enCours) return; enCours = true; addEventListener('beforeunload', sortie);
  const v = modal({ titre: 'ICE passe tes lots', fermable: false, corps: '<div class="pa"><p id="paT">Préparation</p><i class="cp-b"><u style="width:0"></u></i><small>Garde cette page ouverte. Tu n\'as rien d\'autre à faire.</small></div>' });
  const dire = (t, n, sur) => { v.$('#paT').textContent = t; if (sur) v.$('u').style.width = Math.round(n / sur * 100) + '%'; };
  let l;
  try {
    l = await relier(nouveau); await endormir(l);
    // La nouvelle version ne doit contenir que des copies : celles d'un premier essai, ou faites toutes seules depuis Vinted
    const la = await l.rpc('db.all', ['items']), avant = new Set((await site.rpc('transfert.cles')).items), aElle = la.filter(i => !avant.has(i.id) && i.origine !== 'vinted');
    if (aElle.length) throw Object.assign(new Error('melange'), { n: aElle.length });
    const arret = await site.rpc('transfert.arreter'); if (arret?.ok === false || arret?.error) throw new Error(arret.error || arret.raison || 'arrêt refusé');
    for (let k = 0; (await site.rpc('transfert.etat')).occupe; k++) { if (k > 150) throw new Error('occupe'); dire('ICE finit ce qu\'il était en train de faire'); await pause(2000); }
    await site.rpc('transfert.arreter'); // l'empreinte est reprise une fois tout fini
    const cles = await site.rpc('transfert.cles');
    await l.rpc('db.clear', ['items']); await l.rpc('db.clear', ['photos']);
    for (const [m, mot] of [['photos', 'photos'], ['items', 'annonces']]) for (let k = 0; k < cles[m].length; k += PAR) {
      dire(`${Math.min(k + PAR, cles[m].length)} ${mot} sur ${cles[m].length}`, k + PAR, cles[m].length);
      const lot = await site.rpc('transfert.lire', [m, cles[m].slice(k, k + PAR)]); await l.rpc('db.putMany', [lot.map(o => [m, o])]);
    }
    let vus = 0; const total = cles.photos.length + cles.items.length;
    for (const m of ['photos', 'items']) {
      const la = new Map((await l.rpc('db.all', [m])).map(o => [o.id, o])); if (la.size !== cles[m].length) throw new Error('verification');
      for (let k = 0; k < cles[m].length; k += PAR) {
        const lot = await site.rpc('transfert.lire', [m, cles[m].slice(k, k + PAR)]); if (lot.length !== Math.min(PAR, cles[m].length - k)) throw new Error('verification');
        for (const o of lot) if (!la.has(o.id) || await empreinte(o) !== await empreinte(la.get(o.id))) throw new Error('verification');
        dire(`Vérification : ${vus += lot.length} sur ${total}`, vus, total);
      }
    }
    dire('Tes réglages et tes messages', 1, 1);
    const { settings = {}, ...reste } = await site.rpc('transfert.local'); for (const k of ['geminiKey', 'apiKey']) if (settings[k] === '••••••••') delete settings[k];
    await l.rpc('stock.set', ['local', reste]); await l.rpc('stock.remove', ['local', 'iceEndormi']);
    await l.rpc('stock.set', ['local', { settings, icePassage: { de: ancien, le: Date.now() } }]);
    localStorage.setItem(FAIT, [ancien, nouveau, Date.now()].join('|'));
    dire('La nouvelle version démarre', 1, 1); await l.rpc('recharger').catch(() => {}); l.fermer(); await pause(1500); l = await relier(nouveau); await l.rpc('ping');
    removeEventListener('beforeunload', sortie); location.reload();
  } catch (e) {
    console.warn('passage', e); removeEventListener('beforeunload', sortie); enCours = false; l?.fermer(); v.fermerSans();
    if (localStorage.getItem(FAIT)) return location.reload(); // tout est copié : seul le redémarrage a tardé
    const dit = e.message === 'melange' ? `La nouvelle version contient déjà ${plur(e.n, 'annonce', 'annonces')} à elle. ICE ne mélange pas : rien n'a été copié. Écris-nous dans #aide-et-bugs sur le Discord d'ICE.` : e.message === 'occupe' ? 'ICE est encore en train de travailler. Réessaie dans quelques minutes.' : e.message === 'verification' ? 'Une annonce ou une photo n\'est pas arrivée entière. Reprends : ICE recommence la copie.' : /quota/i.test(e.message) ? 'Il n\'y a plus assez de place sur cet ordinateur. Libère de l\'espace, puis reprends.' : 'La copie s\'est arrêtée. Reprends quand tu veux.';
    await proposer(); modal({ titre: 'Tes lots ne sont pas encore passés', classe: 'petite', corps: `<p>${esc(dit)}</p><p>Rien n'est perdu : tout est dans l'ancienne version.</p>` });
  }
}
async function annuler() { await site.rpc('transfert.annuler').catch(() => {}); toast('C\'est annulé. ICE reprend comme avant.'); await pause(1500); (await relier(ancien).catch(() => null))?.fermer(); location.reload(); }
async function proposer() {
  let e; try { e = await site.rpc('transfert.etat', [], 15000); } catch { localStorage.removeItem('ice-maj-plus-tard'); return; } // ICE trop ancien : le bandeau de mise à jour d'abord
  if (e.canal === 'zip') carte(ETAT[e.arrete ? 'arrete' : 'pret'], passer, e.arrete && ['Annuler le passage', annuler]);
}

// ---------- Retirer l'ancienne version ----------
async function retirer(b) {
  if (!await demander('Retirer l\'ancienne version ?', 'Tes lots et tes photos sont dans la nouvelle, vérifiés un par un. L\'ancienne est effacée de Chrome, sans retour possible. Une copie de tes annonces, sans les photos, est gardée dans tes Téléchargements.', 'Retirer', 'Garder', true)) return;
  b.disabled = true; let l;
  try {
    l = await relier(ancien); const s = await l.rpc('transfert.sauvegarde'); if (!s?.ok && s?.raison !== 'aucune annonce') throw new Error('sauvegarde');
    const e = await l.rpc('transfert.etat'), reste = (e.arreteLe || 0) + 61000 - Date.now(); if (reste > 0) { b.textContent = 'Un instant'; await pause(reste); }
    await l.rpc('retirer', [{ confirme: true }]); await pause(2000); // il se retire juste après sa réponse : garder le lien ouvert jusque-là
    const encore = await lienVers(ancien, 2500).catch(() => null); if (encore) { encore.fermer(); throw new Error('toujours là'); }
    document.getElementById('passage')?.remove(); toast('L\'ancienne version est retirée.');
  } catch (e) {
    console.warn('retrait', e); b.disabled = false; b.textContent = 'Retirer l\'ancienne';
    toast(/changées/.test(e.message) ? 'L\'ancienne version a changé depuis la copie. Garde-la et écris-nous dans #aide-et-bugs sur le Discord d\'ICE.' : e.message === 'sauvegarde' ? 'La copie dans Téléchargements n\'a pas marché. Rien n\'a été retiré.' : 'Ça n\'a pas marché. Rien n\'a été retiré, réessaie.');
  } finally { l?.fermer(); }
}

export async function initPassage() {
  if (!site.ext) return; const t = tous(), vieux = t.find(x => x[2] === 'zip')?.[0], neuf = t.find(x => x[2] === 'store')?.[0]; if (!neuf) return;
  if (!vieux) return reveiller();
  ancien = vieux; nouveau = neuf;
  if (localStorage.getItem(FAIT)) return void carte(['Tes lots sont dans la nouvelle version', 'L\'ancienne ne fait plus rien. Tu peux la retirer de Chrome.', 'Retirer l\'ancienne'], retirer);
  const l = await relier(neuf);
  try {
    if ((await l.rpc('stock.get', ['local', 'icePassage'])).icePassage) { localStorage.setItem(FAIT, [vieux, neuf, Date.now()].join('|')); return location.reload(); } // déjà fait, mais ce navigateur l'avait oublié
    await endormir(l);
  } finally { l.fermer(); }
  await proposer();
}
