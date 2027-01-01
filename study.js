"use strict";
const $ = (s) => document.getElementById(s),
  esc = (x) =>
    String(x).replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
const key = "der.study.v1",
  inbox = "der.study.inbox",
  dayMs = 86400000;
const today = () => Math.floor((Date.now() + 9 * 3600000) / dayMs);
const iso = (d) => new Date(d * dayMs).toISOString().slice(0, 10);
const stamp = (d) => iso(d).slice(5).replace("-", ".");
const parse = (s) => Date.parse(s + "T00:00:00Z") / dayMs;
const topics = [
  "처음 만나 약속 잡기",
  "관심사와 초대",
  "묻고 부탁하기",
  "근황과 마음 나누기",
  "동네와 직장 소개",
  "취향 이야기하기",
  "여행과 주말 약속",
  "지난 경험 나누기",
  "새로운 모임에 참여하기",
  "함께 계획 세우기",
  "의견과 이유 말하기",
  "친구와 자유롭게 대화하기",
];
const goals = [
  "인사하고 되묻기",
  "두 문장 이어 말하기",
  "먼저 질문하기",
  "상대의 말에 반응하기",
  "30초 자기소개",
  "취향과 이유 말하기",
  "약속 정하기",
  "2분 대화",
  "3분 대화",
  "5분 대화",
  "7분 대화",
  "10분 자유 대화",
];
const paths = [
  "M3 10L12 3L21 10V21H15V14H9V21H3Z",
  "M4 11a8 8 0 1 1 2 7M4 4v7h7M12 8v5l3 2",
  "M4 4H20V21L12 16L4 21Z",
  "M3 12v-1a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-3v-8h5M3 12h5v8H5a2 2 0 0 1-2-2Z",
  "M5 4H19Q22 4 22 7V14Q22 17 19 17H11L5 21V17Q2 17 2 14V7Q2 4 5 4ZM7 10h10",
  "M3 5H21V21H3ZM7 3v5M17 3v5M3 11h18M8 15h1M14 15h1",
  "M4 4V20H21M9 16v-4M14 16V5M19 16V9",
];
const tabs = [
  "오늘의 학습",
  "스마트 복습",
  "내 단어장",
  "듣기·말하기",
  "GPT 회화",
  "12주 과정",
  "학습 통계",
];
const icon = (i) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[i]}"/></svg>`;
const btn = (label, action, cl = "") =>
  `<button type="button" class="${cl}" data-action="${action}">${label}</button>`;
let day = today(),
  tab = 0,
  preview = null,
  interval = null,
  noticeTimer,
  media = 0,
  voice = null;
let state = { logs: {}, cards: [], settings: { anchor: null, team: "", limit: 0 }, next: 0, speed: 0.9 };
function storageError() {
  $("error").hidden = false;
  $("error").textContent = "저장 공간을 확인해 주세요. 지금 기록은 새로고침하면 사라질 수 있어요.";
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(state));
    return true;
  } catch {
    storageError();
    return false;
  }
}
function load() {
  try {
    let raw = localStorage.getItem(key);
    if (raw) state = JSON.parse(raw);
  } catch {
    storageError();
  }
}
function toast(msg) {
  $("notice").textContent = msg;
  $("notice").hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($("notice").hidden = true), 3400);
}
load();
const hash = new URLSearchParams(location.hash.slice(1)),
  seed = hash.get("duty"),
  team = hash.get("team") || "";
if (seed && /^20\d\d-\d\d-\d\d$/.test(seed) && Number.isInteger(parse(seed))) {
  if (!state.settings.configured) {
    Object.assign(state.settings, {
      anchor: parse(seed),
      team: /^[1-9]\d?$/.test(team) ? team : "",
      configured: true,
    });
    save();
  }
  history.replaceState(null, "", location.pathname);
}
function phase(d = day) {
  return state.settings.anchor == null ? 3 : (((d - state.settings.anchor) % 3) + 3) % 3;
}
function shift(d = day) {
  return ["당번", "첫 비번", "둘째 비번", "일반"][phase(d)];
}
const quiet = () => phase() === 0 || (ahead && phase(day + 1) === 0);
const log = () => (state.logs[day] ??= { seconds: 0, ok: 0, total: 0, task: {} });
// Calendar activity and due dates always use log(). Only lesson work can move forward.
let ahead = false;
const lesson = () => (ahead ? state.ahead : log());
function resumeAhead() {
  ahead = false;
  const pending = state.ahead;
  if (!pending || pending.started >= day || pending.pos !== state.next || log().finished) return;
  if (!pending.size) {
    delete state.ahead;
    save();
    return;
  }
  const { started, silent, task, ...work } = pending;
  const credit = { ...task };
  // Reading and typing do not fulfill an off-day listening or speaking task.
  if (silent !== quiet()) {
    delete credit.read;
    delete credit.role;
    delete credit.muse;
  }
  Object.assign(log(), work, { task: credit, prepared: true });
  delete state.ahead;
  save();
}
function openAhead() {
  if (!log().finished || ahead) return;
  $("notice").hidden = true;
  ahead = true;
  state.ahead ??= { started: day, pos: state.next, task: {}, silent: quiet() };
  go(0);
}
resumeAhead();
const used = () =>
  Object.keys(state.logs)
    .map(Number)
    .filter((d) => state.logs[d].active)
    .sort((a, b) => b - a);
function touch() {
  log().active = true;
  save();
}
function due() {
  return state.cards
    .filter((c) => c.due != null && c.due <= day)
    .sort((a, b) => a.due - b.due || b.wrong - a.wrong);
}
function rate(from, to, retention = false) {
  let ok = 0,
    n = 0;
  for (let d = from; d <= to; d++) {
    let l = state.logs[d];
    if (l) {
      ok += retention ? l.kept || 0 : l.ok;
      n += retention ? l.tested || 0 : l.total;
    }
  }
  return { ok, n, pct: n ? Math.round((100 * ok) / n) : null };
}
function amount(w) {
  const r = rate(day - 6, day, true),
    prev = rate(day - 13, day - 7, true),
    cap = w < 4 ? 5 : w < 8 ? 7 : 8;
  if (state.settings.limit) return Math.min(cap, state.settings.limit);
  if (due().length > 25 || (r.n >= 10 && r.pct < 80)) return 3;
  if (r.n >= 10 && prev.n >= 10 && r.pct >= 90 && prev.pct >= 90) return cap;
  return 5;
}
// Revalidate the published textbook without running the page or its scripts.
const cacheName = "der.muse.v1";
let catalog = null,
  feedBusy = false,
  lastCheck = 0,
  feedError = false;
try {
  const cached = JSON.parse(localStorage.getItem(cacheName));
  if (cached?.rows?.length && Array.isArray(cached.core) && Array.isArray(cached.common)) catalog = cached;
} catch {
  /* Keep the existing course available. */
}
// Keep pronunciation separate from the text used for speech, grading and saved card IDs.
const soundKey = (s) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9']+/g, " ")
    .trim();
