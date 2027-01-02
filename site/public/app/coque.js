// Site ICE : barre du haut, menus, état du lien avec l'extension, fenêtre d'installation.
import { initComptesToken } from './comptes-token.js';
import { initPrets } from './prets.js';
import { initComptes, dessinerChoix } from './comptes.js';
import { initProxy } from './proxy.js';
import { ouvrirDiscussions, initDiscussions, discussionsPretes } from './discussions.js';
import { modal, toast } from './v7/ui.js';
import { icone } from './v7/reglages.js';
import { initPreparer, majPreparer } from './preparer.js';
import { initPortees, remettreLot, photosIADuLot, demanderPhotos } from './portees.js';
import { initDoubles, ouvrirDoubles } from './doubles.js';
import { initAidePanneau } from './aide-panneau.js';
import { initArgent, dessinerArgent, aDesVentes } from './argent.js';
import { initJournal, dessinerJournal } from './journal.js';
import { initApercu, dessinerApercu } from './apercu.js';
import { initApi, ouvrirApi, apiPrete } from './api.js';
import { initDiscord, ouvrirDiscord, discordPret } from './discord.js';
import { initStock, ouvrirStock, stockPret } from './stock.js';
import { initMiseAJour } from './mise-a-jour.js';
import { ouvrirAchats } from './achats.js';
import { lotActuel } from './v7/etat.js';
import { initPassage } from './passage.js';
import { voirCredit } from './credit.js';
import { installerApp, initInstallerApp } from './installer-app.js';
import { initRecuperer } from './recuperer.js';
import { initDressing, ouvrirDressing, ouvrirEnvoyer, auMoins } from './dressing.js';
import { ouvrirPrix, majPrix } from './prix-vendus.js';
const depart = location.hash, site = window.iceSite, $ = s => document.querySelector(s);
const ZIP = 'https://raw.githubusercontent.com/paulmarso12-ai/ice-maj/main/ice-vinted.zip';
// Quand Google aura accepté ICE : mettre ici l'adresse du Chrome Web Store, et tous les boutons « Installer » y mènent
const STORE = '';
const TR = {
  templates: '<rect x="4" y="4" width="16" height="5" rx="1.5"/><path d="M4 13.5h16M4 18.5h10"/>',
  appris: '<path d="M5 4.5h11a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2v-13z"/><path d="M9 9h5M9 12.5h5"/>',
  compte: '<circle cx="12" cy="8.5" r="3.7"/><path d="M4.8 19.5c1-3.6 3.8-5.3 7.2-5.3s6.2 1.7 7.2 5.3"/>',
};
TR.api = '<path d="M8.5 8 4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13"/>';
const NAV = {
  accueil: '<path d="M4 11 12 4.5 20 11v8.5h-5.5V14h-5v5.5H4z"/>', lots: '<path d="M4 8.5 12 4.5l8 4v7l-8 4-8-4z"/><path d="M4 8.5l8 4 8-4M12 12.5v7"/>',
  dressing: '<path d="M12 8.5V7a2 2 0 1 1 2-2M12 8.5 3.5 15.5h17z"/><path d="M6.5 15.5v4h11v-4"/>', envoyer: '<path d="M3.5 6.5h10.5v10H3.5zM14 10h3.5l3 3.2v3.3H14"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  prix: '<path d="M12 4.5h7.5V12l-8 8L4 12.5z"/><circle cx="15.8" cy="8.2" r="1.3"/>',
  suivi: '<path d="M5 19.5V11M12 19.5v-15M19 19.5V8"/>', messages: '<path d="M4.5 5.5h15v10.5H11l-4 3.5V16H4.5z"/>',
  journal: '<rect x="4.5" y="5.5" width="15" height="14" rx="2"/><path d="M4.5 10h15M8.5 3.5v4M15.5 3.5v4"/>', recap: '<path d="M4.5 16.5 9.5 11l3.5 3.5 6.5-7.5"/><path d="M15 7h4.5v4.5"/>',
  reglages: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
};
const trait = d => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const onglet = h => () => { $('#brand').click(); $(`#htabs [data-h="${h}"]`).click(); };
const section = t => () => $(`nav button[data-tab="${t}"]`).click();
const reglage = id => () => { section('reglages')(); $(`#rgNav a[data-go="${id}"]`)?.click(); };
// Les pages du menu ; sur téléphone, celles de RANGE et de COMPTE sont rangées sous le compte
const HAUT = [['accueil', 'Accueil', () => { section('accueil')(); history.replaceState(null, '', '#accueil'); dessinerArgent(); }], ['lots', 'Mes lots', onglet('lots')], ['dressing', 'Mon dressing', () => { section('dressing')(); ouvrirDressing(); }], ['envoyer', 'À envoyer', () => { section('envoyer')(); ouvrirEnvoyer(); }], ['suivi', 'Ventes', () => { section('suivi')(); dessinerArgent(); }], ['prix', 'Prix', () => { section('prix')(); ouvrirPrix(); }], ['messages', 'Messages', () => discussionsPretes() ? voirDiscussions() : reglage('rgPourToi')()]];
const voirDiscussions = () => { section('discussions')(); ouvrirDiscussions(); };
const RANGE = ['dressing', 'envoyer', 'prix'];
const COMPTE = [
  ...HAUT.filter(x => RANGE.includes(x[0])),
  ['reglages', 'Réglages', () => COTE.reglages[0][1][0][3]()],
  ['journal', 'Journal', () => { section('journal')(); dessinerJournal(); }],
  ['recap', 'Récap', onglet('recap')],
  ['credit', 'Crédit Google', voirCredit],
  ['guide', 'Aide', onglet('guide')],
  ['installer', 'Installer l\'app', installerApp],
  ['theme', '', () => $('#themeBtn').click()],
];
// Le menu de gauche des Réglages et des Messages
const COTE = {
  reglages: [
    ['Écriture', [['templates', 'Modèles d\'annonce', trait(TR.templates), onglet('templates')], ['appris', 'Tes habitudes', trait(TR.appris), onglet('appris')], ['rgStyle', 'Style d\'écriture', icone('style'), reglage('rgStyle')]]],
    ['Photos', [['rgLit', 'Photos et étiquettes', icone('photos'), reglage('rgLit')], ['rgPhotos', 'Après l\'import', icone('ia'), reglage('rgPhotos')], ['rgTel', 'Téléphone', icone('tel'), reglage('rgTel')]]],
    ['Publier', [['rgPub', 'Publication', icone('pub'), reglage('rgPub')], ['rgRepost', 'Republication', icone('republier'), reglage('rgRepost')], ['stock', 'Stock automatique', icone('pub'), () => { section('stock')(); ouvrirStock(); }]]],
    ['Compte', [['comptes', 'Comptes Vinted', trait(TR.compte), section('comptes')], ['rgGen', 'Général', icone('compte'), reglage('rgGen')], ['rgSauve', 'Sauvegarde', icone('sauve'), reglage('rgSauve')], ['discord', 'Discord', trait(NAV.messages), () => { section('discord')(); ouvrirDiscord(); }], ['api', 'API', trait(TR.api), () => { section('api')(); ouvrirApi(); }]]],
  ],
  messages: [['', [['discussions', 'Discussions', trait(NAV.messages), voirDiscussions], ['rgPourToi', 'À toi de répondre', icone('msg'), reglage('rgPourToi')], ['rgNego', 'Négociation', icone('republier'), reglage('rgNego')], ['rgFav', 'Favoris', icone('fav'), reglage('rgFav')], ['rgMsgPlus', 'Merci et questions', icone('msg'), reglage('rgMsgPlus')], ['rgAuto', 'Horaires et limites', icone('auto'), reglage('rgAuto')]]]],
};
// Tout ce qui n'est pas l'étape suivante d'un lot
const LOT = [
  ['Ajouter un dossier', () => $('#pickDir').click()],
  ['Ajouter des photos', () => $('#pickFiles').click()],
  ['Depuis mon téléphone', () => $('#btnTel').click()],
  ['|'],
  ['Photos mal rangées ?', () => $('#lotTabs [data-v="groupes"]').click()],
  ['Modifier plusieurs annonces', () => $('#btnDisle').click()],
  ['Faire des photos portées', () => demanderPhotos('oui')],
  ['Améliorer mes photos', () => demanderPhotos('ameliorer')],
  ['Photos en double', () => ouvrirDoubles(lotActuel()?.id)],
  ['Remettre mes photos d\'origine', () => remettreLot(lotActuel()?.id)],
  ['Ce que j\'ai payé', () => ouvrirAchats(lotActuel()?.id)],
  ['Réglages du lot', () => { document.body.classList.add('lot-options'); $('#lotQ').open = true; $('#lotInfos').open = true; scrollTo(0, 0); }],
];
const lignes = (liste, attr) => liste.map((x, i) => x[0] === '|' ? '<hr>' : `<button type="button" role="menuitem" data-i="${i}"${attr ? ` data-m="${x[0]}"` : ''}>${attr ? x[1] : x[0]}</button>`).join('');

