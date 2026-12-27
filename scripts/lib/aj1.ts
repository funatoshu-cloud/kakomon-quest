/**
 * Adobe-Japan1 の CID → ユニコード対応表（pdfjs-dist 同梱の Adobe-Japan1-UCS2.bcmap）を読む。
 * 文字コードの対応表を持たない埋め込みフォント（グリフ名が cNNNN のもの）の文字を、推測せずに確定するために使う。
 * 形式は pdfjs の BinaryCMapReader と同じ。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MAX = 16;

class Reader {
  pos = 0;
  constructor(private d: Uint8Array) {}
  byte(): number {
    return this.pos < this.d.length ? (this.d[this.pos++] as number) : -1;
  }
  num(): number {
    let n = 0;
    let last: boolean;
    do {
      const b = this.byte();
      if (b < 0) throw new Error('bcmap: EOF');
      last = !(b & 0x80);
      n = (n << 7) | (b & 0x7f);
    } while (!last);
    return n;
  }
  signed(): number {
    const n = this.num();
    return n & 1 ? ~(n >>> 1) : n >>> 1;
  }
  hex(out: Uint8Array, size: number): void {
    for (let i = 0; i <= size; i++) out[i] = this.byte();
  }
  hexNum(out: Uint8Array, size: number): void {
    const stack: number[] = [];
    let last: boolean;
    do {
      const b = this.byte();
      if (b < 0) throw new Error('bcmap: EOF');
      last = !(b & 0x80);
      stack.push(b & 0x7f);
    } while (!last);
    let i = size;
    let buf = 0;
    let bits = 0;
    while (i >= 0) {
      while (bits < 8 && stack.length > 0) {
        buf |= (stack.pop() as number) << bits;
        bits += 7;
      }
      out[i] = buf & 255;
      i--;
      buf >>= 8;
      bits -= 8;
    }
  }
  hexSigned(out: Uint8Array, size: number): void {
    this.hexNum(out, size);
    const sign = (out[size] as number) & 1 ? 255 : 0;
    let c = 0;
    for (let i = 0; i <= size; i++) {
      c = ((c & 1) << 8) | (out[i] as number);
      out[i] = (c >> 1) ^ sign;
    }
  }
  str(): string {
    const len = this.num();
    const a: number[] = [];
    for (let i = 0; i < len; i++) a.push(this.num());
    return String.fromCharCode(...a);
  }
}

const toInt = (a: Uint8Array, size: number) => {
  let n = 0;
  for (let i = 0; i <= size; i++) n = (n << 8) | (a[i] as number);
  return n >>> 0;
};
const toStr = (a: Uint8Array, size: number) => String.fromCharCode(...a.subarray(0, size + 1));
const add = (a: Uint8Array, b: Uint8Array, size: number) => {
  let c = 0;
  for (let i = size; i >= 0; i--) {
    c += (a[i] as number) + (b[i] as number);
    a[i] = c & 255;
    c >>= 8;
  }
};
const inc = (a: Uint8Array, size: number) => {
  let c = 1;
  for (let i = size; i >= 0 && c > 0; i--) {
    c += a[i] as number;
    a[i] = c & 255;
    c >>= 8;
  }
};

/** UTF-16 のコード単位列（2バイトずつ）を文字列にする。 */
const utf16 = (bytes: string) => {
  const units: number[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2)
    units.push((bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1));
  return String.fromCharCode(...units);
};

export function readUcs2Bcmap(data: Uint8Array): Map<number, string> {
  const map = new Map<number, string>();
  const r = new Reader(data);
  r.byte(); // header
  const start = new Uint8Array(MAX);
  const end = new Uint8Array(MAX);
  const ch = new Uint8Array(MAX);
  const code = new Uint8Array(MAX);
  const tmp = new Uint8Array(MAX);
  const U = 1;
  let b: number;
  while ((b = r.byte()) >= 0) {
    const type = b >> 5;
    if (type === 7) {
      if ((b & 0x1f) <= 1) r.str();
      continue;
    }
    const seq = !!(b & 0x10);
    const size = b & 15;
    const n = r.num();
    switch (type) {
      case 0:
      case 1:
        r.hex(start, size);
        r.hexNum(end, size);
        add(end, start, size);
        if (type === 1) r.num();
        for (let i = 1; i < n; i++) {
          inc(end, size);
          r.hexNum(start, size);
          add(start, end, size);
          r.hexNum(end, size);
          add(end, start, size);
          if (type === 1) r.num();
        }
        break;
      case 4:
        r.hex(ch, U);
        r.hex(code, size);
        map.set(toInt(ch, U), utf16(toStr(code, size)));
        for (let i = 1; i < n; i++) {
          inc(ch, U);
          if (!seq) {
            r.hexNum(tmp, U);
            add(ch, tmp, U);
          }
          inc(code, size);
          r.hexSigned(tmp, size);
          add(code, tmp, size);
          map.set(toInt(ch, U), utf16(toStr(code, size)));
        }
        break;
      case 5: {
        const range = () => {
          const lo = toInt(start, U);
          const hi = toInt(end, U);
          const base = code.slice(0, size + 1);
          for (let cid = lo; cid <= hi; cid++) {
            map.set(cid, utf16(toStr(base, size)));
            inc(base, size);
          }
        };
        r.hex(start, U);
        r.hexNum(end, U);
        add(end, start, U);
        r.hex(code, size);
        range();
        for (let i = 1; i < n; i++) {
          inc(end, U);
          if (!seq) {
            r.hexNum(start, U);
            add(start, end, U);
          } else start.set(end);
          r.hexNum(end, U);
          add(end, start, U);
          r.hex(code, size);
          range();
        }
        break;
      }
      default:
        throw new Error(`bcmap: 未対応の type ${type}`);
    }
  }
  return map;
}

let cache: Map<number, string> | undefined;
export function aj1ToUnicode(): Map<number, string> {
  cache ??= readUcs2Bcmap(
    new Uint8Array(
      readFileSync(
        fileURLToPath(
          new URL('../../node_modules/pdfjs-dist/cmaps/Adobe-Japan1-UCS2.bcmap', import.meta.url),
        ),
      ),
    ),
  );
  return cache;
}
