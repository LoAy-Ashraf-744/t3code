// @ts-nocheck -- throwaway e2e proof: desktop app launched offline with a saved T3 Connect sign-in
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as P from "node:path"; import { it } from "vite-plus/test"; import { out, sleep, startServer, cli } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts";
const L = D.LABEL, H = import.meta.dirname, ADDR = "203.0.113.10", R = "https://relay.t3rig.test";
const sudo = (...a) => { const r = CP.spawnSync("sudo", ["-n", ...a], { encoding: "utf8" }); if (r.status) throw new Error(`sudo ${a.join(" ")}: ${r.stderr}`); return r.stdout; };
const route = () => /interface: (\S+)/.exec(CP.spawnSync("route", ["-n", "get", "default"], { encoding: "utf8" }).stdout)?.[1] ?? null;
it("offline sign-in", async () => {
  D.os(); const root = D.tmp("clerk"), RIG = P.join(root, "rig"), appRoot = P.join(root, "app"), snap = P.join(root, "snap"); FS.mkdirSync(P.join(RIG, "npm/@clerk/ui"), { recursive: true });
  const ssl = (...x) => D.sh("openssl", x, { cwd: RIG });
  ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.crt", "-days", "9", "-subj", "/CN=rig-ca"); ssl("req", "-newkey", "rsa:2048", "-nodes", "-keyout", "tls.key", "-out", "tls.csr", "-subj", "/CN=t3rig.test"); FS.writeFileSync(P.join(RIG, "san"), "subjectAltName=DNS:*.t3rig.test,DNS:t3rig.test\nextendedKeyUsage=serverAuth\n"); ssl("x509", "-req", "-in", "tls.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-days", "9", "-extfile", "san", "-out", "tls.crt");
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), n = Math.floor(Date.now() / 1e3); FS.writeFileSync(P.join(RIG, "session.jwt"), [b({ alg: "RS256", typ: "JWT", kid: "rig" }), b({ sub: "user-1", sid: "sess_1", iss: "https://clerk.t3rig.test", iat: n, nbf: n - 10, exp: n + 86400, aud: "t3-relay" }), "c2ln"].join("."));
  D.sh("bash", ["-c", 'curl -sSf --max-time 60 https://registry.npmjs.org/@clerk/ui/-/ui-1.47.5.tgz | tar xz -C "$1"', "x", P.join(RIG, "npm/@clerk/ui")]);
  const cf = P.join(RIG, "cloudflared"); FS.writeFileSync(cf, '#!/bin/sh\ncase "$*" in *version*) echo "cloudflared version 2026.12.2 (built 2026-12-02-1200 UTC)"; exit 0;; esac\nexec sleep 100000\n', { mode: 0o755 });
  const hosts = (names) => { const f = P.join(RIG, "hosts"); FS.writeFileSync(f, FS.readFileSync("/etc/hosts", "utf8") + "\n" + names.map((x) => `${ADDR} ${x}`).join("\n") + "\n"); sudo("cp", f, "/etc/hosts"); };
  hosts(["clerk", "relay", "accounts", "host"].map((x) => x + ".t3rig.test")); sudo("ifconfig", "lo0", "alias", ADDR, "255.255.255.255");
  const conf = { T3CODE_CLERK_PUBLISHABLE_KEY: "pk_live_" + Buffer.from("clerk.t3rig.test$").toString("base64"), T3CODE_CLERK_JWT_TEMPLATE: "t3-relay", T3CODE_CLERK_CLI_OAUTH_CLIENT_ID: "rig", T3CODE_RELAY_URL: R }; Object.assign(process.env, conf); FS.writeFileSync(P.join(D.repo, ".env.local"), Object.entries(conf).map(([k, v]) => `${k}=${v}\n`).join(""));
  const env = { ...conf, NODE_EXTRA_CA_CERTS: P.join(RIG, "ca.crt"), T3CODE_CLOUDFLARED_PATH: cf, RIG };
  const homeM = P.join(root, "machine", "home"); FS.mkdirSync(homeM, { recursive: true }); const m = await startServer(homeM, { ...env, T3CODE_ENVIRONMENT_LABEL: "second-machine" }); FS.writeFileSync(P.join(RIG, "hostport"), String(m.port));
  const fapi = CP.spawn("sudo", ["-n", "env", `RIG=${RIG}`, `ADDR=${ADDR}`, `FAPILOG=${RIG}/fapi.log`, process.execPath, P.join(H, "e2eFapi.mjs")], { stdio: "inherit" });
  FS.copyFileSync(P.join(H, "e2eRelayDev.txt"), P.join(D.repo, "infra/relay/relay-dev.ts")); let relayOut = ""; const relay = CP.spawn(process.execPath, ["relay-dev.ts"], { cwd: P.join(D.repo, "infra/relay"), env: D.cleanEnv({ ...env, RELAY_PUBLIC_URL: R }), stdio: ["ignore", "pipe", "pipe"] }); for (const s of [relay.stdout, relay.stderr]) s.on("data", (d) => (relayOut += d));
  const tail = (f, k) => { try { return FS.readFileSync(P.join(RIG, f), "utf8").trim().split("\n").slice(-k).join(" ; "); } catch { return "none"; } };
  let a, dev = route(); out(`${L} default route ${dev}`);
  const cut = () => { CP.spawn("sudo", ["-n", "sh", "-c", `sleep 240; ifconfig ${dev} up`], { detached: true, stdio: "ignore" }).unref(); sudo("ifconfig", "lo0", "-alias", ADDR); sudo("ifconfig", dev, "down"); };
  const restore = async () => { const t = Date.now(); sudo("ifconfig", "lo0", "alias", ADDR, "255.255.255.255"); sudo("ifconfig", dev, "up"); await D.until(() => route(), 60_000, "default route back"); return Date.now() - t; };
  try {
    await D.until(() => FS.existsSync(P.join(RIG, "relay.log")), 60_000, `relay ${relayOut.slice(-1500)}`); await sleep(1500);
    const tk = await cli(homeM, ["auth", "session", "issue", "--token-only", "--scope", "relay:configure", "--scope", "relay:write", "--scope", "relay:read"]), token = /^eyJ\S+/m.exec(tk.stdout)?.[0]; if (!token) throw new Error("token " + tk.stderr);
    const lk = CP.spawnSync(process.execPath, [P.join(H, "e2eLink.mjs"), m.origin, token], { encoding: "utf8", timeout: 60_000, env: D.cleanEnv({ RELAY_PUBLIC_URL: R, NODE_EXTRA_CA_CERTS: env.NODE_EXTRA_CA_CERTS, RIG }) }); out(`${L} link ${lk.status} ${(lk.stdout + lk.stderr).replace(/eyJ\S+/g, "TOKEN").replace(/\s+/g, " ").slice(0, 700)}`);
    const name = /https:\/\/([a-z0-9.-]+\.t3rig\.test)/.exec(lk.stdout.split("ENDPOINT")[1] ?? "")?.[1]; if (name && name !== "host.t3rig.test") hosts([name]); out(`${L} machine address ${name}`);
    D.build(L); process.env.E2E_ARGS = "--ignore-certificate-errors";
    let page; const t0 = () => ((Date.now() - T) / 1e3).toFixed(1) + "s"; let T = Date.now();
    const start = async () => { a = await D.launch(appRoot, {}, env); page = a.page; page.setDefaultTimeout(8000); T = Date.now(); };
    const stop = async () => { await a?.close(); a = null; await sleep(1500); };
    const state = () => page.evaluate(() => { const c = globalThis.Clerk; const side = [...document.querySelectorAll("button")].map((b) => b.textContent.trim()).find((t) => /T3 Connect/.test(t)); return { onLine: navigator.onLine, status: c?.status ?? null, loaded: c?.loaded ?? null, user: c?.user?.id ?? null, clientId: c?.client?.id ?? null, sidebar: side ?? null }; }).catch((e) => ({ error: String(e).slice(0, 90) }));
    const watch = async (what, secs, stopAt) => { let last = "", s; const t = Date.now(); while (Date.now() - t < secs * 1000) { s = await state(); const j = JSON.stringify(s); if (j !== last) out(`${L} ${what} +${((Date.now() - t) / 1e3).toFixed(1)}s ${j}`); last = j; if (stopAt?.(s)) return s; await sleep(400); } return s; };
    const saved = () => page.evaluate(async () => { const c = JSON.parse((await window.desktopBridge?.getConnectionCatalog?.()) ?? "null"); return c ? c.targets.map((t) => `${t._tag}:${t.label ?? ""}`).join(", ") || "none" : "no catalog"; }).catch((e) => String(e).slice(0, 100));
    const text = () => page.evaluate(() => { const t = document.body.innerText.replace(/\s+/g, " "); return t.slice(Math.max(0, t.lastIndexOf("Local environment"))).slice(0, 420); });
    const dialogs = () => page.evaluate(() => [...document.querySelectorAll("[role=dialog]")].map((d) => d.innerText.replace(/\s+/g, " ").slice(0, 80)).join(" / ") || "none");
    const token2 = () => page.evaluate(async () => !!(await window.__clerk_internal_electron?.tokenCache.getToken("__clerk_client_jwt")));
    const machines = async () => { await a.go("#/settings/connections"); await sleep(1500); await page.getByText("List", { exact: true }).first().click({ timeout: 4000 }).catch(() => {}); await sleep(1500); };
    const ready = (s) => s?.status && s.status !== "loading", user = (s) => !!s?.user;
    // one signed-in profile with the second machine saved, reused by every case
    await start(); await a.onboarded(); const skip = page.getByRole("button", { name: /^Start( without an agent)?$/ }).last(); if (await skip.isVisible().catch(() => false)) { await skip.click(); await sleep(1500); }
    await watch("seed", 30, ready); await page.evaluate(() => window.__clerk_internal_electron.tokenCache.saveToken("__clerk_client_jwt", "client-token-1")); await page.reload(); const s0 = await watch("seed signed in", 30, user); if (!user(s0)) { await D.shot(page, "seed-failed"); throw new Error("no sign-in: " + tail("fapi.log", 20)); }
    await machines(); if (!/RelayConnection|Relay/.test(await saved())) { const add = page.getByRole("button", { name: /^(Add|Connect)\b(?! (environment|project))/ }).first(); if (await add.isVisible().catch(() => false)) await add.click(); await D.until(async () => /Relay/.test(await saved()), 15_000); } await sleep(5000);
    out(`${L} SEED saved ${await saved()} | ${await text()} | dialogs ${await dialogs()}`); await D.shot(page, "0-seed"); await stop(); CP.spawnSync("cp", ["-pPR", appRoot, snap]);
    const fresh = () => { FS.rmSync(appRoot, { recursive: true, force: true }); CP.spawnSync("cp", ["-pPR", snap, appRoot]); };
    for (const c of ["offline", "late", "signedout", "online"]) {
      fresh(); out(`${L} CASE ${c}`);
      try {
        if (c === "online") { await start(); await watch("start", 30, user); await machines(); await sleep(4000); out(`${L} online saved ${await saved()} | ${await text()}`); cut(); await watch("running app cut", 15); out(`${L} route back ${await restore()} ms`); await watch("running app back", 25, (s) => user(s) && s.onLine); await sleep(9000); out(`${L} RESULT online user ${(await state()).user} dialogs ${await dialogs()} saved ${await saved()} | ${await text()}`); await D.shot(page, "online-end"); await stop(); continue; }
        if (c === "signedout") { const f = P.join(appRoot, "home/userdata/clerk/clerk-tokens.json"); out(`${L} token file there ${FS.existsSync(f)}`); FS.rmSync(f, { force: true }); }
        if (c === "late") FS.writeFileSync(P.join(RIG, "refuse"), "1");
        cut(); await start(); await watch(c + " no network", 110, ready); await sleep(1000); out(`${L} ${c} saved token on disk ${await token2()} saved ${await saved()}`); if (c === "offline") await D.shot(page, "offline-1-no-network");
        const lines = tail("fapi.log", 1e6).split(" ; ").length; out(`${L} ${c} route back ${await restore()} ms`);
        if (c === "late") { await watch("late refusing", 9, user); FS.rmSync(P.join(RIG, "refuse")); out(`${L} late sign-in server answers again`); }
        const s = await watch(c + " network back", c === "signedout" ? 15 : 35, user); out(`${L} ${c} dialogs ${await dialogs()}`); await machines(); await sleep(6000);
        out(`${L} RESULT ${c} user ${s?.user} dialogs ${await dialogs()} saved ${await saved()} | ${await text()}`); out(`${L} ${c} requests since ${tail("fapi.log", 1e6).split(" ; ").slice(lines).filter((x) => /v1\//.test(x) && !/OPTIONS/.test(x)).map((x) => x.slice(13)).join(", ").slice(0, 500)}`); await D.shot(page, `${c}-2-network-back`);
        if (!user(s) && c !== "signedout") { await sleep(20_000); out(`${L} ${c} still ${JSON.stringify(await state())}`); await page.reload(); await watch(c + " after a manual reload", 20, user); }
      } catch (e) { out(`${L} STOPPED ${c} ${String(e.stack ?? e).slice(0, 900)}`); if (a) await D.shot(a.page, `stopped-${c}`).catch(() => {}); }
      finally { FS.rmSync(P.join(RIG, "refuse"), { force: true }); if (!route()) await restore().catch(() => {}); try { sudo("ifconfig", "lo0", "alias", ADDR, "255.255.255.255"); } catch {} await stop(); }
    }
    out(`${L} done`);
  } catch (e) { out(`${L} relay said ${relayOut.slice(-900)} | ${tail("relay.log", 8)} | fapi ${tail("fapi.log", 12)}`); throw e; }
  finally { await a?.close(); relay.kill(); sudo("kill", String(fapi.pid)); await m.stop(); }
}, 1_500_000);
