-- Smart Teams: complément au premier script, à exécuter dans SQL Editor.
-- Aucun appel HTTP pg_cron n'est ajouté : utilisez un planificateur externe
-- avec le secret ST_CRON_SECRET, jamais une clé Supabase administrateur.
BEGIN;
ALTER TABLE public.st_agents ADD COLUMN IF NOT EXISTS autonomy_config jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.st_routines ADD COLUMN IF NOT EXISTS configuration jsonb NOT NULL DEFAULT '{"timezone":"UTC"}'::jsonb;
ALTER TABLE public.st_routines ADD COLUMN IF NOT EXISTS pause_reason text;
ALTER TABLE public.st_routine_runs ADD COLUMN IF NOT EXISTS scheduled_for timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS st_run_occurrence ON public.st_routine_runs(routine_id, scheduled_for) WHERE scheduled_for IS NOT NULL;

-- Un journal d'exécution est en lecture seule pour son propriétaire.
REVOKE ALL ON public.st_routine_runs FROM anon, authenticated;
GRANT SELECT ON public.st_routine_runs TO authenticated;
GRANT ALL ON public.st_routine_runs TO service_role;
DROP POLICY IF EXISTS st_routine_runs_user_policy ON public.st_routine_runs;
CREATE POLICY st_routine_runs_user_policy ON public.st_routine_runs FOR SELECT TO authenticated USING(auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.st_autonomy_state (
  id text PRIMARY KEY CHECK(id = 'global'),
  lease_token uuid, lease_until timestamptz,
  last_tick_at timestamptz, pause_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.st_autonomy_state FROM anon, authenticated;
GRANT ALL ON public.st_autonomy_state TO service_role;
ALTER TABLE public.st_autonomy_state ENABLE ROW LEVEL SECURITY;
-- Pas de politique utilisateur : seuls les services autorisés y accèdent.
INSERT INTO public.st_autonomy_state(id) VALUES('global') ON CONFLICT(id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.st_validate_autonomy_owner()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.st_teams t WHERE t.id = NEW.team_id AND t.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Équipe non autorisée';
  END IF;
  IF NEW.agent_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.st_agents a WHERE a.id = NEW.agent_id AND a.user_id = NEW.user_id AND a.team_id = NEW.team_id) THEN
    RAISE EXCEPTION 'Agent non autorisé pour cette équipe';
  END IF;
  IF TG_TABLE_NAME = 'st_routine_runs' THEN
    IF NOT EXISTS(SELECT 1 FROM public.st_routines r WHERE r.id = NEW.routine_id AND r.user_id = NEW.user_id AND r.team_id = NEW.team_id) THEN
      RAISE EXCEPTION 'Routine non autorisée';
    END IF;
    IF NEW.task_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.st_tasks t WHERE t.id = NEW.task_id AND t.user_id = NEW.user_id AND t.team_id = NEW.team_id) THEN
      RAISE EXCEPTION 'Tâche non autorisée';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS st_check_routine_owner ON public.st_routines;
CREATE TRIGGER st_check_routine_owner BEFORE INSERT OR UPDATE OF user_id, team_id, agent_id ON public.st_routines FOR EACH ROW EXECUTE FUNCTION public.st_validate_autonomy_owner();
DROP TRIGGER IF EXISTS st_check_run_owner ON public.st_routine_runs;
CREATE TRIGGER st_check_run_owner BEFORE INSERT OR UPDATE OF user_id, team_id, agent_id, routine_id, task_id ON public.st_routine_runs FOR EACH ROW EXECUTE FUNCTION public.st_validate_autonomy_owner();

CREATE OR REPLACE FUNCTION public.st_touch_autonomy()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS st_routines_updated ON public.st_routines;
CREATE TRIGGER st_routines_updated BEFORE UPDATE ON public.st_routines FOR EACH ROW EXECUTE FUNCTION public.st_touch_autonomy();
DROP TRIGGER IF EXISTS st_autonomy_state_updated ON public.st_autonomy_state;
CREATE TRIGGER st_autonomy_state_updated BEFORE UPDATE ON public.st_autonomy_state FOR EACH ROW EXECUTE FUNCTION public.st_touch_autonomy();

-- Acquisition atomique, globale : un seul traitement Smart Teams à la fois.
CREATE OR REPLACE FUNCTION public.st_acquire_autonomy_lease(p_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE acquired boolean;
BEGIN
  UPDATE public.st_autonomy_state SET lease_token = p_token, lease_until = now() + interval '60 minutes', last_tick_at = now()
  WHERE id = 'global' AND pause_reason IS NULL AND (lease_until IS NULL OR lease_until < now());
  acquired := FOUND;
  RETURN acquired;
END $$;
REVOKE ALL ON FUNCTION public.st_acquire_autonomy_lease(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.st_acquire_autonomy_lease(uuid) TO service_role;

-- État neutre visible, sans données des autres utilisateurs ni secret.
CREATE OR REPLACE FUNCTION public.st_autonomy_health()
RETURNS TABLE(last_tick_at timestamptz, paused boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.last_tick_at, s.pause_reason IS NOT NULL FROM public.st_autonomy_state s WHERE s.id='global';
$$;
REVOKE ALL ON FUNCTION public.st_autonomy_health() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.st_autonomy_health() TO authenticated, service_role;
COMMIT;