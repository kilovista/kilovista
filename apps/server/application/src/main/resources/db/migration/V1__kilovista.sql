-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0

CREATE TABLE run_record (
    run_id uuid DEFAULT uuidv7() PRIMARY KEY,
    status text NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT date_trunc('second', transaction_timestamp()),
    terminal_at timestamptz,
    progress_last_event_id bigint NOT NULL DEFAULT 0
        CHECK (progress_last_event_id BETWEEN 0 AND 9007199254740991),
    CONSTRAINT run_record_uuid_v7 CHECK (substring(run_id::text FROM 15 FOR 1) = '7'),
    CONSTRAINT run_record_status CHECK (
        status IN ('queued', 'running', 'completed', 'failed', 'cancelled')
    ),
    CONSTRAINT run_record_time_precision CHECK (
        submitted_at = date_trunc('second', submitted_at)
        AND terminal_at = date_trunc('second', terminal_at)
    ),
    CONSTRAINT run_record_lifecycle_times CHECK (
        (status IN ('queued', 'running') AND terminal_at IS NULL)
        OR (status IN ('completed', 'failed', 'cancelled') AND terminal_at IS NOT NULL)
    )
);

-- The result module publishes this view for reads by other modules.
CREATE VIEW run_state AS SELECT run_id, status, terminal_at FROM run_record;

CREATE INDEX run_record_terminal ON run_record(terminal_at, run_id) WHERE terminal_at IS NOT NULL;

CREATE TABLE run_progress_event (
    run_id uuid NOT NULL REFERENCES run_record(run_id) ON DELETE CASCADE,
    event_id bigint NOT NULL,
    status text NOT NULL,
    completed_units bigint NOT NULL,
    total_units bigint NOT NULL,
    rival_snapshot integer[] NOT NULL,
    PRIMARY KEY (run_id, event_id),
    CONSTRAINT run_progress_event_id CHECK (event_id BETWEEN 1 AND 9007199254740991),
    CONSTRAINT run_progress_event_status CHECK (
        status IN ('queued', 'running', 'completed', 'failed', 'cancelled')
    ),
    CONSTRAINT run_progress_event_units CHECK (
        completed_units BETWEEN 0 AND 9007199254740991
        AND total_units BETWEEN 0 AND 9007199254740991
        AND completed_units <= total_units
    ),
    CONSTRAINT run_progress_event_completion CHECK (
        status <> 'completed' OR completed_units = total_units
    )
);

CREATE TABLE rival_run (
    run_id uuid PRIMARY KEY REFERENCES run_record ON DELETE CASCADE,
    request_key text UNIQUE NOT NULL,
    game text NOT NULL,
    version text NOT NULL,
    round integer NOT NULL DEFAULT 0,
    plans_start integer NOT NULL DEFAULT 0,
    plans_left integer NOT NULL DEFAULT 0,
    best_safe integer NOT NULL DEFAULT 0,
    best_days integer NOT NULL DEFAULT 0,
    done integer NOT NULL DEFAULT 0,
    total integer NOT NULL DEFAULT 0,
    touched timestamptz NOT NULL DEFAULT now(),
    answer text,
    failure text,
    traceparent text
);

CREATE TABLE rival_work (
    run_id uuid REFERENCES rival_run ON DELETE CASCADE,
    round integer,
    portion integer,
    task text NOT NULL,
    PRIMARY KEY (run_id, round, portion)
);

CREATE TABLE rival_result (
    run_id uuid,
    round integer,
    portion integer,
    result text NOT NULL,
    PRIMARY KEY (run_id, round, portion),
    FOREIGN KEY (run_id, round, portion) REFERENCES rival_work ON DELETE CASCADE
);

-- Spring Modulith JDBC registry.
CREATE TABLE event_publication (
    id uuid PRIMARY KEY,
    listener_id text NOT NULL,
    event_type text NOT NULL,
    serialized_event text NOT NULL,
    publication_date timestamptz NOT NULL,
    completion_date timestamptz,
    status text,
    completion_attempts integer,
    last_resubmission_date timestamptz
);
CREATE INDEX publication_payload ON event_publication USING hash(serialized_event);
CREATE INDEX publication_completion ON event_publication(completion_date);
