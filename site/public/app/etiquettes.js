// Planche d'étiquettes SKU à imprimer et à découper : A1, A2, A3… à poser sur l'article pour la photo.
import { modal, plur } from './v7/ui.js';
const PAR_PAGE = 40, CLE = 'ice-etiquettes';
const borne = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v)) || min));

export function ouvrirEtiquettes() {
  let d = {}; try { d = JSON.parse(localStorage.getItem(CLE)) || {}; } catch { /* rien d'enregistré */ }
  const v = modal({ titre: 'Imprimer des étiquettes', classe: 'petite etq', pied: '<button type="button" class="btn primary">Imprimer</button>',
    corps: '<p class="muted">Pose une étiquette sur chaque article, sur une de ses photos. ICE la lit et note le SKU.</p><div class="etq-c"><label>Lettre <input id="etqL" maxlength="6"></label><label>À partir de <input id="etqN" type="number" min="1" max="99999"></label><label>Combien <input id="etqC" type="number" min="1" max="400"></label></div><p id="etqTxt" class="muted" role="status"></p>' });
  const lettre = v.$('#etqL'), debut = v.$('#etqN'), combien = v.$('#etqC');
  lettre.value = d.lettre ?? 'A'; debut.value = d.suite || 1; combien.value = d.combien || PAR_PAGE;
  const choix = () => ({ l: lettre.value.replace(/[^\p{L}\p{N}.-]/gu, '').toUpperCase(), n: borne(debut.value, 1, 99999), c: borne(combien.value, 1, 400) });
  const dire = () => { const { l, n, c } = choix(); v.$('#etqTxt').textContent = `De ${l}${n} à ${l}${n + c - 1} · ${plur(Math.ceil(c / PAR_PAGE), 'page')}`; };
  v.addEventListener('input', dire); dire();
  v.$('.v7-mf .btn').onclick = () => {
    const { l, n, c } = choix(), p = document.createElement('div'); p.id = 'planche';
    for (let i = 0; i < c; i += PAR_PAGE) {
      const page = document.createElement('div');
      for (let k = i; k < Math.min(c, i + PAR_PAGE); k++) { const e = document.createElement('span'); e.textContent = l + (n + k); page.append(e); }
      p.append(page);
    }
    document.body.append(p); addEventListener('afterprint', () => p.remove(), { once: true });
    localStorage.setItem(CLE, JSON.stringify({ lettre: l, suite: n + c, combien: c }));
    v.fermer(); print();
  };
}