// Un bouton qui ouvre une petite liste : clic dehors ou Échap pour fermer
function deroulant(btn, pop, avant) {
  const ouvrir = o => { if (o) avant?.(); pop.hidden = !o; btn.setAttribute('aria-expanded', String(o)); };
  btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false'); pop.setAttribute('role', 'menu'); pop.hidden = true;
  btn.addEventListener('click', () => ouvrir(pop.hidden));
  document.addEventListener('click', e => { if (!pop.hidden && !btn.contains(e.target) && !pop.contains(e.target)) ouvrir(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) { ouvrir(false); btn.focus(); } });
  pop.addEventListener('click', e => { if (e.target.closest('button')) ouvrir(false); });
}

function actif() {
  const vue = [...document.querySelectorAll('main > section')].find(s => !s.hidden)?.id.slice(4);
  if (vue === 'reglages') return /^rg(PourToi|Nego|Fav|Auto|MsgPlus)$/.test([...document.querySelectorAll('#settings > .rg-sec')].find(s => !s.hidden)?.id || '') ? 'messages' : 'reglages';
  if (vue !== 'annonces') return vue;
  if (!$('#vLot').hidden) return 'lots';
  return { hRecap: 'recap', hGuide: 'guide', hTemplates: 'templates', hAppris: 'appris' }[['hRecap', 'hGuide', 'hTemplates', 'hAppris'].find(i => !$('#' + i).hidden)] || 'lots';
}
const rubrique = () => document.querySelector('#settings > .rg-sec:not([hidden])')?.id || '';
const marquer = () => {
  const a = actif(), cote = a === 'messages' || a === 'discussions' ? 'messages' : ['reglages', 'templates', 'appris', 'comptes', 'api', 'discord', 'stock'].includes(a) ? 'reglages' : '';
  const ou = a === 'messages' || a === 'reglages' ? rubrique() : a, haut = cote || a;
  if (document.body.dataset.ecran !== a) document.body.dataset.ecran = a;
  const nav = $('#cote');
  const etat = cote + [apiPrete(), discordPret(), stockPret()].map(Number).join(''); if (nav.dataset.e !== etat) { nav.dataset.e = etat; nav.dataset.c = cote; nav.hidden = !cote; nav.innerHTML = cote ? `<h2>${cote === 'messages' ? 'Messages' : 'Réglages'}</h2>` + COTE[cote].map(([g, l]) => (g ? `<h3>${g}</h3>` : '') + l.filter(([id]) => (id !== 'discussions' || discussionsPretes()) && (id !== 'api' || apiPrete()) && (id !== 'discord' || discordPret()) && (id !== 'stock' || stockPret())).map(([id, nom, ic]) => `<button type="button" data-c="${id}">${ic}<span>${nom}</span></button>`).join('')).join('') : ''; document.body.classList.toggle('avec-cote', !!cote); }
  nav.querySelectorAll('[data-c]').forEach(b => allumer(b, b.dataset.c === ou));
  if ($('#vLot').hidden) document.body.classList.remove('lot-options');
  document.querySelectorAll('[data-m]').forEach(b => allumer(b, b.dataset.m === haut));
  majPreparer(); dessinerApercu(); dessinerChoix(); majPrix();
};
const allumer = (b, o) => { b.classList.toggle('on', o); o ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); };

