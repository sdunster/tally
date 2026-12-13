import { loadEnvironment } from '../environment';
import { getItem, setItem } from '../storage';

jest.mock('../simulator', () => ({ isSimulator: true }));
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

  it('restores Local on a simulator', async () => {
    stored({ 'tally.environment': 'local' });
    const result = await loadEnvironment();
    expect(result.environment.issuer).toBe('http://localhost:8000');
    expect(result.retired).toBe(false);
  });

  it('has no Local on a real device, and falls back to prod', async () => {
    stored({ 'tally.environment': 'local' });
    jest.resetModules();
    jest.doMock('../simulator', () => ({ isSimulator: false }));
    jest.doMock('../storage', () => ({ getItem, setItem }));
    const device = jest.requireActual<typeof import('../environment')>('../environment');
    expect(device.ENVIRONMENTS.map((e) => e.id)).toEqual(['prod', 'preprod']);
    const result = await device.loadEnvironment();
    expect(result.environment.id).toBe('prod');
    expect(result.retired).toBe(true);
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
