// Makes the key pair that signs weather notifications. Run once: node scripts/vapid-keys.mjs
// The private half goes into Supabase's secrets and nowhere else (docs/NOTIFICATIONS.md).
const { privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', privateKey);
const pub = Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]).toString('base64url');
console.log(`Public, for .env, Vercel and the GitHub variable:\nEXPO_PUBLIC_VAPID_KEY=${pub}\n`);
console.log(`Secret, for Supabase only:\nVAPID_PRIVATE_JWK=${JSON.stringify({ kty, crv, x, y, d })}\n`);
console.log(`Secret, for Supabase and the schedule:\nALERTS_CRON_SECRET=${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`);
