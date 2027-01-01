"use strict";
// Run from the repository root. Read Git blobs so CRLF checkouts do not change Muse's bytes.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const base = "6656ee94493f0f4ca3bb18b0cf35dff0625416ab";
const managed = [
  "study.html",
  "study.js",
  "study.css",
  "course.js",
  "study-link.js",
  "muse.js",
  "word-guide.js",
];
const all = ["index.html", ...managed];
function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}
const version = git("rev-parse", "HEAD").trim();
function summary(line) {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n\n");
}
function tree(ref) {
  const entries = new Map();
  for (const line of git("ls-tree", ref, "--", ...all)
    .trim()
    .split("\n")) {
    if (!line) continue;
    const [desc, file] = line.split("\t");
    assert.match(desc, /^100(644|755) blob /, `Not a regular file: ${file}`);
    entries.set(file, git("show", `${ref}:${file}`));
  }
  return entries;
}
function validFile(file, text) {
  if (!text?.trim()) return false;
  // Recover only mechanically identifiable corruption, not ordinary edits.
  if (file.endsWith(".js")) {
    try {
      new (require("node:vm").Script)(text);
    } catch {
      return false;
    }
  }
  return true;
}
function restore(file) {
  // A newer revision of a study file takes precedence over the first release.
  const history = git(
    "log",
    "--first-parent",
    "--format=%H",
    "--diff-filter=AM",
    "HEAD",
    "--",
    file,
  ).trim();
  for (const ref of history.split("\n").filter(Boolean)) {
    if (!git("ls-tree", ref, "--", file).startsWith("100644 blob ")) continue;
    const text = git("show", `${ref}:${file}`);
    if (validFile(file, text)) return text;
  }
  throw Error(`No unambiguous recovery source for ${file}`);
}
const reference = git("show", `${base}:index.html`);
const style = reference.match(/<body>\s*<style>([^<]+)<\/style>/i)[1];
const script = '<script defer src="study-link.js"></script>';
const button = '<a class="study-entry" href="study.html">오늘의 학습 ↗</a>';
function repairIndex(html) {
  // Never replace, parse/reserialize, or regenerate the textbook below <main>.
  assert(html, "index.html missing. Do not substitute an older textbook.");
  const start = html.search(/<main\b/i);
  assert(start > 0 && html.includes("</html>"), "Unrecognized or incomplete textbook");
  let head = html.slice(0, start);
  const insert = (re, text) => {
    const hits = [...head.matchAll(re)];
    assert.equal(hits.length, 1, "Ambiguous insertion point: " + re);
    const at = hits[0].index;
    head = head.slice(0, at) + text + "\n" + head.slice(at);
  };
  const opening = /<header\b[^>]*\bid\s*=\s*["']topHeader["'][^>]*>/gi;
  const styles = [...head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1])
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, "");
  const missing = style
    .trim()
    .split(/\r?\n/)
    .filter((line) => {
      const selector = line.trim().split("{")[0].replace(/\s+/g, "");
      if (selector.startsWith("@media")) return !/@media[^{]*\{[^@]*?\.study-entry\{/.test(styles);
      // The responsive rule alone does not supply the full button styling.
      if (selector === ".study-entry") return !/\.study-entry\{[^}]*display:/.test(styles);
      return !styles.includes(selector + "{");
    });
  if (missing.length) insert(opening, `<style>\n${missing.join("\n")}\n</style>`);
  const scripts =
    head.match(/<script\b[^>]*\bsrc\s*=\s*["'](?:\.\/)?study-link\.js(?:\?[^"']*)?["'][^>]*>/gi) || [];
  assert(scripts.length <= 1, "Duplicate bridge scripts");
  if (!scripts.length) {
    assert(!/study-link\.js/i.test(head), "Unrecognized bridge markup");
    insert(opening, script);
  } else if (!/\bdefer\b/i.test(scripts[0])) {
    head = head.replace(scripts[0], (t) => t.replace(/^<script/i, "<script defer"));
  }
  const links =
    head.match(/<a\b[^>]*\bhref\s*=\s*["'](?:\.\/)?study\.html(?:[?#][^"']*)?["'][^>]*>/gi) || [];
  assert(links.length <= 1, "Duplicate study links");
  if (!links.length) {
    assert(!/<a\b[^>]*\bstudy-entry\b/i.test(head), "Unrecognized study link");
    insert(/<nav\b[^>]*\bmode-switch\b[^>]*>/gi, button);
  }
  return head + html.slice(start);
}
function repairAssets(html) {
  const original = git("show", base + ":study.html");
  let before = html.indexOf("</head>");
  assert(before > 0, "Missing study document head");
  // Restore a dropped dependency at its original position. Retain newer query strings.
  for (const name of ["study.js", "word-guide.js", "muse.js", "course.js", "study.css"]) {
    const tag = new RegExp(
      name.endsWith(".js")
        ? "<script\\b[^>]*src=[\"'](?:\\./)?" +
            name.replace(".", "\\.") +
            "(?:\\?[^\"']*)?[\"'][^>]*></script>"
        : "<link\\b[^>]*href=[\"'](?:\\./)?study\\.css(?:\\?[^\"']*)?[\"'][^>]*>",
      "i",
    );
    const hit = tag.exec(html);
    if (hit) {
      before = hit.index;
      continue;
    }
    const restoreTag =
      name === "word-guide.js" ? '<script defer src="word-guide.js?v=1"></script>' : tag.exec(original)[0];
    html = html.slice(0, before) + restoreTag + "\n" + html.slice(before);
  }
  return html;
}
function plan(source) {
  const files = new Map(source);
  files.set("index.html", repairIndex(source.get("index.html")));
  for (const file of managed) if (!validFile(file, source.get(file))) files.set(file, restore(file));
  files.set("study.html", repairAssets(files.get("study.html")));
  assert.equal(repairIndex(files.get("index.html")), files.get("index.html"), "Repair is not idempotent");
  const changes = all.filter((f) => source.get(f) !== files.get(f));
  const digest = createHash("sha256")
    .update(JSON.stringify(all.map((f) => [f, files.get(f)])))
    .digest("hex");
  return { files, changes, digest };
}
function selfTest() {
  // Exercise a complete daily rewrite and missing/empty files in memory only.
  const marker = "<!-- simulated new Muse content -->";
  const broken = reference
    .replace(/<body>\s*<style>[^<]*<\/style>/i, "<body>")
    .replace(script, "")
    .replace(button, "")
    .replace("</main>", marker + "</main>");
  const sample = new Map([
    ["index.html", broken],
    ["study.js", ""],
    ["muse.js", "function incomplete("],
  ]);
  const fixed = plan(sample);
  const original = fixed.files.get("study.html");
  const rebuilt = repairAssets(original.replace(/<script [^>]*src="muse\.js[^"]*"[^>]*><\/script>/, ""));
  assert(rebuilt.includes("muse.js") && rebuilt.indexOf("muse.js") < rebuilt.indexOf("study.js"));
  assert.equal(fixed.changes.length, all.length);
  assert(fixed.files.get("index.html").includes(script) && fixed.files.get("index.html").includes(button));
  assert(fixed.files.get("index.html").includes(".save-study{"));
  assert.equal(
    fixed.files.get("index.html").slice(fixed.files.get("index.html").indexOf("<main")),
    broken.slice(broken.indexOf("<main")),
  );
  assert.equal(plan(fixed.files).changes.length, 0);
  assert.throws(() => repairIndex("<html></html>"));
  return fixed.files;
}
async function run() {
  const mode = process.argv[2],
    planned = plan(tree("HEAD"));
  const { files, changes, digest } = planned;
  if (mode === "apply") {
    assert.equal(version, process.env.AUDITED_HEAD, "Branch changed since validation");
    assert.equal(digest, process.env.AUDITED_DIGEST, "Different patch from the browser-tested candidate");
    assert(!git("status", "--porcelain", "--", ...all).trim(), "Refusing to overwrite local changes");
    for (const name of changes) {
      if (fs.existsSync(name)) assert(fs.lstatSync(name).isFile());
      fs.writeFileSync(name, files.get(name));
    }
    return;
  }
  assert.equal(mode, "check");
  summary(`## Study Guardian · ${version.slice(0, 10)}`);
  const simulated = selfTest();
  summary("✓ 모의 복구 통과 · 연결 코드와 학습 파일 7개 복원, 본문 보존 및 중복 방지");
  const check = require("./browser.cjs");
  await check(simulated, true);
  const latest = await check(files, false);
  summary(
    `✓ 교재 ${latest.date} · 영어 ${latest.en}개 / 한국어 ${latest.ko}개 · NGSL, 파닉스, 단어장, 오답 연동`,
  );
  summary("✓ 모바일·PC · 무음 훈련, 비번 회화 요청문, 뮤즈 응용, 복습 간격, 주간 점검, 통계 및 저장 확인");
  summary(changes.length ? "복구 대상 파일 · " + changes.join(", ") : "변경할 파일 없음");
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `head=${version}\ndigest=${digest}\nrepair=${changes.length > 0}\ndate=${latest.date}\n`,
    );
}
module.exports = { tree, all, summary, version, git };
if (require.main === module)
  run().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
