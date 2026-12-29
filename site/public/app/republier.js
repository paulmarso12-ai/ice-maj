// Mon dressing : fenêtre « Republier » (prix, texte, photos retouchées), pour une ou plusieurs annonces.
import { C, S, photosDe } from './v7/etat.js';
import { esc, euro, plur, modal, send, toast, oublierUrl, grandeUrl } from './v7/ui.js';
import { NEUTRE, CURSEURS, neutre, cumuler, enCss, auto, appliquer } from './retouche.js';
import { sendDress } from './comptes.js';
import { db } from './lib/db.js';
import { petit, majPetit } from './benefice.js';
const nb = t => Number(String(t ?? '').trim().replace(',', '.')) || 0, texte = n => String(Math.round(n * 100) / 100).replace('.', ',');
const montrees = it => it ? photosDe(it).filter(p => !p.masquee && p.blob instanceof Blob && (p.vue !== 'sku' || p.skuVu)) : [];

export function republier(choix, { pour, fini, chips, lier, apercu, essai, fiche }) {
  const l = choix.filter(a => !a.reserve), res = choix.length - l.length; if (!l.length) return toast('Une annonce réservée ne peut pas être republiée.');
  const seul = l.length === 1, o = { prix: 'garder', texte: 'non', photos: 'non' }, fiches = new Map(l.map(a => [a, a.sauvee && a.iceId && !a.mid ? C.ctx.items.find(i => i.id === a.iceId) : null]));
  const prix = new Map(l.map(a => [a.vintedId, texte(a.prix)])), tout = { ...NEUTRE }, par = new Map(), autos = new Map(); // par : réglage d'une seule photo
  const loin = l.some(a => a.mid); // les photos d'un autre compte sont dans son Chrome : pas de retouche d'ici
  let ici = l[0], rang = 0, uneSeule = false, autom = false, occupe = false;
  const v = modal({ titre: `Republier ${plur(l.length, 'annonce')}`, classe: 'petite repub', corps: `${apercu(l)}<p>ICE remet l'annonce en ligne comme neuve, puis supprime l'ancienne. Les vues et les favoris repartent de zéro.</p>
    <div class="dr-o"><span>Prix</span>${chips('prix', [['garder', 'Le même'], ['moins1', '− 1 €'], ['pct', '− 10 %'], ['fixe', 'Autre']], 'garder')}</div>
    <div class="dr-px" id="rpPx" hidden>${l.map(a => `<label><span>${esc(a.titre)}</span><s>${euro(a.prix)}</s><span class="saisie"><input data-px="${esc(a.vintedId)}" inputmode="decimal" value="${esc(prix.get(a.vintedId))}" aria-label="Nouveau prix : ${esc(a.titre)}"> €</span>${petit(fiche(a), a.prix)}</label>`).join('')}</div>
    <div class="dr-o"><span>Texte</span>${chips('texte', [['non', 'Le même'], ['moyen', 'Réécrit']], 'non')}</div>
    <div class="dr-o"${loin ? ' hidden' : ''}><span>Photos</span>${chips('photos', [['non', 'Les mêmes'], ['oui', 'Retoucher']], 'non')}</div>
    <div class="rt" id="rt" hidden></div>${res ? `<p class="muted">${plur(res, 'annonce réservée laissée', 'annonces réservées laissées')} de côté.</p>` : ''}${essai()}`, pied: '<button type="button" class="btn primary" id="drGo">Republier</button>' });
  const cle = (a, k) => a.vintedId + '|' + k, photos = a => { const p = montrees(fiches.get(a)); return p.length ? p : [null]; }; // null : annonce pas encore copiée, on montre sa photo Vinted
  const reglage = (a, k) => par.get(cle(a, k)) || tout;

  // ---------- Retouche ----------
  async function calculerAuto(a, k, p) { const c = cle(a, k); if (autos.has(c)) return autos.get(c); const r = p ? await auto(p.blob).catch(() => null) : null; autos.set(c, r); return r; }
  const adresse = (a, p) => p ? grandeUrl(p) : /^https:\/\/[\w.-]+\.vinted\.net\//.test(a.photo || '') ? a.photo : '';
  function cadre() {
    const z = v.$('#rt'), ph = photos(ici);
    z.innerHTML = `${seul ? '' : `<div class="rt-a">${l.map((a, i) => `<button type="button" data-a="${i}" class="${a === ici ? 'on' : ''}" title="${esc(a.titre)}"><img src="${esc(adresse(a, photos(a)[0]))}" alt="${esc(a.titre)}" referrerpolicy="no-referrer"></button>`).join('')}</div>`}
      <div class="rt-c"><div class="rt-g"><div class="rt-v"><img alt="Aperçu" referrerpolicy="no-referrer"></div>${ph.length > 1 ? `<div class="rt-p">${ph.map((p, k) => `<button type="button" data-k="${k}" class="${k === rang ? 'on' : ''}" aria-label="Photo ${k + 1}"><img src="${esc(C.ctx.thumbUrl(p))}" alt=""></button>`).join('')}</div>` : ''}</div>
      <div class="rt-r"><div class="rt-b"><button type="button" class="btn" data-auto aria-pressed="${autom}">Corriger tout seul</button><button type="button" class="vf-lien" data-zero>Remettre</button></div>
      ${Object.entries(CURSEURS).map(([k, [t, a, b, s]]) => `<label><span>${t}</span><input type="range" data-r="${k}" min="${a}" max="${b}" step="${s}" aria-label="${t}"></label>`).join('')}
      <label class="rt-s"><input type="checkbox" ${uneSeule ? 'checked' : ''} data-une> Seulement cette photo</label></div></div>`;
    const i = z.querySelector('.rt-v img'); i.onload = peindre; i.src = adresse(ici, ph[rang]); placer(); peindre();
  }
  const placer = () => { const r = reglage(ici, rang); v.$$('[data-r]').forEach(e => { e.value = r[e.dataset.r]; }); const a = v.$('[data-auto]'); a.classList.toggle('on', autom); a.setAttribute('aria-pressed', String(autom)); };
  async function peindre() {
    const i = v.$('.rt-v img'); if (!i || !i.naturalWidth) return; const a = ici, k = rang, r = reglage(a, k), corr = autom ? await calculerAuto(a, k, photos(a)[k]) : null; if (a !== ici || k !== rang || !i.isConnected) return;
    i.parentElement.style.aspectRatio = `${i.naturalWidth} / ${i.naturalHeight}`; Object.assign(i.style, enCss(cumuler(r, corr), i.naturalWidth, i.naturalHeight));
  }
  const rt = v.$('#rt');
  rt.oninput = e => {
    const k = e.target.dataset.r; if (!k) return; const x = Number(e.target.value);
    if (uneSeule) par.set(cle(ici, rang), { ...reglage(ici, rang), [k]: x }); else { tout[k] = x; for (const [c, r] of par) par.set(c, { ...r, [k]: x }); }
    peindre();
  };
  rt.onchange = e => { if ('une' in e.target.dataset) uneSeule = e.target.checked; };
  rt.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a) { ici = l[b.dataset.a]; rang = 0; return cadre(); } if (b.dataset.k) { rang = Number(b.dataset.k); return cadre(); }
    if ('auto' in b.dataset) autom = !autom; else { Object.assign(tout, NEUTRE); par.clear(); autom = false; }
    placer(); peindre();
  };

  const vu = () => {
    v.$('#rpPx').hidden = o.prix !== 'fixe'; const m = o.photos === 'oui'; v.classList.toggle('large', m);
    if (m && rt.hidden) { rt.hidden = false; cadre(); } else if (!m) rt.hidden = true;
    v.$('.repub').classList.toggle('rt-on', m); v.$('#drGo').disabled = occupe || o.prix === 'fixe' && l.some(a => !(nb(prix.get(a.vintedId)) >= 1));
  };
  lier(v, o, vu); v.$$('[data-px]').forEach(i => { i.oninput = () => { prix.set(i.dataset.px, i.value); majPetit(i.closest('label').querySelector('.bn'), fiche(l.find(a => a.vintedId === i.dataset.px)), nb(i.value)); vu(); }; });

  v.$('#drGo').onclick = async e => {
    if (occupe) return; occupe = true; e.target.disabled = true; const b = e.target; b.textContent = 'Préparation…';
    const params = a => ({ texte: o.texte, prix: o.prix, pct: 10, ...(o.prix === 'fixe' ? { fixe: nb(prix.get(a.vintedId)) } : {}), espacement: 3, brouillon: false });
    const regle = o.photos === 'oui' && (autom || !neutre(tout) || [...par.values()].some(r => !neutre(r)));
    try {
      const prets = l.filter(a => a.mid ? a.sauvee && a.iceId : fiches.get(a)?.photoIds?.length), reste = l.filter(a => !prets.includes(a));
      if (regle) for (const a of prets) await retoucher(montrees(fiches.get(a)), k => reglage(a, k), autom);
      const envoyer = async (kind, liste, p) => { // même prix pour tous : un seul message ; prix à part : un par annonce
        for (const paquet of o.prix === 'fixe' ? liste.map(a => [a]) : liste.length ? [liste] : []) { const r = await sendDress({ type: 'dressTaches', kind, annonces: paquet.map(pour), params: p(paquet[0]) }); if (!r?.ok) throw new Error(r?.error || 'Ça n\'a pas marché. Réessaie.'); }
      };
      await envoyer('republier', prets, params);
      // annonce sans copie : ICE la copie d'abord (photos comprises). Sans retouche, la republication suit toute seule ; avec, le site retouche entre les deux.
      if (regle && reste.length) { await attendre(reste.map(a => ({ vintedId: a.vintedId, titre: a.titre, r: tout, auto: autom, params: params(a) }))); await envoyer('sauver', reste, () => ({})); }
      else await envoyer('sauver', reste, a => ({ puis: 'republier', republier: params(a) }));
      v.fermer(); fini({ ok: true }, regle && reste.length ? 'ICE copie d\'abord tes photos. Laisse cette page ouverte.' : `${plur(l.length, 'annonce va', 'annonces vont')} être republiée${l.length > 1 ? 's' : ''}. Garde Chrome ouvert.`);
    } catch (x) { v.fermer(); fini({ error: x.message }); }
  };
}

