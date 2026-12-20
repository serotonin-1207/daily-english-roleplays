"use strict";
// Read ONLY literal arrays. Avoid executing the textbook, including Firebase and chat.
const Muse = (() => {
  function array(html, name) {
    const start = new RegExp(`\\b(?:var|let|const)\\s+${name}\\s*=\\s*\\[`).exec(html);
    if (!start) throw Error("missing " + name);
    let offset = start.index + start[0].length - 1,
      depth = 0;
    const token = /"(?:[^"\\]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?\*\/|\[|\]/g;
    token.lastIndex = offset;
    let m;
    while ((m = token.exec(html))) {
      if (m[0] === "[") depth++;
      if (m[0] === "]" && --depth === 0) {
        // Older rows have bare keys. Never transform punctuation inside string values.
        const data = html
          .slice(offset, token.lastIndex)
          .replace(
            /"(?:[^"\\]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?\*\/|([a-zA-Z_$][\w$]*)\s*(?=:)|,(?=\s*[\]}])/g,
            (s, k) => (k ? JSON.stringify(k) : s.startsWith('"') ? s : ""),
          );
        return JSON.parse(data);
      }
    }
    throw Error("incomplete " + name);
  }
  const tokens = (s) =>
    s
      .toLowerCase()
      .replaceAll("’", "'")
      .match(/[a-z]+(?:'[a-z]+)?/g) || [];
  const simple = (w) => w.replace(/'(s|re|ll|d|m|ve)$/, "");
  function read(html, onSounds) {
    let batches = array(html, "BATCHES")
      .filter((b) => Number.isSafeInteger(b?.id) && /^\d{4}-\d{2}-\d{2}$/.test(b.date))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 14);
    let ranks = new Map();
    try {
      array(html, "NGSL_WORDS").forEach((w, i) => ranks.set(w, i + 1));
    } catch {
      /* Length still works without ranks. */
    }
    const dates = new Map(batches.map((b) => [b.id, b.date])),
      seen = new Set(),
      counts = new Map(),
      rows = [];
    const skits = array(html, "SKITS");
    if (onSounds) {
      let words = {};
      try {
        const literal = /\b(?:var|let|const)\s+NGSL_PRON\s*=\s*(\{[^\r\n]*?\})\s*;/.exec(html);
        if (literal) words = JSON.parse(literal[1]);
      } catch {
        // Missing optional audio guides should never prevent a lesson.
      }
      onSounds(words, skits);
    }
    for (const skit of skits) {
      if (!skit || !Number.isSafeInteger(skit.id) || skit.id <= 0 || seen.has(skit.id)) continue;
      const batch = skit.batch ?? 1;
      if (!dates.has(batch)) continue;
      const number = (counts.get(batch) || 0) + 1;
      counts.set(batch, number);
      const text = (x, n) => typeof x === "string" && x.trim().length > 0 && x.length <= n;
      if (
        !text(skit.title, 130) ||
        !Array.isArray(skit.lines) ||
        skit.lines.length < 2 ||
        skit.lines.length > 16 ||
        !skit.lines.every((l) => text(l?.en, 450) && text(l.ko, 450) && tokens(l.en).length)
      )
        continue;
      const lines = skit.lines.map((l) => [
        l.en.trim(),
        l.ko.trim(),
        Number(l.me === 1 || l.me === true || l.who === "나"),
        text(l.pr, 900) ? l.pr.trim() : "",
      ]);
      if (!lines.some((l) => l[2]) || !lines.some((l) => !l[2])) continue;
      seen.add(skit.id);
      rows.push({ id: skit.id, title: skit.title, date: dates.get(batch), batch, number, lines });
    }
    if (!rows.length) throw Error("empty course");
    // Store frequency bands for the recent dialogue vocabulary only.
    const common = new Set(),
      core = new Set();
    for (const r of rows)
      for (const [en] of r.lines)
        for (const t of tokens(en)) {
          const rank = ranks.get(simple(t));
          if (rank <= 1000) common.add(t);
          if (rank <= 2809) core.add(t);
        }
    return {
      rows,
      latest: rows
        .map((x) => x.date)
        .sort()
        .at(-1),
      common: [...common],
      core: [...core],
    };
  }
  const stop = new Set(
    tokens(
      "i i'm i've i'd i'll we we're us our you you're your they their my it's it this that these those is am are be was were do does did can could will would may should shall have has had to in on at by from for of an the a and so but or as with what how when where why which who just yes no me he she him her his them there that's please let's don't some very too",
    ),
  );
  const forms = {
    went: "go",
    gone: "go",
    made: "make",
    took: "take",
    taken: "take",
    brought: "bring",
    bought: "buy",
    got: "get",
    met: "meet",
    saw: "see",
    came: "come",
    said: "say",
    knew: "know",
    had: "have",
    felt: "feel",
    ate: "eat",
    found: "find",
    ran: "run",
    left: "leave",
    told: "tell",
    gave: "give",
    thought: "think",
    heard: "hear",
    wrote: "write",
    read: "read",
    children: "child",
  };
  function root(t) {
    let w = simple(t);
    if (Object.hasOwn(forms, w)) return forms[w];
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + "y";
    if (w.length > 4 && /(ches|shes|sses|xes|zes)$/.test(w)) return w.slice(0, -2);
    return w.length > 3 && !/(ss|us|is)$/.test(w) ? w.replace(/s$/, "") : w;
  }
  function variants(t) {
    let w = root(t),
      v = [w];
    if (/(ing|ed)$/.test(w) && w.length > 4) {
      const base = w.replace(/(ing|ed)$/, "");
      v.push(base, base + "e", base.replace(/([b-df-hj-np-tv-z])\1$/, "$1"));
    }
    return v;
  }
  function profile(cards) {
    const weak = new Map(),
      known = new Set();
    for (const c of cards) {
      const parts = tokens(c.en.split("→")[0]);
      const weight = c.weak ? 6 + Math.min(4, c.wrong || 0) : c.wrong && c.step < 3 ? 2 : 0;
      for (const t of parts) {
        if (stop.has(t) || t.length < 2) continue;
        if (weight)
          for (const word of variants(t)) {
            let score = weight * (parts.length === 1 ? 1 : 0.55);
            if (score > (weak.get(word)?.score || 0)) weak.set(word, { score, label: t });
          }
        else if (c.step >= 2) known.add(root(t));
      }
    }
    return { weak, known };
  }
  function level(review, retained, scores) {
    const skill = Object.keys(scores)
      .map((k) => Number(k.split("-")[0]))
      .filter(
        (w) =>
          scores[w + "-0"] !== "" &&
          scores[w + "-1"] !== "" &&
          scores[w + "-0"] != null &&
          scores[w + "-1"] != null,
      )
      .sort((a, b) => b - a)[0];
    const listening = Number(scores[skill + "-0"]),
      speaking = Number(scores[skill + "-1"]);
    const r = retained.n >= 10 ? retained : review;
    if (listening < 2 || speaking < 3 || (r.n >= 10 && r.pct < 75)) return 0;
    if (r.n >= 15 && r.pct >= 90 && listening === 3 && speaking >= 4) return 2;
    if ((r.n >= 10 && r.pct >= 80) || (listening >= 2 && speaking >= 3)) return 1;
    return 0;
  }
  const themes = [
    /인사|모임|약속|커피|카페|점심|친구|이웃/,
    /초대|주말|취미|산책|함께|친구/,
    /부탁|물어|빌리|요청|문의|추천/,
    /안부|근황|친구|위로|가족/,
    /이웃|동료|회사|직장|동네/,
    /음식|요리|영화|취미|메뉴|식당/,
    /여행|교통|주말|약속|계획|공항/,
    /사진|이야기|추억|경험|생일/,
    /모임|동아리|운동|수업|참여/,
    /계획|여행|초대|예약|친구/,
    /생각|의견|목표|고르기|취향/,
    /친구|대화|모임|안부/,
  ];
  const levels = ["짧은 문답", "일상 대화", "긴 대화"];
  function pick(catalog, options) {
    const { tier, cards, week, excluded, base } = options,
      { weak, known } = profile(cards);
    const common = new Set(catalog.common),
      core = new Set(catalog.core);
    let best = null,
      bestScore = -Infinity;
    const limit = [10, 15, 24][tier],
      target = [6, 10, 15][tier];
    for (const row of catalog.rows) {
      if (excluded.has(row.id) || row.id === base.id) continue;
      const age = (Date.parse(catalog.latest) - Date.parse(row.date)) / 86400000;
      const theme = themes[week].test(row.title),
        social = /친구|이웃|동료|만나|안부|모임|소개|초대/.test(row.title);
      // Use a whole turn pair, preserving the direction and both translations.
      for (let i = 0; i + 1 < row.lines.length; i++) {
        const pair = row.lines.slice(i, i + 2);
        if (pair[0][2] === pair[1][2]) continue;
        const lens = pair.map((l) => tokens(l[0]).length),
          longest = Math.max(...lens);
        if (longest > limit) continue;
        let difficulty = 0,
          matches = new Map();
        for (const [line, , me] of pair) {
          for (const t of new Set(tokens(line))) {
            const hit = variants(t)
              .map((k) => weak.get(k))
              .find(Boolean);
            if (hit)
              matches.set(hit.label, Math.max(matches.get(hit.label) || 0, hit.score + (me ? 1 : 0)));
            else if (!stop.has(t) && !known.has(root(t)) && !common.has(t))
              difficulty += core.has(t) ? 0.35 : 1;
          }
        }
        const answer = pair.find((l) => l[2]).slice(0, 2);
        if (base.cards.some(([en]) => en.toLowerCase() === answer[0].toLowerCase())) continue;
        const hits = [...matches].sort((a, b) => b[1] - a[1]).slice(0, 3);
        const score =
          (age === 0 ? 12 : Math.max(0, 8 - age * 1.4)) +
          (theme ? 5 : 0) +
          (social ? 3 : 0) +
          (!pair[0][2] ? 2 : 0) +
          Math.min(
            30,
            hits.reduce((s, h) => s + 3 * h[1], 0),
          ) -
          Math.abs(longest - target) * 1.25 -
          difficulty * [1.6, 0.9, 0.4][tier];
        if (score <= bestScore) continue;
        bestScore = score;
        // Keep the selected example stable even after Muse rolls it out of the recent feed.
        best = {
          ...row,
          full: row.lines,
          lines: pair,
          card: answer,
          offset: i,
          tier,
          theme,
          hits: hits.map(([w]) => w),
          goal: "시간이나 장소, 사람을 한 가지 바꿔 같은 뜻으로 답해 보세요.",
        };
      }
    }
    return best;
  }
  return { read, pick, level, levels };
})();
