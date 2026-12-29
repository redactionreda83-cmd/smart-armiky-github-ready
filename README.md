# Smart Armiky — ERP de RIMA

Application ERP web composée de pages **HTML, CSS et JavaScript**, avec **Supabase** pour l'authentification, la base de données et les fonctions serveur. Le dépôt est conçu pour être publié sur **GitHub Pages** (hébergement du front-end statique).

## Modules présents

- Connexion et tableau de bord
- Articles, produits finis et composants achetés
- Fournisseurs
- Nomenclature
- Approvisionnement intelligent et prévisions
- Planification globale de production (nivellement, synchrone et mixte)

## Technologies

- HTML / CSS / JavaScript natif
- Supabase Auth, Database, Storage et Edge Functions
- Bibliothèques chargées par CDN selon les pages (Chart.js, SheetJS, jsPDF, jStat, etc.)

## Lancer le projet en local

Aucune compilation n'est nécessaire. Après avoir configuré Supabase (voir ci-dessous), ouvre un terminal dans le dossier du projet et lance :

```bash
python -m http.server 8000
```

Puis ouvre `http://localhost:8000`. Tu peux aussi utiliser l'extension **Live Server** de VS Code. Évite d'ouvrir directement `index.html` avec `file://` : l'application utilise des appels réseau et des modules Supabase.

## Configuration Supabase

1. Crée ou sélectionne le projet Supabase qui hébergera les données.
2. Dans **SQL Editor**, exécute les scripts SQL **dans cet ordre**, un par un :

   1. `supabase/migrations/001_profiles.sql`
   2. `supabase/migrations/002_articles.sql`
   3. `supabase/migrations/003_fournisseurs.sql`
   4. `supabase/migrations/004_nomenclature_types.sql`
   5. `supabase/migrations/004_separation_produits_composants.sql`
   6. `supabase/migrations/005_images_articles.sql`
   7. `supabase/migrations/006_nomenclature_multiniveau.sql`
   8. `supabase/migrations/007_approvisionnement.sql`
   9. `supabase/migrations/008_planification_globale.sql`

   **Important :** les deux scripts commençant par `004_` sont distincts. Exécute-les manuellement dans cet ordre dans SQL Editor. Ne lance pas ces fichiers tels quels avec `supabase db push` sans avoir d'abord normalisé leur nommage/versionnement de migrations.

3. Dans `js/config.js`, vérifie `SUPABASE_URL` et `SUPABASE_ANON_KEY` à partir de **Project Settings → API** de ce même projet. La clé `sb_publishable_...` (ou ancienne clé `anon`) est destinée au client web. **N'insère jamais `service_role` ou une clé `sb_secret_...` dans un fichier JavaScript ou HTML.**
4. Dans **Authentication → Users**, crée les comptes utilisateurs. Ajoute ensuite leurs profils dans `public.profiles` conformément aux champs définis dans `001_profiles.sql` (`id`, `username`, `email`, `full_name`, `role`, `active`).
5. Déploie la fonction Edge `login-username` avec la Supabase CLI :

   ```bash
   supabase login
   supabase link --project-ref VOTRE_PROJECT_REF
   supabase functions deploy login-username --no-verify-jwt
   ```

   `VOTRE_PROJECT_REF` doit correspondre au projet dont l'URL est renseignée dans `js/config.js`.
6. Dans **Authentication → URL Configuration**, renseigne l'URL du site et autorise les URL de redirection utilisées par l'application. Pour GitHub Pages, la redirection doit inclure le chemin du dépôt, par exemple `https://VOTRE_NOM.github.io/smart-armiky/index.html`.

## Publier sur GitHub Pages

1. Sur GitHub, crée un dépôt, par exemple `smart-armiky`.
2. Envoie **le contenu de ce dossier** à la racine du dépôt (les fichiers `index.html`, `dashboard.html`, `css/`, `js/`, `assets/` et `supabase/` doivent être à la racine, pas dans un sous-dossier supplémentaire).
3. Ouvre **Settings → Pages**. Dans **Build and deployment**, choisis **Deploy from a branch**, sélectionne la branche `main` et le dossier `/ (root)`, puis sauvegarde.
4. GitHub affichera l'adresse publique du site, généralement `https://VOTRE_NOM.github.io/smart-armiky/`.
5. Ajoute cette adresse aux URL autorisées dans Supabase et teste la connexion, les modules, les imports/exports et la réinitialisation du mot de passe.

GitHub Pages héberge uniquement les fichiers statiques. La base de données, l'authentification et la fonction `login-username` restent hébergées chez Supabase.

## Sécurité avant publication

- Les règles RLS des tables doivent rester activées et être testées avec des comptes ayant différents rôles.
- La clé `service_role` est utilisée côté serveur par la fonction Edge et ne doit jamais être publiée dans le navigateur.
- Dans `supabase/functions/login-username/index.ts`, remplace `Access-Control-Allow-Origin: *` par l'origine exacte de ton site (par exemple `https://VOTRE_NOM.github.io`) avant une mise en production ouverte.
- Ne publie jamais de mots de passe, fichiers `.env`, sauvegardes de base de données ni fichiers `supabase/.temp/`. Ce dernier dossier est ignoré par `.gitignore`.

## Arborescence

```text
.
├── index.html
├── dashboard.html
├── articles.html
├── composants.html
├── fournisseurs.html
├── nomenclature.html
├── approvisionnement.html
├── planification.html
├── module.html
├── assets/
├── css/
├── js/
└── supabase/
    ├── functions/login-username/index.ts
    └── migrations/
```
