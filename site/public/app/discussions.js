// Messages › Discussions : toutes les conversations Vinted, réponse et offres (accepter, contre-offre, refuser) sans quitter ICE.
// Tout est lu et fait par l'extension 8.4 ou plus récente, seulement sur un clic. Avant la 8.4, la page n'existe pas.
import { C } from './v7/etat.js';
import { esc, euro, plur, toast, send, demander, ilya } from './v7/ui.js';
import { auMoins, image, lien } from './dressing.js';
import { autres, etiquette, moiRetenu, sendA, rafraichir } from './comptes.js';
import { cout, frais } from './benefice.js';
const $ = s => document.querySelector(s), site = window.iceSite, FRAIS = 6e4;
export const discussionsPretes = () => !!site.ext && auMoins('8.4');
const e = { l: [], suite: null, ts: 0, lit: false, erreur: '' }; let filtre = 'toutes', ouverte = '', detail = null, contre = false, jointe = null, charge = false, minuteur = 0;
const brouillons = new Map(), parties = new Map(); // réponses tapées ; réponses envoyées pas encore visibles sur Vinted
const heure = t => { const d = new Date(t), a = new Date(); return !t ? '' : d.toDateString() === a.toDateString() ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }); };
const nombre = v => { const n = Number(String(v ?? '').trim().replace(/\s|€/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
const attend = c => !c.vendu && (c.nonLu || c.offre?.aMoi), cle = c => (c.mid ? c.mid + '|' : '') + c.id, toutes = () => [...(moiRetenu() ? e.l : []), ...autres('convs').flatMap(x => (x.r.convs || []).map(c => ({ ...c, mid: x.mid })))].sort((a, b) => b.ts - a.ts), trouver = k => toutes().find(c => cle(c) === k), visibles = () => toutes().filter(c => filtre === 'toutes' || (filtre === 'offres' ? !!c.offre : attend(c)));
const a_ = k => { const i = k.indexOf('|'); return i < 0 ? ['', k] : [k.slice(0, i), k.slice(i + 1)]; }, dire = (k, m) => sendA(a_(k)[0], m); // une discussion = son compte et son numéro

// ---------- Un lot : chaque article et son prix ----------
// Prix donné par Vinted s'il y est, sinon celui de l'annonce connue d'ICE. Inconnu : rien n'est affiché.
const articles = x => (x?.articles || []).map(a => { const i = a.prix ? null : C.ctx.items.find(y => a.vintedId && String(y.vintedId || '') === a.vintedId); return { ...a, prix: a.prix || Number(i?.prixAffiche || i?.fields?.prix_conseille) || null }; });
const nomLot = c => c.articles?.length > 1 ? `Lot de ${c.articles.length} : ${articles(c).map(a => a.titre + (a.prix ? ` (${euro(a.prix)})` : '')).join(', ')}` : c.titre || '';
const blocLot = d => { const l = articles(d); if (l.length < 2) return ''; const tous = l.every(a => a.prix), s = l.reduce((t, a) => t + (a.prix || 0), 0); return `<div class="di-lot">${l.map(a => `<a ${/^\d+$/.test(a.vintedId) ? `href="https://www.vinted.fr/items/${a.vintedId}" target="_blank" rel="noopener"` : ''}>${image(a.photo)}<span>${esc(a.titre)}<b>${a.prix ? euro(a.prix) : ''}</b></span></a>`).join('')}${tous ? `<small>Séparément : ${euro(Math.round(s * 100) / 100)}</small>` : ''}</div>`; };

// ---------- La liste ----------
async function lire(suite) {
  if (e.lit) return; e.lit = true; e.erreur = ''; dessinerListe(); const r = await send({ type: 'convListe', ...(suite ? { suite } : {}) }); e.lit = false;
  if (r?.ok) { const n = r.convs || []; if (suite) { const la = new Set(e.l.map(c => c.id)); e.l.push(...n.filter(c => !la.has(c.id))); } else e.l = n; e.suite = r.suite || null; e.ts = Date.now(); }
  else e.erreur = r?.error || 'Vinted ne répond pas';
  dessinerListe();
}
// Pour l'accueil : ce qui attend une réponse, compte par compte. Les messages de ce compte-ci sont déjà dans « Pour toi ».
export const quiAttend = () => { const m = new Map(); for (const c of toutes()) { if (c.vendu) continue; const x = m.get(c.mid || '') || m.set(c.mid || '', { mid: c.mid || '', offres: 0, messages: 0 }).get(c.mid || ''); if (c.offre?.aMoi) x.offres++; else if (c.nonLu) x.messages++; } return [...m.values()].filter(x => x.offres || x.messages); };
export async function lireAttente() { if (discussionsPretes() && !e.lit && Date.now() - e.ts > 5 * FRAIS) { const avant = e.ts; await lire(); return e.ts !== avant; } return false; }
export const montrerFiltre = f => { filtre = f; dessinerListe(); };
const ligne = c => `<button type="button" class="di-l${cle(c) === ouverte ? ' on' : ''}${attend(c) ? ' neuf' : ''}" data-conv="${esc(cle(c))}">${image(c.photo)}<span><b>${esc(c.user || 'Un acheteur')}</b><small>${etiquette() ? esc(etiquette(c.mid)) + ' · ' : ''}${esc(nomLot(c))}</small><em>${c.vendu ? 'Article vendu · ' : ''}${c.offre ? `Offre : ${euro(c.offre.montant)}` : esc(c.dernier || '')}</em></span><i>${heure(c.ts)}</i></button>`;
function dessinerListe() {
  if ($('#tab-discussions').hidden) return; const z = $('#diListe'), l = visibles(), b = $('#diLire'); b.disabled = e.lit; b.textContent = e.lit ? 'Lecture…' : 'Actualiser';
  document.querySelectorAll('#diFiltre button').forEach(x => { const n = x.dataset.f === 'repondre' ? toutes().filter(attend).length : 0; x.classList.toggle('on', x.dataset.f === filtre); x.setAttribute('aria-pressed', String(x.dataset.f === filtre)); x.textContent = { toutes: 'Toutes', repondre: 'À répondre', offres: 'Offres' }[x.dataset.f] + (n ? ` ${n}` : ''); });
  const haut = z.scrollTop;
  z.innerHTML = (e.erreur ? `<p class="dr-err" role="alert">${/pas connecté/.test(e.erreur) ? 'Connecte-toi à Vinted dans ce navigateur, puis clique « Actualiser ».' : e.ts ? `Vinted n'a pas répondu. Tu vois la liste lue ${ilya(e.ts)}.` : 'Vinted ne répond pas. Réessaie dans un instant.'}</p>` : '')
    + (l.map(ligne).join('') || (e.lit && !e.ts ? '<p class="ac-vide">ICE lit tes messages…</p>' : e.ts ? `<p class="ac-vide">${filtre === 'repondre' ? 'Tu as répondu à tout le monde.' : filtre === 'offres' ? 'Pas d\'offre en ce moment.' : 'Pas encore de message.'}</p>` : ''))
    + (e.suite ? `<button type="button" class="btn" data-suite ${e.lit ? 'disabled' : ''}>Voir plus</button>` : '');
  z.scrollTop = haut;
}

// ---------- La conversation ----------
async function ouvrir(id, doux) {
  if (!doux) { ouverte = id; detail = null; contre = false; dessinerListe(); dessinerConv(); }
  const r = await dire(id, { type: 'convLire', id: a_(id)[1] }); if (ouverte !== id) return;
  if (!r?.ok) { if (!doux) $('#diConv').innerHTML = `${retour}<p class="ac-vide">${esc(r?.error || 'Vinted ne répond pas')}</p>`; return; }
  const avant = detail && signe(detail); detail = r; const p = parties.get(id); if (p && (r.messages || []).some(m => m.moi && m.texte?.trim() === p.trim())) parties.delete(id);
  const c = e.l.find(x => cle(x) === id); if (c?.nonLu) { c.nonLu = false; dessinerListe(); } if (!doux || avant !== signe(r)) dessinerConv(true);
  clearTimeout(minuteur); minuteur = setTimeout(() => { if (ouverte === id && !document.hidden && !$('#tab-discussions').hidden) ouvrir(id, true); }, parties.has(id) ? 8000 : FRAIS);
}
const signe = d => JSON.stringify([d.messages?.length, d.messages?.at(-1), d.offreEnAttente, parties.get(ouverte)]);
const ETAT = { acceptee: 'Acceptée', refusee: 'Refusée', annulee: 'Annulée', attente: '', envoyee: '' }, retour = '<button type="button" class="vf-lien di-r" data-retour>‹ Discussions</button>';
const photo = u => /^https:\/\/[\w.-]+\.vinted\.net\//.test(u || '') ? `<img src="${esc(u)}" alt="Photo envoyée" loading="lazy" referrerpolicy="no-referrer">` : '';
const bulle0 = m => (m.images?.length ? m.images : [m.image]).map(photo).join('');
const bulle = m => m.type === 'info' ? `<small>${esc(m.texte)}</small>` : m.type === 'offre' && m.offre ? `<p class="of${m.moi ? ' moi' : ''}"><b>${euro(m.offre.montant)}</b>${ETAT[m.offre.etat] ? ` <span>${ETAT[m.offre.etat]}</span>` : ''}</p>` : `${m.texte || bulle0(m) ? `<p class="${m.moi ? 'moi' : ''}">${bulle0(m)}${esc(m.texte)}</p>` : ''}`;
// Une offre d'acheteur attend : le minimum et ce que la vente rapporterait, juste à côté des boutons
// Faire une offre soi-même : seulement si tu vends, avant la vente, et sans offre qui attend déjà
const peutOffrir = d => d?.side === 'seller' && d.type !== 'vente' && !!d.tid && d.peutRepondre !== false && !offreDe(d);
const MAXP = () => auMoins('8.8') ? 4 : 1; // l'extension 8.7 n'en prend qu'une
const peutPhoto = () => auMoins('8.7') && !a_(ouverte)[0];
const premierPrix = d => d.prixAffiche ? Math.max(Math.ceil(d.min || 0), Math.floor(d.prixAffiche * .9), 1) : 0;
const offreDe = d => (typeof d.offreEnAttente === 'object' && d.offreEnAttente) || [...(d.messages || [])].reverse().find(m => m.type === 'offre' && m.offre?.aMoi && m.offre.etat === 'attente')?.offre || null;
const achat = d => { if (a_(ouverte)[0]) return d.coutAchat == null ? null : d.coutAchat + (Number(d.frais) || 0); const l = (d.iceIds || []).map(id => C.ctx.items.find(i => i.id === id)); if (!l.length || l.length < (d.vintedIds || []).length || l.some(i => !i || cout(i) == null)) return null; return l.reduce((s, i) => s + cout(i) + frais(i), 0); };
const rapporte = (d, n) => { const a = achat(d), g = a == null ? null : Math.round((n - a) * 100) / 100; return [d.min ? `Ton minimum : <b class="${n < d.min ? 'mal' : ''}">${euro(d.min)}</b>` : '', g == null ? '' : `Bénéfice : <b class="${g > 0 ? 'plus' : 'mal'}">${g > 0 ? '+ ' : g < 0 ? '− ' : ''}${euro(Math.abs(g))}</b>`].filter(Boolean).join(' · '); };
function blocOffre(d) {
  const o = offreDe(d); if (!o) { const p0 = premierPrix(d); return contre && peutOffrir(d) ? `<div class="di-o"><div><b>Ton offre</b>${d.prixAffiche ? ` <s>${euro(d.prixAffiche)}</s>` : ''}<small id="diG">${p0 ? rapporte(d, p0) : ''}</small></div><form class="di-c"><span class="saisie"><input id="diP" inputmode="decimal" autocomplete="off" aria-label="Ton prix" value="${p0 || ''}"> €</span><button type="submit" class="btn primary">Proposer</button><button type="button" class="vf-lien" data-o="retour">Retour</button></form></div>` : ''; } const p = Math.max(d.min || 0, Math.round(((d.prixAffiche || o.montant) + o.montant) / 2));
  return `<div class="di-o"><div><b>Offre : ${euro(o.montant)}</b>${d.prixAffiche ? ` <s>${euro(d.prixAffiche)}</s>` : ''}<small id="diG">${rapporte(d, o.montant)}</small></div>${contre
    ? `<form class="di-c"><span class="saisie"><input id="diP" inputmode="decimal" autocomplete="off" aria-label="Ton prix" value="${String(p).replace('.', ',')}"> €</span><button type="submit" class="btn primary">Proposer</button><button type="button" class="vf-lien" data-o="retour">Retour</button></form>`
    : '<span class="di-b"><button type="button" class="btn" data-o="refuser">Refuser</button><button type="button" class="btn" data-o="contre">Contre-offre</button><button type="button" class="btn primary" data-o="accepter">Accepter</button></span>'}</div>`;
}
function dessinerConv(garder) {
  const z = $('#diConv'), d = detail, c = trouver(ouverte); document.body.classList.toggle('di-ouvert', !!ouverte);
  if (!ouverte) { z.innerHTML = '<p class="ac-vide">Choisis une discussion.</p>'; return; }
  const t = z.querySelector('textarea'), ici = garder && t && document.activeElement === t, sel = ici ? [t.selectionStart, t.selectionEnd] : null, prixTape = garder && z.querySelector('#diP')?.value;
  z.innerHTML = `${retour}<div class="di-h">${image(c?.photo)}<span><b>${esc(d?.acheteur || c?.user || '')}</b><small>${esc(c?.articles?.length > 1 ? `Lot de ${c.articles.length} articles` : c?.titre || '')}${d?.prixAffiche ? ` · ${euro(d.prixAffiche)}` : ''}</small></span><a class="vf-lien" href="${esc(lien('https://www.vinted.fr/inbox/' + encodeURIComponent(a_(ouverte)[1])))}" target="_blank" rel="noopener">Voir sur Vinted</a></div>
    ${blocLot(d)}<div class="ap-c">${d ? (d.messages || []).map(bulle).join('') + (parties.has(ouverte) ? `<p class="moi part">${esc(parties.get(ouverte))}</p><small>Part dans un instant…</small>` : '') : `<small>${a_(ouverte)[0] ? 'Lecture dans l\'autre Chrome, une minute environ…' : 'Lecture…'}</small>`}</div>
    ${d ? blocOffre(d) : ''}${d && d.peutRepondre !== false ? `<form class="di-e">${jointe?.id === ouverte ? `<span class="di-j">${jointe.l.map((u, k) => `<button type="button" data-sansphoto="${k}" title="Retirer cette photo" aria-label="Retirer la photo ${k + 1}"><img src="${u}" alt="Photo à envoyer"><i>✕</i></button>`).join('')}</span>` : ''}<textarea rows="2" maxlength="1000" placeholder="Ta réponse" aria-label="Ta réponse"></textarea>${peutPhoto() && !(jointe?.id === ouverte && jointe.l.length >= MAXP()) ? `<label class="btn di-ph">${MAXP() > 1 ? 'Photos' : 'Photo'}<input type="file" accept="image/*" ${MAXP() > 1 ? 'multiple' : ''}></label>` : ''}${peutOffrir(d) && !contre ? '<button type="button" class="btn" data-o="contre">Faire une offre</button>' : ''}<button type="submit" class="btn primary">Envoyer</button></form>` : ''}`;
  const b = z.querySelector('.ap-c'), n = z.querySelector('textarea'); b.scrollTop = b.scrollHeight; if (n) { n.value = brouillons.get(ouverte) || ''; if (ici) { n.focus(); n.setSelectionRange(...sel); } } if (prixTape && z.querySelector('#diP')) z.querySelector('#diP').value = prixTape;
}
const envoyees = new Map(); // photo partie avec la réponse : remise en place si l'envoi rate
async function joindre(fichiers) { // réduites ici : 1 600 px au plus, 2 Mo au plus
  const id = ouverte, place = MAXP() - (jointe?.id === id ? jointe.l.length : 0); if (fichiers.length > place) toast(`${MAXP()} ${MAXP() > 1 ? 'photos' : 'photo'} au plus par réponse.`); let mal = 0;
  for (const f of [...fichiers].slice(0, place)) try {
    const im = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); let q = .88, url = c.toDataURL('image/jpeg', q); while (url.length > 2.6e6 && q > .4) url = c.toDataURL('image/jpeg', q -= .12);
    if (jointe?.id !== id) jointe = { id, l: [] }; if (jointe.l.length < MAXP()) jointe.l.push(url);
  } catch { mal++; }
  if (mal) toast(mal > 1 ? `${mal} photos ne s'ouvrent pas.` : 'Cette photo ne s\'ouvre pas. Essaie avec une autre.'); if (ouverte === id) { dessinerConv(true); $('#diConv textarea')?.focus(); }
}
async function repondre(b) {
  const t = $('#diConv textarea'), id = ouverte, texte = t.value.trim(); const ph = jointe?.id === id ? jointe.l : null; if (!texte) { if (ph) toast(`Écris un petit mot avec ${ph.length > 1 ? 'tes photos' : 'ta photo'}.`); return t.focus(); } b.disabled = true;
  const r = await dire(id, { type: 'reponseEnvoyer', conv: a_(id)[1], texte, ...(ph ? ph.length > 1 ? { photos: ph } : { photo: ph[0] } : {}) }); if (!r?.ok) { b.disabled = false; return toast(esc((r?.error || 'Pas envoyé').replace(/^./, x => x.toUpperCase()))); }
  if (ph) { envoyees.set(id, jointe); jointe = null; } else envoyees.delete(id); brouillons.delete(id); parties.set(id, texte); if (ouverte === id) { dessinerConv(); clearTimeout(minuteur); minuteur = setTimeout(() => suivreEnvoi(id), 6000); }
}
async function suivreEnvoi(id) { // la réponse est partie, ou pas : on le dit
  if (a_(id)[0]) return ouverte === id ? ouvrir(id, true) : undefined;
  const r = await send({ type: 'pourToiListe' }), x = (r?.envois || []).find(y => String(y.conv) === String(id));
  if (x && x.etat !== 'en file' && x.etat !== 'envoyé') { brouillons.set(id, parties.get(id)); parties.delete(id); if (envoyees.get(id)) jointe = envoyees.get(id); toast(`Pas envoyé : ${esc(x.raison || 'réessaie')}`); if (ouverte === id) dessinerConv(); return; }
  if (ouverte === id) ouvrir(id, true);
}
async function offre(action, prix) {
  if (charge) return; const d = detail, o = offreDe(d), id = ouverte; if (!o && !(action === 'contre' && peutOffrir(d))) return; charge = true; const z = $('.di-o'), bloquer = x => z?.querySelectorAll('button,input').forEach(b => { b.disabled = x; }); bloquer(true);
  const m = { type: 'offreRepondre', conv: a_(id)[1], tid: d.tid, ...(o ? { offreId: o.id } : {}), action, ...(prix ? { prix } : {}) }; let r = await dire(id, m);
  if (r?.sousMin) { const n = prix || o.montant; if (await demander(`${euro(n)}, c'est sous ton minimum`, `Ton minimum pour cet article : ${euro(r.min)}.`, action === 'contre' ? `Proposer ${euro(n)}` : `Accepter ${euro(n)}`, 'Retour')) r = await dire(id, { ...m, confirme: true }); else { charge = false; bloquer(false); return; } }
  charge = false; if (!r?.ok) { bloquer(false); toast(esc(r?.error || 'Ça n\'a pas marché. Réessaie.')); return ouvrir(id, true); }
  contre = false; toast(r.aVerifier ? 'C\'est parti, mais Vinted n\'a pas confirmé. Regarde sur Vinted.' : { accepter: 'Offre acceptée.', refuser: 'Offre refusée.', contre: `Tu proposes ${euro(prix)}.` }[action]);
  const c = e.l.find(x => cle(x) === id); if (c) c.offre = null; dessinerListe(); if (ouverte === id) ouvrir(id, false);
}

export function ouvrirDiscussions() { dessinerListe(); dessinerConv(true); if (Date.now() - e.ts > FRAIS) lire(); }
export function initDiscussions() {
  const t = $('#tab-discussions');
  t.onclick = async x => {
    const b = x.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.f) { filtre = d.f; dessinerListe(); } else if (d.conv) ouvrir(d.conv); else if ('suite' in d) lire(e.suite); else if (b.id === 'diLire') { lire(); rafraichir(); if (ouverte) ouvrir(ouverte, true); } else if ('retour' in d) { ouverte = ''; dessinerListe(); dessinerConv(); }
    else if ('sansphoto' in d) { jointe.l.splice(Number(d.sansphoto), 1); if (!jointe.l.length) jointe = null; dessinerConv(true); }
    else if (d.o === 'contre') { contre = true; dessinerConv(true); $('#diP').focus(); $('#diP').select(); $('#diP').dispatchEvent(new Event('input', { bubbles: true })); } else if (d.o === 'retour') { contre = false; dessinerConv(true); } else if (d.o) offre(d.o);
  };
  addEventListener('ice-comptes', () => { if (!t.hidden) dessinerListe(); });
  t.addEventListener('submit', x => { x.preventDefault(); if (x.target.matches('.di-e')) repondre(x.target.querySelector('.primary')); else { const p = nombre($('#diP').value); p ? offre('contre', p) : $('#diP').select(); } });
  t.addEventListener('change', x => { if (x.target.matches('.di-ph input') && x.target.files[0]) joindre(x.target.files); });
  t.addEventListener('input', x => { if (x.target.matches('textarea')) brouillons.set(ouverte, x.target.value); if (x.target.id === 'diP') $('#diG').innerHTML = rapporte(detail, nombre(x.target.value)); });
  t.addEventListener('keydown', x => { if (x.target.matches('.di-e textarea') && x.key === 'Enter' && (x.metaKey || x.ctrlKey)) { x.preventDefault(); repondre($('.di-e .primary')); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !t.hidden) { ouvrirDiscussions(); if (ouverte) ouvrir(ouverte, true); } });
}
