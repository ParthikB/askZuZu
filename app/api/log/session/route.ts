import { NextRequest, NextResponse } from 'next/server';
import { logSessionOpen, detectDeviceType } from '@/lib/db';

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const { isRepeat, isInternal, sessionToken } = body as Record<string, unknown>;
  if (typeof isRepeat !== 'boolean') {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const deviceType = detectDeviceType(request.headers.get('user-agent') ?? '');
  const token = typeof sessionToken === 'string' && sessionToken.length > 0 && sessionToken.length <= 64 ? sessionToken : null;
  await logSessionOpen(deviceType, isRepeat, isInternal === true, token);
  return NextResponse.json({ ok: true });
}