const langues = () => `<span class="lg" role="group" aria-label="Langue">${[['fr', 'FR', 'Français'], ['en', 'EN', 'English']].map(([k, t, n]) => `<button type="button" data-lg="${k}" lang="${k}" title="${n}" aria-pressed="${window.iceLangue?.l === k}">${t}</button>`).join('')}</span>`;
export function initCoque() {
  const m = document.createElement('div'); m.id = 'menuSite';
  m.innerHTML = HAUT.map(([id, nom], i) => `<button type="button" class="lien${RANGE.includes(id) ? ' plus-nav' : ''}" data-m="${id}" data-i="${i}">${trait(NAV[id])}<span>${nom}</span></button>`).join('')
    + ['journal', 'recap', 'reglages'].map((id, k) => { const i = COMPTE.findIndex(x => x[0] === id); return `<button type="button" class="lien plus-nav${k ? '' : ' sep'}" data-m="${id}" data-i="${i}">${trait(NAV[id])}<span>${COMPTE[i][1]}</span></button>`; }).join('')
    + `<span class="mc"><button type="button" id="btnCompte" aria-label="Mon compte">${trait(TR.compte)}</button>${langues()}<div id="popCompte" class="pop"><div id="lienExt"></div><hr>${lignes(COMPTE, true)}${langues()}<p class="ver-ice"></p></div></span><p class="ver-ice"></p>`;
  $('header .top-r').append(m);
  m.addEventListener('click', e => { const g = e.target.closest('[data-lg]'); if (g) return window.iceLangue?.changer(g.dataset.lg); const b = e.target.closest('[data-i]'); if (!b) return; [...HAUT, ...COMPTE].find(x => x[0] === b.dataset.m)[2](); if (b.dataset.m !== 'theme') scrollTo(0, 0); marquer(); });
  deroulant($('#btnCompte'), $('#popCompte'), () => { $('#popCompte [data-m="theme"]').textContent = document.documentElement.dataset.theme === 'clair' ? 'Mode sombre' : 'Mode clair'; });
  const l = document.createElement('span'); l.className = 'mc';
  l.innerHTML = `<button type="button" class="btn" id="btnLotPlus" aria-label="Autres actions du lot">⋯</button><div class="pop">${lignes(LOT)}</div>`;
  const fin = document.createElement('button'); fin.type = 'button'; fin.className = 'btn primary'; fin.id = 'btnOptFin'; fin.textContent = 'Terminé'; fin.onclick = () => { document.body.classList.remove('lot-options'); scrollTo(0, 0); };
  $('.lotactions').append(l, fin);
  l.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) LOT[b.dataset.i][1](); });
  deroulant(l.firstChild, l.lastChild, () => { [...l.querySelectorAll('[data-i]')].find(b => /d'origine|original photos/.test(b.textContent)).hidden = !photosIADuLot(lotActuel()?.id).length; });
  const n = document.createElement('nav'); n.id = 'cote'; n.setAttribute('aria-label', 'Rubriques'); $('main').prepend(n);
  n.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; COTE[n.dataset.c].flatMap(x => x[1]).find(x => x[0] === b.dataset.c)[3](); scrollTo(0, 0); marquer(); });
  comptes(); initPreparer(); initPrets(); initPortees(); initDoubles(); initAidePanneau(); initArgent(); initJournal(); initApercu(); initMiseAJour(); initDressing(); initDiscussions(); initComptes(); initComptesToken($('#mesComptes') || $('#carteCompte')); initInstallerApp(); initProxy(); initApi(); initDiscord(); initStock(); addEventListener('ice-api', marquer); initRecuperer().catch(console.error); initPassage().catch(console.error);
  new MutationObserver(m => { if (m.some(x => !x.target.closest('#choixCompte,#mesComptes,#cote,#lotQ,#uploadBar,#apercu'))) marquer(); }).observe($('main'), { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  marquer(); etatLien(); if (site.ext) suivreProfil();
  addEventListener('ice-installer', installer);
  // adresses ouvertes par l'extension : notifications et première installation
  const aller = (h = location.hash) => { if (h === '#installer') return installer(); if (h === '#messages') { reglage('rgPourToi')(); return marquer(); } const m = { '#bienvenue': 'lots', '#dressing': 'dressing', '#envoyer': 'envoyer' }[h]; if (m) HAUT.find(x => x[0] === m)[2](); };
  addEventListener('hashchange', () => aller()); depart === '#installer' ? installer() : aller(depart); if ((depart.length < 2 || depart === '#accueil') && aDesVentes()) HAUT[0][2]();
  document.body.classList.add('pret');
}

// Comptes Vinted : d'abord celui de ce navigateur ; la lecture des autres profils Chrome est rangée dessous
function comptes() {
  const t = $('#tab-comptes'), d = document.createElement('details'); d.className = 'exports'; d.innerHTML = '<summary>Mes autres comptes</summary>';
  d.append(...[...t.children].slice(1)); t.querySelector('h1').textContent = 'Comptes Vinted'; t.querySelector('.page-h p')?.remove();
  t.insertAdjacentHTML('beforeend', '<div class="rg-carte" id="carteCompte"></div><p class="muted">Vinted n\'accepte qu\'un compte à la fois par profil Chrome. Pour en ajouter un, crée un autre profil Chrome et ajoute ICE dedans.</p>'); t.append(d);
}
const ligneCompte = (titre, texte, ok, bouton) => { const r = document.createElement('div'); r.className = 'rg-r'; r.innerHTML = `<span class="rg-t"><b></b><small>${ok ? '<i class="pt ok"></i>' : ''}<span></span></small></span>`; r.querySelector('b').textContent = titre; r.querySelector('small > span').textContent = texte; if (bouton) r.append(bouton); return r; };

// Mode vacances et « À propos de toi ». Avant la 8.6.1, ICE sait seulement arrêter les vacances ; ensuite il prépare la page de Vinted et la personne enregistre.
const demande = m => chrome.runtime.sendMessage(m).catch(e => ({ ok: false, error: e.message }));
const refusVinted = r => r?.connecte === false ? 'Connecte-toi à Vinted dans l\'onglet ouvert, puis recommence ici.' : /onglet Vinted fermé/.test(r?.error || '') ? 'L\'onglet Vinted a été fermé. Rien n\'a changé.' : 'Ça n\'a pas marché. Fais-le sur Vinted.';
async function vacances() {
  if (!auMoins('8.4')) return; const r = await demande({ type: 'profilLire' }); if (!r?.ok) return; const guide = auMoins('8.6.1');
  const b = document.createElement(r.vacances || guide ? 'button' : 'a'); b.className = 'btn'; b.textContent = r.vacances ? 'Je suis de retour' : 'Partir en vacances';
  if (r.vacances) b.onclick = async () => { b.disabled = true; const x = await demande({ type: 'profilEcrire', vacances: false }); toast(x?.ok ? 'Tes annonces sont de nouveau visibles.' : 'Ça n\'a pas marché. Fais-le sur Vinted.'); vacances(); };
  else if (guide) b.onclick = async () => { b.disabled = true; const x = await demande({ type: 'profilEcrire', vacances: true }); b.disabled = false; if (x?.deja) vacances(); toast(!x?.ok ? refusVinted(x) : x.deja ? 'Tu es déjà en vacances sur Vinted.' : x.bloque ? 'Vinted ne te laisse pas partir en vacances pour l\'instant.' : x.coche === false ? 'Dans l\'onglet Vinted, coche « Mode vacances », puis clique « Enregistrer ».' : 'Dans l\'onglet Vinted, clique « Enregistrer » pour confirmer.'); };
  else { b.href = 'https://www.vinted.fr/settings/account'; b.target = '_blank'; b.rel = 'noopener'; }
  const l = ligneCompte('Mode vacances', r.vacances ? 'Activé : tes annonces sont cachées sur Vinted.' : 'Éteint : tes annonces sont visibles.', !r.vacances, b); l.id = 'vacances'; const lignes = [l];
  if (guide && typeof r.description === 'string') { const m = document.createElement('button'); m.className = 'btn'; m.textContent = 'Modifier'; m.onclick = () => aPropos(r.description); const d = r.description.replace(/\s+/g, ' ').trim(), q = ligneCompte('À propos de toi', d ? d.slice(0, 90) + (d.length > 90 ? '…' : '') : 'Vide pour l\'instant.', false, m); q.id = 'aPropos'; lignes.push(q); }
  $('#vacances')?.remove(); $('#aPropos')?.remove(); $('#carteCompte').append(...lignes);
}
function aPropos(texte) {
  const v = modal({ titre: 'À propos de toi', classe: 'petite', corps: '<p>Ce texte s\'affiche sur ton profil Vinted.</p><textarea id="apT" rows="8" maxlength="2000" aria-label="À propos de toi"></textarea>', pied: '<button type="button" class="btn primary" id="apO">Mettre à jour sur Vinted</button>' }), t = v.$('#apT'), o = v.$('#apO');
  t.value = texte; o.disabled = true; t.oninput = () => { o.disabled = t.value.trim() === texte.trim(); };
  o.onclick = async () => { o.disabled = true; const x = await demande({ type: 'profilEcrire', description: t.value }); if (!x?.ok) { o.disabled = false; return toast(refusVinted(x)); } v.fermer(); toast(x.deja ? 'C\'est déjà ce texte sur Vinted.' : x.ecrit === false ? 'Dans l\'onglet Vinted, écris ton texte, puis clique « Mettre à jour ».' : 'Dans l\'onglet Vinted, relis, puis clique « Mettre à jour ».'); };
}
// Vinted a enregistré : l'extension le note, la page se met à jour
const suivreProfil = () => chrome.storage.onChanged.addListener(ch => { const k = ch.compteVinted; if (k && k.newValue?.login !== k.oldValue?.login) etatLien(); const n = ch.profilVinted?.newValue; if (!n) return; vacances(); if (!n.deja) toast(n.quoi === 'description' ? 'Ton texte est à jour sur Vinted.' : n.vacances ? 'C\'est fait : tes annonces sont cachées pendant ton absence.' : 'Le mode vacances reste éteint.'); });
function etatLien() {
  const b = $('#lienExt'), rond = $('#btnCompte');
  if (site.ext) {
    chrome.runtime.sendMessage({ type: 'compteInfo' }).then(r => {
      const login = r?.compteVinted?.login;
      b.innerHTML = '<b></b><small><i class="pt ok"></i>Extension reliée</small>';
      b.querySelector('b').textContent = login ? '@' + login : 'Compte Vinted pas encore vu';
      if (login) { rond.textContent = login[0].toUpperCase(); rond.parentNode.dataset.nom = '@' + login; }
      const v = document.createElement('a'); v.className = 'btn'; v.href = 'https://www.vinted.fr/'; v.target = '_blank'; v.rel = 'noopener'; v.textContent = 'Ouvrir Vinted';
      $('#carteCompte').replaceChildren(login ? ligneCompte('@' + login, 'Connecté dans ce navigateur', true) : ligneCompte('Aucun compte vu', 'Ouvre Vinted et connecte-toi : ICE le reconnaît tout seul.', false, v), ligneCompte('Extension ICE', 'Reliée', true)); if (login) vacances();
    }).catch(() => {});
    return;
  }
  const deja = localStorage.getItem('ice-lie');
  b.innerHTML = `<button type="button" id="btnExt"><b>${deja ? 'Extension introuvable' : 'Installer l\'extension'}</b><small>${deja ? 'Tes annonces sont dedans' : 'Pour publier sur Vinted'}</small></button>`;
  const ajout = document.createElement('button'); ajout.type = 'button'; ajout.className = 'btn primary'; ajout.textContent = 'Installer'; ajout.onclick = installer;
  $('#carteCompte').replaceChildren(ligneCompte('Extension ICE', 'Elle publie tes annonces et envoie tes messages depuis ton Chrome.', false, ajout));
  $('#btnExt').onclick = installer; if (deja) rond.classList.add('alerte');
  if (deja) lienCoupe('L\'extension ICE n\'est pas active dans ce navigateur. Tes annonces y sont gardées : réactive-la puis recharge la page.'); else encadreInstaller();
}

let ouverte = false;
const mobile = () => navigator.userAgentData?.mobile || /iPhone|iPad|Android/i.test(navigator.userAgent);
const ETAPES = `<ol class="etapes"><li><a href="${ZIP}">Télécharge l'extension</a>, puis ouvre le fichier pour obtenir le dossier « ice-vinted ».</li>
    <li>Ouvre un nouvel onglet à l'adresse <b>chrome://extensions</b> <button type="button" class="btn sm" id="extAdr">Copier</button> et active « Mode développeur », en haut à droite.</li>
    <li>Clique « Charger l'extension non empaquetée » et choisis le dossier « ice-vinted ».</li>
    <li>Reviens ici et clique « C'est fait ». Rien de ce que tu as préparé n'est perdu.</li></ol>`;
function installer() {
  if (ouverte) return; if (site.ext) return toast('L\'extension ICE est déjà installée.'); ouverte = true;
  const tel = mobile(), v = modal({ titre: 'Installer l\'extension ICE', corps: tel ? `<p>L'extension s'installe sur un ordinateur, dans Chrome. Ouvre cette adresse sur ton ordinateur :</p><p><b>${location.host}</b></p>`
    : '<p>Elle met tes annonces en ligne depuis ton Chrome, où tu es déjà connecté à Vinted. ICE ne te demande jamais ton mot de passe.</p>' + (STORE ? '<p>Dans la page qui s\'ouvre, clique « Ajouter à Chrome », puis reviens ici.</p>' : ETAPES),
    pied: tel ? '<button type="button" class="btn primary" data-x>D\'accord</button>' : `<button type="button" class="btn${STORE ? '' : ' primary'}" id="extOk">C'est fait</button>${STORE ? `<a class="btn primary" href="${STORE}" target="_blank" rel="noopener">Ajouter à Chrome</a>` : ''}`, onClose: () => { ouverte = false; } });
  const clic = (s, fn) => { const b = v.$(s); if (b) b.onclick = fn; };
  clic('[data-x]', () => v.fermer()); clic('#extOk', () => { history.replaceState(null, '', '#bienvenue'); location.reload(); });
  clic('#extAdr', async e => { try { await navigator.clipboard.writeText('chrome://extensions'); e.target.textContent = 'Copié'; } catch { toast('Écris chrome://extensions dans la barre d\'adresse.'); } });
}
// Tant que l'extension n'est pas là : un encadré en haut de chaque page
function encadreInstaller() {
  const b = document.createElement('div'); b.id = 'installe';
  b.innerHTML = '<span><b>Il manque l\'extension ICE</b><small>C\'est elle qui publie sur Vinted et répond aux acheteurs. 2 minutes, une seule fois.</small></span><button type="button" class="btn primary">Installer l\'extension</button>';
  b.querySelector('button').onclick = installer; document.querySelector('header').after(b);
}

export function lienCoupe(texte) {
  let b = $('#lienCoupe');
  if (!b) { b = document.createElement('div'); b.id = 'lienCoupe'; b.setAttribute('role', 'alert'); b.innerHTML = '<span></span><button type="button" class="btn">Recharger</button>'; b.querySelector('button').onclick = () => location.reload(); document.querySelector('header').after(b); }
  b.querySelector('span').textContent = texte; document.body.classList.add('pret');
}
addEventListener('ice-lien', e => { if (e.detail.etat === 'revenu') return $('#lienCoupe')?.remove(); lienCoupe(e.detail.texte + (e.detail.etat === 'attente' ? '' : ' Recharge la page.')); });
