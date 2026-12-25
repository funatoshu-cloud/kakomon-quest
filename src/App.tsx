import sampleJson from '../content/sample/questions.json';
import { questionBankSchema } from './content/schema';

// 自作サンプルだけを同梱する。過去問は実行時に端末へ読み込む（Phase 2）。
const sample = questionBankSchema.safeParse(sampleJson);

export function App() {
  return (
    <main className="app">
      <h1>過去問クエスト</h1>
      <p>総合旅行業務取扱管理者 2027</p>
      <p>
        {sample.success ? `サンプル ${sample.data.questions.length} 問` : 'サンプルの読み込みに失敗しました'}
      </p>
    </main>
  );
}
