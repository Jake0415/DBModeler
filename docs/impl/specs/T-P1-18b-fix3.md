역할: 계약 담당(infra · scripts)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md
작업: T-P1-18b 수정 3 — 재리뷰 1 높음 3건(TP118B-01 잔여 · TP118B-03 잔여 · TP118B-06 새)
모델 · effort: claude-opus-5-5 · high   회차: 수정 3(조정자 원인 점검: 사양 · 계약 충돌 아님 — 입력 검사의 빈틈 경우. 같은 방향으로 계속)
기준: docs/impl/specs/T-P1-18b.md · T-P1-18b-fix2.md · D-019 · 재리뷰 원문 D:/project/r18brr1.txt · 앞 리뷰 D:/project/r18b.txt
worktree: t-p1-18b(브랜치 Jake0415/t-p1-18b, 최신 5ca0403)

원칙(이번에 한 번에 닫기): ‘스캔 입력 검증’을 판정 앞의 한 함수로 모은다. 그 함수가 통과시킨 입력만 판정 · 예외 생성에 쓰이고, 그 밖은 모두 미실행(종료 2). 우회 경로를 표로 정리해 시험으로 덮는다.

고칠 것:
- TP118B-01 잔여 · scripts/scan-images.mjs:60 — 대상 선언을 못 읽어 expected가 null이면 대조를 건너뜀. → 선언 형식(scan-images refs · prod-images images[].ref · sbom[].image)별로 **비어 있지 않은** 대상 목록을 요구, 못 읽거나 비면 미실행. 대상 ↔ 결과 파일 일대일(같은 파일을 두 대상이 가리키면 미실행, 대상 중복도 미실행).
- TP118B-03 잔여 · scripts/scan-verdict-lib.mjs:90 — matches 원소가 null · 객체 아님 · vulnerability.id/severity · artifact.name/type 없음 → 입력 검사에서 미실행(종료 2). 판정 중 예외가 나지 않게.
- TP118B-06 새 · scripts/scan-images.mjs:71 — 대상 · 결과 0개에서 --init-exceptions가 기존 예외 파일을 빈 목록으로 덮고 종료 0. → 같은 입력 검증을 통과해야 예외 생성. 결과 0개면 종료 2 · 파일 그대로.
TDD: 각 경우 RED → GREEN, 제목 [I-04][D-019][TP118B-0n]. 우회 경로 표(입력 종류 × 기대 종료 코드)를 test-runs 스캔 기록에 넣는다.
검증: typecheck · eslint · vitest · 저장된 스캔(또는 작업 전용 태그 재빌드)으로 기본 모드 통과 유지 · trace:test → test:record(수정3).
보고: 커밋 · RED/GREEN · 우회 경로 표 요약 · G1 수치.
후속(고치지 않음): F-253(04 · 05).
