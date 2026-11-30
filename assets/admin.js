/* ============================================================
   Админка «Титан · PR-отдел»
   ============================================================ */

const CONFIG = window.TITAN_CONFIG || { apiUrl: "" };
const KEY_STORE = "titan-pr-admin-key";
const DEMO_STORE = "titan-pr-number-demo-responses-v1";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const login = $("#login");
const dashboard = $("#dashboard");
const loginForm = $("#loginForm");
const keyInput = $("#keyInput");
const loginError = $("#loginError");
const toastEl = $("#toast");

let adminKey = sessionStorage.getItem(KEY_STORE) || "";
let current = [];
let isDemo = false;

/* ---------- helpers ---------- */

const esc = (value = "") =>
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
  toast._t = setTimeout(() => toastEl.classList.remove("is-visible"), 2600);
}

function dateLabel(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const formatEventDate = (iso) => {
  if (!iso || !String(iso).includes("-")) return iso || "";
  const [y, m, d] = String(iso).split("-");
  return `${d}.${m}.${y}`;
};

/* ---------- JSONP для Google Apps Script ---------- */

function jsonp(params, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const cb = "titanCb_" + Math.random().toString(36).slice(2);
    const script = document.createElement("script");
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("timeout"));
    }, timeoutMs);

    function cleanup() {
      clearTimeout(timer);
      delete window[cb];
      script.remove();
    }

    window[cb] = (data) => {
      cleanup();
      resolve(data);
    };

    script.onerror = () => {
      cleanup();
      reject(new Error("network"));
    };

    const url = new URL(CONFIG.apiUrl);
    Object.entries({ ...params, callback: cb }).forEach(([k, v]) => {
      url.searchParams.set(k, v);
    });
    script.src = url.toString();
    document.head.appendChild(script);
  });
}

/* ---------- загрузка ---------- */

async function loadResponses(key) {
  if (!CONFIG.apiUrl) {
    if (key !== "demo") throw new Error("bad-key");
    const local = JSON.parse(localStorage.getItem(DEMO_STORE) || "[]");
    return { responses: [...DEMO_RESPONSES, ...local], demo: true };
  }

  const data = await jsonp({ action: "list", key });
  if (!data || data.ok === false) throw new Error(data?.error || "forbidden");
  return { responses: data.responses || [], demo: false };
}

