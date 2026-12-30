// Site ICE : remplace les fonctions « chrome.* » de l'extension par un lien avec elle (page invisible pont.html).
// Extension présente : elle garde les annonces, les photos, les réglages et la file de publication ; le site est l'écran.
// Extension absente : tout est gardé dans ce navigateur, puis versé dans l'extension le jour où elle est installée.
(() => {
  const VERSION_SITE = '8.0.0';
  // « identifiant|version », posé par l'extension. Deux ICE installés (celui du dossier et celui du Chrome Web Store) : on reste avec
  // celui du dossier, où sont les lots, tant qu'ils n'ont pas été passés dans l'autre (« ice-passage »).
  const tousIce = (document.documentElement.dataset.iceTous || '').split(' ').map(x => x.split('|')).filter(x => x.length === 3);
  const marque = (!localStorage.getItem('ice-passage') && tousIce.find(x => x[2] === 'zip')) || (document.documentElement.dataset.ice || '').split('|');
  const EXT = /^[a-p]{32}$/.test(marque[0]) ? { id: marque[0], version: marque[1] || '' } : null;
  const ecouteMsg = new Set(), ecouteStock = new Set();
  let port = null, branche = null, n = 0; const attente = new Map();

  const evenement = d => {
    if (d.ev === 'stock') for (const f of ecouteStock) { try { f(d.ch, d.zone); } catch (e) { console.error(e); } }
    if (d.ev === 'msg') for (const f of ecouteMsg) { try { f(d.m, {}, () => {}); } catch (e) { console.error(e); } }
  };
  // Refaire une lecture ou un enregistrement ne change rien ; une action (publier, envoyer) ne se relance jamais toute seule.
  const SUR = /^(ping|stock\.|db\.|verrou\.)/;
  const rpc = (op, args = [], delai = 0) => pret.then(() => new Promise((ok, ko) => {
    const id = ++n; attente.set(id, { ok, ko, op, args });
    port.postMessage({ id, op, args });
    if (delai) setTimeout(() => { if (attente.delete(id)) ko(new Error('The ICE extension no longer responds.')); }, delai);
  }));
  const brancher = (delai = 10000) => new Promise((ok, ko) => {
    const f = document.createElement('iframe');
    f.src = `chrome-extension://${EXT.id}/pont.html`; f.hidden = true; f.title = 'Link with the ICE extension';
    f.onload = () => {
      const c = new MessageChannel(), p = c.port1;
      p.onmessage = e => {
        const d = e.data;
        if (d.pret) { port = p; branche = f; return ok(f); }
        if (d.ev) return evenement(d);
        const a = attente.get(d.id); if (!a) return; attente.delete(d.id);
        if (d.err !== undefined) a.ko(Object.assign(new Error(d.err), { name: d.nom || 'Error' })); else a.ok(d.r);
      };
      f.contentWindow.postMessage({ ice: 'pont' }, `chrome-extension://${EXT.id}`, [c.port2]);
    };
    document.documentElement.append(f);
    setTimeout(() => { if (port && f.isConnected && branche === f) return; if (branche !== f) f.remove(); ko(new Error('The ICE extension is not responding.')); }, delai);
  });
  let pret = !EXT ? Promise.resolve() : brancher();
  const coupe = e => dispatchEvent(new CustomEvent('ice-lien', { detail: { etat: 'coupe', texte: e.message } }));
  // Le lien a été retiré de la page (par une autre extension, par exemple) : on le refait, et ce qui attendait repart.
  // Chrome peut aussi mettre ICE à jour sans prévenir : un essai toutes les 3 secondes, pendant 2 minutes.
  let essais = 0;
  const signaler = (etat, texte = '') => dispatchEvent(new CustomEvent('ice-lien', { detail: { etat, texte } }));
  const rebrancher = async () => {
    for (let k = 1; ; k++) {
      try { const f = await brancher(3000); if (k > 2) signaler('revenu'); return f; }
      catch (e) { if (k === 2) signaler('attente', 'ICE is restarting. The page reconnects on its own.'); if (k >= 40) throw e; }
    }
  };
  const surveiller = f => new MutationObserver((_, o) => {
    if (f.isConnected) return; o.disconnect();
    if (++essais > 50) return coupe(new Error('The link with the extension is cut. Reload the page.'));
    pret = new Promise(r => setTimeout(r, 250)).then(rebrancher);
    pret.then(g => {
      surveiller(g);
      for (const [id, a] of [...attente]) { if (SUR.test(a.op)) port.postMessage({ id, op: a.op, args: a.args }); else { attente.delete(id); a.ko(new Error('The link with the extension was cut for a moment. Check whether it\'s done before trying again.')); } }
    }).catch(coupe);
  }).observe(document.documentElement, { childList: true });
  pret.then(f => f && surveiller(f)).catch(coupe);

  // ---------- Sans extension : réglages dans ce navigateur ----------
  const kvDb = () => (kvDb.p ||= new Promise((ok, ko) => { const r = indexedDB.open('ice-site', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }));
  const kvTx = async (mode, fn) => { const d = await kvDb(); return new Promise((ok, ko) => { const t = d.transaction('kv', mode), out = fn(t.objectStore('kv')); t.oncomplete = () => ok(out); t.onerror = () => ko(t.error); t.onabort = () => ko(t.error); }); };
  const cles = k => k == null ? null : typeof k === 'string' ? [k] : Array.isArray(k) ? k : Object.keys(k);
  const local = {
    async get(k) {
      const out = k && typeof k === 'object' && !Array.isArray(k) ? { ...k } : {}, voulu = cles(k);
      await kvTx('readonly', s => { const c = s.openCursor(); c.onsuccess = () => { const x = c.result; if (!x) return; if (!voulu || voulu.includes(x.key)) out[x.key] = x.value; x.continue(); }; });
      return out;
    },
    async set(o) {
      const avant = await local.get(Object.keys(o));
      await kvTx('readwrite', s => { for (const [k, v] of Object.entries(o)) v === undefined ? s.delete(k) : s.put(v, k); });
      evenement({ ev: 'stock', zone: 'local', ch: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { oldValue: avant[k], newValue: v }])) });
    },
    async remove(k) { await kvTx('readwrite', s => { for (const x of cles(k)) s.delete(x); }); },
  };
  const manque = () => { dispatchEvent(new Event('ice-installer')); return { error: 'The ICE extension is needed to act on Vinted.' }; };
  const REPONSES = {
    publishedToday: () => ({ count: 0, max: 10 }), queueStatus: () => ({ queue: { ids: [], running: false } }), compteInfo: () => ({ compteVinted: null, comptesVus: {} }),
    licenceEtat: () => ({ active: false }), queueStart: manque, queueAjouter: manque, publish: manque, apprendreLancer: manque, bordereauxOuvrir: manque,
    queueStop: () => ({ ok: true }), eveil: () => ({ ok: true }), iceReprise: () => ({ ok: true }), telActiver: () => ({ ok: true }), miseDeCoteRetirer: () => ({ ok: true }),
    msgLog: () => ({ log: [] }), repostLog: () => ({ log: [] }), apprendreEtat: () => ({}), rapportLive: () => null, geminiAuto: () => ({ n: 0 }), geminiAutoEtat: () => null,
  };

  // ---------- Même forme que chrome.* ----------
  const stock = zone => EXT ? { get: k => rpc('stock.get', [zone, k ?? null]), set: o => rpc('stock.set', [zone, o]), remove: k => rpc('stock.remove', [zone, k]) } : local;
  const faux = {
    storage: { local: stock('local'), session: EXT ? stock('session') : { get: async () => ({}), set: async () => {}, remove: async () => {} }, onChanged: { addListener: f => ecouteStock.add(f), removeListener: f => ecouteStock.delete(f) } },
    runtime: {
      id: EXT?.id || 'site', getManifest: () => ({ version: EXT?.version || VERSION_SITE }), getURL: p => new URL(p, document.baseURI).href,
      sendMessage: async m => EXT ? rpc('msg', [m]) : (REPONSES[m?.type] || (() => ({ error: 'The ICE extension is needed for that.' })))(m),
      onMessage: { addListener: f => ecouteMsg.add(f), removeListener: f => ecouteMsg.delete(f) },
      reload: () => EXT ? rpc('recharger') : location.reload(),
    },
    tabs: {
      create: o => EXT ? rpc('onglet.ouvrir', [o.url]) : Promise.reject(new Error('extension missing')),
      update: (id, o) => EXT ? rpc('onglet.montrer', [id]) : Promise.reject(new Error('extension missing')),
      remove: id => EXT ? rpc('onglet.fermer', [id]) : Promise.reject(new Error('extension missing')),
    },
  };
  Object.defineProperty(window, 'chrome', { value: faux, configurable: true, writable: true });

  // ---------- Verrous partagés avec l'extension (jamais deux tris ou deux rédactions à la fois) ----------
  if (EXT && navigator.locks) {
    const request = async (nom, o, f) => {
      if (typeof o === 'function') { f = o; o = {}; }
      const cle = await rpc('verrou.prendre', [nom, !!o.ifAvailable]);
      if (!cle) return f(null);
      try { return await f({ name: nom, mode: 'exclusive' }); } finally { rpc('verrou.rendre', [cle]).catch(() => {}); }
    };
    Object.defineProperty(navigator, 'locks', { value: { request, query: () => rpc('verrou.liste') }, configurable: true });
  }
  window.iceSite = { ext: EXT, rpc, get pret() { return pret; }, version: VERSION_SITE };

  // L'extension a redémarré (mise à jour) : le lien est refait, sans recharger la page ni perdre ce qui est en train d'être écrit.
  if (EXT) {
    let rates = 0, enCours = false;
    const verifier = async () => {
      if (document.hidden || enCours) return; enCours = true;
      try { await rpc('ping', [], 6000); rates = 0; essais = 0; } catch { if (++rates >= 2) { rates = 0; branche?.remove(); } }
      enCours = false; if (rates) setTimeout(verifier, 500);
    };
    pret.then(() => { setInterval(verifier, 15000); document.addEventListener('visibilitychange', verifier); }).catch(() => {});
  }
})();
