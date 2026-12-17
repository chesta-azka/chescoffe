# Chescoffe Firestore Security Specification

## 1. Data Invariants
1. **Public Catalog, Server-Only Mutations**: `products/{productId}` and `store_settings/{settingId}` are readable by guests and members for the storefront, while ALL client writes (`create`, `update`, `delete`) are strictly denied (`if false`). Admin mutations execute exclusively via verified Admin SDK API routes (`/api/admin/products/*`, `/api/admin/settings`) after Bearer ID token verification.
2. **Zero Client Order Creation or Tampering**: `orders/{orderId}` and `public_tracking/{orderCode}` deny all client `create`, `update`, and `delete` operations (`if false`). Order creation, stock deduction, RBPay webhook settlement, and status progression happen exclusively server-side via `/api/checkout`, `/api/webhook/rbpay`, and `/api/admin/orders/[orderCode]/status`.
3. **Strict Order PII Isolation**: `orders/{orderId}` contains customer PII (`customer_name`, `customer_phone`, `delivery_address`). Reads (`get` and `list`) restrict `list` to verified admins and `get` to the authenticated order owner or verified admin. Unauthenticated tracking uses `public_tracking/{orderCode}` (zero PII).
4. **Anti-Cheat Loyalty Stamp Guards**: `users/{userId}` client creation enforces `stamps == 0`, `freeDrinksAvailable == 0`, and `welcomeBonusClaimed == false`. Client profile updates strictly restrict `affectedKeys()` to contact/avatar fields and forbid modifying `stamps`, `freeDrinksAvailable`, `welcomeBonusClaimed`, or `email`. Welcome stamps (`+2`) and completed-order stamps (`+1`) are awarded strictly server-side.
5. **Server-Only Deduplication & Anti-Abuse**: `claimed_phones/{phone}` and `idempotency_keys/{key}` completely deny all client reads and writes (`allow read, write: if false`).
6. **Zero HPP / Cost Price Exposure**: `cost_price` is excluded from `Product` entities and all client/public payloads.

## 2. Verified Security Controls
- All document IDs enforce `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) and order codes enforce `^(CHES|CHS)-[A-Z0-9]{4,10}$`.
- Admin claims rely strictly on `request.auth.token.email_verified == true` and explicit admin email / trusted `admins` document checks.
- Every collection documented in `firebase-blueprint.json` has an explicit matching rule block under the global default-deny catch-all.
