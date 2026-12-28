'use strict';

// Protocol18 deserializer — ported from SAT's Protocol18Deserializer.cs
// Photon packet header: BIG-endian
// Protocol18 payload values: LITTLE-endian

const TYPE = {
  Unknown: 0, Boolean: 2, Byte: 3, Short: 4, Float: 5, Double: 6,
  String: 7, Null: 8, CompressedInt: 9, CompressedLong: 10,
  Int1: 11, Int1Negative: 12, Int2: 13, Int2Negative: 14,
  Long1: 15, Long1Negative: 16, Long2: 17, Long2Negative: 18,
  Custom: 19, Dictionary: 20, Hashtable: 21, ObjectArray: 23,
  OperationRequest: 24, OperationResponse: 25, EventData: 26,
  BooleanFalse: 27, BooleanTrue: 28, ShortZero: 29, IntZero: 30,
  LongZero: 31, FloatZero: 32, DoubleZero: 33, ByteZero: 34,
  Array: 64, BooleanArray: 66, ByteArray: 67, ShortArray: 68,
  FloatArray: 69, DoubleArray: 70, StringArray: 71,
  CompressedIntArray: 73, CompressedLongArray: 74,
  CustomTypeArray: 83, DictionaryArray: 84, HashtableArray: 85,
  CustomTypeSlim: 128,
};

/* LIMITS. Anybody could send a packet that looks like the game's. So a message says how long it is, but is never
   believed: not one byte is set aside, and no list is walked, beyond what a real message can be. */
const MOST_BYTES = 4 * 1024 * 1024, MOST_WAITING = 64, MOST_HELD = 16 * 1024 * 1024, MOST_ITEMS = 100000;

// Reader for Protocol18 payload — little-endian integers, big-endian for Photon header
class Reader {
  constructor(buf, pos = 0) { this.buf = buf; this.pos = pos; }

  readByte() {
    if (this.pos >= this.buf.length) throw new Error('EOF');
    return this.buf[this.pos++];
  }
  // Big-endian (used for Photon packet header)
  readShortBE() {
    const a = this.readByte(), b = this.readByte();
    const v = (a << 8) | b;
    return v >= 0x8000 ? v - 0x10000 : v;
  }
  readIntBE() {
    const a = this.readByte(), b = this.readByte(), c = this.readByte(), d = this.readByte();
    return ((a << 24) | (b << 16) | (c << 8) | d) | 0;
  }
  // Little-endian (used for Protocol18 payload values)
  readShortLE() {
    const a = this.readByte(), b = this.readByte();
    const v = a | (b << 8);
    return v >= 0x8000 ? v - 0x10000 : v;
  }
  readUShortLE() {
    const a = this.readByte(), b = this.readByte();
    return a | (b << 8);
  }
  readFloatLE() {
    const b = this.buf.slice(this.pos, this.pos + 4);
    this.pos += 4;
    return b.readFloatLE(0);
  }
  readDoubleLE() {
    const b = this.buf.slice(this.pos, this.pos + 8);
    this.pos += 8;
    return b.readDoubleLE(0);
  }
  readBytes(n) {
    const s = this.buf.slice(this.pos, this.pos + n);
    this.pos += n;
    return s;
  }
  readCompressedUInt32() {
    let value = 0, shift = 0;
    while (shift < 35) {
      const b = this.readByte();
      value |= (b & 0x7F) << shift;
      shift += 7;
      if ((b & 0x80) === 0) return value >>> 0;
    }
    return value >>> 0;
  }
  readCount() {
    const n = this.readCompressedUInt32();
    if (n > MOST_ITEMS || (this.items = (this.items || 0) + n) > MOST_ITEMS) throw new Error('Too long');
    return n;
  }
  readCompressedInt32() {
    const v = this.readCompressedUInt32();
    return ((v >>> 1) ^ (-(v & 1))) | 0;
  }
  readCompressedUInt64() {
    let lo = 0, hi = 0, shift = 0;
    while (shift < 70) {
      const b = this.readByte();
      /* The fifth group (shift 28) sits on both sides of bit 32: 4 bits below, 3 above. Until 28 December 2026 those 3 were
         lost, so every number from 2^31 on came out too small: a thing worth 230,614 silver was read as 15,866 */
      if (shift < 32)      { lo |= (b & 0x7F) << shift; if (shift > 25) hi |= (b & 0x7F) >>> (32 - shift); }
      else if (shift < 64) hi |= (b & 0x7F) << (shift - 32);
      shift += 7;
      if ((b & 0x80) === 0) break;
    }
    return ((hi >>> 0) * 4294967296) + (lo >>> 0);
  }
  readCompressedInt64() {
    const v = this.readCompressedUInt64();
    return (v % 2 === 0) ? v / 2 : -(v + 1) / 2;
  }
  readString() {
    const len = this.readCompressedUInt32();
    if (len === 0) return '';
    return this.readBytes(len).toString('utf8');
  }
}

