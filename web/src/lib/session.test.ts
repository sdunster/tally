import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  SignedOutError,
  clearSession,
  getAccessToken,
  getSession,
  requestTokens,
} from "./session";

function tokenReply(n: number, status = 200) {
  return new Response(
    JSON.stringify({
      access_token: `slat_g.a${n}`,
      refresh_token: `slrt_g.r${n}`,
      expires_in: 3600,
    }),
    { status },
  );
}

function store(accessToken: string, refreshToken: string, expiresAt: number) {
  localStorage.setItem(
    "tally_web_session",
    JSON.stringify({ accessToken, refreshToken, expiresAt }),
  );
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  clearSession();
});

function refreshBodies(): string[] {
  return fetchMock.mock.calls.map(([, init]) =>
    String((init?.body as URLSearchParams).get("refresh_token")),
  );
}

describe("getAccessToken", () => {
  it("throws SignedOutError with no session", async () => {
    await expect(getAccessToken()).rejects.toBeInstanceOf(SignedOutError);
  });

  it("returns a live token without refreshing", async () => {
    store("slat_g.a0", "slrt_g.r0", Date.now() + 30 * 60_000);
    expect(await getAccessToken()).toBe("slat_g.a0");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes an expired token, sending the client id", async () => {
    store("slat_g.a0", "slrt_g.r0", Date.now() - 1);
    fetchMock.mockResolvedValueOnce(tokenReply(1));
    expect(await getAccessToken()).toBe("slat_g.a1");
    const body = fetchMock.mock.calls[0][1]?.body as URLSearchParams;
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("client_id")).toBe("tally-web");
    expect(getSession()?.refreshToken).toBe("slrt_g.r1");
  });

  it("never sends the same refresh token twice when requests race", async () => {
    store("slat_g.a0", "slrt_g.r0", Date.now() - 1);
    fetchMock.mockResolvedValueOnce(tokenReply(1));
    // No Web Locks in jsdom, so this exercises the in-tab fallback: the second
    // caller waits, then finds the token already rotated.
    const [a, b] = await Promise.all([getAccessToken(), getAccessToken()]);
    expect(a).toBe("slat_g.a1");
    expect(b).toBe("slat_g.a1");
    expect(refreshBodies()).toEqual(["slrt_g.r0"]);
  });

  it("refreshes a rejected token even before it expires", async () => {
    store("slat_g.a0", "slrt_g.r0", Date.now() + 30 * 60_000);
    fetchMock.mockResolvedValueOnce(tokenReply(1));
    expect(await getAccessToken("slat_g.a0")).toBe("slat_g.a1");
  });

  it("doesn't refresh for a rejected token the session has moved past", async () => {
    store("slat_g.a1", "slrt_g.r1", Date.now() + 30 * 60_000);
    expect(await getAccessToken("slat_g.a0")).toBe("slat_g.a1");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signs out when the refresh token is refused", async () => {
    store("slat_g.a0", "slrt_g.r0", Date.now() - 1);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }),
    );
    await expect(getAccessToken()).rejects.toBeInstanceOf(SignedOutError);
    expect(getSession()).toBeNull();
  });

  it("keeps the session through a server error", async () => {
    store("slat_g.a0", "slrt_g.r0", Date.now() - 1);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "server_error" }), { status: 500 }),
    );
    const err = await getAccessToken().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(SignedOutError);
    expect(getSession()?.refreshToken).toBe("slrt_g.r0");
  });
});

describe("requestTokens", () => {
  it("stores the expiry from expires_in", async () => {
    fetchMock.mockResolvedValueOnce(tokenReply(1));
    const before = Date.now();
    const s = await requestTokens({ grant_type: "authorization_code" });
    expect(s.expiresAt).toBeGreaterThanOrEqual(before + 3600_000);
  });
});
