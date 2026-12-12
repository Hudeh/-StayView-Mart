import { propertyPath } from "@/lib/property";

export type CustomerCartLine = {
  name: string;
  quantity: number;
  lineTotal: number;
};

export type CustomerCartView = {
  lines: CustomerCartLine[];
  due: number;
  cashier: string;
  tendered: number;
  change: number;
  paymentMethod: string;
};

const KEY = "mart-customer-cart";
const CHANNEL = "mart-customer-cart";
const WINDOW_NAME = "mart-customer-display";

const EMPTY: CustomerCartView = { lines: [], due: 0, cashier: "", tendered: 0, change: 0, paymentMethod: "" };

export function publishCustomerCart(view: CustomerCartView) {
  const payload = JSON.stringify(view);
  localStorage.setItem(KEY, payload);
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(view);
  channel.close();
}

export function readCustomerCart(): CustomerCartView {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "") as CustomerCartView;
    if (!parsed || !Array.isArray(parsed.lines)) return EMPTY;
    return {
      lines: parsed.lines.map((line) => ({
        name: String(line.name || ""),
        quantity: Number(line.quantity) || 0,
        lineTotal: Number(line.lineTotal) || 0,
      })),
      due: Number(parsed.due) || 0,
      cashier: String(parsed.cashier || ""),
      tendered: Number(parsed.tendered) || 0,
      change: Number(parsed.change) || 0,
      paymentMethod: String(parsed.paymentMethod || ""),
    };
  } catch {
    return EMPTY;
  }
}

export function subscribeCustomerCart(onChange: (view: CustomerCartView) => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) onChange(readCustomerCart());
  };
  window.addEventListener("storage", onStorage);
  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event) => {
      const view = event.data as CustomerCartView;
      if (view && Array.isArray(view.lines)) onChange(view);
    };
  }
  return () => {
    window.removeEventListener("storage", onStorage);
    channel?.close();
  };
}

export function openCustomerDisplay() {
  const url = propertyPath("/till/customer");
  const opened = window.open(url, WINDOW_NAME, "width=1024,height=768");
  opened?.focus();
}
