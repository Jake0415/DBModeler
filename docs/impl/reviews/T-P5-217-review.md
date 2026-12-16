# T-P5-217 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 9ed71890) — 치명 0 · 높음 3 · 낮음 1
- [TP5217-01] 높음 s29:413 — std-align src가 import_dbcat · import_ddl 모두 ddl → changeBatchId로 저장 kind 직접 단언 필요.
- [TP5217-02] 높음 s29:423 — ⑦ 열람 제한을 tmod로만 · 화면은 요청 발생만 → 열람 범위가 다른 계정으로 사본 거부 + 후보 응답 · 상자 양쪽 단언.
- [TP5217-03] 높음 s29:227 — BH-db-catalog-022가 주석에만 → 테스트 제목에.
- [TP5217-04] 낮음 — 영역 off 주석 근거 보강(사용 중지 영역 시험 안 함은 근거 맞음 — 공개 API 없음).

### 조정자 판정
- 01 ~ 03 막는 실패 → 수정 1 docs/impl/specs/T-P5-217-fix1.md(opus-5-5 medium). 04 → F-1693.

## 수정 1 (커밋 051997d9)
- 01 실행 응답 changeBatchId → 이력 대조 · kind=import_dbcat은 읽기 전용 SELECT(공개 API 없음, p4-307 선례 — 조정자 수용, F-1695) · 02 tbiz 사본 404 · 카탈로그 200 확인 뒤 후보 응답 · 상자 단언 · 03 제목에 BH-db-catalog-022. s29 12/12.

## 재리뷰 1 (gpt-6.2-sol medium) — 높음 1
- 01 · 03 고쳐짐. 02 안 됨: 거부를 결재 문서 상세에서만 봄 → 사본 열람 경로 snapshot/items로 단언(수정 2, 지시서 T-P5-217-fix2.md).

## 재리뷰 2 (gpt-6.2-sol medium) — 통과
- 02 고쳐짐(snapshot/items tmod 200 · tbiz 404). 병합 80bcd2d1 · G4 build=0 tc=0 lint=0 vitest 714/12362 통과.
