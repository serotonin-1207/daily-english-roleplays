"use strict";
// Serve the exact candidate in a disposable browser; no access to Firebase, microphones or user data.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const origin = "https://study.test";
module.exports = async function check(files, simulated) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 375, height: 870 },
      timezoneId: "Asia/Seoul",
      serviceWorkers: "block",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(6500);
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      const name = url.pathname.slice(1) || "index.html";
      if (url.origin !== origin || !files.has(name)) return route.abort();
      const mime = name.endsWith(".html")
        ? "text/html"
        : name.endsWith(".css")
          ? "text/css"
          : "text/javascript";
      return route.fulfill({ contentType: mime + "; charset=utf-8", body: files.get(name) });
    });
    await page.goto(origin + "/");
    const click = (s) => page.locator(s).first().click();
    const action = (s) => click(`[data-action="${s}"]`);
    const width = async () =>
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        "Mobile overflow",
      );
    await width();
    await page.waitForSelector(".study-entry[href]");
    await page.waitForSelector("#listView .save-study");
    assert.equal(await page.locator(".study-entry").count(), 1);
    assert(
      await page.evaluate(
        () =>
          document.querySelector(".study-entry").href === location.origin + "/study.html" &&
          getComputedStyle(document.querySelector(".study-entry")).display !== "none" &&
          getComputedStyle(document.querySelector(".save-study")).borderRadius !== "0px",
      ),
    );
    if (simulated) {
      await click(".study-entry");
      await page.waitForSelector("#nav button");
      assert.deepEqual(errors, []);
      return;
    }
    const latest = await page.evaluate(() => {
      function end(rows, batches, min) {
        if (
          rows.length < min ||
          new Set(rows.map((r) => r.id)).size !== rows.length ||
          rows.some(
            (r) => !Array.isArray(r.lines) || !r.lines.length || r.lines.some((l) => !l.en || !l.ko),
          )
        )
          throw Error("Invalid dialogue records");
        const newest = batches.at(-1);
        if (
          rows.filter((s) => s.batch === newest.id).length !== 10 ||
          !/^\d{4}-\d\d-\d\d$/.test(newest.date)
        )
          throw Error("Expected 10 scenes per latest batch");
        return newest.date;
      }
      const date = end(EN_SKITS, EN_BATCHES, 500);
      if (date !== end(KO_SKITS, KO_BATCHES, 410)) throw Error("Latest English and Korean dates differ");
      if (NGSL_WORDS.length !== 2809 || PHONICS.length < 27 || PHONICS_POOL.length < 111)
        throw Error("Missing study resources");
      if (
        !document.querySelector("#visitorLine") ||
        !document.querySelector("#chatView") ||
        !document.querySelector("footer")?.textContent.includes("@") ||
        !document.querySelector("script[src*='firebase-database']")
      )
        throw Error("Missing site controls or Firebase reference");
      return { date, en: EN_SKITS.length, ko: KO_SKITS.length };
    });
    await page.waitForSelector("#listView .word-guide li");
    assert(
      await page.evaluate(() => {
        const rows = WordGuide.rows("It's chilly today, isn't it?");
        return (
          rows.length === 5 &&
          rows.every((row) => row.ipa && row.h && row.meaning) &&
          document.querySelectorAll("#listView .word-guide").length ===
            document.querySelectorAll("#listView .bubble").length
        );
      }),
      "Missing textbook word guides",
    );
    await click("#listView .save-study");
    await click("#tabReview");
    await page.waitForSelector("#reviewCard .save-study");
    assert.equal(await page.locator("#reviewCard .word-guide:visible").count(), 0);
    await click("#revealAllBtn");
    await page.waitForSelector("#reviewCard .word-guide li");
    await click("#tabNgsl");
    await click("#ngslTable .save-study");
    await click("#tabQuiz");
    for (let i = 0; i < 2; i++) {
      await page.fill("#quizAnswer", "guard incorrect example");
      await click("#checkQuizBtn");
    }
    await page.waitForFunction(() =>
      JSON.parse(localStorage.getItem("der.study.inbox") || "[]").some((x) => x[2] === true),
    );
    await page.waitForSelector("#quizDetails .word-guide li");
    await click("#langKoBtn");
    await click("#tabList");
    assert(
      await page.evaluate(
        () => langMode === "ko" && SKITS === KO_SKITS && !document.querySelector("#listView .save-study"),
      ),
    );
    await click("#langEnBtn");
    await click(".study-entry");
    await page.waitForSelector("#nav button");
    await page.waitForFunction(() => !feedBusy);
    assert.equal(await page.evaluate(() => catalog?.latest), latest.date);
    assert(
      await page.evaluate(
        () =>
          !feedError &&
          catalog.rows.length === 140 &&
          state.cards.length >= 3 &&
          state.cards.some((c) => c.weak),
      ),
    );
    await page.evaluate(() => {
      // Use a synthetic shift that starts today. No real roster or microphone.
      state.settings.anchor = day;
      state.settings.configured = true;
      save();
      go(0);
    });
    await width();
    assert.equal(await page.locator('[data-action="go:4"]').count(), 0);
    await action("go:3");
    assert.equal(await page.locator('[data-action^="mic:"],[data-action="play"]').count(), 0);
    assert.equal(await page.locator("#page .reading:not([hidden])").count(), 6);
    await page.waitForSelector("#page .word-guide li");
    assert.equal(await page.locator('[data-mine="1"] .word-guide:visible').count(), 0);
    assert(
      await page.evaluate(() =>
        course.every((s) =>
          [...s.cards, ...s.lines].every(([en]) =>
            WordGuide.rows(en).every((w) => w.ipa && w.meaning && w.h),
          ),
        ),
      ),
    );
    assert.equal(await page.locator('[data-mine="1"] .reading:visible').count(), 0);
    await action("go:0");
    await action("go:8");
    assert.equal(await page.locator('[data-action^="mic:"],[data-action="play"]').count(), 0);
    assert.equal(await page.locator("[data-mine] .reading:not([hidden])").count(), 2);
    await action("done:muse");
    await action("go:7");
    assert(
      await page.evaluate(
        () =>
          wordSounds.size >= 2809 &&
          course.every((s) =>
            [...s.cards, ...s.lines].every(([en]) =>
              en
                .split(" → ")
                .every(
                  (part) =>
                    /[가-힣]/.test(pronunciation(part)) &&
                    (!/^[a-z]+$/i.test(part) || pronunciation(part).includes('class="ipa"')),
                ),
            ),
          ),
      ),
      "Missing course pronunciation or IPA",
    );
    assert.equal(await page.locator("details.item .reading:visible").count(), 0);
    await action("done:vocab");
    await page.reload();
    await page.waitForFunction(() => typeof feedBusy !== "undefined" && !feedBusy);
    assert(
      await page.evaluate(
        () => log().task.vocab && log().task.muse && state.cards.some((c) => c.en === log().muse.card[0]),
      ),
    );
    await page.evaluate(() => {
      state.settings.anchor = day - 1;
      go(0);
    });
    await action("go:3");
    await page.waitForSelector('[data-action^="mic:"]');
    await page.waitForSelector("#speed");
    await page.waitForSelector("#repeat");
    await action("go:4");
    assert(
      await page.evaluate(() => {
        const p = plan(),
          s = document.querySelector("#copyText").value;
        return (
          s.includes(p.scene.title) &&
          s.includes(p.cards[0][0]) &&
          s.includes(p.muse.title) &&
          s.includes(p.muse.card[0]) &&
          document.querySelector('[data-action="copy"]') &&
          !!document.querySelector('a[href^="https://chatgpt.com/"]')
        );
      }),
      "Off-day GPT prompt does not match the lesson",
    );
    await page.evaluate(() => {
      state.settings.anchor = day - 2;
      go(4);
    });
    assert.match(await page.inputValue("#copyText"), /예상하지 못한 질문/);
    await page.setViewportSize({ width: 1280, height: 850 });
    await action("go:6");
    await page.waitForSelector("[data-score]");
    await width();
    await action("go:5");
    await width();
    assert.equal(await page.locator("#page details.panel").count(), 12);
    const dates = await page.evaluate(() => {
      const start = day;
      const c = add("sample review item", "확인");
      const dates = [];
      while (c.due && dates.length < 9) {
        day = c.due;
        dates.push(day - start);
        grade(c, 2);
      }
      day = start;
      state.next = 5;
      delete state.logs[day];
      go(7);
      if (!plan().weekly || plan().cards.length !== 5 || !document.querySelector('[data-action="hit:0"]'))
        throw Error("Weekly check failed");
      const row = {
        ...catalog.rows.at(-1),
        date: catalog.latest,
        lines: [
          ["Do you like tea?", "차 좋아해요?", 0],
          ["I love tea.", "차 좋아해요.", 1],
        ],
      };
      const other = {
        ...row,
        id: row.id + 1000,
        lines: [
          ["Do you like coffee?", "커피 좋아해요?", 0],
          ["I love coffee.", "커피 좋아해요.", 1],
        ],
      };
      const result = Muse.pick(
        { ...catalog, rows: [row, other] },
        {
          tier: 0,
          week: 0,
          excluded: new Set(),
          base: { id: -1, cards: [] },
          cards: [{ en: "coffee", weak: true, wrong: 3 }],
        },
      );
      if (result?.id !== other.id || !result.hits.includes("coffee"))
        throw Error("Weak word selection failed");
      return dates;
    });
    assert.deepEqual(dates, [1, 3, 7, 14, 30, 60, 90]);
    // Practice one lesson early on a duty day. Calendar activity stays on that day.
    await page.evaluate(() => {
      state.settings.anchor = day;
      state.next = 1;
      // Start with a fresh calendar after simulating 90 days of review above.
      state.logs = { [day]: { pos: 0, finished: true, task: {}, seconds: 0, total: 0, ok: 0 } };
      state.cards = [];
      go(0);
    });
    await action("ahead");
    await action("go:7");
    await action("done:vocab");
    await action("go:3");
    assert.equal(
      await page.locator('[data-action^="mic:"],[data-action="play"],[data-action="go:4"]').count(),
      0,
    );
    await page.fill("#variation", "Practice tomorrow");
    await action("done:role");
    await page.reload();
    await page.waitForFunction(() => typeof feedBusy !== "undefined" && !feedBusy);
    await action("ahead");
    assert(
      await page.evaluate(() => {
        if (!log().finished || log().pos !== 0 || state.logs[day + 1] || !lesson().task.role) return false;
        const next = plan();
        day++;
        resumeAhead();
        return (
          !ahead &&
          !quiet() &&
          state.next === 1 &&
          plan().pos === 1 &&
          log().task.vocab &&
          !log().task.role &&
          !log().task.chat &&
          !log().task.review &&
          !log().finished &&
          !log().active &&
          log().draft[next.scene.id] === "Practice tomorrow" &&
          plan().muse?.id === next.muse?.id
        );
      }),
      "Advance study must preserve today's completion and leave off-day practice open",
    );
    assert.deepEqual(errors, []);
    return latest;
  } finally {
    await browser.close();
  }
};
