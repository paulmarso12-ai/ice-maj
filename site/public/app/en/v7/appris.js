// ICE v7.0 – « Corrige une fois, ICE s'en souvient » : règles apprises, Dis-le à ICE, apprendre de ton compte Vinted
import { C, S, sauver, lotActuel, itemsDe, photosDe } from './etat.js';
import { esc, euro, modal, panneau, toast, choisir, demander, plur, send, dateCourte } from './ui.js';
import { terminaison, finirPrix, finTexte, appliquerRegles, TOKENS, rendre, TEMPLATE_BASE } from '../lib/tpl.js';
import { apprendreStyle } from '../lib/ai.js';
import { allerAccueil } from './main.js';
import { tous as tousTemplates, editerTemplate } from './templates.js';

const X = () => C.ctx;
const modifiables = () => { const l = lotActuel(); return l ? itemsDe(l.id).filter(i => (i.status === 'brouillon' || i.status === 'prete') && i.fields.titre) : []; };
export function initAppris() {
  document.addEventListener('click', e => { const a = e.target.closest('.lien-regles'); if (a) { e.preventDefault(); allerAccueil('appris'); } });
}
const voirRegles = () => allerAccueil('appris');

// ---------- Prix : 27 → 26,90 « Tu veux que tous tes prix finissent par ,90 ? » ----------
let questionOuverte = false;
const uneFois = fn => async (...a) => { if (questionOuverte) return; questionOuverte = true; try { return await fn(...a); } finally { questionOuverte = false; } };
export const apresPrix = uneFois(async (it, avant, nouveau) => {
  const n = Number(nouveau); if (!n || n === Number(avant)) return;
  const ap = S().appris || {};
  let fin = terminaison(n); if (fin == null && n % 1 === 0 && ap.prixFin != null && ap.prixFin !== 0) fin = 0;
  if (fin == null || fin === (ap.prixFin ?? 0)) return;
  const r = await choisir('Correct once, ICE remembers', `Do you want all your prices to end in <b>${finTexte(fin)}</b> ?`, [{ label: 'Only this one', value: 'un' }, { label: 'Yes, every time', value: 'tous', primary: true }]);
  if (r !== 'tous') return;
  await sauver({ appris: { ...ap, prixFin: fin } });
  let k = 0;
  for (const i of modifiables()) { if (i === it) continue; const p = finirPrix(i.fields.prix_conseille, fin, i.fields.prix_plancher); if (p !== i.fields.prix_conseille) { i.fields.prix_conseille = p; await X().db.put('items', i); k++; } }
  X().render();
  toast(`Done · your prices will end in ${finTexte(fin)}${k ? ` (${plur(k, "listing changed", "listings changed")} in this batch)` : ''} · kept for your next batches`, { action: 'See your rules', onAction: voirRegles, ms: 7000 });
});

