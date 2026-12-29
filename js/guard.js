// ===== Protection des pages de l'ERP =====
// À inclure sur toutes les pages après connexion.
// - Pas de session → retour à la page de connexion
// - Affiche le nom et le rôle dans la barre du haut
// - Gère le bouton « Se déconnecter »

window.loadUser = async function () {
  const { data } = await sb.auth.getSession();
  if (!data.session) {
    window.location.href = "index.html";
    return null;
  }

  const { data: profil } = await sb
    .from("profiles")
    .select("username, full_name, role")
    .eq("id", data.session.user.id)
    .single();

  const userEl = document.getElementById("user-name");
  if (userEl && profil) {
    userEl.textContent = (profil.full_name || profil.username) + " · " + profil.role;
  }
  return profil;
};

document.addEventListener("click", async (e) => {
  if (e.target.closest("#logout")) {
    await sb.auth.signOut();
    window.location.href = "index.html";
  }
});
