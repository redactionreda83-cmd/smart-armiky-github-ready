// ===== Page de connexion Smart Armiky =====
// Connexion par NOM D'UTILISATEUR (Supabase Auth fonctionne par e-mail) :
// l'Edge Function "login-username" retrouve l'e-mail lié au nom d'utilisateur,
// fait la connexion côté serveur et renvoie la session.

const form = document.getElementById("login-form");
const alertBox = document.getElementById("alert");
const submitBtn = document.getElementById("submit");
const rememberBox = document.getElementById("remember");

rememberBox.checked = getRemember();

function showMessage(text, type = "error") {
  alertBox.textContent = text;
  alertBox.className = "alert" + (type === "success" ? " success" : "");
  alertBox.hidden = false;
}

function hideMessage() {
  alertBox.hidden = true;
}

// Déjà connecté ? On va directement au tableau de bord
(async () => {
  const { data } = await sb.auth.getSession();
  if (data.session) window.location.href = APP_CONFIG.DASHBOARD_URL;
})();

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideMessage();

  const username = document.getElementById("username").value.trim();
  const password = document.getElementById("password").value;
  const remember = rememberBox.checked;

  if (!username || !password) {
    showMessage("Renseignez votre nom d'utilisateur et votre mot de passe.");
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = "Connexion…";

  try {
    // 1. Appel de l'Edge Function
    const { data, error } = await sb.functions.invoke("login-username", {
      body: { username, password },
    });

    if (error || !data?.session) {
      showMessage("Nom d'utilisateur ou mot de passe incorrect.");
      return;
    }

    // 2. On enregistre la session dans le bon stockage (Rester connecté)
    setRemember(remember);
    const client = createSupabase(remember);
    const { error: setErr } = await client.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
    if (setErr) throw setErr;

    window.location.href = APP_CONFIG.DASHBOARD_URL;
  } catch (err) {
    console.error(err);
    showMessage("Connexion impossible pour le moment. Réessayez plus tard.");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Se connecter";
  }
});

// Mot de passe oublié : la demande passe aussi par l'Edge Function
// (elle retrouve l'e-mail à partir du nom d'utilisateur)
document.getElementById("forgot").addEventListener("click", async (e) => {
  e.preventDefault();
  hideMessage();
  const username = document.getElementById("username").value.trim();
  if (!username) {
    showMessage("Saisissez d'abord votre nom d'utilisateur.");
    return;
  }
  await sb.functions.invoke("login-username", {
    body: { username, action: "reset", redirectTo: new URL("index.html", window.location.href).toString() },
  });
  // Même message dans tous les cas, pour ne pas révéler si le compte existe
  showMessage("Si ce compte existe, un e-mail de réinitialisation a été envoyé.", "success");
});
