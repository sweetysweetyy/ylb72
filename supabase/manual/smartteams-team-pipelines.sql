-- Smart Teams : extension pour les routines d'équipe séquentielles.
-- À coller dans l'éditeur SQL du projet qui héberge déjà Smart Teams.
-- Ne crée aucune routine, ne lance aucun agent et ne configure pas le planificateur.
-- Les tables st_routines et st_routine_runs doivent déjà exister.
BEGIN;

-- La définition des étapes reste dans la configuration de la routine.
-- Les configurations et routines existantes ne sont pas remplacées.
ALTER TABLE public.st_routines
  ADD COLUMN IF NOT EXISTS configuration jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Copie de la configuration au démarrage : modifier la routine pendant
-- une exécution ne doit pas changer les étapes de cette exécution.
ALTER TABLE public.st_routine_runs
  ADD COLUMN IF NOT EXISTS configuration_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Historique structuré des étapes : agent, statut, horaires, actions,
-- initiatives, livrables réels et erreurs éventuelles.
ALTER TABLE public.st_routine_runs
  ADD COLUMN IF NOT EXISTS step_runs jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Contexte partagé propre à chaque exécution : références réelles,
-- emplacements, résultats vérifiés et initiatives transmis aux suivants.
ALTER TABLE public.st_routine_runs
  ADD COLUMN IF NOT EXISTS shared_context jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Aucune nouvelle table : les droits et politiques de sécurité existants
-- continuent de s'appliquer, sans accorder de nouveaux accès.
-- TEP et Holo CM possèdent déjà les colonnes image_url et scheduled_at.
NOTIFY pgrst, 'reload schema';

COMMIT;