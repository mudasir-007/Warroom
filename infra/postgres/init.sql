CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS runbooks (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  service     TEXT,
  body        TEXT NOT NULL,
  embedding   vector(1536)
);

CREATE TABLE IF NOT EXISTS past_incidents (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  service     TEXT,
  root_cause  TEXT NOT NULL,
  summary     TEXT NOT NULL,
  embedding   vector(1536)
);

CREATE INDEX ON runbooks        USING ivfflat (embedding vector_cosine_ops);
CREATE INDEX ON past_incidents  USING ivfflat (embedding vector_cosine_ops);

-- Demo tables for payments/orders
CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  status TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  order_id INT REFERENCES orders(id),
  status TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inventory (
  sku TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  stock INT NOT NULL CHECK (stock >= 0),
  updated_at TIMESTAMPTZ DEFAULT now()
);

INSERT INTO inventory (sku, name, stock) VALUES
  ('SKU-LAPTOP', 'Developer Workstation', 500),
  ('SKU-MONITOR', '4K Ultrawide Monitor', 500),
  ('SKU-KEYBOARD', 'Mechanical Keyboard', 1000)
ON CONFLICT (sku) DO NOTHING;