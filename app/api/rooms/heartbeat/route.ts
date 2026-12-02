import { NextRequest, NextResponse } from 'next/server';
import { roomEngine } from '@/lib/multiplayer/roomEngine';
import { rateLimiter } from '@/lib/security/rateLimiter';

export async function POST(request: NextRequest) {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local-room-client';
    const rateCheck = rateLimiter.check(`heartbeat-room:${ip}`, 180, 60 * 1000);

    if (!rateCheck.allowed) {
      return NextResponse.json(
        { success: false, code: 'PERMISSION_DENIED', error: 'Too many requests. Please slow down.' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const { roomCode, playerId, sessionToken } = body ?? {};

    if (
      typeof roomCode !== 'string' ||
      !roomCode.trim() ||
      typeof playerId !== 'string' ||
      !playerId.trim() ||
      typeof sessionToken !== 'string' ||
      !sessionToken.trim()
    ) {
      return NextResponse.json(
        { success: false, error: 'Missing required parameters: roomCode, playerId, and sessionToken are required.' },
        { status: 400 }
      );
    }

    const result = roomEngine.heartbeat({
      roomCode: roomCode.trim(),
      playerId: playerId.trim(),
      sessionToken,
    });

    if (!result.success) {
      const httpStatus =
        result.code === 'PERMISSION_DENIED'
          ? 403
          : result.code === 'ROOM_NOT_FOUND'
          ? 404
          : result.code === 'ROOM_EXPIRED' || result.code === 'ROOM_CLOSED'
          ? 410
          : 400;

      return NextResponse.json(
        { success: false, code: result.code, error: result.error || 'Heartbeat rejected.' },
        { status: httpStatus }
      );
    }

    return NextResponse.json({
      success: true,
      room: result.room,
    });
  } catch {
    return NextResponse.json({ success: false, error: 'Heartbeat error.' }, { status: 400 });
  }
}

