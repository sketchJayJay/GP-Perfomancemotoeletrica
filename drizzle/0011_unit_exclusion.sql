ALTER TABLE bikeUnits ADD COLUMN deletedAt TEXT NOT NULL DEFAULT '';
CREATE INDEX excluded_bike_units ON bikeUnits(scope,lotId,deletedAt);
