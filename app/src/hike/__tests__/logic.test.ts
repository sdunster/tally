import {
  elapsed,
  formatDistance,
  formatDuration,
  formatGap,
  parseConfig,
  parseRun,
  parseTargetTime,
  PRESET,
  progress,
  readSetup,
  targetTimeText,
} from '../logic';

const FOUR_K = { distance: 4000, time: 55 * 60 }; // 5:30 a 400 m lap

describe('hike progress', () => {
  it('works out the lap pace a target needs', () => {
    expect(progress(FOUR_K, 400, [], 0)).toMatchObject({ lapsNeeded: 10, lapsDone: 0, targetPerLap: 330 });
    expect(progress({ distance: 6000, time: 75 * 60 }, 400, [], 0).targetPerLap).toBe(300);
  });

  it('is ahead after a quick lap, by the seconds saved', () => {
    const p = progress(FOUR_K, 400, [300], 310);
    expect(p.diff).toBe(30);
    expect(p.nextLapIn).toBe(350);
    expect(p.covered).toBe(400);
    expect(p.projected).toBe(3000);
  });

  it('falls behind while a lap drags on past its due time', () => {
    // Lap 1 at 5:00 (30 s ahead); lap 2 was due at 11:00 and it's now 11:40.
    const p = progress(FOUR_K, 400, [300], 700);
    expect(p.nextLapIn).toBe(-40);
    expect(p.diff).toBe(-40);
  });

  it('is behind after a slow lap, and says what each lap now needs', () => {
    const p = progress(FOUR_K, 400, [360], 360);
    expect(p.diff).toBe(-30);
    // 2940 s left for 9 laps.
    expect(p.neededPerLap).toBeCloseTo(326.67, 1);
  });

  it('puts the pace ghost where the target would have you', () => {
    expect(progress(FOUR_K, 400, [], 165).pacePosition).toBe(200);
    expect(progress(FOUR_K, 400, [], 99999).pacePosition).toBe(4000);
  });

  it('reports the time to spare once a target is reached', () => {
    const laps = Array.from({ length: 10 }, (_, i) => (i + 1) * 320);
    const p = progress(FOUR_K, 400, laps, 3300);
    expect(p).toMatchObject({ reachedAt: 3200, diff: 100, lapsDone: 10 });
  });

  it('counts a part lap at the end as a whole lap', () => {
    const p = progress({ distance: 1000, time: 600 }, 400, [200, 400], 450);
    expect(p.lapsNeeded).toBe(3);
    // The last lap is due at the target time, not at 1200 m's pace.
    expect(p.nextLapIn).toBe(150);
  });

  it('has no pace for a distance-only target', () => {
    const p = progress({ distance: 2000, time: null }, 400, [300, 600], 650);
    expect(p).toMatchObject({ diff: null, targetPerLap: null, covered: 800, projected: 1500 });
    expect(progress({ distance: 2000, time: null }, 400, [1, 2, 3, 4, 5], 6).reachedAt).toBe(5);
  });

  it('times laps from the start, and stops the clock at the finish', () => {
    expect(elapsed({ start: 1000, laps: [301000], end: null }, 401000)).toEqual({ seconds: 400, laps: [300] });
    expect(elapsed({ start: 1000, laps: [], end: 61000 }, 999999).seconds).toBe(60);
    expect(elapsed({ start: null, laps: [], end: null }, 5).seconds).toBe(0);
  });
});

describe('hike text', () => {
  it('formats times, gaps and distances', () => {
    expect(formatDuration(42)).toBe('0:42');
    expect(formatDuration(330)).toBe('5:30');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatGap(-42)).toBe('42 s');
    expect(formatGap(65)).toBe('1:05');
    expect(formatDistance(400)).toBe('400 m');
    expect(formatDistance(4000)).toBe('4 km');
    expect(formatDistance(4400)).toBe('4.4 km');
  });

  it('reads target times as minutes or h:mm', () => {
    expect(parseTargetTime('55')).toBe(3300);
    expect(parseTargetTime('7.5')).toBe(450);
    expect(parseTargetTime('1:15')).toBe(4500);
    expect(parseTargetTime('  ')).toBeNull();
    expect(parseTargetTime('abc')).toBeUndefined();
    expect(parseTargetTime('1:75')).toBeUndefined();
    expect(parseTargetTime('0')).toBeUndefined();
    expect(targetTimeText(3300)).toBe('55');
    expect(targetTimeText(4500)).toBe('1:15');
    expect(targetTimeText(null)).toBe('');
  });

  it('checks the setup form', () => {
    expect(
      readSetup('400', [
        { distance: '4000', time: '55' },
        { distance: '2000', time: '' },
      ]),
    ).toEqual({
      config: {
        lap: 400,
        targets: [
          { distance: 2000, time: null },
          { distance: 4000, time: 3300 },
        ],
      },
    });
    expect(readSetup('', [{ distance: '4000', time: '' }])).toHaveProperty('error');
    expect(readSetup('400', [{ distance: '', time: '' }])).toEqual({ error: 'Add at least one target.' });
    expect(readSetup('400', [{ distance: '', time: '55' }])).toHaveProperty('error');
    expect(readSetup('400', [{ distance: '4000', time: 'soon' }])).toHaveProperty('error');
  });

  it('falls back when stored data is missing or broken', () => {
    expect(parseConfig(null)).toBe(PRESET);
    expect(parseConfig('{"lap":0,"targets":[]}')).toBe(PRESET);
    expect(parseConfig(JSON.stringify({ lap: 250, targets: [{ distance: 1000, time: null }] }))).toEqual({
      lap: 250,
      targets: [{ distance: 1000, time: null }],
    });
    expect(parseRun('nope').start).toBeNull();
    expect(parseRun('{"start":5,"laps":[6,7],"end":null}')).toEqual({ start: 5, laps: [6, 7], end: null });
  });
});
