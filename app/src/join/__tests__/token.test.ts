import { parseJoinToken, tokenFromParams } from '../token';

const TOKEN = 'abcDEF123_-xyz789abcDEF123_-xyz789abc';

describe('parseJoinToken', () => {
  it('reads the fragment of the web link', () => {
    expect(parseJoinToken(`https://tally.sdunster.com/join#${TOKEN}`)).toBe(TOKEN);
    expect(parseJoinToken(`https://tally.sdunster.com/join/#${TOKEN}`)).toBe(TOKEN);
    expect(parseJoinToken(`  HTTPS://Tally.Sdunster.com/join#${TOKEN}\n`)).toBe(TOKEN);
  });
  it('reads the app link', () => {
    expect(parseJoinToken(`tally://join?token=${TOKEN}`)).toBe(TOKEN);
    expect(parseJoinToken(`tally:///join?token=${TOKEN}`)).toBe(TOKEN);
    expect(parseJoinToken(`tally://join/?a=1&token=${TOKEN}`)).toBe(TOKEN);
  });
  it('refuses other links, hosts and paths', () => {
    expect(parseJoinToken(`https://evil.example/join#${TOKEN}`)).toBeNull();
    expect(parseJoinToken(`https://tally.sdunster.com.evil.example/join#${TOKEN}`)).toBeNull();
    expect(parseJoinToken(`https://tally.sdunster.com/invite#${TOKEN}`)).toBeNull();
    expect(parseJoinToken(`http://tally.sdunster.com/join#${TOKEN}`)).toBeNull();
    expect(parseJoinToken(`tally://oauth/callback?token=${TOKEN}`)).toBeNull();
    expect(parseJoinToken(`WIFI:S:x;T:WPA;P:${TOKEN};;`)).toBeNull();
  });
  it('refuses a missing or malformed token', () => {
    expect(parseJoinToken('https://tally.sdunster.com/join')).toBeNull();
    expect(parseJoinToken('https://tally.sdunster.com/join#short')).toBeNull();
    expect(parseJoinToken('tally://join?token=')).toBeNull();
    expect(parseJoinToken('tally://join?token=%E0%A4%A')).toBeNull();
    expect(parseJoinToken(null)).toBeNull();
    expect(parseJoinToken('')).toBeNull();
  });
});

describe('tokenFromParams', () => {
  it('prefers the token param', () => {
    expect(tokenFromParams(TOKEN, 'https://tally.sdunster.com/join#otherTOKEN123')).toBe(TOKEN);
    expect(tokenFromParams([TOKEN], null)).toBe(TOKEN);
  });
  it('falls back to the hash of the link', () => {
    expect(tokenFromParams(undefined, `https://tally.sdunster.com/join#${TOKEN}`)).toBe(TOKEN);
  });
  it('ignores a link that is not a join link', () => {
    expect(tokenFromParams(undefined, 'tally://oauth/callback?code=x')).toBeNull();
    expect(tokenFromParams(undefined, null)).toBeNull();
  });
});