function deserialize(r, typeCode) {
  if (typeCode === undefined) typeCode = r.readByte();
  if (typeCode >= TYPE.CustomTypeSlim && typeCode <= 228) {
    const len = r.readCompressedUInt32();
    return { customType: typeCode - TYPE.CustomTypeSlim, data: r.readBytes(len) };
  }
  switch (typeCode) {
    case TYPE.Unknown:        return null;
    case TYPE.Null:           return null;
    case TYPE.Boolean:        return r.readByte() !== 0;
    case TYPE.BooleanFalse:   return false;
    case TYPE.BooleanTrue:    return true;
    case TYPE.Byte:           return r.readByte();
    case TYPE.ByteZero:       return 0;
    case TYPE.Short:          return r.readShortLE();
    case TYPE.ShortZero:      return 0;
    case TYPE.Float:          return r.readFloatLE();
    case TYPE.FloatZero:      return 0;
    case TYPE.Double:         return r.readDoubleLE();
    case TYPE.DoubleZero:     return 0;
    case TYPE.String:         return r.readString();
    case TYPE.CompressedInt:  return r.readCompressedInt32();
    case TYPE.IntZero:        return 0;
    case TYPE.Int1:           return r.readByte();
    case TYPE.Int1Negative:   return -r.readByte();
    case TYPE.Int2:           return r.readUShortLE();
    case TYPE.Int2Negative:   return -r.readUShortLE();
    case TYPE.CompressedLong: return r.readCompressedInt64();
    case TYPE.LongZero:       return 0;
    case TYPE.Long1:          return r.readByte();
    case TYPE.Long1Negative:  return -r.readByte();
    case TYPE.Long2:          return r.readUShortLE();
    case TYPE.Long2Negative:  return -r.readUShortLE();
    case TYPE.Custom: {
      const tc  = r.readByte();
      const len = r.readCompressedUInt32();
      return { customType: tc, data: r.readBytes(len) };
    }
    case TYPE.ByteArray: {
      const len = r.readCompressedUInt32();
      return r.readBytes(len);
    }
    case TYPE.CompressedIntArray: {
      const len = r.readCount();
      const arr = [];
      for (let i = 0; i < len; i++) arr.push(r.readCompressedInt32());
      return arr;
    }
    case TYPE.CompressedLongArray: {
      const len = r.readCount();
      const arr = [];
      for (let i = 0; i < len; i++) arr.push(r.readCompressedInt64());
      return arr;
    }
    case TYPE.ShortArray: {
      const len = r.readCount();
      const arr = [];
      for (let i = 0; i < len; i++) arr.push(r.readShortLE());
      return arr;
    }
    case TYPE.FloatArray: {
      const len = r.readCount();
      const arr = [];
      for (let i = 0; i < len; i++) arr.push(r.readFloatLE());
      return arr;
    }
    case TYPE.DoubleArray: {
      const len = r.readCount();
      const arr = [];
      for (let i = 0; i < len; i++) arr.push(r.readDoubleLE());
      return arr;
    }
    case TYPE.BooleanArray: {
      const len = r.readCount();
      const arr = new Array(len);
      let idx = 0;
      const fullBytes = Math.floor(len / 8);
      for (let i = 0; i < fullBytes; i++) {
        const b = r.readByte();
        for (let bit = 0; bit < 8; bit++) arr[idx++] = !!(b & (1 << bit));
      }
      if (idx < len) {
        const b = r.readByte();
        let bit = 0;
        while (idx < len) arr[idx++] = !!(b & (1 << bit++));
      }
      return arr;
    }
    case TYPE.StringArray: {
      const len = r.readCount();
      const arr = [];
      for (let i = 0; i < len; i++) arr.push(r.readString());
      return arr;
    }
    case TYPE.Array: {
      // Array of arrays — deserialize each element
      const len = r.readCount();
      const arr = [];
      for (let i = 0; i < len; i++) arr.push(deserialize(r));
      return arr;
    }
    case TYPE.CustomTypeArray: {
      const len = r.readCount();
      const tc  = r.readByte();  // ONE typecode for whole array (per SAT source)
      const arr = [];
      for (let i = 0; i < len; i++) {
        const dlen = r.readCompressedUInt32();
        arr.push({ customType: tc, data: r.readBytes(dlen) });
      }
      return arr;
    }
    case TYPE.HashtableArray: {
      const len = r.readCount();
      const arr = [];
      for (let i = 0; i < len; i++) arr.push(deserialize(r, TYPE.Hashtable));
      return arr;
    }
    case TYPE.DictionaryArray: {
      const kType = r.readByte();
      const vType = r.readByte();
      const len = r.readCount();
      const arr = [];
      for (let i = 0; i < len; i++) {
        const obj = {};
        const size = r.readCount();
        for (let j = 0; j < size; j++) {
          const k = kType === 0 ? deserialize(r) : deserialize(r, kType);
          const v = vType === 0 ? deserialize(r) : deserialize(r, vType);
          if (k !== null) obj[k] = v;
        }
        arr.push(obj);
      }
      return arr;
    }
    case TYPE.ObjectArray: {
      const len = r.readCount();
      const arr = [];
      for (let i = 0; i < len; i++) arr.push(deserialize(r));
      return arr;
    }
    case TYPE.Hashtable: {
      const size = r.readCount();
      const obj  = {};
      for (let i = 0; i < size; i++) {
        const k = deserialize(r);
        const v = deserialize(r);
        if (k !== null) obj[k] = v;
      }
      return obj;
    }
    case TYPE.Dictionary: {
      const kType = r.readByte();
      const vType = r.readByte();
      const size  = r.readCount();
      const obj   = {};
      for (let i = 0; i < size; i++) {
        const k = kType === 0 ? deserialize(r) : deserialize(r, kType);
        const v = vType === 0 ? deserialize(r) : deserialize(r, vType);
        if (k !== null) obj[k] = v;
      }
      return obj;
    }
    case TYPE.EventData:         return deserializeEvent(r);
    case TYPE.OperationRequest:  return deserializeRequest(r);
    case TYPE.OperationResponse: return deserializeResponse(r);
    default:
      throw new Error(`Unknown Protocol18 type: ${typeCode}`);
  }
}

