import fs from 'fs'; import zlib from 'zlib';
import { BaseProtoMessage, User, Gift, ProtoMessageFetchResult, WebcastPushFrame, WebcastGiftMessage, WebcastChatMessage, WebcastImEnterRoomMessage, HeartBeatMessage } from 'tiktok-live-proto/v3';
globalThis.window = globalThis; eval(fs.readFileSync('../app/src/main/assets/www/tt.bundle.js','utf8'));
const te = new TextEncoder();
const sent = []; let wsH; let wsUrl, wsHeaders;
const transport = {
  async http(url, headers) {
    if (url.includes('/@hadi/live')) return { status:200, headers:{'set-cookie':'ttwid=ABC123; Path=/; Domain=.tiktok.com'}, body: te.encode('<html><script id="SIGI_STATE" type="application/json">{"LiveRoom":{"liveRoomUserInfo":{"user":{"roomId":"7400000000000000001"}}}}</script>') };
    if (url.includes('/webcast/gift/list/')) return { status:200, headers:{}, body: te.encode(JSON.stringify({ data:{ gifts:[{ name:'Rose', diamond_count:1, image:{ url_list:['https://p16/rose.png'] } }] } })) };
    if (url.includes('/webcast/rooms/7400000000000000001/connect')) {
      const body = ProtoMessageFetchResult.encode({ messages:[], cursor:'c1', fetchInterval:'0', now:'0', internalExt:'ext1', fetchType:0, routeParams:{ imprp:'xyz' }, heartbeatDuration:'0', needAck:false, pushServer:'wss://webcast.tiktok.com/webcast/im/push/v2/', isFirst:true, historyCommentCursor:'', historyNoMore:false }).finish();
      return { status:200, headers:{'x-set-tt-cookie':'msToken=TOK1'}, body };
    }
    throw new Error('unexpected '+url);
  },
  ws(url, headers, h) { wsUrl=url; wsHeaders=headers; wsH=h; setTimeout(()=>h.onOpen(),10); return { send:(b)=>sent.push(WebcastPushFrame.decode(b)), close(){} }; },
};
const got = { gifts:[], chats:[], status:[] };
const c = TT.createClient(transport, { onGift:g=>got.gifts.push(g), onChat:x=>got.chats.push(x), onStatus:s=>got.status.push(s.status), onGiftList:l=>got.list=l });
await c.connect('@hadi');
console.log('WS URL ok:', wsUrl.startsWith('wss://webcast.tiktok.com/webcast/im/push/v2/?') && wsUrl.includes('room_id=7400000000000000001') && wsUrl.includes('cursor=c1') && wsUrl.includes('imprp=xyz') && wsUrl.endsWith('&version_code=270000'));
console.log('Cookie:', wsHeaders.Cookie);
console.log('enter frame:', sent[0].payloadType, WebcastImEnterRoomMessage.decode(sent[0].payload).roomId);
const user = user0();
const E = new Uint8Array(0);
const full = (Msg, o) => Object.assign(Msg.decode(E), o);
const fu = full(User, user0());
function user0(){ return { displayId:'aina_23', nickname:'Aina', avatarThumb:{ urlList:['https://p16/x.webp'], uri:'', height:'0', width:'0', avgColor:'', imageType:0, openWebUrl:'', isAnimated:false } }; }
const mk = (method, Msg, obj) => { const o = full(Msg, obj); if (o.user) o.user = full(User, o.user); if (o.gift) { o.gift = full(Gift, o.gift); if (o.gift.image) o.gift.image = Object.assign({ uri:'', height:'0', width:'0', avgColor:'', imageType:0, openWebUrl:'', isAnimated:false }, o.gift.image); } return full(BaseProtoMessage, { method, payload: Msg.encode(o).finish() }); };
const msgs = [
  mk('WebcastGiftMessage', WebcastGiftMessage, { giftId:'5655', repeatCount:3, repeatEnd:0, user, gift:{ name:'Rose', diamondCount:1, type:1 } }),
  mk('WebcastGiftMessage', WebcastGiftMessage, { giftId:'5655', repeatCount:5, repeatEnd:1, user, gift:{ name:'Rose', diamondCount:1, type:1 } }),
  mk('WebcastGiftMessage', WebcastGiftMessage, { giftId:'6', repeatCount:1, repeatEnd:0, user, gift:{ name:'Doughnut', diamondCount:30, type:2, image:{ urlList:['https://p16/doughnut.png'] } } }),
  mk('WebcastChatMessage', WebcastChatMessage, { content:'2', user }),
];
const fr = ProtoMessageFetchResult.encode(full(ProtoMessageFetchResult,{ messages:msgs, cursor:'c2', internalExt:'ext2', needAck:true, routeParams:{} })).finish();
const pf = WebcastPushFrame.encode({ seqId:'5', logId:'999', service:'0', method:'0', headers:[], payloadEncoding:'pb', payloadType:'msg', payload: zlib.gzipSync(fr) }).finish();
wsH.onMessage(pf);
await new Promise(r=>setTimeout(r,50));
console.log('gifts:', JSON.stringify(got.gifts));
console.log('chats:', JSON.stringify(got.chats));
const ack = sent.find(f=>f.payloadType==='ack'); console.log('ack:', ack && ack.logId, ack && new TextDecoder().decode(ack.payload));
console.log('status:', got.status); console.log('giftlist:', JSON.stringify(got.list));
c.disconnect();
