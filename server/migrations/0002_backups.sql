-- Daily copies of the whole ledger, kept on the server (the newest 30). The owner downloads any of them from
-- Staff > Backups. They are a point-in-time copy for the shop's own files and the accountant, on top of the
-- database host's own backups.
CREATE TABLE backups (
  id        bigserial PRIMARY KEY,
  taken_at  timestamptz NOT NULL DEFAULT now(),
  version   bigint NOT NULL,
  reason    text NOT NULL CHECK (reason IN ('nightly', 'manual')),
  state     jsonb NOT NULL
);
CREATE INDEX backups_taken_at ON backups (taken_at DESC);

-- History is read newest first, page by page.
CREATE INDEX command_journal_version ON command_journal (version_after DESC);
CREATE INDEX ledger_log_version ON ledger_log (version);
