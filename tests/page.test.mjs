// The page in a real browser.
//   npm i --no-save playwright && npx playwright install chromium && node --test tests/page.test.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { WORKED } from "../web/data/coffee-shop/exercises.js";

const root = join(import.meta.dirname, ".."), need = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = need(process.env.PLAYWRIGHT ? realpathSync(process.env.PLAYWRIGHT) : "playwright"));
} catch {
  // no browser here: the tests below are skipped
}
const skip = !chromium ? "playwright is not installed" : !existsSync(join(root, "web/vendor/duckdb.js")) && "run npm run vendor first";
const port = 8198, home = `http://localhost:${port}/`;
const WIDTHS = [1440, 390];
const small = { name: "so quy.csv", mimeType: "text/csv", buffer: Buffer.from("ngay,noi_dung,so_tien\n01/05/2026,Bán lẻ,45.000\n02/05/2026,Bán sỉ,150.000\n02/06/2026,Bán lẻ,5.000\n") };
let server, browser;

/** A page on the sample book, with everything that goes wrong collected. */
async function visit(width = 1440, height = 1000) {
  const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: "block" }), faults = [];
  page.on("pageerror", (e) => faults.push(e.message));
  page.on("console", (m) => m.type() === "error" && faults.push(m.text()));
  page.on("request", (r) => r.url().startsWith(home) || r.url().startsWith("blob:") || r.url().startsWith("data:") || faults.push(`request outside the page: ${r.url()}`));
  await page.goto(home);
  await page.waitForSelector("#result .sentence", { timeout: 60000 });
  return { page, faults };
}

const gap = (page, label) => page.locator(`#maker select[aria-label="${label}"]`);
const answer = (page) => page.locator("#result .sentence");
const fits = async (page, width) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "no sideways scrolling");
/** Waits until the answer on show belongs to a query with `text` in it, and says what it is. */
async function solved(page, text) {
  await page.waitForFunction((text) => document.querySelector("#query pre")?.textContent.includes(text) && document.querySelector("#result .sentence"), text);
  return answer(page).innerText();
}
/** The second sample exercise without its condition: revenue per shop over the whole book. */
async function plain(page) {
  await page.locator("#chips button").nth(1).click();
  await page.locator("#maker .drop-one").click();
  await solved(page, "::DOUBLE"); // only a query put together by the page writes its columns this way
}
async function opened(page) {
  await page.waitForFunction(() => document.querySelector("#book-title").textContent === "Your book" && document.querySelector("#result .sentence"));
}

before(async () => {
  if (skip) return;
  server = spawn(process.execPath, [join(root, "scripts/serve.mjs"), String(port)]);
  await new Promise((r) => server.stdout.once("data", r));
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.kill();
});

test("every sample question is answered at once, on a wide and on a narrow screen", { skip }, async () => {
  for (const width of WIDTHS) {
    const { page, faults } = await visit(width);
    for (const { ask, missing, sql } of WORKED) {
      await page.locator("#chips button", { hasText: ask }).click();
      await page.waitForFunction(({ missing, sql }) => (missing ? /It does not have/.test(document.querySelector("#result .sentence")?.textContent) : document.querySelector("#query pre")?.textContent === sql), { missing, sql });
      assert.equal(await page.innerText("#question"), ask);
    }
    await fits(page, width);
    assert.deepEqual(faults, []);
    await page.close();
  }
});

test("the gaps always show the exercise that is answered", { skip }, async () => {
  const { page, faults } = await visit();
  const figure = async () => (await page.locator("#result .sentence b").last().innerText()).trim();
  for (const [k, { ask, gaps, sql }] of WORKED.entries()) {
    await page.locator("#chips button").nth(k).click();
    await page.waitForFunction((ask) => document.querySelector("#question").textContent === ask && document.querySelector("#result .sentence"), ask);
    if (!gaps) {
      assert.equal(await page.locator("#maker select").count(), 0);
      await page.locator("#maker button").click();
      await solved(page, "::DOUBLE");
      assert.equal(await gap(page, "table").evaluate((x) => x === document.activeElement), true);
      continue;
    }
    await page.waitForFunction((sql) => document.querySelector("#query pre")?.textContent === sql, sql);
    const worked = await figure();
    assert.equal(await page.locator("#maker .drop-one").count(), gaps.filters.length);
    // the same choices put together by the page must give the same figure as the query written beforehand
    await gap(page, "calculation").selectOption("avg");
    await solved(page, "avg(");
    await gap(page, "calculation").selectOption("sum");
    await solved(page, "sum(t.");
    await page.waitForSelector("#result.ticked");
    assert.equal(await figure(), worked);
    assert.equal(await page.innerText("#question"), "Your question");
  }
  assert.deepEqual(faults, []);
  await page.close();
});

