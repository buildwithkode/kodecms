---
title: Shop website, staff and settings
description: Editing the ready-made shop, staff access, the licence, and every setting with its default.
draft: true
sidebar:
  order: 11
---

## The shop website

The ready-made shop (`starters/store-nextjs`) has a home page, shop with filters and search, product pages, bag, wishlist, accounts and the thank-you page. Almost everything on it is edited in the admin:

| What | Where to change it |
|---|---|
| Shop name, header menu, footer links and line, product-page note | **Commerce → Shop website** (menu and footer can be automatic or your own links) |
| Home page banners, product rows, message bar | **Pages → "Shop home"** |
| Categories, their order and pictures | **Commerce → Categories** |
| Logo, colours, fonts, corners | **Site design** |
| Information pages (About, Returns policy…) | **Pages** |

Changes show on the shop within about a minute.

## AI assistants

When the shop is switched on, its own tools are added to the site's [MCP server](/cli/mcp/) at `/api/mcp`, so an AI assistant (Claude, Cursor and others) can answer questions about the shop.

| Tool | What it does | Who can use it |
|---|---|---|
| `shop_list_products`, `shop_get_product` | Products, prices, options and stock | Anyone |
| `shop_summary` | Sales totals, recent orders, low stock, open returns, reviews waiting | An API key with **all** access to every content type |
| `shop_sales_report` | Sales per day and best sellers | Same |
| `shop_list_orders`, `shop_get_order` | Orders and their details | Same |
| `shop_list_customers` | Customers, their order count and spend | Same |

The tools only **read**. The assistant can't ship, refund or cancel an order, or change prices or stock. Orders and customers hold personal data, so give the full-access key only to an assistant you trust, and delete the key when you no longer need it.

**Example:** connect Claude Code with a full-access key, then ask "How many orders did we get this week, and which product sold best?" or "Which products are low on stock?"

## Staff and licence

**Staff:** under **Users → Roles**, give a role the **Commerce** module with view or edit. They get the shop pages without full admin rights. Setup, the licence and deleting products stay admin-only.

**Licence:** a new store gets a 14-day free trial with no card. An admin enters the licence key under **Plugins**. **The shop never stops selling** because of the licence: after the trial, or if a licence ends, the admin only shows a reminder and updates stop.

**Moving to a new website:** a key has as many seats as its plan has sites (Starter 1, Pro 5, Agency unlimited). To use it on a new website, free the old site's seat first.

| Situation | What to do |
|---|---|
| The old shop still opens | In the old admin, open **Plugins → KodeCommerce → Licence** and press **Remove key**. The seat is free at once; paste the key into the new site. |
| The old shop is gone | You can't press Remove key, so the seat stays taken and the new site says every seat is used. Email support with the key's last 4 characters and the old site's name, and we free the seat. Then activate the key on the new site. |

**Example.** A Starter shop's server is deleted and the owner rebuilds it on a new host. They email support, the old seat is freed within a working day, and the same key activates on the new shop. Nothing new to buy, the renewal date stays the same, and the plan stays Starter.

## Plans and prices

| Plan | Sites | Per year | India, per year | What's added |
|---|---|---|---|---|
| **Starter** | 1 | $249 | ₹9,999 + GST | Every store feature, updates, email support |
| **Pro** | 5 | $599 | ₹24,999 + GST | Plus priority support (a reply within 1 working day) and courier connections when ready |
| **Agency** | Unlimited | $1,199 | ₹49,999 + GST | Plus a direct line for urgent issues and your own name on checkout when ready |
| **Free trial** | — | 14 days, no card | — | Everything |

- Every store feature is in every plan, including subscriptions, downloads, gift cards, reviews, returns, stock locations and other currencies. Plans differ by sites and support.
- Renewals cost the same as the first year, and KodeCommerce never takes a cut of your sales.
- Indian prices are before GST: 18% GST is added at checkout, so Starter comes to ₹11,799 a year. Other prices already include any tax the buyer owes.
- **Launch offer:** 50% off the first year with the code `LAUNCH50`, plus free setup of one store. For the first 50 buyers, until the offer's end date. Renewals are at the normal price.
- **Done-for-you setup:** $299 / ₹14,999 once. We install the store, connect payments, set tax and shipping, and import your products.

**Example.** An Indian shop selling ₹50,000 a month pays about ₹36,000 a year on Shopify Basic, counting the plan and the 2% fee on Razorpay payments. On KodeCommerce Starter it pays ₹9,999 + GST (₹11,799) a year plus its own hosting (about ₹6,000–12,000 for a small server), with no cut of sales.

## All settings

Under **Plugins → KodeCommerce → Settings** (payments are also in the setup steps).

| Setting | Default | What it does |
|---|---|---|
| Store currency | INR | The currency prices are in. Changing it later converts nothing, so the admin asks first. |
| Stripe / Razorpay / PayPal (on, keys, webhook secret) | Off | See [Payments](/ecommpress/payments/). PayPal mode is Sandbox until you choose Live. |
| Offer cash on delivery, largest order | Off, no limit | Pay the courier, or pay on collection |
| Thank-you page address | Empty | Your own page to land on after paying; empty uses the store's |
| Email shoppers about their order | On | Order emails |
| Remind shoppers who didn't finish paying, after (hours), coupon | Off, 1 hour | Payment reminders |
| Let shoppers ask for a return or exchange, days, instructions | Off, 30 days | Returns |
| Product reviews, show new reviews straight away | Off, off | Reviews |
| Other currencies to show prices in, let shoppers pay in them | Empty, off | Other currencies |
| Charge subscription renewals to the saved card | Off | Automatic renewals (Stripe) |
| Days before a renewal to email the payment link / days to pay | 3 / 14 | Subscriptions |
| Downloads per file / days downloads last | 5 / 30 | Digital products |
| Reply-to address for order emails | Empty | Where shoppers' replies go |
| Low stock alert threshold | 5 | When Store home warns about stock |
