/**
 * Титан · PR-отдел — приём ответов анкеты в Google Таблицу.
 *
 * КАК ПОДКЛЮЧИТЬ (5 минут):
 * 1. Создай пустую Google Таблицу.
 * 2. Расширения → Apps Script (или отдельный проект + SPREADSHEET_ID).
 * 3. Вставь этот код вместо содержимого Code.gs.
 * 4. Замени ADMIN_KEY на свой секретный ключ (придумай длинный, например titan-2027-xxxx).
 * 5. Развернуть → Новое развёртывание → тип «Веб-приложение».
 *    - Запуск от имени: «Я».
 *    - Доступ: «Все».
 * 6. Скопируй URL, который заканчивается на /exec.
 * 7. Вставь его в assets/config.js → apiUrl.
 *
 * ВАЖНО: не коммить настоящий ADMIN_KEY в публичный репозиторий.
 */

const ADMIN_KEY = "CHANGE_ME_LONG_RANDOM_KEY";
const SHEET_NAME = "Ответы";

// Если скрипт создан отдельно от таблицы, вставь ID таблицы из её URL:
// https://docs.google.com/spreadsheets/d/<ВОТ_ЭТОТ_ID>/edit
// Если оставить пустым, скрипт возьмёт таблицу, к которой привязан.
const SPREADSHEET_ID = "";

const HEADERS = [
  "createdAt", "id", "name", "role", "contact", "experience", "willingness",
  "genres", "duration", "mood", "risk", "idea", "prMemes", "ownMeme", "mustHave", "taboo",
  "finalPhrase", "stageRoles", "solo", "costumes", "image", "skills", "days",
  "time", "frequency", "absences", "eventDate", "deadline", "styles", "refs",
  "likes", "antiRefs", "music", "tech", "fears", "approver", "comment",
  "consent", "userAgent"
];

function getSheet_() {
  const ss = SPREADSHEET_ID
    ? SpreadsheetApp.openById(SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
  }
  return sheet;
}

function respond_(payload, callback) {
  const safeCallback = callback && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(callback) ? callback : null;
  const body = safeCallback
    ? safeCallback + "(" + JSON.stringify(payload) + ");"
    : JSON.stringify(payload);
  return ContentService
    .createTextOutput(body)
    .setMimeType(safeCallback ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
}

function normalize_(value) {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) return value.join("; ");
  return String(value);
}

function doPost(e) {
  try {
    const raw = e && e.postData ? e.postData.contents : "";
    if (!raw) throw new Error("Пустой запрос");
    const data = JSON.parse(raw);

    if (!data.name || !data.willingness) {
      throw new Error("Нет обязательных полей");
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      const sheet = getSheet_();
      const row = HEADERS.map(function (key) {
        if (key === "userAgent") return normalize_(data[key] || "");
        return normalize_(data[key]);
      });
      sheet.appendRow(row);
    } finally {
      lock.releaseLock();
    }

    return respond_({ ok: true });
  } catch (error) {
    return respond_({ ok: false, error: String(error && error.message ? error.message : error) });
  }
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  const callback = params.callback;
  const action = params.action || "ping";

  if (action === "ping") {
    return respond_({ ok: true, service: "titan-pr-number" }, callback);
  }

  if (action !== "list") {
    return respond_({ ok: false, error: "unknown_action" }, callback);
  }

  if (params.key !== ADMIN_KEY) {
    return respond_({ ok: false, error: "forbidden" }, callback);
  }

  try {
    const sheet = getSheet_();
    const values = sheet.getDataRange().getValues();
    const headers = values.shift() || HEADERS;
    const responses = values
      .filter(function (row) { return row.some(function (cell) { return cell !== ""; }); })
      .map(function (row) {
        const obj = {};
        headers.forEach(function (header, index) {
          const value = row[index];
          obj[header] = value instanceof Date ? value.toISOString() : value;
        });
        return obj;
      });

    return respond_({ ok: true, count: responses.length, responses: responses }, callback);
  } catch (error) {
    return respond_({ ok: false, error: String(error && error.message ? error.message : error) }, callback);
  }
}
