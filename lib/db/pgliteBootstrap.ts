// 嵌入式 PGlite 零配置建表与增量列对齐 SQL（与 lib/db/schema.ts 及 drizzle/*.sql 严格一致，幂等可重入）：
// 让本地无 Docker 环境执行 `pnpm dev` 或 `pnpm db:seed` 时首次访问自动初始化物理表，无需手跑迁移命令。

export const PGLITE_BOOTSTRAP_SQL = `
CREATE TABLE IF NOT EXISTS "projects" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  "current_phase" text NOT NULL,
  "selected_scale_plan_id" text,
  "schema_version" integer DEFAULT 1 NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "archived" boolean DEFAULT false NOT NULL,
  "archived_at" timestamp with time zone,
  "downstream_stale" boolean DEFAULT false NOT NULL,
  "ai_mode" text,
  "phase_progress" jsonb NOT NULL,
  "world_anchor" jsonb,
  "characters" jsonb NOT NULL,
  "scale_plan_options" jsonb NOT NULL,
  "chapters" jsonb NOT NULL,
  "acts" jsonb NOT NULL,
  "variables" jsonb NOT NULL,
  "endings" jsonb NOT NULL,
  "last_validation" jsonb,
  "director_review" jsonb
);

ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "ai_mode" text;

CREATE TABLE IF NOT EXISTS "nodes" (
  "id" text PRIMARY KEY NOT NULL,
  "project_id" text NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "act_id" text NOT NULL,
  "sort_order" integer NOT NULL,
  "type" text NOT NULL,
  "position" jsonb NOT NULL,
  "data" jsonb NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "updated_at" timestamp with time zone NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_nodes_project" ON "nodes" USING btree ("project_id", "sort_order");

CREATE TABLE IF NOT EXISTS "settings" (
  "id" text PRIMARY KEY NOT NULL,
  "provider" text NOT NULL,
  "model" text,
  "base_url" text,
  "api_key_enc" text,
  "model_fast" text,
  "model_thinking" text,
  "updated_at" timestamp with time zone NOT NULL
);

ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "model_fast" text;
ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "model_thinking" text;
`