async function openDashboard(key) {
  loginError.textContent = "";
  try {
    const result = await loadResponses(key);
    adminKey = key;
    sessionStorage.setItem(KEY_STORE, key);
    current = result.responses;
    isDemo = result.demo;
    render();
    login.hidden = true;
    dashboard.hidden = false;
    $("#topActions").hidden = false;
    $("#modeLabel").textContent = isDemo ? "Демо-режим" : "Google Sheets";
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (error) {
    if (error.message === "bad-key") {
      loginError.textContent = "Хранилище не подключено. Открой демо или настрой Google Apps Script.";
    } else if (error.message === "forbidden") {
      loginError.textContent = "Неверный ключ. Проверь значение ADMIN_KEY в Apps Script.";
    } else if (error.message === "timeout" || error.message === "network") {
      loginError.textContent = "Не удалось связаться с таблицей. Проверь URL и доступ к веб-приложению.";
    } else {
      loginError.textContent = "Ошибка загрузки: " + error.message;
    }
    console.error(error);
  }
}

/* ---------- рендер ---------- */

function render() {
  const responses = [...current].reverse();
  $("#totalNum").textContent = responses.length;
  $("#dashLead").textContent = responses.length
    ? `Собрано ${responses.length} ${plural(responses.length, "ответ", "ответа", "ответов")}. Чем больше участниц заполнят, тем точнее картина.`
    : "Пока никто не заполнил. Отправь ссылку на анкету девушкам из PR-отдела.";

  $("#demoNotice").hidden = !isDemo;

  renderStats(responses);
  renderBars(responses);
  renderResponses(responses);
}

function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

function countValues(responses, key) {
  const map = new Map();
  responses.forEach((r) => {
    String(r[key] || "")
      .split("; ")
      .map((v) => v.trim())
      .filter(Boolean)
      .forEach((v) => map.set(v, (map.get(v) || 0) + 1));
  });
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function renderStats(responses) {
  const onStage = responses.filter((r) => ["Выхожу на сцену", "Готова, но страшно"].includes(r.willingness)).length;
  const backstage = responses.filter((r) => r.willingness === "Помогу за кулисами").length;
  const risks = responses.map((r) => Number(r.risk)).filter((n) => Number.isFinite(n));
  const avgRisk = risks.length ? Math.round(risks.reduce((a, b) => a + b, 0) / risks.length) : 0;
  const topGenre = countValues(responses, "genres")[0]?.[0] || "—";

  const stats = [
    [responses.length, "Всего ответов"],
    [onStage, "Готовы на сцену"],
    [backstage, "За кулисами"],
    [topGenre, "Лидирующий жанр"],
  ];

  $("#statsGrid").innerHTML = stats
    .map(([value, label]) => `
      <div class="stat">
        <span class="stat-value">${esc(value)}</span>
        <span class="stat-label">${esc(label)}</span>
      </div>
    `)
    .join("");

  // средний риск — добавляем в подпись
  const riskEl = $("#statsGrid .stat:last-child .stat-label");
  if (riskEl) riskEl.textContent = "Лидирующий жанр";

  const lead = $("#dashLead");
  if (responses.length && lead) {
    lead.title = `Средний уровень безумия: ${avgRisk}/100`;
  }
}

function renderBars(responses) {
  const draw = (el, entries, max) => {
    if (!entries.length) {
      el.innerHTML = `<p class="bars-empty">Пока нет данных</p>`;
      return;
    }
    const top = Math.max(1, max || Math.max(...entries.map(([, count]) => count)));
    el.innerHTML = entries
      .map(([label, count]) => `
        <div class="bar-row">
          <span class="bar-label" title="${esc(label)}">${esc(label)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${(count / top) * 100}%"></div></div>
          <span class="bar-count">${count}</span>
        </div>
      `)
      .join("");
  };

  draw($("#genreBars"), countValues(responses, "genres"));
  draw($("#styleBars"), countValues(responses, "styles"));
  draw($("#willingBars"), countValues(responses, "willingness"));
  draw($("#dayBars"), [
    ...countValues(responses, "days"),
  ].sort((a, b) => ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].indexOf(a[0]) - ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].indexOf(b[0])));
}

const LABELS = {
  createdAt: "Отправлено",
  name: "Имя",
  role: "Роль",
  contact: "Контакт",
  experience: "Опыт",
  willingness: "Готовность",
  genres: "Жанр",
  duration: "Длительность",
  mood: "Настроение",
  risk: "Уровень безумия",
  idea: "Идея",
  prMemes: "Мемы PR",
  ownMeme: "Свой мем",
  mustHave: "Обязательно",
  taboo: "Не шутить про",
  finalPhrase: "Финальная фраза",
  stageRoles: "Роль на сцене",
  solo: "Соло / группа",
  costumes: "Костюмы",
  image: "Образ",
  skills: "Навыки",
  days: "Дни",
  time: "Время",
  frequency: "Репетиций в неделю",
  absences: "Ограничения",
  eventDate: "Дата корпоратива",
  deadline: "Готовность",
  styles: "Стиль",
  refs: "Референсы",
  likes: "Что нравится",
  antiRefs: "Антиреференсы",
  music: "Музыка",
  tech: "Техника",
  fears: "Страхи",
  approver: "Утверждает",
  comment: "Комментарий",
  consent: "Согласие",
};

const SKIP_IN_BODY = new Set(["id", "name", "role", "willingness", "createdAt", "idea", "consent"]);

