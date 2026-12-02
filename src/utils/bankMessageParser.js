import { FINANCE_CATEGORY_LABELS } from "./financeStats.js";
import { formatDateKey } from "./dateUtils.js";
import { isDateKey } from "./scheduleUtils.js";

const amountValue = String.raw`(\d+(?:[.,]\d+| \d{3}(?!\d))*)(?: *(vn[dđ]|đ|₫|tr(?:iệu|ieu)?|k))?(?![\p{L}\p{N}]|[.,:/-]\d)`;
const amountToken = String.raw`(?:(?<![\d.,/])([+\-−]) *|(?<![\p{L}\p{N}.,/+\-−]))${amountValue}`;
const standaloneAmount = new RegExp(String.raw`^\+? *${amountValue}$`, "iu");
const balanceField = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:s[dđ]|(?:số|so) +(?:dư|du))(?: +(?:khả dụng|kha dung|hiện tại|hien tai))?(?: *[:=] *| +)([+\-−])? *${amountValue}`,
  "giu",
);
const descriptionLabel =
  /(?<![\p{L}\p{N}])(?:nd|(?:nội|noi) +dung)(?: +(?:gd|giao dịch|giao dich))? *[:=] */iu;
const amountLabel =
  /\b(?:gd|giao dich|so tien|bien dong|nhan tien|cong tien|hoan tien|thu nhap|ghi co|bi tru|thanh toan|chuyen tien|rut tien)\s*[:=]?\s*$/;
const incomeHint = /\b(?:nhan tien|nhan duoc|cong tien|hoan tien|thu nhap|ghi co|tien vao)\b/;
const bankPrefix =
  /^(?:mb(?: bank)?|vcb|vietcombank|tcb|techcombank|bidv|acb|tpbank|vpbank|momo|zalopay)(?=$|[\s:;,|.-])/iu;
const leadingTimestamp =
  /^(?:(?:lúc|luc|vào|vao) +)?(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}(?: +\d{1,2}:\d{2}(?::\d{2})?)?|\d{1,2}:\d{2}(?::\d{2})?)\b[\s:;,|.-]*/iu;
const categoryHints = [
  ["transport", /\b(?:grab(?:bike|car|food)?|be(?:bike|car|food)?|xanh *sm|gui xe|xang)\b/],
  ["study", /\b(?:sach|hoc|fahasa|in an)\b/],
  ["bills", /\b(?:dien|nuoc|wifi|internet|4g|viettel|vina(?:phone)?|mobi(?:fone)?|hoa don)\b/],
  ["shopping", /\b(?:shopee|lazada|tiki|mua)\b/],
  ["entertainment", /\b(?:phim|game|cafe|highlands|tra sua)\b/],
];

function normalizeWords(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
}

function normalizeWhitespace(value) {
  return value.normalize("NFC").replace(/[^\S\r\n]+/g, " ").trim();
}

function parseAmount(numberText, unit = "") {
  const lowerUnit = unit.toLowerCase();
  const suffixDigits = lowerUnit === "k" ? 3 : lowerUnit.startsWith("tr") ? 6 : 0;
  let digits;
  if (suffixDigits) {
    const match = /^(\d+)(?:[.,](\d+))?$/.exec(numberText);
    if (!match) return null;
    const decimals = (match[2] || "").replace(/0+$/, "");
    if (decimals.length > suffixDigits) return null;
    digits = match[1] + decimals.padEnd(suffixDigits, "0");
  } else {
    if (!/^(?:\d+|\d{1,3}([., ])\d{3}(?:\1\d{3})*)$/.test(numberText))
      return null;
    digits = numberText.replace(/[., ]/g, "");
  }
  const amount = Number(digits);
  return Number.isSafeInteger(amount) ? amount : null;
}

function parseStandaloneAmount(value) {
  const match = value && standaloneAmount.exec(normalizeWhitespace(value));
  return match ? parseAmount(match[1], match[2]) : null;
}

function findTransactionAmount(text) {
  let explicitAmount;
  let bareAmount;
  for (const match of text.matchAll(new RegExp(amountToken, "giu"))) {
    const [, sign, numberText, unit] = match;
    const amount = parseAmount(numberText, unit);
    if (amount === null || amount <= 0) continue;
    const result = { match, amount };
    if (sign) return result;
    if (unit) explicitAmount ??= result;
    else if (match.index === 0 || amountLabel.test(normalizeWords(text.slice(0, match.index))))
      bareAmount ??= result;
  }
  return explicitAmount ?? bareAmount;
}

const mbBankPrefix =
  /^(?:Q[A-Z0-9]{6,}\s+)?(?:APPMB\d*\s+)?(?:(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{8,}\s+)*/i;
const transferCodePrefix = /^(?:MBVCB|FT|TRACE|QR)\w*[\s.:-]+/i;
const outerPunctuation = /^[\s:;,.|–—-]+|[\s:;,.|–—-]+$/gu;

function stripTransactionPrefixes(value) {
  let current = value;
  for (;;) {
    const next = current
      .replace(mbBankPrefix, "")
      .replace(transferCodePrefix, "");
    if (next === current) break;
    current = next;
  }
  return current;
}

function cleanTitle(value) {
  const base = value
    .replace(/(?:^|[\s;|,.-])(?:lúc|luc) +\d{1,2}:\d{2}.*$/isu, "")
    .replace(
      /(?:^|[\s;|,.-])(?:(?:ref(?:erence)?|trace|mã (?:giao dịch|gd|tham chiếu)|ma (?:giao dich|gd|tham chieu)) *[:#]? *[a-z0-9-]{6,}|(?=[a-z0-9-]*\d)[a-z0-9-]{10,})[\s;|,.]*$/iu,
      "",
    )
    .replace(outerPunctuation, "");
  if (!base) return "";
  const cleaned = stripTransactionPrefixes(base).replace(outerPunctuation, "");
  return cleaned || base;
}

function cleanImplicitTitle(value) {
  const title = cleanTitle(cleanTitle(value).replace(bankPrefix, ""))
    .replace(leadingTimestamp, "");
  return /\b(?:tk|tai khoan|gd|giao dich|bien dong|so tien)\b/.test(normalizeWords(title))
    ? ""
    : title;
}

function inferCategory(title) {
  const normalized = normalizeWords(title);
  return categoryHints.find(([, hint]) => hint.test(normalized))?.[0] ?? "other";
}

function fallbackTitle(type) {
  return type === "income" ? "Nhận chuyển khoản" : "Chuyển khoản ngân hàng";
}

export function parseBankNotificationText(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) return null;
  const text = normalizeWhitespace(rawText);
  let reportedBalance = null;
  const message = text.replace(balanceField, (_, sign, numberText, unit) => {
    if (sign !== "-" && sign !== "−")
      reportedBalance ??= parseAmount(numberText, unit);
    return " ";
  });
  const description = descriptionLabel.exec(message);
  const searchText = (description ? message.slice(0, description.index) : message).trimStart();
  const result = findTransactionAmount(searchText);
  if (!result) return null;

  const { match, amount } = result;
  const sign = match[1];
  const type = (sign ? sign === "+" : incomeHint.test(normalizeWords(message)))
    ? "income"
    : "expense";
  const afterAmount = cleanImplicitTitle(searchText.slice(match.index + match[0].length));
  const beforeAmount = cleanImplicitTitle(searchText.slice(0, match.index));
  const descriptionTitle = description
    ? cleanTitle(message.slice(description.index + description[0].length))
    : "";
  const title = descriptionTitle || afterAmount || beforeAmount || fallbackTitle(type);

  return { type, amount, title, category: inferCategory(title), account: "bank", reportedBalance };
}

export function parseTransactionUrlParams(searchString) {
  const params = new URLSearchParams(searchString);
  for (const key of ["import_tx", "sms"]) {
    const transaction = parseBankNotificationText(params.get(key));
    if (transaction) return transaction;
  }

  const amount = parseStandaloneAmount(params.get("tx_amount"));
  if (amount === null || amount <= 0) return null;

  const type = params.get("tx_type") === "income" ? "income" : "expense";
  const title = params.get("tx_title")?.trim() || fallbackTitle(type);
  const chosenCategory = params.get("tx_category");
  const category = Object.hasOwn(FINANCE_CATEGORY_LABELS, chosenCategory)
    ? chosenCategory
    : inferCategory(title);
  const account = params.get("tx_account") === "cash" ? "cash" : "bank";
  const reportedBalance = parseStandaloneAmount(params.get("tx_balance"));
  return { type, amount, title, category, account, reportedBalance };
}

const compareExternalIds = new Intl.Collator("en", { numeric: true }).compare;

export function normalizeSePayPayload(payload, todayKey = formatDateKey(new Date())) {
  const items = payload?.transactions ?? payload;
  if (!Array.isArray(items)) return [];

  const transactions = [];
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const externalId = String(item.id ?? item.reference_number ?? "").trim();
    if (!externalId) continue;
    const incoming = Math.round(Number(item.amount_in || 0));
    const outgoing = Math.round(Number(item.amount_out || 0));
    const type = incoming > 0 ? "income" : "expense";
    const amount = type === "income" ? incoming : outgoing;
    if (!Number.isSafeInteger(amount) || amount <= 0) continue;

    const reported = item.accumulated;
    const numericBalance = Number(reported);
    const roundedBalance = Math.max(0, Math.round(numericBalance));
    const accumulatedBalance = reported != null && String(reported).trim() !== "" &&
      Number.isFinite(numericBalance) && Number.isSafeInteger(roundedBalance)
      ? roundedBalance
      : null;

    const transactionDate = typeof item.transaction_date === "string"
      ? item.transaction_date.trim()
      : "";
    const dateKey = /^(\d{4}-\d{2}-\d{2})(?:[ T]|$)/.exec(transactionDate)?.[1];
    const hasDate = isDateKey(dateKey);
    const content = typeof item.transaction_content === "string"
      ? cleanTitle(normalizeWhitespace(item.transaction_content))
      : "";
    const bankName = typeof item.bank_brand_name === "string"
      ? normalizeWhitespace(item.bank_brand_name)
      : "";
    const title = content || bankName || "Giao dịch SePay";

    transactions.push({
      sortDate: hasDate ? transactionDate.replace("T", " ") : "",
      transaction: {
        externalId,
        type,
        amount,
        accumulatedBalance,
        dateKey: hasDate ? dateKey : todayKey,
        title,
        category: inferCategory(title),
      },
    });
  }
  const hasPositiveBalance = transactions.some(
    ({ transaction }) =>
      transaction.accumulatedBalance !== null && transaction.accumulatedBalance > 0,
  );
  if (!hasPositiveBalance) {
    for (const { transaction } of transactions) {
      transaction.accumulatedBalance = null;
    }
  }
  return transactions
    .sort((a, b) =>
      a.sortDate.localeCompare(b.sortDate) ||
      compareExternalIds(a.transaction.externalId, b.transaction.externalId),
    )
    .map(({ transaction }) => transaction);
}
