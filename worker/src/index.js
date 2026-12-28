const FCM_HOST = 'fcm.googleapis.com';
const FCM_PREFIX = `https://${FCM_HOST}`;
const MAX_ENDPOINT_LENGTH = 2048;
const MAX_BODY_BYTES = 4096;
const MAX_SUBSCRIPTIONS = 10;
const VAPID_SUBJECT = 'https://github.com/fujihoge/toeic-drill';
const VAPID_EXP_SECONDS = 12 * 60 * 60;
const PUSH_TTL = '14400';

const ALLOWED_METHODS = new Map([
  ['/subscription', new Set(['PUT', 'DELETE'])],
  ['/test', new Set(['POST'])],
]);

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function corsHeaders(env) {
  const headers = {
    'Access-Control-Allow-Methods': 'PUT, DELETE, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  };
  if (typeof env?.ALLOWED_ORIGIN === 'string' && env.ALLOWED_ORIGIN.length > 0) {
    headers['Access-Control-Allow-Origin'] = env.ALLOWED_ORIGIN;
  }
  return headers;
}

function emptyResponse(status, env) {
  return new Response(null, { status, headers: corsHeaders(env) });
}

async function sha256Bytes(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return new Uint8Array(digest);
}

async function endpointKey(endpoint) {
  const bytes = await sha256Bytes(endpoint);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function base64urlEncodeBytes(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64urlEncodeJson(value) {
  return base64urlEncodeBytes(encoder.encode(JSON.stringify(value)));
}

async function verifyToken(request, env) {
  const expected = env?.REGISTER_TOKEN;
  if (typeof expected !== 'string' || expected.length === 0) {
    return false;
  }
  const authHeader = request.headers.get('Authorization');
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const supplied = authHeader.slice('Bearer '.length);
  if (supplied.length === 0) {
    return false;
  }
  const [expectedHash, suppliedHash] = await Promise.all([
    sha256Bytes(expected),
    sha256Bytes(supplied),
  ]);
  let diff = 0;
  for (let i = 0; i < expectedHash.length; i += 1) {
    diff |= expectedHash[i] ^ suppliedHash[i];
  }
  return diff === 0;
}

function isValidEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length === 0 || endpoint.length > MAX_ENDPOINT_LENGTH) {
    return false;
  }
  if (!endpoint.startsWith(FCM_PREFIX)) {
    return false;
  }
  const nextChar = endpoint[FCM_PREFIX.length];
  if (nextChar !== undefined && nextChar !== '/' && nextChar !== '?' && nextChar !== '#') {
    return false;
  }
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    url.hostname === FCM_HOST &&
    url.port === '' &&
    url.username === '' &&
    url.password === ''
  );
}

async function readEndpointBody(request) {
  const contentLength = request.headers.get('Content-Length');
  if (contentLength !== null) {
    const parsedLength = Number(contentLength);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_BODY_BYTES) {
      return { status: 413 };
    }
  }

  let bytes;
  if (!request.body) {
    bytes = new Uint8Array(0);
  } else {
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return { status: 413 };
      }
      chunks.push(value);
    }
    bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  }

  let text;
  let parsed;
  try {
    text = decoder.decode(bytes);
    parsed = JSON.parse(text);
  } catch {
    return { status: 400 };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { status: 400 };
  }
  if (!isValidEndpoint(parsed.endpoint)) {
    return { status: 400 };
  }
  return { endpoint: parsed.endpoint };
}

