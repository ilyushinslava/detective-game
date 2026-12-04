BEGIN;

-- A receipt outlives profile deletions and contains no recovery credentials.
CREATE TABLE match_private.trusted_match_receipts (
    match_id uuid PRIMARY KEY,
    result_digest bytea NOT NULL CHECK (octet_length(result_digest) = 32)
);
ALTER TABLE match_private.trusted_match_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON match_private.trusted_match_receipts FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.record_trusted_match_result(
    p_match_id uuid, p_format text, p_mode text, p_finish_reason text,
    p_started_at timestamptz, p_finished_at timestamptz, p_duration_seconds integer,
    p_winning_seat integer,
    p_profile_0 uuid, p_role_0 text, p_outcome_0 text,
    p_profile_1 uuid, p_role_1 text, p_outcome_1 text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    result_digest bytea;
    existing_digest bytea;
    profile_count integer;
    competitive boolean;
BEGIN
    IF p_match_id IS NULL OR p_profile_0 IS NULL OR p_profile_1 IS NULL
        OR p_format IS NULL OR p_format NOT IN ('standalone_online', 'standalone_rematch')
        OR p_mode IS NULL OR p_mode NOT IN ('MANIAC_VS_OPERATIVE', 'THIEF_HUNT', 'SECRET_SERVICE', 'LINE_UP')
        OR p_finish_reason IS NULL OR p_finish_reason NOT IN (
            'GAME_COMPLETED', 'TURN_TIMEOUT', 'OPPONENT_ABANDONED', 'ACCUSATION',
            'ACCUSATIONS_EXHAUSTED', 'TIE_BREAK_PENALTIES', 'TIE_BREAK_CANDIDATES', 'TIE_BREAK_DRAW')
        OR p_role_0 IS NULL OR p_role_0 NOT IN ('DETECTIVE', 'KILLER', 'SPY')
        OR p_role_1 IS NULL OR p_role_1 NOT IN ('DETECTIVE', 'KILLER', 'SPY')
        OR p_started_at IS NULL OR p_finished_at IS NULL
        OR NOT isfinite(p_started_at) OR NOT isfinite(p_finished_at)
        OR p_finished_at < p_started_at
        OR p_duration_seconds IS NULL OR p_duration_seconds < 0
        OR p_duration_seconds <> floor(extract(epoch FROM p_finished_at) - extract(epoch FROM p_started_at))
        OR (p_winning_seat IS NOT NULL AND p_winning_seat NOT IN (0, 1))
        OR (p_finish_reason = 'TIE_BREAK_DRAW' AND p_winning_seat IS NOT NULL)
        OR (p_finish_reason = 'OPPONENT_ABANDONED' AND p_winning_seat IS NULL)
        OR p_outcome_0 IS DISTINCT FROM
            (CASE WHEN p_winning_seat IS NULL THEN 'draw' WHEN p_winning_seat = 0 THEN 'win' ELSE 'loss' END)
        OR p_outcome_1 IS DISTINCT FROM
            (CASE WHEN p_winning_seat IS NULL THEN 'draw' WHEN p_winning_seat = 1 THEN 'win' ELSE 'loss' END)
    THEN
        RAISE EXCEPTION 'invalid_trusted_match_result' USING ERRCODE = '22023';
    END IF;

    result_digest := sha256(convert_to(jsonb_build_array(
        p_match_id, p_format, p_mode, p_finish_reason,
        extract(epoch FROM p_started_at), extract(epoch FROM p_finished_at),
        p_duration_seconds, p_winning_seat,
        p_profile_0, p_role_0, p_outcome_0, p_profile_1, p_role_1, p_outcome_1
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
    WHERE id IN (p_profile_0, p_profile_1) ORDER BY id FOR UPDATE;
    GET DIAGNOSTICS profile_count = ROW_COUNT;
    IF profile_count <> (CASE WHEN p_profile_0 = p_profile_1 THEN 1 ELSE 2 END) THEN
        RAISE EXCEPTION 'trusted_match_profile_missing' USING ERRCODE = '23503';
    END IF;

    competitive := p_profile_0 <> p_profile_1 AND p_winning_seat IS NOT NULL;
    INSERT INTO public.matches (id, mode, winner_role, duration_seconds, result_source, finished_at, finish_reason)
    VALUES (p_match_id, p_mode,
        CASE p_winning_seat WHEN 0 THEN p_role_0 WHEN 1 THEN p_role_1 ELSE 'DRAW' END,
        p_duration_seconds, 'server', p_finished_at, p_finish_reason);

    INSERT INTO match_private.used_match_seats (match_id, seat_no)
    VALUES (p_match_id, 0), (p_match_id, 1);

    INSERT INTO public.match_participants (match_id, profile_id, role, is_winner, mmr_delta, seat_no, outcome)
    SELECT p_match_id, seat.profile_id, seat.role, seat.outcome = 'win',
        CASE WHEN NOT competitive THEN 0 WHEN seat.outcome = 'win' THEN 25 ELSE -20 END,
        seat.seat_no, seat.outcome
    FROM (VALUES (0, p_profile_0, p_role_0, p_outcome_0), (1, p_profile_1, p_role_1, p_outcome_1))
        AS seat(seat_no, profile_id, role, outcome)
    ORDER BY seat.seat_no;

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

REVOKE ALL ON FUNCTION public.record_trusted_match_result(
    uuid, text, text, text, timestamptz, timestamptz, integer, integer, uuid, text, text, uuid, text, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_trusted_match_result(
    uuid, text, text, text, timestamptz, timestamptz, integer, integer, uuid, text, text, uuid, text, text)
    TO service_role;

COMMIT;
