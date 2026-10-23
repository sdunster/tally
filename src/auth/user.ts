export type User = {
  id?: string;
  name: string;
  givenName?: string;
  email?: string;
};

type Claims = Record<string, unknown>;

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function userFromClaims(claims: Claims): User {
  const given = str(claims.given_name);
  const family = str(claims.family_name);
  const email = str(claims.email);
  const name =
    str(claims.name) ??
    ([given, family].filter(Boolean).join(' ') || undefined) ??
    str(claims.preferred_username) ??
    email ??
    'Member';

  return {
    id: str(claims.sub),
    name,
    givenName: given ?? name.split(' ')[0],
    email,
  };
}

// Reads the payload of an id_token for display purposes only. The token came
// straight from the token endpoint over TLS, so the signature is not verified here.
export function decodeJwtClaims(token: string): Claims | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const base64 = part
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(part.length / 4) * 4, '=');
    const binary = atob(base64);
    const json = decodeURIComponent(
      Array.from(binary, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''),
    );
    return JSON.parse(json) as Claims;
  } catch {
    return null;
  }
}
