// Site ICE : photo portée. Tout est déjà choisi d'après la fiche ; la personne corrige d'un clic, voit le résultat, puis garde ou non.
// Rien n'est écrit sur l'annonce avant « Garder ». Le fond choisi sert aussi aux annonces suivantes.
import { C, S, photosDe, sauver } from './v7/etat.js';
import { esc, modal, plur, toast } from './v7/ui.js';
import { garder } from './v7/articles.js';
import { optionsPortee, CHOIX_PORTEE, decorChoisi, lieuPropre, creerPortee, phraseRates } from './lib/ai.js';
import { etatServeur, photosParGemini, GEMINI_SITE } from './lib/serveur.js';
import { voiesPhotos } from './v7/photos.js';
const COTES = { face: 'Devant', dos: 'Dos' };
const X = () => C.ctx, NOMS = { cote: 'Côté', personne: 'Qui', carrure: 'Carrure', age: 'Âge', decor: 'Fond' };

// Renvoie false quand l'IA d'ICE ne peut pas la faire maintenant : l'ancienne fenêtre prend le relais
const coteDe = p => (COTES[p.vue] ? p.vue : ''); // '' : ICE n'est pas sûr, la personne choisit
export function ouvrirPortee(it) {
  const st = S(), srv = X().modeIA?.(st) === 'serveur', reste = srv ? X().restePhotos?.() : null;
  if (srv ? reste && !reste.n : !(st.geminiKey || '').trim()) return false;
  const orig = X().originauxDe?.(it) || photosDe(it).filter(p => !p.generated);
  if (!orig.length) { toast('Ajoute d\'abord une photo à cette annonce.'); return true; }
  const prop = optionsPortee(st, { ...it, portee: {} }), seul = prop.enfant || prop.sansPersonne, g = st.imageOptions?.portee || {};
  const choix = { ...Object.fromEntries(['personne', 'carrure', 'age'].map(k => [k, it.portee?.[k] || prop[k]])), decor: decorChoisi(g.decor), decorTexte: g.decorTexte || '' };
  let photo = orig.find(p => p.vue === 'face') || orig[0]; choix.cote = coteDe(photo); let blob = null, ferme = false;
  const urls = [], url = b => { const u = URL.createObjectURL(b); urls.push(u); return u; };
  const v = modal({ titre: 'Photo portée', classe: 'portee', corps: '<div id="poC"></div>', pied: '<span class="po-r"></span><span class="po-b"></span>', onClose: () => { ferme = true; urls.forEach(u => URL.revokeObjectURL(u)); } });
  const boutons = l => v.$('.po-b').replaceChildren(...l.map(([nom, fn, principal]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn' + (principal ? ' primary' : ''); b.textContent = nom; b.onclick = fn; return b; }));
  const restant = () => { const r = srv ? X().restePhotos?.() : null; v.$('.po-r').textContent = r ? `Il te reste ${plur(r.n, 'photo')} aujourd'hui` : ''; };

  function choisir() {
    blob = null;
    const vignettes = orig.length > 1 ? `<div class="po-ph">${orig.map(p => `<button type="button" data-id="${esc(p.id)}" aria-label="Choisir cette photo"><img src="${X().thumbUrl(p)}" alt=""></button>`).join('')}</div>` : '';
    const ligne = k => `<div class="po-l"><span>${NOMS[k]}</span><div class="chips one" data-o="${k}" role="group" aria-label="${NOMS[k]}">${Object.entries(k === 'cote' ? COTES : CHOIX_PORTEE[k]).map(([x, nom]) => `<button type="button" data-v="${x}">${esc(nom)}</button>`).join('')}</div></div>`;
    const note = seul ? `${prop.enfant ? 'Vêtement d\'enfant' : 'Sous-vêtement ou maillot'} : ICE le montre sur un cintre, sans personne.` : prop.inconnu && !choix.personne ? 'Homme ou femme ? ICE ne le sait pas pour cet article : choisis.' : `Choisi d'après la fiche (${esc(prop.raison)}).`;
    v.$('#poC').innerHTML = vignettes + Object.keys(NOMS).filter(k => k === 'decor' || k === 'cote' || !seul).map(ligne).join('') + `<input id="poLieu" maxlength="40" placeholder="Ex. : café, jardin" aria-label="Le fond, en 2 ou 3 mots"><p class="po-n">${note}</p>${photosParGemini(S()) ? voiesPhotos() : ''}`;
    const lieu = v.$('#poLieu'); lieu.value = choix.decorTexte;
    lieu.oninput = () => { choix.decorTexte = lieu.value; maj(); };
    lieu.onkeydown = e => { if (e.key === 'Enter' && lieuPropre(lieu.value)) creer(); };
    v.$('#poC').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.id) { photo = orig.find(p => p.id === b.dataset.id); choix.cote = coteDe(photo); } else choix[b.parentNode.dataset.o] = b.dataset.v;
      maj(); if (b.dataset.v === 'autre') lieu.focus();
    };
    boutons([['Créer la photo', creer, true]]); restant(); maj();
    X().assurerVues?.(it).then(lu => { if (lu && !ferme && !choix.cote && v.$('[data-o="cote"]')) { choix.cote = coteDe(photo); maj(); } }).catch(() => {});
  }
  function maj() {
    const allumer = (b, o) => { b.classList.toggle('on', o); b.setAttribute('aria-pressed', o); };
    v.$$('[data-o] button').forEach(b => allumer(b, choix[b.parentNode.dataset.o] === b.dataset.v));
    v.$$('.po-ph button').forEach(b => allumer(b, b.dataset.id === photo.id));
    v.$('#poLieu').hidden = choix.decor !== 'autre';
    v.$('.po-b .primary').disabled = !choix.cote || (!seul && !choix.personne) || choix.decor === 'autre' && !lieuPropre(choix.decorTexte);
  }
  async function creer() {
    const decorTexte = lieuPropre(choix.decorTexte), io = S().imageOptions || {};
    v.$('#poC').onclick = null; v.$('.po-r').textContent = ''; boutons([]);
    v.$('#poC').innerHTML = `<div class="po-av"><figure><img src="${url(photo.blob)}" alt=""><figcaption>Avant</figcaption></figure><figure><div class="po-att" role="status">${photosParGemini(S()) ? 'Dans Gemini, clique « Envoyer », puis « Ajouter dans ICE » sur la photo.' : 'ICE crée la photo…'}</div><figcaption>Après</figcaption></figure></div>`;
    try {
      await sauver({ imageOptions: { ...io, portee: { ...(io.portee || {}), decor: choix.decor, decorTexte } } });
      if (photo.vue !== choix.cote) { photo.vue = choix.cote; photo.vueSrc = 'main'; delete photo.vueDoute; delete photo.vueIndice; await X().db.put('photos', photo); }
      const r = await creerPortee(S(), photo.blob, { genre: it.fields.genre || it.fields.categorie, vue: X().vueOf(it, photo), options: optionsPortee(S(), it, choix), onEtape: () => { const a = v.$('.po-att'); if (a) a.textContent = 'Pas assez bien, ICE la refait…'; } });
      if (srv && !photosParGemini(S())) await etatServeur(S(), { frais: true }).catch(() => {});
      if (ferme) return;
      blob = r.blob; const i = new Image(); i.alt = 'La photo portée'; i.src = url(blob); v.$('.po-att').replaceWith(i); restant();
      if (r.rates.length) { const n = document.createElement('p'); n.className = 'po-n'; n.setAttribute('role', 'alert'); n.textContent = `Regarde-la bien : ${phraseRates(r.rates)}.`; v.$('#poC').append(n); }
      boutons([['Annuler', () => v.fermer()], ['Refaire', choisir], ['Garder', prendre, true]]);
    } catch (e) { if (ferme) return; choisir();
      if (e.code !== 'connexion') return toast(esc(String(e.message || e)), { ms: 9000 });
      const n = document.createElement('p'); n.className = 'po-n po-co'; n.setAttribute('role', 'alert'); n.innerHTML = `Connecte-toi à Gemini avec ton compte Google, puis reviens ici. <a href="${GEMINI_SITE}" target="_blank" rel="noopener">Ouvrir Gemini</a>`; v.$('#poC').prepend(n);
    }
  }
  async function prendre() {
    const b = blob, diff = Object.fromEntries(['personne', 'carrure', 'age'].filter(k => !seul && choix[k] && choix[k] !== prop[k]).map(k => [k, choix[k]])); v.fermer();
    if (Object.keys(diff).length || it.portee) { it.portee = diff; await garder('items', it); }
    await X().busy(null, () => X().photoTool('portee', photo, document.querySelector(`.fp[data-pid="${CSS.escape(photo.id)}"]`) || document.createElement('div'), b));
  }
  choisir(); return true;
}