// La photo retouchée remplace celle d'ICE ; la première version reste gardée (blobAvant)
async function retoucher(photos, reglage, autom) {
  for (const [k, p] of photos.entries()) {
    const r = cumuler(reglage(k), autom ? await auto(p.blob).catch(() => null) : null); if (neutre(r)) continue;
    const blob = await appliquer(p.blob, r), thumb = await appliquer(blob, NEUTRE, 256, 0.75); p.blobAvant ??= p.blob; p.blob = blob; p.thumb = thumb;
    await db.put('photos', p); oublierUrl(p, C.ctx.urls);
  }
}

// ---------- Annonces copiées puis retouchées, puis republiées ----------
const CLE = 'ice-retouches', lire = () => { try { return JSON.parse(localStorage.getItem(CLE) || '[]').filter(x => Date.now() - x.ts < 864e5); } catch { return []; } };
const ecrire = l => { if (l.length) localStorage.setItem(CLE, JSON.stringify(l)); else localStorage.removeItem(CLE); };
const attendre = async n => ecrire([...lire().filter(x => !n.some(y => y.vintedId === x.vintedId)), ...n.map(x => ({ ...x, ts: Date.now() }))]);
export const enAttente = () => lire().length;
let minuteur = 0;
export async function suivreRetouches(apres) {
  clearTimeout(minuteur); if (!lire().length) return;
  await navigator.locks.request('ice-retouches', { ifAvailable: true }, async verrou => { // un seul onglet s'en charge
    if (!verrou) return; const items = await db.all('items');
    for (const x of lire()) {
      const it = items.find(i => String(i.vintedId || '') === x.vintedId && i.photoIds?.length && i.sauvegardeAt >= x.ts); if (!it) continue;
      ecrire(lire().filter(y => y.vintedId !== x.vintedId)); // retirée avant de commencer : jamais deux republications
      const photos = (await Promise.all(it.photoIds.map(id => db.get('photos', id)))).filter(p => p?.blob instanceof Blob && !p.masquee);
      await retoucher(photos, () => x.r, x.auto); const r = await send({ type: 'dressTaches', kind: 'republier', annonces: [{ vintedId: x.vintedId, itemId: it.id, titre: x.titre, url: it.vintedUrl }], params: x.params });
      toast(r?.ok ? `« ${esc(x.titre)} » va être republiée.` : esc(r?.error || 'Republication pas lancée.')); apres?.();
    }
  }).catch(console.error);
  if (lire().length) minuteur = setTimeout(() => suivreRetouches(apres), 5000);
}
