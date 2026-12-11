/**
 * ‘정의 · 설명 한 번에 입력’ 창(목업 model.html defTable 1415 ~ 1455줄 — BH-model-485 ~ 488).
 * 칸에 적거나 엑셀 열을 붙여 넣고 [저장] — 바뀐 칸만. 비운 칸은 바꾸지 않음. Esc · [취소]는 아무것도 안 바꿈.
 */
import { useRef, useState, type ClipboardEvent } from 'react';
import type { ModelCheckItem } from '@neodb/domain';
import { Dialog } from '../../shell/Dialog';
import { useToast } from '../../shell/Toast';
import { NL_MSG, csvRows, defCsv, fillColumn, matchRows, type DefValue } from './defTable';
import type { DescMoved } from './checkWrites';
import type { ModelCheckItems } from './modelCheckPort';

const HELP = '받은 파일(엔터티명 · 속성명 · 정의)의 정의 칸만 채워 다시 올립니다 — 이름으로 짝짓고, 다른 칸은 읽지 않습니다.';

export function DefTableDialog(p: { rows: readonly ModelCheckItem[]; items: ModelCheckItems; fileName: string; onClose(): void; /** 저장 — 동료가 그사이 바꿔 저장하지 않은 칸(없으면 부르는 쪽이 창을 닫는다) · 쓸 수 없으면 null */ onSave(list: DefValue[]): DescMoved[] | null }) {
  const toast = useToast();
  // 창을 연 때의 목록 — 편집하는 동안 남이 고쳐도 칸 자리가 바뀌지 않게
  const [rows] = useState(() => p.rows.map((x) => ({ ...x, e: x.e!, ai: x.ai ?? null })));
  const descOf = (e: string, ai: string | null) => {
    const ent = p.items.entities.find((x) => x.id === e);
    return (ai ? ent?.attrs.find((a) => a.id === ai)?.desc : ent?.desc) ?? '';
  };
  /** 사용자가 본 값 — 창을 연 때, 저장이 막힌 칸은 알린 때의 값 */
  const [first, setFirst] = useState(() => rows.map((x) => descOf(x.e, x.ai)));
  /** 창을 연 때의 속성 이름 — 그사이 지워진 칸을 알릴 때 */
  const [names] = useState(() => new Map(p.items.entities.flatMap((x) => x.attrs.map((a) => [a.id, a.name] as const))));
  const [values, setValues] = useState(first);
  const [extra, setExtra] = useState<DefValue[]>([]);
  const [msg, setMsg] = useState(HELP);
  /** 동료가 바꿔 저장하지 않은 칸 — 칸마다 지금 값 */
  const [blocked, setBlocked] = useState<string[]>([]);
  const file = useRef<HTMLInputElement>(null);

  const take = (list: string[][], from?: string) => {
    const r = matchRows(list, p.items, rows, from);
    setValues((v) => v.map((x, i) => r.values[i] ?? x));
    setExtra((x) => [...x.filter((a) => !r.extra.some((b) => b.e === a.e && b.ai === a.ai)), ...r.extra]);
    setMsg(r.msg);
    if (r.nl) toast(NL_MSG(r.nl), 'info');
  };
  const onPaste = (ev: ClipboardEvent<HTMLInputElement>, i: number) => {
    const text = ev.clipboardData.getData('text');
    if (!/[\n\t]/.test(text)) return;
    ev.preventDefault();
    const list = csvRows(text, '\t', true);
    // 엔터티 · 속성 · 정의 세 열이면 행 순서가 아니라 이름으로
    if (list.some((r) => r.length >= 3)) return take(list.filter((r) => r.some((x) => x.trim())), '붙여 넣은 표에서');
    const r = fillColumn(values, i, list);
    setValues(r.values);
    setMsg(r.msg);
    if (r.nl) toast(NL_MSG(r.nl), 'info');
  };
  const down = () => {
    const csv = defCsv(p.items);
    const url = URL.createObjectURL(new Blob([csv.text], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = p.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setMsg(`${p.fileName} — ${csv.rows}행을 받았습니다(엑셀에서 열립니다). 정의 칸을 채워 [채운 엑셀 올리기]로 올리세요`);
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (/\.xlsx?$/i.test(f.name)) return setMsg('받은 양식(.csv)만 읽습니다 — 엑셀에서 CSV로 저장해 올리세요');
    const text = await f.text().catch(() => null);
    if (text === null) return setMsg('파일을 읽지 못했습니다 — 다시 고르세요');
    take(csvRows(text));
  };
  const save = () => {
    const list = rows.flatMap((x, i) => {
      const v = values[i]!.trim();
      return v && v !== first[i] ? [{ e: x.e, ai: x.ai, v, was: first[i]! }] : [];
    });
    const all = [...list, ...extra];
    if (!all.length) return setMsg('바뀐 칸이 없습니다');
    const moved = p.onSave(all);
    if (!moved?.length) return;
    // 동료가 바꾼 칸만 남긴다 — 저장한 칸은 본 값 = 저장한 값, 남은 칸은 본 값 = 지금 값, 지워진 칸은 뺀다
    const at = (x: { e: string; ai: string | null }) => moved.find((m) => m.e === x.e && m.ai === x.ai);
    const seen = rows.map((x, i) => {
      const m = at(x);
      return m ? (m.now ?? values[i]!.trim()) : list.some((y) => y.e === x.e && y.ai === x.ai) ? values[i]!.trim() : first[i]!;
    });
    setFirst(seen);
    setExtra((xs) => xs.flatMap((x) => (at(x)?.now != null ? [{ ...x, was: at(x)!.now! }] : [])));
    const label = (m: DescMoved) => {
      const r = rows.find((x) => x.e === m.e && x.ai === m.ai);
      const ent = p.items.entities.find((x) => x.id === m.e);
      const en = r?.en ?? ent?.name ?? '', an = m.ai ? (r?.a ?? ent?.attrs.find((a) => a.id === m.ai)?.name ?? names.get(m.ai) ?? '') : '';
      return `${an ? `${en}.${an}` : en} — ${m.now === null ? '지워짐' : `지금 ‘${m.now || '비어 있음'}’`}`;
    };
    // 다시 저장하면 덮이므로 막힌 칸은 모두 지금 값을 보여 준다(줄이지 않음)
    setBlocked(moved.map(label));
    setMsg(`그사이 다른 사람이 바꾼 ${moved.length}칸은 저장하지 않았습니다 — 지금 값을 확인하고 다시 저장하면 입력한 값으로 바뀝니다`);
  };
  return (
    <Dialog
      labelledBy="dt-t"
      width={760}
      onClose={p.onClose}
      head={<h3 id="dt-t">정의 · 설명 한 번에 입력 ({rows.length}건)</h3>}
      foot={
        <>
          <button type="button" className="btn" id="dt-no" onClick={p.onClose}>
            취소 (Esc)
          </button>
          <button type="button" className="btn primary" id="dt-ok" onClick={save}>
            저장
          </button>
        </>
      }
    >
      <div className="caption muted u-mb-8">칸에 바로 적거나, 엑셀에서 정의 열을 복사해 칸에 붙여 넣으면 그 칸부터 아래로 차례로 채워집니다. 비워 둔 칸은 바꾸지 않습니다.</div>
      <div className="dt-wrap">
        <table className="tbl box">
          <thead>
            <tr>
              <th>엔터티</th>
              <th>속성</th>
              <th>지금</th>
              <th>정의 · 설명</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x, i) => (
              <tr key={`${x.e}-${x.ai}`}>
                <td>{x.en}</td>
                <td>{x.a ?? <span className="faint">(엔터티 정의)</span>}</td>
                <td className="caption">{x.msg}</td>
                <td>
                  <input
                    className="input"
                    type="text"
                    data-dt={i}
                    aria-label={`${x.en ?? ''}${x.a ? `.${x.a} 설명` : ' 정의'}`}
                    value={values[i]}
                    onChange={(ev) => setValues((v) => v.map((y, j) => (j === i ? ev.target.value : y)))}
                    onPaste={(ev) => onPaste(ev, i)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex u-mt-12 u-gap-8 u-wrap">
        <button type="button" className="btn sm" id="dt-down" onClick={down}>
          정의 채울 엑셀 받기
        </button>
        <button type="button" className="btn sm" id="dt-up" onClick={() => file.current?.click()}>
          채운 엑셀 올리기
        </button>
        <input
          ref={file}
          type="file"
          id="dt-file"
          accept=".csv,.tsv,.txt"
          hidden
          onChange={(ev) => {
            void upload(ev.target.files?.[0]);
            ev.target.value = '';
          }}
        />
        <span className="caption muted" id="dt-msg" role="status" aria-live="polite">
          {msg}
        </span>
      </div>
      {blocked.length > 0 && (
        <ul className="caption mc-miss" id="dt-moved" aria-label={`저장하지 않은 칸 ${blocked.length}개`}>
          {blocked.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
