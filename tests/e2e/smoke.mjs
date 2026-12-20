/**
 * Clicks through the real app in Chrome against the seeded demo data.
 *   npm run test:e2e      (builds, seeds a throwaway database, then runs this file)
 * It creates documents, so use it on demo data only.
 */
import puppeteer from "puppeteer-core";
import { existsSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3100", OUT = process.env.OUT ?? "./shots", PW = process.env.SEED_PASSWORD ?? "Jinsi@12345";
const exe = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: exe, headless: true });
const problems = [];
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) problems.push(m); };

async function as(who) {
  const ctx = await browser.createBrowserContext(), page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on("pageerror", (e) => problems.push(`${who} pageerror ${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("403") && problems.push(`${who} console ${page.url()}: ${m.text()}`));
  page.on("response", (r) => r.status() >= 500 && problems.push(`${r.status()} ${r.url()}`));
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("[name=email]", `${who}@jinsi.local`);
  await page.type("[name=password]", PW);
  await page.waitForSelector("button[type=submit]:enabled");
  await page.click("button[type=submit]");
  await page.waitForSelector("aside", { timeout: 20000 });
  await page.waitForNetworkIdle();
  const p = {
    page, go: (u) => page.goto(u.startsWith("http") ? u : BASE + u, { waitUntil: "networkidle0" }),
    shot: (n, full = true) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: full }),
    text: () => page.evaluate(() => document.body.innerText),
    click: (label) => page.evaluate((l) => { const el = [...document.querySelectorAll("main a, main button")].find((x) => x.textContent.includes(l)); if (!el) throw new Error("no link: " + l); el.click(); }, label),
    /** open a workflow dialog, fill it, submit, wait for it to close */
    act: async (label, fill) => {
      await page.evaluate((l) => [...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === l && !b.closest("dialog"))?.click(), label);
      await page.waitForSelector("dialog[open]", { timeout: 5000 });
      await fill?.();
      await page.click("dialog[open] button[type=submit]");
      await page.waitForFunction(() => !document.querySelector("dialog[open]"), { timeout: 10000 });
      await page.waitForNetworkIdle();
    },
    /** choose from a searchable dropdown */
    pick: async (n, q) => { const t = await page.$$("tbody button[aria-haspopup=dialog]"); await t[n].click(); await page.waitForSelector("[role=combobox]"); await page.type("[role=combobox]", q); await page.keyboard.press("Enter"); await page.waitForSelector("[role=combobox]", { hidden: true }); },
    set: async (label, v) => { const h = await page.waitForSelector(`tbody input[aria-label^="${label}"]`); await h.focus(); await h.evaluate((e) => e.select?.()); await h.type(v); },
    field: async (label, v) => { const h = await page.waitForFunction((l) => [...document.querySelectorAll("form label")].find((x) => x.textContent.startsWith(l))?.querySelector("input,select"), { timeout: 8000 }, label); await h.focus(); await h.evaluate((e) => e.select?.()); await h.type(v); },
    set2: async (label, v) => { const h = await page.waitForSelector(`form input[aria-label="${label}"]`); await h.focus(); await h.type(v); await page.keyboard.press("Tab"); },
    save: async () => { await Promise.all([page.waitForFunction(() => !/\/(new|edit)$/.test(location.pathname), { timeout: 15000 }), page.click("form button[type=submit]")]); await page.waitForNetworkIdle(); return page.url().replace(BASE, ""); },
  };
  return p;
}

const store = await as("store"), staff = await as("staff"), rec = await as("recommend"), app = await as("approve"), fin = await as("finance"), admin = await as("admin");

// ---- खर्च हुने, end to end through the screens ----
await staff.go("/kharcha/maag/new");
await staff.field("प्रयोजन", "तालिम सामग्री");
await staff.pick(0, "कागज");
await staff.set("परिमाण", "५०"); // Devanagari digits must work
await staff.shot("form-maag");
const maag = await staff.save();
ok(/\/kharcha\/maag\/\w+$/.test(maag), "requester creates a requisition with Devanagari digits");

await store.go(maag);
await store.act("मौज्दात जाँच", async () => { await store.page.click("dialog[open] input[type=radio]:nth-of-type(1)"); });
await rec.go(maag); await rec.act("सिफारिस गर्नुहोस्");
await app.go(maag); await app.act("स्वीकृत गर्नुहोस्");
ok((await app.text()).includes("स्वीकृत"), "requisition checked, recommended and approved");

await store.go(maag);
ok((await store.text()).includes("खरिद आदेश बनाउनुहोस्"), "market purchase offers a purchase order");
await store.click("खरिद आदेश बनाउनुहोस्");
await store.page.waitForSelector("[aria-label^='दर']", { timeout: 8000 }).catch(async (e) => { await store.shot("debug"); console.log(store.page.url()); throw e; });
await store.set("दर", "500");
await store.field("व्यक्ति/फर्म", "हिमाल स्टेसनर्स एण्ड सप्लायर्स");
await store.field("बजेट उपशीर्षक", "80101"); await store.field("खर्च शीर्षक", "22311");
ok((await store.text()).includes("२८,२५०.००"), "live total shows 25,000 + 13% VAT = 28,250");
await store.shot("form-kharid");
const po = await store.save();
await rec.go(po); await rec.act("सिफारिस गर्नुहोस्");
await app.go(po);
ok(!(await app.text()).includes("स्वीकृत गर्नुहोस्") || (await app.text()).includes("बजेट पुष्टि बाँकी"), "purchase order waits for finance");
await fin.go(po); await fin.act("बजेट पुष्टि गर्नुहोस्");
await app.go(po); await app.act("स्वीकृत गर्नुहोस्");

await store.go(po); await store.click("दाखिला गर्नुहोस्");
await store.page.waitForSelector("[aria-label^='दर']");
await store.field("बिल नं.", "99");
await store.shot("form-dakhila");
const rc = await store.save();
await rec.go(rc); await rec.act("सिफारिस गर्नुहोस्");
await app.go(rc); await app.act("स्वीकृत गर्नुहोस्");

await store.go(maag); await store.click("खर्च निकासा गर्नुहोस्");
await store.page.waitForSelector("[aria-label^='परिमाण']");
await store.set("परिमाण", "999");
ok((await store.text()).includes("मौज्दात अपुग"), "form warns when quantity exceeds stock");
await store.page.click("form button[type=submit]"); await store.page.waitForSelector("[role=alert]");
ok(/माग फाराम अनुसार बाँकी|मौज्दात अपुग/.test(await store.page.$eval("[role=alert]", (e) => e.innerText)), "server refuses it with a Nepali message");
await store.shot("form-error");
await store.set("परिमाण", "50");
const is = await store.save();
await rec.go(is); await rec.act("सिफारिस गर्नुहोस्");
await app.go(is); await app.act("स्वीकृत गर्नुहोस्");
await app.shot("doc-nikasa");
const led = await app.page.evaluate(async () => { const r = await fetch("/kharcha/khata"); const d = new DOMParser().parseFromString(await r.text(), "text/html"); return [...d.querySelectorAll("main a")].find((a) => a.textContent.includes("कागज"))?.getAttribute("href"); });
await app.go(led); await app.shot("ledger-407");
// 10 opening + 50 (542.40+…) + 50 − 15 − 50 = 45
ok((await app.text()).includes("४५"), "ledger balance after the cycle is 45 reams");
const href = await app.page.evaluate(() => [...document.querySelectorAll(".ledger a")].at(-1)?.getAttribute("href"));
ok(href === is, "last ledger row links to the issue form");

// ---- reversal ----
await app.go(is); await app.act("उल्टो प्रविष्टि", async () => { await app.page.type("dialog[open] textarea", "परीक्षण"); });
await app.shot("doc-reversed"); await app.go(led); await app.shot("ledger-407-reversed");
ok((await app.text()).includes("९५"), "reversal brings the balance back to 95");

// ---- every page, plus access control ----
const pages = { home: "/", khapne: "/khapne", kharcha: "/kharcha", list: "/kharcha/dakhila", items: "/items", assets: "/assets", reports: "/reports", summary: "/reports/stock-summary", register: "/reports/asset-register", issues: "/reports/issues", low: "/reports/low-stock", pending: "/reports/pending", inspection: "/inspection", khata8: "/khapne/khata", account: "/account" };
for (const [n, u] of Object.entries(pages)) { const r = await store.go(u); ok(r.status() === 200, `page ${u}`); await store.shot(`page-${n}`); }
for (const u of ["/settings", "/users", "/audit", "/items/new", "/users/new"]) { const r = await admin.go(u); ok(r.status() === 200 && admin.page.url().endsWith(u), `admin ${u}`); await admin.shot(`admin${u.replaceAll("/", "-")}`); }
for (const u of ["/settings", "/users", "/audit"]) { await store.go(u); ok(!store.page.url().endsWith(u), `storekeeper is kept out of ${u}`); }
await staff.go("/kharcha/dakhila"); ok(!staff.page.url().includes("dakhila"), "requester is kept out of receipts");
await staff.go("/reports"); ok(!staff.page.url().endsWith("reports"), "requester is kept out of reports");
ok((await staff.page.evaluate(() => fetch("/api/export/stock-summary").then((r) => r.status))) === 403, "requester cannot export");
const x = await store.page.evaluate((l) => Promise.all([`/api/export/stock-summary`, `/api/export/asset-register`, `/api/export/ledger?item=${l.split("/").pop()}`].map((u) => fetch(u).then(async (r) => [r.status, (await r.arrayBuffer()).byteLength]))), led);
ok(x.every(([s, b]) => s === 200 && b > 4000), `Excel exports ${JSON.stringify(x)}`);

// ---- खप्ने: custody, transfer, disposal ----
const unit = async (n) => { await store.go("/assets"); return store.page.evaluate((n) => document.querySelectorAll("main td a")[n].getAttribute("href"), n); };
const chair = await unit(0);
await store.go(chair); await store.field("जिम्मेवार", "कमला पौडेल"); await store.page.click("main form button[type=submit]");
await store.page.waitForFunction(() => document.querySelector("main ol")?.innerText.includes("कमला पौडेल"), { timeout: 8000 });
await store.shot("asset"); ok(true, "custody change is saved and shown in the history");
const out = async (slug, q, fill) => {
  await store.go(`/khapne/${slug}/new`); await fill(); await store.field("निर्णय नं.", "२५");
  await store.set2("निर्णय मिति", "२०८३-०९-०१"); await store.pick(0, q); await store.shot(`form-${slug}`);
  const u = await store.save(); await rec.go(u); await rec.act("सिफारिस गर्नुहोस्"); await app.go(u); await app.act("स्वीकृत गर्नुहोस्"); await app.shot(`paper-${slug}`); return u;
};
const tr = await out("hastantaran", "स-101-002", () => store.field("प्राप्त गर्ने", "वडा कार्यालय नं. २"));
await out("nisarga", "स-101-003", async () => { await store.page.select("form select", "WRITE_OFF"); });
await store.go("/assets"); ok(!/स-१०१-002|स-१०१-003/.test(await store.text()), "transferred and disposed units leave the register");
await store.go("/khapne/hastantaran"); ok((await store.text()).includes("वडा कार्यालय"), `transfer is listed (${tr.split("/").pop().length > 5})`);

// ---- inspection ----
await store.go("/inspection"); await store.click("निरीक्षण सुरु गर्नुहोस्");
await store.page.waitForFunction(() => /inspection\/\w+/.test(location.pathname)); await store.page.waitForNetworkIdle();
await store.click("खाता बमोजिम भर्नुहोस्"); await store.shot("inspection");

// ---- printed forms ----
const pdf = async (p, u, n) => { await p.go(u); await p.page.pdf({ path: `${OUT}/${n}.pdf`, preferCSSPageSize: true, printBackground: true }); };
const first = async (u) => { await store.go(u); return store.page.evaluate(() => [...document.querySelectorAll("main td a")].at(-1)?.getAttribute("href")); };
for (const [n, u] of [["401", "/kharcha/maag"], ["402", "/kharcha/kharid-adesh"], ["403", "/khapne/dakhila"], ["404", "/kharcha/nikasa"], ["202", "/kharcha/bhuktani"]]) { const h = await first(u); await store.go(h); await store.shot(`paper-${n}`); await pdf(store, h, `paper-${n}`); }
const laptop = await store.page.evaluate(async () => { const d = new DOMParser().parseFromString(await (await fetch("/khapne/khata")).text(), "text/html"); return [...d.querySelectorAll("main a")].find((a) => a.textContent.includes("ल्यापटप"))?.getAttribute("href"); });
await pdf(store, led, "paper-407"); await store.go(laptop); await store.shot("paper-408"); await pdf(store, laptop, "paper-408");
await store.page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await store.go("/"); await store.shot("mobile-home", false);
ok(await store.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll on a phone");

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n${[...new Set(problems)].join("\n")}` : "\nAll good.");
process.exitCode = problems.length ? 1 : 0;
