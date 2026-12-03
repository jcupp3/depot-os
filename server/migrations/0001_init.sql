-- Depot OS schema v1 (ADR-0006). Money is bigint cents. Times are timestamptz (UTC); shop days are date.
-- Never edit this file once merged: put changes in 0002_*.sql and later.

-- ---------------------------------------------------------------- source of truth

-- The shop's ledger: one row. The snapshot is the LedgerState the rules in src/ledger work on.
CREATE TABLE ledger_head (
  shop        text PRIMARY KEY DEFAULT 'main' CHECK (shop = 'main'),
  version     bigint NOT NULL CHECK (version >= 0),
  shape       integer NOT NULL,           -- LedgerState.version, the snapshot's shape
  state       jsonb NOT NULL,
  genesis     jsonb NOT NULL,             -- the state at version 0; genesis + command_journal replays to state
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Every command ever run, in order. Replaying it from an empty ledger gives the snapshot.
CREATE TABLE command_journal (
  id              bigserial PRIMARY KEY,
  idempotency_key text NOT NULL UNIQUE,
  name            text NOT NULL,
  input           jsonb NOT NULL,
  actor_staff_id  text,
  at              timestamptz NOT NULL,
  version_before  bigint NOT NULL,
  version_after   bigint NOT NULL CHECK (version_after = version_before + 1),
  result          jsonb NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX command_journal_at ON command_journal (at);

-- The full history of log lines (the snapshot keeps only the latest 500 for the screens).
CREATE TABLE ledger_log (
  id       bigserial PRIMARY KEY,
  version  bigint NOT NULL,
  at       timestamptz NOT NULL,
  text     text NOT NULL,
  by_name  text
);
CREATE INDEX ledger_log_at ON ledger_log (at);

-- ---------------------------------------------------------------- staff sign-in (server only)

-- PINs are hashed with scrypt here. The ledger's own pinHash is a demo value and is never trusted.
CREATE TABLE staff_credentials (
  staff_id    text PRIMARY KEY,
  pin_hash    text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE staff_sessions (
  token_hash  text PRIMARY KEY,            -- sha256 of the cookie value; the value itself is never stored
  staff_id    text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz
);
CREATE INDEX staff_sessions_staff ON staff_sessions (staff_id);

-- ---------------------------------------------------------------- read tables
-- Written only by the projector (server/db/projection.ts) in the same transaction as the snapshot.
-- Reports and reconciliation read these, never the snapshot. No phone numbers or emails here.

CREATE TABLE items (
  id                 text PRIMARY KEY,
  sku                text NOT NULL,
  upc                text,
  name               text NOT NULL,
  kind               text NOT NULL CHECK (kind IN ('sealed', 'raw', 'graded')),
  category           text,
  shelf_price_cents  bigint NOT NULL CHECK (shelf_price_cents >= 0),
  active             boolean NOT NULL,
  game               text,
  card_set           text,
  card_number        text,
  condition          text CHECK (condition IN ('NM', 'LP', 'MP', 'HP', 'DMG')),
  grader             text CHECK (grader IN ('PSA', 'BGS', 'CGC', 'SGC')),
  grade              text,
  cert               text,
  consignor_id       text,
  ticket_for         text,
  no_tax             boolean NOT NULL DEFAULT false
);
CREATE INDEX items_sku ON items (sku);

CREATE TABLE lots (
  id               text PRIMARY KEY,
  item_id          text NOT NULL,
  received_at      timestamptz NOT NULL,
  qty_received     integer NOT NULL CHECK (qty_received > 0),
  unit_cost_cents  bigint NOT NULL CHECK (unit_cost_cents >= 0),
  supplier         text,
  reference        text,
  source_lot_id    text,
  available        integer NOT NULL CHECK (available >= 0),
  held             integer NOT NULL CHECK (held >= 0),
  reserved         integer NOT NULL CHECK (reserved >= 0),
  inspect          integer NOT NULL CHECK (inspect >= 0),
  damaged          integer NOT NULL CHECK (damaged >= 0)
);
CREATE INDEX lots_item ON lots (item_id);

CREATE TABLE sales (
  id                      text PRIMARY KEY,
  number                  text NOT NULL,
  channel                 text NOT NULL CHECK (channel IN ('counter', 'web', 'whatnot')),
  status                  text NOT NULL CHECK (status IN ('awaiting_payment', 'paid', 'cancelled')),
  created_at              timestamptz NOT NULL,
  paid_at                 timestamptz,
  external_id             text,
  show_id                 text,
  member_id               text,
  fulfillment             text NOT NULL,
  fulfillment_status      text,
  subtotal_cents          bigint NOT NULL,
  discount_cents          bigint NOT NULL,
  tax_cents               bigint NOT NULL,
  shipping_charged_cents  bigint NOT NULL,
  total_cents             bigint NOT NULL,
  cost_cents              bigint NOT NULL,
  channel_fee_cents       bigint NOT NULL,
  tax_bps                 integer
);
CREATE INDEX sales_paid_at ON sales (paid_at);
CREATE UNIQUE INDEX sales_external_id ON sales (external_id) WHERE external_id IS NOT NULL;

CREATE TABLE sale_lines (
  sale_id           text NOT NULL REFERENCES sales (id) ON DELETE CASCADE,
  line_no           integer NOT NULL,
  item_id           text NOT NULL,
  qty               integer NOT NULL CHECK (qty > 0),
  unit_price_cents  bigint NOT NULL,
  discount_cents    bigint NOT NULL,
  cost_cents        bigint NOT NULL,
  PRIMARY KEY (sale_id, line_no)
);

CREATE TABLE payments (
  sale_id         text PRIMARY KEY REFERENCES sales (id) ON DELETE CASCADE,
  processor       text NOT NULL,
  transaction_id  text,
  amount_cents    bigint NOT NULL,
  tip_cents       bigint NOT NULL,
  fee_cents       bigint,
  tender_cents    bigint NOT NULL,           -- gift card, store credit and layaway parts
  at              timestamptz NOT NULL
);
CREATE INDEX payments_at ON payments (at);
CREATE INDEX payments_transaction ON payments (transaction_id);

CREATE TABLE trade_ins (
  id                     text PRIMARY KEY,
  number                 text NOT NULL,
  at                     timestamptz NOT NULL,
  customer_id            text,
  status                 text NOT NULL CHECK (status IN ('new', 'seen', 'bought', 'declined')),
  card_count             integer NOT NULL,
  estimate_cash_cents    bigint NOT NULL,
  estimate_credit_cents  bigint NOT NULL,
  lot_id                 text,
  file                   text
);

CREATE TABLE customers (
  id             text PRIMARY KEY,
  name           text NOT NULL,
  member         boolean NOT NULL,
  plan_id        text,
  renews_on      date,
  credit_cents   bigint NOT NULL,
  text_consent   boolean NOT NULL,
  email_consent  boolean NOT NULL
);

CREATE TABLE members (
  customer_id  text PRIMARY KEY,
  plan_id      text,
  since        date,
  renews_on    date
);

CREATE TABLE events (
  id          text PRIMARY KEY,
  number      text NOT NULL,
  name        text NOT NULL,
  game        text NOT NULL,
  format      text NOT NULL,
  starts_at   timestamptz NOT NULL,
  seats       integer NOT NULL,
  fee_cents   bigint NOT NULL,
  status      text NOT NULL,
  entries     integer NOT NULL,
  checked_in  integer NOT NULL
);

CREATE TABLE shows (
  id              text PRIMARY KEY,
  name            text NOT NULL,
  date            date NOT NULL,
  status          text NOT NULL CHECK (status IN ('planned', 'ended')),
  account         text,
  reserved_units  integer NOT NULL,
  ended_at        timestamptz
);

CREATE TABLE payouts (
  id        text PRIMARY KEY,
  kind      text NOT NULL CHECK (kind IN ('consignor', 'buy_lot', 'card_buy', 'event_prize')),
  paid_to   text NOT NULL CHECK (paid_to IN ('cash', 'credit')),
  cents     bigint NOT NULL CHECK (cents >= 0),
  at        timestamptz NOT NULL,
  party_id  text,
  ref       text NOT NULL
);
CREATE INDEX payouts_at ON payouts (at);

CREATE TABLE day_closes (
  id                   text PRIMARY KEY,
  date                 date NOT NULL UNIQUE,
  at                   timestamptz NOT NULL,
  by_name              text NOT NULL,
  float_cents          bigint NOT NULL,
  expected_cash_cents  bigint NOT NULL,
  counted_cash_cents   bigint NOT NULL,
  over_short_cents     bigint NOT NULL,
  north_cents          bigint NOT NULL,
  north_count          integer NOT NULL
);
