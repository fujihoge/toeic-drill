import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, webcrypto } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { format } from 'node:util';

import worker from '../src/index.js';

const ALLOWED_ORIGIN = 'https://fujihoge.github.io';
const WORKER_ORIGIN = 'https://toeic-drill-push.example.workers.dev';
const TOKEN_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const GENERATE_SECRETS_SRC = fileURLToPath(
  new URL('../tools/generate-secrets.mjs', import.meta.url),
);
const WRANGLER_TOML_PATH = fileURLToPath(new URL('../wrangler.toml', import.meta.url));
const GITIGNORE_PATH = fileURLToPath(new URL('../../.gitignore', import.meta.url));

function createFakeKV() {
  const store = new Map();
  const calls = { get: 0, put: 0, delete: 0, list: 0 };
  return {
    store,
    calls,
    resetCalls() {
      calls.get = 0;
      calls.put = 0;
      calls.delete = 0;
      calls.list = 0;
    },
    async get(key) {
      calls.get += 1;
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value) {
      calls.put += 1;
      store.set(key, String(value));
    },
    async delete(key) {
      calls.delete += 1;
      store.delete(key);
    },
    async list() {
      calls.list += 1;
      return {
        keys: Array.from(store.keys(), (name) => ({ name })),
        list_complete: true,
      };
    },
  };
}

function createPaginatedKV(pageSize = 2) {
  const store = new Map();
  let listCalls = 0;
  return {
    store,
    get listCalls() {
      return listCalls;
    },
    resetListCalls() {
      listCalls = 0;
    },
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
    async delete(key) {
      store.delete(key);
    },
    async list(options) {
      listCalls += 1;
      const allKeys = Array.from(store.keys());
      const start = options?.cursor ? Number(options.cursor) : 0;
      const slice = allKeys.slice(start, start + pageSize);
      const next = start + pageSize;
      const list_complete = next >= allKeys.length;
      return {
        keys: slice.map((name) => ({ name })),
        list_complete,
        ...(list_complete ? {} : { cursor: String(next) }),
      };
    },
  };
}

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

function decodeBase64Url(input) {
  const padLen = (4 - (input.length % 4)) % 4;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(padded, 'base64');
}

async function generateTestVapid() {
  const keyPair = await webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const privateJwk = await webcrypto.subtle.exportKey('jwk', keyPair.privateKey);
  const publicRaw = new Uint8Array(await webcrypto.subtle.exportKey('raw', keyPair.publicKey));
  const publicKey = Buffer.from(publicRaw).toString('base64url');
  return {
    privateJwk,
    privateJwkJson: JSON.stringify(privateJwk),
    publicKey,
    publicKeyCrypto: keyPair.publicKey,
  };
}

function assertCorsHeaders(response) {
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), ALLOWED_ORIGIN);
  assert.equal(
    response.headers.get('Access-Control-Allow-Methods'),
    'PUT, DELETE, POST, OPTIONS',
  );
  assert.equal(
    response.headers.get('Access-Control-Allow-Headers'),
    'Authorization, Content-Type',
  );
}

