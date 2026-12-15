import NextAuth from "next-auth";
import { authOptions } from "@/lib/authOptions";

const handler = NextAuth(authOptions);

// next-auth's session cookie (or its chunks: .0, .1, ...), with or without the __Secure- prefix.
const SESSION_COOKIE = /^(__Secure-)?next-auth\.session-token(\.\d+)?=/;

/**
 * Turn the session cookie into a browser-session cookie: next-auth always gives it an expiry date,
 * which keeps people signed in after they close the browser. Dropping Expires/Max-Age makes the
 * browser discard it on close. Cookies that clear the session (empty value, on sign-out) are left alone.
 */
function endSessionOnBrowserClose(cookie: string): string {
  if (!SESSION_COOKIE.test(cookie)) return cookie;
  const value = cookie.slice(cookie.indexOf("=") + 1, cookie.indexOf(";") === -1 ? undefined : cookie.indexOf(";"));
  if (!value) return cookie;
  return cookie
    .split(";")
    .filter((part) => !/^\s*(expires|max-age)=/i.test(part))
    .join(";");
}

async function wrapped(req: Request, ctx: { params: Promise<{ nextauth: string[] }> }) {
  const res: Response = await handler(req, ctx);
  const cookies = res.headers.getSetCookie();
  if (cookies.length === 0) return res;

  const headers = new Headers();
  res.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "set-cookie") headers.append(key, value);
  });
  for (const c of cookies) headers.append("Set-Cookie", endSessionOnBrowserClose(c));
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export { wrapped as GET, wrapped as POST };
