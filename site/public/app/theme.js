// ICE v7.2 : thème appliqué avant l'affichage (sombre par défaut, clair si choisi dans Réglages › Apparence)
try {
  if (!localStorage.getItem('ice-allure')) { localStorage.setItem('ice-allure', '1'); localStorage.removeItem('ice-theme'); }
  const t = localStorage.getItem('ice-theme');
  if (t === 'clair') {
    document.documentElement.dataset.theme = 'clair';
    document.addEventListener('DOMContentLoaded', () => { const b = document.getElementById('themeBtn'); if (b) { b.textContent = '🌙'; b.title = 'Passer en mode sombre'; b.setAttribute('aria-label', b.title); } });
  }
} catch {}
