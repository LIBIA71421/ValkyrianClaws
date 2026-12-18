import { describe, expect, it } from 'vitest';
import { onRequest } from './api/[[path]]';
import type { CloudflareEnv } from './lib/types';

const emptyEnv = {} as CloudflareEnv;

describe('Cloudflare Pages API CORS', () => {
  it('allows the GitHub Pages origin to preflight bearer requests', async () => {
    const response = await onRequest({
      request: new Request('https://valkyrian-claws.pages.dev/api/auth/firebase', {
        method: 'OPTIONS',
        headers: { Origin: 'https://libia71421.github.io' },
      }),
      env: emptyEnv,
      params: {},
    });

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://libia71421.github.io');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
  });

  it('rejects browser requests from unapproved origins', async () => {
    const response = await onRequest({
      request: new Request('https://valkyrian-claws.pages.dev/api/health', {
        headers: { Origin: 'https://untrusted.example' },
      }),
      env: emptyEnv,
      params: {},
    });

    expect(response.status).toBe(403);
  });
});
