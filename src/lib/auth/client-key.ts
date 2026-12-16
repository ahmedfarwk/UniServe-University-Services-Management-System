/**
 * The key that sign-in limits are counted against (design §3.1). With no trusted proxy
 * (the local default) forwarding headers are ignored, because anyone can send them.
 */
export function clientKeyFrom(headers: Headers, trustedProxyHops: number): string {
  if (trustedProxyHops <= 0) return "local";
  const chain = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return chain[chain.length - trustedProxyHops]?.slice(0, 64) ?? "unknown";
}
