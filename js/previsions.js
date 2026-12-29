// ===== Moteur de prévision (calculs statistiques, sans affichage ni base de données) =====
// Entrée : série mensuelle [{ annee, mois (1-12), quantite }]
//   - un mois absent = donnée manquante (jamais remplacée par 0)
//   - un mois saisi à 0 = demande nulle
// Modèles comparés, avec le même nombre de paramètres (tendance linéaire + 12 coefficients) :
//   Additif         Y(t) = T(t) + S(t) + E(t)
//   Multiplicatif   Y(t) = T(t) × S(t) × E(t)
// Estimation par moindres carrés. Lois de Student et de Fisher : bibliothèque jStat.
(function (root) {
  const jStat = root.jStat || (typeof require === "function" ? require("jstat").jStat : null);

  const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août",
    "Septembre", "Octobre", "Novembre", "Décembre"];
  const SEUIL = 0.05;        // seuil de signification des tests
  const AIC_MIN = 4;         // écart d'AIC minimal entre les deux modèles pour pouvoir conclure
                             // (AIC = n·ln(erreur²) + 2k ; au-dessus de 4, la préférence est nette)

  const moy = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const som = (a) => a.reduce((s, x) => s + x, 0);
  const indice = (annee, mois) => annee * 12 + (mois - 1);
  const annee = (t) => Math.floor(t / 12);
  const mois = (t) => (t % 12) + 1;

  // ---------- Algèbre ----------
  // Inverse d'une matrice (Gauss-Jordan avec pivot) ; null si singulière
  function inverse(M) {
    const n = M.length;
    const A = M.map((l, i) => [...l, ...l.map((_, j) => (i === j ? 1 : 0))]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
      if (Math.abs(A[p][c]) < 1e-10) return null;
      [A[c], A[p]] = [A[p], A[c]];
      const d = A[c][c];
      for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
      for (let i = 0; i < n; i++) {
        if (i === c) continue;
        const f = A[i][c];
        if (f) for (let j = 0; j < 2 * n; j++) A[i][j] -= f * A[c][j];
      }
    }
    return A.map((l) => l.slice(n));
  }
  const gram = (X) => X[0].map((_, i) => X[0].map((_, j) => som(X.map((l) => l[i] * l[j]))));
  const fois = (M, v) => M.map((l) => som(l.map((x, j) => x * v[j])));
  const levier = (inv, x) => som(fois(inv, x).map((v, i) => v * x[i]));

  function moindresCarres(X, y) {
    const inv = inverse(gram(X));
    if (!inv) return null;
    const b = fois(inv, X[0].map((_, i) => som(X.map((l, k) => l[i] * y[k]))));
    return { b, inv };
  }

  // ---------- Modèles ----------
  // Le temps est centré sur t0 pour la stabilité numérique
  const ligneAdd = (u, m) => [u, ...MOIS.map((_, i) => (i === m - 1 ? 1 : 0))];

  function ajusterAdditif(s) {
    const t0 = moy(s.map((p) => p.t));
    const r = moindresCarres(s.map((p) => ligneAdd(p.t - t0, mois(p.t))), s.map((p) => p.y));
    if (!r) return null;
    const base = moy(r.b.slice(1));
    const S = r.b.slice(1).map((x) => x - base);           // somme des S = 0
    const T = (t) => base + r.b[0] * (t - t0);
    const f = (t) => T(t) + S[mois(t) - 1];
    const ddl = s.length - 13;
    const sigma = ddl > 0 ? Math.sqrt(som(s.map((p) => (p.y - f(p.t)) ** 2)) / ddl) : null;
    return {
      type: "additif", S, T, f, ddl, sigma, pente: r.b[0], base,
      marge: (t) => sigma === null ? null
        : jStat.studentt.inv(0.975, ddl) * sigma * Math.sqrt(1 + levier(r.inv, ligneAdd(t - t0, mois(t)))),
    };
  }

  // Moindres carrés alternés sur (a + b·u) × S(m), moyenne des S = 1
  function ajusterMultiplicatif(s) {
    if (moy(s.map((p) => p.y)) <= 0) return null;
    const t0 = moy(s.map((p) => p.t));
    const u = s.map((p) => p.t - t0), m = s.map((p) => mois(p.t) - 1), y = s.map((p) => p.y);
    let S = Array(12).fill(1), a = moy(y), b = 0, avant = Infinity;
    for (let k = 0; k < 500; k++) {
      const r = moindresCarres(u.map((x, i) => [S[m[i]], x * S[m[i]]]), y);
      if (!r) return null;
      [a, b] = r.b;
      S = S.map((_, j) => {
        let n = 0, d = 0;
        for (let i = 0; i < y.length; i++) if (m[i] === j) { const T = a + b * u[i]; n += y[i] * T; d += T * T; }
        return d > 0 ? n / d : 1;
      });
      const c = moy(S);
      if (!(c > 0)) return null;
      S = S.map((x) => x / c); a *= c; b *= c;
      const sce = som(y.map((v, i) => (v - (a + b * u[i]) * S[m[i]]) ** 2));
      if (Math.abs(avant - sce) <= 1e-12 * (1 + sce)) break;
      avant = sce;
    }
    const T = (t) => a + b * (t - t0);
    const f = (t) => T(t) * S[mois(t) - 1];
    // Le modèle n'a de sens que si la tendance et les coefficients restent positifs
    if (s.some((p) => T(p.t) <= 0) || S.some((x) => x < 0)) return null;
    const ddl = s.length - 13;
    // Erreur E(t) multiplicative : l'écart-type est relatif au niveau prévu
    const val = s.filter((p) => f(p.t) > 0);
    const sigma = ddl > 0 ? Math.sqrt(som(val.map((p) => (p.y / f(p.t) - 1) ** 2)) / ddl) : null;
    // Levier (méthode delta) sur la forme relative
    const jac = (t) => { const x = t - t0, j = mois(t) - 1; return [x / T(t), ...S.map((v, i) => (i === j ? 1 : 0))]; };
    const inv = inverse(gram(s.map((p) => jac(p.t))));
    return {
      type: "multiplicatif", S, T, f, ddl, sigma, pente: b, base: a,
      marge: (t) => sigma === null || !inv || T(t) <= 0 ? null
        : jStat.studentt.inv(0.975, ddl) * sigma * Math.abs(f(t)) * Math.sqrt(1 + levier(inv, jac(t))),
    };
  }

  // Tendance linéaire seule
  function ajusterTendance(s) {
    if (s.length < 3) return null;
    const t0 = moy(s.map((p) => p.t));
    const r = moindresCarres(s.map((p) => [1, p.t - t0]), s.map((p) => p.y));
    if (!r) return null;
    const f = (t) => r.b[0] + r.b[1] * (t - t0);
    const ddl = s.length - 2;
    const sigma = Math.sqrt(som(s.map((p) => (p.y - f(p.t)) ** 2)) / ddl);
    const et = sigma * Math.sqrt(r.inv[1][1]);
    const stat = et > 0 ? Math.abs(r.b[1] / et) : (r.b[1] ? Infinity : 0);
    return {
      type: "tendance", f, T: f, ddl, sigma, pente: r.b[1], base: r.b[0],
      p: stat === Infinity ? 0 : 2 * (1 - jStat.studentt.cdf(stat, ddl)),
      marge: (t) => jStat.studentt.inv(0.975, ddl) * sigma * Math.sqrt(1 + levier(r.inv, [1, t - t0])),
    };
  }

  // Niveau moyen (12 derniers mois observés)
  function ajusterMoyenne(s) {
    const d = s.slice(-12).map((p) => p.y);
    const m = moy(d), ddl = d.length - 1;
    const sigma = ddl > 0 ? Math.sqrt(som(d.map((x) => (x - m) ** 2)) / ddl) : null;
    return {
      type: "moyenne", f: () => m, T: () => m, ddl, sigma, pente: 0, base: m,
      marge: () => sigma === null ? null : jStat.studentt.inv(0.975, ddl) * sigma * Math.sqrt(1 + 1 / d.length),
    };
  }

  // Croston, variante Syntetos-Boylan, pour les demandes intermittentes
  function ajusterCroston(s, alpha = 0.1) {
    let z = null, x = null, q = 1;
    for (const p of s) {
      if (p.y > 0) {
        if (z === null) { z = p.y; x = q; } else { z += alpha * (p.y - z); x += alpha * (q - x); }
        q = 1;
      } else q++;
    }
    if (z === null) return null;
    const m = (1 - alpha / 2) * z / x;
    return { type: "croston", f: () => m, T: () => m, ddl: s.length - 1, sigma: null, pente: 0, base: m, marge: () => null };
  }

  // Moyenne des deux modèles saisonniers (quand on ne peut pas les départager)
  function combiner(A, M) {
    return {
      type: "combinaison", S: null, pente: (A.pente + M.pente) / 2, base: (A.base + M.base) / 2,
      T: (t) => (A.T(t) + M.T(t)) / 2, f: (t) => (A.f(t) + M.f(t)) / 2, ddl: A.ddl, sigma: A.sigma,
      marge: (t) => { const a = A.marge(t), m = M.marge(t); return a === null || m === null ? null : Math.max(a, m); },
    };
  }

  // ---------- Erreurs ----------
  function erreurs(reel, prevu) {
    if (!reel.length) return null;
    const e = reel.map((y, i) => y - prevu[i]);
    const nz = reel.map((y, i) => [y, prevu[i]]).filter(([y]) => y !== 0);
    return {
      n: reel.length,
      mae: moy(e.map(Math.abs)),
      rmse: Math.sqrt(moy(e.map((x) => x * x))),
      mape: nz.length ? 100 * moy(nz.map(([y, p]) => Math.abs((y - p) / y))) : null,
      mapeMoisExclus: reel.length - nz.length,           // le MAPE est impossible si la demande vaut 0
    };
  }
  const evaluer = (mod, s) => mod && erreurs(s.map((p) => p.y), s.map((p) => Math.max(0, mod.f(p.t))));

  // ---------- Préparation ----------
  function serie(lignes) {
    const g = new Map();
    for (const l of lignes) {
      const t = indice(Number(l.annee), Number(l.mois));
      g.set(t, (g.get(t) || 0) + Number(l.quantite));
    }
    return [...g].map(([t, y]) => ({ t, y })).sort((a, b) => a.t - b.t);
  }

  // Saisonnalité estimable : 24 mois observés et chaque mois vu au moins 2 fois
  function saisonEstimable(s) {
    const n = Array(12).fill(0);
    s.forEach((p) => n[mois(p.t) - 1]++);
    return s.length >= 24 && n.every((x) => x >= 2);
  }

  // Test F : les 12 mois ont-ils le même niveau, une fois la tendance retirée ?
  function testSaison(s) {
    if (!saisonEstimable(s)) return null;
    const A = ajusterAdditif(s), L = ajusterTendance(s);
    if (!A || !L) return null;
    const sce1 = som(s.map((p) => (p.y - A.f(p.t)) ** 2));
    const sce0 = som(s.map((p) => (p.y - L.f(p.t)) ** 2));
    const ddl = s.length - 13;
    if (sce0 <= 1e-9 * (1 + som(s.map((p) => p.y * p.y)))) return { F: 0, p: 1, force: 0 };
    const F = ((sce0 - sce1) / 11) / (sce1 / ddl);
    return { F, p: sce1 <= 1e-12 * sce0 ? 0 : 1 - jStat.centralF.cdf(F, 11, ddl), force: 1 - sce1 / sce0 };
  }

  // Années complètes : l'écart-type saisonnier augmente-t-il avec le niveau ? (Buys-Ballot)
  function buysBallot(s) {
    const par = new Map();
    s.forEach((p) => { const a = annee(p.t); if (!par.has(a)) par.set(a, []); par.get(a).push(p.y); });
    return [...par].filter(([, v]) => v.length === 12).map(([a, v]) => {
      const m = moy(v), e = Math.sqrt(moy(v.map((x) => (x - m) ** 2)));
      return { annee: a, moyenne: m, ecartType: e, cv: m > 0 ? e / m : null };
    });
  }

  // ---------- Choix du modèle ----------
  function choisir(s) {
    const nb = s.length;
    const zeros = nb ? s.filter((p) => p.y === 0).length / nb : 0;
    const saison = testSaison(s);
    const tendance = ajusterTendance(s);
    const r = { statut: "NON DÉTERMINÉ", modele: null, methode: "", raison: "", saison, tendance, zeros,
      additif: null, multiplicatif: null, errAdd: null, errMul: null, ecart: null, deltaAIC: null, buysBallot: buysBallot(s) };

    if (nb < 3) {
      r.raison = `Seulement ${nb} mois d'historique : il en faut au moins 3 pour une estimation, et 24 pour analyser la saisonnalité.`;
      return r;
    }
    const alternative = (pourquoi) => {
      r.raison = pourquoi;
      if (zeros >= 0.3) {
        r.modele = ajusterCroston(s);
        r.methode = "Croston (demande intermittente)";
        if (r.modele) return r;
      }
      if (nb >= 12 && tendance && tendance.p < SEUIL) { r.modele = tendance; r.methode = "Tendance linéaire sans saisonnalité"; }
      else { r.modele = ajusterMoyenne(s); r.methode = "Moyenne des 12 derniers mois observés"; }
      return r;
    };

    if (!saison) return alternative(nb < 24
      ? `L'historique compte ${nb} mois. Il faut au moins 24 mois, avec chaque mois présent 2 fois, pour mesurer la saisonnalité.`
      : "Certains mois de l'année ne sont pas présents au moins 2 fois : la saisonnalité ne peut pas être mesurée.");

    r.additif = ajusterAdditif(s);
    r.multiplicatif = ajusterMultiplicatif(s);
    r.errAdd = evaluer(r.additif, s);
    r.errMul = evaluer(r.multiplicatif, s);

    if (saison.p >= SEUIL) return alternative(
      `Les écarts entre les mois ne sont pas significatifs (test F, p = ${saison.p.toFixed(3).replace(".", ",")}) : pas de saisonnalité démontrée, donc rien ne permet de choisir entre additif et multiplicatif.`);

    if (!r.multiplicatif) {
      r.modele = r.additif; r.methode = "Décomposition additive";
      r.raison = "Une saisonnalité est présente, mais le modèle multiplicatif n'est pas applicable à cette série (tendance ou coefficients nuls ou négatifs). La comparaison est impossible ; la décomposition additive est utilisée comme méthode de remplacement.";
      return r;
    }

    const eA = r.errAdd.rmse, eM = r.errMul.rmse, max = Math.max(eA, eM);
    r.ecart = max > 1e-9 ? Math.abs(eA - eM) / max : 0;
    r.deltaAIC = Math.min(eA, eM) > 1e-9 * (1 + moy(s.map((p) => p.y))) ? 2 * nb * Math.abs(Math.log(eA / eM)) : (r.ecart > 0.5 ? Infinity : 0);
    if (r.deltaAIC < AIC_MIN) {
      r.modele = combiner(r.additif, r.multiplicatif); r.methode = "Moyenne des modèles additif et multiplicatif";
      r.raison = `La saisonnalité est nette, mais les deux modèles donnent presque la même erreur (écart d'AIC de ${r.deltaAIC.toFixed(1).replace(".", ",")}, minimum exigé : ${AIC_MIN}). Les données ne permettent pas de les départager.`;
      return r;
    }
    const pc = (100 * r.ecart).toFixed(0);
    if (eA < eM) {
      r.statut = "ADDITIF"; r.modele = r.additif; r.methode = "Décomposition additive";
      r.raison = `Les écarts saisonniers restent à peu près constants en quantité quand le niveau change : l'erreur (RMSE) du modèle additif est ${pc} % plus faible.`;
    } else {
      r.statut = "MULTIPLICATIF"; r.modele = r.multiplicatif; r.methode = "Décomposition multiplicative";
      r.raison = `Les écarts saisonniers évoluent en proportion du niveau de la demande : l'erreur (RMSE) du modèle multiplicatif est ${pc} % plus faible.`;
    }
    return r;
  }

  // ---------- Précision ----------
  // Test réel : on cache les 12 derniers mois et on les prévoit avec le reste.
  function precision(s, choix) {
    if (!choix.modele) return null;
    const fin = s.length ? s[s.length - 1].t : 0;
    const app = s.filter((p) => p.t <= fin - 12), test = s.filter((p) => p.t > fin - 12);
    if (saisonEstimable(app) && test.length >= 6) {
      const c = choisir(app);
      if (c.modele) {
        const A = ajusterAdditif(app), M = ajusterMultiplicatif(app);
        return { ...evaluer(c.modele, test), type: "test", additif: evaluer(A, test), multiplicatif: evaluer(M, test) };
      }
    }
    return { ...evaluer(choix.modele, s), type: "ajustement", additif: choix.errAdd, multiplicatif: choix.errMul };
  }

  // ---------- Analyse de l'historique ----------
  function analyser(lignes) {
    const s = serie(lignes);
    if (!s.length) return null;
    const debut = s[0].t, fin = s[s.length - 1].t;
    const vus = new Set(s.map((p) => p.t));
    const manquants = [];
    for (let t = debut; t <= fin; t++) if (!vus.has(t)) manquants.push({ annee: annee(t), mois: mois(t) });

    const annees = [...new Set(s.map((p) => annee(p.t)))].map((a) => {
      const v = s.filter((p) => annee(p.t) === a);
      const m = Array(12).fill(null);
      v.forEach((p) => { m[mois(p.t) - 1] = p.y; });
      return { annee: a, mois: m, total: som(v.map((p) => p.y)), nb: v.length };
    });
    annees.forEach((a, i) => {
      const b = annees[i - 1];
      a.evolution = b && b.annee === a.annee - 1 && a.nb === 12 && b.nb === 12 && b.total > 0 ? 100 * (a.total / b.total - 1) : null;
    });

    const choix = choisir(s);
    // Variations importantes : écart au modèle supérieur à 2,5 écarts-types robustes (MAD)
    const variations = [];
    if (choix.modele && s.length >= 12) {
      const res = s.map((p) => p.y - choix.modele.f(p.t));
      const tri = [...res].sort((a, b) => a - b), med = tri[Math.floor(tri.length / 2)];
      const ec = res.map((x) => Math.abs(x - med)).sort((a, b) => a - b)[Math.floor(res.length / 2)] * 1.4826;
      if (ec > 1e-6 * (1 + moy(s.map((p) => p.y)))) s.forEach((p, i) => {
        if (Math.abs(res[i] - med) > 2.5 * ec) variations.push({
          annee: annee(p.t), mois: mois(p.t), reel: p.y, attendu: Math.max(0, choix.modele.f(p.t)) });
      });
    }
    const moyMois = Array.from({ length: 12 }, (_, i) => {
      const v = s.filter((p) => mois(p.t) === i + 1).map((p) => p.y);
      return v.length ? moy(v) : null;
    });
    const y = s.map((p) => p.y);
    return { serie: s, debut, fin, manquants, annees, choix, variations, moyMois,
      total: som(y), moyenne: moy(y), precision: precision(s, choix) };
  }

  // ---------- Prévision d'une année ----------
  // Année déjà complète : prévue uniquement avec les mois d'avant (vérification honnête).
  // Année entamée : les mois connus sont repris, seuls les mois restants sont prévus.
  // decimales : 0 pour des pièces, 2 pour des mètres ou des kilos
  function prevoir(lignes, an, decimales = 0) {
    const arr = (x) => (x === null ? null : Math.round(x * 10 ** decimales) / 10 ** decimales);
    const tout = serie(lignes);
    const connus = tout.filter((p) => annee(p.t) === an);
    const complete = connus.length === 12;
    const s = complete ? tout.filter((p) => annee(p.t) < an) : tout.filter((p) => annee(p.t) <= an);
    if (!s.length) return { erreur: `Aucun historique avant ${an}.` };
    const finHist = s[s.length - 1].t;
    if (an > annee(finHist) + 5) return { erreur: `${an} est trop loin de l'historique (dernier mois : ${MOIS[mois(finHist) - 1]} ${annee(finHist)}). Choisissez une année plus proche.` };
    const choix = choisir(s);
    if (!choix.modele) return { erreur: choix.raison };

    const reel = new Map(connus.map((p) => [mois(p.t), p.y]));
    let negatif = false;
    const lignesP = MOIS.map((nom, i) => {
      const t = indice(an, i + 1), h = reel.has(i + 1) ? reel.get(i + 1) : null;
      if (!complete && h !== null) return { mois: i + 1, nom, historique: h, prevision: h, bas: null, haut: null, connu: true };
      const v = choix.modele.f(t), mg = choix.modele.marge(t);
      if (v < 0) negatif = true;
      return { mois: i + 1, nom, historique: h, prevision: arr(Math.max(0, v)), connu: false,
        bas: mg === null ? null : arr(Math.max(0, v - mg)), haut: mg === null ? null : arr(Math.max(0, v + mg)) };
    });
    const v = lignesP.map((l) => l.prevision), total = som(v);
    const plat = Math.max(...v) - Math.min(...v) < 1e-6 * (1 + Math.max(...v));
    return {
      annee: an, complete, partielle: connus.length > 0 && !complete, lignes: lignesP, choix, negatif,
      total, moyenne: total / 12,
      totalHistorique: connus.length ? som(connus.map((p) => p.y)) : null,
      moisFort: plat ? null : lignesP[v.indexOf(Math.max(...v))], moisFaible: plat ? null : lignesP[v.indexOf(Math.min(...v))],
      precision: precision(s, choix),
      ecartReel: complete ? erreurs(connus.map((p) => p.y), v) : null,
      debut: s[0].t, fin: finHist, nbMois: s.length, horizon: an - annee(finHist),
    };
  }

  // ---------- Besoins en composants ----------
  // plans : [{ id, mois: [12 quantités] }] = quantités de produits finis à fournir
  // nomenclatures : [{ produit_id, composant_id, quantite }], à plusieurs niveaux
  // Résultat : Map composant acheté → { mois: [12], produits: Map produit fini → quantité annuelle }
  function besoins(plans, nomenclatures, estProduit) {
    const enfants = new Map();
    nomenclatures.forEach((n) => { if (!enfants.has(n.produit_id)) enfants.set(n.produit_id, []); enfants.get(n.produit_id).push(n); });
    const res = new Map(), sansNomenclature = new Set();
    const descendre = (id, coef, plan, chemin) => {
      const l = enfants.get(id);
      if (!l) { sansNomenclature.add(id); return; }
      for (const n of l) {
        const c = coef * Number(n.quantite);
        if (estProduit(n.composant_id)) { if (!chemin.includes(n.composant_id)) descendre(n.composant_id, c, plan, [...chemin, n.composant_id]); continue; }
        if (!res.has(n.composant_id)) res.set(n.composant_id, { mois: Array(12).fill(0), produits: new Map() });
        const r = res.get(n.composant_id);
        plan.mois.forEach((v, i) => { r.mois[i] += v * c; });
        r.produits.set(plan.id, (r.produits.get(plan.id) || 0) + som(plan.mois) * c);
      }
    };
    plans.forEach((p) => descendre(p.id, 1, p, [p.id]));
    return { composants: res, sansNomenclature };
  }

  const api = { besoins, MOIS, serie, analyser, prevoir, choisir, erreurs, indice, anneeDe: annee, moisDe: mois,
    ajusterAdditif, ajusterMultiplicatif, ajusterTendance, ajusterCroston, testSaison };
  root.Previsions = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
