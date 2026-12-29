// Site ICE : publier ce qui est prêt sans attendre le reste du lot (questions, écriture, photos).
// Une annonce déjà dans la file n'est jamais reproposée ; celle dont une photo reste à faire est montrée, mais pas cochée.
import { C, itemsDe, pret } from './v7/etat.js';
let file = new Set(), photos = new Set(), cle = '';
export const fileDe = q => new Set(q && (q.running || q.current) ? [...(q.ids || []), q.current?.itemId].filter(Boolean) : []);
export const photosAFaire = i => photos.has(i.id);
export const dansFile = id => itemsDe(id).filter(i => pret(i) && file.has(i.id)).length;
export const aPublier = id => itemsDe(id).filter(i => pret(i) && !i.enCours && !file.has(i.id));
// Le nombre du bouton : les annonces complètes, ou toutes si chacune attend une photo
export const nbAPublier = id => { const l = aPublier(id); return l.filter(i => !photos.has(i.id)).length || l.length; };
export const texteBouton = (n, reste) => !reste ? `Publier (${n})` : n > 1 ? `Publier les ${n} prêtes` : 'Publier celle qui est prête';

async function relire() {
  const { queue, gemQ } = await chrome.storage.local.get(['queue', 'gemQ']).catch(() => ({}));
  const f = fileDe(queue), p = new Set([...(gemQ?.tasks || []), gemQ?.current].filter(Boolean).map(t => t.itemId)), k = [...f].join() + '|' + [...p].join();
  file = f; photos = p; if (k !== cle) { cle = k; C.ctx.renderBientot(50); }
}
// Publiée sans attendre sa photo : la photo ne servirait plus à rien
export async function sansAttendre(ids) {
  const l = new Set(ids.filter(x => photos.has(x))); if (!l.size) return;
  const { gemQ } = await chrome.storage.local.get('gemQ'); if (gemQ?.tasks?.some(t => l.has(t.itemId))) await chrome.storage.local.set({ gemQ: { ...gemQ, tasks: gemQ.tasks.filter(t => !l.has(t.itemId)) } });
}
export function initPrets() {
  relire().catch(() => {}); let t = 0;
  chrome.storage.onChanged.addListener(ch => { if (ch.queue || ch.gemQ) { clearTimeout(t); t = setTimeout(() => relire().catch(() => {}), 150); } });
  const h = C.ctx.hooks, suite = h.afterLoad; h.afterLoad = (...a) => { suite?.(...a); relire().catch(() => {}); };
}
