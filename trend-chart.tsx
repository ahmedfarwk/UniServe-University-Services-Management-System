"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import { ChartLine, Table2 } from "lucide-react";

import { Button } from "@/components/ui/button";

import { EmptyState } from "./empty-state";

export type TrendPoint = { label: string; submitted: number; completed: number };

const SERIES = [
  { key: "submitted", name: "Submitted", color: "var(--series-submitted)" },
  { key: "completed", name: "Completed", color: "var(--series-completed)" },
] as const;

const PLOT_HEIGHT = 200;

function niceMax(value: number) {
  const step = value <= 20 ? 5 : 10;
  return Math.max(step, Math.ceil(value / step) * step);
}

/**
 * Requests submitted and completed per week. One axis, two thin lines, values at
 * the line ends, a crosshair readout on hover and on keyboard, and a table view.
 */
export function TrendChart({ data, caption }: { data: TrendPoint[]; caption: string }) {
  if (data.length === 0) {
    return (
      <EmptyState icon={ChartLine} title="No requests in this period">
        The chart fills in as soon as requests are submitted.
      </EmptyState>
    );
  }
  return <TrendChartPlot data={data} caption={caption} />;
}

function TrendChartPlot({ data, caption }: { data: TrendPoint[]; caption: string }) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const max = niceMax(Math.max(...data.flatMap((d) => [d.submitted, d.completed])));
  const ticks = Array.from(
    { length: max / (max <= 20 ? 5 : 10) + 1 },
    (_, i) => i * (max <= 20 ? 5 : 10),
  );
  const x = (i: number) => (data.length === 1 ? 50 : (i / (data.length - 1)) * 100);
  const y = (v: number) => 100 - (v / max) * 100;
  const last = data.length - 1;

  // End labels sit at their line's last value, nudged apart only if they would touch.
  const ends = SERIES.map((s) => ({
    ...s,
    value: data[last]?.[s.key] ?? 0,
    top: (y(data[last]?.[s.key] ?? 0) / 100) * PLOT_HEIGHT,
  }));
  if (ends.length === 2 && Math.abs(ends[0]!.top - ends[1]!.top) < 18) {
    const [hi, lo] = ends[0]!.top < ends[1]!.top ? [ends[0]!, ends[1]!] : [ends[1]!, ends[0]!];
    const mid = (hi.top + lo.top) / 2;
    hi.top = mid - 9;
    lo.top = mid + 9;
  }

  function indexFromPointer(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    return Math.round(ratio * last);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, (i: number) => number> = {
      ArrowLeft: (i) => Math.max(0, i - 1),
      ArrowRight: (i) => Math.min(last, i + 1),
      Home: () => 0,
      End: () => last,
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    setActive((i) => move(i ?? last));
  }

  const point = active === null ? null : data[active];

  return (
    <figure className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-small text-ink" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-0.5 w-4 rounded-full"
                style={{ background: s.color }}
              />
              {s.name}
            </li>
          ))}
        </ul>
        <Button
          variant="quiet"
          size="sm"
          className="max-lg:h-11"
          aria-expanded={showTable}
          aria-controls={`${id}-table`}
          onClick={() => setShowTable((v) => !v)}
        >
          <Table2 aria-hidden="true" />
          {showTable ? "Hide table" : "Show as table"}
        </Button>
      </div>

      <div className="relative pr-24 pb-7 pl-8">
        <div className="relative" style={{ height: PLOT_HEIGHT }}>
          {ticks.map((t) => (
            <div
              key={t}
              aria-hidden="true"
              className="absolute inset-x-0 h-px bg-line"
              style={{ top: `${y(t)}%` }}
            >
              <span className="absolute -left-8 w-6 -translate-y-1/2 text-right text-caption text-ink-muted tabular-nums">
                {t}
              </span>
            </div>
          ))}

          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            {SERIES.map((s) => (
              <polyline
                key={s.key}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                points={data.map((d, i) => `${x(i)},${y(d[s.key])}`).join(" ")}
              />
            ))}
          </svg>

          {point && active !== null ? (
            <div
              aria-hidden="true"
              className="absolute inset-y-0 w-px bg-ink/35"
              style={{ left: `${x(active)}%` }}
            />
          ) : null}

          {SERIES.map((s) => {
            const i = active ?? last;
            return (
              <span
                key={s.key}
                aria-hidden="true"
                className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface"
                style={{ left: `${x(i)}%`, top: `${y(data[i]![s.key])}%`, background: s.color }}
              />
            );
          })}

          {ends.map((e) => (
            <span
              key={e.key}
              aria-hidden="true"
              className={cn(
                "absolute left-full ml-2.5 -translate-y-1/2 text-small font-bold whitespace-nowrap text-ink tabular-nums transition-opacity duration-150",
                active !== null && active !== last && "opacity-40",
              )}
              style={{ top: e.top }}
            >
              {/* The series is named, so the two ends never rest on colour alone. */}
              <span className="text-caption font-normal text-ink-muted">{e.name} </span>
              {e.value}
            </span>
          ))}

          {data.map((d, i) => (
            <span
              key={d.label}
              aria-hidden="true"
              className={cn(
                "absolute top-full mt-2 -translate-x-1/2 text-caption whitespace-nowrap text-ink-muted tabular-nums",
                (last - i) % 2 === 1 && "max-sm:hidden",
              )}
              style={{ left: `${x(i)}%` }}
            >
              {d.label}
            </span>
          ))}

          {point && active !== null ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-control border border-line bg-surface px-3 py-2 shadow-float"
              style={
                active > last / 2
                  ? { right: `calc(${100 - x(active)}% + 12px)` }
                  : { left: `calc(${x(active)}% + 12px)` }
              }
            >
              <p className="text-caption text-ink-muted">Week of {point.label}</p>
              {SERIES.map((s) => (
                <p key={s.key} className="mt-1 flex items-center gap-2 text-small">
                  <span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />
                  <b className="font-bold text-ink tabular-nums">{point[s.key]}</b>
                  <span className="text-ink-muted">{s.name.toLowerCase()}</span>
                </p>
              ))}
            </div>
          ) : null}

          <div
            role="group"
            tabIndex={0}
            aria-label={`${caption}. Use the left and right arrow keys to read each week.`}
            aria-describedby={`${id}-live`}
            className="absolute inset-0 cursor-crosshair rounded-control touch-pan-y"
            onPointerMove={(e) => setActive(indexFromPointer(e))}
            onPointerDown={(e) => setActive(indexFromPointer(e))}
            onPointerLeave={(e) => {
              if (document.activeElement !== e.currentTarget) setActive(null);
            }}
            onFocus={() => setActive((i) => i ?? last)}
            onBlur={() => setActive(null)}
            onKeyDown={onKeyDown}
          />
        </div>
        <p id={`${id}-live`} aria-live="polite" className="sr-only">
          {point
            ? `Week of ${point.label}: ${point.submitted} submitted, ${point.completed} completed.`
            : ""}
        </p>
      </div>

      <figcaption className="text-caption text-ink-muted">{caption}</figcaption>

      <div id={`${id}-table`} hidden={!showTable}>
        <table className="w-full max-w-md border-collapse text-small">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="border-b border-line py-2 text-left font-semibold text-ink-muted"
              >
                Week of
              </th>
              <th
                scope="col"
                className="border-b border-line py-2 text-right font-semibold text-ink-muted"
              >
                Submitted
              </th>
              <th
                scope="col"
                className="border-b border-line py-2 text-right font-semibold text-ink-muted"
              >
                Completed
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label}>
                <th scope="row" className="border-b border-line py-1.5 text-left font-normal">
                  {d.label}
                </th>
                <td className="border-b border-line py-1.5 text-right tabular-nums">
                  {d.submitted}
                </td>
                <td className="border-b border-line py-1.5 text-right tabular-nums">
                  {d.completed}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
