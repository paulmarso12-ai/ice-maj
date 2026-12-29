// Bouton « Aide », toujours en bas à gauche : comment faire ici, chercher une réponse, signaler un souci.
import { FAQ } from './v7/aide.js';
import { esc, toast } from './v7/ui.js';
const $ = s => document.querySelector(s), site = window.iceSite, vis = s => { const e = $(s); return !!e && !e.hidden && !!e.offsetParent; };
const IC = d => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = { aide: IC('<circle cx="12" cy="12" r="8.5"/><path d="M9.8 9.7a2.3 2.3 0 1 1 3.3 2.1c-.8.4-1.1.9-1.1 1.7M12 16.3v.1"/>'), comment: IC('<path d="M5 4.5h11a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2v-13z"/><path d="M9 9h5M9 12.5h5"/>'), cherche: IC('<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5 20 20"/>'), souci: IC('<path d="M12 4.5 20.5 19h-17L12 4.5z"/><path d="M12 10v4M12 16.5v.1"/>') };

// Ce qu'on explique dépend de l'écran affiché
const ICI = [
  ['#prepBar', 'Préparer ton lot', ['Réponds à « C\'est pour qui ? ». Le reste est facultatif.', 'Les chiffres sur les photos montrent où commence chaque article.', 'Clique « Écrire les annonces ». Si une réponse manque, l\'écriture part dès que tu la donnes.']],
  ['#bigDrop', 'Ajouter tes photos', ['Glisse le dossier de tout ton lot, ou clique « Mon téléphone ».', 'Compte environ 4 photos par article : face, dos, étiquette, détail.', 'Garde les photos d\'un même article à la suite. ICE les range tout seul.']],
  ['#groupes', 'Corriger les photos par article', ['Coche des photos, puis « Déplacer ici » sur le bon article.', 'Passe entre deux photos et clique « Couper ici » si deux articles sont mélangés.', 'ICE te propose ensuite de réécrire les annonces qui ont changé.']],
  ['#tableau', 'Finir ton lot', ['Clique « Vérifier » : ICE pose toutes ses questions à la suite.', 'Prix, titre, taille et état se changent directement dans le tableau.', 'Coche plusieurs annonces pour les changer d\'un coup.', 'Clique « Publier ». Laisse Chrome ouvert, ICE s\'occupe du reste.']],
  ['#rgPourToi,#rgNego,#rgFav,#rgMsgPlus,#rgAuto', 'Tes messages', ['« À toi de répondre » montre les acheteurs qu\'ICE te laisse.', 'Dans « Négociation », choisis jusqu\'où ICE peut baisser.', 'Rien ne part tout seul tant que tu ne l\'as pas allumé.']],
  ['#tab-accueil', 'Ton accueil', ['Fixe ton objectif du mois : le glaçon se remplit à chaque vente.', '« À faire » t\'emmène directement au bon endroit.', '« Finances » montre tes ventes, ton bénéfice et ton stock.']],
  ['#tab-journal', 'Ton journal', ['« À venir » : ce qu\'ICE va publier, écrire ou republier.', '« Passé » : tout ce qu\'il a fait, jour par jour.']],
  ['#tab-suivi', 'Tes ventes', ['Tes ventes Vinted arrivent ici toutes seules.', 'Clique « coût ? » et tape ce que l\'article t\'a coûté : ton bénéfice s\'affiche.', 'Pour un lot, note son prix et son nombre d\'articles une seule fois.']],
  ['#tab-reglages', 'Tes réglages', ['Choisis une rubrique à gauche.', 'Tout s\'enregistre tout seul.']],
];
const DEFAUT = ['Commencer', ['Clique « Nouveau lot » et ajoute tes photos.', 'Réponds à une question, ICE écrit les annonces.', 'Vérifie, puis publie.']];
const etapes = () => { const x = ICI.find(([s]) => s.split(',').some(vis)); return x ? x.slice(1) : DEFAUT; };

