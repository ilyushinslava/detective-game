BEGIN;

-- A previous RPC award and its history must survive the migration unchanged.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.profiles WHERE agent_name = 'Legacy') THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.profiles p
            JOIN public.match_participants mp ON mp.profile_id = p.id
            JOIN public.matches m ON m.id = mp.match_id
            WHERE p.agent_name = 'Legacy'
              AND p.mmr = 1025 AND p.cash = 1600 AND p.xp = 50
              AND p.matches_played = 1 AND p.wins_detective = 1 AND p.wins_maniac = 0
              AND mp.is_winner AND mp.mmr_delta = 25
              AND mp.seat_no IS NULL AND mp.outcome IS NULL
              AND m.result_source = 'legacy' AND m.finished_at IS NULL AND m.finish_reason IS NULL
              AND m.mode = 'MANIAC_VS_OPERATIVE' AND m.winner_role = 'DETECTIVE'
              AND m.duration_seconds = 60
        ) THEN
            RAISE EXCEPTION 'Legacy history or awards changed';
        END IF;
    END IF;
END $$;

INSERT INTO auth.users VALUES
    ('10000000-0000-0000-0000-000000000002'),
    ('10000000-0000-0000-0000-000000000003'),
    ('10000000-0000-0000-0000-000000000004');
INSERT INTO public.profiles (id, agent_name) VALUES
    ('10000000-0000-0000-0000-000000000002', 'Owner'),
    ('10000000-0000-0000-0000-000000000003', 'Opponent'),
    ('10000000-0000-0000-0000-000000000004', 'Outsider');

SET LOCAL ROLE service_role;
INSERT INTO public.matches (id, mode, winner_role, result_source, finished_at, finish_reason) VALUES
    ('20000000-0000-0000-0000-000000000002', 'SECRET_SERVICE', 'DRAW', 'server', now(), 'game_over'),
    ('20000000-0000-0000-0000-000000000003', 'SECRET_SERVICE', 'DETECTIVE', 'server', now(), 'game_over');
INSERT INTO match_private.used_match_seats (match_id, seat_no) VALUES
    ('20000000-0000-0000-0000-000000000002', 0),
    ('20000000-0000-0000-0000-000000000002', 1),
    ('20000000-0000-0000-0000-000000000003', 0);
INSERT INTO public.match_participants (match_id, profile_id, role, seat_no, outcome, is_winner, mmr_delta) VALUES
    ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'DETECTIVE', 0, 'draw', false, 0),
    ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'DETECTIVE', 1, 'draw', false, 0),
    ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'DETECTIVE', 0, 'win', true, 25),
    ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'DETECTIVE', 1, 'loss', false, -20);

DO $$
BEGIN
    BEGIN
        INSERT INTO match_private.used_match_seats (match_id, seat_no)
        VALUES ('20000000-0000-0000-0000-000000000002', 0);
        RAISE EXCEPTION 'Used seat was reused';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.match_participants (match_id, profile_id, role, seat_no, outcome)
        VALUES ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', 'DETECTIVE', 0, 'draw');
        RAISE EXCEPTION 'Seat was assigned to a second profile';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.match_participants (match_id, profile_id, role, seat_no, outcome, mmr_delta)
        VALUES ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', 'DETECTIVE', 2, 'draw', 25);
        RAISE EXCEPTION 'Draw accepted an MMR award';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.match_participants (match_id, profile_id, role, seat_no)
        VALUES ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', 'DETECTIVE', 2);
        RAISE EXCEPTION 'Server seat accepted a missing outcome';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.match_participants (match_id, profile_id, role, seat_no, outcome)
        VALUES ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', 'DETECTIVE', -1, 'draw');
        RAISE EXCEPTION 'Negative server seat accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.match_participants (match_id, profile_id, role, seat_no, outcome)
        VALUES ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', 'DETECTIVE', 2, 'annulled');
        RAISE EXCEPTION 'Annulled outcome accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.matches (mode, winner_role, result_source)
        VALUES ('SECRET_SERVICE', 'DRAW', 'server');
        RAISE EXCEPTION 'Server result accepted missing metadata';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END $$;
