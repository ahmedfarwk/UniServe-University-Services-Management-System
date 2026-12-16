import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileSearch, Plus } from "lucide-react";

import { BrandMark, BrandName } from "@/components/app/brand";
import { DepartmentSign } from "@/components/app/department-sign";
import { EmptyState } from "@/components/app/empty-state";
import { Panel } from "@/components/app/panel";
import { Code } from "@/components/app/request-number";
import { RouteTrack } from "@/components/app/route-track";
import { StatusBadge } from "@/components/app/status-badge";
import { Timeline } from "@/components/app/timeline";
import { TrendChart } from "@/components/app/trend-chart";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { ToastView } from "@/components/ui/toast";

import { CATEGORIES, REQUEST_EVENTS, WEEKLY } from "./_data";
import { guardDesignPreview } from "./_gate";

export const metadata: Metadata = { title: "Design system" };

const SCREENS = [
  { href: "/preview/screens/sign-in", name: "Sign in", who: "Everyone" },
  { href: "/preview/screens/student-home", name: "Student home", who: "Student" },
  { href: "/preview/screens/request", name: "Request details", who: "Student" },
  { href: "/preview/screens/staff-queue", name: "Department queue", who: "Staff" },
  { href: "/preview/screens/admin", name: "Overview", who: "Admin" },
];

const COLOURS = [
  { name: "Petrol 900", hex: "#0B3033", role: "Sign panels, navigation", dark: true },
  { name: "Petrol 700", hex: "#0F4C50", role: "Primary actions, links, focus", dark: true },
  { name: "Petrol 50", hex: "#E8F1F0", role: "Quiet highlights" },
  { name: "Signal", hex: "#F5C518", role: "“You are here”, on petrol only" },
  { name: "Paper", hex: "#F4F6F5", role: "App background" },
  { name: "Ink", hex: "#152224", role: "Text, 16.3:1", dark: true },
  { name: "Ink muted", hex: "#506365", role: "Secondary text, 6.3:1", dark: true },
  { name: "Control line", hex: "#6B7F80", role: "Input borders, 4.2:1", dark: true },
];

const TYPE = [
  { name: "Display", size: "39", className: "text-display font-bold" },
  { name: "Page title", size: "31", className: "text-title-lg font-bold" },
  { name: "Section", size: "20", className: "text-section font-bold" },
  { name: "Body", size: "16", className: "text-body" },
  { name: "Small", size: "14", className: "text-small" },
  { name: "Caption", size: "13", className: "text-caption text-ink-muted" },
];

