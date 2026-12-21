import NextAuth, { type Session } from "next-auth";
import Google from "next-auth/providers/google";
import { isE2EMode, isEmailAllowed } from "./auth-utils";

export { isEmailAllowed } from "./auth-utils";

export const {
  handlers,
  signIn,
  signOut,
  auth: nextAuth,
} = NextAuth({
  providers: [Google],
  pages: { signIn: "/login" },
  callbacks: {
    signIn({ profile }) {
      return !!profile?.email && isEmailAllowed(profile.email);
    },
    jwt({ token, profile }) {
      if (profile) {
        token.name = profile.name ?? null;
        token.email = profile.email ?? null;
        token.picture = (profile.picture as string) ?? null;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.name = (token.name as string) ?? null;
        session.user.email = (token.email as string) ?? null;
        session.user.image = (token.picture as string) ?? null;
      }
      return session;
    },
  },
  session: { strategy: "jwt" },
});

const E2E_MOCK_SESSION: Session = {
  user: { name: "E2E Test User", email: "e2e@test.local", image: null },
  expires: new Date(Date.now() + 86400000).toISOString(),
};

export async function auth(): Promise<Session | null> {
  return isE2EMode() ? E2E_MOCK_SESSION : nextAuth();
}

export async function isAdminSession(): Promise<boolean> {
  return !!(await auth())?.user;
}
