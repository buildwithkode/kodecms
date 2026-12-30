---
title: Orders and refunds
description: Shipping, invoices, labels, refunds in full or in part, cancelling, and payment reminders.
draft: true
sidebar:
  order: 6
---

| Button on an order | What happens |
|---|---|
| Mark as shipped | Enter the courier, tracking number and link. The shopper gets an "on its way" email. |
| Invoice | A printable tax invoice with its own number (GST split into CGST and SGST, or IGST, for India) |
| Shipping label | A printable label with the address |
| Refund | The whole order, some items, or an amount. The money really goes back through Stripe, Razorpay or PayPal. Stock and coupon use come back. **Refund to gift card** gives store credit instead. |
| Cancel order | For an unpaid order, such as a refused cash parcel: stock comes back, nothing is charged |
| Ready to collect / Collected | For click and collect orders |
| Emails → Payment reminder → Send | Emails a shopper who didn't finish paying a link back to their bag |

## Example: a part refund

A shopper bought 3 mugs and one arrived broken.

1. Open the order and press **Refund**.
2. Choose 1 × Blue Mug and add the reason "Broken in transit".
3. ₹540 goes back to their card, the order shows "Partly refunded", and they get an email saying how much was refunded.

The same from code:

```http
POST /api/commerce/orders/42/refund
{ "items": [{ "itemId": 7, "quantity": 1 }], "reason": "Broken in transit" }
```