test("filling the gaps changes the exercise and the answer, on a wide and on a narrow screen", { skip }, async () => {
  for (const width of WIDTHS) {
    const { page, faults } = await visit(width);
    await plain(page);
    await gap(page, "calculation").selectOption("rows");
    const all = await solved(page, "count(*)");
    assert.match(all, /has the most rows/);
    assert.match(await page.getAttribute("#maker", "aria-label"), /^In the orders table, work out the number of rows, by /);
    assert.match(await page.innerText("#query"), /The page built this query from your choices\./);

    await gap(page, "split by").selectOption("none");
    const total = await solved(page, "SELECT count(*)::DOUBLE AS result");
    await page.click('#maker button:has-text("add a condition")');
    const some = await solved(page, "WHERE");
    assert.notEqual(some, total);
    await page.click('#maker button:has-text("add a condition")');
    await solved(page, "AND");
    await gap(page, "time period").selectOption({ index: 1 });
    await solved(page, "month(");
    await fits(page, width);
    await page.locator("#maker .drop-one").first().click();
    await page.locator("#maker .drop-one").first().click();
    await gap(page, "time period").selectOption("");
    await page.waitForFunction((total) => document.querySelector("#result .sentence")?.textContent === total, await answer(page).textContent().then(() => total.replace(/\n/g, " ")));

    await gap(page, "split by").selectOption({ label: "by month" });
    assert.match(await solved(page, "date_trunc('month'"), /By month, the number of rows starts at/);
    await gap(page, "calculation").selectOption("sum");
    await gap(page, "number column").selectOption("quantity");
    await gap(page, "multiply by column").first().selectOption("unit_price");
    await solved(page, '"unit_price"');
    await page.waitForSelector("#result.ticked");
    await fits(page, width);
    assert.deepEqual(faults, []);
    await page.close();
  }
});

test("the gaps can be filled with the keyboard alone, and the place is kept", { skip }, async () => {
  const { page, faults } = await visit();
  await plain(page);
  await gap(page, "calculation").focus();
  await page.keyboard.type("ave"); // a list answers to the first letters typed: average
  await solved(page, "avg(");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "calculation");
  await page.locator("#maker button.plain").focus();
  await page.keyboard.press("Enter");
  await solved(page, "WHERE");
  await page.keyboard.press("Tab");
  await page.locator("#maker .drop-one").focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.querySelector("#query pre").textContent.includes("WHERE"));
  assert.deepEqual(faults, []);
  await page.close();
});

test("a red mark in the sheet is a switch, for a worked exercise and for one's own", { skip }, async () => {
  for (const width of WIDTHS) {
    const { page, faults } = await visit(width);
    for (const own of [false, true]) {
      if (own) {
        await gap(page, "split by").selectOption("none");
        await solved(page, "::DOUBLE"); // only a query put together by the page writes its columns this way
      }
      await page.waitForSelector("#result.ticked");
      const right = await page.innerText("#result .sentence b");
      await page.locator('#sheet tr[data-fix="repeated"]').first().locator("td").first().click();
      await page.waitForSelector("#result .wrong");
      assert.equal(await page.isChecked("#fix-repeated"), false);
      assert.notEqual(await page.innerText("#result .wrong"), right);
      assert.equal(await page.innerText("#result .fix"), right);
      assert.equal(await page.locator("#result.ticked").count(), 0);
      await page.locator('#sheet tr[data-fix="repeated"]').first().locator("td").first().click();
      await page.waitForFunction(() => !document.querySelector("#result .wrong") && document.querySelector("#result.ticked"));
    }
    await fits(page, width);
    assert.deepEqual(faults, []);
    await page.close();
  }
});

test("an own CSV or Excel file gets an exercise at once", { skip }, async () => {
  for (const width of WIDTHS) {
    for (const file of [small, join(root, "tests/fixtures/so-quy.xlsx")]) {
      const { page, faults } = await visit(width);
      await page.setInputFiles("#file", file);
      await opened(page);
      assert.match(await answer(page).innerText(), /Bán sỉ has the highest total of so_tien: 150,000 ₫/);
      await gap(page, "split by").selectOption("none");
      assert.match(await solved(page, "SELECT sum("), /200,000 ₫/);
      await gap(page, "time period").selectOption("m-2026-5");
      assert.match(await solved(page, "month("), /195,000 ₫/);
      assert.equal(await page.locator("#chips button").count(), 0);
      await fits(page, width);
      assert.deepEqual(faults, []);
      await page.close();
    }
  }
});

