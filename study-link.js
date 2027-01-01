// Only saved textbook items enter the study notebook.
(() => {
  const key = "der.study.inbox";
  // Muse rebuilds the textbook daily. Load the shared word guide from this persistent bridge.
  const guide = document.createElement("script");
  guide.src = new URL("word-guide.js?v=1", document.currentScript.src).href;
  guide.onload = () => {
    WordGuide.register(EN_SKITS);
    for (const node of document.querySelectorAll("#listView,#reviewCard,#quizCard")) decorateWords(node);
  };
  document.head.append(guide);
  function decorateWords(node) {
    if (langMode !== "en" || typeof WordGuide === "undefined") return;
    for (const section of node.querySelectorAll(".bubble, #quizDetails")) {
      const words = section.querySelector(".words, .correct-words");
      const en = section.querySelector(".en, .correct-en");
      if (en && words && !words.querySelector(".word-guide"))
        words.insertAdjacentHTML("beforeend", WordGuide.html(en.textContent));
    }
  }
  function queue(en, ko, missed = false) {
    try {
      let items = JSON.parse(localStorage.getItem(key) || "[]");
      if (!items.some((c) => c[0] === en && c[2] === missed)) items.push([en, ko, missed]);
      localStorage.setItem(key, JSON.stringify(items));
      return true;
    } catch {
      return false;
    }
  }
  function button(el, en, ko) {
    const b = document.createElement("button");
    b.className = "save-study";
    b.type = "button";
    b.textContent = "＋ 단어장";
    b.onclick = () => {
      b.textContent = queue(en, ko) ? "✓ 저장됨" : "저장 실패";
    };
    el.append(b);
  }
  function decorate(node) {
    if (langMode !== "en") return;
    decorateWords(node);
    for (const el of node.querySelectorAll(".dialogue .bubble")) {
      if (el.querySelector(".save-study")) continue;
      const k = el.querySelector(".ko"),
        en = el.querySelector(".en");
      if (k && en) button(el.querySelector(".who"), en.textContent, k.textContent);
    }
    for (const el of node.querySelectorAll("[data-ngsl-speak]")) {
      const cell = el.closest(".ngsl-row")?.querySelector(".ngsl-meaning"),
        word = el.dataset.ngslSpeak;
      if (cell && !cell.querySelector(".save-study") && NGSL_MEAN[word])
        button(cell, word, NGSL_MEAN[word].join(" · "));
    }
  }
  for (let el of document.querySelectorAll("#listView,#reviewCard,#ngslTable")) {
    let obs = new MutationObserver(() => {
      obs.disconnect();
      decorate(el);
      obs.observe(el, { childList: true, subtree: true });
    });
    decorate(el);
    obs.observe(el, { childList: true, subtree: true });
  }
  new MutationObserver(() => {
    decorateWords(document.getElementById("quizCard"));
    const feedback = document.getElementById("quizFeedback");
    if (
      langMode === "en" &&
      quizCurrent &&
      feedback?.classList.contains("try") &&
      quizFinished &&
      !quizCounted &&
      !feedback.dataset.queued
    ) {
      if (queue(quizCurrent.line.en, quizCurrent.line.ko, true)) {
        feedback.dataset.queued = "1";
        feedback.append(" 오늘의 학습에서 다시 복습할 수 있어요.");
      }
    }
  }).observe(document.getElementById("quizCard"), { subtree: true, childList: true });
})();
