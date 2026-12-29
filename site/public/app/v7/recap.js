// ICE v7.6 – « Mon récap » : ce qu'ICE a fait pour toi, et ce que ça t'a rapporté.
// Règles : on n'affiche que ce qu'ICE mesure vraiment. Une vente n'est reliée à un message favori que si ICE a lui-même envoyé
// ce message à l'acheteur de cette vente, pour cet article, avant la vente. Le temps gagné est une estimation, dite comme telle.
import { frais } from '../benefice.js';
import { C, S, lots } from './etat.js';
import { esc, euro, plur } from './ui.js';
import { icone } from './reglages.js';

const J = 864e5;
export const MINUTES = { redigee: 6, enLigne: 4, photo: 5, message: 1, repost: 5 }; // temps qu'il faudrait à la main (estimation)
const PERIODES = [['7', '7 jours'], ['30', '30 jours'], ['mois', 'Ce mois-ci'], ['tout', 'Depuis le début']];
const CLE = 'ice-recap-periode';
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const JOURS_C = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const SEMAINE = [1, 2, 3, 4, 5, 6, 0]; // du lundi au dimanche
// quelques icônes de plus, même trait que les Réglages
const IC2 = {
  temps: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  vente: '<path d="M5.5 8.5h13l-1 11.5h-11L5.5 8.5z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>',
  offre: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.2 6.2a1.4 1.4 0 0 1-2 0L3.5 12.2z"/><circle cx="8" cy="8" r="1.3"/>',
  recap: '<path d="M5 20v-6M10 20V9M15 20v-9M20 20V5"/>',
  euro: '<path d="M17 6.5a6.5 6.5 0 1 0 0 11"/><path d="M4.5 10.5h8M4.5 13.5h8"/>',
  idee: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
};
const ic = (n, cls = '') => IC2[n] ? `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC2[n]}</svg>` : icone(n, cls);

// ---------- petits outils ----------
export const jourCle = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const debutJour = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const nb = n => Math.round(Number(n) || 0).toLocaleString('fr-FR');
const eur0 = n => Math.round(Number(n) || 0).toLocaleString('fr-FR') + ' €';
// une photo garde sa date de création dans son identifiant (8 premiers caractères = l'heure, en base 36)
const datePhoto = p => { const t = parseInt(String(p.id || '').slice(0, 8), 36); return t > 1.5e12 && t < 4e12 ? t : 0; };
const vidDe = u => (String(u || '').match(/\/items\/(\d+)/) || [])[1] || '';
export function duree(min) {
  min = Math.round(min);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return h >= 100 || !m ? `${nb(h)} h` : `${h} h ${String(m).padStart(2, '0')}`;
}
const pctTxt = x => Math.round(x * 100) + ' %';
const mult = x => '×' + (Math.round(x * 10) / 10).toLocaleString('fr-FR');

export async function lireJournal() {
  const { iceJournal, iceFavIdx } = await chrome.storage.local.get(['iceJournal', 'iceFavIdx']);
  return { journal: iceJournal?.j || {}, favIdx: iceFavIdx || {} };
}
const maison = i => i.origine !== 'vinted' && i.origine !== 'ailleurs' && !i.stockSource; // annonce écrite dans ICE (pas une copie du dressing ni un double de stock)
const redigee = i => maison(i) && !!i.fields?.titre;
const misEnLigneParIce = i => !!i.publishedAt && (i.origine !== 'vinted' || (i.repostsAt || []).length > 0);

