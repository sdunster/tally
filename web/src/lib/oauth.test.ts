import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SignInCallbackError, finishSignIn, startSignIn } from "./oauth";
import { clearSession, getSession } from "./session";

const fetchMock = vi.fn<typeof fetch>();
const assign = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  assign.mockReset();
  vi.spyOn(window, "location", "get").mockReturnValue({
    ...window.location,
    origin: "https://tally.example",
    href: "https://tally.example/app",
    assign,
  });
  sessionStorage.clear();
  clearSession();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function begin(returnTo: string) {
  await startSignIn(returnTo);
  const url = new URL(assign.mock.calls[0][0], "https://tally.example");
  return url;
}

describe("startSignIn", () => {
  it("opens Tally's sign-in page as tally-web with PKCE", async () => {
    const url = await begin("/app");
    expect(url.pathname).toBe("/tally/sign-in");
    expect(url.searchParams.get("client_id")).toBe("tally-web");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://tally.example/app/callback",
    );
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(url.searchParams.get("state")).toBeTruthy();
  });
});

describe("finishSignIn", () => {
  it("exchanges the code and returns to the page asked for", async () => {
    const url = await begin("/app/units/1?x=1");
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: "slat_g.a",
          refresh_token: "slrt_g.r",
          expires_in: 3600,
        }),
      ),
    );
    const state = url.searchParams.get("state");
    const returnTo = await finishSignIn(`?code=c1&state=${state}`);
    expect(returnTo).toBe("/app/units/1?x=1");
    const body = fetchMock.mock.calls[0][1]?.body as URLSearchParams;
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("c1");
    expect(body.get("code_verifier")).toMatch(/^[\w-]{43}$/);
    expect(getSession()?.accessToken).toBe("slat_g.a");
  });

  it("refuses a state this tab didn't start", async () => {
    await begin("/app");
    await expect(finishSignIn("?code=c2&state=other")).rejects.toBeInstanceOf(
      SignInCallbackError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("only returns to pages inside the member area", async () => {
    const url = await begin("https://evil.example/");
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: "slat_g.a",
          refresh_token: "slrt_g.r",
          expires_in: 3600,
        }),
      ),
    );
    const state = url.searchParams.get("state");
    expect(await finishSignIn(`?code=c3&state=${state}`)).toBe("/app");
  });
});
