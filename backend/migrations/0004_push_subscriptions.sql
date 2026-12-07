-- Web Push subscriptions, keyed to a musician (not a user account — this
-- app has no login). A musician's own page can opt into "notify me when
-- I'm up"; the browser's subscription lives here until it's used, fails,
-- or they drop out (cascades with the musician row).
CREATE TABLE IF NOT EXISTS push_subscriptions (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    musician_id uuid NOT NULL REFERENCES musicians(id) ON DELETE CASCADE,
    endpoint    text NOT NULL,
    p256dh      text NOT NULL,
    auth        text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (musician_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_musician_id ON push_subscriptions(musician_id);
