// ESLint 9 flat config — 타입 정보 없는 권장 규칙(빠르게). T-P1-01
// 대상: packages/*/{src,test} · apps/*/{src,test} · scripts/** · 루트 *.config.{ts,mjs} (apps/web이 생기면 자동 포함)
// 훑는 경로는 package.json `lint` 스크립트가 packages · apps · scripts · 루트 설정 파일로 고정한다(F-090) —
// git에 없는 로컬 폴더(목업 사본 등)는 보지 않는다. `eslint .`로 직접 돌리면 그 폴더까지 훑으니 `npm run lint`를 쓴다.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      '.trace/**',
      '.test-history/**',
      'docs/**', // 목업(docs/ux/mockups)은 사양이라 lint 대상 아님
      'spikes/**',
      'e2e/**',
      'infra/**',
    ],
  },
  {
    files: [
      'packages/*/src/**/*.{ts,tsx,mts,js,mjs}',
      'packages/*/test/**/*.{ts,tsx,mts,js,mjs}',
      'apps/*/src/**/*.{ts,tsx,mts,js,mjs}',
      'apps/*/test/**/*.{ts,tsx,mts,js,mjs}',
      'scripts/**/*.mjs',
      'scripts/**/*.ts',
      '*.config.{ts,mjs}',
    ],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      // `_`로 시작하는 이름 · 나머지(...rest)로 빼내려고 구조 분해한 이름은 일부러 쓰지 않는 것
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  {
    // 브라우저 쪽 코드(apps/web)가 생기면 브라우저 전역도 허용
    files: ['apps/web/**/*.{ts,tsx,js,mjs}'],
    languageOptions: { globals: { ...globals.browser } },
  },
);
