import { resolveSesLoginTarget } from '@/auth/seslogintarget';

import { createSesLoginToken } from '../seslogin';

const assertion = {
  assertion: 'signed.jwt',
  tokenUrl: 'https://seslogin.test/token',
  graphqlUrl: 'https://seslogin.test/graphql',
  expiresAt: 0,
};

function json(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

const token = (expires_in = 3600, access_token = 'tok') =>
  json({ access_token, token_type: 'Bearer', expires_in, scope: 'tally_sign_in' });

let fetchMock: jest.Mock;
let request: jest.Mock;

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(1_000_000_000_000);
  fetchMock = jest.fn(async () => token());
  global.fetch = fetchMock as never;
  request = jest.fn(async () => ({ sesLoginAssertion: assertion }));
});

afterEach(() => jest.useRealTimers());

describe('SESLogin token source', () => {
  it('exchanges once and caches the token', async () => {
    const source = createSesLoginToken(request as never);
    expect(await source.getAccessToken()).toBe('tok');
    expect(await source.getAccessToken()).toBe('tok');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toContain('sesLoginAssertion');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(source.graphqlUrl()).toBe('https://seslogin.test/graphql');
  });

  it('leaves the target, and its type, out for Prod', async () => {
    await createSesLoginToken(request as never).getAccessToken();
    expect(request.mock.calls[0][1]).toBeUndefined();
    // An API without the enum rejects a document that names it, even unused.
    expect(request.mock.calls[0][0]).not.toContain('SesLoginTarget');
    expect(request.mock.calls[0][0]).not.toContain('target');
  });

  it('sends the chosen target', async () => {
    await createSesLoginToken(request as never, 'PREPROD').getAccessToken();
    expect(request.mock.calls[0][0]).toContain('$target: SesLoginTarget!');
    expect(request.mock.calls[0][1]).toEqual({ target: 'PREPROD' });
  });

  it('exchanges again within a minute of expiry', async () => {
    const source = createSesLoginToken(request as never);
    fetchMock.mockResolvedValueOnce(token(300, 'old')).mockResolvedValueOnce(token(300, 'new'));
    expect(await source.getAccessToken()).toBe('old');
    jest.setSystemTime(1_000_000_000_000 + 230_000);
    expect(await source.getAccessToken()).toBe('old');
    jest.setSystemTime(1_000_000_000_000 + 241_000);
    expect(await source.getAccessToken()).toBe('new');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shares one exchange between concurrent callers', async () => {
    const source = createSesLoginToken(request as never);
    const tokens = await Promise.all([source.getAccessToken(), source.getAccessToken(), source.getAccessToken()]);
    expect(tokens).toEqual(['tok', 'tok', 'tok']);
    expect(request).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('exchanges again when forced', async () => {
    const source = createSesLoginToken(request as never);
    fetchMock.mockResolvedValueOnce(token(3600, 'a')).mockResolvedValueOnce(token(3600, 'b'));
    expect(await source.getAccessToken()).toBe('a');
    expect(await source.getAccessToken(true)).toBe('b');
    expect(await source.getAccessToken()).toBe('b');
  });

  it('posts the jwt-bearer grant as a URL-encoded form', async () => {
    await createSesLoginToken(request as never).getAccessToken();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://seslogin.test/token');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(init.body).toBe(
      'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=signed.jwt&client_id=tally&scope=tally_sign_in&resource=https%3A%2F%2Fseslogin.test%2Fgraphql',
    );
  });

  it('shows invalid_grant’s description', async () => {
    fetchMock.mockResolvedValue(json({ error: 'invalid_grant', error_description: 'No member for this email' }, 400));
    const source = createSesLoginToken(request as never);
    await expect(source.getAccessToken()).rejects.toThrow('No member for this email');
    expect(() => source.graphqlUrl()).toThrow();
  });

  it('falls back to a message when invalid_grant has no description', async () => {
    fetchMock.mockResolvedValue(json({ error: 'invalid_grant' }, 400));
    await expect(createSesLoginToken(request as never).getAccessToken()).rejects.toThrow(/member record/);
  });

  it('shows the message of a failed assertion mutation without calling SESLogin', async () => {
    request.mockRejectedValue(new Error('Sign in to Tally with your SES email to sign in and out'));
    await expect(createSesLoginToken(request as never).getAccessToken()).rejects.toThrow(
      'Sign in to Tally with your SES email to sign in and out',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('can try again after a failure', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'server_error' }, 500));
    const source = createSesLoginToken(request as never);
    await expect(source.getAccessToken()).rejects.toThrow();
    expect(await source.getAccessToken()).toBe('tok');
  });
});

describe('resolveSesLoginTarget', () => {
  it('defaults to Prod', () => {
    expect(resolveSesLoginTarget(null, true)).toBe('PROD');
    expect(resolveSesLoginTarget('nonsense', false)).toBe('PROD');
  });

  it('keeps a stored site', () => {
    expect(resolveSesLoginTarget('QA', false)).toBe('QA');
  });

  it('allows Local only on a simulator', () => {
    expect(resolveSesLoginTarget('LOCAL', true)).toBe('LOCAL');
    expect(resolveSesLoginTarget('LOCAL', false)).toBe('PROD');
  });
});
