-- ===== Smart Armiky : nomenclature multi-niveaux =====
-- Un produit fabriqué peut contenir :
--   - des composants achetés (ex. Fil),
--   - d'autres produits fabriqués (ex. Rallonge = Prise mâle + Prise femelle + Fil).
-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor, après 005_images_articles.sql.

-- 1) On retire les deux anciens contrôles qui n'acceptaient que des composants achetés.
DROP TRIGGER IF EXISTS trg_check_nomenclature_article_types ON public.nomenclatures;
DROP TRIGGER IF EXISTS trg_validate_nomenclature_article_types ON public.nomenclatures;

-- 2) Nouveau contrôle.
CREATE OR REPLACE FUNCTION public.check_nomenclature_multiniveau()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  parent_type text;
  enfant_type text;
BEGIN
  SELECT type INTO parent_type FROM public.articles WHERE id = NEW.produit_id;
  SELECT type INTO enfant_type FROM public.articles WHERE id = NEW.composant_id;

  -- Le parent est toujours un produit fabriqué.
  IF parent_type IS DISTINCT FROM 'produit' THEN
    RAISE EXCEPTION 'La nomenclature doit être liée à un produit fabriqué.' USING ERRCODE = '23514';
  END IF;

  -- L'enfant est un composant acheté OU un produit fabriqué.
  IF enfant_type NOT IN ('produit', 'composant') THEN
    RAISE EXCEPTION 'Article inconnu dans la nomenclature.' USING ERRCODE = '23514';
  END IF;

  IF NEW.produit_id = NEW.composant_id THEN
    RAISE EXCEPTION 'Un produit ne peut pas se contenir lui-même.' USING ERRCODE = '23514';
  END IF;

  -- Pas de boucle : si le produit ajouté contient déjà (directement ou non)
  -- le produit parent, on refuse. Ex. : Rallonge dans Prise, et Prise dans Rallonge.
  IF enfant_type = 'produit' AND EXISTS (
    WITH RECURSIVE descendants AS (
      SELECT n.composant_id FROM public.nomenclatures n WHERE n.produit_id = NEW.composant_id
      UNION
      SELECT n.composant_id FROM public.nomenclatures n
      JOIN descendants d ON n.produit_id = d.composant_id
    )
    SELECT 1 FROM descendants WHERE composant_id = NEW.produit_id
  ) THEN
    RAISE EXCEPTION 'Boucle impossible : ce produit contient déjà le produit parent.' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_check_nomenclature_multiniveau
BEFORE INSERT OR UPDATE OF produit_id, composant_id
ON public.nomenclatures
FOR EACH ROW EXECUTE FUNCTION public.check_nomenclature_multiniveau();

-- Exemple (FACULTATIF) — à adapter à vos références :
-- Rallonge (PF-003) = 1 Prise mâle (PF-001) + 1 Prise femelle (PF-002) + 3 m de Fil (CA-020)
-- insert into public.nomenclatures (produit_id, composant_id, quantite)
-- select p.id, c.id, q.quantite
-- from (values ('PF-003','PF-001',1), ('PF-003','PF-002',1), ('PF-003','CA-020',3))
--      as q(parent, enfant, quantite)
-- join public.articles p on p.reference = q.parent
-- join public.articles c on c.reference = q.enfant;
