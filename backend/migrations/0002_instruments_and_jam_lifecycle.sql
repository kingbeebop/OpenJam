ALTER TABLE jams
    ADD COLUMN status text NOT NULL DEFAULT 'registration' CHECK (status IN ('registration', 'active')),
    ADD COLUMN auto_assign boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS instruments (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    jam_id     uuid NOT NULL REFERENCES jams(id) ON DELETE CASCADE,
    name       text NOT NULL,
    sort_order int NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (jam_id, name)
);

CREATE INDEX IF NOT EXISTS idx_instruments_jam_id ON instruments(jam_id);
