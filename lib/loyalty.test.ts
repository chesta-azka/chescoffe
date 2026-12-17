import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInitialUserProfileData,
  computeLoyaltyProgress,
  mapAuthErrorToGenericMessage,
  resolvePostAuthRedirect,
  LOYALTY_STARTER_STAMPS,
  LOYALTY_TARGET_STAMPS,
} from './loyalty';

test('buildInitialUserProfileData grants 2 starter free stamps and 0 free drinks', () => {
  const profile = buildInitialUserProfileData({
    email: '  Budi.Santoso@Example.COM ',
    displayName: '',
  });
  assert.equal(profile.email, 'budi.santoso@example.com');
  assert.equal(profile.displayName, 'Budi Santoso');
  assert.equal(profile.stamps, LOYALTY_STARTER_STAMPS);
  assert.equal(profile.stamps, 2);
  assert.equal(profile.freeDrinksAvailable, 0);
});

test('computeLoyaltyProgress generates 10 slots with slots 1-2 FREE and slot 10 reward', () => {
  const starter = computeLoyaltyProgress(2, 0);
  assert.equal(starter.currentStamps, 2);
  assert.equal(starter.targetStamps, LOYALTY_TARGET_STAMPS);
  assert.equal(starter.remainingStamps, 8);
  assert.equal(starter.progressPercent, 20);
  assert.equal(
    starter.progressText,
    '2/10 Stempel — 8 pesanan lagi untuk 1 Kopi Gratis!'
  );
  assert.equal(starter.slots.length, 10);
  assert.equal(starter.slots[0].isFilled, true);
  assert.equal(starter.slots[0].isFreeBonus, true);
  assert.equal(starter.slots[1].isFilled, true);
  assert.equal(starter.slots[1].isFreeBonus, true);
  assert.equal(starter.slots[2].isFilled, false);
  assert.equal(starter.slots[2].isFreeBonus, false);
  assert.equal(starter.slots[9].isRewardSlot, true);
  assert.equal(starter.slots[9].isFilled, false);

  const rewardReady = computeLoyaltyProgress(10, 1);
  assert.equal(rewardReady.remainingStamps, 0);
  assert.equal(rewardReady.slots[9].isFilled, true);
  assert.match(rewardReady.progressText, /1 Kopi Gratis siap dinikmati/);
});

test('mapAuthErrorToGenericMessage prevents user enumeration on login failures', () => {
  const msgNotFound = mapAuthErrorToGenericMessage('auth/user-not-found', 'login');
  const msgWrongPass = mapAuthErrorToGenericMessage('auth/wrong-password', 'login');
  const msgInvalidCred = mapAuthErrorToGenericMessage('auth/invalid-credential', 'login');
  const msgInvalidEmail = mapAuthErrorToGenericMessage('auth/invalid-email', 'login');

  assert.equal(msgNotFound, 'Email atau password salah');
  assert.equal(msgWrongPass, 'Email atau password salah');
  assert.equal(msgInvalidCred, 'Email atau password salah');
  assert.equal(msgInvalidEmail, 'Email atau password salah');

  assert.equal(
    mapAuthErrorToGenericMessage('auth/unauthorized-domain', 'google'),
    'Domain ini belum terdaftar di Authorized Domains Firebase.'
  );
  assert.equal(
    mapAuthErrorToGenericMessage('auth/popup-closed-by-user', 'google'),
    ''
  );
});

test('resolvePostAuthRedirect routes admin to /admin and blocks open redirects', () => {
  assert.equal(
    resolvePostAuthRedirect('chestacoffe@gmail.com', '/menu', 'chestacoffe@gmail.com'),
    '/admin'
  );
  assert.equal(
    resolvePostAuthRedirect('buyer@example.com', '/checkout', 'chestacoffe@gmail.com'),
    '/checkout'
  );
  assert.equal(
    resolvePostAuthRedirect('buyer@example.com', 'https://evil.example', 'chestacoffe@gmail.com'),
    '/'
  );
  assert.equal(
    resolvePostAuthRedirect('buyer@example.com', '//evil.example', 'chestacoffe@gmail.com'),
    '/'
  );
  assert.equal(
    resolvePostAuthRedirect('buyer@example.com', '/admin', 'chestacoffe@gmail.com'),
    '/'
  );
});
