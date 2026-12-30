---
title: Start a store
description: Make a store with one command, then go through the setup steps.
draft: true
sidebar:
  order: 2
---

## Add it to an existing KodeCMS site

The simplest way: upload KodeCommerce like any other plugin. It needs **KodeCMS 1.12 or later**.

1. After buying, download `kodecommerce-<version>.zip` (the link is in your purchase email).
2. In the admin, go to **Plugins → Upload plugin** and choose the zip. The review shows **Signed by a trusted publisher** and the permissions it needs. Click **Install**.
3. Click **Restart now** on the Plugins page (or restart the backend from your host). This creates the shop's tables.
4. Turn **KodeCommerce** on. The 14-day free trial starts now. Paste your licence key in its **Licence** panel whenever you're ready.
5. Open **Store home → Set up your store** in the sidebar, and continue with [Set up the store](#set-up-the-store) below.

Your website then calls the shop's API, for example with [`@kodecms/commerce`](https://www.npmjs.com/package/@kodecms/commerce), or uses the ready-made shop website from the next section.

**Updates:** upload the newer zip the same way, then restart. Your products, orders and settings stay. A newer version needs a valid licence key (not an expired trial).

## Or start a new project with the shop website

One command makes a KodeCMS project with KodeCommerce and the shop website already linked:

```bash
node cli/create-store.js mystore            # asks for a licence key; press Enter for the 14-day free trial
node cli/create-store.js mystore --docker   # the same, with Docker (Postgres, Redis, nginx)
```

Then, inside `mystore/`, put the database address in `backend/.env` and run:

```bash
npm install && npm run install:store
npm run migrate
npm run dev        # backend, admin and shop website together
```

| Address | What it is |
|---|---|
| http://localhost:5173 | The admin. Make the first admin account here. |
| http://localhost:5173/p/ecommerce-pro/setup | The store setup steps |
| http://localhost:3003 | The shop website shoppers see |

Then set **SEO → Website address** to the shop's address (here `http://localhost:3003`). The **View shop** button, sign-in links and email links all use it.

Other options: `--licence <key>`, `--no-install`, `--ref <tag|branch>`, `--yes`. See `node cli/create-store.js --help`.

## Set up the store

The setup steps (**Store home → Set up your store**) walk through everything once. Every choice can be changed later.

| Step | What you choose |
|---|---|
| 1. Store basics | Store name, address (country and state are dropdowns), currency, tax number (called GSTIN for India) |
| 2. Payments | Paste your Stripe, Razorpay or PayPal keys, press **Test connection**, switch them on. Cash on delivery is here too. |
| 3. Shipping | Where you send to and what it costs |
| 4. Tax | A preset (India GST, EU VAT, UK VAT) or your own rates |
| 5. Look | Logo and colours, taken from Site design |
| 6. Demo products | Optional sample products to try things out |
| 7. Done | The store is open |