export default async function DesignSystemPreview() {
  await guardDesignPreview();
  return (
    <main id="main" tabIndex={-1}>
      <div className="mx-auto w-full max-w-[1100px] px-5 py-10 md:px-8">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <BrandName />
        </div>
        <h1 className="mt-6 text-title font-bold lg:text-title-lg">Design system</h1>
        <p className="mt-2 max-w-[64ch] text-ink-muted">
          Campus wayfinding for a university service desk. Petrol sign panels, a signal-yellow
          marker that shows where you are, and colour that only ever means a request&rsquo;s status.
        </p>

        <Section title="Sample screens">
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SCREENS.map((s) => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  className="group flex items-center justify-between gap-3 rounded-panel border border-line bg-surface px-5 py-4 transition-[border-color] duration-150 hover:border-petrol-700"
                >
                  <span>
                    <span className="block font-bold text-ink group-hover:text-petrol-700">
                      {s.name}
                    </span>
                    <span className="block text-small text-ink-muted">{s.who}</span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-5 text-ink-muted transition-transform duration-150 group-hover:translate-x-0.5"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Colour"
          description="Contrast figures are against white. Status colours are on their own below."
        >
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {COLOURS.map((c) => (
              <li
                key={c.hex}
                className="overflow-hidden rounded-panel border border-line bg-surface"
              >
                <div className="h-16 border-b border-line" style={{ background: c.hex }} />
                <div className="px-3 py-2.5">
                  <p className="text-small font-semibold">{c.name}</p>
                  <p className="font-mono text-caption text-ink-muted">{c.hex}</p>
                  <p className="mt-1 text-caption text-ink-muted">{c.role}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Type"
          description="Atkinson Hyperlegible Next, bundled locally. Mono only for codes people read back."
        >
          <div className="divide-y divide-line rounded-panel border border-line bg-surface">
            {TYPE.map((t) => (
              <div
                key={t.name}
                className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-baseline sm:gap-6"
              >
                <span className="w-28 shrink-0 text-caption text-ink-muted tabular-nums">
                  {t.name}, {t.size}px
                </span>
                <span className={t.className}>Where is my request?</span>
              </div>
            ))}
            <div className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-baseline sm:gap-6">
              <span className="w-28 shrink-0 text-caption text-ink-muted">Codes, mono</span>
              <span className="flex flex-wrap gap-x-6 gap-y-1 text-body">
                <Code>REQ-2026-000014</Code>
                <Code>20231001</Code>
                <span className="text-ink-muted">Il1 O0, never confused</span>
              </span>
            </div>
          </div>
        </Section>

        <Section
          title="Buttons"
          description="44px tall by default; the small size is for dense desktop tables only."
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button>Submit request</Button>
            <Button variant="secondary">Save draft</Button>
            <Button variant="quiet">Cancel</Button>
            <Button variant="danger">Reject request</Button>
            <Button pending pendingLabel="Submitting…">
              Submit request
            </Button>
            <Button disabled>Unavailable</Button>
            <Button size="sm" variant="secondary">
              <Plus aria-hidden="true" />
              Assign staff
            </Button>
          </div>
        </Section>

        <Section
          title="Form fields"
          description="Labels always visible. Errors sit under their field and say how to fix it."
        >
          <div className="grid gap-6 rounded-panel border border-line bg-surface p-5 md:grid-cols-2">
            <Field hint="A short summary, like “Projector not turning on”.">
              <FieldLabel>Title</FieldLabel>
              <Input
                name="title"
                autoComplete="off"
                defaultValue="Wi-Fi drops in Housing Block D"
              />
            </Field>
            <Field error="Enter the building and room, for example “Hall B3, Engineering building”.">
              <FieldLabel>Location</FieldLabel>
              <Input name="location" autoComplete="off" />
            </Field>
            <Field>
              <FieldLabel>Service</FieldLabel>
              <NativeSelect name="service" defaultValue="net">
                <option value="net">Internet connectivity problem</option>
                <option value="lab">Laboratory technical problem</option>
              </NativeSelect>
            </Field>
            <Field hint="This code is set by the university and can't be changed.">
              <FieldLabel>Student code</FieldLabel>
              <Input name="code" disabled defaultValue="20231001" className="font-mono" />
            </Field>
            <Field className="md:col-span-2" hint="Up to 2,000 characters.">
              <FieldLabel>Description</FieldLabel>
              <Textarea name="description" autoComplete="off" />
            </Field>
          </div>
        </Section>

        <Section
          title="Request status"
          description="Always a word and an icon with the colour. Red and green differ in lightness, so they stay apart for colour-blind readers."
        >
          <div className="flex flex-wrap gap-3">
            <StatusBadge status="PENDING" />
            <StatusBadge status="IN_PROGRESS" />
            <StatusBadge status="COMPLETED" />
            <StatusBadge status="REJECTED" />
          </div>
        </Section>

        <Section
          title="Route track"
          description="The signature: every request as a short transit line. It draws once when a page opens."
        >
          <div className="grid gap-4 md:grid-cols-2">
            {(
              [
                { label: "Just submitted", path: ["PENDING"], dates: { PENDING: "13 Dec" } },
                {
                  label: "Being worked on",
                  path: ["PENDING", "IN_PROGRESS"],
                  dates: { PENDING: "10 Dec", IN_PROGRESS: "11 Dec" },
                },
                {
                  label: "Completed",
                  path: ["PENDING", "IN_PROGRESS", "COMPLETED"],
                  dates: { PENDING: "2 Dec", IN_PROGRESS: "3 Dec", COMPLETED: "4 Dec" },
                },
                {
                  label: "Rejected before work started",
                  path: ["PENDING", "REJECTED"],
                  dates: { PENDING: "28 Nov", REJECTED: "30 Nov" },
                },
              ] as const
            ).map((t) => (
              <div
                key={t.label}
                className="rounded-panel border border-line bg-surface px-5 pt-4 pb-5"
              >
                <p className="mb-4 text-small font-semibold text-ink-muted">{t.label}</p>
                <RouteTrack path={[...t.path]} dates={t.dates} />
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-4 rounded-panel border border-line bg-surface px-5 py-4">
            <span className="text-small font-semibold text-ink-muted">Compact, for tables</span>
            <RouteTrack path={["PENDING"]} size="compact" />
            <RouteTrack path={["PENDING", "IN_PROGRESS"]} size="compact" />
            <RouteTrack path={["PENDING", "IN_PROGRESS", "COMPLETED"]} size="compact" />
          </div>
        </Section>

        <Section
          title="Departments"
          description="Told apart by pictograms on sign tiles, never by colour."
        >
          <ul className="flex flex-wrap gap-x-8 gap-y-4">
            {CATEGORIES.map((c) => (
              <li key={c.kind} className="flex items-center gap-3">
                <DepartmentSign kind={c.kind} />
                <span className="text-small font-semibold">{c.department}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Messages and states"
          description="Loading, empty, success and error share one voice: say what happened and what to do next."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-3">
              <Notice tone="info" title="Your request is with IT Services.">
                You&rsquo;ll get a notification when someone starts work on it.
              </Notice>
              <Notice tone="success" title="Password changed." />
              <Notice tone="error" title="This request was already moved to In progress.">
                Someone else changed it while you were reading. Reload to see the latest status.
              </Notice>
              <ToastView title="Request submitted">
                Its number is <Code>REQ-2026-000019</Code>.
              </ToastView>
            </div>
            <div className="flex flex-col gap-4">
              <Panel>
                <EmptyState
                  icon={FileSearch}
                  title="No requests yet"
                  action={<Button variant="secondary">Browse services</Button>}
                >
                  When you submit a request, you can follow it here until it&rsquo;s done.
                </EmptyState>
              </Panel>
              <Panel aria-busy="true" aria-label="Loading requests">
                <p className="sr-only">Loading requests…</p>
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="flex items-center gap-4 border-b border-line px-5 py-4 last:border-b-0"
                  >
                    <Skeleton className="size-10 rounded-md" />
                    <div className="flex flex-1 flex-col gap-2">
                      <Skeleton className="h-3 w-28" />
                      <Skeleton className="h-4 w-3/4" />
                    </div>
                  </div>
                ))}
              </Panel>
            </div>
          </div>
        </Section>

        <Section title="Timeline" description="A request's history, grouped by day.">
          <div className="rounded-panel border border-line bg-surface p-5">
            <Timeline events={REQUEST_EVENTS.slice(0, 4)} />
          </div>
        </Section>

        <Section
          title="Charts"
          description="Thin marks, one axis, values at line ends, a readout on hover or with the arrow keys, and a table view."
        >
          <div className="rounded-panel border border-line bg-surface p-5">
            <TrendChart
              data={WEEKLY}
              caption="Requests submitted and completed per week, last 8 weeks. Sample data."
            />
          </div>
        </Section>
      </div>
    </main>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-14" aria-labelledby={slug(title)}>
      <h2 id={slug(title)} className="text-section font-bold">
        {title}
      </h2>
      {description ? (
        <p className="mt-1 mb-5 max-w-[70ch] text-small text-ink-muted">{description}</p>
      ) : (
        <div className="mb-5" />
      )}
      {children}
    </section>
  );
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z]+/g, "-");
}