function deserializeParams(r) {
  const count  = r.readByte();
  const params = {};
  for (let i = 0; i < count; i++) {
    const key  = r.readByte();
    const type = r.readByte();
    params[key] = deserialize(r, type);
  }
  return params;
}

function deserializeEvent(r) {
  const code   = r.readByte();
  const params = deserializeParams(r);
  return { code, parameters: params };
}

function deserializeRequest(r) {
  const code   = r.readByte();
  const params = deserializeParams(r);
  return { code, parameters: params };
}

function deserializeResponse(r) {
  const code   = r.readByte();
  const ret    = r.readShortBE !== undefined ? r.readShortLE() : r.readShortLE();
  const debug  = deserialize(r, r.readByte());
  const params = deserializeParams(r);
  return { code, returnCode: ret, debug, parameters: params };
}

// ── Photon packet parser ──────────────────────────────────────────
// Header fields are BIG-endian (per NumberDeserializer.cs)
const CMD = { Disconnect: 4, SendReliable: 6, SendUnreliable: 7, SendFragment: 8 };
const MSG = { OperationRequest: 2, OperationResponse: 3, Event: 4 };

class PhotonParser {
  constructor() {
    this._pending = new Map(); this._held = 0;
    this.onEvent    = null;
    this.onRequest  = null;
    this.onResponse = null;
  }

