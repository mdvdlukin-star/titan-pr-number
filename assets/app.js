/* ============================================================
   Титан · PR-отдел — анкета
   ============================================================ */

const CONFIG = window.TITAN_CONFIG || { apiUrl: "", demoMode: true };
const DRAFT_KEY = "titan-pr-number-draft-v1";
const DEMO_KEY = "titan-pr-number-demo-responses-v1";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const form = $("#briefForm");
const steps = $$(".step", form);
const done = $("#done");
const toastEl = $("#toast");

const state = {
  fields: {},
  groups: {},
  refs: [],
  step: 0,
};

let saveTimer = null;
let maxVisited = 0;

/* ---------- helpers ---------- */

const escapeHtml = (value = "") =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("is-visible");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toastEl.classList.remove("is-visible"), 2800);
}

function nowIso() {
  return new Date().toISOString();
}

function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

/* ---------- draft ---------- */

function collectRefs() {
  return $$(".ref-row", $("#refList"))
    .map((row) => ({
      link: $(".ref-link", row)?.value.trim() || "",
      note: $(".ref-note", row)?.value.trim() || "",
    }))
    .filter((ref) => ref.link || ref.note);
}

function save(immediate = false) {
  clearTimeout(saveTimer);
  const run = () => {
    state.refs = collectRefs();
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
      const el = $("#saveState");
      el.textContent = "Сохранено";
      el.classList.add("is-saved");
    } catch {}
  };
  if (immediate) run();
  else saveTimer = setTimeout(run, 350);
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return false;
    state.fields = data.fields || {};
    state.groups = data.groups || {};
    state.refs = Array.isArray(data.refs) ? data.refs : [];
    state.step = Number.isInteger(data.step) ? data.step : 0;
    maxVisited = state.step || 0;
    return true;
  } catch {
    return false;
  }
}

/* ---------- DOM sync ---------- */

function applyState() {
  $$("[data-field]", form).forEach((el) => {
    const key = el.dataset.field;
    if (!(key in state.fields)) return;
    if (el.type === "range") {
      el.value = state.fields[key];
      updateSlider(el);
    } else if (el.tagName === "SELECT") {
      const value = state.fields[key];
      const ok = Array.from(el.options).some((o) => o.value === value || o.text === value);
      el.value = ok ? value : "";
    } else {
      el.value = state.fields[key] ?? "";
    }
  });

  $$("[data-group]", form).forEach((group) => {
    const values = state.groups[group.dataset.group] || [];
    $$("[data-value]", group).forEach((btn) => {
      btn.setAttribute("aria-pressed", String(values.includes(btn.dataset.value)));
    });
  });

  if ($("#consent")) $("#consent").checked = !!state.fields.consent;
  renderRefs(state.refs.length ? state.refs : [{ link: "", note: "" }]);
  updateStyleCount();
  updateProgress();
}

function renderRefs(refs) {
  const list = $("#refList");
  list.innerHTML = "";
  refs.forEach((ref) => list.appendChild(createRefRow(ref)));
}

function createRefRow(ref = {}) {
  const row = document.createElement("div");
  row.className = "ref-row";
  row.innerHTML = `
    <label class="field">
      <span class="label">Ссылка</span>
      <input type="url" class="ref-link" placeholder="https://youtube.com/…">
    </label>
    <label class="field">
      <span class="label">Что именно</span>
      <input type="text" class="ref-note" placeholder="Темп, свет, поворот">
    </label>
    <button type="button" class="ref-remove" aria-label="Удалить">×</button>
  `;
  $(".ref-link", row).value = ref.link || "";
  $(".ref-note", row).value = ref.note || "";
  return row;
}

/* ---------- steps ---------- */

function updateProgress() {
  const current = Math.min(state.step, steps.length - 1);
  $("#stepCounter").textContent = `${String(current + 1).padStart(2, "0")} / ${String(steps.length).padStart(2, "0")}`;
  $$("#miniSteps i").forEach((dot, i) => {
    dot.classList.toggle("is-current", i === current);
    dot.classList.toggle("is-done", i < current);
  });
}

