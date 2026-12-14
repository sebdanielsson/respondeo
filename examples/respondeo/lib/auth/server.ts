import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { genericOAuth } from "better-auth/plugins";
import { apiKey } from "@better-auth/api-key";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { groupsFromIdToken, oidcScopes } from "./oidc-groups";

// Claims outside the OIDC core profile are untyped (`unknown`), and every field
// they feed is a text column, so anything non-string is dropped rather than
// stringified into the user row.
function stringClaim(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

// Store the groups from the OIDC provider's ID token each time better-auth
// saves the account's tokens, which it does at every sign-in before it loads
// the user for the session.
async function storeOidcGroups(account: {
  providerId: string;
  userId: string;
  idToken?: string | null;
}) {
  if (account.providerId !== process.env.OIDC_PROVIDER_ID) return;
  const groups = groupsFromIdToken(account.idToken);
  if (groups === null) return;
  await db
    .update(schema.user)
    .set({ groups: JSON.stringify(groups) })
    .where(eq(schema.user.id, account.userId));
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      apikey: schema.apikey,
    },
  }),
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
    },
  },
  plugins: [
    apiKey({
      // Enable session mocking for API key requests so we can reuse permission helpers
      enableSessionForAPIKeys: true,
      // Header to check for API key
      apiKeyHeaders: ["x-api-key"],
      // Default rate limit: 100 requests per minute
      rateLimit: {
        enabled: true,
        timeWindow: 60 * 1000, // 60 seconds in milliseconds
        maxRequests: 100, // 100 requests per window
      },
    }),
    genericOAuth({
      config: [
        {
          providerId: process.env.OIDC_PROVIDER_ID!,
          discoveryUrl: `${process.env.OIDC_ISSUER}/.well-known/openid-configuration`,
          clientId: process.env.OIDC_CLIENT_ID!,
          clientSecret: process.env.OIDC_CLIENT_SECRET!,
          scopes: oidcScopes(),
          pkce: true,
          // Reload the user at every sign-in, so the session carries the
          // groups storeOidcGroups just wrote rather than the ones from before.
          overrideUserInfo: true,
          mapProfileToUser: (profile) => ({
            name: stringClaim(profile.display_name) || profile.name,
            displayName: stringClaim(profile.display_name),
            givenName: stringClaim(profile.given_name),
            familyName: stringClaim(profile.family_name),
            preferredUsername: stringClaim(profile.preferred_username),
          }),
        },
      ],
    }),
  ],
  user: {
    additionalFields: {
      displayName: {
        type: "string",
        required: false,
        input: false,
      },
      givenName: {
        type: "string",
        required: false,
        input: false,
      },
      familyName: {
        type: "string",
        required: false,
        input: false,
      },
      preferredUsername: {
        type: "string",
        required: false,
        input: false,
      },
      groups: {
        type: "string",
        required: false,
        input: false,
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // 1 day
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60, // 5 minutes
    },
  },
  databaseHooks: {
    account: {
      create: { after: storeOidcGroups },
      update: { after: storeOidcGroups },
    },
  },
});

export type Session = typeof auth.$Infer.Session;
export type User = typeof auth.$Infer.Session.user;
