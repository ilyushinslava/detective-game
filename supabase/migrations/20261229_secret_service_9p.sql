BEGIN;

-- Separate signature keeps existing two-seat jobs replayable.
CREATE OR REPLACE FUNCTION public.record_trusted_agent_result(
    p_match_id uuid, p_format text, p_mode text, p_finish_reason text,
    p_started_at timestamptz, p_finished_at timestamptz, p_duration_seconds integer,
    p_profiles uuid[], p_roles text[], p_outcomes text[]
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    result_digest bytea;
    existing_digest bytea;
    profile_count integer;
    competitive boolean;
    n integer := cardinality(p_profiles);
    winners integer := cardinality(array_positions(p_outcomes, 'win'));
    distinct_profiles integer;
BEGIN
    IF p_match_id IS NULL OR p_mode IS DISTINCT FROM 'SECRET_SERVICE'
        OR p_format IS NULL OR p_format NOT IN ('standalone_online','standalone_rematch')
        OR p_finish_reason IS NULL OR p_finish_reason NOT IN ('GAME_COMPLETED','TURN_TIMEOUT','OPPONENT_ABANDONED')
        OR n IS NULL OR n NOT BETWEEN 3 AND 9
        OR cardinality(p_roles) IS DISTINCT FROM n OR cardinality(p_outcomes) IS DISTINCT FROM n
        OR EXISTS (SELECT FROM generate_series(1,n) i WHERE p_profiles[i] IS NULL
            OR p_roles[i] IS NULL OR p_roles[i] NOT IN ('KILLER','DETECTIVE','SPY')
            OR p_outcomes[i] IS NULL OR p_outcomes[i] NOT IN ('win','loss'))
        OR winners < 1 OR winners >= n OR (winners > 1 AND p_finish_reason <> 'OPPONENT_ABANDONED')
        OR p_started_at IS NULL OR p_finished_at IS NULL
        OR NOT isfinite(p_started_at) OR NOT isfinite(p_finished_at)
        OR p_finished_at < p_started_at
        OR p_duration_seconds IS NULL OR p_duration_seconds < 0
        OR p_duration_seconds <> floor(extract(epoch FROM p_finished_at) - extract(epoch FROM p_started_at))
    THEN
        RAISE EXCEPTION 'invalid_trusted_match_result' USING ERRCODE = '22023';
    END IF;

    result_digest := sha256(convert_to(jsonb_build_array(
        p_match_id, p_format, p_mode, p_finish_reason, extract(epoch FROM p_started_at),
        extract(epoch FROM p_finished_at), p_duration_seconds, p_profiles, p_roles, p_outcomes
    )::text, 'UTF8'));

    INSERT INTO match_private.trusted_match_receipts (match_id, result_digest)
    VALUES (p_match_id, result_digest)
    ON CONFLICT (match_id) DO NOTHING;
    IF NOT FOUND THEN
        SELECT receipt.result_digest INTO existing_digest
        FROM match_private.trusted_match_receipts AS receipt WHERE receipt.match_id = p_match_id;
        IF existing_digest IS DISTINCT FROM result_digest THEN
            RAISE EXCEPTION 'trusted_match_conflict' USING ERRCODE = '23505';
        END IF;
        RETURN 'already_recorded';
    END IF;

    IF EXISTS (SELECT 1 FROM public.matches WHERE id = p_match_id)
        OR EXISTS (SELECT 1 FROM match_private.used_match_seats WHERE match_id = p_match_id)
    THEN
        RAISE EXCEPTION 'trusted_match_conflict' USING ERRCODE = '23505';
    END IF;

    -- Lock in UUID order across matches before inserting foreign-key references.
    PERFORM id FROM public.profiles
    WHERE id = ANY(p_profiles) ORDER BY id FOR UPDATE;
    GET DIAGNOSTICS profile_count = ROW_COUNT;
    SELECT count(DISTINCT id) INTO distinct_profiles FROM unnest(p_profiles) id;
    IF profile_count <> distinct_profiles THEN
        RAISE EXCEPTION 'trusted_match_profile_missing' USING ERRCODE = '23503';
    END IF;
    competitive := distinct_profiles = n;
    INSERT INTO public.matches (id, mode, winner_role, duration_seconds, result_source, finished_at, finish_reason)
    VALUES (p_match_id, p_mode, p_roles[array_position(p_outcomes, 'win')],
        p_duration_seconds, 'server', p_finished_at, p_finish_reason);
    INSERT INTO match_private.used_match_seats (match_id, seat_no)
    SELECT p_match_id, i-1 FROM generate_series(1,n) i;

    INSERT INTO public.match_participants (match_id, profile_id, role, is_winner, mmr_delta, seat_no, outcome)
    SELECT p_match_id, p_profiles[i], p_roles[i], p_outcomes[i]='win',
        CASE WHEN NOT competitive THEN 0 WHEN p_outcomes[i]='win' THEN 25 ELSE -20 END,
        i-1, p_outcomes[i] FROM generate_series(1,n) i;

    UPDATE public.profiles AS profile
    SET matches_played = profile.matches_played + 1,
        wins_detective = profile.wins_detective + CASE WHEN competitive AND seat.outcome = 'win' AND seat.role = 'DETECTIVE' THEN 1 ELSE 0 END,
        wins_maniac = profile.wins_maniac + CASE WHEN competitive AND seat.outcome = 'win' AND seat.role = 'KILLER' THEN 1 ELSE 0 END,
        mmr = CASE WHEN NOT competitive THEN profile.mmr ELSE greatest(100, profile.mmr + seat.mmr_delta) END,
        cash = CASE WHEN NOT competitive THEN profile.cash
            ELSE greatest(0, profile.cash + CASE WHEN seat.outcome = 'win' THEN 100 ELSE 25 END) END,
        xp = profile.xp + CASE WHEN NOT competitive THEN 0 WHEN seat.outcome = 'win' THEN 50 ELSE 15 END
    FROM (
        SELECT DISTINCT ON (profile_id) profile_id, role, outcome, mmr_delta
        FROM public.match_participants WHERE match_id = p_match_id ORDER BY profile_id, seat_no
    ) AS seat
    WHERE profile.id = seat.profile_id;

    RETURN 'recorded';
END;
$$;

REVOKE ALL ON FUNCTION public.record_trusted_agent_result(uuid,text,text,text,timestamptz,timestamptz,integer,uuid[],text[],text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_trusted_agent_result(uuid,text,text,text,timestamptz,timestamptz,integer,uuid[],text[],text[]) TO service_role;
COMMIT;
