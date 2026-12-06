역할: 계약 담당(infra · scripts)
작업: T-P1-18b 수정 5(마지막 회차) — 재리뷰 3 높음 4건(TP118B-03 · 07 · 09 잔여, 11 새)
모델 · effort: claude-opus-5-5 · high   회차: 수정 5 — 이 뒤에 남은 지적이 있으면 조정자가 결정한다(D-xxx).
기준: D-023 · 리뷰 원문 D:/project/r18brr3.txt
worktree: t-p1-18b(최신 ae2067a)

1. TP118B-03(scan-images.mjs:136): 미실행으로 분류한 뒤에는 verdict.json 기록이 실패해도(예: --from이 폴더가 아니라 파일) 종료 2를 유지하고 기록 실패는 경고로만 낸다. 미실행 이후에 종료 1이 되는 길을 모두 없앤다.
2. TP118B-07(prod-lib.mjs:475 인자 파서): 값을 받지 않는 플래그에 `=`가 붙으면(`--init-exceptions=`, `--strict=x`) 인자 단계에서 거부하고 종료 2, 파일은 그대로 둔다. scan-images가 쓰는 플래그에만 적용한다. 다른 스크립트의 동작을 바꾸면 시험으로 확인하고 보고한다.
3. TP118B-09(scan-verdict-lib.mjs:78): 출처 대조를 완전하게 한다. 선언 대상이 태그면 저장소와 태그가 같아야 하고, 다이제스트면 다이제스트가 같아야 한다. 보고서 출처 칸끼리(userInput · manifestDigest · repoDigests · tags) 충돌하거나, 대조에 필요한 칸이 없거나 참조가 불완전하면 미실행이다. userInput이 일치한다고 나머지 검사를 건너뛰지 않는다. 같은 저장소의 다른 태그 · 다른 다이제스트 결과 시험을 넣는다.
4. TP118B-11(:114): artifact.type은 고정 도구 판(grype 0.122.1 → syft 판, 리뷰가 링크한 type.go)의 패키지 타입 허용 목록으로 검사한다. 대소문자는 정확히 맞춘다(R-package 수용, 정의 밖 소문자 거부). 목록은 출처(판 · 파일)를 주석으로 남긴다.
5. TDD로 각 RED → GREEN, 우회 경로 표 · 스키마 표를 갱신한다.
6. 검증: typecheck · eslint · vitest · 실데이터 기본 모드 통과 유지 · trace:test → test:record(수정5).
보고: 커밋 · RED/GREEN · 표 갱신 · G1. 남는 위협이 있으면 숨기지 말고 따로 적는다.
