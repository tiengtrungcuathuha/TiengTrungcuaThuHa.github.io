// Lưu app vào máy để mở được cả khi mất mạng. Đổi VERSION mỗi lần cập nhật bài.
const VERSION='v8';
const FILES=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','icon-180.png','img/b1w2.jpg','img/b1w5.jpg','img/b1w8.jpg','img/b1w9.jpg','img/b2w10.jpg','img/b2w11.jpg','img/b2w3.jpg','img/b2w4.jpg','img/b2w5.jpg','img/b2w6.jpg','img/b4w15.jpg','img/b5w8.jpg','img/b6w4.jpg','img/b6w7.jpg','img/b6w9.jpg','img/b6w10.jpg','img/b6w18.jpg','img/b6w20.jpg','img/b7w9.jpg','img/b8w5.jpg','img/b8w7.jpg','img/b8w10.jpg','img/b8w12.jpg','img/b8w13.jpg','img/b8w14.jpg','img/b9w6.jpg','img/b9w7.jpg','img/b9w8.jpg','img/b10w15.jpg','img/b11w2.jpg','img/b11w3.jpg','img/b11w7.jpg','img/b11w8.jpg','img/b11w12.jpg','img/b12w3.jpg','img/b12w4.jpg','img/b12w9.jpg','img/b12w10.jpg','img/b13w1.jpg','img/b13w2.jpg','img/b13w4.jpg','img/b13w14.jpg','img/b14w6.jpg','img/mie/bubinh.webp','img/mie/bo.webp','img/mie/gamco.webp','img/mie/docsach.webp','img/mie/giaykhen.webp','img/mie/nhay.webp','img/mie/lan.webp','img/mie/chay.webp','img/mie/nghe.webp','img/mie/ngu.webp','img/mie/cho.webp','img/mie/sinhnhat.webp'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
// Trang chính: ưu tiên bản mới trên mạng, mất mạng thì dùng bản đã lưu. Ảnh, phông chữ: dùng bản đã lưu cho nhanh.
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;
  if(r.mode==='navigate'){e.respondWith(fetch(r,{cache:'no-store'}).then(res=>{const cp=res.clone();caches.open(VERSION).then(c=>c.put('index.html',cp));return res}).catch(()=>caches.match('index.html')));return}
  e.respondWith(caches.match(r).then(hit=>hit||fetch(r).then(res=>{if(res.ok&&(r.url.startsWith(self.location.origin)||/fonts\.(googleapis|gstatic)\.com/.test(r.url))){const cp=res.clone();caches.open(VERSION).then(c=>c.put(r,cp))}return res})))});

// Thông báo đẩy từ máy chủ nhỏ (Cloudflare)
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(_){d={body:e.data&&e.data.text()}}
  e.waitUntil(self.registration.showNotification(d.title||'Bé dê Mie',{body:d.body||'Hà ơi, vô học 5 phút với Mie nha!',icon:'icon-192.png',badge:'icon-192.png',data:{url:'./'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(ws=>{for(const w of ws){if('focus' in w)return w.focus()}return clients.openWindow('./')}))});
