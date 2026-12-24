// @ts-nocheck -- throwaway e2e proof: GitHub refused and back under the pull request list
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as P from "node:path"; import { it } from "vite-plus/test"; import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts";
const L = D.LABEL, CUT = "/tmp/gh-cut";
it("refused github", async () => {
  D.os(); const root = D.tmp("pr"), proj = P.join(root, "project"); const f = P.join(D.repo, "scripts/metrics/core/forge.ts"); let s = FS.readFileSync(f, "utf8");
  const r = (a, b) => { if (s.split(a).length !== 2) throw new Error("anchor " + a); s = s.replace(a, () => b); };
  r('const HOST = "bench.test";', 'const HOST = "github.bench.test";'); r('        case "PullRequestSearch":\n', '        case "PullRequestSearch":\n        case "PullRequestSearchWithStacks":\n        case "PullRequestSearchLegacy":\n'); r('        case "PullRequestList":\n', '        case "PullRequestList":\n        case "PullRequestListLegacy":\n'); r("      latestReviews: { nodes: [] },", "      latestReviews: { nodes: [] },\n      latestOpinionatedReviews: { nodes: [] },"); r('import * as NodeNet from "node:net";', 'import * as NodeNet from "node:net";\nimport { existsSync } from "node:fs";');
  r('  proxy.on("connect", (', `  let refusedPort = 0;
  setInterval(() => {
    const cut = existsSync("${CUT}");
    if (cut && refusedPort === 0) { const address = proxy.address(); if (typeof address !== "object" || address === null) return; refusedPort = address.port; for (const socket of tunnels) socket.destroy(); proxy.close(); proxy.closeAllConnections(); }
    else if (!cut && refusedPort !== 0) { proxy.listen(refusedPort, "127.0.0.1"); refusedPort = 0; }
  }, 100).unref();
  proxy.on("connect", (`); FS.writeFileSync(f, s);
  D.build(L); let fo = ""; const fake = CP.spawn(process.execPath, ["scripts/dev-fake-github.ts", proj], { cwd: D.repo, env: D.cleanEnv(), stdio: ["ignore", "pipe", "pipe"] }); for (const x of [fake.stdout, fake.stderr]) x.on("data", (d) => (fo += d));
  let a;
  try {
    await D.until(() => FS.existsSync(proj + ".env") && FS.readFileSync(proj + ".env", "utf8").includes("no_proxy"), 60_000, "fake github " + fo.slice(-1500)); const env = Object.fromEntries([...FS.readFileSync(proj + ".env", "utf8").matchAll(/^export (\w+)='(.*)'$/gm)].map((m) => [m[1], m[2]])); env.SSL_CERT_FILE = env.NODE_EXTRA_CA_CERTS;
    const probe = () => { const c = CP.spawnSync("curl", ["-s", "-m", "5", "-k", "-x", env.HTTPS_PROXY, "-o", "/dev/null", "-w", "%{http_code} %{errormsg}", "https://github.bench.test/api/v3/user"], { encoding: "utf8" }); return c.stdout.trim(); };
    out(`${L} github answers: ${probe()}`); a = await D.launch(P.join(root, "app"), {}, env); const { page: p } = a; p.setDefaultTimeout(15_000); D.addProject(a.home, proj); await a.onboarded(); const skip = p.getByRole("button", { name: /^Start( without an agent)?$/ }).last(); if (await skip.isVisible().catch(() => false)) { await skip.click(); await sleep(1500); }
    const text = async () => { const t = (await p.locator("body").innerText()).replace(/\s*\n+\s*/g, " | "); const i = t.indexOf("| All |"); return t.slice(i < 0 ? 0 : i).slice(0, 700); };
    const pick = async (name) => { await p.getByRole("button", { name: "Filters" }).first().click(); await sleep(400); await p.getByRole("menuitem", { name: /^(State|Status)/ }).first().click(); await sleep(400); await p.getByRole("menuitemradio", { name }).or(p.getByRole("menuitemcheckbox", { name })).first().click(); await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); };
    const again = p.getByRole("button", { name: /Check again|Retry/ });
    await D.part(p, "one-project", async () => {
      await a.go("#/pull-requests"); await p.getByText("Bench change 1").first().waitFor({ timeout: 40_000 }); out(`${L} 1 connected: ${await text()}`); await D.shot(p, "1-connected");
      FS.writeFileSync(CUT, "1"); await sleep(500); out(`${L} github cut: ${probe()}`); const t = Date.now(); await pick(/^Closed/); await again.waitFor({ timeout: 40_000 }); await sleep(800); out(`${L} RESULT 2 cut, Closed after ${Date.now() - t} ms: ${await text()}`); await D.shot(p, "2-cut");
      await again.click(); await sleep(2500); out(`${L} RESULT 3 cut, Check again: ${await text()}`); await D.shot(p, "3-cut-again");
      FS.rmSync(CUT); await sleep(1000); out(`${L} github back: ${probe()}`); for (let i = 1; i <= 4; i++) { await again.click(); await sleep(2500); const x = await text(); out(`${L} RESULT 4 back, click ${i}: ${x}`); if (!/could not/i.test(x)) break; } await D.shot(p, "4-back");
      await pick(/^Open/); await p.getByText("Bench change 1").first().waitFor(); out(`${L} RESULT 5 Open rows back: ${await text()}`); await D.shot(p, "5-open"); });
    FS.rmSync(CUT, { force: true });
    await D.part(p, "two-projects", async () => {
      const two = P.join(root, "second"); D.sh("cp", ["-R", proj, two]); D.sh("git", ["remote", "set-url", "origin", "https://github.bench.test/bench/second.git"], { cwd: two }); D.addProject(a.home, two); await sleep(2000); await p.reload(); await sleep(3000); await a.go("#/pull-requests"); await p.getByText("Bench change 1").first().waitFor({ timeout: 40_000 }); out(`${L} 6 two projects connected: ${await text()}`);
      FS.writeFileSync(CUT, "1"); await sleep(500); await pick(/^Merged/); await again.waitFor({ timeout: 40_000 }); await sleep(800); out(`${L} RESULT 7 both cut: ${await text()}`); await D.shot(p, "7-two-cut");
      await p.getByPlaceholder(/Search pull requests/).fill("zeppelin"); await p.getByRole("button", { name: "Clear search" }).waitFor(); await sleep(3000); out(`${L} RESULT 8 search while cut: ${await text()}`); await D.shot(p, "8-search"); });
    out(`${L} done`);
  } catch (e) { out(`${L} fake said ${fo.slice(-900)}`); throw e; } finally { FS.rmSync(CUT, { force: true }); await a?.close(); fake.kill(); }
}, 1_200_000);
