import { describe, expect, it } from 'vitest';
import { AREAS } from '../../src/config/areas';
import { areaTargetId } from '../../src/domain/areaBoss';
import { bossArtOf, gateOf } from '../../src/features/bossArt';

describe('ボスの絵と搭乗口（決定21）', () => {
  it('大ボスは管制塔、ラスボスはジャンボ機', () => {
    expect(bossArtOf('areaBoss', areaTargetId('geo'))).toBe('tower');
    expect(bossArtOf('finalBoss', 'final')).toBe('jet');
    expect(bossArtOf('midBoss', 'kokunai.geo')).toBe('fuji');
  });

  it('搭乗口の番号はボスごとに違う', () => {
    const gates = AREAS.flatMap((a) => [
      ...a.stages.map((g) => gateOf('midBoss', g)),
      gateOf('areaBoss', areaTargetId(a.id)),
    ]);
    expect(new Set(gates).size).toBe(gates.length);
    expect(gateOf('areaBoss', areaTargetId('geo'))).toBe(10);
    expect(gateOf('midBoss', 'kaigai.immigration')).toBe(53);
  });
});
