-- +goose Up
ALTER TABLE pickup_email_reminders
  DROP CONSTRAINT IF EXISTS pickup_email_reminders_stage_check;
ALTER TABLE pickup_email_reminders
  ADD CONSTRAINT pickup_email_reminders_stage_check CHECK (stage BETWEEN 0 AND 3);

-- +goose Down
DELETE FROM pickup_email_reminders WHERE stage IN (0, 3);
ALTER TABLE pickup_email_reminders
  DROP CONSTRAINT IF EXISTS pickup_email_reminders_stage_check;
ALTER TABLE pickup_email_reminders
  ADD CONSTRAINT pickup_email_reminders_stage_check CHECK (stage IN (1, 2));
