import type { BetterAuthOptions } from "better-auth";
import { twoFactor } from "better-auth/plugins/two-factor";

export type Mail = { to: string; subject: string; text: string };

const DAY = 24 * 60 * 60;

/** How accounts work, in one place. Also used to make the tables. */
export const authOptions = ({
  origin,
  secret,
  google,
  hasEmail,
  send,
}: {
  origin: string;
  secret: string;
  google?: { clientId: string; clientSecret: string };
  hasEmail: boolean;
  send: (mail: Mail) => Promise<void>;
}) =>
  ({
    appName: "Motion",
    baseURL: origin,
    basePath: "/api/v1/auth",
    secret,
    trustedOrigins: [origin],
    telemetry: { enabled: false },
    emailAndPassword: {
      enabled: hasEmail,
      requireEmailVerification: true,
      minPasswordLength: 10,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: ({ user, token }) =>
        send({
          to: user.email,
          subject: "Choose a new Motion password",
          text: `Open this link within an hour to choose a new password:\n\n${origin}/?reset=${encodeURIComponent(token)}\n\nIf you did not ask for this, ignore this email. Your password stays the same.`,
        }),
      onExistingUserSignUp: ({ user }) =>
        send({
          to: user.email,
          subject: "You already have a Motion account",
          text: `Someone tried to create a Motion account with this address, but it already has one.\n\nIf it was you, sign in at ${origin} or choose "Forgot password". If not, you can ignore this email.`,
        }),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: ({ user, url }) =>
        send({
          to: user.email,
          subject: "Confirm your email for Motion",
          text: `Open this link within an hour to confirm your address:\n\n${url}\n\nIf you did not create a Motion account, ignore this email.`,
        }),
    },
    ...(google && { socialProviders: { google } }),
    user: { deleteUser: { enabled: true } },
    session: { expiresIn: 60 * DAY, updateAge: DAY },
    // There is one object for accounts, so its memory sees every try.
    rateLimit: {
      enabled: true,
      storage: "memory",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 10 },
        "/request-password-reset": { window: 60, max: 5 },
        "/send-verification-email": { window: 60, max: 5 },
        "/two-factor/*": { window: 60, max: 10 },
      },
    },
    advanced: {
      useSecureCookies: origin.startsWith("https:"),
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    plugins: [twoFactor({ issuer: "Motion" })],
  }) satisfies BetterAuthOptions;
