import { expiryText, formatCountdown, needsNewCode, REFRESH_BEFORE_S, secondsLeft } from '../countdown';

describe('secondsLeft', () => {
  it('rounds up and never goes below zero', () => {
    expect(secondsLeft(1000, 999_500)).toBe(1);
    expect(secondsLeft(1000, 1_000_000)).toBe(0);
    expect(secondsLeft(1000, 2_000_000)).toBe(0);
  });
});

describe('formatCountdown', () => {
  it('shows minutes and padded seconds', () => {
    expect(formatCountdown(1800)).toBe('30:00');
    expect(formatCountdown(65)).toBe('1:05');
    expect(formatCountdown(9)).toBe('0:09');
    expect(formatCountdown(-3)).toBe('0:00');
  });
});

describe('expiryText', () => {
  it('counts down, then says expired', () => {
    expect(expiryText(1000 + 125, 1_000_000)).toBe('Expires in 2:05');
    expect(expiryText(1000, 1_000_000)).toBe('Expired');
  });
});

describe('needsNewCode', () => {
  it('asks for a code when there is none', () => {
    expect(needsNewCode(null, 0)).toBe(true);
  });
  it('asks two minutes before expiry', () => {
    const expiresAt = 10_000;
    expect(needsNewCode(expiresAt, (expiresAt - REFRESH_BEFORE_S - 1) * 1000)).toBe(false);
    expect(needsNewCode(expiresAt, (expiresAt - REFRESH_BEFORE_S) * 1000)).toBe(true);
    expect(needsNewCode(expiresAt, (expiresAt + 5) * 1000)).toBe(true);
  });
});
