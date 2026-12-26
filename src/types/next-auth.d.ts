import type { Role } from "@prisma/client";
import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface User {
    role?: Role;
    displayName?: string;
    remember?: boolean;
    sessionVersion?: number;
    sid?: string;
  }
  interface Session {
    user: {
      id: string;
      role: Role;
      displayName: string;
      sessionVersion: number;
      /** UserSession row id (server-side session). */
      sid: string;
      name?: string | null;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    uid?: string;
    role?: Role;
    displayName?: string;
    remember?: boolean;
    loginAt?: number;
    sv?: number;
    sid?: string;
  }
}
