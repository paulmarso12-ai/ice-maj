import { cube } from '../glace.js';
import { fileDe, photosAFaire, sansAttendre } from '../prets.js';
import { rappels } from '../lib/questions.js';
import { petit, prevuTotal } from '../benefice.js';
// ICE v7.0 – « Préparer la publication » (ton avis, compte, brouillon ou en ligne, espacement) et suivi en direct
import { C, S, sauver, majLot, lotActuel, itemsDe, pret, photosDe, etape } from './etat.js';
import { defautDe } from '../ajouts.js';
import { lireAilleurs, casesPublier, publierSur } from '../ailleurs.js';
import { modal, esc, euro, heure, plur, send, toast } from './ui.js';
import { V_MARCHE, auMoins } from '../dressing.js';

const X = () => C.ctx;

export async function ouvrirPublication(ids) {
  const lot = lotActuel(); if (!lot) return;
  const prets = ids?.length ? X().items.filter(i => ids.includes(i.id)) : itemsDe(lot.id).filter(pret);
  if (!prets.length) { toast('Aucune annonce prête dans ce lot. Vérifie d\'abord les annonces qui ont une question.'); return; }
  etapeEnvoi(lot, prets);
}

// Étape 1 : ton avis sur le lot (une seule fois par lot). Un souci peut devenir une règle pour les prochains lots.
function etapeAvis(lot) {
  return new Promise(res => {
    const v = modal({ titre: 'Avant de publier : ton avis', classe: 'petite', onClose: () => res(null),
      corps: `<p>Comment ICE s'est débrouillé sur ce lot ?</p>
        <div class="avis"><button type="button" class="btn big" data-av="ok">Aucun souci</button><button type="button" class="btn big" data-av="ko">J'ai eu des soucis</button></div>
        <div id="avKo" hidden><p class="muted">Qu'est-ce qui n'allait pas ? Écris-le comme tu le dirais : ICE le retient pour tes prochains lots.</p>
          <textarea id="avTxt" rows="3" placeholder="Ex. : les tailles des jeans étaient souvent fausses, mets toujours la taille W/L de l'étiquette"></textarea>
          <label><input type="checkbox" id="avRegle" checked> Retenir comme règle pour mes prochains lots</label>
          <p><button type="button" class="btn primary" id="avOk">Continuer →</button></p></div>
        <p><a href="#" id="avPasser" class="muted">Passer</a></p>` });
    const fin = async avis => { await majLot(lot.id, { avis: { ...avis, at: Date.now() } }); v.fermerSans(); res(true); };
    v.$('[data-av="ok"]').onclick = () => fin({ ok: true });
    v.$('[data-av="ko"]').onclick = () => { v.$('#avKo').hidden = false; v.$('#avTxt').focus(); };
    v.$('#avOk').onclick = async () => { const t = v.$('#avTxt').value.trim(); if (t && v.$('#avRegle').checked) await sauver({ regles: [...new Set([...(S().regles || []), t])] }); fin({ ok: false, txt: t }); if (t) toast('Merci, c\'est retenu pour tes prochains lots · <a href="#" class="lien-regles">Voir tes règles</a>'); };
    v.$('#avPasser').onclick = e => { e.preventDefault(); fin({ ok: null }); };
  });
}

// Avance annonce par annonce : limite du jour, heures choisies, reprise à 8 h (mêmes règles que la file de l'extension)
export function finFile(n, { pas, jour, deja = 0, plage = null, depuis = Date.now() }) {
  let t = depuis, c = deja, auj = 0, fin = depuis, j = new Date(t).toDateString(); const j0 = j;
  const a = (jours, h) => { const d = new Date(t); d.setDate(d.getDate() + jours); d.setHours(h, 0, 0, 0); t = d.getTime(); };
  const ouvre = plage ? plage[0] : 8;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) {
      const d = new Date(t); if (d.toDateString() !== j) { j = d.toDateString(); c = 0; }
      if (c >= jour) a(1, ouvre); else if (plage && d.getHours() < plage[0]) a(0, plage[0]); else if (plage && d.getHours() >= plage[1]) a(1, plage[0]); else break;
    }
    c++; if (j === j0) auj++; fin = t + 72e3; t += pas * 6e4;
  }
  return { fin, auj };
}

