/* =========================================
   TVRadioID — Worker tv.stb.biz.id
   Aset statis dilayani binding ASSETS; satu-satunya rute dinamis
   adalah relay QR Remote: /api/remote/ws?room=<kode>&role=tv|phone

   Protokol QR Remote (JSON kecil, diteruskan apa adanya ke peran lawan):
     { type: 'hello',   role: 'tv'|'phone' }          sapaan sesudah tersambung
     { type: 'state',   page, station, playing, ... } TV -> HP: keadaan player
     { type: 'command', action, ... }                 HP -> TV: perintah remote
     { type: 'presence', role, connected }            dibuat relay saat peran
                                                       lawan datang/pergi
     { type: 'error',   code }                        dibuat relay, lalu soket
                                                       ditutup (4403/4404)
   Room dibuat oleh sisi TV (role=tv) dengan token acak dari QR; HP wajib
   membawa token yang sama. Room tanpa aktivitas 2 jam dibersihkan.
   Relay tidak menyimpan isi pesan dan tidak memberi akses panel admin.
   ========================================= */

const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_MESSAGE_BYTES = 8192;
const RELAY_TYPES = new Set(['hello', 'state', 'command', 'ping', 'pong']);

export class RemoteRoom {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get('role');
    const token = url.searchParams.get('token') || '';

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('QR Remote relay: gunakan WebSocket.', { status: 426 });
    }
    if (role !== 'tv' && role !== 'phone') {
      return new Response('Peran tidak dikenal.', { status: 400 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const storedToken = await this.state.storage.get('token');
    const lastActivity = (await this.state.storage.get('lastActivity')) || 0;
    const expired = storedToken && Date.now() - lastActivity > ROOM_TTL_MS
      && this.state.getWebSockets().length === 0;

    const reject = (code, errorCode, message) => {
      server.accept();
      try {
        server.send(JSON.stringify({ type: 'error', code: errorCode, message }));
        server.close(code, message);
      } catch { /* soket sudah tertutup */ }
      return new Response(null, { status: 101, webSocket: client });
    };

    if (token.length < 16) {
      return reject(4403, 'token', 'Token remote tidak valid. Pindai ulang QR di TV.');
    }
    if (!storedToken || expired) {
      if (role !== 'tv') {
        return reject(4404, 'room', 'Room remote tidak ditemukan atau sudah kedaluwarsa. Buka QR Remote di TV lalu pindai ulang.');
      }
      // Sisi TV membuat (atau memperbarui) room dengan token dari QR-nya.
      await this.state.storage.put('token', token);
    } else if (token !== storedToken) {
      return reject(4403, 'token', 'Token remote tidak cocok. Pindai ulang QR di TV.');
    }

    await this.touch();
    this.state.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role });

    // Beri tahu peran lawan bahwa peran ini datang, dan beri tahu pendatang
    // apakah lawan sudah ada (TV lalu mengirim state terbarunya).
    const others = this.socketsOf(role === 'tv' ? 'phone' : 'tv');
    for (const ws of others) this.send(ws, { type: 'presence', role, connected: true });
    this.send(server, {
      type: 'presence',
      role: role === 'tv' ? 'phone' : 'tv',
      connected: others.length > 0,
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  socketsOf(role) {
    return this.state.getWebSockets(role);
  }

  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch { /* soket lawan sudah pergi */ }
  }

  async touch() {
    const now = Date.now();
    const last = (await this.state.storage.get('lastActivity')) || 0;
    if (now - last > 60 * 1000) {
      await this.state.storage.put('lastActivity', now);
      await this.state.storage.setAlarm(now + ROOM_TTL_MS);
    }
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_MESSAGE_BYTES) return;
    let data;
    try { data = JSON.parse(message); } catch { return; }
    if (!data || !RELAY_TYPES.has(data.type)) return;
    const role = ws.deserializeAttachment()?.role;
    if (role !== 'tv' && role !== 'phone') return;
    // State hanya dari TV, command hanya dari HP.
    if (data.type === 'state' && role !== 'tv') return;
    if (data.type === 'command' && role !== 'phone') return;
    await this.touch();
    const target = role === 'tv' ? 'phone' : 'tv';
    for (const other of this.socketsOf(target)) {
      this.send(other, { ...data, from: role });
    }
  }

  async webSocketClose(ws) {
    const role = ws.deserializeAttachment()?.role;
    if (role !== 'tv' && role !== 'phone') return;
    const stillHere = this.socketsOf(role).filter((s) => s !== ws);
    if (stillHere.length) return;
    const target = role === 'tv' ? 'phone' : 'tv';
    for (const other of this.socketsOf(target)) {
      this.send(other, { type: 'presence', role, connected: false });
    }
    await this.touch();
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  async alarm() {
    if (this.state.getWebSockets().length === 0) {
      await this.state.storage.deleteAll();
    } else {
      await this.state.storage.setAlarm(Date.now() + ROOM_TTL_MS);
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/remote/ws') {
      const room = url.searchParams.get('room') || '';
      if (!/^[A-Za-z0-9-]{4,32}$/.test(room)) {
        return new Response('Kode room tidak valid.', { status: 400 });
      }
      const id = env.REMOTE_ROOMS.idFromName(room);
      return env.REMOTE_ROOMS.get(id).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};
