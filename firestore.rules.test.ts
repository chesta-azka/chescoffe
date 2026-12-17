import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rtdbRulesPath = path.resolve(process.cwd(), 'database.rules.json');

test('firestore.rules enforces Phase 3 & 4 admin RBAC, Anti-OSINT public_tracking, strict order listing, and validation blueprints', () => {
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

  // Pillar 2: Validation helpers called on create and update
  assert.match(rules, /function isValidProduct\(data\)/);
  assert.match(rules, /function isValidStoreSettings\(data\)/);
  assert.match(rules, /function isValidOrder\(data\)/);
  assert.match(rules, /function isValidPublicTracking\(data\)/);
  assert.match(rules, /allow update: if[\s\S]*isValidOrder\(incoming\(\)\)/);

  // Pillar 3: Path variable hardening
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /isValidId\(productId\)/);
  assert.match(rules, /isValidId\(orderId\)/);

  // Public Tracking: Anti-OSINT zero-PII doc, blocks public list/dump, single-doc get by valid orderCode
  assert.match(
    rules,
    /match \/public_tracking\/\{orderCode\}[\s\S]*allow list: if isAdmin\(\);/
  );
  assert.match(
    rules,
    /match \/public_tracking\/\{orderCode\}[\s\S]*allow get: if isValidOrderCode\(orderCode\);/
  );

  // Orders: Admin-only list/update/delete, owner-only get & authenticated create
  assert.match(rules, /allow list: if isAdmin\(\);/);
  assert.match(rules, /existing\(\)\.customer_uid == request\.auth\.uid/);
  assert.match(rules, /incoming\(\)\.customer_uid == request\.auth\.uid/);
  assert.match(rules, /allow delete: if isValidId\(orderId\) && isAdmin\(\);/);

  // Status includes standardized 6 statuses & legacy mappings, COD payment, and deliveryProofPhoto
  assert.match(rules, /'MENUNGGU'/);
  assert.match(rules, /'DITERIMA'/);
  assert.match(rules, /'DIBUAT'/);
  assert.match(rules, /'DITERIMA_KURIR'/);
  assert.match(rules, /'KURIR_JALAN'/);
  assert.match(rules, /'SELESAI'/);
  assert.match(rules, /'cod'/);
  assert.match(rules, /'deliveryProofPhoto'/);
  assert.match(rules, /'admin_whatsapp'/);

  // Temporal integrity
  assert.match(rules, /incoming\(\)\.created_at == request\.time/);
  assert.match(rules, /incoming\(\)\.updated_at == request\.time/);

  // Users loyalty collection: owner-only get, anti-cheat starter stamps == 2, non-admin cannot inflate stamps
  assert.match(rules, /function isValidUserProfile\(data\)/);
  assert.match(rules, /match \/users\/\{userId\}[\s\S]*incoming\(\)\.stamps == 2/);
  assert.match(
    rules,
    /match \/users\/\{userId\}[\s\S]*incoming\(\)\.freeDrinksAvailable == 0/
  );
  assert.match(
    rules,
    /match \/users\/\{userId\}[\s\S]*incoming\(\)\.stamps == existing\(\)\.stamps/
  );

  // Admin collection closed to client writes
  assert.match(
    rules,
    /match \/admins\/\{adminId\}[\s\S]*allow write: if false;/
  );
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
});
