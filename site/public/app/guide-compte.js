// « Ajouter un compte » : les quatre étapes, montrées l'une après l'autre (dessin animé en HTML et CSS, aucune vidéo à charger).
// Un clic sur une étape la montre ; pause au choix ; sans animation si l'ordinateur demande moins de mouvement.
const MAIN = '<svg class="gd-main" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 8-6 1.5L10 19z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const ICE = '<img src="/logo/favicon.svg" alt="">';
const fenetre = (adresse, corps, droite = '') => `<div class="gd-f"><div class="gd-b"><i></i><i></i><i></i><span>${adresse}</span>${droite}</div><div class="gd-p">${corps}</div></div>`;
const profil = (l, n = '') => `<em class="gd-av ${n}">${l}</em>`;
const ETAPES = [
  ['Ouvre un autre profil Chrome, connecté à ton autre compte Vinted.', () => fenetre('vinted.fr', '<div class="gd-cartes"><s></s><s></s><s></s></div>', profil('A', 'gd-cible')) + `<div class="gd-menu"><span>${profil('A')}<b>Ton profil</b></span><span class="gd-choix">${profil('B', 'b')}<b>Autre profil</b></span></div>`],
  ['Ajoute ICE dedans, puis ouvre ce site.', () => fenetre(location.host, `<div class="gd-ice">${ICE}<b>ICE</b><span class="gd-ok">ICE est ajouté</span></div>`, `<em class="gd-ext">${ICE}</em>${profil('B', 'b')}`)],
  ['Va dans Réglages, Comptes Vinted, et clique « J\'ai un code ».', () => fenetre(location.host, '<div class="gd-regl"><nav><span>Publication</span><span class="on">Comptes Vinted</span><span>Discord</span></nav><div><b>Ajouter un compte</b><span class="gd-btn gd-cible">J\'ai un code</span></div></div>', profil('B', 'b'))],
  ['Colle le code que tu copies ici.', () => fenetre(location.host, '<div class="gd-code"><b>Relier ce compte</b><span class="gd-champ"><u>••••••••••••••••</u></span><span class="gd-btn p gd-cible">Relier</span></div><div class="gd-fin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><b>Compte relié</b></div>', profil('B', 'b'))],
];
const DUREE = 4600;
export const guide = () => `<div class="gd"><div class="gd-s" aria-hidden="true"></div><button type="button" class="gd-pp" aria-label="Pause"></button></div><ol class="etapes gd-l">${ETAPES.map(([t], i) => `<li><button type="button" data-g="${i}">${t}</button></li>`).join('')}</ol>`;
export function lancerGuide(v) {
  const scene = v.$('.gd-s'), pp = v.$('.gd-pp'), calme = matchMedia('(prefers-reduced-motion: reduce)').matches; let i = 0, joue = !calme, t = 0;
  const montrer = n => {
    clearTimeout(t); if (!v.isConnected) return; i = n % ETAPES.length;
    scene.innerHTML = `<div class="gd-v gd-${i + 1}">${ETAPES[i][1]()}${MAIN}</div>`;
    v.$$('.gd-l button').forEach((b, k) => { b.classList.toggle('on', k === i); k === i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); });
    v.$('.gd').classList.toggle('arret', !joue && !calme); pp.setAttribute('aria-label', joue ? 'Pause' : 'Lecture');
    if (joue) t = setTimeout(() => montrer(i + 1), DUREE);
  };
  pp.hidden = calme; pp.onclick = () => { joue = !joue; joue ? montrer(i) : (clearTimeout(t), v.$('.gd').classList.add('arret'), pp.setAttribute('aria-label', 'Lecture')); };
  // un clic sur une étape la rejoue et s'y arrête : la personne la suit dans son autre Chrome
  v.$$('.gd-l button').forEach(b => b.onclick = () => { joue = false; montrer(Number(b.dataset.g)); v.$('.gd').classList.remove('arret'); if (!calme) t = setTimeout(() => v.$('.gd').classList.add('arret'), DUREE - 600); });
  montrer(0);
}
