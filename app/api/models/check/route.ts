import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const modelPath = path.join(process.cwd(), 'public', 'models', 'motor.glb');
  const available = fs.existsSync(modelPath);
  return NextResponse.json(
    { available },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    }
  );
}
