CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS jams (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name        text NOT NULL,
    slug        text NOT NULL UNIQUE,
    owner_token text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS musicians (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    jam_id      uuid NOT NULL REFERENCES jams(id) ON DELETE CASCADE,
    name        text NOT NULL,
    instruments text[] NOT NULL DEFAULT '{}',
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_musicians_jam_id ON musicians(jam_id);

CREATE TABLE IF NOT EXISTS role_requirements (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    jam_id      uuid NOT NULL REFERENCES jams(id) ON DELETE CASCADE,
    instrument  text NOT NULL,
    min_count   int NOT NULL DEFAULT 0,
    max_count   int NOT NULL DEFAULT 1,
    sort_order  int NOT NULL DEFAULT 0,
    UNIQUE (jam_id, instrument)
);

CREATE INDEX IF NOT EXISTS idx_role_requirements_jam_id ON role_requirements(jam_id);

CREATE TABLE IF NOT EXISTS rounds (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    jam_id       uuid NOT NULL REFERENCES jams(id) ON DELETE CASCADE,
    round_number int NOT NULL,
    status       text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'current', 'played')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    started_at   timestamptz,
    UNIQUE (jam_id, round_number)
);

CREATE INDEX IF NOT EXISTS idx_rounds_jam_id ON rounds(jam_id);

CREATE TABLE IF NOT EXISTS round_slots (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    round_id    uuid NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
    instrument  text NOT NULL,
    slot_index  int NOT NULL,
    musician_id uuid REFERENCES musicians(id) ON DELETE SET NULL,
    UNIQUE (round_id, instrument, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_round_slots_round_id ON round_slots(round_id);
CREATE INDEX IF NOT EXISTS idx_round_slots_musician_id ON round_slots(musician_id);
