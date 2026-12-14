// Copies ADMIN_USERNAME and ADMIN_PASSWORD from .env.local to the Convex deployment.
// Usage: npm run env:push          (dev deployment)
//        npm run env:push -- --prod (production deployment)
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execSync } from "node:child_process";

const KEYS = ["ADMIN_USERNAME", "ADMIN_PASSWORD"];
const lines = readFileSync(".env.local", "utf8").split(/\r?\n/);
const picked = lines.filter((l) => KEYS.some((k) => l.startsWith(`${k}=`)));
const missing = KEYS.filter((k) => !picked.some((l) => l.startsWith(`${k}=`) && l.length > k.length + 1));
if (missing.length) {
  console.error(`Missing in .env.local: ${missing.join(", ")}`);
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), "sg-env-"));
const file = join(dir, ".env.admin");
try {
  writeFileSync(file, picked.join("\n") + "\n", { mode: 0o600 });
  const extra = process.argv.includes("--prod") ? ["--prod"] : [];
  execSync(`npx convex env set --force --from-file "${file}" ${extra.join(" ")}`, { stdio: "inherit" });
  console.log(`Pushed ${KEYS.join(" and ")} to Convex${extra.length ? " (production)" : ""}.`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
