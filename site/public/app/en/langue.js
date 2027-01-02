// Site ICE : français (/app/) ou anglais (/app/en/, copie traduite faite par langue/outil.mjs). Chargé en premier, avant l'affichage.
(() => {
  const en = location.pathname.startsWith('/app/en/'), aller = l => location.replace((l === 'en' ? '/app/en/' : '/app/') + location.search + location.hash);
  let l = null; try { l = localStorage.getItem('ice-langue'); } catch {}
  if (l && (l === 'en') !== en) { document.documentElement.style.visibility = 'hidden'; aller(l); } // seul un clic sur FR ou EN est retenu (ouvrir un lien /app/en/ ne change rien pour la suite) ; le dernier choix gagne, aussi dans un onglet resté dans l'autre langue
  // Passage FR / EN : Chrome laisse l'écran d'avant affiché par-dessus (transition entre deux pages) jusqu'à ce que la nouvelle page soit prête, au même endroit et à la même hauteur.
  const tenir = () => { const s = document.createElement('style'); s.textContent = '@view-transition{navigation:auto}::view-transition{visibility:visible}::view-transition-group(root),::view-transition-new(root){animation:none}::view-transition-old(root){animation:ice-tenir 1.6s linear both;mix-blend-mode:normal;z-index:1}@keyframes ice-tenir{from,to{opacity:1}}'; document.head.append(s); };
  let passe = null, t = 0, vt = null; try { passe = JSON.parse(sessionStorage.getItem('ice-passe')); if (!l || (l === 'en') === en) sessionStorage.removeItem('ice-passe'); } catch {}
  const h = document.documentElement, montrer = () => { clearTimeout(t); h.style.visibility = ''; if (passe) scrollTo(0, passe.y || 0); passe = null; requestAnimationFrame(() => vt?.skipTransition()); };
  if (passe) { h.style.visibility = 'hidden'; tenir(); t = setTimeout(montrer, 1500); addEventListener('pagereveal', e => { vt = e.viewTransition; vt?.ready.catch(() => {}); vt?.finished.catch(() => {}); if (!passe) vt?.skipTransition(); }); }
  const passer = x => { tenir(); const b = document.querySelector('#menuSite [data-m].on'); try { sessionStorage.setItem('ice-passe', JSON.stringify({ y: Math.round(scrollY), m: b?.dataset.m || '' })); } catch {} document.querySelectorAll('[data-lg]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lg === x))); aller(x); };
  window.iceLangue = { l: en ? 'en' : 'fr', changer: x => { try { localStorage.setItem('ice-langue', x); } catch {} if (x !== (en ? 'en' : 'fr')) passer(x); },
    arriver: () => { if (!passe) return; try { if (/^[a-z]+$/.test(passe.m)) document.querySelector(`#menuSite [data-m="${passe.m}"]:not(.on)`)?.click(); } finally { montrer(); } } }; // appelé à la fin de demarrer.js
})();
// Chrome propose l'installation parfois avant que le site soit prêt : on garde sa proposition pour « Installer l'app »
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.iceInvite = e; }, { once: true });
