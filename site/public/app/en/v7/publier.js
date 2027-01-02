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
  if (!prets.length) { toast('No listing is ready in this batch. First check the listings that have a question.'); return; }
  etapeEnvoi(lot, prets);
}

// Étape 1 : ton avis sur le lot (une seule fois par lot). Un souci peut devenir une règle pour les prochains lots.
function etapeAvis(lot) {
  return new Promise(res => {
    const v = modal({ titre: 'Before publishing: your opinion', classe: 'petite', onClose: () => res(null),
      corps: `<p>How did ICE do on this batch?</p>
        <div class="avis"><button type="button" class="btn big" data-av="ok">No problem</button><button type="button" class="btn big" data-av="ko">I had problems</button></div>
        <div id="avKo" hidden><p class="muted">What was wrong? Write it as you would say it: ICE remembers it for your next batches.</p>
          <textarea id="avTxt" rows="3" placeholder="E.g. the jeans sizes were often wrong, always use the W/L size on the label"></textarea>
          <label><input type="checkbox" id="avRegle" checked> Keep as a rule for my next batches</label>
          <p><button type="button" class="btn primary" id="avOk">Continue →</button></p></div>
        <p><a href="#" id="avPasser" class="muted">Skip</a></p>` });
    const fin = async avis => { await majLot(lot.id, { avis: { ...avis, at: Date.now() } }); v.fermerSans(); res(true); };
    v.$('[data-av="ok"]').onclick = () => fin({ ok: true });
    v.$('[data-av="ko"]').onclick = () => { v.$('#avKo').hidden = false; v.$('#avTxt').focus(); };
    v.$('#avOk').onclick = async () => { const t = v.$('#avTxt').value.trim(); if (t && v.$('#avRegle').checked) await sauver({ regles: [...new Set([...(S().regles || []), t])] }); fin({ ok: false, txt: t }); if (t) toast('Thanks, it\'s kept for your next batches · <a href="#" class="lien-regles">See your rules</a>'); };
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
  if (!prets.length) { toast('They are already in the queue.'); return; }
  const reste = itemsDe(lot.id).filter(i => ['trancher', 'analyse'].includes(etape(i))).length;
  const o = { ou: st.publierEn || 'ligne', esp: st.pubEspacement ?? 3, jour: Number(st.pubJour) || Number(st.maxParJour) || 10, h: st.pubHeures || '' };
  const PLAGES = [['', 'At any time'], ['9-21', '9 h à 21 h'], ['18-22', '18 h à 22 h']], plage = () => o.h ? o.h.split('-').map(Number) : null;
  const a = (j, h) => { const d = new Date(); d.setDate(d.getDate() + j); d.setHours(h, 0, 0, 0); return d.getTime(); }, PREM = enCours || S().modeTest || !auMoins(V_MARCHE) ? [] : [['', 'Right away'], ...(Date.now() < a(0, 18) - 6e5 ? [['soir', 'Tonight, 6 pm']] : []), ['tomorrow', 'Tomorrow, 9 am'], ['choix', 'Other']]; o.d = '';
  const local = t => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  const debut = () => o.d === 'soir' ? a(0, 18) : o.d === 'demain' ? a(1, 9) : o.d === 'choix' ? new Date(v.$('#pubD').value).getTime() || 0 : 0, mauvaise = () => o.d === 'choix' && !(debut() > Date.now() && debut() < Date.now() + 8 * 864e5);
  const parJour = [...new Set([5, 10, 15, 20, o.jour])].sort((a, b) => a - b);
  const sel = new Set((prets.length > 1 ? prets.filter(i => !photosAFaire(i)) : prets).map(i => i.id));
  const min = Math.max(1, Number(st.delaiMin) || 3), max = Math.max(min, Number(st.delaiMax) || 8);
  const v = modal({ titre: `Publish`, classe: 'publier', corps: `
    <div class="pub-sec">
      ${cv ? `<div class="compte"><span class="av">${esc((cv.login || '?')[0].toUpperCase())}</span><div><b>@${esc(cv.login || cv.id)}</b><div class="${frais ? 'ok' : 'warn'}">${frais ? '● Logged in' : '○ Vu ' + new Date(cv.ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' : check on vinted.fr that it is the right account'}</div></div></div>` : '<div class="warn">No Vinted account seen by ICE. Open <a href="https://www.vinted.fr" target="_blank">vinted.fr</a> and log in before publishing.</div>'}
</div>
    ${autres.length ? casesPublier(st) : ''}<details class="pub-opt"><summary>Options <span class="muted" id="pubOpt"></span></summary><div class="pub-sec"><div class="lbl">Where</div><div class="chips one" data-o="ou"><button type="button" data-v="ligne">Online</button><button type="button" data-v="brouillon">Draft</button></div><p class="muted" id="pubOuTxt"></p></div>
    <div class="pub-sec"><div class="lbl">One listing every</div><div class="chips one" data-o="esp">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-v="${n}">${n} min</button>`).join('')}<button type="button" data-v="0">Random (${min} to ${max} min)</button></div></div><div class="pub-sec"><div class="lbl">At most per day</div><div class="chips one" data-o="jour">${parJour.map(n => `<button type="button" data-v="${n}">${n}</button>`).join('')}</div></div><div class="pub-sec"><div class="lbl">Between</div><div class="chips one" data-o="h">${PLAGES.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div></div></details>${PREM.length ? `<div class="pub-sec"><div class="lbl">First listing</div><div class="chips one" data-o="d">${PREM.map(([k, t]) => `<button type="button" data-v="${k}">${t}</button>`).join('')}</div> <input type="datetime-local" id="pubD" aria-label="Date and time of the first listing" hidden></div>` : ''}<p id="pubEta"></p>
    <div class="pub-sec"><div class="lbl">Listings <span id="pubNb"></span> <a href="#" id="pubTout" class="muted">tick / untick all</a><span class="bn" id="pubBn"></span></div>
      <div class="pub-liste">${prets.map(i => { const p = photosDe(i).find(x => !x.masquee); return `<label class="pl"><input type="checkbox" data-id="${esc(i.id)}" ${sel.has(i.id) ? 'checked' : ''}>${p ? `<img src="${X().thumbUrl(p)}" alt="">` : '<span class="ph0"></span>'}<span class="t">${esc(i.fields.titre || '')}<small class="muted">${esc([i.fields.taille_fr || i.fields.taille, i.fields.etat].filter(Boolean).join(' · '))}${i.reposts ? ' · relisting' : ''}</small>${photosAFaire(i) ? '<small class="q">Its photo made by ICE is missing. Tick it if you don\'t want to wait.</small>' : ''}${i.tranche ? '' : rappels(i).map(x => `<small class="q">${esc(x)}</small>`).join('')}${defautDe(i) ? `<small class="def">Flaw: ${esc(defautDe(i))}</small>` : ''}</span><b>${euro(i.fields.prix_conseille)}${petit(i, Number(i.fields.prix_conseille))}</b></label>`; }).join('')}</div></div>
    ${st.modeTest ? `<div class="warn"><b>Test mode on</b> : ICE fills in the 1st listing in a Vinted tab WITHOUT publishing it, so you can check. <button type="button" class="btn" id="pubSansTest">Turn off test mode</button></div>` : ''}
    ${reste ? `<p class="muted pub-reste">${reste > 1 ? `The other ${reste} stay in the batch: you publish them when they are ready.` : 'The other one stays in the batch: you publish it when it is ready.'}</p>` : ''}
    ${enCours ? `<div class="info">A publication is already in progress (${q.ids?.length || 0} waiting): these listings will come next.</div>` : ''}`,
    pied: `<button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn primary big" id="pubGo"></button>` });
  const maj = () => {
    v.$$('[data-o]').forEach(c => c.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(o[c.dataset.o]) === b.dataset.v)));
    v.$('#pubOuTxt').textContent = o.ou === 'brouillon' ? 'You put them online yourself, on Vinted.' : 'One by one, at your own pace.';
    const n = sel.size, tot = prets.filter(i => sel.has(i.id)).reduce((a, i) => a + (Number(i.fields.prix_conseille) || 0), 0);
    v.$('#pubOpt').textContent = `${o.ou === 'brouillon' ? 'as a draft' : 'online'}, one every ${o.esp || `${min} à ${max}`} min, ${o.jour} per day at most${o.h ? `, from ${o.h.replace('-', ' h to ')} h` : ''}`; v.$('#pubNb').textContent = `(${n} · ${euro(tot)})`; v.$('#pubBn').textContent = prevuTotal(prets.filter(i => sel.has(i.id)), i => Number(i.fields.prix_conseille));
    const pas = (o.esp > 0 ? o.esp : (min + max) / 2) + 1.2; // + le temps de remplir le formulaire
    const { fin, auj } = finFile(n, { pas, jour: o.jour, deja: Number(jour?.count) || 0, plage: plage(), depuis: Math.max(Date.now(), debut() || 0) }), H = plage(), quandJ = H ? `between ${H[0]} h and ${H[1]} h` : 'from 8 h';
    const D = debut(), P = v.$('#pubD'); if (P) { P.hidden = o.d !== 'choix'; P.min = local(Date.now()); P.max = local(Date.now() + 8 * 864e5); }
    v.$('#pubEta').innerHTML = !n ? '' : mauvaise() ? 'Pick a future time, within 8 days.' : D ? `The first goes out <b>${new Date(D).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</b> to <b>${heure(D)}</b>, the last around <b>${heure(fin)}</b>${new Date(fin).toDateString() === new Date(D).toDateString() ? '' : ` ${new Date(fin).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`}. Chrome must be open at that time.` : S().modeTest ? 'Test mode: 1 listing filled in without publishing.' : auj === n ? `${plur(n, "listing")} · estimated end around <b>${heure(fin)}</b>. Keep Chrome open.`
      : `${auj ? `<b>${auj}</b> today, then ${o.jour} per day` : `Nothing more today, then ${o.jour} per day`} at most, ${quandJ}. Everything will be online <b>${new Date(fin).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</b>.`;
    const go = v.$('#pubGo'); go.disabled = !n || mauvaise(); go.textContent = S().modeTest ? 'Run the test (1 listing) →' : `${o.ou === 'brouillon' ? 'Send' : 'Publish'} ${plur(n, "listing")} →`;
  };
  v.$$('[data-o]').forEach(c => c.onclick = e => { const b = e.target.closest('button'); if (!b) return; o[c.dataset.o] = !['ou', 'h', 'd'].includes(c.dataset.o) ? Number(b.dataset.v) : b.dataset.v; maj(); });
  v.$$('.pub-liste input').forEach(c => c.onchange = () => { c.checked ? sel.add(c.dataset.id) : sel.delete(c.dataset.id); maj(); });
  v.$('#pubTout').onclick = e => { e.preventDefault(); const tous = sel.size < prets.length; v.$$('.pub-liste input').forEach(c => { c.checked = tous; tous ? sel.add(c.dataset.id) : sel.delete(c.dataset.id); }); maj(); };
  v.$('#pubSansTest')?.addEventListener('click', async e => { await sauver({ modeTest: false }); e.target.closest('.warn').remove(); toast('Test mode off: the listings will really be published.'); maj(); });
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
    toast(S().modeTest ? 'Test started: watch the Vinted tab that opens (nothing is published).' : enCours ? `${plur(ids.length, "listing added", "listings added")} in a row.` : debut() ? `Done: the first listing goes out at ${heure(debut())}. Chrome must be open.` : `Off we go: ${plur(ids.length, "listing")} ${o.ou === 'brouillon' ? 'as a draft' : 'online'}, one every ${o.esp || `${min} à ${max}`} min.`);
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
    b.innerHTML = `<div class="pb-l"><b>⏹ Queue stopped</b> · no other listing will go out. “${esc(q.current.titre || 'annonce')}” was already open: it finishes in its Vinted tab (close that tab to cancel it).</div>`;
    return;
  }
  const actif = q.running || q.current;
  if (actif) {
    const done = q.done || 0, total = Math.max(q.total || 0, done + (q.ids?.length || 0) + (q.current ? 1 : 0));
    const l2 = q.current ? `in progress: “${esc(q.current.titre || 'annonce')}”` : q.debut > now ? `the first goes out ${new Date(q.debut).toDateString() === new Date().toDateString() ? 'to' : 'le ' + new Date(q.debut).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) + ' to'} ${heure(q.debut)}` : q.pauseJusqua > now ? `⏸ daily limit reached: resuming ${new Date(q.pauseJusqua).toDateString() === new Date().toDateString() ? 'today' : 'tomorrow'} around ${heure(q.pauseJusqua)}` : q.nextAt > now ? `next around ${heure(q.nextAt)}` : 'starting…';
    b.hidden = false; b.className = 'pb actif';
    const cote = q.miseDeCote?.length ? ` · <span class="warn">${plur(q.miseDeCote.length, "set aside", "set aside")}</span>` : '';
    b.innerHTML = `${cube(total ? done / total : 0)}<div class="pb-l"><b>Publishing in progress</b> · ${done}/${total} · ${l2}${cote}${S().modeTest ? ' · <span class="warn">test mode</span>' : ''}</div><button type="button" class="btn" id="pbStop">⏹ Stop</button>`;
    b.querySelector('#pbStop').onclick = async () => { await send({ type: 'queueStop' }); X().load(); };
    return;
  }
  if (q.testOk && now - q.testOk.at < 12 * 3600e3 && sessionStorage.getItem('pubTestVu') !== String(q.testOk.at)) {
    b.hidden = false; b.className = 'pb fini';
    b.innerHTML = `<div class="pb-l"><b>Test successful ✓</b> · “${esc(q.testOk.titre || 'annonce')}” was filled in on Vinted without being published. Everything works.</div>`
      + `${q.testOk.tabId ? '<button type="button" class="btn" id="pbVoir">See the filled-in listing</button>' : ''}<button type="button" class="btn primary" id="pbVrai">Publish for real</button><button type="button" class="btn ghost" id="pbX">✕</button>`;
    b.querySelector('#pbVoir')?.addEventListener('click', () => chrome.tabs.update(q.testOk.tabId, { active: true }).catch(() => toast('The test tab is closed.')));
    b.querySelector('#pbVrai').onclick = async () => { await sauver({ modeTest: false }); sessionStorage.setItem('pubTestVu', String(q.testOk.at)); if (q.testOk.tabId) chrome.tabs.remove(q.testOk.tabId).catch(() => {}); b.hidden = true; toast('Test mode off: the listings will really be published.'); ouvrirPublication(); };
    b.querySelector('#pbX').onclick = () => { sessionStorage.setItem('pubTestVu', String(q.testOk.at)); b.hidden = true; };
    return;
  }
  if (/⛔/.test(q.message || '')) {
    b.hidden = false; b.className = 'pb err';
    // v7.3.2 : « Reprendre » refait aussi les annonces que Vinted a refusées (ex. le prix non transmis de la v7.3.1), pas celles où il reste un champ à choisir
    const refaire = (q.miseDeCote || []).map(x => X().itemParId?.(x.itemId)).filter(i => i && i.status === 'prete' && !(i.aFinir?.champs || []).length).map(i => i.id);
    const ids = [...new Set([...refaire, ...(q.ids || [])])];
    b.innerHTML = `<div class="pb-l">${esc(q.message)}${miseDeCoteHtml(q, true)}</div>${ids.length ? `<button type="button" class="btn" id="pbReprendre">Resume (${ids.length})</button>` : ''}<button type="button" class="btn ghost" id="pbX">✕</button>`;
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
    b.innerHTML = `<div class="pb-l"><b>✓ Batch finished</b> · ${plur(q.done ?? q.total, "listing")} ${S().publierEn === 'brouillon' ? 'sent' + ((q.done ?? q.total) > 1 ? 's' : '') + ' as a draft' : 'published' + ((q.done ?? q.total) > 1 ? 's' : '')} ${id ? `· <a href="https://www.vinted.fr/member/${esc(id)}" target="_blank">See them on Vinted ›</a>` : ''}${miseDeCoteHtml(q)}</div><button type="button" class="btn ghost" id="pbX">✕</button>`;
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
  return `<div class="pb-cote"><b>${plur(l.length, "listing set aside", "listings set aside")}</b>${arrete ? '' : ` (the rest carried on without ${l.length > 1 ? 'elles' : 'elle'})`} :`
    + l.map(x => X().itemParId?.(x.itemId)?.aVerifier
      ? `<div>“${esc(x.titre || 'annonce')}” · Vinted didn't confirm: it is probably online, ICE won't do it again on its own. <a href="${esc(dressing)}" target="_blank" rel="noopener">See my wardrobe ›</a> <span class="pb-actions"><button type="button" class="btn" data-enligne="${esc(x.itemId)}">✓ It is online</button><button type="button" class="btn" data-remettre="${esc(x.itemId)}">It isn't there: put it back</button></span></div>`
      : `<div>« ${esc(x.titre || 'annonce')} » · ${esc(x.raison || '')} <button type="button" class="btn" data-finir="${esc(x.itemId)}">Finish on Vinted</button></div>`).join('') + '</div>';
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
  toast(enLigne ? 'Noted: it is online.' : 'It is ready again: it will go out with your next publication.');
  await X().load();
}
// v7.4.1 : publiée sur Vinted sans qu'ICE l'ait vu (à la main, ou avant cette version) : elle quitte les groupes de photos et ne repartira pas
export async function noterDejaEnLigne(id) {
  const it = X().itemParId?.(id); if (!it || (it.status !== 'prete' && it.status !== 'brouillon')) return;
  it.status = 'publiee'; it.publishedAt = Date.now(); it.publieMain = true; delete it.aFinir; delete it.aVerifier;
  await X().db.put('items', it);
  await send({ type: 'miseDeCoteRetirer', itemId: id }).catch(() => {});
  toast('Noted: it is online, it leaves the photo groups.');
  await X().load();
}
