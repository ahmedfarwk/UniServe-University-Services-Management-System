/**
 * Whether opening a request page should mark that request's notifications read. Only a visit
 * the student made from UniServe, an address they typed or a bookmark counts: another site
 * (even a sibling subdomain) can't send them to a request page to clear their notifications.
 * Browsers that don't send Sec-Fetch-Site are treated as a direct visit.
 */
export function viewMarksRead(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  return site === null || site === "same-origin" || site === "none";
}