async function listAllKeys(kv) {
  const keys = [];
  let cursor;
  do {
    const page = await kv.list(cursor ? { cursor } : undefined);
    if (Array.isArray(page?.keys)) {
      for (const entry of page.keys) {
        keys.push(entry.name);
      }
    }
    cursor = page?.list_complete === false && page?.cursor ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

async function importVapidPrivateKey(jwkJson) {
  const jwk = JSON.parse(jwkJson);
  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

async function createVapidJwt(endpoint, privateKey) {
  const headerB64 = base64urlEncodeJson({ typ: 'JWT', alg: 'ES256' });
  const payloadB64 = base64urlEncodeJson({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + VAPID_EXP_SECONDS,
    sub: VAPID_SUBJECT,
  });
  const signingInput = `${headerB64}.${payloadB64}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    encoder.encode(signingInput),
  );
  return `${signingInput}.${base64urlEncodeBytes(new Uint8Array(signature))}`;
}

async function sendPush(endpoint, key, privateKey, env) {
  let response;
  try {
    const jwt = await createVapidJwt(endpoint, privateKey);
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        TTL: PUSH_TTL,
        Urgency: 'high',
        Topic: 'today',
        Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
      },
    });
  } catch {
    return { ok: false, status: null, deleted: false };
  }

  if (response.status === 404 || response.status === 410) {
    try {
      await env.SUBSCRIPTIONS.delete(key);
    } catch {
      console.error('push: delete failed');
    }
    return { ok: false, status: response.status, deleted: true };
  }

  if (response.status >= 200 && response.status < 300) {
    return { ok: true, status: response.status, deleted: false };
  }

  return { ok: false, status: response.status, deleted: false };
}

async function handlePutSubscription(request, env) {
  const body = await readEndpointBody(request);
  if (body.status) {
    return emptyResponse(body.status, env);
  }
  const key = await endpointKey(body.endpoint);
  const existing = await env.SUBSCRIPTIONS.get(key);
  if (existing === null) {
    const keys = await listAllKeys(env.SUBSCRIPTIONS);
    if (keys.length >= MAX_SUBSCRIPTIONS) {
      return emptyResponse(409, env);
    }
  }
  await env.SUBSCRIPTIONS.put(
    key,
    JSON.stringify({ endpoint: body.endpoint, createdAt: new Date().toISOString() }),
  );
  return emptyResponse(204, env);
}

async function handleDeleteSubscription(request, env) {
  const body = await readEndpointBody(request);
  if (body.status) {
    return emptyResponse(body.status, env);
  }
  const key = await endpointKey(body.endpoint);
  await env.SUBSCRIPTIONS.delete(key);
  return emptyResponse(204, env);
}

async function handleTestPush(request, env) {
  const body = await readEndpointBody(request);
  if (body.status) {
    return emptyResponse(body.status, env);
  }
  const key = await endpointKey(body.endpoint);
  const stored = await env.SUBSCRIPTIONS.get(key);
  if (stored === null) {
    return emptyResponse(404, env);
  }

  let privateKey;
  try {
    if (typeof env?.VAPID_PUBLIC_KEY !== 'string' || env.VAPID_PUBLIC_KEY.length === 0) {
      console.error('push: test missing public key');
      return emptyResponse(502, env);
    }
    privateKey = await importVapidPrivateKey(env.VAPID_PRIVATE_JWK);
  } catch {
    console.error('push: test key error');
    return emptyResponse(502, env);
  }

  const result = await sendPush(body.endpoint, key, privateKey, env);
  console.log(`push: test status=${result.status ?? 'error'}`);
  return emptyResponse(result.ok ? 204 : 502, env);
}

async function sendAll(env) {
  let privateKey;
  try {
    if (typeof env?.VAPID_PUBLIC_KEY !== 'string' || env.VAPID_PUBLIC_KEY.length === 0) {
      console.error('push: missing public key');
      return;
    }
    privateKey = await importVapidPrivateKey(env.VAPID_PRIVATE_JWK);
  } catch {
    console.error('push: key error');
    return;
  }

  const keys = await listAllKeys(env.SUBSCRIPTIONS);
  let sent = 0;
  let deleted = 0;
  let failed = 0;

  for (const key of keys) {
    try {
      const raw = await env.SUBSCRIPTIONS.get(key);
      if (raw === null) {
        continue;
      }
      const record = JSON.parse(raw);
      if (!isValidEndpoint(record?.endpoint)) {
        failed += 1;
        continue;
      }
      const result = await sendPush(record.endpoint, key, privateKey, env);
      if (result.ok) {
        sent += 1;
      } else {
        failed += 1;
        if (result.deleted) {
          deleted += 1;
        }
      }
      console.log(`push: status=${result.status ?? 'error'}`);
    } catch {
      failed += 1;
    }
  }

  console.log(`push: total=${keys.length} sent=${sent} deleted=${deleted} failed=${failed}`);
}

export default {
  async fetch(request, env) {
    try {
      const { pathname } = new URL(request.url);
      const allowedMethods = ALLOWED_METHODS.get(pathname);
      if (!allowedMethods) {
        return emptyResponse(404, env);
      }
      if (request.method === 'OPTIONS') {
        return emptyResponse(204, env);
      }
      if (!allowedMethods.has(request.method)) {
        return emptyResponse(405, env);
      }
      if (!(await verifyToken(request, env))) {
        return emptyResponse(401, env);
      }

      if (pathname === '/subscription' && request.method === 'PUT') {
        return await handlePutSubscription(request, env);
      }
      if (pathname === '/subscription' && request.method === 'DELETE') {
        return await handleDeleteSubscription(request, env);
      }
      if (pathname === '/test' && request.method === 'POST') {
        return await handleTestPush(request, env);
      }

      return emptyResponse(405, env);
    } catch {
      console.error('worker: request failed');
      return emptyResponse(500, env);
    }
  },

  async scheduled(_controller, env, ctx) {
    const task = sendAll(env).catch(() => {
      console.error('worker: scheduled failed');
    });
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(task);
    }
    await task;
  },
};
