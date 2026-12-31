/**
 * エリアとグループ（ステージ）の定義。PLAN.md §3。
 * グループ ID は変更しない（Attempt と問題データが参照する）。
 */

export const CATEGORY_IDS = [
  'kokunai.geo',
  'kaigai.geo',
  'gyoho.registration',
  'gyoho.transaction',
  'gyoho.conduct',
  'yakkan.package',
  'yakkan.compensation',
  'yakkan.other',
  'kokunai.fare',
  'kaigai.fare',
  'kaigai.practice',
  'kaigai.immigration',
  'kaigai.english',
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  'kokunai.geo': '国内地理',
  'kaigai.geo': '海外地理',
  'gyoho.registration': '登録・管理者',
  'gyoho.transaction': '取引・書面',
  'gyoho.conduct': '禁止行為・協会',
  'yakkan.package': '企画旅行',
  'yakkan.compensation': '取消料・補償',
  'yakkan.other': '手配・運送・宿泊',
  'kokunai.fare': '運賃・料金',
  'kaigai.fare': '国際運賃',
  'kaigai.practice': '時差・コード等',
  'kaigai.immigration': '出入国',
  'kaigai.english': '英語',
};

export const AREA_IDS = ['geo', 'gyoho', 'yakkan', 'kokunai', 'kaigai'] as const;
export type AreaId = (typeof AREA_IDS)[number];

export interface Area {
  id: AreaId;
  order: number;
  name: string;
  /** 地図に並べるステージ。最後に中ボス。 */
  stages: readonly CategoryId[];
  /** ステージを作らず、大ボスとラスボスだけで出すグループ。 */
  bossOnly: readonly CategoryId[];
  areaBossName: string;
}

export const AREAS: readonly Area[] = [
  {
    id: 'geo',
    order: 1,
    name: '地理',
    stages: ['kokunai.geo', 'kaigai.geo'],
    bossOnly: [],
    areaBossName: '地理総合',
  },
  {
    id: 'gyoho',
    order: 2,
    name: '業法',
    stages: ['gyoho.registration', 'gyoho.transaction', 'gyoho.conduct'],
    bossOnly: [],
    areaBossName: '業法1科目',
  },
  {
    id: 'yakkan',
    order: 3,
    name: '約款',
    stages: ['yakkan.package', 'yakkan.compensation', 'yakkan.other'],
    bossOnly: [],
    areaBossName: '約款1科目',
  },
  {
    id: 'kokunai',
    order: 4,
    name: '国内実務',
    stages: ['kokunai.fare'],
    bossOnly: [],
    areaBossName: '国内実務1科目',
  },
  {
    id: 'kaigai',
    order: 5,
    name: '海外実務',
    stages: ['kaigai.fare', 'kaigai.practice', 'kaigai.immigration'],
    bossOnly: ['kaigai.english'],
    areaBossName: '海外実務1科目',
  },
];
