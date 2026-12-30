// Bouton « Aide », toujours en bas à gauche : comment faire ici, chercher une réponse, signaler un souci.
import { FAQ } from './v7/aide.js';
import { esc, toast } from './v7/ui.js';
const $ = s => document.querySelector(s), site = window.iceSite, vis = s => { const e = $(s); return !!e && !e.hidden && !!e.offsetParent; };
const IC = d => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = { aide: IC('<circle cx="12" cy="12" r="8.5"/><path d="M9.8 9.7a2.3 2.3 0 1 1 3.3 2.1c-.8.4-1.1.9-1.1 1.7M12 16.3v.1"/>'), comment: IC('<path d="M5 4.5h11a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2v-13z"/><path d="M9 9h5M9 12.5h5"/>'), cherche: IC('<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5 20 20"/>'), souci: IC('<path d="M12 4.5 20.5 19h-17L12 4.5z"/><path d="M12 10v4M12 16.5v.1"/>') };

// Ce qu'on explique dépend de l'écran affiché
const ICI = [
  ['#prepBar', 'Prepare your batch', ['Answer “Who is it for?”. The rest is optional.', 'The numbers on the photos show where each item starts.', 'Click “Write the listings”. If an answer is missing, writing starts as soon as you give it.']],
  ['#bigDrop', 'Add your photos', ['Drop the folder with your whole batch, or click “My phone”.', 'Allow about 4 photos per item: front, back, label, detail.', 'Keep the photos of one item next to each other. ICE sorts them for you.']],
  ['#groupes', 'Fix the photos of each item', ['Tick some photos, then “Move here” on the right item.', 'Hover between two photos and click “Split here” if two items are mixed up.', 'ICE then offers to rewrite the listings that changed.']],
  ['#tableau', 'Finish your batch', ['Click “Check”: ICE asks all its questions in a row.', 'Price, title, size and condition can be changed right in the table.', 'Tick several listings to change them all at once.', 'Click “Publish”. Leave Chrome open, ICE does the rest.']],
  ['#rgPourToi,#rgNego,#rgFav,#rgMsgPlus,#rgAuto', 'Your messages', ['“Waiting for you” shows the buyers ICE leaves to you.', 'In “Negotiation”, choose how low ICE can go.', 'Nothing is sent on its own until you turn it on.']],
  ['#tab-accueil', 'Your home page', ['Set your goal for the month: the ice cube fills up with every sale.', '“To do” takes you straight to the right place.', '“Finances” shows your sales, your profit and your stock.']],
  ['#tab-journal', 'Your activity log', ['“Coming up”: what ICE is about to publish, write or relist.', '“Past”: everything it did, day by day.']],
  ['#tab-suivi', 'Your sales', ['Your Vinted sales show up here on their own.', 'Click “cost?” and type what the item cost you: your profit appears.', 'For a batch, enter its price and number of items just once.']],
  ['#tab-reglages', 'Your settings', ['Pick a section on the left.', 'Everything is saved automatically.']],
];
const DEFAUT = ['Get started', ['Click “New batch” and add your photos.', 'Answer one question, ICE writes the listings.', 'Check, then publish.']];
const etapes = () => { const x = ICI.find(([s]) => s.split(',').some(vis)); return x ? x.slice(1) : DEFAUT; };

const erreurs = [];
const noter = t => { const m = String(t || '').slice(0, 200); if (m && erreurs.at(-1) !== m) { erreurs.push(m); if (erreurs.length > 5) erreurs.shift(); } };
addEventListener('error', e => noter(e.message)); addEventListener('unhandledrejection', e => noter(e.reason?.message || e.reason));
const net = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const trouver = q => { const m = net(q).split(/\s+/).filter(x => x.length > 2); if (!m.length) return FAQ.slice(0, 5); return FAQ.map(f => [m.reduce((s, x) => s + (net(f[0]).includes(x) ? 3 : 0) + (net(f[1]).includes(x) ? 1 : 0), 0), f]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(x => x[1]); };

export function initAidePanneau() {
  const b = document.createElement('button'); b.type = 'button'; b.id = 'aideBtn'; b.innerHTML = I.aide + '<span>Help</span>'; b.setAttribute('aria-expanded', 'false');
  const p = document.createElement('div'); p.id = 'aidePan'; p.hidden = true; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Help');
  document.body.append(b, p);
  const fermer = () => { if (p.hidden) return; p.hidden = true; b.setAttribute('aria-expanded', 'false'); };
  const cadre = (t, h, retour = true) => { p.innerHTML = `<div class="ap-h">${retour ? '<button type="button" data-r aria-label="Back">‹</button>' : ''}<b>${t}</b><button type="button" data-x aria-label="Close">✕</button></div><div>${h}</div>`; };
  const menu = () => cadre('Help', `<button type="button" data-v="comment">${I.comment}How it works</button><button type="button" data-v="bloque">${I.cherche}I'm stuck</button><button type="button" data-v="souci">${I.souci}Report a problem</button>`, false);
  const liste = q => trouver(q).map(([t, r]) => `<details><summary>${esc(t)}</summary><p>${esc(r)}</p></details>`).join('') || '<p>Nothing found. Try another word, or report a problem.</p>';
  const vues = {
    comment: () => { const [t, l] = etapes(); cadre(esc(t), `<ol>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ol><button type="button" class="vf-lien" data-guide>See the full guide</button>`); },
    bloque: () => { cadre('I\'m stuck', `<input type="search" id="aideQ" placeholder="E.g. shipping label, phone" aria-label="Search for an answer"><div id="aideR">${liste('')}</div>`); $('#aideQ').oninput = e => { $('#aideR').innerHTML = liste(e.target.value); }; $('#aideQ').focus(); },
    souci: () => { cadre('Report a problem', `<label for="aideT">What's wrong?</label><textarea id="aideT" rows="4" placeholder="What you were doing, and what happened"></textarea><p>ICE adds what helps us understand: your version and the latest errors. Not your listings or your messages.</p><button type="button" class="btn primary" data-copier>Copy the message</button>`); $('#aideT').focus(); },
  };
  b.onclick = e => { e.stopPropagation(); if (!p.hidden) return fermer(); menu(); p.hidden = false; b.setAttribute('aria-expanded', 'true'); };
  p.onclick = async e => {
    e.stopPropagation(); const d = e.target.closest('button')?.dataset; if (!d) return;
    if ('x' in d) { fermer(); b.focus(); } else if ('r' in d) menu(); else if (d.v) vues[d.v]();
    else if ('guide' in d) { fermer(); $('#popCompte [data-m="guide"]').click(); }
    else if ('copier' in d) {
      const t = `${$('#aideT').value.trim() || '(describe your problem here)'}\n\n---\nScreen: ${etapes()[0]}\nExtension: ${site?.ext ? 'connected' + (site.ext.version ? ` (${site.ext.version})` : '') : 'not connected'}\nBrowser: ${(navigator.userAgent.match(/Chrome\/\d+/) || ['autre'])[0]}, ${navigator.platform}\nErrors: ${erreurs.join(' | ') || 'aucune'}`;
      try { await navigator.clipboard.writeText(t); toast('Copied. Paste it in #aide-et-bugs on the ICE Discord.'); fermer(); } catch { $('#aideT').value = t; $('#aideT').select(); toast('Copy the selected text (Cmd or Ctrl + C).'); }
    }
  };
  document.addEventListener('click', fermer); addEventListener('hashchange', fermer);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !p.hidden) { e.preventDefault(); fermer(); b.focus(); } }, true);
}
