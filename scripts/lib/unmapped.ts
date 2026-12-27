import { codeHex, isUnmapped, openPdf, pageItems } from './pdf';

export interface Unmapped {
  page: number;
  font: string;
  codes: string[];
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 未解決の字（制御文字・私用領域・空白扱いから戻した字）を含む項目を返す。 */
export async function findUnmapped(data: Uint8Array): Promise<Unmapped[]> {
  const { doc, close } = await openPdf(data);
  const out: Unmapped[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    for (const it of await pageItems(doc, p)) {
      if (![...it.str].some(isUnmapped)) continue;
      out.push({
        page: p,
        font: it.font,
        codes: [...it.str].filter(isUnmapped).map(codeHex),
        x: it.x,
        y: it.y,
        w: it.w,
        h: it.h,
      });
    }
  }
  await close();
  return out;
}
