/* Intro d'ICE : jouée à l'arrivée sur le site, par-dessus la page qui charge dessous.
   Un clic ou une touche la passe. Rien si la personne a demandé moins d'animations.
   A mettre dans <head> : <script src="/intro.js" data-intro="monte"></script> */
(() => {
  const balise = document.currentScript, W = window, D = document;
  const CLE = 'ice-intro', PAUSE = 4 * 3600e3; // une seule fois par visite (4 h)
  const U = ["M12.7 100V0H23.4V100Z", "M130.3 101.5Q119.5 101.5 110.3 97.5Q101.1 93.6 94.3 86.5Q87.5 79.4 83.7 70.1Q80 60.7 80 49.9Q80 39.1 83.7 29.8Q87.4 20.4 94.2 13.4Q101 6.5 110.1 2.5Q119.2 -1.5 129.9 -1.5Q141.4 -1.5 150.5 2.6Q159.5 6.7 166.4 13.8L159 21.1Q153.9 15.3 146.5 12.1Q139.1 8.8 129.9 8.8Q121.5 8.8 114.4 11.8Q107.3 14.9 102 20.5Q96.8 26 93.9 33.5Q91 41.1 91 49.9Q91 58.8 93.9 66.4Q96.8 73.9 102.1 79.5Q107.3 85.1 114.5 88.2Q121.6 91.2 130 91.2Q139.6 91.2 147.1 87.9Q154.6 84.5 159.8 78.7L167.1 86Q160.3 93.2 151 97.3Q141.7 101.5 130.3 101.5Z", "M221.6 100V0H232.3V100ZM228.7 100V90.3H287.5V100ZM228.7 53.5V44.1H282.8V53.5ZM228.7 9.7V0H286.7V9.7Z"];
  // Le glaçon : dessus, gauche, droite, coin taillé
  const G = ['M30.89 35.50L69.11 35.50L83.84 27.00L50.00 7.46L16.16 27.00Z', 'M27.89 40.70L13.16 32.20L13.16 71.27L47.00 90.80L47.00 73.80Z', 'M72.11 40.70L53.00 73.80L53.00 90.80L86.84 71.27L86.84 32.20Z', 'M35.28 41.50L50.00 67.00L64.72 41.50Z'];
  const COUL = ['#d3efff', '#3fb0f5', '#8bd3ff', '#ffffff'];

  const borne = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const part = (t, de, a) => borne((t - de) / (a - de));
  const sort = x => 1 - (1 - x) ** 4;               // arrive vite, se pose doucement
  const deux = x => x < .5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2;
  const mix = (a, b, x) => a + (b - a) * x;
  const el = (h) => { const d = D.createElement('div'); d.innerHTML = h; return d.firstElementChild; };

  const scenes = {
    // Le glaçon se monte, le nom sort de derrière, puis le logo file à sa place dans la page
    monte(boite) {
      const W0 = 222, svg = el(`<svg viewBox="0 0 ${W0} 100" style="position:absolute;left:50%;top:50%;width:min(66vw,333px);transform-origin:50% 50%;overflow:visible" fill="none">
        <defs><linearGradient id="iiR" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <clipPath id="iiC">${G.map(d => `<path d="${d}"/>`).join('')}</clipPath><clipPath id="iiM"><rect id="iiMr" x="0" y="-20" width="600" height="140"/></clipPath></defs>
        <g clip-path="url(#iiM)"><g id="iiN">${U.map(d => `<path d="${d}" fill="#fff"/>`).join('')}</g></g>
        <g id="iiG">${G.map((d, i) => `<path d="${d}" fill="${COUL[i]}"/>`).join('')}<g clip-path="url(#iiC)"><rect id="iiS" x="0" y="-20" width="34" height="140" fill="url(#iiR)" transform="skewX(-20)"/></g></g></svg>`);
      boite.append(svg);
      const $ = q => svg.querySelector(q), pieces = [...$('#iiG').children].slice(0, 4), lettres = [...$('#iiN').children];
      const DEP = [[0, -95, -14], [-92, 52, 18], [92, 52, -18], [0, 0, 0]];
      return { duree: 2350, part: 1700, dessine(t, tenir) {
        pieces.forEach((p, i) => {
          const x = sort(part(t, 60 + i * 60, 720 + i * 60)), k = i === 3 ? sort(part(t, 520, 860)) : 1, [a, b, r] = DEP[i];
          p.setAttribute('transform', i === 3 ? `translate(50 50) scale(${k}) translate(-50 -50)` : `translate(${a * (1 - x)} ${b * (1 - x)}) rotate(${r * (1 - x)} 50 50)`);
          p.setAttribute('opacity', borne(x * 2.2));
        });
        const choc = part(t, 600, 900), bat = 1 + .07 * Math.sin(Math.PI * choc) * (1 - choc);
        $('#iiS').setAttribute('x', mix(-40, 170, deux(part(t, 760, 1250))));
        const o = deux(part(t, 820, 1330)), dep = mix(W0 / 2 - 50, 0, o); // le glaçon glisse à gauche, le nom sort de derrière
        $('#iiG').setAttribute('transform', `translate(${dep} 0) translate(50 50) scale(${bat}) translate(-50 -50)`);
        $('#iiMr').setAttribute('x', dep + 62);
        lettres.forEach((l, i) => { const x = sort(part(t, 880 + i * 70, 1420 + i * 70)); l.setAttribute('transform', `translate(${mix([36, -16, -60][i], 105.4, x) + dep * (1 - x)} 31.37) scale(0.36)`); l.style.opacity = borne((x - .55) * 2.6) * (tenir ? 1 : 1 - part(t, 1700, 1960)); });
        let tr = 'translate(-50%,-50%)', f = 0;
        if (!tenir) {
          const cible = D.querySelector('.logo img, #brand .logo-ice'), x = deux(part(t, 1700, 2250)); f = part(t, 1720, 2200);
          const r = cible && cible.getBoundingClientRect(), L = svg.clientWidth || 1;
          if (r && r.width && r.top > -50) { const e = mix(1, r.height * 1.0 / (L / W0 * 100), x); tr = `translate(${mix(0, r.left + 50 * r.height / 100 * 1 + (W0 / 2 - 50) * r.height / 100 - boite.clientWidth / 2, x)}px,${mix(0, r.top + r.height / 2 - boite.clientHeight / 2, x)}px) translate(-50%,-50%) scale(${e})`; }
          else tr = `translate(-50%,-50%) scale(${mix(1, .9, x)})`;
          svg.style.opacity = 1 - part(t, 2200, 2350);
        }
        svg.style.transform = tr;
        boite.style.background = `rgba(9,10,12,${tenir ? 1 : 1 - f})`;
      } };
    },
  };

  let enCours = null;
  function jouer(nom, { film } = {}) {
    if (enCours) enCours();
    const boite = D.createElement('div'); boite.id = 'ice-intro'; boite.setAttribute('aria-hidden', 'true');
    boite.style.cssText = 'position:fixed;inset:0;z-index:2147483000;overflow:hidden;cursor:pointer;background:#090a0c;contain:strict';
    D.documentElement.append(boite);
    const sc = scenes[nom](boite); sc.dessine(0);
    if (film) return { sc, boite };
    let t0 = 0, img = 0, avance = 0, dernier = 0;
    const fini = () => { cancelAnimationFrame(img); removeEventListener('keydown', passer, true); clearTimeout(secours); boite.remove(); if (sc.fin) sc.fin(); if (enCours === fini) enCours = null; };
    const passer = () => { boite.style.pointerEvents = 'none'; boite.style.transition = 'opacity .18s'; boite.style.opacity = 0; setTimeout(fini, 190); };
    const secours = setTimeout(fini, sc.duree + 2500); // jamais bloqué devant la page
    const pas = now => {
      if (dernier) avance += Math.min(now - dernier, 50); dernier = now; // une page lente à charger ne fait pas sauter l'animation
      if (avance >= sc.duree) return fini();
      if (avance >= sc.part) boite.style.pointerEvents = 'none';
      sc.dessine(avance); img = requestAnimationFrame(pas);
    };
    enCours = fini; img = requestAnimationFrame(pas);
    boite.addEventListener('pointerdown', passer, { once: true }); addEventListener('keydown', passer, { capture: true, once: true });
  }
  W.ICE_INTRO = { jouer };

  const nom = balise && balise.dataset.intro;
  if (nom && scenes[nom]) try {
    const calme = matchMedia('(prefers-reduced-motion: reduce)').matches, vu = +localStorage.getItem(CLE) || 0;
    if (!calme && Date.now() - vu > PAUSE && D.visibilityState === 'visible') { localStorage.setItem(CLE, Date.now()); jouer(nom); }
  } catch (e) { /* stockage bloqué : pas d'intro, la page s'ouvre normalement */ }
})();