function premiereActivite(journal) {
  let t = Date.now();
  for (const i of C.ctx.items) { if (redigee(i)) t = Math.min(t, i.redigeLe || i.createdAt || t); if (i.soldAt) t = Math.min(t, i.soldAt); if (misEnLigneParIce(i)) t = Math.min(t, i.publishedAt); }
  for (const d of Object.keys(journal)) { const x = new Date(d + 'T12:00').getTime(); if (x > 0) t = Math.min(t, x); }
  return t;
}
export function bornes(p, { journal = {} } = {}) {
  const fin = debutJour(Date.now()) + J + 3600e3 * 2; // jusqu'à ce soir (marge pour le changement d'heure)
  const auj = debutJour(Date.now());
  if (p === '7' || p === '30') { const d = new Date(auj); d.setDate(d.getDate() - (Number(p) - 1)); return { debut: d.getTime(), fin, p }; }
  if (p === 'mois') { const d = new Date(auj); d.setDate(1); return { debut: d.getTime(), fin, p }; }
  return { debut: debutJour(Math.min(premiereActivite(journal), auj - 6 * J)), fin, p };
}

// ---------- les chiffres ----------
export function calculer({ debut, fin, p }, { journal, favIdx }) {
  const dans = t => t >= debut && t < fin, tout = p === 'tout';
  const r = { redigees: 0, enLigne: 0, photos: 0, fav: 0, prep: 0, off: 0, reposts: 0, ventes: 0, ca: 0, benef: 0, nbCout: 0, apresFav: 0, caApresFav: 0, apresRepost: 0, delais: [], semaine: [0, 0, 0, 0, 0, 0, 0] };
  for (const i of C.ctx.items) {
    if (redigee(i) && dans(i.redigeLe || i.createdAt || 0)) r.redigees++;
    if (misEnLigneParIce(i) && dans(i.publishedAt)) r.enLigne++;
    const ra = i.repostsAt || [];
    for (const t of ra) if (dans(t)) r.reposts++;
    // republications d'avant la v7.6 (sans date) : comptées seulement « depuis le début », pour une annonce remise en ligne
    if (tout && !i.stockSource && (i.status === 'publiee' || i.status === 'vendue')) r.reposts += Math.max(0, (Number(i.reposts) || 0) - ra.length);
    if (i.status !== 'vendue' || !i.soldAt || !dans(i.soldAt)) continue;
    const pv = Number(i.prixVente) || 0;
    r.ventes++; r.ca += pv; r.semaine[new Date(i.soldAt).getDay()]++;
    const cu = C.ctx.coutUnitaire?.(i) || 0; if (cu > 0 && pv > 0) { r.benef += pv - cu - frais(i); r.nbCout++; }
    if (i.publishedAt && i.soldAt > i.publishedAt) r.delais.push((i.soldAt - i.publishedAt) / J);
    if (i.acheteur) {
      const u = String(i.acheteur).toLowerCase();
      const t = [vidDe(i.vintedUrl), String(i.vintedId || ''), vidDe(i.ancienneUrl)].filter(Boolean).map(v => favIdx[`${v}-${u}`]).find(x => x && x < i.soldAt);
      if (t) { r.apresFav++; r.caApresFav += pv; }
    }
    if ((Number(i.reposts) || 0) > 0 && !i.stockSource) r.apresRepost++;
  }
  for (const ph of C.ctx.photos) if (ph.generated && ph.generated !== 'mesures') { const t = datePhoto(ph); if (t && dans(t)) r.photos++; }
  for (const [d, e] of Object.entries(journal)) if (dans(new Date(d + 'T12:00').getTime())) { r.fav += e.fav || 0; r.prep += e.prep || 0; r.off += e.off || 0; }
  r.minutes = r.redigees * MINUTES.redigee + r.enLigne * MINUTES.enLigne + r.photos * MINUTES.photo + (r.fav + r.prep) * MINUTES.message + r.reposts * MINUTES.repost;
  r.delaiMoyen = r.delais.length ? r.delais.reduce((a, b) => a + b, 0) / r.delais.length : null;
  return r;
}

