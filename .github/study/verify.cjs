"use strict";
const { execFileSync } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
const assert = require("node:assert/strict");
const { tree, all, summary, version } = require("./guard.cjs");
const repo = "serotonin-1207/daily-english-roleplays";
const site = "https://serotonin-1207.github.io/daily-english-roleplays/";
const files = tree("HEAD");
const canonical = (s) => s.replace(/\r\n/g, "\n");
async function diff() {
  const wrong = [];
  await Promise.all(
    all.map(async (f) => {
      try {
        const res = await fetch(site + f + "?guardian=" + version.slice(0, 12) + "-" + Date.now(), {
          signal: AbortSignal.timeout(16000),
          redirect: "error",
        });
        if (!res.ok || canonical(await res.text()) !== canonical(files.get(f))) wrong.push(f);
      } catch {
        wrong.push(f);
      }
    }),
  );
  return wrong;
}
function api(path, ...args) {
  return execFileSync("gh", ["api", `repos/${repo}/${path}`, ...args], {
    encoding: "utf8",
    timeout: 30000,
  }).trim();
}
function sameHead() {
  assert.equal(
    api("commits/main", "--jq", ".sha"),
    version,
    "A new push superseded this run. Check the latest run.",
  );
}
function requestBuild() {
  sameHead();
  const settings = JSON.parse(api("pages"));
  assert(
    settings.build_type === "legacy" && settings.source?.branch === "main" && settings.source?.path === "/",
    "Pages source changed. Do not change publishing settings.",
  );
  api("pages/builds", "--method", "POST", "--silent");
  summary("✓ 최신 main 기준 GitHub Pages 빌드 요청");
}
async function verify() {
  if (process.argv[2] === "local") {
    assert.deepEqual(await diff(), []);
    return;
  }
  assert.equal(process.env.GITHUB_REPOSITORY, repo);
  assert.equal(process.env.GITHUB_REF, "refs/heads/main");
  let requested = process.env.REPAIRED === "true" || process.env.REBUILD === "true";
  // A bot push using GITHUB_TOKEN does not itself trigger a legacy Pages build.
  if (requested) requestBuild();
  let wrong;
  for (let attempt = 0; attempt < 22; attempt++) {
    if (attempt) await sleep(12000);
    wrong = await diff();
    if (!wrong.length) {
      sameHead();
      summary(
        `✓ [공개 사이트](${site})의 교재 및 학습 파일 6개가 검증된 커밋 [${version.slice(0, 10)}](https://github.com/${repo}/commit/${version})와 일치합니다.`,
      );
      return;
    }
    console.log("Waiting for Pages:", wrong.join(", "));
    if (attempt === 6 && !requested) {
      requestBuild();
      requested = true;
    }
  }
  throw Error("Published content mismatch: " + wrong.join(", "));
}
verify().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
