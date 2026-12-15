import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { usersCollection } from "@/lib/mongodb";

const providers: NextAuthOptions["providers"] = [
  CredentialsProvider({
    name: "Email",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      const email = credentials?.email?.trim().toLowerCase();
      const password = credentials?.password;
      if (!email || !password) return null;

      let user;
      try {
        user = await (await usersCollection()).findOne({ email });
      } catch (err) {
        // A database outage is not a wrong password: surface it as a distinct error code.
        console.error("Sign-in lookup failed:", err);
        throw new Error("ServiceUnavailable");
      }
      if (!user?.passwordHash) return null;
      if (!(await bcrypt.compare(password, user.passwordHash))) return null;

      return { id: String(user._id), name: user.fullName, email: user.email };
    },
  }),
];

// Google sign-in is optional: enabled only when its credentials are configured.
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    })
  );
}

export const authOptions: NextAuthOptions = {
  providers,
  // The cookie itself ends when the browser closes (see api/auth/[...nextauth]/route.ts); this caps a
  // session at 12 hours for browsers that restore cookies on restart.
  session: { strategy: "jwt", maxAge: 12 * 60 * 60, updateAge: 60 * 60 },
  // Errors (bad password, cancelled Google sign-in, ...) come back to /login?error=<code>.
  pages: { signIn: "/login", error: "/login" },
  secret: process.env.NEXTAUTH_SECRET,
};
