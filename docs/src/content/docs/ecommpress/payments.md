---
title: Payments
description: Stripe, Razorpay, PayPal and cash on delivery, webhooks, and testing without real money.
draft: true
sidebar:
  order: 3
---

All payment methods start switched off. Use **test keys** first: no real money moves.

| Method | Good for | Webhook to add in the provider's dashboard |
|---|---|---|
| Stripe | Cards worldwide, Apple Pay, Google Pay | `https://<your-cms>/api/commerce/webhooks/stripe`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `payment_intent.succeeded`. Paste its signing secret in the settings. |
| Razorpay | India: UPI, cards, net banking | `https://<your-cms>/api/commerce/webhooks/razorpay`, event `payment.captured`. Paste its secret in the settings. |
| PayPal | PayPal accounts | `https://<your-cms>/api/commerce/webhooks/paypal`, events **Checkout order approved** and **Payment capture completed**. Optional: paste its Webhook ID so forged calls are refused. |
| Cash on delivery | Paying the courier, or paying when collecting | None. Set an optional largest order for cash. |

**Why webhooks?** If a shopper pays and closes the tab before coming back, the provider tells the store anyway, so the order still becomes paid. The store never trusts the message alone: it checks the payment with the provider first.

## Example: testing Stripe

Paste your Stripe **test** keys, switch Stripe on, and buy something in the shop with card `4242 4242 4242 4242`, any future date and any 3-digit code. You land on "Thank you, your order is confirmed", and the order shows as paid.

## Example: cash on delivery

Turn on **Offer cash on delivery** with a largest order of 5000.

- A shopper picks it for a ₹2,180 order. The order goes straight to **To ship**.
- When the courier brings the cash back, press **Cash received**.
- If the parcel is refused, press **Cancel order**: the stock comes back and nothing is charged.

One shopper can have at most 3 unpaid cash orders.
