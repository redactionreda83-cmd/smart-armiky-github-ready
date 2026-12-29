// ===== Moteur de la Planification Globale de Production (calculs, sans affichage ni base de données) =====
//
// Entrée : {
//   produits : [{ id, reference, demande: [12], temps (min/unité), stockInitial, stockSecurite, capaciteMax|null,
//                 stMax|null, cProduction, cStockage, cRupture, cSousTraitance }],
//   operateurs (par équipe), equipes, heuresJour, jours: [12], effectifMax|null, hsMax (h/opérateur/mois),
//   variation (%), serviceMin (%), modeNivellement: 'moyenne'|'sansRupture',
//   cRecrutement, cLicenciement, cHeureSup, cChangement }
//
// Conventions, identiques pour les trois stratégies :
//   Stock final = Stock initial + Production (+ sous-traitance) − Demande.
//   Un stock négatif = demande servie en retard. Chaque unité non servie dans son mois est comptée une fois en rupture.
//   Le stockage se paie sur le stock de fin de mois, s'il est positif.
//   Le salaire normal fait partie du coût de production unitaire.
//   Le coût des heures supplémentaires s'ajoute au coût de production unitaire.
//   Changements de série : (nombre de produits fabriqués dans le mois) − 1.
(function (root) {
  const Solveur = root.solver || (typeof require === "function" ? require("javascript-lp-solver") : null);
  const M = 12, T = Array.from({ length: M }, (_, i) => i);
  const som = (a) => a.reduce((s, x) => s + x, 0);
  const lim = (v) => (v === null || v === undefined ? Infinity : v);
  const haut = (x) => Math.ceil(x - 1e-6), bas = (x) => Math.floor(x + 1e-6);

  function preparer(e) {
    const E0 = e.operateurs * e.equipes;
    const H = e.jours.map((j) => j * e.heuresJour);                 // heures normales d'un opérateur, par mois
    return { ...e, E0, Emax: Math.max(E0, lim(e.effectifMax)), H, ouvert: H.map((h) => h > 0),
      produits: e.produits.map((p) => ({ ...p, h: p.temps / 60 })) };  // h = heures par unité
  }
  const heures = (e, plan, t) => som(e.produits.map((p, k) => plan[k][t] * p.h));

  // ---------- Bilan, coûts et contraintes d'un plan ----------
  function evaluer(e, nom, x, o, z, effectif) {
    const produits = e.produits.map((p, k) => {
      let s = p.stockInitial;
      const mois = T.map((t) => {
        const debut = s;
        s = debut + x[k][t] + o[k][t] + z[k][t] - p.demande[t];
        return { demande: p.demande[t], normale: x[k][t], hs: o[k][t], hsHeures: o[k][t] * p.h, st: z[k][t], stockDebut: debut, stock: s,
          rupture: Math.min(p.demande[t], Math.max(0, -s)), sousSecurite: s < p.stockSecurite - 1e-6 };
      });
      return { id: p.id, reference: p.reference, designation: p.designation, mois };
    });
    const mois = T.map((t) => {
      const l = produits.map((p) => p.mois[t]), av = t ? effectif[t - 1] : e.E0;
      const c = (f) => som(l.map(f));
      return { demande: c((m) => m.demande), normale: c((m) => m.normale), hs: c((m) => m.hs), hsHeures: c((m) => m.hsHeures), st: c((m) => m.st),
        stock: c((m) => m.stock), stockPositif: c((m) => Math.max(0, m.stock)), rupture: c((m) => m.rupture),
        effectif: effectif[t], recrutement: Math.max(0, effectif[t] - av), licenciement: Math.max(0, av - effectif[t]),
        heuresUtilisees: heures(e, x, t), heuresDisponibles: effectif[t] * e.H[t],
        changements: Math.max(0, l.filter((m) => m.normale + m.hs > 0).length - 1) };
    });
    const parProduit = (f) => som(e.produits.map((p, k) => som(produits[k].mois.map((m) => f(m, p)))));
    const couts = {
      production: parProduit((m, p) => (m.normale + m.hs) * p.cProduction),
      stockage: parProduit((m, p) => Math.max(0, m.stock) * p.cStockage),
      rupture: parProduit((m, p) => m.rupture * p.cRupture),
      recrutement: som(mois.map((m) => m.recrutement)) * e.cRecrutement,
      licenciement: som(mois.map((m) => m.licenciement)) * e.cLicenciement,
      heuresSup: som(mois.map((m) => m.hsHeures)) * e.cHeureSup,
      sousTraitance: parProduit((m, p) => m.st * p.cSousTraitance),
      changement: som(mois.map((m) => m.changements)) * e.cChangement,
    };
    const total = som(Object.values(couts));
    const dem = som(mois.map((m) => m.demande)), rupt = som(mois.map((m) => m.rupture)), dispo = som(mois.map((m) => m.heuresDisponibles));
    const r = { nom, produits, mois, couts, total,
      stockMoyen: som(mois.map((m) => m.stockPositif)) / M, rupture: rupt, satisfaction: dem > 0 ? 100 * (1 - rupt / dem) : 100,
      utilisation: dispo > 0 ? 100 * som(mois.map((m) => m.heuresUtilisees)) / dispo : null,
      // Le retard restant en fin d'année n'est jamais produit : son coût manque au total
      retardFinal: som(produits.map((p) => Math.max(0, -p.mois[M - 1].stock))),
      moisSousSecurite: T.filter((t) => produits.some((p) => p.mois[t].sousSecurite)) };

    // Contraintes industrielles, revérifiées sur le plan obtenu
    const tol = 1e-6;
    const c = [
      { nom: "Heures de travail", ok: mois.every((m) => m.heuresUtilisees <= m.heuresDisponibles + tol) },
      { nom: "Heures supplémentaires", ok: mois.every((m) => m.hsHeures <= m.effectif * e.hsMax + tol) },
      { nom: "Capacité maximale", ok: e.produits.every((p, k) => produits[k].mois.every((m) => m.normale + m.hs <= lim(p.capaciteMax) + tol)) },
      { nom: "Effectif maximum", ok: effectif.every((n) => n <= e.Emax) },
      { nom: "Sous-traitance maximale", ok: e.produits.every((p, k) => produits[k].mois.every((m) => m.st <= lim(p.stMax) + tol)) },
      { nom: `Satisfaction de la demande ≥ ${e.serviceMin} %`, ok: r.satisfaction >= e.serviceMin - tol },
      { nom: "Aucun retard en fin d'année", ok: r.retardFinal <= tol },
    ];
    r.contraintes = c; r.realisable = c.every((x) => x.ok);
    return r;
  }
  const zeros = (e) => e.produits.map(() => Array(M).fill(0));

  // Réduit un plan proportionnellement si les heures manquent
  function limiter(e, qte, dispo) {
    const h = som(qte.map((q, k) => q * e.produits[k].h));
    return h > dispo + 1e-6 ? qte.map((q) => bas(q * dispo / h)) : qte;
  }

  // ---------- 1. Nivellement ----------
  function nivellement(e) {
    const n = e.ouvert.filter(Boolean).length;
    const moyenne = [], sansRupture = [];
    e.produits.forEach((p) => {
      moyenne.push(n ? haut(Math.max(0, som(p.demande) + p.stockSecurite - p.stockInitial) / n) : 0);
      let cum = 0, jours = 0, max = 0;
      T.forEach((t) => { cum += p.demande[t]; if (e.ouvert[t]) jours++; if (jours) max = Math.max(max, (cum + p.stockSecurite - p.stockInitial) / jours); });
      sansRupture.push(haut(Math.max(0, max)));
    });
    let q = (e.modeNivellement === "sansRupture" ? sansRupture : moyenne).map((v, k) => Math.min(v, bas(lim(e.produits[k].capaciteMax))));
    const h = som(q.map((v, k) => v * e.produits[k].h)), Hmin = Math.min(...e.H.filter((x) => x > 0));
    // Effectif stable toute l'année : on garde l'effectif actuel, on recrute en janvier si nécessaire
    const effectif = n ? Math.min(e.Emax, Math.max(e.E0, haut(h / Hmin))) : e.E0;
    if (n) q = limiter(e, q, effectif * Hmin);
    const x = q.map((v) => T.map((t) => (e.ouvert[t] ? v : 0)));
    return { ...evaluer(e, "Nivellement", x, zeros(e), zeros(e), Array(M).fill(effectif)), niveau: q, niveauMoyen: moyenne, niveauSansRupture: sansRupture };
  }

  // ---------- 2. Synchrone ----------
  function synchrone(e) {
    const x = zeros(e), effectif = [], s = e.produits.map((p) => p.stockInitial);
    T.forEach((t) => {
      const avant = t ? effectif[t - 1] : e.E0;
      let q = e.produits.map((p, k) => (e.ouvert[t] ? Math.min(Math.max(0, haut(p.demande[t] + p.stockSecurite - s[k])), bas(lim(p.capaciteMax))) : 0));
      let n = avant;                                                 // mois fermé : effectif conservé
      if (e.ouvert[t]) {
        n = Math.min(e.Emax, haut(som(q.map((v, k) => v * e.produits[k].h)) / e.H[t]));
        q = limiter(e, q, n * e.H[t]);
      }
      effectif.push(n);
      q.forEach((v, k) => { x[k][t] = v; s[k] += v - e.produits[k].demande[t]; });
    });
    return evaluer(e, "Synchrone", x, zeros(e), zeros(e), effectif);
  }

  // ---------- 3. Mixte : programme linéaire ----------
  // Minimise production + stockage + heures sup. + sous-traitance + recrutement, avec :
  //   production interne (normale + heures sup.) = base ± variation autorisée. Les heures sup. coûtant plus cher,
  //   elles ne servent donc que lorsque les heures normales du mois sont épuisées ; effectif stable après l'ajustement de janvier ;
  //   demande et stock de sécurité respectés dès que c'est possible (pénalité forte sinon).
  function resoudre(e, recrutes) {
    const v = {}, c = {}, contr = (n, b) => { c[n] = b; };
    const Hmin = Math.min(...e.H.filter((x) => x > 0), Infinity), P = e.produits;
    const pen = 10 * Math.max(1, ...P.map((p) => p.cProduction + p.cSousTraitance + p.h * e.cHeureSup + M * p.cStockage + (Number.isFinite(Hmin) ? e.cRecrutement * p.h / Hmin : 0)));
    const marge = som(P.map((p) => p.h));                            // réserve d'une unité par produit pour l'arrondi
    const va = v.R = { cout: e.cRecrutement };
    if (recrutes !== null) { contr("R", { equal: recrutes }); va.R = 1; }
    else if (Number.isFinite(e.Emax)) { contr("R", { max: e.Emax - e.E0 }); va.R = 1; }
    T.forEach((t) => {
      if (!e.ouvert[t]) return;
      contr("ht" + t, { max: Math.max(0, e.E0 * e.H[t] - marge) }); va["ht" + t] = -e.H[t];
      contr("hs" + t, { max: Math.max(0, e.E0 * e.hsMax - marge) }); va["hs" + t] = -e.hsMax;
    });
    const va2 = e.variation / 100;
    P.forEach((p, k) => {
      const B = v["B" + k] = { cout: 0 };
      T.forEach((t) => {
        const i = k + "_" + t, bil = "bil" + i, suiv = "bil" + k + "_" + (t + 1);
        contr(bil, { equal: t ? -p.demande[t] : p.stockInitial - p.stockSecurite - p.demande[t] });
        const flux = (cout, signe) => { const o = { cout, [bil]: signe }; if (t < M - 1) o[suiv] = -signe; return o; };
        v["u" + i] = flux(p.cStockage, 1);                           // stock au-dessus du stock de sécurité
        if (p.stockSecurite > 0) { v["d" + i] = flux(pen - p.cStockage, -1); v["d" + i]["d" + i] = 1; contr("d" + i, { max: p.stockSecurite }); }
        v["b" + i] = flux(2 * pen, -1);                              // demande en retard
        v["z" + i] = { cout: p.cSousTraitance, [bil]: -1 };
        if (p.stMax !== null && p.stMax !== undefined) { contr("st" + i, { max: Math.max(0, p.stMax - (p.stMax > 0 ? 1 : 0)) }); v["z" + i]["st" + i] = 1; }
        if (!e.ouvert[t]) return;
        const x = v["x" + i] = { cout: p.cProduction, [bil]: -1, ["ht" + t]: p.h, ["max" + i]: 1, ["min" + i]: 1 };
        const o = v["o" + i] = { cout: p.cProduction + p.h * e.cHeureSup, [bil]: -1, ["hs" + t]: p.h, ["max" + i]: 1, ["min" + i]: 1 };
        contr("max" + i, { max: 0 }); contr("min" + i, { min: 0 });
        B["max" + i] = -(1 + va2); B["min" + i] = -(1 - va2);
        if (p.capaciteMax !== null && p.capaciteMax !== undefined) { contr("cap" + i, { max: Math.max(0, p.capaciteMax - 2) }); x["cap" + i] = 1; o["cap" + i] = 1; }
      });
    });
    const s = Solveur.Solve({ optimize: "cout", opType: "min", constraints: c, variables: v });
    if (!s.feasible) return null;
    const lire = (l, k) => T.map((t) => Math.max(0, s[l + k + "_" + t] || 0));
    // Arrondi à l'unité sur le cumul : jamais moins que la solution continue
    const entier = (a) => { let c1 = 0, r = 0; return a.map((q) => { c1 += q; const n = Math.max(0, haut(c1 - 1e-5) - r); r += n; return n; }); };
    return { R: s.R || 0, cout: s.result, base: P.map((_, k) => s["B" + k] || 0),
      x: P.map((_, k) => entier(lire("x", k))), o: P.map((_, k) => entier(lire("o", k))), z: P.map((_, k) => entier(lire("z", k))) };
  }
  function mixte(e) {
    // Le coût est convexe en fonction du nombre de recrutements : l'optimum entier est voisin de l'optimum continu
    const lib = resoudre(e, null);
    if (!lib) return null;
    const max = e.Emax - e.E0;
    let best = null;
    for (const R of new Set([Math.floor(lib.R), Math.ceil(lib.R - 1e-7)].map((r) => Math.min(max, Math.max(0, r))))) {
      const s = resoudre(e, R);
      if (s && (!best || s.cout < best.cout)) best = { ...s, R };
    }
    if (!best) return null;
    return { ...evaluer(e, "Mixte", best.x, best.o, best.z, Array(M).fill(e.E0 + best.R)), base: best.base.map(Math.round) };
  }

  // ---------- Ensemble et recommandation ----------
  function calculer(entree) {
    const e = preparer(entree);
    const s = { nivellement: nivellement(e), synchrone: synchrone(e), mixte: mixte(e) };
    const ok = Object.keys(s).filter((k) => s[k] && s[k].realisable).sort((a, b) => s[a].total - s[b].total);
    return { ...s, recommandee: ok[0] || null, entree: e };
  }

  const api = { calculer, preparer, resoudre };
  root.PGP = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