const erreurs = [];
const noter = t => { const m = String(t || '').slice(0, 200); if (m && erreurs.at(-1) !== m) { erreurs.push(m); if (erreurs.length > 5) erreurs.shift(); } };
addEventListener('error', e => noter(e.message)); addEventListener('unhandledrejection', e => noter(e.reason?.message || e.reason));
const net = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const trouver = q => { const m = net(q).split(/\s+/).filter(x => x.length > 2); if (!m.length) return FAQ.slice(0, 5); return FAQ.map(f => [m.reduce((s, x) => s + (net(f[0]).includes(x) ? 3 : 0) + (net(f[1]).includes(x) ? 1 : 0), 0), f]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(x => x[1]); };

export function initAidePanneau() {
  const b = document.createElement('button'); b.type = 'button'; b.id = 'aideBtn'; b.innerHTML = I.aide + '<span>Aide</span>'; b.setAttribute('aria-expanded', 'false');
  const p = document.createElement('div'); p.id = 'aidePan'; p.hidden = true; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Aide');
  document.body.append(b, p);
  const fermer = () => { if (p.hidden) return; p.hidden = true; b.setAttribute('aria-expanded', 'false'); };
  const cadre = (t, h, retour = true) => { p.innerHTML = `<div class="ap-h">${retour ? '<button type="button" data-r aria-label="Retour">‹</button>' : ''}<b>${t}</b><button type="button" data-x aria-label="Fermer">✕</button></div><div>${h}</div>`; };
  const menu = () => cadre('Aide', `<button type="button" data-v="comment">${I.comment}Comment faire</button><button type="button" data-v="bloque">${I.cherche}Je suis bloqué</button><button type="button" data-v="souci">${I.souci}Signaler un souci</button>`, false);
  const liste = q => trouver(q).map(([t, r]) => `<details><summary>${esc(t)}</summary><p>${esc(r)}</p></details>`).join('') || '<p>Rien trouvé. Essaie un autre mot, ou signale un souci.</p>';
  const vues = {
    comment: () => { const [t, l] = etapes(); cadre(esc(t), `<ol>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ol><button type="button" class="vf-lien" data-guide>Voir tout le guide</button>`); },
    bloque: () => { cadre('Je suis bloqué', `<input type="search" id="aideQ" placeholder="Ex. : bordereau, téléphone" aria-label="Chercher une réponse"><div id="aideR">${liste('')}</div>`); $('#aideQ').oninput = e => { $('#aideR').innerHTML = liste(e.target.value); }; $('#aideQ').focus(); },
    souci: () => { cadre('Signaler un souci', `<label for="aideT">Qu'est-ce qui ne va pas ?</label><textarea id="aideT" rows="4" placeholder="Ce que tu faisais, et ce qui s'est passé"></textarea><p>ICE ajoute ce qui aide à comprendre : ta version et les dernières erreurs. Ni tes annonces, ni tes messages.</p><button type="button" class="btn primary" data-copier>Copier le message</button>`); $('#aideT').focus(); },
  };
  b.onclick = e => { e.stopPropagation(); if (!p.hidden) return fermer(); menu(); p.hidden = false; b.setAttribute('aria-expanded', 'true'); };
  p.onclick = async e => {
    e.stopPropagation(); const d = e.target.closest('button')?.dataset; if (!d) return;
    if ('x' in d) { fermer(); b.focus(); } else if ('r' in d) menu(); else if (d.v) vues[d.v]();
    else if ('guide' in d) { fermer(); $('#popCompte [data-m="guide"]').click(); }
    else if ('copier' in d) {
      const t = `${$('#aideT').value.trim() || '(décris ton souci ici)'}\n\n---\nÉcran : ${etapes()[0]}\nExtension : ${site?.ext ? 'reliée' + (site.ext.version ? ` (${site.ext.version})` : '') : 'non reliée'}\nNavigateur : ${(navigator.userAgent.match(/Chrome\/\d+/) || ['autre'])[0]}, ${navigator.platform}\nErreurs : ${erreurs.join(' | ') || 'aucune'}`;
      try { await navigator.clipboard.writeText(t); toast('Copié. Colle-le dans #aide-et-bugs sur le Discord d\'ICE.'); fermer(); } catch { $('#aideT').value = t; $('#aideT').select(); toast('Copie le texte sélectionné (Cmd ou Ctrl + C).'); }
    }
  };
  document.addEventListener('click', fermer); addEventListener('hashchange', fermer);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !p.hidden) { e.preventDefault(); fermer(); b.focus(); } }, true);
}