RESET ROLE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.profiles WHERE agent_name = 'Legacy') THEN
        BEGIN
            INSERT INTO public.match_participants (match_id, profile_id, role)
            VALUES ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'DETECTIVE');
            RAISE EXCEPTION 'Duplicate legacy participant accepted';
        EXCEPTION WHEN unique_violation THEN NULL;
        END;
    END IF;
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '10000000-0000-0000-0000-000000000002';
DO $$
BEGIN
    IF (SELECT count(*) FROM public.matches) <> 2
        OR (SELECT count(*) FROM public.match_participants) <> 3
        OR (SELECT count(*) FROM public.match_participants WHERE outcome = 'draw') <> 2 THEN
        RAISE EXCEPTION 'Owner history exposes extra rows or loses own seats';
    END IF;
    BEGIN
        PERFORM public.record_match_result('SECRET_SERVICE', 'DRAW', 60, 'DETECTIVE');
        RAISE EXCEPTION 'Legacy RPC still callable';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        INSERT INTO public.matches (mode, winner_role) VALUES ('SECRET_SERVICE', 'DRAW');
        RAISE EXCEPTION 'Client can insert matches';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM count(*) FROM match_private.used_match_seats;
        RAISE EXCEPTION 'Client can read used seats';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END $$;

SET LOCAL request.jwt.claim.sub = '10000000-0000-0000-0000-000000000003';
DO $$
BEGIN
    IF (SELECT count(*) FROM public.matches) <> 1
        OR (SELECT count(*) FROM public.match_participants WHERE outcome = 'loss') <> 1
        OR (SELECT count(*) FROM public.match_participants) <> 1 THEN
        RAISE EXCEPTION 'A shared match exposed another participant row';
    END IF;
    IF EXISTS (SELECT 1 FROM public.matches WHERE id = '20000000-0000-0000-0000-000000000002')
        OR EXISTS (SELECT 1 FROM public.match_participants WHERE profile_id <> auth.uid()) THEN
        RAISE EXCEPTION 'Opponent can read private history';
    END IF;
    BEGIN
        UPDATE public.matches SET winner_role = 'DETECTIVE'
        WHERE id = '20000000-0000-0000-0000-000000000002';
        RAISE EXCEPTION 'Client has match update permission';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        DELETE FROM public.match_participants WHERE profile_id = '10000000-0000-0000-0000-000000000002';
        RAISE EXCEPTION 'Client has participation delete permission';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END $$;

SET LOCAL request.jwt.claim.sub = '10000000-0000-0000-0000-000000000004';
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.matches) OR EXISTS (SELECT 1 FROM public.match_participants) THEN
        RAISE EXCEPTION 'Outsider can read cloud history';
    END IF;
END $$;
RESET ROLE;

DO $$
DECLARE
    client_role name;
BEGIN
    FOREACH client_role IN ARRAY ARRAY['anon'::name, 'authenticated'::name] LOOP
        IF has_table_privilege(client_role, 'public.matches', 'INSERT, UPDATE, DELETE, TRUNCATE')
            OR has_table_privilege(client_role, 'public.match_participants', 'INSERT, UPDATE, DELETE, TRUNCATE')
            OR has_schema_privilege(client_role, 'match_private', 'USAGE, CREATE')
            OR has_table_privilege(client_role, 'match_private.used_match_seats', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
            OR has_function_privilege(client_role, 'public.record_match_result(text,text,integer,text,boolean,integer,uuid)', 'EXECUTE') THEN
            RAISE EXCEPTION 'Unexpected client grants for %', client_role;
        END IF;
    END LOOP;
    IF has_table_privilege('anon', 'public.matches', 'SELECT')
        OR has_table_privilege('anon', 'public.match_participants', 'SELECT')
        OR has_function_privilege('service_role', 'public.record_match_result(text,text,integer,text,boolean,integer,uuid)', 'EXECUTE')
        OR has_table_privilege('service_role', 'match_private.used_match_seats', 'DELETE, UPDATE, TRUNCATE') THEN
        RAISE EXCEPTION 'Unexpected anonymous or service grants';
    END IF;
END $$;

DELETE FROM public.profiles WHERE agent_name = 'Owner';
DO $$
BEGIN
    IF (SELECT count(*) FROM match_private.used_match_seats
        WHERE match_id = '20000000-0000-0000-0000-000000000002') <> 2 THEN
        RAISE EXCEPTION 'Used seats lost on profile deletion';
    END IF;
END $$;

ROLLBACK;
