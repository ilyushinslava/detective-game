BEGIN;

ALTER TABLE public.matches
    ADD COLUMN result_source text NOT NULL DEFAULT 'legacy',
    ADD COLUMN finished_at timestamptz,
    ADD COLUMN finish_reason text,
    ADD CONSTRAINT matches_result_metadata_check CHECK (
        (result_source = 'legacy' AND finished_at IS NULL AND finish_reason IS NULL)
        OR
        (result_source = 'server' AND finished_at IS NOT NULL
            AND finish_reason IS NOT NULL AND btrim(finish_reason) <> '' AND duration_seconds >= 0)
    );

ALTER TABLE public.match_participants
    ADD COLUMN seat_no integer,
    ADD COLUMN outcome text,
    ADD CONSTRAINT match_participants_seat_outcome_check CHECK (
        (seat_no IS NULL AND outcome IS NULL)
        OR
        (seat_no IS NOT NULL AND seat_no >= 0 AND outcome IS NOT NULL
            AND outcome IN ('win', 'loss', 'draw')
            AND is_winner = (outcome = 'win')
            AND (outcome <> 'draw' OR mmr_delta = 0))
    );

CREATE UNIQUE INDEX uq_match_participant_legacy_profile
    ON public.match_participants (match_id, profile_id) WHERE seat_no IS NULL;
CREATE UNIQUE INDEX uq_match_participant_server_seat
    ON public.match_participants (match_id, seat_no) WHERE seat_no IS NOT NULL;
ALTER TABLE public.match_participants DROP CONSTRAINT uq_match_participant_profile;

CREATE SCHEMA match_private;
REVOKE ALL ON SCHEMA match_private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA match_private TO service_role;

-- This marker survives deletion of a profile or its history. It stores no recovery key.
CREATE TABLE match_private.used_match_seats (
    match_id uuid NOT NULL,
    seat_no integer NOT NULL CHECK (seat_no >= 0),
    used_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (match_id, seat_no)
);
ALTER TABLE match_private.used_match_seats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON match_private.used_match_seats FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON match_private.used_match_seats TO service_role;

DROP POLICY "Matches viewable by everyone" ON public.matches;
DROP POLICY "Match participants viewable by everyone" ON public.match_participants;

CREATE POLICY "Read own match participants"
    ON public.match_participants FOR SELECT TO authenticated
    USING (profile_id = (SELECT auth.uid()));

CREATE POLICY "Read matches with own participation"
    ON public.matches FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.match_participants AS participant
        WHERE participant.match_id = matches.id
          AND participant.profile_id = (SELECT auth.uid())
    ));

REVOKE ALL ON public.matches, public.match_participants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.matches, public.match_participants TO authenticated;
GRANT SELECT, INSERT ON public.matches, public.match_participants TO service_role;

REVOKE ALL ON FUNCTION public.record_match_result(text, text, integer, text, boolean, integer, uuid)
    FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