const wordSounds = new Map(Object.entries(typeof courseWords === "undefined" ? {} : courseWords));
const phrases = new Map();
function rememberSound(en, sound) {
  if (typeof en === "string" && typeof sound === "string" && sound.trim())
    phrases.set(soundKey(en), sound.trim());
}
function rememberScene(scene) {
  for (const [en, , , sound] of scene.full || scene.lines || []) rememberSound(en, sound);
}
function textbookSounds(words, skits) {
  if (typeof WordGuide !== "undefined") WordGuide.register(skits);
  for (const [en, sound] of Object.entries(words || {}))
    if (typeof sound === "string" && sound.includes("|")) wordSounds.set(en, sound);
  for (const s of skits) if (Array.isArray(s?.lines)) for (const l of s.lines) rememberSound(l?.en, l?.pr);
}
function savedSounds() {
  if (state.ahead?.muse) rememberScene(state.ahead.muse);
  for (const scene of catalog?.rows || []) rememberScene(scene);
  for (const lesson of Object.values(state.logs)) if (lesson.muse) rememberScene(lesson.muse);
  if (typeof courseSounds !== "undefined")
    for (const [en, sound] of Object.entries(courseSounds)) rememberSound(en, sound);
}
savedSounds();
function pronunciation(en, card) {
  const k = soundKey(en);
  const [ipa, hangul] = wordSounds.get(k)?.split("|") || [];
  if (ipa && hangul) {
    const stress = esc(hangul).replace(/&lt;b&gt;([^&<>]+)&lt;\/b&gt;/g, "<strong>$1</strong>");
    return `${stress}<span class="ipa" lang="en-US" aria-label="미국식 발음기호 ${esc(ipa)}">/${esc(ipa)}/</span>`;
  }
  if (/^[a-z']+$/.test(k) && typeof WordGuide !== "undefined" && !card?.reading && !card?.ipa) {
    const item = WordGuide.lookup(en.replace(/[.!?]+$/, ""));
    if (item.ipa && item.h) return `${esc(item.h)}<span class="ipa" lang="en-US">/${esc(item.ipa)}/</span>`;
  }
  const line = phrases.get(k) || card?.reading || "";
  const sound = line.replace(/\s*\((?:강세|연음)\s*[:：].*$/s, "");
  return (
    esc(sound) +
    (card?.ipa && /^[a-z']+$/.test(k) ? `<span class="ipa" lang="en-US">/${esc(card.ipa)}/</span>` : "")
  );
}
function english(en, card, translation = "") {
  return en
    .split(/\s*→\s*/)
    .map((part, i, parts) => {
      const sound = pronunciation(part, card);
      const guide = typeof WordGuide !== "undefined" && /\s/.test(part.trim()) ? WordGuide.html(part) : "";
      const text = `<div class="en" lang="en-US">${esc(part)}</div><div class="reading"${sound ? "" : " hidden"}>${sound}</div>${translation && i === parts.length - 1 ? `<small>${esc(translation)}</small>` : ""}${guide}`;
      return i ? `<div class="example">${text}</div>` : text;
    })
    .join("");
}
function updateReadings() {
  // A learner may open a card or start typing while the textbook loads.
  for (const el of document.querySelectorAll("#page .reading")) {
    const sound = pronunciation(el.previousElementSibling.textContent);
    if (sound) {
      el.innerHTML = sound;
      el.hidden = false;
    }
  }
}
async function refreshMuse(force = false) {
  if (!window.fetch || typeof Muse === "undefined" || feedBusy || document.hidden) return;
  const now = Date.now(),
    morning = day * dayMs; // 00:00 UTC is 09:00 in Seoul.
  if (!force && lastCheck && now - lastCheck < 30 * 60000 && !(now >= morning && lastCheck < morning))
    return;
  if (!force && lastCheck >= morning && catalog?.latest >= iso(day) && !feedError) return;
  feedBusy = true;
  lastCheck = now;
  const abort = new AbortController(),
    timeout = setTimeout(() => abort.abort(), 12000);
  try {
    const response = await fetch("./index.html", {
      cache: "no-cache",
      credentials: "omit",
      signal: abort.signal,
    });
    if (!response.ok) throw Error("unavailable");
    const data = Muse.read(await response.text(), textbookSounds);
    savedSounds();
    updateReadings();
    if (!catalog || data.latest >= catalog.latest) {
      catalog = data;
      try {
        localStorage.setItem(cacheName, JSON.stringify(data));
      } catch {
        /* Use the in-memory copy. */
      }
    }
    feedError = false;
  } catch {
    feedError = true;
  } finally {
    clearTimeout(timeout);
    feedBusy = false;
    if (tab === 0 && !$("settings").open) render();
  }
}
function lessonAt(pos) {
  if (state.ahead?.pos === pos && state.ahead.muse) return state.ahead;
  return Object.values(state.logs)
    .reverse()
    .find((l) => l.pos === pos && l.muse);
}
function recommend(pos, w, base) {
  const prior = lessonAt(pos);
  if (prior) return prior.muse;
  if (
    !catalog ||
    typeof Muse === "undefined" ||
    lesson().finished ||
    lesson().task.vocab ||
    lesson().muse === null
  )
    return null;
  const tier = Muse.level(rate(day - 13, day), rate(day - 13, day, true), state.scores || {});
  const excluded = new Set(
    Object.values(state.logs)
      .filter((l) => l.muse)
      .map((l) => l.muse.id),
  );
  return Muse.pick(catalog, { tier, week: w, base, excluded, cards: state.cards });
}
function recommendation(p) {
  const s = p.muse;
  if (p.weekly) return "";
  if (!s) {
    if (lesson().muse === null || lesson().finished || lesson().task.vocab) return "";
    return `<div class="inset row"><small>${feedBusy ? "뮤즈의 최신 영어 상황극 확인 중…" : feedError ? "교재를 불러오지 못해 기본 수업으로 진행해요." : "지금 수준에 맞는 새 장면이 없어 기본 수업으로 진행해요."}</small>${feedBusy ? "" : btn("다시 확인", "sync", "small")}</div>`;
  }
  const reason = s.hits.length
    ? "복습할 단어 · " + s.hits.map(esc).join(" / ")
    : s.theme
      ? "이번 주 주제와 연결되는 장면"
      : "문장 길이와 단어 난이도로 선택";
  return `<section class="panel" aria-label="뮤즈 응용 학습"><div class="row"><span class="mark">뮤즈 응용 · 5분</span><small>${esc(s.date)} · ${typeof Muse === "undefined" ? "맞춤 문답" : esc(Muse.levels[s.tier])}</small></div>
 <h2 class="gap">${esc(s.title)}</h2>
 <div class="row gap"><span class="body">${reason}</span>${btn(lesson().task.muse ? "✓ 다시 연습" : quiet() ? "무음으로 연습" : "대화 연습", "go:8", "primary")}</div>
 <details class="gap"><summary>선정 기준과 교재 정보</summary>
 <small>최근 14회차에서 주제와 문장 길이, 어휘 난이도, 단어장의 오답을 비교해요. 복습 기록과 주간 실전 점검 결과가 쌓이면 문장 길이를 조절해요. 학습을 시작한 장면은 유지해요.</small>
 <small>교재 ${s.batch}회차 ${s.number}번 · ${s.offset + 1}~${s.offset + 2}번째 대사 · ${feedError ? "이전에 저장한 자료 사용" : catalog ? "최신 교재 " + esc(catalog.latest) : "저장된 수업"}</small>
 ${btn("교재 다시 확인", "sync", "small gap")}</details></section>`;
}
function plan() {
  const l = lesson(),
    pos = l.pos ?? state.next,
    w = Math.floor((pos % 84) / 7),
    dow = pos % 7;
  const i = w * 5 + Math.min(4, dow),
    weekly = dow >= 5;
  const muse = weekly ? null : recommend(pos, w, course[i]);
  const cards = weekly
    ? Array.from({ length: 5 }, (_, j) => {
        const sample = lessonAt(pos - dow + j)?.muse;
        return sample && (j % 2 === 0 || sample.hits.length)
          ? sample.card
          : course[w * 5 + j].cards[(w + j) % 3];
      })
    : course[i].cards.slice(0, l.size || amount(w));
  if (muse) cards[2] = muse.card;
  return {
    muse,
    pos,
    w,
    dow,
    i,
    weekly,
    cards,
    scene: course[i],
    title:
      dow === 5 ? "주간 점검 · " + topics[w] : dow === 6 ? "가벼운 복습 · " + topics[w] : course[i].title,
  };
}
function ensure(pin = true) {
  const p = plan();
  lesson().pos ??= p.pos;
  lesson().size ??= p.cards.length;
  if (pin && !p.weekly && lesson().muse === undefined) lesson().muse = p.muse;
  return p;
}
const norm = (s) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[.,?!’'“”]/g, "")
    .replace(/\s+/g, " ");
function add(en, ko, weak = false) {
  const old = state.cards.find((c) => norm(c.en) === norm(en));
  if (old) {
    if (weak) {
      old.weak = true;
      old.due = day;
      old.step = 0;
    }
    return old;
  }
  let c = { en, ko, start: day, due: day + (weak ? 0 : 1), step: 0, weak, wrong: 0 };
  state.cards.push(c);
  return c;
}
function collect() {
  try {
    const arr = JSON.parse(localStorage.getItem(inbox) || "[]");
    if (arr.length) {
      arr.forEach(([e, k, f]) => add(e, k, f));
      if (save()) localStorage.removeItem(inbox);
      toast(`교재에서 ${arr.length}개를 가져왔어요.`);
    }
  } catch {
    storageError();
  }
}
collect();
function grade(c, g) {
  const l = log(),
    pass = g >= 2;
  l.total++;
  if (pass) l.ok++;
  if (!c.checked && day - c.start >= 7) {
    c.checked = true;
    l.tested = (l.tested || 0) + 1;
    l.kept = (l.kept || 0) + Number(pass);
  }
  if (!pass) {
    c.wrong++;
    c.weak = true;
    if (g === 0) c.step = 0;
    l.retry = [...new Set([...(l.retry || []), state.cards.indexOf(c)])];
  } else {
    c.weak = false;
    c.step = Math.min(7, c.step + g - 1);
  }
  c.due = c.step >= 7 ? null : day + (pass ? [1, 2, 4, 7, 16, 30, 30][c.step] : 1);
  touch();
  toast(c.due ? "다음 복습 " + stamp(c.due) : "90일 과정의 복습을 마쳤어요.");
}
function timerLabel() {
  let s = log().seconds;
  $("clock").textContent =
    (interval ? "Ⅱ " : "▷ ") + (s || interval ? `${Math.floor(s / 60)}분 ${s % 60}초` : "시간 측정");
}
function pause() {
  clearInterval(interval);
  interval = null;
  timerLabel();
}
$("clock").onclick = () => {
  if (interval) {
    pause();
    save();
    return;
  }
  interval = setInterval(() => {
    if (!document.hidden) {
      log().seconds++;
      timerLabel();
      if (log().seconds % 10 === 0) touch();
    }
  }, 1000);
  timerLabel();
};
function stop() {
  media++;
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (voice) {
    voice.onresult = voice.onerror = voice.onend = null;
    voice.abort();
    voice = null;
  }
}
function speak(list, count = 1) {
  stop();
  if (phase(today()) === 0) return;
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    toast("기기에서 영어 음성을 사용할 수 없어요.");
    return;
  }
  const current = media,
    queue = Array.from({ length: count }, () => list).flat();
  function play() {
    if (current !== media || phase(today()) === 0 || !queue.length) return;
    let u = new SpeechSynthesisUtterance(queue.shift().replace("→", ". "));
    u.rate = state.speed;
    u.lang = "en-US";
    u.onend = () => setTimeout(play, 450);
    u.onerror = () => {
      if (current === media) toast("기기 영어 음성을 확인해 주세요.");
    };
    speechSynthesis.speak(u);
  }
  play();
  touch();
}
function nav() {
  $("shift").textContent = (state.settings.team ? state.settings.team + "팀 · " : "") + shift() + " ⚙";
  $("nav").innerHTML = tabs
    .map((t, i) =>
      quiet() && i === 4
        ? ""
        : `<button data-action="go:${i}" ${tab === i && !(ahead && i === 0) ? 'aria-current="page"' : ""}>${icon(i)}${i === 3 && ahead ? "예습 훈련" : i === 3 && quiet() ? "무음 훈련" : t}</button>`,
    )
    .join("");
  timerLabel();
}
const head = (s, k = "") => `<div class="row"><h1>${s}</h1><small>${k}</small></div>`;
const art = `<svg viewBox="0 0 200 160" aria-hidden="true"><g transform="rotate(-10 70 60)"><path fill="#aedfd0" d="M12 39Q12 14 39 14H103Q130 14 130 40V69Q130 92 104 92H62L33 112V91Q12 88 12 69Z"/><path stroke="#0c685c" stroke-width="7" stroke-linecap="round" d="M38 44H101M38 63H79"/></g><g transform="rotate(8 130 100)"><path fill="#ffdc93" d="M75 90Q75 63 101 63H162Q188 63 188 89V110Q188 133 167 133V151L139 133H102Q75 133 75 109Z"/><path stroke="#745524" stroke-width="9" stroke-linecap="round" d="M108 98h.1M130 98h.1M152 98h.1"/></g></svg>`;
function jobs(p) {
  const light = p.dow === 6;
  return [
    [
      "review",
      due().length
        ? `예정된 복습 ${due().length}개`
        : state.cards.length
          ? "지난 표현 떠올리기"
          : "오늘 표현 미리 보기",
      light ? 3 : 10,
      1,
    ],
    [
      "vocab",
      p.weekly ? "이번 주 표현 5개 점검" : `${ahead ? "예습" : "오늘의"} 카드 ${p.cards.length}개`,
      light ? 3 : 10,
      7,
    ],
    ["read", quiet() ? "대화 읽기와 뜻 확인" : "대본 가리고 듣기", light ? 2 : p.muse ? 10 : 15, 3],
    ["role", quiet() ? "내 대사 타이핑" : "내 역할로 답하기", light ? 2 : 10, 3],
    ...(p.muse ? [["muse", quiet() ? "뮤즈 응용 · 타이핑" : "뮤즈 응용 · 문답", 5, 8]] : []),
    ...(quiet() || light ? [] : [["chat", phase() === 2 ? "조건 바꿔 GPT와 대화" : "GPT와 역할극", 15, 4]]),
  ];
}
function aheadHome(p) {
  const l = lesson();
  const items = jobs(p).filter(([id]) => id !== "review" && id !== "chat");
  const done = items.filter(([id]) => l.task[id]).length;
  const next = items.find(([id]) => !l.task[id]);
  const note =
    quiet() && phase(day + 1) !== 0
      ? "오늘은 무음으로 예습해요. 카드 완료 기록과 응용 답변은 저장되고, 내일은 비번 과제가 열려요."
      : "완료한 과제는 내일도 체크돼요. 복습은 예정된 날짜에 진행하세요.";
  return `<div class="hero">${art}<span class="mark">${p.w + 1}주차 · ${p.dow + 1}일째</span>
  <h2>${esc(p.title)}</h2><small>${stamp(day + 1)} · ${shift(day + 1)} 수업</small>
  <p>${note}</p>
  <div class="cluster gap">${next ? btn(next[1] + " 시작", "go:" + next[3], "primary") : "<b>✓ 예습 완료</b>" + btn("오늘로 돌아가기", "backToday", "primary")}</div></div>
  <section class="panel"><div class="row"><h2>예습할 과제</h2><b>${done} / ${items.length}</b></div>
  <div class="bar"><i style="width:${(done / items.length) * 100}%"></i></div>
  ${items.map(([id, label, m, t]) => `<div class="row item"><div class="body"><small>${m}분</small>${btn(label, "go:" + t, "link")}${id === "muse" ? `<small>${esc(p.muse.title)}</small>` : ""}</div>${btn(l.task[id] ? "✓ 완료" : "완료 표시", "check:" + id, l.task[id] ? "soft small" : "small")}</div>`).join("")}
  <small class="gap">예습 시간은 오늘 기록에 포함돼요. 새 카드는 학습한 다음 날부터 복습해요.</small></section>`;
}
function home(p) {
  if (ahead) return aheadHome(p);
  let l = log(),
    items = jobs(p),
    done = items.filter((a) => l.task[a[0]]).length,
    next = items.find((a) => !l.task[a[0]]);
  const last = used().find((d) => d < day),
    br = last != null && day - last > 2;
  return (
    head("오늘의 학습", `${iso(day)} · 한국 시간`) +
    (!state.settings.configured
      ? `<div class="row inset"><span>교대 근무 중이라면 당번일을 설정하세요.</span>${btn("근무 설정", "prefs")}</div>`
      : "") +
    `<div class="hero">${art}<span class="mark">${p.pos >= 84 ? "이어 학습 · " : ""}${p.w + 1}주차 · ${p.dow + 1}일째</span>
 <h2>${esc(p.title)}</h2><small>${goals[p.w]}　·　${items.reduce((s, a) => s + a[2], 0)}분</small>
 <p>${quiet() ? "오늘은 소리 없이 공부해요. 회화는 비번에 이어가요." : phase() === 2 ? "둘째 비번이에요. 같은 내용을 다르게 말해 보세요." : "짧게 대답하고 상대에게도 질문해 보세요."}</p>
 <div class="cluster gap">${l.finished ? `<b>✓ 오늘 수업 완료</b>${btn(state.ahead ? "내일 예습 이어보기" : "내일 학습 미리 하기", "ahead", "primary")}` : next ? btn(next[1] + " 시작", "go:" + next[3], "primary") : btn("오늘 학습 완료", "finish", "primary")}</div></div>
 ${l.prepared ? `<div class="inset">예습한 내용을 불러왔어요. 남은 과제부터 이어가세요.</div>` : ""}
 ${recommendation(p)}
 ${br || due().length > 25 ? `<div class="inset">밀린 복습은 10분만 해도 괜찮아요. 새 수업은 다음 날 이어 가도 돼요.</div>` : ""}
 <div class="duo"><section class="panel"><div class="row"><h2>오늘 할 일</h2><b>${done} / ${items.length}</b></div>
 <div class="bar"><i style="width:${(done / items.length) * 100}%"></i></div>
 ${items.map(([id, label, m, t], i) => `<div class="row item"><div class="body"><small>${i < 2 ? "오전 10시" : "오후 3시 30분"} · ${m}분</small>${btn(label, "go:" + t, "link")}</div>${btn(l.task[id] ? "✓ 완료" : "완료 표시", "check:" + id, l.task[id] ? "soft small" : "small")}</div>`).join("")}
 ${!l.finished && !next ? btn("오늘 학습 완료", "finish", "primary gap") : ""}
 <small class="gap">${l.finished ? (state.next === 84 ? "12주 과정을 마쳤어요. 내일부터 기본 주제를 다시 돌며 새 응용 장면으로 공부해요." : "다음 수업을 미리 시작할 수 있어요. 예습한 내용은 내일 이어집니다.") : "마친 항목에 체크하세요. 완료 후 다음 날 진도가 넘어가요."}</small></section>
 <section class="panel"><div class="row"><h2>오늘의 표현</h2>${btn("카드 열기", "go:7", "small")}</div>
 ${p.cards
   .slice(0, 3)
   .map(
     ([en, ko], i) =>
       `<div class="item">${i === 2 && p.muse ? '<span class="mark">뮤즈 응용</span>' : ""}${english(en, null, ko)}</div>`,
   )
   .join("")}
 <div class="inset"><b>다음 일정</b><small>${[1, 2, 3].map((k) => stamp(day + k) + " " + shift(day + k)).join("  ·  ")}</small></div>
 </section></div><p class="hint">진도와 근무 설정은 이 브라우저에만 저장돼요. 상단에서 타이머를 시작하세요. 화면을 벗어나면 멈춰요.</p>`
  );
}
const audio = (action) => (quiet() ? "" : btn("듣기", action, "small"));
const mark = (id, label) =>
  `<div class="row gap">${btn(ahead ? "‹ 예습 목록" : "‹ 오늘의 학습", "go:0")}${btn(lesson().task[id] ? "✓ 완료 · 돌아가기" : label, "done:" + id, "primary")}</div>`;
function review(p) {
  let c = due()[0],
    retry = false;
  if (!c && log().retry?.length) {
    retry = true;
    c = state.cards[log().retry[0]];
  }
  const warmup = state.cards.slice(-3).map((c) => [c.en, c.ko, c]);
  const dates = state.cards.filter((c) => c.due > day).map((c) => c.due);
  return (
    head("스마트 복습", `예정 ${due().length}개 · 다시 보기 ${log().retry?.length || 0}개`) +
    (c
      ? `<section class="panel center"><span class="mark">${retry ? "오늘 틀린 표현 다시 보기" : stamp(c.due) + " 복습 · " + (c.step + 1) + "단계"}</span>
 <div class="prompt">${esc(c.ko)}</div><p>${quiet() ? "화면을 보고 영어로 떠올려 보세요." : "5초 안에 영어로 답해 보세요."}</p>
 <input id="guess" placeholder="영어 답 입력 (선택)" aria-label="복습 답" autocomplete="off"><div class="gap">${btn("정답 확인", "reveal", "primary")}</div>
 <div id="solution" hidden><div class="gap">${english(c.en, c)}${audio("readCard:" + state.cards.indexOf(c))}</div><p>답과 비교한 뒤 기억한 정도를 골라 주세요.</p>
 <div class="cluster gap" style="justify-content:center">${retry ? btn("다시 확인했어요 · 내일 복습", "retry", "primary") : ["모름", "어려움", "기억남", "쉬움"].map((t, i) => btn(t, "grade:" + i, i > 1 ? "soft" : "")).join("")}</div></div></section>`
      : `<section class="panel"><h2>오늘 예정된 복습이 없어요</h2><p>${dates.length ? "다음 복습은 " + stamp(Math.min(...dates)) + "이에요." : "첫날에는 오늘 표현을 미리 익히세요."} 뜻을 보고 영어를 떠올리세요.</p>
 ${(warmup.length ? warmup : p.cards.slice(0, 3)).map(([en, ko, card]) => `<details class="item"><summary>${esc(ko)}</summary>${english(en, card)}</details>`).join("")}</section>`) +
    mark("review", "복습 마치기") +
    `<div class="panel"><h3>복습 간격</h3><p>기본 일정은 학습 1 · 3 · 7 · 14 · 30 · 60 · 90일 뒤예요. 늦게 풀면 실제 복습일부터 다음 간격을 계산해요. 모르면 처음부터, 어려우면 같은 단계로 내일 다시 봐요. 쉬우면 한 단계를 건너뛰어요.</p></div>`
  );
}
function book() {
  return (
    head("내 단어장", state.cards.length + "개 저장") +
    `<section class="panel"><details><summary>＋ 단어 또는 표현 추가</summary><form id="newCard"><label>영어<input required maxlength="300" name="english"></label><label>한국어 뜻<input required maxlength="300" name="korean"></label><label>한글 발음 또는 문장 연음 (선택)<input maxlength="400" name="reading" placeholder="교재에 없는 표현만 입력하세요"></label><label>단어의 미국식 IPA (선택)<input maxlength="90" name="ipa" placeholder="예) ˈtʃɪli"></label><button class="primary">저장하고 내일부터 복습</button></form></details>
 <p class="hint">교재의 NGSL 단어와 대사, 오늘의 카드, 틀린 문제를 한곳에 모아요.</p></section>
 <section class="panel"><input id="filter" type="search" aria-label="단어 검색" placeholder="영어 또는 한국어 검색"><label class="cluster"><input type="checkbox" id="weak">어려운 항목만</label><div id="entries"></div></section>`
  );
}
function list() {
  const q = $("filter").value.toLowerCase();
  $("entries").innerHTML =
    state.cards
      .map((c, i) => ({ ...c, i }))
      .reverse()
      .filter((c) => (!$("weak").checked || c.weak) && (c.en + " " + c.ko).toLowerCase().includes(q))
      .map(
        (
          c,
        ) => `<div class="row item"><div class="body"><small>${c.weak ? "다시 연습 · " : ""}${c.due == null ? "장기 복습 완료" : c.due <= day ? "복습할 차례" : "다음 복습 " + stamp(c.due)} · 오답 ${c.wrong}회</small>${english(c.en, c, c.ko)}</div>
 ${audio("readCard:" + c.i)}${btn("오늘 복습", "again:" + c.i, "small")}${btn("삭제", "remove:" + c.i, "small")}</div>`,
      )
      .join("") || "<p>표시할 카드가 없어요.</p>";
}
function weeklyTest(p) {
  const answers = lesson().exam || {},
    attempts = Object.keys(answers).length;
  return (
    head("주간 점검", topics[p.w]) +
    `<section class="panel"><div class="row"><h2>뜻을 보고 영어로 떠올리세요</h2><span class="mark">${Object.values(answers).filter(Boolean).length} / 5 성공</span></div>
 <p>각 답변을 펼쳐 스스로 평가하세요. 막힌 표현은 오늘의 복습에 들어가요.</p>
 ${p.cards
   .map(
     (
       [e, k],
       i,
     ) => `<details class="item"><summary>${i + 1}. ${esc(k)}　${i in answers ? (answers[i] ? "✓ 성공" : "다시 연습") : ""}</summary>${english(e)}
 <div class="cluster gap">${audio("word:" + i)}${i in answers ? "" : btn("막혔어요", "miss:" + i) + btn("기억났어요", "hit:" + i, "soft")}</div></details>`,
   )
   .join("")}
 </section>${attempts === 5 ? mark("vocab", "점검 완료") : btn(ahead ? "예습 목록으로" : "오늘의 학습으로", "go:0", "gap")}`
  );
}
function cards(p) {
  if (p.dow === 5) return weeklyTest(p);
  return (
    head(
      p.weekly ? "이번 주 점검" : ahead ? "예습 카드" : "오늘의 카드",
      `${p.w + 1}주차 · ${p.cards.length}개`,
    ) +
    `<p>먼저 영어를 떠올리고 뜻을 눌러 확인하세요. 단어 아래에는 한글 발음과 미국식 발음기호가, 문장 아래에는 이어 말할 때의 소리가 나와요.</p>
 <section class="panel">${p.cards.map(([e, k], i) => `<details class="item"><summary>${i + 1}. ${esc(k)} ${i === 2 && p.muse ? '<span class="mark">뮤즈 응용</span>' : ""}</summary>${english(e)}<div class="cluster gap">${audio("word:" + i)}${btn("다시 연습", "weak:" + i, "small")}</div></details>`).join("")}
 <small class="gap">학습을 마치면 전체 카드가 단어장에 저장돼요. 새 항목은 내일부터 복습해요.</small></section>${mark("vocab", "카드 학습 완료")}`
  );
}
let revealAll = false,
  hideMe = true;
function currentScene(p) {
  if (tab === 8 && preview !== null) return lessonAt(preview)?.muse ?? p.scene;
  return tab === 8 && p.muse ? p.muse : course[preview ?? p.i];
}
function contextLines(scene) {
  if (!scene.full) return "";
  return `<details class="inset"><summary>상황극 전체 ${scene.full.length}줄 보기</summary>
 ${quiet() ? "" : btn("전체 상황극 듣기", "full", "small")}
 ${scene.full.map(([en, ko, me], i) => `<div class="item"><small>${me ? "나" : "상대"} ${i === scene.offset || i === scene.offset + 1 ? "· 오늘의 문답" : ""}</small>${english(en, null, ko)}</div>`).join("")}</details>`;
}
function drill(p) {
  let scene = currentScene(p);
  return (
    head(
      tab === 8 ? "뮤즈 응용 · " + (quiet() ? "무음 훈련" : "문답") : quiet() ? "무음 훈련" : "듣기·말하기",
      `교재 ${scene.batch ?? Math.ceil(scene.id / 10)}회차 · 상황극 ${scene.number ?? ((scene.id - 1) % 10) + 1}`,
    ) +
    `<section class="panel"><h2>${esc(scene.title)}</h2>
 <p>${quiet() ? "내 대사를 가리고 영어로 직접 입력하세요." : "대본 없이 듣고, 상대 대사를 다시 들은 뒤 내 순서에 대답하세요."}</p>
 ${contextLines(scene)}
 ${
   quiet()
     ? ""
     : `<div class="cluster gap">${btn("▶ 전체 듣기", "play", "primary")}${btn("상대만 듣기", "other")}${btn("정지", "stop")}
 <select aria-label="재생 속도" id="speed" style="width:auto">${[0.65, 0.8, 0.9, 1, 1.2].map((n) => `<option value="${n}" ${n === state.speed ? "selected" : ""}>${n}배속</option>`).join("")}</select>
 <select aria-label="반복" id="repeat" style="width:auto"><option value="1">1회</option><option value="2">2회 반복</option><option value="3">3회 반복</option></select></div>`
 }
 <div class="cluster gap">${btn(revealAll ? "대본 가리기" : "대본 보기", "script", "soft")}${btn(hideMe ? "내 대사 보기" : "내 대사 가리기", "mine")}</div>
 ${scene.lines
   .map(
     ([en, ko, m], i) => `<div class="inset ${m ? "mine" : ""}">
 <div class="row"><b>${m ? "나" : "상대"} · ${i + 1}</b><div class="cluster">${audio("line:" + i)}${btn("＋ 단어장", "star:" + i, "small")}</div></div>
 ${m ? `<p>${esc(ko)}</p><input id="answer${i}" aria-label="대사 ${i + 1} 영어 답" autocomplete="off" placeholder="영어로 답하기"><div class="cluster">${btn("예문과 비교", "compare:" + i, "small")}${quiet() ? "" : btn("마이크로 답하기", "mic:" + i, "small")}</div><small role="status" id="result${i}"></small>` : ""}
 <details id="detail${i}" class="gap" data-mine="${m}" ${m ? (!hideMe ? "open" : "") : revealAll || quiet() ? "open" : ""}><summary>${m ? "예시 답변" : "대사와 뜻"}</summary>${english(en, null, m ? "" : ko)}</details></div>`,
   )
   .join("")}
 <div class="inset"><b>새로운 상황</b><p>${esc(scene.goal)} ${quiet() ? "영어로 한 줄 적어 보세요." : ""}</p><textarea aria-label="응용 답변" id="variation" placeholder="나만의 답변" rows="2">${esc(lesson().draft?.[scene.id] || "")}</textarea></div>
 <small>예문 일치는 참고용이에요. 의미가 통하는 다른 표현도 정답일 수 있어요. ${quiet() ? "" : "마이크는 브라우저 음성 인식을 사용하며 음성이 인식 서비스로 전송될 수 있어요."}</small></section>
 ${tab === 8 ? (preview !== null ? btn("과정표로 돌아가기", "go:5", "gap") : mark("muse", "응용 연습 완료")) : preview != null && preview !== p.i ? btn("오늘 장면으로 돌아가기", "go:3", "gap") : `<div class="cluster gap">${btn(quiet() ? "읽기 완료" : "듣기 완료", "done:read", "soft")}${btn(quiet() ? "타이핑 완료" : "말하기 완료", "done:role", "primary")}</div>`}`
  );
}
function compare(i, scene) {
  const v = $("answer" + i).value;
  if (!v.trim()) {
    toast("먼저 답을 입력하세요.");
    return;
  }
  const [en, ko] = scene.lines[i],
    ok = norm(v) === norm(en);
  $("detail" + i).open = true;
  $("result" + i).textContent = ok
    ? "예문과 일치해요."
    : "예문과 달라요. 다시 연습할 수 있도록 단어장에 넣었어요.";
  if (!ok) add(en, ko, true);
  touch();
}
function listen(i, scene) {
  if (quiet()) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const out = $("result" + i);
  if (!SR) {
    out.textContent = "이 브라우저는 음성 인식을 지원하지 않아요. 답을 입력해 주세요.";
    return;
  }
  stop();
  try {
    const r = (voice = new SR());
    r.lang = "en-US";
    r.interimResults = false;
    out.textContent = "듣고 있어요…";
    r.onresult = (e) => {
      if (phase(today()) !== 0) {
        $("answer" + i).value = e.results[0][0].transcript;
        compare(i, scene);
      }
    };
    r.onerror = () => (out.textContent = "인식할 수 없어요. 마이크 권한을 확인하거나 직접 입력하세요.");
    r.onend = () => {
      if (out.textContent === "듣고 있어요…") out.textContent = "다시 시도해 주세요.";
      voice = null;
    };
    r.start();
  } catch {
    out.textContent = "마이크를 사용할 수 없어요. 직접 입력하세요.";
  }
}
function chat(p) {
  const last = used().find((d) => d < day && phase(d) === 0 && state.logs[d].pos != null);
  let extra =
    last == null
      ? ""
      : course[
          Math.floor((state.logs[last].pos % 84) / 7) * 5 + Math.min(4, state.logs[last].pos % 7)
        ].cards
          .slice(0, 2)
          .map((c) => c[0])
          .join(" / ");
  if (last != null && state.logs[last].muse) extra += " / " + state.logs[last].muse.card[0];
  let prompt = `영어 초보인 나와 친구처럼 대화해 줘. 지금 상황은 ‘${p.scene.title}’. 목표는 ${goals[p.w]}야.
내가 연습할 표현은 ${p.cards
    .filter((c, i) => !p.muse || i !== 2)
    .map((c) => c[0])
    .join(" / ")}.
${p.muse ? `두 번째 연습에서는 ‘${p.muse.title}’ 장면으로 전환해 줘. 네 대사는 “${p.muse.lines.find((l) => !l[2])[0]}”이고, 내가 “${p.muse.card[0]}”를 직접 말하도록 유도해 줘. ${p.muse.lines[0][2] ? "이 장면은 내가 먼저 시작할게." : "네가 먼저 시작해 줘."} 내 답은 미리 말하지 마.` : ""}
${phase() === 2 ? "상황을 바꾸고 예상하지 못한 질문을 하나 넣어 줘. " + p.scene.goal : extra ? "지난번에 배운 " + extra + "도 복습할 기회를 줘." : "먼저 반갑게 인사한 뒤 짧은 질문으로 시작해 줘."}
한 번에 쉬운 영어 한 문장만 천천히 말하고 내 답을 기다려. 내가 막히면 쉬운 영어로 다시 묻고 그 뒤에만 한국어 힌트를 줘. 내가 너에게도 질문하도록 유도해 줘. 다섯 번 주고받은 후 한 문장만 골라 한국어로 교정하고 내가 다시 써 보게 해 줘. 교정할 때만 문장 밑에 미국식 연음과 약화를 반영한 한글 발음을, 핵심 단어 밑에 한글 발음과 미국식 IPA를 적어 줘. 발음 표기는 화면에만 표시하고 소리 내어 읽지 마. 지금 먼저 말을 걸어 줘.`;
  return (
    head("GPT 회화", shift()) +
    `<section class="panel"><h2>${esc(p.scene.title)}</h2><p>요청문을 복사해 ChatGPT 대화창에 붙여넣고 전송하세요. 음성 모드는 직접 켜 주세요. 대화를 마치면 돌아와서 체크하세요.</p>
 <textarea rows="11" id="copyText" aria-label="회화 요청문">${esc(prompt)}</textarea>
 <div class="cluster">${btn("1. 요청문 복사", "copy", "primary")}<a class="button" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">2. ChatGPT 열기 ↗</a></div>
 <small class="gap">개인 진도와 대화 내용은 자동 전송되지 않아요. 교정받은 문장은 내 단어장에 직접 추가할 수 있어요.</small></section>${mark("chat", "회화 완료")}`
  );
}
function route(p) {
  return (
    head(
      "12주 과정",
      `${Math.min(84, state.next)} / 84일 완료${state.next > 84 ? " · 추가 " + (state.next - 84) + "일" : ""}`,
    ) +
    `<p>매주 새 장면 5일, 점검 1일, 가벼운 복습 1일이에요. 과정표에서 연습하면 진도는 바뀌지 않아요. 예습을 저장하려면 오늘 수업을 마친 뒤 ‘내일 학습 미리 하기’를 누르세요.</p>` +
    topics
      .map(
        (
          t,
          w,
        ) => `<details class="panel" ${p.w === w ? "open" : ""}><summary>${w + 1}주 · ${t}　<small>${Math.min(7, Math.max(0, state.next - 7 * w))} / 7일</small></summary>
 <p>목표 · ${goals[w]}</p>${course
   .slice(w * 5, w * 5 + 5)
   .map((s, i) => {
     const position = Math.floor(p.pos / 84) * 84 + w * 7 + i;
     const sample = position === p.pos ? p.muse : lessonAt(position)?.muse;
     return `<div class="row item"><span class="body">${position < state.next ? "✓ " : ""}${i + 1}일 · ${esc(s.title)}${sample ? `<small>뮤즈 응용 · ${esc(sample.title)}</small>` : ""}</span><div class="cluster">${btn("기본 연습", "preview:" + (w * 5 + i), "small")}${sample ? btn("응용 연습", position === p.pos ? "go:8" : "past:" + position, "small soft") : ""}</div></div>`;
   })
   .join("")}
 <p>6일 · 핵심 표현 5개 점검<br>7일 · 어려웠던 표현 복습</p></details>`,
      )
      .join("")
  );
}
function stats(p) {
  let days = used(),
    streak = 0,
    start = days[0] === day ? day : day - 1;
  while (state.logs[start - streak]?.active) streak++;
  let r = rate(day - 6, day, true),
    total = rate(day - 6, day),
    sum = days.reduce((s, d) => s + state.logs[d].seconds, 0);
  const stat = (title, value, sub) =>
    `<div class="panel"><small>${title}</small><div class="metric">${value}</div><small>${sub}</small></div>`;
  const format = (r) => (r.n ? `${r.pct}% (${r.ok}/${r.n})` : "기록 대기");
  return (
    head("학습 통계", "이 브라우저 기준") +
    `<div class="duo">${stat("연속 학습", streak + "일", "누적 " + days.length + "일 · 학습 활동 기준")}${stat("누적 측정 시간", Math.floor(sum / 60) + "분 " + (sum % 60) + "초", "오늘 " + Math.floor(log().seconds / 60) + "분 · 타이머 기준")}
 ${stat("최근 7일 복습 성공률", format(total), "기억남 또는 쉬움으로 평가한 비율")}${stat("7일 뒤 기억률", format(r), "최근 7일 · 학습 7일 후 첫 복습만 집계")}</div>
 <div class="panel"><h2>이번 주 학습 시간</h2><div class="bars">${Array.from({ length: 7 }, (_, i) => {
   let d = day - 6 + i,
     s = state.logs[d]?.seconds || 0;
   return `<div>${Math.floor(s / 60)}분<i style="height:${Math.min(108, s * 0.03)}px"></i>${stamp(d)}</div>`;
 }).join("")}</div>
 <p>최근 7일과 직전 7일에 각각 10개 이상 복습하고 7일 뒤 기억률이 모두 90% 이상이면 5주차부터 최대 7개, 9주차부터 최대 8개로 늘려요. 최근 기억률이 80% 미만이거나 복습이 25개를 넘으면 3개로 줄여요.</p></div>
 <div class="panel"><h2>주간 실전 점검</h2><p>${quiet() ? "실전 듣기와 말하기는 비번에 진행해 주세요." : '<a href="https://learnenglish.britishcouncil.org/free-resources/listening/a1" target="_blank" rel="noopener">처음 듣는 영어 대화 ↗</a>에서 핵심 정보 3개를 찾고 GPT 질문 5개에 각각 5초 안에 답해 보세요.'}</p>
 ${topics.map((_, w) => `<details class="item" ${w === p.w ? "open" : ""}><summary>${w + 1}주 · ${topics[w]}</summary>${[3, 5].map((n, j) => `<label>${j ? "답한 질문" : "알아들은 정보"}<select data-score="${w}-${j}"><option value="">미기록</option>${Array.from({ length: n + 1 }, (_, v) => `<option value="${v}" ${state.scores?.[w + "-" + j] === String(v) ? "selected" : ""}>${v} / ${n}</option>`).join("")}</select></label>`).join("")}</details>`).join("")}</div>
 <div class="panel"><h2>최근 활동</h2>${
   days
     .slice(0, 14)
     .map(
       (d) =>
         `<div class="row item"><span>${iso(d)} · ${shift(d)}</span><small>${Math.floor(state.logs[d].seconds / 60)}분 · ${state.logs[d].total}개 복습 · ${state.logs[d].exam ? "주간 점검 " + Object.values(state.logs[d].exam).filter(Boolean).length + "/5 · " : ""}${state.logs[d].finished ? "완료" : "학습"}</small></div>`,
     )
     .join("") || "<p>카드 학습을 마치거나 타이머를 시작하세요.</p>"
 }</div>`
  );
}
function render() {
  if (tab === 4 && quiet()) tab = 0;
  nav();
  const p = plan();
  if (tab === 8 && !p.muse && preview === null) tab = 0;
  const banner = ahead
    ? `<div class="row pad"><b>내일 예습</b>${btn("‹ 오늘로 돌아가기", "backToday", "small soft")}</div>`
    : "";
  $("page").innerHTML = banner + [home, review, book, drill, chat, route, stats, cards, drill][tab](p);
  if (tab === 2) list();
}
function go(t, i = null) {
  stop();
  tab = t;
  preview = i;
  revealAll = false;
  hideMe = true;
  if ([3, 4, 7, 8].includes(t) && i === null) {
    ensure();
    save();
  }
  render();
  $("page").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function prefs() {
  const s = state.settings;
  $("cycle").value = s.anchor == null ? "all" : "shift";
  $("anchor").value = iso(s.anchor ?? day);
  $("team").value = s.team;
  $("limit").value = s.limit;
  $("cycle").onchange();
  $("settings").showModal();
}
$("cycle").onchange = () => {
  $("rota").hidden = $("cycle").value === "all";
  $("anchor").required = !$("rota").hidden;
};
$("shift").onclick = prefs;
$("dismiss").onclick = () => $("settings").close();
$("prefs").onsubmit = (e) => {
  e.preventDefault();
  const anchor = $("cycle").value === "shift" ? parse($("anchor").value) : null;
  state.settings = {
    anchor,
    team: anchor == null ? "" : $("team").value,
    limit: +$("limit").value,
    configured: true,
  };
  ahead = false;
  if (!log().task.vocab) delete log().size;
  save();
  $("settings").close();
  go(0);
};
function complete(id, flag = true) {
  const p = ensure(id !== "review"),
    l = lesson();
  if (l.finished) {
    go(0);
    return;
  }
  if (flag && id === "vocab" && !l.task.vocab) p.cards.forEach(([en, ko]) => add(en, ko));
  l.task[id] = flag;
  touch();
  go(0);
}
function roll() {
  if (today() === day) return false;
  pause();
  save();
  day = today();
  resumeAhead();
  refreshMuse();
  $("settings").close();
  go(0);
  toast("한국 날짜가 바뀌어 오늘 일정으로 돌아왔어요.");
  return true;
}
document.addEventListener("click", async (e) => {
  let el = e.target.closest("[data-action]");
  if (!el || roll()) return;
  if (el.closest("#nav") && el.dataset.action !== "go:3") ahead = false;
  let [cmd, a] = el.dataset.action.split(":"),
    n = Number(a),
    p = plan(),
    scene = currentScene(p),
    l = lesson();
  switch (cmd) {
    case "ahead":
      openAhead();
      break;
    case "backToday":
      ahead = false;
      go(0);
      break;
    case "sync":
      refreshMuse(true);
      toast("최신 교재를 확인하고 있어요.");
      break;
    case "go":
      go(n);
      break;
    case "prefs":
      prefs();
      break;
    case "check":
      if (
        ahead &&
        a === "vocab" &&
        p.dow === 5 &&
        !l.task.vocab &&
        Object.keys(l.exam || {}).length !== 5
      ) {
        go(7);
        break;
      }
      complete(a, !l.task[a]);
      break;
    case "done":
      complete(a);
      break;
    case "finish":
      if (!ahead && !l.finished && jobs(p).every(([k]) => l.task[k])) {
        l.finished = true;
        state.next = p.pos + 1;
        pause();
        touch();
        go(0);
        toast("오늘 학습을 마쳤어요.");
      }
      break;
    case "preview":
      go(3, n);
      break;
    case "past":
      if (lessonAt(n)) go(8, n);
      break;
    case "full":
      if (!quiet() && scene.full) speak(scene.full.map((l) => l[0]));
      break;
    case "reveal":
      $("solution").hidden = false;
      el.hidden = true;
      break;
    case "grade":
      if (due()[0]) grade(due()[0], n);
      render();
      break;
    case "retry":
      l.retry.shift();
      touch();
      render();
      break;
    case "hit":
    case "miss":
      l.exam ??= {};
      l.exam[n] = cmd === "hit";
      if (cmd === "miss") add(...p.cards[n], true);
      touch();
      render();
      break;
    case "weak":
      add(...p.cards[n], true);
      touch();
      toast("오늘 복습에 추가했어요.");
      break;
    case "word":
      speak([p.cards[n][0]]);
      break;
    case "readCard":
      speak([state.cards[n].en]);
      break;
    case "again":
      state.cards[n].due = day;
      save();
      list();
      toast("오늘 복습에 추가했어요.");
      break;
    case "remove":
      if (confirm("이 항목과 복습 일정을 단어장에서 삭제할까요?")) {
        state.cards.splice(n, 1);
        for (let o of Object.values(state.logs))
          if (o.retry) o.retry = o.retry.filter((v) => v !== n).map((v) => (v > n ? v - 1 : v));
        save();
        list();
      }
      break;
    case "script":
    case "mine":
      if (cmd === "script") {
        revealAll = !revealAll;
        el.textContent = revealAll ? "대본 가리기" : "대본 보기";
      } else {
        hideMe = !hideMe;
        el.textContent = hideMe ? "내 대사 보기" : "내 대사 가리기";
      }
      document.querySelectorAll("[data-mine]").forEach((d) => {
        if (d.dataset.mine === "1" && cmd === "mine") d.open = !hideMe;
        if (d.dataset.mine === "0" && cmd === "script") d.open = revealAll;
      });
      break;
    case "other":
    case "play":
    case "line":
      if (!quiet())
        speak(
          scene.lines
            .filter((x, i) => cmd === "play" || (cmd === "line" ? i === n : !x[2]))
            .map((x) => x[0]),
          +$("repeat").value,
        );
      break;
    case "stop":
      stop();
      break;
    case "star":
      add(...scene.lines[n].slice(0, 2));
      touch();
      toast("내 단어장에 저장했어요.");
      break;
    case "compare":
      compare(n, scene);
      break;
    case "mic":
      listen(n, scene);
      break;
    case "copy":
      if (quiet()) break;
      try {
        await navigator.clipboard.writeText($("copyText").value);
        toast("요청문을 복사했어요. ChatGPT 대화창에 붙여넣으세요.");
      } catch {
        $("copyText")?.select();
        toast("선택된 요청문을 직접 복사하세요.");
      }
      break;
  }
});
$("page").oninput = (e) => {
  let el = e.target;
  if (["filter", "weak"].includes(el.id)) list();
  if (el.id === "variation") {
    let l = lesson();
    l.draft ??= {};
    l.draft[currentScene(plan()).id] = el.value;
    touch();
  }
};
$("page").onchange = (e) => {
  if (e.target.id === "speed") {
    state.speed = +e.target.value;
    save();
  }
  let k = e.target.dataset.score;
  if (k) {
    state.scores ??= {};
    state.scores[k] = e.target.value;
    touch();
  }
};
$("page").onsubmit = (e) => {
  e.preventDefault();
  let data = new FormData(e.target),
    en = data.get("english").trim(),
    ko = data.get("korean").trim();
  if (!en || !ko) {
    toast("영어와 뜻을 모두 입력하세요.");
    return;
  }
  const card = add(en, ko);
  const reading = data.get("reading").trim(),
    ipa = data
      .get("ipa")
      .trim()
      .replace(/^\/|\/$/g, "");
  if (reading) card.reading = reading;
  if (ipa) card.ipa = ipa;
  touch();
  e.target.reset();
  $("filter").value = "";
  $("weak").checked = false;
  list();
  toast("단어장에 저장했어요.");
};
window.addEventListener("storage", (e) => {
  if (e.key === key) {
    pause();
    load();
    resumeAhead();
    go(0);
  } else if (e.key === inbox && e.newValue) {
    collect();
    if (tab === 2) list();
  }
});
window.addEventListener("pagehide", () => {
  stop();
  if (interval) {
    pause();
    touch();
  }
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) {
    load();
    resumeAhead();
    collect();
    go(0);
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stop();
    if (interval) {
      pause();
      touch();
    }
  } else {
    roll();
    refreshMuse();
  }
});
setInterval(roll, 15000);
setInterval(() => refreshMuse(), 60000);
refreshMuse();
render();