// Jour par jour (par semaine ou par mois si la période est longue)
function seaux({ debut, fin }, { journal }) {
  const span = (fin - debut) / J, pas = span <= 46 ? 'jour' : span <= 400 ? 'semaine' : 'mois';
  const d = new Date(debut);
  if (pas === 'semaine') d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  if (pas === 'mois') d.setDate(1);
  const out = [];
  while (d.getTime() < fin - 3 * 3600e3) {
    const a = new Date(d);
    const l = pas === 'jour' ? `${JOURS_C[a.getDay()]} ${a.getDate()} ${MOIS_C[a.getMonth()]}` : pas === 'semaine' ? `semaine du ${a.getDate()} ${MOIS_C[a.getMonth()]}` : `${MOIS_C[a.getMonth()]} ${a.getFullYear()}`;
    const c = pas === 'jour' ? `${a.getDate()} ${MOIS_C[a.getMonth()]}` : pas === 'semaine' ? `${a.getDate()} ${MOIS_C[a.getMonth()]}` : MOIS_C[a.getMonth()];
    if (pas === 'jour') d.setDate(d.getDate() + 1); else if (pas === 'semaine') d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1);
    out.push({ a: a.getTime(), b: d.getTime(), l, c, enLigne: 0, messages: 0, ventes: 0 });
  }
  const ou = t => { if (!(t >= out[0].a && t < out.at(-1).b)) return null; let lo = 0, hi = out.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (out[m].a <= t) lo = m; else hi = m - 1; } return out[lo]; };
  for (const i of C.ctx.items) {
    if (misEnLigneParIce(i)) { const s = ou(i.publishedAt); if (s) s.enLigne++; }
    if (i.status === 'vendue' && i.soldAt) { const s = ou(i.soldAt); if (s) s.ventes++; }
  }
  for (const [k, e] of Object.entries(journal)) { const s = ou(new Date(k + 'T12:00').getTime()); if (s) s.messages += (e.fav || 0) + (e.prep || 0); }
  return { pas, out };
}

