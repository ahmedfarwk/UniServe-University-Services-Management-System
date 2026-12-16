import { notFound } from "next/navigation";
import { connection } from "next/server";

import { designPreviewEnabled } from "@/lib/design-preview";

/**
 * Answers not-found unless design previews are on. Every preview page calls it first, not
 * only the layout: Next renders a page alongside its layout, so a page that relied on the
 * layout alone would still stream its content inside the 404.
 */
export async function guardDesignPreview(): Promise<void> {
  await connection();
  if (!designPreviewEnabled(process.env)) notFound();
}
