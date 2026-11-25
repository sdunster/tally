import { loadEnvironment } from '../environment';
import { getItem, setItem } from '../storage';

jest.mock('../storage', () => ({ getItem: jest.fn(), setItem: jest.fn(async () => {}) }));

const stored = (values: Record<string, string>) =>
  (getItem as jest.Mock).mockImplementation(async (key: string) => values[key] ?? null);

beforeEach(() => jest.clearAllMocks());

describe('loadEnvironment', () => {
  it('restores a known environment', async () => {
    stored({ 'tally.environment': 'prod', 'tally.environment.dev': '1' });
    const result = await loadEnvironment();
    expect(result.environment.id).toBe('prod');
    expect(result.isDev).toBe(true);
    expect(result.retired).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('is prod, not retired, with nothing stored', async () => {
    stored({});
    const result = await loadEnvironment();
    expect(result.environment.id).toBe('prod');
    expect(result.retired).toBe(false);
  });

  it('falls back to prod from a removed SESLogin environment, once', async () => {
    stored({ 'tally.environment': 'qa', 'tally.environment.picker': '1' });
    const result = await loadEnvironment();
    expect(result.environment.id).toBe('prod');
    expect(result.retired).toBe(true);
    expect(result.pickerEnabled).toBe(true);
    expect(setItem).toHaveBeenCalledWith('tally.environment', 'prod');
  });
});
