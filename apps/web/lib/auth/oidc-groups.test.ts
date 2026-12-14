import { describe, expect, it, vi } from "vitest";
import { groupsClaim, groupsFromIdToken, oidcScopes } from "./oidc-groups";

function idToken(claims: unknown): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256" })}.${part(claims)}.signature`;
}

describe("oidcScopes", () => {
  it("defaults to the groups scope", () => {
    expect(oidcScopes(undefined)).toEqual(["openid", "profile", "email", "groups"]);
    expect(oidcScopes("")).toEqual(["openid", "profile", "email", "groups"]);
  });

  it("takes space- or comma-separated scopes and always asks for openid", () => {
    expect(oidcScopes("openid profile email client_groups")).toEqual([
      "openid",
      "profile",
      "email",
      "client_groups",
    ]);
    expect(oidcScopes("email, client_groups")).toEqual(["openid", "email", "client_groups"]);
  });
});

describe("groupsClaim", () => {
  it("keeps string members only", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(groupsClaim(["a", 1, "b"], "groups")).toEqual(["a", "b"]);
    expect(groupsClaim("a", "groups")).toEqual([]);
    expect(groupsClaim(undefined, "groups")).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

describe("groupsFromIdToken", () => {
  it("reads the configured claim", () => {
    const token = idToken({ groups: ["everyone"], client_groups: ["quiz_admin"] });
    expect(groupsFromIdToken(token, "client_groups")).toEqual(["quiz_admin"]);
    expect(groupsFromIdToken(token, "groups")).toEqual(["everyone"]);
  });

  it("clears the groups when the claim is missing", () => {
    expect(groupsFromIdToken(idToken({ sub: "u1" }), "groups")).toEqual([]);
  });

  it("leaves the groups alone without a readable token", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(groupsFromIdToken(undefined, "groups")).toBeNull();
    expect(groupsFromIdToken("not-a-jwt", "groups")).toBeNull();
    expect(groupsFromIdToken("a.%%%.c", "groups")).toBeNull();
    warn.mockRestore();
  });
});
