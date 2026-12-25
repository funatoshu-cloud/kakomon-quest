import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

describe('src/domain の lint 規則', () => {
  it('Date.now() / Math.random() / new Date() を禁止する', async () => {
    const eslint = new ESLint();
    const code = 'export const f = () => [Date.now(), Math.random(), new Date()];\n';
    const [result] = await eslint.lintText(code, { filePath: 'src/domain/example.ts' });
    const messages = result!.messages.map((m) => m.message);
    expect(messages.filter((m) => m.includes('引数で渡して'))).toHaveLength(3);
  });

  it('時刻を引数で受け取る書き方は許す', async () => {
    const eslint = new ESLint();
    const code = 'export const f = (now: Date) => new Date(now.getTime() + 1);\n';
    const [result] = await eslint.lintText(code, { filePath: 'src/domain/example.ts' });
    expect(result!.messages).toEqual([]);
  });
});