// ---------- petits graphiques (colonnes fines, une seule couleur ; survol + clavier ; les valeurs sont aussi dans le tableau) ----------
const maxRond = m => { if (m <= 4) return Math.max(1, m); for (const b of [5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100]) if (m <= b) return b; const p = 10 ** Math.floor(Math.log10(m)); return Math.ceil(m / p) * p; };
export function colonnes(boite, pts, { unite, accent = -1, etiqueterMax = true, hauteur = 112 }) {
  const w = Math.max(220, Math.floor(boite.clientWidth || 300));
  const g = { l: 26, r: 6, t: 14, b: 22 }, pw = w - g.l - g.r, ph = hauteur - g.t - g.b;
  const vmax = Math.max(0, ...pts.map(p => p.v)), top = maxRond(vmax), n = pts.length, slot = pw / n;
  const bw = Math.max(2, Math.min(24, slot * 0.62));
  const y = v => g.t + ph - (v / top) * ph;
  const iMax = etiqueterMax && vmax > 0 ? pts.findIndex(p => p.v === vmax) : -1;
  let s = `<svg width="${w}" height="${hauteur}" viewBox="0 0 ${w} ${hauteur}" role="img" aria-label="${esc(unite.titre)}">`;
  // repères : un trait fin au milieu et en haut, la ligne de base un peu plus marquée
  const mi = top >= 2 && top % 2 === 0 ? top / 2 : null;
  for (const v of [mi, top].filter(x => x != null)) s += `<line class="rc-grille" x1="${g.l}" x2="${w - g.r}" y1="${y(v) + .5}" y2="${y(v) + .5}"/><text class="rc-axe" x="${g.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${nb(v)}</text>`;
  s += `<line class="rc-base" x1="${g.l}" x2="${w - g.r}" y1="${y(0) + .5}" y2="${y(0) + .5}"/><text class="rc-axe" x="${g.l - 6}" y="${y(0) + 3.5}" text-anchor="end">0</text>`;
  pts.forEach((p, i) => {
    if (!(p.v > 0)) return;
    const x = g.l + i * slot + (slot - bw) / 2, h = Math.max(1.5, y(0) - y(p.v)), r = Math.min(4, bw / 2, h);
    const cls = accent < 0 ? 'rc-col' : i === accent ? 'rc-col' : 'rc-col rc-col-g';
    s += `<path class="${cls}" data-i="${i}" d="M${x},${y(0)}V${y(0) - h + r}Q${x},${y(0) - h} ${x + r},${y(0) - h}H${x + bw - r}Q${x + bw},${y(0) - h} ${x + bw},${y(0) - h + r}V${y(0)}Z"/>`;
  });
  if (iMax >= 0) s += `<text class="rc-val" x="${g.l + iMax * slot + slot / 2}" y="${y(vmax) - 4}" text-anchor="middle">${nb(vmax)}</text>`;
  // dates sous l'axe : la première, celle du milieu et la dernière (toutes si peu de colonnes)
  const lab = n <= 8 ? pts.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1];
  for (const i of lab) { const x = g.l + i * slot + slot / 2, anc = n <= 8 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'; s += `<text class="rc-axe" x="${anc === 'start' ? g.l : anc === 'end' ? w - g.r : x}" y="${hauteur - 6}" text-anchor="${anc}">${esc(pts[i].c)}</text>`; }
  // zones de survol, plus larges que les colonnes
  pts.forEach((p, i) => { s += `<rect class="rc-hit" data-i="${i}" x="${g.l + i * slot}" y="${g.t - 8}" width="${slot}" height="${ph + 8}" tabindex="0" aria-label="${esc(p.l)} : ${esc(unite.dire(p.v))}"/>`; });
  s += '</svg><div class="rc-tip" hidden><b></b><span></span><small></small></div>';
  boite.innerHTML = s;
  const tip = boite.querySelector('.rc-tip');
  const montrer = i => {
    const p = pts[i]; if (!p) return;
    tip.querySelector('b').textContent = nb(p.v); tip.querySelector('span').textContent = unite.mot(p.v); tip.querySelector('small').textContent = p.l;
    tip.hidden = false;
    const x = g.l + i * slot + slot / 2, tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(w - tw, x - tw / 2)) + 'px';
    boite.querySelectorAll('.rc-col').forEach(c => c.classList.toggle('on', c.dataset.i === String(i)));
  };
  const cacher = () => { tip.hidden = true; boite.querySelectorAll('.rc-col.on').forEach(c => c.classList.remove('on')); };
  boite.querySelectorAll('.rc-hit').forEach(h => { h.addEventListener('pointerenter', () => montrer(+h.dataset.i)); h.addEventListener('focus', () => montrer(+h.dataset.i)); h.addEventListener('pointerleave', cacher); h.addEventListener('blur', cacher); });
}
const U = {
  enLigne: { titre: 'Mises en ligne', mot: v => v > 1 ? 'mises en ligne' : 'mise en ligne', dire: v => plur(v, 'mise en ligne', 'mises en ligne') },
  messages: { titre: 'Messages aux favoris', mot: v => v > 1 ? 'messages aux favoris' : 'message aux favoris', dire: v => plur(v, 'message', 'messages') },
  ventes: { titre: 'Ventes', mot: v => v > 1 ? 'ventes' : 'vente', dire: v => plur(v, 'vente') },
};

