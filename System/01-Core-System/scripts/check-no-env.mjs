// Pre-commit guard: refuse to commit environment files (they hold passwords).
import { execFileSync } from "node:child_process";

const staged = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR"], {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);

const blocked = staged.filter((file) => {
  const name = file.split("/").pop() ?? "";
  return (name === ".env" || name.startsWith(".env.")) && name !== ".env.example";
});

for (const file of blocked) {
  console.error(`Refusing to commit ${file}: environment files must not be committed.`);
}

process.exit(blocked.length > 0 ? 1 : 0);
