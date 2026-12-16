import type { ReactNode } from "react";

import { BrandMark, BrandName } from "./brand";
import { DepartmentSign } from "./department-sign";

const DESTINATIONS = [
  {
    kind: "student-affairs",
    department: "Student Affairs Office",
    examples: "Certificates, transcripts, ID cards",
  },
  { kind: "it", department: "IT Services", examples: "Wi-Fi, accounts, lab computers" },
  {
    kind: "maintenance",
    department: "Facilities Maintenance",
    examples: "Classrooms, lighting, air-conditioning",
  },
  {
    kind: "quality",
    department: "Quality Assurance Office",
    examples: "Complaints, ideas, problem reports",
  },
] as const;

/** The petrol sign panel beside sign-in and registration: where a request goes. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:flex-row">
      <aside
        aria-label="About UniServe"
        data-surface="petrol"
        className="bg-petrol-900 px-6 py-8 text-white sm:px-10 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[46%] lg:flex-col lg:justify-between lg:py-12 xl:px-16"
      >
        <div className="flex items-center gap-2.5">
          <BrandMark className="[&_rect]:fill-petrol-800" />
          <BrandName />
        </div>
        <div className="mt-8 lg:mt-0">
          <p className="max-w-[18ch] text-title font-bold text-balance sm:text-title-lg lg:text-display">
            Ask the university, then follow your request to the finish.
          </p>
          <div className="mt-10 hidden lg:block">
            <p className="mb-3 text-small font-semibold text-ink-on-petrol-muted">
              Where your request goes
            </p>
            <ul className="divide-y divide-petrol-800 border-y border-petrol-800">
              {DESTINATIONS.map((d) => (
                <li key={d.kind} className="flex items-center gap-4 py-3">
                  <DepartmentSign kind={d.kind} className="bg-petrol-800" />
                  <div className="min-w-0">
                    <p className="font-semibold">{d.department}</p>
                    <p className="text-small text-ink-on-petrol-muted">{d.examples}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-8 hidden text-small text-ink-on-petrol-muted lg:block">
          Works on the campus network, with no internet connection needed.
        </p>
      </aside>

      <main
        id="main"
        tabIndex={-1}
        className="flex flex-1 items-start justify-center px-5 py-10 sm:px-10 lg:items-center"
      >
        <div className="w-full max-w-[420px]">{children}</div>
      </main>
    </div>
  );
}
