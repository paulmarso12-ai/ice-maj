// Site ICE : français (/app/) ou anglais (/app/en/, copie traduite faite par langue/outil.mjs). Chargé en premier, avant l'affichage.
(() => {
  const en = location.pathname.startsWith('/app/en/'), aller = l => location.replace((l === 'en' ? '/app/en/' : '/app/') + location.search + location.hash);
  let l = null; try { l = localStorage.getItem('ice-langue'); if (en && l !== 'en') localStorage.setItem('ice-langue', l = 'en'); } catch {}
  if (!en && l === 'en') { document.documentElement.style.visibility = 'hidden'; aller('en'); }
  window.iceLangue = { l: en ? 'en' : 'fr', changer: x => { try { localStorage.setItem('ice-langue', x); } catch {} if (x !== (en ? 'en' : 'fr')) aller(x); } };
})();
