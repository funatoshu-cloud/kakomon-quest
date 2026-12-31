import type { QuestionContext } from '../../content/schema';
import { Yomi } from '../Furigana';

/** 共通資料（表・英文）。閉じても DOM に残して表示位置を保つ。 */
export function ContextSheet({
  context,
  open,
  onClose,
}: {
  context: QuestionContext;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <div
      className={`sheet context-sheet ${open ? 'open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-hidden={!open}
      aria-label={context.title}
    >
      <div className="sheet-head">
        <h2>
          <Yomi text={context.title} />
        </h2>
        <button type="button" className="btn ghost" onClick={onClose}>
          閉じる
        </button>
      </div>
      <div className="sheet-body zoomable">
        <ContextBody body={context.body} />
      </div>
    </div>
  );
}

function ContextBody({ body }: { body: string }) {
  const lines = body.split('\n');
  const isTable = lines.length >= 2 && lines.every((l) => l.trim().startsWith('|'));
  if (!isTable)
    return (
      <pre className="context-text">
        <Yomi text={body} />
      </pre>
    );
  const rows = lines
    .filter((l) => !/^\|\s*:?-{2,}/.test(l.trim()))
    .map((l) =>
      l
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim()),
    );
  const [head, ...rest] = rows;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {head?.map((c, i) => (
              <th key={i}>
                <Yomi text={c} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rest.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>
                  <Yomi text={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
