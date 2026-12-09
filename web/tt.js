// TikTok LIVE connector untuk WebView (Android).
// Mengikut aliran tiktok-live-connector v2.5 (Euler Stream sign server + WebSocket webcast),
// tetapi rangkaian (HTTP & WebSocket) dibuat oleh Android melalui "transport" supaya
// header/cookie boleh ditetapkan dan tiada masalah CORS.
import {
  WebcastPushFrame, ProtoMessageFetchResult, HeartBeatMessage, WebcastImEnterRoomMessage,
  WebcastGiftMessage, WebcastChatMessage, WebcastControlMessage,
} from 'tiktok-live-proto/v3';
import { ungzip } from 'pako';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36 Edg/128.0.2739.79';
const SIGN_HOST = 'https://api.eulerstream.com';
const HTTP_HEADERS = {
  'User-Agent': UA,
  Accept: 'text/html,application/json,application/protobuf',
  Referer: 'https://www.tiktok.com/',
  Origin: 'https://www.tiktok.com',
  'Accept-Language': 'en-US,en;q=0.9',
};
const WS_PARAMS = {
  version_code: '180800', aid: '1988', app_language: 'en', app_name: 'tiktok_web',
  browser_platform: 'MacIntel', browser_language: 'en-US', browser_name: 'Mozilla',
  browser_version: UA.replace('Mozilla/', ''), browser_online: 'true', cookie_enabled: 'true',
  tz_name: 'Asia/Kuala_Lumpur', device_platform: 'web', identity: 'audience', live_id: '12',
  webcast_language: 'en', ws_direct: '0', sup_ws_ds_opt: '1', update_version_code: '2.0.0',
  did_rule: '3', screen_height: '1080', screen_width: '1920', heartbeat_duration: '0',
  resp_content_type: 'protobuf', history_comment_count: '6', client_enter: '1',
  last_rtt: String(Math.random() * 100 + 100),
};
const enc = new TextEncoder();
const dec = new TextDecoder();
const pick = (...v) => v.find((x) => x !== undefined && x !== null && x !== '');

export function normalizeUser(u = {}) {
  return {
    id: pick(u.displayId, u.uniqueId, u.id, 'anon'),
    name: pick(u.nickname, u.displayId, u.uniqueId, 'Penonton'),
    avatar: pick(u.avatarThumb?.urlList?.[0], u.avatarMedium?.urlList?.[0], u.avatarLarge?.urlList?.[0], ''),
  };
}

function frame(over) {
  return WebcastPushFrame.encode({
    seqId: '0', logId: '0', service: '0', method: '0', headers: [],
    payloadEncoding: 'pb', payloadType: 'msg', payload: new Uint8Array(0), ...over,
  }).finish();
}
function genUniqId() { let s = ''; for (let i = 0; i < 19; i++) s += Math.floor(Math.random() * 10); return s.replace(/^0/, '1'); }

/**
 * transport = {
 *   http(url, headers) -> Promise<{status, headers:{lowercase:string}, body:Uint8Array}>
 *   ws(url, headers, {onOpen, onMessage(Uint8Array), onClose(code,reason), onError(msg)}) -> {send(Uint8Array), close()}
 * }
 * handlers = { onStatus({status,message}), onGift(evt), onChat(evt) }
 */
