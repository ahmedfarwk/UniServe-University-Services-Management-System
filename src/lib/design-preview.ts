/**
 * Whether the design previews (/preview, sample data only) are served: in development
 * (`next dev`), and otherwise only when UNISERVE_DESIGN_PREVIEW is exactly "1" (the browser
 * tests' screenshots). Anything else, an unset or mistyped NODE_ENV too, answers
 * "not found": the check fails closed.
 */
export function designPreviewEnabled(env: {
  NODE_ENV?: string;
  UNISERVE_DESIGN_PREVIEW?: string;
}): boolean {
  return env.NODE_ENV === "development" || env.UNISERVE_DESIGN_PREVIEW === "1";
}
