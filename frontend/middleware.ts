import { withAuth } from "next-auth/middleware";

// Pages that require a signed-in user; unauthenticated visitors are sent to /login.
// Defined explicitly (not re-exported) so the build picks up `config.matcher`.
export default withAuth({
  pages: { signIn: "/login" },
});

export const config = {
  matcher: ["/dashboard/:path*", "/sample/:path*"],
};