test("a file with English headings is read like any other", { skip }, async () => {
  const { page, faults } = await visit();
  await page.setInputFiles("#file", { name: "Sales June.csv", mimeType: "text/csv", buffer: Buffer.from("date,shop,quantity,unit_price,discount\n01/06/2026,North,2,45.000,10%\n02/06/2026,north ,1,30.000,\n02/06/2026,South,3,20.000,\n") });
  await opened(page);
  assert.equal(await answer(page).innerText(), "North has the highest total of quantity × unit_price with discount taken off: 111,000 ₫.");
  assert.match(await page.innerText("#maker"), /Work out/);
  assert.deepEqual(faults, []);
  await page.close();
});

test("no Vietnamese is left anywhere a visitor can read it, whatever is clicked", { skip }, async () => {
  for (const width of WIDTHS) {
    const { page, faults } = await visit(width);
    const seen = new Set();
    /** Everything that can be read on the page: text, every choice in every gap, and the words held in attributes. */
    const read = async () => {
      await page.waitForSelector("#result .sentence");
      for (const text of await page.evaluate(() => {
        const held = [...document.querySelectorAll("*")].flatMap((e) => ["title", "aria-label", "content", "lang", "alt", "placeholder"].map((a) => e.getAttribute(a)));
        return [document.title, document.body.textContent, ...held, ...[...document.querySelectorAll(".chips button")].map((b) => getComputedStyle(b, "::before").content)].filter(Boolean);
      }))
        seen.add(text);
    };
    const tabs = page.locator("#tabs button"), chips = page.locator("#chips button");
    for (let k = 0; k < (await tabs.count()); k++) await tabs.nth(k).click(), await read();
    await tabs.first().click();
    for (let k = 0; k < (await chips.count()); k++) await chips.nth(k).click(), await read();
    await page.locator("#maker button").click();
    const more = page.locator('#maker button:has-text("add a condition")');
    while (await more.count()) await more.click(), await read(); // up to three conditions
    const labels = await page.locator("#maker select").evaluateAll((all) => all.map((s) => s.getAttribute("aria-label")));
    for (const label of labels) {
      const values = await gap(page, label).first().locator("option").evaluateAll((all) => all.map((o) => o.value));
      for (const value of values) {
        if (!(await gap(page, label).count())) break; // another choice may take this gap away
        await gap(page, label).first().selectOption(value);
        await read();
      }
    }
    for (const id of ["repeated", "spelling", "numbers"]) {
      await page.click(`#fix-${id}`);
      await page.waitForTimeout(300);
      await read();
      await page.click(`#fix-${id}`);
    }
    for (const text of seen) assert.doesNotMatch(text.replaceAll("₫", ""), /[À-ÆÈ-ÖØ-öø-ɏ̀-ͯḀ-ỿ]/, text);
    assert.ok(seen.size > 20);
    assert.equal(await page.getAttribute("html", "lang"), "en");
    assert.deepEqual(faults, []);
    await page.close();
  }
});

test("on a desktop the whole job is on one screen, in small type", { skip }, async () => {
  for (const [width, height] of [[1440, 900], [2560, 1355]]) {
    const { page, faults } = await visit(width, height);
    await page.waitForFunction(() => document.querySelector("#effect-numbers")?.textContent && document.querySelector("#result.ticked"));
    const look = () => page.evaluate(() => {
      const shown = [...document.querySelectorAll("body *")].filter((e) => e.checkVisibility() && ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || e.matches("select, input[type=search]")) && !e.closest("option, .sr"));
      const parts = ["#repairs", "#chips", "#tabs", "#sheet", "#question", "#maker", "#result .sentence", "#result .bars", "#effects", "#query pre"];
      return {
        sizes: [...new Set(shown.map((e) => parseFloat(getComputedStyle(e).fontSize)))].sort((a, b) => a - b),
        outside: parts.filter((q) => {
          const e = document.querySelector(q), r = e?.getBoundingClientRect();
          return e && !(r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5);
        }),
        scrolls: [document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth],
      };
    });
    for (const k of [1, 0]) {
      await page.locator("#chips button").nth(k).click();
      await page.waitForFunction((k) => document.querySelector("#result.ticked") && (k === 1) === !!document.querySelector("#result .bars"), k);
      const seen = await look();
      assert.deepEqual(seen.outside, [], `${width}: outside the first screen`);
      assert.deepEqual(seen.scrolls, [0, 0], `${width}: the page scrolls`);
      if (k === 1) {
        const bars = await page.locator("#result .bars i").evaluateAll((all) => all.map((i) => i.getBoundingClientRect().width));
        assert.ok(bars[0] > 80 && bars[0] > 3 * bars.at(-1), `${width}: the bars are to scale: ${bars}`);
      }
      assert.ok(Math.max(...seen.sizes) <= 28 && seen.sizes.length <= 5, `${width}: type sizes ${seen.sizes}`);
    }
    assert.deepEqual(faults, []);
    await page.close();
  }
});

