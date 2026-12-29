// ===== Client Supabase partagé =====
// "Rester connecté" :
//   - coché     → session gardée dans localStorage (reste après fermeture du navigateur)
//   - non coché → session gardée dans sessionStorage (effacée à la fermeture de l'onglet)
(function () {
  const REMEMBER_KEY = "sa_remember";

  function storageFor(remember) {
    return remember ? window.localStorage : window.sessionStorage;
  }

  // Crée un client avec le bon stockage de session
  window.createSupabase = function (remember) {
    return window.supabase.createClient(
      window.APP_CONFIG.SUPABASE_URL,
      window.APP_CONFIG.SUPABASE_ANON_KEY,
      { auth: { storage: storageFor(remember), persistSession: true, autoRefreshToken: true } }
    );
  };

  window.getRemember = function () {
    return localStorage.getItem(REMEMBER_KEY) === "1";
  };

  window.setRemember = function (remember) {
    if (remember) localStorage.setItem(REMEMBER_KEY, "1");
    else localStorage.removeItem(REMEMBER_KEY);
  };

  // Client par défaut, selon le dernier choix de l'utilisateur
  window.sb = window.createSupabase(window.getRemember());
})();
