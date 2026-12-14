// OIDC group claims, written to the user's `groups` column on every sign-in.
//
// better-auth (since 1.6.23, better-auth/better-auth#10196) ignores values that
// `mapProfileToUser` returns for `input: false` fields such as `groups`, so the
// app has to store them itself. They come from the ID token the provider just
// returned from its token endpoint, which better-auth saves on the account.

// The claim that holds the user's groups, and the scopes to ask for. Some
// providers send groups under another name or scope, such as Pocket ID's
// `client_groups`, which lists only the groups the client allows.
export const oidcGroupsClaim = process.env.OIDC_GROUPS_CLAIM?.trim() || "groups";

export function oidcScopes(value = process.env.OIDC_SCOPES): string[] {
  const configured = (value ?? "").split(/[\s,]+/).filter(Boolean);
  if (configured.length === 0) return ["openid", "profile", "email", "groups"];
  return configured.includes("openid") ? configured : ["openid", ...configured];
}

// The groups claim is documented as an array of group names, but it is an
// untyped claim. Anything else used to be stringified verbatim into the column
// that lib/rbac/resolver.ts reads, where it matches no role mapping and leaves
// the user on the default role with nothing said about why. Keep the string
// members and report the shapes that are being dropped.
export function groupsClaim(value: unknown, claim = oidcGroupsClaim): string[] {
  if (value === undefined || value === null) return [];

  if (!Array.isArray(value)) {
    console.warn(
      `[auth] OIDC \`${claim}\` claim is ${typeof value}, expected an array; no groups mapped`,
    );
    return [];
  }

  const groups = value.filter((entry): entry is string => typeof entry === "string");
  const dropped = value.length - groups.length;
  if (dropped > 0) {
    console.warn(
      `[auth] OIDC \`${claim}\` claim: ignoring ${dropped} non-string ${
        dropped === 1 ? "entry" : "entries"
      }`,
    );
  }
  return groups;
}

// The groups in an ID token, or null when there is no token to read, in which
// case the stored groups are left alone. A token without the claim yields no
// groups, so someone removed from every group loses them at the next sign-in.
export function groupsFromIdToken(
  idToken: string | null | undefined,
  claim = oidcGroupsClaim,
): string[] | null {
  if (!idToken) return null;
  const payload = idToken.split(".")[1];
  if (!payload) return null;
  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    console.warn("[auth] OIDC ID token payload is not JSON; groups left unchanged");
    return null;
  }
  if (typeof claims !== "object" || claims === null) return null;
  return groupsClaim((claims as Record<string, unknown>)[claim], claim);
}
