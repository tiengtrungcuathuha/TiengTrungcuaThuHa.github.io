// Máy chủ nhỏ gửi thông báo cho app "Học thôi Hà ơi" (Cloudflare Workers, miễn phí).
// Cần: một KV namespace gắn tên SUBS, và 2 lịch hẹn giờ (Cron Triggers): "0 1 * * *" (8 giờ sáng VN) và "0 13 * * *" (8 giờ tối VN).
// Khoá ký VAPID tự tạo lần đầu và cất trong KV, không ai phải dán khoá bí mật.

const APP = 'https://tiengtrungcuathuha.github.io';
const CORS = { 'Access-Control-Allow-Origin': APP, 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };

const EVENING = [
  'Hà ơi, Mie đói bụng rồi nè. Vô học 5 phút cho Mie ăn nha!',
  'Tối rồi mà Mie chưa thấy Hà đâu hết. Học một lượt nhỏ thôi nha?',
  'Mie ngồi chờ Hà nãy giờ á. 5 phút thôi là Mie no căng bụng!',
  'Chuỗi ngày của Hà đang chờ nè. Ghé học xíu cho khỏi tốn vé nghỉ nha!',
  'Hôm nay chưa học chữ nào hết á Hà. Mie với Hà học 5 phút nha!',
];

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    try {
      if (url.pathname === '/vapid') {
        const k = await vapidKeys(env);
        return json({ publicKey: k.publicKey });
      }
      if (url.pathname === '/sync' && req.method === 'POST') {
        const b = await req.json();
        if (!b || !b.sub || !b.sub.endpoint || !b.sub.keys) return json({ ok: false }, 400);
        const id = await hash(b.sub.endpoint);
        await env.SUBS.put('sub:' + id, JSON.stringify({
          sub: b.sub, lastStudy: b.lastStudy || null, events: Array.isArray(b.events) ? b.events.slice(0, 20) : [], at: Date.now(),
        }));
        return json({ ok: true });
      }
      if (url.pathname === '/test' && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        const n = await sendAll(env, () => ({ title: 'Bé dê Mie', body: b.text || 'Mie chào Hà nè! Thông báo chạy ngon lành rồi đó.' }));
        return json({ sent: n });
      }
      // --- Điều ước Giáng Sinh: Hà gửi, thầy nhận ---
      // Thầy (Tuấn Minh) đăng ký thiết bị nhận điều ước, lưu riêng với prefix 'teacher:'.
      if (url.pathname === '/teacher-join' && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        if (!b || !b.sub || !b.sub.endpoint || !b.sub.keys) return json({ ok: false }, 400);
        const id = await hash(b.sub.endpoint);
        await env.SUBS.put('teacher:' + id, JSON.stringify({ sub: b.sub, at: Date.now() }));
        return json({ ok: true, id });
      }
      // App của Hà gọi khi Hà bỏ điều ước vào vớ. Lưu lại và đẩy thông báo cho thầy.
      if (url.pathname === '/wish' && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        const text = b && typeof b.text === 'string' ? b.text.trim().slice(0, 800) : '';
        if (!text) return json({ ok: false }, 400);
        const name = (b && b.name ? String(b.name) : 'Hà').slice(0, 40);
        const at = Date.now();
        await env.SUBS.put('wish:' + at + ':' + Math.random().toString(36).slice(2, 8),
          JSON.stringify({ text, name, at }), { expirationTtl: 60 * 60 * 24 * 180 });
        const n = await sendTeachers(env, { title: '🎄 Điều ước của ' + name + ' đã tới!', body: text.slice(0, 140) });
        return json({ ok: true, pushed: n });
      }
      // Trang riêng của thầy đọc danh sách điều ước. Phải là thiết bị đã đăng ký (có id hợp lệ).
      if (url.pathname === '/wishes' && req.method === 'GET') {
        const id = url.searchParams.get('id') || '';
        if (!id || !(await env.SUBS.get('teacher:' + id))) return json({ ok: false }, 403);
        const out = [];
        let cursor;
        do {
          const list = await env.SUBS.list({ prefix: 'wish:', cursor });
          for (const item of list.keys) { const d = JSON.parse((await env.SUBS.get(item.name)) || 'null'); if (d) out.push(d); }
          cursor = list.list_complete ? null : list.cursor;
        } while (cursor);
        out.sort((a, b) => b.at - a.at);
        return json({ ok: true, wishes: out });
      }
      return new Response('Học thôi Hà ơi: máy chủ thông báo đang chạy.', { headers: CORS });
    } catch (e) {
      return json({ ok: false, error: String(e) }, 500);
    }
  },

  async scheduled(event, env) {
    const vn = new Date(Date.now() + 7 * 3600e3);
    const today = vn.toISOString().slice(0, 10);
    const morning = vn.getUTCHours() < 12;
    await sendAll(env, (d) => {
      if (morning) {
        for (const e of d.events || []) {
          if (e.start === today) return { title: e.name + ' bắt đầu rồi!', body: 'Hôm nay làm nhiệm vụ gom sao, đủ 250 sao là có giấy khen đó Hà!' };
          const soon = daysBetween(today, e.start);
          if (soon === (e.demo || 3)) return { title: 'Sắp có sự kiện: ' + e.name, body: 'Còn ' + soon + ' ngày nữa thôi. Hà vào chơi thử một vòng cho quen tay nha!' };
          if (e.end === today) return { title: 'Ngày cuối của ' + e.name, body: 'Gom thêm ít sao nữa là có quà rồi, cố lên Hà ơi!' };
        }
        return null;
      }
      if (d.lastStudy === today) return null;
      return { title: 'Bé dê Mie', body: EVENING[Math.floor(Math.random() * EVENING.length)] };
    });
  },
};

