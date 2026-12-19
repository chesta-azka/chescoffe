import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeWebhookUrl,
  sendWhatsAppOrderWebhook,
} from './whatsappWebhook';

test('isSafeWebhookUrl accepts public HTTPS/HTTP endpoints and blocks SSRF targets', () => {
  assert.equal(isSafeWebhookUrl('https://hook.make.com/abc123'), true);
  assert.equal(isSafeWebhookUrl('http://localhost:8080/hook'), false);
  assert.equal(isSafeWebhookUrl('http://127.0.0.1:3000/hook'), false);
  assert.equal(isSafeWebhookUrl('http://169.254.169.254/latest'), false);
  assert.equal(isSafeWebhookUrl('http://10.0.0.5/hook'), false);
  assert.equal(isSafeWebhookUrl('ftp://example.com/hook'), false);
  assert.equal(isSafeWebhookUrl(''), false);
});

test('sendWhatsAppOrderWebhook skips silently when URL is empty', async () => {
  let called = false;
  const result = await sendWhatsAppOrderWebhook(
    {
      event: 'PAID',
      orderCode: 'CC-1001',
      customerName: 'Raka',
      customerPhone: '08123456789',
      trackingUrl: 'https://chescoffe.vercel.app/track/CC-1001',
      totalAmount: 42000,
    },
    {
      webhookUrl: '',
      fetchImpl: async () => {
        called = true;
        return new Response(null, { status: 200 });
      },
    }
  );
  assert.equal(called, false);
  assert.equal(result.sent, false);
  assert.equal(result.reason, 'unset');
});

test('sendWhatsAppOrderWebhook sends JSON payload and swallows errors safely', async () => {
  let capturedBody: Record<string, unknown> | null = null;
  const okRes = await sendWhatsAppOrderWebhook(
    {
      event: 'KURIR_JALAN',
      orderCode: 'CC-1002',
      customerName: 'Dina',
      customerPhone: '081299988877',
      trackingUrl: 'https://chescoffe.vercel.app/track/CC-1002',
      totalAmount: 55000,
    },
    {
      webhookUrl: 'https://n8n.example.org/webhook/chescoffe',
      fetchImpl: async (_input, init) => {
        capturedBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response('ok', { status: 200 });
      },
    }
  );
  assert.equal(okRes.sent, true);
  assert.deepEqual(capturedBody, {
    event: 'KURIR_JALAN',
    orderCode: 'CC-1002',
    customerName: 'Dina',
    customerPhone: '081299988877',
    trackingUrl: 'https://chescoffe.vercel.app/track/CC-1002',
    totalAmount: 55000,
  });

  const errRes = await sendWhatsAppOrderWebhook(
    {
      event: 'SELESAI',
      orderCode: 'CC-1003',
      customerName: 'Dina',
      customerPhone: '081299988877',
      trackingUrl: 'https://chescoffe.vercel.app/track/CC-1003',
      totalAmount: 55000,
    },
    {
      webhookUrl: 'https://n8n.example.org/webhook/chescoffe',
      fetchImpl: async () => {
        throw new Error('network down');
      },
    }
  );
  assert.equal(errRes.sent, false);
  assert.equal(errRes.reason, 'network_error');

  let codBody: Record<string, unknown> | null = null;
  const codRes = await sendWhatsAppOrderWebhook(
    {
      event: 'PENDING_COD',
      orderCode: 'CHS-2026',
      customerName: 'Budi',
      customerPhone: '6281234567890',
      trackingUrl: 'https://chescoffe.vercel.app/track/CHS-2026',
      totalAmount: 48000,
      itemsSummary: '2x Aren Signature Latte (Cup, Ice)',
    },
    {
      webhookUrl: 'https://n8n.example.org/webhook/chescoffe',
      fetchImpl: async (_input, init) => {
        codBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response('ok', { status: 200 });
      },
    }
  );
  assert.equal(codRes.sent, true);
  assert.deepEqual(codBody, {
    event: 'PENDING_COD',
    orderCode: 'CHS-2026',
    customerName: 'Budi',
    customerPhone: '6281234567890',
    trackingUrl: 'https://chescoffe.vercel.app/track/CHS-2026',
    totalAmount: 48000,
    itemsSummary: '2x Aren Signature Latte (Cup, Ice)',
  });
});
