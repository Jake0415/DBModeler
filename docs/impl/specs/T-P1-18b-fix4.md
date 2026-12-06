역할: 계약 담당(infra · scripts)
작업: T-P1-18b 수정 4 — 재리뷰 2 높음 5건(TP118B-01 · 03 잔여, 07 · 08 · 09 새)
모델 · effort: claude-opus-5-5 · high   회차: 수정 4
결정(꼭 읽기): docs/impl/decisions/D-023-scan-gate-threat-model.md — 위협 모델 = 실수로 나는 통과 방지, 검증 방식 = 쓰는 모든 필드의 허용 목록(스키마).
리뷰 원문: D:/project/r18brr2.txt
worktree: t-p1-18b(최신 72adc67)

할 일:
1. validateScanInput을 **스키마 검사**로 다시 짠다. 판정 · 예외 생성 · 메시지에 쓰는 모든 필드(matches[].vulnerability.id/severity/fix.state/fix.versions, artifact.name/version/type, source.target, scan.reason 등)마다 자료형과 허용 값을 확인한다. severity는 Grype 등급 대소문자 정확히, fix.state는 fixed · not-fixed · wont-fix · unknown이다. 통과하지 못하면 미실행(종료 2)이다. 판정 코드는 검증된 정규화 객체만 읽는다(TP118B-03 · 08).
2. TP118B-07: 옵션은 ‘지정 여부’로 분기한다. `--images=`처럼 빈 값을 명시하면 종료 2이고 예외 파일은 그대로 둔다.
3. TP118B-09: 결과에 source.target(또는 그에 맞는 출처)이 있으면 선언 대상과 같아야 하고, 다르면 미실행이다.
4. TP118B-01 잔여: 결과 파일은 realpath로 결과 폴더 경계 안인지 확인하고, 장치:inode(fs.statSync bigint)로 중복을 확인한다. 링크 · junction · 하드 링크는 시험으로 덮을 수 있는 만큼만 덮는다(윈도우에서 만들 수 없으면 그 사실을 기록).
5. TDD: 각 RED → GREEN. 우회 경로 표를 갱신해 스키마 항목을 표에 넣는다.
6. 검증: typecheck · eslint · vitest · 실데이터 기본 모드 통과 유지 · trace:test → test:record(수정4). T-P1-20이 병합되면 G1 판정은 ‘통과’로 나와야 한다(지금은 D-022 사유로 실패여도 됨).
후속(고치지 않음): TP118B-10(makeExceptions 직접 호출 expected 생략) → F-254, F-253.
