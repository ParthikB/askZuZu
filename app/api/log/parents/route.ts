import { NextRequest, NextResponse } from 'next/server';
import { logParentsPageOpen, detectDeviceType } from '@/lib/db';

/** The "For parents" link was opened. Anonymous: device type and first visit or not. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const { isFirstVisit, isInternal } = body as Record<string, unknown>;
  if (typeof isFirstVisit !== 'boolean') {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const deviceType = detectDeviceType(request.headers.get('user-agent') ?? '');
  await logParentsPageOpen(deviceType, isFirstVisit, isInternal === true);
  return NextResponse.json({ ok: true });
}
