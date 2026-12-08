-- All optional jam-level round constraints, nullable (null = no limit):
--   min/max total headcount per round, regardless of instrument mix
--   a hard cap on total rounds, OR a wall-clock end time (mutually
--   exclusive — enforced at the application layer, not here)
ALTER TABLE jams
    ADD COLUMN min_members_per_round int,
    ADD COLUMN max_members_per_round int,
    ADD COLUMN max_rounds int,
    ADD COLUMN end_at timestamptz;