// ---------- conseils (personnels, avec un bouton qui mène au bon endroit) ----------
function conseils(r, tout) {
  const s = S(), out = [], now = Date.now(), jr = Number(s.repostJours) || 14;
  const dorment = C.ctx.items.filter(i => i.status === 'publiee' && i.publishedAt && now - i.publishedAt >= jr * J).length;
  const pretes = C.ctx.items.filter(i => i.status === 'prete' && i.fields?.titre && Number(i.fields?.prix_conseille) >= 1).length;
  if (s.modeTest) out.push({ ic: 'pub', t: '<b>Le mode test est allumé</b> : ICE remplit tout mais ne publie rien pour de vrai.', b: 'Voir', go: 'rgPub' });
  if (!s.favActif) out.push({ ic: 'fav', t: '<b>Écris à ceux qui mettent tes articles en favori</b> : c\'est souvent là que se font les ventes. Active le message aux favoris.', b: 'Activer', go: 'rgFav' });
  else if (!(s.envoiAuto && s.autoFavoris)) out.push({ ic: 'auto', t: '<b>ICE prépare tes messages aux favoris</b>, mais c\'est toi qui cliques « Envoyer ». Laisse-le les envoyer tout seul, à un rythme humain.', b: 'Voir', go: 'rgAuto' });
  if (dorment && !s.repostAuto) out.push({ ic: 'republier', t: `<b>${plur(dorment, 'annonce dort', 'annonces dorment')}</b> depuis plus de ${jr} jours sans vente : ICE peut les republier pour les remettre en tête.`, b: 'Voir', go: 'rgRepost' });
  if (pretes) out.push({ ic: 'pub', t: `<b>${plur(pretes, 'annonce est prête', 'annonces sont prêtes')}</b> : il ne reste qu'à les publier.`, b: 'Mes lots', lots: true });
  if (tout.ventes && !tout.nbCout) out.push({ ic: 'euro', t: '<b>Indique le coût de tes lots</b> (Infos du lot) : ICE calculera ton bénéfice et ta progression vers ×2.', b: 'Mes lots', lots: true });
  return out.slice(0, 3);
}

// ---------- tes lots vers l'objectif (×2 par défaut) ----------
function lotsObjectif() {
  const out = [];
  for (const l of lots()) {
    if (l.virtuel || !(Number(l.cout) > 0)) continue;
    const its = C.ctx.items.filter(i => C.ctx.lotDe(i) === l.id); if (!its.length) continue;
    const ca = its.filter(i => i.status === 'vendue').reduce((a, i) => a + (Number(i.prixVente) || 0), 0);
    const obj = Number(l.objectif) > 0 ? Number(l.objectif) : 2 * Number(l.cout);
    out.push({ nom: l.nom, ca, obj, cout: Number(l.cout), perso: Number(l.objectif) > 0, ratio: obj ? ca / obj : 0, archive: !!l.archive, t: l.createdAt || 0 });
  }
  return out.sort((a, b) => (a.archive - b.archive) || b.t - a.t).slice(0, 6);
}