export function createClient(transport, handlers = {}) {
  const cookies = {};
  let ws = null, hb = null, seq = 1, roomId = '', alive = false, timeout = null;
  const status = (status, message) => handlers.onStatus?.({ status, message });

  const setCookies = (raw) => {
    if (!raw) return;
    for (const line of String(raw).split(/\n|,(?=\s*[^;,=\s]+=)/)) {
      const kv = line.split(';')[0].trim(); const i = kv.indexOf('=');
      if (i > 0) cookies[kv.slice(0, i)] = kv.slice(i + 1);
    }
  };
  const cookieStr = () => Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');

  async function fetchRoomId(uniqueId) {
    // 1) HTML halaman live (SIGI_STATE)
    try {
      const r = await transport.http(`https://www.tiktok.com/@${encodeURIComponent(uniqueId)}/live`, { ...HTTP_HEADERS, Cookie: 'tt-target-idc=useast1a' });
      setCookies(r.headers['set-cookie']);
      const m = dec.decode(r.body).match(/<script id="SIGI_STATE" type="application\/json">(.*?)<\/script>/s);
      const id = m && JSON.parse(m[1])?.LiveRoom?.liveRoomUserInfo?.user?.roomId;
      if (id) return String(id);
    } catch (e) { /* cuba cara lain */ }
    // 2) API live TikTok
    try {
      const r = await transport.http(`https://www.tiktok.com/api-live/user/room/?aid=1988&app_name=tiktok_web&device_platform=web_pc&uniqueId=${encodeURIComponent(uniqueId)}&sourceType=54`, HTTP_HEADERS);
      setCookies(r.headers['set-cookie']);
      const id = JSON.parse(dec.decode(r.body))?.data?.user?.roomId;
      if (id) return String(id);
    } catch (e) { /* cuba cara lain */ }
    // 3) Euler Stream
    const r = await transport.http(`${SIGN_HOST}/webcast/anchors/${encodeURIComponent(uniqueId)}/room_id`, { Accept: 'application/json' });
    const j = JSON.parse(dec.decode(r.body) || '{}');
    const id = pick(j.room_id, j.roomId, j.data?.room_id);
    if (!id || id === '0') throw new Error('Tak jumpa live untuk @' + uniqueId + '. Pastikan akaun sedang LIVE.');
    return String(id);
  }

  async function connect(username) {
    disconnect(true);
    const uniqueId = String(username || '').replace('https://www.tiktok.com/', '').replace('/live', '').replace('@', '').trim();
    if (!uniqueId) throw new Error('Username kosong');
    status('connecting');
    roomId = await fetchRoomId(uniqueId);

    const q = new URLSearchParams({ client: 'ttlive-node', cursor: '', user_agent: UA, client_enter: 'true', platform: 'web' });
    const r = await transport.http(`${SIGN_HOST}/webcast/rooms/${roomId}/connect?${q}`, {
      Accept: 'application/protobuf,application/json', 'User-Agent': 'tiktok-live-connector/2.5.0 android',
    });
    if (r.status === 429) throw new Error('Terlalu banyak sambungan (had percuma sign server). Cuba lagi sekejap lagi.');
    if (r.status !== 200) throw new Error(`Sign server ralat ${r.status}: ${dec.decode(r.body).slice(0, 200)}`);
    if (!r.headers['x-set-tt-cookie']) throw new Error('Sign server tidak beri cookie. Cuba lagi.');
    setCookies(r.headers['x-set-tt-cookie']);
    if (r.headers['x-room-id']) roomId = r.headers['x-room-id'];
    const fr = ProtoMessageFetchResult.decode(r.body);
    if (!fr.cursor || !fr.pushServer) throw new Error('Respons sign server tidak lengkap.');

    const params = { ...WS_PARAMS, compress: 'gzip', room_id: roomId, internal_ext: fr.internalExt, cursor: fr.cursor };
    for (const [k, v] of Object.entries(fr.routeParams || {})) if (v) params[k] = v;
    const url = `${fr.pushServer}?${new URLSearchParams(params)}&version_code=270000`;
    const anon = { ...cookies }; delete anon['tt-target-idc'];
    ['sessionid', 'sessionid_ss', 'sid_tt', 'sid_guard'].forEach((k) => delete anon[k]);
    const headers = { 'User-Agent': UA, Cookie: Object.entries(anon).map(([k, v]) => `${k}=${v}`).join('; ') };

    await new Promise((resolve, reject) => {
      timeout = setTimeout(() => { reject(new Error('Masa tamat semasa sambung WebSocket')); try { ws?.close(); } catch {} }, 20000);
      ws = transport.ws(url, headers, {
        onOpen() { clearTimeout(timeout); alive = true; enterRoom(); resolve(); },
        onMessage: (b) => onFrame(b).catch((e) => console.warn('decode', e)),
        onClose(code, reason) { clearTimeout(timeout); const was = alive; cleanup(); if (was) status('disconnected', reason); else reject(new Error('WebSocket ditutup: ' + (reason || code))); },
        onError(msg) { clearTimeout(timeout); const was = alive; cleanup(); if (was) status('error', msg); else reject(new Error(msg || 'WebSocket gagal')); },
      });
    });
    status('connected', '@' + uniqueId);
    fetchGifts().catch(() => {}); // senarai gift + gambar (tidak wajib)
    return roomId;
  }

  // Senarai gift bilik live (nama, gambar, nilai diamond). Jika gagal, gambar tetap dipelajari dari gift yang masuk.
  async function fetchGifts() {
    const q = new URLSearchParams({ aid: '1988', app_name: 'tiktok_web', device_platform: 'web_pc', room_id: roomId, browser_language: 'en-US', app_language: 'en', webcast_language: 'en' });
    const r = await transport.http(`https://webcast.tiktok.com/webcast/gift/list/?${q}`, { ...HTTP_HEADERS, Cookie: cookieStr() });
    if (r.status !== 200) return;
    const j = JSON.parse(dec.decode(r.body) || '{}');
    const raw = j?.data?.gifts || [];
    const seen = new Set(); const list = [];
    for (const g of raw) {
      const name = g.name; const icon = g.image?.url_list?.[0] || g.icon?.url_list?.[0];
      if (!name || !icon || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      list.push({ name, icon, diamonds: Number(g.diamond_count || 0) });
    }
    if (list.length) handlers.onGiftList?.(list);
  }

  function send(bytes) { if (ws && alive) ws.send(bytes); }
  function enterRoom() {
    seq = 1;
    const m = WebcastImEnterRoomMessage.encode({
      roomId, roomTag: '', liveRegion: '', liveId: '12', identity: 'audience', cursor: '',
      accountType: '0', enterUniqueId: genUniqId(), filterWelcomeMsg: '0', isAnchorContinueKeepMsg: false,
    }).finish();
    send(frame({ payloadType: 'im_enter_room', payload: m }));
    clearInterval(hb);
    hb = setInterval(() => {
      const h = HeartBeatMessage.encode({ roomId, sendPacketSeqId: String(seq++) }).finish();
      send(frame({ payloadType: 'hb', payload: h }));
    }, 10000);
  }

  async function onFrame(bytes) {
    const f = WebcastPushFrame.decode(bytes);
    if (f.payloadEncoding !== 'pb' || !f.payload || !f.payload.length) return;
    let p = f.payload;
    if (p.length > 2 && p[0] === 31 && p[1] === 139 && p[2] === 8) p = ungzip(p);
    const fr = ProtoMessageFetchResult.decode(p);
    if (fr.needAck && f.logId && fr.internalExt) send(frame({ logId: f.logId, payloadType: 'ack', payload: enc.encode(fr.internalExt) }));
    for (const m of fr.messages || []) {
      try {
        if (m.method === 'WebcastGiftMessage') {
          const d = WebcastGiftMessage.decode(m.payload);
          const g = d.gift || {};
          if (Number(g.type) === 1 && !d.repeatEnd) continue; // streak belum tamat
          handlers.onGift?.({
            user: normalizeUser(d.user), giftId: d.giftId, giftName: pick(g.name, `Gift ${d.giftId}`),
            diamonds: Number(pick(g.diamondCount, 1)), count: Math.max(1, Number(d.repeatCount || 1)),
            icon: pick(g.image?.urlList?.[0], g.icon?.urlList?.[0], ''),
          });
        } else if (m.method === 'WebcastChatMessage') {
          const d = WebcastChatMessage.decode(m.payload);
          handlers.onChat?.({ user: normalizeUser(d.user), comment: d.content || '' });
        } else if (m.method === 'WebcastControlMessage') {
          const d = WebcastControlMessage.decode(m.payload);
          if (d.action === 3 || d.action === 4) { status('ended'); disconnect(true); }
        }
      } catch (e) { console.warn('msg decode', m.method, e); }
    }
  }

  function cleanup() { alive = false; clearInterval(hb); hb = null; ws = null; }
  function disconnect(silent) {
    const w = ws; cleanup();
    try { w?.close(); } catch {}
    if (!silent) status('disconnected');
  }
  return { connect, disconnect, _onFrame: onFrame, _cookies: cookies };
}
