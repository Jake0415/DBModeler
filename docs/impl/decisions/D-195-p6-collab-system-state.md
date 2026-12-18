# D-195 공동 편집이 시스템 사용 중지 · 삭제도 따름 — F-1899

- 날짜: 2026-12-18 · 조정자 결정(위임 모드) · 사후 검토 대기
- 배경: T-P6-407(D-194)로 collab은 영역 행의 off · 삭제를 조회 전용으로 따른다. 그러나 시스템 행(catalog.systems off · deleted_at)은 보지 않는다(F-1899).
  - API는 시스템 사용 중지를 '사용 중인 영역 없음'일 때만, 시스템 삭제를 '영역 없음'(외래 키)일 때만 허용한다(system-life.service.ts:154 · 33). 그래서 보통은 영역 상태만으로 막힌다.
  - 남은 틈: 사용 중지된 시스템 아래 영역을 되살리기 · 다시 사용으로 켤 때 API가 시스템 상태를 확인하는지 코드에서 바로 보이지 않는다(area-life.service.ts — 확인 필요). 켜진다면 그 영역 문서는 시스템이 꺼진 채 편집 가능.

## 결정
1. **collab은 시스템이 사용 중지 · 삭제면 그 영역 문서를 조회 전용으로 연다**: store.ts readTarget · readVersion이 `catalog.systems`를 이어 `s.off or s.deleted_at is not null`을 싣고 blockReason은 영역과 같이 'read-only'. saveBatch의 영역 행 FOR SHARE 확인에 시스템 행 FOR SHARE도 더한다(잠금 순서 시스템 → 영역 → 버전 = API 공통 순서).
2. 시스템 상태 바뀜 알림(system-life → collab)은 **하지 않는다** — 시스템 off는 영역이 모두 꺼진 뒤에만 되므로 열린 문서는 이미 영역 알림 · 안전망으로 막힌다. 저장 트랜잭션 확인이 최종 안전망.
3. 사용 중지된 시스템 아래 영역 되살리기 · 다시 사용이 API에서 허용되는지 시험으로 확인해 보고만 한다(허용이면 화면 · 목업 판단이 필요 — 후속 followups, 이번 작업에서 API 동작은 바꾸지 않는다).
- 되돌리기: store 조인 · blockReason 조건 · 잠금 한 줄 제거.
