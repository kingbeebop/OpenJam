-- "announced" sits between "upcoming" and "current": the control panel
-- puts a round here to flash the big full-screen lineup takeover on the
-- visualizer before the round actually goes live.
ALTER TABLE rounds DROP CONSTRAINT rounds_status_check;
ALTER TABLE rounds ADD CONSTRAINT rounds_status_check
    CHECK (status IN ('upcoming', 'announced', 'current', 'played'));