function renderResponses(responses) {
  const wrap = $("#responses");
  if (!responses.length) {
    wrap.innerHTML = `<p class="resp-empty">Ответов пока нет.</p>`;
    return;
  }

  wrap.innerHTML = responses
    .map((r, index) => {
      const dateKeys = new Set(["eventDate", "deadline"]);
      const rows = Object.entries(LABELS)
        .filter(([key]) => !SKIP_IN_BODY.has(key))
        .map(([key, label]) => {
          let value = r[key];
          if (value === undefined || value === null || String(value).trim() === "") return "";
          if (dateKeys.has(key)) value = formatEventDate(value);
          if (key === "risk") value = `${value} / 100`;
          if (key === "refs") {
            const html = String(value)
              .split(" | ")
              .map((part) => {
                const [link, note] = part.split(" — ");
                if (/^https?:\/\//.test(link || "")) {
                  return `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(link)}</a>${note ? " — " + esc(note) : ""}`;
                }
                return esc(part);
              })
              .join("<br>");
            return `<dt>${esc(label)}</dt><dd>${html}</dd>`;
          }
          return `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`;
        })
        .filter(Boolean)
        .join("");

      return `
        <details class="resp" ${index === 0 ? "open" : ""}>
          <summary>
            <span class="resp-name">${esc(r.name || "Без имени")}</span>
            <span class="resp-role">${esc(r.role || "")}</span>
            <span class="badge">${esc(r.willingness || "—")}</span>
            <span class="resp-time">${esc(dateLabel(r.createdAt))}</span>
          </summary>
          <div class="resp-body">
            ${r.idea ? `<p class="resp-idea">${esc(r.idea)}</p>` : ""}
            <dl>${rows}</dl>
          </div>
        </details>
      `;
    })
    .join("");
}

/* ---------- экспорт ---------- */

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function csvEscape(value) {
  const str = String(value ?? "");
  return `"${str.replaceAll('"', '""')}"`;
}

function exportCsv() {
  if (!current.length) return toast("Пока нечего выгружать");
  const keys = Object.keys(LABELS).filter((k) => k !== "id");
  const header = keys.map((k) => csvEscape(LABELS[k])).join(",");
  const lines = current.map((r) => keys.map((k) => csvEscape(r[k])).join(","));
  download("titan-pr-answers.csv", "\uFEFF" + [header, ...lines].join("\r\n"), "text/csv;charset=utf-8");
  toast("CSV скачан");
}

function exportJson() {
  if (!current.length) return toast("Пока нечего выгружать");
  download("titan-pr-answers.json", JSON.stringify(current, null, 2), "application/json");
  toast("JSON скачан");
}

/* ---------- демо-данные ---------- */

