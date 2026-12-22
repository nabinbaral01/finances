/**
 * Clicks through the real app in Chrome against the seeded demo data: the whole site (Lekha at /,
 * Jinsi Khata at /jinsi), signing in on the one (Lekha) login page.
 *   npm run test:e2e      (builds, seeds a throwaway database, then runs this file)
 * It creates documents, so use it on demo data only.
 */
import puppeteer from "puppeteer-core";
import { existsSync, mkdirSync } from "node:fs";

const SITE = process.env.SITE ?? "http://localhost:3100", BASE = `${SITE}/jinsi`, OUT = process.env.OUT ?? "./shots", PW = process.env.SEED_PASSWORD ?? "Jinsi@12345";
const exe = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: exe, headless: true });
const problems = [];
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) problems.push(m); };

async function as(who, lekhaOnly = false) {
  const ctx = await browser.createBrowserContext(), page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  // Requests in flight, so a stalled wait says what it is waiting for.
  // Headless Chrome now and then reports a preloaded static file (font, icon) as "pending" forever
  // although the server answered it (checked under load through the /jinsi proxy). Such a request
  // alone is let through with a note; any page or data request still open fails the test.
  const open = new Set();
  page.on("request", (r) => open.add(r)); page.on("requestfinished", (r) => open.delete(r)); page.on("requestfailed", (r) => open.delete(r));
  const idle = page.waitForNetworkIdle.bind(page), staticFile = (u) => /\/_next\/static\/|\/icon\.svg(\?|$)/.test(u);
  page.waitForNetworkIdle = (o) => idle({ timeout: 15000, ...o }).catch((e) => {
    const urls = [...open].map((r) => r.url());
    if (urls.length && urls.every(staticFile)) return console.log(`note ${who}: Chrome reports static file(s) still loading: ${urls.join(", ")}`);
    throw new Error(`${who}: ${e.message}; still open: ${urls.join(", ")}`);
  });
  page.on("pageerror", (e) => problems.push(`${who} pageerror ${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/\b40[13]\b/.test(m.text()) && problems.push(`${who} console ${page.url()}: ${m.text()}`));
  page.on("response", (r) => r.status() >= 500 && problems.push(`${r.status()} ${r.url()}`));
  // Jinsi sends a visitor who is not signed in to the one login page (Lekha's), which brings Jinsi users back.
  // The main admin and the accountant start at Lekha's own address.
  await page.goto(who === "admin" || lekhaOnly ? `${SITE}/` : `${BASE}/`);
  await page.waitForSelector("input[autocomplete=username]", { timeout: 20000 });
  await page.type("input[autocomplete=username]", who);
  await page.type("input[autocomplete=current-password]", PW);
  await page.waitForSelector("form button:enabled");
  await page.click("form button");
  if (lekhaOnly) {
    // A Lekha-only user (accountant) stays in Lekha, which shows them no way to Jinsi Khata.
    await page.waitForFunction(() => document.querySelector("header") && !document.querySelector("input[autocomplete=current-password]"), { timeout: 20000 });
    await page.waitForNetworkIdle();
    ok(!(await page.$('a[href="/jinsi/"]')), "a Lekha-only user is shown no link to Jinsi Khata");
  } else if (who === "admin") {
    // The main admin lands in Lekha, which offers the way to Jinsi Khata.
    await page.waitForSelector('a[href="/jinsi/"]', { timeout: 20000 });
    await page.waitForNetworkIdle(); // let Lekha's home finish loading first
    await page.goto(`${BASE}/`);
  }
  // Everybody else (जिन्सी खाता मात्र) is taken straight to Jinsi Khata.
  if (!lekhaOnly) await page.waitForSelector("aside", { timeout: 20000 });
  console.log(`signed in: ${who}`);
  await page.waitForNetworkIdle();
  const p = {
    // Links on the page carry the /jinsi base path already.
    page, go: (u) => page.goto(u.startsWith("http") ? u : BASE + u.replace(/^\/jinsi(?=\/|$)/, ""), { waitUntil: "networkidle0" }),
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

// ---- one login, two systems: Jinsi-only users never see Lekha ----
ok(store.page.url().startsWith(BASE), "a Jinsi-only user is taken straight to Jinsi Khata");
ok(!(await store.page.$('a[href="/"], a[href="/admin"]')), "a Jinsi-only user is shown no link to the Lekha system");
ok((await store.page.evaluate(() => Promise.all(["/api/meta", "/api/accounts", "/api/users"].map((u) => fetch(u).then((r) => r.status))))).every((s) => s === 403), "the Lekha API refuses a Jinsi-only user");
await store.go(`${SITE}/`); await store.page.waitForSelector("aside", { timeout: 20000 });
ok(store.page.url().startsWith(BASE), "a Jinsi-only user opening Lekha's address is sent back to Jinsi Khata");
ok(!!(await admin.page.$('a[href="/"]')), "the main admin can switch to the Lekha system");
{
  const acc = await as("lekha", true);
  await acc.go(`${BASE}/`);
  ok((await acc.text()).includes("अनुमति छैन") && !(await acc.page.$("aside")), "a Lekha-only user (accountant) cannot open Jinsi Khata");
  await acc.go(`${SITE}/jinsi-link`); await acc.page.waitForSelector("main table, table", { timeout: 15000 });
  ok((await acc.text()).includes("हिमाल स्टेसनर्स"), "the accountant sees the approved भुक्तानी सिफारिस from Jinsi in Lekha");
  await acc.page.close();
}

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
await store.field("बजेट उपशीर्षक", "80101");
// कोष and खर्च शीर्षक come from the Lekha system: pick the fund, then search the head and take it.
{
  const fund = await store.page.waitForFunction(() => [...document.querySelectorAll("form label")].find((x) => x.textContent.startsWith("कोष"))?.querySelector("select"));
  await fund.select(await fund.evaluate((s) => [...s.options].find((o) => o.textContent.includes("आन्तरिक - चालु"))?.value));
  await store.page.click('button[aria-label="खर्च शीर्षक नं."]');
  await store.page.waitForSelector("[role=combobox]");
  await store.page.type("[role=combobox]", "मसलन्द");
  ok((await store.text()).includes("बाँकी"), "the head list shows each head's बाँकी बजेट");
  await store.page.keyboard.press("Enter");
  await store.page.waitForSelector("[role=combobox]", { hidden: true });
  ok(await store.page.evaluate(() => [...document.querySelectorAll("form label")].find((x) => x.textContent.startsWith("क्रियाकलाप"))?.querySelector("input")?.value === "2"), "picking the head fills its क्रियाकलाप नं.");
}
ok((await store.text()).includes("२८,२५०.००"), "live total shows 25,000 + 13% VAT = 28,250");
await store.shot("form-kharid");
const po = await store.save();
await rec.go(po); await rec.act("सिफारिस गर्नुहोस्");
await app.go(po);
ok(!(await app.text()).includes("स्वीकृत गर्नुहोस्") || (await app.text()).includes("बजेट पुष्टि बाँकी"), "purchase order waits for finance");
await fin.go(po); await fin.act("बजेट पुष्टि गर्नुहोस्");
await app.go(po); await app.act("स्वीकृत गर्नुहोस्");
ok((await app.text()).includes("बजेट रोक्का २८,२५०.००"), "the approved order holds its budget (रोक्का) in Lekha");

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
const led = await app.page.evaluate(async () => { const r = await fetch("/jinsi/kharcha/khata"); const d = new DOMParser().parseFromString(await r.text(), "text/html"); return [...d.querySelectorAll("main a")].find((a) => a.textContent.includes("कागज"))?.getAttribute("href"); });
await app.go(led); await app.shot("ledger-407");
// 10 opening + 50 (542.40+…) + 50 − 15 − 50 = 45
ok((await app.text()).includes("४५"), "ledger balance after the cycle is 45 reams");
const href = await app.page.evaluate(() => [...document.querySelectorAll(".ledger a")].at(-1)?.getAttribute("href"));
ok(href === `/jinsi${is}`, "last ledger row links to the issue form"); // links carry the /jinsi base path

// ---- reversal ----
await app.go(is); await app.act("उल्टो प्रविष्टि", async () => { await app.page.type("dialog[open] textarea", "परीक्षण"); });
await app.shot("doc-reversed"); await app.go(led); await app.shot("ledger-407-reversed");
ok((await app.text()).includes("९५"), "reversal brings the balance back to 95");

// ---- every page, plus access control ----
const pages = { home: "/", khapne: "/khapne", kharcha: "/kharcha", list: "/kharcha/dakhila", items: "/items", assets: "/assets", reports: "/reports", summary: "/reports/stock-summary", register: "/reports/asset-register", issues: "/reports/issues", low: "/reports/low-stock", pending: "/reports/pending", inspection: "/inspection", khata8: "/khapne/khata", account: "/account" };
for (const [n, u] of Object.entries(pages)) { const r = await store.go(u); ok(r.status() === 200, `page ${u}`); await store.shot(`page-${n}`); }
for (const u of ["/settings", "/users", "/audit", "/items/new"]) { const r = await admin.go(u); ok(r.status() === 200 && admin.page.url().endsWith(u), `admin ${u}`); await admin.shot(`admin${u.replaceAll("/", "-")}`); }
for (const u of ["/settings", "/users", "/audit"]) { await store.go(u); ok(!store.page.url().endsWith(u), `storekeeper is kept out of ${u}`); }
await staff.go("/kharcha/dakhila"); ok(!staff.page.url().includes("dakhila"), "requester is kept out of receipts");
await staff.go("/reports"); ok(!staff.page.url().endsWith("reports"), "requester is kept out of reports");
ok((await staff.page.evaluate(() => fetch("/jinsi/api/export/stock-summary").then((r) => r.status))) === 403, "requester cannot export");
const x = await store.page.evaluate((l) => Promise.all([`/jinsi/api/export/stock-summary`, `/jinsi/api/export/asset-register`, `/jinsi/api/export/ledger?item=${l.split("/").pop()}`].map((u) => fetch(u).then(async (r) => [r.status, (await r.arrayBuffer()).byteLength]))), led);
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
const laptop = await store.page.evaluate(async () => { const d = new DOMParser().parseFromString(await (await fetch("/jinsi/khapne/khata")).text(), "text/html"); return [...d.querySelectorAll("main a")].find((a) => a.textContent.includes("ल्यापटप"))?.getAttribute("href"); });
await pdf(store, led, "paper-407"); await store.go(laptop); await store.shot("paper-408"); await pdf(store, laptop, "paper-408");
await store.page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await store.go("/"); await store.shot("mobile-home", false);
ok(await store.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll on a phone");

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n${[...new Set(problems)].join("\n")}` : "\nAll good.");
process.exitCode = problems.length ? 1 : 0;