describe('toeic-drill-push Worker', () => {
  const registerToken = 'test-token-value-abc2345';
  const trackedEndpoints = new Set();
  const capturedLogs = [];
  const capturedResponseBodies = [];
  const originalConsole = {};
  const originalFetch = globalThis.fetch;
  let vapid;

  function makeEndpoint(suffix) {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${suffix}`;
    trackedEndpoints.add(endpoint);
    return endpoint;
  }

  function makeEnv(kv = createFakeKV(), overrides = {}) {
    return {
      SUBSCRIPTIONS: kv,
      VAPID_PRIVATE_JWK: vapid.privateJwkJson,
      VAPID_PUBLIC_KEY: vapid.publicKey,
      REGISTER_TOKEN: registerToken,
      ALLOWED_ORIGIN,
      ...overrides,
    };
  }

  function makeRequest(method, path, { body, token = registerToken, headers = {} } = {}) {
    const reqHeaders = new Headers(headers);
    if (token !== null && !reqHeaders.has('Authorization')) {
      reqHeaders.set('Authorization', `Bearer ${token}`);
    }
    let payload;
    if (body !== undefined) {
      if (typeof body === 'string') {
        payload = body;
      } else {
        payload = JSON.stringify(body);
        if (!reqHeaders.has('Content-Type')) {
          reqHeaders.set('Content-Type', 'application/json');
        }
      }
    }
    return new Request(`${WORKER_ORIGIN}${path}`, {
      method,
      headers: reqHeaders,
      ...(payload !== undefined ? { body: payload } : {}),
    });
  }

  async function callWorker(request, env) {
    const response = await worker.fetch(request, env);
    const bodyText = await response.clone().text();
    capturedResponseBodies.push(bodyText);
    return response;
  }

  before(async () => {
    vapid = await generateTestVapid();
    for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
      originalConsole[method] = console[method];
      console[method] = (...args) => {
        capturedLogs.push(format(...args));
      };
    }
  });

  after(() => {
    globalThis.fetch = originalFetch;
    for (const [method, fn] of Object.entries(originalConsole)) {
      console[method] = fn;
    }

    const allOutput = [...capturedLogs, ...capturedResponseBodies].join('\n');
    assert.ok(!allOutput.includes(registerToken), 'register token leaked into logs or responses');
    assert.ok(!allOutput.includes(vapid.privateJwk.d), 'VAPID private key d leaked');
    for (const endpoint of trackedEndpoints) {
      assert.ok(!allOutput.includes(endpoint), 'subscription endpoint leaked');
    }
  });

  it('rejects unauthenticated or misconfigured requests with 401 and zero KV/fetch calls', async () => {
    const targets = [
      ['PUT', '/subscription'],
      ['DELETE', '/subscription'],
      ['POST', '/test'],
    ];
    const endpoint = makeEndpoint('auth-check');
    const scenarios = [
      { label: 'no Authorization', auth: null, envToken: registerToken },
      { label: 'wrong token', auth: 'Bearer wrong-token-value', envToken: registerToken },
      { label: 'REGISTER_TOKEN unset + no header', auth: null, envToken: undefined },
      { label: 'REGISTER_TOKEN unset + Bearer ', auth: 'Bearer ', envToken: undefined },
      {
        label: 'REGISTER_TOKEN unset + Bearer undefined',
        auth: 'Bearer undefined',
        envToken: undefined,
      },
      { label: 'REGISTER_TOKEN empty + Bearer ', auth: 'Bearer ', envToken: '' },
      {
        label: 'REGISTER_TOKEN empty + Bearer undefined',
        auth: 'Bearer undefined',
        envToken: '',
      },
    ];

    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return new Response(null, { status: 201 });
    };

    for (const [method, path] of targets) {
      for (const scenario of scenarios) {
        const kv = createFakeKV();
        const env = makeEnv(kv, { REGISTER_TOKEN: scenario.envToken });
        const headers = scenario.auth === null ? {} : { Authorization: scenario.auth };
        const req = makeRequest(method, path, {
          token: null,
          headers,
          body: { endpoint },
        });
        const res = await callWorker(req, env);
        assert.equal(res.status, 401, `${method} ${path} (${scenario.label})`);
        assertCorsHeaders(res);
        assert.deepEqual(kv.calls, { get: 0, put: 0, delete: 0, list: 0 });
        assert.equal(fetchCalls, 0);
      }
    }
  });

  it('validates endpoint URL strictly and enforces 2048-char limit', async () => {
    const kv = createFakeKV();
    const env = makeEnv(kv);
    const prefix = 'https://fcm.googleapis.com/';
    const tooLong = prefix + 'a'.repeat(2049 - prefix.length);
    const exactMax = prefix + 'a'.repeat(2048 - prefix.length);
    assert.equal(tooLong.length, 2049);
    assert.equal(exactMax.length, 2048);

    const invalidEndpoints = [
      'https://example.com/x',
      'http://fcm.googleapis.com/x',
      'https://fcm.googleapis.com.evil.test/x',
      'https://u:p@fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://fcm.googleapis.com:443/x',
      tooLong,
    ];

    for (const endpoint of invalidEndpoints) {
      trackedEndpoints.add(endpoint);
      const res = await callWorker(
        makeRequest('PUT', '/subscription', { body: { endpoint } }),
        env,
      );
      assert.equal(res.status, 400, `expected 400 for invalid endpoint (len=${endpoint.length})`);
      assertCorsHeaders(res);
    }
    assert.equal(kv.store.size, 0);

    trackedEndpoints.add(exactMax);
    const okRes = await callWorker(
      makeRequest('PUT', '/subscription', { body: { endpoint: exactMax } }),
      env,
    );
    assert.equal(okRes.status, 204);
    assertCorsHeaders(okRes);
    assert.equal(kv.store.size, 1);
  });

  it('returns 413 for oversized body and 400 for invalid JSON', async () => {
    const kv = createFakeKV();
    const env = makeEnv(kv);

    const huge = await callWorker(
      makeRequest('PUT', '/subscription', { body: 'x'.repeat(5000) }),
      env,
    );
    assert.equal(huge.status, 413);
    assertCorsHeaders(huge);

    const invalidJson = await callWorker(
      makeRequest('PUT', '/subscription', {
        body: '{not-json',
        headers: { 'Content-Type': 'application/json' },
      }),
      env,
    );
    assert.equal(invalidJson.status, 400);
    assertCorsHeaders(invalidJson);
    assert.equal(kv.store.size, 0);
  });

  it('handles duplicate PUT and DELETE idempotently', async () => {
    const kv = createFakeKV();
    const env = makeEnv(kv);
    const endpoint = makeEndpoint('idempotent-1');

    const put1 = await callWorker(makeRequest('PUT', '/subscription', { body: { endpoint } }), env);
    assert.equal(put1.status, 204);
    assert.equal(kv.store.size, 1);

    const put2 = await callWorker(makeRequest('PUT', '/subscription', { body: { endpoint } }), env);
    assert.equal(put2.status, 204);
    assert.equal(kv.store.size, 1);

    const stored = JSON.parse(kv.store.get(sha256Hex(endpoint)));
    assert.equal(stored.endpoint, endpoint);
    assert.equal(typeof stored.createdAt, 'string');

    const del1 = await callWorker(
      makeRequest('DELETE', '/subscription', { body: { endpoint } }),
      env,
    );
    assert.equal(del1.status, 204);
    assert.equal(kv.store.size, 0);

    const del2 = await callWorker(
      makeRequest('DELETE', '/subscription', { body: { endpoint } }),
      env,
    );
    assert.equal(del2.status, 204);
    assert.equal(kv.store.size, 0);
  });

  it('limits subscriptions to 10 while allowing overwrite of existing ones', async () => {
    const kv = createFakeKV();
    const env = makeEnv(kv);
    const endpoints = [];
    for (let i = 1; i <= 11; i += 1) {
      endpoints.push(makeEndpoint(`limit-${i}`));
    }

    for (let i = 0; i < 10; i += 1) {
      const res = await callWorker(
        makeRequest('PUT', '/subscription', { body: { endpoint: endpoints[i] } }),
        env,
      );
      assert.equal(res.status, 204);
    }
    assert.equal(kv.store.size, 10);

    const eleventh = await callWorker(
      makeRequest('PUT', '/subscription', { body: { endpoint: endpoints[10] } }),
      env,
    );
    assert.equal(eleventh.status, 409);
    assertCorsHeaders(eleventh);
    assert.equal(kv.store.size, 10);

    const overwriteFirst = await callWorker(
      makeRequest('PUT', '/subscription', { body: { endpoint: endpoints[0] } }),
      env,
    );
    assert.equal(overwriteFirst.status, 204);
    assert.equal(kv.store.size, 10);
  });

  it('returns CORS headers on OPTIONS, 404, and 405 responses', async () => {
    const env = makeEnv(createFakeKV());

    for (const path of ['/subscription', '/test']) {
      const optRes = await callWorker(makeRequest('OPTIONS', path, { token: null }), env);
      assert.equal(optRes.status, 204);
      assertCorsHeaders(optRes);
    }

    const notFound = await callWorker(makeRequest('GET', '/unknown'), env);
    assert.equal(notFound.status, 404);
    assertCorsHeaders(notFound);

    const wrongMethod = await callWorker(makeRequest('GET', '/subscription'), env);
    assert.equal(wrongMethod.status, 405);
    assertCorsHeaders(wrongMethod);
  });

  it('handles POST /test with valid headers and verifiable ES256 VAPID JWT', async () => {
    const kv = createFakeKV();
    const env = makeEnv(kv);
    const endpoint = makeEndpoint('test-push-target');

    const capturedRequests = [];
    globalThis.fetch = async (url, init) => {
      capturedRequests.push({ url, init });
      return new Response(null, { status: 201 });
    };

    // Unregistered endpoint -> 404, fetch 0 times
    const missing = await callWorker(makeRequest('POST', '/test', { body: { endpoint } }), env);
    assert.equal(missing.status, 404);
    assertCorsHeaders(missing);
    assert.equal(capturedRequests.length, 0);

    // Register, then test -> 204, fetch 1 time
    const putRes = await callWorker(
      makeRequest('PUT', '/subscription', { body: { endpoint } }),
      env,
    );
    assert.equal(putRes.status, 204);

    const beforeSec = Math.floor(Date.now() / 1000);
    const testRes = await callWorker(makeRequest('POST', '/test', { body: { endpoint } }), env);
    assert.equal(testRes.status, 204);
    assertCorsHeaders(testRes);
    assert.equal(capturedRequests.length, 1);

    const { url, init } = capturedRequests[0];
    assert.equal(url, endpoint);
    assert.equal(init.method, 'POST');
    assert.equal(init.body, undefined);

    const headers = new Headers(init.headers);
    assert.equal(headers.get('TTL'), '14400');
    assert.equal(headers.get('Urgency'), 'high');
    assert.equal(headers.get('Topic'), 'today');

    const auth = headers.get('Authorization');
    const match = /^vapid t=([^,]+), k=(.+)$/.exec(auth);
    assert.ok(match, 'Authorization header must match vapid t=..., k=...');
    const [, jwt, keyParam] = match;
    assert.equal(keyParam, env.VAPID_PUBLIC_KEY);

    const parts = jwt.split('.');
    assert.equal(parts.length, 3);
    const [headerB64, payloadB64, sigB64] = parts;
    const jwtHeader = JSON.parse(decodeBase64Url(headerB64).toString('utf8'));
    const jwtPayload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8'));
    const sigBytes = decodeBase64Url(sigB64);

    assert.equal(jwtHeader.alg, 'ES256');
    assert.equal(jwtHeader.typ, 'JWT');
    assert.equal(jwtPayload.aud, 'https://fcm.googleapis.com');
    assert.equal(jwtPayload.sub, 'https://github.com/fujihoge/toeic-drill');
    assert.ok(jwtPayload.exp > beforeSec, 'exp must be in the future');
    assert.ok(jwtPayload.exp <= beforeSec + 24 * 60 * 60, 'exp must be within 24 hours');
    assert.equal(sigBytes.byteLength, 64);

    const valid = await webcrypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      vapid.publicKeyCrypto,
      sigBytes,
      new TextEncoder().encode(`${headerB64}.${payloadB64}`),
    );
    assert.equal(valid, true, 'JWT signature must verify with VAPID public key');
  });

  it('returns 502 from POST /test when push service rejects or errors, deleting only 404/410', async () => {
    const kv = createFakeKV();
    const env = makeEnv(kv);
    const ep500 = makeEndpoint('test-500');
    const ep410 = makeEndpoint('test-410');

    await callWorker(makeRequest('PUT', '/subscription', { body: { endpoint: ep500 } }), env);
    await callWorker(makeRequest('PUT', '/subscription', { body: { endpoint: ep410 } }), env);

    globalThis.fetch = async (url) => {
      if (url === ep500) return new Response(null, { status: 500 });
      return new Response(null, { status: 410 });
    };

    const res500 = await callWorker(makeRequest('POST', '/test', { body: { endpoint: ep500 } }), env);
    assert.equal(res500.status, 502);
    assert.ok(kv.store.has(sha256Hex(ep500)));

    const res410 = await callWorker(makeRequest('POST', '/test', { body: { endpoint: ep410 } }), env);
    assert.equal(res410.status, 502);
    assert.equal(kv.store.has(sha256Hex(ep410)), false);
  });

  it('scheduled sends to all 4 targets, deletes only 410, and continues past failures', async () => {
    const kv = createFakeKV();
    const env = makeEnv(kv);
    const ep201 = makeEndpoint('sched-201');
    const ep410 = makeEndpoint('sched-410');
    const ep500 = makeEndpoint('sched-500');
    const epErr = makeEndpoint('sched-err');

    for (const ep of [ep201, ep410, ep500, epErr]) {
      await callWorker(makeRequest('PUT', '/subscription', { body: { endpoint: ep } }), env);
    }

    const called = [];
    globalThis.fetch = async (url) => {
      called.push(url);
      if (url === ep201) return new Response(null, { status: 201 });
      if (url === ep410) return new Response(null, { status: 410 });
      if (url === ep500) return new Response(null, { status: 500 });
      throw new Error('network failure');
    };

    let waited = null;
    await worker.scheduled({}, env, {
      waitUntil(promise) {
        waited = promise;
      },
    });
    if (waited) {
      await waited;
    }

    assert.equal(called.length, 4);
    assert.ok(kv.store.has(sha256Hex(ep201)));
    assert.equal(kv.store.has(sha256Hex(ep410)), false);
    assert.ok(kv.store.has(sha256Hex(ep500)));
    assert.ok(kv.store.has(sha256Hex(epErr)));
  });

  it('scheduled handles 404 deletion and paginated KV list across multiple pages', async () => {
    const kv = createPaginatedKV(2);
    const env = makeEnv(kv);
    const endpoints = [
      makeEndpoint('page-1'),
      makeEndpoint('page-2'),
      makeEndpoint('page-3'),
      makeEndpoint('page-4'),
    ];
    for (const ep of endpoints) {
      await callWorker(makeRequest('PUT', '/subscription', { body: { endpoint: ep } }), env);
    }

    const called = [];
    globalThis.fetch = async (url) => {
      called.push(url);
      return new Response(null, { status: url === endpoints[2] ? 404 : 201 });
    };

    kv.resetListCalls();
    await worker.scheduled({}, env);

    assert.equal(kv.listCalls, 2);
    assert.equal(called.length, 4);
    assert.equal(kv.store.has(sha256Hex(endpoints[2])), false);
    assert.equal(kv.store.size, 3);
  });

  it('wrangler.toml and .gitignore contain required configuration', () => {
    const toml = readFileSync(WRANGLER_TOML_PATH, 'utf8');
    assert.match(toml, /name\s*=\s*"toeic-drill-push"/);
    assert.match(toml, /main\s*=\s*"src\/index\.js"/);
    assert.match(toml, /compatibility_date\s*=\s*"2026-12-01"/);
    assert.match(toml, /crons\s*=\s*\["30 22 \* \* \*"\]/);
    assert.match(toml, /ALLOWED_ORIGIN\s*=\s*"https:\/\/fujihoge\.github\.io"/);
    assert.match(toml, /VAPID_PUBLIC_KEY\s*=\s*"([A-Za-z0-9_-]{87})?"/);
    assert.match(toml, /id\s*=\s*"(REPLACE_WITH_KV_ID|[0-9a-f]{32})"/);

    const gitignore = readFileSync(GITIGNORE_PATH, 'utf8');
    assert.match(gitignore, /^worker\/\.secrets\/$/m);
    assert.match(gitignore, /^worker\/\.wrangler\/$/m);
    assert.match(gitignore, /^node_modules\/$/m);
  });
});

describe('generate-secrets.mjs', () => {
  it('writes secrets next to the script, prints only public key, and refuses to overwrite', () => {
    const baseDir = mkdtempSync(join(tmpdir(), 'toeic-push-script-'));
    const otherCwd = mkdtempSync(join(tmpdir(), 'toeic-push-cwd-'));
    try {
      const toolsDir = join(baseDir, 'tools');
      const scriptPath = join(toolsDir, 'generate-secrets.mjs');
      mkdirSync(toolsDir, { recursive: true });
      copyFileSync(GENERATE_SECRETS_SRC, scriptPath);

      const firstRun = spawnSync(process.execPath, [scriptPath], {
        cwd: otherCwd,
        encoding: 'utf8',
      });
      assert.equal(firstRun.status, 0);
      const firstStdout = firstRun.stdout;
      const firstStderr = firstRun.stderr;
      const lines = firstStdout.trimEnd().split(/\r?\n/);
      assert.equal(lines.length, 1);
      const publicKey = lines[0];
      assert.equal(publicKey.length, 87);
      assert.match(publicKey, /^[A-Za-z0-9_-]{87}$/);

      const secretsDir = join(baseDir, '.secrets');
      const privPath = join(secretsDir, 'vapid-private.json');
      const tokenPath = join(secretsDir, 'register-token.txt');
      assert.equal(existsSync(privPath), true);
      assert.equal(existsSync(tokenPath), true);
      assert.equal(existsSync(join(otherCwd, '.secrets')), false);

      const privRaw = readFileSync(privPath, 'utf8');
      const privJwk = JSON.parse(privRaw);
      assert.equal(privJwk.kty, 'EC');
      assert.equal(privJwk.crv, 'P-256');
      assert.equal(typeof privJwk.d, 'string');
      assert.ok(!firstStdout.includes(privJwk.d));
      assert.ok(!firstStderr.includes(privJwk.d));

      const tokenRaw = readFileSync(tokenPath, 'utf8');
      assert.equal(tokenRaw.length, 16);
      for (const ch of tokenRaw) {
        assert.ok(TOKEN_ALPHABET.includes(ch), `unexpected token char: ${ch}`);
      }
      assert.ok(!firstStdout.includes(tokenRaw));
      assert.ok(!firstStderr.includes(tokenRaw));

      // Verify public key matches JWK x/y coordinates
      const expectedUncompressed = Buffer.concat([
        Buffer.from([0x04]),
        decodeBase64Url(privJwk.x),
        decodeBase64Url(privJwk.y),
      ]);
      assert.equal(expectedUncompressed.toString('base64url'), publicKey);

      // 2nd run must exit with code 1 and leave files unchanged
      const secondRun = spawnSync(process.execPath, [scriptPath], {
        cwd: otherCwd,
        encoding: 'utf8',
      });
      assert.equal(secondRun.status, 1);
      assert.ok(!secondRun.stdout.includes(privJwk.d));
      assert.ok(!secondRun.stdout.includes(tokenRaw));
      assert.ok(!secondRun.stderr.includes(privJwk.d));
      assert.ok(!secondRun.stderr.includes(tokenRaw));
      assert.equal(readFileSync(privPath, 'utf8'), privRaw);
      assert.equal(readFileSync(tokenPath, 'utf8'), tokenRaw);
    } finally {
      rmSync(baseDir, { recursive: true, force: true });
      rmSync(otherCwd, { recursive: true, force: true });
    }
  });
});