test("a problem shows its own rows, the search reads the whole file, and nothing found is said", { skip }, async () => {
  const { page, faults } = await visit();
  const rows = page.locator("#sheet tbody tr"), status = () => page.innerText("#shown");
  await page.click('[data-show="repeated"]');
  await page.waitForFunction(() => /more than once/.test(document.querySelector("#shown").textContent));
  assert.match(await status(), /^226 rows that appear more than once/); // 113 copies and the rows they copy
  assert.deepEqual(await rows.evaluateAll((all) => all.slice(0, 4).map((r) => r.classList.contains("twice"))), [false, true, false, true]);
  await page.click('[data-show="repeated"]');
  await page.fill("#search", "SO04145");
  await page.waitForFunction(() => /holding “SO04145”/.test(document.querySelector("#shown").textContent));
  assert.equal(await rows.count(), 3); // the order has three lines in the file
  await page.fill("#search", "bicycle");
  await page.waitForSelector("#sheet .nothing");
  assert.equal(await page.innerText("#sheet .nothing p"), "No rows hold “bicycle”.");
  await page.click("#sheet .nothing button");
  await page.waitForSelector("#sheet tbody tr");
  assert.equal(await page.inputValue("#search"), "");
  await page.click("#about-open");
  assert.match(await page.innerText("#about"), /300 random questions on each of four sample shops/);
  await page.keyboard.press("Escape");
  assert.equal(await page.isVisible("#about"), false);
  await page.setViewportSize({ width: 320, height: 800 });
  await fits(page, 320);
  assert.deepEqual(faults, []);
  await page.close();
});

test("the figures for a fix left out never stand beside another question's answer", { skip }, async () => {
  const { page, faults } = await visit();
  const told = () => document.querySelector("#effect-repeated").textContent;
  await page.waitForFunction(() => document.querySelector("#effect-numbers")?.textContent);
  const before = await page.evaluate(told);
  await page.evaluate(() => {
    const was = document.querySelector("#result .sentence").textContent;
    new MutationObserver((_, watch) => {
      const now = document.querySelector("#result .sentence")?.textContent;
      if (!now || now === was) return;
      window.seenWithNewAnswer = document.querySelector("#effect-repeated").textContent;
      watch.disconnect();
    }).observe(document.querySelector("#result"), { childList: true, subtree: true });
  });
  await page.locator("#chips button").nth(1).click();
  await page.waitForFunction(() => window.seenWithNewAnswer !== undefined && document.querySelector("#effect-numbers").textContent);
  assert.equal(await page.evaluate(() => window.seenWithNewAnswer), "");
  assert.notEqual(await page.evaluate(told), before);
  assert.deepEqual(faults, []);
  await page.close();
});

test("what a repair changes is told in the right size and unit", { skip }, async () => {
  const { page, faults } = await visit();
  const rows = (text) => ({ name: "thu.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  await page.setInputFiles("#file", rows("quan,so_tien\nMột,45.000\nMột,45.000\n"));
  await opened(page);
  await page.waitForFunction(() => document.querySelector("#effect-repeated")?.textContent && document.querySelector("#effect-numbers")?.textContent);
  assert.equal(await page.innerText("#effect-repeated"), "without it: off by +100%");
  assert.equal(await page.innerText("#effect-numbers"), "without it: 1,000 times too small");
  await page.setInputFiles("#file", rows("Region,Amount\nNorth,1234.5\nSouth,99.25\nSouth,1\n"));
  await page.waitForFunction(() => /North/.test(document.querySelector("#result .sentence")?.textContent));
  assert.match(await answer(page).innerText(), /North has the highest total of Amount: 1,234\.5\.$/);
  assert.deepEqual(faults, []);
  await page.close();
});

test("a new file may be opened while the old book is still being worked on", { skip }, async () => {
  const { page, faults } = await visit();
  for (let k = 0; k < 4; k += 1) {
    await page.locator("#chips button").nth(k % 3).click();
    await page.waitForTimeout(40 * k);
    await page.setInputFiles("#file", { ...small, name: `so quy ${k}.csv` });
    await opened(page);
    await page.click("#sample");
    await page.waitForFunction(() => document.querySelector("#book-title").textContent !== "Your book" && document.querySelector("#result .sentence"), null, { timeout: 20000 });
  }
  assert.deepEqual(faults, []);
  await page.close();
});

test("the page opens again without a network", { skip }, async () => {
  const context = await browser.newContext(), page = await context.newPage();
  await page.goto(home);
  await page.waitForFunction(() => navigator.serviceWorker.controller && document.querySelector("#result .sentence"), null, { timeout: 60000 });
  await page.reload(); // now every file is fetched through the worker, and kept
  await page.waitForSelector("#result .sentence", { timeout: 60000 });
  await page.waitForTimeout(800);
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("#result .sentence", { timeout: 60000 });
  await context.close();
});
