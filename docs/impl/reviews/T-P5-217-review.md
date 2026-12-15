# T-P5-217 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 9ed71890) — 치명 0 · 높음 3 · 낮음 1
- [TP5217-01] 높음 s29:413 — std-align src가 import_dbcat · import_ddl 모두 ddl → changeBatchId로 저장 kind 직접 단언 필요.
- [TP5217-02] 높음 s29:423 — ⑦ 열람 제한을 tmod로만 · 화면은 요청 발생만 → 열람 범위가 다른 계정으로 사본 거부 + 후보 응답 · 상자 양쪽 단언.
- [TP5217-03] 높음 s29:227 — BH-db-catalog-022가 주석에만 → 테스트 제목에.
- [TP5217-04] 낮음 — 영역 off 주석 근거 보강(사용 중지 영역 시험 안 함은 근거 맞음 — 공개 API 없음).

### 조정자 판정
- 01 ~ 03 막는 실패 → 수정 1 docs/impl/specs/T-P5-217-fix1.md(opus-5-5 medium). 04 → F-1693.
