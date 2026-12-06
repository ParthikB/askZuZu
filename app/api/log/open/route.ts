import { NextRequest, NextResponse } from 'next/server';
import { logUniqueOpen, detectDeviceType } from '@/lib/db';

export async function POST(request: NextRequest): Promise<NextResponse> {
  let isInternal = false;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    isInternal = body?.isInternal === true;
  } catch {
    // Older clients send no body; treat as a normal visit.
  }
  const deviceType = detectDeviceType(request.headers.get('user-agent') ?? '');
  await logUniqueOpen(deviceType, isInternal);
  return NextResponse.json({ ok: true });
}
