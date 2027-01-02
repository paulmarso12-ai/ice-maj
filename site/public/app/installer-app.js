// « Installer l'app » : ICE s'ouvre dans sa propre fenêtre, avec son icône. Chrome et Edge le proposent (beforeinstallprompt) ;
// sur iPhone et iPad il n'y a pas de bouton possible, ICE dit où appuyer. Ailleurs, ou déjà installé : rien ne s'affiche.
import { modal, toast } from './v7/ui.js';
let invite = null;
const ouvert = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const peut = () => !ouvert() && (!!invite || iphone());
const maj = () => document.body.classList.toggle('app-possible', peut());
export async function installerApp() {
  if (invite) { const e = invite; invite = null; await e.prompt(); return maj(); } // une proposition ne sert qu'une fois : après un refus, la ligne revient quand Chrome propose à nouveau
  if (iphone()) modal({ titre: 'Installer l\'app', classe: 'petite', corps: '<ol class="etapes"><li>Ouvre ICE dans Safari.</li><li>Appuie sur le bouton Partager.</li><li>Choisis « Sur l\'écran d\'accueil », puis « Ajouter ».</li></ol>' });
}
export function initInstallerApp() {
  const prendre = e => { invite = e; maj(); };
  if (window.iceInvite) prendre(window.iceInvite); // arrivé avant le chargement de ce fichier (langue.js le garde)
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prendre(e); });
  addEventListener('appinstalled', () => { invite = null; maj(); toast('ICE est installé. Tu le trouves avec tes autres applications.'); });
  maj();
}
