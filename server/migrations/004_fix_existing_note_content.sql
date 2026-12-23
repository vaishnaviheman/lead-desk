
-- Restore existing note content that was not copied by migration 003.
UPDATE notes
SET content = body
WHERE content IS NULL;