const DEMO_RESPONSES = [
  {
    createdAt: "2026-11-27T10:14:00.000Z",
    id: "demo-1",
    name: "Мария Лебедева",
    role: "Руководитель направления",
    contact: "@maria_le",
    experience: "Сцена / профессионально",
    willingness: "Выхожу на сцену",
    genres: "Танец; Мюзикл-попурри",
    duration: "5–7 минут",
    mood: "Пафос с иронией",
    risk: "74",
    idea: "Начинаем как серьёзная пресс-конференция, где каждая говорит умные слова, а к третьей минуте все уже танцуют. Никто не помнит, как мы к этому пришли.",
    prMemes: "Бесконечные согласования; «Мы всё согласовали»; Правки от всех",
    ownMeme: "«Согласовано, но не с первого раза»",
    mustHave: "Руководство; Бренд «Титан»",
    taboo: "Политика; Личные темы",
    finalPhrase: "Вопросы? Вопросов нет. Выходим.",
    stageRoles: "Танцевать; Вести номер",
    solo: "Только в группе",
    costumes: "Хочу яркий образ",
    image: "Готова к переодеваниям; Яркий макияж — ок",
    skills: "Хореография, опыт постановки корпоративных номеров",
    days: "Пн; Ср; Пт",
    time: "После работы",
    frequency: "2",
    absences: "1–5 декабря — форум",
    eventDate: "2026-12-19",
    deadline: "2026-12-10",
    styles: "Большая сцена; Мюзикл",
    refs: "https://youtube.com/watch?v=example — масштаб и свет",
    likes: "Масштаб, живой звук, финальный поклон",
    antiRefs: "Кринжовые костюмы и шутки ниже пояса",
    music: "Поп-хиты; Оркестр",
    tech: "Экран; Свет; Звук; Дым / спецэффекты",
    fears: "Забыть текст; Не попасть в музыку",
    approver: "Мария Лебедева",
    comment: "Хочу, чтобы в финале вышел весь отдел",
    consent: "Да",
  },
  {
    createdAt: "2026-11-27T12:40:00.000Z",
    id: "demo-2",
    name: "Анна Соколова",
    role: "PR-специалист",
    contact: "@anna_sokolova",
    experience: "Корпоративы и вечеринки",
    willingness: "Готова, но страшно",
    genres: "Театральный скетч; Видео + живой финал",
    duration: "5–7 минут",
    mood: "Самоирония",
    risk: "61",
    idea: "Ролик о том, как мы согласовываем этот номер, а в финале выходим на сцену и признаёмся, что согласовали не всё.",
    prMemes: "Дедлайн был вчера; Пресс-релиз в пятницу; Чаты на 200 сообщений",
    mustHave: "Рабочие мемы PR; Другие отделы",
    taboo: "Религия; Вес и возраст",
    finalPhrase: "Мы всё согласовали. Почти.",
    stageRoles: "Играть сценку; За кадром: реквизит и техника",
    solo: "Как решите",
    costumes: "Минимализм: джинсы и футболки",
    image: "Спокойный образ; Без каблуков",
    skills: "Монтаж, сценарии, немного вокала",
    days: "Вт; Чт",
    time: "После работы",
    frequency: "1",
    absences: "8–12 декабря — командировка",
    eventDate: "2026-12-19",
    deadline: "2026-12-12",
    styles: "Кино; Стендап",
    refs: "https://vimeo.com/example — живые эмоции",
    likes: "Мало пафоса, быстрый темп",
    antiRefs: "Блёстки и пафосные голоса за кадром",
    music: "Ретро; Поп-хиты",
    tech: "Экран; Звук",
    fears: "Упасть; Сцена",
    approver: "Мария Лебедева",
    comment: "Готова помочь с монтажом ролика",
    consent: "Да",
  },
  {
    createdAt: "2026-11-28T09:05:00.000Z",
    id: "demo-3",
    name: "Ольга Ким",
    role: "SMM / контент",
    contact: "@olga_k",
    experience: "Никогда не выступала",
    willingness: "Помогу за кулисами",
    genres: "Видео + живой финал",
    duration: "3–5 минут",
    mood: "Тепло и по-домашнему",
    risk: "38",
    idea: "Собрать видео-открытку от тех, кто не выходит на сцену, и показать её перед выходом девчонок.",
    prMemes: "Не про работу",
    mustHave: "Ничего обязательного",
    taboo: "Ничего не запрещено",
    finalPhrase: "С Новым годом, коллеги.",
    stageRoles: "Костюмы и грим; За кадром: реквизит и техника",
    solo: "Как решите",
    costumes: "На ваше усмотрение",
    image: "Спокойный образ",
    skills: "Съёмка, монтаж, грим",
    days: "Ср; Сб",
    time: "Выходные",
    frequency: "Только онлайн / видео",
    absences: "Готова помогать удалённо",
    eventDate: "2026-12-19",
    deadline: "2026-12-05",
    styles: "Кино; Артхаус",
    refs: "https://youtube.com/watch?v=example2 — цвет и монтаж",
    likes: "Тёплый свет, крупные планы",
    antiRefs: "Слишком много людей в кадре",
    music: "Оркестр",
    tech: "Экран",
    fears: "Ничего, я дерзкая",
    approver: "Мария Лебедева",
    comment: "Могу снять и смонтировать ролик",
    consent: "Да",
  },
];

/* ---------- события ---------- */

loginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const key = keyInput.value.trim();
  if (!key) {
    loginError.textContent = "Введи ключ.";
    return;
  }
  openDashboard(key);
});

$("#demoLogin").addEventListener("click", () => {
  openDashboard("demo");
});

$("#logoutBtn").addEventListener("click", () => {
  sessionStorage.removeItem(KEY_STORE);
  location.reload();
});

$("#refreshBtn").addEventListener("click", () => {
  if (!adminKey) return;
  openDashboard(adminKey).then(() => toast("Обновлено"));
});

$("#csvBtn").addEventListener("click", exportCsv);
$("#jsonBtn").addEventListener("click", exportJson);

/* ---------- старт ---------- */

if (!CONFIG.apiUrl) {
  $("#demoHint").hidden = false;
} else {
  $("#demoHint").hidden = true;
}

if (adminKey) {
  openDashboard(adminKey);
}
