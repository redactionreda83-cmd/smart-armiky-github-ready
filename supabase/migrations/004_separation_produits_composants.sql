-- ===== ARMİKY Smart : séparation stricte produits / composants achetés =====
-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor, après 003_fournisseurs.sql.
-- Cette migration ne supprime et ne reclasse aucun article existant.

-- 1) Un composant nouvellement créé ou modifié doit avoir un fournisseur.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'articles_composant_fournisseur_obligatoire'
      AND conrelid = 'public.articles'::regclass
  ) THEN
    ALTER TABLE public.articles
      ADD CONSTRAINT articles_composant_fournisseur_obligatoire
      CHECK (type <> 'composant' OR fournisseur_id IS NOT NULL) NOT VALID;
  END IF;
END $$;

-- 2) Vérifier qu'une nomenclature relie toujours un produit fabriqué
--    à un composant acheté (et jamais deux produits ou deux composants).
CREATE OR REPLACE FUNCTION public.check_nomenclature_article_types()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  produit_type text;
  composant_type text;
BEGIN
  SELECT type INTO produit_type FROM public.articles WHERE id = NEW.produit_id;
  SELECT type INTO composant_type FROM public.articles WHERE id = NEW.composant_id;

  IF produit_type IS DISTINCT FROM 'produit' THEN
    RAISE EXCEPTION 'La ligne produit_id doit désigner un article de type produit.' USING ERRCODE = '23514';
  END IF;
  IF composant_type IS DISTINCT FROM 'composant' THEN
    RAISE EXCEPTION 'La ligne composant_id doit désigner un article de type composant.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_nomenclature_article_types ON public.nomenclatures;
CREATE TRIGGER trg_check_nomenclature_article_types
BEFORE INSERT OR UPDATE OF produit_id, composant_id
ON public.nomenclatures
FOR EACH ROW EXECUTE FUNCTION public.check_nomenclature_article_types();

-- 3) Fonctions de droits. Le rôle est vérifié côté serveur via RLS,
--    pas seulement par le JavaScript du navigateur.
CREATE OR REPLACE FUNCTION public.can_manage_products()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND active = true
      AND role IN ('admin', 'responsable_production')
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_components()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND active = true
      AND role IN ('admin', 'acheteur')
  );
$$;

-- 4) Remplacer les anciennes politiques générales de modification des articles.
DROP POLICY IF EXISTS "Lecture articles" ON public.articles;
DROP POLICY IF EXISTS "Ajout articles" ON public.articles;
DROP POLICY IF EXISTS "Modif articles" ON public.articles;
DROP POLICY IF EXISTS "Suppression articles" ON public.articles;

CREATE POLICY "Lecture articles" ON public.articles
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Ajout produits" ON public.articles
  FOR INSERT TO authenticated
  WITH CHECK (type = 'produit' AND public.can_manage_products());
CREATE POLICY "Modif produits" ON public.articles
  FOR UPDATE TO authenticated
  USING (type = 'produit' AND public.can_manage_products())
  WITH CHECK (type = 'produit' AND public.can_manage_products());
CREATE POLICY "Suppression produits" ON public.articles
  FOR DELETE TO authenticated
  USING (type = 'produit' AND public.can_manage_products());

CREATE POLICY "Ajout composants" ON public.articles
  FOR INSERT TO authenticated
  WITH CHECK (type = 'composant' AND public.can_manage_components());
CREATE POLICY "Modif composants" ON public.articles
  FOR UPDATE TO authenticated
  USING (type = 'composant' AND public.can_manage_components())
  WITH CHECK (type = 'composant' AND public.can_manage_components());
CREATE POLICY "Suppression composants" ON public.articles
  FOR DELETE TO authenticated
  USING (type = 'composant' AND public.can_manage_components());

-- 5) Les nomenclatures restent gérées par admin / responsable production.
DROP POLICY IF EXISTS "Lecture nomenclatures" ON public.nomenclatures;
DROP POLICY IF EXISTS "Ajout nomenclatures" ON public.nomenclatures;
DROP POLICY IF EXISTS "Modif nomenclatures" ON public.nomenclatures;
DROP POLICY IF EXISTS "Suppression nomenclatures" ON public.nomenclatures;

CREATE POLICY "Lecture nomenclatures" ON public.nomenclatures
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Ajout nomenclatures" ON public.nomenclatures
  FOR INSERT TO authenticated WITH CHECK (public.can_manage_products());
CREATE POLICY "Modif nomenclatures" ON public.nomenclatures
  FOR UPDATE TO authenticated
  USING (public.can_manage_products()) WITH CHECK (public.can_manage_products());
CREATE POLICY "Suppression nomenclatures" ON public.nomenclatures
  FOR DELETE TO authenticated USING (public.can_manage_products());

-- IMPORTANT : les anciens composants sans fournisseur restent présents.
-- Associe-leur un fournisseur dans le site avant de les modifier.
-- Après vérification que tous les composants ont un fournisseur, tu peux
-- valider la contrainte avec :
-- ALTER TABLE public.articles VALIDATE CONSTRAINT articles_composant_fournisseur_obligatoire;
