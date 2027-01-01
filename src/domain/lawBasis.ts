/**
 * 法令基準日（YYYY-MM-DD）を「令和4年8月1日時点」の形にする。
 * 過去問の運賃・出入国・業法・約款は、この日の法令と規則で出題されている（PLAN §15 決定15）。
 */
export function lawBasisText(date: string | undefined): string | undefined {
  const m = date?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const reiwa = y - 2018;
  if (reiwa < 1) return undefined;
  return `令和${reiwa === 1 ? '元' : reiwa}年${mo}月${d}日時点`;
}
