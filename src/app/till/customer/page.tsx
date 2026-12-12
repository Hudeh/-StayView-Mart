"use client";

import { useEffect, useState } from "react";
import { readCustomerCart, subscribeCustomerCart, type CustomerCartView } from "@/lib/customerDisplay";

function money(value: number) {
  return value.toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function qtyText(quantity: number) {
  return Number.isInteger(quantity) ? String(quantity) : String(Math.round(quantity * 1000) / 1000);
}

export default function CustomerCartPage() {
  const [cart, setCart] = useState<CustomerCartView>({ lines: [], due: 0 });

  useEffect(() => {
    setCart(readCustomerCart());
    return subscribeCustomerCart(setCart);
  }, []);

  const count = cart.lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);

  return (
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
      </section>
    </main>
  );
}
