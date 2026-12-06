역할: 계약 담당(infra · scripts)
작업: T-P1-18b 수정 2 — 리뷰 높음 3건(TP118B-01 · 02 · 03)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2
리뷰 원문: ../r18b.txt(D:/project/r18b.txt)

고칠 것(막는 실패):
- TP118B-01 높음 · scripts/scan-verdict-lib.mjs:59 — `matches`가 없는 보고서를 0건으로 센다 · manifest 대상 일부 결과가 빠져도 통과. → `matches` 배열이 아니면 그 이미지는 미실행. manifest(또는 --images)에 선언한 대상마다 유효 결과가 정확히 하나 있어야 판정, 하나라도 빠지면 verdict not-run(종료 2).
- TP118B-02 높음 · scan-verdict-lib.mjs:68 — 예외가 취약점 ID + 패키지 이름 + 저장소 마지막 이름으로만 일치. → 예외 키에 이미지 저장소 전체 이름(태그 · 다이제스트 제외)과 패키지 종류(grype artifact.type, 예: deb)를 넣는다. 이름만 같은 다른 저장소 · 다른 종류(npm 등)에 예외가 적용되지 않는 시험 추가. 예외 파일은 새 키로 다시 만든다(건수 보고).
- TP118B-03 높음 · scripts/scan-images.mjs:86 — 결과 파일 없음 · JSON 파싱 실패 · 이미지 조회 실패(출력 폴더 없을 때 포함)가 공통 catch에서 종료 1. → 스캔 입력 실패는 모두 미실행 종료 2. 판정 실패만 1.

후속(고치지 않음, followups F-253): TP118B-04(존재하지 않는 날짜 보정) · TP118B-05(엄격 모드가 예외 파일 파싱). 같은 줄을 고치다 자연히 맞춰지면 해도 되지만 회차 판정 대상 아님.

TDD: 세 건 각각 실패 시험 먼저(RED) → 고침(GREEN). 시험 제목에 [I-04][D-019][TP118B-0n].
검증: typecheck · eslint · vitest(scan-verdict · prod-run) · 저장된 스캔 결과(--from)로 기본 모드 재판정(통과 유지 확인, 이미지 재빌드 불필요) · 결과 하나 지운 폴더로 종료 2 확인 · trace:test → test:record(수정2).
금지: 공용 이미지 태그 덮기 · 다른 worktree 프로세스 종료.
보고: 커밋 · RED/GREEN 증거 · 예외 수 · 종료 코드 확인 · G1 수치.
