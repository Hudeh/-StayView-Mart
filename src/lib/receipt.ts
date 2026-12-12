export type ReceiptBranch = {
  businessName?: string | null;
  branchAlias?: string | null;
  branchAddress?: string | null;
  branchCity?: string | null;
  branchState?: string | null;
  branchCountry?: string | null;
  branchPhone?: string | null;
  branchPhoneMobile?: string | null;
  branchEmail?: string | null;
  branchWebsiteUrl?: string | null;
};

export type ReceiptSale = {
  receiptNumber: string;
  subtotal?: string | null;
  discountAmount?: string | null;
  taxAmount?: string | null;
  total: string;
  changeAmount?: string | null;
  lines?: { name: string; quantity: string; lineTotal?: string | null }[] | null;
  payments?: { method: string; amount: string; bankName?: string | null }[] | null;
};

const PAPER_COLS = 48;
const RULE = "-".repeat(PAPER_COLS);

function money(value: number) {
  const amount = Number.isFinite(value) ? value : 0;
  const whole = Number.isInteger(amount);
  return new Intl.NumberFormat("en-NG", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function amount(value?: string | null) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function wrapLeft(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [] as string[];
  const pieces: string[] = [];
  clean.split(" ").forEach((word) => {
    if (word.length <= PAPER_COLS) {
      pieces.push(word);
      return;
    }
    for (let index = 0; index < word.length; index += PAPER_COLS) {
      pieces.push(word.slice(index, index + PAPER_COLS));
    }
  });
  const lines: string[] = [];
  let current = "";
  pieces.forEach((word) => {
    const next = current ? `${current} ${word}` : word;
    if (next.length > PAPER_COLS && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  });
  if (current) lines.push(current);
  return lines;
}

function fieldText(row: Record<string, unknown>, camel: string, snake: string) {
  const value = row[camel] ?? row[snake];
  if (value == null) return "";
  return String(value).trim();
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function pushDetail(lines: string[], label: string, value?: string | null) {
  const text = (value || "").trim();
  if (!text) return;
  lines.push(...wrapLeft(`${label}: ${text}`));
}

function header(details: ReceiptBranch | null | undefined) {
  if (!details) return "";
  const lines: string[] = [];
  const title = details.businessName?.trim() || details.branchAlias?.trim();
  if (title) lines.push(...wrapLeft(title.toUpperCase()));
  if (details.branchAlias?.trim()) lines.push(...wrapLeft(`Branch Code: ${details.branchAlias.trim()}`));
  pushDetail(lines, "Address", details.branchAddress);
  const phone = details.branchPhoneMobile?.trim() + (details.branchPhone?.trim() ? ", " + details.branchPhone?.trim() : "");
  pushDetail(lines, "Phone", phone);
  pushDetail(lines, "Email", details.branchEmail);
  // pushDetail(lines, "Website", details.branchWebsiteUrl);
  if (!lines.length) return "";
  return `${lines.join("\n")}\n${RULE}\n`;
}

function columnsLine(left: string, right: string) {
  const label = left.replace(/\s+$/g, "");
  const value = right.trim();
  const gap = PAPER_COLS - label.length - value.length;
  if (gap >= 1) return label + " ".repeat(gap) + value;
  const room = Math.max(0, PAPER_COLS - value.length - 1);
  return `${label.slice(0, room)} ${value}`;
}

function itemLine(name: string, price: string) {
  const value = price.trim();
  const budget = Math.max(1, PAPER_COLS - value.length - 1);
  if (name.length <= budget) return columnsLine(name, value);
  const head = name.slice(0, budget);
  const tail = wrapLeft(name.slice(budget).trim());
  return [columnsLine(head, value), ...tail].join("\n");
}

function methodLabel(method: string, bankName?: string | null) {
  const clean = method.trim().toLowerCase();
  if (clean === "transfer" || clean === "bank_transfer") {
    const bank = (bankName || "").trim();
    return bank ? `TRANSFER ${bank}` : "TRANSFER";
  }
  if (clean === "card") return "CARD";
  if (clean === "cash") return "CASH";
  return clean.toUpperCase().replace(/_/g, " ");
}

export function receiptBranch(data: unknown): ReceiptBranch | null {
  let current = asRecord(data);
  if (current && asRecord(current.data) && !("getBusinessBranch" in current) && !("branchAddresses" in current)) {
    current = asRecord(current.data);
  }
  if (!current) return null;
  const raw = current.branchAddresses ?? current.branch_addresses;
  const addressRow = Array.isArray(raw)
    ? raw.find((row) => Boolean(asRecord(row)?.isPrimary ?? asRecord(row)?.is_primary)) || raw[0]
    : raw;
  const address = asRecord(addressRow);
  const branchPayload = asRecord(current.getBusinessBranch);
  const branchData = branchPayload?.status === false ? null : asRecord(branchPayload?.data);
  const business = asRecord(branchData?.business);
  const company = business || {};
  const place = address || {};
  const merged: ReceiptBranch = {
    businessName: fieldText(company, "businessName", "business_name"),
    branchAlias: fieldText(branchData || {}, "branchAlias", "branch_alias") || fieldText(place, "branchAlias", "branch_alias"),
    branchAddress: fieldText(place, "branchAddress", "branch_address") || fieldText(company, "businessAddress", "business_address"),
    branchCity:
      fieldText(place, "branchCity", "branch_city") ||
      fieldText(company, "businessCity", "business_city") ||
      fieldText(company, "city", "city"),
    branchState: fieldText(place, "branchState", "branch_state") || fieldText(company, "businessState", "business_state"),
    branchCountry:
      fieldText(place, "branchCountry", "branch_country") ||
      fieldText(company, "businessCountry", "business_country") ||
      fieldText(company, "country", "country"),
    branchPhone: fieldText(place, "branchPhone", "branch_phone") || fieldText(company, "businessPhone", "business_phone"),
    branchPhoneMobile:
      fieldText(place, "branchPhoneMobile", "branch_phone_mobile") ||
      fieldText(company, "businessPhoneMobile", "business_phone_mobile"),
    branchEmail: fieldText(place, "branchEmail", "branch_email") || fieldText(company, "businessEmail", "business_email"),
    branchWebsiteUrl:
      fieldText(place, "branchWebsiteUrl", "branch_website_url") ||
      fieldText(company, "businessWebsiteUrl", "business_website_url"),
  };
  if (!merged.businessName && !merged.branchAddress && !merged.branchAlias && !merged.branchPhone && !merged.branchEmail) {
    return null;
  }
  return merged;
}

export function receiptSettings(data: unknown): { footer: string; maxPrints: number } {
  const root = (data && typeof data === "object" && "data" in data
    ? (data as { data?: unknown }).data
    : data) as { martReceiptSettings?: { footer?: string | null; maxPrints?: number | null } } | null;
  const row = root?.martReceiptSettings;
  const max = Number(row?.maxPrints);
  return {
    footer: row?.footer ?? "Thank you for your order!\nPlease come again.",
    maxPrints: Number.isFinite(max) && max >= 1 ? Math.min(20, Math.floor(max)) : 1,
  };
}

export function buildMartReceipt(
  sale: ReceiptSale,
  cashier: string,
  branch: ReceiptBranch | null,
  footer?: string | null,
  till?: { tillNumber?: string | null; tillName?: string | null } | null,
) {
  const lines = (sale.lines || [])
    .map((line) => {
      const qty = Number(line.quantity);
      const qtyText = Number.isFinite(qty) && qty % 1 === 0 ? String(qty) : String(line.quantity);
      return itemLine(`${qtyText}x ${line.name || "-"}`, money(amount(line.lineTotal)));
    })
    .join("\n");
  const subtotal = amount(sale.subtotal);
  const tax = amount(sale.taxAmount);
  const discount = amount(sale.discountAmount);
  const total = amount(sale.total);
  const change = amount(sale.changeAmount);
  const payments = sale.payments || [];
  const tendered = payments.reduce((sum, pay) => sum + amount(pay.amount), 0);
  const paymentText = payments.length
    ? payments.map((pay) => methodLabel(pay.method, pay.bankName)).join(", ")
    : "CASH";
  const tillName = (till?.tillName || "").trim();
  const tillNumber = (till?.tillNumber || "").trim();
  const tillLine =
    tillName && tillNumber && tillName.toUpperCase() !== tillNumber.toUpperCase()
      ? `Till: ${tillName} (${tillNumber})`
      : tillName || tillNumber
        ? `Till: ${tillName || tillNumber}`
        : "";

  return `${header(branch)}SALES RECEIPT

Sales #: ${sale.receiptNumber || "-"}
Type: COUNTER
Time: ${new Date().toLocaleString()}
Cashier: ${cashier || "-"}${tillLine ? `\n${tillLine}` : ""}

${RULE}
ITEMS
${RULE}
${lines || "-"}

${RULE}
TOTALS
${RULE}
${columnsLine("Subtotal:", money(subtotal))}
${columnsLine("Tax:", money(tax))}
${discount > 0 ? `${columnsLine("Discount:", `-${money(discount)}`)}\n` : ""}${RULE}
${columnsLine("TOTAL:", money(total))}
${RULE}

Payment Method: ${paymentText}
${tendered > 0 ? `${columnsLine("Tendered:", money(tendered))}\n` : ""}${change > 0 ? `${columnsLine("Change:", money(change))}\n` : ""}${footerText(footer)}`;
}

function footerText(footer?: string | null) {
  const text = (footer ?? "Thank you for your order!\nPlease come again.").trim();
  if (!text) return "\n";
  return `\n${text}\n`;
}

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function printMartReceipt(plainText: string): Promise<boolean> {
  const endpoint = loadPrinter();
  const api = typeof window !== "undefined" ? window.electronAPI : undefined;
  try {
    if (endpoint.connection === "network" && endpoint.host && api?.printRawNetwork) {
      await api.printRawNetwork(endpoint.host, endpoint.port || 9100, plainText);
      return true;
    }
    if (api?.printReceiptSilent) {
      const deviceName = endpoint.connection === "os" ? endpoint.deviceName || null : null;
      await api.printReceiptSilent(plainText, deviceName);
      return true;
    }
  } catch (error) {
    console.error("Receipt print failed", error);
  }

  const printWindow = window.open("", "", "width=400,height=600");
  if (!printWindow) return false;
  printWindow.document.write(`<!DOCTYPE html><html><head><title>POS Receipt</title><style>
    html, body { margin: 0; padding: 0; background: #fff; color: #000; }
    pre {
      margin: 0; padding: 0; width: 72mm; max-width: 100%;
      font-family: 'Courier New', Courier, monospace; font-size: 12px; font-weight: 700;
      line-height: 1.25; white-space: pre; color: #000; background: #fff;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    @media print { pre { width: 72mm; color: #000; font-weight: 700; } @page { size: 80mm auto; margin: 2mm; } }
  </style></head><body><pre>${escapeHtml(plainText)}</pre>
  <script>window.print(); window.onafterprint = function() { window.close(); };</script></body></html>`);
  printWindow.document.close();
  return true;
}

export type MartPrinterConfig = {
  connection: "browser" | "os" | "network";
  deviceName: string;
  host: string;
  port: number;
};

const PRINTER_KEY = "mart-printer-config";

export function loadPrinter(): MartPrinterConfig {
  if (typeof window === "undefined") {
    return { connection: "browser", deviceName: "", host: "", port: 9100 };
  }
  try {
    const parsed = JSON.parse(localStorage.getItem(PRINTER_KEY) || "") as Partial<MartPrinterConfig>;
    const connection = parsed.connection === "os" || parsed.connection === "network" ? parsed.connection : "browser";
    return {
      connection,
      deviceName: parsed.deviceName || "",
      host: parsed.host || "",
      port: Number(parsed.port) > 0 ? Number(parsed.port) : 9100,
    };
  } catch {
    return { connection: "browser", deviceName: "", host: "", port: 9100 };
  }
}

export function savePrinter(config: MartPrinterConfig) {
  localStorage.setItem(PRINTER_KEY, JSON.stringify(config));
}
