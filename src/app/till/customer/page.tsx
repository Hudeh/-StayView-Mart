"use client";

import { useEffect, useState } from "react";
import { readCustomerCart, subscribeCustomerCart, type CustomerCartView } from "@/lib/customerDisplay";

function money(value: number) {
  return value.toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function qtyText(quantity: number) {
  return Number.isInteger(quantity) ? String(quantity) : String(Math.round(quantity * 1000) / 1000);
}

function clockText(now: Date) {
  return {
    date: now.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    time: now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
  };
}

export default function CustomerCartPage() {
  const [cart, setCart] = useState<CustomerCartView>({
    lines: [],
    due: 0,
    cashier: "",
    tendered: 0,
    change: 0,
    paymentMethod: "",
  });
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    setCart(readCustomerCart());
    return subscribeCustomerCart(setCart);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const count = cart.lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
  const clock = clockText(now);

  return (
    <div className="customer-shell">
      <header className="customer-top">
        <div className="customer-brand">
          <img src="/icon.png" alt="" />
          <strong>StayView Mart</strong>
        </div>
        <div className="customer-clock">
          <span>{clock.date}</span>
          <strong>{clock.time}</strong>
        </div>
        <div className="customer-cashier">{cart.cashier || "Cashier"}</div>
      </header>
      <main className="customer-screen">
        <section className="customer-card" aria-label="Items in this sale">
          <header className="customer-card-head">
            <h1>Your items</h1>
            <span>{qtyText(count)}</span>
          </header>
          <div className="cart customer-cart">
            {cart.lines.length === 0 ? <p className="customer-empty">Waiting for the next item.</p> : null}
            {cart.lines.map((line, index) => (
              <div className="line customer-line" key={`${line.name}-${index}`}>
                <span>
                  <strong>{line.name}</strong>
                  <br />
                  <small>{qtyText(line.quantity)} ×</small>
                </span>
                <strong>{money(line.lineTotal)}</strong>
              </div>
            ))}
          </div>
          <div className="customer-due-row">
            <span>Due</span>
            <span className="due">{money(cart.due)}</span>
          </div>
          {cart.paymentMethod || cart.tendered > 0 ? (
            <div className="customer-pay">
              <div>
                <span>Payment</span>
                <strong>{cart.paymentMethod || "—"}</strong>
              </div>
              <div>
                <span>Tendered</span>
                <strong>{money(cart.tendered)}</strong>
              </div>
              <div>
                <span>Change</span>
                <strong>{money(cart.change)}</strong>
              </div>
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}
