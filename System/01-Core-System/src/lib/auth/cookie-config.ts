/**
 * The session cookie (design §3.1): HttpOnly, SameSite=Lax, Path=/. Served over https it
 * is also Secure and carries the __Host- prefix, which browsers only accept from a secure
 * origin without a Domain attribute.
 */
export function sessionCookieConfig(appUrl: string) {
  const secure = appUrl.startsWith("https://");
  return {
    name: secure ? "__Host-uniserve_session" : "uniserve_session",
    options: { httpOnly: true, sameSite: "lax" as const, path: "/", secure },
  };
}
