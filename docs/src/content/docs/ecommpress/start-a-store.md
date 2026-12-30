---
title: Start a store
description: Make a store with one command, then go through the setup steps.
draft: true
sidebar:
  order: 2
---

## Make the project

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
