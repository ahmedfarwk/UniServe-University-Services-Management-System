import { Panel } from "./panel";

/** Signed-in landing pages say plainly what works today and what comes next. */
export function NextBuildNotice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Panel className="mt-8">
      <Panel.Body>
        <h2 className="text-section font-bold text-ink">{title}</h2>
        <div className="mt-2 max-w-[60ch] text-ink-muted">{children}</div>
      </Panel.Body>
    </Panel>
  );
}
