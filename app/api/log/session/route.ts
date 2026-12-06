import { NextRequest, NextResponse } from 'next/server';
import { logSessionOpen, detectDeviceType } from '@/lib/db';

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const { isRepeat, isInternal } = body as Record<string, unknown>;
  if (typeof isRepeat !== 'boolean') {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const deviceType = detectDeviceType(request.headers.get('user-agent') ?? '');
  await logSessionOpen(deviceType, isRepeat, isInternal === true);
  return NextResponse.json({ ok: true });
}
