// Join links. A unit's join QR code holds `https://tally.sdunster.com/join#<token>`: the
// token is in the fragment so it stays out of server logs. The app also accepts
// `tally://join?token=<token>`, which the web page's "Open in Tally" button uses.
//
// Expo Router's search params never include the fragment, so the join screen reads the
// `token` param first and otherwise takes the token from the link itself (expo-linking's
// `useLinkingURL`).

const WEB_HOST = 'tally.sdunster.com';

// What the API's tokens look like (URL-safe), with room to spare.
const TOKEN = /^[A-Za-z0-9._~-]{8,512}$/;

function validToken(value: string | null | undefined): string | null {
  return value && TOKEN.test(value) ? value : null;
}

function queryToken(query: string | undefined): string | null {
  for (const pair of (query ?? '').split('&')) {
    const [key, value = ''] = pair.split('=');
    if (key !== 'token') continue;
    try {
      return validToken(decodeURIComponent(value));
    } catch {
      return null;
    }
  }
  return null;
}

// The join token in a scanned code or a link, or null if it isn't a Tally join link.
export function parseJoinToken(value: string | null | undefined): string | null {
  const match = /^(https?|tally):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i.exec((value ?? '').trim());
  if (!match) return null;
  const [, scheme, host, path, query, hash] = match;
  if (scheme.toLowerCase() === 'tally') {
    // tally://join?token=… (or tally:///join?token=…).
    const isJoin = host.toLowerCase() === 'join' ? path === '' || path === '/' : host === '' && path === '/join';
    if (!isJoin) return null;
    return queryToken(query) ?? validToken(hash);
  }
  if (scheme.toLowerCase() !== 'https' || host.toLowerCase() !== WEB_HOST) return null;
  if (path !== '/join' && path !== '/join/') return null;
  return validToken(hash) ?? queryToken(query);
}

// The token a join screen was opened with: its `token` param, else the one in the link.
export function tokenFromParams(param: string | string[] | undefined, linkingUrl: string | null): string | null {
  const value = Array.isArray(param) ? param[0] : param;
  return validToken(value) ?? parseJoinToken(linkingUrl);
}
