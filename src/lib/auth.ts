import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { consumeChallenge } from "@/lib/login";
import { createSession, REMEMBER_MS, SHORT_MS } from "@/lib/session";
import { requestContext } from "@/lib/request-context";

// Session lifetime. The cookie is persistent (survives closing the browser)
// and slides: the proxy re-issues it on /admin visits. The authoritative
// expiry is the server-side UserSession row (lib/session.ts), which guard.ts
// checks on every request — the JWT limits below are only a second fence.
const SESSION_MAX_AGE = Math.floor(REMEMBER_MS / 1000);
const SHORT_SESSION_SEC = Math.floor(SHORT_MS / 1000);

const ticketSchema = z.object({ ticket: z.string().min(16).max(128) });

export const { handlers, signIn, signOut, auth } = NextAuth({
  basePath: "/api/auth",
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE, updateAge: 60 * 60 },
  pages: { signIn: "/login" },
  trustHost: true,
  providers: [
    // Not a username/password provider: it only redeems the ticket of a
    // sign-in whose factors were all checked already (lib/login.ts).
    Credentials({
      credentials: { ticket: {} },
      async authorize(raw) {
        const parsed = ticketSchema.safeParse(raw);
        if (!parsed.success) return null;
        const done = await consumeChallenge(parsed.data.ticket);
        if (!done) return null;
        const { user, method, remember } = done;

        await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
        const ctx = await requestContext().catch(() => ({ ip: null, userAgent: null }));
        const sid = await createSession(user.id, remember, ctx);
        await logAudit({
          action: "เข้าสู่ระบบ",
          entityType: "AUTH",
          entityId: user.id,
          detail: { method },
          actor: { id: user.id, displayName: user.displayName },
        });

        return {
          id: user.id,
          name: user.displayName,
          role: user.role,
          displayName: user.displayName,
          remember,
          sessionVersion: user.sessionVersion,
          sid,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.role = user.role;
        token.displayName = user.displayName;
        token.remember = user.remember ?? true;
        token.sv = user.sessionVersion ?? 0;
        token.sid = user.sid;
        token.loginAt = Math.floor(Date.now() / 1000);
      }
      // Not remembered → hard stop SHORT_SESSION_SEC after sign-in.
      if (token.remember === false && Math.floor(Date.now() / 1000) - (token.loginAt ?? 0) > SHORT_SESSION_SEC) {
        return null;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.uid ?? "";
      session.user.role = token.role ?? "AUDITOR";
      session.user.displayName = token.displayName ?? "";
      session.user.sessionVersion = token.sv ?? 0;
      session.user.sid = token.sid ?? "";
      return session;
    },
  },
});
