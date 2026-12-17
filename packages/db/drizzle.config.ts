import { defineConfig } from 'drizzle-kit';
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './migrations',
  schemaFilter: ['iam', 'audit', 'dict', 'catalog', 'types', 'model', 'appr', 'outbox', 'api', 'intake', 'outputs', 'notify', 'policy', 'org', 'dbcat', 'ops'],
  // drizzle-kit이 DB에 붙는 명령(introspect 등)은 소유 계정으로 — 앱 계정(DATABASE_URL)은 DDL 권한이 없다(T-P1-17)
  dbCredentials: { url: process.env.DATABASE_OWNER_URL ?? 'postgres://neodb_owner:neodb-owner-dev@localhost:55432/neodb' },
});
