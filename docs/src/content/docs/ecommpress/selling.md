---
title: How a shopper buys
description: The cart and checkout flow, with the ready-made shop, the commerce library, plain requests or a Buy button.
draft: true
sidebar:
  order: 5
---

The ready-made shop website does all of this for you. A custom website can do the same with the small `@kodecms/commerce` library, or a drop-in Buy button.

**The steps:** make a cart → add items → (optional) price it for an address → send the shopper to the store's checkout page → they pay → they come back to "Thank you".

Prices always come from the store. A website can't send its own price.

## With the library

```js
import { createCommerce } from '@kodecms/commerce';

const shop = createCommerce({ url: 'https://cms.example.com' });
const { data } = await shop.products.list();
await shop.cart.add(data[0].variants[0].id);     // first option of the first product
location.href = await shop.checkout.url();       // the store's own checkout page
```

## With plain requests

```http
POST /api/shop/carts
{ "items": [{ "variantId": 12, "quantity": 2 }] }
→ { "token": "c_9f…", "subtotal": 1080, "checkoutPath": "/api/shop/checkout/c_9f…", … }

POST /api/shop/carts/c_9f…/quote
{ "country": "IN", "state": "KA", "postalCode": "560001" }
→ shipping options, exact tax and the total for that address (nothing is saved)
```

Then send the shopper to `https://cms.example.com/api/shop/checkout/c_9f…`.

## With a Buy button

Two lines on any page:

```html
<script src="https://cms.example.com/api/shop/buy-button.js" defer></script>
<button data-np-buy="blue-mug">Buy</button>
```

If the product has several options, the button asks which one. `data-np-variant="<id>"` on the same button adds exactly that option.
