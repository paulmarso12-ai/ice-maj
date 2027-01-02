// Site ICE : aperçu d'une conversation à côté des réglages de messages. Il change pendant qu'on tape ; rien n'est envoyé.
import { C, S, photoVisible } from './v7/etat.js';
import { esc, euro } from './v7/ui.js';
import './lib/remise.js';
import './lib/negociation.js';
const $ = s => document.querySelector(s), QUI = 'lea_75';
const f = () => $('#settings').elements, val = k => { const e = f()[k]; return !e ? S()[k] : e.type === 'checkbox' ? e.checked : e.value; }, nb = k => Number(String(val(k)).replace(',', '.')) || 0;
const remplir = (t, x) => String(t || '').replace(/\{(\w+)\}/g, (m, k) => x[k] ?? m), fmt = n => globalThis.iceFmtPrix ? globalThis.iceFmtPrix(n) : String(n).replace('.', ',');
function article() {
  const i = C.ctx.items.find(x => x.status === 'publiee' && (x.prixAffiche || x.fields?.prix_conseille) >= 8 && photoVisible(x));
  return i ? { titre: i.fields?.titre || 'Ton annonce', prix: Number(i.prixAffiche || i.fields.prix_conseille), plancher: Number(i.fields?.prix_plancher) || 0, img: C.ctx.thumbUrl(photoVisible(i)) } : { titre: 'Jean Levi\'s 501 bleu W32', prix: 25, plancher: 0, img: '' };
}
const bareme = () => val('favBareme') && globalThis.iceBareme ? { baisse: nb('barBaisse'), baisseLong: nb('barBaisseLong'), jours: nb('barJours'), velours: nb('barVelours'), veloursLong: nb('barVeloursLong'), jean: nb('barJean'), jeanLong: nb('barJeanLong'), autres: globalThis.iceReglesTexte(val('barAutres')), pct: globalThis.icePctTexte?.(val('barPct') || '') || [] } : null;
const moi = t => t.trim() ? `<p class="moi">${esc(t)}</p>` : '', elle = t => `<p>${esc(t)}</p>`, offre = (n, P, qui = 'moi') => `<p class="of ${qui}"><b>${euro(n)}</b> <s>${euro(P)}</s></p>`, note = t => `<small>${t}</small>`;