// ---------- Texte ajouté à une description : « Garder ce texte pour tous tes jeans ? » ----------
const groupe = f => { const c = String(f.categorie || '').split('>').map(s => s.trim()).filter(Boolean); return c[2] || c.at(-1) || f.type || ''; };
export const apresDescription = uneFois(async (it, avant, nouveau) => {
  const vieux = new Set(String(avant || '').split('\n').map(s => s.trim()));
  const ajout = String(nouveau || '').split('\n').map(s => s.trim()).filter(s => s && !vieux.has(s) && s.length >= 6 && s.length <= 200 && !/^(#[\p{L}\p{N}_]+\s*)+$/u.test(s));
  if (ajout.length !== 1) return;
  const texte = ajout[0], ap = S().appris || {};
  if ((ap.textes || []).some(t => t.texte === texte)) return;
  const g = groupe(it.fields);
  const r = await choisir('Correct once, ICE remembers', `Keep “ <b>${esc(texte)}</b> ” for your next listings?`, [{ label: 'No, only here', value: null }, { label: 'For all my listings', value: 'tout' }, ...(g ? [{ label: `Yes, for all my ${esc(g.toLowerCase())}`, value: 'groupe', primary: true }] : [])]);
  if (!r) return;
  const regle = { texte, cible: r === 'groupe' ? { categorie: g } : null };
  await sauver({ appris: { ...ap, textes: [...(ap.textes || []), regle] } });
  let k = 0;
  for (const i of modifiables()) { if (i === it) continue; const d = i.fields.description; appliquerRegles(i.fields, { textes: [regle] }); if (i.fields.description !== d) { await X().db.put('items', i); k++; } }
  X().render();
  toast(`Done · added ${r === 'groupe' ? `to your ${esc(g.toLowerCase())}` : 'to all your listings'}${k ? ` (${plur(k, "listing")} in this batch)` : ''} · kept`, { action: 'See your rules', onAction: voirRegles, ms: 7000 });
});

// ---------- Page « Tes habitudes » ----------
export function rendreAppris(c) {
  const s = S(), ap = s.appris || {}, regles = s.regles || [], sa = s.styleAppris, prix = s.prixAppris || [];
  const vide = ap.prixFin == null && !(ap.textes || []).length && !regles.length && !sa && !prix.length && !(s.reponsesCorrigees || []).length;
  c.innerHTML = `<div class="ap"><h2>Your habits</h2><p class="muted">ICE spotted them in your corrections and uses them for your next listings. Remove whatever no longer fits.</p>
    ${vide ? '<div class="ap-vide">Nothing for now. Examples: set a price to 26.90 € in a listing, or add “Washed before shipping” to a description: ICE will offer to remember it.</div>' : ''}
    <section><h3>Price</h3>${ap.prixFin != null ? `<div class="ap-r"><span>Your prices end in <b>${finTexte(ap.prixFin)}</b> (27 € becomes ${euro(finirPrix(27, ap.prixFin))}), never below the minimum.</span><button type="button" class="btn ghost" data-x="prixFin">Remove</button></div>` : '<p class="muted">No rule: ICE uses round prices.</p>'}</section>
    <section><h3>Texts added to your descriptions</h3>${(ap.textes || []).map((t, i) => `<div class="ap-r"><span>« ${esc(t.texte)} » <small class="muted">· ${t.cible ? 'for your ' + esc(String(t.cible.categorie || '').toLowerCase()) : 'all your listings'}</small></span><button type="button" class="btn ghost" data-x="texte" data-i="${i}">Remove</button></div>`).join('') || '<p class="muted">None.</p>'}</section>
    <section><h3>Your instructions</h3>${regles.map((r, i) => `<div class="ap-r"><span>« ${esc(r)} »</span><button type="button" class="btn ghost" data-x="regle" data-i="${i}">Remove</button></div>`).join('') || '<p class="muted">None.</p>'}</section>
    <section><h3>Answers to buyers</h3>${(s.reponsesCorrigees || []).map(r => `<div class="ap-r"><span><small class="muted">${esc(r.question)}</small><br>« ${esc(r.bonne)} »</span><button type="button" class="btn ghost" data-x="reponse" data-ts="${Number(r.ts) || 0}">Remove</button></div>`).join('') || '<p class="muted">None. On Vinted, correct one of ICE\'s answers: it remembers.</p>'}</section>
    <section><h3>Your style</h3>${sa ? `<div class="ap-r"><span>Learned on ${dateCourte(sa.at)} from <b>@${esc(sa.login || '?')}</b> (${plur(sa.n || 0, "listing")}). ICE writes your listings with it.</span><button type="button" class="btn ghost" data-x="style">Remove</button></div><details><summary class="muted">See the style</summary><pre class="ap-pre">${esc(s.style || '')}</pre></details>` : '<p class="muted">Not learned yet. <a href="#" id="apApprendre">Learn from my account</a></p>'}</section>
    <section><h3>Your usual prices</h3>${prix.length ? `<div class="ap-prix">${prix.map(p => `<span>${esc(p.cle)} ≈ ${euro(p.prix)}</span>`).join('')}</div><button type="button" class="btn ghost" data-x="prix">Remove all</button>` : '<p class="muted">None (ICE learns them with “Learn from my account”).</p>'}</section>
    <section><h3>Templates</h3><p>${plur(tousTemplates().filter(t => !t.off).length, "active template", "active templates")} · <a href="#" id="apTpl">See my templates</a></p></section></div>`;
  c.querySelector('#apTpl').onclick = e => { e.preventDefault(); allerAccueil('templates'); };
  c.querySelector('#apApprendre')?.addEventListener('click', e => { e.preventDefault(); ouvrirApprendre(); });
  c.querySelectorAll('[data-x]').forEach(b => b.onclick = async () => {
    const x = b.dataset.x, i = Number(b.dataset.i), ap2 = { ...(S().appris || {}) };
    if (x === 'prixFin') ap2.prixFin = null;
    if (x === 'texte') ap2.textes = (ap2.textes || []).filter((_, k) => k !== i);
    if (x === 'prixFin' || x === 'texte') await sauver({ appris: ap2 });
    if (x === 'regle') await sauver({ regles: (S().regles || []).filter((_, k) => k !== i) });
    if (x === 'reponse') await sauver({ reponsesCorrigees: (S().reponsesCorrigees || []).filter(r => (Number(r.ts) || 0) !== Number(b.dataset.ts)) });
    if (x === 'prix') await sauver({ prixAppris: [] });
    if (x === 'style') { if (!await demander('Remove the learned style?', 'ICE goes back to the previous house style.', 'Remove')) return; await sauver({ style: S().styleAvant || S().style, exemples: S().exemplesAvant ?? S().exemples, styleAppris: null }); }
    rendreAppris(c); toast('Removed.');
  });
}

// ---------- Dis-le à ICE (panneau de discussion) ----------
let histo = [];
export function ouvrirDisle() {
  const d = document.querySelector('#disle'); const place = d.parentElement, suivant = d.nextSibling;
  const H = X().hooks;
  const p = panneau({ classe: 'disle', onClose: () => { place.insertBefore(d, suivant); d.hidden = true; delete H.disleApercu; delete H.disleFait; } });
  p.innerHTML = `<div class="fi-h"><b>Edit several listings</b><button type="button" class="x">✕</button></div>
    <div class="fi-b"><div class="dl-histo">${histo.map(h => `<div class="bul moi">${esc(h.q)}</div><div class="bul ice">${esc(h.r)}</div>`).join('') || '<div class="bul ice">Write the change in one sentence. You see the result before saying yes.<br><br><i>“Add ‘washed’ at the end of every listing”<br>“No shirt under 12 €”<br>“The jackets are made of wool”</i></div>'}</div></div>`;
  p.querySelector('.fi-b').appendChild(d); d.hidden = false;
  p.querySelector('.x').onclick = () => p.fermer();
  X().disleMaj?.();
  // l'aperçu montre la photo de chaque annonce ; chaque consigne appliquée reste dans la discussion
  H.disleApercu = its => document.querySelectorAll('#disleRes .prev label').forEach((lab, n) => { const ph = its[n] && photosDe(its[n]).find(x => !x.masquee); if (ph && !lab.querySelector('.dl-img')) lab.querySelector('input')?.insertAdjacentHTML('afterend', `<img class="dl-img" src="${X().thumbUrl(ph)}" alt="">`); });
  H.disleFait = (q, r) => { histo.push({ q, r }); p.querySelector('.dl-histo').insertAdjacentHTML('beforeend', `<div class="bul moi">${esc(q)}</div><div class="bul ice">${esc(r)}</div>`); };
  setTimeout(() => document.querySelector('#disleTxt').focus(), 100);
}

// ---------- Apprendre de mon compte Vinted ----------
export function carteApprendre(c) {
  // v7.2 : un bandeau fin plutôt qu'une grande carte
  const sa = S().styleAppris;
  c.classList.toggle('appris', !!sa);
  c.innerHTML = `<span class="hb-ic">🧠</span><div class="hb-t"><b>${sa ? 'ICE writes like you' : 'Teach it your style'}</b><span class="muted">${sa ? `Learned on ${dateCourte(sa.at)} from @${esc(sa.login || '?')} (${plur(sa.n || 0, "listing")}) · <a href="#" class="lien-regles">View</a>` : 'ICE reads your Vinted listings and writes the next ones like you: same title structure, same closing lines, same prices.'}</span></div><button type="button" class="btn ${sa ? 'ghost' : 'primary'}" id="btnApprendre">${sa ? 'Learn again' : 'Learn from my account'}</button>`;
  c.querySelector('#btnApprendre').onclick = ouvrirApprendre;
}
export async function ouvrirApprendre() {
  const ci = await send({ type: 'compteInfo' }); const cv = ci?.compteVinted;
  const v = modal({ titre: 'Learn from my account', classe: 'apprendre', corps: `
    <p>ICE opens your Vinted wardrobe in a background tab and reads your listings (title, description, price, category). The AI works out your style, your usual prices and your listing template. <b>Nothing is published or changed on Vinted.</b></p>
    <div class="lbl">WHICH LISTINGS?</div>
    <label class="radio"><input type="radio" name="apSrc" value="moi" ${cv ? 'checked' : 'disabled'}> My logged-in account ${cv ? `<b>@${esc(cv.login || cv.id)}</b>` : '<span class="muted">(open vinted.fr and log in)</span>'}</label>
    <label class="radio"><input type="radio" name="apSrc" value="autre" ${cv ? '' : 'checked'}> A model wardrobe (a seller you admire): <input id="apLogin" placeholder="Vinted username" style="width:180px"></label>
    <label>Number of listings read <input type="number" id="apMax" min="5" max="40" value="20" style="width:70px"></label>
    <p class="muted" id="apMsg"></p>`, pied: '<button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn primary" id="apGo">Learn →</button>' });
  v.$('[data-x]').onclick = () => v.fermer();
  v.$('#apLogin').onfocus = () => { v.$('input[value="autre"]').checked = true; };
  const msg = (t, err) => { if (!v.isConnected) return; const m = v.$('#apMsg'); m.textContent = t; m.classList.toggle('err', !!err); };
  v.$('#apGo').onclick = async () => { const go = v.$('#apGo'); go.disabled = true; try { await lancer(); } catch (e) { msg('⚠️ ' + (e.message || e), true); } finally { if (v.isConnected) go.disabled = false; } };
  async function lancer() {
    const moi = v.$('input[name="apSrc"]:checked')?.value === 'moi', login = moi ? '' : v.$('#apLogin').value.trim().replace(/^@/, '');
    if (!moi && !login) { v.$('#apMsg').textContent = 'Enter the username of the wardrobe to read.'; return; }
    const max = Math.max(5, Math.min(40, Number(v.$('#apMax').value) || 20));
    const r = await send({ type: 'apprendreLancer', login, max }); if (r?.error) throw new Error(r.error);
    msg('ICE is opening the wardrobe and reading the listings…');
    let res = null; const t0 = Date.now();
    while (v.isConnected && Date.now() - t0 < 4 * 60000) {
      await new Promise(z => setTimeout(z, 1500));
      const e = await send({ type: 'apprendreEtat' });
      if (e?.prog) msg(`ICE is reading the listings… ${e.prog.n}/${e.prog.total}`);
      if (e?.res) { res = e.res; break; }
    }
    if (!v.isConnected) return;
    if (!res) throw new Error('Vinted didn\'t answer in time. Check that you are logged in on vinted.fr and try again.');
    if (res.error) throw new Error(res.error);
    if ((res.annonces || []).length < 3) throw new Error('Not enough listings found in this wardrobe (at least 3).');
    msg(`${plur(res.annonces.length, "listing read", "listings read")}. The AI is working out your style…`);
    const { data } = await apprendreStyle(S(), res.annonces, t => msg(t));
    resultat(v, data, res);
  }
}
function resultat(v, data, res) {
  const tokens = (data.template_titre || []).map(k => String(k).toUpperCase().replace(/[^A-Z_]/g, '')).filter(k => TOKENS[k]);
  const tpl = tokens.length ? { id: 'appris', nom: 'Mon style Vinted', cible: null, titre: tokens, description: data.template_description || TEMPLATE_BASE().description, hashtags: 5 } : null;
  const ex = (data.exemples || []).map(n => res.annonces[n - 1]).filter(Boolean).slice(0, 3);
  const exTxt = ex.map(a => `---\nTitre : ${a.titre}\n${a.description || ''}`).join('\n');
  v.querySelector('.v7-mb').innerHTML = `<p>✓ ${plur(res.annonces.length, "listing read", "listings read")} of <b>@${esc(res.login || '?')}</b>. Tick what you want to keep:</p>
    <label class="ck"><input type="checkbox" id="rsStyle" checked> <b>Write with this style</b></label><textarea id="rsStyleTxt" rows="9">${esc(data.style || '')}</textarea>
    <label class="ck"><input type="checkbox" id="rsEx" ${ex.length ? 'checked' : 'disabled'}> <b>Keep ${plur(ex.length, "listing")} as examples</b> <span class="muted">${ex.map(a => '« ' + esc(a.titre.slice(0, 40)) + ' »').join(' · ')}</span></label>
    <label class="ck"><input type="checkbox" id="rsPrix" ${(data.prix || []).length ? 'checked' : 'disabled'}> <b>Remember your usual prices</b></label><div class="ap-prix">${(data.prix || []).map(p => `<span>${esc(p.cle)} ≈ ${euro(p.prix)}</span>`).join('')}</div>
    ${tpl ? `<label class="ck"><input type="checkbox" id="rsTpl"> <b>Create the “Mon style Vinted” template</b> <span class="muted">(replaces the basic template for your listings)</span></label><div class="tp-chips">${tpl.titre.map(k => `<span class="tk">${esc(TOKENS[k].label)}</span>`).join('')}</div><pre class="ap-pre">${esc(tpl.description)}</pre>` : ''}`;
  v.querySelector('.v7-mf').innerHTML = '<button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn primary" id="rsOk">Save</button>';
  v.$('[data-x]').onclick = () => v.fermer();
  v.$('#rsOk').onclick = async () => {
    const s = S(), patch = { styleAppris: { at: Date.now(), login: res.login, n: res.annonces.length, template: tpl } };
    if (v.$('#rsStyle').checked) { patch.styleAvant = s.styleAppris ? s.styleAvant : s.style; patch.style = v.$('#rsStyleTxt').value.trim() || s.style; }
    if (v.$('#rsEx').checked) { patch.exemplesAvant = s.styleAppris ? s.exemplesAvant : s.exemples; patch.exemples = exTxt; }
    if (v.$('#rsPrix').checked) patch.prixAppris = data.prix || [];
    if (tpl && v.$('#rsTpl')?.checked) { const l = tousTemplates().filter(t => t.id !== 'appris').map(t => t.id === 'base' ? { ...t, off: true } : t); l.push(tpl); patch.templates = l; }
    await sauver(patch); v.fermer();
    toast('Learned ✓ ICE will write your next listings like you.', { action: 'View', onAction: voirRegles, ms: 7000 });
    const h = document.querySelector('#cardApprendre'); if (h) carteApprendre(h);
  };
}
