import type { Metadata } from "next";
import Link from "next/link";

import { guardDesignPreview } from "./_gate";

export const metadata: Metadata = {
  title: "Design preview",
  robots: { index: false, follow: false },
};

/**
 * Design previews use sample data only. They are served in development, and in a
 * production build only when UNISERVE_DESIGN_PREVIEW=1 (used for screenshots).
 */
export default async function PreviewLayout({ children }: LayoutProps<"/preview">) {
  await guardDesignPreview();
  return (
    <div className="[--preview-banner:31px]">
      <aside
        aria-label="Design preview"
        className="h-[31px] truncate border-b border-line bg-surface px-5 py-1.5 text-center text-caption text-ink-muted"
      >
        Design preview with sample data.
        <span className="max-sm:hidden"> Buttons and links don&rsquo;t work yet.</span>{" "}
        <Link
          href="/preview"
          className="font-semibold text-petrol-700 underline underline-offset-2 hover:text-petrol-900"
        >
          All previews
        </Link>
      </aside>
      {children}
    </div>
  );
}