  handlePacket(payload) {
    if (payload.length < 12) return;
    const r = new Reader(payload);
    try {
      r.readShortBE();         // peerId
      const flags        = r.readByte();
      const commandCount = r.readByte();
      r.readIntBE();           // timestamp
      r.readIntBE();           // challenge

      if (flags === 1) return; // encrypted

      for (let i = 0; i < commandCount; i++) {
        if (r.pos >= payload.length) break;
        this._handleCommand(r);
      }
    } catch { /* ignore */ }
  }

  _handleCommand(r) {
    const cmdType = r.readByte();
    r.readByte(); // channelId
    r.readByte(); // flags
    r.readByte(); // reserved
    let cmdLen = r.readIntBE() - 12; // subtract 12-byte header
    r.readIntBE(); // seqNum

    if (cmdLen < 0) return;

    if (cmdType === CMD.Disconnect) return;

    if (cmdType === CMD.SendUnreliable) {
      r.readIntBE(); // unreliable seqNum
      cmdLen -= 4;
    }

    if (cmdType === CMD.SendReliable || cmdType === CMD.SendUnreliable) {
      this._handleSendReliable(r, cmdLen);
      return;
    }

    if (cmdType === CMD.SendFragment) {
      this._handleFragment(r, cmdLen);
      return;
    }

    r.pos += cmdLen;
  }

  _handleSendReliable(r, cmdLen) {
    if (cmdLen < 2) { r.pos += cmdLen; return; }
    r.readByte();              // magic byte (ignored)
    const msgType = r.readByte();
    const payloadStart = r.pos;
    const payloadLen   = cmdLen - 2;
    const payload = r.buf.slice(payloadStart, payloadStart + payloadLen);
    r.pos += payloadLen;
    this._handleMessage(msgType, payload);
  }

  _handleMessage(msgType, payload) {
    try {
      const pr = new Reader(payload);
      if (msgType === MSG.Event) {
        const evt = deserializeEvent(pr);
        if (this.onEvent) this.onEvent(evt.code, evt.parameters);
      } else if (msgType === MSG.OperationRequest) {
        const req = deserializeRequest(pr);
        if (this.onRequest) this.onRequest(req.code, req.parameters);
      } else if (msgType === MSG.OperationResponse) {
        const res = deserializeResponse(pr);
        if (this.onResponse) this.onResponse(res.code, res.returnCode, res.parameters);
      }
    } catch (e) {
      if (msgType === MSG.OperationResponse) {
        console.log(`[RespError] len=${payload.length} err=${e.message}`);
      }
    }
  }

  _drop(seq) { const s = this._pending.get(seq); if (s) { this._held -= s.total; this._pending.delete(seq); } }

  _handleFragment(r, cmdLen) {
    const startSeq   = r.readIntBE(); cmdLen -= 4;
    r.readIntBE(); cmdLen -= 4;       // fragCount
    r.readIntBE(); cmdLen -= 4;       // fragNum
    const totalLen   = r.readIntBE(); cmdLen -= 4;
    const fragOffset = r.readIntBE(); cmdLen -= 4;
    const fragLen    = cmdLen;

    if (totalLen <= 0 || fragLen <= 0 || fragOffset < 0) { r.pos += fragLen; return; }

    if (totalLen > MOST_BYTES) { r.pos += fragLen; return; }
    if (!this._pending.has(startSeq)) {
      this._pending.set(startSeq, { total: totalLen, written: 0, buf: Buffer.alloc(totalLen) }); this._held += totalLen;
      while (this._pending.size > MOST_WAITING || this._held > MOST_HELD) this._drop(this._pending.keys().next().value);   // the oldest never came whole
    }
    const seg = this._pending.get(startSeq);
    if (fragOffset + fragLen <= seg.total) {
      r.buf.copy(seg.buf, fragOffset, r.pos, r.pos + fragLen);
      seg.written += fragLen;
    }
    r.pos += fragLen;

    if (seg.written >= seg.total) {
      this._drop(startSeq);
      // assembled fragment: skip magic+msgType, pass rest as payload
      if (seg.buf.length >= 2) {
        const msgType = seg.buf[1];
        this._handleMessage(msgType, seg.buf.slice(2));
      }
    }
  }
}

module.exports = { PhotonParser, Reader };