// Étape 2 : où et comment ça part
async function etapeEnvoi(lot, tous) {
  const st = S();
  const autres = S().modeTest ? [] : await lireAilleurs(); const [ci, jour, qs] = await Promise.all([send({ type: 'compteInfo' }), send({ type: 'publishedToday' }), send({ type: 'queueStatus' })]);
  const cv = ci?.compteVinted, frais = cv && Date.now() - cv.ts < 45 * 60000, q = qs?.queue || {};
  const enCours = q.running || q.current, pris = fileDe(q), prets = tous.filter(i => !pris.has(i.id));
  if (!prets.length) { toast('Elles sont déjà dans la file.'); return; }
  const reste = itemsDe(lot.id).filter(i => ['trancher', 'analyse'].includes(etape(i))).length;
  const o = { ou: st.publierEn || 'ligne', esp: st.pubEspacement ?? 3, jour: Number(st.pubJour) || Number(st.maxParJour) || 10, h: st.pubHeures || '' };
  const PLAGES = [['', 'À toute heure'], ['9-21', '9 h à 21 h'], ['18-22', '18 h à 22 h']], plage = () => o.h ? o.h.split('-').map(Number) : null;
  const a = (j, h) => { const d = new Date(); d.setDate(d.getDate() + j); d.setHours(h, 0, 0, 0); return d.getTime(); }, PREM = enCours || S().modeTest || !auMoins(V_MARCHE) ? [] : [['', 'Tout de suite'], ...(Date.now() < a(0, 18) - 6e5 ? [['soir', 'Ce soir, 18 h']] : []), ['demain', 'Demain, 9 h'], ['choix', 'Autre']]; o.d = '';
  const local = t => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  const debut = () => o.d === 'soir' ? a(0, 18) : o.d === 'demain' ? a(1, 9) : o.d === 'choix' ? new Date(v.$('#pubD').value).getTime() || 0 : 0, mauvaise = () => o.d === 'choix' && !(debut() > Date.now() && debut() < Date.now() + 8 * 864e5);
  const parJour = [...new Set([5, 10, 15, 20, o.jour])].sort((a, b) => a - b);
  const sel = new Set((prets.length > 1 ? prets.filter(i => !photosAFaire(i)) : prets).map(i => i.id));
  const min = Math.max(1, Number(st.delaiMin) || 3), max = Math.max(min, Number(st.delaiMax) || 8);
  const v = modal({ titre: `Publier`, classe: 'publier', corps: `
    <div class="pub-sec">
      ${cv ? `<div class="compte"><span class="av">${esc((cv.login || '?')[0].toUpperCase())}</span><div><b>@${esc(cv.login || cv.id)}</b><div class="${frais ? 'ok' : 'warn'}">${frais ? '● Connecté' : '○ Vu ' + new Date(cv.ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' : vérifie sur vinted.fr que c\'est bien ce compte'}</div></div></div>` : '<div class="warn">Aucun compte Vinted vu par ICE. Ouvre <a href="https://www.vinted.fr" target="_blank">vinted.fr</a> et connecte-toi avant de publier.</div>'}
</div>
    ${autres.length ? casesPublier(st) : ''}<details class="pub-opt"><summary>Options <span class="muted" id="pubOpt"></span></summary><div class="pub-sec"><div class="lbl">Où</div><div class="chips one" data-o="ou"><button type="button" data-v="ligne">En ligne</button><button type="button" data-v="brouillon">Brouillon</button></div><p class="muted" id="pubOuTxt"></p></div>
    <div class="pub-sec"><div class="lbl">Une annonce toutes les</div><div class="chips one" data-o="esp">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-v="${n}">${n} min</button>`).join('')}<button type="button" data-v="0">Au hasard (${min} à ${max} min)</button></div></div><div class="pub-sec"><div class="lbl">Au plus par jour</div><div class="chips one" data-o="jour">${parJour.map(n => `<button type="button" data-v="${n}">${n}</button>`).join('')}</div></div><div class="pub-sec"><div class="lbl">Entre</div><div class="chips one" data-o="h">${PLAGES.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div></div></details>${PREM.length ? `<div class="pub-sec"><div class="lbl">Première annonce</div><div class="chips one" data-o="d">${PREM.map(([k, t]) => `<button type="button" data-v="${k}">${t}</button>`).join('')}</div> <input type="datetime-local" id="pubD" aria-label="Date et heure de la première annonce" hidden></div>` : ''}<p id="pubEta"></p>
    <div class="pub-sec"><div class="lbl">Annonces <span id="pubNb"></span> <a href="#" id="pubTout" class="muted">tout cocher / décocher</a><span class="bn" id="pubBn"></span></div>
      <div class="pub-liste">${prets.map(i => { const p = photosDe(i).find(x => !x.masquee); return `<label class="pl"><input type="checkbox" data-id="${esc(i.id)}" ${sel.has(i.id) ? 'checked' : ''}>${p ? `<img src="${X().thumbUrl(p)}" alt="">` : '<span class="ph0"></span>'}<span class="t">${esc(i.fields.titre || '')}<small class="muted">${esc([i.fields.taille_fr || i.fields.taille, i.fields.etat].filter(Boolean).join(' · '))}${i.reposts ? ' · republication' : ''}</small>${photosAFaire(i) ? '<small class="q">Il manque sa photo faite par ICE. Coche-la pour ne pas attendre.</small>' : ''}${i.tranche ? '' : rappels(i).map(x => `<small class="q">${esc(x)}</small>`).join('')}${defautDe(i) ? `<small class="def">Défaut : ${esc(defautDe(i))}</small>` : ''}</span><b>${euro(i.fields.prix_conseille)}${petit(i, Number(i.fields.prix_conseille))}</b></label>`; }).join('')}</div></div>
    ${st.modeTest ? `<div class="warn"><b>Mode test activé</b> : ICE remplit la 1re annonce dans un onglet Vinted SANS la publier, pour que tu vérifies. <button type="button" class="btn" id="pubSansTest">Désactiver le mode test</button></div>` : ''}
    ${reste ? `<p class="muted pub-reste">${reste > 1 ? `Les ${reste} autres restent dans le lot : tu les publies quand elles sont prêtes.` : 'L\'autre reste dans le lot : tu la publies quand elle est prête.'}</p>` : ''}
    ${enCours ? `<div class="info">Une publication est déjà en cours (${q.ids?.length || 0} en attente) : ces annonces passeront à la suite.</div>` : ''}`,
    pied: `<button type="button" class="btn" data-x>Annuler</button><button type="button" class="btn primary big" id="pubGo"></button>` });
  const maj = () => {
    v.$$('[data-o]').forEach(c => c.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(o[c.dataset.o]) === b.dataset.v)));
    v.$('#pubOuTxt').textContent = o.ou === 'brouillon' ? 'Tu les mets en ligne toi-même, sur Vinted.' : 'Une par une, à ton rythme.';
    const n = sel.size, tot = prets.filter(i => sel.has(i.id)).reduce((a, i) => a + (Number(i.fields.prix_conseille) || 0), 0);
    v.$('#pubOpt').textContent = `${o.ou === 'brouillon' ? 'en brouillon' : 'en ligne'}, une toutes les ${o.esp || `${min} à ${max}`} min, ${o.jour} par jour au plus${o.h ? `, de ${o.h.replace('-', ' h à ')} h` : ''}`; v.$('#pubNb').textContent = `(${n} · ${euro(tot)})`; v.$('#pubBn').textContent = prevuTotal(prets.filter(i => sel.has(i.id)), i => Number(i.fields.prix_conseille));
    const pas = (o.esp > 0 ? o.esp : (min + max) / 2) + 1.2; // + le temps de remplir le formulaire
    const { fin, auj } = finFile(n, { pas, jour: o.jour, deja: Number(jour?.count) || 0, plage: plage(), depuis: Math.max(Date.now(), debut() || 0) }), H = plage(), quandJ = H ? `entre ${H[0]} h et ${H[1]} h` : 'à partir de 8 h';
    const D = debut(), P = v.$('#pubD'); if (P) { P.hidden = o.d !== 'choix'; P.min = local(Date.now()); P.max = local(Date.now() + 8 * 864e5); }
    v.$('#pubEta').innerHTML = !n ? '' : mauvaise() ? 'Choisis une heure à venir, dans les 8 jours.' : D ? `La première part <b>${new Date(D).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b> à <b>${heure(D)}</b>, la dernière vers <b>${heure(fin)}</b>${new Date(fin).toDateString() === new Date(D).toDateString() ? '' : ` ${new Date(fin).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`}. Chrome doit être ouvert à ce moment-là.` : S().modeTest ? 'Mode test : 1 annonce remplie sans publication.' : auj === n ? `${plur(n, 'annonce')} · fin estimée vers <b>${heure(fin)}</b>. Garde Chrome ouvert.`
      : `${auj ? `<b>${auj}</b> aujourd'hui, puis ${o.jour} par jour` : `Rien de plus aujourd'hui, puis ${o.jour} par jour`} au plus, ${quandJ}. Tout sera en ligne <b>${new Date(fin).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b>.`;
    const go = v.$('#pubGo'); go.disabled = !n || mauvaise(); go.textContent = S().modeTest ? 'Lancer le test (1 annonce) →' : `${o.ou === 'brouillon' ? 'Envoyer' : 'Publier'} ${plur(n, 'annonce')} →`;
  };
  v.$$('[data-o]').forEach(c => c.onclick = e => { const b = e.target.closest('button'); if (!b) return; o[c.dataset.o] = !['ou', 'h', 'd'].includes(c.dataset.o) ? Number(b.dataset.v) : b.dataset.v; maj(); });
  v.$$('.pub-liste input').forEach(c => c.onchange = () => { c.checked ? sel.add(c.dataset.id) : sel.delete(c.dataset.id); maj(); });
  v.$('#pubTout').onclick = e => { e.preventDefault(); const tous = sel.size < prets.length; v.$$('.pub-liste input').forEach(c => { c.checked = tous; tous ? sel.add(c.dataset.id) : sel.delete(c.dataset.id); }); maj(); };
  v.$('#pubSansTest')?.addEventListener('click', async e => { await sauver({ modeTest: false }); e.target.closest('.warn').remove(); toast('Mode test désactivé : les annonces seront vraiment publiées.'); maj(); });
  v.$('[data-x]').onclick = () => v.fermer();
  v.$('#pubGo').onclick = () => X().busy(v.$('#pubGo'), async () => {
    const choisies = prets.filter(i => sel.has(i.id));
    for (const i of choisies) { i.status = 'prete'; i.tranche = true; i.publierEn = o.ou; await X().db.put('items', i); }
    await sauver({ pubEspacement: o.esp, publierEn: o.ou, pubJour: o.jour, pubHeures: o.h });
    const ids = (S().modeTest ? choisies.slice(0, 1) : choisies).map(i => i.id);
    const qn = (await send({ type: 'queueStatus' }))?.queue; const r = enCours || qn?.running || qn?.current ? await send({ type: 'queueAjouter', itemIds: ids, parJour: o.jour, heures: plage() }) : await send({ type: 'queueStart', itemIds: ids, espacement: o.esp, lotId: lot.id, publierEn: o.ou, parJour: o.jour, heures: plage(), debut: debut() });
    if (r?.error) throw new Error(r.error);
    await sansAttendre(ids);
    const aussi = v.$$('[data-aussi]').filter(x => x.checked).map(x => x.dataset.aussi); if (autres.length) await sauver({ ...(autres.includes('lbc') ? { pubLbc: aussi.includes('lbc') } : {}), ...(autres.includes('ebay') ? { pubEbay: aussi.includes('ebay') } : {}) });
    v.fermer(); await X().load(); if (aussi.length) setTimeout(async () => { for (const s of aussi) await publierSur(s, ids); }, 1500);
    toast(S().modeTest ? 'Test lancé : regarde l\'onglet Vinted qui s\'ouvre (rien n\'est publié).' : enCours ? `${plur(ids.length, 'annonce ajoutée', 'annonces ajoutées')} à la file.` : debut() ? `C'est noté : la première annonce part à ${heure(debut())}. Chrome doit être ouvert.` : `C'est parti : ${plur(ids.length, 'annonce')} ${o.ou === 'brouillon' ? 'en brouillon' : 'en ligne'}, une toutes les ${o.esp || `${min} à ${max}`} min.`);
  });
  v.$('#pubD')?.addEventListener('input', maj);
  maj();
}

// Bandeau de suivi en direct (page du lot)
let dernier = null, monCompteVinted = null;
export async function majBanniere(q) {
  const b = document.querySelector('#pubBanner'); if (!b) return;
  if (!q) q = (await send({ type: 'queueStatus' }))?.queue; if (!q) return;
  dernier = q;
  if (!monCompteVinted && (q.miseDeCote || []).some(x => x.verifier)) { const ci = await send({ type: 'compteInfo' }).catch(() => null); monCompteVinted = ci?.compteVinted?.id || null; }
  const lot = lotActuel(), now = Date.now();
  if (!q.running && q.current) {
    // file arrêtée : seule l'annonce déjà ouverte peut encore finir dans son onglet
    b.hidden = false; b.className = 'pb arrete';
    b.innerHTML = `<div class="pb-l"><b>⏹ File arrêtée</b> · plus aucune autre annonce ne partira. « ${esc(q.current.titre || 'annonce')} » était déjà ouverte : elle finit dans son onglet Vinted (ferme cet onglet pour l'annuler).</div>`;
    return;
  }
  const actif = q.running || q.current;
  if (actif) {
    const done = q.done || 0, total = Math.max(q.total || 0, done + (q.ids?.length || 0) + (q.current ? 1 : 0));
    const l2 = q.current ? `en cours : « ${esc(q.current.titre || 'annonce')} »` : q.debut > now ? `la première part ${new Date(q.debut).toDateString() === new Date().toDateString() ? 'à' : 'le ' + new Date(q.debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + ' à'} ${heure(q.debut)}` : q.pauseJusqua > now ? `⏸ limite du jour atteinte : reprise ${new Date(q.pauseJusqua).toDateString() === new Date().toDateString() ? 'aujourd\'hui' : 'demain'} vers ${heure(q.pauseJusqua)}` : q.nextAt > now ? `prochaine vers ${heure(q.nextAt)}` : 'démarrage…';
    b.hidden = false; b.className = 'pb actif';
    const cote = q.miseDeCote?.length ? ` · <span class="warn">${plur(q.miseDeCote.length, 'mise de côté', 'mises de côté')}</span>` : '';
    b.innerHTML = `${cube(total ? done / total : 0)}<div class="pb-l"><b>Publication en cours</b> · ${done}/${total} · ${l2}${cote}${S().modeTest ? ' · <span class="warn">mode test</span>' : ''}</div><button type="button" class="btn" id="pbStop">⏹ Arrêter</button>`;
    b.querySelector('#pbStop').onclick = async () => { await send({ type: 'queueStop' }); X().load(); };
    return;
  }
  if (q.testOk && now - q.testOk.at < 12 * 3600e3 && sessionStorage.getItem('pubTestVu') !== String(q.testOk.at)) {
    b.hidden = false; b.className = 'pb fini';
    b.innerHTML = `<div class="pb-l"><b>Test réussi ✓</b> · « ${esc(q.testOk.titre || 'annonce')} » a été remplie sur Vinted sans être publiée. Tout marche.</div>`
      + `${q.testOk.tabId ? '<button type="button" class="btn" id="pbVoir">Voir l\'annonce remplie</button>' : ''}<button type="button" class="btn primary" id="pbVrai">Publier pour de vrai</button><button type="button" class="btn ghost" id="pbX">✕</button>`;
    b.querySelector('#pbVoir')?.addEventListener('click', () => chrome.tabs.update(q.testOk.tabId, { active: true }).catch(() => toast('L\'onglet du test est fermé.')));
    b.querySelector('#pbVrai').onclick = async () => { await sauver({ modeTest: false }); sessionStorage.setItem('pubTestVu', String(q.testOk.at)); if (q.testOk.tabId) chrome.tabs.remove(q.testOk.tabId).catch(() => {}); b.hidden = true; toast('Mode test désactivé : les annonces seront vraiment publiées.'); ouvrirPublication(); };
    b.querySelector('#pbX').onclick = () => { sessionStorage.setItem('pubTestVu', String(q.testOk.at)); b.hidden = true; };
    return;
  }
  if (/⛔/.test(q.message || '')) {
    b.hidden = false; b.className = 'pb err';
    // v7.3.2 : « Reprendre » refait aussi les annonces que Vinted a refusées (ex. le prix non transmis de la v7.3.1), pas celles où il reste un champ à choisir
    const refaire = (q.miseDeCote || []).map(x => X().itemParId?.(x.itemId)).filter(i => i && i.status === 'prete' && !(i.aFinir?.champs || []).length).map(i => i.id);
    const ids = [...new Set([...refaire, ...(q.ids || [])])];
    b.innerHTML = `<div class="pb-l">${esc(q.message)}${miseDeCoteHtml(q, true)}</div>${ids.length ? `<button type="button" class="btn" id="pbReprendre">Reprendre (${ids.length})</button>` : ''}<button type="button" class="btn ghost" id="pbX">✕</button>`;
    brancherMiseDeCote(b);
    b.querySelector('#pbReprendre')?.addEventListener('click', async () => { const r = await send({ type: 'queueStart', itemIds: ids, espacement: q.espacement, lotId: q.lotId, publierEn: S().publierEn }); if (r?.error) toast(r.error); X().load(); });
    b.querySelector('#pbX').onclick = async () => { await send({ type: 'queueStop' }); b.hidden = true; };
    return;
  }
  const vu = sessionStorage.getItem('pubVu');
  const surLot = !document.querySelector('#vLot')?.hidden; // v7.3 : sur l'accueil, on montre la fin de n'importe quel lot
  if (q.finiAt && q.total && now - q.finiAt < 12 * 3600e3 && (!q.lotId || !surLot || q.lotId === lot?.id) && vu !== String(q.finiAt)) {
    const ci = await send({ type: 'compteInfo' }); const id = ci?.compteVinted?.id;
    b.hidden = false; b.className = 'pb fini';
    b.innerHTML = `<div class="pb-l"><b>✓ Lot terminé</b> · ${plur(q.done ?? q.total, 'annonce')} ${S().publierEn === 'brouillon' ? 'envoyée' + ((q.done ?? q.total) > 1 ? 's' : '') + ' en brouillon' : 'publiée' + ((q.done ?? q.total) > 1 ? 's' : '')} ${id ? `· <a href="https://www.vinted.fr/member/${esc(id)}" target="_blank">Les voir sur Vinted ›</a>` : ''}${miseDeCoteHtml(q)}</div><button type="button" class="btn ghost" id="pbX">✕</button>`;
    brancherMiseDeCote(b);
    b.querySelector('#pbX').onclick = () => { sessionStorage.setItem('pubVu', String(q.finiAt)); b.hidden = true; };
    return;
  }
  b.hidden = true;
}

// v7.3 : annonces mises de côté pendant la file (un champ à choisir, Vinted a refusé…) : la file a continué sans elles
function miseDeCoteHtml(q, arrete = false) {
  // v7.4.1 : une annonce « à vérifier » (ICE a cliqué « Ajouter » sans confirmation de Vinted) reste affichée tant que tu n'as pas dit si elle est en ligne
  const l = (q.miseDeCote || []).filter(x => { const i = X().itemParId?.(x.itemId); return i && (i.status !== 'publiee' || i.aVerifier); });
  if (!l.length) return '';
  const dressing = monCompteVinted ? `https://www.vinted.fr/member/${encodeURIComponent(monCompteVinted)}` : 'https://www.vinted.fr/';
  return `<div class="pb-cote"><b>${plur(l.length, 'annonce mise de côté', 'annonces mises de côté')}</b>${arrete ? '' : ` (la suite a continué sans ${l.length > 1 ? 'elles' : 'elle'})`} :`
    + l.map(x => X().itemParId?.(x.itemId)?.aVerifier
      ? `<div>« ${esc(x.titre || 'annonce')} » · Vinted n'a pas confirmé : elle est sans doute en ligne, ICE ne la refera pas toute seule. <a href="${esc(dressing)}" target="_blank" rel="noopener">Voir mon dressing ›</a> <span class="pb-actions"><button type="button" class="btn" data-enligne="${esc(x.itemId)}">✓ Elle est en ligne</button><button type="button" class="btn" data-remettre="${esc(x.itemId)}">Elle n'y est pas : la remettre</button></span></div>`
      : `<div>« ${esc(x.titre || 'annonce')} » · ${esc(x.raison || '')} <button type="button" class="btn" data-finir="${esc(x.itemId)}">Finir sur Vinted</button></div>`).join('') + '</div>';
}
function brancherMiseDeCote(b) {
  b.querySelectorAll('[data-finir]').forEach(x => x.addEventListener('click', async () => { const r = await send({ type: 'publish', itemId: x.dataset.finir }); if (r?.error) toast(r.error); }));
  b.querySelectorAll('[data-enligne]').forEach(x => x.addEventListener('click', () => reglerAVerifier(x.dataset.enligne, true)));
  b.querySelectorAll('[data-remettre]').forEach(x => x.addEventListener('click', () => reglerAVerifier(x.dataset.remettre, false)));
}
// v7.4.1 : tu dis si une annonce « à vérifier » est en ligne (elle reste publiée) ou pas (elle redevient prête, et repartira quand tu la publieras)
export async function reglerAVerifier(id, enLigne) {
  const it = X().itemParId?.(id); if (!it) return;
  if (enLigne) { delete it.aVerifier; it.publieMain = true; }
  else { it.status = 'prete'; it.publishedAt = null; it.prixAffiche = null; delete it.aVerifier; it.doublonOk = true; it.statutMain = Date.now(); }
  await X().db.put('items', it);
  await send({ type: 'miseDeCoteRetirer', itemId: id }).catch(() => {});
  toast(enLigne ? 'C\'est noté : elle est en ligne.' : 'Elle est de nouveau prête : elle partira à ta prochaine publication.');
  await X().load();
}
// v7.4.1 : publiée sur Vinted sans qu'ICE l'ait vu (à la main, ou avant cette version) : elle quitte les groupes de photos et ne repartira pas
export async function noterDejaEnLigne(id) {
  const it = X().itemParId?.(id); if (!it || (it.status !== 'prete' && it.status !== 'brouillon')) return;
  it.status = 'publiee'; it.publishedAt = Date.now(); it.publieMain = true; delete it.aFinir; delete it.aVerifier;
  await X().db.put('items', it);
  await send({ type: 'miseDeCoteRetirer', itemId: id }).catch(() => {});
  toast('C\'est noté : elle est en ligne, elle quitte les groupes de photos.');
  await X().load();
}
