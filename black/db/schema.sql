-- Optimal Quadrature Laboratory — Stage 1 PostgreSQL Schema Blueprint
-- Target backend: PostgreSQL 15+ (future SQLAlchemy / Alembic or Drizzle migration)
-- Note: Stage 1 executes computations in the browser and persists records via
-- a repository interface backed by localStorage until the server DB is enabled.

CREATE TABLE IF NOT EXISTS problem_types (
    id              SMALLSERIAL PRIMARY KEY,
    code            VARCHAR(64) UNIQUE NOT NULL,  -- e.g., 'definite_integral', 'fredholm_2'
    title_key       VARCHAR(128) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS computation_runs (
    id                  UUID PRIMARY KEY,
    problem_type        VARCHAR(64) NOT NULL,
    expression_raw      VARCHAR(256) NOT NULL,
    expression_latex    TEXT NOT NULL,
    ast_node_count      INTEGER NOT NULL CHECK (ast_node_count > 0 AND ast_node_count <= 128),
    variable_name       VARCHAR(8) NOT NULL DEFAULT 'x',
    lower_bound         DOUBLE PRECISION NOT NULL,
    upper_bound         DOUBLE PRECISION NOT NULL,
    lower_bound_raw     VARCHAR(64) NOT NULL,
    upper_bound_raw     VARCHAR(64) NOT NULL,
    method_code         VARCHAR(64) NOT NULL,
    method_parameters   JSONB NOT NULL,            -- e.g., {"n": 64, "stepSize": 0.015625}
    result_value        DOUBLE PRECISION NOT NULL,
    theoretical_bound   DOUBLE PRECISION,          -- nullable when derivative cannot be bounded
    theoretical_note    TEXT,
    reference_method    VARCHAR(64) NOT NULL,      -- strictly different from method_code
    reference_value     DOUBLE PRECISION,
    exact_value         DOUBLE PRECISION,
    empirical_error     DOUBLE PRECISION,          -- |result - reference| or |result - exact|
    relative_error      DOUBLE PRECISION,
    relative_warning    BOOLEAN NOT NULL DEFAULT FALSE,
    verification_status VARCHAR(32) NOT NULL,      -- 'verified' | 'warning' | 'unverified' | 'failed'
    elapsed_ms          DOUBLE PRECISION NOT NULL,
    app_version         VARCHAR(32) NOT NULL,
    features_json       JSONB NOT NULL DEFAULT '{}'::jsonb, -- reserved for Stage 7 ML features
    notes               TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_computation_runs_created_at
    ON computation_runs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_computation_runs_method_expr
    ON computation_runs (method_code, expression_raw);
