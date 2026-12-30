---
title: Subscriptions, downloads and currencies
description: Subscriptions paid by link or by saved card, digital products and licence keys, and prices in other currencies.
draft: true
sidebar:
  order: 10
---

## Subscriptions

Any product can be sold as a subscription: every week, month or year (every 1 to 12). Buying one starts it. The shopper manages it from a link in their emails: skip once, pause, resume or cancel. Staff see them all in **Commerce → Subscriptions**.

| How renewals are paid | What happens |
|---|---|
| Pay by link (default) | 3 days before each renewal the shopper gets an email with a ready bag to pay, by any method, at the current price. Not paid 14 days after the date: it shows as past due. |
| Charge the saved card (setting **Charge subscription renewals to the saved card**, Stripe only) | The first card payment is saved with Stripe (the store only keeps Stripe's reference, never the card number). Each renewal is charged on its date, and the shopper gets a heads-up email first. If the card is refused, they get the pay-by-link email instead. |

**Example.** "Coffee beans, every 2 weeks", with the saved-card setting on. A shopper pays the first order with Visa ending 4242. Every 2 weeks the renewal is charged on its own. Their subscription page says "Paid with Visa ending 4242 automatically" and has a button to stop automatic payments.

## Digital products

Mark a product as digital to sell downloads (e-books, music, templates) or licence keys. No shipping or address is asked for when the whole bag is digital.

- **Files** are kept private, never on a public address. After payment the shopper gets download links: 5 downloads per file for 30 days by default. Staff can reset them.
- **Licence keys:** paste a list, one per line. Each item sold gets one. If the list runs out, the order waits and the shopper gets the key by email once you add more.
- **A full refund** closes the downloads and takes the keys back.

## Other currencies

The store has one main currency. You can add others with your own rates in the setting **Other currencies to show prices in**, written as one unit of your currency in each, for example `USD 0.012, EUR 0.011`.

- **Show only (default):** shoppers pick a currency in the shop's header and see prices as a guide ("≈ $6.48"), but pay in your currency.
- **Pay in them too:** turn on **Let shoppers pay in those currencies**. The order is charged in the shopper's currency at your rate and keeps that rate. Reports, tax and customer totals stay in your currency. Cash on delivery, gift cards and subscriptions stay in your currency.
- Rates are the ones you type, not live market rates. Your payment provider must accept the currency (Razorpay needs international payments switched on).

**Example.** Rate `USD 0.012`. A ₹540 mug shows as $6.48. With paying in other currencies on, a US shopper is charged $6.48 on their card, and the order records ₹540 at rate 0.012.
