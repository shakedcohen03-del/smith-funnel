// Live link between the big screen and the phones: Supabase Realtime broadcast over one WebSocket (Phoenix protocol).
// Nothing is stored there. It reconnects by itself and rejoins every topic.
class RT {
  constructor(cfg, onStatus) {
    this.cfg = cfg; this.onStatus = onStatus || (() => {}); this.topics = new Map(); this.ref = 0; this.tries = 0; this.beat = 0; this.open();
    addEventListener('online', () => this.poke()); document.addEventListener('visibilitychange', () => { if (!document.hidden) this.poke(); });
    setInterval(() => this.tick(), 5000);
  }
  open() {
    clearTimeout(this.timer); const old = this.ws; if (old) { old.onclose = old.onmessage = old.onopen = null; try { old.close(); } catch {} }
    const ws = this.ws = new WebSocket(`${this.cfg.url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(this.cfg.key)}&vsn=1.0.0`);
    this.beat = 0;
    ws.onopen = () => { this.tries = 0; for (const t of this.topics.keys()) this.joinNow(t); };
    ws.onclose = () => { for (const t of this.topics.values()) t.ok = false; this.onStatus(false); this.timer = setTimeout(() => this.open(), Math.min(4000, 400 * 2 ** this.tries++)); };
    ws.onmessage = (e) => this.message(JSON.parse(e.data));
  }
  raw(topic, event, payload, joinRef) {
    if (this.ws.readyState !== 1) return false;
    this.ws.send(JSON.stringify({ topic, event, payload, ref: String(++this.ref), ...(joinRef ? { join_ref: String(this.ref) } : {}) })); return true;
  }
  joinNow(t) {
    const it = this.topics.get(t); it.ok = false;
    if (this.raw('realtime:' + t, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: '', enabled: false }, postgres_changes: [], private: false } }, true)) it.ref = String(this.ref);
  }
  join(t, on) { return new Promise((ok) => { this.topics.set(t, { on, ok: false, ready: ok }); this.joinNow(t); }); }
  leave(t) { if (this.topics.delete(t)) this.raw('realtime:' + t, 'phx_leave', {}); }
  send(t, payload) { return !!this.topics.get(t)?.ok && this.raw('realtime:' + t, 'broadcast', { type: 'broadcast', event: 'm', payload }); }
  message(m) {
    if (m.topic === 'phoenix') { this.beat = 0; return; }
    const it = this.topics.get(m.topic.slice(9)); if (!it) return;
    if (m.event === 'broadcast') it.on(m.payload.payload);
    else if (m.event === 'phx_reply' && m.ref === it.ref) {
      if (m.payload.status === 'ok') { it.ok = true; it.ready(); if ([...this.topics.values()].every((x) => x.ok)) this.onStatus(true); }
      else setTimeout(() => this.topics.has(m.topic.slice(9)) && this.joinNow(m.topic.slice(9)), 1500);
    } else if (m.event === 'phx_error' || m.event === 'phx_close') { it.ok = false; setTimeout(() => this.topics.get(m.topic.slice(9)) === it && !it.ok && this.joinNow(m.topic.slice(9)), 1000); }
  }
  // a heartbeat that got no answer means the socket is dead, even if the browser still shows it as open
  tick() { if (this.ws.readyState !== 1) return; if (this.beat >= 2) return this.open(); this.beat++; this.raw('phoenix', 'heartbeat', {}); }
  poke() { if (this.ws.readyState > 1) this.open(); else this.tick(); }
}
