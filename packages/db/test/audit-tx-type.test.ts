import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// 리뷰 TP103b-02 — insertAudit 서명이 트랜잭션 핸들만 받는지 TypeScript 컴파일러로 확인한다. 추적 ID 없음.
// tsc -b는 test/를 컴파일하지 않으므로, 이 시험이 packages/db/tsconfig.json 설정으로 검사 전용 파일을 직접 검사한다.
// 검사 전용 파일의 `@ts-expect-error`가 쓰이지 않으면(= 루트 DB를 받으면) TS2578 오류가 나 이 시험이 실패한다.

const fixture = fileURLToPath(new URL('./types/insert-audit-tx.typecheck.ts', import.meta.url));
const dbTsconfig = fileURLToPath(new URL('../tsconfig.json', import.meta.url));
const DIRECTIVE = '// @ts-expect-error';

function diagnose(overrideText?: string): Array<{ code: number; line: number; text: string }> {
  const parsed = ts.getParsedCommandLineOfConfigFile(dbTsconfig, {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n')); },
  });
  if (!parsed) throw new Error('packages/db/tsconfig.json을 읽지 못했습니다');
  const options: ts.CompilerOptions = {
    ...parsed.options,
    noEmit: true, composite: false, declaration: false, declarationMap: false, sourceMap: false, incremental: false,
    rootDir: dirname(dbTsconfig), tsBuildInfoFile: undefined,
  };
  const host = ts.createCompilerHost(options);
  if (overrideText !== undefined) {
    const read = host.getSourceFile.bind(host);
    host.getSourceFile = (name, lang, onError, create) =>
      ts.sys.resolvePath(name) === ts.sys.resolvePath(fixture) ? ts.createSourceFile(name, overrideText, lang) : read(name, lang, onError, create);
  }
  const program = ts.createProgram({ rootNames: [fixture], options, host });
  return ts.getPreEmitDiagnostics(program).map((d) => ({
    code: d.code,
    line: d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line + 1 : 0,
    text: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
  }));
}

describe('insertAudit 서명 — 트랜잭션 핸들만', () => {
  it('트랜잭션 · 저장점 핸들은 받고, 루트 DB는 타입 오류(검사 전용 파일의 @ts-expect-error가 쓰인다)', () => {
    expect(diagnose()).toEqual([]);
  }, 120_000);

  it('지시어를 빼면 루트 DB 넘기기가 TS2345 오류가 된다(검사기가 실제로 그 줄을 본다)', () => {
    const text = readFileSync(fixture, 'utf8');
    const line = text.split(/\r?\n/).findIndex((l) => l.trim().startsWith(DIRECTIVE)) + 1;
    expect(line).toBeGreaterThan(0);
    const diags = diagnose(text.replace(DIRECTIVE, '//'));
    expect(diags.map((d) => [d.code, d.line])).toEqual([[2345, line + 1]]);
    expect(diags[0]!.text).toMatch(/rollback/);
  }, 120_000);
});
