-- The "announced" in-between step is retired: the manage screen now
-- always shows the next round (editable) alongside whatever's current,
-- and the visualizer shows a NEXT UP screen whenever nothing is current
-- — so a separate status to trigger that no longer earns its keep.
UPDATE rounds SET status = 'upcoming' WHERE status = 'announced';
ALTER TABLE rounds DROP CONSTRAINT rounds_status_check;
ALTER TABLE rounds ADD CONSTRAINT rounds_status_check
    CHECK (status IN ('upcoming', 'current', 'played'));

-- Optional per-jam round timer, in seconds; null means "no time limit."
ALTER TABLE jams ADD COLUMN round_duration_seconds int;
