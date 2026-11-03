import { describe, expect, test } from 'bun:test';
import { WazooClient, WazooError } from '../src/client.js';

function fetchJson(status: number, body: unknown) {
  return (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })) as unknown as typeof fetch;
}

const options = {
  baseUrl: 'https://data.test',
  token: 'wzw_test',
  worldId: 'w_test',
};

describe('WazooClient', () => {
  test('search returns results array', async () => {
    let called = '';
    const client = new WazooClient({
      ...options,
      fetchImpl: (async (url: any, init: any) => {
        called = `${init.method} ${url} ${init.headers.Authorization}`;
        return new Response(JSON.stringify({ results: [{ score: 0.9, text: 'hello' }] }), { status: 200 });
      }) as typeof fetch,
    });
    const results = await client.search('hello', 3);
    expect(results).toHaveLength(1);
    expect(results[0].text).toBe('hello');
    expect(called).toContain('POST https://data.test/worlds/w_test/search');
    expect(called).toContain('Bearer wzw_test');
  });

  test('search returns [] when payload has no results key', async () => {
    const client = new WazooClient({ ...options, fetchImpl: fetchJson(200, {}) });
    expect(await client.search('x')).toEqual([]);
  });

  test('error surfaces API code and message', async () => {
    const client = new WazooClient({
      ...options,
      fetchImpl: fetchJson(403, { error: { code: 'TOKEN_INVALID', message: 'bad token' } }),
    });
    try {
      await client.search('x');
      throw new Error('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(WazooError);
      expect((e as WazooError).status).toBe(403);
      expect((e as WazooError).code).toBe('TOKEN_INVALID');
      expect((e as WazooError).message).toContain('bad token');
    }
  });

  test('sparql passes through select payload', async () => {
    const client = new WazooClient({
      ...options,
      fetchImpl: fetchJson(200, {
        kind: 'select',
        data: { head: { vars: ['s'] }, results: { bindings: [{ s: { type: 'uri', value: 'wz:alice' } }] } },
      }),
    });
    const result = await client.sparql('SELECT ?s WHERE { ?s ?p ?o }');
    expect(result.kind).toBe('select');
    expect(result.data.results?.bindings?.[0].s?.value).toBe('wz:alice');
  });

  test('import posts raw turtle and returns counts', async () => {
    let body = '';
    const client = new WazooClient({
      ...options,
      fetchImpl: (async (_url: any, init: any) => {
        body = init.body;
        return new Response(JSON.stringify({ quads: 23, chunks: 0 }), { status: 200 });
      }) as typeof fetch,
    });
    const counts = await client.importTurtle('<wz:a> <wz:b> "c" .');
    expect(body).toBe('<wz:a> <wz:b> "c" .');
    expect(counts).toEqual({ quads: 23, chunks: 0 });
  });

  test('reindex posts with no body', async () => {
    let seen: any = {};
    const client = new WazooClient({
      ...options,
      fetchImpl: (async (url: any, init: any) => {
        seen = { url, init };
        return new Response('null', { status: 200 });
      }) as typeof fetch,
    });
    await client.reindex();
    expect(seen.url).toBe('https://data.test/worlds/w_test/reindex');
    expect(seen.init.method).toBe('POST');
    expect(seen.init.headers.Authorization).toBe('Bearer wzw_test');
  });
});
