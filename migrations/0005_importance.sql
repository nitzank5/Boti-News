-- Importance 1..5 per article, set by the clustering call. NULL = not rated (never in "החשוב עכשיו").
ALTER TABLE items ADD COLUMN importance INTEGER;
