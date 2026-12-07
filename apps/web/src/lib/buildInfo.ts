/**
 * 판 정보 · 기관명(T-P1-26, D-027 결정 2) — 새 API · 계약 없이 빌드 때 값을 한 곳에서 읽는다.
 * - 값은 vite.config.ts의 define(__NEODB_BUILD__)이 넣는다: 제품 = NeoDB, 버전 = 루트 package.json version,
 *   빌드 = NEODB_BUILD_ID → 빌드 때 git 짧은 해시 → 'dev', 환경 = VITE_NEODB_ENV → '개발'(목업 dbcat.js 11줄 환경 표기),
 *   기관명 = VITE_NEODB_ORG_NAME → ‘한국데이터진흥원’(목업 app.js 3527줄).
 * - define이 없는 곳(단위 시험 — 루트 vitest 설정)에서는 아래 기본값을 쓴다.
 * - 판 정보 꼬리 글: 목업 login.html 109줄 · error.html 49줄 ‘{제품} {버전} · build {빌드} · {환경}’.
 */
export interface BuildInfo {
  product: string;
  version: string;
  build: string;
  env: string;
  org: string;
}

declare const __NEODB_BUILD__: Partial<BuildInfo> | undefined;

export const BUILD_DEFAULTS: BuildInfo = { product: 'NeoDB', version: '0.0.0', build: 'dev', env: '개발', org: '한국데이터진흥원' };

/** 빈 값 · 공백 값은 기본값으로(환경 변수를 비워 둔 경우) */
export function resolveBuildInfo(raw: Partial<BuildInfo> | undefined): BuildInfo {
  const pick = (k: keyof BuildInfo) => {
    const v = raw?.[k];
    return typeof v === 'string' && v.trim() ? v.trim() : BUILD_DEFAULTS[k];
  };
  return { product: pick('product'), version: pick('version'), build: pick('build'), env: pick('env'), org: pick('org') };
}

export const BUILD_INFO: BuildInfo = resolveBuildInfo(typeof __NEODB_BUILD__ === 'undefined' ? undefined : __NEODB_BUILD__);

/** 판 정보 꼬리 — ‘{제품} {버전} · build {빌드} · {환경}’ */
export const versionLine = (b: BuildInfo = BUILD_INFO): string => `${b.product} ${b.version} · build ${b.build} · ${b.env}`;

/** 상단 바 · 로그인 화면의 기관명 */
export const ORG_NAME: string = BUILD_INFO.org;