// ---------- l'écran ----------
let periode = null, rendu = 0;
export async function rendreRecap(boite) {
  if (!boite) return;
  const n = ++rendu;
  periode ??= localStorage.getItem(CLE) || '30';
  const dj = await lireJournal(); if (n !== rendu) return;
  // rien n'a changé depuis le dernier affichage : on ne refait pas l'écran (une bulle de survol ouverte resterait sinon effacée)
  const its = C.ctx.items, sig = [periode, jourCle(Date.now()), its.length, its.reduce((a, i) => a + (i.publishedAt || 0) % 1e6 + (i.soldAt || 0) % 1e6 + (i.redigeLe || 0) % 1e6 + (i.repostsAt?.length || 0) + (i.status === 'vendue' ? 7 : 0), 0), C.ctx.photos.length, JSON.stringify(dj.journal).length, Object.keys(dj.favIdx).length, JSON.stringify(S().lots || []).length].join('|');
  if (boite._sig === sig && boite.querySelector('.rc')) return;
  boite._sig = sig;
  const b = bornes(periode, dj), r = calculer(b, dj), tout = periode === 'tout' ? r : calculer(bornes('tout', dj), dj);
  const rien = !tout.minutes && !tout.ventes;
  const nomP = { 7: 'ces 7 derniers jours', 30: 'ces 30 derniers jours', mois: 'ce mois-ci', tout: 'depuis que tu utilises ICE' }[periode];
  const chips = `<div class="rc-filtres"><span class="chips one" role="group" aria-label="Période">${PERIODES.map(([k, t]) => `<button type="button" data-p="${k}" class="${k === periode ? 'on' : ''}" aria-pressed="${k === periode}">${t}</button>`).join('')}</span></div>`;
  if (rien) {
    boite.innerHTML = `<div class="rc"><div class="rc-vide"><span class="rc-vide-ic">${ic('recap')}</span><h2>Ton récap se remplira tout seul</h2>
      <p>Dès qu'ICE rédige, publie ou écrit pour toi, tu verras ici le temps gagné, tes ventes et tout ce qu'il a fait, jour par jour.</p>
      <ol><li><b>Dépose les photos</b> d'un lot : ICE les trie par vêtement.</li><li><b>ICE écrit et publie</b> les annonces, à un rythme humain.</li><li><b>Il écrit à ceux qui mettent tes articles en favori</b>, avec une petite remise.</li></ol>
      <button type="button" class="btn primary" data-act="lots">Voir mes lots</button></div></div>`;
    brancher(boite); return;
  }
  const kpi = [];
  kpi.push(`<div class="rc-kpi"><span class="rc-k-l">Ventes</span><span class="rc-k-v">${nb(r.ventes)}</span><span class="rc-k-s">${r.ventes ? eur0(r.ca) + ' encaissés' : 'aucune sur la période'}</span></div>`);
  if (r.nbCout) kpi.push(`<div class="rc-kpi"><span class="rc-k-l">Bénéfice estimé</span><span class="rc-k-v">${r.benef >= 0 ? '+' : '−'}${eur0(Math.abs(r.benef))}</span><span class="rc-k-s">sur ${plur(r.nbCout, 'vente')} dont le coût est connu</span></div>`);
  if (r.delaiMoyen != null && r.delais.length >= 2) kpi.push(`<div class="rc-kpi"><span class="rc-k-l">Vendu en moyenne en</span><span class="rc-k-v">${nb(Math.max(1, r.delaiMoyen))} j</span><span class="rc-k-s">entre la mise en ligne et la vente</span></div>`);
  if (r.ventes) kpi.push(`<div class="rc-kpi"><span class="rc-k-l">Prix moyen</span><span class="rc-k-v">${euro(Math.round(r.ca / r.ventes * 10) / 10)}</span><span class="rc-k-s">par article vendu</span></div>`);
  const tuile = (icn, v, l, sub = '') => `<div class="rc-t"><span class="rc-t-ic">${ic(icn)}</span><div><span class="rc-t-v">${nb(v)}</span><span class="rc-t-l">${l}</span>${sub ? `<span class="rc-t-s">${sub}</span>` : ''}</div></div>`;
  const msgSub = [r.prep ? `dont ${nb(r.prep)} préparé${r.prep > 1 ? 's' : ''} pour toi` : '', r.off ? plur(r.off, 'offre Vinted envoyée', 'offres Vinted envoyées') : ''].filter(Boolean).join(' · ');
  const tuiles = [
    tuile('style', r.redigees, r.redigees > 1 ? 'annonces rédigées' : 'annonce rédigée'),
    tuile('pub', r.enLigne, r.enLigne > 1 ? 'mises en ligne' : 'mise en ligne'),
    tuile('ia', r.photos, r.photos > 1 ? 'photos IA' : 'photo IA', 'portées ou retouchées'),
    tuile('fav', r.fav + r.prep, r.fav + r.prep > 1 ? 'messages aux favoris' : 'message aux favoris', msgSub),
    tuile('republier', r.reposts, r.reposts > 1 ? 'republications' : 'republication', r.apresRepost ? `${plur(r.apresRepost, 'article republié vendu', 'articles republiés vendus')}` : ''),
  ];
  if (r.fav) tuiles.push(tuile('vente', r.apresFav, r.apresFav > 1 ? 'ventes après un message d\'ICE' : 'vente après un message d\'ICE', r.apresFav ? `${eur0(r.caApresFav)} · même acheteur, même article` : 'même acheteur, même article'));
  const ser = seaux(b, dj);
  const totS = k => ser.out.reduce((a, s) => a + s[k], 0);
  const parQuoi = { jour: 'jour par jour', semaine: 'semaine par semaine', mois: 'mois par mois' }[ser.pas];
  const jours = SEMAINE.map(d => ({ v: r.semaine[d], l: JOURS[d], c: JOURS_C[d].replace('.', '') }));
  const vmaxJ = Math.max(...jours.map(x => x.v)), nMax = jours.filter(x => x.v === vmaxJ).length;
  const assez = r.ventes >= 10, meilleur = assez && nMax === 1 ? jours.findIndex(x => x.v === vmaxJ) : -1;
  const lo = lotsObjectif(), cs = conseils(r, tout);
  boite.innerHTML = `<div class="rc">${chips}
    <section class="rc-hero"><div class="rc-h-l">${ic('temps')}<span>Temps gagné avec ICE, ${nomP}</span></div>
      <div class="rc-h-v">${r.minutes ? '≈ ' + duree(r.minutes) : '0 min'}</div>
      <p class="rc-h-n">${r.minutes ? `Le temps qu'il t'aurait fallu pour faire tout ça à la main. Estimation : ${MINUTES.redigee} min par annonce rédigée, ${MINUTES.enLigne} min par mise en ligne, ${MINUTES.photo} min par photo IA ou republication, ${MINUTES.message} min par message.` : 'Rien sur cette période. Choisis une période plus longue, ou lance un lot : ICE s\'occupe du reste.'}</p></section>
    <div class="rc-kpis">${kpi.join('')}</div>
    <h3 class="rc-sec">Ce qu'ICE a fait pour toi</h3>
    <div class="rc-tuiles">${tuiles.join('')}</div>
    <h3 class="rc-sec">${parQuoi.charAt(0).toUpperCase() + parQuoi.slice(1)}</h3>
    <div class="rc-graphes">${['enLigne', 'messages', 'ventes'].map(k => `<figure class="rc-g"><figcaption><span>${U[k].titre}</span><b>${nb(totS(k))}</b></figcaption><div class="rc-g-c" data-g="${k}"></div></figure>`).join('')}</div>
    <details class="rc-table"><summary>Voir les chiffres ${parQuoi}</summary><div class="rc-tw"><table><thead><tr><th>${{ jour: 'Jour', semaine: 'Semaine', mois: 'Mois' }[ser.pas]}</th><th>Mises en ligne</th><th>Messages aux favoris</th><th>Ventes</th></tr></thead><tbody>${ser.out.slice().reverse().map(s => `<tr><td>${esc(s.l)}</td><td>${nb(s.enLigne)}</td><td>${nb(s.messages)}</td><td>${nb(s.ventes)}</td></tr>`).join('')}</tbody></table></div></details>
    <h3 class="rc-sec">Tes meilleurs jours pour vendre</h3>
    ${assez ? `<div class="rc-carte"><p class="rc-phrase">${meilleur >= 0 ? `Tu vends le plus le <b>${jours[meilleur].l}</b> : ${pctTxt(jours[meilleur].v / r.ventes)} de tes ventes sur la période.` : 'Pas encore de jour qui se détache : tes ventes sont réparties sur plusieurs jours de la semaine.'}</p><div class="rc-g-c" data-g="semaine"></div>
      <details class="rc-table"><summary>Voir les chiffres</summary><div class="rc-tw"><table><thead><tr><th>Jour</th><th>Ventes</th></tr></thead><tbody>${jours.map(j => `<tr><td>${j.l}</td><td>${nb(j.v)}</td></tr>`).join('')}</tbody></table></div></details></div>`
      : `<p class="rc-muet">Encore ${plur(Math.max(1, 10 - r.ventes), 'vente')} sur la période et ICE te dira quel jour tu vends le mieux.</p>`}
    ${lo.length || cs.length ? '<h2 class="rc-sep">Où tu en es aujourd\'hui</h2>' : ''}
    ${lo.length ? `<h3 class="rc-sec">Tes lots vers l'objectif <span class="rc-muet">· depuis le début</span></h3><div class="rc-carte rc-lots">${lo.map(l => `<div class="rc-lot${l.ratio >= 1 ? ' ok' : ''}"><div class="rc-lot-t"><b>${esc(l.nom)}</b><span>${eur0(l.ca)} vendus · ${l.perso ? 'objectif' : 'objectif ×2'} ${eur0(l.obj)}</span></div><div class="rc-metre" role="meter" aria-valuemin="0" aria-valuemax="${Math.round(l.obj)}" aria-valuenow="${Math.round(l.ca)}" aria-label="${esc(l.nom)}"><i style="width:${Math.min(100, l.ratio * 100).toFixed(1)}%"></i></div><span class="rc-lot-x">${l.ratio >= 1 ? '✓ atteint · ' : ''}${mult(l.ca / l.cout)}</span></div>`).join('')}</div>` : ''}
    ${cs.length ? `<h3 class="rc-sec">Conseils pour toi</h3><div class="rc-conseils">${cs.map(c => `<div class="rc-c"><span class="rc-c-ic">${ic(c.ic)}</span><p>${c.t}</p><button type="button" class="btn" ${c.go ? `data-go="${c.go}"` : 'data-act="lots"'}>${c.b}</button></div>`).join('')}</div>` : ''}
  </div>`;
  const dessiner = () => {
    for (const k of ['enLigne', 'messages', 'ventes']) { const e = boite.querySelector(`[data-g="${k}"]`); if (e) colonnes(e, ser.out.map(s => ({ v: s[k], l: s.l, c: s.c })), { unite: U[k] }); }
    const e = boite.querySelector('[data-g="semaine"]'); if (e) colonnes(e, jours, { unite: U.ventes, accent: meilleur, etiqueterMax: meilleur >= 0, hauteur: 128 });
  };
  dessiner();
  brancher(boite);
  // redessine à la bonne largeur quand la fenêtre change de taille
  boite._ro?.disconnect(); let t = 0, larg = boite.clientWidth;
  boite._ro = new ResizeObserver(() => { if (boite.clientWidth === larg || !boite.clientWidth) return; larg = boite.clientWidth; clearTimeout(t); t = setTimeout(() => { if (!boite.hidden && boite.isConnected) dessiner(); }, 120); });
  boite._ro.observe(boite);
}
function brancher(boite) {
  boite.querySelectorAll('.rc-filtres [data-p]').forEach(x => x.onclick = () => { periode = x.dataset.p; localStorage.setItem(CLE, periode); rendreRecap(boite); });
  boite.querySelectorAll('[data-go]').forEach(x => x.onclick = () => C.ctx.hooks.ouvrirReglage?.(x.dataset.go));
  boite.querySelectorAll('[data-act="lots"]').forEach(x => x.onclick = () => document.querySelector('#htabs button[data-h="lots"]')?.click());
}

// ---------- bandeau de l'accueil : la semaine en une ligne ----------
export async function bandeauRecap(boite, ouvrir) {
  if (!boite) return;
  const dj = await lireJournal(), r = calculer(bornes('7', dj), dj);
  if (!r.minutes && !r.ventes) { boite.hidden = true; return; }
  const bouts = [r.ventes ? `${plur(r.ventes, 'vente')} · ${eur0(r.ca)}` : '', r.enLigne ? plur(r.enLigne, 'mise en ligne', 'mises en ligne') : '', r.fav + r.prep ? plur(r.fav + r.prep, 'message aux favoris', 'messages aux favoris') : ''].filter(Boolean);
  boite.innerHTML = `<span class="rc-b-ic">${ic('recap')}</span><div class="rc-b-t"><b>Ces 7 derniers jours, ICE t'a fait gagner ${r.minutes ? '≈ ' + duree(r.minutes) : 'des ventes'}</b><span class="muted">${bouts.join(' · ')}</span></div><button type="button" class="btn">Voir mon récap</button>`;
  boite.hidden = false;
  boite.querySelector('button').onclick = ouvrir;
}
