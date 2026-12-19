import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rtdbRulesPath = path.resolve(process.cwd(), 'database.rules.json');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('firestore.rules enforces zero-trust server-only writes, loyalty anti-cheat locks, and Anti-OSINT isolation', () => {
  assert.ok(fs.existsSync(rulesPath), 'firestore.rules must exist');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Pillar 1 / Global Safety Net
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(
    rules,
    /match\s+\/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/
  );

  // Admin helper checks verified email including chestacoffe@gmail.com
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /request\.auth\.token\.email == 'chestacoffe@gmail\.com'/);

  // Validation blueprints present and synced with zero cost_price / HPP
  assert.match(rules, /function isValidProduct\(data\)/);
  assert.match(rules, /function isValidStoreSettings\(data\)/);
  assert.match(rules, /function isValidOrder\(data\)/);
  assert.match(rules, /function isValidPublicTracking\(data\)/);
  assert.doesNotMatch(rules, /cost_price/);

  // Pillar 3: Path variable hardening
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /isValidId\(productId\)/);
  assert.match(rules, /isValidId\(orderId\)/);

  // Zero-trust client write lock: products, store_settings, orders, public_tracking MUST deny all client writes
  assert.match(
    rules,
    /match \/products\/\{productId\}[\s\S]*allow create, update, delete: if false;/
  );
  assert.match(
    rules,
    /match \/store_settings\/\{settingId\}[\s\S]*allow create, update, delete: if false;/
  );
  assert.match(
    rules,
    /match \/orders\/\{orderId\}[\s\S]*allow list: if isAdmin\(\)[\s\S]*allow get: if isValidId\(orderId\) && \([\s\S]*isAdmin\(\)[\s\S]*resource\.data\.uid == request\.auth\.uid[\s\S]*allow create, update, delete: if false;/
  );
  assert.match(
    rules,
    /match \/public_tracking\/\{orderCode\}[\s\S]*allow list: if isAdmin\(\);[\s\S]*allow get: if isValidOrderCode\(orderCode\);[\s\S]*allow create, update, delete: if false;/
  );

  // Server-only anti-abuse, HPP secrets, vouchers & idempotency collections completely locked from client SDK
  assert.match(
    rules,
    /match \/claimed_phones\/\{phone\}[\s\S]*allow read, write: if false;/
  );
  assert.match(
    rules,
    /match \/blacklisted_phones\/\{phone\}[\s\S]*allow read, write: if false;/
  );
  assert.match(
    rules,
    /match \/cod_blacklist\/\{phone\}[\s\S]*allow read, write: if false;/
  );
  assert.match(
    rules,
    /match \/idempotency_keys\/\{key\}[\s\S]*allow read, write: if false;/
  );
  assert.match(
    rules,
    /match \/product_secrets\/\{productId\}[\s\S]*allow read, write: if false;/
  );
  assert.match(
    rules,
    /match \/vouchers\/\{voucherCode\}[\s\S]*allow read, write: if false;/
  );

  // Standardized statuses including hardening states, Tahap 2 SIAP_DIAMBIL, and Anti-Fiktif COD
  for (const status of [
    'PENDING_COD',
    'CONFIRMED_COD',
    'MENUNGGU',
    'DITERIMA',
    'DIBUAT',
    'SIAP_DIAMBIL',
    'DITERIMA_KURIR',
    'KURIR_JALAN',
    'SELESAI',
    'CANCELLED',
    'EXPIRED',
    'PERLU_CEK_ADMIN',
    'STOK_HABIS_REFUND',
  ]) {
    assert.match(rules, new RegExp(`'${status}'`));
  }

  // Users loyalty collection: starter stamps == 0 on client create, loyalty fields immutable by client on update
  assert.match(rules, /function isValidUserProfile\(data\)/);
  assert.match(
    rules,
    /match \/users\/\{userId\}[\s\S]*allow create:[\s\S]*incoming\(\)\.stamps == 0[\s\S]*incoming\(\)\.freeDrinksAvailable == 0/
  );
  assert.match(
    rules,
    /match \/users\/\{userId\}[\s\S]*incoming\(\)\.stamps == existing\(\)\.stamps/
  );
  assert.match(
    rules,
    /match \/users\/\{userId\}[\s\S]*incoming\(\)\.freeDrinksAvailable == existing\(\)\.freeDrinksAvailable/
  );
  assert.match(
    rules,
    /match \/users\/\{userId\}[\s\S]*affectedKeys\(\)\.hasOnly\(\[/
  );

  // Reviews collection: server-only creation (rate-limited & sanitized via /api/reviews), immutable update, admin delete
  assert.match(rules, /function isValidReview\(data\)/);
  assert.match(rules, /match \/reviews\/\{orderCode\}[\s\S]*allow create, update: if false;/);
  assert.match(rules, /match \/reviews\/\{orderCode\}[\s\S]*allow delete: if isValidOrderCode\(orderCode\) && isAdmin\(\);/);

  // Admin collection & banners/settings closed to client writes
  assert.match(
    rules,
    /match \/banners\/\{bannerId\}[\s\S]*allow list: if true;[\s\S]*allow create, update, delete: if false;/
  );
  assert.match(
    rules,
    /match \/settings\/\{settingId\}[\s\S]*allow get: if isValidId\(settingId\);[\s\S]*allow list: if false;[\s\S]*allow create, update, delete: if false;/
  );
  assert.match(
    rules,
    /match \/admins\/\{adminId\}[\s\S]*allow write: if false;/
  );
  assert.match(
    rules,
    /match \/audit_logs\/\{logId\}[\s\S]*allow read, write: if false;/
  );
});

test('firebase-blueprint.json includes all collections without cost_price', () => {
  const blueprintRaw = fs.readFileSync(blueprintPath, 'utf8');
  assert.doesNotMatch(blueprintRaw, /cost_price/);
  const blueprint = JSON.parse(blueprintRaw);

  for (const collectionPath of [
    '/products/{productId}',
    '/product_secrets/{productId}',
    '/vouchers/{voucherCode}',
    '/banners/{bannerId}',
    '/settings/{settingId}',
    '/store_settings/{settingId}',
    '/orders/{orderId}',
    '/public_tracking/{orderCode}',
    '/users/{userId}',
    '/reviews/{orderCode}',
    '/claimed_phones/{phone}',
    '/blacklisted_phones/{phone}',
    '/cod_blacklist/{phone}',
    '/idempotency_keys/{key}',
    '/admins/{adminId}',
  ]) {
    assert.ok(
      blueprint.firestore[collectionPath],
      `${collectionPath} must be documented in firebase-blueprint.json`
    );
  }
});

test('database.rules.json blocks parent courier_locations dump and restricts writes to verified admin', () => {
  assert.ok(fs.existsSync(rtdbRulesPath), 'database.rules.json must exist');
  const parsed = JSON.parse(fs.readFileSync(rtdbRulesPath, 'utf8'));

  assert.equal(parsed.rules['.read'], false);
  assert.equal(parsed.rules['.write'], false);
  // Anti-dump: parent courier_locations MUST explicitly deny .read and .write
  assert.equal(parsed.rules.courier_locations['.read'], false);
  assert.equal(parsed.rules.courier_locations['.write'], false);
  assert.equal(parsed.rules.courier_locations.$orderCode['.read'], true);
  assert.match(
    parsed.rules.courier_locations.$orderCode['.write'],
    /chestacoffe@gmail\.com/
  );
  assert.match(
    parsed.rules.courier_locations.$orderCode['.write'],
    /email_verified == true/
  );
  assert.match(
    parsed.rules.courier_locations.$orderCode['.validate'],
    /updatedAt/
  );
  assert.equal(parsed.rules.courier_tracking.$orderCode['.read'], true);
  assert.match(
    parsed.rules.presence['.read'],
    /chestacoffe@gmail\.com/
  );
  assert.equal(parsed.rules.presence['.write'], false);
  assert.match(
    parsed.rules.presence.$sessionId['.validate'],
    /currentPath/
  );
});