function favoris(a) {
  if (!val('favActif')) return note('Le message aux favoris est éteint.');
  const B = bareme(); let r = 0; try { r = B ? globalThis.iceBareme(a.prix, { titre: a.titre }, B).remise : globalThis.iceRemise(a.prix, { unite: val('favUnite'), valeur: nb('favRemise'), arrondi: val('favArrondi'), plancher: a.plancher }).remise; } catch { /* réglage en cours de frappe */ }
  if (!r || r >= a.prix) return note(`${QUI} a mis ton article en favori`) + note('Avec ces réglages, pas de remise possible sur cet article : ICE n\'écrit pas.');
  return note(`${QUI} a mis ton article en favori`) + moi(remplir(val('favMessage'), { pseudo: QUI, prix: fmt(a.prix), remise: fmt(r) })) + (val('favOffre') ? offre(r, a.prix) : '');
}
function nego(a) {
  if (!val('negoAuto')) return offre(Math.round(a.prix * .6), a.prix, 'elle') + note('Négociation éteinte : ICE te laisse répondre.');
  const P = a.prix, B = bareme(); let min = 0; try { min = B ? globalThis.iceBareme(P, { titre: a.titre }, B).remise : 0; } catch { /* idem */ } min = Math.min(P, min || a.plancher || globalThis.iceMinPalier(P, S().negoBaisses));
  let h = '', O = Math.max(1, Math.round(P * .55)), mes = [], fin = false;
  for (let k = 0; k < 5 && !fin; k++) {
    const d = globalThis.iceNegocier({ prix: P, min, offre: O, mesOffres: mes, rythme: Number(val('negoRythme')), souplesse: nb('negoSouplesse') }); h += offre(O, P, 'elle');
    if (d.action === 'accepter') { h += note(val('autoAccepter') ? `Offre acceptée : ${euro(O)}` : 'ICE te prévient : tu acceptes sur Vinted.'); fin = true; }
    else if (d.action === 'contre' || d.action === 'dernier') { h += moi(remplir(val(d.action === 'contre' ? 'negoTexteContre' : 'negoTexteDernier'), { prix: fmt(d.prix), pseudo: QUI })) + offre(d.prix, P); mes.push(d.prix); O = d.action === 'dernier' ? d.prix : Math.min(d.prix - 1, Math.max(O + 1, Math.round((O + d.prix) / 2 - 1))); }
    else { h += moi(remplir(val('negoTexteRefus'), { prix: fmt(min), pseudo: QUI })); fin = true; }
  }
  if (val('relanceAuto') && mes.length) h += note(`Sans réponse après ${nb('relanceHeures') || 24} h`) + moi(remplir(val('relanceTexte'), { prix: fmt(mes.at(-1)), pseudo: QUI }));
  return h;
}
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
function apres() {
  let h = ''; const l = [...document.querySelectorAll('[data-liste="joursEnvoi"] .on')].map(b => Number(b.dataset.v)), suj = [...document.querySelectorAll('[data-liste="autoReponsesSujets"] .on')].map(b => b.dataset.v);
  h += elle('Bonjour, vous envoyez quand ?');
  if (val('autoReponses') && suj.includes('envoi') && l.length) { const d = new Date().getDay(), j = [1, 2, 3, 4, 5, 6, 7].map(n => (d + n) % 7).find(x => l.includes(x)); h += moi(`Bonjour ! J'envoie mes colis le ${JOURS[j]}.`) + note('ICE choisit les mots, avec tes jours d\'envoi.'); }
  else h += note('ICE te laisse répondre.');
  h += note('Article vendu') + (val('autoPostVente') ? moi(remplir(val('msgVente'), { pseudo: QUI })) : note('Merci après la vente : éteint.')) + note('Colis reçu, tout va bien') + (val('autoAvis') ? moi(remplir(val('msgAvis'), { pseudo: QUI })) : note('Demande d\'avis : éteinte.'));
  return h;
}
const FAIRE = { rgFav: favoris, rgNego: nego, rgMsgPlus: apres };
export function dessinerApercu() {
  const id = document.querySelector('#settings > .rg-sec:not([hidden])')?.id, faire = !$('#tab-reglages').hidden && FAIRE[id], z = $('#apercu'); if (z.hidden !== !faire) z.hidden = !faire; document.body.classList.toggle('avec-apercu', !!faire); if (!faire) return;
  if (z.parentNode.id !== id) document.getElementById(id).append(z);
  const a = article(), h = `<div class="ap-h"><b>${QUI}</b></div><div class="ap-a">${a.img ? `<img src="${a.img}" alt="">` : '<i></i>'}<span>${esc(a.titre)}<b>${euro(a.prix)}</b></span></div><div class="ap-c">${faire(a)}</div>`;
  const t = z.querySelector('.ap-t'); if (t._h !== h) { t._h = h; t.innerHTML = h; const c = t.querySelector('.ap-c'); if (id === 'rgNego') c.scrollTop = c.scrollHeight; }
}
export function initApercu() {
  const z = document.createElement('aside'); z.id = 'apercu'; z.hidden = true; z.setAttribute('aria-label', 'Aperçu de la conversation'); z.innerHTML = '<div class="ap-t"></div><p>Aperçu avec tes réglages. Rien n\'est envoyé.</p>'; $('#rgFav').append(z);
  const s = $('#settings'); for (const e of ['input', 'change']) s.addEventListener(e, () => dessinerApercu()); s.addEventListener('click', () => setTimeout(dessinerApercu, 250));
}
