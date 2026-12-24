// @ts-nocheck -- throwaway e2e proof: pull request list while GitHub refuses connections, Windows desktop app
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as P from "node:path"; import { it } from "vite-plus/test";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as W from "./e2eWs.ts";
const L = K.LABEL, GITBIN = "C:\\Program Files\\Git\\usr\\bin";
it("pull request list without GitHub", async () => {
  D.os(); W.dropGitEnv(); D.build(L); const root = K.tmp("prs"), cutF = P.join(root, "cut"), dir = P.join(root, "project"), f = P.join(D.repo, "scripts/metrics/core/forge.ts");
  let s = FS.readFileSync(f, "utf8").replaceAll("\r\n", "\n"); const r = (a, b) => { if (s.split(a).length !== 2) throw new Error("anchor " + a); s = s.replace(a, () => b); };
  r('const HOST = "bench.test";', 'const HOST = "github.bench.test";'); r('        case "PullRequestSearch":\n', '        case "PullRequestSearch":\n        case "PullRequestSearchWithStacks":\n        case "PullRequestSearchLegacy":\n'); r('        case "PullRequestList":\n', '        case "PullRequestList":\n        case "PullRequestListLegacy":\n'); r("      latestReviews: { nodes: [] },", "      latestReviews: { nodes: [] },\n      latestOpinionatedReviews: { nodes: [] },"); r('import * as NodeNet from "node:net";', 'import * as NodeNet from "node:net";\nimport { existsSync } from "node:fs";');
  r('  proxy.on("connect", (request', `  let refusedPort = 0;\n  setInterval(() => { const cut = existsSync(process.env.E2E_CUT!); if (cut && refusedPort === 0) { const a = proxy.address(); if (typeof a !== "object" || a === null) return; refusedPort = a.port; for (const x of tunnels) x.destroy(); proxy.close(); proxy.closeAllConnections(); } else if (!cut && refusedPort !== 0) { proxy.listen(refusedPort, "127.0.0.1"); refusedPort = 0; } }, 100).unref();\n  proxy.on("connect", (request`); FS.writeFileSync(f, s);
  const git = { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.sslBackend", GIT_CONFIG_VALUE_0: "openssl" }, PATH = `${process.env.PATH ?? process.env.Path};${GITBIN}`; let fl = "";
  const fake = CP.spawn(process.execPath, ["scripts/dev-fake-github.ts", dir], { cwd: D.repo, env: D.cleanEnv({ ...git, PATH, E2E_CUT: cutF, OPENSSL_CONF: "C:\\Program Files\\Git\\usr\\ssl\\openssl.cnf" }), stdio: ["ignore", "pipe", "pipe"] }); for (const x of [fake.stdout, fake.stderr]) x.on("data", (d) => (fl += d));
  let a; try {
    await K.until(() => FS.existsSync(`${dir}.env`) && /is up/.test(fl), 60_000, "fake host").catch((e) => { throw new Error(`${e.message} ${fl.slice(-2500)}`); });
    const env = Object.fromEntries([...FS.readFileSync(`${dir}.env`, "utf8").matchAll(/^export (\w+)='(.*)'$/gm)].map((m) => [m[1], m[2]])); out(`${L} trusted ${CP.spawnSync("certutil", ["-addstore", "-f", "Root", env.NODE_EXTRA_CA_CERTS]).status}`);
    const gh = () => { const x = CP.spawnSync("gh", ["api", "user", "--jq", ".login"], { encoding: "utf8", env: D.cleanEnv({ ...env, ...git }) }); return `${x.status} ${(x.stdout + x.stderr).trim().slice(0, 200)}`; };
    const cut = async (on) => { on ? FS.writeFileSync(cutF, "1") : FS.rmSync(cutF, { force: true }); await sleep(700); out(`${L} GitHub ${on ? "cut" : "back"}: gh says ${gh()}`); }; await cut(false);
    a = await K.launch(root, { providerInstances: D.acp() }, { ...env, ...git }); const { page } = a; page.setDefaultTimeout(15_000); D.addProject(a.home, dir); await a.onboarded(); await K.size(a, 1280, 820); const b = page.getByRole("button", { name: /^Start( without an agent)?$/ }).last(); if (await b.isVisible().catch(() => false)) { await b.click(); await sleep(2000); }
    const main = async () => { const t = (await K.text(page)).replace(/\s*\n+\s*/g, " | "); return t.slice(Math.max(0, t.lastIndexOf("| All |"))).slice(0, 700); }, say = async (n) => { out(`${L} RESULT ${n}: ${await main()}`); await K.shot(page, n); };
    const pick = async (n) => { await page.getByRole("button", { name: "Filters" }).first().click(); await sleep(500); await page.getByRole("menuitem", { name: /^(State|Status)/ }).first().click(); await sleep(500); const re = new RegExp("^" + n); await page.getByRole("menuitemradio", { name: re }).or(page.getByRole("menuitemcheckbox", { name: re })).first().click(); await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); };
    const again = () => page.getByRole("button", { name: /Check again|Retry/ }).first();
    await K.part(page, "walk", async () => {
      await a.go("#/pull-requests"); await page.getByText("Bench change 1").first().waitFor({ timeout: 40_000 }); await sleep(1000); await say("1-connected");
      await cut(true); await pick("Closed"); await again().waitFor({ timeout: 40_000 }); await sleep(1200); await say("2-cut-closed");
      await again().click(); await sleep(4000); await say("3-cut-check-again");
      const q = page.getByPlaceholder(/Search pull requests/); await q.fill("zeppelin"); await sleep(6000); await say("4-cut-search"); await q.fill(""); await sleep(2500);
      await cut(false); for (let i = 0; i < 4; i++) { await again().click(); await sleep(3500); if (!/could not/i.test(await main())) break; } await say("5-back-closed-really-empty");
      await q.fill("zeppelin"); await sleep(5000); await say("6-back-search-no-match"); await q.fill(""); await sleep(2000);
      await pick("Open"); await page.getByText("Bench change 1").first().waitFor(); await sleep(800); await say("7-back-open-rows"); });
    out(`${L} done`);
  } finally { await a?.close(); CP.spawnSync("taskkill", ["/PID", String(fake.pid), "/T", "/F"]); }
}, 1_500_000);
