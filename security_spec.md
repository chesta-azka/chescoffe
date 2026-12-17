# Chescoffe Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Public Catalog, Admin-Only Mutations**: `products/{productId}` and `store_settings/{settingId}` are readable by guests and members to render the storefront, but all `create`, `update`, and `delete` operations require a verified admin (`email_verified == true`).
2. **Strict Order PII Isolation**: `orders/{orderId}` contains customer PII (`customer_name`, `customer_phone`, `delivery_address`). Reads (`get` and `list`) are strictly restricted to `resource.data.customer_uid == request.auth.uid` or verified admin. Blanket `isSignedIn()` reads are forbidden.
3. **Order Ownership & Initial State**: Authenticated verified users may only create an order with `customer_uid == request.auth.uid`, `status == 'pending_payment'`, `created_at == request.time`, and `updated_at == request.time`.
4. **Terminal State Locking**: Once an order reaches `completed` or `cancelled`, non-admin updates are strictly rejected. Customers can only transition their own `pending_payment` order to `cancelled` using `affectedKeys().hasOnly(['status', 'updated_at'])`.
5. **Immutable Identity & Timestamps**: `customer_uid`, `order_code`, and `created_at` cannot be altered after creation.
6. **Bounded Payloads & Valid IDs**: All document IDs on single-document operations must match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string and array enforces strict `.size()` limits.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Order Create**: Valid order payload + ghost field `isAdminApproved: true` -> MUST FAIL (`hasOnly`).
2. **Identity Spoofing on Order Create**: Authenticated user A creates an order with `customer_uid: "user-B"` -> MUST FAIL (`customer_uid == request.auth.uid`).
3. **Unverified Admin Email Spoof**: Request with `email: "chestacode@gmail.com"` and `email_verified: false` writing to `products` -> MUST FAIL (`email_verified == true`).
4. **PII Blanket Read Attack**: User A attempts `get` or unfiltered `list` on `orders` belonging to User B -> MUST FAIL (`resource.data.customer_uid == request.auth.uid`).
5. **State Shortcutting on Order Create**: User creates order directly with `status: "completed"` -> MUST FAIL (`status == 'pending_payment'`).
6. **Terminal State Resurrection**: Customer updates a `completed` order back to `cancelled` -> MUST FAIL (terminal state lock).
7. **Unauthorized Field Tampering on Order Update**: Customer updates `grand_total` to `0` while cancelling -> MUST FAIL (`affectedKeys().hasOnly(['status', 'updated_at'])`).
8. **Value Poisoning on Allowed Update Field**: Customer updates `status` to a 10KB string or boolean -> MUST FAIL (`isValidOrder(incoming())`).
9. **Timestamp Forgery**: Client submits `created_at` in the past instead of `request.time` -> MUST FAIL (`incoming().created_at == request.time`).
10. **ID Poisoning**: Creating a document with a 500-char or slash/space-injected ID -> MUST FAIL (`isValidId`).
11. **Unbounded Array Exhaustion**: Submitting `items_summary` with 25 items (`> 20`) -> MUST FAIL (`items_summary.size() <= 20`).
12. **Self-Assigned Admin Escalation**: Regular user attempts `create` on `/admins/{theirUid}` -> MUST FAIL (`allow write: if false`).
