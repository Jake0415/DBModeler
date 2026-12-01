**리뷰 통과.** §14와 T-P0-04 기준에 맞게 주요 의존성이 잠겼고, PostgreSQL 이미지는 태그와 SHA-256으로 고정됐습니다. 개발 DB 재생성 승인과 로컬 PostgreSQL 16 백업을 확인했습니다. 검토 범위에서 ESM 전환에 따른 실행 경로 파손이나 권한 검사 약화는 발견하지 못했습니다. [승인 기록](../../../docs/impl/progress.md:13) · [PostgreSQL 공식 이미지의 데이터 경로](https://hub.docker.com/_/postgres/#pgdata)

| ID | 심각도 | 파일:줄 | 내용 | 고칠 방법 |
|---|---|---|---|---|
| TP004-01 | 중간 | [docs/arch/02-dev-setup.md:14](../../../docs/arch/02-dev-setup.md:14) | 기존 PostgreSQL 16 사용자의 전환 절차가 빠졌습니다. `infra/data/pg`에 16 데이터가 남은 상태에서 안내대로 `db:up`을 실행하면 18 이미지가 이전 데이터 디렉터리를 감지해 초기화를 중단합니다. [공식 이미지 초기화 코드](https://github.com/docker-library/postgres/blob/master/docker-entrypoint.sh#L213-L241) | 16 컨테이너를 중지하고 기존 데이터 폴더를 백업 경로로 옮긴 뒤, 18을 기동하고 필요한 개발·worktree DB를 복원하거나 재생성하는 절차를 추가합니다. |
| TP004-02 | 낮음 | [docs/arch/02-dev-setup.md:12](../../../docs/arch/02-dev-setup.md:12) | 최초 설치 예제의 `npm install`이 같은 문서의 준비물 안내와 §14.1의 `npm ci` 규칙에 어긋납니다. | 예제를 `npm ci`로 바꿉니다. |

읽기 전용으로 Node 26.13.1에서 Vitest 51건, 컴파일된 API의 주입 메타데이터, Drizzle 설정과 마이그레이션 경로를 확인했습니다. Docker 접근 제한으로 레지스트리 원본 다이제스트 대조와 DB·API 통합 검증은 재실행하지 못했습니다. 파일은 수정하지 않았습니다.

**치명 0 · 높음 0**
