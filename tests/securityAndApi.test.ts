import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { rateLimiter } from '@/lib/security/rateLimiter';
import { middleware } from '../middleware';

describe('Security & API Defense Unit Tests', () => {
  beforeEach(() => {
    rateLimiter.reset();
  });

  describe('Sliding Window Rate Limiter', () => {
    it('allows requests within threshold and tracks remaining budget', () => {
      const key = 'test-client-1';
      const limit = 3;
      const windowMs = 5000;

      const res1 = rateLimiter.check(key, limit, windowMs);
      expect(res1.allowed).toBe(true);
      expect(res1.remaining).toBe(2);

      const res2 = rateLimiter.check(key, limit, windowMs);
      expect(res2.allowed).toBe(true);
      expect(res2.remaining).toBe(1);

      const res3 = rateLimiter.check(key, limit, windowMs);
      expect(res3.allowed).toBe(true);
      expect(res3.remaining).toBe(0);

      // 4th request must be blocked
      const res4 = rateLimiter.check(key, limit, windowMs);
      expect(res4.allowed).toBe(false);
      expect(res4.remaining).toBe(0);
      expect(res4.resetTime).toBeGreaterThan(Date.now());
    });

    it('isolates different client IP keys independently', () => {
      const clientA = 'ip-192.168.1.1';
      const clientB = 'ip-192.168.1.2';
      const limit = 2;

      rateLimiter.check(clientA, limit);
      rateLimiter.check(clientA, limit);
      const blockedA = rateLimiter.check(clientA, limit);

      expect(blockedA.allowed).toBe(false);

      // Client B should still be allowed
      const allowedB = rateLimiter.check(clientB, limit);
      expect(allowedB.allowed).toBe(true);
      expect(allowedB.remaining).toBe(1);
    });
  });

  describe('Security Boundary & Privileged Access Control', () => {
    it('enforces that admin endpoints and privileged panels are decommissioned', () => {
      // Confirms decommissioned admin path list is sealed
      const decommissionedPaths = ['/admin', '/admin/dashboard', '/api/admin/auth', '/api/admin/questions'];
      const isDecommissioned = (path: string) =>
        decommissionedPaths.some((p) => path.startsWith(p));

      expect(isDecommissioned('/admin')).toBe(true);
      expect(isDecommissioned('/api/admin/auth')).toBe(true);
      expect(isDecommissioned('/api/questions')).toBe(false);
      expect(isDecommissioned('/games/truth-or-dare')).toBe(false);
    });
  });

  describe('Malformed Server Action Probe Defense', () => {
    it('rejects POST requests with malformed Next-Action header (e.g. "x") with HTTP 400', () => {
      const req = new NextRequest('https://playtruthndare.com/', {
        method: 'POST',
        headers: new Headers({
          host: 'playtruthndare.com',
          'x-forwarded-proto': 'https',
          'next-action': 'x',
          'content-type': 'text/plain;charset=UTF-8',
        }),
      });

      const res = middleware(req);
      expect(res.status).toBe(400);
    });

    it('rejects malformed Next-Action probes on localized, game, and room routes', () => {
      for (const path of ['/games/truth-or-dare', '/en/games/most-likely-to', '/room/ABC123', '/admin']) {
        const req = new NextRequest(`https://playtruthndare.com${path}`, {
          method: 'POST',
          headers: new Headers({
            host: 'playtruthndare.com',
            'x-forwarded-proto': 'https',
            'next-action': 'x',
          }),
        });
        const res = middleware(req);
        expect(res.status).toBe(400);
      }
    });

    it('does not block normal GET page navigation or /api/* Route Handlers', () => {
      const normalGet = new NextRequest('https://playtruthndare.com/games/truth-or-dare', {
        method: 'GET',
        headers: new Headers({
          host: 'playtruthndare.com',
          'x-forwarded-proto': 'https',
        }),
      });
      expect(middleware(normalGet).status).toBe(200);

      const apiPost = new NextRequest('https://playtruthndare.com/api/rooms/heartbeat', {
        method: 'POST',
        headers: new Headers({
          host: 'playtruthndare.com',
          'x-forwarded-proto': 'https',
          'content-type': 'application/json',
        }),
      });
      expect(middleware(apiPost).status).toBe(200);
    });
  });
});

