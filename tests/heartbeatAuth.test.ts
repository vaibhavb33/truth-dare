import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { roomEngine } from '@/lib/multiplayer/roomEngine';
import { rateLimiter } from '@/lib/security/rateLimiter';
import { POST as heartbeatPOST } from '@/app/api/rooms/heartbeat/route';
import { POST as createRoomPOST } from '@/app/api/rooms/create/route';
import { POST as joinRoomPOST } from '@/app/api/rooms/join/route';
import { POST as actionPOST } from '@/app/api/rooms/action/route';
import { POST as reconnectPOST } from '@/app/api/rooms/reconnect/route';
import { GET as getRoomGET } from '@/app/api/rooms/[code]/route';

function makeJsonRequest(url: string, body: unknown, ip = '10.0.0.1'): NextRequest {
  return new NextRequest(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: JSON.stringify(body),
  });
}

describe('Multiplayer Heartbeat Authentication & Room Sanitization', () => {
  beforeEach(() => {
    roomEngine.resetRooms();
    rateLimiter.reset();
  });

  // ---------------------------------------------------------------------------
  // 1. RoomEngine.heartbeat() direct unit tests
  // ---------------------------------------------------------------------------
  describe('RoomEngine.heartbeat()', () => {
    it('succeeds with valid playerId and sessionToken and updates connection status', () => {
      const { room, hostPlayerId } = roomEngine.createRoom({
        gameId: 'truth-or-dare',
        categoryId: 'classic-party',
        hostName: 'Alice',
      });
      const bob = roomEngine.joinRoom({ roomCode: room.roomCode, playerName: 'Bob' });

      // Simulate Bob disconnected earlier
      room.players[1].isConnected = false;
      const staleTime = Date.now() - 10000;
      room.players[1].lastSeenAt = staleTime;

      const res = roomEngine.heartbeat({
        roomCode: room.roomCode,
        playerId: bob.playerId!,
        sessionToken: bob.sessionToken!,
      });

      expect(res.success).toBe(true);
      expect(res.room).toBeDefined();
      expect(res.room?.players[1].isConnected).toBe(true);
      expect(room.players[1].lastSeenAt).toBeGreaterThan(staleTime);
      expect(res.room?.players.find((p) => p.id === hostPlayerId)?.isConnected).toBe(true);
      // Sanitized: no sessionToken on any returned player
      res.room?.players.forEach((p) => {
        expect(p.sessionToken).toBeUndefined();
      });
    });

    it('rejects missing session token with PERMISSION_DENIED and does not mutate state', () => {
      const { room } = roomEngine.createRoom({
        gameId: 'truth-or-dare',
        categoryId: 'classic-party',
        hostName: 'Alice',
      });
      const bob = roomEngine.joinRoom({ roomCode: room.roomCode, playerName: 'Bob' });

      const originalLastSeen = Date.now() - 20000;
      room.players[1].lastSeenAt = originalLastSeen;
      room.players[1].isConnected = false;

      const res = roomEngine.heartbeat({
        roomCode: room.roomCode,
        playerId: bob.playerId!,
        sessionToken: '',
      });

      expect(res.success).toBe(false);
      expect(res.code).toBe('PERMISSION_DENIED');
      expect(res.room).toBeUndefined();
      // State must remain unchanged
      expect(room.players[1].isConnected).toBe(false);
      expect(room.players[1].lastSeenAt).toBe(originalLastSeen);
    });

    it('rejects invalid or another player session token with PERMISSION_DENIED', () => {
      const { room, sessionToken: aliceToken } = roomEngine.createRoom({
        gameId: 'truth-or-dare',
        categoryId: 'classic-party',
        hostName: 'Alice',
      });
      const bob = roomEngine.joinRoom({ roomCode: room.roomCode, playerName: 'Bob' });

      const originalLastSeen = Date.now() - 25000;
      room.players[1].lastSeenAt = originalLastSeen;
      room.players[1].isConnected = false;

      // Spoofed random token
      const badTokenRes = roomEngine.heartbeat({
        roomCode: room.roomCode,
        playerId: bob.playerId!,
        sessionToken: 'forged-token-0000000000000000',
      });
      expect(badTokenRes.success).toBe(false);
      expect(badTokenRes.code).toBe('PERMISSION_DENIED');
      expect(badTokenRes.error).not.toContain('forged-token');
      expect(room.players[1].isConnected).toBe(false);
      expect(room.players[1].lastSeenAt).toBe(originalLastSeen);

      // Cross-player token impersonation (Alice's token for Bob's playerId)
      const crossTokenRes = roomEngine.heartbeat({
        roomCode: room.roomCode,
        playerId: bob.playerId!,
        sessionToken: aliceToken,
      });
      expect(crossTokenRes.success).toBe(false);
      expect(crossTokenRes.code).toBe('PERMISSION_DENIED');
      expect(crossTokenRes.error).not.toContain(aliceToken);
      expect(room.players[1].isConnected).toBe(false);
    });

    it('rejects wrong player ID with PERMISSION_DENIED', () => {
      const { room, sessionToken: aliceToken } = roomEngine.createRoom({
        gameId: 'truth-or-dare',
        categoryId: 'classic-party',
        hostName: 'Alice',
      });

      const res = roomEngine.heartbeat({
        roomCode: room.roomCode,
        playerId: 'p-nonexistent',
        sessionToken: aliceToken,
      });

      expect(res.success).toBe(false);
      expect(res.code).toBe('PERMISSION_DENIED');
    });

    it('rejects unknown room with ROOM_NOT_FOUND', () => {
      const res = roomEngine.heartbeat({
        roomCode: 'ZZZZ99',
        playerId: 'p-123',
        sessionToken: 'some-token',
      });

      expect(res.success).toBe(false);
      expect(res.code).toBe('ROOM_NOT_FOUND');
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Heartbeat API route HTTP tests
  // ---------------------------------------------------------------------------
  describe('POST /api/rooms/heartbeat', () => {
    it('1) valid player token succeeds with HTTP 200 and sanitized room', async () => {
      const { room, sessionToken: aliceToken } = roomEngine.createRoom({
        gameId: 'truth-or-dare',
        categoryId: 'classic-party',
        hostName: 'Alice',
      });
      const bob = roomEngine.joinRoom({ roomCode: room.roomCode, playerName: 'Bob' });

      const req = makeJsonRequest('http://localhost/api/rooms/heartbeat', {
        roomCode: room.roomCode,
        playerId: bob.playerId,
        sessionToken: bob.sessionToken,
      });
      const res = await heartbeatPOST(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.room).toBeDefined();
      expect(JSON.stringify(data)).not.toContain(aliceToken);
      expect(JSON.stringify(data)).not.toContain(bob.sessionToken!);
      data.room.players.forEach((p: { sessionToken?: string }) => {
        expect(p.sessionToken).toBeUndefined();
      });
    });

    it('2) missing token is rejected with HTTP 400', async () => {
      const { room } = roomEngine.createRoom({
        gameId: 'truth-or-dare',
        categoryId: 'classic-party',
        hostName: 'Alice',
      });
      const bob = roomEngine.joinRoom({ roomCode: room.roomCode, playerName: 'Bob' });

      const req = makeJsonRequest('http://localhost/api/rooms/heartbeat', {
        roomCode: room.roomCode,
        playerId: bob.playerId,
      });
      const res = await heartbeatPOST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.success).toBe(false);
    });

    it('3) invalid token is rejected with HTTP 403 and no token leakage', async () => {
      const { room, sessionToken: aliceToken } = roomEngine.createRoom({
        gameId: 'truth-or-dare',
        categoryId: 'classic-party',
        hostName: 'Alice',
      });
      const bob = roomEngine.joinRoom({ roomCode: room.roomCode, playerName: 'Bob' });

      const badSecret = 'secret-attacker-token-value';
      const req = makeJsonRequest('http://localhost/api/rooms/heartbeat', {
        roomCode: room.roomCode,
        playerId: bob.playerId,
        sessionToken: badSecret,
      });
      const res = await heartbeatPOST(req);
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.success).toBe(false);
      expect(data.code).toBe('PERMISSION_DENIED');
      expect(JSON.stringify(data)).not.toContain(badSecret);
      expect(JSON.stringify(data)).not.toContain(aliceToken);
      expect(JSON.stringify(data)).not.toContain(bob.sessionToken!);
    });

    it('4) wrong playerId is rejected with HTTP 403', async () => {
      const { room, sessionToken } = roomEngine.createRoom({
        gameId: 'truth-or-dare',
        categoryId: 'classic-party',
        hostName: 'Alice',
      });

      const req = makeJsonRequest('http://localhost/api/rooms/heartbeat', {
        roomCode: room.roomCode,
        playerId: 'p-wrong-id',
        sessionToken,
      });
      const res = await heartbeatPOST(req);
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.success).toBe(false);
      expect(data.code).toBe('PERMISSION_DENIED');
    });

    it('5) unknown room returns HTTP 404', async () => {
      const req = makeJsonRequest('http://localhost/api/rooms/heartbeat', {
        roomCode: 'NOPE99',
        playerId: 'p-123',
        sessionToken: 'abc',
      });
      const res = await heartbeatPOST(req);
      const data = await res.json();

      expect(res.status).toBe(404);
      expect(data.success).toBe(false);
      expect(data.code).toBe('ROOM_NOT_FOUND');
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Public API responses, reconnection & existing games compatibility
  // ---------------------------------------------------------------------------
  describe('Public API Sanitization, Reconnection & Existing Game Compatibility', () => {
    it('strips all player sessionTokens from GET /api/rooms/[code], create, join, action, reconnect', async () => {
      // 1. Create Truth or Dare room via API
      const createRes = await createRoomPOST(
        makeJsonRequest('http://localhost/api/rooms/create', {
          gameId: 'truth-or-dare',
          categoryId: 'classic-party',
          hostName: 'Alice',
        })
      );
      const createData = await createRes.json();
      expect(createRes.status).toBe(200);
      expect(createData.success).toBe(true);
      const hostToken = createData.sessionToken;
      const roomCode = createData.roomCode;
      expect(createData.room.players[0].sessionToken).toBeUndefined();

      // 2. Join Bob via API
      const joinRes = await joinRoomPOST(
        makeJsonRequest('http://localhost/api/rooms/join', {
          roomCode,
          playerName: 'Bob',
        })
      );
      const joinData = await joinRes.json();
      expect(joinRes.status).toBe(200);
      expect(joinData.success).toBe(true);
      const bobToken = joinData.sessionToken;
      expect(bobToken).not.toBe(hostToken);
      // Join response must never expose host's or Bob's token inside room.players
      joinData.room.players.forEach((p: { sessionToken?: string }) => {
        expect(p.sessionToken).toBeUndefined();
      });
      expect(JSON.stringify(joinData.room)).not.toContain(hostToken);

      // 3. Public GET /api/rooms/[code] must never expose ANY sessionToken
      const getReq = new NextRequest(`http://localhost/api/rooms/${roomCode}`);
      const getRes = await getRoomGET(getReq, { params: Promise.resolve({ code: roomCode }) });
      const getData = await getRes.json();
      expect(getRes.status).toBe(200);
      expect(JSON.stringify(getData)).not.toContain(hostToken);
      expect(JSON.stringify(getData)).not.toContain(bobToken);
      getData.room.players.forEach((p: { sessionToken?: string }) => {
        expect(p.sessionToken).toBeUndefined();
      });

      // 4. Existing Truth or Dare game flow works via action API without exposing tokens
      const startRes = await actionPOST(
        makeJsonRequest('http://localhost/api/rooms/action', {
          roomCode,
          playerId: createData.hostPlayerId,
          sessionToken: hostToken,
          action: 'START_GAME',
        })
      );
      const startData = await startRes.json();
      expect(startRes.status).toBe(200);
      expect(startData.room.status).toBe('IN_PROGRESS');
      expect(JSON.stringify(startData)).not.toContain(hostToken);
      expect(JSON.stringify(startData)).not.toContain(bobToken);

      // 5. Simulate browser refresh & reconnection for Bob
      const internalRoom = roomEngine.getRoom(roomCode)!;
      internalRoom.players[1].isConnected = false;

      const reconnectRes = await reconnectPOST(
        makeJsonRequest('http://localhost/api/rooms/reconnect', {
          roomCode,
          playerId: joinData.playerId,
          sessionToken: bobToken,
        })
      );
      const reconnectData = await reconnectRes.json();
      expect(reconnectRes.status).toBe(200);
      expect(reconnectData.success).toBe(true);
      expect(reconnectData.player.isConnected).toBe(true);
      expect(reconnectData.player.sessionToken).toBeUndefined();
      expect(JSON.stringify(reconnectData)).not.toContain(hostToken);
      expect(JSON.stringify(reconnectData)).not.toContain(bobToken);

      // 6. Subsequent heartbeat with Bob's stored sessionToken succeeds
      const hbAfterReconnect = await heartbeatPOST(
        makeJsonRequest('http://localhost/api/rooms/heartbeat', {
          roomCode,
          playerId: joinData.playerId,
          sessionToken: bobToken,
        })
      );
      expect(hbAfterReconnect.status).toBe(200);
    });

    it('preserves Most Likely To secret vote masking AND strips player sessionTokens', async () => {
      const { room, hostPlayerId, sessionToken: hostToken } = roomEngine.createRoom({
        gameId: 'most-likely-to',
        hostName: 'Alice',
        gameLength: 5,
      });
      const bob = roomEngine.joinRoom({ roomCode: room.roomCode, playerName: 'Bob' });
      const charlie = roomEngine.joinRoom({ roomCode: room.roomCode, playerName: 'Charlie' });

      roomEngine.dispatchAction({
        roomCode: room.roomCode,
        playerId: hostPlayerId,
        sessionToken: hostToken,
        action: 'START_GAME',
      });

      roomEngine.dispatchAction({
        roomCode: room.roomCode,
        playerId: hostPlayerId,
        sessionToken: hostToken,
        action: 'SUBMIT_VOTE',
        payload: { vote: bob.playerId },
      });

      // Bob polls room state while voting is still in progress
      const getReq = new NextRequest(`http://localhost/api/rooms/${room.roomCode}?playerId=${bob.playerId}`);
      const getRes = await getRoomGET(getReq, { params: Promise.resolve({ code: room.roomCode }) });
      const getData = await getRes.json();

      expect(getData.room.isVotingComplete).toBe(false);
      expect(getData.room.votes[hostPlayerId]).toBeUndefined();
      expect(getData.room.votedPlayerIds).toContain(hostPlayerId);
      expect(JSON.stringify(getData)).not.toContain(hostToken);
      expect(JSON.stringify(getData)).not.toContain(bob.sessionToken!);
      expect(JSON.stringify(getData)).not.toContain(charlie.sessionToken!);
    });
  });
});
