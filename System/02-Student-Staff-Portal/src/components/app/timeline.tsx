import { cn } from "@/lib/utils";
import { ArrowRightLeft, FilePlus2, MessageSquare, UserRoundCheck, UserRoundX } from "lucide-react";

import type { RequestStatus } from "@/lib/domain/status";
import { formatDay, formatTime } from "@/lib/format";

import { StatusBadge } from "./status-badge";

export type TimelineEvent =
  | { id: string; kind: "created"; at: string; actor: string }
  | { id: string; kind: "status"; at: string; actor: string; to: RequestStatus; note?: string }
  | { id: string; kind: "assigned"; at: string; actor: string; assignee: string }
  | { id: string; kind: "unassigned"; at: string; actor: string; assignee: string }
  | { id: string; kind: "comment"; at: string; actor: string; role?: string; text: string };

const ICONS = {
  created: FilePlus2,
  status: ArrowRightLeft,
  assigned: UserRoundCheck,
  unassigned: UserRoundX,
  comment: MessageSquare,
} as const;

function EventBody({ event }: { event: TimelineEvent }) {
  switch (event.kind) {
    case "created":
      return (
        <p>
          <b className="font-semibold">{event.actor}</b> submitted the request
        </p>
      );
    case "status":
      return (
        <div className="flex flex-col items-start gap-1.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              <b className="font-semibold">{event.actor}</b> changed the status to
            </span>
            <StatusBadge status={event.to} />
          </p>
          {event.note ? (
            <p className="rounded-control border border-line bg-paper px-3 py-2 break-words text-ink">
              {event.note}
            </p>
          ) : null}
        </div>
      );
    case "assigned":
      return event.actor === event.assignee ? (
        <p>
          <b className="font-semibold">{event.actor}</b> took the request
        </p>
      ) : (
        <p>
          <b className="font-semibold">{event.actor}</b> assigned it to{" "}
          <b className="font-semibold">{event.assignee}</b>
        </p>
      );
    case "unassigned":
      return (
        <p>
          <b className="font-semibold">{event.actor}</b> removed{" "}
          <b className="font-semibold">{event.assignee}</b>
        </p>
      );
    case "comment":
      return (
        <div className="flex flex-col gap-1.5">
          <p>
            <b className="font-semibold">{event.actor}</b>{" "}
            {event.role ? <span className="text-ink-muted">({event.role}) </span> : null}
            commented
          </p>
          <p className="rounded-control border border-line bg-paper px-3 py-2.5 break-words whitespace-pre-line text-ink">
            {event.text}
          </p>
        </div>
      );
  }
}

/** The request's history, grouped by day, oldest first. */
export function Timeline({
  events,
  idBase = "timeline",
}: {
  events: TimelineEvent[];
  idBase?: string;
}) {
  const days = new Map<string, TimelineEvent[]>();
  for (const event of events) {
    const day = formatDay(event.at);
    days.set(day, [...(days.get(day) ?? []), event]);
  }

  return (
    <div className="flex flex-col gap-6">
      {[...days].map(([day, dayEvents], dayIndex) => (
        <section key={day} aria-labelledby={`${idBase}-day-${dayIndex}`}>
          <h3
            id={`${idBase}-day-${dayIndex}`}
            className="mb-3 text-caption font-semibold text-ink-muted"
          >
            {day}
          </h3>
          <ol className="flex flex-col">
            {dayEvents.map((event, i) => {
              const Icon = ICONS[event.kind];
              return (
                <li
                  key={event.id}
                  id={`event-${event.id}`}
                  className="relative flex scroll-mt-28 gap-3 pb-5 last:pb-0"
                >
                  {i < dayEvents.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="absolute top-9 bottom-1 left-[17px] w-px bg-line"
                    />
                  ) : null}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink-muted",
                      event.kind === "comment" && "border-petrol-100 bg-petrol-50 text-petrol-700",
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1 pt-1.5 text-small text-ink">
                    <EventBody event={event} />
                    <p className="mt-1 text-caption text-ink-muted tabular-nums">
                      <time dateTime={event.at}>{formatTime(event.at)}</time>
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
