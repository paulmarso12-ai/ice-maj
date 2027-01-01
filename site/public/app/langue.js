// Site ICE : français (/app/) ou anglais (/app/en/, copie traduite faite par langue/outil.mjs). Chargé en premier, avant l'affichage.
(() => {
  const en = location.pathname.startsWith('/app/en/'), aller = l => location.replace((l === 'en' ? '/app/en/' : '/app/') + location.search + location.hash);
  let l = null; try { l = localStorage.getItem('ice-langue'); } catch {}
  if (l && (l === 'en') !== en) { document.documentElement.style.visibility = 'hidden'; aller(l); } // seul un clic sur FR ou EN est retenu (ouvrir un lien /app/en/ ne change rien pour la suite) ; le dernier choix gagne, aussi dans un onglet resté dans l'autre langue
  window.iceLangue = { l: en ? 'en' : 'fr', changer: x => { try { localStorage.setItem('ice-langue', x); } catch {} if (x !== (en ? 'en' : 'fr')) aller(x); } };
})();