function goToStep(index, { scroll = true, persist = true } = {}) {
  const target = Math.max(0, Math.min(index, steps.length - 1));
  state.step = target;
  maxVisited = Math.max(maxVisited, target);
  steps.forEach((s, i) => s.classList.toggle("is-active", i === target));
  done.hidden = true;
  updateProgress();
  if (persist) save(true);
  if (scroll) window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- groups ---------- */

function initSelectGroups() {
  $$("[data-group]", form).forEach((group) => {
    const name = group.dataset.group;
    const single = group.dataset.single === "true";
    const max = Number(group.dataset.max || 0);

    $$("[data-value]", group).forEach((btn) => {
      btn.addEventListener("click", () => {
        const value = btn.dataset.value;
        const current = state.groups[name] || [];
        const pressed = current.includes(value);
        let next;

        if (single) next = pressed ? [] : [value];
        else if (pressed) next = current.filter((v) => v !== value);
        else if (max && current.length >= max) {
          toast(`Можно выбрать не больше ${max}`);
          return;
        } else next = [...current, value];

        state.groups[name] = next;
        $$("[data-value]", group).forEach((b) => {
          b.setAttribute("aria-pressed", String(next.includes(b.dataset.value)));
        });

        if (group.dataset.requiredGroup) {
          $(`[data-error-for="${group.dataset.requiredGroup}"]`)?.classList.remove("is-visible");
        }

        updateStyleCount();
        save();
      });
    });
  });
}

function updateStyleCount() {
  const el = $("#styleCount");
  if (el) el.textContent = (state.groups.styles || []).length;
}

/* ---------- sliders & fields ---------- */

function updateSlider(el) {
  const value = Number(el.value);
  el.style.setProperty("--fill", `${value}%`);
  const output = el.id === "risk" ? $("#riskOut") : null;
  if (output) output.textContent = value;
}

function initSliders() {
  $$("[data-slider]", form).forEach((el) => {
    updateSlider(el);
    el.addEventListener("input", () => {
      updateSlider(el);
      state.fields[el.dataset.field] = el.value;
      save();
    });
  });
}

function initFields() {
  $$("[data-field]", form).forEach((el) => {
    if (el.type === "range") return;
    const evt = el.tagName === "SELECT" ? "change" : "input";
    el.addEventListener(evt, () => {
      state.fields[el.dataset.field] = el.type === "checkbox" ? el.checked : el.value;
      const field = el.closest(".field");
      if (field && (el.type === "checkbox" || el.value.trim())) field.classList.remove("has-error");
      save();
    });
  });

  $("#consent")?.addEventListener("change", (event) => {
    state.fields.consent = event.target.checked;
    if (event.target.checked) $(".consent-error")?.classList.remove("is-visible");
    save();
  });
}

/* ---------- validation ---------- */

function clearErrors(stepEl) {
  $$(".field.has-error", stepEl).forEach((f) => f.classList.remove("has-error"));
  $$(".group-error", stepEl).forEach((e) => e.classList.remove("is-visible"));
}

function validateStep(index) {
  const stepEl = steps[index];
  if (!stepEl) return true;
  clearErrors(stepEl);
  let valid = true;

  $$("[data-required]", stepEl).forEach((input) => {
    if (input.type === "checkbox") {
      if (!input.checked) {
        $(".consent-error")?.classList.add("is-visible");
        valid = false;
      }
      return;
    }
    if (!input.value.trim()) {
      input.closest(".field")?.classList.add("has-error");
      valid = false;
    }
  });

  $$("[data-required-group]", stepEl).forEach((group) => {
    if (!(state.groups[group.dataset.requiredGroup] || []).length) {
      $(`[data-error-for="${group.dataset.requiredGroup}"]`)?.classList.add("is-visible");
      valid = false;
    }
  });

  if (!valid) {
    const first = $(".has-error, .group-error.is-visible, .consent-error.is-visible", stepEl);
    first?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  return valid;
}

function validateAll() {
  for (let i = 0; i < steps.length; i += 1) {
    if (!validateStep(i)) {
      goToStep(i);
      toast("Проверь обязательные поля");
      return false;
    }
  }
  return true;
}

/* ---------- payload ---------- */

const ARRAY_KEYS = [
  "genres", "prMemes", "mustHave", "taboo", "stageRoles",
  "image", "days", "styles", "music", "tech", "fears",
];

function buildPayload() {
  state.refs = collectRefs();
  const flat = {
    id: uid(),
    createdAt: nowIso(),
    name: state.fields.name || "",
    role: state.fields.role || "",
    contact: state.fields.contact || "",
    experience: state.fields.experience || "",
    willingness: (state.groups.willingness || [])[0] || "",
    genres: "",
    duration: (state.groups.duration || [])[0] || "",
    mood: (state.groups.mood || [])[0] || "",
    risk: state.fields.risk || "50",
    idea: state.fields.idea || "",
    prMemes: "",
    ownMeme: (state.fields.ownMeme || ""),
    mustHave: "",
    taboo: "",
    finalPhrase: state.fields.finalPhrase || "",
    stageRoles: "",
    solo: state.fields.solo || "",
    costumes: state.fields.costumes || "",
    image: "",
    skills: state.fields.skills || "",
    days: "",
    time: (state.groups.time || [])[0] || "",
    frequency: state.fields.frequency || "",
    absences: state.fields.absences || "",
    eventDate: state.fields.eventDate || "",
    deadline: state.fields.deadline || "",
    styles: "",
    refs: state.refs.map((r) => [r.link, r.note].filter(Boolean).join(" — ")).join(" | "),
    likes: state.fields.likes || "",
    antiRefs: state.fields.antiRefs || "",
    music: "",
    tech: "",
    fears: "",
    approver: state.fields.approver || "",
    comment: state.fields.comment || "",
    consent: state.fields.consent ? "Да" : "Нет",
  };

  ARRAY_KEYS.forEach((key) => {
    flat[key] = (state.groups[key] || []).join("; ");
  });

  return flat;
}

/* ---------- API ---------- */

async function sendResponse(payload) {
  if (!CONFIG.apiUrl) {
    const stored = JSON.parse(localStorage.getItem(DEMO_KEY) || "[]");
    stored.push(payload);
    localStorage.setItem(DEMO_KEY, JSON.stringify(stored));
    return { demo: true };
  }

  const response = await fetch(CONFIG.apiUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
    redirect: "follow",
  });

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Сервер вернул не JSON");
  }
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${response.status}`);
  }
  return { demo: false };
}

/* ---------- demo ---------- */

const DEMO = {
  fields: {
    name: "Анна Соколова",
    role: "PR-специалист",
    contact: "@anna_sokolova",
    experience: "Корпоративы и вечеринки",
    risk: "68",
    idea: "Мы полгода согласовывали этот выход, поэтому на сцене уже не можем остановиться: начинаем с серьёзного PR-доклада и постепенно превращаем его в танец.",
    finalPhrase: "Согласовано. Выходим.",
    ownMeme: "«Согласовано, но не с первого раза»",
    solo: "Как решите",
    costumes: "Хочу яркий образ",
    skills: "Танцы, монтаж и опыт корпоративных сценок",
    frequency: "2",
    absences: "С 8 по 12 декабря в командировке",
    eventDate: "2026-12-19",
    deadline: "2026-12-10",
    likes: "Мало пафоса, быстрый темп, живые эмоции",
    antiRefs: "Блёстки, шутки про начальника и пафосные голоса за кадром",
    approver: "Мария Лебедева",
    comment: "Хочу финал под песню, которую все знают",
    consent: true,
  },
  groups: {
    willingness: ["Готова, но страшно"],
    genres: ["Танец", "Театральный скетч", "Видео + живой финал"],
    duration: ["5–7 минут"],
    mood: ["Самоирония"],
    prMemes: ["Бесконечные согласования", "Дедлайн был вчера", "«Мы всё согласовали»"],
    mustHave: ["Рабочие мемы PR", "Бренд «Титан»"],
    taboo: ["Политика", "Вес и возраст"],
    stageRoles: ["Танцевать", "Играть сценку"],
    image: ["Готова к переодеваниям", "Без каблуков"],
    days: ["Вт", "Чт"],
    time: ["После работы"],
    styles: ["Большая сцена", "Кино", "Стендап"],
    music: ["Поп-хиты", "Ретро"],
    tech: ["Экран", "Свет", "Звук"],
    fears: ["Забыть текст", "Костюм"],
  },
  refs: [
    { link: "https://youtube.com/watch?v=example", note: "Темп и финальный поворот" },
    { link: "https://vimeo.com/example", note: "Как сняты живые эмоции" },
  ],
};

function fillDemo() {
  state.fields = { ...DEMO.fields };
  state.groups = Object.fromEntries(Object.entries(DEMO.groups).map(([k, v]) => [k, [...v]]));
  state.refs = DEMO.refs.map((r) => ({ ...r }));
  applyState();
  save(true);
  goToStep(6);
  toast("Пример заполнен — можно отправить");
}

/* ---------- reset & done ---------- */

function resetAll({ silent = false } = {}) {
  clearTimeout(saveTimer);
  state.fields = {};
  state.groups = {};
  state.refs = [];
  state.step = 0;
  maxVisited = 0;
  try { localStorage.removeItem(DRAFT_KEY); } catch {}

  $$("[data-field]", form).forEach((el) => {
    if (el.type === "range") {
      el.value = "50";
      updateSlider(el);
    } else if (el.type === "checkbox") {
      el.checked = false;
    } else if (el.tagName === "SELECT") {
      el.selectedIndex = 0;
    } else {
      el.value = "";
    }
  });

  $$("[data-group]", form).forEach((group) => {
    $$("[data-value]", group).forEach((b) => b.setAttribute("aria-pressed", "false"));
  });

  $("#consent").checked = false;
  renderRefs([{ link: "", note: "" }]);
  $$(".field.has-error", form).forEach((f) => f.classList.remove("has-error"));
  $$(".group-error", form).forEach((e) => e.classList.remove("is-visible"));
  $(".consent-error")?.classList.remove("is-visible");
  updateStyleCount();
  goToStep(0, { persist: false });
  $("#saveState").textContent = "Черновик пуст";
  $("#saveState").classList.remove("is-saved");
  if (!silent) toast("Форма очищена");
}

function showDone(isDemo) {
  form.querySelectorAll(".step").forEach((s) => s.classList.remove("is-active"));
  done.hidden = false;
  updateProgress();
  done.scrollIntoView({ behavior: "smooth", block: "start" });
  $("#doneNote").textContent = isDemo
    ? "Демо-режим: ответ сохранён только в этом браузере и не ушёл команде."
    : "";
}

/* ---------- init ---------- */

function init() {
  if (window.__titanInit) return;
  window.__titanInit = true;
  const restored = loadDraft();
  applyState();
  initFields();
  initSelectGroups();
  initSliders();

  $("#saveState").textContent = restored ? "Черновик восстановлен" : "Черновик сохраняется";
  const demoBar = $("#demoBar");
  if (demoBar) demoBar.hidden = !!CONFIG.apiUrl;
  goToStep(state.step || 0, { scroll: false, persist: false });

  $$("[data-next]", form).forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!validateStep(state.step)) return;
      goToStep(state.step + 1);
    });
  });

  $$("[data-prev]", form).forEach((btn) => {
    btn.addEventListener("click", () => goToStep(state.step - 1));
  });

  $("#logoLink").addEventListener("click", (e) => {
    e.preventDefault();
    goToStep(0);
  });

  $("#addRef").addEventListener("click", () => {
    $("#refList").appendChild(createRefRow());
    save();
  });

  $("#refList").addEventListener("click", (e) => {
    const remove = e.target.closest(".ref-remove");
    if (!remove) return;
    const rows = $$(".ref-row", $("#refList"));
    if (rows.length === 1) {
      $(".ref-link", rows[0]).value = "";
      $(".ref-note", rows[0]).value = "";
    } else {
      remove.closest(".ref-row").remove();
    }
    save();
  });

  $("#refList").addEventListener("input", () => save());

  $("#submitBtn").addEventListener("click", async () => {
    if (!validateAll()) return;
    const btn = $("#submitBtn");
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = "Отправляем…";

    try {
      const payload = buildPayload();
      const result = await sendResponse(payload);
      localStorage.removeItem(DRAFT_KEY);
      showDone(result.demo);
      toast(result.demo ? "Сохранено в демо-режиме" : "Ответ отправлен");
    } catch (error) {
      console.error(error);
      toast("Не удалось отправить. Попробуй ещё раз или напиши организатору");
      btn.disabled = false;
      btn.innerHTML = original;
    }
  });

  $("#demoBtn").addEventListener("click", fillDemo);

  $("#resetBtn").addEventListener("click", () => {
    if (!window.confirm("Очистить все ответы?")) return;
    resetAll();
  });

  $("#againBtn").addEventListener("click", () => {
    resetAll({ silent: true });
    done.hidden = true;
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  form.addEventListener("submit", (e) => e.preventDefault());

  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, textarea, select")) return;
    if (!done.hidden) return;
    if (e.key === "ArrowRight") {
      if (validateStep(state.step)) goToStep(state.step + 1);
    }
    if (e.key === "ArrowLeft") goToStep(state.step - 1);
  });

  window.addEventListener("beforeunload", () => save(true));
}

document.addEventListener("DOMContentLoaded", init);
