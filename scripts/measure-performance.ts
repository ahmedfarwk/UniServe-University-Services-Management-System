/**
 * Measures UniServe's production build on the dedicated test database (never the main one).
 * Run `npm run build` first, then: `npx tsx scripts/measure-performance.ts [label]`.
 *
 * It rebuilds and seeds uniserve_test with the end-to-end data (a few hundred requests and
 * accounts), starts `next start` on port 3300, and for a student, a staff member and an admin:
 * times signing in, each main page (first visit, then the median of five reloads), and
 * moving between pages by the navigation links; records the JavaScript each page downloads,
 * and the server's memory and CPU time. Results go to stdout and to docs/performance/<label>.json.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

import { chromium, type Page } from "@playwright/test";

import { accountsFor } from "../tests/e2e/accounts";
import globalSetup from "../tests/e2e/global-setup";

const PORT = 3300;
const BASE = `http://localhost:${PORT}`;
const REPEATS = 5;
const label = process.argv[2] ?? "run";

type PageTiming = { path: string; firstMs: number; medianMs: number; ttfbMs: number; jsKB: number };

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

async function timeLoad(page: Page, path: string): Promise<{ ms: number; ttfb: number }> {
  const t = performance.now();
  await page.goto(BASE + path, { waitUntil: "load" });
  // The page is ready when its main content (not a loading skeleton) is on screen.
  await page.waitForFunction(
    () => !document.querySelector("main [aria-busy='true'], main .animate-pulse"),
  );
  const ms = performance.now() - t;
  const ttfb = await page.evaluate(() => {
    const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return n.responseStart - n.requestStart;
  });
  return { ms, ttfb };
}

async function jsKB(page: Page, path: string): Promise<number> {
  const context = await page.context().browser()!.newContext();
  await context.addCookies(await page.context().cookies());
  const fresh = await context.newPage();
  let bytes = 0;
  fresh.on("response", async (r) => {
    if (r.request().resourceType() === "script")
      bytes += (await r.body().catch(() => Buffer.alloc(0))).length;
  });
  await fresh.goto(BASE + path, { waitUntil: "load" });
  await fresh.waitForTimeout(300);
  await context.close();
  return Math.round(bytes / 1024);
}

async function signIn(page: Page, as: "student" | "staff", identifier: string, password: string) {
  await page.goto(`${BASE}/login${as === "staff" ? "?as=staff" : ""}`);
  const panel = page.getByRole("tabpanel");
  await panel
    .getByLabel(as === "staff" ? "Username" : "Student code", { exact: true })
    .fill(identifier);
  await panel.getByLabel("Password", { exact: true }).fill(password);
  const t = performance.now();
  await panel.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.waitForLoadState("load");
  return Math.round(performance.now() - t);
}

async function navigate(page: Page, links: string[]): Promise<number[]> {
  const out: number[] = [];
  for (const name of links) {
    const before = page.url();
    const t = performance.now();
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: new RegExp(`^${name}`) })
      .click();
    await page.waitForURL((u) => u.href !== before);
    await page.waitForFunction(
      () => !document.querySelector("main [aria-busy='true'], main .animate-pulse"),
    );
    out.push(Math.round(performance.now() - t));
  }
  return out;
}

async function serverStats(): Promise<{ workingSetMB: number; cpuSeconds: number }> {
  const ps = `$p = (Get-NetTCPConnection -LocalPort ${PORT} -State Listen).OwningProcess; $x = Get-Process -Id $p; "{0} {1}" -f [Math]::Round($x.WorkingSet64/1MB), [Math]::Round($x.TotalProcessorTime.TotalSeconds,1)`;
  const text = await new Promise<string>((resolve) => {
    const c = spawn("powershell", ["-NoProfile", "-Command", ps]);
    let s = "";
    c.stdout.on("data", (d) => (s += d));
    c.on("close", () => resolve(s.trim()));
  });
  const [mb, cpu] = text.split(" ").map(Number);
  return { workingSetMB: mb!, cpuSeconds: cpu! };
}

async function main() {
  await globalSetup(); // rebuilds and seeds uniserve_test; sets E2E_PASSWORD
  const password = process.env.E2E_PASSWORD!;
  const server = spawn("npx", ["next", "start", "--port", String(PORT)], {
    shell: true,
    env: { ...process.env, NODE_ENV: "production", DATABASE_URL: process.env.DATABASE_URL_TEST },
    stdio: "ignore",
  });
  for (let i = 0; i < 60; i += 1) {
    if (
      await fetch(`${BASE}/login`)
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const idle = await serverStats();
  const browser = await chromium.launch();
  const a = accountsFor("desktop");
  const results: Record<string, unknown> = { label, idle };
  try {
    const roles = [
      {
        role: "student",
        as: "student" as const,
        id: a.home.busy.code,
        pages: ["/home", "/services", "/requests", "/notifications"],
        nav: ["Services", "My requests", "Notifications", "Home"],
      },
      {
        role: "staff",
        as: "staff" as const,
        id: a.staff.username,
        pages: ["/queue", "/queue?tab=mine", "/notifications"],
        nav: ["Notifications", "Queue"],
      },
      {
        role: "admin",
        as: "staff" as const,
        id: a.admin.username,
        pages: [
          "/admin",
          "/admin/requests",
          "/admin/requests?status=all&q=printer",
          "/admin/requests?status=all&sort=updated&page=2",
          "/admin/users",
          "/admin/services",
        ],
        nav: ["All requests", "Services", "Users", "Overview"],
      },
    ];
    for (const r of roles) {
      const context = await browser.newContext();
      const page = await context.newPage();
      const signInMs = await signIn(page, r.as, r.id, password);
      if (r.role === "student") {
        await page.goto(`${BASE}/requests`);
        const href = await page
          .locator("main a[href^='/requests/REQ-']")
          .first()
          .getAttribute("href");
        if (href) r.pages.push(href);
      }
      const pages: PageTiming[] = [];
      for (const path of r.pages) {
        const first = await timeLoad(page, path);
        const again: number[] = [];
        const ttfbs: number[] = [];
        for (let i = 0; i < REPEATS; i += 1) {
          const t = await timeLoad(page, path);
          again.push(t.ms);
          ttfbs.push(t.ttfb);
        }
        pages.push({
          path,
          firstMs: Math.round(first.ms),
          medianMs: Math.round(median(again)),
          ttfbMs: Math.round(median(ttfbs)),
          jsKB: await jsKB(page, path),
        });
      }
      await page.goto(BASE + r.pages[0]);
      const navMs = await navigate(page, r.nav);
      results[r.role] = {
        signInMs,
        pages,
        navigation: Object.fromEntries(r.nav.map((n, i) => [n, navMs[i]])),
      };
      await context.close();
    }
    results.afterRun = await serverStats();
  } finally {
    await browser.close();
    const pid = await new Promise<string>((resolve) => {
      const c = spawn("powershell", [
        "-NoProfile",
        "-Command",
        `(Get-NetTCPConnection -LocalPort ${PORT} -State Listen).OwningProcess`,
      ]);
      let s = "";
      c.stdout.on("data", (d) => (s += d));
      c.on("close", () => resolve(s.trim()));
    });
    if (pid)
      spawn("powershell", ["-NoProfile", "-Command", `Stop-Process -Id ${pid} -Confirm:$false`]);
    server.kill();
  }
  mkdirSync("docs/performance", { recursive: true });
  writeFileSync(`docs/performance/${label}.json`, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