async function sendAll(env, pick) {
  const k = await vapidKeys(env);
  let sent = 0, cursor;
  do {
    const list = await env.SUBS.list({ prefix: 'sub:', cursor });
    for (const item of list.keys) {
      const d = JSON.parse((await env.SUBS.get(item.name)) || 'null');
      if (!d) continue;
      const msg = pick(d);
      if (!msg) continue;
      const res = await push(d.sub, JSON.stringify(msg), k);
      if (res.status === 404 || res.status === 410) await env.SUBS.delete(item.name);
      else if (res.ok) sent++;
    }
    cursor = list.list_complete ? null : list.cursor;
  } while (cursor);
  return sent;
}

async function sendTeachers(env, msg) {
  const k = await vapidKeys(env);
  let sent = 0, cursor;
  do {
    const list = await env.SUBS.list({ prefix: 'teacher:', cursor });
    for (const item of list.keys) {
      const d = JSON.parse((await env.SUBS.get(item.name)) || 'null');
      if (!d) continue;
      const res = await push(d.sub, JSON.stringify(msg), k);
      if (res.status === 404 || res.status === 410) await env.SUBS.delete(item.name);
      else if (res.ok) sent++;
    }
    cursor = list.list_complete ? null : list.cursor;
  } while (cursor);
  return sent;
}

/* ---------- VAPID + mã hoá Web Push (RFC 8291, aes128gcm) ---------- */
async function vapidKeys(env) {
  const saved = await env.SUBS.get('vapid');
  if (saved) return JSON.parse(saved);
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const k = { jwk, publicKey: b64u(raw) };
  await env.SUBS.put('vapid', JSON.stringify(k));
  return k;
}

async function push(sub, payload, k) {
  const endpoint = new URL(sub.endpoint);
  const body = await encrypt(payload, sub.keys.p256dh, sub.keys.auth);
  const jwt = await vapidJWT(endpoint.origin, k.jwk);
  return fetch(sub.endpoint, {
    method: 'POST',
    headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'normal', Authorization: 'vapid t=' + jwt + ', k=' + k.publicKey },
    body,
  });
}

async function vapidJWT(aud, jwk) {
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const data = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: APP });
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(data)));
  return data + '.' + b64u(sig);
}

async function encrypt(text, p256dhB64, authB64) {
  const uaPub = unb64u(p256dhB64), auth = unb64u(authB64);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const te = new TextEncoder();
  const ikm = await hkdf(auth, ecdh, cat(te.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(te.encode(text), new Uint8Array([2]))));
  const head = new Uint8Array(21); head.set(salt, 0); new DataView(head.buffer).setUint32(16, 4096); head[20] = 65;
  return cat(head, asPub, ct);
}

async function hkdf(salt, ikm, info, len) {
  const sk = await crypto.subtle.importKey('raw', salt, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const prk = new Uint8Array(await crypto.subtle.sign('HMAC', sk, ikm));
  const pk = await crypto.subtle.importKey('raw', prk, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const okm = new Uint8Array(await crypto.subtle.sign('HMAC', pk, cat(info, new Uint8Array([1]))));
  return okm.slice(0, len);
}

const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const hash = async (s) => b64u(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).slice(0, 32);
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
