-- Supabase Migration: 20261208_security_hardening.sql
-- Закрытие уязвимостей безопасности:
-- 1) BEFORE INSERT триггер на public.profiles (сброс стартовых характеристик от authenticated)
-- 2) SECURITY DEFINER RPC public.delete_user_account() для реального удаления аккаунта
-- 3) Ужесточение RLS-политики INSERT на public.feedback

-- Гарантируем наличие колонки wins_operative перед созданием триггера
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS wins_operative INTEGER NOT NULL DEFAULT 0;

-- ============================================================================
-- 1. Защита от накрутки стартовых характеристик при INSERT в public.profiles
-- ============================================================================
CREATE OR REPLACE FUNCTION public.enforce_initial_profile_stats()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    NEW.mmr := 1000;
    NEW.cash := 1500;
    NEW.xp := 0;
    NEW.level := 1;
    NEW.rank := 'Новичок';
    NEW.matches_played := 0;
    NEW.wins_detective := 0;
    NEW.wins_maniac := 0;
    NEW.wins_operative := 0;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_initial_profile_stats ON public.profiles;
CREATE TRIGGER trg_enforce_initial_profile_stats
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_initial_profile_stats();

-- ============================================================================
-- 2. RPC-функция удаления аккаунта текущего пользователя
-- ============================================================================
CREATE OR REPLACE FUNCTION public.delete_user_account()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Обезличиваем отзывы пользователя перед удалением аккаунта
  UPDATE public.feedback
  SET user_id = NULL
  WHERE user_id = v_uid;

  -- Удаляем профиль агента
  DELETE FROM public.profiles
  WHERE id = v_uid;

  -- Удаляем учётную запись из auth.users
  DELETE FROM auth.users
  WHERE id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_user_account() TO authenticated;

-- ============================================================================
-- 3. Ужесточение RLS-политики INSERT на public.feedback
-- ============================================================================
DROP POLICY IF EXISTS "Anyone can submit feedback" ON public.feedback;
CREATE POLICY "Anyone can submit feedback"
  ON public.feedback FOR INSERT
  TO anon, authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());
