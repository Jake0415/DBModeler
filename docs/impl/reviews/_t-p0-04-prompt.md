# 리뷰 지시 — T-P0-04 버전 기준선 적용 (읽기 전용)
너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.
- 기준: `docs/arch/01-backend-architecture-v1.md` §14(369 ~ 410줄), `docs/impl/01-task-list.md`의 T-P0-04 행.
- 대상: 작업 트리 `git diff HEAD`(package-lock.json은 주요 판만 확인).
- 바꾼 것: PostgreSQL 16 → 18.7(태그@sha256, 마운트 `/var/lib/postgresql`) · `.nvmrc` 26.14.0 · engines `>=26 <27` · packageManager npm@11.21.3 · TS ~6.0.3 · @types/node 26 · Vitest 5 · Nest 12 · Drizzle 0.45 · typecheck 스크립트를 실제 `tsc -b`로 · **Nest 12가 ESM 전용이라 workspace 패키지 4개를 `"type": "module"`로, 상대 import에 `.js`, `__dirname` → `import.meta.url`, tsconfig module/moduleResolution = nodenext**.
- 확인한 것: build · typecheck · vitest 51 통과, `npm ci` 깨끗, 마이그레이션 · 시드 · 시험 계정 시드, API 기동 · 로그인 200 · 세션 없음 401 · 권한 없음 403 · 다른 Origin 403, drizzle-kit generate 변화 없음.
- 볼 것: §14 기준과 다른 곳, ESM 전환으로 깨질 수 있는 곳(데코레이터 메타데이터 · 순환 import · reflect-metadata 순서 · drizzle.config · scripts/*.mjs · worktree-env.ps1 · vitest 설정 · seed 스크립트의 실행 경로), 보안 약화, 빠진 고정(lock · 이미지).
- 출력: 표(ID · 심각도(치명/높음/중간/낮음) · 파일:줄 · 내용 · 고칠 방법), 마지막 줄 요약(치명 n · 높음 n). 중간 · 낮음은 짧게.
