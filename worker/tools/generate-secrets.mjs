import { randomInt, webcrypto } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TOKEN_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const TOKEN_LENGTH = 16;

const secretsDir = new URL('../.secrets/', import.meta.url);
const privateKeyPath = fileURLToPath(new URL('vapid-private.json', secretsDir));
const tokenPath = fileURLToPath(new URL('register-token.txt', secretsDir));

if (existsSync(privateKeyPath) || existsSync(tokenPath)) {
  process.stderr.write('既存の秘密ファイルがあるため中止しました。上書きはしません。\n');
  process.exit(1);
}

const keyPair = await webcrypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify'],
);
const privateJwk = await webcrypto.subtle.exportKey('jwk', keyPair.privateKey);
const publicRaw = new Uint8Array(await webcrypto.subtle.exportKey('raw', keyPair.publicKey));
const publicKey = Buffer.from(publicRaw).toString('base64url');

let token = '';
for (let i = 0; i < TOKEN_LENGTH; i += 1) {
  token += TOKEN_ALPHABET[randomInt(TOKEN_ALPHABET.length)];
}

mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
writeFileSync(privateKeyPath, JSON.stringify(privateJwk), { flag: 'wx', mode: 0o600 });
writeFileSync(tokenPath, token, { flag: 'wx', mode: 0o600 });

process.stdout.write(`${publicKey}\n`);
