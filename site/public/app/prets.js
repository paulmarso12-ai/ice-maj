// Site ICE : publier ce qui est prêt sans attendre le reste du lot (questions, écriture, photos).
// Une annonce déjà dans la file n'est jamais reproposée ; celle dont une photo reste à faire est montrée, mais pas cochée.
import { C, itemsDe, pret, etape } from './v7/etat.js';
import { esc } from './v7/ui.js';
import { manque, doutes, rappels } from './lib/questions.js';
let file = new Set(), photos = new Set(), pids = new Set(), cle = '';
export const fileDe = q => new Set(q && (q.running || q.current) ? [...(q.ids || []), q.current?.itemId].filter(Boolean) : []);
export const photosAFaire = i => photos.has(i.id);
export const dansFile = id => itemsDe(id).filter(i => pret(i) && file.has(i.id)).length;
export const aPublier = id => itemsDe(id).filter(i => pret(i) && !i.enCours && !file.has(i.id));
// Le nombre du bouton : les annonces complètes, ou toutes si chacune attend une photo
export const nbAPublier = id => { const l = aPublier(id); return l.filter(i => !photos.has(i.id)).length || l.length; };
export const texteBouton = n => n > 1 ? `Tout publier (${n})` : 'Publier (1)';
// À regarder dans « Vérifier » : ce qui bloque d'abord, puis les simples doutes d'ICE (facultatifs)
export const aRegarder = i => etape(i) === 'trancher' || (etape(i) === 'prete' && doutes(i).length > 0);
export const puces = i => etape(i) === 'prete' ? rappels(i) : [];
// Au bout de chaque article : Publier, ou ce qui manque
export function boutonPub(i) {
  const e = etape(i); if (i.enCours || i.attenteGemini) return '';
  if (e === 'trancher') { const m = manque(i); return `<button type="button" class="btn pub1 non" data-verif1>${m.length ? `Il manque ${esc(m[0])}` : 'Vérifier'}</button>`; }
  return e !== 'prete' ? '' : file.has(i.id) ? '<span class="pub1 dite">Dans la file</span>' : '<button type="button" class="btn pub1" data-pub1>Publier</button>';
}
export const photoEnCours = p => pids.has(p.id);

async function relire() {
  const { queue, gemQ } = await chrome.storage.local.get(['queue', 'gemQ']).catch(() => ({}));
  const f = fileDe(queue), p = new Set([...(gemQ?.tasks || []), gemQ?.current].filter(Boolean).map(t => t.itemId)), d = new Set([...(gemQ?.tasks || []), gemQ?.current].filter(Boolean).map(t => t.photoId)), k = [...f].join() + '|' + [...d].join();
  file = f; photos = p; pids = d; if (k !== cle) { cle = k; C.ctx.renderBientot(50); }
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
