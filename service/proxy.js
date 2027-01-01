/* jshint node: true, undef: true, unused: true, strict: true, esversion: 5 */
/* global Buffer, Uint8Array, Uint16Array, Uint32Array */
'use strict';

var http = require('http');
var https = require('https');
var url = require('url');
var fs = require('fs');
var path = require('path');
var zlib = require('zlib');
var os = require('os');
var dns = require('dns');
var net = require('net');
var crypto = require('crypto');
var stream = require('stream');
var StringDecoder = require('string_decoder').StringDecoder;
var STREAM_PIPE_HWM_BYTES = 524288;

// Tizen 4.0/5.0 runs Node.js v4.4.x where Buffer inherits Uint8Array.from (throwing
// "TypeError: utf8 is not a function" on Buffer.from(str, 'utf8')) and lacks Buffer.alloc/allocUnsafe.
var HAS_NATIVE_BUFFER_FROM = (function() {
    try {
        if (typeof Buffer.from !== 'function') {
            return false;
        }
        if (typeof Uint8Array !== 'undefined' && Buffer.from === Uint8Array.from) {
            return false;
        }
        var probe = Buffer.from('ok', 'utf8');
        return Boolean(Buffer.isBuffer(probe) && probe.length === 2 && probe.toString('utf8') === 'ok');
    } catch (eBufFrom) {
        return false;
    }
})();
var HAS_NATIVE_BUFFER_ALLOC = (function() {
    try {
        if (typeof Buffer.alloc !== 'function') {
            return false;
        }
        var probe = Buffer.alloc(2);
        return Boolean(Buffer.isBuffer(probe) && probe.length === 2 && probe[0] === 0 && probe[1] === 0);
    } catch (eBufAlloc) {
        return false;
    }
})();
var HAS_NATIVE_BUFFER_ALLOC_UNSAFE = (function() {
    try {
        if (typeof Buffer.allocUnsafe !== 'function') {
            return false;
        }
        var probe = Buffer.allocUnsafe(2);
        return Boolean(Buffer.isBuffer(probe) && probe.length === 2);
    } catch (eBufAllocU) {
        return false;
    }
})();

function allocBufferZero(len) {
    var n = Math.max(0, Number(len) || 0);
    if (HAS_NATIVE_BUFFER_ALLOC) {
        return Buffer.alloc(n);
    }
    var b = new Buffer(n);
    if (n > 0 && typeof b.fill === 'function') {
        b.fill(0);
    }
    return b;
}

function allocBufferUnsafeSafe(len) {
    var n = Math.max(0, Number(len) || 0);
    if (HAS_NATIVE_BUFFER_ALLOC_UNSAFE) {
        return Buffer.allocUnsafe(n);
    }
    return new Buffer(n);
}

function allocBufferEncoding(str, enc) {
    var text = String(str || '');
    var encoding = enc || 'utf8';
    if (HAS_NATIVE_BUFFER_FROM) {
        return Buffer.from(text, encoding);
    }
    return new Buffer(text, encoding);
}

function allocBufferUtf8(str) {
    return allocBufferEncoding(str, 'utf8');
}

function allocBufferFromBytes(src) {
    if (src === null || src === undefined) {
        return allocBufferZero(0);
    }
    if (typeof src === 'string') {
        return allocBufferUtf8(src);
    }
    if (HAS_NATIVE_BUFFER_FROM) {
        return Buffer.from(src);
    }
    return new Buffer(src);
}

function ensureDirSyncSafe(dirPath) {
    if (!dirPath) {
        return false;
    }
    try {
        if (fs.existsSync(dirPath)) {
            return fs.statSync(dirPath).isDirectory();
        }
    } catch (eEx) {}
    var parent = path.dirname(dirPath);
    if (parent && parent !== dirPath) {
        ensureDirSyncSafe(parent);
    }
    try {
        fs.mkdirSync(dirPath);
        return true;
    } catch (eMk) {
        try {
            return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
        } catch (eStat) {
            return false;
        }
    }
}

function isDirWritableSafe(dirPath) {
    if (!ensureDirSyncSafe(dirPath)) {
        return false;
    }
    var probeFile = path.join(dirPath, '.vortix_probe_' + process.pid);
    try {
        fs.writeFileSync(probeFile, 'ok', 'utf8');
        fs.unlinkSync(probeFile);
        return true;
    } catch (eProbe) {
        return false;
    }
}

function resolvePersistentDataDir() {
    var candidates = [];
    if (process && process.env && process.env.VORTIX_DATA_DIR) {
        candidates.push(String(process.env.VORTIX_DATA_DIR));
    }
    if (typeof __dirname === 'string' && __dirname) {
        candidates.push(path.resolve(__dirname, '..', '..', 'shared', 'data'));
        candidates.push(path.resolve(__dirname, '..', 'data'));
    }
    if (process && process.env && process.env.HOME) {
        candidates.push(path.join(String(process.env.HOME), '.vortixtv'));
    }
    var tmpBase = (os && typeof os.tmpdir === 'function') ? os.tmpdir() : '/tmp';
    candidates.push(path.join(tmpBase, 'vortixtv_data'));
    for (var i = 0; i < candidates.length; i++) {
        if (candidates[i] && isDirWritableSafe(candidates[i])) {
            return candidates[i];
        }
    }
    return tmpBase;
}

var DATA_DIR = resolvePersistentDataDir();
var CATALOG_CACHE_DIR = path.join(DATA_DIR, 'catalog');
var DVR_DIR = path.join(DATA_DIR, 'recordings');
ensureDirSyncSafe(CATALOG_CACHE_DIR);
ensureDirSyncSafe(DVR_DIR);

var server = null;
var PROXY_PORT = 3001;
var FALLBACK_PORT = 3000;
var activeListenPort = PROXY_PORT;
var BACKUP_FILE_PATH = path.join(DATA_DIR, 'vortixtv_backup.json');
var FAVORITES_M3U_PATH = path.join(DATA_DIR, 'vortixtv_favorites.m3u');
var SUBTITLE_FILE_PATH = path.join(DATA_DIR, 'vortixtv_ext_subtitle.json');
var SCHEDULED_DVR_PATH = path.join(DATA_DIR, 'scheduled_dvr.json');
var endpointCache = {};
var cookieJar = {};
var lastPortalReferer = '';
var lastActiveMac = '';
var memoryBackupJson = '';
var memoryFavoritesM3u = '';
var memoryFavoritesCount = 0;
var memoryFavoritesUpdatedAt = 0;
var activeVideoUpReq = null;
var activeVideoStreamKey = '';
var activeLiveStreamAbortFns = [];
var pendingRemoteSetup = null;
var pendingRemoteRestoreJson = null;
var pendingRemoteM3uContent = '';
var pendingRemoteSubtitle = null;
var memoryExternalSubtitle = null;
var pendingRemoteIntegrations = null;
var pendingRemoteSyncCode = null;
var pendingRemoteControlCommands = [];
var REMOTE_CONTROL_MAX_QUEUE = 20;
var REMOTE_CONTROL_CMD_TTL_MS = 30000;
var REMOTE_CONTROL_ALLOWED_KEYS = [
    'up', 'down', 'left', 'right', 'ok', 'back',
    'home', 'epg', 'playpause', 'mute',
    'ch_up', 'ch_down', 'vol_up', 'vol_down',
    'ambient', 'search_open'
];
var tvRemoteStateSnapshot = {
    ts: 0,
    nowPlaying: null,
    ambientActive: false,
    isPaused: false,
    isMuted: false,
    channels: []
};
var lanSyncCodeStore = {};
var latestTvSyncCodePayload = '';
var LAN_SYNC_CODE_TTL_MS = 24 * 60 * 60 * 1000;

function pruneExpiredRemoteControlCommands(nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var kept = [];
    for (var i = 0; i < pendingRemoteControlCommands.length; i++) {
        var c = pendingRemoteControlCommands[i];
        if (c && (now - (Number(c.ts) || 0)) <= REMOTE_CONTROL_CMD_TTL_MS) {
            kept.push(c);
        }
    }
    pendingRemoteControlCommands = kept;
    return pendingRemoteControlCommands;
}

function validateLanRemoteCommand(body) {
    if (!body || typeof body !== 'object') {
        return { ok: false, error: 'Missing remote command payload' };
    }
    var action = String(body.action || '').trim().toLowerCase();
    var nowTs = Date.now();
    var cmdId = 'rc_' + nowTs + '_' + Math.floor(Math.random() * 100000);
    if (action === 'key') {
        var k = String(body.key || '').trim().toLowerCase();
        if (REMOTE_CONTROL_ALLOWED_KEYS.indexOf(k) === -1) {
            return { ok: false, error: 'Unsupported remote key' };
        }
        return { ok: true, command: { id: cmdId, action: 'key', key: k, ts: nowTs } };
    }
    if (action === 'search') {
        var q = String(body.query || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
        if (!q) {
            return { ok: false, error: 'Search query is empty' };
        }
        return { ok: true, command: { id: cmdId, action: 'search', query: q, ts: nowTs } };
    }
    if (action === 'tune') {
        var cid = String(body.channelId || '').trim().slice(0, 120);
        var cname = String(body.channelName || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
        if (!cid && !cname) {
            return { ok: false, error: 'Channel ID or name is required' };
        }
        var modeVal = String(body.mode || 'live').trim().toLowerCase();
        if (modeVal !== 'live' && modeVal !== 'vod' && modeVal !== 'series') {
            modeVal = 'live';
        }
        return { ok: true, command: { id: cmdId, action: 'tune', channelId: cid, channelName: cname, mode: modeVal, ts: nowTs } };
    }
    if (action === 'ambient') {
        var ambMode = String(body.mode || 'toggle').trim().toLowerCase();
        if (ambMode !== 'toggle' && ambMode !== 'on' && ambMode !== 'off' && ambMode !== 'radio') {
            ambMode = 'toggle';
        }
        return { ok: true, command: { id: cmdId, action: 'ambient', mode: ambMode, ts: nowTs } };
    }
    return { ok: false, error: 'Unsupported remote action' };
}

function sanitizeTvRemoteStateSnapshot(body) {
    var src = (body && typeof body === 'object') ? body : {};
    var np = null;
    if (src.nowPlaying && typeof src.nowPlaying === 'object') {
        np = {
            id: String(src.nowPlaying.id || '').slice(0, 120),
            title: String(src.nowPlaying.title || '').slice(0, 120),
            subtitle: String(src.nowPlaying.subtitle || '').slice(0, 160),
            mode: String(src.nowPlaying.mode || 'live').slice(0, 16),
            isRadio: Boolean(src.nowPlaying.isRadio)
        };
    }
    var rawChs = Array.isArray(src.channels) ? src.channels : [];
    var outChs = [];
    for (var i = 0; i < rawChs.length && outChs.length < 40; i++) {
        var ch = rawChs[i];
        if (!ch || typeof ch !== 'object') continue;
        var cname = String(ch.name || '').trim().slice(0, 96);
        var cid = String(ch.id || '').trim().slice(0, 120);
        if (!cname && !cid) continue;
        outChs.push({
            id: cid,
            name: cname,
            num: String(ch.num || '').slice(0, 16),
            isFav: Boolean(ch.isFav),
            isRecent: Boolean(ch.isRecent)
        });
    }
    return {
        ts: Date.now(),
        nowPlaying: np,
        ambientActive: Boolean(src.ambientActive),
        isPaused: Boolean(src.isPaused),
        isMuted: Boolean(src.isMuted),
        channels: outChs
    };
}
var MAG_UA = 'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3';
var VLC_UA = 'VLC/3.0.20 LibVLC/3.0.20';
var OTT_NAV_UA = 'OTT Navigator/1.6.7.4 (Linux;Android 11) ExoPlayerLib/2.15.1';
var EXOPLAYER_UA = 'ExoPlayerLib/2.18.1';
var PROXY_AUTH_QUERY_KEYS = ['__hdnea__', 'hdnea', 'hdntl', 'hdnts', 'token', 'auth', 'policy', 'signature', 'key-pair-id', 'hmac', 'st', 'exp', 'sig', 'session', 'dvr'];

function extractAuthQueryFromUrlProxy(rawUrl) {
    var s = String(rawUrl || '').trim();
    var qIdx = s.indexOf('?');
    if (qIdx === -1) {
        return '';
    }
    var hashIdx = s.indexOf('#', qIdx);
    var qStr = hashIdx !== -1 ? s.slice(qIdx + 1, hashIdx) : s.slice(qIdx + 1);
    if (!qStr) {
        return '';
    }
    var parts = qStr.split('&');
    var seen = {};
    var kept = [];
    for (var i = 0; i < parts.length; i++) {
        var pair = parts[i];
        if (!pair) {
            continue;
        }
        var eq = pair.indexOf('=');
        var key = (eq !== -1 ? pair.slice(0, eq) : pair).trim();
        var lowKey = key.toLowerCase();
        if (!lowKey || PROXY_AUTH_QUERY_KEYS.indexOf(lowKey) === -1) {
            continue;
        }
        if (!seen[lowKey]) {
            seen[lowKey] = true;
            kept.push(pair);
        }
    }
    return kept.join('&');
}

function appendMissingAuthQueryProxy(targetUrl, authQuery) {
    if (!targetUrl || !authQuery || !/^https?:\/\//i.test(targetUrl)) {
        return targetUrl;
    }
    var hashIdx = targetUrl.indexOf('#');
    var hash = hashIdx !== -1 ? targetUrl.slice(hashIdx) : '';
    var base = hashIdx !== -1 ? targetUrl.slice(0, hashIdx) : targetUrl;
    var pairs = String(authQuery).split('&');
    for (var i = 0; i < pairs.length; i++) {
        var pair = pairs[i];
        if (!pair) {
            continue;
        }
        var eq = pair.indexOf('=');
        var key = (eq !== -1 ? pair.slice(0, eq) : pair).trim();
        if (!key) {
            continue;
        }
        var escKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        var presentRe = new RegExp('[?&](?:cookie=)?' + escKey + '(?:=|%3d|&|$)', 'i');
        if (!presentRe.test(base)) {
            var sep = base.indexOf('?') === -1 ? '?' : (/[?&]$/.test(base) ? '' : '&');
            base += sep + pair;
        }
    }
    return base + hash;
}

function hasPlayableM3uTextProxy(rawText) {
    var full = String(rawText || '');
    var sample = (full.length > 16384 ? full.slice(0, 16384) : full).trim();
    if (!sample) {
        return false;
    }
    if (/^\s*<(?:!doctype\s+html|html|head|body|script|title)\b/i.test(sample)) {
        return false;
    }
    if (/#ext(?:m3u|inf|grp|vlcopt|http|-x-)|#kodiprop:/i.test(sample)) {
        return true;
    }
    return /^(?:https?|rtmp|rtsp|mms):\/\/\S+/im.test(sample);
}
var streamTelemetryMap = {};
var streamTelemetryKeys = [];
var trackMetaCache = {};
var TRACK_META_CACHE_TTL_MS = 15 * 60 * 1000;
var TRACK_META_MAX_BYTES = 524288;

function cleanProbedMetaStr(s) {
    if (s === undefined || s === null) {
        return '';
    }
    return String(s).replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/^\s+|\s+$/g, '');
}

function parseHlsMasterTrackMeta(text) {
    var result = { format: 'hls', audio: [], subtitles: [] };
    if (!text) {
        return result;
    }
    var lines = String(text).split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.indexOf('#EXT-X-MEDIA:') !== 0) {
            continue;
        }
        var attrStr = line.slice('#EXT-X-MEDIA:'.length);
        var attrs = {};
        var re = /([A-Z0-9-]+)=("([^"]*)"|([^,]*))/g;
        var m;
        while ((m = re.exec(attrStr)) !== null) {
            var k = String(m[1] || '').toUpperCase();
            var v = m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : '');
            attrs[k] = cleanProbedMetaStr(v);
        }
        var mediaType = String(attrs.TYPE || '').toUpperCase();
        var lang = attrs.LANGUAGE || '';
        var name = attrs.NAME || '';
        var forced = String(attrs.FORCED || '').toUpperCase() === 'YES';
        if (mediaType === 'SUBTITLES' || mediaType === 'CLOSED-CAPTIONS') {
            result.subtitles.push({
                lang: lang,
                name: name,
                codec: mediaType === 'CLOSED-CAPTIONS' ? 'CC' : 'VTT',
                forced: forced
            });
        } else if (mediaType === 'AUDIO') {
            result.audio.push({
                lang: lang,
                name: name,
                codec: ''
            });
        }
    }
    return result;
}

function readEbmlVint(buf, offset, isElementId) {
    if (!buf || offset < 0 || offset >= buf.length) {
        return null;
    }
    var first = buf[offset];
    if (first === 0) {
        return null;
    }
    var mask = 0x80;
    var len = 1;
    var maxLen = isElementId ? 4 : 8;
    while (len <= maxLen && (first & mask) === 0) {
        mask >>= 1;
        len++;
    }
    if (len > maxLen || offset + len > buf.length) {
        return null;
    }
    var val = isElementId ? first : (first & (mask - 1));
    var allOnes = !isElementId && (val === (mask - 1));
    for (var i = 1; i < len; i++) {
        var b = buf[offset + i];
        if (!isElementId && b !== 0xFF) {
            allOnes = false;
        }
        val = val * 256 + b;
    }
    return {
        value: allOnes ? -1 : val,
        length: len
    };
}

function readEbmlUint(buf, start, end) {
    var val = 0;
    for (var i = start; i < end && i < buf.length; i++) {
        val = val * 256 + buf[i];
    }
    return val;
}

function parseMkvTracksPayload(buf, start, end, outAudio, outSubs) {
    var pos = start;
    var limit = Math.min(end, buf.length);
    while (pos < limit) {
        var idInfo = readEbmlVint(buf, pos, true);
        if (!idInfo) { break; }
        pos += idInfo.length;
        var szInfo = readEbmlVint(buf, pos, false);
        if (!szInfo) { break; }
        pos += szInfo.length;
        var elemEnd = szInfo.value < 0 ? limit : Math.min(limit, pos + szInfo.value);
        if (idInfo.value === 0xAE) {
            var trackType = 0;
            var lang = '';
            var langIetf = '';
            var name = '';
            var codecId = '';
            var forced = false;
            var tp = pos;
            while (tp < elemEnd) {
                var tid = readEbmlVint(buf, tp, true);
                if (!tid) { break; }
                tp += tid.length;
                var tsz = readEbmlVint(buf, tp, false);
                if (!tsz) { break; }
                tp += tsz.length;
                var tend = tsz.value < 0 ? elemEnd : Math.min(elemEnd, tp + tsz.value);
                if (tid.value === 0x83) {
                    trackType = readEbmlUint(buf, tp, tend);
                } else if (tid.value === 0x22B59C) {
                    lang = cleanProbedMetaStr(buf.toString('ascii', tp, tend));
                } else if (tid.value === 0x22B59D) {
                    langIetf = cleanProbedMetaStr(buf.toString('ascii', tp, tend));
                } else if (tid.value === 0x536E) {
                    name = cleanProbedMetaStr(buf.toString('utf8', tp, tend));
                } else if (tid.value === 0x86) {
                    codecId = cleanProbedMetaStr(buf.toString('ascii', tp, tend));
                } else if (tid.value === 0x55AA) {
                    forced = readEbmlUint(buf, tp, tend) === 1;
                }
                if (tend <= tp && tsz.value !== 0) { break; }
                tp = tend;
            }
            var chosenLang = langIetf || lang;
            if (trackType === 17) {
                outSubs.push({ lang: chosenLang, name: name, codec: codecId, forced: forced });
            } else if (trackType === 2) {
                outAudio.push({ lang: chosenLang, name: name, codec: codecId });
            }
        }
        if (elemEnd <= pos && szInfo.value !== 0) { break; }
        pos = elemEnd;
    }
}

function parseMkvTrackMeta(buf) {
    var result = { format: 'mkv', audio: [], subtitles: [], tracksOffset: null };
    if (!buf || buf.length < 8) {
        return result;
    }
    // Direct Tracks element buffer (e.g. from second ranged SeekHead fetch)
    if (buf[0] === 0x16 && buf[1] === 0x54 && buf[2] === 0xAE && buf[3] === 0x6B) {
        var directSz = readEbmlVint(buf, 4, false);
        if (directSz) {
            var dStart = 4 + directSz.length;
            var dEnd = directSz.value < 0 ? buf.length : Math.min(buf.length, dStart + directSz.value);
            parseMkvTracksPayload(buf, dStart, dEnd, result.audio, result.subtitles);
        }
        return result;
    }
    // Standard EBML header magic 0x1A45DFA3
    if (!(buf[0] === 0x1A && buf[1] === 0x45 && buf[2] === 0xDF && buf[3] === 0xA3)) {
        return result;
    }
    var pos = 0;
    var segDataStart = -1;
    var segEnd = buf.length;
    while (pos < buf.length) {
        var topId = readEbmlVint(buf, pos, true);
        if (!topId) { break; }
        pos += topId.length;
        var topSz = readEbmlVint(buf, pos, false);
        if (!topSz) { break; }
        pos += topSz.length;
        if (topId.value === 0x18538067) {
            segDataStart = pos;
            segEnd = topSz.value < 0 ? buf.length : Math.min(buf.length, pos + topSz.value);
            break;
        }
        if (topSz.value < 0) { break; }
        pos += topSz.value;
    }
    if (segDataStart < 0) {
        return result;
    }
    var sp = segDataStart;
    while (sp < segEnd) {
        var cid = readEbmlVint(buf, sp, true);
        if (!cid) { break; }
        sp += cid.length;
        var csz = readEbmlVint(buf, sp, false);
        if (!csz) { break; }
        sp += csz.length;
        var cend = csz.value < 0 ? segEnd : Math.min(segEnd, sp + csz.value);
        if (cid.value === 0x1654AE6B) {
            parseMkvTracksPayload(buf, sp, cend, result.audio, result.subtitles);
            if (result.subtitles.length > 0 || result.audio.length > 0) {
                break;
            }
        } else if (cid.value === 0x114D9B74 && result.tracksOffset === null) {
            // SeekHead: check if Tracks (0x1654AE6B) lives later in the file
            var shp = sp;
            while (shp < cend) {
                var shId = readEbmlVint(buf, shp, true);
                if (!shId) { break; }
                shp += shId.length;
                var shSz = readEbmlVint(buf, shp, false);
                if (!shSz) { break; }
                shp += shSz.length;
                var shEnd = shSz.value < 0 ? cend : Math.min(cend, shp + shSz.value);
                if (shId.value === 0x4DBB) {
                    var seekTargetId = 0;
                    var seekRelPos = -1;
                    var kp = shp;
                    while (kp < shEnd) {
                        var kid = readEbmlVint(buf, kp, true);
                        if (!kid) { break; }
                        kp += kid.length;
                        var ksz = readEbmlVint(buf, kp, false);
                        if (!ksz) { break; }
                        kp += ksz.length;
                        var kend = ksz.value < 0 ? shEnd : Math.min(shEnd, kp + ksz.value);
                        if (kid.value === 0x53AB) {
                            seekTargetId = readEbmlUint(buf, kp, kend);
                        } else if (kid.value === 0x53AC) {
                            seekRelPos = readEbmlUint(buf, kp, kend);
                        }
                        if (kend <= kp && ksz.value !== 0) { break; }
                        kp = kend;
                    }
                    if (seekTargetId === 0x1654AE6B && seekRelPos >= 0) {
                        result.tracksOffset = segDataStart + seekRelPos;
                    }
                }
                if (shEnd <= shp && shSz.value !== 0) { break; }
                shp = shEnd;
            }
        } else if (cid.value === 0x1F43B675) {
            // Reached first Cluster; stop scanning initial header
            break;
        }
        if (cend <= sp && csz.value !== 0) { break; }
        sp = cend;
    }
    return result;
}

function readMp4BoxHeader(buf, offset, limit) {
    if (!buf || offset + 8 > limit) {
        return null;
    }
    var size = buf.readUInt32BE(offset);
    var type = buf.toString('ascii', offset + 4, offset + 8);
    var headerLen = 8;
    if (size === 1) {
        if (offset + 16 > limit) {
            return null;
        }
        var hi = buf.readUInt32BE(offset + 8);
        var lo = buf.readUInt32BE(offset + 12);
        size = hi * 4294967296 + lo;
        headerLen = 16;
    } else if (size === 0) {
        size = limit - offset;
    }
    if (size < headerLen) {
        return null;
    }
    return {
        type: type,
        start: offset,
        dataStart: offset + headerLen,
        end: Math.min(limit, offset + size),
        rawEnd: offset + size
    };
}

function normalizeMp4SampleEntryCodec(fourcc) {
    var code = String(fourcc || '').trim().toLowerCase();
    if (!code) { return ''; }
    if (code === 'mp4a') { return 'AAC'; }
    if (code === 'ac-3' || code === 'ac3') { return 'AC3'; }
    if (code === 'ec-3' || code === 'ec3') { return 'EAC3'; }
    if (code === 'opus') { return 'OPUS'; }
    if (code === 'flac') { return 'FLAC'; }
    if (code === 'alac') { return 'ALAC'; }
    if (code === '.mp3' || code === 'mp3') { return 'MP3'; }
    if (code.indexOf('dts') === 0) { return 'DTS'; }
    if (code === 'tx3g' || code === 'text') { return 'TX3G'; }
    if (code === 'wvtt') { return 'VTT'; }
    if (code === 'stpp') { return 'TTML'; }
    if (code === 'c608' || code === 'c708' || code === 'clcp') { return 'CC'; }
    return String(fourcc || '').trim().toUpperCase();
}

function parseMp4TrackMeta(buf) {
    var result = { format: 'mp4', audio: [], subtitles: [], moovOffset: null };
    if (!buf || buf.length < 16) {
        return result;
    }
    var pos = 0;
    while (pos + 8 <= buf.length) {
        var box = readMp4BoxHeader(buf, pos, buf.length);
        if (!box) { break; }
        if (box.type === 'mdat' && box.rawEnd > buf.length) {
            result.moovOffset = box.rawEnd;
        }
        if (box.type === 'moov') {
            var mp = box.dataStart;
            while (mp + 8 <= box.end) {
                var child = readMp4BoxHeader(buf, mp, box.end);
                if (!child) { break; }
                if (child.type === 'trak') {
                    var tp = child.dataStart;
                    while (tp + 8 <= child.end) {
                        var tbox = readMp4BoxHeader(buf, tp, child.end);
                        if (!tbox) { break; }
                        if (tbox.type === 'mdia') {
                            var mdLang = '';
                            var mdHandler = '';
                            var mdName = '';
                            var mdCodec = '';
                            var mdChannels = 0;
                            var mdp = tbox.dataStart;
                            while (mdp + 8 <= tbox.end) {
                                var mbox = readMp4BoxHeader(buf, mdp, tbox.end);
                                if (!mbox) { break; }
                                if (mbox.type === 'mdhd' && mbox.dataStart + 22 <= mbox.end) {
                                    var ver = buf[mbox.dataStart];
                                    var langOff = ver === 1 ? (mbox.dataStart + 32) : (mbox.dataStart + 20);
                                    if (langOff + 2 <= mbox.end) {
                                        var packed = buf.readUInt16BE(langOff);
                                        var c1 = ((packed >> 10) & 0x1F) + 0x60;
                                        var c2 = ((packed >> 5) & 0x1F) + 0x60;
                                        var c3 = (packed & 0x1F) + 0x60;
                                        if (c1 >= 0x61 && c1 <= 0x7A && c2 >= 0x61 && c2 <= 0x7A && c3 >= 0x61 && c3 <= 0x7A) {
                                            mdLang = String.fromCharCode(c1, c2, c3);
                                        }
                                    }
                                } else if (mbox.type === 'hdlr' && mbox.dataStart + 12 <= mbox.end) {
                                    mdHandler = buf.toString('ascii', mbox.dataStart + 8, mbox.dataStart + 12);
                                    if (mbox.dataStart + 24 < mbox.end) {
                                        var nameStart = mbox.dataStart + 24;
                                        var nameEnd = mbox.end;
                                        // Handle QuickTime Pascal string prefix if first byte matches remaining length
                                        if (buf[nameStart] > 0 && (nameStart + 1 + buf[nameStart]) <= nameEnd && buf[nameStart] < 0x20) {
                                            nameEnd = nameStart + 1 + buf[nameStart];
                                            nameStart = nameStart + 1;
                                        }
                                        var rawHName = cleanProbedMetaStr(buf.toString('utf8', nameStart, nameEnd));
                                        if (rawHName && !/^(subtitlehandler|soundhandler|videohandler|core media|iso media|gpac|lavf)/i.test(rawHName)) {
                                            mdName = rawHName;
                                        }
                                    }
                                } else if (mbox.type === 'minf') {
                                    var minfPos = mbox.dataStart;
                                    while (minfPos + 8 <= mbox.end) {
                                        var minfChild = readMp4BoxHeader(buf, minfPos, mbox.end);
                                        if (!minfChild) { break; }
                                        if (minfChild.type === 'stbl') {
                                            var stblPos = minfChild.dataStart;
                                            while (stblPos + 8 <= minfChild.end) {
                                                var stblChild = readMp4BoxHeader(buf, stblPos, minfChild.end);
                                                if (!stblChild) { break; }
                                                if (stblChild.type === 'stsd' && stblChild.dataStart + 16 <= stblChild.end) {
                                                    var sampleEntry = readMp4BoxHeader(buf, stblChild.dataStart + 8, stblChild.end);
                                                    if (sampleEntry && sampleEntry.type) {
                                                        mdCodec = normalizeMp4SampleEntryCodec(sampleEntry.type);
                                                        if (sampleEntry.dataStart + 18 <= sampleEntry.end) {
                                                            var chCnt = buf.readUInt16BE(sampleEntry.dataStart + 16);
                                                            if (chCnt > 0 && chCnt <= 16) {
                                                                mdChannels = chCnt;
                                                            }
                                                        }
                                                    }
                                                }
                                                if (stblChild.end <= stblPos) { break; }
                                                stblPos = stblChild.end;
                                            }
                                        }
                                        if (minfChild.end <= minfPos) { break; }
                                        minfPos = minfChild.end;
                                    }
                                }
                                if (mbox.end <= mdp) { break; }
                                mdp = mbox.end;
                            }
                            if (mdHandler === 'sbtl' || mdHandler === 'subt' || mdHandler === 'text' || mdHandler === 'clcp') {
                                result.subtitles.push({
                                    lang: mdLang,
                                    name: mdName,
                                    codec: mdCodec || (mdHandler === 'clcp' ? 'CC' : 'TX3G'),
                                    forced: /forced/i.test(mdName || '')
                                });
                            } else if (mdHandler === 'soun') {
                                var audTrack = { lang: mdLang, name: mdName, codec: mdCodec || '' };
                                if (mdChannels > 0) {
                                    audTrack.channels = mdChannels;
                                }
                                result.audio.push(audTrack);
                            }
                        }
                        if (tbox.end <= tp) { break; }
                        tp = tbox.end;
                    }
                }
                if (child.end <= mp) { break; }
                mp = child.end;
            }
            break;
        }
        if (box.end <= pos) { break; }
        pos = box.end;
    }
    return result;
}

function isLikelyMp4MoovChild(buf, childOffset) {
    if (!buf || childOffset + 8 > buf.length) {
        return false;
    }
    var cType = buf.toString('ascii', childOffset + 4, childOffset + 8);
    return cType === 'mvhd' || cType === 'trak' || cType === 'udta' || cType === 'meta' || cType === 'mvex' || cType === 'free' || cType === 'iods';
}

function findMp4MoovSlice(buf) {
    if (!buf || buf.length < 16) {
        return null;
    }
    for (var i = 4; i + 12 <= buf.length; i++) {
        if (buf[i] === 0x6D && buf[i + 1] === 0x6F && buf[i + 2] === 0x6F && buf[i + 3] === 0x76) {
            var boxSize = buf.readUInt32BE(i - 4);
            var startPos = i - 4;
            if (boxSize === 1 && i + 12 <= buf.length) {
                var hiSize = buf.readUInt32BE(i + 4);
                var loSize = buf.readUInt32BE(i + 8);
                var bigSize = (hiSize * 4294967296) + loSize;
                if (bigSize >= 16 && (bigSize <= (buf.length - startPos + 65536) || (bigSize <= 67108864 && isLikelyMp4MoovChild(buf, startPos + 16)))) {
                    return buf.slice(startPos);
                }
            } else if (boxSize >= 16 && (boxSize <= (buf.length - startPos + 65536) || (boxSize <= 67108864 && isLikelyMp4MoovChild(buf, startPos + 8)))) {
                return buf.slice(startPos);
            }
        }
    }
    return null;
}
function extractTrackMetaFromBuffer(buf, contentType, urlStr) {
    if (!buf || buf.length === 0) {
        return { format: 'unknown', audio: [], subtitles: [], tracksOffset: null };
    }
    var headStr = buf.toString('utf8', 0, Math.min(buf.length, 64)).trim();
    if (headStr.indexOf('#EXTM3U') === 0 || /\.m3u8(?:$|[?#])/i.test(String(urlStr || '')) || /mpegurl/i.test(String(contentType || ''))) {
        return parseHlsMasterTrackMeta(buf.toString('utf8'));
    }
    if ((buf.length >= 4 && buf[0] === 0x1A && buf[1] === 0x45 && buf[2] === 0xDF && buf[3] === 0xA3) ||
        (buf.length >= 4 && buf[0] === 0x16 && buf[1] === 0x54 && buf[2] === 0xAE && buf[3] === 0x6B)) {
        return parseMkvTrackMeta(buf);
    }
    if (buf.length >= 12) {
        var box4 = buf.toString('ascii', 4, 8);
        if (box4 === 'ftyp' || box4 === 'moov' || box4 === 'free' || box4 === 'wide' || box4 === 'mdat') {
            return parseMp4TrackMeta(buf);
        }
    }
    return { format: 'unknown', audio: [], subtitles: [], tracksOffset: null };
}
var latestStreamTelemetryKey = '';
var activeRecordingSession = null;
var scheduledDvrJobs = [];
var scheduledDvrTimer = null;

function sanitizeHeaderValue(rawVal) {
    if (rawVal === null || rawVal === undefined) {
        return '';
    }
    return String(rawVal).replace(/[\r\n\0]+/g, ' ').trim().slice(0, 512);
}

function validateBackupPayload(rawOrObj) {
    var obj = null;
    if (typeof rawOrObj === 'string') {
        var trimmed = rawOrObj.trim();
        if (!trimmed) {
            return { ok: false, error: 'Backup JSON is empty.' };
        }
        try {
            obj = JSON.parse(trimmed);
        } catch (eParseBk) {
            return { ok: false, error: 'Invalid JSON syntax in backup payload.' };
        }
    } else if (rawOrObj && typeof rawOrObj === 'object') {
        obj = rawOrObj;
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        return { ok: false, error: 'Backup payload must be a JSON object.' };
    }
    var hasStorage = Boolean(obj.storage && typeof obj.storage === 'object' && !Array.isArray(obj.storage));
    var hasProfiles = Array.isArray(obj.profiles) && obj.profiles.length > 0;
    if (!hasStorage && !hasProfiles) {
        return { ok: false, error: 'Backup JSON missing valid profiles or storage configuration.' };
    }
    var storageKeysCount = hasStorage ? Object.keys(obj.storage).length : 0;
    var profileCount = Array.isArray(obj.profiles) ? obj.profiles.length : 0;
    if (!profileCount && hasStorage && obj.storage.cfg_profiles) {
        try {
            var parsedProfs = JSON.parse(String(obj.storage.cfg_profiles));
            if (Array.isArray(parsedProfs)) {
                profileCount = parsedProfs.length;
            }
        } catch (ePc) {}
    }
    var jsonStr = '';
    try {
        jsonStr = JSON.stringify(obj, null, 2);
    } catch (eStrBk) {
        return { ok: false, error: 'Failed to serialize backup payload.' };
    }
    if (Buffer.byteLength(jsonStr, 'utf8') > 5242880) {
        return { ok: false, error: 'Backup JSON exceeds 5 MB limit.' };
    }
    return {
        ok: true,
        payload: obj,
        jsonStr: jsonStr,
        summary: {
            profileCount: profileCount,
            storageKeys: storageKeysCount
        }
    };
}

function normalizeScheduledRecording(rawEntry) {
    if (!rawEntry || typeof rawEntry !== 'object') {
        return null;
    }
    var cleanUrl = String(rawEntry.url || '').trim();
    if (!/^https?:\/\/.+/i.test(cleanUrl)) {
        return null;
    }
    var startTs = Math.floor(Number(rawEntry.startTs || rawEntry.start_timestamp || 0));
    var stopTs = Math.floor(Number(rawEntry.stopTs || rawEntry.stop_timestamp || 0));
    if (!startTs || !stopTs || stopTs <= startTs) {
        return null;
    }
    var maxEndTs = startTs + 14400;
    if (stopTs > maxEndTs) {
        stopTs = maxEndTs;
    }
    var chId = String(rawEntry.chId || rawEntry.channelId || '').trim();
    var id = String(rawEntry.id || ('sched_' + (chId || 'ch') + '_' + startTs)).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    return {
        id: id,
        chId: chId,
        chName: String(rawEntry.chName || 'Channel').trim().slice(0, 80) || 'Channel',
        progName: String(rawEntry.progName || rawEntry.name || 'Scheduled Program').trim().slice(0, 120) || 'Scheduled Program',
        url: cleanUrl,
        startTs: startTs,
        stopTs: stopTs,
        timeLabel: String(rawEntry.timeLabel || '').trim().slice(0, 40),
        ua: sanitizeHeaderValue(rawEntry.ua || ''),
        referer: sanitizeHeaderValue(rawEntry.referer || ''),
        status: String(rawEntry.status || 'pending').toLowerCase(),
        fileName: String(rawEntry.fileName || ''),
        error: String(rawEntry.error || ''),
        createdAt: Number(rawEntry.createdAt || Date.now())
    };
}

function loadScheduledDvrJobsSync() {
    try {
        if (fs.existsSync(SCHEDULED_DVR_PATH)) {
            var raw = fs.readFileSync(SCHEDULED_DVR_PATH, 'utf8') || '[]';
            var arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
                var out = [];
                for (var i = 0; i < arr.length; i++) {
                    var norm = normalizeScheduledRecording(arr[i]);
                    if (norm) {
                        if (norm.status === 'recording') {
                            norm.status = 'missed';
                        }
                        out.push(norm);
                    }
                }
                scheduledDvrJobs = out;
                return;
            }
        }
    } catch (eLoadSched) {}
    scheduledDvrJobs = [];
}

function saveScheduledDvrJobsSync() {
    try {
        ensureDirSyncSafe(DATA_DIR);
        fs.writeFileSync(SCHEDULED_DVR_PATH, JSON.stringify(scheduledDvrJobs, null, 2), 'utf8');
    } catch (eSaveSched) {
        try {
            fs.writeFile(SCHEDULED_DVR_PATH, JSON.stringify(scheduledDvrJobs, null, 2), 'utf8', function() {});
        } catch (eSaveAsync) {}
    }
}

try {
    if (fs.existsSync(BACKUP_FILE_PATH)) {
        memoryBackupJson = fs.readFileSync(BACKUP_FILE_PATH, 'utf8') || '';
    }
} catch (eInitBk) {}
try {
    if (fs.existsSync(FAVORITES_M3U_PATH)) {
        memoryFavoritesM3u = fs.readFileSync(FAVORITES_M3U_PATH, 'utf8') || '';
        if (memoryFavoritesM3u) {
            var favLinesInit = memoryFavoritesM3u.split('#EXTINF:').length - 1;
            memoryFavoritesCount = Math.max(0, favLinesInit);
            memoryFavoritesUpdatedAt = fs.statSync(FAVORITES_M3U_PATH).mtime.getTime();
        }
    }
} catch (eInitFav) {}
loadScheduledDvrJobsSync();

// =========================================================================
// v2.1.0: 4-Digit Cryptographic Pairing PIN & Brute-Force Rate Limiter
// =========================================================================
function generateSecure4DigitPin() {
    try {
        if (crypto && typeof crypto.randomBytes === 'function') {
            var buf = crypto.randomBytes(2);
            var num = ((buf[0] << 8) | buf[1]) % 10000;
            return ('0000' + String(num)).slice(-4);
        }
    } catch (ePin) {}
    return ('0000' + String(Math.floor(Math.random() * 10000))).slice(-4);
}

var currentPairingPin = generateSecure4DigitPin();
var globalPinFailures = 0;
var ipPinRateLimitMap = {};

function isLanIpLocked(clientIp) {
    var now = Date.now();
    var ipKey = String(clientIp || 'unknown');
    var rec = ipPinRateLimitMap[ipKey];
    if (rec && rec.lockedUntil > now) {
        return Math.ceil((rec.lockedUntil - now) / 1000);
    }
    return 0;
}

function verifyLanPairingPin(clientIp, submittedPin) {
    var now = Date.now();
    var ipKey = String(clientIp || 'unknown');
    var rec = ipPinRateLimitMap[ipKey];
    var waitSec = isLanIpLocked(ipKey);
    if (waitSec > 0) {
        return {
            valid: false,
            locked: true,
            rotated: false,
            retryAfterSec: waitSec,
            error: 'Too many failed attempts. Locked out for ' + waitSec + 's.'
        };
    }
    if (rec && rec.lockedUntil && rec.lockedUntil <= now) {
        rec.fails = 0;
        rec.lockedUntil = 0;
    }
    var cleanPin = String(submittedPin || '').trim().replace(/\s+/g, '');
    if (cleanPin && cleanPin === currentPairingPin) {
        if (rec) {
            rec.fails = 0;
            rec.lockedUntil = 0;
        }
        globalPinFailures = 0;
        return { valid: true, locked: false, rotated: false, retryAfterSec: 0 };
    }
    if (!rec) {
        rec = { fails: 0, lockedUntil: 0 };
        ipPinRateLimitMap[ipKey] = rec;
    }
    rec.fails += 1;
    globalPinFailures += 1;
    var rotated = false;
    if (globalPinFailures >= 10) {
        var nextPin = generateSecure4DigitPin();
        if (nextPin === currentPairingPin) {
            nextPin = ('0000' + String((Number(nextPin) + 1) % 10000)).slice(-4);
        }
        currentPairingPin = nextPin;
        globalPinFailures = 0;
        rotated = true;
    }
    if (rec.fails >= 5) {
        rec.lockedUntil = now + 60000;
        return {
            valid: false,
            locked: true,
            rotated: rotated,
            retryAfterSec: 60,
            error: rotated ?
                '5 failed attempts (60s cooldown) & 10 global fails reached — TV PIN rotated.' :
                '5 failed PIN attempts — IP locked for 60s cooldown.'
        };
    }
    return {
        valid: false,
        locked: false,
        rotated: rotated,
        retryAfterSec: 0,
        error: rotated ?
            'Invalid PIN. Security alert: 10 global failures reached — TV PIN has rotated.' :
            ('Invalid 4-digit TV PIN (' + (5 - rec.fails) + ' attempts left).')
    };
}

function pruneProxyMemory() {
    try {
        var epKeys = Object.keys(endpointCache);
        if (epKeys.length > 40) {
            for (var i = 0; i < epKeys.length - 25; i++) {
                delete endpointCache[epKeys[i]];
            }
        }
        var ipKeys = Object.keys(ipPinRateLimitMap);
        if (ipKeys.length > 50) {
            var now = Date.now();
            for (var j = 0; j < ipKeys.length; j++) {
                var rec = ipPinRateLimitMap[ipKeys[j]];
                if (!rec || (!rec.fails && (!rec.lockedUntil || rec.lockedUntil <= now))) {
                    delete ipPinRateLimitMap[ipKeys[j]];
                }
            }
        }
        if (typeof trailerSearchCache === 'object' && trailerSearchCache) {
            var trKeys = Object.keys(trailerSearchCache);
            if (trKeys.length > 60) {
                for (var tk = 0; tk < trKeys.length - 40; tk++) {
                    delete trailerSearchCache[trKeys[tk]];
                }
            }
        }
        while (streamTelemetryKeys.length > 25) {
            var oldKey = streamTelemetryKeys.shift();
            if (oldKey && oldKey !== latestStreamTelemetryKey) {
                delete streamTelemetryMap[oldKey];
            }
        }
        var dnsKeys = Object.keys(safeDnsCache);
        if (dnsKeys.length > 64) {
            var dnsNow = Date.now();
            for (var dIdx = 0; dIdx < dnsKeys.length; dIdx++) {
                var dRec = safeDnsCache[dnsKeys[dIdx]];
                if (!dRec || (dnsNow - dRec.ts) >= SAFE_DNS_CACHE_TTL_MS) {
                    delete safeDnsCache[dnsKeys[dIdx]];
                }
            }
        }
        var ckKeys = Object.keys(cookieJar);
        if (ckKeys.length > 60) {
            for (var ckIdx = 0; ckIdx < ckKeys.length - 40; ckIdx++) {
                delete cookieJar[ckKeys[ckIdx]];
                delete cookieExpiryMeta[ckKeys[ckIdx]];
            }
        }
        if (typeof pruneXmltvCompactCache === 'function') {
            pruneXmltvCompactCache(Date.now());
        }
        if (typeof trackMetaCache === 'object' && trackMetaCache) {
            var tmNow = Date.now();
            var tmKeys = Object.keys(trackMetaCache);
            for (var tmIdx = 0; tmIdx < tmKeys.length; tmIdx++) {
                var tmRec = trackMetaCache[tmKeys[tmIdx]];
                if (!tmRec || (tmNow - Number(tmRec.ts || 0)) > 1800000) {
                    delete trackMetaCache[tmKeys[tmIdx]];
                }
            }
            var tmRem = Object.keys(trackMetaCache);
            if (tmRem.length > 60) {
                for (var tmEx = 0; tmEx < tmRem.length - 40; tmEx++) {
                    delete trackMetaCache[tmRem[tmEx]];
                }
            }
        }
        if (typeof pruneLanSyncCodeStore === 'function') {
            pruneLanSyncCodeStore();
        }
    } catch (ePrune) {}
}
var pruneTimer = setInterval(pruneProxyMemory, 60000);
if (pruneTimer && typeof pruneTimer.unref === 'function') {
    pruneTimer.unref();
}

// =========================================================================
// v2.1.0: Loopback Enforcement, SSRF & DNS Rebinding Protection
// =========================================================================
function getAllLocalIpv4Addresses() {
    var ips = [];
    try {
        var nets = os && typeof os.networkInterfaces === 'function' ? os.networkInterfaces() : {};
        var names = Object.keys(nets);
        for (var i = 0; i < names.length; i++) {
            var list = nets[names[i]] || [];
            for (var j = 0; j < list.length; j++) {
                var netIf = list[j];
                var fam = netIf && netIf.family;
                if ((fam === 'IPv4' || fam === 4) && !netIf.internal && netIf.address) {
                    var cleanIp = String(netIf.address).trim().toLowerCase();
                    if (cleanIp && cleanIp !== '127.0.0.1' && ips.indexOf(cleanIp) === -1) {
                        ips.push(cleanIp);
                    }
                }
            }
        }
    } catch (eAllIp) {}
    return ips;
}

function isPrivateLanIpv4(ipStr) {
    var parts = String(ipStr || '').trim().split('.');
    if (parts.length !== 4) {
        return false;
    }
    var a = Number(parts[0]);
    var b = Number(parts[1]);
    if (isNaN(a) || isNaN(b)) {
        return false;
    }
    if (a === 10) {
        return true;
    }
    if (a === 192 && b === 168) {
        return true;
    }
    if (a === 172 && b >= 16 && b <= 31) {
        return true;
    }
    return false;
}

function isLanProxyModeEnabled() {
    try {
        var flag = String((process && process.env && process.env.VORTIX_ALLOW_LAN) || '').trim().toLowerCase();
        return flag === '1' || flag === 'true' || flag === 'yes';
    } catch (eLanFlag) {
        return false;
    }
}

function isLoopbackClient(req) {
    var addr = String((req && req.socket && req.socket.remoteAddress) || (req && req.connection && req.connection.remoteAddress) || '').trim().toLowerCase();
    var cleanAddr = addr.indexOf('::ffff:') === 0 ? addr.slice(7) : addr;
    if (
        cleanAddr === '127.0.0.1' ||
        cleanAddr === '::1' ||
        cleanAddr.indexOf('127.') === 0
    ) {
        return true;
    }
    try {
        var tvLanIp = String(getLocalLanIp() || '').trim().toLowerCase();
        if (tvLanIp && tvLanIp !== '127.0.0.1' && cleanAddr === tvLanIp) {
            return true;
        }
        var allLocalIps = getAllLocalIpv4Addresses();
        if (allLocalIps.indexOf(cleanAddr) !== -1) {
            return true;
        }
    } catch (eLan) {}
    if (isLanProxyModeEnabled() && isPrivateLanIpv4(cleanAddr)) {
        return true;
    }
    return false;
}

function isBlockedUpstreamIp(ipStr) {
    if (!ipStr) {
        return true;
    }
    var clean = String(ipStr).trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (clean.indexOf('::ffff:') === 0) {
        clean = clean.slice(7);
    }
    if (clean === '::1' || clean === '::' || clean === '0.0.0.0' || /^(?:0{1,4}:){7}0{0,3}[01]$/.test(clean)) {
        return true;
    }
    if (/^fe[89ab][0-9a-f]:/i.test(clean)) {
        return true;
    }
    var parts = clean.split('.');
    if (parts.length === 4) {
        var a = Number(parts[0]);
        var b = Number(parts[1]);
        if (a === 0 || a === 127) {
            return true;
        }
        if (a === 169 && b === 254) {
            return true;
        }
        if (a >= 224) {
            return true;
        }
    }
    return false;
}

function createSafeDnsLookup() {
    return function(hostname, options, callback) {
        var cb = typeof options === 'function' ? options : callback;
        var opts = typeof options === 'object' && options !== null ? options : {};
        dns.lookup(hostname, opts, function(err, address, family) {
            if (err) {
                return cb(err);
            }
            if (Array.isArray(address)) {
                for (var i = 0; i < address.length; i++) {
                    if (isBlockedUpstreamIp(address[i] && address[i].address)) {
                        return cb(new Error('SSRF Blocked: Restricted upstream IP ' + address[i].address));
                    }
                }
                return cb(null, address);
            }
            if (isBlockedUpstreamIp(address)) {
                return cb(new Error('SSRF Blocked: Restricted upstream IP ' + address));
            }
            return cb(null, address, family);
        });
    };
}

function guardUpstreamSocketLookup(sock, reqToAbort) {
    if (!sock || typeof sock.on !== 'function') {
        return;
    }
    sock.on('lookup', function(err, address) {
        if (!err && address && isBlockedUpstreamIp(address)) {
            try {
                if (reqToAbort && typeof reqToAbort.abort === 'function') {
                    reqToAbort.abort();
                }
                sock.destroy(new Error('Blocked SSRF upstream IP'));
            } catch (eDestroy) {}
        }
    });
}

var safeDnsCache = {};
var SAFE_DNS_CACHE_TTL_MS = 60000;

function validateSafeUpstreamUrl(rawUrl, callback) {
    var parsed;
    try {
        parsed = url.parse(String(rawUrl || '').trim());
    } catch (eParse) {
        return callback(new Error('Invalid URL'));
    }
    if (!parsed || !parsed.hostname || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
        return callback(new Error('Invalid HTTP/HTTPS target URL'));
    }
    var isHttps = parsed.protocol === 'https:';
    var port = Number(parsed.port) || (isHttps ? 443 : 80);
    var hostname = String(parsed.hostname).replace(/^\[|\]$/g, '');
    var safeTarget = {
        protocol: parsed.protocol,
        hostname: hostname,
        host: parsed.host,
        port: port,
        path: parsed.path || '/',
        resolvedIp: hostname
    };
    if (net.isIP(hostname)) {
        if (isBlockedUpstreamIp(hostname)) {
            return callback(new Error('SSRF Blocked: Restricted upstream IP ' + hostname));
        }
        return callback(null, safeTarget);
    }
    var dnsKey = hostname.toLowerCase();
    var cachedDns = safeDnsCache[dnsKey];
    if (cachedDns && cachedDns.address && (Date.now() - cachedDns.ts) < SAFE_DNS_CACHE_TTL_MS) {
        if (isBlockedUpstreamIp(cachedDns.address)) {
            delete safeDnsCache[dnsKey];
            return callback(new Error('SSRF Blocked: Restricted upstream IP ' + cachedDns.address));
        }
        safeTarget.resolvedIp = cachedDns.address;
        return callback(null, safeTarget);
    }
    dns.lookup(hostname, function(err, address) {
        if (err) {
            return callback(err);
        }
        if (isBlockedUpstreamIp(address)) {
            return callback(new Error('SSRF Blocked: Restricted upstream IP ' + address));
        }
        if (address) {
            var curDnsKeys = Object.keys(safeDnsCache);
            if (curDnsKeys.length >= 128) {
                delete safeDnsCache[curDnsKeys[0]];
            }
            safeDnsCache[dnsKey] = { address: address, ts: Date.now() };
        }
        safeTarget.resolvedIp = address || hostname;
        return callback(null, safeTarget);
    });
}

function mergeCookieStringsProxy(baseCookieStr, extraCookieStr) {
    var map = {};
    var order = [];
    function ingest(raw) {
        if (!raw) {
            return;
        }
        var parts = String(raw).split(';');
        for (var i = 0; i < parts.length; i++) {
            var seg = parts[i].trim();
            if (!seg) {
                continue;
            }
            var eq = seg.indexOf('=');
            if (eq <= 0) {
                continue;
            }
            var name = seg.slice(0, eq).trim();
            var val = seg.slice(eq + 1).trim();
            if (!name) {
                continue;
            }
            var low = name.toLowerCase();
            if (!Object.prototype.hasOwnProperty.call(map, low)) {
                order.push(low);
            }
            map[low] = name + '=' + val;
        }
    }
    ingest(baseCookieStr);
    ingest(extraCookieStr);
    var out = [];
    for (var j = 0; j < order.length; j++) {
        out.push(map[order[j]]);
    }
    return out.join('; ');
}

function extractSetCookiePairsProxy(setCookieHeaders) {
    if (!setCookieHeaders) {
        return '';
    }
    var list = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
    var pairs = [];
    for (var i = 0; i < list.length; i++) {
        var firstPart = String(list[i] || '').split(';')[0].trim();
        if (firstPart && firstPart.indexOf('=') > 0) {
            pairs.push(firstPart);
        }
    }
    return pairs.join('; ');
}

function bindPrematureClientAbort(req, res, onAbort) {
    var triggered = false;
    var cleanup = function() {};
    function triggerAbort() {
        if (triggered) {
            return;
        }
        if (res && (res.writableEnded || res.finished)) {
            return;
        }
        triggered = true;
        cleanup();
        try {
            onAbort();
        } catch (eAbCb) {}
    }
    function onReqClose() {
        if (req && req.complete) {
            return;
        }
        triggerAbort();
    }
    function onResClose() {
        if (res && (res.writableEnded || res.finished)) {
            return;
        }
        triggerAbort();
    }
    function onResFinish() {
        cleanup();
    }
    cleanup = function() {
        if (req && typeof req.removeListener === 'function') {
            req.removeListener('close', onReqClose);
        }
        if (res && typeof res.removeListener === 'function') {
            res.removeListener('close', onResClose);
            res.removeListener('finish', onResFinish);
        }
    };
    if (req && typeof req.on === 'function') {
        req.on('close', onReqClose);
    }
    if (res && typeof res.on === 'function') {
        res.on('close', onResClose);
        res.on('finish', onResFinish);
    }
    return cleanup;
}

function pipeFileStreamSafely(filePath, streamOpts, res) {
    var rs = streamOpts ? fs.createReadStream(filePath, streamOpts) : fs.createReadStream(filePath);
    var cleaned = false;
    function destroyReadStream() {
        if (cleaned) {
            return;
        }
        cleaned = true;
        if (res && typeof res.removeListener === 'function') {
            res.removeListener('close', onResClose);
            res.removeListener('finish', onResFinish);
        }
        try {
            if (typeof rs.destroy === 'function') {
                rs.destroy();
            }
        } catch (eRsDest) {}
    }
    function onResClose() {
        if (res && (res.writableEnded || res.finished)) {
            return;
        }
        destroyReadStream();
    }
    function onResFinish() {
        cleaned = true;
        if (res && typeof res.removeListener === 'function') {
            res.removeListener('close', onResClose);
            res.removeListener('finish', onResFinish);
        }
    }
    rs.on('error', function() {
        destroyReadStream();
        try {
            if (res && !res.writableEnded && !res.finished) {
                res.end();
            }
        } catch (eRsEnd) {}
    });
    if (res && typeof res.on === 'function') {
        if (!res._vortixErrBound) {
            res._vortixErrBound = true;
            res.on('error', function() {});
        }
        res.on('close', onResClose);
        res.on('finish', onResFinish);
    }
    rs.pipe(res);
    return rs;
}

function proxyDashAndDrmRequest(targetUrlStr, customHdrsObj, clientReq, clientRes, redirectsLeft) {
    if (redirectsLeft <= 0) {
        if (!clientRes.headersSent) {
            clientRes.writeHead(502, { 'Access-Control-Allow-Origin': '*' });
        }
        clientRes.end('Too many redirects');
        return;
    }

    var reqMethod = String((clientReq && clientReq.method) || 'GET').toUpperCase();
    var hasNoBody = (reqMethod === 'GET' || reqMethod === 'HEAD');

    function dispatchDashRequest(bodyBuf) {
        var isClearKeyChallengeReq = false;
        if (reqMethod === 'POST' && bodyBuf && bodyBuf.length > 0 && bodyBuf.length <= 16384) {
            try {
                var ckProbeTxt = bodyBuf.toString('utf8').trim();
                if (ckProbeTxt.charAt(0) === '{' && ckProbeTxt.indexOf('"kids"') !== -1) {
                    isClearKeyChallengeReq = true;
                }
            } catch (eCkProbe) {}
        }
        (function sendHop(candidateUrl, hopsLeft, hopMethod, carriedCookies, allowClearKeyGetRetry, overrideUa, retriedCookieRefresh) {
            var effectiveCandidateUrl = candidateUrl;
            if (activeCookieRefreshSession && !activeCookieRefreshSession.stopped && activeCookieRefreshSession.updatedAuthQuery) {
                try {
                    var parsedCandForAuth = url.parse(effectiveCandidateUrl);
                    if (parsedCandForAuth && parsedCandForAuth.hostname && isHostMatchingCookieSession(parsedCandForAuth.hostname, activeCookieRefreshSession)) {
                        effectiveCandidateUrl = replaceAuthQueryInUrlProxy(effectiveCandidateUrl, activeCookieRefreshSession.updatedAuthQuery);
                    }
                } catch (eDashAuthUp) {}
            }
            validateSafeUpstreamUrl(effectiveCandidateUrl, function(ssrfErr, safeTarget) {
                if (ssrfErr || !safeTarget) {
                    if (!clientRes.headersSent) {
                        clientRes.writeHead(403, {
                            'Access-Control-Allow-Origin': '*',
                            'Content-Type': 'application/json'
                        });
                    }
                    clientRes.end(JSON.stringify({ error: ssrfErr ? ssrfErr.message : 'Blocked target' }));
                    return;
                }
                var isHttps = safeTarget.protocol === 'https:';
                var client = isHttps ? https : http;
                var outHeaders = {};
                function setHeaderCaseInsensitive(targetObj, hName, hVal) {
                    var lowTarget = String(hName || '').toLowerCase();
                    if (!lowTarget) {
                        return;
                    }
                    var existing = Object.keys(targetObj);
                    for (var ei = 0; ei < existing.length; ei++) {
                        if (existing[ei].toLowerCase() === lowTarget) {
                            delete targetObj[existing[ei]];
                        }
                    }
                    targetObj[hName] = hVal;
                }
                function getHeaderCaseInsensitive(targetObj, hName) {
                    var lowTarget = String(hName || '').toLowerCase();
                    var existing = Object.keys(targetObj);
                    for (var ei = 0; ei < existing.length; ei++) {
                        if (existing[ei].toLowerCase() === lowTarget) {
                            return String(targetObj[existing[ei]] || '');
                        }
                    }
                    return '';
                }
                function hasHeaderCaseInsensitive(targetObj, hName) {
                    return Boolean(getHeaderCaseInsensitive(targetObj, hName));
                }
                var skipReq = {
                    host: true,
                    connection: true,
                    'keep-alive': true,
                    origin: true,
                    referer: true,
                    'user-agent': true,
                    'accept-encoding': true,
                    'content-length': true,
                    'transfer-encoding': true,
                    'x-target-url': true,
                    'x-proxy-ua': true,
                    'x-proxy-referer': true,
                    'x-proxy-origin': true,
                    'x-proxy-cookie': true,
                    'x-proxy-headers': true,
                    'x-vortixtv-client': true,
                    'sec-fetch-site': true,
                    'sec-fetch-mode': true,
                    'sec-fetch-dest': true,
                    'sec-ch-ua': true,
                    'sec-ch-ua-mobile': true,
                    'sec-ch-ua-platform': true,
                    priority: true,
                    dnt: true,
                    'upgrade-insecure-requests': true,
                    'access-control-request-private-network': true
                };
                if (clientReq.headers) {
                    var inKeys = Object.keys(clientReq.headers);
                    for (var i = 0; i < inKeys.length; i++) {
                        var ik = inKeys[i];
                        var lowK = ik.toLowerCase();
                        if (!skipReq[lowK] && lowK.indexOf('sec-') !== 0 && clientReq.headers[ik] !== undefined) {
                            setHeaderCaseInsensitive(outHeaders, ik, clientReq.headers[ik]);
                        }
                    }
                }
                var hasExplicitCustomUa = false;
                if (customHdrsObj && typeof customHdrsObj === 'object') {
                    var cKeys = Object.keys(customHdrsObj);
                    for (var ci = 0; ci < cKeys.length; ci++) {
                        var ck = String(cKeys[ci] || '').trim();
                        var cv = String(customHdrsObj[ck] || '').trim();
                        var lowCk = ck.toLowerCase();
                        if (!ck || !cv) {
                            continue;
                        }
                        if (lowCk === 'host' || lowCk === 'connection' || lowCk === 'content-length' || lowCk === 'transfer-encoding' || lowCk === 'accept-encoding' || lowCk === 'keep-alive') {
                            continue;
                        }
                        if (lowCk === 'user-agent') {
                            hasExplicitCustomUa = true;
                        }
                        setHeaderCaseInsensitive(outHeaders, ck, cv);
                    }
                }
                var explicitCookie = getHeaderCaseInsensitive(outHeaders, 'Cookie');
                var jarDashCookie = getHostCookieHeader(safeTarget.hostname, '', 'dash');
                var finalCookie = mergeCookieStringsProxy(jarDashCookie, explicitCookie);
                if (activeCookieRefreshSession && !activeCookieRefreshSession.stopped &&
                    activeCookieRefreshSession.updatedCookie &&
                    isHostMatchingCookieSession(safeTarget.hostname, activeCookieRefreshSession)) {
                    finalCookie = mergeCookieStringsProxy(finalCookie, activeCookieRefreshSession.updatedCookie);
                }
                if (carriedCookies) {
                    finalCookie = mergeCookieStringsProxy(finalCookie, carriedCookies);
                }
                if (finalCookie) {
                    setHeaderCaseInsensitive(outHeaders, 'Cookie', finalCookie);
                }
                if (overrideUa) {
                    setHeaderCaseInsensitive(outHeaders, 'User-Agent', overrideUa);
                } else if (isClearKeyChallengeReq && !hasExplicitCustomUa) {
                    setHeaderCaseInsensitive(outHeaders, 'User-Agent', EXOPLAYER_UA);
                } else if (!hasHeaderCaseInsensitive(outHeaders, 'User-Agent')) {
                    setHeaderCaseInsensitive(outHeaders, 'User-Agent', EXOPLAYER_UA);
                }
                var sendBody = (hopMethod !== 'GET' && hopMethod !== 'HEAD' && bodyBuf && bodyBuf.length > 0) ? bodyBuf : null;
                if (sendBody) {
                    setHeaderCaseInsensitive(outHeaders, 'Content-Length', String(sendBody.length));
                } else {
                    var curCtKeys = Object.keys(outHeaders);
                    for (var delIdx = 0; delIdx < curCtKeys.length; delIdx++) {
                        var lowDelKey = curCtKeys[delIdx].toLowerCase();
                        if (lowDelKey === 'content-length' || ((hopMethod === 'GET' || hopMethod === 'HEAD') && lowDelKey === 'content-type')) {
                            delete outHeaders[curCtKeys[delIdx]];
                        }
                    }
                }
                setHeaderCaseInsensitive(outHeaders, 'Host', safeTarget.host);
                var activeDashUpReq = null;
                var activeDashUpRes = null;
                var cleanupDashListeners = function() {};
                if (!clientReq._vortixDashCloseCleanup) {
                    clientReq._vortixDashClientAborted = false;
                    var onDashClientAbort = function() {
                        clientReq._vortixDashClientAborted = true;
                        if (clientReq._vortixActiveDashUpReq) {
                            try { clientReq._vortixActiveDashUpReq.abort(); } catch (eAbReq) {}
                            clientReq._vortixActiveDashUpReq = null;
                        }
                        if (clientReq._vortixActiveDashUpRes) {
                            try { clientReq._vortixActiveDashUpRes.destroy(); } catch (eAbRes) {}
                            clientReq._vortixActiveDashUpRes = null;
                        }
                    };
                    var unbindDashAbort = bindPrematureClientAbort(clientReq, clientRes, onDashClientAbort);
                    clientReq._vortixDashCloseCleanup = function() {
                        unbindDashAbort();
                        clientReq._vortixDashCloseCleanup = null;
                        clientReq._vortixActiveDashUpReq = null;
                        clientReq._vortixActiveDashUpRes = null;
                    };
                }
                cleanupDashListeners = clientReq._vortixDashCloseCleanup || function() {};
                if (clientReq._vortixDashClientAborted || clientRes.writableEnded || clientRes.finished) {
                    cleanupDashListeners();
                    return;
                }
                if (!clientRes._vortixErrBound) {
                    clientRes._vortixErrBound = true;
                    clientRes.on('error', function() {});
                }
                var upReq = client.request({
                    hostname: safeTarget.resolvedIp || safeTarget.hostname,
                    port: safeTarget.port,
                    path: safeTarget.path,
                    method: hopMethod,
                    headers: outHeaders,
                    servername: safeTarget.hostname,
                    agent: isHttps ? httpsAgent : httpAgent,
                    timeout: 20000,
                    rejectUnauthorized: false
                }, function(upRes) {
                    activeDashUpRes = upRes;
                    clientReq._vortixActiveDashUpRes = upRes;
                    if (clientReq._vortixDashClientAborted || clientRes.writableEnded || clientRes.finished) {
                        try { upRes.destroy(); } catch (eAbLate) {}
                        return;
                    }
                    upRes.on('error', function() {
                        cleanupDashListeners();
                        try {
                            if (!clientRes.headersSent) {
                                clientRes.writeHead(502, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain' });
                            }
                            clientRes.end();
                        } catch (eUpResErr) {}
                    });
                    var sc = Number(upRes.statusCode) || 502;
                    var hopSetCookies = upRes.headers ? upRes.headers['set-cookie'] : null;
                    var nextCarried = carriedCookies || '';
                    if (hopSetCookies) {
                        storeSetCookies(safeTarget.hostname, hopSetCookies, 'dash');
                        var parsedHopCookies = extractSetCookiePairsProxy(hopSetCookies);
                        if (parsedHopCookies) {
                            nextCarried = mergeCookieStringsProxy(nextCarried, parsedHopCookies);
                        }
                    }
                    if ([301, 302, 303, 307, 308].indexOf(sc) !== -1 && upRes.headers && upRes.headers.location && hopsLeft > 1) {
                        var nextLoc = url.resolve(candidateUrl, upRes.headers.location);
                        if (!hasExplicitCustomUa && !overrideUa && /^https?:\/\/(?:www\.)?google\.com(?:\/|$)/i.test(nextLoc)) {
                            clientReq._vortixActiveDashUpRes = null;
                            upRes.resume();
                            sendHop(targetUrlStr, redirectsLeft, reqMethod, carriedCookies, allowClearKeyGetRetry, OTT_NAV_UA);
                            return;
                        }
                        var nextMethod = (sc === 303 || ((sc === 301 || sc === 302) && hopMethod === 'POST')) ? 'GET' : hopMethod;
                        clientReq._vortixActiveDashUpRes = null;
                        upRes.resume();
                        sendHop(nextLoc, hopsLeft - 1, nextMethod, nextCarried, allowClearKeyGetRetry, overrideUa);
                        return;
                    }
                    var dashResCt = String((upRes.headers && upRes.headers['content-type']) || '').toLowerCase();
                    if (!hasExplicitCustomUa && !overrideUa && (sc === 403 || sc === 404 || sc === 406) && dashResCt.indexOf('text/html') !== -1) {
                        clientReq._vortixActiveDashUpRes = null;
                        upRes.resume();
                        sendHop(candidateUrl, hopsLeft, hopMethod, nextCarried, allowClearKeyGetRetry, VLC_UA);
                        return;
                    }
                    if (isClearKeyChallengeReq && hopMethod === 'POST' && allowClearKeyGetRetry &&
                        (sc === 400 || sc === 403 || sc === 404 || sc === 405 || sc === 406 || sc === 501)) {
                        var retryUa = overrideUa || (!hasExplicitCustomUa ? EXOPLAYER_UA : '');
                        clientReq._vortixActiveDashUpRes = null;
                        upRes.resume();
                        sendHop(candidateUrl, hopsLeft, 'GET', nextCarried, false, retryUa, retriedCookieRefresh);
                        return;
                    }
                    if ((sc === 401 || sc === 403) && !retriedCookieRefresh && !isClearKeyChallengeReq &&
                        activeCookieRefreshSession && !activeCookieRefreshSession.stopped &&
                        isHostMatchingCookieSession(safeTarget.hostname, activeCookieRefreshSession)) {
                        clientReq._vortixActiveDashUpRes = null;
                        try { upRes.resume(); } catch (eDash403Res) {}
                        triggerCoalescedCookieRefresh('dash_http_' + sc, function(probeErr, probeRes) {
                            if (clientReq._vortixDashClientAborted || clientRes.writableEnded || clientRes.finished) {
                                cleanupDashListeners();
                                return;
                            }
                            if (!probeErr && probeRes && (probeRes.refreshed || probeRes.authQuery)) {
                                var nextRetryUrl = probeRes.authQuery ? replaceAuthQueryInUrlProxy(candidateUrl, probeRes.authQuery) : candidateUrl;
                                sendHop(nextRetryUrl, hopsLeft, hopMethod, '', allowClearKeyGetRetry, overrideUa, true);
                                return;
                            }
                            cleanupDashListeners();
                            if (!clientRes.headersSent) {
                                clientRes.writeHead(sc, {
                                    'Access-Control-Allow-Origin': '*',
                                    'Access-Control-Allow-Headers': '*',
                                    'Access-Control-Expose-Headers': 'X-Final-Url, Content-Length, Content-Type',
                                    'X-Final-Url': effectiveCandidateUrl,
                                    'Cache-Control': 'no-store'
                                });
                            }
                            if (!clientRes.writableEnded && !clientRes.finished) {
                                clientRes.end();
                            }
                        });
                        return;
                    }
                    var resHeaders = {
                        'Access-Control-Allow-Origin': '*',
                        'Access-Control-Allow-Headers': '*',
                        'Access-Control-Allow-Private-Network': 'true',
                        'Access-Control-Expose-Headers': 'X-Final-Url, Content-Length, Content-Type, Content-Range, Accept-Ranges, Date, ETag',
                        'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
                        'X-Final-Url': candidateUrl
                    };
                    var skipRes = {
                        'transfer-encoding': true,
                        connection: true,
                        'keep-alive': true,
                        te: true,
                        trailer: true,
                        trailers: true,
                        upgrade: true,
                        'proxy-authenticate': true,
                        'proxy-authorization': true,
                        'set-cookie': true,
                        'cross-origin-resource-policy': true,
                        'cross-origin-opener-policy': true,
                        'cross-origin-embedder-policy': true,
                        'content-security-policy': true,
                        'content-security-policy-report-only': true,
                        'x-frame-options': true
                    };
                    var upKeys = Object.keys(upRes.headers || {});
                    for (var ui = 0; ui < upKeys.length; ui++) {
                        var uk = upKeys[ui];
                        var lowUk = String(uk || '').toLowerCase();
                        if (!skipRes[lowUk] && !/^access-control-(?:allow|expose)-/i.test(uk) && upRes.headers[uk] !== undefined) {
                            resHeaders[uk] = upRes.headers[uk];
                        }
                    }
                    if (!clientRes.headersSent) {
                        clientRes.writeHead(sc, resHeaders);
                    }
                    upRes.on('end', cleanupDashListeners);
                    clientRes.on('finish', cleanupDashListeners);
                    pipeWithHighThroughputBuffer(upRes, clientRes, STREAM_PIPE_HWM_BYTES);
                });
                activeDashUpReq = upReq;
                clientReq._vortixActiveDashUpReq = activeDashUpReq;
                upReq.on('socket', function(sock) {
                    guardUpstreamSocketLookup(sock, upReq);
                    if (sock && typeof sock.setNoDelay === 'function') {
                        try {
                            sock.setNoDelay(true);
                        } catch (eNd) {}
                    }
                });
                upReq.on('error', function(eUp) {
                    cleanupDashListeners();
                    if (!clientRes.headersSent) {
                        clientRes.writeHead(502, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain' });
                    }
                    try { clientRes.end('DASH/DRM Proxy error: ' + (eUp ? eUp.message : 'upstream failed')); } catch (eEnd) {}
                });
                upReq.on('timeout', function() {
                    cleanupDashListeners();
                    try { upReq.abort(); } catch (eTo) {}
                    if (!clientRes.headersSent) {
                        clientRes.writeHead(504, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain' });
                    }
                    try { clientRes.end('DASH/DRM Proxy timeout'); } catch (eEnd2) {}
                });
                if (sendBody) {
                    upReq.write(sendBody);
                }
                upReq.end();
            });
        })(targetUrlStr, redirectsLeft, reqMethod, '', true, '');
    }

    if (hasNoBody) {
        dispatchDashRequest(null);
        return;
    }

    var reqBodyChunks = [];
    var reqBodyLen = 0;
    var aborted = false;
    clientReq.on('error', function() {
        aborted = true;
        reqBodyChunks = [];
    });
    clientReq.on('data', function(chunk) {
        var b = Buffer.isBuffer(chunk) ? chunk : allocBufferUtf8(chunk);
        reqBodyLen += b.length;
        if (reqBodyLen <= 2097152) {
            reqBodyChunks.push(b);
        }
    });
    clientReq.on('end', function() {
        if (aborted) {
            return;
        }
        var bodyBuf = reqBodyChunks.length > 0 ? Buffer.concat(reqBodyChunks) : null;
        reqBodyChunks = [];
        dispatchDashRequest(bodyBuf);
    });
}

function validateVortixTvClient(req) {
    if (!req || !req.headers) {
        return { ok: false, error: 'Missing headers' };
    }
    var isLoopback = isLoopbackClient(req);
    var secSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    var origin = String(req.headers.origin || '').toLowerCase();
    if (secSite === 'cross-site') {
        var isLocalWebOrigin = !origin || origin === 'null' ||
            /^https?:\/\/(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|\[::1\])(:\d+)?$/i.test(origin) ||
            /^(?:file|widget|tizen|tizen-app|app|capacitor|ionic):/i.test(origin);
        if (!isLocalWebOrigin && isLoopback) {
            var localOriginHostMatch = origin.match(/^https?:\/\/(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/i);
            if (localOriginHostMatch) {
                var originIp = localOriginHostMatch[1].toLowerCase();
                var localIps = getAllLocalIpv4Addresses();
                if (localIps.indexOf(originIp) !== -1 || (isLanProxyModeEnabled() && isPrivateLanIpv4(originIp))) {
                    isLocalWebOrigin = true;
                }
            }
        }
        if (!isLoopback || !isLocalWebOrigin) {
            return { ok: false, error: 'Blocked cross-site origin (sec-fetch-site: cross-site)' };
        }
    }
    if (origin === 'null' && !isLoopback) {
        return { ok: false, error: 'Blocked null origin' };
    }
    return { ok: true };
}

function stopActiveRecordingSession() {
    if (!activeRecordingSession) {
        return null;
    }
    var sess = activeRecordingSession;
    activeRecordingSession = null;
    sess.active = false;
    sess.stoppedAt = Date.now();
    if (sess.upRes) {
        try {
            if (typeof sess.upRes.destroy === 'function') {
                sess.upRes.destroy();
            } else if (typeof sess.upRes.resume === 'function') {
                sess.upRes.resume();
            }
        } catch (eRecRes) {}
        sess.upRes = null;
    }
    if (sess.upReq) {
        try {
            sess.upReq.abort();
        } catch (eRecAbt) {}
        sess.upReq = null;
    }
    if (sess.hlsTimer) {
        try {
            clearTimeout(sess.hlsTimer);
        } catch (eHlsClr) {}
        sess.hlsTimer = null;
    }
    if (sess.fileStream) {
        try {
            sess.fileStream.end();
        } catch (eRecEnd) {}
        sess.fileStream = null;
    }
    if (nasTargetConfig && nasTargetConfig.autoExport && nasTargetConfig.target && sess.fileName) {
        try {
            exportDvrFileToNas(sess.fileName, function() {});
        } catch (eNasAuto) {}
    }
    return sess;
}

function checkDvrFreeSpaceBytes(dirPath, callback) {
    if (typeof fs.statfs === 'function') {
        try {
            fs.statfs(dirPath, function(err, stfs) {
                if (err || !stfs) {
                    callback(null, -1);
                    return;
                }
                var bsize = Number(stfs.bsize) || 4096;
                var bavail = Number(stfs.bavail);
                if (!isFinite(bavail) || bavail < 0) {
                    callback(null, -1);
                    return;
                }
                callback(null, bavail * bsize);
            });
            return;
        } catch (eStatFs) {}
    }
    callback(null, -1);
}

function isLikelyHlsUrlStr(urlStr) {
    return /\.m3u8(?:$|\?|#)|[?&](?:format|type|output|extension)=m3u8(?:&|$)/i.test(String(urlStr || ''));
}

function parseHlsPlaylistText(m3u8Text, baseUrl) {
    var lines = String(m3u8Text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    var isMaster = false;
    var variants = [];
    var segments = [];
    var targetDurationSec = 4;
    var pendingBandwidth = 0;
    var pendingDuration = 0;
    for (var i = 0; i < lines.length; i++) {
        var line = String(lines[i] || '').trim();
        if (!line) continue;
        if (line.indexOf('#EXT-X-TARGETDURATION:') === 0) {
            var td = parseFloat(line.slice(22));
            if (isFinite(td) && td > 0) targetDurationSec = td;
            continue;
        }
        if (line.indexOf('#EXT-X-STREAM-INF:') === 0) {
            isMaster = true;
            var bm = /BANDWIDTH=(\d+)/i.exec(line);
            pendingBandwidth = bm ? parseInt(bm[1], 10) : 0;
            continue;
        }
        if (line.indexOf('#EXTINF:') === 0) {
            var dm = /^#EXTINF:([0-9.]+)/i.exec(line);
            pendingDuration = dm ? parseFloat(dm[1]) : targetDurationSec;
            continue;
        }
        if (line.charAt(0) === '#') continue;
        var resolved = '';
        try {
            resolved = url.resolve(baseUrl, line);
        } catch (eResHls) {
            resolved = line;
        }
        if (!/^https?:\/\//i.test(resolved)) continue;
        if (isMaster) {
            variants.push({ url: resolved, bandwidth: pendingBandwidth || 0 });
            pendingBandwidth = 0;
        } else {
            segments.push({ url: resolved, duration: pendingDuration || targetDurationSec });
            pendingDuration = 0;
        }
    }
    if (isMaster && variants.length > 0) {
        variants.sort(function(a, b) { return (b.bandwidth || 0) - (a.bandwidth || 0); });
    }
    return {
        isMaster: isMaster,
        variants: variants,
        segments: segments,
        targetDurationSec: targetDurationSec
    };
}

var WIN1256_HIGH_MAP = [
    0x20AC, 0x067E, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0679, 0x2039, 0x0152, 0x0686, 0x0698, 0x0688,
    0x06AF, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x06A9, 0x2122, 0x0691, 0x203A, 0x0153, 0x200C, 0x200D, 0x06BA,
    0x00A0, 0x060C, 0x00A2, 0x00A3, 0x00A4, 0x00A5, 0x00A6, 0x00A7, 0x00A8, 0x00A9, 0x06BE, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x00AF,
    0x00B0, 0x00B1, 0x00B2, 0x00B3, 0x00B4, 0x00B5, 0x00B6, 0x00B7, 0x00B8, 0x00B9, 0x061B, 0x00BB, 0x00BC, 0x00BD, 0x00BE, 0x061F,
    0x06C1, 0x0621, 0x0622, 0x0623, 0x0624, 0x0625, 0x0626, 0x0627, 0x0628, 0x0629, 0x062A, 0x062B, 0x062C, 0x062D, 0x062E, 0x062F,
    0x0630, 0x0631, 0x0632, 0x0633, 0x0634, 0x0635, 0x0636, 0x00D7, 0x0637, 0x0638, 0x0639, 0x063A, 0x0640, 0x0641, 0x0642, 0x0643,
    0x00E0, 0x0644, 0x00E2, 0x0645, 0x0646, 0x0647, 0x0648, 0x00E7, 0x00E8, 0x00E9, 0x00EA, 0x00EB, 0x0649, 0x064A, 0x00EE, 0x00EF,
    0x064B, 0x064C, 0x064D, 0x064E, 0x00F4, 0x064F, 0x0650, 0x00F7, 0x0651, 0x00F9, 0x0652, 0x00FB, 0x00FC, 0x200E, 0x200F, 0x06D2
];

var WIN1254_HIGH_MAP = [
    0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008D, 0x008E, 0x008F,
    0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x009E, 0x0178,
    0x00A0, 0x00A1, 0x00A2, 0x00A3, 0x00A4, 0x00A5, 0x00A6, 0x00A7, 0x00A8, 0x00A9, 0x00AA, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x00AF,
    0x00B0, 0x00B1, 0x00B2, 0x00B3, 0x00B4, 0x00B5, 0x00B6, 0x00B7, 0x00B8, 0x00B9, 0x00BA, 0x00BB, 0x00BC, 0x00BD, 0x00BE, 0x00BF,
    0x00C0, 0x00C1, 0x00C2, 0x00C3, 0x00C4, 0x00C5, 0x00C6, 0x00C7, 0x00C8, 0x00C9, 0x00CA, 0x00CB, 0x00CC, 0x00CD, 0x00CE, 0x00CF,
    0x011E, 0x00D1, 0x00D2, 0x00D3, 0x00D4, 0x00D5, 0x00D6, 0x00D7, 0x00D8, 0x00D9, 0x00DA, 0x00DB, 0x00DC, 0x0130, 0x015E, 0x00DF,
    0x00E0, 0x00E1, 0x00E2, 0x00E3, 0x00E4, 0x00E5, 0x00E6, 0x00E7, 0x00E8, 0x00E9, 0x00EA, 0x00EB, 0x00EC, 0x00ED, 0x00EE, 0x00EF,
    0x011F, 0x00F1, 0x00F2, 0x00F3, 0x00F4, 0x00F5, 0x00F6, 0x00F7, 0x00F8, 0x00F9, 0x00FA, 0x00FB, 0x00FC, 0x0131, 0x015F, 0x00FF
];

var WIN1251_HIGH_MAP = [
    0x0402, 0x0403, 0x201A, 0x0453, 0x201E, 0x2026, 0x2020, 0x2021, 0x20AC, 0x2030, 0x0409, 0x2039, 0x040A, 0x040C, 0x040B, 0x040F,
    0x0452, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x0098, 0x2122, 0x0459, 0x203A, 0x045A, 0x045C, 0x045B, 0x045F,
    0x00A0, 0x040E, 0x045E, 0x0408, 0x00A4, 0x0490, 0x00A6, 0x00A7, 0x0401, 0x00A9, 0x0404, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x0407,
    0x00B0, 0x00B1, 0x0406, 0x0456, 0x0491, 0x00B5, 0x00B6, 0x00B7, 0x0451, 0x2116, 0x0454, 0x00BB, 0x0458, 0x0405, 0x0455, 0x0457,
    0x0410, 0x0411, 0x0412, 0x0413, 0x0414, 0x0415, 0x0416, 0x0417, 0x0418, 0x0419, 0x041A, 0x041B, 0x041C, 0x041D, 0x041E, 0x041F,
    0x0420, 0x0421, 0x0422, 0x0423, 0x0424, 0x0425, 0x0426, 0x0427, 0x0428, 0x0429, 0x042A, 0x042B, 0x042C, 0x042D, 0x042E, 0x042F,
    0x0430, 0x0431, 0x0432, 0x0433, 0x0434, 0x0435, 0x0436, 0x0437, 0x0438, 0x0439, 0x043A, 0x043B, 0x043C, 0x043D, 0x043E, 0x043F,
    0x0440, 0x0441, 0x0442, 0x0443, 0x0444, 0x0445, 0x0446, 0x0447, 0x0448, 0x0449, 0x044A, 0x044B, 0x044C, 0x044D, 0x044E, 0x044F
];

var WIN1253_HIGH_MAP = [
    0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x0088, 0x2030, 0x008A, 0x2039, 0x008C, 0x008D, 0x008E, 0x008F,
    0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x0098, 0x2122, 0x009A, 0x203A, 0x009C, 0x009D, 0x009E, 0x009F,
    0x00A0, 0x0385, 0x0386, 0x00A3, 0x00A4, 0x00A5, 0x00A6, 0x00A7, 0x00A8, 0x00A9, 0x00AA, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x2015,
    0x00B0, 0x00B1, 0x00B2, 0x00B3, 0x0384, 0x00B5, 0x00B6, 0x00B7, 0x0388, 0x0389, 0x038A, 0x00BB, 0x038C, 0x00BD, 0x038E, 0x038F,
    0x0390, 0x0391, 0x0392, 0x0393, 0x0394, 0x0395, 0x0396, 0x0397, 0x0398, 0x0399, 0x039A, 0x039B, 0x039C, 0x039D, 0x039E, 0x039F,
    0x03A0, 0x03A1, 0x00D2, 0x03A3, 0x03A4, 0x03A5, 0x03A6, 0x03A7, 0x03A8, 0x03A9, 0x03AA, 0x03AB, 0x03AC, 0x03AD, 0x03AE, 0x03AF,
    0x03B0, 0x03B1, 0x03B2, 0x03B3, 0x03B4, 0x03B5, 0x03B6, 0x03B7, 0x03B8, 0x03B9, 0x03BA, 0x03BB, 0x03BC, 0x03BD, 0x03BE, 0x03BF,
    0x03C0, 0x03C1, 0x03C2, 0x03C3, 0x03C4, 0x03C5, 0x03C6, 0x03C7, 0x03C8, 0x03C9, 0x03CA, 0x03CB, 0x03CC, 0x03CD, 0x03CE, 0x00FF
];

var WIN1250_HIGH_MAP = [
    0x20AC, 0x0081, 0x201A, 0x0083, 0x201E, 0x2026, 0x2020, 0x2021, 0x0088, 0x2030, 0x0160, 0x2039, 0x015A, 0x0164, 0x017D, 0x0179,
    0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x0098, 0x2122, 0x0161, 0x203A, 0x015B, 0x0165, 0x017E, 0x017A,
    0x00A0, 0x02C7, 0x02D8, 0x0141, 0x00A4, 0x0104, 0x00A6, 0x00A7, 0x00A8, 0x00A9, 0x015E, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x017B,
    0x00B0, 0x00B1, 0x02DB, 0x0142, 0x00B4, 0x00B5, 0x00B6, 0x00B7, 0x00B8, 0x0105, 0x015F, 0x00BB, 0x013D, 0x02DD, 0x013E, 0x017C,
    0x0154, 0x00C1, 0x00C2, 0x0102, 0x00C4, 0x0139, 0x0106, 0x00C7, 0x010C, 0x00C9, 0x0118, 0x00CB, 0x011A, 0x00CD, 0x00CE, 0x010E,
    0x0110, 0x0143, 0x0147, 0x00D3, 0x00D4, 0x0150, 0x00D6, 0x00D7, 0x0158, 0x016E, 0x00DA, 0x0170, 0x00DC, 0x00DD, 0x0162, 0x00DF,
    0x0155, 0x00E1, 0x00E2, 0x0103, 0x00E4, 0x013A, 0x0107, 0x00E7, 0x010D, 0x00E9, 0x0119, 0x00EB, 0x011B, 0x00ED, 0x00EE, 0x010F,
    0x0111, 0x0144, 0x0148, 0x00F3, 0x00F4, 0x0151, 0x00F6, 0x00F7, 0x0159, 0x016F, 0x00FA, 0x0171, 0x00FC, 0x00FD, 0x0163, 0x02D9
];

var WIN1255_HIGH_MAP = [
    0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x008A, 0x2039, 0x008C, 0x008D, 0x008E, 0x008F,
    0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x009A, 0x203A, 0x009C, 0x009D, 0x009E, 0x009F,
    0x00A0, 0x00A1, 0x00A2, 0x00A3, 0x20AA, 0x00A5, 0x00A6, 0x00A7, 0x00A8, 0x00A9, 0x00D7, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x00AF,
    0x00B0, 0x00B1, 0x00B2, 0x00B3, 0x00B4, 0x00B5, 0x00B6, 0x00B7, 0x00B8, 0x00B9, 0x00F7, 0x00BB, 0x00BC, 0x00BD, 0x00BE, 0x00BF,
    0x05B0, 0x05B1, 0x05B2, 0x05B3, 0x05B4, 0x05B5, 0x05B6, 0x05B7, 0x05B8, 0x05B9, 0x00CA, 0x05BB, 0x05BC, 0x05BD, 0x05BE, 0x05BF,
    0x05C0, 0x05C1, 0x05C2, 0x05C3, 0x05F0, 0x05F1, 0x05F2, 0x05F3, 0x05F4, 0x00D9, 0x00DA, 0x00DB, 0x00DC, 0x00DD, 0x00DE, 0x00DF,
    0x05D0, 0x05D1, 0x05D2, 0x05D3, 0x05D4, 0x05D5, 0x05D6, 0x05D7, 0x05D8, 0x05D9, 0x05DA, 0x05DB, 0x05DC, 0x05DD, 0x05DE, 0x05DF,
    0x05E0, 0x05E1, 0x05E2, 0x05E3, 0x05E4, 0x05E5, 0x05E6, 0x05E7, 0x05E8, 0x05E9, 0x05EA, 0x00FB, 0x00FC, 0x200E, 0x200F, 0x00FF
];

var WIN1252_HIGH_MAP = [
    0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008D, 0x017D, 0x008F,
    0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x017E, 0x0178,
    0x00A0, 0x00A1, 0x00A2, 0x00A3, 0x00A4, 0x00A5, 0x00A6, 0x00A7, 0x00A8, 0x00A9, 0x00AA, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x00AF,
    0x00B0, 0x00B1, 0x00B2, 0x00B3, 0x00B4, 0x00B5, 0x00B6, 0x00B7, 0x00B8, 0x00B9, 0x00BA, 0x00BB, 0x00BC, 0x00BD, 0x00BE, 0x00BF,
    0x00C0, 0x00C1, 0x00C2, 0x00C3, 0x00C4, 0x00C5, 0x00C6, 0x00C7, 0x00C8, 0x00C9, 0x00CA, 0x00CB, 0x00CC, 0x00CD, 0x00CE, 0x00CF,
    0x00D0, 0x00D1, 0x00D2, 0x00D3, 0x00D4, 0x00D5, 0x00D6, 0x00D7, 0x00D8, 0x00D9, 0x00DA, 0x00DB, 0x00DC, 0x00DD, 0x00DE, 0x00DF,
    0x00E0, 0x00E1, 0x00E2, 0x00E3, 0x00E4, 0x00E5, 0x00E6, 0x00E7, 0x00E8, 0x00E9, 0x00EA, 0x00EB, 0x00EC, 0x00ED, 0x00EE, 0x00EF,
    0x00F0, 0x00F1, 0x00F2, 0x00F3, 0x00F4, 0x00F5, 0x00F6, 0x00F7, 0x00F8, 0x00F9, 0x00FA, 0x00FB, 0x00FC, 0x00FD, 0x00FE, 0x00FF
];

function decodeSingleByteTable(rawBuf, highMap) {
    var out = '';
    for (var i = 0; i < rawBuf.length; i++) {
        var b = rawBuf[i];
        out += b < 128 ? String.fromCharCode(b) : String.fromCharCode(highMap[b - 128] || b);
    }
    return out;
}

function decodeSubtitleBufferSmart(rawBuf, langHint) {
    if (!rawBuf || !rawBuf.length) {
        return '';
    }
    if (rawBuf.length >= 3 && rawBuf[0] === 0xEF && rawBuf[1] === 0xBB && rawBuf[2] === 0xBF) {
        return String(rawBuf.slice(3).toString('utf8') || '');
    }
    if (rawBuf.length >= 2 && rawBuf[0] === 0xFF && rawBuf[1] === 0xFE) {
        return rawBuf.slice(2).toString('utf16le');
    }
    if (rawBuf.length >= 2 && rawBuf[0] === 0xFE && rawBuf[1] === 0xFF) {
        var swapped = allocBufferZero(rawBuf.length - 2);
        for (var bi = 2; bi + 1 < rawBuf.length; bi += 2) {
            swapped[bi - 2] = rawBuf[bi + 1];
            swapped[bi - 1] = rawBuf[bi];
        }
        return swapped.toString('utf16le');
    }
    var utf8Txt = String(rawBuf.toString('utf8') || '');
    if (utf8Txt.indexOf('\uFFFD') === -1) {
        return utf8Txt;
    }
    var langLow = String(langHint || '').trim().toLowerCase().slice(0, 2);
    if (langLow === 'ar' || langLow === 'fa' || langLow === 'ur') {
        return decodeSingleByteTable(rawBuf, WIN1256_HIGH_MAP);
    }
    if (langLow === 'tr' || langLow === 'az') {
        return decodeSingleByteTable(rawBuf, WIN1254_HIGH_MAP);
    }
    if (langLow === 'ru' || langLow === 'uk' || langLow === 'bg' || langLow === 'sr' || langLow === 'mk' || langLow === 'be') {
        return decodeSingleByteTable(rawBuf, WIN1251_HIGH_MAP);
    }
    if (langLow === 'el' || langLow === 'gr') {
        return decodeSingleByteTable(rawBuf, WIN1253_HIGH_MAP);
    }
    if (langLow === 'pl' || langLow === 'cs' || langLow === 'sk' || langLow === 'hu' || langLow === 'ro' || langLow === 'hr' || langLow === 'sl' || langLow === 'bs' || langLow === 'sq') {
        return decodeSingleByteTable(rawBuf, WIN1250_HIGH_MAP);
    }
    if (langLow === 'he' || langLow === 'iw') {
        return decodeSingleByteTable(rawBuf, WIN1255_HIGH_MAP);
    }
    return decodeSingleByteTable(rawBuf, WIN1252_HIGH_MAP) || String(rawBuf.toString('latin1') || utf8Txt);
}

// --- Feature #4: Background Proxy Catalog Search Index (Zero TV Browser RAM Spike) ---
var catalogSearchIndexStore = {};
var CATALOG_INDEX_MAX_PROFILES = 1;
var CATALOG_INDEX_MAX_ITEMS_PER_KIND = 45000;
var CATALOG_INDEX_DISK_MAX_ITEMS_PER_KIND = 350000;
var CATALOG_PREWARM_MAX_RSS_BYTES = 160 * 1024 * 1024;

function shouldPauseCatalogPrewarmForTvMemory(opts) {
    var o = opts || {};
    var rss = Number(o.rssBytes) || 0;
    var activeLive = Number(o.activeLiveStreams) || 0;
    var force = Boolean(o.force);
    if (rss >= CATALOG_PREWARM_MAX_RSS_BYTES) {
        return { pause: true, reason: 'memory_limit' };
    }
    if (!force && activeLive > 0) {
        return { pause: true, reason: 'active_live_stream' };
    }
    return { pause: false, reason: '' };
}

function getCatalogDiskIndexPath(profileId, kind) {
    var safeProf = String(profileId || 'default').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || 'default';
    var safeKind = String(kind || 'vod').replace(/[^a-z]/g, '') || 'vod';
    return path.join(CATALOG_CACHE_DIR, 'vortixtv_idx_' + safeProf + '_' + safeKind + '.tsv');
}

function getCatalogDiskMetaPath(profileId, kind) {
    return getCatalogDiskIndexPath(profileId, kind) + '.meta.json';
}

var CATALOG_DISK_META_TTL_MS = 6 * 3600 * 1000;

function writeCatalogDiskMeta(profileId, kind, sig, count, complete) {
    if (!complete || !sig || !(count > 0)) return;
    try {
        ensureDirSyncSafe(CATALOG_CACHE_DIR);
        var metaPath = getCatalogDiskMetaPath(profileId, kind);
        var tmpPath = metaPath + '.tmp';
        fs.writeFileSync(tmpPath, JSON.stringify({
            sig: String(sig),
            count: Number(count) || 0,
            complete: true,
            updatedAt: Date.now()
        }), 'utf8');
        fs.renameSync(tmpPath, metaPath);
    } catch (eMetaW) {}
}

function tryHydrateBucketKindFromDisk(bucket, profileId, kind, expectedSig) {
    if (!bucket || !expectedSig) return false;
    if (bucket[kind + 'Done'] && !bucket[kind + 'Partial'] && getBucketKindCount(bucket, kind) > 0) {
        return true;
    }
    var diskPath = getCatalogDiskIndexPath(profileId, kind);
    var metaPath = getCatalogDiskMetaPath(profileId, kind);
    try {
        if (!fs.existsSync(metaPath) || !fs.existsSync(diskPath)) {
            return false;
        }
        var raw = fs.readFileSync(metaPath, 'utf8');
        var meta = JSON.parse(raw || '{}');
        if (!meta || !meta.complete || String(meta.sig || '') !== String(expectedSig)) {
            return false;
        }
        var age = Date.now() - (Number(meta.updatedAt) || 0);
        if (age < 0 || age > CATALOG_DISK_META_TTL_MS) {
            return false;
        }
        var cnt = Number(meta.count) || 0;
        if (cnt <= 0) return false;
        bucket.sig = String(expectedSig);
        bucket[kind] = [];
        bucket[kind + 'DiskPath'] = diskPath;
        bucket[kind + 'Count'] = cnt;
        bucket[kind + 'Done'] = true;
        bucket[kind + 'Partial'] = false;
        if (!bucket.updatedAt || Number(meta.updatedAt) > bucket.updatedAt) {
            bucket.updatedAt = Number(meta.updatedAt) || Date.now();
        }
        if (bucket.status === 'idle') {
            bucket.status = 'ready';
        }
        return true;
    } catch (eMetaR) {
        return false;
    }
}

function clearBucketKindDiskFile(bucket, kind, profileId) {
    if (!bucket) return;
    var pKey = kind + 'DiskPath';
    var oldPath = bucket[pKey];
    bucket[pKey] = '';
    bucket[kind + 'Count'] = 0;
    if (oldPath) {
        try {
            if (fs.existsSync(oldPath)) {
                fs.unlinkSync(oldPath);
            }
        } catch (eUnl) {}
        try {
            var oldMeta = oldPath + '.meta.json';
            if (fs.existsSync(oldMeta)) {
                fs.unlinkSync(oldMeta);
            }
        } catch (eUnlM) {}
    } else if (profileId) {
        try {
            var pMeta = getCatalogDiskMetaPath(profileId, kind);
            if (fs.existsSync(pMeta)) {
                fs.unlinkSync(pMeta);
            }
        } catch (eUnlM2) {}
    }
}

function sanitizeTsvField(val) {
    if (val === undefined || val === null) return '';
    return String(val).replace(/[\t\r\n]+/g, ' ').trim();
}

function serializeCompactIndexRow(entry, kind) {
    if (!entry) return '';
    if (kind === 'vod') {
        return [
            sanitizeTsvField(entry.id),
            sanitizeTsvField(entry.n),
            sanitizeTsvField(entry.y),
            sanitizeTsvField(entry.c),
            sanitizeTsvField(entry.ext || 'mp4'),
            sanitizeTsvField(entry.r),
            String(Number(entry.ad || 0) || 0),
            String(Number(entry.adlt || 0) ? 1 : 0),
            sanitizeTsvField(entry.p)
        ].join('\t');
    }
    if (kind === 'series') {
        return [
            sanitizeTsvField(entry.id),
            sanitizeTsvField(entry.n),
            sanitizeTsvField(entry.y),
            sanitizeTsvField(entry.c),
            sanitizeTsvField(entry.r),
            sanitizeTsvField(entry.g),
            String(Number(entry.adlt || 0) ? 1 : 0),
            sanitizeTsvField(entry.p)
        ].join('\t');
    }
    if (kind === 'live') {
        return [
            sanitizeTsvField(entry.id),
            sanitizeTsvField(entry.n),
            sanitizeTsvField(entry.num),
            sanitizeTsvField(entry.c),
            String(Number(entry.adlt || 0) ? 1 : 0),
            sanitizeTsvField(entry.p)
        ].join('\t');
    }
    return '';
}

function parseCompactIndexRow(line, kind) {
    if (!line) return null;
    var cols = line.split('\t');
    if (cols.length < 4) return null;
    var rawName = cols[1] || '';
    if (!rawName) return null;
    var nameLow = rawName.toLowerCase();
    var nameNorm = normalizeProxySearchText(rawName);
    if (kind === 'vod') {
        return {
            id: cols[0] || '',
            n: rawName,
            nl: nameLow,
            nn: nameNorm,
            y: cols[2] || '',
            c: cols[3] || '',
            ext: cols[4] || 'mp4',
            r: cols[5] || '',
            ad: Number(cols[6] || 0) || 0,
            adlt: cols[7] === '1' ? 1 : 0,
            p: cols[8] || ''
        };
    }
    if (kind === 'series') {
        return {
            id: cols[0] || '',
            n: rawName,
            nl: nameLow,
            nn: nameNorm,
            y: cols[2] || '',
            c: cols[3] || '',
            r: cols[4] || '',
            g: cols[5] || '',
            adlt: cols[6] === '1' ? 1 : 0,
            p: cols[7] || ''
        };
    }
    if (kind === 'live') {
        return {
            id: cols[0] || '',
            n: rawName,
            nl: nameLow,
            nn: nameNorm,
            num: cols[2] || '',
            c: cols[3] || '',
            adlt: cols[4] === '1' ? 1 : 0,
            p: cols[5] || ''
        };
    }
    return null;
}

function getBucketKindCount(bucket, kind) {
    if (!bucket) return 0;
    if (bucket[kind + 'DiskPath']) {
        return Number(bucket[kind + 'Count'] || 0);
    }
    return Array.isArray(bucket[kind]) ? bucket[kind].length : 0;
}

function getOrCreateCatalogIndexBucket(profileId) {
    var key = String(profileId || 'default').trim() || 'default';
    if (!catalogSearchIndexStore[key]) {
        var existingKeys = Object.keys(catalogSearchIndexStore);
        if (existingKeys.length >= CATALOG_INDEX_MAX_PROFILES) {
            var oldestKey = existingKeys[0];
            var oldestTs = (catalogSearchIndexStore[oldestKey] && catalogSearchIndexStore[oldestKey].updatedAt) || 0;
            for (var k = 1; k < existingKeys.length; k++) {
                var ts = (catalogSearchIndexStore[existingKeys[k]] && catalogSearchIndexStore[existingKeys[k]].updatedAt) || 0;
                if (ts < oldestTs) {
                    oldestTs = ts;
                    oldestKey = existingKeys[k];
                }
            }
            if (oldestKey && oldestKey !== key) {
                clearBucketKindDiskFile(catalogSearchIndexStore[oldestKey], 'vod');
                clearBucketKindDiskFile(catalogSearchIndexStore[oldestKey], 'series');
                clearBucketKindDiskFile(catalogSearchIndexStore[oldestKey], 'live');
                delete catalogSearchIndexStore[oldestKey];
            }
        }
        catalogSearchIndexStore[key] = {
            sig: '',
            status: 'idle',
            vod: [],
            series: [],
            live: [],
            vodDiskPath: '',
            seriesDiskPath: '',
            liveDiskPath: '',
            vodCount: 0,
            seriesCount: 0,
            liveCount: 0,
            vodDone: false,
            seriesDone: false,
            liveDone: false,
            vodPartial: false,
            seriesPartial: false,
            livePartial: false,
            updatedAt: 0,
            error: ''
        };
    }
    return catalogSearchIndexStore[key];
}

var PROXY_LATIN_FOLD_MAP = {
    '\u00e0': 'a', '\u00e1': 'a', '\u00e2': 'a', '\u00e3': 'a', '\u00e4': 'a', '\u00e5': 'a', '\u00e6': 'ae',
    '\u00e7': 'c', '\u00e8': 'e', '\u00e9': 'e', '\u00ea': 'e', '\u00eb': 'e',
    '\u00ec': 'i', '\u00ed': 'i', '\u00ee': 'i', '\u00ef': 'i', '\u00f0': 'd', '\u00f1': 'n',
    '\u00f2': 'o', '\u00f3': 'o', '\u00f4': 'o', '\u00f5': 'o', '\u00f6': 'o', '\u00f8': 'o',
    '\u00f9': 'u', '\u00fa': 'u', '\u00fb': 'u', '\u00fc': 'u', '\u00fd': 'y', '\u00ff': 'y',
    '\u00df': 'ss', '\u0101': 'a', '\u0103': 'a', '\u0105': 'a', '\u0107': 'c', '\u010d': 'c',
    '\u010f': 'd', '\u0111': 'd', '\u0113': 'e', '\u0119': 'e', '\u011b': 'e', '\u011f': 'g',
    '\u012b': 'i', '\u0131': 'i', '\u0142': 'l', '\u0144': 'n', '\u0148': 'n', '\u014d': 'o',
    '\u0151': 'o', '\u0153': 'oe', '\u0155': 'r', '\u0159': 'r', '\u015b': 's', '\u015f': 's',
    '\u0161': 's', '\u0163': 't', '\u0165': 't', '\u016b': 'u', '\u016f': 'u', '\u0171': 'u',
    '\u017a': 'z', '\u017c': 'z', '\u017e': 'z'
};
var PROXY_FAST_FOLD_RE = /[\u00e0-\u00ff\u0101\u0103\u0105\u0107\u010d\u010f\u0111\u0113\u0119\u011b\u011f\u012b\u0131\u0142\u0144\u0148\u014d\u0151\u0153\u0155\u0159\u015b\u015f\u0161\u0163\u0165\u016b\u016f\u0171\u017a\u017c\u017e]/g;
var PROXY_NEEDS_NFD_RE = /[\u0180-\u04ff\u1e00-\u1eff]/;

function foldProxyLatinDiacriticsFast(s) {
    if (!s) return '';
    var out = s.replace(PROXY_FAST_FOLD_RE, function(ch) {
        return PROXY_LATIN_FOLD_MAP[ch] || ch;
    });
    if (PROXY_NEEDS_NFD_RE.test(out) && typeof out.normalize === 'function') {
        out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    return out;
}

function normalizeProxySearchText(str) {
    var s = String(str || '').toLowerCase();
    if (/[\u00c0-\u04ff\u1e00-\u1eff]/.test(s)) {
        s = foldProxyLatinDiacriticsFast(s);
    }
    return s
        .replace(/[\u2013\u2014\-_|/:.,!?()\[\]{}'"•]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeCatalogIndexEntry(r, kind) {
    if (!r || typeof r !== 'object') return null;
    var rawName = String(r.name || r.title || '').trim();
    if (!rawName) return null;
    var nameLow = rawName.toLowerCase();
    var nameNorm = normalizeProxySearchText(rawName);
    var isAdlt = (String(r.is_adult) === '1' || String(r.censored) === '1') ? 1 : 0;
    if (kind === 'vod') {
        var vId = String(r.stream_id !== undefined ? r.stream_id : (r.id !== undefined ? r.id : '')).trim();
        if (!vId) return null;
        var yearVal = String(r.year || '').trim();
        if (!yearVal) {
            var ym = rawName.match(/\((19\d{2}|20\d{2})\)/);
            if (ym) yearVal = ym[1];
        }
        return {
            id: vId,
            n: rawName,
            nl: nameLow,
            nn: nameNorm,
            y: yearVal,
            p: String(r.stream_icon || r.logo || r.poster || ''),
            c: String(r.category_id || r.catId || ''),
            ext: String(r.container_extension || 'mp4'),
            r: String(r.rating || r.rating_5based || ''),
            ad: Number(r.added || 0) || 0,
            adlt: isAdlt
        };
    }
    if (kind === 'series') {
        var sId = String(r.series_id !== undefined ? r.series_id : (r.id !== undefined ? r.id : '')).trim();
        if (!sId) return null;
        var sYear = String(r.year || (r.releaseDate ? String(r.releaseDate).slice(0, 4) : '') || '').trim();
        return {
            id: sId,
            n: rawName,
            nl: nameLow,
            nn: nameNorm,
            y: sYear,
            p: String(r.cover || r.logo || r.poster || ''),
            c: String(r.category_id || r.catId || ''),
            r: String(r.rating || r.rating_5based || ''),
            g: String(r.genre || ''),
            adlt: isAdlt
        };
    }
    if (kind === 'live') {
        var lId = String(r.stream_id !== undefined ? r.stream_id : (r.id !== undefined ? r.id : '')).trim();
        if (!lId) return null;
        return {
            id: lId,
            n: rawName,
            nl: nameLow,
            nn: nameNorm,
            num: String(r.num || ''),
            p: String(r.stream_icon || r.logo || ''),
            c: String(r.category_id || r.catId || ''),
            adlt: isAdlt
        };
    }
    return null;
}

function createStreamingJsonArrayObjectParser(onObject) {
    var decoder = new StringDecoder('utf8');
    var inString = false;
    var escaped = false;
    var braceDepth = 0;
    var objParts = [];
    var objBytes = 0;
    var MAX_SINGLE_OBJ_CHARS = 262144;
    var MAX_BATCH_OBJS = 192;
    var MAX_BATCH_CHARS = 262144;

    function emitSingleRawJson(rawJson) {
        if (!rawJson || rawJson.length > MAX_SINGLE_OBJ_CHARS) return;
        try {
            var parsed = JSON.parse(rawJson);
            if (parsed && typeof parsed === 'object') {
                onObject(parsed);
            }
        } catch (eObj) {}
    }

    function flushBatch(text, batchStarts, batchEnds, batchStartIdx, batchEndIdx) {
        var count = batchStarts.length;
        if (count === 0) return;
        if (count === 1) {
            emitSingleRawJson(text.slice(batchStarts[0], batchEnds[0]));
        } else {
            try {
                var arr = JSON.parse('[' + text.slice(batchStartIdx, batchEndIdx) + ']');
                if (Array.isArray(arr)) {
                    for (var bi = 0; bi < arr.length; bi++) {
                        var item = arr[bi];
                        if (item && typeof item === 'object') {
                            onObject(item);
                        }
                    }
                    batchStarts.length = 0;
                    batchEnds.length = 0;
                    return;
                }
            } catch (eBatch) {}
            // Exact per-object fallback when a chunk contains NDJSON (missing commas) or a malformed object
            for (var fi = 0; fi < count; fi++) {
                emitSingleRawJson(text.slice(batchStarts[fi], batchEnds[fi]));
            }
        }
        batchStarts.length = 0;
        batchEnds.length = 0;
    }

    function processText(text) {
        if (!text) return;
        var len = text.length;
        var sliceStart = (braceDepth > 0) ? 0 : -1;
        var batchStarts = [];
        var batchEnds = [];
        var batchStartIdx = -1;
        var batchEndIdx = -1;
        var canChainBatch = false;
        var i = 0;

        while (i < len) {
            if (inString) {
                if (escaped) {
                    escaped = false;
                    i++;
                    continue;
                }
                var qPos = text.indexOf('"', i);
                if (qPos === -1) {
                    // String spans end of chunk; check trailing backslash parity
                    var bsTrail = 0;
                    var tb = len - 1;
                    while (tb >= i && text.charCodeAt(tb) === 92) {
                        bsTrail++;
                        tb--;
                    }
                    escaped = ((bsTrail & 1) === 1);
                    break;
                }
                // Check if quote is escaped (fast path: previous char is not backslash)
                if (qPos > i && text.charCodeAt(qPos - 1) === 92) {
                    var bsCount = 0;
                    var bp = qPos - 1;
                    while (bp >= i && text.charCodeAt(bp) === 92) {
                        bsCount++;
                        bp--;
                    }
                    if ((bsCount & 1) === 1) {
                        i = qPos + 1;
                        continue;
                    }
                }
                inString = false;
                i = qPos + 1;
                continue;
            }

            if (braceDepth === 0) {
                var nextOpen = text.indexOf('{', i);
                if (nextOpen === -1) {
                    break;
                }
                // Check if we can chain onto the active in-chunk batch (only whitespace + single comma between objects)
                if (canChainBatch && batchStarts.length > 0) {
                    var sawComma = false;
                    var gapValid = true;
                    for (var g = batchEndIdx; g < nextOpen; g++) {
                        var gc = text.charCodeAt(g);
                        if (gc === 44) { // ','
                            if (sawComma) { gapValid = false; break; }
                            sawComma = true;
                        } else if (gc !== 32 && gc !== 10 && gc !== 13 && gc !== 9) {
                            gapValid = false;
                            break;
                        }
                    }
                    if (!gapValid || !sawComma || batchStarts.length >= MAX_BATCH_OBJS || (nextOpen - batchStartIdx) >= MAX_BATCH_CHARS) {
                        flushBatch(text, batchStarts, batchEnds, batchStartIdx, batchEndIdx);
                        batchStartIdx = -1;
                        batchEndIdx = -1;
                        canChainBatch = false;
                    }
                }
                sliceStart = nextOpen;
                objParts.length = 0;
                objBytes = 0;
                braceDepth = 1;
                i = nextOpen + 1;
                continue;
            }

            var code = text.charCodeAt(i);
            if (code === 34) { // "
                inString = true;
                i++;
                continue;
            }
            if (code === 123) { // {
                braceDepth++;
                i++;
                continue;
            }
            if (code === 125) { // }
                braceDepth--;
                if (braceDepth === 0 && sliceStart !== -1) {
                    var objEnd = i + 1;
                    if (objParts.length > 0) {
                        if (batchStarts.length > 0) {
                            flushBatch(text, batchStarts, batchEnds, batchStartIdx, batchEndIdx);
                            batchStartIdx = -1;
                            batchEndIdx = -1;
                            canChainBatch = false;
                        }
                        var tail = text.slice(sliceStart, objEnd);
                        var rawJson = objParts.join('') + tail;
                        objParts.length = 0;
                        objBytes = 0;
                        sliceStart = -1;
                        emitSingleRawJson(rawJson);
                    } else {
                        var objLen = objEnd - sliceStart;
                        if (objLen <= MAX_SINGLE_OBJ_CHARS) {
                            if (batchStarts.length === 0) {
                                batchStartIdx = sliceStart;
                            }
                            batchStarts.push(sliceStart);
                            batchEnds.push(objEnd);
                            batchEndIdx = objEnd;
                            canChainBatch = true;
                        } else if (batchStarts.length > 0) {
                            flushBatch(text, batchStarts, batchEnds, batchStartIdx, batchEndIdx);
                            batchStartIdx = -1;
                            batchEndIdx = -1;
                            canChainBatch = false;
                        }
                        sliceStart = -1;
                    }
                }
                i++;
                continue;
            }
            i++;
        }

        if (batchStarts.length > 0) {
            flushBatch(text, batchStarts, batchEnds, batchStartIdx, batchEndIdx);
        }

        if (braceDepth > 0 && sliceStart !== -1) {
            var rem = text.slice(sliceStart);
            objBytes += rem.length;
            if (objBytes <= MAX_SINGLE_OBJ_CHARS) {
                objParts.push(rem);
            } else {
                objParts.length = 0;
            }
        }
    }

    return {
        write: function(chunk) {
            if (chunk === null || chunk === undefined) return;
            var str = Buffer.isBuffer(chunk) ? decoder.write(chunk) : String(chunk);
            processText(str);
        },
        end: function() {
            var rem = decoder.end();
            if (rem) {
                processText(rem);
            }
        }
    };
}

var activeCatalogPrewarmSeq = 0;
var activeCatalogPrewarmAbortFn = null;
var activeCatalogPrewarmNextTimer = null;
var activeCatalogPrewarmProfileId = '';

function cancelActiveCatalogPrewarm(targetProfileId) {
    var filterPid = String(targetProfileId || '').trim();
    if (filterPid && activeCatalogPrewarmProfileId && activeCatalogPrewarmProfileId !== filterPid) {
        return false;
    }
    var hadActive = Boolean(activeCatalogPrewarmAbortFn || activeCatalogPrewarmNextTimer);
    activeCatalogPrewarmSeq++;
    if (activeCatalogPrewarmNextTimer) {
        clearTimeout(activeCatalogPrewarmNextTimer);
        activeCatalogPrewarmNextTimer = null;
    }
    if (typeof activeCatalogPrewarmAbortFn === 'function') {
        var abortFn = activeCatalogPrewarmAbortFn;
        activeCatalogPrewarmAbortFn = null;
        try { abortFn(); } catch (eCanc) {}
    }
    if (activeCatalogPrewarmProfileId) {
        var b = catalogSearchIndexStore[activeCatalogPrewarmProfileId];
        if (b && b.status === 'warming') {
            var bothComplete = Boolean(b.vodDone && !b.vodPartial && b.seriesDone && !b.seriesPartial);
            var hasAnyItems = (getBucketKindCount(b, 'vod') > 0 || getBucketKindCount(b, 'series') > 0);
            b.status = bothComplete ? 'ready' : (hasAnyItems ? 'incomplete' : 'idle');
        }
    }
    activeCatalogPrewarmProfileId = '';
    return hadActive;
}

function streamFetchAndIndexXtreamCatalog(targetUrl, profileId, kind, sig, userAgent, onDone, redirectDepth, prewarmSeq, startOnDisk) {
    var depth = redirectDepth || 0;
    var seqToken = (typeof prewarmSeq === 'number') ? prewarmSeq : activeCatalogPrewarmSeq;
    var doneCalled = false;
    var idleTimer = null;
    var hardTimer = null;
    var reqObj = null;
    var bucket = getOrCreateCatalogIndexBucket(profileId);
    var collected = [];
    var totalCount = 0;
    var rawBytes = 0;
    var MAX_STREAM_RAW_BYTES = 320 * 1024 * 1024; // 320 MB streamed safely via disk-spill compact TSV
    var spilledToDisk = false;
    var diskSpillFailed = false;
    var diskPath = '';
    var diskStream = null;
    var diskWriteBuf = [];
    var forceDiskStart = Boolean(startOnDisk);

    function flushDiskWriteBuf() {
        if (!diskStream || diskWriteBuf.length === 0) return;
        try {
            diskStream.write(diskWriteBuf.join('\n') + '\n');
        } catch (eFlushW) {
            diskSpillFailed = true;
        }
        diskWriteBuf.length = 0;
    }

    function spillCollectedToDisk() {
        if (spilledToDisk || diskSpillFailed) return spilledToDisk;
        try {
            ensureDirSyncSafe(CATALOG_CACHE_DIR);
            diskPath = getCatalogDiskIndexPath(profileId, kind);
            diskStream = fs.createWriteStream(diskPath, { encoding: 'utf8', flags: 'w' });
            diskStream.on('error', function() {
                diskSpillFailed = true;
            });
            var lines = [];
            for (var si = 0; si < collected.length; si++) {
                var rowLine = serializeCompactIndexRow(collected[si], kind);
                if (rowLine) lines.push(rowLine);
                if (lines.length >= 1000) {
                    diskStream.write(lines.join('\n') + '\n');
                    lines.length = 0;
                }
            }
            if (lines.length > 0) {
                diskStream.write(lines.join('\n') + '\n');
                lines.length = 0;
            }
            // Immediately release all in-memory objects so TV RAM stays flat!
            collected.length = 0;
            spilledToDisk = true;
            if (!sig || !bucket.sig || bucket.sig === sig) {
                bucket[kind] = [];
                bucket[kind + 'DiskPath'] = diskPath;
                bucket[kind + 'Count'] = totalCount;
                bucket.updatedAt = Date.now();
            }
            return true;
        } catch (eSpill) {
            diskSpillFailed = true;
            diskPath = '';
            diskStream = null;
            return false;
        }
    }

    function myAbortFn() {
        finish(new Error('Cancelled'), totalCount, true, true);
    }

    function finalizeBucketAndCallback(err, count, wasPartial, wasCancelled) {
        var isPartialDone = Boolean(wasPartial || err);
        if (totalCount > 0 && (!sig || !bucket.sig || bucket.sig === sig)) {
            if (spilledToDisk && diskPath) {
                bucket[kind] = [];
                bucket[kind + 'DiskPath'] = diskPath;
                bucket[kind + 'Count'] = totalCount;
                if (!isPartialDone && !wasCancelled && sig) {
                    writeCatalogDiskMeta(profileId, kind, sig, totalCount, true);
                }
            } else {
                bucket[kind] = collected;
                bucket[kind + 'DiskPath'] = '';
                bucket[kind + 'Count'] = collected.length;
            }
            bucket.updatedAt = Date.now();
        }
        if (kind === 'vod') {
            bucket.vodDone = !wasCancelled;
            bucket.vodPartial = isPartialDone;
        }
        if (kind === 'series') {
            bucket.seriesDone = !wasCancelled;
            bucket.seriesPartial = isPartialDone;
        }
        if (typeof onDone === 'function') {
            onDone(err, count || totalCount);
        }
    }

    function finish(err, count, wasPartial, wasCancelled) {
        if (doneCalled) return;
        doneCalled = true;
        if (activeCatalogPrewarmAbortFn === myAbortFn) {
            activeCatalogPrewarmAbortFn = null;
        }
        if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
        if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
        if (reqObj) {
            try { reqObj.abort(); } catch (eAb) {}
            reqObj = null;
        }
        if (spilledToDisk && diskStream) {
            flushDiskWriteBuf();
            var sRef = diskStream;
            diskStream = null;
            var finalized = false;
            var doneOnce = function() {
                if (finalized) return;
                finalized = true;
                finalizeBucketAndCallback(err, count, wasPartial, wasCancelled);
            };
            var safetyTimer = setTimeout(doneOnce, 2000);
            try {
                sRef.once('finish', function() {
                    clearTimeout(safetyTimer);
                    doneOnce();
                });
                sRef.once('error', function() {
                    clearTimeout(safetyTimer);
                    doneOnce();
                });
                sRef.end();
            } catch (eEndS) {
                clearTimeout(safetyTimer);
                doneOnce();
            }
            return;
        }
        finalizeBucketAndCallback(err, count, wasPartial, wasCancelled);
    }

    if (seqToken !== activeCatalogPrewarmSeq) {
        finish(new Error('Cancelled'), 0, true, true);
        return;
    }
    activeCatalogPrewarmAbortFn = myAbortFn;

    var parsedTarget = null;
    try {
        parsedTarget = url.parse(targetUrl);
    } catch (eU) {
        finish(new Error('Invalid URL'), 0);
        return;
    }
    var isHttps = parsedTarget.protocol === 'https:';
    var lib = isHttps ? https : http;
    var reqOpts = {
        hostname: parsedTarget.hostname,
        port: parsedTarget.port || (isHttps ? 443 : 80),
        path: parsedTarget.path || '/',
        method: 'GET',
        headers: {
            'User-Agent': userAgent || VLC_UA,
            'Accept': 'application/json, */*',
            'Accept-Encoding': 'gzip, deflate'
        },
        rejectUnauthorized: false
    };

    function armIdleTimer() {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(function() {
            finish(new Error('Catalog stream idle timeout'), totalCount);
        }, 25000);
    }
    armIdleTimer();
    hardTimer = setTimeout(function() {
        finish(null, totalCount, true);
    }, 180000);

    reqObj = lib.request(reqOpts, function(upRes) {
        if (doneCalled || seqToken !== activeCatalogPrewarmSeq) {
            try { upRes.resume(); } catch (eRCanc) {}
            finish(new Error('Cancelled'), totalCount, true, true);
            return;
        }
        armIdleTimer();
        var status = upRes.statusCode || 0;
        if ((status === 301 || status === 302 || status === 303 || status === 307 || status === 308) && upRes.headers && upRes.headers.location && depth < 3) {
            var nextUrl = url.resolve(targetUrl, upRes.headers.location);
            try { upRes.resume(); } catch (eR) {}
            if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
            if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
            if (activeCatalogPrewarmAbortFn === myAbortFn) {
                activeCatalogPrewarmAbortFn = null;
            }
            reqObj = null;
            doneCalled = true;
            streamFetchAndIndexXtreamCatalog(nextUrl, profileId, kind, sig, userAgent, onDone, depth + 1, seqToken, forceDiskStart);
            return;
        }
        if (status < 200 || status >= 400) {
            try { upRes.resume(); } catch (eR2) {}
            finish(new Error('HTTP ' + status), 0);
            return;
        }
        var enc = String((upRes.headers && upRes.headers['content-encoding']) || '').toLowerCase();
        var readStream = upRes;
        if (enc.indexOf('gzip') !== -1) {
            readStream = upRes.pipe(zlib.createGunzip());
        } else if (enc.indexOf('deflate') !== -1) {
            readStream = upRes.pipe(zlib.createInflate());
        }
        var parser = createStreamingJsonArrayObjectParser(function(obj) {
            var itemLimit = spilledToDisk ? CATALOG_INDEX_DISK_MAX_ITEMS_PER_KIND : (diskSpillFailed ? CATALOG_INDEX_MAX_ITEMS_PER_KIND : CATALOG_INDEX_DISK_MAX_ITEMS_PER_KIND);
            if (doneCalled || seqToken !== activeCatalogPrewarmSeq || totalCount >= itemLimit) {
                return;
            }
            var norm = normalizeCatalogIndexEntry(obj, kind);
            if (!norm) return;
            totalCount++;
            if (!spilledToDisk && forceDiskStart && !diskSpillFailed) {
                spillCollectedToDisk();
            }
            if (!spilledToDisk) {
                collected.push(norm);
                if (collected.length >= CATALOG_INDEX_MAX_ITEMS_PER_KIND && !diskSpillFailed) {
                    spillCollectedToDisk();
                } else if (collected.length === 250 || collected.length === 1000 || (collected.length % 2000) === 0) {
                    if (!sig || !bucket.sig || bucket.sig === sig) {
                        bucket[kind] = collected;
                        bucket[kind + 'Count'] = totalCount;
                        bucket.updatedAt = Date.now();
                    }
                    try {
                        var memNow = (process && typeof process.memoryUsage === 'function') ? process.memoryUsage() : null;
                        var rssNow = memNow ? memNow.rss : 0;
                        // Spill proactively to disk before hitting TV RSS ceiling so streaming never truncates!
                        if (rssNow >= Math.floor(CATALOG_PREWARM_MAX_RSS_BYTES * 0.78) && !diskSpillFailed) {
                            spillCollectedToDisk();
                        } else if (diskSpillFailed) {
                            var memCheck = shouldPauseCatalogPrewarmForTvMemory({
                                rssBytes: rssNow,
                                activeLiveStreams: activeLiveStreamAbortFns.length,
                                force: true
                            });
                            if (memCheck.pause) {
                                finish(null, totalCount, true);
                            }
                        }
                    } catch (eMemChk) {}
                }
            } else {
                var tsvLine = serializeCompactIndexRow(norm, kind);
                if (tsvLine) {
                    diskWriteBuf.push(tsvLine);
                    if (diskWriteBuf.length >= 256) {
                        flushDiskWriteBuf();
                    }
                }
                if ((totalCount % 3000) === 0) {
                    flushDiskWriteBuf();
                    if (!sig || !bucket.sig || bucket.sig === sig) {
                        bucket[kind + 'Count'] = totalCount;
                        bucket.updatedAt = Date.now();
                    }
                }
            }
        });
        readStream.on('data', function(chunk) {
            if (doneCalled) return;
            if (seqToken !== activeCatalogPrewarmSeq) {
                finish(new Error('Cancelled'), totalCount, true, true);
                return;
            }
            armIdleTimer();
            rawBytes += chunk.length;
            parser.write(chunk);
            var activeCap = (!spilledToDisk && diskSpillFailed) ? CATALOG_INDEX_MAX_ITEMS_PER_KIND : CATALOG_INDEX_DISK_MAX_ITEMS_PER_KIND;
            if (rawBytes >= MAX_STREAM_RAW_BYTES || totalCount >= activeCap) {
                finish(null, totalCount, true);
            }
        });
        readStream.on('end', function() {
            if (doneCalled) return;
            parser.end();
            var activeCapEnd = (!spilledToDisk && diskSpillFailed) ? CATALOG_INDEX_MAX_ITEMS_PER_KIND : CATALOG_INDEX_DISK_MAX_ITEMS_PER_KIND;
            finish(null, totalCount, totalCount >= activeCapEnd);
        });
        readStream.on('error', function(eRead) {
            finish(eRead, totalCount);
        });
    });
    reqObj.on('error', function(eReq) {
        finish(eReq, totalCount);
    });
    reqObj.end();
}

function indexProxyCatalogItems(profileId, kind, rawRows, sig) {
    var bucket = getOrCreateCatalogIndexBucket(profileId);
    if (sig && bucket.sig && bucket.sig !== sig) {
        bucket.vod = [];
        bucket.series = [];
        bucket.live = [];
        clearBucketKindDiskFile(bucket, 'vod');
        clearBucketKindDiskFile(bucket, 'series');
        clearBucketKindDiskFile(bucket, 'live');
        bucket.vodDone = false;
        bucket.seriesDone = false;
        bucket.liveDone = false;
        bucket.vodPartial = false;
        bucket.seriesPartial = false;
        bucket.livePartial = false;
    }
    if (sig) {
        bucket.sig = String(sig);
    }
    var arr = Array.isArray(rawRows) ? rawRows : [];
    var useDisk = (arr.length > CATALOG_INDEX_MAX_ITEMS_PER_KIND) && (kind === 'vod' || kind === 'series' || kind === 'live');
    var indexedCount = 0;
    var wasTruncated = false;

    if (useDisk) {
        try {
            ensureDirSyncSafe(CATALOG_CACHE_DIR);
            var dPath = getCatalogDiskIndexPath(profileId, kind);
            var maxDiskLen = Math.min(arr.length, CATALOG_INDEX_DISK_MAX_ITEMS_PER_KIND);
            var fd = fs.openSync(dPath, 'w');
            var chunkLines = [];
            for (var di = 0; di < maxDiskLen; di++) {
                var dNorm = normalizeCatalogIndexEntry(arr[di], kind);
                if (dNorm) {
                    var dLine = serializeCompactIndexRow(dNorm, kind);
                    if (dLine) {
                        chunkLines.push(dLine);
                        indexedCount++;
                    }
                    if (chunkLines.length >= 2000) {
                        fs.writeSync(fd, chunkLines.join('\n') + '\n', null, 'utf8');
                        chunkLines.length = 0;
                    }
                }
            }
            if (chunkLines.length > 0) {
                fs.writeSync(fd, chunkLines.join('\n') + '\n', null, 'utf8');
                chunkLines.length = 0;
            }
            fs.closeSync(fd);
            bucket[kind] = [];
            bucket[kind + 'DiskPath'] = dPath;
            bucket[kind + 'Count'] = indexedCount;
            wasTruncated = arr.length > CATALOG_INDEX_DISK_MAX_ITEMS_PER_KIND;
            if (!wasTruncated && sig && indexedCount > 0) {
                writeCatalogDiskMeta(profileId, kind, sig, indexedCount, true);
            }
        } catch (eDiskIdx) {
            useDisk = false;
            indexedCount = 0;
        }
    }

    if (!useDisk) {
        clearBucketKindDiskFile(bucket, kind);
        var out = [];
        var maxLen = Math.min(arr.length, CATALOG_INDEX_MAX_ITEMS_PER_KIND);
        for (var i = 0; i < maxLen; i++) {
            var norm = normalizeCatalogIndexEntry(arr[i], kind);
            if (norm) {
                out.push(norm);
            }
        }
        indexedCount = out.length;
        wasTruncated = arr.length > CATALOG_INDEX_MAX_ITEMS_PER_KIND;
        if (kind === 'vod' || kind === 'series' || kind === 'live') {
            bucket[kind] = out;
            bucket[kind + 'Count'] = out.length;
        }
    }

    if (kind === 'vod') {
        bucket.vodDone = true;
        bucket.vodPartial = wasTruncated;
    }
    if (kind === 'series') {
        bucket.seriesDone = true;
        bucket.seriesPartial = wasTruncated;
    }
    if (kind === 'live') {
        bucket.liveDone = true;
        bucket.livePartial = wasTruncated;
    }
    bucket.updatedAt = Date.now();
    if (getBucketKindCount(bucket, 'vod') > 0 || getBucketKindCount(bucket, 'series') > 0 || getBucketKindCount(bucket, 'live') > 0) {
        bucket.status = 'ready';
    }
    return {
        ok: true,
        profileId: String(profileId || 'default'),
        kind: kind,
        indexed: indexedCount,
        diskBacked: Boolean(useDisk),
        counts: {
            vod: getBucketKindCount(bucket, 'vod'),
            series: getBucketKindCount(bucket, 'series'),
            live: getBucketKindCount(bucket, 'live')
        }
    };
}

function matchesProxyCompactAtWordBoundary(hayRaw, hayNorm, qCompact) {
    if (!qCompact || qCompact.length < 4) {
        return false;
    }
    if (hayRaw) {
        var joinStripped = String(hayRaw).replace(/[-'._\u2019]+/g, '');
        var ji = joinStripped.indexOf(qCompact);
        while (ji !== -1) {
            if (ji === 0 || /[\s|/:,!?()\[\]{}]/.test(joinStripped.charAt(ji - 1))) {
                return true;
            }
            ji = joinStripped.indexOf(qCompact, ji + 1);
        }
    }
    if (!hayNorm) {
        return false;
    }
    var words = hayNorm.split(' ');
    for (var wi = 0; wi < words.length; wi++) {
        if (!words[wi]) continue;
        var acc = words[wi];
        if (acc.indexOf(qCompact) === 0) {
            return true;
        }
        var allPrefixSingles = (words[wi].length === 1);
        for (var wj = wi + 1; wj < words.length && (wj - wi) < 6; wj++) {
            if (!words[wj]) continue;
            var spanLen = (wj - wi) + 1;
            if (spanLen > 2 && !allPrefixSingles) {
                break;
            }
            acc += words[wj];
            if (acc.length >= qCompact.length) {
                if (acc.indexOf(qCompact) === 0) {
                    if (spanLen <= 2 || words[wj].length === 1) {
                        return true;
                    }
                }
                break;
            }
            if (words[wj].length !== 1) {
                allPrefixSingles = false;
            }
        }
    }
    return false;
}

function isProxyAsciiAlnumCode(c) {
    return (c >= 97 && c <= 122) || (c >= 48 && c <= 57);
}

function hasProxyBoundedCompoundCandidate(hayNorm, qCompact) {
    var qLen = qCompact.length;
    if (qLen < 4 || !hayNorm) {
        return false;
    }
    var hLen = hayNorm.length;
    if (hLen < qLen) {
        return false;
    }
    var q0 = qCompact.charAt(0);
    var pos = hayNorm.indexOf(q0);
    while (pos !== -1) {
        if (pos === 0 || !isProxyAsciiAlnumCode(hayNorm.charCodeAt(pos - 1))) {
            var qi = 1;
            var pi = pos + 1;
            while (qi < qLen && pi < hLen) {
                var pc = hayNorm.charCodeAt(pi);
                if (pc === qCompact.charCodeAt(qi)) {
                    qi++;
                    pi++;
                } else if (!isProxyAsciiAlnumCode(pc)) {
                    pi++;
                } else {
                    break;
                }
            }
            if (qi === qLen) {
                return true;
            }
        }
        pos = hayNorm.indexOf(q0, pos + 1);
    }
    return false;
}

function scoreProxyEntry(entry, normTokens, normFullQuery, qRaw, qCompact) {
    var hayRaw = (typeof entry.nl === 'string' && entry.nl) ? entry.nl : String(entry.n || entry.name || '').toLowerCase();
    var hayNorm = (typeof entry.nn === 'string' && entry.nn) ? entry.nn : normalizeProxySearchText(hayRaw);
    var tokLen = normTokens.length;
    var tok0 = normTokens[0];
    var allHit = true;
    if (tokLen === 1) {
        if (hayNorm.indexOf(tok0) === -1 && (hayRaw === hayNorm || hayRaw.indexOf(tok0) === -1)) {
            allHit = false;
        }
    } else {
        for (var ti = 0; ti < tokLen; ti++) {
            var tok = normTokens[ti];
            if (hayNorm.indexOf(tok) === -1 && (hayRaw === hayNorm || hayRaw.indexOf(tok) === -1)) {
                allHit = false;
                break;
            }
        }
    }
    var score = 0;
    if (allHit) {
        var paddedNorm = ' ' + hayNorm;
        var allWordPrefix = true;
        for (var pi = 0; pi < tokLen; pi++) {
            if (paddedNorm.indexOf(' ' + normTokens[pi]) === -1) {
                allWordPrefix = false;
                break;
            }
        }
        score = allWordPrefix ? 45 : 25;
        if (hayRaw === qRaw || hayNorm === normFullQuery) {
            score = 100;
        } else if (hayRaw.indexOf(qRaw) === 0 || hayNorm.indexOf(normFullQuery) === 0) {
            score = 80;
        } else if ((paddedNorm + ' ').indexOf(' ' + normFullQuery + ' ') !== -1) {
            score = 65;
        } else if (paddedNorm.indexOf(' ' + normFullQuery) !== -1) {
            score = 58;
        } else if (hayRaw.indexOf(qRaw) !== -1 || hayNorm.indexOf(normFullQuery) !== -1) {
            score = 50;
        } else if (hayNorm.indexOf(tok0) === 0) {
            score = 40;
        }
    } else if (qCompact.length >= 4 && hayNorm.indexOf(' ') !== -1 && hasProxyBoundedCompoundCandidate(hayNorm, qCompact)) {
        if (matchesProxyCompactAtWordBoundary(hayRaw, hayNorm, qCompact)) {
            score = 48;
        }
    }
    return score;
}

function scoreAndSearchBucketList(list, tokens, fullQuery, limit, rawQuery) {
    if (!Array.isArray(list) || list.length === 0 || !Array.isArray(tokens) || tokens.length === 0) {
        return [];
    }
    var normFullQuery = String(fullQuery || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase();
    var qRaw = String(rawQuery || normFullQuery || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase();
    var normTokens = [];
    for (var nti = 0; nti < tokens.length; nti++) {
        var nt = String(tokens[nti] || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase();
        if (nt) normTokens.push(nt);
    }
    if (normTokens.length === 0) {
        return [];
    }
    var qCompact = (normFullQuery && normFullQuery.length >= 4) ? normFullQuery.replace(/\s+/g, '') : '';
    var matches = [];
    var maxPool = Math.max(limit * 4, 240);
    for (var i = 0; i < list.length; i++) {
        var entry = list[i];
        var score = scoreProxyEntry(entry, normTokens, normFullQuery, qRaw, qCompact);
        if (score <= 0) continue;
        matches.push({ item: entry, score: score });
        if (matches.length > maxPool * 2) {
            matches.sort(function(a, b) {
                if (b.score !== a.score) return b.score - a.score;
                return a.item.n.length - b.item.n.length;
            });
            matches.length = maxPool;
        }
    }
    matches.sort(function(a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return a.item.n.length - b.item.n.length;
    });
    var out = [];
    for (var j = 0; j < matches.length && out.length < limit; j++) {
        out.push(matches[j].item);
    }
    return out;
}

function scoreAndSearchDiskIndexFile(filePath, kind, tokens, fullQuery, limit, rawQuery, cb) {
    if (!filePath || !Array.isArray(tokens) || tokens.length === 0) {
        cb([]);
        return;
    }
    var normFullQuery = String(fullQuery || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase();
    var qRaw = String(rawQuery || normFullQuery || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase();
    var normTokens = [];
    for (var nti = 0; nti < tokens.length; nti++) {
        var nt = String(tokens[nti] || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase();
        if (nt) normTokens.push(nt);
    }
    if (normTokens.length === 0) {
        cb([]);
        return;
    }
    var qCompact = (normFullQuery && normFullQuery.length >= 4) ? normFullQuery.replace(/\s+/g, '') : '';
    var tokLen = normTokens.length;
    var qHasNonAscii = /[^\x00-\x7f]/.test(normFullQuery);
    var qNeedsDiacriticFold = !qHasNonAscii || /[a-z\u00c0-\u04ff\u1e00-\u1eff]/.test(normFullQuery);
    var diacriticFallbackRe = qHasNonAscii ? /[\u00c0-\u04ff\u1e00-\u1eff]/ : /[\u00c0-\u024f\u0300-\u036f\u1e00-\u1eff]/;
    // Characters that never arise from Latin-1/Extended-A/B diacritic folding (\u00c0-\u024f): b,f,m,p,q,v,w,x,0-9
    var reqLoByte = 0;
    var reqHiByte = 0;
    if (!qHasNonAscii) {
        for (var rti = 0; rti < tokLen && !reqLoByte; rti++) {
            var rTok = normTokens[rti];
            for (var rci = 0; rci < rTok.length; rci++) {
                var rCh = rTok.charAt(rci);
                if ('bfmpqvwx0123456789'.indexOf(rCh) !== -1) {
                    reqLoByte = rCh.charCodeAt(0);
                    reqHiByte = (reqLoByte >= 97 && reqLoByte <= 122) ? (reqLoByte - 32) : reqLoByte;
                    break;
                }
            }
        }
    }
    var caselessNonLatinBuf = (!qNeedsDiacriticFold && normTokens[0]) ? allocBufferUtf8(normTokens[0]) : null;
    var matches = [];
    var maxPool = Math.max(limit * 4, 240);
    var leftoverBuf = allocBufferZero(0);
    var done = false;

    function findLastByteInBuf(buf, byteVal, startIdx) {
        var idx = Math.min(buf.length - 1, startIdx);
        while (idx >= 0) {
            if (buf[idx] === byteVal) return idx;
            idx--;
        }
        return -1;
    }

    function finishDiskSearch() {
        if (done) return;
        done = true;
        matches.sort(function(a, b) {
            if (b.score !== a.score) return b.score - a.score;
            return a.item.n.length - b.item.n.length;
        });
        var out = [];
        for (var j = 0; j < matches.length && out.length < limit; j++) {
            out.push(matches[j].item);
        }
        cb(out);
    }

    function processBufLine(buf, lineStart, lineEnd) {
        if (lineEnd <= lineStart) return;
        var t1 = buf.indexOf(9, lineStart);
        if (t1 === -1 || t1 >= lineEnd) return;
        var t2 = buf.indexOf(9, t1 + 1);
        if (t2 === -1 || t2 >= lineEnd) return;
        var nameStart = t1 + 1;
        if (t2 <= nameStart) return;
        // Ultra-fast raw UTF-8 Buffer pre-reject (zero string decoding for 99%+ of rows)
        if (reqLoByte) {
            var hasReqByte = false;
            for (var bi = nameStart; bi < t2; bi++) {
                var b = buf[bi];
                if (b === reqLoByte || b === reqHiByte || b === 0xe1) {
                    hasReqByte = true;
                    break;
                }
            }
            if (!hasReqByte) {
                return;
            }
        }
        var nameLow = buf.toString('utf8', nameStart, t2).toLowerCase();
        if (!nameLow) return;
        var fastMayMatch = true;
        for (var fti = 0; fti < tokLen; fti++) {
            if (nameLow.indexOf(normTokens[fti]) === -1) {
                fastMayMatch = false;
                break;
            }
        }
        if (!fastMayMatch) {
            if (qCompact.length >= 4 && hasProxyBoundedCompoundCandidate(nameLow, qCompact)) {
                fastMayMatch = true;
            } else if (qNeedsDiacriticFold && diacriticFallbackRe.test(nameLow)) {
                var folded = foldProxyLatinDiacriticsFast(nameLow);
                var foldedAll = true;
                for (var dti = 0; dti < tokLen; dti++) {
                    if (folded.indexOf(normTokens[dti]) === -1) {
                        foldedAll = false;
                        break;
                    }
                }
                if (foldedAll || (qCompact.length >= 4 && hasProxyBoundedCompoundCandidate(folded, qCompact))) {
                    fastMayMatch = true;
                }
            }
        }
        if (!fastMayMatch) return;
        var lineStr = buf.toString('utf8', lineStart, lineEnd);
        var entry = parseCompactIndexRow(lineStr, kind);
        if (!entry) return;
        var sc = scoreProxyEntry(entry, normTokens, normFullQuery, qRaw, qCompact);
        if (sc <= 0) return;
        matches.push({ item: entry, score: sc });
        if (matches.length > maxPool * 2) {
            matches.sort(function(a, b) {
                if (b.score !== a.score) return b.score - a.score;
                return a.item.n.length - b.item.n.length;
            });
            matches.length = maxPool;
        }
    }

    var rs = null;
    try {
        rs = fs.createReadStream(filePath, { highWaterMark: 524288 });
    } catch (eOpenDisk) {
        finishDiskSearch();
        return;
    }
    rs.on('data', function(chunk) {
        var buf = leftoverBuf.length ? Buffer.concat([leftoverBuf, chunk]) : chunk;
        var lastNl = findLastByteInBuf(buf, 10, buf.length - 1);
        if (lastNl === -1) {
            leftoverBuf = allocBufferFromBytes(buf);
            return;
        }
        if (caselessNonLatinBuf) {
            var hitPos = buf.indexOf(caselessNonLatinBuf, 0);
            while (hitPos !== -1 && hitPos < lastNl) {
                var prevNl = hitPos > 0 ? findLastByteInBuf(buf, 10, hitPos - 1) : -1;
                var lineStartHit = prevNl + 1;
                var nextNl = buf.indexOf(10, hitPos);
                if (nextNl === -1 || nextNl > lastNl) {
                    break;
                }
                var lineEndHit = (nextNl > lineStartHit && buf[nextNl - 1] === 13) ? (nextNl - 1) : nextNl;
                processBufLine(buf, lineStartHit, lineEndHit);
                hitPos = buf.indexOf(caselessNonLatinBuf, nextNl + 1);
            }
        } else {
            var start = 0;
            var nlIdx = buf.indexOf(10, 0);
            while (nlIdx !== -1) {
                var lineEnd = (nlIdx > start && buf[nlIdx - 1] === 13) ? (nlIdx - 1) : nlIdx;
                processBufLine(buf, start, lineEnd);
                start = nlIdx + 1;
                nlIdx = buf.indexOf(10, start);
            }
        }
        leftoverBuf = (lastNl + 1 < buf.length) ? allocBufferFromBytes(buf.slice(lastNl + 1)) : allocBufferZero(0);
    });
    rs.on('end', function() {
        if (leftoverBuf.length > 0) {
            var endTrim = (leftoverBuf[leftoverBuf.length - 1] === 13) ? (leftoverBuf.length - 1) : leftoverBuf.length;
            processBufLine(leftoverBuf, 0, endTrim);
            leftoverBuf = allocBufferZero(0);
        }
        finishDiskSearch();
    });
    rs.on('error', function() {
        finishDiskSearch();
    });
}

function buildProxyCatalogSearchMeta(bucket, effScope) {
    var vodCount = getBucketKindCount(bucket, 'vod');
    var seriesCount = getBucketKindCount(bucket, 'series');
    var liveCount = getBucketKindCount(bucket, 'live');
    var vodDone = Boolean(bucket.vodDone === true);
    var seriesDone = Boolean(bucket.seriesDone === true);
    var liveDone = Boolean(bucket.liveDone === true);
    var vodReady = Boolean(vodDone || vodCount > 0);
    var seriesReady = Boolean(seriesDone || seriesCount > 0);
    var liveReady = Boolean(liveDone || liveCount > 0);
    var vodPartial = Boolean(bucket.vodPartial || !vodDone);
    var seriesPartial = Boolean(bucket.seriesPartial || !seriesDone);
    var livePartial = Boolean(bucket.livePartial || !liveDone);
    var isPartial = (effScope === 'vod') ? vodPartial :
        (effScope === 'series') ? seriesPartial :
        (effScope === 'live') ? livePartial :
        Boolean(vodPartial || seriesPartial);
    var isReady = (effScope === 'vod') ? vodReady :
        (effScope === 'series') ? seriesReady :
        (effScope === 'live') ? liveReady :
        Boolean(bucket.status === 'ready' || vodReady || seriesReady || liveReady);
    return {
        isReady: isReady,
        isPartial: isPartial,
        counts: { vod: vodCount, series: seriesCount, live: liveCount }
    };
}

function searchProxyCatalogIndex(profileId, query, scope, limit, expectedSig) {
    var key = String(profileId || 'default').trim() || 'default';
    var bucket = catalogSearchIndexStore[key];
    var qRaw = String(query || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
    var qNorm = normalizeProxySearchText(qRaw) || qRaw;
    var effScope = String(scope || 'all').trim().toLowerCase();
    var effLimit = Math.max(1, Math.min(150, parseInt(limit, 10) || 40));
    var reqSig = String(expectedSig || '').trim();
    if (!bucket || (reqSig && bucket.sig && bucket.sig !== reqSig)) {
        return {
            ok: true,
            ready: false,
            partial: false,
            status: bucket ? 'stale' : 'idle',
            vod: [],
            series: [],
            live: [],
            counts: { vod: 0, series: 0, live: 0 }
        };
    }
    var meta = buildProxyCatalogSearchMeta(bucket, effScope);
    if (!qNorm) {
        return {
            ok: true,
            ready: meta.isReady,
            partial: meta.isPartial,
            status: bucket.status,
            vod: [],
            series: [],
            live: [],
            counts: meta.counts
        };
    }
    var tokens = qNorm.split(' ').filter(Boolean);
    var vodOut = (effScope === 'all' || effScope === 'vod') ? scoreAndSearchBucketList(bucket.vod, tokens, qNorm, effLimit, qRaw) : [];
    var seriesOut = (effScope === 'all' || effScope === 'series') ? scoreAndSearchBucketList(bucket.series, tokens, qNorm, effLimit, qRaw) : [];
    var liveOut = (effScope === 'all' || effScope === 'live') ? scoreAndSearchBucketList(bucket.live, tokens, qNorm, effLimit, qRaw) : [];
    return {
        ok: true,
        ready: meta.isReady,
        partial: meta.isPartial,
        status: bucket.status,
        vod: vodOut,
        series: seriesOut,
        live: liveOut,
        counts: meta.counts
    };
}

function searchProxyCatalogIndexAsync(profileId, query, scope, limit, expectedSig, cb) {
    var key = String(profileId || 'default').trim() || 'default';
    var bucket = catalogSearchIndexStore[key];
    var qRaw = String(query || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
    var qNorm = normalizeProxySearchText(qRaw) || qRaw;
    var effScope = String(scope || 'all').trim().toLowerCase();
    var effLimit = Math.max(1, Math.min(150, parseInt(limit, 10) || 40));
    var reqSig = String(expectedSig || '').trim();
    if (!bucket && reqSig) {
        var hydratedBucket = getOrCreateCatalogIndexBucket(key);
        var hVod = (effScope === 'all' || effScope === 'vod') ? tryHydrateBucketKindFromDisk(hydratedBucket, key, 'vod', reqSig) : false;
        var hSer = (effScope === 'all' || effScope === 'series') ? tryHydrateBucketKindFromDisk(hydratedBucket, key, 'series', reqSig) : false;
        var hLive = (effScope === 'all' || effScope === 'live') ? tryHydrateBucketKindFromDisk(hydratedBucket, key, 'live', reqSig) : false;
        if (hVod || hSer || hLive) {
            bucket = hydratedBucket;
        } else {
            delete catalogSearchIndexStore[key];
            bucket = null;
        }
    } else if (bucket && reqSig && (!bucket.sig || bucket.sig === reqSig)) {
        if ((effScope === 'all' || effScope === 'vod') && !bucket.vodDone) {
            tryHydrateBucketKindFromDisk(bucket, key, 'vod', reqSig);
        }
        if ((effScope === 'all' || effScope === 'series') && !bucket.seriesDone) {
            tryHydrateBucketKindFromDisk(bucket, key, 'series', reqSig);
        }
    }
    if (!bucket || (reqSig && bucket.sig && bucket.sig !== reqSig)) {
        cb({
            ok: true,
            ready: false,
            partial: false,
            status: bucket ? 'stale' : 'idle',
            vod: [],
            series: [],
            live: [],
            counts: { vod: 0, series: 0, live: 0 }
        });
        return;
    }
    var meta = buildProxyCatalogSearchMeta(bucket, effScope);
    if (!qNorm) {
        cb({
            ok: true,
            ready: meta.isReady,
            partial: meta.isPartial,
            status: bucket.status,
            vod: [],
            series: [],
            live: [],
            counts: meta.counts
        });
        return;
    }
    var tokens = qNorm.split(' ').filter(Boolean);
    var needVod = (effScope === 'all' || effScope === 'vod');
    var needSeries = (effScope === 'all' || effScope === 'series');
    var needLive = (effScope === 'all' || effScope === 'live');
    var pending = 0;
    var vodOut = [];
    var seriesOut = [];
    var liveOut = [];

    function maybeDone() {
        if (pending > 0) return;
        cb({
            ok: true,
            ready: meta.isReady,
            partial: meta.isPartial,
            status: bucket.status,
            vod: vodOut,
            series: seriesOut,
            live: liveOut,
            counts: meta.counts
        });
    }

    function runKindSearch(kind, assignFn) {
        if (bucket[kind + 'DiskPath']) {
            pending++;
            scoreAndSearchDiskIndexFile(bucket[kind + 'DiskPath'], kind, tokens, qNorm, effLimit, qRaw, function(items) {
                assignFn(items);
                pending--;
                maybeDone();
            });
        } else {
            assignFn(scoreAndSearchBucketList(bucket[kind], tokens, qNorm, effLimit, qRaw));
        }
    }

    if (needVod) runKindSearch('vod', function(arr) { vodOut = arr; });
    if (needSeries) runKindSearch('series', function(arr) { seriesOut = arr; });
    if (needLive) runKindSearch('live', function(arr) { liveOut = arr; });
    maybeDone();
}

function buildXtreamCatalogPrewarmUrl(baseUrl, user, pass, action) {
    var cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (!cleanBase || !/^https?:\/\//i.test(cleanBase)) {
        return '';
    }
    var endpoint = /\/player_api\.php$/i.test(cleanBase) ? cleanBase : (cleanBase + '/player_api.php');
    return endpoint + '?username=' + encodeURIComponent(String(user || '').trim()) +
        '&password=' + encodeURIComponent(String(pass || '').trim()) +
        '&action=' + encodeURIComponent(String(action || ''));
}

var NAS_CONFIG_PATH = path.join(DATA_DIR, 'nas-target.json');
var nasTargetConfig = { target: '', type: 'none', autoExport: false, username: '', password: '' };
try {
    if (fs.existsSync(NAS_CONFIG_PATH)) {
        var rawNasCfg = JSON.parse(fs.readFileSync(NAS_CONFIG_PATH, 'utf8') || '{}');
        if (rawNasCfg && typeof rawNasCfg.target === 'string') {
            nasTargetConfig = {
                target: rawNasCfg.target,
                type: rawNasCfg.type || 'none',
                autoExport: Boolean(rawNasCfg.autoExport),
                username: String(rawNasCfg.username || ''),
                password: String(rawNasCfg.password || '')
            };
        }
    }
} catch (eLoadNas) {}

function isPrivateLanHost(hostname) {
    var h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (!h) {
        return false;
    }
    if (/^[a-z0-9-]+\.local$/i.test(h)) {
        return true;
    }
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) {
        return true;
    }
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) {
        return true;
    }
    var m172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
    if (m172) {
        var oct2 = parseInt(m172[1], 10);
        if (oct2 >= 16 && oct2 <= 31) {
            return true;
        }
    }
    return false;
}

function validateNasTargetConfig(rawTarget) {
    var trimmed = String(rawTarget || '').trim();
    if (!trimmed) {
        return { ok: true, type: 'none', normalized: '' };
    }
    if (/[;&|`$<>\r\n]/.test(trimmed) || trimmed.indexOf('\0') !== -1) {
        return { ok: false, error: 'NAS target contains invalid characters' };
    }
    if (/^https?:\/\//i.test(trimmed)) {
        var parsed;
        try {
            parsed = url.parse(trimmed);
        } catch (eNasU) {
            return { ok: false, error: 'Invalid NAS URL' };
        }
        if (!parsed || !parsed.hostname || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
            return { ok: false, error: 'NAS URL must use http or https' };
        }
        if (!isPrivateLanHost(parsed.hostname)) {
            return { ok: false, error: 'NAS HTTP/WebDAV target must be a local LAN address (192.168.x.x, 10.x.x.x, 172.16-31.x.x, or .local)' };
        }
        return { ok: true, type: 'webdav', normalized: trimmed.replace(/\/+$/, '') };
    }
    if (/^[a-zA-Z]+:\/\//.test(trimmed)) {
        return { ok: false, error: 'Unsupported NAS URI scheme. Use a mounted path (/mnt/..., /media/...) or LAN WebDAV http(s):// URL' };
    }
    if (trimmed.indexOf('..') !== -1) {
        return { ok: false, error: 'Path traversal (..) is not allowed in NAS path' };
    }
    var resolved = path.resolve(trimmed);
    var allowedRoots = [
        path.resolve(DVR_DIR),
        path.resolve('/mnt'),
        path.resolve('/media'),
        path.resolve('/opt/storage'),
        path.resolve('/tmp/vortix-nas')
    ];
    var isWithinAllowed = false;
    for (var ar = 0; ar < allowedRoots.length; ar++) {
        var rootDir = allowedRoots[ar];
        if (resolved === rootDir || resolved.indexOf(rootDir + path.sep) === 0) {
            isWithinAllowed = true;
            break;
        }
    }
    if (!isWithinAllowed) {
        return { ok: false, error: 'Local/NAS path must be inside /mnt, /media, /opt/storage, /tmp/vortix-nas, or DVR directory' };
    }
    return { ok: true, type: 'local', normalized: resolved };
}

function exportDvrFileToNas(fileName, callback) {
    var cleanName = sanitizeDvrFileName(fileName);
    if (!cleanName) {
        callback(new Error('Invalid recording file name'));
        return;
    }
    if (!nasTargetConfig || !nasTargetConfig.target || nasTargetConfig.type === 'none') {
        callback(new Error('No NAS/LAN target configured'));
        return;
    }
    var valid = validateNasTargetConfig(nasTargetConfig.target);
    if (!valid.ok) {
        callback(new Error(valid.error || 'Invalid NAS target'));
        return;
    }
    var srcPath = path.join(DVR_DIR, cleanName);
    fs.stat(srcPath, function(stErr, st) {
        if (stErr || !st || !st.isFile()) {
            callback(new Error('Source DVR clip not found'));
            return;
        }
        if (valid.type === 'local') {
            try {
                ensureDirSyncSafe(valid.normalized);
                var destPath = path.join(valid.normalized, cleanName);
                var rd = fs.createReadStream(srcPath);
                var wr = fs.createWriteStream(destPath);
                var done = false;
                var finishCopy = function(err) {
                    if (done) return;
                    done = true;
                    callback(err || null, { type: 'local', destination: destPath, bytes: st.size || 0 });
                };
                rd.on('error', finishCopy);
                wr.on('error', finishCopy);
                wr.on('finish', function() { finishCopy(null); });
                rd.pipe(wr);
            } catch (eLocCp) {
                callback(eLocCp);
            }
            return;
        }
        if (valid.type === 'webdav') {
            var putUrlStr = valid.normalized + '/' + encodeURIComponent(cleanName);
            var parsedPut = url.parse(putUrlStr);
            var hMod = parsedPut.protocol === 'https:' ? https : http;
            var hdrs = {
                'Content-Type': 'video/mp2t',
                'Content-Length': String(st.size || 0),
                'User-Agent': 'VortixTV-DVR/2.3',
                'Host': parsedPut.host
            };
            if (nasTargetConfig.username) {
                var creds = allocBufferUtf8(nasTargetConfig.username + ':' + (nasTargetConfig.password || '')).toString('base64');
                hdrs.Authorization = 'Basic ' + creds;
            }
            var putDone = false;
            var finishPut = function(err, info) {
                if (putDone) return;
                putDone = true;
                callback(err || null, info || null);
            };
            dns.lookup(parsedPut.hostname, function(dnsErr, resolvedNasIp) {
                if (dnsErr || !resolvedNasIp || isBlockedUpstreamIp(resolvedNasIp) || !isPrivateLanHost(resolvedNasIp)) {
                    finishPut(new Error('NAS WebDAV hostname did not resolve to a safe LAN IP address'));
                    return;
                }
                var putReq = hMod.request({
                    hostname: resolvedNasIp,
                    servername: parsedPut.hostname,
                    port: parsedPut.port || (parsedPut.protocol === 'https:' ? 443 : 80),
                    path: parsedPut.path,
                    method: 'PUT',
                    headers: hdrs,
                    rejectUnauthorized: false,
                    timeout: 30000
                }, function(putRes) {
                    putRes.resume();
                    if (putRes.statusCode >= 200 && putRes.statusCode < 300) {
                        finishPut(null, { type: 'webdav', destination: putUrlStr, status: putRes.statusCode, bytes: st.size || 0 });
                    } else {
                        finishPut(new Error('NAS WebDAV upload failed with HTTP ' + putRes.statusCode));
                    }
                });
                putReq.on('socket', function(sock) {
                    guardUpstreamSocketLookup(sock, putReq);
                });
                putReq.on('error', function(eP) { finishPut(eP); });
                putReq.on('timeout', function() {
                    try { putReq.abort(); } catch (eAbP) {}
                    finishPut(new Error('NAS upload timed out'));
                });
                var srcRd = fs.createReadStream(srcPath);
                srcRd.on('error', function(eSr) {
                    try { putReq.abort(); } catch (eAbS) {}
                    finishPut(eSr);
                });
                srcRd.pipe(putReq);
            });
            return;
        }
        callback(new Error('Unsupported NAS target type'));
    });
}

var MAX_TIMESHIFT_BYTES = 24 * 1024 * 1024;
var MAX_TIMESHIFT_SECONDS = 300;
var activeTimeshiftSession = null;

function createTimeshiftRingBuffer(maxBytes, maxSec) {
    return {
        chunks: [],
        totalBytes: 0,
        maxBytes: Number(maxBytes) > 0 ? Number(maxBytes) : MAX_TIMESHIFT_BYTES,
        maxSec: Number(maxSec) > 0 ? Number(maxSec) : MAX_TIMESHIFT_SECONDS,
        startedAt: Date.now(),
        lastChunkAt: Date.now()
    };
}

function pushTimeshiftChunk(ring, buf, nowMs) {
    if (!ring || !buf || !buf.length) {
        return;
    }
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    ring.chunks.push({ ts: ts, buf: buf });
    ring.totalBytes += buf.length;
    ring.lastChunkAt = ts;
    var minTs = ts - (ring.maxSec * 1000);
    while (ring.chunks.length > 1 && (ring.totalBytes > ring.maxBytes || ring.chunks[0].ts < minTs)) {
        var dropped = ring.chunks.shift();
        if (dropped && dropped.buf) {
            ring.totalBytes -= dropped.buf.length;
        }
    }
    if (ring.totalBytes < 0) {
        ring.totalBytes = 0;
    }
}

function getTimeshiftBufferedSec(ring) {
    if (!ring || !ring.chunks || ring.chunks.length < 2) {
        return 0;
    }
    var oldest = ring.chunks[0].ts;
    var newest = ring.chunks[ring.chunks.length - 1].ts;
    return Math.max(0, Math.round((newest - oldest) / 1000));
}

function getTimeshiftSliceFromOffset(ring, seekBackSec) {
    if (!ring || !ring.chunks || ring.chunks.length === 0) {
        return [];
    }
    var sec = Math.max(0, Math.min(Number(seekBackSec) || 0, ring.maxSec));
    var latestTs = ring.chunks[ring.chunks.length - 1].ts;
    var targetTs = latestTs - (sec * 1000);
    var startIdx = 0;
    for (var i = ring.chunks.length - 1; i >= 0; i--) {
        if (ring.chunks[i].ts <= targetTs) {
            startIdx = i;
            break;
        }
    }
    return ring.chunks.slice(startIdx);
}

function stopActiveTimeshiftSession() {
    if (!activeTimeshiftSession) {
        return null;
    }
    var sess = activeTimeshiftSession;
    activeTimeshiftSession = null;
    sess.active = false;
    if (sess.upRes) {
        try {
            if (typeof sess.upRes.destroy === 'function') sess.upRes.destroy();
        } catch (eTsR) {}
        sess.upRes = null;
    }
    if (sess.hlsTimer) {
        try { clearTimeout(sess.hlsTimer); } catch (eTsHlsClr) {}
        sess.hlsTimer = null;
    }
    if (sess.upReq) {
        try { sess.upReq.abort(); } catch (eTsA) {}
        sess.upReq = null;
    }
    if (Array.isArray(sess.listeners)) {
        for (var li = 0; li < sess.listeners.length; li++) {
            try { sess.listeners[li].end(); } catch (eTsL) {}
        }
        sess.listeners = [];
    }
    if (sess.ring) {
        sess.ring.chunks = [];
        sess.ring.totalBytes = 0;
    }
    return sess;
}

function mergeXmltvCompactCatalogs(catalogList) {
    var merged = {
        ok: true,
        channelsById: {},
        aliasToChannelId: {},
        programsByChannel: {}
    };
    if (!Array.isArray(catalogList)) {
        return merged;
    }
    for (var ci = 0; ci < catalogList.length; ci++) {
        var cat = catalogList[ci];
        if (!cat || typeof cat !== 'object') {
            continue;
        }
        var chMap = cat.channelsById || {};
        var chIds = Object.keys(chMap);
        for (var i = 0; i < chIds.length; i++) {
            var cid = chIds[i];
            if (!merged.channelsById[cid]) {
                merged.channelsById[cid] = chMap[cid];
            } else if (!merged.channelsById[cid].icon && chMap[cid] && chMap[cid].icon) {
                merged.channelsById[cid].icon = chMap[cid].icon;
            }
        }
        var pMap = cat.programsByChannel || {};
        var pIds = Object.keys(pMap);
        for (var pi = 0; pi < pIds.length; pi++) {
            var pid = pIds[pi];
            if ((!merged.programsByChannel[pid] || merged.programsByChannel[pid].length === 0) && Array.isArray(pMap[pid]) && pMap[pid].length > 0) {
                merged.programsByChannel[pid] = pMap[pid];
            }
        }
        var aMap = cat.aliasToChannelId || {};
        var aKeys = Object.keys(aMap);
        for (var ai = 0; ai < aKeys.length; ai++) {
            var ak = aKeys[ai];
            if (!merged.aliasToChannelId[ak]) {
                var targetId = aMap[ak];
                if (merged.programsByChannel[targetId] && merged.programsByChannel[targetId].length > 0) {
                    merged.aliasToChannelId[ak] = targetId;
                }
            }
        }
    }
    return merged;
}

function sanitizeDvrFileName(rawName) {
    var base = path.basename(String(rawName || '').trim());
    if (!base || base.indexOf('..') !== -1 || !/^[a-zA-Z0-9._-]+\.ts$/i.test(base)) {
        return '';
    }
    return base;
}

function listDvrRecordingsSync() {
    var results = [];
    try {
        var entries = fs.readdirSync(DVR_DIR) || [];
        var activeName = (activeRecordingSession && activeRecordingSession.active && activeRecordingSession.fileName) ? activeRecordingSession.fileName : '';
        for (var i = 0; i < entries.length; i++) {
            var fn = sanitizeDvrFileName(entries[i]);
            if (!fn) {
                continue;
            }
            var fullPath = path.join(DVR_DIR, fn);
            try {
                var st = fs.statSync(fullPath);
                if (!st || !st.isFile()) {
                    continue;
                }
                var prettyTitle = fn.replace(/^vortixtv_rec_/, '').replace(/_\d+\.ts$/i, '').replace(/_/g, ' ').trim() || fn;
                results.push({
                    fileName: fn,
                    title: prettyTitle,
                    sizeBytes: st.size || 0,
                    createdAt: (st.mtime && typeof st.mtime.getTime === 'function') ? st.mtime.getTime() : Date.now(),
                    isRecording: Boolean(activeName && activeName === fn)
                });
            } catch (eStat) {}
        }
        results.sort(function(a, b) {
            return Number(b.createdAt || 0) - Number(a.createdAt || 0);
        });
    } catch (eList) {}
    return results;
}

function pruneOldDvrRecordingsIfNeeded() {
    try {
        var list = listDvrRecordingsSync();
        var maxClips = 20;
        var maxTotalBytes = 1073741824;
        var totalBytes = 0;
        for (var i = 0; i < list.length; i++) {
            totalBytes += Number(list[i].sizeBytes || 0);
        }
        for (var idx = list.length - 1; idx >= 0 && (list.length > maxClips || totalBytes > maxTotalBytes); idx--) {
            var item = list[idx];
            if (!item || item.isRecording) {
                continue;
            }
            try {
                fs.unlinkSync(path.join(DVR_DIR, item.fileName));
                totalBytes -= Number(item.sizeBytes || 0);
                list.splice(idx, 1);
            } catch (eDel) {}
        }
    } catch (ePruneDvr) {}
}

if (typeof process !== 'undefined' && process && typeof process.on === 'function') {
    process.on('uncaughtException', function(err) {
        try {
            console.error('[VortixProxy] Uncaught exception:', err && (err.stack || err.message || String(err)));
            stopActiveRecordingSession();
            stopActiveTimeshiftSession();
        } catch (eLog) {}
    });
    process.on('unhandledRejection', function(reason) {
        try {
            console.error('[VortixProxy] Unhandled rejection:', reason && (reason.stack || reason.message || String(reason)));
        } catch (eRej) {}
    });
}

function getLocalLanIp() {
    var fallbackLinkLocal = '';
    try {
        var nets = os.networkInterfaces ? os.networkInterfaces() : {};
        var names = Object.keys(nets);
        for (var i = 0; i < names.length; i++) {
            var list = nets[names[i]] || [];
            for (var j = 0; j < list.length; j++) {
                var netIf = list[j];
                var fam = netIf && netIf.family;
                if ((fam === 'IPv4' || fam === 4) && !netIf.internal && netIf.address && netIf.address !== '127.0.0.1') {
                    if (netIf.address.indexOf('169.254.') === 0) {
                        if (!fallbackLinkLocal) {
                            fallbackLinkLocal = netIf.address;
                        }
                    } else {
                        return netIf.address;
                    }
                }
            }
        }
    } catch (eIp) {}
    return fallbackLinkLocal || '127.0.0.1';
}

function validateAndNormalizeSubtitleUpload(fileName, rawText, label) {
    var safeName = path.basename(String(fileName || 'subtitle.srt').trim()).replace(/[^a-zA-Z0-9._-]/g, '_') || 'subtitle.srt';
    if (!/\.(srt|vtt)$/i.test(safeName)) {
        return { ok: false, error: 'Unsupported subtitle format. Please upload a .srt or .vtt file.' };
    }
    var normalized = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (!normalized.trim()) {
        return { ok: false, error: 'Subtitle file is empty.' };
    }
    var byteLen = Buffer.byteLength(normalized, 'utf8');
    if (byteLen > 5242880) {
        return { ok: false, error: 'Subtitle file exceeds 5 MB limit.' };
    }
    var hasCueArrow = /(?:^|\n)\s*(?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*(?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{1,3}/.test(normalized);
    if (!hasCueArrow) {
        return { ok: false, error: 'Invalid subtitle content (no .SRT / .VTT cue timestamps found).' };
    }
    var isVtt = /\.vtt$/i.test(safeName) || /^WEBVTT(?:\s|$)/i.test(normalized.trim());
    var displayLabel = String(label || '').trim();
    if (!displayLabel) {
        displayLabel = safeName.replace(/\.(srt|vtt)$/i, '') || 'External Subtitle';
    }
    displayLabel = displayLabel.slice(0, 80);
    return {
        ok: true,
        id: 'ext_sub_' + Date.now(),
        name: displayLabel,
        fileName: safeName,
        format: isVtt ? 'vtt' : 'srt',
        rawText: normalized,
        bytes: byteLen,
        ts: Date.now()
    };
}

function escapeHtmlText(rawStr) {
    return String(rawStr || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isDirectSubtitleDownloadUrl(rawUrl) {
    var u = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(u)) {
        return false;
    }
    var clean = u.split('#')[0];
    var pathOnly = clean.split('?')[0];
    if (/\.(srt|vtt|gz)$/i.test(pathOnly)) {
        return true;
    }
    if (/^https?:\/\/subs[0-9a-z-]*\.strem\.io\//i.test(clean)) {
        return true;
    }
    if (/^https?:\/\/dl\.opensubtitles\.(org|com)\//i.test(clean)) {
        return true;
    }
    if (/^https?:\/\/sub\.wyzie\.(io|ru)\//i.test(clean)) {
        return true;
    }
    if (/^https?:\/\/(?:www\.)?opensubtitles\.(com|org)\//i.test(clean)) {
        return /\/download\//i.test(pathOnly);
    }
    return false;
}

function sanitizeOpenSubBaseHost(rawHost) {
    var h = String(rawHost || '').trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (h && /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.opensubtitles\.com$/i.test(h)) {
        return h;
    }
    return 'api.opensubtitles.com';
}

function cleanSubtitleSearchTitle(rawTitle) {
    var s = String(rawTitle || '').trim();
    var season = '';
    var episode = '';
    var seMatch = s.match(/\bS0*(\d{1,2})\s*E0*(\d{1,3})\b/i) || s.match(/\b(\d{1,2})x0*(\d{1,3})\b/i);
    if (seMatch) {
        season = String(parseInt(seMatch[1], 10));
        episode = String(parseInt(seMatch[2], 10));
        s = s.replace(seMatch[0], ' ');
    }
    // Strip common IPTV portal prefixes like "EN - ", "VOD | ", "AR | ", "[EN] ", "NF - "
    for (var p = 0; p < 3; p++) {
        var next = s
            .replace(/^\s*(?:\[[A-Z0-9\s/-]{1,12}\]|\([A-Z0-9\s/-]{1,10}\))\s*[-|:]?\s*/i, '')
            .replace(/^\s*(?:VOD|MOVIES?|SERIES?|FILM|TV|4K|UHD|FHD|HD|NF|NETFLIX|DISNEY\+?|HBO|AMZ|PRIME|APPLE|TOP|NEW|VIP|MULTI(?:-?LANG)?|EN|AR|FR|DE|ES|TR|IT|PT|RU|NL|PL|UK|US|CA|IN)\s*[|:\-]\s*/i, '');
        if (next === s) break;
        s = next;
    }
    var year = '';
    var yrMatch = s.match(/(?:[\(\[\-\s])((?:19|20)\d{2})(?:[\)\]\s]|$)/);
    if (yrMatch) {
        year = yrMatch[1];
        s = s.replace(yrMatch[0], ' ');
    }
    // Strip bracketed/parenthesized IPTV language/subtitle/quality tags like [MULTI-SUB], [ENG-SUB], [MULTI-AUDIO], [4K], (SUBBED)
    s = s.replace(/[\[\(]\s*(?:MULTI(?:[\s\-_/]+(?:SUBS?|AUDIO|LANG))?|[A-Z]{2,3}[\s\-_/]+(?:SUBS?|DUBS?|AUDIO)|(?:SUBS?|DUBS?)[\s\-_/]+[A-Z]{2,3}|4K|2160p|1080p|720p|480p|UHD|FHD|HD|SD|HDR10?\+?|DV|HEVC|H\.?265|H\.?264|x264|x265|WEB-?DL|WEBRip|BluRay|BDRip|DVDRip|CAM|HDTS|TS|EXTENDED|UNRATED|DUAL(?:[\s\-_/]+AUDIO)?|SUBBED|DUBBED|VOSTFR)\s*[\]\)]/gi, ' ');
    s = s.replace(/\b(?:4K|2160p|1080p|720p|480p|UHD|FHD|HDR10?\+?|DV|HEVC|H\.?265|H\.?264|x264|x265|WEB-?DL|WEBRip|BluRay|BDRip|DVDRip|MULTI-?SUBS?|MULTI-?AUDIO|MULTI|DUAL|SUBBED|DUBBED|VOSTFR)\b/gi, ' ');
    s = s.replace(/\[\s*\]|\(\s*\)/g, ' ');
    s = s.replace(/[_|]+/g, ' ').replace(/\s*[-:]+\s*$/, '').replace(/\s{2,}/g, ' ').trim();
    return { title: s || String(rawTitle || '').trim(), year: year, season: season, episode: episode };
}

function mapIsoLangToStremioCodes(langCode) {
    var lc = String(langCode || '').trim().toLowerCase();
    if (!lc || lc === 'all' || lc === '*') {
        return null;
    }
    var base = lc.split(',')[0].trim();
    var map = {
        en: ['eng'], eng: ['eng'],
        ar: ['ara'], ara: ['ara'],
        tr: ['tur'], tur: ['tur'],
        es: ['spa', 'spl'], spa: ['spa', 'spl'],
        fr: ['fre', 'fra'], fre: ['fre', 'fra'], fra: ['fre', 'fra'],
        de: ['ger', 'deu'], ger: ['ger', 'deu'], deu: ['ger', 'deu'],
        pt: ['por', 'pob'], 'pt-br': ['pob', 'por'], 'pt-pt': ['por', 'pob'], por: ['por', 'pob'], pob: ['pob', 'por'],
        it: ['ita'], ita: ['ita'],
        ru: ['rus'], rus: ['rus'],
        nl: ['dut', 'nld'], dut: ['dut', 'nld'], nld: ['dut', 'nld'],
        pl: ['pol'], pol: ['pol'],
        ro: ['rum', 'ron'], rum: ['rum', 'ron'], ron: ['rum', 'ron'],
        el: ['gre', 'ell'], gre: ['gre', 'ell'], ell: ['gre', 'ell'],
        he: ['heb'], heb: ['heb'],
        fa: ['per', 'fas'], per: ['per', 'fas'], fas: ['per', 'fas'],
        cs: ['cze', 'ces'], cze: ['cze', 'ces'], ces: ['cze', 'ces'],
        hu: ['hun'], hun: ['hun'],
        sv: ['swe'], swe: ['swe'],
        da: ['dan'], dan: ['dan'],
        no: ['nor'], nb: ['nor'], nor: ['nor'],
        fi: ['fin'], fin: ['fin'],
        hr: ['hrv'], hrv: ['hrv'],
        sr: ['scc', 'srp'], scc: ['scc', 'srp'], srp: ['scc', 'srp'],
        bg: ['bul'], bul: ['bul'],
        uk: ['ukr'], ukr: ['ukr'],
        vi: ['vie'], vie: ['vie'],
        id: ['ind'], ind: ['ind'],
        th: ['tha'], tha: ['tha'],
        hi: ['hin'], hin: ['hin'],
        zh: ['chi', 'zho', 'zht', 'zhe'], 'zh-cn': ['chi', 'zho'], 'zh-tw': ['zht', 'chi'],
        ja: ['jpn'], jpn: ['jpn'],
        ko: ['kor'], kor: ['kor'],
        sq: ['alb', 'sqi'], sl: ['slv'], sk: ['slo', 'slk'], ms: ['may', 'msa']
    };
    if (map[base]) return map[base];
    var two = base.slice(0, 2);
    if (map[two]) return map[two];
    return [base.slice(0, 3)];
}

function normalizeStremioSubtitleResults(rawSubs, langCode, fallbackTitle) {
    var out = [];
    if (!Array.isArray(rawSubs)) {
        return out;
    }
    var wantedCodes = mapIsoLangToStremioCodes(langCode);
    var seenKeys = {};
    for (var i = 0; i < rawSubs.length && out.length < 25; i++) {
        var row = rawSubs[i];
        if (!row || !row.url || !isDirectSubtitleDownloadUrl(row.url)) {
            continue;
        }
        var rowLang = String(row.lang || '').trim().toLowerCase();
        if (wantedCodes && wantedCodes.length > 0 && rowLang && wantedCodes.indexOf(rowLang) === -1) {
            continue;
        }
        var fileBase = String(row.subtitleFileName || '').replace(/\.(?:srt|vtt|ass|ssa|sub)$/i, '').trim();
        var title = cleanProbedMetaStr(
            row.movieReleaseName ||
            fileBase ||
            row.release ||
            fallbackTitle ||
            'Subtitle Track'
        );
        if (fileBase) {
            if (/(?:^|[\s._\-\[\(])HI(?:$|[\s._\-\]\)])/i.test(fileBase) && !/(?:^|[\s._\-\[\(])HI(?:$|[\s._\-\]\)])/i.test(title)) {
                title += ' [HI]';
            } else if (/(?:^|[\s._\-\[\(])SDH(?:$|[\s._\-\]\)])/i.test(fileBase) && !/(?:^|[\s._\-\[\(])SDH(?:$|[\s._\-\]\)])/i.test(title)) {
                title += ' [SDH]';
            } else if (/(?:^|[\s._\-\[\(])forced(?:$|[\s._\-\]\)])/i.test(fileBase) && !/(?:^|[\s._\-\[\(])forced(?:$|[\s._\-\]\)])/i.test(title)) {
                title += ' [Forced]';
            }
        }
        var finalTitle = title || ('Subtitle #' + (i + 1));
        var effLang = rowLang || String(langCode || 'eng').slice(0, 10);
        var dedupKey = effLang + '|' + finalTitle.toLowerCase().replace(/\s+/g, ' ').trim();
        if (seenKeys[dedupKey]) {
            continue;
        }
        seenKeys[dedupKey] = true;
        out.push({
            id: String(row.id || ('strem_' + i)),
            fileId: '',
            title: finalTitle,
            lang: effLang,
            format: 'srt',
            downloads: Number(row.downloads || 0) || 0,
            downloadUrl: String(row.url).trim(),
            source: 'OpenSubtitles Free'
        });
    }
    return out;
}

function normalizeSubtitleSearchResults(rawItems, sourceName) {
    var out = [];
    if (!Array.isArray(rawItems)) {
        return out;
    }
    for (var i = 0; i < rawItems.length && out.length < 25; i++) {
        var row = rawItems[i];
        if (!row || typeof row !== 'object') {
            continue;
        }
        var attrs = row.attributes || row;
        var files = Array.isArray(attrs.files) ? attrs.files : [];
        var firstFile = files[0] || {};
        var rawCandidateUrl = String(
            attrs.SubDownloadLink ||
            attrs.downloadUrl ||
            attrs.url ||
            (attrs.SubtitlesLink && /\.(srt|vtt|gz)(\?|$)/i.test(String(attrs.SubtitlesLink)) ? attrs.SubtitlesLink : '') ||
            ''
        ).trim();
        var dlUrl = isDirectSubtitleDownloadUrl(rawCandidateUrl) ? rawCandidateUrl : '';
        var fileId = firstFile.file_id || attrs.IDSubtitleFile || (!dlUrl ? row.id : '') || '';
        if (!dlUrl && !fileId) {
            continue;
        }
        if (dlUrl && /\.gz$/i.test(dlUrl.split('?')[0]) === false && /\.zip$/i.test(dlUrl.split('?')[0])) {
            continue;
        }
        var title = cleanProbedMetaStr(
            attrs.MovieReleaseName ||
            attrs.release ||
            attrs.MovieName ||
            (attrs.feature_details && attrs.feature_details.movie_name) ||
            firstFile.file_name ||
            attrs.SubFileName ||
            'Subtitle Track'
        );
        var lang = cleanProbedMetaStr(attrs.ISO639 || attrs.SubLanguageID || attrs.language || 'en').slice(0, 12);
        var fmt = cleanProbedMetaStr(attrs.SubFormat || firstFile.format || 'srt').toLowerCase();
        if (fmt !== 'vtt' && fmt !== 'srt') {
            fmt = 'srt';
        }
        var dlCount = Number(attrs.SubDownloadsCnt || attrs.download_count || attrs.downloads || 0) || 0;
        out.push({
            id: String(fileId || ('sub_' + i)),
            fileId: fileId ? String(fileId) : '',
            title: title || ('Subtitle #' + (i + 1)),
            lang: lang || 'en',
            format: fmt,
            downloads: dlCount,
            downloadUrl: dlUrl,
            source: String(sourceName || 'OpenSubtitles')
        });
    }
    return out;
}

function generateLanSyncCode() {
    var attempts = 0;
    while (attempts < 40) {
        var code = String(Math.floor(100000 + Math.random() * 900000));
        if (!lanSyncCodeStore[code]) {
            return code;
        }
        attempts++;
    }
    return String(Date.now()).slice(-6);
}

function pruneLanSyncCodeStore() {
    var now = Date.now();
    var keys = Object.keys(lanSyncCodeStore);
    for (var i = 0; i < keys.length; i++) {
        var entry = lanSyncCodeStore[keys[i]];
        if (!entry || (now - (entry.ts || 0)) > LAN_SYNC_CODE_TTL_MS) {
            delete lanSyncCodeStore[keys[i]];
        }
    }
    var rem = Object.keys(lanSyncCodeStore);
    if (rem.length > 32) {
        rem.sort(function(a, b) {
            return (lanSyncCodeStore[a].ts || 0) - (lanSyncCodeStore[b].ts || 0);
        });
        for (var j = 0; j < rem.length - 32; j++) {
            delete lanSyncCodeStore[rem[j]];
        }
    }
}

function fetchUrlBufferSafe(targetUrl, opts, callback, redirectsLeft) {
    var options = opts || {};
    var remRedirects = typeof redirectsLeft === 'number' ? redirectsLeft : 3;
    var maxBytes = Number(options.maxBytes) || 5242880;
    var timeoutMs = Number(options.timeoutMs) || 8000;
    var method = String(options.method || 'GET').toUpperCase();
    validateSafeUpstreamUrl(targetUrl, function(valErr, safeTarget) {
        if (valErr) {
            return callback(valErr);
        }
        var mod = safeTarget.protocol === 'https:' ? https : http;
        var reqHdrs = {
            'User-Agent': String(options.userAgent || 'VortixTV/2.3.6'),
            'Accept': String(options.accept || '*/*'),
            'Accept-Encoding': 'gzip, deflate'
        };
        if (options.headers && typeof options.headers === 'object') {
            var hk = Object.keys(options.headers);
            for (var hi = 0; hi < hk.length; hi++) {
                var hKey = hk[hi];
                var hVal = sanitizeHeaderValue(options.headers[hKey]);
                if (hVal) {
                    reqHdrs[hKey] = hVal;
                }
            }
        }
        if (method === 'POST' && options.bodyText && !reqHdrs['Content-Length']) {
            reqHdrs['Content-Length'] = String(Buffer.byteLength(String(options.bodyText), 'utf8'));
        }
        var finalReqHdrs = { Host: safeTarget.host };
        var rKeys = Object.keys(reqHdrs);
        for (var ri = 0; ri < rKeys.length; ri++) {
            finalReqHdrs[rKeys[ri]] = reqHdrs[rKeys[ri]];
        }
        var reqOpts = {
            hostname: safeTarget.resolvedIp || safeTarget.hostname,
            port: safeTarget.port,
            path: safeTarget.path,
            method: method,
            headers: finalReqHdrs,
            servername: safeTarget.hostname,
            rejectUnauthorized: false,
            agent: safeTarget.protocol === 'https:' ? httpsInsecureDirectAgent : false
        };
        var done = false;
        var finish = function(err, resPayload) {
            if (done) {
                return;
            }
            done = true;
            callback(err, resPayload);
        };
        var t0 = Date.now();
        var upReq = mod.request(reqOpts, function(upRes) {
            var code = upRes.statusCode || 0;
            if ((code === 301 || code === 302 || code === 303 || code === 307 || code === 308) && upRes.headers && upRes.headers.location && remRedirects > 0) {
                try { upRes.resume(); } catch (eRes) {}
                var nextUrl = url.resolve(targetUrl, String(upRes.headers.location));
                return fetchUrlBufferSafe(nextUrl, options, finish, remRedirects - 1);
            }
            if (method === 'HEAD') {
                try { upRes.resume(); } catch (eHRes) {}
                return finish(null, {
                    statusCode: code,
                    headers: upRes.headers || {},
                    latencyMs: Math.max(1, Date.now() - t0),
                    buffer: allocBufferUtf8('')
                });
            }
            var chunks = [];
            var total = 0;
            var aborted = false;
            upRes.on('data', function(c) {
                if (aborted) {
                    return;
                }
                var b = Buffer.isBuffer(c) ? c : allocBufferUtf8(c);
                total += b.length;
                if (total > maxBytes) {
                    aborted = true;
                    try { upReq.abort(); } catch (eAb) {}
                    return finish(new Error('Upstream payload exceeds byte limit'));
                }
                chunks.push(b);
            });
            upRes.on('end', function() {
                if (aborted) {
                    return;
                }
                var rawBuf = Buffer.concat(chunks);
                var enc = String((upRes.headers && upRes.headers['content-encoding']) || '').toLowerCase();
                decompressArchiveOrEncodingBuffer(rawBuf, enc, function(decBuf) {
                    finish(null, {
                        statusCode: code,
                        headers: upRes.headers || {},
                        latencyMs: Math.max(1, Date.now() - t0),
                        buffer: decBuf || rawBuf
                    });
                });
            });
            upRes.on('error', function(resErr) {
                finish(resErr);
            });
        });
        upReq.on('socket', function(sock) {
            guardUpstreamSocketLookup(sock, upReq);
        });
        upReq.setTimeout(timeoutMs, function() {
            try { upReq.abort(); } catch (eT) {}
            finish(new Error('Upstream request timeout'));
        });
        upReq.on('error', function(reqErr) {
            finish(reqErr);
        });
        if (method === 'POST' && options.bodyText) {
            upReq.write(String(options.bodyText), 'utf8');
        }
        upReq.end();
    });
}

function buildRemoteSetupHtml(endpointUrl) {
    var safeEndpointText = escapeHtmlText(endpointUrl);
    return [
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
        '<meta name="theme-color" content="#070b14">',
        '<meta name="color-scheme" content="dark">',
        '<meta name="apple-mobile-web-app-capable" content="yes">',
        '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
        '<title>VortixTV v2.3.6 Companion Setup &amp; Backup</title>',
        '<style>',
        ':root{color-scheme:dark;--bg:#070b14;--surface:#0e1526;--surface2:#131c31;--line:rgba(148,163,184,0.16);--line-strong:rgba(148,163,184,0.28);--accent:#38bdf8;--brand:#2563eb;--brand-hover:#3b82f6;--ok:#10b981;--warn:#f59e0b;--bad:#ef4444;--text:#f8fafc;--muted:#94a3b8;}',
        '*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}',
        'html{background-color:#070b14;color:var(--text);min-height:100%;height:-webkit-fill-available;-webkit-text-size-adjust:100%;overscroll-behavior-y:none;}',
        'body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;background-color:#070b14;color:var(--text);margin:0;min-height:100%;min-height:100dvh;padding-top:calc(16px + env(safe-area-inset-top,0px));padding-right:calc(16px + env(safe-area-inset-right,0px));padding-bottom:calc(96px + env(safe-area-inset-bottom,0px));padding-left:calc(16px + env(safe-area-inset-left,0px));position:relative;overflow-x:hidden;}',
        'body::before{content:"";position:fixed;top:0;right:0;bottom:0;left:0;z-index:-1;pointer-events:none;background:radial-gradient(ellipse 95% 48% at 50% -8%,rgba(37,99,235,0.24),transparent 66%),radial-gradient(ellipse 65% 40% at 100% 100%,rgba(14,165,233,0.10),transparent 60%),#070b14;}',
        '.wrap{max-width:860px;margin:0 auto;}',
        '.hero{padding:6px 2px 18px;margin-bottom:14px;border-bottom:1px solid var(--line);}',
        '.hero-top{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;}',
        '.brand{font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#fff;}',
        '.brand span{color:var(--accent);}',
        '.ver-meta{font-size:13px;font-weight:500;color:var(--muted);font-variant-numeric:tabular-nums;word-break:break-all;}',
        '.hero-sub{margin:8px 0 0;font-size:14px;color:var(--muted);line-height:1.5;max-width:62ch;}',
        '.pin-bar{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px 18px;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;}',
        '.pin-left{flex:1;min-width:210px;}',
        '.pin-label{font-size:13px;font-weight:600;color:#e2e8f0;margin-bottom:8px;display:block;}',
        '.pin-controls{display:flex;align-items:center;gap:10px;}',
        '.pin-input{width:138px;min-height:46px;padding:10px 12px;border-radius:11px;border:1px solid rgba(245,158,11,0.55);background:#070b14;color:#fde047;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:22px;font-weight:700;letter-spacing:0.24em;text-align:center;font-variant-numeric:tabular-nums;}',
        '.pin-input:focus{outline:none;border-color:#fbbf24;box-shadow:0 0 0 3px rgba(245,158,11,0.22);}',
        '.pin-badge{font-size:13px;font-weight:600;color:var(--muted);display:inline-flex;align-items:center;gap:6px;white-space:nowrap;}',
        '.pin-badge.ok{color:#34d399;}',
        '.pin-badge.err{color:#f87171;}',
        '.tabs{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;padding:5px;margin-bottom:16px;background:var(--surface);border:1px solid var(--line);border-radius:14px;}',
        '.tab-btn{margin:0;min-height:44px;padding:10px 6px;border-radius:10px;border:1px solid transparent;background:transparent;color:var(--muted);font-size:13px;font-weight:600;cursor:pointer;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background-color 0.16s ease,color 0.16s ease,transform 0.12s ease;}',
        '.tab-btn:active{transform:scale(0.98);}',
        '.tab-btn.active{background:var(--brand);color:#fff;box-shadow:0 4px 14px rgba(37,99,235,0.32);}',
        '.tab-panel{display:none;}',
        '.tab-panel.active{display:block;}',
        '.card{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:20px;margin-bottom:16px;}',
        '.card-hdr{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:8px;padding-bottom:12px;border-bottom:1px solid var(--line);flex-wrap:wrap;}',
        '.card-hdr h3{margin:0;font-size:17px;font-weight:700;color:#f8fafc;letter-spacing:-0.01em;}',
        '.card-meta{font-size:12px;font-weight:500;color:var(--muted);white-space:nowrap;}',
        '.card-desc{font-size:14px;color:var(--muted);margin:0 0 14px;line-height:1.5;}',
        'label{display:block;font-size:13px;color:#cbd5e1;margin-top:14px;margin-bottom:6px;font-weight:600;}',
        'input,select,textarea{width:100%;min-height:44px;padding:10px 13px;border-radius:11px;border:1px solid var(--line-strong);background:#070b14;color:#f8fafc;font-size:16px;font-family:inherit;line-height:1.4;-webkit-appearance:none;appearance:none;}',
        'select{background-image:linear-gradient(45deg,transparent 50%,#94a3b8 50%),linear-gradient(135deg,#94a3b8 50%,transparent 50%);background-position:calc(100% - 18px) 50%,calc(100% - 12px) 50%;background-size:6px 6px,6px 6px;background-repeat:no-repeat;padding-right:34px;}',
        'textarea{min-height:96px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;line-height:1.45;}',
        'input[type="file"]{min-height:44px;padding:8px 10px;font-size:14px;color:#cbd5e1;background:rgba(7,11,20,0.75);}',
        'input:focus,select:focus,textarea:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px rgba(56,189,248,0.18);}',
        'button,.btn-link{width:100%;min-height:46px;margin-top:14px;padding:11px 16px;border:none;border-radius:11px;background:var(--brand);color:#fff;font-size:15px;font-weight:600;font-family:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;transition:background-color 0.15s ease,transform 0.12s ease,opacity 0.15s ease;}',
        'button:hover,.btn-link:hover{background:var(--brand-hover);}',
        'button:active,.btn-link:active{transform:scale(0.985);}',
        'button.sec,.btn-link.sec{background:#059669;}',
        'button.sec:hover,.btn-link.sec:hover{background:#10b981;}',
        'button.amber,.btn-link.amber{background:#d97706;}',
        'button.amber:hover,.btn-link.amber:hover{background:#f59e0b;}',
        'button.danger{background:#dc2626;}',
        'button.danger:hover{background:#ef4444;}',
        'button.ghost,.btn-link.ghost{background:var(--surface2);border:1px solid var(--line-strong);color:#e2e8f0;}',
        'button.ghost:hover,.btn-link.ghost:hover{background:#1a2742;}',
        'button.sm,.btn-link.sm{margin-top:0;min-height:44px;padding:9px 14px;font-size:14px;width:auto;white-space:nowrap;}',
        '.row{display:flex;gap:10px;flex-wrap:wrap;}',
        '.row > *{flex:1;min-width:170px;}',
        '.msg{margin-top:12px;font-size:14px;text-align:left;font-weight:500;min-height:20px;line-height:1.45;color:#cbd5e1;word-break:break-word;}',
        '.msg.ok{color:#34d399;}',
        '.msg.err{color:#f87171;}',
        '.msg.busy{color:#7dd3fc;}',
        '.m3u-drop{border:1px dashed rgba(56,189,248,0.42);border-radius:12px;padding:14px;margin-top:14px;background:rgba(15,23,42,0.55);}',
        '.save-bar{display:none;margin-top:12px;padding:12px 14px;border-radius:12px;background:rgba(16,185,129,0.10);border:1px solid rgba(16,185,129,0.34);}',
        '.save-bar.show{display:block;}',
        '.save-bar-hint{font-size:13px;color:#a7f3d0;margin:0 0 10px;line-height:1.4;}',
        '.save-bar .row{margin-top:0;}',
        '.save-bar .row button,.save-bar .row .btn-link{margin-top:0;}',
        'details.adv{margin-top:16px;border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:rgba(7,11,20,0.45);}',
        'details.adv summary{cursor:pointer;font-size:14px;font-weight:600;color:#93c5fd;min-height:28px;display:flex;align-items:center;}',
        '.dvr-list{margin-top:14px;max-height:280px;overflow-y:auto;}',
        '.dvr-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border:1px solid var(--line);border-radius:11px;background:#070b14;margin-bottom:8px;}',
        '.dvr-meta{font-size:13px;color:#cbd5e1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;}',
        '.sync-code-box{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:20px;font-weight:700;letter-spacing:0.22em;text-align:center;color:#7dd3fc;font-variant-numeric:tabular-nums;}',
        '.rc-now-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 15px;border-radius:13px;background:linear-gradient(145deg,rgba(37,99,235,0.16),rgba(15,23,42,0.85));border:1px solid rgba(56,189,248,0.28);margin-bottom:14px;}',
        '.rc-now-info{min-width:0;flex:1;}',
        '.rc-now-kicker{font-size:11px;font-weight:700;letter-spacing:0.09em;text-transform:uppercase;color:#7dd3fc;margin-bottom:3px;}',
        '.rc-now-title{font-size:16px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
        '.rc-now-sub{font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;}',
        '.rc-search-row{display:flex;gap:8px;margin-top:8px;}',
        '.rc-search-row input{flex:1;min-width:0;}',
        '.rc-search-row button{margin-top:0;width:auto;min-width:118px;}',
        '.rc-top-strip{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;}',
        '.rc-top-strip button{margin-top:0;min-height:44px;font-size:13px;padding:9px 8px;}',
        '.rc-dpad-wrap{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;max-width:276px;margin:6px auto 14px;}',
        '.rc-dpad-btn{margin-top:0;min-height:60px;border-radius:16px;font-size:20px;font-weight:700;background:var(--surface2);border:1px solid var(--line-strong);color:#f8fafc;}',
        '.rc-dpad-btn:active{transform:scale(0.95);background:#1e3a8a;}',
        '.rc-dpad-ok{background:linear-gradient(145deg,#3b82f6,#1d4ed8);border-color:rgba(147,197,253,0.65);font-size:17px;box-shadow:0 6px 18px rgba(37,99,235,0.42);}',
        '.rc-dpad-empty{pointer-events:none;}',
        '.rc-media-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px;}',
        '.rc-media-grid button{margin-top:0;min-height:46px;font-size:13px;padding:8px 6px;}',
        '.rc-rocker-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;}',
        '.rc-rocker-grid button{margin-top:0;min-height:46px;font-size:13px;padding:8px 4px;}',
        '.rc-ch-list{margin-top:10px;max-height:260px;overflow-y:auto;display:grid;grid-template-columns:repeat(2,1fr);gap:8px;}',
        '.rc-ch-btn{margin-top:0;min-height:44px;padding:9px 11px;border-radius:11px;background:#070b14;border:1px solid var(--line);color:#e2e8f0;font-size:13px;font-weight:600;justify-content:flex-start;text-align:left;overflow:hidden;}',
        '.rc-ch-btn:hover{background:#131c31;border-color:var(--accent);}',
        '.rc-ch-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;}',
        '.rc-ch-tag{font-size:11px;color:#fbbf24;flex-shrink:0;}',
        '@media (max-width:600px){.tabs{grid-template-columns:repeat(3,1fr);}.card{padding:16px;}.pin-bar{padding:14px 16px;}.pin-controls{width:100%;}.pin-input{flex:1;max-width:160px;}.row > *{min-width:100%;}.save-bar .row > *{min-width:calc(50% - 6px);}.rc-ch-list{grid-template-columns:1fr;}}',
        '</style></head><body><div class="wrap">',
        '<header class="hero"><div class="hero-top">',
        '<div class="brand">Vortix<span>TV</span> Companion</div>',
        '<span class="ver-meta">v2.3.6 &middot; ' + safeEndpointText + '</span>',
        '</div><p class="hero-sub">Control your TV with a live touch remote, type instant searches, switch channels, and manage portals, subtitles, and backups over Wi-Fi.</p></header>',
        '<section class="pin-bar" aria-label="TV Pairing PIN">',
        '<div class="pin-left"><span class="pin-label">4-Digit TV Pairing PIN</span>',
        '<div class="pin-controls"><input id="pin" class="pin-input" maxlength="4" placeholder="0000" inputmode="numeric" autocomplete="one-time-code">',
        '<button type="button" class="ghost sm" onclick="verifyPinAction()">Verify PIN</button></div></div>',
        '<span id="pinVerifyBadge" class="pin-badge">Enter PIN to Pair</span>',
        '</section>',
        '<nav class="tabs" role="tablist">',
        '<button type="button" id="tab-btn-portals" class="tab-btn active" onclick="showTab(\'portals\')">Portals &amp; M3U</button>',
        '<button type="button" id="tab-btn-integrations" class="tab-btn" onclick="showTab(\'integrations\')">APIs &amp; Subs</button>',
        '<button type="button" id="tab-btn-sync" class="tab-btn" onclick="showTab(\'sync\')">Sync &amp; Backup</button>',
        '<button type="button" id="tab-btn-media" class="tab-btn" onclick="showTab(\'media\')">Favs &amp; DVR</button>',
        '<button type="button" id="tab-btn-remote" class="tab-btn" onclick="showTab(\'remote\')">Remote Pad</button>',
        '</nav>',
        '<section id="sec-remote" class="tab-panel">',
        '<div class="card">',
        '<div class="card-hdr"><h3>Phone Remote Control Pad</h3><span class="card-meta">Live LAN Control</span></div>',
        '<div class="rc-now-bar"><div class="rc-now-info"><div id="rcNowKicker" class="rc-now-kicker">TV STATUS</div><div id="rcNowTitle" class="rc-now-title">Pair with PIN to sync TV status</div><div id="rcNowSub" class="rc-now-sub">Enter the 4-digit PIN shown on your TV</div></div>',
        '<button type="button" class="ghost sm" onclick="refreshRemoteState(true)">Sync</button></div>',
        '<label for="remoteSearchInput" style="margin-top:0;">Instant Phone Keyboard Search</label>',
        '<div class="rc-search-row"><input id="remoteSearchInput" placeholder="Search channels, movies, or shows on TV..." onkeydown="if(event.key===\'Enter\'){event.preventDefault();sendRemoteSearch();}">',
        '<button type="button" onclick="sendRemoteSearch()">Search TV</button></div>',
        '<div class="rc-top-strip" style="margin-top:14px;">',
        '<button type="button" class="ghost" onclick="sendRemoteKey(\'home\')">🏠 Home</button>',
        '<button type="button" class="ghost" onclick="sendRemoteKey(\'epg\')">📅 TV Guide</button>',
        '<button type="button" class="ghost" onclick="sendRemoteAmbient()">✨ Ambient</button>',
        '</div>',
        '<div class="rc-dpad-wrap" aria-label="TV Directional Pad">',
        '<div class="rc-dpad-empty"></div><button type="button" class="rc-dpad-btn" aria-label="Up" onclick="sendRemoteKey(\'up\')">▲</button><div class="rc-dpad-empty"></div>',
        '<button type="button" class="rc-dpad-btn" aria-label="Left" onclick="sendRemoteKey(\'left\')">◀</button><button type="button" class="rc-dpad-btn rc-dpad-ok" onclick="sendRemoteKey(\'ok\')">OK</button><button type="button" class="rc-dpad-btn" aria-label="Right" onclick="sendRemoteKey(\'right\')">▶</button>',
        '<div class="rc-dpad-empty"></div><button type="button" class="rc-dpad-btn" aria-label="Down" onclick="sendRemoteKey(\'down\')">▼</button><div class="rc-dpad-empty"></div>',
        '</div>',
        '<div class="rc-media-grid">',
        '<button type="button" class="ghost" onclick="sendRemoteKey(\'back\')">↩ Back</button>',
        '<button type="button" class="sec" onclick="sendRemoteKey(\'playpause\')">⏯ Play / Pause</button>',
        '<button type="button" class="ghost" onclick="sendRemoteKey(\'mute\')">🔇 Mute</button>',
        '</div>',
        '<div class="rc-rocker-grid">',
        '<button type="button" class="ghost" onclick="sendRemoteKey(\'ch_down\')">CH −</button>',
        '<button type="button" class="ghost" onclick="sendRemoteKey(\'ch_up\')">CH +</button>',
        '<button type="button" class="ghost" onclick="sendRemoteKey(\'vol_down\')">VOL −</button>',
        '<button type="button" class="ghost" onclick="sendRemoteKey(\'vol_up\')">VOL +</button>',
        '</div>',
        '<div id="remoteStatus" class="msg"></div>',
        '</div>',
        '<div class="card"><div class="card-hdr"><h3>One-Tap Channel Switcher</h3><span id="rcChCount" class="card-meta">0 channels</span></div>',
        '<p class="card-desc">Tap any favorite, recent, or live channel from your TV to switch instantly.</p>',
        '<input id="remoteChFilter" placeholder="Filter channels..." oninput="renderRemoteChannels()">',
        '<div id="remoteChannelList" class="rc-ch-list"></div>',
        '</div></section>',
        '<section id="sec-portals" class="tab-panel active"><div class="card">',
        '<div class="card-hdr"><h3>Provider Credentials &amp; Playlist</h3><span class="card-meta">Stalker / Xtream / M3U</span></div>',
        '<p class="card-desc">Push a Stalker MAC portal, Xtream Codes account, or M3U/M3U8 playlist straight to your TV.</p>',
        '<label for="name">Profile Name</label><input id="name" placeholder="Living Room TV" value="Living Room 4K">',
        '<label for="type">Provider Type</label><select id="type" onchange="syncType()"><option value="stalker">Stalker MAC Portal</option><option value="xtream">Xtream Codes API</option><option value="m3u">M3U / M3U8 Playlist</option></select>',
        '<div id="grp-stalker">',
        '<label for="portal">Stalker Portal URL</label><input id="portal" placeholder="http://example.com/stalker_portal/c/">',
        '<label for="mac">Stalker MAC Address</label><input id="mac" placeholder="00:1A:79:XX:XX:XX">',
        '</div>',
        '<div id="grp-xtream" style="display:none">',
        '<label for="xtreamUrl">Xtream Server URL</label><input id="xtreamUrl" placeholder="http://server.example.com:8080">',
        '<label for="xtreamUser">Xtream Username</label><input id="xtreamUser" placeholder="username">',
        '<label for="xtreamPass">Xtream Password</label><input id="xtreamPass" type="password" placeholder="password">',
        '</div>',
        '<div id="grp-m3u" style="display:none">',
        '<label for="m3uUrl">M3U Playlist URL</label><input id="m3uUrl" placeholder="https://example.com/playlist.m3u8">',
        '<div class="m3u-drop">',
        '<label for="m3uFile" style="margin-top:0;color:#93c5fd;">Or Upload .M3U / .M3U8 File from Device</label>',
        '<input id="m3uFile" type="file" accept=".m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain" onchange="handleM3uFileSelect()">',
        '<div id="m3uFileInfo" style="font-size:13px;color:#cbd5e1;margin-top:8px;">No local playlist file selected</div>',
        '</div></div>',
        '<details class="adv"><summary>Advanced XMLTV EPG &amp; Custom HTTP Headers</summary>',
        '<label for="epgUrl">Custom XMLTV EPG URL (Optional)</label><input id="epgUrl" placeholder="http://example.com/epg.xml.gz">',
        '<label for="epgOffsetHours">EPG Time-Shift Offset (Hours)</label><select id="epgOffsetHours"><option value="-4">-4h</option><option value="-3">-3h</option><option value="-2">-2h</option><option value="-1">-1h</option><option value="0" selected>0h (Auto UTC)</option><option value="1">+1h</option><option value="2">+2h</option><option value="3">+3h</option><option value="4">+4h</option></select>',
        '<div class="row">',
        '<div><label for="userAgent">User-Agent Override</label><input id="userAgent" placeholder="Default / VLC / TiviMate"></div>',
        '<div><label for="httpReferer">HTTP Referer Override</label><input id="httpReferer" placeholder="https://example.com/"></div>',
        '</div></details>',
        '<button type="button" id="sendBtn" onclick="pushCfg()">Push Profile / M3U to TV</button>',
        '<div id="status" class="msg"></div>',
        '</div></section>',
        '<section id="sec-integrations" class="tab-panel">',
        '<div class="card"><div class="card-hdr"><h3>TMDB, Trakt &amp; OpenSubtitles Keys</h3><span class="card-meta">Stored locally on TV</span></div>',
        '<p class="card-desc">Paste optional personal API tokens from your phone keyboard so you never have to type long keys on the TV remote.</p>',
        '<label for="tmdbKey">TMDB API Key (Posters, Cast &amp; Trailers)</label><input id="tmdbKey" placeholder="Optional TMDB v3 API Key">',
        '<div class="row">',
        '<div><label for="traktUser">Trakt Username</label><input id="traktUser" placeholder="username"></div>',
        '<div><label for="traktToken">Trakt Access Token</label><input id="traktToken" type="password" placeholder="Optional OAuth token"></div>',
        '</div>',
        '<label for="openSubKey">OpenSubtitles API Key (Optional — Keyless Search Built-In)</label><input id="openSubKey" type="password" placeholder="Optional OpenSubtitles.com REST API key">',
        '<div class="row">',
        '<div><label for="openSubUser">OpenSubtitles Username (Optional)</label><input id="openSubUser" placeholder="OpenSubtitles username"></div>',
        '<div><label for="openSubPass">OpenSubtitles Password (Optional)</label><input id="openSubPass" type="password" placeholder="OpenSubtitles password"></div>',
        '</div>',
        '<button type="button" class="sec" onclick="pushIntegrations()">Save Integrations to TV</button>',
        '<div id="integrationsStatus" class="msg"></div></div>',
        '<div class="card"><div class="card-hdr"><h3>External Subtitle Upload (.SRT / .VTT)</h3><span class="card-meta">Max 5 MB</span></div>',
        '<p class="card-desc">Send a local .SRT or .VTT subtitle file straight to the active TV video player.</p>',
        '<label for="subName">Subtitle Track Label (Optional)</label><input id="subName" placeholder="e.g. English (External)">',
        '<div class="m3u-drop"><label for="subFile" style="margin-top:0;color:#93c5fd;">Choose .SRT or .VTT File</label>',
        '<input id="subFile" type="file" accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain" onchange="handleSubFileSelect()">',
        '<div id="subFileInfo" style="font-size:13px;color:#cbd5e1;margin-top:8px;">No subtitle file selected</div></div>',
        '<div class="row"><button type="button" id="sendSubBtn" onclick="pushSubtitle()">Send Subtitle to TV</button>',
        '<button type="button" class="danger" onclick="clearRemoteSubtitle()">Clear Subtitle</button></div>',
        '<div id="subStatus" class="msg"></div></div></section>',
        '<section id="sec-sync" class="tab-panel">',
        '<div class="card"><div class="card-hdr"><h3>Full .JSON Backup &amp; Restore</h3><span class="card-meta">Profiles, Favorites &amp; Settings</span></div>',
        '<p class="card-desc">Save all TV profiles, favorites, watch history, and settings as a .JSON file, or restore a previous backup onto your TV.</p>',
        '<div class="row"><button type="button" id="btnDownloadBackup" class="sec" onclick="downloadBackup()">Download .JSON Backup</button><button type="button" class="amber" onclick="restoreBackup()">Restore Backup to TV</button></div>',
        '<div id="backupSaveBar" class="save-bar"><p id="backupSaveHint" class="save-bar-hint">Backup ready — tap Save .JSON File if your browser did not open the download prompt automatically.</p>',
        '<div class="row"><a id="backupDirectLink" class="btn-link sec" href="#" download="vortixtv-backup.json">Save .JSON File</a><button type="button" class="ghost" onclick="copyBackupJson()">Copy JSON</button></div></div>',
        '<div id="backupStatus" class="msg"></div>',
        '<div class="m3u-drop"><label for="backupFile" style="margin-top:0;color:#93c5fd;">Upload .JSON Backup File (Max 5 MB)</label>',
        '<input id="backupFile" type="file" accept=".json,application/json,text/plain" onchange="handleBackupFileSelect()">',
        '<div id="backupFileInfo" style="font-size:13px;color:#cbd5e1;margin-top:8px;">No backup file selected (or paste JSON below)</div></div>',
        '<label for="backupJson">Backup JSON Payload</label><textarea id="backupJson" rows="4" placeholder=\'{"version":2,"profiles":[...]}\'></textarea>',
        '</div>',
        '<div class="card"><div class="card-hdr"><h3>Cross-Device Sync Code</h3><span class="card-meta">VTX1 / 6-Digit</span></div>',
        '<p class="card-desc">Transfer profiles, favorites, custom groups, keymaps, and watchlist rules with a 6-digit LAN code or portable VTX1 string.</p>',
        '<div class="row"><div><label for="syncLanCode">6-Digit LAN Sync Code</label><input id="syncLanCode" class="sync-code-box" maxlength="6" placeholder="123456" inputmode="numeric"></div>',
        '<div style="display:flex;align-items:flex-end;gap:8px;"><button type="button" class="ghost" onclick="pullLanSyncCode()">Pull Code</button><button type="button" class="sec" onclick="pushLanSyncCode()">Push to TV</button></div></div>',
        '<label for="syncCodeInput">Portable Sync Code Payload (VTX1:...)</label><textarea id="syncCodeInput" rows="3" placeholder="VTX1:..."></textarea>',
        '<div id="syncCodeStatus" class="msg"></div></div></section>',
        '<section id="sec-media" class="tab-panel"><div class="card">',
        '<div class="card-hdr"><h3>Favorites .M3U &amp; DVR Recordings</h3><span class="card-meta">LAN Export</span></div>',
        '<p class="card-desc">Export your TV Favorites list as .M3U or download and manage recorded .TS DVR clips stored on the TV.</p>',
        '<div class="row"><button type="button" class="sec" onclick="downloadFavoritesM3u()">Download Favorites .M3U</button><button type="button" onclick="refreshDvrList()">Load DVR Clips</button></div>',
        '<div id="favSaveBar" class="save-bar"><p id="favSaveHint" class="save-bar-hint">Favorites ready — tap Save .M3U File if your browser did not open the download prompt automatically.</p>',
        '<div class="row"><a id="favDirectLink" class="btn-link sec" href="#" download="vortixtv-favorites.m3u">Save .M3U File</a></div></div>',
        '<div id="dvrList" class="dvr-list"></div><div id="lanMediaStatus" class="msg"></div>',
        '</div></section></div>',
        '<script>',
        'var uploadedM3uName="";var uploadedM3uRaw="";var uploadedSubName="";var uploadedSubRaw="";var uploadedBackupRaw="";var cachedRemoteChannels=[];var remoteStateTimer=null;var activeCompanionTab="portals";',
        'function setMsg(el,txt,kind){if(!el)return;el.textContent=txt;el.className="msg"+(kind?(" "+kind):"");}',
        'function getPinVal(){var p=document.getElementById("pin");return p?String(p.value||"").trim():"";}',
        'function fetchWithTimeout(url,opts,ms){var o=opts||{};o.cache="no-store";var timer=null;var ctrl=(typeof AbortController!=="undefined")?new AbortController():null;if(ctrl){o.signal=ctrl.signal;}return new Promise(function(resolve,reject){timer=setTimeout(function(){if(ctrl){try{ctrl.abort();}catch(e){}}reject(new Error("Connection timed out — check that TV is awake on the same Wi-Fi"));},ms||12000);fetch(url,o).then(function(r){clearTimeout(timer);resolve(r);},function(err){clearTimeout(timer);reject(err);});});}',
        'function parseErrResp(r){return r.text().then(function(t){try{var j=JSON.parse(t);if(j&&j.error)return j.error;}catch(e){}return "HTTP "+r.status;});}',
        'function showTab(name){activeCompanionTab=name;var tabs=["portals","integrations","sync","media","remote"];for(var i=0;i<tabs.length;i++){var t=tabs[i];var btn=document.getElementById("tab-btn-"+t);var pan=document.getElementById("sec-"+t);if(btn)btn.className="tab-btn"+(t===name?" active":"");if(pan)pan.className="tab-panel"+(t===name?" active":"");}if(name==="remote"&&getPinVal().length===4){refreshRemoteState(false);}}',
        'function renderRemoteChannels(){var box=document.getElementById("remoteChannelList");var cnt=document.getElementById("rcChCount");var fEl=document.getElementById("remoteChFilter");if(!box)return;var q=fEl?String(fEl.value||"").trim().toLowerCase():"";box.textContent="";var list=[];for(var i=0;i<cachedRemoteChannels.length;i++){var c=cachedRemoteChannels[i];if(!c||!c.name)continue;if(q&&c.name.toLowerCase().indexOf(q)===-1&&String(c.num||"").indexOf(q)===-1)continue;list.push(c);}if(cnt)cnt.textContent=list.length+" channel"+(list.length===1?"":"s");if(list.length===0){var empty=document.createElement("div");empty.style.cssText="font-size:13px;color:#94a3b8;padding:8px 2px;grid-column:1/-1;";empty.textContent=cachedRemoteChannels.length>0?"No matching channels":"Pair with your TV PIN and press Sync to load quick channels.";box.appendChild(empty);return;}for(var j=0;j<list.length;j++){(function(ch){var b=document.createElement("button");b.type="button";b.className="rc-ch-btn";var sp=document.createElement("span");sp.className="rc-ch-name";sp.textContent=(ch.num?(ch.num+". "):"")+ch.name;b.appendChild(sp);if(ch.isFav||ch.isRecent){var tg=document.createElement("span");tg.className="rc-ch-tag";tg.textContent=ch.isFav?"★":"↺";b.appendChild(tg);}b.onclick=function(){sendRemoteTune(ch.id,ch.name);};box.appendChild(b);})(list[j]);}}',
        'function refreshRemoteState(showFeedback){var pin=getPinVal();var st=document.getElementById("remoteStatus");if(!pin){if(showFeedback)setMsg(st,"Enter the 4-digit TV Pairing PIN above first.","err");return;}fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"remote_state",pin:pin})},8000).then(function(r){if(!r.ok){return parseErrResp(r).then(function(m){throw new Error(m);});}return r.json();}).then(function(d){if(!d||!d.ok||!d.state)return;var s=d.state;var kEl=document.getElementById("rcNowKicker");var tEl=document.getElementById("rcNowTitle");var subEl=document.getElementById("rcNowSub");if(s.nowPlaying&&s.nowPlaying.title){if(kEl)kEl.textContent=s.ambientActive?"OLED AMBIENT ACTIVE":(s.isPaused?"PAUSED ON TV":(s.nowPlaying.isRadio?"RADIO MODE":"NOW PLAYING ON TV"));if(tEl)tEl.textContent=s.nowPlaying.title;if(subEl)subEl.textContent=s.nowPlaying.subtitle||(s.isMuted?"Audio muted":"Playing live on TV");}else{if(kEl)kEl.textContent=s.ambientActive?"OLED AMBIENT ACTIVE":"TV CONNECTED";if(tEl)tEl.textContent="VortixTV Ready";if(subEl)subEl.textContent="Use D-Pad, Search, or tap a channel below";}cachedRemoteChannels=Array.isArray(s.channels)?s.channels:[];renderRemoteChannels();if(showFeedback)setMsg(st,"✓ Synced with TV.","ok");}).catch(function(e){if(showFeedback)setMsg(st,"✕ "+e.message,"err");});}',
        'function postRemoteCmd(payload,okText){var pin=getPinVal();var st=document.getElementById("remoteStatus");if(!pin){setMsg(st,"Enter the 4-digit TV Pairing PIN above first.","err");return;}var body={action:"remote_cmd",pin:pin,cmd:payload};fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify(body)},8000).then(function(r){if(!r.ok){return parseErrResp(r).then(function(m){throw new Error(m);});}return r.json();}).then(function(d){if(d&&d.ok){setMsg(st,okText||"✓ Sent to TV","ok");setTimeout(function(){refreshRemoteState(false);},900);}else{setMsg(st,"✕ "+((d&&d.error)||"Failed"),"err");}}).catch(function(e){setMsg(st,"✕ "+e.message,"err");});}',
        'function sendRemoteKey(k){postRemoteCmd({action:"key",key:k},"✓ Sent: "+String(k).toUpperCase().replace("_"," "));}',
        'function sendRemoteAmbient(){postRemoteCmd({action:"ambient",mode:"toggle"},"✓ Toggled OLED Ambient screen on TV");}',
        'function sendRemoteSearch(){var inp=document.getElementById("remoteSearchInput");var q=inp?String(inp.value||"").trim():"";var st=document.getElementById("remoteStatus");if(!q){setMsg(st,"Type a search term first.","err");return;}postRemoteCmd({action:"search",query:q},"✓ Searching TV for: "+q);}',
        'function sendRemoteTune(cid,cname){postRemoteCmd({action:"tune",channelId:cid,channelName:cname,mode:"live"},"✓ Tuning TV to: "+cname);}',
        'function ensureRemoteAutoRefresh(){if(remoteStateTimer)return;remoteStateTimer=setInterval(function(){if(activeCompanionTab==="remote"&&getPinVal().length===4&&!document.hidden){refreshRemoteState(false);}},4500);}',
        'function verifyPinAction(){var pin=getPinVal();var b=document.getElementById("pinVerifyBadge");if(!pin){b.className="pin-badge err";b.textContent="Enter 4-Digit PIN";return;}b.className="pin-badge";b.textContent="Checking...";fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"verify_pin",pin:pin})},10000).then(function(r){return r.json();}).then(function(d){if(d.ok){b.className="pin-badge ok";b.textContent="Paired with TV ✓";ensureRemoteAutoRefresh();refreshRemoteState(false);}else{b.className="pin-badge err";b.textContent="✕ "+(d.error||"Invalid PIN");}}).catch(function(e){b.className="pin-badge err";b.textContent="✕ "+e.message;});}',
        'function pushIntegrations(){var pin=getPinVal();var st=document.getElementById("integrationsStatus");if(!pin){setMsg(st,"Enter the 4-digit TV Pairing PIN above first.","err");return;}setMsg(st,"Sending API keys to TV...","busy");fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"save_integrations",pin:pin,tmdbApiKey:document.getElementById("tmdbKey").value,traktUser:document.getElementById("traktUser").value,traktToken:document.getElementById("traktToken").value,openSubApiKey:document.getElementById("openSubKey").value,openSubUser:document.getElementById("openSubUser").value,openSubPass:document.getElementById("openSubPass").value})},12000).then(function(r){return r.json();}).then(function(d){setMsg(st,d.ok?"✓ API keys queued for TV! Settings will update automatically.":"✕ "+(d.error||"Failed"),d.ok?"ok":"err");}).catch(function(e){setMsg(st,"✕ "+e.message,"err");});}',
        'function pushLanSyncCode(){var pin=getPinVal();var raw=String(document.getElementById("syncCodeInput").value||"").trim();var code=String(document.getElementById("syncLanCode").value||"").trim();var st=document.getElementById("syncCodeStatus");if(!pin){setMsg(st,"Enter the 4-digit TV Pairing PIN above first.","err");return;}if(!raw&&!code){setMsg(st,"Paste a VTX1:... sync code or enter a 6-digit code.","err");return;}setMsg(st,"Pushing sync code to TV...","busy");fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"push_sync_code",pin:pin,code:code,payload:raw})},12000).then(function(r){return r.json();}).then(function(d){if(d.ok){if(d.code)document.getElementById("syncLanCode").value=d.code;setMsg(st,"✓ Sync code sent to TV ("+(d.code||"VTX1")+")!","ok");}else{setMsg(st,"✕ "+(d.error||"Failed"),"err");}}).catch(function(e){setMsg(st,"✕ "+e.message,"err");});}',
        'function pullLanSyncCode(){var pin=getPinVal();var code=String(document.getElementById("syncLanCode").value||"").trim();var st=document.getElementById("syncCodeStatus");if(!pin){setMsg(st,"Enter the 4-digit TV Pairing PIN above first.","err");return;}setMsg(st,"Fetching sync payload...","busy");fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"pull_sync_code",pin:pin,code:code})},12000).then(function(r){return r.json();}).then(function(d){if(d.ok){if(d.code)document.getElementById("syncLanCode").value=d.code;if(d.payload)document.getElementById("syncCodeInput").value=d.payload;setMsg(st,"✓ Sync payload loaded"+(d.code?" (Code: "+d.code+")":"")+".","ok");}else{setMsg(st,"✕ "+(d.error||"Not found"),"err");}}).catch(function(e){setMsg(st,"✕ "+e.message,"err");});}',
        'function syncType(){var t=document.getElementById("type").value;document.getElementById("grp-stalker").style.display=(t==="stalker"?"block":"none");document.getElementById("grp-xtream").style.display=(t==="xtream"?"block":"none");document.getElementById("grp-m3u").style.display=(t==="m3u"?"block":"none");}',
        'function handleM3uFileSelect(){var inp=document.getElementById("m3uFile");var info=document.getElementById("m3uFileInfo");var f=inp&&inp.files?inp.files[0]:null;uploadedM3uName="";uploadedM3uRaw="";if(!f){if(info)info.textContent="No local playlist file selected";return;}if(!/\\.(m3u8?|txt)$/i.test(f.name)){if(info)info.textContent="Please choose a .m3u or .m3u8 file";return;}if(f.size>22020096){if(info)info.textContent="File exceeds 21 MB limit";return;}if(info)info.textContent="Reading "+f.name+"...";var r=new FileReader();r.onload=function(){var txt=String(r.result||"");if(!/#ext/i.test(txt)&&!/^https?:\\/\\//im.test(txt)){if(info)info.textContent="Invalid M3U/M3U8 content";return;}uploadedM3uName=f.name;uploadedM3uRaw=txt;if(info)info.textContent="✓ Ready: "+f.name+" ("+Math.round(txt.length/1024)+" KB)";};r.readAsText(f);}',
        'function handleSubFileSelect(){var inp=document.getElementById("subFile");var info=document.getElementById("subFileInfo");var f=inp&&inp.files?inp.files[0]:null;uploadedSubName="";uploadedSubRaw="";if(!f){if(info)info.textContent="No subtitle file selected";return;}if(!/\\.(srt|vtt)$/i.test(f.name)){if(info)info.textContent="Please choose a .srt or .vtt file";return;}if(f.size>5242880){if(info)info.textContent="Subtitle file exceeds 5 MB limit";return;}if(info)info.textContent="Reading "+f.name+"...";var r=new FileReader();r.onload=function(){var txt=String(r.result||"");var cues=txt.match(/-->/g);if(!cues||cues.length===0){if(info)info.textContent="Invalid subtitle file (no cue timestamps found)";return;}uploadedSubName=f.name;uploadedSubRaw=txt;var lbl=document.getElementById("subName");if(lbl&&!lbl.value){lbl.value=f.name.replace(/\\.(srt|vtt)$/i,"");}if(info)info.textContent="✓ Ready: "+f.name+" ("+Math.max(1,Math.round(txt.length/1024))+" KB • ~"+cues.length+" cues)";};r.readAsText(f);}',
        'function handleBackupFileSelect(){var inp=document.getElementById("backupFile");var info=document.getElementById("backupFileInfo");var f=inp&&inp.files?inp.files[0]:null;uploadedBackupRaw="";if(!f){if(info)info.textContent="No backup file selected (or paste JSON below)";return;}if(!/\\.json$/i.test(f.name)&&f.type!=="application/json"&&f.type!=="text/plain"){if(info)info.textContent="Please select a .json backup file";return;}if(f.size>5242880){if(info)info.textContent="Backup file exceeds 5 MB limit";return;}if(info)info.textContent="Reading "+f.name+"...";var r=new FileReader();r.onload=function(){var txt=String(r.result||"");try{var parsed=JSON.parse(txt);if(!parsed||typeof parsed!=="object"||(!parsed.storage&&!Array.isArray(parsed.profiles))){throw new Error("Missing storage/profiles");}}catch(ex){if(info)info.textContent="Invalid VortixTV backup JSON: "+ex.message;return;}uploadedBackupRaw=txt;var ta=document.getElementById("backupJson");if(ta){ta.value=txt;}var pLen=Array.isArray(parsed.profiles)?parsed.profiles.length:0;if(info)info.textContent="✓ Ready: "+f.name+" ("+pLen+" profile(s))";};r.readAsText(f);}',
        'function pushSubtitle(){var pin=getPinVal();var st=document.getElementById("subStatus");if(!pin){setMsg(st,"Enter the 4-digit TV Pairing PIN above first.","err");return;}if(!uploadedSubRaw){setMsg(st,"Choose a valid .srt or .vtt file first.","err");return;}setMsg(st,"Uploading "+uploadedSubName+"...","busy");fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"upload_subtitle",pin:pin,name:document.getElementById("subName").value,fileName:uploadedSubName,rawText:uploadedSubRaw})},15000).then(function(r){return r.json();}).then(function(d){setMsg(st,d.ok?"✓ Subtitle sent to TV ("+d.fileName+")! Open Audio/Subs or play a video to display.":"✕ "+(d.error||"Upload failed"),d.ok?"ok":"err");}).catch(function(e){setMsg(st,"✕ "+e.message,"err");});}',
        'function clearRemoteSubtitle(){var pin=getPinVal();var st=document.getElementById("subStatus");if(!pin){setMsg(st,"Enter the 4-digit TV Pairing PIN above first.","err");return;}fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"clear_subtitle",pin:pin})},10000).then(function(r){return r.json();}).then(function(d){if(d.ok){uploadedSubName="";uploadedSubRaw="";var inp=document.getElementById("subFile");if(inp)inp.value="";var info=document.getElementById("subFileInfo");if(info)info.textContent="No subtitle file selected";setMsg(st,"✓ Cleared external subtitle on TV.","ok");}else{setMsg(st,"✕ "+(d.error||"Clear failed"),"err");}}).catch(function(e){setMsg(st,"✕ "+e.message,"err");});}',
        'function pushCfg(){',
        'var pin=getPinVal();var pType=document.getElementById("type").value;var st=document.getElementById("status");var uaVal=document.getElementById("userAgent").value;var refVal=document.getElementById("httpReferer").value;',
        'if(!pin){setMsg(st,"Enter the 4-digit TV Pairing PIN above first.","err");return;}',
        'if(pType==="m3u"&&uploadedM3uRaw){setMsg(st,"Uploading "+uploadedM3uName+"...","busy");fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"upload_m3u",pin:pin,name:document.getElementById("name").value,fileName:uploadedM3uName,rawText:uploadedM3uRaw,epgUrl:document.getElementById("epgUrl").value,epgOffsetHours:Number(document.getElementById("epgOffsetHours").value)||0,userAgent:uaVal,httpReferer:refVal})},25000).then(function(r){return r.json();}).then(function(d){setMsg(st,d.ok?"✓ Uploaded M3U playlist to TV! Loading catalog...":"✕ "+(d.error||"Upload failed"),d.ok?"ok":"err");}).catch(function(e){setMsg(st,"✕ "+e.message,"err");});return;}',
        'setMsg(st,"Sending profile to TV...","busy");',
        'var payload={pin:pin,name:document.getElementById("name").value,type:pType,portal:document.getElementById("portal").value,mac:document.getElementById("mac").value,xtreamUrl:document.getElementById("xtreamUrl").value,xtreamUser:document.getElementById("xtreamUser").value,xtreamPass:document.getElementById("xtreamPass").value,m3uUrl:document.getElementById("m3uUrl").value,epgUrl:document.getElementById("epgUrl").value,epgOffsetHours:Number(document.getElementById("epgOffsetHours").value)||0,userAgent:uaVal,httpReferer:refVal};',
        'fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify(payload)},12000).then(function(r){return r.json();}).then(function(d){setMsg(st,d.ok?"✓ Sent to TV! Settings will apply automatically.":"✕ "+(d.error||"Failed"),d.ok?"ok":"err");}).catch(function(e){setMsg(st,"✕ "+e.message,"err");});',
        '}',
        'function triggerNativeUrlDownload(dlUrl,fname){var isIos=/iPad|iPhone|iPod/i.test(navigator.userAgent||"")||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);if(isIos){try{window.location.assign(dlUrl);return;}catch(eIos){}}try{var a=document.createElement("a");a.href=dlUrl;if(fname){a.setAttribute("download",fname);}a.style.display="none";document.body.appendChild(a);a.click();document.body.removeChild(a);}catch(e){try{window.location.assign(dlUrl);}catch(e2){window.location.href=dlUrl;}}}',
        'function copyBackupJson(){var ta=document.getElementById("backupJson");var st=document.getElementById("backupStatus");var txt=ta?String(ta.value||"").trim():"";if(!txt){setMsg(st,"Fetch a backup first before copying.","err");return;}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(txt).then(function(){setMsg(st,"✓ Backup JSON copied to clipboard!","ok");}).catch(function(){fallbackCopyTa(ta,st);});}else{fallbackCopyTa(ta,st);}}',
        'function fallbackCopyTa(ta,st){try{ta.focus();ta.select();if(ta.setSelectionRange){ta.setSelectionRange(0,ta.value.length);}var ok=document.execCommand("copy");setMsg(st,ok?"✓ Backup JSON copied to clipboard!":"Select the text in Backup JSON Payload and copy manually.",ok?"ok":"err");}catch(e){setMsg(st,"Select the text in Backup JSON Payload and copy manually.","err");}}',
        'function downloadBackup(){',
        'var pin=getPinVal();var st=document.getElementById("backupStatus");var bar=document.getElementById("backupSaveBar");var hint=document.getElementById("backupSaveHint");var link=document.getElementById("backupDirectLink");',
        'if(!pin){setMsg(st,"Enter the 4-digit TV Pairing PIN above first.","err");return;}',
        'var fname="vortixtv-backup-"+(new Date().toISOString().slice(0,10))+".json";',
        'var directUrl="/lan-download?type=backup&pin="+encodeURIComponent(pin)+"&dl=1&ts="+Date.now();',
        'if(link){link.href=directUrl;link.setAttribute("download",fname);}',
        'if(bar){bar.className="save-bar";}',
        'setMsg(st,"Fetching TV backup...","busy");',
        'fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"export_backup",pin:pin})},20000).then(function(r){if(!r.ok){return parseErrResp(r).then(function(msg){throw new Error(msg);});}return r.json();}).then(function(d){',
        'if(!d||!d.ok){throw new Error((d&&d.error)||"Backup fetch failed");}',
        'if(!d.hasBackup||!d.backup||d.backup==="{}"){if(bar){bar.className="save-bar";}setMsg(st,"✕ No TV configuration backup stored yet. On your TV, open Settings -> System & Remote -> Export Backup first.","err");return;}',
        'var txt=(typeof d.backup==="string")?d.backup:JSON.stringify(d.backup);',
        'document.getElementById("backupJson").value=txt;uploadedBackupRaw=txt;',
        'if(hint){hint.textContent="Backup ready — tap Save .JSON File if your browser did not open the download prompt automatically.";}',
        'if(bar){bar.className="save-bar show";}',
        'var sumTxt="";if(d.summary){var pc=Number(d.summary.profileCount)||0;var sk=Number(d.summary.storageKeys)||0;sumTxt=" ("+pc+" profile"+(pc===1?"":"s")+", "+sk+" keys)";}',
        'setMsg(st,"✓ Backup ready: "+fname+sumTxt,"ok");',
        'triggerNativeUrlDownload(directUrl,fname);',
        '}).catch(function(e){',
        'var errMsg=e&&e.message?e.message:"Download request failed";',
        'var isAuthErr=/pin|locked|attempt|unauthor/i.test(errMsg);',
        'setMsg(st,"✕ "+errMsg,"err");',
        'if(!isAuthErr&&bar&&link){if(hint){hint.textContent="Background preview timed out — tap Save .JSON File to download directly from your TV.";}bar.className="save-bar show";}',
        '});}',
        'function restoreBackup(){',
        'var pin=getPinVal();var raw=(document.getElementById("backupJson").value||uploadedBackupRaw||"").trim();var st=document.getElementById("backupStatus");',
        'if(!pin){setMsg(st,"Enter the 4-digit TV Pairing PIN above first.","err");return;}',
        'if(!raw){setMsg(st,"Select a .json backup file or paste JSON first.","err");return;}',
        'setMsg(st,"Sending backup to TV...","busy");',
        'fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"import_backup",pin:pin,backup:raw})},15000).then(function(r){return r.json();}).then(function(d){',
        'var sumInfo=(d.summary&&d.summary.profileCount)?" ("+d.summary.profileCount+" profiles)":"";setMsg(st,d.ok?"✓ Restore queued"+sumInfo+"! TV is applying configuration...":"✕ "+(d.error||"Restore failed"),d.ok?"ok":"err");',
        '}).catch(function(e){setMsg(st,"✕ "+e.message,"err");});}',
        'function triggerBlobDownload(blob,fname){var u=URL.createObjectURL(blob);var a=document.createElement("a");a.href=u;a.download=fname;document.body.appendChild(a);a.click();document.body.removeChild(a);setTimeout(function(){URL.revokeObjectURL(u);},15000);}',
        'function downloadFavoritesM3u(){var pin=getPinVal();var ms=document.getElementById("lanMediaStatus");var bar=document.getElementById("favSaveBar");var hint=document.getElementById("favSaveHint");var link=document.getElementById("favDirectLink");if(!pin){setMsg(ms,"Enter the 4-digit TV Pairing PIN above first.","err");return;}var dlUrl="/lan-download?type=favorites&pin="+encodeURIComponent(pin)+"&dl=1&ts="+Date.now();if(link){link.href=dlUrl;link.setAttribute("download","vortixtv-favorites.m3u");}if(bar){bar.className="save-bar";}setMsg(ms,"Fetching Favorites .M3U...","busy");fetchWithTimeout("/lan-download?type=favorites&pin="+encodeURIComponent(pin),{},20000).then(function(r){if(!r.ok){return parseErrResp(r).then(function(msg){throw new Error(msg);});}return r.text();}).then(function(){if(hint){hint.textContent="Favorites ready — tap Save .M3U File if your browser did not open the download prompt automatically.";}if(bar){bar.className="save-bar show";}setMsg(ms,"✓ Downloading vortixtv-favorites.m3u...","ok");triggerNativeUrlDownload(dlUrl,"vortixtv-favorites.m3u");}).catch(function(e){var errMsg=e&&e.message?e.message:"Download request failed";var isAuthErr=/pin|locked|attempt|unauthor|no favorites/i.test(errMsg);setMsg(ms,"✕ "+errMsg,"err");if(!isAuthErr&&bar&&link){if(hint){hint.textContent="Background preview timed out — tap Save .M3U File to download directly from your TV.";}bar.className="save-bar show";}});}',
        'function refreshDvrList(){var pin=getPinVal();var box=document.getElementById("dvrList");var ms=document.getElementById("lanMediaStatus");if(!pin){setMsg(ms,"Enter the 4-digit TV Pairing PIN above first.","err");return;}setMsg(ms,"Loading DVR clips...","busy");fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"list_dvr",pin:pin})},12000).then(function(r){return r.json();}).then(function(d){if(!d.ok){setMsg(ms,"✕ "+(d.error||"Failed"),"err");return;}var list=d.recordings||[];box.innerHTML="";if(list.length===0){setMsg(ms,"No DVR clips recorded on TV yet.","");return;}setMsg(ms,"✓ Found "+list.length+" DVR recording(s).","ok");list.forEach(function(rec){var row=document.createElement("div");row.className="dvr-row";var meta=document.createElement("div");meta.className="dvr-meta";meta.textContent=(rec.isRecording?"[REC] ":"")+rec.title+" ("+(rec.sizeBytes/1048576).toFixed(1)+" MB)";var dl=document.createElement("button");dl.type="button";dl.className="sec sm";dl.textContent="Download .TS";dl.onclick=function(){downloadDvrClip(rec.fileName);};var del=document.createElement("button");del.type="button";del.className="danger sm";del.textContent="Delete";del.onclick=function(){deleteDvrClip(rec.fileName);};row.appendChild(meta);row.appendChild(dl);row.appendChild(del);box.appendChild(row);});}).catch(function(e){setMsg(ms,"✕ "+e.message,"err");});}',
        'function downloadDvrClip(fname){var pin=getPinVal();var ms=document.getElementById("lanMediaStatus");if(!pin){setMsg(ms,"Enter the 4-digit TV Pairing PIN above first.","err");return;}var dlUrl="/lan-download?type=dvr&file="+encodeURIComponent(fname)+"&pin="+encodeURIComponent(pin)+"&dl=1";setMsg(ms,"✓ Starting download: "+fname,"ok");triggerNativeUrlDownload(dlUrl,fname);}',
        'function deleteDvrClip(fname){var pin=getPinVal();var ms=document.getElementById("lanMediaStatus");if(!pin){setMsg(ms,"Enter the 4-digit TV Pairing PIN above first.","err");return;}fetchWithTimeout("/remote-setup",{method:"POST",headers:{"Content-Type":"application/json","X-Vortix-Pin":pin},body:JSON.stringify({action:"delete_dvr",pin:pin,fileName:fname})},12000).then(function(r){return r.json();}).then(function(d){if(d.ok){setMsg(ms,"✓ Deleted "+fname,"ok");refreshDvrList();}else{setMsg(ms,"✕ "+(d.error||"Delete failed"),"err");}}).catch(function(e){setMsg(ms,"✕ "+e.message,"err");});}',
        '</script></body></html>'
    ].join('');
}

function getStreamKey(u) {
    var str = String(u || '').trim();
    var idx = str.indexOf('/stream?url=');
    if (idx !== -1) {
        var encoded = str.substring(idx + 12).split('&')[0];
        try {
            str = decodeURIComponent(encoded);
        } catch (eDec) {
            str = encoded;
        }
    }
    return str.split('?')[0];
}

function sniffStreamPayload(firstChunk, contentType, streamUrl) {
    var ct = String(contentType || '').toLowerCase().split(';')[0].trim();
    var u = String(streamUrl || '').toLowerCase().split('?')[0];
    var buf = Buffer.isBuffer(firstChunk) ? firstChunk : (firstChunk ? allocBufferFromBytes(firstChunk) : null);
    var headStr = buf ? buf.slice(0, 512).toString('utf8').replace(/^\uFEFF/, '').trim().toLowerCase() : '';
    var isHtml = (ct.indexOf('text/html') !== -1 || ct.indexOf('application/xhtml') !== -1) ||
        (headStr.indexOf('<!doctype html') === 0 || headStr.indexOf('<html') === 0 || headStr.indexOf('<head>') !== -1);
    if (isHtml) {
        return { format: 'HTML', isHtmlError: true, isPlaylist: false };
    }
    if (headStr.indexOf('#extm3u') === 0 || ct.indexOf('mpegurl') !== -1 || /\.m3u8?$/.test(u)) {
        return { format: 'HLS', isHtmlError: false, isPlaylist: true };
    }
    if (headStr.indexOf('<mpd') !== -1 || headStr.indexOf('urn:mpeg:dash:schema:mpd') !== -1 || ct.indexOf('dash+xml') !== -1 || /\.mpd$/.test(u)) {
        return { format: 'MPEG-DASH', isHtmlError: false, isPlaylist: true };
    }
    if ((buf && buf.length >= 1 && buf[0] === 0x47 && (buf.length < 189 || buf[188] === 0x47 || buf.length < 193 || buf[192] === 0x47)) || ct.indexOf('mp2t') !== -1 || /\.ts$/.test(u)) {
        return { format: 'MPEG-TS', isHtmlError: false, isPlaylist: false };
    }
    if ((buf && buf.length >= 8 && buf.slice(4, 8).toString('ascii') === 'ftyp') || ct === 'video/mp4' || /\.mp4$/.test(u)) {
        return { format: 'MP4', isHtmlError: false, isPlaylist: false };
    }
    if ((buf && buf.length >= 4 && buf[0] === 0x1A && buf[1] === 0x45 && buf[2] === 0xDF && buf[3] === 0xA3) || ct.indexOf('matroska') !== -1 || /\.mkv$/.test(u)) {
        return { format: 'MKV', isHtmlError: false, isPlaylist: false };
    }
    if (ct.indexOf('json') !== -1 && (headStr.indexOf('{') === 0 || headStr.indexOf('[') === 0)) {
        return { format: 'JSON', isHtmlError: true, isPlaylist: false };
    }
    if (ct.indexOf('video/') === 0) {
        return { format: ct.slice(6).toUpperCase(), isHtmlError: false, isPlaylist: false };
    }
    if (ct.indexOf('audio/') === 0) {
        return { format: ct.slice(6).toUpperCase(), isHtmlError: false, isPlaylist: false };
    }
    return { format: '', isHtmlError: false, isPlaylist: false };
}

function recordStreamTelemetry(key, u, data) {
    var now = Date.now();
    if (latestStreamTelemetryKey && latestStreamTelemetryKey !== key && streamTelemetryMap[latestStreamTelemetryKey]) {
        streamTelemetryMap[latestStreamTelemetryKey].active = false;
    }
    var entry = streamTelemetryMap[key];
    if (!entry) {
        if (streamTelemetryKeys.length >= 50) {
            var oldestKey = streamTelemetryKeys.shift();
            if (oldestKey) {
                delete streamTelemetryMap[oldestKey];
            }
        }
        streamTelemetryKeys.push(key);
        entry = {
            url: u,
            startTs: now,
            firstByteTs: 0,
            httpStatus: 0,
            ttfbMs: null,
            totalBytes: 0,
            windowBytes: 0,
            kbps: 0,
            samples: [],
            errorText: '',
            contentType: '',
            detectedFormat: '',
            isHtmlError: false,
            isPlaylist: false,
            videoCodec: '',
            audioCodec: '',
            active: true
        };
        streamTelemetryMap[key] = entry;
    } else {
        entry.active = true;
        if (data && (data.reset || data.code === 0)) {
            entry.url = u || entry.url;
            entry.startTs = now;
            entry.firstByteTs = 0;
            entry.httpStatus = 0;
            entry.ttfbMs = null;
            entry.totalBytes = 0;
            entry.windowBytes = 0;
            entry.kbps = 0;
            entry.samples = [];
            entry.errorText = '';
            entry.contentType = '';
            entry.detectedFormat = '';
            entry.isHtmlError = false;
            entry.isPlaylist = false;
            entry.videoCodec = '';
            entry.audioCodec = '';
        }
    }
    latestStreamTelemetryKey = key;
    if (data) {
        if (data.code !== undefined && data.code !== null && data.code > 0) {
            entry.httpStatus = data.code;
            if (data.code >= 200 && data.code < 400) {
                entry.errorText = '';
            }
        }
        if (data.contentType) {
            entry.contentType = String(data.contentType);
        }
        if (data.detectedFormat) {
            entry.detectedFormat = String(data.detectedFormat);
        }
        if (data.isHtmlError !== undefined) {
            entry.isHtmlError = Boolean(data.isHtmlError);
        }
        if (data.isPlaylist !== undefined) {
            entry.isPlaylist = Boolean(data.isPlaylist);
        }
        if (data.ttfb && !entry.ttfbMs) {
            entry.ttfbMs = data.ttfb;
        }
        if (data.err) {
            entry.errorText = data.err.message || String(data.err);
        }
        if (data.chunkLen) {
            if (!entry.firstByteTs) {
                entry.firstByteTs = now;
            }
            entry.errorText = '';
            entry.totalBytes += data.chunkLen;
            entry.windowBytes = (entry.windowBytes || 0) + data.chunkLen;
            var sLen = entry.samples.length;
            var lastSample = sLen > 0 ? entry.samples[sLen - 1] : null;
            if (lastSample && (now - lastSample.ts) < 50) {
                lastSample.bytes += data.chunkLen;
            } else {
                entry.samples.push({ ts: now, bytes: data.chunkLen });
            }
            var cutoff = now - 2500;
            while (entry.samples.length > 0 && entry.samples[0].ts < cutoff) {
                var removed = entry.samples.shift();
                entry.windowBytes = Math.max(0, entry.windowBytes - removed.bytes);
            }
            var windowSpanSec = entry.samples.length > 1 ?
                Math.max(0.25, Math.min(2.5, (now - entry.samples[0].ts) / 1000)) :
                2.5;
            entry.kbps = Math.round((entry.windowBytes * 8) / windowSpanSec);
        }
    }
}

function computeStreamDiagnosticVerdict(entry) {
    if (!entry) {
        return {
            status: 'unknown',
            source: 'unknown',
            label: 'NO ACTIVE STREAM',
            summary: 'No stream has been opened yet.',
            reason: 'No stream has been opened yet.',
            recommendation: 'Select a Live TV channel, movie, or episode to start diagnostics.'
        };
    }
    var now = Date.now();
    var elapsedMs = Math.max(0, now - entry.startTs);
    if (entry.active) {
        var cutoff = now - 2500;
        while (entry.samples.length > 0 && entry.samples[0].ts < cutoff) {
            var expired = entry.samples.shift();
            entry.windowBytes = Math.max(0, (entry.windowBytes || 0) - expired.bytes);
        }
        if (entry.samples.length === 0) {
            entry.windowBytes = 0;
            entry.kbps = 0;
        }
    }

    var code = Number(entry.httpStatus || 0);
    if (code >= 400 || entry.errorText) {
        var codeReason = 'Upstream server returned HTTP ' + code;
        if (code === 401 || code === 403) {
            codeReason += ' (Unauthorized / Token Expired / IP Locked)';
        } else if (code === 404) {
            codeReason += ' (Channel Offline / Stream Not Found on Provider)';
        } else if (code === 458 || code === 429) {
            codeReason += ' (Provider Connection Limit Reached — max_connections)';
        } else if (code >= 500) {
            codeReason += ' (Provider Upstream Server Error / Offline Event Feed)';
        } else if (entry.errorText) {
            codeReason = 'Upstream connection error: ' + entry.errorText;
        }
        return {
            status: 'provider_error',
            source: 'provider',
            label: 'PROVIDER OFFLINE / ERROR',
            summary: codeReason,
            reason: codeReason,
            recommendation: 'This error comes directly from your IPTV provider server, not the player.'
        };
    }

    if (entry.isHtmlError) {
        var htmlReason = 'Upstream returned an ' + (entry.detectedFormat || 'HTML') + ' error/block page instead of playable media (' + entry.totalBytes + ' B).';
        return {
            status: 'provider_error',
            source: 'provider',
            label: 'PROVIDER BLOCKED / NON-MEDIA RESPONSE',
            summary: htmlReason,
            reason: htmlReason,
            recommendation: 'The server responded with non-video text/HTML (expired token, geo/IP block, or portal error).'
        };
    }

    if (entry.totalBytes === 0 && (!entry.active || elapsedMs >= 9000)) {
        var idleReason = 'Connected to provider (' + (code ? 'HTTP ' + code : 'waiting') + '), but 0 bytes received after ' + (elapsedMs / 1000).toFixed(1) + 's. Event/channel is likely off-air.';
        return {
            status: 'provider_error',
            source: 'provider',
            label: 'PROVIDER IDLE (0 KB/s)',
            summary: idleReason,
            reason: idleReason,
            recommendation: 'Channel has no active broadcast feed on the provider right now.'
        };
    }

    if (entry.isPlaylist && entry.totalBytes > 0) {
        var manifestReason = (entry.detectedFormat || 'Playlist') + ' manifest reachable (' + entry.totalBytes + ' B)' + (entry.ttfbMs ? ' • TTFB ' + entry.ttfbMs + 'ms' : '') + '.';
        return {
            status: 'healthy',
            source: 'healthy',
            label: 'MANIFEST READY',
            summary: manifestReason,
            reason: manifestReason,
            recommendation: 'Playlist/manifest responded cleanly. Press Play to stream segments.'
        };
    }

    if (elapsedMs >= 3500 && entry.kbps > 0 && entry.kbps < 350) {
        var slowReason = 'Upstream provider is sending data at only ' + Math.round(entry.kbps / 8) + ' KB/s (' + entry.kbps + ' kbps), which is too slow for smooth HD/4K playback.';
        return {
            status: 'provider_slow',
            source: 'provider',
            label: 'PROVIDER CONGESTION (' + Math.round(entry.kbps / 8) + ' KB/s)',
            summary: slowReason,
            reason: slowReason,
            recommendation: 'Buffering is caused by slow upstream throughput from the IPTV provider server.'
        };
    }

    var healthyReason = 'Receiving ' + Math.round(entry.kbps / 8) + ' KB/s (' + (entry.kbps / 1000).toFixed(1) + ' Mbps)' + (entry.ttfbMs ? ' • TTFB ' + entry.ttfbMs + 'ms' : '') + '.';
    return {
        status: 'healthy',
        source: 'healthy',
        label: 'STREAM HEALTHY',
        summary: healthyReason,
        reason: healthyReason,
        recommendation: 'Upstream provider connection and player pipeline are operating normally.'
    };
}

if (http.globalAgent) {
    http.globalAgent.maxSockets = 128;
}
if (https.globalAgent) {
    https.globalAgent.maxSockets = 128;
}

// Persistent Keep-Alive agents with high socket concurrency and SSRF-safe DNS lookup
var safeLookup = createSafeDnsLookup();
var httpAgent = new http.Agent({ keepAlive: true, keepAliveMsecs: 30000, maxSockets: 128, maxFreeSockets: 32, lookup: safeLookup });
var httpsAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: 30000, maxSockets: 128, maxFreeSockets: 32, rejectUnauthorized: false, lookup: safeLookup });
var httpsInsecureDirectAgent = new https.Agent({ keepAlive: false, rejectUnauthorized: false });

function pipeWithHighThroughputBuffer(upRes, clientRes, hwmBytes) {
    var hwm = (typeof hwmBytes === 'number' && hwmBytes >= 65536) ? hwmBytes : STREAM_PIPE_HWM_BYTES;
    try {
        if (upRes && upRes.socket && typeof upRes.socket.setNoDelay === 'function') {
            upRes.socket.setNoDelay(true);
        }
    } catch (eUpNd) {}
    try {
        if (clientRes && clientRes.socket && typeof clientRes.socket.setNoDelay === 'function') {
            clientRes.socket.setNoDelay(true);
        }
    } catch (eClNd) {}
    if (!stream || typeof stream.PassThrough !== 'function') {
        upRes.pipe(clientRes);
        return null;
    }
    var pt = new stream.PassThrough({ highWaterMark: hwm });
    var cleaned = false;
    function cleanupPt() {
        if (cleaned) {
            return;
        }
        cleaned = true;
        try { upRes.unpipe(pt); } catch (eUn1) {}
        try { pt.unpipe(clientRes); } catch (eUn2) {}
        try { pt.destroy(); } catch (eDestPt) {}
    }
    pt.on('error', cleanupPt);
    if (clientRes && typeof clientRes.on === 'function') {
        clientRes.on('close', cleanupPt);
        clientRes.on('error', cleanupPt);
    }
    if (upRes && typeof upRes.on === 'function') {
        upRes.on('error', cleanupPt);
    }
    upRes.pipe(pt).pipe(clientRes);
    return pt;
}

function computeSustainedSpeedMbps(samples, warmupMs, totalBytes, totalElapsedMs) {
    var warm = (typeof warmupMs === 'number' && warmupMs >= 0) ? warmupMs : 350;
    var totB = Number(totalBytes) || 0;
    var totMs = Math.max(1, Number(totalElapsedMs) || 1);
    var sustainedMbps = 0;
    var peakMbps = 0;
    var arr = Array.isArray(samples) ? samples : [];
    if (arr.length >= 2) {
        var firstTs = arr[0].t;
        var lastSample = arr[arr.length - 1];
        var warmTarget = firstTs + warm;
        var warmSample = null;
        for (var i = 0; i < arr.length; i++) {
            if (arr[i].t >= warmTarget) {
                warmSample = arr[i];
                break;
            }
        }
        if (warmSample && (lastSample.t - warmSample.t) >= 350 && (lastSample.b - warmSample.b) >= 131072) {
            var steadyBytes = lastSample.b - warmSample.b;
            var steadySec = (lastSample.t - warmSample.t) / 1000;
            sustainedMbps = (steadyBytes * 8) / steadySec / 1000000;
        }
        // Compute peak 500ms sliding-window throughput
        var left = 0;
        for (var r = 1; r < arr.length; r++) {
            while (left < r - 1 && (arr[r].t - arr[left + 1].t) >= 450) {
                left++;
            }
            var winMs = arr[r].t - arr[left].t;
            var winBytes = arr[r].b - arr[left].b;
            if (winMs >= 250 && winBytes >= 65536) {
                var winMbps = (winBytes * 8) / (winMs / 1000) / 1000000;
                if (winMbps > peakMbps) {
                    peakMbps = winMbps;
                }
            }
        }
    }
    if (sustainedMbps <= 0 && totB > 4096) {
        sustainedMbps = (totB * 8) / (totMs / 1000) / 1000000;
    }
    if (peakMbps < sustainedMbps) {
        peakMbps = sustainedMbps;
    }
    return {
        sustainedMbps: Math.round(sustainedMbps * 10) / 10,
        peakMbps: Math.round(peakMbps * 10) / 10
    };
}

var activeCatalogAbortFns = [];
var activeXmltvAbortFns = [];
var trailerSearchCache = {};

function registerCatalogAbort(fn) {
    if (typeof fn === 'function') {
        activeCatalogAbortFns.push(fn);
    }
}

function registerXmltvAbort(fn) {
    if (typeof fn === 'function' && activeXmltvAbortFns.indexOf(fn) === -1) {
        activeXmltvAbortFns.push(fn);
    }
}

function unregisterXmltvAbort(fn) {
    var idx = activeXmltvAbortFns.indexOf(fn);
    if (idx !== -1) {
        activeXmltvAbortFns.splice(idx, 1);
    }
}

function abortActiveXmltvRequests() {
    var fns = activeXmltvAbortFns.slice();
    activeXmltvAbortFns.length = 0;
    var count = 0;
    for (var i = 0; i < fns.length; i++) {
        try {
            fns[i]();
            count++;
        } catch (eAbXml) {}
    }
    return count;
}

function unregisterCatalogAbort(fn) {
    var idx = activeCatalogAbortFns.indexOf(fn);
    if (idx !== -1) {
        activeCatalogAbortFns.splice(idx, 1);
    }
    unregisterXmltvAbort(fn);
}

function registerLiveStreamAbort(fn) {
    if (typeof fn === 'function' && activeLiveStreamAbortFns.indexOf(fn) === -1) {
        activeLiveStreamAbortFns.push(fn);
    }
}

function unregisterLiveStreamAbort(fn) {
    var idx = activeLiveStreamAbortFns.indexOf(fn);
    if (idx !== -1) {
        activeLiveStreamAbortFns.splice(idx, 1);
    }
}

var tsHlsSessions = {};
var TS_HLS_MAX_SESSIONS = 6;
var TS_HLS_IDLE_MS = 25000;
var tsHlsPruneTimer = null;

function parsePatPmtPidFromTsPacket(pktBuf) {
    if (!pktBuf || pktBuf.length < 188 || pktBuf[0] !== 0x47) {
        return -1;
    }
    var pid = ((pktBuf[1] & 0x1F) << 8) | pktBuf[2];
    if (pid !== 0 || (pktBuf[3] & 0x10) === 0) {
        return -1;
    }
    var offset = 4;
    if ((pktBuf[3] & 0x20) !== 0) {
        offset += 1 + (pktBuf[4] & 0xFF);
    }
    if ((pktBuf[1] & 0x40) !== 0) {
        if (offset >= 188) {
            return -1;
        }
        offset += 1 + (pktBuf[offset] & 0xFF);
    }
    if (offset + 12 >= 188 || pktBuf[offset] !== 0x00) {
        return -1;
    }
    var secLen = ((pktBuf[offset + 1] & 0x0F) << 8) | pktBuf[offset + 2];
    var secEnd = Math.min(188, offset + 3 + secLen - 4);
    for (var p = offset + 8; p + 3 < secEnd; p += 4) {
        var progNum = ((pktBuf[p] & 0xFF) << 8) | (pktBuf[p + 1] & 0xFF);
        if (progNum !== 0) {
            return ((pktBuf[p + 2] & 0x1F) << 8) | (pktBuf[p + 3] & 0xFF);
        }
    }
    return -1;
}

function alignAndExtractTsPackets(incomingBuf, carryState) {
    var state = carryState || {};
    var chunk = Buffer.isBuffer(incomingBuf) ? incomingBuf : allocBufferUtf8(incomingBuf || '');
    var combined = (state.leftover && state.leftover.length > 0) ?
        Buffer.concat([state.leftover, chunk]) :
        chunk;
    var packets = [];
    var hasPat = false;
    var hasPmt = false;
    var i = 0;
    var totalLen = combined.length;
    while (i + 188 <= totalLen) {
        if (combined[i] === 0x47 && (i + 188 === totalLen || combined[i + 188] === 0x47)) {
            var pkt = allocBufferFromBytes(combined.slice(i, i + 188));
            var pid = ((pkt[1] & 0x1F) << 8) | pkt[2];
            if (pid === 0) {
                state.patPacket = pkt;
                hasPat = true;
                var foundPmtPid = parsePatPmtPidFromTsPacket(pkt);
                if (foundPmtPid > 0) {
                    state.pmtPid = foundPmtPid;
                }
            } else if (state.pmtPid > 0 && pid === state.pmtPid) {
                state.pmtPacket = pkt;
                hasPmt = true;
            }
            packets.push(pkt);
            i += 188;
        } else {
            i += 1;
        }
    }
    state.leftover = i < totalLen ? allocBufferFromBytes(combined.slice(i)) : null;
    if (state.leftover && state.leftover.length > 376) {
        state.leftover = allocBufferFromBytes(state.leftover.slice(state.leftover.length - 188));
    }
    return {
        packets: packets,
        hasPat: hasPat,
        hasPmt: hasPmt
    };
}

function buildTsHlsPlaylist(sessionId, segments, mediaSeq, targetDurationSec, isEnded) {
    var list = Array.isArray(segments) ? segments : [];
    var durCap = Math.max(2, Math.ceil(Number(targetDurationSec) || 4));
    var seqStart = Math.max(0, Number(mediaSeq) || 0);
    var lines = [
        '#EXTM3U',
        '#EXT-X-VERSION:3',
        '#EXT-X-TARGETDURATION:' + durCap,
        '#EXT-X-MEDIA-SEQUENCE:' + seqStart
    ];
    var encId = encodeURIComponent(String(sessionId || 'mv_0'));
    for (var i = 0; i < list.length; i++) {
        var seg = list[i];
        var segDur = Math.max(0.5, Math.min(durCap, Number(seg.duration) || 1.5));
        lines.push('#EXTINF:' + segDur.toFixed(3) + ',');
        lines.push('ts-hls?action=seg&id=' + encId + '&seq=' + Number(seg.seq));
    }
    if (isEnded) {
        lines.push('#EXT-X-ENDLIST');
    }
    return lines.join('\n') + '\n';
}

function flushTsHlsWaiters(sess, statusCode, contentType, bodyText) {
    if (!sess || !Array.isArray(sess.waiters) || sess.waiters.length === 0) {
        return;
    }
    var waiters = sess.waiters.splice(0, sess.waiters.length);
    for (var i = 0; i < waiters.length; i++) {
        var w = waiters[i];
        if (!w || !w.res) continue;
        if (w.timer) {
            clearTimeout(w.timer);
            w.timer = null;
        }
        try {
            if (!w.res.writableEnded && !w.res.finished) {
                if (!w.res.headersSent) {
                    w.res.writeHead(statusCode, {
                        'Content-Type': contentType,
                        'Cache-Control': 'no-store',
                        'Access-Control-Allow-Origin': '*'
                    });
                }
                w.res.end(bodyText || '');
            }
        } catch (eWait) {}
    }
}

function stopTsHlsSession(sessionId) {
    var idKey = String(sessionId || '');
    var sess = tsHlsSessions[idKey];
    if (!sess) {
        return false;
    }
    sess.closed = true;
    delete tsHlsSessions[idKey];
    if (sess.upReq) {
        try { sess.upReq.abort(); } catch (eReq) {}
        sess.upReq = null;
    }
    if (sess.upRes) {
        try { sess.upRes.destroy(); } catch (eRes) {}
        sess.upRes = null;
    }
    flushTsHlsWaiters(sess, 502, 'text/plain', 'Stream closed');
    sess.segments = [];
    sess.pendingPkts = [];
    sess.tsState = {};
    return true;
}

function stopAllTsHlsSessions() {
    var keys = Object.keys(tsHlsSessions);
    var stopped = 0;
    for (var i = 0; i < keys.length; i++) {
        if (stopTsHlsSession(keys[i])) {
            stopped++;
        }
    }
    return stopped;
}

function pruneIdleTsHlsSessions() {
    var now = Date.now();
    var keys = Object.keys(tsHlsSessions);
    for (var i = 0; i < keys.length; i++) {
        var s = tsHlsSessions[keys[i]];
        if (s && (now - (s.lastAccessAt || s.startedAt || now)) > TS_HLS_IDLE_MS) {
            stopTsHlsSession(keys[i]);
        }
    }
}

function flushTsHlsSegment(sess, forceFinal) {
    if (!sess || sess.closed || !sess.pendingPkts || sess.pendingPkts.length === 0) {
        return false;
    }
    var pkts = sess.pendingPkts.slice();
    var hasPat = Boolean(sess.pendingHasPat);
    var hasPmt = Boolean(sess.pendingHasPmt);
    sess.pendingPkts = [];
    sess.pendingBytes = 0;
    sess.pendingHasPat = false;
    sess.pendingHasPmt = false;
    var elapsedSec = Math.max(0.5, Math.min(4.0, (Date.now() - (sess.pendingStartedAt || Date.now())) / 1000));
    sess.pendingStartedAt = Date.now();

    if (!hasPat && sess.tsState && sess.tsState.patPacket) {
        if (!hasPmt && sess.tsState.pmtPacket) {
            pkts.unshift(sess.tsState.pmtPacket);
        }
        pkts.unshift(sess.tsState.patPacket);
    } else if (!hasPmt && sess.tsState && sess.tsState.pmtPacket) {
        pkts.unshift(sess.tsState.pmtPacket);
    }
    var segBuf = Buffer.concat(pkts);
    if (segBuf.length < 188 && !forceFinal) {
        return false;
    }
    var seqNum = sess.nextSeq++;
    sess.segments.push({
        seq: seqNum,
        data: segBuf,
        duration: elapsedSec
    });
    while (sess.segments.length > 5) {
        sess.segments.shift();
    }
    if (sess.segments.length > 0) {
        sess.mediaSeq = sess.segments[0].seq;
        var m3uTxt = buildTsHlsPlaylist(sess.id, sess.segments, sess.mediaSeq, 4, Boolean(sess.ended));
        flushTsHlsWaiters(sess, 200, 'application/vnd.apple.mpegurl', m3uTxt);
    }
    return true;
}

function startTsHlsUpstream(sess, hopsLeft) {
    if (!sess || sess.closed || hopsLeft <= 0) {
        if (sess && !sess.closed) {
            sess.errored = true;
            flushTsHlsWaiters(sess, 502, 'text/plain', 'Too many redirects');
        }
        return;
    }
    function openHop(candidateUrl, remaining) {
        if (sess.closed) return;
        validateSafeUpstreamUrl(candidateUrl, function(ssrfErr, safeTarget) {
            if (sess.closed) return;
            if (ssrfErr || !safeTarget) {
                sess.errored = true;
                flushTsHlsWaiters(sess, 403, 'application/json', JSON.stringify({ error: ssrfErr ? ssrfErr.message : 'Blocked target' }));
                return;
            }
            var isHttps = safeTarget.protocol === 'https:';
            var client = isHttps ? https : http;
            var mergedCookie = getHostCookieHeader(safeTarget.hostname, sess.cookie || '', lastActiveMac);
            var headers = {
                'User-Agent': sess.ua || MAG_UA,
                'Accept': '*/*',
                'Connection': 'keep-alive',
                'Host': safeTarget.host
            };
            if (mergedCookie) headers.Cookie = mergedCookie;
            if (sess.ref) {
                headers.Referer = sess.ref;
            } else if (lastPortalReferer) {
                headers.Referer = lastPortalReferer;
            }
            if (sess.origin) headers.Origin = sess.origin;

            var upReq = client.request({
                hostname: safeTarget.resolvedIp || safeTarget.hostname,
                port: safeTarget.port,
                path: safeTarget.path,
                method: 'GET',
                headers: headers,
                servername: safeTarget.hostname,
                agent: isHttps ? httpsAgent : httpAgent,
                timeout: 15000,
                rejectUnauthorized: false
            }, function(upRes) {
                if (sess.closed) {
                    try { upRes.destroy(); } catch (eD) {}
                    return;
                }
                var sc = Number(upRes.statusCode) || 502;
                if ([301, 302, 303, 307, 308].indexOf(sc) !== -1 && upRes.headers && upRes.headers.location && remaining > 1) {
                    var nextHop = url.resolve(candidateUrl, upRes.headers.location);
                    upRes.resume();
                    openHop(nextHop, remaining - 1);
                    return;
                }
                if (sc >= 400) {
                    try { upRes.destroy(); } catch (eErrRes) {}
                    sess.errored = true;
                    flushTsHlsWaiters(sess, sc, 'text/plain', 'Upstream HTTP ' + sc);
                    return;
                }
                sess.upRes = upRes;
                sess.finalUrl = candidateUrl;
                var ctLow = String((upRes.headers && upRes.headers['content-type']) || '').toLowerCase();
                var m3uCollect = null;

                upRes.on('data', function(chunk) {
                    if (sess.closed || !chunk || chunk.length === 0) return;
                    if (!sess.sniffed) {
                        sess.sniffed = true;
                        var headTxt = chunk.slice(0, Math.min(chunk.length, 64)).toString('utf8').trim();
                        if (headTxt.indexOf('#EXTM3U') === 0 || ctLow.indexOf('mpegurl') !== -1) {
                            sess.isPassthroughM3u8 = true;
                            m3uCollect = [chunk];
                            return;
                        }
                    }
                    if (sess.isPassthroughM3u8) {
                        if (m3uCollect && m3uCollect.length < 32) {
                            m3uCollect.push(chunk);
                        }
                        return;
                    }
                    var extracted = alignAndExtractTsPackets(chunk, sess.tsState);
                    if (extracted.packets.length > 0) {
                        if (sess.pendingPkts.length === 0) {
                            sess.pendingStartedAt = Date.now();
                        }
                        for (var pi = 0; pi < extracted.packets.length; pi++) {
                            sess.pendingPkts.push(extracted.packets[pi]);
                            sess.pendingBytes += 188;
                        }
                        if (extracted.hasPat) sess.pendingHasPat = true;
                        if (extracted.hasPmt) sess.pendingHasPmt = true;
                    }
                    var elapsedMs = Date.now() - (sess.pendingStartedAt || Date.now());
                    var hasTables = Boolean(sess.tsState && sess.tsState.patPacket && sess.tsState.pmtPacket);
                    var shouldFlush = false;
                    if (sess.nextSeq === 0) {
                        shouldFlush = (sess.pendingBytes >= 131072 && (hasTables || elapsedMs >= 800)) ||
                            (sess.pendingBytes >= 262144) ||
                            (sess.pendingBytes >= 32768 && elapsedMs >= 1400);
                    } else {
                        shouldFlush = (sess.pendingBytes >= 327680) ||
                            (sess.pendingBytes >= 65536 && elapsedMs >= 1800) ||
                            (sess.pendingBytes >= 917504);
                    }
                    if (shouldFlush) {
                        flushTsHlsSegment(sess, false);
                    }
                });

                upRes.on('end', function() {
                    if (sess.closed) return;
                    if (sess.isPassthroughM3u8 && m3uCollect) {
                        var rawM3u = Buffer.concat(m3uCollect).toString('utf8');
                        m3uCollect = null;
                        var suffix = sess.fwdSuffix || '';
                        if (suffix.indexOf('multi=1') === -1) {
                            suffix += '&multi=1';
                        }
                        var rewritten = rewriteM3u8Manifest(rawM3u, sess.finalUrl || sess.url, suffix);
                        sess.passthroughM3u8Text = rewritten;
                        sess.passthroughFetchedAt = Date.now();
                        flushTsHlsWaiters(sess, 200, 'application/vnd.apple.mpegurl', rewritten);
                        sess.upRes = null;
                        sess.upReq = null;
                        return;
                    }
                    sess.ended = true;
                    flushTsHlsSegment(sess, true);
                    if (sess.segments.length === 0) {
                        sess.errored = true;
                        flushTsHlsWaiters(sess, 502, 'text/plain', 'Empty MPEG-TS stream');
                    }
                });

                upRes.on('error', function() {
                    if (sess.closed) return;
                    sess.errored = true;
                    if (sess.segments.length === 0) {
                        flushTsHlsWaiters(sess, 502, 'text/plain', 'Upstream read error');
                    }
                });
            });
            sess.upReq = upReq;
            upReq.on('socket', function(sock) {
                guardUpstreamSocketLookup(sock, upReq);
                if (sock && typeof sock.setNoDelay === 'function') {
                    try { sock.setNoDelay(true); } catch (eNd) {}
                }
            });
            upReq.on('timeout', function() {
                try { upReq.abort(); } catch (eTo) {}
                if (!sess.closed && sess.segments.length === 0 && !sess.passthroughM3u8Text) {
                    sess.errored = true;
                    flushTsHlsWaiters(sess, 504, 'text/plain', 'Upstream timeout');
                }
            });
            upReq.on('error', function() {
                if (!sess.closed && sess.segments.length === 0 && !sess.passthroughM3u8Text) {
                    sess.errored = true;
                    flushTsHlsWaiters(sess, 502, 'text/plain', 'Upstream connect failed');
                }
            });
            upReq.end();
        });
    }
    openHop(sess.url, hopsLeft);
}

function handleTsHlsRequest(parsedUrl, req, res) {
    var q = (parsedUrl && parsedUrl.query) || {};
    var action = String(q.action || 'm3u8').toLowerCase();
    var sessId = String(q.id || 'mv_0').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'mv_0';
    if (!tsHlsPruneTimer) {
        tsHlsPruneTimer = setInterval(pruneIdleTsHlsSessions, 5000);
        if (tsHlsPruneTimer && typeof tsHlsPruneTimer.unref === 'function') {
            tsHlsPruneTimer.unref();
        }
    }
    if (action === 'stop') {
        var didStop = stopTsHlsSession(sessId);
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ ok: true, stopped: didStop }));
        return;
    }
    if (action === 'seg') {
        var segSess = tsHlsSessions[sessId];
        var reqSeq = parseInt(String(q.seq || ''), 10);
        if (!segSess || isNaN(reqSeq)) {
            res.writeHead(404, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
            res.end('Segment not found');
            return;
        }
        segSess.lastAccessAt = Date.now();
        var foundSeg = null;
        for (var si = 0; si < segSess.segments.length; si++) {
            if (segSess.segments[si] && segSess.segments[si].seq === reqSeq) {
                foundSeg = segSess.segments[si];
                break;
            }
        }
        if (!foundSeg || !foundSeg.data) {
            res.writeHead(404, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
            res.end('Segment expired');
            return;
        }
        res.writeHead(200, {
            'Content-Type': 'video/mp2t',
            'Content-Length': String(foundSeg.data.length),
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*'
        });
        res.end(foundSeg.data);
        return;
    }
    var targetUrl = String(q.url || '').trim();
    if (!targetUrl) {
        res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ error: 'Missing stream url' }));
        return;
    }
    var existing = tsHlsSessions[sessId];
    if (existing && (existing.url !== targetUrl || existing.errored || (existing.ended && existing.segments.length === 0))) {
        stopTsHlsSession(sessId);
        existing = null;
    }
    if (!existing) {
        var curKeys = Object.keys(tsHlsSessions);
        while (curKeys.length >= TS_HLS_MAX_SESSIONS) {
            var oldestKey = curKeys[0];
            for (var ki = 1; ki < curKeys.length; ki++) {
                if ((tsHlsSessions[curKeys[ki]].lastAccessAt || 0) < (tsHlsSessions[oldestKey].lastAccessAt || 0)) {
                    oldestKey = curKeys[ki];
                }
            }
            stopTsHlsSession(oldestKey);
            curKeys = Object.keys(tsHlsSessions);
        }
        var hdrUa = sanitizeHeaderValue(q.ua || (req.headers && req.headers['x-proxy-ua']) || '');
        var hdrRef = sanitizeHeaderValue(q.ref || q.referer || (req.headers && req.headers['x-proxy-referer']) || '');
        var hdrOrig = sanitizeHeaderValue(q.orig || q.origin || (req.headers && req.headers['x-proxy-origin']) || '');
        var hdrCookie = sanitizeHeaderValue(q.cookie || (req.headers && req.headers['x-proxy-cookie']) || '');
        var fwdSuffix = '';
        if (hdrUa) fwdSuffix += '&ua=' + encodeURIComponent(hdrUa);
        if (hdrRef) fwdSuffix += '&referer=' + encodeURIComponent(hdrRef);
        if (hdrOrig) fwdSuffix += '&origin=' + encodeURIComponent(hdrOrig);
        if (hdrCookie) fwdSuffix += '&cookie=' + encodeURIComponent(hdrCookie);
        existing = {
            id: sessId,
            url: targetUrl,
            finalUrl: targetUrl,
            ua: hdrUa,
            ref: hdrRef,
            origin: hdrOrig,
            cookie: hdrCookie,
            fwdSuffix: fwdSuffix,
            startedAt: Date.now(),
            lastAccessAt: Date.now(),
            closed: false,
            errored: false,
            ended: false,
            sniffed: false,
            isPassthroughM3u8: false,
            passthroughM3u8Text: '',
            passthroughFetchedAt: 0,
            segments: [],
            mediaSeq: 0,
            nextSeq: 0,
            pendingPkts: [],
            pendingBytes: 0,
            pendingHasPat: false,
            pendingHasPmt: false,
            pendingStartedAt: Date.now(),
            tsState: {},
            waiters: [],
            upReq: null,
            upRes: null
        };
        tsHlsSessions[sessId] = existing;
        startTsHlsUpstream(existing, 5);
    }
    existing.lastAccessAt = Date.now();
    if (existing.isPassthroughM3u8 && existing.passthroughM3u8Text && !existing.upReq && (Date.now() - (existing.passthroughFetchedAt || 0)) > 1200) {
        existing.passthroughM3u8Text = '';
        existing.sniffed = false;
        startTsHlsUpstream(existing, 5);
    }
    if (existing.passthroughM3u8Text) {
        res.writeHead(200, {
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*'
        });
        res.end(existing.passthroughM3u8Text);
        return;
    }
    if (existing.segments.length > 0) {
        var readyM3u = buildTsHlsPlaylist(existing.id, existing.segments, existing.mediaSeq, 4, Boolean(existing.ended));
        res.writeHead(200, {
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*'
        });
        res.end(readyM3u);
        return;
    }
    var waiterObj = { res: res, timer: null };
    waiterObj.timer = setTimeout(function() {
        var idxW = existing.waiters.indexOf(waiterObj);
        if (idxW !== -1) {
            existing.waiters.splice(idxW, 1);
        }
        try {
            if (!res.writableEnded && !res.finished) {
                if (!res.headersSent) {
                    res.writeHead(504, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
                }
                res.end('TS-HLS stream startup timeout');
            }
        } catch (eWto) {}
    }, 7500);
    existing.waiters.push(waiterObj);
    bindPrematureClientAbort(req, res, function() {
        if (waiterObj.timer) {
            clearTimeout(waiterObj.timer);
            waiterObj.timer = null;
        }
        var idxAbort = existing.waiters.indexOf(waiterObj);
        if (idxAbort !== -1) {
            existing.waiters.splice(idxAbort, 1);
        }
    });
}

var activeTrackMetaAbortHandles = [];

function registerTrackMetaAbort(fn) {
    if (typeof fn === 'function' && activeTrackMetaAbortHandles.indexOf(fn) === -1) {
        activeTrackMetaAbortHandles.push(fn);
    }
}

function unregisterTrackMetaAbort(fn) {
    var idx = activeTrackMetaAbortHandles.indexOf(fn);
    if (idx !== -1) {
        activeTrackMetaAbortHandles.splice(idx, 1);
    }
}

function abortActiveTrackMetaRequests() {
    var abortedCount = 0;
    if (activeTrackMetaAbortHandles.length > 0) {
        var handles = activeTrackMetaAbortHandles.slice();
        activeTrackMetaAbortHandles = [];
        for (var i = 0; i < handles.length; i++) {
            try {
                handles[i]();
                abortedCount++;
            } catch (eTmAb) {}
        }
    }
    return abortedCount;
}

function abortAllActiveVideoStreams() {
    var abortedCount = 0;
    abortedCount += abortActiveTrackMetaRequests();
    abortedCount += stopAllTsHlsSessions();
    if (activeLiveStreamAbortFns.length > 0) {
        var fns = activeLiveStreamAbortFns.slice();
        activeLiveStreamAbortFns = [];
        for (var i = 0; i < fns.length; i++) {
            try {
                fns[i]();
                abortedCount++;
            } catch (eLiveAb) {}
        }
    }
    if (activeVideoUpReq) {
        try {
            activeVideoUpReq.abort();
            abortedCount++;
        } catch (eAb) {}
        activeVideoUpReq = null;
        activeVideoStreamKey = '';
    }
    activeVodOpenRangeAbortByKey = {};
    return abortedCount;
}

function resetAllProxySessions() {
    endpointCache = {};
    cookieJar = {};
    cookieExpiryMeta = {};
    safeDnsCache = {};
    xmltvCompactCache = {};
    xmltvCompactCacheKeys = [];
    xmltvCompactCacheBytes = 0;
    lastPortalReferer = '';
    lastActiveMac = '';
    stopCookieRefreshSession();
    stopAllTsHlsSessions();
    if (activeCatalogAbortFns.length > 0) {
        var fns = activeCatalogAbortFns.slice();
        activeCatalogAbortFns = [];
        for (var i = 0; i < fns.length; i++) {
            try {
                fns[i]();
            } catch (eCatAb) {}
        }
    }
    abortAllActiveVideoStreams();
    try {
        if (httpAgent && typeof httpAgent.destroy === 'function') {
            httpAgent.destroy();
        }
        if (httpsAgent && typeof httpsAgent.destroy === 'function') {
            httpsAgent.destroy();
        }
    } catch (eAg) {}
    httpAgent = new http.Agent({ keepAlive: true, keepAliveMsecs: 30000, maxSockets: 128, maxFreeSockets: 32, lookup: safeLookup });
    httpsAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: 30000, maxSockets: 128, maxFreeSockets: 32, rejectUnauthorized: false, lookup: safeLookup });
}

function safeDecodeURIComponent(str) {
    if (!str) {
        return '';
    }
    try {
        return decodeURIComponent(String(str));
    } catch (e) {
        return String(str);
    }
}

function extendHeaders(baseObj, extraObj) {
    var out = {};
    var k;
    if (baseObj) {
        for (k in baseObj) {
            if (Object.prototype.hasOwnProperty.call(baseObj, k)) {
                out[k] = baseObj[k];
            }
        }
    }
    if (extraObj) {
        for (k in extraObj) {
            if (Object.prototype.hasOwnProperty.call(extraObj, k)) {
                out[k] = extraObj[k];
            }
        }
    }
    return out;
}

var cookieExpiryMeta = {};

function getCookieScopeKey(hostname, mac) {
    var cleanHost = String(hostname || '').trim().toLowerCase();
    var cleanMac = String(mac || lastActiveMac || '').trim().toUpperCase();
    return cleanMac ? (cleanHost + '|' + cleanMac) : cleanHost;
}

function isValidCookieDomainForHost(domainAttr, requestHostname) {
    var cleanDom = String(domainAttr || '').trim().replace(/^\.+/, '').toLowerCase();
    var cleanHost = String(requestHostname || '').trim().toLowerCase();
    if (!cleanDom || !cleanHost || /[\s\/:;]/.test(cleanDom) || net.isIP(cleanDom)) {
        return false;
    }
    var parts = cleanDom.split('.');
    if (parts.length < 2) {
        return false;
    }
    for (var pi = 0; pi < parts.length; pi++) {
        if (!parts[pi]) {
            return false;
        }
    }
    if (parts.length === 2 && /^(?:co|com|org|net|gov|edu|ac)$/i.test(parts[0]) && parts[1].length === 2) {
        return false;
    }
    return cleanHost === cleanDom || (cleanHost.length > cleanDom.length && cleanHost.slice(-(cleanDom.length + 1)) === ('.' + cleanDom));
}

function parseCookieExpiryEpochSec(cookieOrSetCookieStr, nowMs) {
    if (!cookieOrSetCookieStr) {
        return 0;
    }
    var raw = String(cookieOrSetCookieStr);
    var nowSec = Math.floor((typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now()) / 1000);
    var earliest = 0;
    function consider(epochSec) {
        var n = Math.floor(Number(epochSec) || 0);
        if (n >= 1577836800 && n <= 4102444800) {
            if (!earliest || n < earliest) {
                earliest = n;
            }
        }
    }
    var expRe = /(?:^|[;&~?=]|%7e|%3d)exp(?:=|%3d)(\d{9,11})(?=$|[;&~,\s]|%7e|%26)/ig;
    var mExp;
    while ((mExp = expRe.exec(raw)) !== null) {
        consider(parseInt(mExp[1], 10));
    }
    var cfExpRe = /(?:^|[;&?])(?:expires|CloudFront-Expires)=(\d{9,11})(?=$|[;&\s])/ig;
    var mCf;
    while ((mCf = cfExpRe.exec(raw)) !== null) {
        consider(parseInt(mCf[1], 10));
    }
    var maxAgeMatch = raw.match(/;\s*max-age\s*=\s*(\d+)/i);
    if (maxAgeMatch && maxAgeMatch[1]) {
        var ma = parseInt(maxAgeMatch[1], 10);
        if (ma > 0 && ma <= 31536000) {
            consider(nowSec + ma);
        }
    }
    var expiresMatch = raw.match(/;\s*expires\s*=\s*([^;]+)/i);
    if (expiresMatch && expiresMatch[1]) {
        var parsedMs = Date.parse(expiresMatch[1].trim());
        if (isFinite(parsedMs) && parsedMs > 0) {
            consider(Math.floor(parsedMs / 1000));
        }
    }
    return earliest;
}

function clearCookieScopeForPortal(rawPortal, mac) {
    if (!rawPortal) {
        return;
    }
    var pStr = String(rawPortal).trim();
    if (!/^https?:\/\//i.test(pStr)) {
        pStr = 'http://' + pStr;
    }
    try {
        var parsed = url.parse(pStr);
        if (parsed && parsed.hostname) {
            var scopeKey = getCookieScopeKey(parsed.hostname, mac);
            delete cookieJar[scopeKey];
            delete cookieExpiryMeta[scopeKey];
        }
    } catch (eClearCookie) {}
}

function ensureCookieScopeSlot(scopeKey) {
    if (!cookieJar[scopeKey]) {
        var jarKeys = Object.keys(cookieJar);
        if (jarKeys.length > 80) {
            delete cookieJar[jarKeys[0]];
            delete cookieExpiryMeta[jarKeys[0]];
        }
        cookieJar[scopeKey] = {};
    }
    return cookieJar[scopeKey];
}

function storeSetCookies(hostname, setCookieHeaders, mac) {
    if (!hostname || !setCookieHeaders) {
        return 0;
    }
    var cleanHost = String(hostname).trim().toLowerCase();
    var hostScopeKey = getCookieScopeKey(cleanHost, mac);
    var hostBucket = ensureCookieScopeSlot(hostScopeKey);
    var list = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
    var storedCount = 0;
    for (var i = 0; i < list.length; i++) {
        var raw = String(list[i] || '');
        var parts = raw.split(';');
        var firstPart = parts[0] || '';
        var eqIdx = firstPart.indexOf('=');
        if (eqIdx > 0) {
            var name = sanitizeHeaderValue(firstPart.substring(0, eqIdx).trim());
            var val = sanitizeHeaderValue(firstPart.substring(eqIdx + 1).trim());
            if (val.length > 4096) {
                val = val.slice(0, 4096);
            }
            if (name) {
                hostBucket[name] = val;
                storedCount++;
                var expirySec = parseCookieExpiryEpochSec(raw);
                if (expirySec > 0 && (!cookieExpiryMeta[hostScopeKey] || expirySec < cookieExpiryMeta[hostScopeKey])) {
                    cookieExpiryMeta[hostScopeKey] = expirySec;
                }
                for (var ai = 1; ai < parts.length; ai++) {
                    var attr = String(parts[ai] || '').trim();
                    if (/^domain\s*=/i.test(attr)) {
                        var domVal = attr.slice(attr.indexOf('=') + 1).trim().replace(/^\.+/, '').toLowerCase();
                        if (isValidCookieDomainForHost(domVal, cleanHost)) {
                            var domScopeKey = getCookieScopeKey('.' + domVal, mac);
                            var domBucket = ensureCookieScopeSlot(domScopeKey);
                            domBucket[name] = val;
                            if (expirySec > 0 && (!cookieExpiryMeta[domScopeKey] || expirySec < cookieExpiryMeta[domScopeKey])) {
                                cookieExpiryMeta[domScopeKey] = expirySec;
                            }
                        }
                        break;
                    }
                }
            }
        }
    }
    return storedCount;
}

function collectJarCookiesForHost(hostname, mac) {
    var cleanHost = String(hostname || '').trim().toLowerCase();
    if (!cleanHost) {
        return '';
    }
    var scopes = [];
    if (!net.isIP(cleanHost)) {
        var labels = cleanHost.split('.');
        if (labels.length >= 2) {
            for (var li = labels.length - 2; li >= 0; li--) {
                scopes.push('.' + labels.slice(li).join('.'));
            }
        }
    }
    scopes.push(cleanHost);
    var merged = '';
    for (var si = 0; si < scopes.length; si++) {
        var scopeKey = getCookieScopeKey(scopes[si], mac);
        var jarCookies = cookieJar[scopeKey];
        if (!jarCookies) {
            continue;
        }
        var keys = Object.keys(jarCookies);
        if (!keys.length) {
            continue;
        }
        var pairs = [];
        for (var ki = 0; ki < keys.length; ki++) {
            var k = keys[ki];
            pairs.push(k + '=' + jarCookies[k]);
        }
        merged = mergeCookieStringsProxy(merged, pairs.join('; '));
    }
    return merged;
}

function getHostCookieHeader(hostname, baseCookie, mac) {
    var jarCookieStr = collectJarCookiesForHost(hostname, mac);
    if (!baseCookie) {
        return jarCookieStr;
    }
    if (!jarCookieStr) {
        return String(baseCookie);
    }
    // Fresh CDN/probed cookies in jar MUST override stale initial playlist cookies of the same name
    return mergeCookieStringsProxy(baseCookie, jarCookieStr);
}

var COOKIE_REFRESH_ALLOWED_MINUTES = [0, 5, 8, 10, 12, 15];
var COOKIE_REFRESH_DEFAULT_MINUTES = 10;
var activeCookieRefreshSession = null;

function normalizeCookieRefreshIntervalMin(val) {
    if (val === 0 || val === '0' || val === false) {
        return 0;
    }
    var low = String(val === undefined || val === null ? '' : val).trim().toLowerCase();
    if (low === 'off' || low === 'disabled' || low === 'none' || low === 'false') {
        return 0;
    }
    if (!low) {
        return COOKIE_REFRESH_DEFAULT_MINUTES;
    }
    var num = Number(low);
    if (!isFinite(num) || num < 0) {
        return COOKIE_REFRESH_DEFAULT_MINUTES;
    }
    if (num === 0) {
        return 0;
    }
    var nonZero = [5, 8, 10, 12, 15];
    var best = nonZero[0];
    var bestDiff = Math.abs(num - best);
    for (var i = 1; i < nonZero.length; i++) {
        var diff = Math.abs(num - nonZero[i]);
        if (diff < bestDiff) {
            best = nonZero[i];
            bestDiff = diff;
        }
    }
    return best;
}

function computeNextCookieProbeDelayMs(intervalMin, expiryEpochSec, nowMs) {
    var normMin = normalizeCookieRefreshIntervalMin(intervalMin);
    if (normMin <= 0) {
        return 0;
    }
    var maxMs = normMin * 60 * 1000;
    var expSec = Number(expiryEpochSec) || 0;
    if (expSec > 0) {
        var now = (typeof nowMs === 'number' && isFinite(nowMs)) ? nowMs : Date.now();
        var remMs = (expSec * 1000) - now;
        if (remMs > 30000) {
            var leadMs = Math.min(90000, Math.floor(remMs * 0.25));
            var targetMs = remMs - leadMs;
            if (targetMs < 60000) {
                targetMs = 60000;
            }
            if (targetMs > maxMs) {
                targetMs = maxMs;
            }
            return targetMs;
        }
    }
    return maxMs;
}

function replaceAuthQueryInUrlProxy(targetUrl, newAuthQuery) {
    if (!targetUrl || !newAuthQuery || !/^https?:\/\//i.test(targetUrl)) {
        return targetUrl;
    }
    var hashIdx = targetUrl.indexOf('#');
    var hash = hashIdx !== -1 ? targetUrl.slice(hashIdx) : '';
    var withoutHash = hashIdx !== -1 ? targetUrl.slice(0, hashIdx) : targetUrl;
    var qIdx = withoutHash.indexOf('?');
    var basePath = qIdx !== -1 ? withoutHash.slice(0, qIdx) : withoutHash;
    var existingQ = qIdx !== -1 ? withoutHash.slice(qIdx + 1) : '';
    var newMap = {};
    var newOrder = [];
    var newPairs = String(newAuthQuery).split('&');
    for (var ni = 0; ni < newPairs.length; ni++) {
        var np = newPairs[ni];
        if (!np) {
            continue;
        }
        var neq = np.indexOf('=');
        var nKey = (neq !== -1 ? np.slice(0, neq) : np).trim();
        var nLow = nKey.toLowerCase();
        if (!nLow || PROXY_AUTH_QUERY_KEYS.indexOf(nLow) === -1) {
            continue;
        }
        if (!Object.prototype.hasOwnProperty.call(newMap, nLow)) {
            newOrder.push(nLow);
        }
        newMap[nLow] = np;
    }
    if (!newOrder.length) {
        return targetUrl;
    }
    var outPairs = [];
    var used = {};
    if (existingQ) {
        var curPairs = existingQ.split('&');
        for (var ci = 0; ci < curPairs.length; ci++) {
            var cp = curPairs[ci];
            if (!cp) {
                continue;
            }
            var ceq = cp.indexOf('=');
            var cKey = (ceq !== -1 ? cp.slice(0, ceq) : cp).trim().toLowerCase();
            if (Object.prototype.hasOwnProperty.call(newMap, cKey)) {
                if (!used[cKey]) {
                    outPairs.push(newMap[cKey]);
                    used[cKey] = true;
                }
            } else {
                outPairs.push(cp);
            }
        }
    }
    for (var ai = 0; ai < newOrder.length; ai++) {
        var ak = newOrder[ai];
        if (!used[ak]) {
            outPairs.push(newMap[ak]);
        }
    }
    return basePath + (outPairs.length ? ('?' + outPairs.join('&')) : '') + hash;
}

function getRegistrableHostTail(hostname) {
    var clean = String(hostname || '').trim().toLowerCase();
    if (!clean || net.isIP(clean)) {
        return clean;
    }
    var parts = clean.split('.');
    if (parts.length <= 2) {
        return clean;
    }
    return parts.slice(parts.length - 2).join('.');
}

function isHostMatchingCookieSession(hostname, session) {
    if (!hostname || !session) {
        return false;
    }
    var clean = String(hostname).trim().toLowerCase();
    if (!clean) {
        return false;
    }
    if (session.streamHost && clean === session.streamHost) {
        return true;
    }
    if (session.finalHost && clean === session.finalHost) {
        return true;
    }
    var tail = getRegistrableHostTail(clean);
    if (!tail || net.isIP(tail)) {
        return false;
    }
    if (session.streamHost && getRegistrableHostTail(session.streamHost) === tail) {
        return true;
    }
    if (session.finalHost && getRegistrableHostTail(session.finalHost) === tail) {
        return true;
    }
    return false;
}

function normalizeUrlPathForMatchProxy(rawUrl) {
    var s = String(rawUrl || '').trim();
    var pipeIdx = s.indexOf('|');
    if (pipeIdx !== -1) {
        s = s.slice(0, pipeIdx).trim();
    }
    try {
        var p = url.parse(s);
        if (!p || !p.hostname) {
            return '';
        }
        return String(p.hostname).toLowerCase() + String(p.pathname || '/');
    } catch (eNormMatch) {
        return '';
    }
}

function extractChannelCookieFromM3uText(m3uText, targetStreamUrl, channelName, channelId) {
    if (!m3uText) {
        return null;
    }
    var targetNormPath = normalizeUrlPathForMatchProxy(targetStreamUrl);
    var targetNameLow = String(channelName || '').trim().toLowerCase();
    var targetIdLow = String(channelId || '').trim().toLowerCase();
    if (!targetNormPath && !targetNameLow && !targetIdLow) {
        return null;
    }
    var lines = String(m3uText).split(/\r?\n/);
    var curName = '';
    var curId = '';
    var curCookie = '';
    var bestMatch = null;
    var bestScore = 0;

    function parsePipeCookie(rawPipeStr) {
        if (!rawPipeStr) {
            return '';
        }
        var segs = String(rawPipeStr).split('&');
        for (var si = 0; si < segs.length; si++) {
            var seg = segs[si];
            var eq = seg.indexOf('=');
            if (eq <= 0) {
                continue;
            }
            var k = seg.slice(0, eq).trim().toLowerCase();
            if (k === 'cookie' || k === 'http-cookie') {
                var rawCookieVal = seg.slice(eq + 1).trim();
                var isOuterEncodedCookie = rawCookieVal.indexOf('%') !== -1 && (
                    (rawCookieVal.indexOf('=') === -1 && /%3d/i.test(rawCookieVal)) ||
                    /^[^=;\s]+%3d/i.test(rawCookieVal)
                );
                return sanitizeHeaderValue(isOuterEncodedCookie ? safeDecodeURIComponent(rawCookieVal) : rawCookieVal);
            }
        }
        return '';
    }

    for (var i = 0; i < lines.length; i++) {
        var line = String(lines[i] || '').trim();
        if (!line) {
            continue;
        }
        if (line.indexOf('#EXTINF:') === 0) {
            curCookie = '';
            curName = '';
            curId = '';
            var idMatch = line.match(/tvg-id\s*=\s*"([^"]*)"/i);
            if (idMatch && idMatch[1]) {
                curId = idMatch[1].trim().toLowerCase();
            }
            var commaIdx = line.lastIndexOf(',');
            if (commaIdx !== -1) {
                curName = line.slice(commaIdx + 1).trim().toLowerCase();
            }
            continue;
        }
        if (/^#EXTVLCOPT:http-cookie=/i.test(line)) {
            curCookie = mergeCookieStringsProxy(curCookie, sanitizeHeaderValue(line.slice(line.indexOf('=') + 1).trim()));
            continue;
        }
        if (/^#EXTHTTP:/i.test(line)) {
            try {
                var extHttpObj = JSON.parse(line.slice('#EXTHTTP:'.length).trim());
                if (extHttpObj && typeof extHttpObj === 'object') {
                    var ehKeys = Object.keys(extHttpObj);
                    for (var ek = 0; ek < ehKeys.length; ek++) {
                        if (ehKeys[ek].toLowerCase() === 'cookie' && extHttpObj[ehKeys[ek]]) {
                            curCookie = mergeCookieStringsProxy(curCookie, sanitizeHeaderValue(String(extHttpObj[ehKeys[ek]])));
                        }
                    }
                }
            } catch (eExtHttp) {}
            continue;
        }
        if (/^#KODIPROP:inputstream\.adaptive\.stream_headers=/i.test(line)) {
            var kpVal = line.slice(line.indexOf('=') + 1).trim();
            var kpCookie = parsePipeCookie(kpVal);
            if (kpCookie) {
                curCookie = mergeCookieStringsProxy(curCookie, kpCookie);
            }
            continue;
        }
        if (line.charAt(0) === '#') {
            continue;
        }
        if (/^https?:\/\//i.test(line)) {
            var pipeIdx = line.indexOf('|');
            var cleanLineUrl = pipeIdx !== -1 ? line.slice(0, pipeIdx).trim() : line;
            var inlineCookie = pipeIdx !== -1 ? parsePipeCookie(line.slice(pipeIdx + 1)) : '';
            if (curCookie && inlineCookie && curCookie.indexOf('%') !== -1 && inlineCookie.indexOf('%') === -1 &&
                safeDecodeURIComponent(curCookie) === inlineCookie) {
                inlineCookie = '';
            }
            var entryCookie = mergeCookieStringsProxy(curCookie, inlineCookie);
            var entryAuthQ = extractAuthQueryFromUrlProxy(cleanLineUrl);
            var score = 0;
            if (targetNormPath && normalizeUrlPathForMatchProxy(cleanLineUrl) === targetNormPath) {
                score = 3;
            } else if (targetIdLow && curId && curId === targetIdLow) {
                score = 2;
            } else if (targetNameLow && curName && curName === targetNameLow) {
                score = 1;
            }
            if (score > bestScore && (entryCookie || entryAuthQ)) {
                bestScore = score;
                bestMatch = {
                    cookie: entryCookie,
                    authQuery: entryAuthQ,
                    matchedUrl: cleanLineUrl
                };
                if (score === 3) {
                    break;
                }
            }
            curCookie = '';
            curName = '';
            curId = '';
        }
    }
    return bestMatch;
}

function storeCookieStringToScopes(hostname, cookieStr, mac) {
    if (!hostname || !cookieStr) {
        return 0;
    }
    var parts = String(cookieStr).split(';');
    var cleanList = [];
    for (var i = 0; i < parts.length; i++) {
        var seg = parts[i].trim();
        if (seg && seg.indexOf('=') > 0) {
            cleanList.push(seg);
        }
    }
    if (!cleanList.length) {
        return 0;
    }
    var c1 = storeSetCookies(hostname, cleanList, 'dash');
    var c2 = storeSetCookies(hostname, cleanList, mac || lastActiveMac || '');
    return Math.max(c1, c2);
}

function refreshChannelCookieFromPlaylist(opts, callback) {
    var playlistUrl = String((opts && opts.playlistUrl) || '').trim();
    if (!playlistUrl || !/^https?:\/\//i.test(playlistUrl)) {
        return callback(null, { ok: false, refreshed: false, source: 'none' });
    }
    var maxBytes = 8 * 1024 * 1024;
    (function fetchPl(curUrl, hopsLeft) {
        if (hopsLeft <= 0) {
            return callback(null, { ok: false, refreshed: false, source: 'none', error: 'Playlist redirect limit' });
        }
        validateSafeUpstreamUrl(curUrl, function(ssrfErr, safeTarget) {
            if (ssrfErr || !safeTarget) {
                return callback(null, { ok: false, refreshed: false, source: 'none', error: ssrfErr ? ssrfErr.message : 'Blocked playlist URL' });
            }
            var isHttps = safeTarget.protocol === 'https:';
            var client = isHttps ? https : http;
            var reqHdrs = {
                'User-Agent': sanitizeHeaderValue((opts.headers && opts.headers.ua) || VLC_UA),
                'Accept': '*/*',
                'Accept-Encoding': 'gzip, deflate',
                'Host': safeTarget.host
            };
            var done = false;
            function finish(err, resObj) {
                if (done) {
                    return;
                }
                done = true;
                callback(err, resObj);
            }
            var plReq = client.request({
                hostname: safeTarget.resolvedIp || safeTarget.hostname,
                port: safeTarget.port,
                path: safeTarget.path,
                method: 'GET',
                headers: reqHdrs,
                servername: safeTarget.hostname,
                agent: isHttps ? httpsAgent : httpAgent,
                timeout: 12000,
                rejectUnauthorized: false
            }, function(plRes) {
                var sc = Number(plRes.statusCode) || 0;
                if ([301, 302, 303, 307, 308].indexOf(sc) !== -1 && plRes.headers && plRes.headers.location && hopsLeft > 1) {
                    var nextUrl = url.resolve(curUrl, plRes.headers.location);
                    try { plRes.resume(); } catch (ePlRed) {}
                    fetchPl(nextUrl, hopsLeft - 1);
                    return;
                }
                if (sc < 200 || sc >= 300) {
                    try { plRes.resume(); } catch (ePlErr) {}
                    return finish(null, { ok: false, refreshed: false, source: 'none', statusCode: sc, error: 'Playlist HTTP ' + sc });
                }
                var chunks = [];
                var totalBytes = 0;
                plRes.on('data', function(chunk) {
                    var buf = Buffer.isBuffer(chunk) ? chunk : allocBufferUtf8(chunk);
                    totalBytes += buf.length;
                    if (totalBytes <= maxBytes) {
                        chunks.push(buf);
                    } else {
                        try { plReq.abort(); } catch (ePlBig) {}
                    }
                });
                plRes.on('end', function() {
                    var rawBuf = Buffer.concat(chunks);
                    decodeBufferByEncoding(rawBuf, plRes.headers && plRes.headers['content-encoding'], function(decodedBuf) {
                        var txt = (decodedBuf || rawBuf).toString('utf8');
                        var found = extractChannelCookieFromM3uText(txt, opts.streamUrl, opts.channelName, opts.channelId);
                        if (!found || (!found.cookie && !found.authQuery)) {
                            return finish(null, { ok: true, refreshed: false, source: 'none', statusCode: sc });
                        }
                        var stored = 0;
                        var expSec = 0;
                        var targetHosts = [];
                        try {
                            var pStream = url.parse(opts.streamUrl || '');
                            if (pStream && pStream.hostname) targetHosts.push(pStream.hostname);
                        } catch (ePs) {}
                        try {
                            var pMatched = url.parse(found.matchedUrl || '');
                            if (pMatched && pMatched.hostname && targetHosts.indexOf(pMatched.hostname) === -1) {
                                targetHosts.push(pMatched.hostname);
                            }
                        } catch (ePm) {}
                        if (opts.finalHost && targetHosts.indexOf(opts.finalHost) === -1) {
                            targetHosts.push(opts.finalHost);
                        }
                        if (found.cookie) {
                            for (var hi = 0; hi < targetHosts.length; hi++) {
                                stored += storeCookieStringToScopes(targetHosts[hi], found.cookie, opts.mac);
                            }
                            expSec = parseCookieExpiryEpochSec(found.cookie);
                        }
                        if (!expSec && found.authQuery) {
                            expSec = parseCookieExpiryEpochSec(found.authQuery);
                        }
                        return finish(null, {
                            ok: true,
                            refreshed: Boolean(stored > 0 || found.authQuery),
                            source: 'playlist',
                            statusCode: sc,
                            cookieCount: stored,
                            expiryEpochSec: expSec,
                            cookie: found.cookie || '',
                            authQuery: found.authQuery || '',
                            finalUrl: found.matchedUrl || opts.streamUrl
                        });
                    });
                });
                plRes.on('error', function(uErr) {
                    finish(null, { ok: false, refreshed: false, source: 'none', error: uErr ? uErr.message : 'Playlist read error' });
                });
            });
            plReq.on('socket', function(sock) {
                guardUpstreamSocketLookup(sock, plReq);
            });
            plReq.on('timeout', function() {
                try { plReq.abort(); } catch (ePlTo) {}
                finish(null, { ok: false, refreshed: false, source: 'none', error: 'Playlist probe timeout' });
            });
            plReq.on('error', function(reqErr) {
                finish(null, { ok: false, refreshed: false, source: 'none', error: reqErr ? reqErr.message : 'Playlist probe failed' });
            });
            plReq.end();
        });
    })(playlistUrl, 4);
}

function probeCdnCookiesForStream(opts, callback) {
    var streamUrl = String((opts && opts.streamUrl) || '').trim();
    if (!streamUrl || !/^https?:\/\//i.test(streamUrl)) {
        return callback(new Error('Invalid streamUrl for CDN cookie probe'));
    }
    var probeHeaders = (opts && opts.headers) || {};
    var customUa = sanitizeHeaderValue(probeHeaders.ua || '');
    var customRef = sanitizeHeaderValue(probeHeaders.referer || '');
    var customOrigin = sanitizeHeaderValue(probeHeaders.origin || '');
    var customCookie = sanitizeHeaderValue(probeHeaders.cookie || '');
    var scopeMac = String((opts && opts.mac) || lastActiveMac || '').trim().toUpperCase();
    var maxHops = Number(opts && opts.maxRedirects) || 6;
    var totalCookiesStored = 0;
    var earliestExpirySec = 0;
    var capturedAuthQuery = '';
    var lastFinalUrl = streamUrl;
    var lastFinalHost = '';
    var initialAuthQuery = extractAuthQueryFromUrlProxy(streamUrl);

    function considerExpiry(sec) {
        if (sec > 0 && (!earliestExpirySec || sec < earliestExpirySec)) {
            earliestExpirySec = sec;
        }
    }

    function maybeFallbackToPlaylist(cdnResult) {
        if (cdnResult.refreshed || !(opts && opts.playlistUrl)) {
            return callback(null, cdnResult);
        }
        refreshChannelCookieFromPlaylist({
            playlistUrl: opts.playlistUrl,
            streamUrl: streamUrl,
            finalHost: lastFinalHost,
            channelName: opts.channelName,
            channelId: opts.channelId,
            headers: probeHeaders,
            mac: scopeMac
        }, function(plErr, plRes) {
            if (!plErr && plRes && plRes.refreshed) {
                return callback(null, plRes);
            }
            return callback(null, cdnResult);
        });
    }

    (function probeHop(candidateUrl, hopsLeft, carriedCookies) {
        if (hopsLeft <= 0) {
            return maybeFallbackToPlaylist({
                ok: false,
                refreshed: totalCookiesStored > 0 || Boolean(capturedAuthQuery),
                source: totalCookiesStored > 0 || capturedAuthQuery ? 'cdn' : 'none',
                statusCode: 0,
                cookieCount: totalCookiesStored,
                expiryEpochSec: earliestExpirySec,
                authQuery: capturedAuthQuery,
                finalUrl: lastFinalUrl,
                finalHost: lastFinalHost,
                error: 'Too many redirects'
            });
        }
        validateSafeUpstreamUrl(candidateUrl, function(ssrfErr, safeTarget) {
            if (ssrfErr || !safeTarget) {
                return callback(null, {
                    ok: false,
                    refreshed: false,
                    source: 'none',
                    statusCode: 403,
                    cookieCount: 0,
                    expiryEpochSec: 0,
                    authQuery: '',
                    finalUrl: lastFinalUrl,
                    finalHost: lastFinalHost,
                    error: ssrfErr ? ssrfErr.message : 'Blocked target'
                });
            }
            lastFinalUrl = candidateUrl;
            lastFinalHost = String(safeTarget.hostname || '').toLowerCase();
            var isHttps = safeTarget.protocol === 'https:';
            var client = isHttps ? https : http;
            var isManifest = /\.(?:m3u8|mpd)(?:\?|$)/i.test(safeTarget.path || '');
            var jarDashProbe = getHostCookieHeader(safeTarget.hostname, '', 'dash');
            var jarMacProbe = getHostCookieHeader(safeTarget.hostname, '', scopeMac);
            var mergedJarCookie = mergeCookieStringsProxy(mergeCookieStringsProxy(jarDashProbe, jarMacProbe), customCookie);
            if (activeCookieRefreshSession && !activeCookieRefreshSession.stopped &&
                activeCookieRefreshSession.updatedCookie &&
                isHostMatchingCookieSession(safeTarget.hostname, activeCookieRefreshSession)) {
                mergedJarCookie = mergeCookieStringsProxy(mergedJarCookie, activeCookieRefreshSession.updatedCookie);
            }
            var sendCookie = carriedCookies ? mergeCookieStringsProxy(mergedJarCookie, carriedCookies) : mergedJarCookie;
            var reqHdrs = {
                'User-Agent': customUa || EXOPLAYER_UA,
                'Accept': '*/*',
                'Connection': 'keep-alive',
                'Host': safeTarget.host
            };
            if (!isManifest) {
                reqHdrs.Range = 'bytes=0-0';
            }
            if (sendCookie) {
                reqHdrs.Cookie = sendCookie;
            }
            if (customRef) {
                reqHdrs.Referer = customRef;
            } else if (lastPortalReferer) {
                reqHdrs.Referer = lastPortalReferer;
            }
            if (customOrigin) {
                reqHdrs.Origin = customOrigin;
            }
            var hopDone = false;
            var upReq = client.request({
                hostname: safeTarget.resolvedIp || safeTarget.hostname,
                port: safeTarget.port,
                path: safeTarget.path,
                method: 'GET',
                headers: reqHdrs,
                servername: safeTarget.hostname,
                agent: isHttps ? httpsAgent : httpAgent,
                timeout: 10000,
                rejectUnauthorized: false
            }, function(upRes) {
                if (hopDone) {
                    try { upRes.destroy(); } catch (eLateD) {}
                    return;
                }
                hopDone = true;
                var sc = Number(upRes.statusCode) || 0;
                var hopSetCookies = upRes.headers ? upRes.headers['set-cookie'] : null;
                var nextCarried = carriedCookies || '';
                if (hopSetCookies) {
                    var cDash = storeSetCookies(safeTarget.hostname, hopSetCookies, 'dash');
                    var cMac = storeSetCookies(safeTarget.hostname, hopSetCookies, scopeMac);
                    totalCookiesStored += Math.max(cDash, cMac);
                    var listSc = Array.isArray(hopSetCookies) ? hopSetCookies : [hopSetCookies];
                    for (var si = 0; si < listSc.length; si++) {
                        considerExpiry(parseCookieExpiryEpochSec(listSc[si]));
                    }
                    var hopPairs = extractSetCookiePairsProxy(hopSetCookies);
                    if (hopPairs) {
                        nextCarried = mergeCookieStringsProxy(nextCarried, hopPairs);
                    }
                }
                if ([301, 302, 303, 307, 308].indexOf(sc) !== -1 && upRes.headers && upRes.headers.location && hopsLeft > 1) {
                    var nextLoc = url.resolve(candidateUrl, upRes.headers.location);
                    var locAuthQ = extractAuthQueryFromUrlProxy(nextLoc);
                    if (locAuthQ && locAuthQ !== initialAuthQuery) {
                        capturedAuthQuery = locAuthQ;
                        considerExpiry(parseCookieExpiryEpochSec(locAuthQ));
                    }
                    try { upRes.resume(); } catch (eHopR) {}
                    probeHop(nextLoc, hopsLeft - 1, nextCarried);
                    return;
                }
                try { upRes.destroy(); } catch (eProbeEndRes) {}
                try { upReq.abort(); } catch (eProbeEndReq) {}
                var refreshed = Boolean(totalCookiesStored > 0 || capturedAuthQuery);
                maybeFallbackToPlaylist({
                    ok: sc >= 200 && sc < 400,
                    refreshed: refreshed,
                    source: refreshed ? 'cdn' : 'none',
                    statusCode: sc,
                    cookieCount: totalCookiesStored,
                    expiryEpochSec: earliestExpirySec,
                    cookie: nextCarried || '',
                    authQuery: capturedAuthQuery,
                    finalUrl: lastFinalUrl,
                    finalHost: lastFinalHost
                });
            });
            upReq.on('socket', function(sock) {
                guardUpstreamSocketLookup(sock, upReq);
            });
            upReq.on('timeout', function() {
                if (hopDone) {
                    return;
                }
                hopDone = true;
                try { upReq.abort(); } catch (ePrTo) {}
                maybeFallbackToPlaylist({
                    ok: false,
                    refreshed: totalCookiesStored > 0 || Boolean(capturedAuthQuery),
                    source: totalCookiesStored > 0 || capturedAuthQuery ? 'cdn' : 'none',
                    statusCode: 0,
                    cookieCount: totalCookiesStored,
                    expiryEpochSec: earliestExpirySec,
                    authQuery: capturedAuthQuery,
                    finalUrl: lastFinalUrl,
                    finalHost: lastFinalHost,
                    error: 'CDN probe timeout'
                });
            });
            upReq.on('error', function(reqErr) {
                if (hopDone) {
                    return;
                }
                hopDone = true;
                maybeFallbackToPlaylist({
                    ok: false,
                    refreshed: totalCookiesStored > 0 || Boolean(capturedAuthQuery),
                    source: totalCookiesStored > 0 || capturedAuthQuery ? 'cdn' : 'none',
                    statusCode: 0,
                    cookieCount: totalCookiesStored,
                    expiryEpochSec: earliestExpirySec,
                    authQuery: capturedAuthQuery,
                    finalUrl: lastFinalUrl,
                    finalHost: lastFinalHost,
                    error: reqErr ? reqErr.message : 'CDN probe error'
                });
            });
            upReq.end();
        });
    })(streamUrl, maxHops, '');
}

function scheduleNextCookieProbe(session) {
    if (!session || session.stopped) {
        return;
    }
    if (session.timer) {
        clearTimeout(session.timer);
        session.timer = null;
    }
    var delayMs = computeNextCookieProbeDelayMs(session.intervalMin, session.expiryEpochSec, Date.now());
    if (!delayMs || delayMs <= 0) {
        session.nextProbeAt = 0;
        return;
    }
    session.nextProbeAt = Date.now() + delayMs;
    session.timer = setTimeout(function() {
        if (!activeCookieRefreshSession || activeCookieRefreshSession.id !== session.id || session.stopped) {
            return;
        }
        session.timer = null;
        triggerCoalescedCookieRefresh('scheduled', function() {});
    }, delayMs);
    if (session.timer && typeof session.timer.unref === 'function') {
        session.timer.unref();
    }
}

function triggerCoalescedCookieRefresh(reason, cb) {
    var doneCb = typeof cb === 'function' ? cb : function() {};
    var session = activeCookieRefreshSession;
    if (!session || session.stopped) {
        return doneCb(null, { ok: false, refreshed: false, source: 'none', error: 'No active cookie refresh session' });
    }
    if (session.inFlight) {
        session.waiters.push(doneCb);
        return;
    }
    session.inFlight = true;
    session.waiters.push(doneCb);
    var sessionId = session.id;
    probeCdnCookiesForStream({
        streamUrl: session.streamUrl,
        headers: session.headers,
        playlistUrl: session.playlistUrl,
        channelName: session.channelName,
        channelId: session.channelId,
        mac: session.mac
    }, function(err, res) {
        var waiters = session.waiters.slice();
        session.waiters = [];
        session.inFlight = false;
        if (activeCookieRefreshSession && activeCookieRefreshSession.id === sessionId && !session.stopped) {
            session.probeCount++;
            session.lastProbeAt = Date.now();
            session.lastStatus = res ? (res.statusCode || 0) : 0;
            session.lastError = err ? err.message : (res && res.error ? res.error : '');
            session.lastSource = (res && res.source) || 'none';
            if (res && res.finalHost) {
                session.finalHost = res.finalHost;
            }
            if (res && res.expiryEpochSec > 0) {
                session.expiryEpochSec = res.expiryEpochSec;
            }
            if (res && res.authQuery) {
                session.updatedAuthQuery = res.authQuery;
            }
            if (res && res.cookie) {
                session.updatedCookie = mergeCookieStringsProxy(session.updatedCookie || '', res.cookie);
                if (session.headers) {
                    session.headers.cookie = mergeCookieStringsProxy(session.headers.cookie || '', res.cookie);
                }
            }
            if (res && res.finalUrl && /^https?:\/\//i.test(String(res.finalUrl))) {
                session.updatedStreamUrl = String(res.finalUrl);
            }
            if (!err && res && res.refreshed) {
                session.refreshCount++;
                session.lastRefreshAt = Date.now();
            }
            scheduleNextCookieProbe(session);
        }
        for (var wi = 0; wi < waiters.length; wi++) {
            try {
                waiters[wi](err, res);
            } catch (eWait) {}
        }
    });
}

function clearProxyCookieAndVariantCaches(hostFilter) {
    var filterHost = String(hostFilter || '').trim().toLowerCase();
    if (!filterHost) {
        cookieJar = {};
        hlsMasterVariantsCache = {};
    } else {
        var cKeys = Object.keys(cookieJar);
        for (var ci = 0; ci < cKeys.length; ci++) {
            var ck = cKeys[ci];
            if (ck.toLowerCase().indexOf(filterHost) !== -1) {
                delete cookieJar[ck];
            }
        }
        var vKeys = Object.keys(hlsMasterVariantsCache);
        for (var vi = 0; vi < vKeys.length; vi++) {
            if (vKeys[vi].toLowerCase().indexOf(filterHost) !== -1) {
                delete hlsMasterVariantsCache[vKeys[vi]];
            }
        }
    }
    if (activeCookieRefreshSession && !activeCookieRefreshSession.stopped) {
        activeCookieRefreshSession.updatedAuthQuery = '';
        activeCookieRefreshSession.updatedCookie = '';
        activeCookieRefreshSession.updatedStreamUrl = '';
    }
    return true;
}

function stopCookieRefreshSession() {
    var session = activeCookieRefreshSession;
    activeCookieRefreshSession = null;
    if (!session) {
        return;
    }
    session.stopped = true;
    if (session.timer) {
        clearTimeout(session.timer);
        session.timer = null;
    }
    var waiters = session.waiters ? session.waiters.slice() : [];
    session.waiters = [];
    for (var i = 0; i < waiters.length; i++) {
        try {
            waiters[i](null, { ok: false, refreshed: false, source: 'none', error: 'Session stopped' });
        } catch (eStopW) {}
    }
}

function getCookieRefreshStatus() {
    var s = activeCookieRefreshSession;
    if (!s || s.stopped) {
        return {
            active: false,
            intervalMin: 0,
            streamHost: '',
            finalHost: '',
            probeCount: 0,
            refreshCount: 0,
            lastProbeAt: 0,
            lastRefreshAt: 0,
            nextProbeAt: 0,
            expiryEpochSec: 0,
            lastStatus: 0,
            lastSource: 'none',
            lastError: '',
            updatedAuthQuery: ''
        };
    }
    return {
        active: true,
        intervalMin: s.intervalMin,
        streamHost: s.streamHost,
        finalHost: s.finalHost,
        probeCount: s.probeCount,
        refreshCount: s.refreshCount,
        lastProbeAt: s.lastProbeAt,
        lastRefreshAt: s.lastRefreshAt,
        nextProbeAt: s.nextProbeAt,
        expiryEpochSec: s.expiryEpochSec,
        lastStatus: s.lastStatus,
        lastSource: s.lastSource,
        lastError: s.lastError,
        updatedAuthQuery: s.updatedAuthQuery
    };
}

function startCookieRefreshSession(cfg) {
    stopCookieRefreshSession();
    if (!cfg || typeof cfg !== 'object') {
        return getCookieRefreshStatus();
    }
    var streamUrl = String(cfg.streamUrl || '').trim();
    var intervalMin = normalizeCookieRefreshIntervalMin(cfg.intervalMin);
    if (!streamUrl || !/^https?:\/\//i.test(streamUrl) || intervalMin <= 0) {
        return getCookieRefreshStatus();
    }
    var streamHost = '';
    try {
        var parsedS = url.parse(streamUrl);
        if (parsedS && parsedS.hostname) {
            streamHost = String(parsedS.hostname).toLowerCase();
        }
    } catch (eParseSess) {}
    if (!streamHost) {
        return getCookieRefreshStatus();
    }
    var cleanHeaders = {
        ua: sanitizeHeaderValue(cfg.ua || (cfg.headers && cfg.headers.ua) || ''),
        referer: sanitizeHeaderValue(cfg.referer || (cfg.headers && cfg.headers.referer) || ''),
        origin: sanitizeHeaderValue(cfg.origin || (cfg.headers && cfg.headers.origin) || ''),
        cookie: sanitizeHeaderValue(cfg.cookie || (cfg.headers && cfg.headers.cookie) || '')
    };
    var cleanPlaylistUrl = String(cfg.playlistUrl || '').trim();
    if (cleanPlaylistUrl && !/^https?:\/\//i.test(cleanPlaylistUrl)) {
        cleanPlaylistUrl = '';
    }
    var initialExp = parseCookieExpiryEpochSec(cleanHeaders.cookie);
    if (!initialExp) {
        initialExp = parseCookieExpiryEpochSec(streamUrl);
    }
    var session = {
        id: String(Date.now()) + '_' + String(Math.floor(Math.random() * 100000)),
        streamUrl: streamUrl,
        streamHost: streamHost,
        finalHost: streamHost,
        intervalMin: intervalMin,
        headers: cleanHeaders,
        playlistUrl: cleanPlaylistUrl,
        channelName: String(cfg.channelName || '').trim().slice(0, 200),
        channelId: String(cfg.channelId || '').trim().slice(0, 200),
        mac: String(cfg.mac || lastActiveMac || '').trim().toUpperCase(),
        startedAt: Date.now(),
        lastProbeAt: 0,
        lastRefreshAt: 0,
        nextProbeAt: 0,
        refreshCount: 0,
        probeCount: 0,
        lastStatus: 0,
        lastSource: 'none',
        lastError: '',
        expiryEpochSec: initialExp,
        updatedAuthQuery: '',
        updatedCookie: '',
        updatedStreamUrl: '',
        timer: null,
        inFlight: false,
        waiters: [],
        stopped: false
    };
    activeCookieRefreshSession = session;
    scheduleNextCookieProbe(session);
    if (cfg.probeNow === true) {
        triggerCoalescedCookieRefresh('start', function() {});
    }
    return getCookieRefreshStatus();
}

function decodeBufferByEncoding(rawBuf, encoding, callback) {
    var enc = String(encoding || '').toLowerCase();
    if (enc.indexOf('gzip') !== -1) {
        zlib.gunzip(rawBuf, function(err, decoded) {
            callback(err ? rawBuf : decoded);
        });
    } else if (enc.indexOf('deflate') !== -1) {
        zlib.inflate(rawBuf, function(err, decoded) {
            if (!err && decoded) {
                callback(decoded);
            } else {
                zlib.inflateRaw(rawBuf, function(err2, decoded2) {
                    callback(err2 ? rawBuf : decoded2);
                });
            }
        });
    } else if (enc.indexOf('br') !== -1 && typeof zlib.brotliDecompress === 'function') {
        zlib.brotliDecompress(rawBuf, function(errBr, decodedBr) {
            callback(errBr ? rawBuf : decodedBr);
        });
    } else {
        callback(rawBuf);
    }
}

function isGzipMagicBuffer(buf) {
    return Boolean(buf && buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b);
}

function isZipMagicBuffer(buf) {
    return Boolean(buf && buf.length >= 30 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04);
}

function isXzMagicBuffer(buf) {
    return Boolean(
        buf &&
        buf.length >= 6 &&
        buf[0] === 0xfd &&
        buf[1] === 0x37 &&
        buf[2] === 0x7a &&
        buf[3] === 0x58 &&
        buf[4] === 0x5a &&
        buf[5] === 0x00
    );
}

var xzCrc32Table = null;
function computeXzCrc32(buf, start, len) {
    if (!xzCrc32Table) {
        xzCrc32Table = new Uint32Array(256);
        for (var i = 0; i < 256; i++) {
            var c = i;
            for (var k = 0; k < 8; k++) {
                c = (c & 1) ? ((0xedb88320 ^ (c >>> 1)) >>> 0) : (c >>> 1);
            }
            xzCrc32Table[i] = c >>> 0;
        }
    }
    var crc = 0xffffffff;
    var end = start + len;
    for (var j = start; j < end; j++) {
        crc = (xzCrc32Table[(crc ^ buf[j]) & 0xff] ^ (crc >>> 8)) >>> 0;
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function readXzVarint(buf, pos, limit) {
    var val = 0;
    var mult = 1;
    var count = 0;
    while (pos < limit && count < 9) {
        var b = buf[pos++];
        val += (b & 0x7f) * mult;
        if ((b & 0x80) === 0) {
            return { value: val, nextPos: pos };
        }
        mult *= 128;
        count++;
    }
    return null;
}

function getXzCheckSize(checkType) {
    if (checkType === 0) { return 0; }
    if (checkType <= 3) { return 4; }
    if (checkType <= 6) { return 8; }
    if (checkType <= 9) { return 16; }
    if (checkType <= 12) { return 32; }
    return 64;
}

function createXzLzma2Decoder(dictSize, knownUncompSize, maxOutputBytes) {
    var effectiveMax = Math.max(4096, Number(maxOutputBytes) || (120 * 1024 * 1024));
    var targetCap = Math.min(dictSize, effectiveMax);
    if (knownUncompSize > 0 && knownUncompSize < targetCap) {
        targetCap = Math.max(4096, knownUncompSize);
    }
    var initCap = Math.min(targetCap, knownUncompSize > 0 ? targetCap : (256 * 1024));
    var dict = new Uint8Array(Math.max(4096, initCap));
    var dictCap = dict.length;
    var dictPos = 0;
    var dictFull = 0;
    var totalOut = 0;

    var isMatch = new Uint16Array(192);
    var isRep = new Uint16Array(12);
    var isRepG0 = new Uint16Array(12);
    var isRepG1 = new Uint16Array(12);
    var isRepG2 = new Uint16Array(12);
    var isRep0Long = new Uint16Array(192);
    var posSlot = new Uint16Array(256);
    var posSpecial = new Uint16Array(115);
    var posAlign = new Uint16Array(16);
    var lenChoice = new Uint16Array(2);
    var lenLow = new Uint16Array(128);
    var lenMid = new Uint16Array(128);
    var lenHigh = new Uint16Array(256);
    var repLenChoice = new Uint16Array(2);
    var repLenLow = new Uint16Array(128);
    var repLenMid = new Uint16Array(128);
    var repLenHigh = new Uint16Array(256);
    var litProbs = new Uint16Array(0x300);

    var lc = 3;
    var lp = 0;
    var pb = 2;
    var lpMask = 0;
    var pbMask = 3;
    var state = 0;
    var rep0 = 0;
    var rep1 = 0;
    var rep2 = 0;
    var rep3 = 0;
    var hasProps = false;
    var needStateReset = true;

    function fill1024(arr) {
        for (var i = 0; i < arr.length; i++) {
            arr[i] = 1024;
        }
    }

    function resetStateAndProbs() {
        state = 0;
        rep0 = 0;
        rep1 = 0;
        rep2 = 0;
        rep3 = 0;
        fill1024(isMatch);
        fill1024(isRep);
        fill1024(isRepG0);
        fill1024(isRepG1);
        fill1024(isRepG2);
        fill1024(isRep0Long);
        fill1024(posSlot);
        fill1024(posSpecial);
        fill1024(posAlign);
        fill1024(lenChoice);
        fill1024(lenLow);
        fill1024(lenMid);
        fill1024(lenHigh);
        fill1024(repLenChoice);
        fill1024(repLenLow);
        fill1024(repLenMid);
        fill1024(repLenHigh);
        fill1024(litProbs);
        needStateReset = false;
    }

    function ensureDictCapacity(extraBytes) {
        if (dictCap >= targetCap || (dictFull + extraBytes) <= dictCap) {
            return;
        }
        var nextCap = dictCap;
        while (nextCap < targetCap && nextCap < (dictFull + extraBytes)) {
            nextCap = Math.min(targetCap, nextCap * 2);
        }
        if (nextCap > dictCap) {
            var nextDict = new Uint8Array(nextCap);
            nextDict.set(dict.subarray(0, dictPos), 0);
            dict = nextDict;
            dictCap = nextCap;
        }
    }

    return {
        decodeNextChunk: function(buf, inPos, limit, outEmitFn, deltaState) {
            if (inPos >= limit) {
                return { err: 'Unexpected end of LZMA2 stream' };
            }
            var ctrl = buf[inPos++];
            if (ctrl === 0x00) {
                return { done: true, nextPos: inPos, produced: 0 };
            }
            if (ctrl === 0x01 || ctrl === 0x02) {
                if (inPos + 2 > limit) {
                    return { err: 'Truncated LZMA2 uncompressed chunk header' };
                }
                var uLen = ((buf[inPos] << 8) | buf[inPos + 1]) + 1;
                inPos += 2;
                if (inPos + uLen > limit) {
                    return { err: 'Truncated LZMA2 uncompressed chunk payload' };
                }
                if ((totalOut + uLen) > effectiveMax) {
                    return { err: 'XZ decompressed output exceeds safety limit' };
                }
                if (ctrl === 0x01) {
                    dictPos = 0;
                    dictFull = 0;
                    needStateReset = true;
                }
                ensureDictCapacity(uLen);
                var emitBufU = allocBufferUnsafeSafe(uLen);
                for (var ui = 0; ui < uLen; ui++) {
                    var ub = buf[inPos++];
                    dict[dictPos++] = ub;
                    if (dictPos === dictCap) { dictPos = 0; }
                    if (dictFull < dictCap) { dictFull++; }
                    emitBufU[ui] = ub;
                }
                totalOut += uLen;
                if (deltaState) {
                    for (var dui = 0; dui < uLen; dui++) {
                        var dbU = (emitBufU[dui] + deltaState.hist[(deltaState.pos - deltaState.dist) & 0xff]) & 0xff;
                        deltaState.hist[deltaState.pos & 0xff] = dbU;
                        deltaState.pos = (deltaState.pos + 1) & 0xff;
                        emitBufU[dui] = dbU;
                    }
                }
                outEmitFn(emitBufU);
                return { done: false, nextPos: inPos, produced: uLen };
            }
            if (ctrl < 0x80) {
                return { err: 'Invalid LZMA2 control byte: 0x' + ctrl.toString(16) };
            }
            var resetMode = (ctrl >>> 5) & 3;
            if (inPos + 4 > limit) {
                return { err: 'Truncated LZMA2 compressed chunk header' };
            }
            var uncompChunkSize = (((ctrl & 0x1f) << 16) | (buf[inPos] << 8) | buf[inPos + 1]) + 1;
            var compChunkSize = ((buf[inPos + 2] << 8) | buf[inPos + 3]) + 1;
            inPos += 4;
            if ((totalOut + uncompChunkSize) > effectiveMax) {
                return { err: 'XZ decompressed output exceeds safety limit' };
            }
            if (resetMode >= 2) {
                if (inPos >= limit) {
                    return { err: 'Truncated LZMA2 properties byte' };
                }
                var propByte = buf[inPos++];
                if (propByte >= 225) {
                    return { err: 'Invalid LZMA2 properties byte' };
                }
                lc = propByte % 9;
                var remP = (propByte / 9) | 0;
                lp = remP % 5;
                pb = (remP / 5) | 0;
                lpMask = (1 << lp) - 1;
                pbMask = (1 << pb) - 1;
                var neededLit = 0x300 << (lc + lp);
                if (litProbs.length !== neededLit) {
                    litProbs = new Uint16Array(neededLit);
                }
                hasProps = true;
            } else if (!hasProps) {
                return { err: 'LZMA2 chunk missing initial properties' };
            }
            if (resetMode === 3) {
                dictPos = 0;
                dictFull = 0;
                resetStateAndProbs();
            } else if (resetMode >= 1 || needStateReset) {
                resetStateAndProbs();
            }
            var chunkEndInPos = inPos + compChunkSize;
            if (chunkEndInPos > limit || compChunkSize < 5) {
                return { err: 'Truncated LZMA2 compressed chunk payload' };
            }
            if (buf[inPos++] !== 0x00) {
                return { err: 'Invalid LZMA2 range decoder leading byte' };
            }
            var code = (((buf[inPos] << 24) | (buf[inPos + 1] << 16) | (buf[inPos + 2] << 8) | buf[inPos + 3]) >>> 0);
            inPos += 4;
            var range = 0xffffffff >>> 0;

            ensureDictCapacity(uncompChunkSize);
            var outBuf = allocBufferUnsafeSafe(uncompChunkSize);
            var outIdx = 0;
            var bound = 0;
            var prob = 0;
            var bit = 0;
            var idx = 0;
            var sym = 0;
            var prevByte = dictFull > 0 ? dict[(dictPos === 0 ? dictCap : dictPos) - 1] : 0;

            while (outIdx < uncompChunkSize) {
                var posState = totalOut & pbMask;
                idx = (state << 4) + posState;
                prob = isMatch[idx];
                bound = (range >>> 11) * prob;
                if (code < bound) {
                    range = bound >>> 0;
                    isMatch[idx] = prob + ((2048 - prob) >>> 5);
                    if (range < 0x01000000) {
                        range = (range << 8) >>> 0;
                        code = ((code << 8) | buf[inPos++]) >>> 0;
                    }
                    var litOffset = (((totalOut & lpMask) << lc) + (prevByte >>> (8 - lc))) * 0x300;
                    sym = 1;
                    if (state >= 7) {
                        var matchDistIdx = dictPos - rep0 - 1;
                        if (matchDistIdx < 0) { matchDistIdx += dictCap; }
                        var matchByte = dict[matchDistIdx];
                        while (sym < 0x100) {
                            var matchBit = (matchByte >>> 7) & 1;
                            matchByte = (matchByte << 1) & 0xff;
                            idx = litOffset + ((1 + matchBit) << 8) + sym;
                            prob = litProbs[idx];
                            bound = (range >>> 11) * prob;
                            if (code < bound) {
                                range = bound >>> 0;
                                litProbs[idx] = prob + ((2048 - prob) >>> 5);
                                bit = 0;
                            } else {
                                range = (range - bound) >>> 0;
                                code = (code - bound) >>> 0;
                                litProbs[idx] = prob - (prob >>> 5);
                                bit = 1;
                            }
                            if (range < 0x01000000) {
                                range = (range << 8) >>> 0;
                                code = ((code << 8) | buf[inPos++]) >>> 0;
                            }
                            sym = (sym << 1) | bit;
                            if (bit !== matchBit) {
                                break;
                            }
                        }
                    }
                    while (sym < 0x100) {
                        idx = litOffset + sym;
                        prob = litProbs[idx];
                        bound = (range >>> 11) * prob;
                        if (code < bound) {
                            range = bound >>> 0;
                            litProbs[idx] = prob + ((2048 - prob) >>> 5);
                            sym = sym << 1;
                        } else {
                            range = (range - bound) >>> 0;
                            code = (code - bound) >>> 0;
                            litProbs[idx] = prob - (prob >>> 5);
                            sym = (sym << 1) | 1;
                        }
                        if (range < 0x01000000) {
                            range = (range << 8) >>> 0;
                            code = ((code << 8) | buf[inPos++]) >>> 0;
                        }
                    }
                    prevByte = sym & 0xff;
                    dict[dictPos++] = prevByte;
                    if (dictPos === dictCap) { dictPos = 0; }
                    if (dictFull < dictCap) { dictFull++; }
                    outBuf[outIdx++] = prevByte;
                    totalOut++;
                    state = state < 4 ? 0 : (state < 10 ? state - 3 : state - 6);
                } else {
                    range = (range - bound) >>> 0;
                    code = (code - bound) >>> 0;
                    isMatch[idx] = prob - (prob >>> 5);
                    if (range < 0x01000000) {
                        range = (range << 8) >>> 0;
                        code = ((code << 8) | buf[inPos++]) >>> 0;
                    }
                    var matchLen = 0;
                    var needDistDecode = false;
                    prob = isRep[state];
                    bound = (range >>> 11) * prob;
                    if (code < bound) {
                        range = bound >>> 0;
                        isRep[state] = prob + ((2048 - prob) >>> 5);
                        if (range < 0x01000000) {
                            range = (range << 8) >>> 0;
                            code = ((code << 8) | buf[inPos++]) >>> 0;
                        }
                        rep3 = rep2;
                        rep2 = rep1;
                        rep1 = rep0;
                        state = state < 7 ? 7 : 10;
                        needDistDecode = true;
                        prob = lenChoice[0];
                        bound = (range >>> 11) * prob;
                        if (code < bound) {
                            range = bound >>> 0;
                            lenChoice[0] = prob + ((2048 - prob) >>> 5);
                            if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                            sym = 1;
                            var loOff = posState << 3;
                            for (var bl1 = 0; bl1 < 3; bl1++) {
                                idx = loOff + sym;
                                prob = lenLow[idx];
                                bound = (range >>> 11) * prob;
                                if (code < bound) {
                                    range = bound >>> 0;
                                    lenLow[idx] = prob + ((2048 - prob) >>> 5);
                                    sym = sym << 1;
                                } else {
                                    range = (range - bound) >>> 0;
                                    code = (code - bound) >>> 0;
                                    lenLow[idx] = prob - (prob >>> 5);
                                    sym = (sym << 1) | 1;
                                }
                                if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                            }
                            matchLen = (sym - 8) + 2;
                        } else {
                            range = (range - bound) >>> 0;
                            code = (code - bound) >>> 0;
                            lenChoice[0] = prob - (prob >>> 5);
                            if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                            prob = lenChoice[1];
                            bound = (range >>> 11) * prob;
                            if (code < bound) {
                                range = bound >>> 0;
                                lenChoice[1] = prob + ((2048 - prob) >>> 5);
                                if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                sym = 1;
                                var midOff = posState << 3;
                                for (var bl2 = 0; bl2 < 3; bl2++) {
                                    idx = midOff + sym;
                                    prob = lenMid[idx];
                                    bound = (range >>> 11) * prob;
                                    if (code < bound) {
                                        range = bound >>> 0;
                                        lenMid[idx] = prob + ((2048 - prob) >>> 5);
                                        sym = sym << 1;
                                    } else {
                                        range = (range - bound) >>> 0;
                                        code = (code - bound) >>> 0;
                                        lenMid[idx] = prob - (prob >>> 5);
                                        sym = (sym << 1) | 1;
                                    }
                                    if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                }
                                matchLen = (sym - 8) + 10;
                            } else {
                                range = (range - bound) >>> 0;
                                code = (code - bound) >>> 0;
                                lenChoice[1] = prob - (prob >>> 5);
                                if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                sym = 1;
                                for (var bl3 = 0; bl3 < 8; bl3++) {
                                    prob = lenHigh[sym];
                                    bound = (range >>> 11) * prob;
                                    if (code < bound) {
                                        range = bound >>> 0;
                                        lenHigh[sym] = prob + ((2048 - prob) >>> 5);
                                        sym = sym << 1;
                                    } else {
                                        range = (range - bound) >>> 0;
                                        code = (code - bound) >>> 0;
                                        lenHigh[sym] = prob - (prob >>> 5);
                                        sym = (sym << 1) | 1;
                                    }
                                    if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                }
                                matchLen = (sym - 256) + 18;
                            }
                        }
                    } else {
                        range = (range - bound) >>> 0;
                        code = (code - bound) >>> 0;
                        isRep[state] = prob - (prob >>> 5);
                        if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                        var isShortRep = false;
                        prob = isRepG0[state];
                        bound = (range >>> 11) * prob;
                        if (code < bound) {
                            range = bound >>> 0;
                            isRepG0[state] = prob + ((2048 - prob) >>> 5);
                            if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                            idx = (state << 4) + posState;
                            prob = isRep0Long[idx];
                            bound = (range >>> 11) * prob;
                            if (code < bound) {
                                range = bound >>> 0;
                                isRep0Long[idx] = prob + ((2048 - prob) >>> 5);
                                if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                state = state < 7 ? 9 : 11;
                                matchLen = 1;
                                isShortRep = true;
                            } else {
                                range = (range - bound) >>> 0;
                                code = (code - bound) >>> 0;
                                isRep0Long[idx] = prob - (prob >>> 5);
                                if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                            }
                        } else {
                            range = (range - bound) >>> 0;
                            code = (code - bound) >>> 0;
                            isRepG0[state] = prob - (prob >>> 5);
                            if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                            var tmpDist;
                            prob = isRepG1[state];
                            bound = (range >>> 11) * prob;
                            if (code < bound) {
                                range = bound >>> 0;
                                isRepG1[state] = prob + ((2048 - prob) >>> 5);
                                if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                tmpDist = rep1;
                            } else {
                                range = (range - bound) >>> 0;
                                code = (code - bound) >>> 0;
                                isRepG1[state] = prob - (prob >>> 5);
                                if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                prob = isRepG2[state];
                                bound = (range >>> 11) * prob;
                                if (code < bound) {
                                    range = bound >>> 0;
                                    isRepG2[state] = prob + ((2048 - prob) >>> 5);
                                    if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                    tmpDist = rep2;
                                } else {
                                    range = (range - bound) >>> 0;
                                    code = (code - bound) >>> 0;
                                    isRepG2[state] = prob - (prob >>> 5);
                                    if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                    tmpDist = rep3;
                                    rep3 = rep2;
                                }
                                rep2 = rep1;
                            }
                            rep1 = rep0;
                            rep0 = tmpDist;
                        }
                        if (!isShortRep) {
                            state = state < 7 ? 8 : 11;
                            prob = repLenChoice[0];
                            bound = (range >>> 11) * prob;
                            if (code < bound) {
                                range = bound >>> 0;
                                repLenChoice[0] = prob + ((2048 - prob) >>> 5);
                                if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                sym = 1;
                                var rLoOff = posState << 3;
                                for (var rbl1 = 0; rbl1 < 3; rbl1++) {
                                    idx = rLoOff + sym;
                                    prob = repLenLow[idx];
                                    bound = (range >>> 11) * prob;
                                    if (code < bound) {
                                        range = bound >>> 0;
                                        repLenLow[idx] = prob + ((2048 - prob) >>> 5);
                                        sym = sym << 1;
                                    } else {
                                        range = (range - bound) >>> 0;
                                        code = (code - bound) >>> 0;
                                        repLenLow[idx] = prob - (prob >>> 5);
                                        sym = (sym << 1) | 1;
                                    }
                                    if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                }
                                matchLen = (sym - 8) + 2;
                            } else {
                                range = (range - bound) >>> 0;
                                code = (code - bound) >>> 0;
                                repLenChoice[0] = prob - (prob >>> 5);
                                if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                prob = repLenChoice[1];
                                bound = (range >>> 11) * prob;
                                if (code < bound) {
                                    range = bound >>> 0;
                                    repLenChoice[1] = prob + ((2048 - prob) >>> 5);
                                    if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                    sym = 1;
                                    var rMidOff = posState << 3;
                                    for (var rbl2 = 0; rbl2 < 3; rbl2++) {
                                        idx = rMidOff + sym;
                                        prob = repLenMid[idx];
                                        bound = (range >>> 11) * prob;
                                        if (code < bound) {
                                            range = bound >>> 0;
                                            repLenMid[idx] = prob + ((2048 - prob) >>> 5);
                                            sym = sym << 1;
                                        } else {
                                            range = (range - bound) >>> 0;
                                            code = (code - bound) >>> 0;
                                            repLenMid[idx] = prob - (prob >>> 5);
                                            sym = (sym << 1) | 1;
                                        }
                                        if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                    }
                                    matchLen = (sym - 8) + 10;
                                } else {
                                    range = (range - bound) >>> 0;
                                    code = (code - bound) >>> 0;
                                    repLenChoice[1] = prob - (prob >>> 5);
                                    if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                    sym = 1;
                                    for (var rbl3 = 0; rbl3 < 8; rbl3++) {
                                        prob = repLenHigh[sym];
                                        bound = (range >>> 11) * prob;
                                        if (code < bound) {
                                            range = bound >>> 0;
                                            repLenHigh[sym] = prob + ((2048 - prob) >>> 5);
                                            sym = sym << 1;
                                        } else {
                                            range = (range - bound) >>> 0;
                                            code = (code - bound) >>> 0;
                                            repLenHigh[sym] = prob - (prob >>> 5);
                                            sym = (sym << 1) | 1;
                                        }
                                        if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                    }
                                    matchLen = (sym - 256) + 18;
                                }
                            }
                        }
                    }

                    if (needDistDecode) {
                        var lenToPos = (matchLen - 2) < 4 ? (matchLen - 2) : 3;
                        var psOff = lenToPos << 6;
                        sym = 1;
                        for (var bp = 0; bp < 6; bp++) {
                            idx = psOff + sym;
                            prob = posSlot[idx];
                            bound = (range >>> 11) * prob;
                            if (code < bound) {
                                range = bound >>> 0;
                                posSlot[idx] = prob + ((2048 - prob) >>> 5);
                                sym = sym << 1;
                            } else {
                                range = (range - bound) >>> 0;
                                code = (code - bound) >>> 0;
                                posSlot[idx] = prob - (prob >>> 5);
                                sym = (sym << 1) | 1;
                            }
                            if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                        }
                        var slot = sym - 64;
                        if (slot < 4) {
                            rep0 = slot;
                        } else {
                            var numDirect = (slot >>> 1) - 1;
                            var distBase = (2 | (slot & 1)) << numDirect;
                            if (slot < 14) {
                                var specOff = distBase - slot;
                                var mRev = 1;
                                var addSpec = 0;
                                for (var bs = 0; bs < numDirect; bs++) {
                                    idx = specOff + mRev;
                                    prob = posSpecial[idx];
                                    bound = (range >>> 11) * prob;
                                    if (code < bound) {
                                        range = bound >>> 0;
                                        posSpecial[idx] = prob + ((2048 - prob) >>> 5);
                                        mRev = mRev << 1;
                                    } else {
                                        range = (range - bound) >>> 0;
                                        code = (code - bound) >>> 0;
                                        posSpecial[idx] = prob - (prob >>> 5);
                                        mRev = (mRev << 1) | 1;
                                        addSpec |= (1 << bs);
                                    }
                                    if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                }
                                rep0 = distBase + addSpec;
                            } else {
                                var directVal = 0;
                                var directCnt = numDirect - 4;
                                for (var bd = 0; bd < directCnt; bd++) {
                                    range = range >>> 1;
                                    directVal = directVal << 1;
                                    if (code >= range) {
                                        code = (code - range) >>> 0;
                                        directVal |= 1;
                                    }
                                    if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                }
                                var mAlign = 1;
                                var alignVal = 0;
                                for (var ba = 0; ba < 4; ba++) {
                                    prob = posAlign[mAlign];
                                    bound = (range >>> 11) * prob;
                                    if (code < bound) {
                                        range = bound >>> 0;
                                        posAlign[mAlign] = prob + ((2048 - prob) >>> 5);
                                        mAlign = mAlign << 1;
                                    } else {
                                        range = (range - bound) >>> 0;
                                        code = (code - bound) >>> 0;
                                        posAlign[mAlign] = prob - (prob >>> 5);
                                        mAlign = (mAlign << 1) | 1;
                                        alignVal |= (1 << ba);
                                    }
                                    if (range < 0x01000000) { range = (range << 8) >>> 0; code = ((code << 8) | buf[inPos++]) >>> 0; }
                                }
                                rep0 = ((distBase >>> 0) + ((directVal << 4) >>> 0) + alignVal) >>> 0;
                            }
                        }
                    }

                    if (rep0 >= dictFull || (outIdx + matchLen) > uncompChunkSize) {
                        return { err: 'Corrupt LZMA2 match distance or length' };
                    }
                    var copySrc = dictPos - rep0 - 1;
                    if (copySrc < 0) { copySrc += dictCap; }
                    for (var ci = 0; ci < matchLen; ci++) {
                        prevByte = dict[copySrc++];
                        if (copySrc === dictCap) { copySrc = 0; }
                        dict[dictPos++] = prevByte;
                        if (dictPos === dictCap) { dictPos = 0; }
                        if (dictFull < dictCap) { dictFull++; }
                        outBuf[outIdx++] = prevByte;
                        totalOut++;
                    }
                }
            }

            if (deltaState) {
                for (var dci = 0; dci < uncompChunkSize; dci++) {
                    var dbC = (outBuf[dci] + deltaState.hist[(deltaState.pos - deltaState.dist) & 0xff]) & 0xff;
                    deltaState.hist[deltaState.pos & 0xff] = dbC;
                    deltaState.pos = (deltaState.pos + 1) & 0xff;
                    outBuf[dci] = dbC;
                }
            }
            outEmitFn(outBuf);
            return { done: false, nextPos: chunkEndInPos, produced: uncompChunkSize };
        }
    };
}

function decompressXzToChunks(rawBuf, opts, onChunk, onDone) {
    var options = (typeof opts === 'number') ? { maxOutputBytes: opts } : (opts || {});
    var maxOutputBytes = Math.max(64, Number(options.maxOutputBytes) || (120 * 1024 * 1024));
    var yieldEveryBytes = Math.max(32768, Number(options.yieldEveryBytes) || (256 * 1024));
    var syncMode = Boolean(options.sync);
    var isAbortedFn = typeof options.isAborted === 'function' ? options.isAborted : null;
    if (!isXzMagicBuffer(rawBuf) || rawBuf.length < 24) {
        onDone(new Error('Invalid XZ stream header'));
        return;
    }
    var bufLen = rawBuf.length;
    var pos = 0;
    var totalEmitted = 0;
    var checkSize = 0;
    var activeBlock = null;
    var streamState = 'header';
    var finished = false;

    function finishErr(msg) {
        if (finished) { return; }
        finished = true;
        onDone(new Error(msg || 'XZ decompression failed'));
    }

    function finishOk() {
        if (finished) { return; }
        finished = true;
        onDone(null, totalEmitted);
    }

    function parseStreamHeader() {
        while (pos + 4 <= bufLen && rawBuf[pos] === 0 && rawBuf[pos + 1] === 0 && rawBuf[pos + 2] === 0 && rawBuf[pos + 3] === 0) {
            pos += 4;
        }
        if (pos >= bufLen) {
            finishOk();
            return false;
        }
        if (pos + 12 > bufLen ||
            rawBuf[pos] !== 0xfd || rawBuf[pos + 1] !== 0x37 || rawBuf[pos + 2] !== 0x7a ||
            rawBuf[pos + 3] !== 0x58 || rawBuf[pos + 4] !== 0x5a || rawBuf[pos + 5] !== 0x00) {
            finishErr('Invalid XZ stream magic');
            return false;
        }
        if (rawBuf[pos + 6] !== 0x00 || (rawBuf[pos + 7] & 0xf0) !== 0x00) {
            finishErr('Unsupported XZ stream flags');
            return false;
        }
        var hdrCrc = rawBuf.readUInt32LE(pos + 8);
        if (computeXzCrc32(rawBuf, pos + 6, 2) !== hdrCrc) {
            finishErr('XZ stream header CRC32 mismatch');
            return false;
        }
        checkSize = getXzCheckSize(rawBuf[pos + 7] & 0x0f);
        pos += 12;
        streamState = 'blockHeader';
        return true;
    }

    function parseBlockHeader() {
        if (pos >= bufLen) {
            finishErr('Unexpected EOF before XZ block');
            return false;
        }
        var encSize = rawBuf[pos];
        if (encSize === 0x00) {
            streamState = 'index';
            return true;
        }
        var blockHdrSize = (encSize + 1) * 4;
        if (pos + blockHdrSize > bufLen) {
            finishErr('Truncated XZ block header');
            return false;
        }
        var bCrc = rawBuf.readUInt32LE(pos + blockHdrSize - 4);
        if (computeXzCrc32(rawBuf, pos, blockHdrSize - 4) !== bCrc) {
            finishErr('XZ block header CRC32 mismatch');
            return false;
        }
        var flags = rawBuf[pos + 1];
        if ((flags & 0x3c) !== 0) {
            finishErr('Unsupported XZ block header flags');
            return false;
        }
        var numFilters = (flags & 0x03) + 1;
        var hasCompSize = (flags & 0x40) !== 0;
        var hasUncompSize = (flags & 0x80) !== 0;
        var p = pos + 2;
        var hdrEnd = pos + blockHdrSize - 4;
        var expectedUncompSize = 0;
        if (hasCompSize) {
            var csV = readXzVarint(rawBuf, p, hdrEnd);
            if (!csV) { finishErr('Invalid XZ block compressed size'); return false; }
            p = csV.nextPos;
        }
        if (hasUncompSize) {
            var usV = readXzVarint(rawBuf, p, hdrEnd);
            if (!usV) { finishErr('Invalid XZ block uncompressed size'); return false; }
            expectedUncompSize = usV.value;
            p = usV.nextPos;
            if ((totalEmitted + expectedUncompSize) > maxOutputBytes) {
                finishErr('XZ decompressed size exceeds safety limit');
                return false;
            }
        }
        var lzma2DictSize = 0;
        var deltaState = null;
        for (var fi = 0; fi < numFilters; fi++) {
            var fidV = readXzVarint(rawBuf, p, hdrEnd);
            if (!fidV) { finishErr('Invalid XZ filter ID'); return false; }
            p = fidV.nextPos;
            var fPropLenV = readXzVarint(rawBuf, p, hdrEnd);
            if (!fPropLenV || (p + fPropLenV.value) > hdrEnd) {
                finishErr('Invalid XZ filter properties');
                return false;
            }
            p = fPropLenV.nextPos;
            if (fidV.value === 0x21) {
                if (fPropLenV.value !== 1) { finishErr('Invalid LZMA2 filter properties length'); return false; }
                var dBits = rawBuf[p] & 0x3f;
                if (dBits > 40) { finishErr('Invalid LZMA2 dictionary size'); return false; }
                lzma2DictSize = (dBits === 40) ? 0xffffffff : ((2 | (dBits & 1)) * Math.pow(2, (dBits >>> 1) + 11));
            } else if (fidV.value === 0x03) {
                if (fPropLenV.value !== 1) { finishErr('Invalid Delta filter properties length'); return false; }
                deltaState = { dist: (rawBuf[p] & 0xff) + 1, hist: new Uint8Array(256), pos: 0 };
            } else {
                finishErr('Unsupported XZ filter ID: 0x' + fidV.value.toString(16));
                return false;
            }
            p += fPropLenV.value;
        }
        if (!lzma2DictSize) {
            finishErr('XZ block missing LZMA2 filter');
            return false;
        }
        pos += blockHdrSize;
        activeBlock = {
            dataStart: pos,
            decoder: createXzLzma2Decoder(lzma2DictSize, expectedUncompSize, maxOutputBytes - totalEmitted),
            deltaState: deltaState
        };
        streamState = 'blockData';
        return true;
    }

    function parseIndexAndFooter() {
        if (pos >= bufLen || rawBuf[pos] !== 0x00) {
            finishErr('Invalid XZ index indicator');
            return false;
        }
        var idxStart = pos;
        pos++;
        var numRecV = readXzVarint(rawBuf, pos, bufLen);
        if (!numRecV) { finishErr('Invalid XZ index record count'); return false; }
        pos = numRecV.nextPos;
        for (var r = 0; r < numRecV.value; r++) {
            var uPadV = readXzVarint(rawBuf, pos, bufLen);
            if (!uPadV) { finishErr('Invalid XZ index record'); return false; }
            pos = uPadV.nextPos;
            var uSzV = readXzVarint(rawBuf, pos, bufLen);
            if (!uSzV) { finishErr('Invalid XZ index record'); return false; }
            pos = uSzV.nextPos;
        }
        while (((pos - idxStart) & 3) !== 0 && pos < bufLen) {
            pos++;
        }
        if (pos + 4 + 12 > bufLen) {
            finishErr('Truncated XZ index or footer');
            return false;
        }
        pos += 4;
        if (rawBuf[pos + 10] !== 0x59 || rawBuf[pos + 11] !== 0x5a) {
            finishErr('Invalid XZ stream footer magic');
            return false;
        }
        pos += 12;
        streamState = 'header';
        return true;
    }

    function runSlice() {
        var sliceBytes = 0;
        while (!finished) {
            if (isAbortedFn && isAbortedFn()) {
                finishErr('XZ decompression aborted');
                return;
            }
            if (streamState === 'header') {
                if (!parseStreamHeader()) { return; }
            } else if (streamState === 'blockHeader') {
                if (!parseBlockHeader()) { return; }
            } else if (streamState === 'blockData') {
                var step = activeBlock.decoder.decodeNextChunk(rawBuf, pos, bufLen, function(chunkBuf) {
                    if (finished) { return; }
                    totalEmitted += chunkBuf.length;
                    if (totalEmitted > maxOutputBytes) {
                        finishErr('XZ decompressed output exceeds limit (' + maxOutputBytes + ' bytes)');
                        return;
                    }
                    sliceBytes += chunkBuf.length;
                    if (onChunk(chunkBuf) === false) {
                        finishErr('XZ decompression stopped by consumer');
                        return;
                    }
                }, activeBlock.deltaState);
                if (finished) { return; }
                if (step.err) {
                    finishErr(step.err);
                    return;
                }
                pos = step.nextPos;
                if (step.done) {
                    var compBytes = pos - activeBlock.dataStart;
                    var padLen = (4 - (compBytes & 3)) & 3;
                    pos += padLen + checkSize;
                    if (pos > bufLen) {
                        finishErr('Truncated XZ block check');
                        return;
                    }
                    activeBlock = null;
                    streamState = 'blockHeader';
                } else if (!syncMode && sliceBytes >= yieldEveryBytes) {
                    setImmediate(runSlice);
                    return;
                }
            } else if (streamState === 'index') {
                if (!parseIndexAndFooter()) { return; }
            }
        }
    }

    runSlice();
}

function decompressXzBuffer(rawBuf, opts, callback) {
    if (typeof opts === 'function') {
        callback = opts;
        opts = {};
    }
    var chunks = [];
    decompressXzToChunks(rawBuf, opts, function(chunkBuf) {
        chunks.push(chunkBuf);
    }, function(err) {
        if (err) {
            callback(err, null);
            return;
        }
        callback(null, chunks.length === 1 ? chunks[0] : Buffer.concat(chunks));
    });
}

function extractFirstTextEntryFromZipBuffer(zipBuf, callback) {
    try {
        var entries = [];
        var eocdPos = -1;
        var minEocd = Math.max(0, zipBuf.length - 65557);
        for (var pos = zipBuf.length - 22; pos >= minEocd; pos--) {
            if (zipBuf.readUInt32LE(pos) === 0x06054b50) {
                eocdPos = pos;
                break;
            }
        }
        if (eocdPos !== -1) {
            var cdSize = zipBuf.readUInt32LE(eocdPos + 12);
            var cdOffset = zipBuf.readUInt32LE(eocdPos + 16);
            var cdEnd = Math.min(zipBuf.length, cdOffset + cdSize);
            var ptr = cdOffset;
            while (ptr + 46 <= cdEnd) {
                if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) {
                    break;
                }
                var method = zipBuf.readUInt16LE(ptr + 10);
                var compSize = zipBuf.readUInt32LE(ptr + 20);
                var nameLen = zipBuf.readUInt16LE(ptr + 28);
                var extraLen = zipBuf.readUInt16LE(ptr + 30);
                var commentLen = zipBuf.readUInt16LE(ptr + 32);
                var localOff = zipBuf.readUInt32LE(ptr + 42);
                var entryName = zipBuf.toString('utf8', ptr + 46, Math.min(zipBuf.length, ptr + 46 + nameLen));
                entries.push({
                    name: entryName,
                    method: method,
                    compSize: compSize,
                    localOff: localOff
                });
                ptr += 46 + nameLen + extraLen + commentLen;
            }
        } else {
            var lMethod = zipBuf.readUInt16LE(8);
            var lCompSize = zipBuf.readUInt32LE(18);
            var lNameLen = zipBuf.readUInt16LE(26);
            var lName = zipBuf.toString('utf8', 30, Math.min(zipBuf.length, 30 + lNameLen));
            entries.push({
                name: lName,
                method: lMethod,
                compSize: lCompSize,
                localOff: 0
            });
        }
        var chosen = null;
        var preferredRe = /\.(xml|xmltv|m3u8?|txt|gz|xz)$/i;
        for (var i = 0; i < entries.length; i++) {
            var ent = entries[i];
            var nm = String(ent.name || '');
            if (!nm || nm.slice(-1) === '/' || nm.indexOf('__MACOSX/') === 0) {
                continue;
            }
            if (preferredRe.test(nm)) {
                chosen = ent;
                break;
            }
            if (!chosen) {
                chosen = ent;
            }
        }
        if (!chosen || chosen.localOff + 30 > zipBuf.length || zipBuf.readUInt32LE(chosen.localOff) !== 0x04034b50) {
            callback(zipBuf);
            return;
        }
        var locNameLen = zipBuf.readUInt16LE(chosen.localOff + 26);
        var locExtraLen = zipBuf.readUInt16LE(chosen.localOff + 28);
        var dataStart = chosen.localOff + 30 + locNameLen + locExtraLen;
        var dataEnd = chosen.compSize > 0 ? Math.min(zipBuf.length, dataStart + chosen.compSize) : zipBuf.length;
        if (dataStart >= dataEnd) {
            callback(zipBuf);
            return;
        }
        var payloadSlice = zipBuf.slice(dataStart, dataEnd);
        if (chosen.method === 0) {
            callback(payloadSlice);
        } else if (chosen.method === 8) {
            zlib.inflateRaw(payloadSlice, function(errInf, outBuf) {
                callback(errInf || !outBuf ? zipBuf : outBuf);
            });
        } else {
            callback(zipBuf);
        }
    } catch (eZip) {
        callback(zipBuf);
    }
}

function decompressArchiveOrEncodingBuffer(rawBuf, encoding, callback) {
    if (!rawBuf || !rawBuf.length) {
        callback(rawBuf || allocBufferUtf8(''));
        return;
    }
    decodeBufferByEncoding(rawBuf, encoding, function(step1Buf) {
        var curBuf = step1Buf || rawBuf;
        var passesLeft = 2;
        function unwrapMagic(buf) {
            if (!buf || !buf.length || passesLeft <= 0) {
                callback(buf);
                return;
            }
            if (isGzipMagicBuffer(buf)) {
                passesLeft--;
                zlib.gunzip(buf, function(errGz, decGz) {
                    if (errGz || !decGz) {
                        callback(buf);
                        return;
                    }
                    unwrapMagic(decGz);
                });
                return;
            }
            if (isXzMagicBuffer(buf)) {
                passesLeft--;
                decompressXzBuffer(buf, { maxOutputBytes: 120 * 1024 * 1024 }, function(errXz, decXz) {
                    if (errXz || !decXz) {
                        callback(buf);
                        return;
                    }
                    unwrapMagic(decXz);
                });
                return;
            }
            if (isZipMagicBuffer(buf)) {
                passesLeft--;
                extractFirstTextEntryFromZipBuffer(buf, function(decZip) {
                    if (!decZip || decZip === buf) {
                        callback(buf);
                        return;
                    }
                    unwrapMagic(decZip);
                });
                return;
            }
            callback(buf);
        }
        unwrapMagic(curBuf);
    });
}

function decodeXmlEntitiesProxy(str) {
    var s = String(str || '');
    if (s.indexOf('&') === -1) {
        return s;
    }
    return s
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, function(_, dec) {
            return String.fromCharCode(parseInt(dec, 10));
        })
        .replace(/&#x([0-9a-fA-F]+);/g, function(_, hex) {
            return String.fromCharCode(parseInt(hex, 16));
        });
}

function extractXmlElementTextProxy(rawInner) {
    var s = String(rawInner || '');
    if (!s) {
        return '';
    }
    if (s.indexOf('<![CDATA[') !== -1) {
        s = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    }
    if (s.indexOf('<') !== -1) {
        s = s.replace(/<[^>]+>/g, '');
    }
    return decodeXmlEntitiesProxy(s).trim();
}

function normalizeXmltvKeyProxy(val) {
    return String(val || '')
        .toLowerCase()
        .replace(/[\s\u00A0\-_.:\/\\|()[\]{}'",+!?@#%^&*=~\x60<>]+/g, '');
}

function stripChannelNameForEpgProxy(rawName) {
    return String(rawName || '')
        .replace(/^\s*(?:\[[A-Z0-9]{2,6}\]|\([A-Z0-9]{2,6}\)|\|[A-Z0-9]{2,6}\||[A-Z]{2,3}\s*[:|\-])\s*/i, '')
        .replace(/[\[\(]\s*(?:FHD|UHD|4K|HD|SD|1080p|720p|480p|HEVC|H\.?265|H\.?264|RAW|VIP|DRM|BACKUP|MULTI|AUTO|LQ|HQ|50FPS|60FPS|LIVE)\s*[\]\)]/gi, ' ')
        .replace(/\b(?:FHD|UHD|4K|HD|SD|1080p|720p|480p|HEVC|H265|H264|RAW|VIP|DRM|BACKUP|MULTI|AUTO|LQ|HQ|50FPS|60FPS)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function buildXmltvLookupTokensProxy(rawStr, isChannelId) {
    var s = String(rawStr || '').trim();
    if (!s) {
        return [];
    }
    var out = [];
    var seen = {};
    function add(val) {
        var norm = normalizeXmltvKeyProxy(val);
        if (norm && !seen[norm]) {
            seen[norm] = true;
            out.push(norm);
        }
    }
    add(s);
    if (isChannelId) {
        var dotIdx = s.indexOf('.');
        if (dotIdx > 0) {
            add(s.slice(0, dotIdx));
            var noTld = s.replace(/\.[a-z0-9]{2,12}$/i, '').trim();
            if (noTld && noTld !== s) {
                add(noTld);
            }
        }
        var atIdx = s.indexOf('@');
        if (atIdx > 0) {
            add(s.slice(0, atIdx));
        }
        var prefixNum = s.match(/^(?:ts|ch|jio|tp|sl|tv|id|epg)[_-]?(\d{1,6})(?:\.[a-z0-9_-]+)?$/i);
        if (prefixNum && prefixNum[1]) {
            add(prefixNum[1]);
        }
    }
    var stripped = stripChannelNameForEpgProxy(s);
    if (stripped && stripped !== s) {
        add(stripped);
    }
    return out;
}

var XMLTV_DATE_COMPACT_RE_PROXY = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s*(?:(?:UTC|GMT)\s*([+-]\d{2}:?\d{2}|[+-]\d{2})|(Z|UTC|GMT|[+-]\d{2}:?\d{2}|[+-]\d{2})))?/i;
var XMLTV_DATE_ISO_RE_PROXY = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:\s*(?:(?:UTC|GMT)\s*([+-]\d{2}:?\d{2}|[+-]\d{2})|(Z|UTC|GMT|[+-]\d{2}:?\d{2}|[+-]\d{2})))?/i;
var XML_ATTR_RE_CACHE_PROXY = {
    id: /\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/i,
    channel: /\bchannel\s*=\s*(?:"([^"]*)"|'([^']*)')/i,
    start: /\bstart\s*=\s*(?:"([^"]*)"|'([^']*)')/i,
    stop: /\bstop\s*=\s*(?:"([^"]*)"|'([^']*)')/i
};

function isAsciiDigitsRangeProxy(str, start, end) {
    for (var i = start; i < end; i++) {
        var code = str.charCodeAt(i);
        if (code < 48 || code > 57) {
            return false;
        }
    }
    return true;
}

function parseXmltvDateSecProxy(raw) {
    var s = String(raw || '').trim();
    if (!s) {
        return 0;
    }
    var len = s.length;
    if ((len === 14 || (len === 20 && s.charCodeAt(14) === 32 && (s.charCodeAt(15) === 43 || s.charCodeAt(15) === 45))) && isAsciiDigitsRangeProxy(s, 0, 14)) {
        if (len === 14 || isAsciiDigitsRangeProxy(s, 16, 20)) {
            var fastUtcMs = Date.UTC(
                parseInt(s.slice(0, 4), 10),
                parseInt(s.slice(4, 6), 10) - 1,
                parseInt(s.slice(6, 8), 10),
                parseInt(s.slice(8, 10), 10),
                parseInt(s.slice(10, 12), 10),
                parseInt(s.slice(12, 14), 10)
            );
            if (len === 20) {
                var fastSign = s.charCodeAt(15) === 45 ? -1 : 1;
                var fastTzH = parseInt(s.slice(16, 18), 10);
                var fastTzM = parseInt(s.slice(18, 20), 10);
                fastUtcMs -= fastSign * ((fastTzH * 60) + fastTzM) * 60000;
            }
            return Math.floor(fastUtcMs / 1000);
        }
    }
    var m = s.match(XMLTV_DATE_COMPACT_RE_PROXY);
    if (!m) {
        var iso = s.match(XMLTV_DATE_ISO_RE_PROXY);
        if (!iso) {
            return 0;
        }
        m = iso;
    }
    var year = parseInt(m[1], 10);
    var month = parseInt(m[2], 10) - 1;
    var day = parseInt(m[3], 10);
    var hour = parseInt(m[4], 10);
    var min = parseInt(m[5], 10);
    var sec = m[6] ? parseInt(m[6], 10) : 0;
    var utcMs = Date.UTC(year, month, day, hour, min, sec);
    var tz = String(m[7] || m[8] || '').toUpperCase();
    if (tz && tz !== 'Z' && tz !== 'UTC' && tz !== 'GMT') {
        var sign = tz.charAt(0) === '-' ? -1 : 1;
        var digits = tz.slice(1).replace(':', '');
        var tzH = parseInt(digits.slice(0, 2), 10) || 0;
        var tzM = digits.length >= 4 ? (parseInt(digits.slice(2, 4), 10) || 0) : 0;
        utcMs -= sign * ((tzH * 60) + tzM) * 60000;
    }
    return Math.floor(utcMs / 1000);
}

function extractXmlAttrProxy(attrStr, attrName) {
    var eqKey = attrName + '="';
    var idx = attrStr.indexOf(eqKey);
    if (idx !== -1 && (idx === 0 || attrStr.charCodeAt(idx - 1) <= 32)) {
        var valStart = idx + eqKey.length;
        var valEnd = attrStr.indexOf('"', valStart);
        if (valEnd !== -1) {
            var rawVal = attrStr.slice(valStart, valEnd);
            return rawVal.indexOf('&') !== -1 ? decodeXmlEntitiesProxy(rawVal).trim() : rawVal.trim();
        }
    }
    var re = XML_ATTR_RE_CACHE_PROXY[attrName];
    if (!re) {
        re = new RegExp('\\b' + attrName + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i');
        XML_ATTR_RE_CACHE_PROXY[attrName] = re;
    }
    var m = attrStr.match(re);
    return m ? decodeXmlEntitiesProxy(m[1] !== undefined ? m[1] : (m[2] || '')).trim() : '';
}

function compareXmltvProgByStartProxy(a, b) {
    return a.start_timestamp - b.start_timestamp;
}

var xmltvCompactCache = {};
var xmltvCompactCacheKeys = [];
var xmltvCompactCacheBytes = 0;
var MAX_XMLTV_COMPACT_ENTRIES = 4;
var MAX_XMLTV_COMPACT_TOTAL_BYTES = 12 * 1024 * 1024;
var MAX_XMLTV_COMPACT_SINGLE_BYTES = 8 * 1024 * 1024;
var XMLTV_COMPACT_CACHE_TTL_MS = 900000;

function evictXmltvCompactCacheKey(key) {
    if (!key || !xmltvCompactCache[key]) {
        return;
    }
    var entry = xmltvCompactCache[key];
    var sz = Number(entry.bytes) || (entry.jsonStr ? Buffer.byteLength(entry.jsonStr, 'utf8') : 0);
    xmltvCompactCacheBytes = Math.max(0, xmltvCompactCacheBytes - sz);
    delete xmltvCompactCache[key];
    var pos = xmltvCompactCacheKeys.indexOf(key);
    if (pos !== -1) {
        xmltvCompactCacheKeys.splice(pos, 1);
    }
}

function pruneXmltvCompactCache(nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var snapshot = xmltvCompactCacheKeys.slice();
    for (var i = 0; i < snapshot.length; i++) {
        var k = snapshot[i];
        var entry = xmltvCompactCache[k];
        if (!entry || (now - (entry.ts || 0)) > XMLTV_COMPACT_CACHE_TTL_MS) {
            evictXmltvCompactCacheKey(k);
        }
    }
    while (xmltvCompactCacheKeys.length > MAX_XMLTV_COMPACT_ENTRIES || xmltvCompactCacheBytes > MAX_XMLTV_COMPACT_TOTAL_BYTES) {
        if (xmltvCompactCacheKeys.length === 0) {
            xmltvCompactCacheBytes = 0;
            break;
        }
        evictXmltvCompactCacheKey(xmltvCompactCacheKeys[0]);
    }
}

var LIVE_STREAM_XMLTV_EVICT_RSS_BYTES = 90 * 1024 * 1024;
function shouldEvictXmltvCacheForLiveStream(rssBytes) {
    return typeof rssBytes === 'number' && isFinite(rssBytes) && rssBytes >= LIVE_STREAM_XMLTV_EVICT_RSS_BYTES;
}

function clearXmltvCompactCache() {
    var snapshot = xmltvCompactCacheKeys.slice();
    for (var i = 0; i < snapshot.length; i++) {
        evictXmltvCompactCacheKey(snapshot[i]);
    }
    xmltvCompactCacheKeys.length = 0;
    xmltvCompactCacheBytes = 0;
    return snapshot.length;
}

function getXmltvCompactCacheEntry(key, maxAgeMs) {
    var entry = xmltvCompactCache[key];
    if (!entry) {
        return null;
    }
    var limit = typeof maxAgeMs === 'number' ? maxAgeMs : 600000;
    if ((Date.now() - (entry.ts || 0)) >= limit) {
        return null;
    }
    var pos = xmltvCompactCacheKeys.indexOf(key);
    if (pos !== -1 && pos !== xmltvCompactCacheKeys.length - 1) {
        xmltvCompactCacheKeys.splice(pos, 1);
        xmltvCompactCacheKeys.push(key);
    }
    return entry;
}

function storeXmltvCompactCacheEntry(key, jsonStr) {
    if (!key || typeof jsonStr !== 'string' || !jsonStr) {
        return false;
    }
    var byteLen = Buffer.byteLength(jsonStr, 'utf8');
    if (byteLen > MAX_XMLTV_COMPACT_SINGLE_BYTES) {
        return false;
    }
    if (xmltvCompactCache[key]) {
        evictXmltvCompactCacheKey(key);
    }
    while (xmltvCompactCacheKeys.length > 0 &&
           (xmltvCompactCacheKeys.length >= MAX_XMLTV_COMPACT_ENTRIES ||
            (xmltvCompactCacheBytes + byteLen) > MAX_XMLTV_COMPACT_TOTAL_BYTES)) {
        evictXmltvCompactCacheKey(xmltvCompactCacheKeys[0]);
    }
    xmltvCompactCache[key] = { ts: Date.now(), jsonStr: jsonStr, bytes: byteLen };
    xmltvCompactCacheKeys.push(key);
    xmltvCompactCacheBytes += byteLen;
    return true;
}

function createStreamingXmltvParser(nowSecOverride, filterTokenList) {
    var channelsById = {};
    var programsByChannel = {};
    var fallbackByChannel = {};
    var nowSec = typeof nowSecOverride === 'number' && nowSecOverride > 0 ? nowSecOverride : Math.floor(Date.now() / 1000);
    var minStopSec = nowSec - 21600;
    var maxStartSec = nowSec + 108000;
    var descWindowMinSec = nowSec - 7200;
    var descWindowMaxSec = nowSec + 43200;
    var filterSet = null;
    if (Array.isArray(filterTokenList) && filterTokenList.length > 0) {
        filterSet = {};
        for (var ft = 0; ft < filterTokenList.length; ft++) {
            var tok = normalizeXmltvKeyProxy(filterTokenList[ft]);
            if (tok) {
                filterSet[tok] = true;
            }
        }
        if (Object.keys(filterSet).length === 0) {
            filterSet = null;
        }
    }
    var allowedChannelIds = filterSet ? {} : null;
    var rejectedChannelIds = filterSet ? {} : null;
    var dnRe = /<display-name\b[^>]*>([\s\S]*?)<\/display-name>/gi;
    var titleRe = /<title\b[^>]*>([\s\S]*?)<\/title>/i;
    var descRe = /<desc\b[^>]*>([\s\S]*?)<\/desc>/i;
    var progIdx = 0;
    var maxProgsPerChannel = filterSet ? 48 : 36;
    var maxFallbackPerChannel = 16;
    var leftover = '';

    function matchesFilterTokens(rawStr, isChannelId) {
        if (!filterSet) {
            return true;
        }
        var toks = buildXmltvLookupTokensProxy(rawStr, isChannelId);
        for (var i = 0; i < toks.length; i++) {
            if (filterSet[toks[i]]) {
                return true;
            }
        }
        return false;
    }

    function isChannelAllowedForProg(chId) {
        if (!filterSet) {
            return true;
        }
        if (allowedChannelIds[chId]) {
            return true;
        }
        if (rejectedChannelIds[chId]) {
            return false;
        }
        if (matchesFilterTokens(chId, true)) {
            allowedChannelIds[chId] = true;
            return true;
        }
        rejectedChannelIds[chId] = true;
        return false;
    }

    function handleChannelBlock(attrsPart, chBody) {
        var rawId = extractXmlAttrProxy(attrsPart, 'id');
        if (!rawId) {
            return;
        }
        var names = [];
        if (chBody) {
            dnRe.lastIndex = 0;
            var dnMatch;
            while ((dnMatch = dnRe.exec(chBody)) !== null) {
                var dn = extractXmlElementTextProxy(dnMatch[1]);
                if (dn) {
                    names.push(dn);
                }
            }
        }
        if (filterSet) {
            var matched = matchesFilterTokens(rawId, true);
            for (var n = 0; !matched && n < names.length; n++) {
                if (matchesFilterTokens(names[n], false)) {
                    matched = true;
                }
            }
            if (!matched) {
                rejectedChannelIds[rawId] = true;
                return;
            }
            allowedChannelIds[rawId] = true;
            delete rejectedChannelIds[rawId];
        }
        var chIconUrl = '';
        if (chBody) {
            var iconTagM = /<icon\b([^>]*)\/?>/i.exec(chBody);
            if (iconTagM && iconTagM[1]) {
                var rawIconSrc = extractXmlAttrProxy(iconTagM[1], 'src');
                if (rawIconSrc && /^https?:\/\//i.test(rawIconSrc)) {
                    chIconUrl = rawIconSrc;
                }
            }
        }
        channelsById[rawId] = { id: rawId, displayNames: names, icon: chIconUrl };
    }

    function handleProgrammeBlock(attrsPart, pBody, preChId) {
        var chId = (preChId !== undefined) ? preChId : extractXmlAttrProxy(attrsPart, 'channel');
        if (!chId || !isChannelAllowedForProg(chId)) {
            return;
        }
        var startTs = parseXmltvDateSecProxy(extractXmlAttrProxy(attrsPart, 'start'));
        if (!startTs) {
            return;
        }
        var stopTs = parseXmltvDateSecProxy(extractXmlAttrProxy(attrsPart, 'stop'));
        if (!stopTs || stopTs <= startTs) {
            stopTs = startTs + 1800;
        }
        var inWindow = (stopTs >= minStopSec && startTs <= maxStartSec);
        if (inWindow) {
            if (!programsByChannel[chId]) {
                programsByChannel[chId] = [];
            }
            if (programsByChannel[chId].length >= maxProgsPerChannel) {
                return;
            }
        } else {
            if (programsByChannel[chId] && programsByChannel[chId].length > 0) {
                return;
            }
            if (!fallbackByChannel[chId]) {
                fallbackByChannel[chId] = [];
            }
            if (fallbackByChannel[chId].length >= maxFallbackPerChannel) {
                return;
            }
        }
        var tM = pBody.match(titleRe);
        var title = tM ? extractXmlElementTextProxy(tM[1]) : 'Program';
        var descr = '';
        if (stopTs >= descWindowMinSec && startTs <= descWindowMaxSec) {
            var dM = pBody.match(descRe);
            descr = dM ? extractXmlElementTextProxy(dM[1]) : '';
            if (descr.length > 160) {
                descr = descr.slice(0, 157) + '...';
            }
        }
        progIdx++;
        var entry = {
            id: 'xmltv_' + progIdx,
            name: title || 'Program',
            start_timestamp: startTs,
            stop_timestamp: stopTs
        };
        if (descr) {
            entry.descr = descr;
        }
        if (inWindow) {
            programsByChannel[chId].push(entry);
        } else {
            fallbackByChannel[chId].push(entry);
        }
    }

    function feedChunk(chunkStr) {
        var s = String(chunkStr || '');
        if (!s) {
            return;
        }
        if (!leftover && s.charCodeAt(0) === 0xFEFF) {
            s = s.slice(1);
        }
        var buf = leftover + s;
        var hasUpperXmlTag = (buf.indexOf('<C') !== -1 || buf.indexOf('<P') !== -1 || buf.indexOf('</C') !== -1 || buf.indexOf('</P') !== -1);
        var lowBuf = hasUpperXmlTag ? buf.toLowerCase() : buf;
        var cursor = 0;
        var len = buf.length;
        var nextCh = lowBuf.indexOf('<channel', 0);
        var nextPr = lowBuf.indexOf('<programme', 0);
        while (cursor < len) {
            if (nextCh !== -1 && nextCh < cursor) {
                nextCh = lowBuf.indexOf('<channel', cursor);
            }
            if (nextPr !== -1 && nextPr < cursor) {
                nextPr = lowBuf.indexOf('<programme', cursor);
            }
            var tagPos = -1;
            var isProg = false;
            if (nextCh !== -1 && (nextPr === -1 || nextCh < nextPr)) {
                tagPos = nextCh;
                isProg = false;
            } else if (nextPr !== -1) {
                tagPos = nextPr;
                isProg = true;
            } else {
                var tailKeep = Math.min(20, len - cursor);
                leftover = buf.slice(len - tailKeep);
                return;
            }
            var tagNameLen = isProg ? 10 : 8;
            if (tagPos + tagNameLen >= len) {
                leftover = buf.slice(tagPos);
                return;
            }
            var nextChar = buf.charAt(tagPos + tagNameLen);
            if (nextChar !== ' ' && nextChar !== '\t' && nextChar !== '\r' && nextChar !== '\n' && nextChar !== '>' && nextChar !== '/') {
                cursor = tagPos + tagNameLen;
                continue;
            }
            var gtIdx = buf.indexOf('>', tagPos + tagNameLen);
            if (gtIdx === -1) {
                leftover = buf.slice(tagPos);
                return;
            }
            var isSelfClosing = (gtIdx > tagPos + tagNameLen && buf.charAt(gtIdx - 1) === '/');
            if (isSelfClosing) {
                var scAttrs = buf.slice(tagPos + tagNameLen, gtIdx - 1);
                if (!isProg) {
                    handleChannelBlock(scAttrs, '');
                }
                cursor = gtIdx + 1;
                continue;
            }
            var closeTag = isProg ? '</programme>' : '</channel>';
            var closeIdx = lowBuf.indexOf(closeTag, gtIdx + 1);
            if (closeIdx === -1) {
                if ((len - tagPos) > 131072) {
                    cursor = gtIdx + 1;
                    continue;
                }
                leftover = buf.slice(tagPos);
                return;
            }
            if (isProg) {
                var progChId = '';
                var chAttrPos = buf.indexOf('channel="', tagPos + tagNameLen);
                if (chAttrPos !== -1 && chAttrPos < gtIdx && buf.charCodeAt(chAttrPos - 1) <= 32) {
                    var chValEnd = buf.indexOf('"', chAttrPos + 9);
                    if (chValEnd !== -1 && chValEnd < gtIdx) {
                        var rawChVal = buf.slice(chAttrPos + 9, chValEnd);
                        progChId = rawChVal.indexOf('&') !== -1 ? decodeXmlEntitiesProxy(rawChVal).trim() : rawChVal.trim();
                    }
                }
                var attrsPartProg = null;
                if (!progChId) {
                    attrsPartProg = buf.slice(tagPos + tagNameLen, gtIdx);
                    progChId = extractXmlAttrProxy(attrsPartProg, 'channel');
                }
                if (progChId && isChannelAllowedForProg(progChId)) {
                    if (attrsPartProg === null) {
                        attrsPartProg = buf.slice(tagPos + tagNameLen, gtIdx);
                    }
                    handleProgrammeBlock(attrsPartProg, buf.slice(gtIdx + 1, closeIdx), progChId);
                }
            } else {
                handleChannelBlock(buf.slice(tagPos + tagNameLen, gtIdx), buf.slice(gtIdx + 1, closeIdx));
            }
            cursor = closeIdx + closeTag.length;
        }
        leftover = '';
    }

    function finalize() {
        leftover = '';
        var aliasToChannelId = {};
        var fbKeys = Object.keys(fallbackByChannel);
        for (var fi = 0; fi < fbKeys.length; fi++) {
            var fk = fbKeys[fi];
            if (!programsByChannel[fk] || programsByChannel[fk].length === 0) {
                programsByChannel[fk] = fallbackByChannel[fk];
            }
        }
        var progKeyByNorm = {};
        var pKeys = Object.keys(programsByChannel);
        for (var pk = 0; pk < pKeys.length; pk++) {
            var chKey = pKeys[pk];
            var arr = programsByChannel[chKey];
            if (!arr || arr.length === 0) {
                delete programsByChannel[chKey];
                continue;
            }
            arr.sort(compareXmltvProgByStartProxy);
            var normPk = normalizeXmltvKeyProxy(chKey);
            if (normPk && !progKeyByNorm[normPk]) {
                progKeyByNorm[normPk] = chKey;
            }
            var pkTokens = buildXmltvLookupTokensProxy(chKey, true);
            for (var pt = 0; pt < pkTokens.length; pt++) {
                if (!aliasToChannelId[pkTokens[pt]]) {
                    aliasToChannelId[pkTokens[pt]] = chKey;
                }
            }
        }
        var cIds = Object.keys(channelsById);
        for (var ci = 0; ci < cIds.length; ci++) {
            var cid = cIds[ci];
            var normCid = normalizeXmltvKeyProxy(cid);
            var resolvedProgKey = programsByChannel[cid] ? cid : (normCid ? progKeyByNorm[normCid] : '');
            if (!resolvedProgKey || !programsByChannel[resolvedProgKey]) {
                continue;
            }
            var cidTokens = buildXmltvLookupTokensProxy(cid, true);
            for (var ct = 0; ct < cidTokens.length; ct++) {
                if (ct === 0 || !aliasToChannelId[cidTokens[ct]]) {
                    aliasToChannelId[cidTokens[ct]] = resolvedProgKey;
                }
            }
            var dNames = channelsById[cid].displayNames || [];
            for (var dnIdx = 0; dnIdx < dNames.length; dnIdx++) {
                var dnTokens = buildXmltvLookupTokensProxy(dNames[dnIdx], false);
                for (var dt = 0; dt < dnTokens.length; dt++) {
                    if (!aliasToChannelId[dnTokens[dt]]) {
                        aliasToChannelId[dnTokens[dt]] = resolvedProgKey;
                    }
                }
            }
        }
        return {
            ok: true,
            channelsById: channelsById,
            aliasToChannelId: aliasToChannelId,
            programsByChannel: programsByChannel
        };
    }

    return {
        feedChunk: feedChunk,
        finalize: finalize
    };
}

function parseXmltvCompact(xmlText, nowSecOverride, filterTokenList) {
    var text = String(xmlText || '');
    if (!text) {
        return {
            ok: true,
            channelsById: {},
            aliasToChannelId: {},
            programsByChannel: {}
        };
    }
    var parser = createStreamingXmltvParser(nowSecOverride, filterTokenList);
    parser.feedChunk(text);
    return parser.finalize();
}

function normalizePortalKey(rawPortal, mac) {
    var baseKey = (rawPortal || '').trim().replace(/\/+$/, '').toLowerCase();
    var cleanMac = String(mac || '').trim().toUpperCase();
    return cleanMac ? (baseKey + '|' + cleanMac) : baseKey;
}

function getCandidateUrls(rawPortal, search, mac) {
    var clean = (rawPortal || '').trim().replace(/\/+$/, '');
    if (clean.indexOf('http://') !== 0 && clean.indexOf('https://') !== 0) {
        clean = 'http://' + clean;
    }
    var qs = search || '';
    if (qs) {
        var trimmedQs = qs.replace(/^[\/\?]+/, '');
        qs = trimmedQs ? ('?' + trimmedQs) : '';
    }
    var portalKey = normalizePortalKey(rawPortal, mac);
    var list = [];
    if (clean.indexOf('.php') !== -1) {
        list.push(clean + qs);
        return list;
    }
    var base = clean
        .replace(/\/stalker_portal\/c$/i, '')
        .replace(/\/stalker_portal$/i, '')
        .replace(/\/c$/i, '');
    var hasStalkerPortalPath = /\/stalker_portal(?:\/|$)/i.test(clean);
    var defaults = hasStalkerPortalPath ? [
        base + '/stalker_portal/server/load.php',
        base + '/portal.php',
        base + '/server/load.php'
    ] : [
        base + '/portal.php',
        base + '/stalker_portal/server/load.php',
        base + '/server/load.php'
    ];
    var cachedBaseEndpoint = endpointCache[portalKey];
    if (cachedBaseEndpoint) {
        list.push(cachedBaseEndpoint + qs);
        if (qs.indexOf('action=handshake') === -1) {
            return list;
        }
    }
    for (var i = 0; i < defaults.length; i++) {
        if (defaults[i] !== cachedBaseEndpoint) {
            list.push(defaults[i] + qs);
        }
    }
    return list;
}

function extractBaseEndpoint(candidateUrl) {
    var qIdx = candidateUrl.indexOf('?');
    if (qIdx !== -1) {
        return candidateUrl.slice(0, qIdx);
    }
    return candidateUrl;
}

function getReferer(rawPortal) {
    var clean = (rawPortal || '').trim().replace(/\/+$/, '');
    if (clean.indexOf('http://') !== 0 && clean.indexOf('https://') !== 0) {
        clean = 'http://' + clean;
    }
    var base = clean.replace(/\/(portal|load)\.php.*$/i, '').replace(/\/server$/i, '');
    if (base.slice(-2) !== '/c') {
        base += '/c/';
    } else {
        base += '/';
    }
    return base;
}

function requestWithFallback(reqState, callback) {
    var portalKey = reqState.portalKey;
    var mac = reqState.mac || '';
    var candidates = reqState.candidates;
    var idx = reqState.idx || 0;
    var headers = reqState.headers;
    var redirectsLeft = typeof reqState.redirectsLeft === 'number' ? reqState.redirectsLeft : 3;
    var useFreshSocket = Boolean(reqState.useFreshSocket);

    if (idx >= candidates.length) {
        callback(new Error('All portal endpoints returned empty/invalid JSON'));
        return;
    }
    var currentUrl = candidates[idx];
    var sharedAbort = reqState.sharedAbort || reqState;
    var settled = false;
    var activeProxyRes = null;
    if (sharedAbort.aborted) {
        return;
    }
    validateSafeUpstreamUrl(currentUrl, function(ssrfErr, safeTarget) {
        if (settled || sharedAbort.aborted) {
            return;
        }
        if (ssrfErr || !safeTarget) {
            settled = true;
            if (idx + 1 < candidates.length) {
                requestWithFallback({
                    portalKey: portalKey,
                    mac: mac,
                    candidates: candidates,
                    idx: idx + 1,
                    headers: headers,
                    redirectsLeft: 3,
                    useFreshSocket: false,
                    aborted: sharedAbort.aborted,
                    sharedAbort: sharedAbort,
                    onAbort: reqState.onAbort
                }, callback);
            } else {
                callback(ssrfErr || new Error('SSRF Blocked: Restricted upstream target'));
            }
            return;
        }
        var isHttps = safeTarget.protocol === 'https:';
        var client = isHttps ? https : http;
        var mergedCookie = getHostCookieHeader(safeTarget.hostname, headers.Cookie || '', mac);
        var reqHeaders = extendHeaders(headers, {
            Host: safeTarget.host,
            Cookie: mergedCookie,
            Connection: useFreshSocket ? 'close' : 'keep-alive'
        });
        var isCatalogQuery = currentUrl.indexOf('get_all_channels') !== -1 ||
                             currentUrl.indexOf('get_genres') !== -1 ||
                             currentUrl.indexOf('get_categories') !== -1;
        var options = {
            hostname: safeTarget.resolvedIp || safeTarget.hostname,
            port: safeTarget.port,
            path: safeTarget.path,
            method: 'GET',
            headers: reqHeaders,
            servername: safeTarget.hostname,
            agent: useFreshSocket ? false : (isHttps ? httpsAgent : httpAgent),
            lookup: useFreshSocket ? safeLookup : undefined,
            rejectUnauthorized: false,
            timeout: isCatalogQuery ? 35000 : 12000
        };
        function retryOrNextCandidate() {
            if (settled || sharedAbort.aborted) {
                return;
            }
            settled = true;
            if (!useFreshSocket) {
                requestWithFallback({
                    portalKey: portalKey,
                    mac: mac,
                    candidates: candidates,
                    idx: idx,
                    headers: headers,
                    redirectsLeft: redirectsLeft,
                    useFreshSocket: true,
                    aborted: sharedAbort.aborted,
                    sharedAbort: sharedAbort,
                    onAbort: reqState.onAbort
                }, callback);
                return;
            }
            requestWithFallback({
                portalKey: portalKey,
                mac: mac,
                candidates: candidates,
                idx: idx + 1,
                headers: headers,
                redirectsLeft: 3,
                useFreshSocket: false,
                aborted: sharedAbort.aborted,
                sharedAbort: sharedAbort,
                onAbort: reqState.onAbort
            }, callback);
        }
        var proxyReq = client.request(options, function(proxyRes) {
            activeProxyRes = proxyRes;
            if (settled || sharedAbort.aborted) {
                try {
                    proxyRes.destroy();
                } catch (ePrDest) {}
                return;
            }
            storeSetCookies(safeTarget.hostname, proxyRes.headers['set-cookie'], mac);
            var status = proxyRes.statusCode;
            if ((status === 301 || status === 302 || status === 303 || status === 307 || status === 308) &&
                proxyRes.headers.location && redirectsLeft > 0) {
                if (settled) {
                    return;
                }
                settled = true;
                activeProxyRes = null;
                proxyRes.resume();
                var nextUrl = url.resolve(currentUrl, proxyRes.headers.location);
                var redirectedList = candidates.slice();
                redirectedList[idx] = nextUrl;
                requestWithFallback({
                    portalKey: portalKey,
                    mac: mac,
                    candidates: redirectedList,
                    idx: idx,
                    headers: headers,
                    redirectsLeft: redirectsLeft - 1,
                    useFreshSocket: useFreshSocket,
                    aborted: sharedAbort.aborted,
                    sharedAbort: sharedAbort,
                    onAbort: reqState.onAbort
                }, callback);
                return;
            }
            var chunks = [];
            var totalLen = 0;
            proxyRes.on('error', function() {
                chunks = [];
                activeProxyRes = null;
                retryOrNextCandidate();
            });
            proxyRes.on('data', function(chunk) {
                if (settled || sharedAbort.aborted) {
                    chunks = [];
                    return;
                }
                var bufChunk = Buffer.isBuffer(chunk) ? chunk : allocBufferUtf8(chunk);
                totalLen += bufChunk.length;
                if (totalLen <= 67108864) {
                    chunks.push(bufChunk);
                }
            });
            proxyRes.on('end', function() {
                activeProxyRes = null;
                if (settled || sharedAbort.aborted) {
                    chunks = [];
                    return;
                }
                var rawBuf = Buffer.concat(chunks);
                chunks = [];
                decodeBufferByEncoding(rawBuf, proxyRes.headers['content-encoding'], function(decodedBuf) {
                    rawBuf = null;
                    if (settled || sharedAbort.aborted) {
                        return;
                    }
                    var finalBuf = decodedBuf || allocBufferUtf8('');
                    var isEpgOrWatchdog = currentUrl.indexOf('get_short_epg') !== -1 ||
                                          currentUrl.indexOf('get_epg_info') !== -1 ||
                                          currentUrl.indexOf('type=watchdog') !== -1;
                    if (status >= 200 && status < 300 && finalBuf.length > 0) {
                        if (finalBuf.length > 65536) {
                            var headStr = finalBuf.slice(0, 512).toString('utf8').trim();
                            if (/authorization\s+failed/i.test(headStr)) {
                                settled = true;
                                callback(null, JSON.stringify({ error: 'AUTH_FAILED', message: 'Authorization failed' }));
                                return;
                            }
                            var firstCh = headStr.charAt(0);
                            if (firstCh === '{' || firstCh === '[') {
                                settled = true;
                                if (portalKey) {
                                    var epKeys1 = Object.keys(endpointCache);
                                    if (!endpointCache[portalKey] && epKeys1.length >= 50) {
                                        delete endpointCache[epKeys1[0]];
                                    }
                                    endpointCache[portalKey] = extractBaseEndpoint(currentUrl);
                                }
                                callback(null, finalBuf);
                                return;
                            }
                        } else {
                            var trimmed = finalBuf.toString('utf8').trim();
                            if (trimmed.length > 0) {
                                if (/authorization\s+failed/i.test(trimmed)) {
                                    settled = true;
                                    callback(null, JSON.stringify({ error: 'AUTH_FAILED', message: 'Authorization failed' }));
                                    return;
                                }
                                try {
                                    JSON.parse(trimmed);
                                    settled = true;
                                    if (portalKey) {
                                        var epKeys2 = Object.keys(endpointCache);
                                        if (!endpointCache[portalKey] && epKeys2.length >= 50) {
                                            delete endpointCache[epKeys2[0]];
                                        }
                                        endpointCache[portalKey] = extractBaseEndpoint(currentUrl);
                                    }
                                    callback(null, finalBuf);
                                    return;
                                } catch (ex) {}
                            }
                        }
                    }
                    if (isEpgOrWatchdog) {
                        settled = true;
                        callback(null, JSON.stringify({ js: [] }));
                        return;
                    }
                    retryOrNextCandidate();
                });
            });
        });
        if (typeof reqState.onAbort === 'function') {
            reqState.onAbort(function() {
                sharedAbort.aborted = true;
                reqState.aborted = true;
                settled = true;
                try {
                    proxyReq.abort();
                } catch (eAb) {}
                if (activeProxyRes) {
                    try {
                        activeProxyRes.destroy();
                    } catch (eAbRes) {}
                    activeProxyRes = null;
                }
            });
        }
        proxyReq.on('socket', function(sock) {
            guardUpstreamSocketLookup(sock, proxyReq);
            if (sock && typeof sock.setNoDelay === 'function') {
                try {
                    sock.setNoDelay(true);
                } catch (eNd) {}
            }
        });
        proxyReq.on('error', function() {
            retryOrNextCandidate();
        });
        proxyReq.on('timeout', function() {
            proxyReq.abort();
            retryOrNextCandidate();
        });
        proxyReq.end();
    });
}

function rewriteManifestTagUri(line, baseStreamUrl, fwdQuerySuffix, inheritedAuthQuery) {
    var proxyBase = 'http://127.0.0.1:' + activeListenPort + '/stream?url=';
    var suffix = fwdQuerySuffix || '';
    var authQ = inheritedAuthQuery !== undefined ? inheritedAuthQuery : extractAuthQueryFromUrlProxy(baseStreamUrl);
    return line.replace(/URI="([^"]+)"/gi, function(match, uriVal) {
        var rawUri = String(uriVal || '').trim();
        if (/^(?:data|blob|skd):/i.test(rawUri)) {
            return match;
        }
        var absUri = url.resolve(baseStreamUrl, rawUri);
        if (authQ && !/^https?:\/\//i.test(rawUri)) {
            absUri = appendMissingAuthQueryProxy(absUri, authQ);
        }
        return 'URI="' + proxyBase + encodeURIComponent(absUri) + suffix + '"';
    });
}

var hlsMasterVariantsCache = {};

function normalizeHlsVariantsCacheKey(rawUrl) {
    var s = String(rawUrl || '').trim();
    if (!s) {
        return '';
    }
    return s.split('#')[0].split('?')[0].toLowerCase();
}

function parseHlsMasterVariants(manifestText, baseStreamUrl) {
    var raw = String(manifestText || '');
    if (!raw || raw.indexOf('#EXT-X-STREAM-INF') === -1) {
        return [];
    }
    var lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    var inheritedAuthQuery = extractAuthQueryFromUrlProxy(baseStreamUrl || '');
    var variants = [];
    var pendingMeta = null;
    for (var i = 0; i < lines.length; i++) {
        var trimmed = String(lines[i] || '').trim();
        if (!trimmed) {
            continue;
        }
        if (trimmed.indexOf('#EXT-X-STREAM-INF:') === 0) {
            var attrs = trimmed.slice('#EXT-X-STREAM-INF:'.length);
            var bwMatch = attrs.match(/(?:^|,)BANDWIDTH=(\d+)/i);
            var avgBwMatch = attrs.match(/(?:^|,)AVERAGE-BANDWIDTH=(\d+)/i);
            var resMatch = attrs.match(/(?:^|,)RESOLUTION=(\d+)x(\d+)/i);
            var fpsMatch = attrs.match(/(?:^|,)FRAME-RATE=([0-9.]+)/i);
            var codecsMatch = attrs.match(/(?:^|,)CODECS="([^"]+)"/i);
            var vRangeMatch = attrs.match(/(?:^|,)VIDEO-RANGE=([A-Z0-9_-]+)/i);
            pendingMeta = {
                bandwidth: Number((avgBwMatch && avgBwMatch[1]) || (bwMatch && bwMatch[1]) || 0) || 0,
                peakBandwidth: Number((bwMatch && bwMatch[1]) || 0) || 0,
                width: resMatch ? (Number(resMatch[1]) || 0) : 0,
                height: resMatch ? (Number(resMatch[2]) || 0) : 0,
                frameRate: fpsMatch ? (Number(fpsMatch[1]) || 0) : 0,
                codecs: codecsMatch ? String(codecsMatch[1]).trim() : '',
                videoRange: vRangeMatch ? String(vRangeMatch[1]).trim().toUpperCase() : ''
            };
            continue;
        }
        if (trimmed.charAt(0) === '#') {
            continue;
        }
        if (pendingMeta) {
            var resolvedUrl = baseStreamUrl ? url.resolve(baseStreamUrl, trimmed) : trimmed;
            if (inheritedAuthQuery && !/^https?:\/\//i.test(trimmed)) {
                resolvedUrl = appendMissingAuthQueryProxy(resolvedUrl, inheritedAuthQuery);
            }
            pendingMeta.url = resolvedUrl;
            variants.push(pendingMeta);
            pendingMeta = null;
        }
    }
    variants.sort(function(a, b) {
        if ((b.height || 0) !== (a.height || 0)) {
            return (b.height || 0) - (a.height || 0);
        }
        return (b.bandwidth || 0) - (a.bandwidth || 0);
    });
    return variants;
}

function cacheHlsMasterVariants(baseStreamUrl, manifestText) {
    var key = normalizeHlsVariantsCacheKey(baseStreamUrl);
    if (!key) {
        return [];
    }
    var parsed = parseHlsMasterVariants(manifestText, baseStreamUrl);
    if (parsed.length === 0) {
        return [];
    }
    var existingKeys = Object.keys(hlsMasterVariantsCache);
    if (existingKeys.length >= 64 && !hlsMasterVariantsCache[key]) {
        var oldestKey = existingKeys[0];
        var oldestTs = (hlsMasterVariantsCache[oldestKey] && hlsMasterVariantsCache[oldestKey].updatedAt) || 0;
        for (var k = 1; k < existingKeys.length; k++) {
            var ts = (hlsMasterVariantsCache[existingKeys[k]] && hlsMasterVariantsCache[existingKeys[k]].updatedAt) || 0;
            if (ts < oldestTs) {
                oldestTs = ts;
                oldestKey = existingKeys[k];
            }
        }
        delete hlsMasterVariantsCache[oldestKey];
    }
    hlsMasterVariantsCache[key] = {
        url: String(baseStreamUrl || ''),
        variants: parsed,
        updatedAt: Date.now()
    };
    return parsed;
}

function getCachedHlsMasterVariants(rawUrl) {
    var key = normalizeHlsVariantsCacheKey(rawUrl);
    if (!key || !hlsMasterVariantsCache[key]) {
        return null;
    }
    var entry = hlsMasterVariantsCache[key];
    if ((Date.now() - entry.updatedAt) > 15 * 60 * 1000) {
        delete hlsMasterVariantsCache[key];
        return null;
    }
    return entry.variants || null;
}

function fetchHlsMasterVariantsUpstream(targetUrl, customHeaders, doneCb) {
    var finished = false;
    function finish(err, variants) {
        if (finished) return;
        finished = true;
        doneCb(err, variants || []);
    }
    (function fetchHop(candidateUrl, hopsLeft) {
        if (hopsLeft <= 0) {
            return finish(new Error('Too many redirects'), []);
        }
        validateSafeUpstreamUrl(candidateUrl, function(ssrfErr, safeTarget) {
            if (ssrfErr || !safeTarget) {
                return finish(ssrfErr || new Error('Blocked target'), []);
            }
            var isHttps = safeTarget.protocol === 'https:';
            var client = isHttps ? https : http;
            var hdrs = {
                'User-Agent': (customHeaders && customHeaders.ua) ? sanitizeHeaderValue(customHeaders.ua) : EXOPLAYER_UA,
                'Accept': '*/*',
                'Connection': 'close',
                'Host': safeTarget.host
            };
            var mergedCookie = getHostCookieHeader(safeTarget.hostname, (customHeaders && customHeaders.cookie) ? sanitizeHeaderValue(customHeaders.cookie) : '', lastActiveMac);
            if (mergedCookie) hdrs.Cookie = mergedCookie;
            if (customHeaders && customHeaders.referer) hdrs.Referer = sanitizeHeaderValue(customHeaders.referer);
            if (customHeaders && customHeaders.origin) hdrs.Origin = sanitizeHeaderValue(customHeaders.origin);
            var req = client.request({
                hostname: safeTarget.resolvedIp || safeTarget.hostname,
                port: safeTarget.port,
                path: safeTarget.path,
                method: 'GET',
                headers: hdrs,
                servername: safeTarget.hostname,
                agent: isHttps ? httpsAgent : httpAgent,
                timeout: 6000,
                rejectUnauthorized: false
            }, function(upRes) {
                var sc = Number(upRes.statusCode) || 0;
                if ([301, 302, 303, 307, 308].indexOf(sc) !== -1 && upRes.headers && upRes.headers.location && hopsLeft > 1) {
                    var nextLoc = url.resolve(candidateUrl, upRes.headers.location);
                    try { upRes.resume(); } catch (eVRedir) {}
                    fetchHop(nextLoc, hopsLeft - 1);
                    return;
                }
                if (sc < 200 || sc >= 300) {
                    try { upRes.resume(); } catch (eVBad) {}
                    return finish(new Error('HTTP ' + sc), []);
                }
                var chunks = [];
                var totalBytes = 0;
                upRes.on('data', function(c) {
                    var b = Buffer.isBuffer(c) ? c : allocBufferUtf8(c);
                    totalBytes += b.length;
                    if (totalBytes <= 524288) {
                        chunks.push(b);
                    } else {
                        try { req.abort(); } catch (eVMax) {}
                    }
                });
                upRes.on('end', function() {
                    var rawBuf = Buffer.concat(chunks);
                    decodeBufferByEncoding(rawBuf, upRes.headers && upRes.headers['content-encoding'], function(decBuf) {
                        var text = (decBuf || rawBuf).toString('utf8');
                        var parsedVars = cacheHlsMasterVariants(candidateUrl, text);
                        if (parsedVars.length > 0 && candidateUrl !== targetUrl) {
                            cacheHlsMasterVariants(targetUrl, text);
                        }
                        finish(null, parsedVars);
                    });
                });
                upRes.on('error', function(e) { finish(e, []); });
            });
            req.on('socket', function(sock) { guardUpstreamSocketLookup(sock, req); });
            req.on('timeout', function() { try { req.abort(); } catch (eVTo) {} finish(new Error('Timeout'), []); });
            req.on('error', function(e) { finish(e, []); });
            req.end();
        });
    })(targetUrl, 4);
}

function rewriteM3u8Manifest(manifestText, baseStreamUrl, fwdQuerySuffix) {
    if (manifestText && String(manifestText).indexOf('#EXT-X-STREAM-INF') !== -1 && baseStreamUrl) {
        cacheHlsMasterVariants(baseStreamUrl, manifestText);
    }
    var proxyBase = 'http://127.0.0.1:' + activeListenPort + '/stream?url=';
    var suffix = fwdQuerySuffix || '';
    var segSuffix = suffix.indexOf('hlsseg=1') === -1 ? (suffix + '&hlsseg=1') : suffix;
    var inheritedAuthQuery = extractAuthQueryFromUrlProxy(baseStreamUrl);
    var lines = String(manifestText || '').split(/\r?\n/);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        var trimmed = line.trim();
        if (!trimmed) {
            out.push(line);
            continue;
        }
        if (trimmed.charAt(0) === '#') {
            out.push(rewriteManifestTagUri(line, baseStreamUrl, suffix, inheritedAuthQuery));
            continue;
        }
        var absSegmentUrl = url.resolve(baseStreamUrl, trimmed);
        if (inheritedAuthQuery && !/^https?:\/\//i.test(trimmed)) {
            absSegmentUrl = appendMissingAuthQueryProxy(absSegmentUrl, inheritedAuthQuery);
        }
        out.push(proxyBase + encodeURIComponent(absSegmentUrl) + segSuffix);
    }
    return out.join('\n');
}

function probeUpstreamStream(streamUrl, redirectsLeft, doneCb, originKey, customHeaders) {
    var streamKey = originKey || getStreamKey(streamUrl);
    if (redirectsLeft <= 0) {
        doneCb(streamTelemetryMap[streamKey] || null);
        return;
    }
    var reqStartTs = Date.now();
    if (!originKey) {
        recordStreamTelemetry(streamKey, streamUrl, { code: 0, reset: true });
    }
    validateSafeUpstreamUrl(streamUrl, function(ssrfErr, safeTarget) {
        if (ssrfErr || !safeTarget) {
            recordStreamTelemetry(streamKey, streamUrl, { err: ssrfErr || new Error('SSRF Blocked') });
            doneCb(streamTelemetryMap[streamKey] || null);
            return;
        }
        var finished = false;
        var probeTimer = null;
        var upReq = null;
        var firstChunkBuf = null;
        var firstChunkSniffed = false;
        var resContentType = '';
        var firstByteTs = 0;

        function finishProbe() {
            if (finished) {
                return;
            }
            finished = true;
            if (probeTimer) {
                clearTimeout(probeTimer);
                probeTimer = null;
            }
            var entry = streamTelemetryMap[streamKey] || null;
            if (entry) {
                entry.active = false;
                if (entry.totalBytes > 0 && !entry.isPlaylist && !entry.isHtmlError) {
                    var baseTs = firstByteTs || reqStartTs;
                    var streamDurSec = Math.max(0.05, (Date.now() - baseTs) / 1000);
                    entry.kbps = Math.round((entry.totalBytes * 8) / streamDurSec);
                }
            }
            doneCb(entry);
        }

        var isHttps = safeTarget.protocol === 'https:';
        var client = isHttps ? https : http;
        var isProbeVod = /\.(?:mkv|mp4|avi|mov)(?:\?|$)/i.test(safeTarget.path || '') ||
            /\.(?:mkv|mp4|avi|mov)(?:\?|$)/i.test(streamUrl || '') ||
            /\/(?:movie|series)\//i.test(safeTarget.path || '') ||
            /\/(?:movie|series)\//i.test(streamUrl || '');
        var mergedCookie = getHostCookieHeader(safeTarget.hostname, '', lastActiveMac);
        var headers = {
            'User-Agent': (customHeaders && customHeaders.ua) ? String(customHeaders.ua) : (isProbeVod ? VLC_UA : MAG_UA),
            'Accept': '*/*',
            'Connection': 'close',
            'Host': safeTarget.host
        };
        if (customHeaders && customHeaders.cookie) {
            headers.Cookie = mergedCookie ? (mergedCookie + '; ' + String(customHeaders.cookie)) : String(customHeaders.cookie);
        } else if (mergedCookie) {
            headers.Cookie = mergedCookie;
        }
        if (customHeaders && customHeaders.referer) {
            headers.Referer = String(customHeaders.referer);
        } else if (lastPortalReferer && !isProbeVod) {
            headers.Referer = lastPortalReferer;
        }
        if (customHeaders && customHeaders.origin) {
            headers.Origin = String(customHeaders.origin);
        }

        upReq = client.request({
            hostname: safeTarget.resolvedIp || safeTarget.hostname,
            port: safeTarget.port,
            path: safeTarget.path,
            method: 'GET',
            headers: headers,
            servername: safeTarget.hostname,
            agent: isHttps ? httpsAgent : httpAgent,
            timeout: 4500,
            rejectUnauthorized: false
        }, function(upRes) {
            var ttfb = Date.now() - reqStartTs;
            storeSetCookies(safeTarget.hostname, upRes.headers['set-cookie'], lastActiveMac);
            if ([301, 302, 303, 307, 308].indexOf(upRes.statusCode) !== -1 && upRes.headers.location) {
                upRes.resume();
                if (probeTimer) {
                    clearTimeout(probeTimer);
                    probeTimer = null;
                }
                finished = true;
                probeUpstreamStream(url.resolve(streamUrl, upRes.headers.location), redirectsLeft - 1, doneCb, streamKey, customHeaders);
                return;
            }
            resContentType = String(upRes.headers['content-type'] || '');
            var initialSniff = sniffStreamPayload(null, resContentType, streamUrl);
            recordStreamTelemetry(streamKey, streamUrl, {
                code: upRes.statusCode,
                ttfb: ttfb,
                contentType: resContentType,
                detectedFormat: initialSniff.format,
                isHtmlError: initialSniff.isHtmlError,
                isPlaylist: initialSniff.isPlaylist
            });
            if (upRes.statusCode >= 400) {
                upRes.resume();
                try {
                    upReq.abort();
                } catch (eAb0) {}
                finishProbe();
                return;
            }
            probeTimer = setTimeout(function() {
                try {
                    upReq.abort();
                } catch (eAb1) {}
                finishProbe();
            }, 1100);
            upRes.on('data', function(chunk) {
                var cLen = chunk ? chunk.length : 0;
                if (cLen > 0 && !firstByteTs) {
                    firstByteTs = Date.now();
                }
                if (!firstChunkSniffed && chunk && cLen > 0) {
                    firstChunkBuf = firstChunkBuf ? Buffer.concat([firstChunkBuf, chunk]) : allocBufferFromBytes(chunk);
                    if (firstChunkBuf.length >= 256 || initialSniff.isPlaylist || initialSniff.isHtmlError) {
                        firstChunkSniffed = true;
                        var bodySniff = sniffStreamPayload(firstChunkBuf, resContentType, streamUrl);
                        if (bodySniff.format || bodySniff.isHtmlError || bodySniff.isPlaylist) {
                            recordStreamTelemetry(streamKey, streamUrl, {
                                detectedFormat: bodySniff.format,
                                isHtmlError: bodySniff.isHtmlError,
                                isPlaylist: bodySniff.isPlaylist
                            });
                        }
                    }
                }
                recordStreamTelemetry(streamKey, streamUrl, { chunkLen: cLen });
                var curEntry = streamTelemetryMap[streamKey];
                if (curEntry && curEntry.totalBytes >= 1048576) {
                    try {
                        upReq.abort();
                    } catch (eAb2) {}
                    finishProbe();
                }
            });
            upRes.on('end', function() {
                if (!firstChunkSniffed && firstChunkBuf && firstChunkBuf.length > 0) {
                    firstChunkSniffed = true;
                    var finalSniff = sniffStreamPayload(firstChunkBuf, resContentType, streamUrl);
                    if (finalSniff.format || finalSniff.isHtmlError || finalSniff.isPlaylist) {
                        recordStreamTelemetry(streamKey, streamUrl, {
                            detectedFormat: finalSniff.format,
                            isHtmlError: finalSniff.isHtmlError,
                            isPlaylist: finalSniff.isPlaylist
                        });
                    }
                }
                finishProbe();
            });
            upRes.on('error', function(uErr) {
                recordStreamTelemetry(streamKey, streamUrl, { err: uErr });
                finishProbe();
            });
        });
        upReq.on('socket', function(sock) {
            guardUpstreamSocketLookup(sock, upReq);
        });
        upReq.on('timeout', function() {
            recordStreamTelemetry(streamKey, streamUrl, { err: new Error('Stream probe timeout') });
            try {
                upReq.abort();
            } catch (eTo) {}
            finishProbe();
        });
        upReq.on('error', function(e) {
            recordStreamTelemetry(streamKey, streamUrl, { err: e });
            finishProbe();
        });
        upReq.end();
    });
}

var activeVodOpenRangeAbortByKey = {};

function shouldAbortPreviousVodRangeStream(rangeHeader) {
    if (!rangeHeader) {
        return false;
    }
    var m = /^bytes=(\d+)-$/i.exec(String(rangeHeader).trim());
    if (!m) {
        return false;
    }
    return parseInt(m[1], 10) > 0;
}

function isOpenEndedVodRangeStream(rangeHeader) {
    if (!rangeHeader) {
        return true;
    }
    return /^bytes=(\d+)-$/i.test(String(rangeHeader).trim());
}

function proxyVideoStream(streamUrl, clientReq, clientRes, redirectsLeft, originKey, retriedCookieRefresh) {
    if (redirectsLeft <= 0) {
        if (!clientRes.headersSent) {
            clientRes.writeHead(502);
        }
        clientRes.end();
        return;
    }
    var effectiveStreamUrl = streamUrl;
    if (activeCookieRefreshSession && !activeCookieRefreshSession.stopped && activeCookieRefreshSession.updatedAuthQuery) {
        try {
            var parsedStreamForAuth = url.parse(effectiveStreamUrl);
            if (parsedStreamForAuth && parsedStreamForAuth.hostname && isHostMatchingCookieSession(parsedStreamForAuth.hostname, activeCookieRefreshSession)) {
                effectiveStreamUrl = replaceAuthQueryInUrlProxy(effectiveStreamUrl, activeCookieRefreshSession.updatedAuthQuery);
            }
        } catch (eStreamAuthUp) {}
    }
    var streamKey = originKey || getStreamKey(effectiveStreamUrl);
    var reqStartTs = Date.now();
    var isSecondaryRange = Boolean(clientReq.headers && clientReq.headers.range && !/^bytes=0-/i.test(clientReq.headers.range));
    if (!originKey && !isSecondaryRange) {
        recordStreamTelemetry(streamKey, effectiveStreamUrl, { code: 0, reset: true });
    }
    var clientClosedEarly = false;
    function markEarlyClose() {
        clientClosedEarly = true;
    }
    var unbindEarlyAbort = bindPrematureClientAbort(clientReq, clientRes, markEarlyClose);
    validateSafeUpstreamUrl(effectiveStreamUrl, function(ssrfErr, safeTarget) {
        unbindEarlyAbort();
        if (clientClosedEarly || clientRes.writableEnded || clientRes.finished) {
            return;
        }
        if (ssrfErr || !safeTarget) {
            recordStreamTelemetry(streamKey, streamUrl, { err: ssrfErr || new Error('SSRF Blocked') });
            if (!clientRes.headersSent) {
                clientRes.writeHead(403, { 'Content-Type': 'application/json' });
            }
            clientRes.end(JSON.stringify({ error: ssrfErr ? ssrfErr.message : 'Blocked target' }));
            return;
        }
        var parsedClientReqUrl = url.parse(clientReq.url || '', true);
        var reqQuery = (parsedClientReqUrl && parsedClientReqUrl.query) || {};
        var overrideUa = sanitizeHeaderValue((clientReq.headers && clientReq.headers['x-proxy-ua']) || reqQuery.ua || '');
        var overrideRef = sanitizeHeaderValue((clientReq.headers && clientReq.headers['x-proxy-referer']) || reqQuery.referer || reqQuery.ref || '');
        var overrideOrigin = sanitizeHeaderValue((clientReq.headers && clientReq.headers['x-proxy-origin']) || reqQuery.origin || reqQuery.orig || '');
        var overrideCookie = sanitizeHeaderValue((clientReq.headers && clientReq.headers['x-proxy-cookie']) || reqQuery.cookie || '');
        var fwdQuerySuffix = '';
        if (overrideUa) {
            fwdQuerySuffix += '&ua=' + encodeURIComponent(overrideUa);
        }
        if (overrideRef) {
            fwdQuerySuffix += '&referer=' + encodeURIComponent(overrideRef);
        }
        if (overrideOrigin) {
            fwdQuerySuffix += '&origin=' + encodeURIComponent(overrideOrigin);
        }
        if (overrideCookie) {
            fwdQuerySuffix += '&cookie=' + encodeURIComponent(overrideCookie);
        }
        var isHttps = safeTarget.protocol === 'https:';
        var client = isHttps ? https : http;
        var isVodContainer = /\.(?:mkv|mp4|avi|mov)(?:\?|$)/i.test(safeTarget.path || '') || /\.(?:mkv|mp4|avi|mov)(?:\?|$)/i.test(streamUrl || '');
        var isVodStream = isVodContainer || /\/(?:movie|series)\//i.test(safeTarget.path || '') || /\/(?:movie|series)\//i.test(streamUrl || '');
        var jarStreamCookie = getHostCookieHeader(safeTarget.hostname, '', lastActiveMac);
        var mergedCookie = mergeCookieStringsProxy(jarStreamCookie, overrideCookie);
        if (activeCookieRefreshSession && !activeCookieRefreshSession.stopped &&
            activeCookieRefreshSession.updatedCookie &&
            isHostMatchingCookieSession(safeTarget.hostname, activeCookieRefreshSession)) {
            mergedCookie = mergeCookieStringsProxy(mergedCookie, activeCookieRefreshSession.updatedCookie);
        }
        var headers = {
            'User-Agent': overrideUa || (isVodStream ? VLC_UA : MAG_UA),
            'Accept': '*/*',
            'Connection': 'keep-alive',
            'Host': safeTarget.host
        };
        if (mergedCookie) {
            headers.Cookie = mergedCookie;
        }
        if (overrideRef) {
            headers.Referer = overrideRef;
        } else if (lastPortalReferer && !isVodStream) {
            headers.Referer = lastPortalReferer;
        }
        if (overrideOrigin) {
            headers.Origin = overrideOrigin;
        }
        if (clientReq.headers.range) {
            headers.Range = clientReq.headers.range;
        }
        var hasRangeHeader = Boolean(clientReq.headers && clientReq.headers.range);
        var isExplicitLiveQuery = Boolean(reqQuery.live === '1' || reqQuery.live === 'true');
        var isMultiViewReq = Boolean(reqQuery.multi === '1' || reqQuery.multi === 'true');
        var isXtreamLiveTsPath = /\/live\//i.test(safeTarget.path || '') && /\.ts(\?|$)/i.test(safeTarget.path || '');
        var isVodPathHint = /\/(?:movie|series)\//i.test(safeTarget.path || '') || /\/(?:movie|series)\//i.test(streamUrl || '');
        var isHlsFmp4NamedSeg = !isVodPathHint && !hasRangeHeader &&
            /(?:^|[\/_\-])(?:init|seg|segment|chunk|frag|fragment|part)[_\-\d]*\.mp4(\?|$)/i.test(safeTarget.path || '');
        var isHlsSubSegFlag = Boolean(reqQuery.hlsseg === '1' || reqQuery.hlsseg === 'true');
        var isSegmentOrSubRequest = !isExplicitLiveQuery && !isXtreamLiveTsPath && !isVodPathHint &&
            (isHlsSubSegFlag || /\.(?:m4s|m4v|m4f|fmp4|cmfv|cmfa|cmft|aac|vtt|ts|m3u8|key|m4a)(\?|$)/i.test(safeTarget.path || '') || isHlsFmp4NamedSeg);
        var isLiveTvStream = Boolean(isExplicitLiveQuery || (!isVodStream && !isSegmentOrSubRequest));
        var isDifferentStream = Boolean(activeVideoStreamKey && activeVideoStreamKey !== streamKey);
        var isOpenEndedVodReq = Boolean(isVodStream && !isSegmentOrSubRequest && isOpenEndedVodRangeStream(clientReq.headers && clientReq.headers.range));
        var isVodSeekRangeReq = Boolean(isVodStream && !isSegmentOrSubRequest && shouldAbortPreviousVodRangeStream(clientReq.headers && clientReq.headers.range));
        if (!originKey && !isMultiViewReq && !isSegmentOrSubRequest) {
            abortActiveTrackMetaRequests();
            if (isLiveTvStream) {
                cancelActiveCatalogPrewarm();
                abortActiveXmltvRequests();
                try {
                    var liveMemNow = (process && typeof process.memoryUsage === 'function') ? process.memoryUsage() : null;
                    if (liveMemNow && shouldEvictXmltvCacheForLiveStream(liveMemNow.rss)) {
                        clearXmltvCompactCache();
                    }
                } catch (eLiveMem) {}
            }
        }
        if (!originKey && !isMultiViewReq && !isSegmentOrSubRequest && (isDifferentStream || (!hasRangeHeader && !isVodContainer))) {
            abortAllActiveVideoStreams();
        } else if (!originKey && !isMultiViewReq && isVodSeekRangeReq && activeVodOpenRangeAbortByKey[streamKey]) {
            // Free 1-connection IPTV server slot immediately when 4K VOD seeks/resumes to a non-zero offset (keep bounded MKV Cues/MP4 moov probes untouched)
            var prevVodAbortFn = activeVodOpenRangeAbortByKey[streamKey];
            delete activeVodOpenRangeAbortByKey[streamKey];
            try { prevVodAbortFn(); } catch (ePrevVodAb) {}
        }
        if (!clientRes._vortixErrBound) {
            clientRes._vortixErrBound = true;
            clientRes.on('error', function() {});
        }
        var accumulatedBytes = 0;
        var lastTelemetryFlushTs = Date.now();
        var telemetryFlushTimer = null;
        function flushAccumulatedBytes() {
            if (accumulatedBytes > 0) {
                var bytesToReport = accumulatedBytes;
                accumulatedBytes = 0;
                lastTelemetryFlushTs = Date.now();
                recordStreamTelemetry(streamKey, streamUrl, { chunkLen: bytesToReport });
            }
        }
        var unbindStreamAbort = function() {};
        var m3u8Chunks = null;
        var activeStreamUpRes = null;
        var firstByteGuardTimer = null;
        var streamAborted = false;
        function clearFirstByteGuard() {
            if (firstByteGuardTimer) {
                clearTimeout(firstByteGuardTimer);
                firstByteGuardTimer = null;
            }
        }
        function forceDestroyClientRes(statusCode) {
            try {
                if (!clientRes.headersSent && statusCode) {
                    clientRes.writeHead(statusCode, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
                }
                if (!clientRes.writableEnded && !clientRes.finished) {
                    clientRes.end();
                }
            } catch (eForceEnd) {}
            try {
                if (clientRes.socket && !clientRes.socket.destroyed) {
                    clientRes.socket.destroy();
                }
            } catch (eForceSock) {}
        }
        var upReq = client.request({
            hostname: safeTarget.resolvedIp || safeTarget.hostname,
            port: safeTarget.port,
            path: safeTarget.path,
            method: 'GET',
            headers: headers,
            servername: safeTarget.hostname,
            agent: isHttps ? httpsAgent : httpAgent,
            timeout: isLiveTvStream ? 8000 : 45000,
            rejectUnauthorized: false
        }, function(upRes) {
            activeStreamUpRes = upRes;
            if (streamAborted || clientRes.writableEnded || clientRes.finished) {
                unbindStreamAbort();
                unregisterLiveStreamAbort(forceAbortLiveHandle);
                try {
                    upRes.destroy();
                } catch (eLateClose) {}
                return;
            }
            var ttfb = Date.now() - reqStartTs;
            storeSetCookies(safeTarget.hostname, upRes.headers['set-cookie'], lastActiveMac);
            if ([301, 302, 303, 307, 308].indexOf(upRes.statusCode) !== -1 && upRes.headers.location) {
                unbindStreamAbort();
                unregisterLiveStreamAbort(forceAbortLiveHandle);
                clearFirstByteGuard();
                activeStreamUpRes = null;
                upRes.resume();
                proxyVideoStream(url.resolve(streamUrl, upRes.headers.location), clientReq, clientRes, redirectsLeft - 1, streamKey);
                return;
            }
            recordStreamTelemetry(streamKey, streamUrl, { code: upRes.statusCode, ttfb: ttfb });
            if (!isMultiViewReq && !isSegmentOrSubRequest) {
                activeVideoUpReq = upReq;
                activeVideoStreamKey = streamKey;
            }
            upRes.on('error', function(uErr) {
                unbindStreamAbort();
                unregisterLiveStreamAbort(forceAbortLiveHandle);
                clearFirstByteGuard();
                m3u8Chunks = null;
                if (telemetryFlushTimer) {
                    clearTimeout(telemetryFlushTimer);
                    telemetryFlushTimer = null;
                }
                flushAccumulatedBytes();
                recordStreamTelemetry(streamKey, streamUrl, { err: uErr });
                try {
                    if (!clientRes.headersSent) {
                        clientRes.writeHead(502);
                    }
                    if (!clientRes.writableEnded && !clientRes.finished) {
                        clientRes.end();
                    }
                } catch (eEnd) {}
            });
            var contentType = String(upRes.headers['content-type'] || '').toLowerCase();
            var isTsPath = /\.ts(\?|$)/i.test(safeTarget.path || '');
            var isDashManifest = contentType.indexOf('dash+xml') !== -1 || /\.mpd(\?|$)/i.test(safeTarget.path || '');
            var isM3u8 = !isTsPath && !isDashManifest && (
                contentType.indexOf('mpegurl') !== -1 ||
                contentType.indexOf('m3u') !== -1 ||
                /\.m3u8(\?|$)/i.test(safeTarget.path || '')
            );

            if ((upRes.statusCode === 401 || upRes.statusCode === 403) && !retriedCookieRefresh &&
                activeCookieRefreshSession && !activeCookieRefreshSession.stopped &&
                isHostMatchingCookieSession(safeTarget.hostname, activeCookieRefreshSession)) {
                unbindStreamAbort();
                unregisterLiveStreamAbort(forceAbortLiveHandle);
                clearFirstByteGuard();
                var authErrCode = upRes.statusCode;
                try { upRes.resume(); } catch (eAuthRes) {}
                try { upReq.abort(); } catch (eAuthAb) {}
                triggerCoalescedCookieRefresh('stream_http_' + authErrCode, function(probeErr, probeRes) {
                    if (streamAborted || clientRes.writableEnded || clientRes.finished) {
                        return;
                    }
                    if (!probeErr && probeRes && (probeRes.refreshed || probeRes.authQuery)) {
                        var retryStreamUrl = probeRes.authQuery ? replaceAuthQueryInUrlProxy(streamUrl, probeRes.authQuery) : streamUrl;
                        proxyVideoStream(retryStreamUrl, clientReq, clientRes, redirectsLeft, streamKey, true);
                        return;
                    }
                    if (!clientRes.headersSent) {
                        clientRes.writeHead(authErrCode, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
                    }
                    if (!clientRes.writableEnded && !clientRes.finished) {
                        clientRes.end();
                    }
                });
                return;
            }

            // Fast-fail upstream HTTP errors on Live TV immediately without piping error HTML into AVPlay
            if (isLiveTvStream && upRes.statusCode >= 400) {
                unbindStreamAbort();
                unregisterLiveStreamAbort(forceAbortLiveHandle);
                clearFirstByteGuard();
                try { upRes.resume(); } catch (eErrRes) {}
                try { upReq.abort(); } catch (eErrAb) {}
                if (!clientRes.headersSent) {
                    clientRes.writeHead(upRes.statusCode, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
                }
                if (!clientRes.writableEnded && !clientRes.finished) {
                    clientRes.end();
                }
                return;
            }

            if (isM3u8 && (upRes.statusCode === 200 || upRes.statusCode === 206)) {
                m3u8Chunks = [];
                var m3u8Bytes = 0;
                upRes.on('data', function(chunk) {
                    if (!m3u8Chunks) {
                        return;
                    }
                    var cBuf = Buffer.isBuffer(chunk) ? chunk : allocBufferUtf8(chunk);
                    recordStreamTelemetry(streamKey, streamUrl, { chunkLen: cBuf.length });
                    m3u8Bytes += cBuf.length;
                    if (m3u8Bytes <= 12582912) {
                        m3u8Chunks.push(cBuf);
                    }
                });
                upRes.on('end', function() {
                    unbindStreamAbort();
                    unregisterLiveStreamAbort(forceAbortLiveHandle);
                    clearFirstByteGuard();
                    if (!m3u8Chunks || clientRes.writableEnded || clientRes.finished) {
                        m3u8Chunks = null;
                        return;
                    }
                    var rawBuf = Buffer.concat(m3u8Chunks);
                    m3u8Chunks = null;
                    decodeBufferByEncoding(rawBuf, upRes.headers['content-encoding'], function(decodedBuf) {
                        if (clientRes.writableEnded || clientRes.finished) {
                            return;
                        }
                        var rawText = (decodedBuf || rawBuf).toString('utf8');
                        if (/#EXTM3U/i.test(rawText)) {
                            var rewritten = rewriteM3u8Manifest(rawText, streamUrl, fwdQuerySuffix);
                            var outBuf = allocBufferUtf8(rewritten);
                            if (!clientRes.headersSent) {
                                clientRes.writeHead(200, {
                                    'Access-Control-Allow-Origin': '*',
                                    'Content-Type': 'application/vnd.apple.mpegurl',
                                    'Content-Length': outBuf.length,
                                    'Cache-Control': 'no-cache'
                                });
                            }
                            clientRes.end(outBuf);
                        } else {
                            if (!clientRes.headersSent) {
                                clientRes.writeHead(upRes.statusCode || 200, {
                                    'Access-Control-Allow-Origin': '*',
                                    'Content-Type': upRes.headers['content-type'] || 'video/mp2t'
                                });
                            }
                            clientRes.end(decodedBuf || rawBuf);
                        }
                    });
                });
                return;
            }

            // Fast-fail Live TV responses that falsely return 200 OK with text/html error pages
            if (isLiveTvStream && contentType.indexOf('text/html') !== -1) {
                unbindStreamAbort();
                unregisterLiveStreamAbort(forceAbortLiveHandle);
                clearFirstByteGuard();
                recordStreamTelemetry(streamKey, streamUrl, { code: 502, isHtmlError: true, contentType: contentType });
                try { upRes.resume(); } catch (eHtmlRes) {}
                try { upReq.abort(); } catch (eHtmlAb) {}
                forceDestroyClientRes(502);
                return;
            }

            var resHeaders = {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Expose-Headers': '*',
                'Content-Type': upRes.headers['content-type'] || (isDashManifest ? 'application/dash+xml' : 'video/mp2t')
            };
            if (upRes.headers['content-length']) {
                resHeaders['Content-Length'] = upRes.headers['content-length'];
            }
            if (upRes.headers['content-range']) {
                resHeaders['Content-Range'] = upRes.headers['content-range'];
            }
            if (upRes.headers['accept-ranges']) {
                resHeaders['Accept-Ranges'] = upRes.headers['accept-ranges'];
            } else if (isVodStream) {
                resHeaders['Accept-Ranges'] = 'bytes';
            }

            var committedToClient = false;
            function commitAndPipeLive(firstChunk) {
                if (committedToClient || streamAborted || clientRes.writableEnded || clientRes.finished) {
                    return;
                }
                committedToClient = true;
                clearFirstByteGuard();
                if (isLiveTvStream && typeof upReq.setTimeout === 'function') {
                    upReq.setTimeout(8500);
                }
                if (!clientRes.headersSent) {
                    clientRes.writeHead(upRes.statusCode || 200, resHeaders);
                }
                if (firstChunk && firstChunk.length > 0) {
                    try {
                        clientRes.write(firstChunk);
                    } catch (eWrFirst) {}
                }
                pipeWithHighThroughputBuffer(upRes, clientRes, STREAM_PIPE_HWM_BYTES);
            }

            if (isLiveTvStream && !isDashManifest) {
                // Gate 200 OK until first valid media bytes arrive (12s max) so idle 0-byte feeds and HTML 200 pages fail fast without aborting slower legitimate live feeds
                firstByteGuardTimer = setTimeout(function() {
                    firstByteGuardTimer = null;
                    if (committedToClient || streamAborted) {
                        return;
                    }
                    streamAborted = true;
                    unbindStreamAbort();
                    unregisterLiveStreamAbort(forceAbortLiveHandle);
                    recordStreamTelemetry(streamKey, streamUrl, { err: new Error('Live stream stalled with 0 bytes') });
                    try { upReq.abort(); } catch (eFbAb) {}
                    try { upRes.destroy(); } catch (eFbRes) {}
                    forceDestroyClientRes(504);
                }, 12000);

                upRes.on('data', function(chunk) {
                    var len = chunk ? chunk.length : 0;
                    if (!committedToClient) {
                        if (len === 0) {
                            return;
                        }
                        var sniffed = sniffStreamPayload(chunk, contentType, streamUrl);
                        if (sniffed && sniffed.isHtmlError) {
                            streamAborted = true;
                            unbindStreamAbort();
                            unregisterLiveStreamAbort(forceAbortLiveHandle);
                            clearFirstByteGuard();
                            recordStreamTelemetry(streamKey, streamUrl, { code: 502, isHtmlError: true, contentType: contentType });
                            try { upReq.abort(); } catch (eSnAb) {}
                            try { upRes.destroy(); } catch (eSnRes) {}
                            forceDestroyClientRes(502);
                            return;
                        }
                        accumulatedBytes += len;
                        flushAccumulatedBytes();
                        commitAndPipeLive(chunk);
                        return;
                    }
                    accumulatedBytes += len;
                    var now = Date.now();
                    if (now - lastTelemetryFlushTs >= 500) {
                        flushAccumulatedBytes();
                    } else if (!telemetryFlushTimer) {
                        telemetryFlushTimer = setTimeout(function() {
                            telemetryFlushTimer = null;
                            flushAccumulatedBytes();
                        }, 500);
                    }
                });
            } else {
                committedToClient = true;
                if (!clientRes.headersSent) {
                    clientRes.writeHead(upRes.statusCode || 200, resHeaders);
                }
                upRes.on('data', function(chunk) {
                    var len = chunk ? chunk.length : 0;
                    accumulatedBytes += len;
                    var now = Date.now();
                    if (now - lastTelemetryFlushTs >= 500) {
                        flushAccumulatedBytes();
                    } else if (!telemetryFlushTimer) {
                        telemetryFlushTimer = setTimeout(function() {
                            telemetryFlushTimer = null;
                            flushAccumulatedBytes();
                        }, 500);
                    }
                });
                pipeWithHighThroughputBuffer(upRes, clientRes, isVodStream ? 1048576 : STREAM_PIPE_HWM_BYTES);
            }

            upRes.on('end', function() {
                unbindStreamAbort();
                unregisterLiveStreamAbort(forceAbortLiveHandle);
                clearVodOpenRangeTrack();
                clearFirstByteGuard();
                if (telemetryFlushTimer) {
                    clearTimeout(telemetryFlushTimer);
                    telemetryFlushTimer = null;
                }
                flushAccumulatedBytes();
                if (!committedToClient && !streamAborted && !clientRes.writableEnded && !clientRes.finished) {
                    forceDestroyClientRes(502);
                }
            });
            upRes.on('close', function() {
                unregisterLiveStreamAbort(forceAbortLiveHandle);
                clearVodOpenRangeTrack();
                clearFirstByteGuard();
                if (telemetryFlushTimer) {
                    clearTimeout(telemetryFlushTimer);
                    telemetryFlushTimer = null;
                }
                flushAccumulatedBytes();
            });
        });
        upReq.on('socket', function(sock) {
            guardUpstreamSocketLookup(sock, upReq);
            if (sock && typeof sock.setNoDelay === 'function') {
                try {
                    sock.setNoDelay(true);
                } catch (eNd) {}
            }
            if (sock && typeof sock.setKeepAlive === 'function') {
                try {
                    sock.setKeepAlive(true, 15000);
                } catch (eKa) {}
            }
        });
        upReq.on('timeout', function() {
            streamAborted = true;
            unbindStreamAbort();
            unregisterLiveStreamAbort(forceAbortLiveHandle);
            clearVodOpenRangeTrack();
            clearFirstByteGuard();
            recordStreamTelemetry(streamKey, streamUrl, { err: new Error('Stream upstream timeout') });
            try {
                upReq.abort();
            } catch (eTo) {}
            if (activeStreamUpRes) {
                try { activeStreamUpRes.destroy(); } catch (eToRes) {}
                activeStreamUpRes = null;
            }
            forceDestroyClientRes(504);
        });
        upReq.on('error', function(e) {
            streamAborted = true;
            unbindStreamAbort();
            unregisterLiveStreamAbort(forceAbortLiveHandle);
            clearVodOpenRangeTrack();
            clearFirstByteGuard();
            recordStreamTelemetry(streamKey, streamUrl, { err: e });
            forceDestroyClientRes(502);
        });
        function onClientClose() {
            streamAborted = true;
            unregisterLiveStreamAbort(forceAbortLiveHandle);
            clearFirstByteGuard();
            if (telemetryFlushTimer) {
                clearTimeout(telemetryFlushTimer);
                telemetryFlushTimer = null;
            }
            flushAccumulatedBytes();
            if (activeVideoUpReq === upReq) {
                activeVideoUpReq = null;
                activeVideoStreamKey = '';
            }
            if (!isSecondaryRange && streamTelemetryMap[streamKey]) {
                streamTelemetryMap[streamKey].active = false;
            }
            try {
                upReq.abort();
            } catch (eCl) {}
            if (activeStreamUpRes) {
                try {
                    activeStreamUpRes.destroy();
                } catch (eClRes) {}
                activeStreamUpRes = null;
            }
        }
        function forceAbortLiveHandle() {
            if (streamAborted) {
                return;
            }
            streamAborted = true;
            unbindStreamAbort();
            clearFirstByteGuard();
            if (telemetryFlushTimer) {
                clearTimeout(telemetryFlushTimer);
                telemetryFlushTimer = null;
            }
            flushAccumulatedBytes();
            if (activeVideoUpReq === upReq) {
                activeVideoUpReq = null;
                activeVideoStreamKey = '';
            }
            if (!isSecondaryRange && streamTelemetryMap[streamKey]) {
                streamTelemetryMap[streamKey].active = false;
            }
            try { upReq.abort(); } catch (eFaReq) {}
            if (activeStreamUpRes) {
                try { activeStreamUpRes.destroy(); } catch (eFaRes) {}
                activeStreamUpRes = null;
            }
            forceDestroyClientRes(499);
        }
        function clearVodOpenRangeTrack() {
            if (activeVodOpenRangeAbortByKey[streamKey] === forceAbortLiveHandle) {
                delete activeVodOpenRangeAbortByKey[streamKey];
            }
        }
        if (isLiveTvStream || !isSegmentOrSubRequest) {
            registerLiveStreamAbort(forceAbortLiveHandle);
        }
        if (isOpenEndedVodReq && !isMultiViewReq) {
            activeVodOpenRangeAbortByKey[streamKey] = forceAbortLiveHandle;
        }
        var wrappedClientClose = function() {
            clearVodOpenRangeTrack();
            onClientClose();
        };
        unbindStreamAbort = bindPrematureClientAbort(clientReq, clientRes, wrappedClientClose);
        upReq.end();
    });
}

function startProxyServer(port) {
    if (server) {
        return server;
    }
    var listenPort = (typeof port === 'number') ? port : PROXY_PORT;
    server = http.createServer(function(req, res) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', '*');
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
        var reqAllowHdrs = String((req.headers && req.headers['access-control-request-headers']) || '').trim();
        if (reqAllowHdrs) {
            res.setHeader('Access-Control-Allow-Headers', reqAllowHdrs);
        }
        res.setHeader('Access-Control-Expose-Headers', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
        if (req.method === 'OPTIONS') {
            res.setHeader('Access-Control-Max-Age', '600');
            res.writeHead(200);
            res.end();
            return;
        }
        if (req.url === '/health' || req.url === '/ping' || req.headers['x-stalker-ping'] === '1') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'ok', version: '2.3.6', port: activeListenPort, cachedPortals: Object.keys(endpointCache).length }));
            return;
        }
        var parsedUrl = url.parse(req.url, true);

        // v2.1.0 Security Hardening: Loopback-Lock sensitive proxy routes & block cross-site requests
        var clientCheck = validateVortixTvClient(req);
        if (!clientCheck.ok) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: clientCheck.error }));
            return;
        }
        var isLoopback = isLoopbackClient(req);
        var lanAllowedPaths = ['/setup', '/remote-setup', '/lan-download', '/health', '/ping'];
        if (req.method === 'GET' && parsedUrl.pathname === '/sync-code') {
            lanAllowedPaths.push('/sync-code');
        }
        if (!isLoopback && lanAllowedPaths.indexOf(parsedUrl.pathname) === -1) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Forbidden: Route restricted to local loopback (127.0.0.1 / ::1)' }));
            return;
        }

        if (parsedUrl.pathname === '/reset_session') {
            resetAllProxySessions();
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ ok: true, status: 'session_reset', ts: Date.now() }));
            return;
        }

        if (parsedUrl.pathname === '/abort-streams') {
            var abortedLiveCount = abortAllActiveVideoStreams();
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ ok: true, aborted: abortedLiveCount, ts: Date.now() }));
            return;
        }
        if (parsedUrl.pathname === '/abort-probes') {
            var abortedProbesCount = abortActiveTrackMetaRequests();
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ ok: true, aborted: abortedProbesCount, ts: Date.now() }));
            return;
        }

        if (parsedUrl.pathname === '/backup') {
            if (req.method === 'POST') {
                var bodyParts = [];
                var backupBytes = 0;
                var backupTooLarge = false;
                var backupErrored = false;
                req.on('error', function() {
                    backupErrored = true;
                    bodyParts = [];
                });
                req.on('data', function(c) {
                    if (backupErrored || backupTooLarge) {
                        return;
                    }
                    var bChunk = Buffer.isBuffer(c) ? c : allocBufferUtf8(c);
                    backupBytes += bChunk.length;
                    if (backupBytes > 5242880) {
                        backupTooLarge = true;
                        bodyParts = [];
                        return;
                    }
                    bodyParts.push(bChunk);
                });
                req.on('end', function() {
                    if (backupErrored) {
                        return;
                    }
                    if (backupTooLarge) {
                        res.writeHead(413, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: 'Backup payload too large' }));
                        return;
                    }
                    memoryBackupJson = Buffer.concat(bodyParts).toString('utf8');
                    bodyParts = [];
                    try {
                        fs.writeFile(BACKUP_FILE_PATH, memoryBackupJson, 'utf8', function() {});
                    } catch (exWrite) {}
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'saved' }));
                });
                return;
            }
            if (req.method === 'GET') {
                if (memoryBackupJson) {
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(memoryBackupJson);
                    return;
                }
                fs.readFile(BACKUP_FILE_PATH, 'utf8', function(readErr, diskData) {
                    if (!readErr && diskData) {
                        memoryBackupJson = diskData;
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(diskData);
                    } else {
                        res.writeHead(404, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: 'No backup stored' }));
                    }
                });
                return;
            }
        }
        if (parsedUrl.pathname === '/favorites-export') {
            if (req.method === 'POST') {
                var favParts = [];
                var favBytes = 0;
                var favTooLarge = false;
                var favErrored = false;
                req.on('error', function() {
                    favErrored = true;
                    favParts = [];
                });
                req.on('data', function(c) {
                    if (favErrored || favTooLarge) {
                        return;
                    }
                    var fChunk = Buffer.isBuffer(c) ? c : allocBufferUtf8(c);
                    favBytes += fChunk.length;
                    if (favBytes > 5242880) {
                        favTooLarge = true;
                        favParts = [];
                        return;
                    }
                    favParts.push(fChunk);
                });
                req.on('end', function() {
                    if (favErrored) {
                        return;
                    }
                    if (favTooLarge) {
                        res.writeHead(413, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: 'Favorites export payload too large' }));
                        return;
                    }
                    try {
                        var favRaw = Buffer.concat(favParts).toString('utf8');
                        favParts = [];
                        var favBody = JSON.parse(favRaw || '{}');
                        var m3uStr = String(favBody.m3u || '');
                        if (!m3uStr) {
                            res.writeHead(400, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false, error: 'Missing M3U content' }));
                            return;
                        }
                        memoryFavoritesM3u = m3uStr;
                        memoryFavoritesCount = Number(favBody.count) || Math.max(0, m3uStr.split('#EXTINF:').length - 1);
                        memoryFavoritesUpdatedAt = Date.now();
                        try {
                            fs.writeFile(FAVORITES_M3U_PATH, m3uStr, 'utf8', function() {});
                        } catch (eFavWr) {}
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({
                            ok: true,
                            count: memoryFavoritesCount,
                            bytes: Buffer.byteLength(m3uStr, 'utf8'),
                            filePath: FAVORITES_M3U_PATH,
                            updatedAt: memoryFavoritesUpdatedAt
                        }));
                    } catch (eFavJson) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }));
                    }
                });
                return;
            }
            if (req.method === 'GET') {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({
                    ok: Boolean(memoryFavoritesM3u),
                    count: memoryFavoritesCount,
                    updatedAt: memoryFavoritesUpdatedAt,
                    filePath: FAVORITES_M3U_PATH,
                    m3u: memoryFavoritesM3u
                }));
                return;
            }
        }
        if (parsedUrl.pathname === '/catalog-cache') {
            var profKey = String((parsedUrl.query && parsedUrl.query.profile) || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
            var cacheFilePath = path.join(CATALOG_CACHE_DIR, 'vortixtv_catalog_' + profKey + '.json');
            if (parsedUrl.query && parsedUrl.query.action === 'delete') {
                var delMac = String(parsedUrl.query.mac || '').trim().toUpperCase();
                if (delMac) {
                    var ckKeys = Object.keys(cookieJar);
                    for (var cki = 0; cki < ckKeys.length; cki++) {
                        if (ckKeys[cki].indexOf('|' + delMac) !== -1) {
                            delete cookieJar[ckKeys[cki]];
                        }
                    }
                    var epKeys = Object.keys(endpointCache);
                    for (var epi = 0; epi < epKeys.length; epi++) {
                        if (epKeys[epi].indexOf('|' + delMac) !== -1) {
                            delete endpointCache[epKeys[epi]];
                        }
                    }
                }
                fs.unlink(cacheFilePath, function() {
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'deleted', profile: profKey }));
                });
                return;
            }
            if (req.method === 'POST') {
                var catParts = [];
                var totalBytes = 0;
                var tooLarge = false;
                var catErrored = false;
                req.on('error', function() {
                    catErrored = true;
                    catParts = [];
                });
                req.on('data', function(c) {
                    if (catErrored || tooLarge) {
                        return;
                    }
                    var buf = Buffer.isBuffer(c) ? c : allocBufferUtf8(c);
                    totalBytes += buf.length;
                    if (totalBytes > 26214400) {
                        tooLarge = true;
                        catParts = [];
                        return;
                    }
                    catParts.push(buf);
                });
                req.on('end', function() {
                    if (catErrored) {
                        return;
                    }
                    if (tooLarge) {
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'skipped_large_catalog', bytes: totalBytes }));
                        return;
                    }
                    var rawBuffer = Buffer.concat(catParts);
                    catParts = [];
                    try {
                        fs.writeFile(cacheFilePath, rawBuffer, function() {});
                    } catch (eDisk) {}
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'cached', bytes: rawBuffer.length }));
                });
                return;
            }
            if (req.method === 'GET') {
                fs.readFile(cacheFilePath, function(readErr, rawBuf) {
                    if (readErr || !rawBuf || rawBuf.length === 0) {
                        res.writeHead(404, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: 'No catalog cache' }));
                        return;
                    }
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(rawBuf);
                });
                return;
            }
        }
        if (parsedUrl.pathname === '/ts-hls') {
            handleTsHlsRequest(parsedUrl, req, res);
            return;
        }
        if (parsedUrl.pathname === '/stream' && parsedUrl.query && parsedUrl.query.url) {
            proxyVideoStream(parsedUrl.query.url, req, res, 5);
            return;
        }
        if (parsedUrl.pathname === '/dash-proxy' && ((parsedUrl.query && parsedUrl.query.url) || req.headers['x-target-url'])) {
            var dashTarget = String((parsedUrl.query && parsedUrl.query.url) || req.headers['x-target-url'] || '').trim();
            var dashHdrs = {};
            if (parsedUrl.query && parsedUrl.query.hdrs) {
                try {
                    var parsedHdrsQ = JSON.parse(String(parsedUrl.query.hdrs));
                    if (parsedHdrsQ && typeof parsedHdrsQ === 'object') {
                        dashHdrs = parsedHdrsQ;
                    }
                } catch (eHq) {}
            }
            if (req.headers['x-proxy-headers']) {
                try {
                    var parsedHdrsH = JSON.parse(String(req.headers['x-proxy-headers']));
                    if (parsedHdrsH && typeof parsedHdrsH === 'object') {
                        var phk = Object.keys(parsedHdrsH);
                        for (var phi = 0; phi < phk.length; phi++) {
                            dashHdrs[phk[phi]] = parsedHdrsH[phk[phi]];
                        }
                    }
                } catch (eHh) {}
            }
            if (parsedUrl.query && parsedUrl.query.ua) dashHdrs['User-Agent'] = String(parsedUrl.query.ua);
            if (parsedUrl.query && parsedUrl.query.ref) dashHdrs.Referer = String(parsedUrl.query.ref);
            if (parsedUrl.query && parsedUrl.query.orig) dashHdrs.Origin = String(parsedUrl.query.orig);
            if (parsedUrl.query && parsedUrl.query.cookie) dashHdrs.Cookie = String(parsedUrl.query.cookie);
            if (req.headers['x-proxy-ua']) dashHdrs['User-Agent'] = String(req.headers['x-proxy-ua']);
            if (req.headers['x-proxy-referer']) dashHdrs.Referer = String(req.headers['x-proxy-referer']);
            if (req.headers['x-proxy-origin']) dashHdrs.Origin = String(req.headers['x-proxy-origin']);
            if (req.headers['x-proxy-cookie']) dashHdrs.Cookie = String(req.headers['x-proxy-cookie']);
            proxyDashAndDrmRequest(dashTarget, dashHdrs, req, res, 5);
            return;
        }

        if (parsedUrl.pathname === '/cookie-refresh') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Loopback only' }));
                return;
            }
            if (req.method === 'GET') {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify(getCookieRefreshStatus()));
                return;
            }
            if (req.method === 'POST') {
                var crChunks = [];
                var crBytes = 0;
                var crTooLarge = false;
                req.on('data', function(chunk) {
                    var cBuf = Buffer.isBuffer(chunk) ? chunk : allocBufferUtf8(chunk);
                    crBytes += cBuf.length;
                    if (crBytes <= 16384) {
                        crChunks.push(cBuf);
                    } else {
                        crTooLarge = true;
                    }
                });
                req.on('end', function() {
                    if (crTooLarge) {
                        res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                        res.end(JSON.stringify({ error: 'Payload too large' }));
                        return;
                    }
                    var body = {};
                    try {
                        var rawBody = Buffer.concat(crChunks).toString('utf8').trim();
                        body = rawBody ? JSON.parse(rawBody) : {};
                    } catch (eCrJson) {
                        res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                        res.end(JSON.stringify({ error: 'Invalid JSON body' }));
                        return;
                    }
                    var action = String((body && body.action) || 'status').trim().toLowerCase();
                    if (action === 'start') {
                        var startedStatus = startCookieRefreshSession(body);
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify(startedStatus));
                        return;
                    }
                    if (action === 'stop') {
                        stopCookieRefreshSession();
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify(getCookieRefreshStatus()));
                        return;
                    }
                    if (action === 'clear') {
                        clearProxyCookieAndVariantCaches(body && body.host ? String(body.host) : '');
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, cleared: true, status: getCookieRefreshStatus() }));
                        return;
                    }
                    if (action === 'probe') {
                        var sendProbeRes = function(pErr, pRes) {
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({
                                ok: Boolean(!pErr && pRes && pRes.ok),
                                refreshed: Boolean(!pErr && pRes && pRes.refreshed),
                                source: (pRes && pRes.source) || 'none',
                                statusCode: (pRes && pRes.statusCode) || 0,
                                cookieCount: (pRes && pRes.cookieCount) || 0,
                                updatedCookie: (pRes && pRes.cookie) || '',
                                updatedAuthQuery: (pRes && pRes.authQuery) || '',
                                updatedStreamUrl: (pRes && pRes.finalUrl) || '',
                                error: pErr ? pErr.message : ((pRes && pRes.error) || ''),
                                status: getCookieRefreshStatus()
                            }));
                        };
                        if ((!activeCookieRefreshSession || activeCookieRefreshSession.stopped) && body && body.streamUrl && /^https?:\/\//i.test(String(body.streamUrl))) {
                            probeCdnCookiesForStream({
                                streamUrl: String(body.streamUrl).trim(),
                                headers: {
                                    ua: sanitizeHeaderValue(body.ua || ''),
                                    referer: sanitizeHeaderValue(body.referer || ''),
                                    origin: sanitizeHeaderValue(body.origin || ''),
                                    cookie: sanitizeHeaderValue(body.cookie || '')
                                },
                                playlistUrl: (body.playlistUrl && /^https?:\/\//i.test(String(body.playlistUrl))) ? String(body.playlistUrl).trim() : '',
                                channelName: String(body.channelName || '').trim().slice(0, 200),
                                channelId: String(body.channelId || '').trim().slice(0, 200),
                                mac: String(body.mac || lastActiveMac || '').trim().toUpperCase()
                            }, sendProbeRes);
                            return;
                        }
                        triggerCoalescedCookieRefresh('manual', sendProbeRes);
                        return;
                    }
                    res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                    res.end(JSON.stringify({ error: 'Unsupported action' }));
                });
                return;
            }
            res.writeHead(405, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({ error: 'Method not allowed' }));
            return;
        }

        if (parsedUrl.pathname === '/hls-variants') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Loopback only' }));
                return;
            }
            var targetHlsUrl = String((parsedUrl.query && parsedUrl.query.url) || '').trim();
            if (!targetHlsUrl || !/^https?:\/\//i.test(targetHlsUrl)) {
                res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                res.end(JSON.stringify({ ok: false, variants: [], error: 'Missing url' }));
                return;
            }
            var cachedVars = getCachedHlsMasterVariants(targetHlsUrl);
            if (cachedVars && cachedVars.length > 0 && parsedUrl.query.refresh !== '1') {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: true, cached: true, variants: cachedVars }));
                return;
            }
            if (parsedUrl.query.fetch === '1') {
                fetchHlsMasterVariantsUpstream(targetHlsUrl, {
                    ua: parsedUrl.query.ua || '',
                    referer: parsedUrl.query.referer || '',
                    origin: parsedUrl.query.origin || '',
                    cookie: parsedUrl.query.cookie || ''
                }, function(vErr, fetchedVars) {
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({
                        ok: Boolean(!vErr && fetchedVars && fetchedVars.length > 0),
                        cached: false,
                        variants: fetchedVars || [],
                        error: vErr ? vErr.message : ''
                    }));
                });
                return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ ok: true, cached: false, variants: [] }));
            return;
        }

        if (parsedUrl.pathname === '/stream-diag') {
            var hasQueryUrl = Boolean(parsedUrl.query && parsedUrl.query.url);
            var diagKey = hasQueryUrl ? getStreamKey(parsedUrl.query.url) : latestStreamTelemetryKey;
            var existingEntry = diagKey ? (streamTelemetryMap[diagKey] || null) : null;
            var wantsActiveProbe = Boolean(hasQueryUrl && parsedUrl.query.probe === '1' && (!existingEntry || !existingEntry.httpStatus || !existingEntry.active));
            var customProbeHeaders = {
                ua: (parsedUrl.query && parsedUrl.query.ua) ? String(parsedUrl.query.ua) : '',
                referer: (parsedUrl.query && parsedUrl.query.referer) ? String(parsedUrl.query.referer) : '',
                cookie: (parsedUrl.query && parsedUrl.query.cookie) ? String(parsedUrl.query.cookie) : '',
                origin: (parsedUrl.query && parsedUrl.query.origin) ? String(parsedUrl.query.origin) : ''
            };
            var sendDiagResponse = function(tEntry) {
                var diagVerdict = computeStreamDiagnosticVerdict(tEntry);
                var payload = {
                    url: tEntry ? tEntry.url : ((parsedUrl.query && parsedUrl.query.url) || ''),
                    httpStatus: tEntry ? tEntry.httpStatus : 0,
                    startTs: tEntry ? tEntry.startTs : 0,
                    ttfbMs: tEntry ? tEntry.ttfbMs : null,
                    elapsedMs: tEntry ? Math.max(0, Date.now() - tEntry.startTs) : 0,
                    totalBytes: tEntry ? tEntry.totalBytes : 0,
                    kbps: tEntry ? tEntry.kbps : 0,
                    kBps: tEntry ? Math.round(tEntry.kbps / 8) : 0,
                    contentType: tEntry ? (tEntry.contentType || '') : '',
                    detectedFormat: tEntry ? (tEntry.detectedFormat || '') : '',
                    isPlaylist: tEntry ? Boolean(tEntry.isPlaylist) : false,
                    isHtmlError: tEntry ? Boolean(tEntry.isHtmlError) : false,
                    videoCodec: tEntry ? tEntry.videoCodec : '',
                    audioCodec: tEntry ? tEntry.audioCodec : '',
                    isTranscoding: false,
                    vTranscode: false,
                    hasFfmpeg: false,
                    active: tEntry ? tEntry.active : false,
                    verdict: diagVerdict
                };
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify(payload));
            };
            if (wantsActiveProbe) {
                probeUpstreamStream(parsedUrl.query.url, 3, sendDiagResponse, null, customProbeHeaders);
                return;
            }
            sendDiagResponse(existingEntry);
            return;
        }

        if (parsedUrl.pathname === '/speed-diag') {
            var diagPortalUrl = (parsedUrl.query && parsedUrl.query.portalUrl) ? String(parsedUrl.query.portalUrl).trim() : '';
            var diagOut = {
                ok: true,
                portalLatencyMs: null,
                portalStatus: 0,
                portalError: '',
                downloadMbps: null,
                peakMbps: null,
                streamsUsed: 0,
                downloadBytes: 0,
                downloadElapsedMs: 0,
                serverName: '',
                testedAt: Date.now()
            };
            var pendingTasks = 1;
            var responded = false;
            function finishDiagTask() {
                pendingTasks--;
                if (pendingTasks <= 0 && !responded) {
                    responded = true;
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify(diagOut));
                }
            }
            // Task 1: Multi-stream parallel sustained throughput test (4 parallel keep-alive HTTPS streams, 3.5s continuous saturation)
            // Eliminates TCP slow-start, single-socket TLS caps, and straggler tails so 200+ Mbps TV Wi-Fi connections measure accurately.
            (function runParallelBandwidthTest() {
                var TARGETS = [
                    { name: 'Cloudflare CDN', hostname: 'speed.cloudflare.com', port: 443, path: '/__down?bytes=26214400', perStreamCap: 26214400 },
                    { name: 'OVH Proof CDN', hostname: 'proof.ovh.net', port: 443, path: '/files/10Mb.dat', perStreamCap: 10485760 }
                ];
                var PARALLEL_STREAMS = 4;
                var MAX_TOTAL_BYTES = 125829120; // 120 MB cap (~4.8s at 200 Mbps, ~1.9s at 500 Mbps)
                var MAX_TEST_MS = 3500;

                function runAgainstTarget(targetIdx) {
                    var target = TARGETS[targetIdx];
                    if (!target) {
                        finishDiagTask();
                        return;
                    }
                    var testDone = false;
                    var firstDataTs = 0;
                    var testStartTs = Date.now();
                    var totalBytes = 0;
                    var startedStreams = 0;
                    var failedStreams = 0;
                    var activeReqs = [];
                    var activeResList = [];
                    var samples = [];
                    var lastSampleTs = 0;

                    function abortAllStreams() {
                        for (var ai = 0; ai < activeReqs.length; ai++) {
                            try { activeReqs[ai].abort(); } catch (eAb1) {}
                        }
                        for (var ri = 0; ri < activeResList.length; ri++) {
                            try { activeResList[ri].destroy(); } catch (eAb2) {}
                        }
                        activeReqs = [];
                        activeResList = [];
                    }

                    function finalizeTarget(allowFallback) {
                        if (testDone) {
                            return;
                        }
                        testDone = true;
                        clearTimeout(hardTimer);
                        abortAllStreams();
                        var endTs = Date.now();
                        var elMs = Math.max(25, endTs - (firstDataTs || testStartTs));
                        if (firstDataTs && totalBytes > 0) {
                            samples.push({ t: endTs, b: totalBytes });
                        }
                        if (totalBytes < 65536 && allowFallback && (targetIdx + 1) < TARGETS.length) {
                            runAgainstTarget(targetIdx + 1);
                            return;
                        }
                        diagOut.downloadBytes = totalBytes;
                        diagOut.downloadElapsedMs = elMs;
                        diagOut.streamsUsed = Math.min(PARALLEL_STREAMS, startedStreams);
                        diagOut.serverName = target.name;
                        if (totalBytes > 4096) {
                            var spdStats = computeSustainedSpeedMbps(samples, 350, totalBytes, elMs);
                            diagOut.downloadMbps = spdStats.sustainedMbps;
                            diagOut.peakMbps = spdStats.peakMbps;
                        }
                        finishDiagTask();
                    }

                    var hardTimer = setTimeout(function() {
                        finalizeTarget(true);
                    }, MAX_TEST_MS);

                    function onStreamFailed() {
                        failedStreams++;
                        if (failedStreams >= PARALLEL_STREAMS) {
                            finalizeTarget(true);
                        }
                    }

                    function spawnWorker(slotIdx) {
                        if (testDone) return;
                        var streamClosed = false;
                        var streamBytes = 0;
                        var gotHealthyResponse = false;
                        function markDone(shouldRespawn) {
                            if (streamClosed) return;
                            streamClosed = true;
                            if (shouldRespawn && !testDone && totalBytes < MAX_TOTAL_BYTES) {
                                // Keep all 4 slots saturated on warm keep-alive sockets until test timer or byte cap finishes
                                spawnWorker(slotIdx);
                            } else if (!gotHealthyResponse) {
                                onStreamFailed();
                            }
                        }
                        try {
                            var reqOne = https.request({
                                hostname: target.hostname,
                                port: target.port,
                                path: target.path,
                                method: 'GET',
                                agent: httpsAgent,
                                rejectUnauthorized: false,
                                headers: {
                                    'User-Agent': VLC_UA,
                                    'Accept': '*/*',
                                    'Accept-Encoding': 'identity',
                                    'Connection': 'keep-alive'
                                }
                            }, function(resOne) {
                                if (testDone) {
                                    try { resOne.destroy(); } catch (eLate) {}
                                    return;
                                }
                                activeResList.push(resOne);
                                if (resOne.statusCode >= 400) {
                                    try { resOne.resume(); } catch (eResErr) {}
                                    markDone(false);
                                    return;
                                }
                                gotHealthyResponse = true;
                                startedStreams++;
                                resOne.on('data', function(chunk) {
                                    if (testDone) {
                                        try { resOne.destroy(); } catch (eStop) {}
                                        return;
                                    }
                                    var nowTs = Date.now();
                                    if (!firstDataTs) {
                                        firstDataTs = nowTs;
                                        lastSampleTs = nowTs;
                                        samples.push({ t: nowTs, b: 0 });
                                    }
                                    var cLen = chunk ? chunk.length : 0;
                                    streamBytes += cLen;
                                    totalBytes += cLen;
                                    if ((nowTs - lastSampleTs) >= 100) {
                                        lastSampleTs = nowTs;
                                        samples.push({ t: nowTs, b: totalBytes });
                                    }
                                    if (totalBytes >= MAX_TOTAL_BYTES) {
                                        finalizeTarget(false);
                                        return;
                                    }
                                    if (streamBytes >= target.perStreamCap) {
                                        try { resOne.destroy(); } catch (eCap) {}
                                        markDone(true);
                                    }
                                });
                                resOne.on('end', function() { markDone(streamBytes > 0); });
                                resOne.on('close', function() { markDone(false); });
                                resOne.on('error', function() { markDone(false); });
                            });
                            activeReqs.push(reqOne);
                            reqOne.on('socket', function(sock) {
                                if (sock && typeof sock.setNoDelay === 'function') {
                                    try { sock.setNoDelay(true); } catch (eSpNd) {}
                                }
                            });
                            reqOne.on('error', function() { markDone(false); });
                            reqOne.end();
                        } catch (eSpawn) {
                            markDone(false);
                        }
                    }

                    for (var si = 0; si < PARALLEL_STREAMS; si++) {
                        spawnWorker(si);
                    }
                }

                runAgainstTarget(0);
            })();
            // Task 2: Optional SSRF-safe IPTV portal TTFB ping
            if (diagPortalUrl && /^https?:\/\//i.test(diagPortalUrl)) {
                pendingTasks++;
                validateSafeUpstreamUrl(diagPortalUrl, function(ssrfErr, safeTarget) {
                    if (ssrfErr || !safeTarget) {
                        diagOut.portalError = 'Blocked or invalid portal URL';
                        finishDiagTask();
                        return;
                    }
                    var pDone = false;
                    var pStart = Date.now();
                    var pReq = null;
                    var pTimer = setTimeout(function() {
                        if (!pDone) {
                            pDone = true;
                            try { if (pReq) pReq.abort(); } catch (ePa) {}
                            diagOut.portalError = 'Portal timeout (>4s)';
                            finishDiagTask();
                        }
                    }, 4000);
                    try {
                        var pClient = safeTarget.protocol === 'https:' ? https : http;
                        pReq = pClient.request({
                            hostname: safeTarget.resolvedIp || safeTarget.hostname,
                            port: safeTarget.port || (safeTarget.protocol === 'https:' ? 443 : 80),
                            path: safeTarget.path || '/',
                            method: 'HEAD',
                            headers: { 'Host': safeTarget.host, 'User-Agent': MAG_UA, 'Connection': 'close' },
                            servername: safeTarget.protocol === 'https:' ? safeTarget.hostname : undefined,
                            rejectUnauthorized: false
                        }, function(pRes) {
                            if (pDone) return;
                            pDone = true;
                            clearTimeout(pTimer);
                            diagOut.portalLatencyMs = Math.max(1, Date.now() - pStart);
                            diagOut.portalStatus = pRes.statusCode || 0;
                            try { pRes.resume(); } catch (ePr) {}
                            finishDiagTask();
                        });
                        pReq.on('error', function(err) {
                            if (pDone) return;
                            pDone = true;
                            clearTimeout(pTimer);
                            diagOut.portalError = String((err && err.message) || 'Unreachable');
                            finishDiagTask();
                        });
                        pReq.end();
                    } catch (ePrq) {
                        if (!pDone) {
                            pDone = true;
                            clearTimeout(pTimer);
                            diagOut.portalError = 'Portal probe error';
                            finishDiagTask();
                        }
                    }
                });
            }
            return;
        }

        if (parsedUrl.pathname === '/lan-info') {
            var detectedIp = getLocalLanIp();
            var setupEndpoint = 'http://' + detectedIp + ':' + activeListenPort + '/setup';
            if (isLoopback && parsedUrl.query && parsedUrl.query.pin && /^\d{4}$/.test(String(parsedUrl.query.pin))) {
                currentPairingPin = String(parsedUrl.query.pin);
                globalPinFailures = 0;
            }
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({
                ip: detectedIp,
                port: activeListenPort,
                url: setupEndpoint,
                setupUrl: setupEndpoint,
                pin: currentPairingPin,
                pairingPin: currentPairingPin
            }));
            return;
        }

        if (parsedUrl.pathname === '/setup' && (req.method === 'GET' || req.method === 'HEAD')) {
            try {
                var hostHdr = req.headers.host || (getLocalLanIp() + ':' + activeListenPort);
                var htmlBody = buildRemoteSetupHtml('http://' + hostHdr + '/setup');
                var htmlBuf = allocBufferUtf8(htmlBody);
                res.writeHead(200, {
                    'Content-Type': 'text/html; charset=utf-8',
                    'Content-Length': String(htmlBuf.length),
                    'Cache-Control': 'no-store'
                });
                res.end(req.method === 'HEAD' ? '' : htmlBuf);
            } catch (eSetup) {
                res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
                res.end('Setup page error: ' + String((eSetup && eSetup.message) || eSetup));
            }
            return;
        }

        if (parsedUrl.pathname === '/lan-download' && (req.method === 'GET' || req.method === 'HEAD')) {
            var isHeadDownload = req.method === 'HEAD';
            var dlIp = (req.socket && req.socket.remoteAddress) || 'unknown';
            var dlPin = String(req.headers['x-vortix-pin'] || (parsedUrl.query && parsedUrl.query.pin) || '').trim();
            var dlPinRes = verifyLanPairingPin(dlIp, dlPin);
            if (!dlPinRes.valid) {
                res.writeHead(dlPinRes.locked ? 429 : 403, {
                    'Content-Type': 'application/json',
                    'Cache-Control': 'no-store',
                    'Connection': 'close'
                });
                res.end(isHeadDownload ? '' : JSON.stringify({
                    ok: false,
                    error: dlPinRes.error,
                    locked: dlPinRes.locked,
                    rotated: dlPinRes.rotated,
                    retryAfterSec: dlPinRes.retryAfterSec
                }));
                return;
            }
            var dlType = String((parsedUrl.query && parsedUrl.query.type) || '').toLowerCase();
            var forceAttachmentStream = String((parsedUrl.query && parsedUrl.query.dl) || '') === '1';
            if (dlType === 'favorites') {
                var sendFavoritesDownload = function(favTextVal) {
                    if (!favTextVal) {
                        res.writeHead(404, {
                            'Content-Type': 'application/json',
                            'Cache-Control': 'no-store',
                            'Connection': 'close'
                        });
                        res.end(isHeadDownload ? '' : JSON.stringify({ ok: false, error: 'No Favorites exported from TV yet. Open Favorites on TV to export.' }));
                        return;
                    }
                    var favBuf = allocBufferUtf8(favTextVal);
                    var favHeaders = {
                        'Content-Type': forceAttachmentStream ? 'application/octet-stream' : 'audio/x-mpegurl; charset=utf-8',
                        'Content-Length': String(favBuf.length),
                        'X-Content-Type-Options': 'nosniff',
                        'Cache-Control': 'no-store'
                    };
                    if (forceAttachmentStream) {
                        favHeaders['Content-Disposition'] = 'attachment; filename="vortixtv-favorites.m3u"';
                    }
                    res.writeHead(200, favHeaders);
                    res.end(isHeadDownload ? '' : favBuf);
                };
                if (memoryFavoritesM3u) {
                    sendFavoritesDownload(memoryFavoritesM3u);
                } else {
                    fs.readFile(FAVORITES_M3U_PATH, 'utf8', function(favRdErr, diskFav) {
                        var resolvedFav = (!favRdErr && diskFav) ? diskFav : '';
                        if (resolvedFav) {
                            memoryFavoritesM3u = resolvedFav;
                        }
                        sendFavoritesDownload(resolvedFav);
                    });
                }
                return;
            }
            if (dlType === 'backup') {
                var sendBackupDownload = function(bkTextVal) {
                    if (!bkTextVal || bkTextVal === '{}') {
                        res.writeHead(404, {
                            'Content-Type': 'application/json',
                            'Cache-Control': 'no-store',
                            'Connection': 'close'
                        });
                        res.end(isHeadDownload ? '' : JSON.stringify({ ok: false, error: 'No TV configuration backup stored yet. On your TV, open Settings -> System & Remote -> Export Backup first.' }));
                        return;
                    }
                    var bkDate = new Date().toISOString().slice(0, 10);
                    var bkBuf = allocBufferUtf8(bkTextVal);
                    var bkHeaders = {
                        'Content-Type': forceAttachmentStream ? 'application/octet-stream' : 'application/json; charset=utf-8',
                        'Content-Length': String(bkBuf.length),
                        'X-Content-Type-Options': 'nosniff',
                        'Cache-Control': 'no-store'
                    };
                    if (forceAttachmentStream) {
                        bkHeaders['Content-Disposition'] = 'attachment; filename="vortixtv-backup-' + bkDate + '.json"';
                    }
                    res.writeHead(200, bkHeaders);
                    res.end(isHeadDownload ? '' : bkBuf);
                };
                if (memoryBackupJson && memoryBackupJson !== '{}') {
                    sendBackupDownload(memoryBackupJson);
                } else {
                    fs.readFile(BACKUP_FILE_PATH, 'utf8', function(bkRdErr, diskBk) {
                        var resolvedBk = (!bkRdErr && diskBk) ? diskBk : '';
                        if (resolvedBk) {
                            memoryBackupJson = resolvedBk;
                        }
                        sendBackupDownload(resolvedBk);
                    });
                }
                return;
            }
            if (dlType === 'dvr') {
                var reqDvrFile = sanitizeDvrFileName(parsedUrl.query && parsedUrl.query.file);
                if (!reqDvrFile) {
                    res.writeHead(400, {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-store',
                        'Connection': 'close'
                    });
                    res.end(isHeadDownload ? '' : JSON.stringify({ ok: false, error: 'Invalid DVR file name' }));
                    return;
                }
                var dvrFileFull = path.join(DVR_DIR, reqDvrFile);
                fs.stat(dvrFileFull, function(stErr, st) {
                    if (stErr || !st || !st.isFile()) {
                        res.writeHead(404, {
                            'Content-Type': 'application/json',
                            'Cache-Control': 'no-store',
                            'Connection': 'close'
                        });
                        res.end(isHeadDownload ? '' : JSON.stringify({ ok: false, error: 'DVR clip not found' }));
                        return;
                    }
                    var dvrHeaders = {
                        'Content-Type': forceAttachmentStream ? 'application/octet-stream' : 'video/mp2t',
                        'Content-Length': String(st.size || 0),
                        'X-Content-Type-Options': 'nosniff',
                        'Cache-Control': 'no-store'
                    };
                    if (forceAttachmentStream) {
                        dvrHeaders['Content-Disposition'] = 'attachment; filename="' + reqDvrFile + '"';
                    }
                    res.writeHead(200, dvrHeaders);
                    if (isHeadDownload) {
                        res.end('');
                    } else {
                        pipeFileStreamSafely(dvrFileFull, null, res);
                    }
                });
                return;
            }
            res.writeHead(400, { 'Content-Type': 'application/json', 'Connection': 'close' });
            res.end(isHeadDownload ? '' : JSON.stringify({ ok: false, error: 'Unsupported download type' }));
            return;
        }

        if (parsedUrl.pathname === '/remote-setup') {
            if (req.method === 'POST') {
                var hdrPin = String(req.headers['x-vortix-pin'] || '').trim();
                var rsClientIp = (req.socket && req.socket.remoteAddress) || 'unknown';
                var hdrPinVerified = false;
                var hdrPinFailRes = null;
                if (hdrPin) {
                    var hdrWaitSec = isLanIpLocked(rsClientIp);
                    if (hdrWaitSec > 0) {
                        res.writeHead(429, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({
                            ok: false,
                            error: 'Too many failed attempts. Locked out for ' + hdrWaitSec + 's.',
                            locked: true,
                            rotated: false,
                            retryAfterSec: hdrWaitSec
                        }));
                        return;
                    }
                    var hdrRes = verifyLanPairingPin(rsClientIp, hdrPin);
                    if (hdrRes.valid) {
                        hdrPinVerified = true;
                    } else {
                        hdrPinFailRes = hdrRes;
                    }
                }
                var maxRsBytes = hdrPinVerified ? 26214400 : 5242880;
                var rsParts = [];
                var rsBytes = 0;
                var rsTooLarge = false;
                var rsErrored = false;
                req.on('error', function() {
                    rsErrored = true;
                    rsParts = [];
                });
                req.on('data', function(chunk) {
                    if (rsErrored || rsTooLarge) {
                        return;
                    }
                    var rChunk = Buffer.isBuffer(chunk) ? chunk : allocBufferUtf8(chunk);
                    rsBytes += rChunk.length;
                    if (rsBytes > maxRsBytes) {
                        rsTooLarge = true;
                        rsParts = [];
                        return;
                    }
                    rsParts.push(rChunk);
                });
                req.on('end', function() {
                    if (rsErrored) {
                        return;
                    }
                    if (rsTooLarge) {
                        res.writeHead(413, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: 'Payload too large' }));
                        return;
                    }
                    try {
                        var bodyText = Buffer.concat(rsParts).toString('utf8');
                        rsParts = [];
                        var parsedCfg = JSON.parse(bodyText || '{}');
                        var clientIp = (req.socket && req.socket.remoteAddress) || 'unknown';
                        var bodyPin = String(parsedCfg.pin || '').trim();
                        if (!hdrPinVerified) {
                            var pinRes = (hdrPinFailRes && (!bodyPin || bodyPin === hdrPin)) ?
                                hdrPinFailRes :
                                verifyLanPairingPin(clientIp, bodyPin || hdrPin);
                            if (!pinRes.valid) {
                                res.writeHead(pinRes.locked ? 429 : 403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                                res.end(JSON.stringify({
                                    ok: false,
                                    error: pinRes.error,
                                    locked: pinRes.locked,
                                    rotated: pinRes.rotated,
                                    retryAfterSec: pinRes.retryAfterSec
                                }));
                                return;
                            }
                        }
                        if (parsedCfg.action === 'verify_pin') {
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({ ok: true, paired: true, ts: Date.now() }));
                            return;
                        }
                        if (parsedCfg.action === 'remote_state') {
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({ ok: true, state: tvRemoteStateSnapshot }));
                            return;
                        }
                        if (parsedCfg.action === 'remote_cmd') {
                            var validatedLanCmd = validateLanRemoteCommand(parsedCfg.cmd || parsedCfg);
                            if (!validatedLanCmd.ok) {
                                res.writeHead(400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                                res.end(JSON.stringify({ ok: false, error: validatedLanCmd.error }));
                                return;
                            }
                            pruneExpiredRemoteControlCommands(Date.now());
                            while (pendingRemoteControlCommands.length >= REMOTE_CONTROL_MAX_QUEUE) {
                                pendingRemoteControlCommands.shift();
                            }
                            pendingRemoteControlCommands.push(validatedLanCmd.command);
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({ ok: true, queued: pendingRemoteControlCommands.length, command: validatedLanCmd.command }));
                            return;
                        }
                        if (parsedCfg.action === 'save_integrations') {
                            pendingRemoteIntegrations = {
                                ts: Date.now(),
                                tmdbApiKey: String(parsedCfg.tmdbApiKey || '').trim().slice(0, 256),
                                traktUser: String(parsedCfg.traktUser || '').trim().slice(0, 128),
                                traktToken: String(parsedCfg.traktToken || '').trim().slice(0, 512),
                                openSubApiKey: String(parsedCfg.openSubApiKey || '').trim().slice(0, 256),
                                openSubUser: String(parsedCfg.openSubUser || '').trim().slice(0, 128),
                                openSubPass: String(parsedCfg.openSubPass || '').slice(0, 256)
                            };
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({ ok: true, ts: pendingRemoteIntegrations.ts }));
                            return;
                        }
                        if (parsedCfg.action === 'push_sync_code') {
                            var pushPayload = String(parsedCfg.payload || '').trim().slice(0, 2097152);
                            var pushCode = String(parsedCfg.code || '').replace(/[^0-9]/g, '').slice(0, 6);
                            if (!pushPayload && pushCode && lanSyncCodeStore[pushCode]) {
                                pushPayload = lanSyncCodeStore[pushCode].payload;
                            }
                            if (!pushPayload) {
                                res.writeHead(400, { 'Content-Type': 'application/json' });
                                res.end(JSON.stringify({ ok: false, error: 'Missing sync payload or valid 6-digit code' }));
                                return;
                            }
                            if (!pushCode || pushCode.length !== 6) {
                                pushCode = generateLanSyncCode();
                            }
                            pruneLanSyncCodeStore();
                            lanSyncCodeStore[pushCode] = { payload: pushPayload, ts: Date.now() };
                            pendingRemoteSyncCode = { ts: Date.now(), code: pushCode, payload: pushPayload };
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({ ok: true, code: pushCode, ts: pendingRemoteSyncCode.ts }));
                            return;
                        }
                        if (parsedCfg.action === 'pull_sync_code') {
                            var reqSyncCode = String(parsedCfg.code || '').replace(/[^0-9]/g, '').slice(0, 6);
                            var pulledEntry = reqSyncCode ? lanSyncCodeStore[reqSyncCode] : null;
                            if (!pulledEntry && latestTvSyncCodePayload) {
                                var genCode = generateLanSyncCode();
                                pruneLanSyncCodeStore();
                                lanSyncCodeStore[genCode] = { payload: latestTvSyncCodePayload, ts: Date.now() };
                                pulledEntry = lanSyncCodeStore[genCode];
                                reqSyncCode = genCode;
                            }
                            if (!pulledEntry) {
                                res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                                res.end(JSON.stringify({ ok: false, error: 'No sync code available. Generate one on TV Settings first.' }));
                                return;
                            }
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({ ok: true, code: reqSyncCode, payload: pulledEntry.payload }));
                            return;
                        }
                        if (parsedCfg.action === 'export_backup') {
                            var sendExportBackupResp = function(rawBk) {
                                var bkPayload = rawBk || '{}';
                                var bkSummary = validateBackupPayload(bkPayload);
                                var expBuf = allocBufferUtf8(JSON.stringify({
                                    ok: true,
                                    hasBackup: Boolean(bkSummary.ok),
                                    summary: bkSummary.ok ? bkSummary.summary : { profileCount: 0, storageKeys: 0 },
                                    backup: bkPayload
                                }));
                                res.writeHead(200, {
                                    'Content-Type': 'application/json; charset=utf-8',
                                    'Content-Length': String(expBuf.length),
                                    'Cache-Control': 'no-store'
                                });
                                res.end(expBuf);
                            };
                            if (memoryBackupJson && memoryBackupJson !== '{}') {
                                sendExportBackupResp(memoryBackupJson);
                            } else {
                                fs.readFile(BACKUP_FILE_PATH, 'utf8', function(expBkErr, diskExpBk) {
                                    var resolvedExpBk = (!expBkErr && diskExpBk) ? diskExpBk : '';
                                    if (resolvedExpBk) {
                                        memoryBackupJson = resolvedExpBk;
                                    }
                                    sendExportBackupResp(resolvedExpBk);
                                });
                            }
                            return;
                        }
                        if (parsedCfg.action === 'import_backup') {
                            var bkCheck = validateBackupPayload(parsedCfg.backup);
                            if (!bkCheck.ok) {
                                res.writeHead(400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                                res.end(JSON.stringify({ ok: false, error: bkCheck.error }));
                                return;
                            }
                            memoryBackupJson = bkCheck.jsonStr;
                            pendingRemoteRestoreJson = { ts: Date.now(), backup: bkCheck.jsonStr };
                            try {
                                fs.writeFile(BACKUP_FILE_PATH, memoryBackupJson, 'utf8', function() {});
                            } catch (eBw) {}
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({
                                ok: true,
                                restored: true,
                                summary: bkCheck.summary,
                                ts: Date.now()
                            }));
                            return;
                        }
                        if (parsedCfg.action === 'list_dvr') {
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({
                                ok: true,
                                recordings: listDvrRecordingsSync(),
                                active: Boolean(activeRecordingSession && activeRecordingSession.active)
                            }));
                            return;
                        }
                        if (parsedCfg.action === 'delete_dvr') {
                            var delLanFile = sanitizeDvrFileName(parsedCfg.fileName);
                            if (!delLanFile) {
                                res.writeHead(400, { 'Content-Type': 'application/json' });
                                res.end(JSON.stringify({ ok: false, error: 'Invalid DVR file name' }));
                                return;
                            }
                            if (activeRecordingSession && activeRecordingSession.active && activeRecordingSession.fileName === delLanFile) {
                                stopActiveRecordingSession();
                            }
                            fs.unlink(path.join(DVR_DIR, delLanFile), function(eLanDel) {
                                if (eLanDel) {
                                    res.writeHead(404, { 'Content-Type': 'application/json' });
                                    res.end(JSON.stringify({ ok: false, error: 'DVR clip not found' }));
                                    return;
                                }
                                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                                res.end(JSON.stringify({ ok: true, deleted: delLanFile }));
                            });
                            return;
                        }
                        if (parsedCfg.action === 'upload_subtitle') {
                            var uploadSubText = parsedCfg.rawText;
                            if (typeof parsedCfg.rawBase64 === 'string' && parsedCfg.rawBase64.length > 0) {
                                try {
                                    var decodedUpBuf = allocBufferEncoding(parsedCfg.rawBase64, 'base64');
                                    uploadSubText = decodeSubtitleBufferSmart(decodedUpBuf, parsedCfg.lang || '');
                                } catch (eB64Sub) {}
                            }
                            var subCheck = validateAndNormalizeSubtitleUpload(parsedCfg.fileName, uploadSubText, parsedCfg.name);
                            if (!subCheck.ok) {
                                res.writeHead(400, { 'Content-Type': 'application/json' });
                                res.end(JSON.stringify({ ok: false, error: subCheck.error }));
                                return;
                            }
                            var subObj = {
                                id: subCheck.id,
                                name: subCheck.name,
                                fileName: subCheck.fileName,
                                format: subCheck.format,
                                rawText: subCheck.rawText,
                                bytes: subCheck.bytes,
                                ts: subCheck.ts
                            };
                            pendingRemoteSubtitle = subObj;
                            memoryExternalSubtitle = subObj;
                            try {
                                fs.writeFile(SUBTITLE_FILE_PATH, JSON.stringify(subObj), 'utf8', function() {});
                            } catch (eSubW) {}
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({
                                ok: true,
                                id: subObj.id,
                                name: subObj.name,
                                fileName: subObj.fileName,
                                format: subObj.format,
                                bytes: subObj.bytes,
                                ts: subObj.ts
                            }));
                            return;
                        }
                        if (parsedCfg.action === 'clear_subtitle') {
                            pendingRemoteSubtitle = { cleared: true, ts: Date.now() };
                            memoryExternalSubtitle = null;
                            fs.unlink(SUBTITLE_FILE_PATH, function() {});
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({ ok: true, cleared: true, ts: pendingRemoteSubtitle.ts }));
                            return;
                        }
                        if (parsedCfg.action === 'upload_m3u') {
                            var rawM3u = String(parsedCfg.rawText || '');
                            var hasValidM3uContent = Boolean(rawM3u && (/#ext(?:m3u|inf)/i.test(rawM3u) || /^\s*https?:\/\//im.test(rawM3u)));
                            if (!hasValidM3uContent) {
                                res.writeHead(400, { 'Content-Type': 'application/json' });
                                res.end(JSON.stringify({ ok: false, error: 'Invalid M3U file content (missing #EXTM3U / #EXTINF or stream URLs)' }));
                                return;
                            }
                            var m3uBaseName = path.basename(String(parsedCfg.fileName || 'uploaded_playlist.m3u').trim()).replace(/[^a-zA-Z0-9._-]/g, '_') || 'uploaded_playlist.m3u';
                            pendingRemoteM3uContent = rawM3u;
                            pendingRemoteSetup = {
                                ts: Date.now(),
                                profile: {
                                    name: String(parsedCfg.name || m3uBaseName.replace(/\.m3u8?$/i, '') || 'Uploaded M3U').slice(0, 64),
                                    type: 'm3u',
                                    m3uUrl: 'local://' + m3uBaseName,
                                    m3uFileName: m3uBaseName,
                                    hasUploadedM3u: true,
                                    epgUrl: String(parsedCfg.epgUrl || ''),
                                    epgOffsetHours: Number(parsedCfg.epgOffsetHours) || 0,
                                    userAgent: sanitizeHeaderValue(parsedCfg.userAgent || ''),
                                    httpReferer: sanitizeHeaderValue(parsedCfg.httpReferer || '')
                                }
                            };
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({
                                ok: true,
                                ts: pendingRemoteSetup.ts,
                                fileName: m3uBaseName,
                                bytes: rawM3u.length
                            }));
                            return;
                        }
                        pendingRemoteM3uContent = '';
                        var sanitizedRemoteProfile = {
                            name: String(parsedCfg.name || '').slice(0, 64),
                            type: String(parsedCfg.type || 'stalker').toLowerCase(),
                            portal: String(parsedCfg.portal || '').slice(0, 1024),
                            mac: String(parsedCfg.mac || '').slice(0, 64),
                            xtreamUrl: String(parsedCfg.xtreamUrl || '').slice(0, 1024),
                            xtreamUser: String(parsedCfg.xtreamUser || '').slice(0, 256),
                            xtreamPass: String(parsedCfg.xtreamPass || '').slice(0, 256),
                            m3uUrl: String(parsedCfg.m3uUrl || '').slice(0, 2048),
                            epgUrl: String(parsedCfg.epgUrl || '').slice(0, 2048),
                            epgOffsetHours: Number(parsedCfg.epgOffsetHours) || 0,
                            userAgent: sanitizeHeaderValue(parsedCfg.userAgent || ''),
                            httpReferer: sanitizeHeaderValue(parsedCfg.httpReferer || '')
                        };
                        pendingRemoteSetup = {
                            ts: Date.now(),
                            profile: sanitizedRemoteProfile
                        };
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, ts: pendingRemoteSetup.ts }));
                    } catch (eParse) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: 'Invalid JSON payload' }));
                    }
                });
                return;
            }
            if (req.method === 'GET') {
                if (!isLoopback) {
                    res.writeHead(403, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Polling restricted to TV loopback' }));
                    return;
                }
                if (parsedUrl.query && parsedUrl.query.pin && /^\d{4}$/.test(String(parsedUrl.query.pin)) && globalPinFailures === 0) {
                    currentPairingPin = String(parsedUrl.query.pin);
                }
                var consumeSubOnly = Boolean(parsedUrl.query && parsedUrl.query.consume_sub === '1');
                var consumeAll = Boolean(parsedUrl.query && parsedUrl.query.consume === '1');
                var outSubtitle = pendingRemoteSubtitle;
                if (consumeSubOnly) {
                    pendingRemoteSubtitle = null;
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({
                        pendingSubtitle: outSubtitle,
                        pin: currentPairingPin,
                        pairingPin: currentPairingPin
                    }));
                    return;
                }
                var outSetup = pendingRemoteSetup;
                var outRestore = pendingRemoteRestoreJson;
                var outM3uText = pendingRemoteM3uContent;
                var outIntegrations = pendingRemoteIntegrations;
                var outSyncCode = pendingRemoteSyncCode;
                if (consumeAll) {
                    pendingRemoteSetup = null;
                    pendingRemoteRestoreJson = null;
                    pendingRemoteM3uContent = '';
                    pendingRemoteSubtitle = null;
                    pendingRemoteIntegrations = null;
                    pendingRemoteSyncCode = null;
                }
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({
                    pending: outSetup,
                    pendingRestore: outRestore,
                    uploadedM3uText: outM3uText,
                    pendingSubtitle: outSubtitle,
                    pendingIntegrations: outIntegrations,
                    pendingSyncCode: outSyncCode,
                    pin: currentPairingPin,
                    pairingPin: currentPairingPin
                }));
                return;
            }
        }

        if (parsedUrl.pathname === '/remote-control') {
            var rcClientIp = (req.socket && req.socket.remoteAddress) || 'unknown';
            if (req.method === 'GET') {
                if (parsedUrl.query && parsedUrl.query.consume === '1') {
                    if (!isLoopback) {
                        res.writeHead(403, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Polling restricted to TV loopback' }));
                        return;
                    }
                    if (parsedUrl.query.pin && /^\d{4}$/.test(String(parsedUrl.query.pin)) && globalPinFailures === 0) {
                        currentPairingPin = String(parsedUrl.query.pin);
                    }
                    pruneExpiredRemoteControlCommands(Date.now());
                    var drainedCmds = pendingRemoteControlCommands.slice();
                    pendingRemoteControlCommands = [];
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({
                        ok: true,
                        commands: drainedCmds,
                        pin: currentPairingPin
                    }));
                    return;
                }
                if (parsedUrl.query && parsedUrl.query.state === '1') {
                    var statePin = String(req.headers['x-vortix-pin'] || parsedUrl.query.pin || '').trim();
                    var stateWait = isLanIpLocked(rcClientIp);
                    if (stateWait > 0) {
                        res.writeHead(429, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: false, error: 'Too many failed attempts. Locked out for ' + stateWait + 's.', locked: true, retryAfterSec: stateWait }));
                        return;
                    }
                    var statePinCheck = verifyLanPairingPin(rcClientIp, statePin);
                    if (!statePinCheck.valid) {
                        res.writeHead(statePinCheck.locked ? 429 : 401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: false, error: statePinCheck.error || 'Invalid PIN', locked: Boolean(statePinCheck.locked), retryAfterSec: statePinCheck.retryAfterSec || 0 }));
                        return;
                    }
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({ ok: true, state: tvRemoteStateSnapshot }));
                    return;
                }
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Missing query parameter' }));
                return;
            }
            if (req.method === 'POST') {
                var rcParts = [];
                var rcBytes = 0;
                var rcTooLarge = false;
                var rcErrored = false;
                req.on('error', function() {
                    rcErrored = true;
                    rcParts = [];
                });
                req.on('data', function(chunk) {
                    if (rcErrored || rcTooLarge) return;
                    var b = Buffer.isBuffer(chunk) ? chunk : allocBufferUtf8(chunk);
                    rcBytes += b.length;
                    if (rcBytes > 65536) {
                        rcTooLarge = true;
                        rcParts = [];
                        return;
                    }
                    rcParts.push(b);
                });
                req.on('end', function() {
                    if (rcErrored) return;
                    if (rcTooLarge) {
                        res.writeHead(413, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
                        return;
                    }
                    var rcBody = null;
                    try {
                        rcBody = JSON.parse(Buffer.concat(rcParts).toString('utf8') || '{}');
                    } catch (eRcJson) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }));
                        return;
                    }
                    if (rcBody && rcBody.action === 'push_state') {
                        if (!isLoopback) {
                            res.writeHead(403, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false, error: 'State push restricted to TV loopback' }));
                            return;
                        }
                        tvRemoteStateSnapshot = sanitizeTvRemoteStateSnapshot(rcBody);
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, ts: tvRemoteStateSnapshot.ts, channelCount: tvRemoteStateSnapshot.channels.length }));
                        return;
                    }
                    var postWait = isLanIpLocked(rcClientIp);
                    if (postWait > 0) {
                        res.writeHead(429, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: false, error: 'Too many failed attempts. Locked out for ' + postWait + 's.', locked: true, retryAfterSec: postWait }));
                        return;
                    }
                    var postPin = String(req.headers['x-vortix-pin'] || (rcBody && rcBody.pin) || '').trim();
                    var postPinCheck = verifyLanPairingPin(rcClientIp, postPin);
                    if (!postPinCheck.valid) {
                        res.writeHead(postPinCheck.locked ? 429 : 401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: false, error: postPinCheck.error || 'Invalid PIN', locked: Boolean(postPinCheck.locked), retryAfterSec: postPinCheck.retryAfterSec || 0 }));
                        return;
                    }
                    var validated = validateLanRemoteCommand(rcBody);
                    if (!validated.ok) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: validated.error }));
                        return;
                    }
                    pruneExpiredRemoteControlCommands(Date.now());
                    while (pendingRemoteControlCommands.length >= REMOTE_CONTROL_MAX_QUEUE) {
                        pendingRemoteControlCommands.shift();
                    }
                    pendingRemoteControlCommands.push(validated.command);
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({ ok: true, queued: pendingRemoteControlCommands.length, command: validated.command }));
                });
                return;
            }
        }

        if (parsedUrl.pathname === '/sync-code') {
            if (req.method === 'POST') {
                if (!isLoopback) {
                    res.writeHead(403, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                    return;
                }
                var scParts = [];
                var scBytes = 0;
                var scTooLarge = false;
                req.on('data', function(ch) {
                    if (scTooLarge) return;
                    var b = Buffer.isBuffer(ch) ? ch : allocBufferUtf8(ch);
                    scBytes += b.length;
                    if (scBytes > 2097152) { scTooLarge = true; scParts = []; return; }
                    scParts.push(b);
                });
                req.on('end', function() {
                    if (scTooLarge) {
                        res.writeHead(413, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
                        return;
                    }
                    var scBody = null;
                    try {
                        scBody = JSON.parse(Buffer.concat(scParts).toString('utf8') || '{}');
                    } catch (eSc) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }));
                        return;
                    }
                    var scPayload = String((scBody && scBody.payload) || '').trim();
                    if (!scPayload) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Missing sync payload' }));
                        return;
                    }
                    pruneLanSyncCodeStore();
                    var scCode = generateLanSyncCode();
                    lanSyncCodeStore[scCode] = { payload: scPayload, ts: Date.now() };
                    latestTvSyncCodePayload = scPayload;
                    var syncLanIp = (typeof getLocalLanIp === 'function') ? getLocalLanIp() : '127.0.0.1';
                    var syncPort = activeListenPort || PROXY_PORT;
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({
                        ok: true,
                        code: scCode,
                        lanIp: syncLanIp,
                        port: syncPort,
                        lanShareCode: (syncLanIp && syncLanIp !== '127.0.0.1') ? (syncLanIp + ':' + scCode) : scCode,
                        ttlHours: 24
                    }));
                });
                return;
            }
            if (req.method === 'GET') {
                var scRawAddr = String((req && req.socket && req.socket.remoteAddress) || (req && req.connection && req.connection.remoteAddress) || '').trim().toLowerCase();
                var scCleanIp = scRawAddr.indexOf('::ffff:') === 0 ? scRawAddr.slice(7) : scRawAddr;
                if (!isLoopback && !isPrivateLanHost(scCleanIp)) {
                    res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({ ok: false, error: 'Restricted to local LAN TV peers' }));
                    return;
                }
                var scRateKey = 'sync:' + (scCleanIp || 'unknown');
                if (!isLoopback) {
                    var scWaitSec = isLanIpLocked(scRateKey);
                    if (scWaitSec > 0) {
                        res.writeHead(429, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: false, error: 'Too many invalid sync code attempts. Retry in ' + scWaitSec + 's.' }));
                        return;
                    }
                }
                var lookupCode = String((parsedUrl.query && parsedUrl.query.code) || '').replace(/[^0-9]/g, '');
                pruneLanSyncCodeStore();
                var foundSc = (/^\d{6}$/.test(lookupCode)) ? lanSyncCodeStore[lookupCode] : null;
                if (!foundSc) {
                    if (!isLoopback) {
                        var scRec = ipPinRateLimitMap[scRateKey] || { fails: 0, lockedUntil: 0 };
                        if (scRec.lockedUntil && scRec.lockedUntil <= Date.now()) { scRec.fails = 0; scRec.lockedUntil = 0; }
                        scRec.fails += 1;
                        if (scRec.fails >= 5) { scRec.lockedUntil = Date.now() + 60000; }
                        ipPinRateLimitMap[scRateKey] = scRec;
                    }
                    res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({ ok: false, error: 'Sync code expired or not found' }));
                    return;
                }
                if (!isLoopback && ipPinRateLimitMap[scRateKey]) {
                    ipPinRateLimitMap[scRateKey].fails = 0;
                    ipPinRateLimitMap[scRateKey].lockedUntil = 0;
                }
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: true, code: lookupCode, payload: foundSc.payload }));
                return;
            }
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
        }

        if (parsedUrl.pathname === '/sync-code/pull' && req.method === 'GET') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var peerHost = String((parsedUrl.query && parsedUrl.query.host) || '').trim();
            var peerPort = parseInt(String((parsedUrl.query && parsedUrl.query.port) || PROXY_PORT), 10) || PROXY_PORT;
            var peerCode = String((parsedUrl.query && parsedUrl.query.code) || '').replace(/[^0-9]/g, '');
            if (!peerHost || !isPrivateLanHost(peerHost) || peerPort < 1024 || peerPort > 65535 || !/^\d{6}$/.test(peerCode)) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Invalid LAN peer host (must be private LAN IP) or 6-digit sync code' }));
                return;
            }
            dns.lookup(peerHost, function(peerDnsErr, resolvedPeerIp) {
                if (peerDnsErr || !resolvedPeerIp || !isPrivateLanHost(resolvedPeerIp)) {
                    res.writeHead(403, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'LAN sync peer did not resolve to a private LAN address' }));
                    return;
                }
                var peerResponded = false;
                var sendPeerResp = function(statusCode, obj) {
                    if (peerResponded || res.headersSent || res.writableEnded) return;
                    peerResponded = true;
                    res.writeHead(statusCode, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify(obj));
                };
                var peerReq = http.request({
                    hostname: resolvedPeerIp,
                    port: peerPort,
                    path: '/sync-code?code=' + encodeURIComponent(peerCode),
                    method: 'GET',
                    headers: { 'Host': peerHost + ':' + peerPort, 'Accept': 'application/json' },
                    timeout: 6000
                }, function(peerRes) {
                    var pChunks = [];
                    var pBytes = 0;
                    var pTooBig = false;
                    peerRes.on('data', function(ch) {
                        if (pTooBig) return;
                        var b = Buffer.isBuffer(ch) ? ch : allocBufferUtf8(ch);
                        pBytes += b.length;
                        if (pBytes > 2097152) { pTooBig = true; pChunks = []; return; }
                        pChunks.push(b);
                    });
                    peerRes.on('end', function() {
                        if (pTooBig) {
                            sendPeerResp(413, { ok: false, error: 'Remote sync payload too large' });
                            return;
                        }
                        try {
                            var parsedPeer = JSON.parse(Buffer.concat(pChunks).toString('utf8') || '{}');
                            if (!parsedPeer || !parsedPeer.ok || !parsedPeer.payload) {
                                sendPeerResp(peerRes.statusCode >= 400 ? peerRes.statusCode : 404, {
                                    ok: false,
                                    error: (parsedPeer && parsedPeer.error) || 'Sync code not found on peer TV'
                                });
                                return;
                            }
                            sendPeerResp(200, { ok: true, code: peerCode, host: peerHost, payload: parsedPeer.payload });
                        } catch (ePeerJson) {
                            sendPeerResp(502, { ok: false, error: 'Invalid response from peer TV' });
                        }
                    });
                });
                peerReq.on('error', function(pErr) {
                    sendPeerResp(502, { ok: false, error: 'Peer TV unreachable: ' + (pErr && pErr.message ? pErr.message : 'connection failed') });
                });
                peerReq.on('timeout', function() {
                    try { peerReq.abort(); } catch (ePAb) {}
                    sendPeerResp(504, { ok: false, error: 'Peer TV sync request timed out' });
                });
                peerReq.end();
            });
            return;
        }

        if (parsedUrl.pathname === '/trakt-sync' && req.method === 'POST') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var tkParts = [];
            var tkBytes = 0;
            var tkTooBig = false;
            req.on('data', function(ch) {
                if (tkTooBig) return;
                var b = Buffer.isBuffer(ch) ? ch : allocBufferUtf8(ch);
                tkBytes += b.length;
                if (tkBytes > 1048576) { tkTooBig = true; tkParts = []; return; }
                tkParts.push(b);
            });
            req.on('end', function() {
                if (tkTooBig) {
                    res.writeHead(413, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Trakt payload too large' }));
                    return;
                }
                var tkBody;
                try {
                    tkBody = JSON.parse(Buffer.concat(tkParts).toString('utf8') || '{}');
                } catch (eTkJ) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Invalid JSON body' }));
                    return;
                }
                var traktClientId = String(tkBody.clientId || '').trim();
                var traktToken = String(tkBody.token || '').trim();
                var traktAction = String(tkBody.action || 'verify_and_sync').trim();
                if (!traktClientId || !traktToken) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Both Trakt Client ID and Access Token are required' }));
                    return;
                }
                var tkHeaders = {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'trakt-api-version': '2',
                    'trakt-api-key': traktClientId,
                    'Authorization': 'Bearer ' + traktToken
                };
                if (traktAction === 'scrobble_history') {
                    var pushBody = {};
                    if (Array.isArray(tkBody.movies) && tkBody.movies.length > 0) pushBody.movies = tkBody.movies.slice(0, 100);
                    if (Array.isArray(tkBody.shows) && tkBody.shows.length > 0) pushBody.shows = tkBody.shows.slice(0, 100);
                    if (!pushBody.movies && !pushBody.shows) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'No movies or shows to scrobble' }));
                        return;
                    }
                    fetchUrlBufferSafe('https://api.trakt.tv/sync/history', {
                        method: 'POST',
                        maxBytes: 262144,
                        timeoutMs: 9000,
                        userAgent: 'VortixTV/2.3',
                        headers: tkHeaders,
                        bodyText: JSON.stringify(pushBody)
                    }, function(pErr, pRes) {
                        if (pErr || !pRes || pRes.statusCode >= 400) {
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({
                                ok: false,
                                statusCode: pRes ? pRes.statusCode : 0,
                                error: pErr ? pErr.message : ('Trakt HTTP ' + (pRes ? pRes.statusCode : 0))
                            }));
                            return;
                        }
                        var parsedPush = {};
                        try { parsedPush = JSON.parse(pRes.buffer.toString('utf8') || '{}'); } catch (ePp) {}
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, added: parsedPush.added || {} }));
                    });
                    return;
                }
                fetchUrlBufferSafe('https://api.trakt.tv/users/settings', {
                    method: 'GET',
                    maxBytes: 262144,
                    timeoutMs: 9000,
                    userAgent: 'VortixTV/2.3',
                    headers: tkHeaders
                }, function(verErr, verRes) {
                    if (verErr || !verRes || verRes.statusCode >= 400) {
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({
                            ok: false,
                            statusCode: verRes ? verRes.statusCode : 0,
                            error: verErr ? verErr.message : ('Trakt auth failed (HTTP ' + (verRes ? verRes.statusCode : 0) + ')')
                        }));
                        return;
                    }
                    var verUser = '';
                    try {
                        var verJson = JSON.parse(verRes.buffer.toString('utf8') || '{}');
                        verUser = (verJson && verJson.user && verJson.user.username) ? String(verJson.user.username) : '';
                    } catch (eVu) {}
                    var localMovies = Array.isArray(tkBody.movies) ? tkBody.movies.slice(0, 150) : [];
                    var localShows = Array.isArray(tkBody.shows) ? tkBody.shows.slice(0, 150) : [];
                    var doPullAfterPush = function(pushedCount) {
                        fetchUrlBufferSafe('https://api.trakt.tv/sync/watched/movies', {
                            method: 'GET',
                            maxBytes: 2097152,
                            timeoutMs: 10000,
                            userAgent: 'VortixTV/2.3',
                            headers: tkHeaders
                        }, function(wmErr, wmRes) {
                            var remoteMovies = [];
                            if (!wmErr && wmRes && wmRes.statusCode < 400) {
                                try {
                                    var rawM = JSON.parse(wmRes.buffer.toString('utf8') || '[]');
                                    if (Array.isArray(rawM)) {
                                        for (var mi = 0; mi < rawM.length && remoteMovies.length < 500; mi++) {
                                            var rm = rawM[mi] && rawM[mi].movie;
                                            if (rm) {
                                                remoteMovies.push({
                                                    title: rm.title || '',
                                                    year: rm.year || '',
                                                    tmdb: (rm.ids && rm.ids.tmdb) ? String(rm.ids.tmdb) : '',
                                                    imdb: (rm.ids && rm.ids.imdb) ? String(rm.ids.imdb) : ''
                                                });
                                            }
                                        }
                                    }
                                } catch (eRm) {}
                            }
                            fetchUrlBufferSafe('https://api.trakt.tv/sync/watched/shows', {
                                method: 'GET',
                                maxBytes: 2097152,
                                timeoutMs: 10000,
                                userAgent: 'VortixTV/2.3',
                                headers: tkHeaders
                            }, function(wsErr, wsRes) {
                                var remoteShows = [];
                                if (!wsErr && wsRes && wsRes.statusCode < 400) {
                                    try {
                                        var rawS = JSON.parse(wsRes.buffer.toString('utf8') || '[]');
                                        if (Array.isArray(rawS)) {
                                            for (var si = 0; si < rawS.length && remoteShows.length < 300; si++) {
                                                var rs = rawS[si] && rawS[si].show;
                                                if (rs) {
                                                    var eps = [];
                                                    var sList = Array.isArray(rawS[si].seasons) ? rawS[si].seasons : [];
                                                    for (var sIdx = 0; sIdx < sList.length; sIdx++) {
                                                        var eList = Array.isArray(sList[sIdx].episodes) ? sList[sIdx].episodes : [];
                                                        for (var eIdx = 0; eIdx < eList.length; eIdx++) {
                                                            eps.push({ s: sList[sIdx].number, e: eList[eIdx].number });
                                                        }
                                                    }
                                                    remoteShows.push({
                                                        title: rs.title || '',
                                                        tmdb: (rs.ids && rs.ids.tmdb) ? String(rs.ids.tmdb) : '',
                                                        imdb: (rs.ids && rs.ids.imdb) ? String(rs.ids.imdb) : '',
                                                        episodes: eps
                                                    });
                                                }
                                            }
                                        }
                                    } catch (eRs) {}
                                }
                                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                                res.end(JSON.stringify({
                                    ok: true,
                                    username: verUser,
                                    pushed: pushedCount,
                                    pulledMovies: remoteMovies,
                                    pulledShows: remoteShows
                                }));
                            });
                        });
                    };
                    if (localMovies.length > 0 || localShows.length > 0) {
                        var syncPayload = {};
                        if (localMovies.length > 0) syncPayload.movies = localMovies;
                        if (localShows.length > 0) syncPayload.shows = localShows;
                        fetchUrlBufferSafe('https://api.trakt.tv/sync/history', {
                            method: 'POST',
                            maxBytes: 262144,
                            timeoutMs: 9000,
                            userAgent: 'VortixTV/2.3',
                            headers: tkHeaders,
                            bodyText: JSON.stringify(syncPayload)
                        }, function(upErr, upRes) {
                            var addedCnt = 0;
                            if (!upErr && upRes && upRes.statusCode < 400) {
                                try {
                                    var uj = JSON.parse(upRes.buffer.toString('utf8') || '{}');
                                    addedCnt = ((uj.added && uj.added.movies) || 0) + ((uj.added && uj.added.episodes) || 0);
                                } catch (eUj) {}
                            }
                            doPullAfterPush(addedCnt);
                        });
                    } else {
                        doPullAfterPush(0);
                    }
                });
            });
            return;
        }

        if (parsedUrl.pathname === '/opensubtitles-login' && req.method === 'POST') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var oslParts = [];
            var oslBytes = 0;
            req.on('data', function(ch) {
                var b = Buffer.isBuffer(ch) ? ch : allocBufferUtf8(ch);
                oslBytes += b.length;
                if (oslBytes <= 16384) oslParts.push(b);
            });
            req.on('end', function() {
                var oslBody = {};
                try { oslBody = JSON.parse(Buffer.concat(oslParts).toString('utf8') || '{}'); } catch (eOsl) {}
                var apiKey = String(oslBody.apiKey || '').trim();
                var username = String(oslBody.username || '').trim();
                var password = String(oslBody.password || '').trim();
                if (!apiKey || !username || !password) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Missing OpenSubtitles API key, username, or password' }));
                    return;
                }
                fetchUrlBufferSafe('https://api.opensubtitles.com/api/v1/login', {
                    method: 'POST',
                    maxBytes: 65536,
                    timeoutMs: 8000,
                    userAgent: 'VortixTV v2.3.6',
                    headers: { 'Api-Key': apiKey, 'Content-Type': 'application/json', 'Accept': 'application/json' },
                    bodyText: JSON.stringify({ username: username, password: password })
                }, function(lErr, lRes) {
                    var lHdrs = (lRes && lRes.headers) || {};
                    var kongId = String(lHdrs['x-kong-request-id'] || '');
                    var cfRay = String(lHdrs['cf-ray'] || '');
                    if (lErr || !lRes || lRes.statusCode >= 400) {
                        var errMsg = lErr ? lErr.message : ('OpenSubtitles login HTTP ' + (lRes ? lRes.statusCode : 0));
                        try {
                            var errBody = lRes && lRes.buffer ? JSON.parse(lRes.buffer.toString('utf8') || '{}') : null;
                            if (errBody && (errBody.message || errBody.error)) {
                                errMsg = 'OpenSubtitles HTTP ' + lRes.statusCode + ': ' + String(errBody.message || errBody.error);
                            }
                        } catch (eLParse) {}
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: false, error: errMsg, statusCode: lRes ? lRes.statusCode : 0, kongRequestId: kongId, cfRay: cfRay }));
                        return;
                    }
                    try {
                        var lj = JSON.parse(lRes.buffer.toString('utf8') || '{}');
                        var safeBase = sanitizeOpenSubBaseHost(lj && lj.base_url);
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: Boolean(lj && lj.token), token: (lj && lj.token) || '', baseUrl: safeBase, user: (lj && lj.user) || null }));
                    } catch (eLj) {
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: false, error: 'Invalid OpenSubtitles login response' }));
                    }
                });
            });
            return;
        }

        if (parsedUrl.pathname === '/subtitles-search' && req.method === 'GET') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var subQ = String((parsedUrl.query && parsedUrl.query.q) || '').trim();
            var subLang = String((parsedUrl.query && parsedUrl.query.lang) || 'en').trim().toLowerCase().replace(/[^a-z,-]/g, '');
            var subTmdbId = String((parsedUrl.query && parsedUrl.query.tmdb_id) || '').replace(/[^0-9]/g, '');
            var subImdbId = String((parsedUrl.query && parsedUrl.query.imdb_id) || '').trim().replace(/[^a-zA-Z0-9]/g, '');
            var subSeason = String((parsedUrl.query && parsedUrl.query.season) || '').replace(/[^0-9]/g, '');
            var subEpisode = String((parsedUrl.query && parsedUrl.query.episode) || '').replace(/[^0-9]/g, '');
            var subType = String((parsedUrl.query && parsedUrl.query.type) || '').trim().toLowerCase();
            var osApiKey = String(req.headers['x-opensubtitles-key'] || (parsedUrl.query && parsedUrl.query.apikey) || '').trim();
            var osSearchToken = String(req.headers['x-opensubtitles-token'] || '').trim();
            var osSearchBase = sanitizeOpenSubBaseHost(req.headers['x-opensubtitles-base-url'] || '');
            if (!subQ && !subTmdbId && !subImdbId) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, results: [], error: 'Missing query or media ID' }));
                return;
            }
            var cleanedMeta = cleanSubtitleSearchTitle(subQ);
            var effSeason = subSeason || cleanedMeta.season;
            var effEpisode = subEpisode || cleanedMeta.episode;
            var runKeylessStremioSearch = function() {
                var fetchStremioSubsForImdb = function(imdbCode, mediaKind, onEmptyFallback) {
                    var normImdb = /^tt\d+$/i.test(imdbCode) ? imdbCode.toLowerCase() : ('tt' + String(imdbCode).replace(/[^0-9]/g, ''));
                    var isSer = (mediaKind === 'series');
                    var stremPath = isSer ?
                        ('series/' + encodeURIComponent(normImdb + ':' + (effSeason || '1') + ':' + (effEpisode || '1')) + '.json') :
                        ('movie/' + encodeURIComponent(normImdb) + '.json');
                    fetchUrlBufferSafe('https://opensubtitles-v3.strem.io/subtitles/' + stremPath, {
                        maxBytes: 2097152,
                        timeoutMs: 9000,
                        userAgent: 'VortixTV/2.3.6',
                        headers: { 'Accept': 'application/json' }
                    }, function(sErr, sRes) {
                        if (sErr || !sRes || sRes.statusCode >= 400) {
                            if (typeof onEmptyFallback === 'function') {
                                onEmptyFallback();
                                return;
                            }
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({
                                ok: false,
                                results: [],
                                error: sErr ? sErr.message : ('Keyless subtitle search HTTP ' + (sRes ? sRes.statusCode : 0))
                            }));
                            return;
                        }
                        try {
                            var parsedStrem = JSON.parse(sRes.buffer.toString('utf8') || '{}');
                            var normStrem = normalizeStremioSubtitleResults(parsedStrem.subtitles || [], subLang, cleanedMeta.title || subQ);
                            if (normStrem.length === 0 && typeof onEmptyFallback === 'function') {
                                onEmptyFallback();
                                return;
                            }
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({ ok: true, results: normStrem, provider: 'stremio-opensubtitles-v3', imdbId: normImdb }));
                        } catch (eStP) {
                            if (typeof onEmptyFallback === 'function') {
                                onEmptyFallback();
                                return;
                            }
                            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({ ok: false, results: [], error: 'Failed to parse online subtitle results' }));
                        }
                    });
                };
                if (subImdbId && /^(?:tt)?\d{5,10}$/i.test(subImdbId)) {
                    var initImdbKind = (subType === 'series' || (effSeason && effEpisode)) ? 'series' : 'movie';
                    fetchStremioSubsForImdb(subImdbId, initImdbKind, function() {
                        fetchStremioSubsForImdb(subImdbId, initImdbKind === 'series' ? 'movie' : 'series');
                    });
                    return;
                }
                var searchTerm = cleanedMeta.title || subQ;
                if (!searchTerm) {
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({ ok: false, results: [], error: 'Enter a movie or episode title to search subtitles' }));
                    return;
                }
                var primaryKind = (subType === 'series' || (effSeason && effEpisode)) ? 'series' : 'movie';
                var secondaryKind = primaryKind === 'series' ? 'movie' : 'series';
                var resolveViaCinemeta = function(kind, allowFallback) {
                    var cmUrl = 'https://v3-cinemeta.strem.io/catalog/' + kind + '/top/search=' + encodeURIComponent(searchTerm) + '.json';
                    fetchUrlBufferSafe(cmUrl, {
                        maxBytes: 1048576,
                        timeoutMs: 7000,
                        userAgent: 'VortixTV/2.3.6',
                        headers: { 'Accept': 'application/json' }
                    }, function(cErr, cRes) {
                        var pickedImdb = '';
                        if (!cErr && cRes && cRes.statusCode === 200) {
                            try {
                                var cmJson = JSON.parse(cRes.buffer.toString('utf8') || '{}');
                                var metas = Array.isArray(cmJson.metas) ? cmJson.metas : [];
                                var lowQ = searchTerm.toLowerCase();
                                for (var mi = 0; mi < metas.length; mi++) {
                                    var m = metas[mi];
                                    var mid = String((m && (m.imdb_id || m.id)) || '');
                                    if (!/^tt\d+$/i.test(mid)) continue;
                                    var mName = String((m && m.name) || '').toLowerCase();
                                    var mRel = String((m && m.releaseInfo) || '');
                                    if (!pickedImdb) pickedImdb = mid;
                                    if (cleanedMeta.year && mRel.indexOf(cleanedMeta.year) !== -1 && (mName === lowQ || mName.indexOf(lowQ) !== -1 || lowQ.indexOf(mName) !== -1)) {
                                        pickedImdb = mid;
                                        break;
                                    }
                                    if (mName === lowQ) {
                                        pickedImdb = mid;
                                        if (!cleanedMeta.year) break;
                                    }
                                }
                            } catch (eCmP) {}
                        }
                        if (pickedImdb) {
                            fetchStremioSubsForImdb(pickedImdb, kind, allowFallback ? function() {
                                resolveViaCinemeta(secondaryKind, false);
                            } : null);
                            return;
                        }
                        if (allowFallback) {
                            resolveViaCinemeta(secondaryKind, false);
                            return;
                        }
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, results: [], provider: 'stremio-opensubtitles-v3' }));
                    });
                };
                resolveViaCinemeta(primaryKind, true);
            };
            if (osApiKey) {
                var osParams = [];
                if (subTmdbId) osParams.push('tmdb_id=' + encodeURIComponent(subTmdbId));
                else if (subImdbId) osParams.push('imdb_id=' + encodeURIComponent(subImdbId.replace(/^tt/i, '')));
                if (cleanedMeta.title || subQ) osParams.push('query=' + encodeURIComponent(cleanedMeta.title || subQ));
                if (effSeason) osParams.push('season_number=' + encodeURIComponent(effSeason));
                if (effEpisode) osParams.push('episode_number=' + encodeURIComponent(effEpisode));
                if (subLang && subLang !== 'all') osParams.push('languages=' + encodeURIComponent(subLang.slice(0, 2)));
                var v1Url = 'https://' + osSearchBase + '/api/v1/subtitles?' + osParams.join('&');
                var v1Hdrs = { 'Api-Key': osApiKey, 'Accept': 'application/json' };
                if (osSearchToken) {
                    v1Hdrs.Authorization = 'Bearer ' + osSearchToken;
                }
                fetchUrlBufferSafe(v1Url, {
                    maxBytes: 1048576,
                    timeoutMs: 7000,
                    userAgent: 'VortixTV v2.3.6',
                    headers: v1Hdrs
                }, function(osErr, osRes) {
                    if (osErr || !osRes || osRes.statusCode >= 400) {
                        runKeylessStremioSearch();
                        return;
                    }
                    try {
                        var parsedV1 = JSON.parse(osRes.buffer.toString('utf8'));
                        var normV1 = normalizeSubtitleSearchResults(parsedV1.data || [], 'OpenSubtitles v1');
                        if (normV1.length === 0) {
                            runKeylessStremioSearch();
                            return;
                        }
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, results: normV1, provider: 'opensubtitles-v1' }));
                    } catch (eV1) {
                        runKeylessStremioSearch();
                    }
                });
                return;
            }
            runKeylessStremioSearch();
            return;
        }

        if (parsedUrl.pathname === '/subtitles-fetch' && req.method === 'GET') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var rawDlTarget = String((parsedUrl.query && parsedUrl.query.url) || '').trim();
            var dlTarget = isDirectSubtitleDownloadUrl(rawDlTarget) ? rawDlTarget : '';
            var dlFileId = String((parsedUrl.query && parsedUrl.query.file_id) || '').replace(/[^0-9]/g, '');
            var dlLangHint = String((parsedUrl.query && parsedUrl.query.lang) || '').trim();
            var osFetchKey = String(req.headers['x-opensubtitles-key'] || '').trim();
            var osJwtToken = String(req.headers['x-opensubtitles-token'] || '').trim();
            var osFetchBase = sanitizeOpenSubBaseHost(req.headers['x-opensubtitles-base-url'] || '');
            var sendRawSubtitlePayload = function(rawBuf, titleHint) {
                decompressArchiveOrEncodingBuffer(rawBuf, '', function(decBuf) {
                    var finalSubBuf = decBuf || rawBuf;
                    var txt = decodeSubtitleBufferSmart(finalSubBuf, dlLangHint);
                    var subCheck = validateAndNormalizeSubtitleUpload((titleHint || 'online_subtitle') + '.srt', txt, titleHint || 'Online Subtitle');
                    if (!subCheck.ok) {
                        res.writeHead(400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: false, error: subCheck.error }));
                        return;
                    }
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({ ok: true, format: subCheck.format, name: subCheck.name, rawText: subCheck.rawText }));
                });
            };
            if (dlFileId && osFetchKey) {
                var dlHeaders = { 'Api-Key': osFetchKey, 'Content-Type': 'application/json', 'Accept': 'application/json' };
                if (osJwtToken) {
                    dlHeaders.Authorization = 'Bearer ' + osJwtToken;
                }
                fetchUrlBufferSafe('https://' + osFetchBase + '/api/v1/download', {
                    method: 'POST',
                    maxBytes: 262144,
                    timeoutMs: 8000,
                    userAgent: 'VortixTV v2.3.6',
                    headers: dlHeaders,
                    bodyText: JSON.stringify({ file_id: Number(dlFileId) })
                }, function(dlLinkErr, dlLinkRes) {
                    var dlResHdrs = (dlLinkRes && dlLinkRes.headers) || {};
                    var dlKongId = String(dlResHdrs['x-kong-request-id'] || '');
                    var dlCfRay = String(dlResHdrs['cf-ray'] || '');
                    if (dlLinkErr || !dlLinkRes || dlLinkRes.statusCode >= 400) {
                        var statusNum = dlLinkRes ? dlLinkRes.statusCode : 0;
                        var osDetail = '';
                        try {
                            var errJson = dlLinkRes && dlLinkRes.buffer ? JSON.parse(dlLinkRes.buffer.toString('utf8') || '{}') : null;
                            if (errJson && (errJson.message || errJson.error)) {
                                osDetail = String(errJson.message || errJson.error);
                            }
                        } catch (eOsDlErr) {}
                        var needsLogin = (statusNum === 401 || statusNum === 406) && !osJwtToken;
                        var msgOut = dlLinkErr ? dlLinkErr.message : (
                            'OpenSubtitles download HTTP ' + statusNum +
                            (osDetail ? (': ' + osDetail) : '') +
                            (needsLogin ? ' — Add your OpenSubtitles Username & Password in Settings to sign in' : '')
                        );
                        res.writeHead(statusNum >= 400 ? statusNum : 502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({
                            ok: false,
                            error: msgOut,
                            statusCode: statusNum,
                            needsLogin: needsLogin,
                            kongRequestId: dlKongId,
                            cfRay: dlCfRay
                        }));
                        return;
                    }
                    try {
                        var linkJson = JSON.parse(dlLinkRes.buffer.toString('utf8'));
                        if (!linkJson || !linkJson.link) {
                            res.writeHead(404, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false, error: 'Missing subtitle download link' }));
                            return;
                        }
                        fetchUrlBufferSafe(String(linkJson.link), { maxBytes: 5242880, timeoutMs: 8000, userAgent: 'VortixTV v2.3.6' }, function(fErr, fRes) {
                            if (fErr || !fRes || fRes.statusCode >= 400) {
                                res.writeHead(502, { 'Content-Type': 'application/json' });
                                res.end(JSON.stringify({ ok: false, error: fErr ? fErr.message : ('Download failed HTTP ' + (fRes ? fRes.statusCode : 0)) }));
                                return;
                            }
                            sendRawSubtitlePayload(fRes.buffer, linkJson.file_name || parsedUrl.query.title || 'Online Subtitle');
                        });
                    } catch (eDlP) {
                        res.writeHead(502, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Invalid download response' }));
                    }
                });
                return;
            }
            if (!dlTarget) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Missing direct subtitle download URL or OpenSubtitles API key' }));
                return;
            }
            fetchUrlBufferSafe(dlTarget, { maxBytes: 5242880, timeoutMs: 8000, userAgent: 'VortixTV/2.3.6' }, function(sErr, sRes) {
                if (sErr || !sRes || sRes.statusCode >= 400) {
                    res.writeHead(502, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: sErr ? sErr.message : ('HTTP ' + (sRes ? sRes.statusCode : 0)) }));
                    return;
                }
                sendRawSubtitlePayload(sRes.buffer, parsedUrl.query.title || 'Online Subtitle');
            });
            return;
        }

        if (parsedUrl.pathname === '/probe-stream' && req.method === 'GET') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var probeTarget = String((parsedUrl.query && parsedUrl.query.url) || '').trim();
            if (!probeTarget) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, alive: false, error: 'Missing url' }));
                return;
            }
            fetchUrlBufferSafe(probeTarget, {
                method: 'GET',
                maxBytes: 32768,
                timeoutMs: 3800,
                userAgent: String((parsedUrl.query && parsedUrl.query.ua) || VLC_UA),
                headers: { 'Range': 'bytes=0-16383' }
            }, function(pErr, pRes) {
                if (pErr) {
                    var msg = String(pErr.message || '');
                    // Byte limit reached means stream IS actively sending video bytes!
                    if (msg.indexOf('exceeds byte limit') !== -1) {
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, alive: true, statusCode: 200 }));
                        return;
                    }
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({ ok: true, alive: false, statusCode: 0, error: msg }));
                    return;
                }
                var sc = pRes ? (pRes.statusCode || 0) : 0;
                var isAlive = sc >= 200 && sc < 400;
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: true, alive: isAlive, statusCode: sc, latencyMs: pRes ? pRes.latencyMs : 0 }));
            });
            return;
        }

        if (parsedUrl.pathname === '/external-subtitle' && req.method === 'GET') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            if (memoryExternalSubtitle) {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: true, subtitle: memoryExternalSubtitle }));
                return;
            }
            fs.readFile(SUBTITLE_FILE_PATH, 'utf8', function(subRdErr, rawSubJson) {
                if (!subRdErr && rawSubJson) {
                    try {
                        memoryExternalSubtitle = JSON.parse(rawSubJson);
                    } catch (eSubLoad) {}
                }
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: Boolean(memoryExternalSubtitle), subtitle: memoryExternalSubtitle || null }));
            });
            return;
        }

        if (parsedUrl.pathname === '/catalog-index-status' && req.method === 'GET') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var stProf = String((parsedUrl.query && parsedUrl.query.profile) || 'default').trim() || 'default';
            var stBucket = catalogSearchIndexStore[stProf];
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({
                ok: true,
                profile: stProf,
                ready: Boolean(stBucket && (stBucket.status === 'ready' || stBucket.vod.length > 0 || stBucket.series.length > 0)),
                status: stBucket ? stBucket.status : 'idle',
                counts: stBucket ? { vod: getBucketKindCount(stBucket, 'vod'), series: getBucketKindCount(stBucket, 'series'), live: getBucketKindCount(stBucket, 'live') } : { vod: 0, series: 0, live: 0 },
                updatedAt: stBucket ? stBucket.updatedAt : 0
            }));
            return;
        }

        if (parsedUrl.pathname === '/catalog-search' && req.method === 'GET') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var csProf = String((parsedUrl.query && parsedUrl.query.profile) || 'default');
            var csQuery = String((parsedUrl.query && parsedUrl.query.q) || '');
            var csScope = String((parsedUrl.query && parsedUrl.query.scope) || 'all');
            var csLimit = (parsedUrl.query && parsedUrl.query.limit) || 40;
            var csSig = String((parsedUrl.query && parsedUrl.query.sig) || '');
            searchProxyCatalogIndexAsync(csProf, csQuery, csScope, csLimit, csSig, function(csOut) {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify(csOut));
            });
            return;
        }

        if (parsedUrl.pathname === '/catalog-prewarm' && req.method === 'POST') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var prewarmBody = '';
            var prewarmTooBig = false;
            req.on('data', function(ch) {
                if (prewarmTooBig) return;
                prewarmBody += ch.toString('utf8');
                if (prewarmBody.length > 65536) {
                    prewarmTooBig = true;
                }
            });
            req.on('end', function() {
                if (prewarmTooBig) {
                    res.writeHead(413, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
                    return;
                }
                var payload = null;
                try {
                    payload = JSON.parse(prewarmBody || '{}');
                } catch (ePreJson) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }));
                    return;
                }
                var pId = String((payload && payload.profileId) || 'default').trim() || 'default';
                var pSig = String((payload && payload.sig) || '');
                var xUrl = String((payload && payload.xtreamUrl) || '').trim();
                var xUser = String((payload && payload.xtreamUser) || '').trim();
                var xPass = String((payload && payload.xtreamPass) || '').trim();
                var xUa = String((payload && payload.userAgent) || VLC_UA);
                var priorityKind = (payload && payload.priorityKind === 'series') ? 'series' : 'vod';
                var vodUrl = buildXtreamCatalogPrewarmUrl(xUrl, xUser, xPass, 'get_vod_streams');
                var serUrl = buildXtreamCatalogPrewarmUrl(xUrl, xUser, xPass, 'get_series');
                if (!vodUrl || !serUrl || !xUser || !xPass) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Missing Xtream credentials' }));
                    return;
                }
                var forcePrewarm = Boolean(payload && payload.force);
                var preMem = (process && typeof process.memoryUsage === 'function') ? process.memoryUsage() : null;
                var preRss = preMem ? preMem.rss : 0;
                var preGuard = shouldPauseCatalogPrewarmForTvMemory({
                    rssBytes: preRss,
                    activeLiveStreams: activeLiveStreamAbortFns.length,
                    force: forcePrewarm
                });
                var startPrewarmOnDisk = Boolean(forcePrewarm && preRss >= Math.floor(CATALOG_PREWARM_MAX_RSS_BYTES * 0.78));
                if (preGuard.pause && !(forcePrewarm && preGuard.reason === 'memory_limit')) {
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({ ok: true, status: 'deferred', reason: preGuard.reason }));
                    return;
                }
                var bucket = getOrCreateCatalogIndexBucket(pId);
                if (!bucket.sig || bucket.sig === pSig) {
                    tryHydrateBucketKindFromDisk(bucket, pId, 'vod', pSig);
                    tryHydrateBucketKindFromDisk(bucket, pId, 'series', pSig);
                }
                var sameSigFresh = bucket.sig === pSig && (Date.now() - bucket.updatedAt) < CATALOG_DISK_META_TTL_MS;
                var vodComplete = Boolean(sameSigFresh && bucket.vodDone && !bucket.vodPartial);
                var seriesComplete = Boolean(sameSigFresh && bucket.seriesDone && !bucket.seriesPartial);
                if (sameSigFresh && bucket.status === 'warming') {
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({
                        ok: true,
                        status: 'warming',
                        counts: { vod: getBucketKindCount(bucket, 'vod'), series: getBucketKindCount(bucket, 'series'), live: getBucketKindCount(bucket, 'live') }
                    }));
                    return;
                }
                if (vodComplete && seriesComplete) {
                    bucket.status = 'ready';
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({
                        ok: true,
                        status: 'ready',
                        counts: { vod: getBucketKindCount(bucket, 'vod'), series: getBucketKindCount(bucket, 'series'), live: getBucketKindCount(bucket, 'live') }
                    }));
                    return;
                }
                if (bucket.sig !== pSig) {
                    bucket.vod = [];
                    bucket.series = [];
                    bucket.live = [];
                    clearBucketKindDiskFile(bucket, 'vod');
                    clearBucketKindDiskFile(bucket, 'series');
                    clearBucketKindDiskFile(bucket, 'live');
                    bucket.vodDone = false;
                    bucket.seriesDone = false;
                    bucket.liveDone = false;
                    bucket.vodPartial = false;
                    bucket.seriesPartial = false;
                    bucket.livePartial = false;
                    vodComplete = false;
                    seriesComplete = false;
                } else {
                    if (!vodComplete) {
                        bucket.vod = [];
                        clearBucketKindDiskFile(bucket, 'vod');
                        bucket.vodDone = false;
                        bucket.vodPartial = false;
                    }
                    if (!seriesComplete) {
                        bucket.series = [];
                        clearBucketKindDiskFile(bucket, 'series');
                        bucket.seriesDone = false;
                        bucket.seriesPartial = false;
                    }
                }
                cancelActiveCatalogPrewarm();
                var myPrewarmSeq = ++activeCatalogPrewarmSeq;
                activeCatalogPrewarmProfileId = pId;
                bucket.sig = pSig;
                bucket.status = 'warming';
                bucket.error = '';
                bucket.updatedAt = Date.now();
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: true, status: 'warming' }));

                // Queue only incomplete kind(s), prioritizing whichever tab the user is actively searching
                var jobs = [];
                if (priorityKind === 'series') {
                    if (!seriesComplete) jobs.push({ kind: 'series', url: serUrl });
                    if (!vodComplete) jobs.push({ kind: 'vod', url: vodUrl });
                } else {
                    if (!vodComplete) jobs.push({ kind: 'vod', url: vodUrl });
                    if (!seriesComplete) jobs.push({ kind: 'series', url: serUrl });
                }

                function runNextPrewarmJob(idx) {
                    if (myPrewarmSeq !== activeCatalogPrewarmSeq) {
                        return;
                    }
                    if (idx >= jobs.length) {
                        if (activeCatalogPrewarmProfileId === pId) {
                            activeCatalogPrewarmProfileId = '';
                        }
                        var anyItems = (getBucketKindCount(bucket, 'vod') > 0 || getBucketKindCount(bucket, 'series') > 0);
                        var allDoneClean = Boolean(bucket.vodDone && !bucket.vodPartial && bucket.seriesDone && !bucket.seriesPartial);
                        if (allDoneClean) {
                            bucket.status = 'ready';
                        } else if (anyItems) {
                            bucket.status = 'incomplete';
                        } else if (bucket.status === 'warming') {
                            bucket.status = 'error';
                        }
                        bucket.updatedAt = Date.now();
                        return;
                    }
                    var job = jobs[idx];
                    streamFetchAndIndexXtreamCatalog(job.url, pId, job.kind, pSig, xUa, function() {
                        if (myPrewarmSeq !== activeCatalogPrewarmSeq) {
                            return;
                        }
                        bucket.updatedAt = Date.now();
                        if (idx + 1 >= jobs.length) {
                            runNextPrewarmJob(idx + 1);
                            return;
                        }
                        activeCatalogPrewarmNextTimer = setTimeout(function() {
                            activeCatalogPrewarmNextTimer = null;
                            runNextPrewarmJob(idx + 1);
                        }, 300);
                    }, 0, myPrewarmSeq, startPrewarmOnDisk);
                }

                runNextPrewarmJob(0);
            });
            return;
        }

        if (parsedUrl.pathname === '/catalog-prewarm-cancel' && req.method === 'POST') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var cancBody = '';
            req.on('data', function(ch) {
                if (cancBody.length < 4096) {
                    cancBody += ch.toString('utf8');
                }
            });
            req.on('end', function() {
                var cancPid = String((parsedUrl.query && parsedUrl.query.profile) || '');
                if (!cancPid && cancBody) {
                    try {
                        var cancPayload = JSON.parse(cancBody);
                        if (cancPayload && cancPayload.profileId) {
                            cancPid = String(cancPayload.profileId);
                        }
                    } catch (eCancJson) {}
                }
                var cancelledNow = cancelActiveCatalogPrewarm(cancPid);
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: true, cancelled: cancelledNow }));
            });
            return;
        }

        if (parsedUrl.pathname === '/catalog-index' && req.method === 'POST') {
            if (!isLoopback) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Restricted to TV loopback' }));
                return;
            }
            var idxChunks = [];
            var idxBytes = 0;
            var idxTooBig = false;
            req.on('data', function(ch) {
                if (idxTooBig) return;
                idxBytes += ch.length;
                if (idxBytes > 16777216) {
                    idxTooBig = true;
                    return;
                }
                idxChunks.push(ch);
            });
            req.on('end', function() {
                if (idxTooBig) {
                    res.writeHead(413, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Catalog index payload too large' }));
                    return;
                }
                try {
                    var idxPayload = JSON.parse(Buffer.concat(idxChunks).toString('utf8') || '{}');
                    var idxKind = String(idxPayload.kind || '');
                    if (idxKind !== 'vod' && idxKind !== 'series' && idxKind !== 'live') {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Invalid kind' }));
                        return;
                    }
                    var idxRes = indexProxyCatalogItems(idxPayload.profileId, idxKind, idxPayload.items, idxPayload.sig);
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify(idxRes));
                } catch (eIdxPost) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }));
                }
            });
            return;
        }

        if (parsedUrl.pathname === '/timeshift/status') {
            var tsSess = activeTimeshiftSession;
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({
                ok: true,
                active: Boolean(tsSess && tsSess.active),
                bufferedSec: (tsSess && tsSess.ring) ? getTimeshiftBufferedSec(tsSess.ring) : 0,
                totalBytes: (tsSess && tsSess.ring) ? tsSess.ring.totalBytes : 0,
                maxBytes: MAX_TIMESHIFT_BYTES,
                maxSec: MAX_TIMESHIFT_SECONDS,
                channelName: (tsSess && tsSess.channelName) ? tsSess.channelName : '',
                startedAt: (tsSess && tsSess.startedAt) ? tsSess.startedAt : 0
            }));
            return;
        }

        if (parsedUrl.pathname === '/timeshift/stop') {
            stopActiveTimeshiftSession();
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ ok: true, active: false }));
            return;
        }

        if (parsedUrl.pathname === '/timeshift/start') {
            var tsRawUrl = String((parsedUrl.query && parsedUrl.query.url) || '').trim();
            var tsChName = String((parsedUrl.query && parsedUrl.query.name) || 'Live Channel').slice(0, 80);
            var tsCustomUa = sanitizeHeaderValue((parsedUrl.query && parsedUrl.query.ua) || '');
            var tsCustomRef = sanitizeHeaderValue((parsedUrl.query && parsedUrl.query.referer) || '');
            var tsCustomCookie = sanitizeHeaderValue((parsedUrl.query && parsedUrl.query.cookie) || '');
            if (!tsRawUrl) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Missing stream url for timeshift' }));
                return;
            }
            // Reusing active time-shift session for identical stream URL (single upstream connection)
            if (activeTimeshiftSession && activeTimeshiftSession.active && activeTimeshiftSession.url === tsRawUrl) {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({
                    ok: true,
                    active: true,
                    reused: true,
                    bufferedSec: getTimeshiftBufferedSec(activeTimeshiftSession.ring),
                    maxBytes: MAX_TIMESHIFT_BYTES,
                    maxSec: MAX_TIMESHIFT_SECONDS,
                    channelName: activeTimeshiftSession.channelName || tsChName
                }));
                return;
            }
            validateSafeUpstreamUrl(tsRawUrl, function(tsSsrfErr, initialTarget) {
                if (tsSsrfErr || !initialTarget) {
                    res.writeHead(403, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: tsSsrfErr ? tsSsrfErr.message : 'Blocked timeshift URL' }));
                    return;
                }
                stopActiveTimeshiftSession();
                var ring = createTimeshiftRingBuffer(MAX_TIMESHIFT_BYTES, MAX_TIMESHIFT_SECONDS);
                var sess = {
                    active: true,
                    url: tsRawUrl,
                    channelName: tsChName,
                    startedAt: Date.now(),
                    ring: ring,
                    listeners: [],
                    upReq: null,
                    upRes: null,
                    hlsTimer: null,
                    isHls: isLikelyHlsUrlStr(tsRawUrl)
                };
                activeTimeshiftSession = sess;
                var pushTsChunkAndBroadcast = function(chunk) {
                    if (!sess.active || !chunk || !chunk.length) return;
                    pushTimeshiftChunk(sess.ring, chunk, Date.now());
                    for (var li = sess.listeners.length - 1; li >= 0; li--) {
                        var listenerRes = sess.listeners[li];
                        try {
                            if (listenerRes.writableEnded || listenerRes.destroyed) {
                                sess.listeners.splice(li, 1);
                            } else if (!listenerRes.writableNeedDrain) {
                                listenerRes.write(chunk);
                            }
                        } catch (eWrTs) {
                            sess.listeners.splice(li, 1);
                        }
                    }
                };
                var buildTsHeaders = function(hostHdr) {
                    var h = { 'User-Agent': tsCustomUa || VLC_UA, 'Accept': '*/*', 'Host': hostHdr };
                    if (tsCustomRef) h.Referer = tsCustomRef;
                    if (tsCustomCookie) h.Cookie = tsCustomCookie;
                    return h;
                };
                var startHlsTimeshiftPoller = function(hlsMediaUrl) {
                    var seenSegs = {};
                    var seenOrder = [];
                    var activeMediaUrl = hlsMediaUrl;
                    var pollOnce = function() {
                        if (activeTimeshiftSession !== sess || !sess.active) return;
                        fetchUrlBufferSafe(activeMediaUrl, {
                            maxBytes: 1048576,
                            timeoutMs: 8000,
                            userAgent: tsCustomUa || VLC_UA,
                            headers: tsCustomRef ? { 'Referer': tsCustomRef } : {}
                        }, function(plErr, plRes) {
                            if (activeTimeshiftSession !== sess || !sess.active) return;
                            if (plErr || !plRes || plRes.statusCode >= 400) {
                                sess.hlsTimer = setTimeout(pollOnce, 3000);
                                return;
                            }
                            var parsedPl = parseHlsPlaylistText(plRes.buffer.toString('utf8'), activeMediaUrl);
                            if (parsedPl.isMaster && parsedPl.variants.length > 0) {
                                activeMediaUrl = parsedPl.variants[0].url;
                                sess.hlsTimer = setTimeout(pollOnce, 200);
                                return;
                            }
                            var queue = [];
                            for (var qi = 0; qi < parsedPl.segments.length; qi++) {
                                var segUrl = parsedPl.segments[qi].url;
                                if (!seenSegs[segUrl]) {
                                    seenSegs[segUrl] = true;
                                    seenOrder.push(segUrl);
                                    queue.push(segUrl);
                                }
                            }
                            while (seenOrder.length > 120) {
                                delete seenSegs[seenOrder.shift()];
                            }
                            var segIdx = 0;
                            var fetchNextSeg = function() {
                                if (activeTimeshiftSession !== sess || !sess.active) return;
                                if (segIdx >= queue.length) {
                                    var waitMs = Math.max(1500, Math.min(6000, Math.round((parsedPl.targetDurationSec || 4) * 500)));
                                    sess.hlsTimer = setTimeout(pollOnce, waitMs);
                                    return;
                                }
                                var sUrl = queue[segIdx++];
                                fetchUrlBufferSafe(sUrl, {
                                    maxBytes: 12 * 1024 * 1024,
                                    timeoutMs: 10000,
                                    userAgent: tsCustomUa || VLC_UA,
                                    headers: tsCustomRef ? { 'Referer': tsCustomRef } : {}
                                }, function(sErr, sRes) {
                                    if (activeTimeshiftSession !== sess || !sess.active) return;
                                    if (!sErr && sRes && sRes.statusCode < 400 && sRes.buffer && sRes.buffer.length) {
                                        pushTsChunkAndBroadcast(sRes.buffer);
                                    }
                                    fetchNextSeg();
                                });
                            };
                            fetchNextSeg();
                        });
                    };
                    pollOnce();
                };
                var openTimeshiftHop = function(targetUrlStr, preValidated, hopsLeft) {
                    if (activeTimeshiftSession !== sess || !sess.active || hopsLeft <= 0) {
                        if (activeTimeshiftSession === sess) {
                            sess.active = false;
                        }
                        return;
                    }
                    if (isLikelyHlsUrlStr(targetUrlStr)) {
                        sess.isHls = true;
                        startHlsTimeshiftPoller(targetUrlStr);
                        return;
                    }
                    var launchTs = function(safeTarget) {
                        if (activeTimeshiftSession !== sess || !sess.active) {
                            return;
                        }
                        var isTsHttps = safeTarget.protocol === 'https:';
                        var hClient = isTsHttps ? https : http;
                        var tsReq = hClient.request({
                            hostname: safeTarget.resolvedIp || safeTarget.hostname,
                            servername: safeTarget.hostname,
                            port: safeTarget.port || (isTsHttps ? 443 : 80),
                            path: safeTarget.path,
                            method: 'GET',
                            headers: buildTsHeaders(safeTarget.host),
                            agent: isTsHttps ? httpsAgent : httpAgent,
                            timeout: 20000,
                            rejectUnauthorized: false
                        }, function(tsRes) {
                            if (activeTimeshiftSession !== sess || !sess.active) {
                                try { tsRes.destroy(); } catch (eD) {}
                                return;
                            }
                            var sc = Number(tsRes.statusCode) || 200;
                            if ([301, 302, 303, 307, 308].indexOf(sc) !== -1 && tsRes.headers && tsRes.headers.location && hopsLeft > 1) {
                                var nextTsUrl = url.resolve(targetUrlStr, tsRes.headers.location);
                                try { tsRes.destroy(); } catch (eDr) {}
                                openTimeshiftHop(nextTsUrl, null, hopsLeft - 1);
                                return;
                            }
                            if (sc >= 400) {
                                try { tsRes.destroy(); } catch (eDe) {}
                                if (activeTimeshiftSession === sess) {
                                    sess.active = false;
                                }
                                return;
                            }
                            var tsCt = String((tsRes.headers && tsRes.headers['content-type']) || '').toLowerCase();
                            if (tsCt.indexOf('mpegurl') !== -1 || tsCt.indexOf('x-mpegurl') !== -1) {
                                try { tsRes.destroy(); } catch (eHlsD) {}
                                sess.isHls = true;
                                startHlsTimeshiftPoller(targetUrlStr);
                                return;
                            }
                            sess.upRes = tsRes;
                            tsRes.on('data', function(chunk) {
                                pushTsChunkAndBroadcast(chunk);
                            });
                            tsRes.on('end', function() {
                                if (activeTimeshiftSession === sess) {
                                    sess.active = false;
                                }
                            });
                            tsRes.on('error', function() {
                                if (activeTimeshiftSession === sess) {
                                    sess.active = false;
                                }
                            });
                        });
                        sess.upReq = tsReq;
                        tsReq.on('socket', function(sock) {
                            guardUpstreamSocketLookup(sock, tsReq);
                        });
                        tsReq.on('timeout', function() {
                            try { tsReq.abort(); } catch (eTsTo) {}
                            if (activeTimeshiftSession === sess) {
                                sess.active = false;
                            }
                        });
                        tsReq.on('error', function() {
                            if (activeTimeshiftSession === sess) {
                                sess.active = false;
                            }
                        });
                        tsReq.end();
                    };
                    if (preValidated) {
                        launchTs(preValidated);
                    } else {
                        validateSafeUpstreamUrl(targetUrlStr, function(hopErr, hopTarget) {
                            if (hopErr || !hopTarget) {
                                if (activeTimeshiftSession === sess) {
                                    sess.active = false;
                                }
                                return;
                            }
                            launchTs(hopTarget);
                        });
                    }
                };
                openTimeshiftHop(tsRawUrl, initialTarget, 5);
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({
                    ok: true,
                    active: true,
                    isHls: sess.isHls,
                    maxBytes: MAX_TIMESHIFT_BYTES,
                    maxSec: MAX_TIMESHIFT_SECONDS,
                    channelName: tsChName
                }));
            });
            return;
        }

        if (parsedUrl.pathname === '/timeshift/stream') {
            var tsPlaySess = activeTimeshiftSession;
            if (!tsPlaySess || !tsPlaySess.ring) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'No active timeshift buffer' }));
                return;
            }
            if (tsPlaySess.listeners.length >= 4) {
                res.writeHead(503, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Too many active timeshift stream listeners' }));
                return;
            }
            var seekBackSec = parseInt((parsedUrl.query && parsedUrl.query.seekSec) || '0', 10) || 0;
            res.writeHead(200, {
                'Content-Type': 'video/mp2t',
                'Cache-Control': 'no-store',
                'Transfer-Encoding': 'chunked'
            });
            var initialSlice = getTimeshiftSliceFromOffset(tsPlaySess.ring, seekBackSec);
            for (var si = 0; si < initialSlice.length; si++) {
                try {
                    if (initialSlice[si] && initialSlice[si].buf && !res.writableNeedDrain) {
                        res.write(initialSlice[si].buf);
                    }
                } catch (eTsInit) {
                    break;
                }
            }
            tsPlaySess.listeners.push(res);
            bindPrematureClientAbort(req, res, function() {
                var idx = tsPlaySess.listeners.indexOf(res);
                if (idx !== -1) {
                    tsPlaySess.listeners.splice(idx, 1);
                }
            });
            return;
        }

        if (parsedUrl.pathname === '/record') {
            var recAction = String((parsedUrl.query && parsedUrl.query.action) || 'status').toLowerCase();
            if (recAction === 'nas_config') {
                if (req.method === 'POST') {
                    var ncParts = [];
                    var ncBytes = 0;
                    var ncTooBig = false;
                    var ncErrored = false;
                    req.on('error', function() {
                        ncErrored = true;
                        ncParts = [];
                    });
                    req.on('data', function(c) {
                        if (ncErrored || ncTooBig) return;
                        var b = Buffer.isBuffer(c) ? c : allocBufferUtf8(c);
                        ncBytes += b.length;
                        if (ncBytes > 16384) {
                            ncTooBig = true;
                            ncParts = [];
                            return;
                        }
                        ncParts.push(b);
                    });
                    req.on('end', function() {
                        if (ncErrored) return;
                        if (ncTooBig) {
                            res.writeHead(413, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false, error: 'NAS config payload too large' }));
                            return;
                        }
                        try {
                            var body = JSON.parse(Buffer.concat(ncParts).toString('utf8') || '{}');
                            var check = validateNasTargetConfig(body.target || '');
                            if (!check.ok) {
                                res.writeHead(400, { 'Content-Type': 'application/json' });
                                res.end(JSON.stringify({ ok: false, error: check.error }));
                                return;
                            }
                            nasTargetConfig = {
                                target: check.normalized,
                                type: check.type,
                                autoExport: Boolean(body.autoExport),
                                username: String(body.username || '').slice(0, 64),
                                password: String(body.password || '').slice(0, 128)
                            };
                            fs.writeFile(NAS_CONFIG_PATH, JSON.stringify(nasTargetConfig), 'utf8', function() {
                                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                                res.end(JSON.stringify({
                                    ok: true,
                                    target: nasTargetConfig.target,
                                    type: nasTargetConfig.type,
                                    autoExport: nasTargetConfig.autoExport,
                                    hasAuth: Boolean(nasTargetConfig.username)
                                }));
                            });
                        } catch (eNc) {
                            res.writeHead(400, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false, error: 'Invalid NAS config JSON' }));
                        }
                    });
                    return;
                }
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({
                    ok: true,
                    target: nasTargetConfig.target || '',
                    type: nasTargetConfig.type || 'none',
                    autoExport: Boolean(nasTargetConfig.autoExport),
                    hasAuth: Boolean(nasTargetConfig.username)
                }));
                return;
            }
            if (recAction === 'nas_test') {
                var testTarget = String((parsedUrl.query && parsedUrl.query.target) || nasTargetConfig.target || '').trim();
                var testCheck = validateNasTargetConfig(testTarget);
                if (!testCheck.ok) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: testCheck.error }));
                    return;
                }
                if (testCheck.type === 'none') {
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: true, type: 'none', message: 'Using local TV DVR storage (' + DVR_DIR + ')' }));
                    return;
                }
                if (testCheck.type === 'local') {
                    try {
                        ensureDirSyncSafe(testCheck.normalized);
                    } catch (eMkNas) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Mounted NAS path cannot be created: ' + (eMkNas && eMkNas.message ? eMkNas.message : 'permission denied') }));
                        return;
                    }
                    var probeFile = path.join(testCheck.normalized, '.vortix_write_probe');
                    fs.writeFile(probeFile, 'ok', 'utf8', function(wErr) {
                        if (wErr) {
                            res.writeHead(400, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false, error: 'Mounted NAS path is not writable: ' + (wErr.message || 'permission denied') }));
                            return;
                        }
                        fs.unlink(probeFile, function() {
                            res.writeHead(200, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: true, type: 'local', message: 'Writable mounted NAS path verified: ' + testCheck.normalized }));
                        });
                    });
                    return;
                }
                var parsedTest = url.parse(testCheck.normalized);
                var nasTestResponded = false;
                var sendNasTestResp = function(statusCode, payloadObj) {
                    if (nasTestResponded || res.headersSent || res.writableEnded) return;
                    nasTestResponded = true;
                    res.writeHead(statusCode, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify(payloadObj));
                };
                dns.lookup(parsedTest.hostname, function(nasDnsErr, resolvedTestIp) {
                    if (nasDnsErr || !resolvedTestIp || isBlockedUpstreamIp(resolvedTestIp) || !isPrivateLanHost(resolvedTestIp)) {
                        sendNasTestResp(403, { ok: false, error: 'NAS WebDAV host must resolve to a safe private LAN IP address' });
                        return;
                    }
                    var hModT = parsedTest.protocol === 'https:' ? https : http;
                    var testHdrs = { 'Host': parsedTest.host };
                    if (nasTargetConfig && nasTargetConfig.username) {
                        var tCreds = allocBufferUtf8(nasTargetConfig.username + ':' + (nasTargetConfig.password || '')).toString('base64');
                        testHdrs['Authorization'] = 'Basic ' + tCreds;
                    }
                    var tReq = hModT.request({
                        hostname: resolvedTestIp,
                        servername: parsedTest.hostname,
                        port: parsedTest.port || (parsedTest.protocol === 'https:' ? 443 : 80),
                        path: parsedTest.path || '/',
                        method: 'OPTIONS',
                        headers: testHdrs,
                        rejectUnauthorized: false,
                        timeout: 5000
                    }, function(tRes) {
                        tRes.resume();
                        sendNasTestResp(200, { ok: true, type: 'webdav', status: tRes.statusCode, message: 'LAN WebDAV host reachable (HTTP ' + tRes.statusCode + ')' });
                    });
                    tReq.on('socket', function(sock) {
                        guardUpstreamSocketLookup(sock, tReq);
                    });
                    tReq.on('error', function(eT) {
                        sendNasTestResp(502, { ok: false, error: 'LAN NAS unreachable: ' + (eT && eT.message ? eT.message : 'connection failed') });
                    });
                    tReq.on('timeout', function() {
                        try { tReq.abort(); } catch (eAbT) {}
                        sendNasTestResp(504, { ok: false, error: 'LAN NAS probe timed out' });
                    });
                    tReq.end();
                });
                return;
            }
            if (recAction === 'nas_export') {
                var expFile = sanitizeDvrFileName(parsedUrl.query && parsedUrl.query.file);
                exportDvrFileToNas(expFile, function(expErr, expInfo) {
                    if (expErr) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: expErr.message || 'NAS export failed' }));
                        return;
                    }
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({ ok: true, exported: expInfo }));
                });
                return;
            }
            if (recAction === 'schedule_list') {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({
                    ok: true,
                    schedules: scheduledDvrJobs
                }));
                return;
            }
            if (recAction === 'schedule_add') {
                var handleScheduleAdd = function(rawObj) {
                    var normJob = normalizeScheduledRecording(rawObj);
                    if (!normJob) {
                        res.writeHead(400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: false, error: 'Missing valid url, startTs, or stopTs for scheduled DVR recording' }));
                        return;
                    }
                    validateSafeUpstreamUrl(normJob.url, function(ssrfErr, safeTarget) {
                        if (ssrfErr || !safeTarget) {
                            res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                            res.end(JSON.stringify({ ok: false, error: ssrfErr ? ssrfErr.message : 'Blocked scheduled DVR URL' }));
                            return;
                        }
                        var updatedList = [];
                        for (var si = 0; si < scheduledDvrJobs.length; si++) {
                            var exJob = scheduledDvrJobs[si];
                            if (!exJob) {
                                continue;
                            }
                            if (exJob.id === normJob.id || (exJob.chId && exJob.chId === normJob.chId && Number(exJob.startTs) === Number(normJob.startTs))) {
                                continue;
                            }
                            updatedList.push(exJob);
                        }
                        updatedList.push(normJob);
                        updatedList.sort(function(a, b) {
                            return Number(a.startTs || 0) - Number(b.startTs || 0);
                        });
                        scheduledDvrJobs = updatedList;
                        saveScheduledDvrJobsSync();
                        var curSec = Math.floor(Date.now() / 1000);
                        if (normJob.startTs <= curSec && curSec < (normJob.stopTs - 10)) {
                            tickScheduledDvrJobs();
                        }
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, schedule: normJob, schedules: scheduledDvrJobs }));
                    });
                };
                if (req.method === 'POST') {
                    var sParts = [];
                    var sBytes = 0;
                    var sTooBig = false;
                    var sErrored = false;
                    req.on('error', function() {
                        sErrored = true;
                        sParts = [];
                    });
                    req.on('data', function(ch) {
                        if (sErrored || sTooBig) {
                            return;
                        }
                        var bc = Buffer.isBuffer(ch) ? ch : allocBufferUtf8(ch);
                        sBytes += bc.length;
                        if (sBytes > 65536) {
                            sTooBig = true;
                            sParts = [];
                            return;
                        }
                        sParts.push(bc);
                    });
                    req.on('end', function() {
                        if (sErrored) {
                            return;
                        }
                        if (sTooBig) {
                            res.writeHead(413, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
                            return;
                        }
                        try {
                            var bodyObj = JSON.parse(Buffer.concat(sParts).toString('utf8') || '{}');
                            sParts = [];
                            handleScheduleAdd(bodyObj);
                        } catch (eSb) {
                            res.writeHead(400, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }));
                        }
                    });
                } else {
                    handleScheduleAdd(parsedUrl.query || {});
                }
                return;
            }
            if (recAction === 'schedule_cancel') {
                var cancelId = String((parsedUrl.query && parsedUrl.query.id) || '').trim();
                var cancelChId = String((parsedUrl.query && parsedUrl.query.chId) || '').trim();
                var cancelStartTs = Number((parsedUrl.query && parsedUrl.query.startTs) || 0);
                var cancelMatchFn = function(job) {
                    if (!job) return false;
                    if (cancelId && job.id === cancelId) return true;
                    if (cancelChId && cancelStartTs > 0 && job.chId === cancelChId && Number(job.startTs) === cancelStartTs) return true;
                    return false;
                };
                var kept = [];
                var removedAny = false;
                for (var ci = 0; ci < scheduledDvrJobs.length; ci++) {
                    if (cancelMatchFn(scheduledDvrJobs[ci])) {
                        removedAny = true;
                        if (activeRecordingSession && activeRecordingSession.scheduleId === scheduledDvrJobs[ci].id) {
                            stopActiveRecordingSession();
                        }
                    } else {
                        kept.push(scheduledDvrJobs[ci]);
                    }
                }
                scheduledDvrJobs = kept;
                if (removedAny) {
                    saveScheduledDvrJobsSync();
                }
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: true, cancelled: removedAny, schedules: scheduledDvrJobs }));
                return;
            }
            if (recAction === 'list') {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({
                    ok: true,
                    dataDir: DVR_DIR,
                    recordings: listDvrRecordingsSync(),
                    schedules: scheduledDvrJobs,
                    active: Boolean(activeRecordingSession && activeRecordingSession.active),
                    activeFile: (activeRecordingSession && activeRecordingSession.fileName) ? activeRecordingSession.fileName : ''
                }));
                return;
            }
            if (recAction === 'delete') {
                var delClipName = sanitizeDvrFileName(parsedUrl.query && parsedUrl.query.file);
                if (!delClipName) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Invalid recording file name' }));
                    return;
                }
                if (activeRecordingSession && activeRecordingSession.active && activeRecordingSession.fileName === delClipName) {
                    stopActiveRecordingSession();
                }
                fs.unlink(path.join(DVR_DIR, delClipName), function(unErr) {
                    if (unErr) {
                        res.writeHead(404, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: 'Recording not found' }));
                        return;
                    }
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({ ok: true, deleted: delClipName }));
                });
                return;
            }
            if (recAction === 'play') {
                var playClipName = sanitizeDvrFileName(parsedUrl.query && parsedUrl.query.file);
                if (!playClipName) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Invalid DVR file name' }));
                    return;
                }
                var playFileFull = path.join(DVR_DIR, playClipName);
                fs.stat(playFileFull, function(stErr, st) {
                    if (stErr || !st || !st.isFile()) {
                        res.writeHead(404, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: 'DVR recording not found' }));
                        return;
                    }
                    var totalSize = st.size || 0;
                    var rangeHdr = String((req.headers && req.headers.range) || '');
                    if (rangeHdr && totalSize > 0) {
                        var mRange = /^bytes=(\d*)-(\d*)$/i.exec(rangeHdr.trim());
                        if (mRange) {
                            var start = mRange[1] ? parseInt(mRange[1], 10) : 0;
                            var end = mRange[2] ? parseInt(mRange[2], 10) : (totalSize - 1);
                            if (start >= totalSize || end >= totalSize || start > end) {
                                res.writeHead(416, { 'Content-Range': 'bytes */' + totalSize });
                                res.end();
                                return;
                            }
                            var chunkLen = (end - start) + 1;
                            res.writeHead(206, {
                                'Content-Range': 'bytes ' + start + '-' + end + '/' + totalSize,
                                'Accept-Ranges': 'bytes',
                                'Content-Length': String(chunkLen),
                                'Content-Type': 'video/mp2t',
                                'Cache-Control': 'no-store'
                            });
                            if (req.method === 'HEAD') {
                                res.end();
                                return;
                            }
                            pipeFileStreamSafely(playFileFull, { start: start, end: end }, res);
                            return;
                        }
                    }
                    res.writeHead(200, {
                        'Accept-Ranges': 'bytes',
                        'Content-Length': String(totalSize),
                        'Content-Type': 'video/mp2t',
                        'Cache-Control': 'no-store'
                    });
                    if (req.method === 'HEAD') {
                        res.end();
                        return;
                    }
                    pipeFileStreamSafely(playFileFull, null, res);
                });
                return;
            }
            if (recAction === 'stop') {
                var stoppedSess = stopActiveRecordingSession();
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({
                    active: false,
                    stopped: Boolean(stoppedSess),
                    file: stoppedSess ? stoppedSess.filePath : '',
                    fileName: stoppedSess ? (stoppedSess.fileName || '') : '',
                    bytes: stoppedSess ? stoppedSess.bytes : 0,
                    elapsedSec: stoppedSess ? Math.max(1, Math.round((stoppedSess.stoppedAt - stoppedSess.startedAt) / 1000)) : 0
                }));
                return;
            }
            if (recAction === 'start' && parsedUrl.query && parsedUrl.query.url) {
                var recUrl = String(parsedUrl.query.url || '').trim();
                var recUaOverride = sanitizeHeaderValue((req.headers && req.headers['x-proxy-ua']) || parsedUrl.query.ua || '');
                var recRefOverride = sanitizeHeaderValue((req.headers && req.headers['x-proxy-referer']) || parsedUrl.query.referer || parsedUrl.query.ref || '');
                var reqMaxMb = parseInt(String((parsedUrl.query && parsedUrl.query.maxMb) || '1024'), 10) || 1024;
                var reqMaxMin = parseInt(String((parsedUrl.query && parsedUrl.query.maxMin) || '120'), 10) || 120;
                startDvrRecordingSession({
                    url: recUrl,
                    name: String(parsedUrl.query.name || 'channel'),
                    ua: recUaOverride,
                    referer: recRefOverride,
                    maxBytes: Math.max(64, Math.min(4096, reqMaxMb)) * 1024 * 1024,
                    maxDurationMs: Math.max(5, Math.min(360, reqMaxMin)) * 60000
                }, function(startErr, startedSess) {
                    if (startErr || !startedSess) {
                        res.writeHead(403, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: startErr ? startErr.message : 'Blocked recording URL' }));
                        return;
                    }
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    res.end(JSON.stringify({
                        active: true,
                        file: startedSess.filePath,
                        fileName: startedSess.fileName,
                        bytes: 0,
                        elapsedSec: 0
                    }));
                });
                return;
            }
            var curRec = activeRecordingSession;
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({
                active: Boolean(curRec && curRec.active),
                file: curRec ? curRec.filePath : '',
                fileName: curRec ? (curRec.fileName || '') : '',
                bytes: curRec ? curRec.bytes : 0,
                elapsedSec: (curRec && curRec.active) ? Math.max(0, Math.round((Date.now() - curRec.startedAt) / 1000)) : 0
            }));
            return;
        }

        if (parsedUrl.pathname === '/vod-resolve' && ((parsedUrl.query && parsedUrl.query.url) || req.headers['x-target-url'])) {
            var rawVodUrl = String((parsedUrl.query && parsedUrl.query.url) || req.headers['x-target-url'] || '').trim();
            var customVodUa = String((parsedUrl.query && parsedUrl.query.ua) || req.headers['x-vod-ua'] || VLC_UA).trim();
            var customVodRef = String((parsedUrl.query && parsedUrl.query.referer) || req.headers['x-vod-referer'] || lastPortalReferer || '').trim();
            var customVodCookie = String((parsedUrl.query && parsedUrl.query.cookie) || req.headers['x-vod-cookie'] || '').trim();
            var abortedMetaBeforeResolve = abortActiveTrackMetaRequests();
            var resolveDone = false;
            var sendResolveResult = function(payload) {
                if (resolveDone) {
                    return;
                }
                resolveDone = true;
                if (!res.headersSent) {
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                }
                try {
                    res.end(JSON.stringify(payload));
                } catch (eResEnd) {}
            };
            var followVodRedirect = function(candidateUrl, hopsLeft, retriedBusy) {
                if (resolveDone) {
                    return;
                }
                if (hopsLeft <= 0) {
                    sendResolveResult({ ok: true, finalUrl: candidateUrl, redirected: candidateUrl !== rawVodUrl, status: 200 });
                    return;
                }
                validateSafeUpstreamUrl(candidateUrl, function(ssrfErr, safeTarget) {
                    if (ssrfErr || !safeTarget) {
                        sendResolveResult({ ok: false, finalUrl: rawVodUrl, error: ssrfErr ? ssrfErr.message : 'Blocked URL' });
                        return;
                    }
                    var isHttpsVod = safeTarget.protocol === 'https:';
                    var vClient = isHttpsVod ? https : http;
                    var vHeaders = {
                        'User-Agent': customVodUa || VLC_UA,
                        'Accept': '*/*',
                        'Range': 'bytes=0-0',
                        'Connection': 'close',
                        'Host': safeTarget.host
                    };
                    if (customVodRef) {
                        vHeaders.Referer = customVodRef;
                    }
                    if (customVodCookie) {
                        vHeaders.Cookie = customVodCookie;
                    }
                    var vReq = vClient.request({
                        hostname: safeTarget.resolvedIp || safeTarget.hostname,
                        port: safeTarget.port,
                        path: safeTarget.path,
                        method: 'GET',
                        headers: vHeaders,
                        servername: safeTarget.hostname,
                        agent: false,
                        timeout: 3200,
                        rejectUnauthorized: false
                    }, function(vRes) {
                        vRes.on('error', function() {
                            sendResolveResult({ ok: true, finalUrl: candidateUrl, redirected: candidateUrl !== rawVodUrl, status: 0 });
                        });
                        var sc = Number(vRes.statusCode) || 200;
                        if ([301, 302, 303, 307, 308].indexOf(sc) !== -1 && vRes.headers && vRes.headers.location) {
                            var nextLoc = url.resolve(candidateUrl, vRes.headers.location);
                            try {
                                vRes.destroy();
                            } catch (eD1) {}
                            followVodRedirect(nextLoc, hopsLeft - 1, retriedBusy);
                            return;
                        }
                        var cType = String((vRes.headers && vRes.headers['content-type']) || '');
                        var aRanges = String((vRes.headers && vRes.headers['accept-ranges']) || '');
                        try {
                            vRes.destroy();
                        } catch (eD2) {}
                        if ((sc === 401 || sc === 429 || sc === 503) && !retriedBusy && !resolveDone) {
                            setTimeout(function() {
                                followVodRedirect(candidateUrl, hopsLeft, true);
                            }, 180);
                            return;
                        }
                        sendResolveResult({
                            ok: sc < 400,
                            finalUrl: candidateUrl,
                            redirected: candidateUrl !== rawVodUrl,
                            status: sc,
                            contentType: cType,
                            acceptRanges: aRanges || 'bytes'
                        });
                    });
                    vReq.on('socket', function(sock) {
                        guardUpstreamSocketLookup(sock, vReq);
                    });
                    vReq.on('timeout', function() {
                        try {
                            vReq.abort();
                        } catch (eVt) {}
                        sendResolveResult({ ok: true, finalUrl: candidateUrl, redirected: candidateUrl !== rawVodUrl, status: 0 });
                    });
                    vReq.on('error', function() {
                        sendResolveResult({ ok: true, finalUrl: candidateUrl, redirected: candidateUrl !== rawVodUrl, status: 0 });
                    });
                    vReq.end();
                });
            };
            if (abortedMetaBeforeResolve > 0) {
                setTimeout(function() {
                    followVodRedirect(rawVodUrl, 5, false);
                }, 90);
            } else {
                followVodRedirect(rawVodUrl, 5, false);
            }
            return;
        }

        if (parsedUrl.pathname === '/track-meta' && ((parsedUrl.query && parsedUrl.query.url) || req.headers['x-target-url'])) {
            var rawMetaUrl = String((parsedUrl.query && parsedUrl.query.url) || req.headers['x-target-url'] || '').trim();
            var metaUa = String((parsedUrl.query && parsedUrl.query.ua) || req.headers['x-vod-ua'] || VLC_UA).trim();
            var metaRef = String((parsedUrl.query && parsedUrl.query.referer) || req.headers['x-vod-referer'] || lastPortalReferer || '').trim();
            var metaCookie = String((parsedUrl.query && parsedUrl.query.cookie) || req.headers['x-vod-cookie'] || '').trim();
            var cachedMetaEntry = trackMetaCache[rawMetaUrl];
            if (cachedMetaEntry && (Date.now() - cachedMetaEntry.ts) < TRACK_META_CACHE_TTL_MS) {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify(cachedMetaEntry.data));
                return;
            }
            var metaDone = false;
            var activeMetaReq = null;
            var activeMetaRes = null;
            var unbindMetaClientAbort = function() {};
            var forceAbortThisMeta = function() {
                if (metaDone) {
                    return;
                }
                metaDone = true;
                unregisterTrackMetaAbort(forceAbortThisMeta);
                unbindMetaClientAbort();
                if (activeMetaReq) {
                    try { activeMetaReq.abort(); } catch (eTmReqAb) {}
                    activeMetaReq = null;
                }
                if (activeMetaRes) {
                    try { activeMetaRes.destroy(); } catch (eTmResAb) {}
                    activeMetaRes = null;
                }
                if (!res.headersSent) {
                    try {
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    } catch (eTmWh) {}
                }
                if (!res.writableEnded && !res.finished) {
                    try {
                        res.end(JSON.stringify({ ok: false, aborted: true, format: 'unknown', audio: [], subtitles: [] }));
                    } catch (eTmEnd) {}
                }
            };
            registerTrackMetaAbort(forceAbortThisMeta);
            unbindMetaClientAbort = bindPrematureClientAbort(req, res, forceAbortThisMeta);
            var sendMetaResult = function(payload, cacheable) {
                if (metaDone) {
                    return;
                }
                metaDone = true;
                unregisterTrackMetaAbort(forceAbortThisMeta);
                unbindMetaClientAbort();
                activeMetaReq = null;
                activeMetaRes = null;
                if (cacheable) {
                    trackMetaCache[rawMetaUrl] = { ts: Date.now(), data: payload };
                    var tmKeys = Object.keys(trackMetaCache);
                    if (tmKeys.length > 50) {
                        delete trackMetaCache[tmKeys[0]];
                    }
                }
                if (!res.headersSent) {
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                }
                try {
                    res.end(JSON.stringify(payload));
                } catch (eMetaEnd) {}
            };
            var parseContentRangeTotal = function(hdrs) {
                if (!hdrs) {
                    return 0;
                }
                var cr = String(hdrs['content-range'] || '');
                var mCr = cr.match(/bytes\s+\d+-\d+\/(\d+)/i);
                if (mCr && mCr[1]) {
                    return Number(mCr[1]) || 0;
                }
                return 0;
            };
            var fetchMetaRange = function(targetUrl, rangeStart, maxBytes, hopsLeft, cb) {
                if (metaDone) {
                    return;
                }
                if (hopsLeft <= 0) {
                    cb(null, null, '', targetUrl, 0);
                    return;
                }
                validateSafeUpstreamUrl(targetUrl, function(ssrfErr, safeTarget) {
                    if (metaDone) {
                        return;
                    }
                    if (ssrfErr || !safeTarget) {
                        cb(ssrfErr || new Error('Blocked URL'), null, '', targetUrl, 0);
                        return;
                    }
                    var isHttpsM = safeTarget.protocol === 'https:';
                    var mClient = isHttpsM ? https : http;
                    var mHeaders = {
                        'User-Agent': metaUa || VLC_UA,
                        'Accept': '*/*',
                        'Range': 'bytes=' + rangeStart + '-' + (rangeStart + maxBytes - 1),
                        'Connection': 'close',
                        'Host': safeTarget.host
                    };
                    if (metaRef) {
                        mHeaders.Referer = metaRef;
                    }
                    if (metaCookie) {
                        mHeaders.Cookie = metaCookie;
                    }
                    var settled = false;
                    var finishRange = function(err, buf, cType, finalU, totalSize) {
                        if (settled) {
                            return;
                        }
                        settled = true;
                        activeMetaReq = null;
                        activeMetaRes = null;
                        cb(err, buf, cType, finalU, totalSize || 0);
                    };
                    var mReq = mClient.request({
                        hostname: safeTarget.resolvedIp || safeTarget.hostname,
                        port: safeTarget.port,
                        path: safeTarget.path,
                        method: 'GET',
                        headers: mHeaders,
                        servername: safeTarget.hostname,
                        agent: false,
                        timeout: 4000,
                        rejectUnauthorized: false
                    }, function(mRes) {
                        activeMetaRes = mRes;
                        if (metaDone) {
                            try { mRes.destroy(); } catch (eLateM) {}
                            return;
                        }
                        var sc = Number(mRes.statusCode) || 200;
                        if ([301, 302, 303, 307, 308].indexOf(sc) !== -1 && mRes.headers && mRes.headers.location) {
                            var nextMUrl = url.resolve(targetUrl, mRes.headers.location);
                            try { mRes.destroy(); } catch (eMD1) {}
                            fetchMetaRange(nextMUrl, rangeStart, maxBytes, hopsLeft - 1, finishRange);
                            return;
                        }
                        if (sc >= 400) {
                            try { mRes.destroy(); } catch (eMD2) {}
                            finishRange(new Error('HTTP ' + sc), null, '', targetUrl, 0);
                            return;
                        }
                        var cType = String((mRes.headers && mRes.headers['content-type']) || '');
                        var totalSize = parseContentRangeTotal(mRes.headers);
                        var chunks = [];
                        var totalLen = 0;
                        mRes.on('data', function(chunk) {
                            if (settled || metaDone) {
                                return;
                            }
                            chunks.push(chunk);
                            totalLen += chunk.length;
                            if (totalLen >= maxBytes) {
                                try { mRes.destroy(); } catch (eMD3) {}
                                finishRange(null, Buffer.concat(chunks, totalLen).slice(0, maxBytes), cType, targetUrl, totalSize);
                            }
                        });
                        mRes.on('end', function() {
                            finishRange(null, totalLen > 0 ? Buffer.concat(chunks, totalLen) : allocBufferZero(0), cType, targetUrl, totalSize);
                        });
                        mRes.on('error', function() {
                            finishRange(null, totalLen > 0 ? Buffer.concat(chunks, totalLen) : allocBufferZero(0), cType, targetUrl, totalSize);
                        });
                    });
                    activeMetaReq = mReq;
                    mReq.on('socket', function(sock) {
                        guardUpstreamSocketLookup(sock, mReq);
                    });
                    mReq.on('timeout', function() {
                        try { mReq.abort(); } catch (eMt) {}
                        finishRange(new Error('timeout'), null, '', targetUrl, 0);
                    });
                    mReq.on('error', function(e) {
                        finishRange(e, null, '', targetUrl, 0);
                    });
                    mReq.end();
                });
            };
            fetchMetaRange(rawMetaUrl, 0, TRACK_META_MAX_BYTES, 5, function(err, headBuf, cType, finalMetaUrl, totalSize) {
                if (metaDone) {
                    return;
                }
                if (err || !headBuf || headBuf.length === 0) {
                    sendMetaResult({ ok: false, format: 'unknown', audio: [], subtitles: [] }, false);
                    return;
                }
                var parsed = extractTrackMetaFromBuffer(headBuf, cType, finalMetaUrl);
                if (parsed.format === 'mkv' && parsed.subtitles.length === 0 && parsed.audio.length === 0 && parsed.tracksOffset && parsed.tracksOffset >= TRACK_META_MAX_BYTES) {
                    // MKV Tracks element muxed near end of file — perform one bounded Range fetch at SeekHead offset
                    fetchMetaRange(finalMetaUrl, parsed.tracksOffset, 131072, 2, function(err2, tailBuf) {
                        if (metaDone) {
                            return;
                        }
                        if (!err2 && tailBuf && tailBuf.length > 8) {
                            var tailParsed = parseMkvTrackMeta(tailBuf);
                            sendMetaResult({
                                ok: true,
                                format: 'mkv',
                                audio: tailParsed.audio || [],
                                subtitles: tailParsed.subtitles || []
                            }, true);
                        } else {
                            sendMetaResult({ ok: true, format: 'mkv', audio: [], subtitles: [] }, true);
                        }
                    });
                    return;
                }
                if (parsed.format === 'mp4' && parsed.subtitles.length === 0 && parsed.audio.length === 0 && totalSize > TRACK_META_MAX_BYTES) {
                    var hasKnownMoovOffset = Boolean(parsed.moovOffset && parsed.moovOffset > 0 && parsed.moovOffset < totalSize);
                    var tailLen = hasKnownMoovOffset ? Math.min(3145728, Math.max(65536, totalSize - parsed.moovOffset)) : 524288;
                    var tailStart = hasKnownMoovOffset ? parsed.moovOffset : Math.max(0, totalSize - tailLen);
                    fetchMetaRange(finalMetaUrl, tailStart, tailLen, 2, function(err3, mp4TailBuf) {
                        if (metaDone) {
                            return;
                        }
                        if (!err3 && mp4TailBuf && mp4TailBuf.length > 16) {
                            var moovSlice = findMp4MoovSlice(mp4TailBuf);
                            if (moovSlice) {
                                var mp4TailParsed = parseMp4TrackMeta(moovSlice);
                                sendMetaResult({
                                    ok: true,
                                    format: 'mp4',
                                    audio: mp4TailParsed.audio || [],
                                    subtitles: mp4TailParsed.subtitles || []
                                }, true);
                                return;
                            }
                        }
                        sendMetaResult({ ok: true, format: 'mp4', audio: [], subtitles: [] }, true);
                    });
                    return;
                }
                sendMetaResult({
                    ok: true,
                    format: parsed.format || 'unknown',
                    audio: parsed.audio || [],
                    subtitles: parsed.subtitles || []
                }, true);
            });
            return;
        }

        if (parsedUrl.pathname === '/trailer-embed') {
            var embedVid = String((parsedUrl.query && parsedUrl.query.v) || '').trim();
            var embedAltsRaw = String((parsedUrl.query && parsedUrl.query.alts) || '').trim();
            var embedTitle = String((parsedUrl.query && parsedUrl.query.title) || 'Official Trailer').slice(0, 120);
            var embedQuery = String((parsedUrl.query && parsedUrl.query.q) || '').trim().slice(0, 140);
            var embedUiGlass = String((parsedUrl.query && parsedUrl.query.ui) || '').trim().toLowerCase() === 'glass';
            if (!/^[a-zA-Z0-9_-]{11}$/.test(embedVid)) {
                res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
                res.end('<!DOCTYPE html><html><body style="background:#04070f;color:#e2e8f0;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;"><div>Invalid trailer video ID. Press GREEN to search in Samsung YouTube TV App.</div></body></html>');
                return;
            }
            var altList = [];
            var rawParts = embedAltsRaw ? embedAltsRaw.split(',') : [];
            for (var ai = 0; ai < rawParts.length; ai++) {
                var candidateId = String(rawParts[ai] || '').trim();
                if (/^[a-zA-Z0-9_-]{11}$/.test(candidateId) && candidateId !== embedVid && altList.indexOf(candidateId) === -1) {
                    altList.push(candidateId);
                }
            }
            var allIds = [embedVid].concat(altList).slice(0, 5);
            var originHost = 'http://' + (req.headers.host || ('127.0.0.1:' + activeListenPort));
            var safeOriginHostJs = JSON.stringify(originHost).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
            var safeEmbedQueryJs = JSON.stringify(embedQuery).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
            var safeTitleHtml = embedTitle.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
            var embedHtml = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + safeTitleHtml + '</title>' +
                '<style>html,body,#player-wrap,#yt-frame{margin:0;padding:0;width:100%;height:100%;background:transparent !important;background-color:transparent !important;overflow:hidden;font-family:sans-serif;color:#e2e8f0;}' +
                '#player-wrap{position:relative;}' +
                '#fallback-msg{display:none;position:absolute;top:0;right:0;bottom:0;left:0;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:32px;background:#070b14;box-sizing:border-box;}' +
                '#fallback-msg.visible{display:flex;}' +
                '.fb-card{display:flex;flex-direction:column;align-items:center;justify-content:center;max-width:680px;box-sizing:border-box;}' +
                '.title{font-size:22px;font-weight:700;margin-bottom:10px;color:#f8fafc;}' +
                '.sub{font-size:16px;color:#94a3b8;max-width:620px;line-height:1.5;margin-bottom:18px;}' +
                '.fb-actions{display:flex;justify-content:center;flex-wrap:wrap;}' +
                '.fb-btn{cursor:pointer;border:1px solid #334155;background:#1e293b;color:#f8fafc;padding:10px 18px;border-radius:8px;font-size:15px;font-weight:700;margin:0 6px 8px 6px;}' +
                '.fb-btn.primary{background:#15803d;border-color:#22c55e;}' +
                'body.ui-glass #fallback-msg{background:radial-gradient(ellipse 76% 64% at 50% 22%,rgba(96,165,250,0.24) 0%,transparent 62%),radial-gradient(ellipse 68% 58% at 84% 82%,rgba(99,102,241,0.18) 0%,transparent 60%),linear-gradient(160deg,rgba(14,23,46,0.74) 0%,rgba(6,11,24,0.82) 100%);-webkit-backdrop-filter:blur(26px) saturate(190%);backdrop-filter:blur(26px) saturate(190%);}' +
                'body.ui-glass .fb-card{padding:32px 38px;border-radius:24px;background:linear-gradient(155deg,rgba(255,255,255,0.18) 0%,rgba(175,208,255,0.08) 42%,rgba(12,20,38,0.62) 100%);border:1px solid rgba(255,255,255,0.32);box-shadow:inset 0 1.5px 0 rgba(255,255,255,0.52),0 24px 60px rgba(0,0,0,0.52);-webkit-backdrop-filter:blur(30px) saturate(200%);backdrop-filter:blur(30px) saturate(200%);}' +
                'body.ui-glass .title{font-size:24px;letter-spacing:-0.01em;text-shadow:0 2px 14px rgba(0,0,0,0.38);}' +
                'body.ui-glass .sub{color:rgba(226,232,240,0.88);margin-bottom:22px;}' +
                'body.ui-glass .fb-btn{border-radius:999px;padding:12px 24px;background:linear-gradient(180deg,rgba(255,255,255,0.20) 0%,rgba(255,255,255,0.06) 100%);border:1px solid rgba(255,255,255,0.34);box-shadow:inset 0 1px 0 rgba(255,255,255,0.44),0 8px 20px rgba(0,0,0,0.30);color:#ffffff;}' +
                'body.ui-glass .fb-btn.primary{background:linear-gradient(135deg,rgba(255,255,255,0.30) 0%,rgba(34,197,94,0.82) 52%,rgba(21,128,61,0.92) 100%);border-color:rgba(255,255,255,0.58);box-shadow:inset 0 1.5px 0 rgba(255,255,255,0.68),0 10px 26px rgba(16,185,129,0.36);}' +
                '</style></head><body' + (embedUiGlass ? ' class="ui-glass"' : '') + '>' +
                '<div id="player-wrap"><iframe id="yt-frame" tabindex="-1" allowtransparency="true" src="https://www.youtube.com/embed/' + encodeURIComponent(allIds[0]) +
                '?autoplay=1&rel=0&modestbranding=1&playsinline=1&fs=0&enablejsapi=1&origin=' + encodeURIComponent(originHost) +
                '" title="' + safeTitleHtml + '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" style="border:0;width:100%;height:100%;display:block;background:transparent !important;overflow:hidden;"></iframe></div>' +
                '<div id="fallback-msg"><div class="fb-card"><div class="title">Embedded playback unavailable for this trailer</div>' +
                '<div class="sub" id="fallback-detail">The video owner disabled embedded playback. Press <b>GREEN</b> to launch the Native Samsung YouTube TV App, or <b>BACK</b> to close.</div>' +
                '<div class="fb-actions"><button type="button" id="fb-btn-green" class="fb-btn primary">Open in YouTube TV App [GREEN]</button>' +
                '<button type="button" id="fb-btn-back" class="fb-btn">Close [BACK]</button></div></div></div>' +
                '<script>' +
                'var ids=' + JSON.stringify(allIds) + ';var idx=0;var ytPlayer=null;var searchQ=' + safeEmbedQueryJs + ';var backupTried=false;var nocookieTried=false;' +
                'function notifyParentAction(act){try{if(window.parent&&window.parent!==window){window.parent.postMessage({type:"vortix-trailer-key",action:act},"*");}}catch(e){}}' +
                'function exitEmbedFs(){try{var fs=document.fullscreenElement||document.webkitFullscreenElement;if(fs){if(document.exitFullscreen)document.exitFullscreen();else if(document.webkitExitFullscreen)document.webkitExitFullscreen();}}catch(e){}}' +
                'document.addEventListener("fullscreenchange",exitEmbedFs,false);document.addEventListener("webkitfullscreenchange",exitEmbedFs,false);' +
                'function handleEmbedKey(ev){' +
                '  if(!ev)return;' +
                '  var c=ev.keyCode||ev.which||0;var k=String(ev.key||"");' +
                '  if(c===404||k==="ColorF1Green"||k==="g"||k==="G"){ev.preventDefault();notifyParentAction("green");}' +
                '  else if(c===10009||c===27||k==="Escape"||c===8||k==="Backspace"){ev.preventDefault();notifyParentAction("back");}' +
                '  else if(k==="f"||k==="F"){ev.preventDefault();ev.stopPropagation();exitEmbedFs();}' +
                '}' +
                'document.addEventListener("keydown",handleEmbedKey,true);' +
                'window.addEventListener("keydown",handleEmbedKey,true);' +
                'var gBtn=document.getElementById("fb-btn-green");if(gBtn){gBtn.onclick=function(){notifyParentAction("green");};}' +
                'var bBtn=document.getElementById("fb-btn-back");if(bBtn){bBtn.onclick=function(){notifyParentAction("back");};}' +
                'function showEmbedFallback(errCode){' +
                '  var m=document.getElementById("fallback-msg");var d=document.getElementById("fallback-detail");' +
                '  if(d&&errCode){d.innerHTML="YouTube error "+String(errCode)+" (embedding blocked by studio). Press <b>GREEN</b> to watch in the Native Samsung YouTube TV App, or <b>BACK</b> to return.";}' +
                '  if(m){m.className="visible";}' +
                '}' +
                'function loadCandidateAt(nextIdx, useNoCookie){' +
                '  var host=useNoCookie?"https://www.youtube-nocookie.com/embed/":"https://www.youtube.com/embed/";' +
                '  if(!useNoCookie&&ytPlayer&&typeof ytPlayer.loadVideoById==="function"){ytPlayer.loadVideoById(ids[nextIdx]);}' +
                '  else{var f=document.getElementById("yt-frame");if(f){f.src=host+encodeURIComponent(ids[nextIdx])+"?autoplay=1&rel=0&modestbranding=1&playsinline=1&fs=0&enablejsapi=1&origin="+encodeURIComponent(' + safeOriginHostJs + ');}}' +
                '}' +
                'function tryNextCandidate(errCode){' +
                '  idx++;' +
                '  if(idx<ids.length){loadCandidateAt(idx,false);return;}' +
                '  if(!backupTried&&searchQ){' +
                '    backupTried=true;' +
                '    try{' +
                '      var xhr=new XMLHttpRequest();' +
                '      xhr.open("GET","/trailer-search?q="+encodeURIComponent(searchQ),true);' +
                '      xhr.timeout=5000;' +
                '      xhr.onreadystatechange=function(){' +
                '        if(xhr.readyState!==4)return;' +
                '        var added=false;' +
                '        if(xhr.status===200){' +
                '          try{' +
                '            var data=JSON.parse(xhr.responseText||"{}");' +
                '            var cands=(data&&Array.isArray(data.candidates))?data.candidates:(data&&data.videoId?[data.videoId]:[]);' +
                '            for(var ci=0;ci<cands.length&&ids.length<6;ci++){' +
                '              var cid=String(cands[ci]||"").trim();' +
                '              if(/^[a-zA-Z0-9_-]{11}$/.test(cid)&&ids.indexOf(cid)===-1){ids.push(cid);added=true;}' +
                '            }' +
                '          }catch(eP){}' +
                '        }' +
                '        if(added&&idx<ids.length){loadCandidateAt(idx,false);}' +
                '        else if(!nocookieTried&&ids.length>0){nocookieTried=true;loadCandidateAt(0,true);}' +
                '        else{showEmbedFallback(errCode);}' +
                '      };' +
                '      xhr.ontimeout=function(){if(!nocookieTried&&ids.length>0){nocookieTried=true;loadCandidateAt(0,true);}else{showEmbedFallback(errCode);}};' +
                '      xhr.onerror=function(){if(!nocookieTried&&ids.length>0){nocookieTried=true;loadCandidateAt(0,true);}else{showEmbedFallback(errCode);}};' +
                '      xhr.send();' +
                '      return;' +
                '    }catch(eX){}' +
                '  }' +
                '  if(!nocookieTried&&ids.length>0){nocookieTried=true;loadCandidateAt(0,true);return;}' +
                '  showEmbedFallback(errCode);' +
                '}' +
                'window.onYouTubeIframeAPIReady=function(){' +
                '  try{ytPlayer=new YT.Player("yt-frame",{playerVars:{fs:0,playsinline:1,modestbranding:1,rel:0},events:{onError:function(ev){tryNextCandidate(ev&&ev.data);}}});}catch(e){}' +
                '};' +
                'var s=document.createElement("script");s.src="https://www.youtube.com/iframe_api";s.async=true;document.head.appendChild(s);' +
                '</script></body></html>';
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
            res.end(embedHtml);
            return;
        }

        if (parsedUrl.pathname === '/launch-youtube-dial') {
            var dialVid = String((parsedUrl.query && parsedUrl.query.v) || '').trim();
            if (!/^[a-zA-Z0-9_-]{11}$/.test(dialVid)) {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: false, error: 'Invalid YouTube video ID' }));
                return;
            }
            var dialHosts = ['127.0.0.1'];
            try {
                var lanHost = String(getLocalLanIp() || '').trim();
                if (lanHost && lanHost !== '127.0.0.1' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(lanHost)) {
                    dialHosts.push(lanHost);
                }
            } catch (eLan) {}
            var dialEndpoints = [
                { port: 8080, path: '/ws/apps/YouTube' },
                { port: 8080, path: '/ws/app/YouTube' },
                { port: 8001, path: '/ws/apps/YouTube' }
            ];
            var dialTargets = [];
            for (var dhi = 0; dhi < dialHosts.length; dhi++) {
                for (var dpi = 0; dpi < dialEndpoints.length; dpi++) {
                    dialTargets.push({ host: dialHosts[dhi], port: dialEndpoints[dpi].port, path: dialEndpoints[dpi].path });
                }
            }
            var dialBody = 'v=' + encodeURIComponent(dialVid);
            var dialBodyLen = Buffer.byteLength(dialBody, 'utf8');
            var dialResponded = false;
            var dialPending = dialTargets.length;
            var activeDialReqs = [];
            var finishDial = function(ok, meta) {
                if (dialResponded) {
                    return;
                }
                dialResponded = true;
                for (var ri = 0; ri < activeDialReqs.length; ri++) {
                    try { activeDialReqs[ri].abort(); } catch (eAb) {}
                }
                if (!res.headersSent) {
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                }
                try {
                    res.end(JSON.stringify(ok ? {
                        ok: true,
                        method: 'dial',
                        videoId: dialVid,
                        host: meta && meta.host,
                        path: meta && meta.path,
                        statusCode: meta && meta.statusCode
                    } : {
                        ok: false,
                        videoId: dialVid,
                        error: (meta && meta.error) || 'Samsung local DIAL server unavailable'
                    }));
                } catch (eDialEnd) {}
            };
            var dialOverallTimer = setTimeout(function() {
                finishDial(false, { error: 'DIAL probe timed out' });
            }, 650);
            for (var dti = 0; dti < dialTargets.length; dti++) {
                (function(target) {
                    var reqSettled = false;
                    var onProbeFail = function() {
                        if (reqSettled) return;
                        reqSettled = true;
                        dialPending--;
                        if (dialPending <= 0) {
                            clearTimeout(dialOverallTimer);
                            finishDial(false, { error: 'DIAL rejected or unreachable' });
                        }
                    };
                    try {
                        var dReq = http.request({
                            hostname: target.host,
                            port: target.port,
                            path: target.path,
                            method: 'POST',
                            headers: {
                                'Content-Type': 'text/plain; charset=utf-8',
                                'Content-Length': dialBodyLen,
                                'Origin': 'https://www.youtube.com'
                            },
                            timeout: 550
                        }, function(dRes) {
                            dRes.resume();
                            var sc = dRes.statusCode || 0;
                            if (sc >= 200 && sc < 300) {
                                reqSettled = true;
                                clearTimeout(dialOverallTimer);
                                finishDial(true, { host: target.host, path: target.path, statusCode: sc });
                            } else {
                                onProbeFail();
                            }
                        });
                        activeDialReqs.push(dReq);
                        dReq.on('timeout', function() {
                            try { dReq.abort(); } catch (eTo) {}
                            onProbeFail();
                        });
                        dReq.on('error', function() {
                            onProbeFail();
                        });
                        dReq.write(dialBody);
                        dReq.end();
                    } catch (eDialReq) {
                        onProbeFail();
                    }
                })(dialTargets[dti]);
            }
            return;
        }

        if (parsedUrl.pathname === '/trailer-search') {
            var rawQuery = String((parsedUrl.query && parsedUrl.query.q) || '').trim();
            var mediaTypeHint = String((parsedUrl.query && parsedUrl.query.type) || '').toLowerCase();
            var yearHint = String((parsedUrl.query && parsedUrl.query.year) || '').replace(/[^0-9]/g, '').slice(0, 4);
            if (!rawQuery) {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: false, videoId: '', candidates: [], error: 'Missing trailer search query' }));
                return;
            }
            var normQ = (rawQuery + '|' + mediaTypeHint + '|' + yearHint).toLowerCase().slice(0, 150);
            if (trailerSearchCache[normQ] && trailerSearchCache[normQ].videoId) {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({
                    ok: true,
                    videoId: trailerSearchCache[normQ].videoId,
                    candidates: trailerSearchCache[normQ].candidates || [trailerSearchCache[normQ].videoId],
                    title: trailerSearchCache[normQ].title || '',
                    cached: true
                }));
                return;
            }

            var parseDurationSec = function(lenText) {
                var s = String(lenText || '').trim();
                if (!s) {
                    return 0;
                }
                var parts = s.split(':');
                var total = 0;
                for (var pi = 0; pi < parts.length; pi++) {
                    var n = parseInt(parts[pi], 10);
                    if (isNaN(n)) {
                        return 0;
                    }
                    total = (total * 60) + n;
                }
                return total;
            };

            var extractYtInitialDataJson = function(htmlStr) {
                var markers = ['var ytInitialData = ', 'window["ytInitialData"] = ', "window['ytInitialData'] = "];
                for (var mi = 0; mi < markers.length; mi++) {
                    var startMarker = markers[mi];
                    var idx = htmlStr.indexOf(startMarker);
                    if (idx === -1) {
                        continue;
                    }
                    var jsonStart = htmlStr.indexOf('{', idx + startMarker.length);
                    if (jsonStart === -1) {
                        continue;
                    }
                    var depth = 0;
                    var inStr = false;
                    var escaped = false;
                    for (var ci = jsonStart; ci < htmlStr.length; ci++) {
                        var ch = htmlStr.charAt(ci);
                        if (inStr) {
                            if (escaped) {
                                escaped = false;
                            } else if (ch === '\\') {
                                escaped = true;
                            } else if (ch === '"') {
                                inStr = false;
                            }
                        } else {
                            if (ch === '"') {
                                inStr = true;
                            } else if (ch === '{') {
                                depth++;
                            } else if (ch === '}') {
                                depth--;
                                if (depth === 0) {
                                    try {
                                        return JSON.parse(htmlStr.slice(jsonStart, ci + 1));
                                    } catch (eJson) {
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }
                return null;
            };

            var collectCandidatesFromYtData = function(rootObj) {
                var found = [];
                var seenIds = {};
                var walkNode = function(node, inAdOrShort) {
                    if (!node || typeof node !== 'object' || found.length >= 25) {
                        return;
                    }
                    if (node.reelShelfRenderer || node.reelItemRenderer || node.shortsLockupViewModel || node.adSlotRenderer || node.promotedVideoRenderer) {
                        return;
                    }
                    if (node.videoRenderer && node.videoRenderer.videoId) {
                        var vr = node.videoRenderer;
                        var vid = String(vr.videoId || '').trim();
                        if (/^[a-zA-Z0-9_-]{11}$/.test(vid) && !seenIds[vid]) {
                            var navUrl = (vr.navigationEndpoint && vr.navigationEndpoint.commandMetadata && vr.navigationEndpoint.commandMetadata.webCommandMetadata && vr.navigationEndpoint.commandMetadata.webCommandMetadata.url) || '';
                            var isShortUrl = navUrl.indexOf('/shorts/') !== -1;
                            var lenText = (vr.lengthText && vr.lengthText.simpleText) || '';
                            var durSec = parseDurationSec(lenText);
                            var titleText = '';
                            if (vr.title && Array.isArray(vr.title.runs)) {
                                for (var tr = 0; tr < vr.title.runs.length; tr++) {
                                    titleText += (vr.title.runs[tr].text || '');
                                }
                            } else if (vr.title && vr.title.simpleText) {
                                titleText = vr.title.simpleText;
                            }
                            var chanText = '';
                            if (vr.ownerText && Array.isArray(vr.ownerText.runs) && vr.ownerText.runs[0]) {
                                chanText = vr.ownerText.runs[0].text || '';
                            }
                            if (!isShortUrl && !inAdOrShort) {
                                seenIds[vid] = true;
                                found.push({
                                    id: vid,
                                    title: String(titleText || '').trim(),
                                    channel: String(chanText || '').trim(),
                                    durationSec: durSec,
                                    durationText: lenText
                                });
                            }
                        }
                        return;
                    }
                    if (Array.isArray(node)) {
                        for (var ai = 0; ai < node.length; ai++) {
                            walkNode(node[ai], inAdOrShort);
                        }
                    } else {
                        var keys = Object.keys(node);
                        for (var ki = 0; ki < keys.length; ki++) {
                            walkNode(node[keys[ki]], inAdOrShort);
                        }
                    }
                };
                walkNode(rootObj, false);
                return found;
            };

            var scoreCandidate = function(cand, queryStr, isSeriesHint, yrHint) {
                var titleLow = String(cand.title || '').toLowerCase();
                var chanLow = String(cand.channel || '').toLowerCase();
                var score = 0;
                var tokens = String(queryStr || '').toLowerCase()
                    .replace(/\b(official|trailer|teaser|tv|series|movie|hd|4k)\b/g, ' ')
                    .replace(/[^a-z0-9\u00C0-\u024F\s]/g, ' ')
                    .split(/\s+/);
                var matchedTokens = 0;
                var totalTokens = 0;
                for (var ti = 0; ti < tokens.length; ti++) {
                    var tok = tokens[ti];
                    if (tok.length >= 2) {
                        totalTokens++;
                        if (titleLow.indexOf(tok) !== -1) {
                            matchedTokens++;
                        }
                    }
                }
                if (totalTokens > 0) {
                    score += Math.round((matchedTokens / totalTokens) * 45);
                }
                if (titleLow.indexOf('official trailer') !== -1 || titleLow.indexOf('main trailer') !== -1) {
                    score += 35;
                } else if (titleLow.indexOf('trailer') !== -1) {
                    score += 22;
                } else if (titleLow.indexOf('teaser') !== -1) {
                    score += 14;
                }
                if (yrHint && titleLow.indexOf(yrHint) !== -1) {
                    score += 12;
                }
                if (isSeriesHint && /\b(season|series|tv|netflix|hbo|max|apple tv|prime video|hulu|fx|amc|showtime)\b/.test(titleLow + ' ' + chanLow)) {
                    score += 12;
                }
                if (/\b(rotten tomatoes|warner bros|universal pictures|sony pictures|paramount|marvel|disney|a24|netflix|hbo|lionsgate|20th century|focus features|searchlight|mgm|apple tv|prime video)\b/.test(chanLow)) {
                    score += 15;
                }
                if (cand.durationSec >= 35 && cand.durationSec <= 270) {
                    score += 20;
                } else if (cand.durationSec > 600) {
                    score -= 45;
                } else if (cand.durationSec > 0 && cand.durationSec < 15) {
                    score -= 35;
                }
                if (/\b(reaction|review|explained|ending explained|breakdown|full movie|soundtrack|ost|pitch meeting|honest trailers|parody|recap|gameplay)\b/.test(titleLow)) {
                    score -= 45;
                }
                return score;
            };

            var checkOembed = function(vid, cb) {
                var done = false;
                var finish = function(ok) {
                    if (!done) {
                        done = true;
                        cb(ok);
                    }
                };
                var oReq = https.request({
                    hostname: 'www.youtube.com',
                    port: 443,
                    path: '/oembed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + vid) + '&format=json',
                    method: 'GET',
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
                    },
                    timeout: 2200,
                    rejectUnauthorized: false
                }, function(oRes) {
                    oRes.resume();
                    finish(oRes.statusCode === 200);
                });
                oReq.on('timeout', function() {
                    try { oReq.abort(); } catch (eO) {}
                    finish(false);
                });
                oReq.on('error', function() {
                    finish(false);
                });
                oReq.end();
            };

            var ytSearchPath = '/results?search_query=' + encodeURIComponent(rawQuery);
            var ytDone = false;
            var finishYtResult = function(ok, videoId, candidates, titleText, errMsg) {
                if (ytDone) {
                    return;
                }
                ytDone = true;
                var validId = (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) ? videoId : '';
                if (ok && validId) {
                    var cacheKeys = Object.keys(trailerSearchCache);
                    if (cacheKeys.length >= 120) {
                        delete trailerSearchCache[cacheKeys[0]];
                    }
                    trailerSearchCache[normQ] = {
                        videoId: validId,
                        candidates: candidates || [validId],
                        title: titleText || ''
                    };
                }
                if (!res.headersSent) {
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                }
                try {
                    res.end(JSON.stringify({
                        ok: Boolean(ok && validId),
                        videoId: validId,
                        candidates: candidates || (validId ? [validId] : []),
                        title: titleText || '',
                        query: rawQuery,
                        error: (!ok || !validId) ? (errMsg || 'No matching trailer found') : undefined
                    }));
                } catch (eYtEnd) {}
            };

            var ytReq = https.request({
                hostname: 'www.youtube.com',
                port: 443,
                path: ytSearchPath,
                method: 'GET',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'Accept-Encoding': 'gzip, deflate',
                    'Cookie': 'CONSENT=PENDING+987; SOCS=CAI'
                },
                timeout: 6500,
                rejectUnauthorized: false
            }, function(ytRes) {
                var ytParts = [];
                var ytLen = 0;
                ytRes.on('data', function(c) {
                    var b = Buffer.isBuffer(c) ? c : allocBufferUtf8(c);
                    if (ytLen < 3145728) {
                        ytLen += b.length;
                        ytParts.push(b);
                    }
                });
                ytRes.on('end', function() {
                    var rawBuf = Buffer.concat(ytParts);
                    ytParts = [];
                    decodeBufferByEncoding(rawBuf, ytRes.headers && ytRes.headers['content-encoding'], function(decodedBuf) {
                        var htmlStr = decodedBuf.toString('utf8');
                        var parsedData = extractYtInitialDataJson(htmlStr);
                        var candidates = parsedData ? collectCandidatesFromYtData(parsedData) : [];
                        if (candidates.length === 0) {
                            var reVid = /"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"/g;
                            var mFallback;
                            var seenFallback = {};
                            while ((mFallback = reVid.exec(htmlStr)) !== null && candidates.length < 10) {
                                if (!seenFallback[mFallback[1]]) {
                                    seenFallback[mFallback[1]] = true;
                                    candidates.push({ id: mFallback[1], title: '', channel: '', durationSec: 0, durationText: '' });
                                }
                            }
                        }
                        if (candidates.length === 0) {
                            finishYtResult(false, '', [], '', 'YouTube search returned no video candidates');
                            return;
                        }
                        var isSer = (mediaTypeHint === 'series');
                        for (var si = 0; si < candidates.length; si++) {
                            candidates[si].score = scoreCandidate(candidates[si], rawQuery, isSer, yearHint);
                        }
                        candidates.sort(function(a, b) {
                            return b.score - a.score;
                        });
                        var topSlice = candidates.slice(0, 5);
                        var rankedIds = [];
                        for (var ri = 0; ri < topSlice.length; ri++) {
                            rankedIds.push(topSlice[ri].id);
                        }
                        var probeIdx = 0;
                        var tryVerifyNext = function() {
                            if (probeIdx >= Math.min(3, topSlice.length)) {
                                finishYtResult(true, topSlice[0].id, rankedIds, topSlice[0].title, '');
                                return;
                            }
                            var cand = topSlice[probeIdx++];
                            checkOembed(cand.id, function(embedOk) {
                                if (embedOk) {
                                    var ordered = [cand.id];
                                    for (var oi = 0; oi < rankedIds.length; oi++) {
                                        if (rankedIds[oi] !== cand.id) {
                                            ordered.push(rankedIds[oi]);
                                        }
                                    }
                                    finishYtResult(true, cand.id, ordered, cand.title, '');
                                } else {
                                    tryVerifyNext();
                                }
                            });
                        };
                        tryVerifyNext();
                    });
                });
                ytRes.on('error', function() {
                    ytParts = [];
                    finishYtResult(false, '', [], '', 'YouTube search stream error');
                });
            });
            ytReq.on('timeout', function() {
                try {
                    ytReq.abort();
                } catch (eYtTo) {}
                finishYtResult(false, '', [], '', 'YouTube search timed out');
            });
            ytReq.on('error', function() {
                finishYtResult(false, '', [], '', 'YouTube search request failed');
            });
            ytReq.end();
            return;
        }

        if (parsedUrl.pathname === '/xmltv-multi' && req.method === 'POST') {
            var xmParts = [];
            var xmBytes = 0;
            var xmTooBig = false;
            var xmErrored = false;
            req.on('error', function() {
                xmErrored = true;
                xmParts = [];
            });
            req.on('data', function(ch) {
                if (xmErrored || xmTooBig) return;
                var b = Buffer.isBuffer(ch) ? ch : allocBufferUtf8(ch);
                xmBytes += b.length;
                if (xmBytes > 131072) {
                    xmTooBig = true;
                    xmParts = [];
                    return;
                }
                xmParts.push(b);
            });
            req.on('end', function() {
                if (xmErrored) return;
                if (xmTooBig) {
                    res.writeHead(413, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
                    return;
                }
                var body;
                try {
                    body = JSON.parse(Buffer.concat(xmParts).toString('utf8') || '{}');
                } catch (eXm) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }));
                    return;
                }
                var rawUrls = Array.isArray(body.urls) ? body.urls.slice(0, 5) : [];
                var filterTokens = Array.isArray(body.filterTokens) ? body.filterTokens.slice(0, 6000) : null;
                var multiNoCache = Boolean(body.nocache);
                var multiFilterHash = (Array.isArray(filterTokens) && filterTokens.length > 0)
                    ? ('|f:' + crypto.createHash('md5').update(filterTokens.join(',')).digest('hex').slice(0, 12))
                    : '';
                var cleanUrls = [];
                for (var ui = 0; ui < rawUrls.length; ui++) {
                    var uStr = String(rawUrls[ui] || '').trim();
                    if (uStr && cleanUrls.indexOf(uStr) === -1) {
                        cleanUrls.push(uStr);
                    }
                }
                if (cleanUrls.length === 0) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: 'No EPG URLs provided' }));
                    return;
                }
                var catalogs = new Array(cleanUrls.length);
                var sourcesStatus = new Array(cleanUrls.length);
                var settledSources = new Array(cleanUrls.length);
                var activeMultiReqs = [];
                var pending = cleanUrls.length;
                var responseSent = false;
                var unbindMultiAbort = function() {};
                var abortMultiXmltvFn = function() {
                    if (responseSent) {
                        return;
                    }
                    responseSent = true;
                    unbindMultiAbort();
                    unregisterCatalogAbort(abortMultiXmltvFn);
                    for (var sIdx = 0; sIdx < settledSources.length; sIdx++) {
                        settledSources[sIdx] = true;
                    }
                    for (var rIdx = 0; rIdx < activeMultiReqs.length; rIdx++) {
                        try { activeMultiReqs[rIdx].abort(); } catch (eAbMReq) {}
                    }
                    activeMultiReqs.length = 0;
                    if (!res.headersSent) {
                        try {
                            res.writeHead(499, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ ok: false, error: 'XMLTV fetch aborted for live playback' }));
                        } catch (eResAbM) {}
                    }
                };
                registerCatalogAbort(abortMultiXmltvFn);
                registerXmltvAbort(abortMultiXmltvFn);
                unbindMultiAbort = bindPrematureClientAbort(req, res, abortMultiXmltvFn);
                var finishOne = function(idx, catObj, statusObj) {
                    if (settledSources[idx]) {
                        return;
                    }
                    settledSources[idx] = true;
                    catalogs[idx] = catObj;
                    sourcesStatus[idx] = statusObj;
                    pending--;
                    if (pending <= 0 && !responseSent && !res.headersSent) {
                        responseSent = true;
                        unbindMultiAbort();
                        unregisterCatalogAbort(abortMultiXmltvFn);
                        activeMultiReqs.length = 0;
                        var validCats = [];
                        for (var vi = 0; vi < catalogs.length; vi++) {
                            if (catalogs[vi]) validCats.push(catalogs[vi]);
                        }
                        var merged = mergeXmltvCompactCatalogs(validCats);
                        merged.sourcesStatus = sourcesStatus;
                        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
                        res.end(JSON.stringify(merged));
                    }
                };
                var fetchSingleXmltvSource = function(idx, originUrl, hopUrl, hopsLeft) {
                    if (settledSources[idx]) return;
                    if (hopsLeft <= 0) {
                        finishOne(idx, null, { url: originUrl, ok: false, error: 'Too many redirects' });
                        return;
                    }
                    var srcCacheKey = originUrl + multiFilterHash;
                    if (hopUrl === originUrl && !multiNoCache) {
                        var cached = getXmltvCompactCacheEntry(srcCacheKey, 600000);
                        if (cached) {
                            try {
                                var parsedCached = JSON.parse(cached.jsonStr);
                                finishOne(idx, parsedCached, { url: originUrl, ok: true, cached: true, channels: Object.keys(parsedCached.programsByChannel || {}).length });
                                return;
                            } catch (eC) {}
                        }
                    }
                    validateSafeUpstreamUrl(hopUrl, function(ssrfErr, safeTarget) {
                        if (settledSources[idx]) return;
                        if (ssrfErr || !safeTarget) {
                            finishOne(idx, null, { url: originUrl, ok: false, error: ssrfErr ? ssrfErr.message : 'Blocked EPG URL' });
                            return;
                        }
                        var isHttpsXml = safeTarget.protocol === 'https:';
                        var hMod = isHttpsXml ? https : http;
                        var xReq = hMod.request({
                            hostname: safeTarget.resolvedIp || safeTarget.hostname,
                            servername: safeTarget.hostname,
                            port: safeTarget.port || (isHttpsXml ? 443 : 80),
                            path: safeTarget.path,
                            method: 'GET',
                            headers: {
                                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                                'Accept': 'application/xml,text/xml,application/gzip,application/x-xz,*/*',
                                'Accept-Encoding': 'gzip, deflate',
                                'Host': safeTarget.host
                            },
                            agent: isHttpsXml ? httpsAgent : httpAgent,
                            timeout: 45000,
                            rejectUnauthorized: false
                        }, function(xRes) {
                            if (settledSources[idx]) {
                                try { xRes.destroy(); } catch (eXd0) {}
                                return;
                            }
                            var sc = Number(xRes.statusCode) || 200;
                            if ([301, 302, 303, 307, 308].indexOf(sc) !== -1 && xRes.headers && xRes.headers.location && hopsLeft > 1) {
                                var nextXmlUrl = url.resolve(hopUrl, xRes.headers.location);
                                xRes.resume();
                                fetchSingleXmltvSource(idx, originUrl, nextXmlUrl, hopsLeft - 1);
                                return;
                            }
                            if (sc < 200 || sc >= 300) {
                                xRes.resume();
                                finishOne(idx, null, { url: originUrl, ok: false, error: 'HTTP ' + sc });
                                return;
                            }
                            var enc = String((xRes.headers && xRes.headers['content-encoding']) || '').toLowerCase();
                            var isGzUrl = /\.gz(?:[?#]|$)/i.test(hopUrl);
                            var isXzUrl = /\.xz(?:[?#]|$)/i.test(hopUrl);
                            var isZipUrl = /\.zip(?:[?#]|$)/i.test(hopUrl);
                            var isCompressed = (enc.indexOf('gzip') !== -1 || enc.indexOf('deflate') !== -1 || isGzUrl || isXzUrl || isZipUrl);
                            var maxRawBytes = isCompressed ? (35 * 1024 * 1024) : (80 * 1024 * 1024);
                            var maxDecompressedBytes = 120 * 1024 * 1024;
                            var upstreamLen = Number((xRes.headers && xRes.headers['content-length']) || 0);
                            if (upstreamLen > maxRawBytes) {
                                try { xRes.destroy(); } catch (eXbig) {}
                                finishOne(idx, null, { url: originUrl, ok: false, error: 'XMLTV payload exceeds size limit' });
                                return;
                            }
                            var rawBytesSeen = 0;
                            var decompressedBytesSeen = 0;
                            var stream = xRes;
                            var decoder = null;
                            var multiUtf8Dec = new StringDecoder('utf8');
                            var parser = createStreamingXmltvParser(Math.floor(Date.now() / 1000), filterTokens);
                            var finalizeMultiParser = function() {
                                if (settledSources[idx]) return;
                                try {
                                    var tailM = multiUtf8Dec.end();
                                    if (tailM) {
                                        parser.feedChunk(tailM);
                                    }
                                    var compact = parser.finalize();
                                    var chCnt = Object.keys(compact.programsByChannel || {}).length;
                                    if (chCnt > 0) {
                                        storeXmltvCompactCacheEntry(srcCacheKey, JSON.stringify(compact));
                                    }
                                    finishOne(idx, compact, { url: originUrl, ok: true, cached: false, channels: chCnt });
                                } catch (eFin) {
                                    finishOne(idx, null, { url: originUrl, ok: false, error: 'Parse error' });
                                }
                            };
                            var wireDecodedStream = function(decSrc) {
                                decSrc.on('data', function(chunk) {
                                    if (settledSources[idx]) return;
                                    decompressedBytesSeen += chunk.length;
                                    if (decompressedBytesSeen > maxDecompressedBytes) {
                                        try { xReq.abort(); } catch (eAbD) {}
                                        try { xRes.destroy(); } catch (eDrD) {}
                                        if (decoder) { try { decoder.destroy(); } catch (eDecD) {} }
                                        finishOne(idx, null, { url: originUrl, ok: false, error: 'Decompressed XMLTV exceeded safety limit' });
                                        return;
                                    }
                                    try { parser.feedChunk(multiUtf8Dec.write(chunk)); } catch (eFeed) {}
                                });
                                decSrc.on('end', finalizeMultiParser);
                                decSrc.on('error', function() {
                                    finishOne(idx, null, { url: originUrl, ok: false, error: 'Stream error' });
                                });
                            };
                            if (enc.indexOf('gzip') !== -1 || enc.indexOf('deflate') !== -1) {
                                xRes.on('data', function(rawChunk) {
                                    if (settledSources[idx]) return;
                                    rawBytesSeen += rawChunk.length;
                                    if (rawBytesSeen > maxRawBytes) {
                                        try { xReq.abort(); } catch (eAbR) {}
                                        try { xRes.destroy(); } catch (eDrR) {}
                                        if (decoder) { try { decoder.destroy(); } catch (eDecR) {} }
                                        finishOne(idx, null, { url: originUrl, ok: false, error: 'XMLTV raw stream exceeded limit' });
                                    }
                                });
                                decoder = enc.indexOf('gzip') !== -1 ? zlib.createGunzip() : zlib.createInflate();
                                decoder.on('error', function() {
                                    try { xReq.abort(); } catch (eAbGz) {}
                                    finishOne(idx, null, { url: originUrl, ok: false, error: 'Invalid compressed XMLTV stream' });
                                });
                                stream = xRes.pipe(decoder);
                                wireDecodedStream(stream);
                            } else {
                                var multiMode = 'detect';
                                var multiDetectChunks = [];
                                var multiDetectLen = 0;
                                var multiArchiveChunks = [];
                                var multiArchiveBytes = 0;
                                var maxMultiArchiveBytes = 25 * 1024 * 1024;
                                xRes.on('data', function(rawChunk) {
                                    if (settledSources[idx]) return;
                                    var bChunk = Buffer.isBuffer(rawChunk) ? rawChunk : allocBufferUtf8(rawChunk);
                                    rawBytesSeen += bChunk.length;
                                    if (rawBytesSeen > maxRawBytes) {
                                        try { xReq.abort(); } catch (eAbR2) {}
                                        try { xRes.destroy(); } catch (eDrR2) {}
                                        if (decoder) { try { decoder.destroy(); } catch (eDecR2) {} }
                                        finishOne(idx, null, { url: originUrl, ok: false, error: 'XMLTV raw stream exceeded limit' });
                                        return;
                                    }
                                    if (multiMode === 'detect') {
                                        multiDetectChunks.push(bChunk);
                                        multiDetectLen += bChunk.length;
                                        if (multiDetectLen < 6) {
                                            return;
                                        }
                                        var headM = multiDetectChunks.length === 1 ? multiDetectChunks[0] : Buffer.concat(multiDetectChunks);
                                        multiDetectChunks = [];
                                        if (isGzipMagicBuffer(headM)) {
                                            multiMode = 'gunzip';
                                            decoder = zlib.createGunzip();
                                            wireDecodedStream(decoder);
                                            if (decoder.write(headM) === false) {
                                                xRes.pause();
                                                decoder.once('drain', function() {
                                                    if (!settledSources[idx]) { xRes.resume(); }
                                                });
                                            }
                                            return;
                                        }
                                        if (isXzMagicBuffer(headM)) {
                                            multiMode = 'xz';
                                            multiArchiveChunks.push(headM);
                                            multiArchiveBytes += headM.length;
                                            return;
                                        }
                                        if (headM.length >= 4 && headM[0] === 0x50 && headM[1] === 0x4b && headM[2] === 0x03 && headM[3] === 0x04) {
                                            multiMode = 'zip';
                                            multiArchiveChunks.push(headM);
                                            multiArchiveBytes += headM.length;
                                            return;
                                        }
                                        multiMode = 'plain';
                                        decompressedBytesSeen += headM.length;
                                        try { parser.feedChunk(multiUtf8Dec.write(headM)); } catch (eFd0) {}
                                        return;
                                    }
                                    if (multiMode === 'gunzip' && decoder) {
                                        if (decoder.write(bChunk) === false) {
                                            xRes.pause();
                                            decoder.once('drain', function() {
                                                if (!settledSources[idx]) { xRes.resume(); }
                                            });
                                        }
                                    } else if (multiMode === 'xz' || multiMode === 'zip') {
                                        multiArchiveBytes += bChunk.length;
                                        if (multiArchiveBytes > maxMultiArchiveBytes) {
                                            try { xReq.abort(); } catch (eAbA) {}
                                            try { xRes.destroy(); } catch (eDrA) {}
                                            finishOne(idx, null, { url: originUrl, ok: false, error: 'Compressed XMLTV archive exceeded limit' });
                                            return;
                                        }
                                        multiArchiveChunks.push(bChunk);
                                    } else {
                                        decompressedBytesSeen += bChunk.length;
                                        if (decompressedBytesSeen > maxDecompressedBytes) {
                                            try { xReq.abort(); } catch (eAbP) {}
                                            try { xRes.destroy(); } catch (eDrP) {}
                                            finishOne(idx, null, { url: originUrl, ok: false, error: 'Decompressed XMLTV exceeded safety limit' });
                                            return;
                                        }
                                        try { parser.feedChunk(multiUtf8Dec.write(bChunk)); } catch (eFdP) {}
                                    }
                                });
                                xRes.on('end', function() {
                                    if (settledSources[idx]) return;
                                    if (multiMode === 'detect' && multiDetectChunks.length > 0) {
                                        var remM = Buffer.concat(multiDetectChunks);
                                        multiDetectChunks = [];
                                        try { parser.feedChunk(multiUtf8Dec.write(remM)); } catch (eFdR) {}
                                        finalizeMultiParser();
                                        return;
                                    }
                                    if (multiMode === 'gunzip' && decoder) {
                                        decoder.end();
                                        return;
                                    }
                                    if (multiMode === 'xz') {
                                        var fullXzM = Buffer.concat(multiArchiveChunks);
                                        multiArchiveChunks = [];
                                        decompressXzToChunks(fullXzM, {
                                            maxOutputBytes: maxDecompressedBytes,
                                            isAborted: function() { return Boolean(settledSources[idx]); }
                                        }, function(decChunk) {
                                            if (!settledSources[idx]) {
                                                try { parser.feedChunk(multiUtf8Dec.write(decChunk)); } catch (eFdXz) {}
                                            }
                                        }, function(errXz) {
                                            if (settledSources[idx]) return;
                                            if (errXz) {
                                                var partialXz = parser.finalize();
                                                var partialCnt = Object.keys(partialXz.programsByChannel || {}).length;
                                                if (partialCnt > 0) {
                                                    storeXmltvCompactCacheEntry(originUrl, JSON.stringify(partialXz));
                                                    finishOne(idx, partialXz, { url: originUrl, ok: true, cached: false, channels: partialCnt });
                                                } else {
                                                    finishOne(idx, null, { url: originUrl, ok: false, error: 'Invalid XZ XMLTV stream' });
                                                }
                                                return;
                                            }
                                            finalizeMultiParser();
                                        });
                                        return;
                                    }
                                    if (multiMode === 'zip') {
                                        var fullZipM = Buffer.concat(multiArchiveChunks);
                                        multiArchiveChunks = [];
                                        decompressArchiveOrEncodingBuffer(fullZipM, '', function(decZipM) {
                                            if (settledSources[idx]) return;
                                            try { parser.feedChunk(multiUtf8Dec.write(decZipM || fullZipM)); } catch (eFdZm) {}
                                            finalizeMultiParser();
                                        });
                                        return;
                                    }
                                    finalizeMultiParser();
                                });
                                xRes.on('error', function() {
                                    finishOne(idx, null, { url: originUrl, ok: false, error: 'Stream error' });
                                });
                            }
                        });
                        xReq.on('socket', function(sock) {
                            guardUpstreamSocketLookup(sock, xReq);
                        });
                        xReq.on('timeout', function() {
                            try { xReq.abort(); } catch (eAbX) {}
                            finishOne(idx, null, { url: originUrl, ok: false, error: 'Timed out' });
                        });
                        xReq.on('error', function() {
                            finishOne(idx, null, { url: originUrl, ok: false, error: 'Network error' });
                        });
                        activeMultiReqs.push(xReq);
                        xReq.end();
                    });
                };
                for (var fi = 0; fi < cleanUrls.length; fi++) {
                    fetchSingleXmltvSource(fi, cleanUrls[fi], cleanUrls[fi], 4);
                }
            });
            return;
        }

        if ((parsedUrl.pathname === '/xtream' || parsedUrl.pathname === '/m3u' || parsedUrl.pathname === '/xmltv') && ((parsedUrl.query && parsedUrl.query.url) || req.headers['x-target-url'])) {
            var rawTargetUrl = String((parsedUrl.query && parsedUrl.query.url) || req.headers['x-target-url'] || '').trim();
            var isXmltvRoute = (parsedUrl.pathname === '/xmltv');
            var isM3uRoute = (parsedUrl.pathname === '/m3u');
            var isXtreamRoute = (parsedUrl.pathname === '/xtream');
            var wantXmltvJson = isXmltvRoute && parsedUrl.query && String(parsedUrl.query.format || '').toLowerCase() === 'json';
            var bypassXmltvCache = isXmltvRoute && parsedUrl.query && String(parsedUrl.query.nocache || '') === '1';
            var isTextRoute = (isM3uRoute || isXmltvRoute);
            var remoteUaOverride = sanitizeHeaderValue(req.headers['x-proxy-ua'] || (parsedUrl.query && parsedUrl.query.ua) || '');
            var remoteRefOverride = sanitizeHeaderValue(req.headers['x-proxy-referer'] || (parsedUrl.query && (parsedUrl.query.referer || parsedUrl.query.ref)) || '');
            var remoteOriginOverride = sanitizeHeaderValue(req.headers['x-proxy-origin'] || (parsedUrl.query && (parsedUrl.query.origin || parsedUrl.query.orig)) || '');
            var remoteCookieOverride = sanitizeHeaderValue(req.headers['x-proxy-cookie'] || (parsedUrl.query && parsedUrl.query.cookie) || '');
            var xmltvBrowserUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

            var startRemoteCatalogFetch = function(xmltvFilterTokens) {
                var filterHash = '';
                if (Array.isArray(xmltvFilterTokens) && xmltvFilterTokens.length > 0) {
                    filterHash = '|f:' + crypto.createHash('md5').update(xmltvFilterTokens.join(',')).digest('hex').slice(0, 12);
                }
                var xmltvCacheKey = rawTargetUrl + filterHash;
                if (wantXmltvJson && !bypassXmltvCache) {
                    var cachedXmlJson = getXmltvCompactCacheEntry(xmltvCacheKey, 600000);
                    if (cachedXmlJson) {
                        res.writeHead(200, {
                            'Content-Type': 'application/json; charset=utf-8',
                            'Cache-Control': 'no-store'
                        });
                        res.end(cachedXmlJson.jsonStr);
                        return;
                    }
                }
                var remoteDone = false;
                var currentRemoteReq = null;
                var abortRemoteCatalogFn = function() {
                    remoteDone = true;
                    if (currentRemoteReq) {
                        try {
                            currentRemoteReq.abort();
                        } catch (eAbRem) {}
                        currentRemoteReq = null;
                    }
                    if (!res.headersSent) {
                        try {
                            res.writeHead(499, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ error: 'Profile switched — request aborted' }));
                        } catch (eResAb) {}
                    }
                };
                registerCatalogAbort(abortRemoteCatalogFn);
                if (isXmltvRoute) {
                    registerXmltvAbort(abortRemoteCatalogFn);
                }
                var unbindRemoteAbort = function() {};
                var sendRemoteError = function(statusCode, errMsg) {
                    unbindRemoteAbort();
                    unregisterCatalogAbort(abortRemoteCatalogFn);
                    if (remoteDone) {
                        return;
                    }
                    remoteDone = true;
                    if (!res.headersSent) {
                        res.writeHead(statusCode, { 'Content-Type': 'application/json' });
                    }
                    try {
                        res.end(JSON.stringify({ error: String(errMsg || 'Proxy error') }));
                    } catch (eEnd) {}
                };
                unbindRemoteAbort = bindPrematureClientAbort(req, res, function() {
                    unregisterCatalogAbort(abortRemoteCatalogFn);
                    remoteDone = true;
                    if (currentRemoteReq) {
                        try {
                            currentRemoteReq.abort();
                        } catch (eClose) {}
                    }
                });
                var sendCompactXmltvResult = function(compactObj) {
                    if (remoteDone) {
                        return;
                    }
                    remoteDone = true;
                    unbindRemoteAbort();
                    unregisterCatalogAbort(abortRemoteCatalogFn);
                    var compactJsonStr = JSON.stringify(compactObj);
                    var hasPrograms = compactObj && compactObj.programsByChannel && Object.keys(compactObj.programsByChannel).length > 0;
                    if (hasPrograms) {
                        storeXmltvCompactCacheEntry(xmltvCacheKey, compactJsonStr);
                    }
                    if (!res.headersSent) {
                        res.writeHead(200, {
                            'Content-Type': 'application/json; charset=utf-8',
                            'Cache-Control': 'no-store'
                        });
                    }
                    res.end(compactJsonStr);
                };

                (function fetchRemoteWithRedirects(targetUrlStr, redirectsLeft, uaAttemptIdx, transportRetryLeft) {
                    var remTransportRetries = (typeof transportRetryLeft === 'number') ? transportRetryLeft : (isM3uRoute ? 1 : 0);
                    if (remoteDone) {
                        return;
                    }
                    if (redirectsLeft <= 0) {
                        sendRemoteError(502, 'Too many redirects');
                        return;
                    }
                    validateSafeUpstreamUrl(targetUrlStr, function(ssrfErr, safeTarget) {
                        if (remoteDone) {
                            return;
                        }
                        if (ssrfErr || !safeTarget) {
                            sendRemoteError(403, ssrfErr ? ssrfErr.message : 'Blocked target URL');
                            return;
                        }
                        var isHttpsTarget = safeTarget.protocol === 'https:';
                        var hClient = isHttpsTarget ? https : http;
                        var m3uUaChain = [VLC_UA, OTT_NAV_UA, EXOPLAYER_UA, xmltvBrowserUa];
                        var chosenUa = remoteUaOverride || (isXmltvRoute ? xmltvBrowserUa : (isTextRoute ? VLC_UA : MAG_UA));
                        if (isXmltvRoute && uaAttemptIdx === 1) {
                            chosenUa = VLC_UA;
                        } else if (isM3uRoute && !remoteUaOverride && uaAttemptIdx > 0 && uaAttemptIdx < m3uUaChain.length) {
                            chosenUa = m3uUaChain[uaAttemptIdx];
                        } else if (isM3uRoute && remoteUaOverride && uaAttemptIdx > 0 && uaAttemptIdx <= m3uUaChain.length) {
                            chosenUa = m3uUaChain[uaAttemptIdx - 1];
                        } else if (isXtreamRoute && !remoteUaOverride && uaAttemptIdx === 1) {
                            chosenUa = VLC_UA;
                        } else if (isXtreamRoute && !remoteUaOverride && uaAttemptIdx === 2) {
                            chosenUa = xmltvBrowserUa;
                        }
                        var maxM3uUaIdx = remoteUaOverride ? m3uUaChain.length : (m3uUaChain.length - 1);
                        var rHdrs = {
                            'User-Agent': chosenUa,
                            'Accept': isXmltvRoute ? 'application/xml,text/xml,application/gzip,application/x-gzip,application/x-xz,*/*' : '*/*',
                            'Accept-Encoding': 'gzip, deflate',
                            'Host': safeTarget.host
                        };
                        if (remoteRefOverride && (!isTextRoute || uaAttemptIdx === 0)) {
                            var sendRef = true;
                            if (isXmltvRoute) {
                                try {
                                    var refParsed = url.parse(remoteRefOverride);
                                    if (refParsed && refParsed.hostname && refParsed.hostname.toLowerCase() !== safeTarget.hostname.toLowerCase()) {
                                        sendRef = false;
                                    }
                                } catch (eRefP) {
                                    sendRef = false;
                                }
                            }
                            if (sendRef) {
                                rHdrs.Referer = remoteRefOverride;
                            }
                        }
                        if (remoteOriginOverride && isM3uRoute) {
                            rHdrs.Origin = remoteOriginOverride;
                        }
                        if (remoteCookieOverride && isM3uRoute) {
                            rHdrs.Cookie = remoteCookieOverride;
                        }
                        var isFullXtreamDumpUrl = isXtreamRoute &&
                            /[?&]action=(?:get_vod_streams|get_series)(?:&|$)/i.test(targetUrlStr) &&
                            !/[?&]category_id=/i.test(targetUrlStr);
                        var rReq = hClient.request({
                            hostname: safeTarget.resolvedIp || safeTarget.hostname,
                            port: safeTarget.port,
                            path: safeTarget.path,
                            method: 'GET',
                            headers: rHdrs,
                            servername: safeTarget.hostname,
                            agent: isHttpsTarget ? httpsAgent : httpAgent,
                            timeout: isM3uRoute ? 65000 : ((isXmltvRoute || isFullXtreamDumpUrl) ? 60000 : 35000),
                            rejectUnauthorized: false
                        }, function(rRes) {
                            if ([301, 302, 303, 307, 308].indexOf(rRes.statusCode) !== -1 && rRes.headers.location) {
                                var nextRedirUrl = url.resolve(targetUrlStr, rRes.headers.location);
                                rRes.resume();
                                if (isM3uRoute && uaAttemptIdx < maxM3uUaIdx && /^https?:\/\/(?:www\.)?google\.com(?:\/|$)/i.test(nextRedirUrl)) {
                                    fetchRemoteWithRedirects(rawTargetUrl, 8, uaAttemptIdx + 1, remTransportRetries);
                                    return;
                                }
                                fetchRemoteWithRedirects(nextRedirUrl, redirectsLeft - 1, uaAttemptIdx, remTransportRetries);
                                return;
                            }
                            var upstreamStatus = rRes.statusCode || 200;
                            var resCtLow = String((rRes.headers && rRes.headers['content-type']) || '').toLowerCase();
                            if (isXmltvRoute && (upstreamStatus === 401 || upstreamStatus === 403 || upstreamStatus === 406) && uaAttemptIdx === 0) {
                                rRes.resume();
                                fetchRemoteWithRedirects(rawTargetUrl, 8, 1, remTransportRetries);
                                return;
                            }
                            if (isM3uRoute && uaAttemptIdx < maxM3uUaIdx &&
                                (upstreamStatus === 401 || upstreamStatus === 403 || upstreamStatus === 406 ||
                                    (upstreamStatus === 404 && resCtLow.indexOf('text/html') !== -1))) {
                                rRes.resume();
                                fetchRemoteWithRedirects(rawTargetUrl, 8, uaAttemptIdx + 1, remTransportRetries);
                                return;
                            }
                            if (isM3uRoute && upstreamStatus >= 500 && remTransportRetries > 0) {
                                rRes.resume();
                                fetchRemoteWithRedirects(rawTargetUrl, 8, uaAttemptIdx, remTransportRetries - 1);
                                return;
                            }
                            if (isXtreamRoute && !remoteUaOverride && (upstreamStatus === 401 || upstreamStatus === 403 || upstreamStatus === 406) && uaAttemptIdx < 2) {
                                rRes.resume();
                                fetchRemoteWithRedirects(rawTargetUrl, 8, uaAttemptIdx + 1, remTransportRetries);
                                return;
                            }

                            if (wantXmltvJson && upstreamStatus >= 200 && upstreamStatus < 300) {
                                var contentEnc = String(rRes.headers['content-encoding'] || '').toLowerCase();
                                var isLikelyCompressedXml = contentEnc.indexOf('gzip') !== -1 ||
                                    contentEnc.indexOf('deflate') !== -1 ||
                                    contentEnc.indexOf('br') !== -1 ||
                                    /\.(?:gz|zip|xz)(?:$|[?#])/i.test(targetUrlStr);
                                var hasXmltvFilter = Array.isArray(xmltvFilterTokens) && xmltvFilterTokens.length > 0;
                                var maxXmltvRawBytes = isLikelyCompressedXml
                                    ? (hasXmltvFilter ? (35 * 1024 * 1024) : (20 * 1024 * 1024))
                                    : (hasXmltvFilter ? (150 * 1024 * 1024) : (40 * 1024 * 1024));
                                var maxXmltvDecompressedBytes = hasXmltvFilter ? (180 * 1024 * 1024) : (80 * 1024 * 1024);
                                var upstreamContentLen = Number(rRes.headers['content-length'] || 0);
                                if (upstreamContentLen > maxXmltvRawBytes) {
                                    rRes.resume();
                                    try { rReq.abort(); } catch (eClAb) {}
                                    sendRemoteError(413, 'XMLTV feed exceeds TV size limit (' + Math.round(upstreamContentLen / 1048576) + ' MB)');
                                    return;
                                }
                                var streamParser = createStreamingXmltvParser(undefined, xmltvFilterTokens);
                                var utf8Dec = new StringDecoder('utf8');
                                var innerUtf8Dec = new StringDecoder('utf8');
                                var mode = 'detect';
                                var detectChunks = [];
                                var detectLen = 0;
                                var zipChunks = [];
                                var zipBytes = 0;
                                var rawXmlBytesRead = 0;
                                var decompressedXmlBytesRead = 0;
                                var decoderStream = null;
                                var innerDecoderStream = null;
                                var streamFailed = false;
                                var maxZipBytes = 25 * 1024 * 1024;

                                var abortOversizedXmltv = function(reasonMsg) {
                                    if (streamFailed) {
                                        return;
                                    }
                                    streamFailed = true;
                                    try { rRes.pause(); } catch (ePau) {}
                                    try { rReq.abort(); } catch (eAbSz) {}
                                    try { if (decoderStream && typeof decoderStream.destroy === 'function') { decoderStream.destroy(); } } catch (eDs1) {}
                                    try { if (innerDecoderStream && typeof innerDecoderStream.destroy === 'function') { innerDecoderStream.destroy(); } } catch (eDs2) {}
                                    if (!remoteDone) {
                                        var partialSz = streamParser.finalize();
                                        if (partialSz && partialSz.programsByChannel && Object.keys(partialSz.programsByChannel).length > 0) {
                                            sendCompactXmltvResult(partialSz);
                                        } else {
                                            sendRemoteError(413, reasonMsg || 'XMLTV feed exceeds TV size limit');
                                        }
                                    }
                                };

                                var finishStreamedXmltv = function() {
                                    if (remoteDone || streamFailed) {
                                        return;
                                    }
                                    var tailA = utf8Dec.end();
                                    if (tailA) {
                                        streamParser.feedChunk(tailA);
                                    }
                                    var tailB = innerUtf8Dec.end();
                                    if (tailB) {
                                        streamParser.feedChunk(tailB);
                                    }
                                    var finalized = streamParser.finalize();
                                    sendCompactXmltvResult(finalized);
                                };

                                var attachUtf8ToParser = function(readableSrc) {
                                    var chunkBufs = [];
                                    var innerChecked = false;
                                    var innerXzChunks = null;
                                    var innerXzBytes = 0;
                                    readableSrc.on('data', function(decChunk) {
                                        if (remoteDone || streamFailed) {
                                            return;
                                        }
                                        var bDec = Buffer.isBuffer(decChunk) ? decChunk : allocBufferUtf8(decChunk);
                                        if (innerXzChunks) {
                                            innerXzBytes += bDec.length;
                                            if (innerXzBytes > maxZipBytes) {
                                                abortOversizedXmltv('XMLTV compressed stream exceeds TV size limit');
                                                return;
                                            }
                                            innerXzChunks.push(bDec);
                                            return;
                                        }
                                        decompressedXmlBytesRead += bDec.length;
                                        if (decompressedXmlBytesRead > maxXmltvDecompressedBytes) {
                                            abortOversizedXmltv('XMLTV decompressed size exceeds TV memory limit');
                                            return;
                                        }
                                        if (!innerChecked) {
                                            chunkBufs.push(bDec);
                                            var mergedFirst = chunkBufs.length === 1 ? chunkBufs[0] : Buffer.concat(chunkBufs);
                                            if (mergedFirst.length < 6) {
                                                return;
                                            }
                                            innerChecked = true;
                                            chunkBufs = [];
                                            if (isGzipMagicBuffer(mergedFirst)) {
                                                innerDecoderStream = zlib.createGunzip();
                                                innerDecoderStream.on('data', function(d2) {
                                                    if (remoteDone || streamFailed) {
                                                        return;
                                                    }
                                                    decompressedXmlBytesRead += d2.length;
                                                    if (decompressedXmlBytesRead > maxXmltvDecompressedBytes) {
                                                        abortOversizedXmltv('XMLTV decompressed size exceeds TV memory limit');
                                                        return;
                                                    }
                                                    streamParser.feedChunk(innerUtf8Dec.write(d2));
                                                });
                                                innerDecoderStream.on('error', function() {
                                                    streamFailed = true;
                                                    try {
                                                        rReq.abort();
                                                    } catch (eInAb) {}
                                                    if (!remoteDone) {
                                                        var partialInner = streamParser.finalize();
                                                        if (partialInner && partialInner.programsByChannel && Object.keys(partialInner.programsByChannel).length > 0) {
                                                            sendCompactXmltvResult(partialInner);
                                                        } else {
                                                            sendRemoteError(502, 'XMLTV inner decompression failed');
                                                        }
                                                    }
                                                });
                                                innerDecoderStream.on('end', function() {
                                                    finishStreamedXmltv();
                                                });
                                                if (innerDecoderStream.write(mergedFirst) === false) {
                                                    readableSrc.pause();
                                                    innerDecoderStream.once('drain', function() {
                                                        if (!remoteDone && !streamFailed) { readableSrc.resume(); }
                                                    });
                                                }
                                                return;
                                            }
                                            if (isXzMagicBuffer(mergedFirst)) {
                                                decompressedXmlBytesRead = 0;
                                                innerXzChunks = [mergedFirst];
                                                innerXzBytes = mergedFirst.length;
                                                return;
                                            }
                                            streamParser.feedChunk(utf8Dec.write(mergedFirst));
                                            return;
                                        }
                                        if (innerDecoderStream) {
                                            if (innerDecoderStream.write(bDec) === false) {
                                                readableSrc.pause();
                                                innerDecoderStream.once('drain', function() {
                                                    if (!remoteDone && !streamFailed) { readableSrc.resume(); }
                                                });
                                            }
                                        } else {
                                            streamParser.feedChunk(utf8Dec.write(bDec));
                                        }
                                    });
                                    readableSrc.on('error', function() {
                                        streamFailed = true;
                                        if (!remoteDone) {
                                            var partial = streamParser.finalize();
                                            if (partial && partial.programsByChannel && Object.keys(partial.programsByChannel).length > 0) {
                                                sendCompactXmltvResult(partial);
                                            } else {
                                                sendRemoteError(502, 'XMLTV decompression failed');
                                            }
                                        }
                                    });
                                    readableSrc.on('end', function() {
                                        if (remoteDone || streamFailed) {
                                            return;
                                        }
                                        if (innerXzChunks) {
                                            var innerXzBuf = innerXzChunks.length === 1 ? innerXzChunks[0] : Buffer.concat(innerXzChunks);
                                            innerXzChunks = null;
                                            decompressXzToChunks(innerXzBuf, {
                                                maxOutputBytes: maxXmltvDecompressedBytes,
                                                isAborted: function() { return remoteDone || streamFailed; }
                                            }, function(decChunk) {
                                                if (remoteDone || streamFailed) {
                                                    return false;
                                                }
                                                decompressedXmlBytesRead += decChunk.length;
                                                if (decompressedXmlBytesRead > maxXmltvDecompressedBytes) {
                                                    abortOversizedXmltv('XMLTV decompressed size exceeds TV memory limit');
                                                    return false;
                                                }
                                                streamParser.feedChunk(innerUtf8Dec.write(decChunk));
                                                return true;
                                            }, function(xzErr) {
                                                if (remoteDone || streamFailed) {
                                                    return;
                                                }
                                                if (xzErr) {
                                                    var partialInnerXz = streamParser.finalize();
                                                    if (partialInnerXz && partialInnerXz.programsByChannel && Object.keys(partialInnerXz.programsByChannel).length > 0) {
                                                        sendCompactXmltvResult(partialInnerXz);
                                                    } else {
                                                        sendRemoteError(502, 'XMLTV XZ decompression failed: ' + (xzErr.message || String(xzErr)));
                                                    }
                                                    return;
                                                }
                                                finishStreamedXmltv();
                                            });
                                            return;
                                        }
                                        if (!innerChecked && chunkBufs.length > 0) {
                                            streamParser.feedChunk(utf8Dec.write(Buffer.concat(chunkBufs)));
                                            chunkBufs = [];
                                        }
                                        if (innerDecoderStream) {
                                            innerDecoderStream.end();
                                        } else {
                                            finishStreamedXmltv();
                                        }
                                    });
                                };

                                if (contentEnc.indexOf('gzip') !== -1) {
                                    mode = 'pipe';
                                    decoderStream = zlib.createGunzip();
                                    attachUtf8ToParser(decoderStream);
                                    rRes.on('data', function(chkSz) {
                                        rawXmlBytesRead += chkSz.length;
                                        if (rawXmlBytesRead > maxXmltvRawBytes) {
                                            abortOversizedXmltv('XMLTV compressed stream exceeds TV size limit');
                                        }
                                    });
                                    rRes.pipe(decoderStream);
                                } else if (contentEnc.indexOf('deflate') !== -1) {
                                    mode = 'pipe';
                                    decoderStream = zlib.createInflate();
                                    attachUtf8ToParser(decoderStream);
                                    rRes.on('data', function(chkSz) {
                                        rawXmlBytesRead += chkSz.length;
                                        if (rawXmlBytesRead > maxXmltvRawBytes) {
                                            abortOversizedXmltv('XMLTV compressed stream exceeds TV size limit');
                                        }
                                    });
                                    rRes.pipe(decoderStream);
                                } else if (contentEnc.indexOf('br') !== -1 && typeof zlib.createBrotliDecompress === 'function') {
                                    mode = 'pipe';
                                    decoderStream = zlib.createBrotliDecompress();
                                    attachUtf8ToParser(decoderStream);
                                    rRes.on('data', function(chkSz) {
                                        rawXmlBytesRead += chkSz.length;
                                        if (rawXmlBytesRead > maxXmltvRawBytes) {
                                            abortOversizedXmltv('XMLTV compressed stream exceeds TV size limit');
                                        }
                                    });
                                    rRes.pipe(decoderStream);
                                } else {
                                    rRes.on('data', function(rawC) {
                                        if (remoteDone || streamFailed) {
                                            try { rReq.abort(); } catch (eAbS) {}
                                            return;
                                        }
                                        var bRaw = Buffer.isBuffer(rawC) ? rawC : allocBufferUtf8(rawC);
                                        rawXmlBytesRead += bRaw.length;
                                        if (rawXmlBytesRead > maxXmltvRawBytes) {
                                            abortOversizedXmltv('XMLTV feed exceeds TV size limit');
                                            return;
                                        }
                                        if (mode === 'detect') {
                                            detectChunks.push(bRaw);
                                            detectLen += bRaw.length;
                                            if (detectLen < 6) {
                                                return;
                                            }
                                            var headBuf = detectChunks.length === 1 ? detectChunks[0] : Buffer.concat(detectChunks);
                                            detectChunks = [];
                                            if (isGzipMagicBuffer(headBuf)) {
                                                mode = 'gunzip';
                                                maxXmltvRawBytes = hasXmltvFilter ? (35 * 1024 * 1024) : (25 * 1024 * 1024);
                                                decoderStream = zlib.createGunzip();
                                                attachUtf8ToParser(decoderStream);
                                                if (decoderStream.write(headBuf) === false) {
                                                    rRes.pause();
                                                    decoderStream.once('drain', function() {
                                                        if (!remoteDone && !streamFailed) { rRes.resume(); }
                                                    });
                                                }
                                                return;
                                            }
                                            if (isXzMagicBuffer(headBuf)) {
                                                mode = 'xz';
                                                maxXmltvRawBytes = maxZipBytes;
                                                zipChunks.push(headBuf);
                                                zipBytes += headBuf.length;
                                                return;
                                            }
                                            if (headBuf.length >= 4 && headBuf[0] === 0x50 && headBuf[1] === 0x4b && headBuf[2] === 0x03 && headBuf[3] === 0x04) {
                                                mode = 'zip';
                                                maxXmltvRawBytes = maxZipBytes;
                                                zipChunks.push(headBuf);
                                                zipBytes += headBuf.length;
                                                return;
                                            }
                                            mode = 'plain';
                                            decompressedXmlBytesRead += headBuf.length;
                                            streamParser.feedChunk(utf8Dec.write(headBuf));
                                            return;
                                        }
                                        if (mode === 'gunzip' && decoderStream) {
                                            if (decoderStream.write(bRaw) === false) {
                                                rRes.pause();
                                                decoderStream.once('drain', function() {
                                                    if (!remoteDone && !streamFailed) { rRes.resume(); }
                                                });
                                            }
                                        } else if (mode === 'zip' || mode === 'xz') {
                                            zipBytes += bRaw.length;
                                            if (zipBytes <= maxZipBytes) {
                                                zipChunks.push(bRaw);
                                            } else {
                                                abortOversizedXmltv('XMLTV compressed archive exceeds TV size limit');
                                            }
                                        } else {
                                            decompressedXmlBytesRead += bRaw.length;
                                            if (decompressedXmlBytesRead > maxXmltvDecompressedBytes) {
                                                abortOversizedXmltv('XMLTV plain feed exceeds TV size limit');
                                                return;
                                            }
                                            streamParser.feedChunk(utf8Dec.write(bRaw));
                                        }
                                    });
                                    rRes.on('end', function() {
                                        if (remoteDone || streamFailed) {
                                            return;
                                        }
                                        if (mode === 'detect' && detectChunks.length > 0) {
                                            var smallBuf = Buffer.concat(detectChunks);
                                            detectChunks = [];
                                            streamParser.feedChunk(utf8Dec.write(smallBuf));
                                            finishStreamedXmltv();
                                            return;
                                        }
                                        if (mode === 'gunzip' && decoderStream) {
                                            decoderStream.end();
                                            return;
                                        }
                                        if (mode === 'xz') {
                                            var fullXzBuf = Buffer.concat(zipChunks);
                                            zipChunks = [];
                                            decompressXzToChunks(fullXzBuf, {
                                                maxOutputBytes: maxXmltvDecompressedBytes,
                                                isAborted: function() { return Boolean(remoteDone || streamFailed); }
                                            }, function(decChunk) {
                                                if (!remoteDone && !streamFailed) {
                                                    decompressedXmlBytesRead += decChunk.length;
                                                    streamParser.feedChunk(utf8Dec.write(decChunk));
                                                }
                                            }, function(errXz) {
                                                if (remoteDone || streamFailed) {
                                                    return;
                                                }
                                                if (errXz) {
                                                    var partialXz = streamParser.finalize();
                                                    if (partialXz && partialXz.programsByChannel && Object.keys(partialXz.programsByChannel).length > 0) {
                                                        sendCompactXmltvResult(partialXz);
                                                    } else {
                                                        sendRemoteError(502, 'XMLTV XZ decompression failed');
                                                    }
                                                    return;
                                                }
                                                finishStreamedXmltv();
                                            });
                                            return;
                                        }
                                        if (mode === 'zip') {
                                            var fullZipBuf = Buffer.concat(zipChunks);
                                            zipChunks = [];
                                            decompressArchiveOrEncodingBuffer(fullZipBuf, '', function(decBuf) {
                                                var xmlStr = (decBuf || fullZipBuf).toString('utf8');
                                                var zipParsed = parseXmltvCompact(xmlStr, undefined, xmltvFilterTokens);
                                                if (Object.keys(zipParsed.programsByChannel).length === 0 && Array.isArray(xmltvFilterTokens) && xmltvFilterTokens.length > 0) {
                                                    zipParsed = parseXmltvCompact(xmlStr, undefined, null);
                                                }
                                                sendCompactXmltvResult(zipParsed);
                                            });
                                            return;
                                        }
                                        finishStreamedXmltv();
                                    });
                                }
                                rRes.on('error', function(zErr) {
                                    sendRemoteError(502, zErr ? zErr.message : 'Upstream XMLTV response error');
                                });
                                return;
                            }

                            if (isXtreamRoute && upstreamStatus >= 200 && upstreamStatus < 300) {
                                var xEnc = String(rRes.headers['content-encoding'] || '').toLowerCase();
                                var xStreamSource = rRes;
                                var xDecStream = null;
                                if (xEnc.indexOf('gzip') !== -1) {
                                    xDecStream = zlib.createGunzip();
                                    rRes.pipe(xDecStream);
                                    xStreamSource = xDecStream;
                                } else if (xEnc.indexOf('deflate') !== -1) {
                                    xDecStream = zlib.createInflate();
                                    rRes.pipe(xDecStream);
                                    xStreamSource = xDecStream;
                                }
                                var xStreamBytes = 0;
                                var xMaxStreamBytes = 268435456; // 256 MB safety guard for mega Xtream catalogs (180k+ VOD/Series)
                                if (!res.headersSent) {
                                    res.writeHead(upstreamStatus, {
                                        'Content-Type': 'application/json; charset=utf-8',
                                        'Cache-Control': 'no-store'
                                    });
                                }
                                var cleanupXtreamStream = function() {
                                    unbindRemoteAbort();
                                    unregisterCatalogAbort(abortRemoteCatalogFn);
                                    if (xDecStream) {
                                        try { xDecStream.destroy(); } catch (eXDec) {}
                                        xDecStream = null;
                                    }
                                };
                                xStreamSource.on('data', function(chunk) {
                                    if (remoteDone) {
                                        try { rReq.abort(); } catch (eXAb1) {}
                                        return;
                                    }
                                    var bLen = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk), 'utf8');
                                    xStreamBytes += bLen;
                                    if (xStreamBytes > xMaxStreamBytes) {
                                        remoteDone = true;
                                        cleanupXtreamStream();
                                        try { rReq.abort(); } catch (eXAb2) {}
                                        try { res.destroy(); } catch (eXResD) {}
                                        return;
                                    }
                                    try {
                                        if (!res.write(chunk) && typeof xStreamSource.pause === 'function') {
                                            xStreamSource.pause();
                                            res.once('drain', function() {
                                                if (!remoteDone && typeof xStreamSource.resume === 'function') {
                                                    xStreamSource.resume();
                                                }
                                            });
                                        }
                                    } catch (eXWr) {
                                        remoteDone = true;
                                        cleanupXtreamStream();
                                        try { rReq.abort(); } catch (eXAb3) {}
                                    }
                                });
                                xStreamSource.on('end', function() {
                                    cleanupXtreamStream();
                                    if (remoteDone) {
                                        return;
                                    }
                                    remoteDone = true;
                                    try { res.end(); } catch (eXEnd) {}
                                });
                                var onXtreamStreamErr = function(zErr) {
                                    cleanupXtreamStream();
                                    if (remoteDone) {
                                        return;
                                    }
                                    if (!res.headersSent) {
                                        sendRemoteError(502, zErr ? zErr.message : 'Upstream Xtream stream error');
                                    } else {
                                        remoteDone = true;
                                        try { res.destroy(); } catch (eXErrD) {}
                                    }
                                };
                                rRes.on('error', onXtreamStreamErr);
                                if (xDecStream) {
                                    xDecStream.on('error', onXtreamStreamErr);
                                }
                                return;
                            }

                            var rChunks = [];
                            var totalLen = 0;
                            var maxDownloadBytes = isTextRoute ? 104857600 : 167772160;
                            var exceededMaxBytes = false;
                            var upstreamAborted = false;
                            var expectedContentLen = parseInt(String((rRes.headers && rRes.headers['content-length']) || '0'), 10) || 0;
                            var rawContentEncoding = String((rRes.headers && rRes.headers['content-encoding']) || '').toLowerCase();
                            rRes.on('aborted', function() {
                                upstreamAborted = true;
                            });
                            rRes.on('data', function(c) {
                                if (remoteDone) {
                                    rChunks = [];
                                    try {
                                        rReq.abort();
                                    } catch (eChunkAb) {}
                                    return;
                                }
                                var bufC = Buffer.isBuffer(c) ? c : allocBufferUtf8(c);
                                totalLen += bufC.length;
                                if (totalLen <= maxDownloadBytes) {
                                    rChunks.push(bufC);
                                } else {
                                    exceededMaxBytes = true;
                                }
                            });
                            rRes.on('end', function() {
                                if (remoteDone) {
                                    rChunks = [];
                                    return;
                                }
                                var isTruncatedTransfer = Boolean(
                                    isM3uRoute &&
                                    upstreamStatus >= 200 && upstreamStatus < 300 &&
                                    (upstreamAborted || rRes.complete === false || (expectedContentLen > 0 && totalLen < expectedContentLen))
                                );
                                if (isTruncatedTransfer) {
                                    rChunks = [];
                                    if (remTransportRetries > 0) {
                                        fetchRemoteWithRedirects(rawTargetUrl, 8, uaAttemptIdx, remTransportRetries - 1);
                                        return;
                                    }
                                    sendRemoteError(502, 'Incomplete M3U playlist transfer from server');
                                    return;
                                }
                                if (exceededMaxBytes && !isTextRoute) {
                                    rChunks = [];
                                    sendRemoteError(502, 'Upstream catalog exceeded safety buffer limit');
                                    return;
                                }
                                var bodyBuf = Buffer.concat(rChunks);
                                rChunks = [];
                                var decoderFn = isTextRoute ? decompressArchiveOrEncodingBuffer : decodeBufferByEncoding;
                                decoderFn(bodyBuf, rawContentEncoding, function(decodedBuf) {
                                    var finalBuf = decodedBuf || bodyBuf;
                                    bodyBuf = null;
                                    if (remoteDone) {
                                        return;
                                    }
                                    if (isM3uRoute && upstreamStatus >= 200 && upstreamStatus < 300 && uaAttemptIdx < maxM3uUaIdx) {
                                        var previewSlice = finalBuf.slice(0, Math.min(finalBuf.length, 16384)).toString('utf8');
                                        if (!hasPlayableM3uTextProxy(previewSlice)) {
                                            fetchRemoteWithRedirects(rawTargetUrl, 8, uaAttemptIdx + 1, remTransportRetries);
                                            return;
                                        }
                                    }
                                    unbindRemoteAbort();
                                    unregisterCatalogAbort(abortRemoteCatalogFn);
                                    remoteDone = true;
                                    if (!res.headersSent) {
                                        var outHeaders = {
                                            'Content-Type': isTextRoute ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
                                            'Cache-Control': 'no-store'
                                        };
                                        if (isM3uRoute && targetUrlStr) {
                                            outHeaders['X-Final-Url'] = targetUrlStr;
                                            outHeaders['Access-Control-Expose-Headers'] = 'X-Final-Url';
                                        }
                                        res.writeHead(upstreamStatus, outHeaders);
                                    }
                                    res.end(finalBuf);
                                });
                            });
                            rRes.on('error', function(zErr) {
                                rChunks = [];
                                if (isM3uRoute && !remoteDone && remTransportRetries > 0) {
                                    fetchRemoteWithRedirects(rawTargetUrl, 8, uaAttemptIdx, remTransportRetries - 1);
                                    return;
                                }
                                sendRemoteError(502, zErr ? zErr.message : 'Upstream response error');
                            });
                        });
                        rReq.on('socket', function(sock) {
                            guardUpstreamSocketLookup(sock, rReq);
                        });
                        currentRemoteReq = rReq;
                        rReq.on('error', function(eReq) {
                            if (isM3uRoute && !remoteDone && remTransportRetries > 0) {
                                fetchRemoteWithRedirects(rawTargetUrl, 8, uaAttemptIdx, remTransportRetries - 1);
                                return;
                            }
                            sendRemoteError(502, eReq ? eReq.message : 'Upstream connection error');
                        });
                        rReq.on('timeout', function() {
                            try {
                                rReq.abort();
                            } catch (eTimeout) {}
                            if (isM3uRoute && !remoteDone && remTransportRetries > 0) {
                                fetchRemoteWithRedirects(rawTargetUrl, 8, uaAttemptIdx, remTransportRetries - 1);
                                return;
                            }
                            sendRemoteError(504, 'Upstream timeout');
                        });
                        rReq.end();
                    });
                })(rawTargetUrl, isXmltvRoute ? 8 : 5, 0, isM3uRoute ? 1 : 0);
            };

            if (isXmltvRoute && req.method === 'POST') {
                var filterBodyChunks = [];
                var filterBodyBytes = 0;
                var filterBodyErrored = false;
                req.on('error', function() {
                    filterBodyErrored = true;
                    filterBodyChunks = [];
                });
                req.on('data', function(fc) {
                    if (filterBodyErrored) {
                        return;
                    }
                    var fb = Buffer.isBuffer(fc) ? fc : allocBufferUtf8(fc);
                    filterBodyBytes += fb.length;
                    if (filterBodyBytes <= 2097152) {
                        filterBodyChunks.push(fb);
                    }
                });
                req.on('end', function() {
                    if (filterBodyErrored) {
                        return;
                    }
                    var parsedTokens = null;
                    try {
                        var bodyObj = JSON.parse(Buffer.concat(filterBodyChunks).toString('utf8') || '{}');
                        if (bodyObj && Array.isArray(bodyObj.filterTokens) && bodyObj.filterTokens.length > 0) {
                            parsedTokens = bodyObj.filterTokens;
                        }
                    } catch (eFiltParse) {}
                    filterBodyChunks = [];
                    startRemoteCatalogFetch(parsedTokens);
                });
                return;
            }

            startRemoteCatalogFetch(null);
            return;
        }

        var rawPortal = req.headers['x-stalker-portal'];
        var rawMac = req.headers['x-stalker-mac'];
        var rawToken = req.headers['x-stalker-token'];
        var rawTz = req.headers['x-stalker-tz'] || 'UTC';
        var targetSearch = req.headers['x-stalker-search'] || req.url;
        if (!rawPortal || !rawMac) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Missing x-stalker-portal or x-stalker-mac header' }));
            return;
        }
        var mac = safeDecodeURIComponent(rawMac).trim();
        var portal = safeDecodeURIComponent(rawPortal).trim();
        var tz = safeDecodeURIComponent(rawTz).trim() || 'UTC';
        var portalKey = normalizePortalKey(portal, mac);
        var stalkerUaOverride = sanitizeHeaderValue(req.headers['x-proxy-ua'] || '');
        var stalkerRefOverride = sanitizeHeaderValue(req.headers['x-proxy-referer'] || '');
        var refererUrl = stalkerRefOverride || getReferer(portal);
        lastPortalReferer = refererUrl;
        lastActiveMac = mac;
        var headers = {
            'User-Agent': stalkerUaOverride || MAG_UA,
            'X-User-Agent': 'Model: MAG250; Link: WiFi',
            'Accept': '*/*',
            'Accept-Encoding': 'gzip, deflate',
            'Accept-Language': 'en-US,en;q=0.9',
            'Cookie': 'mac=' + encodeURIComponent(mac) + '; stb_lang=en; timezone=' + encodeURIComponent(tz),
            'Referer': refererUrl
        };
        if (rawToken) {
            headers.Authorization = 'Bearer ' + safeDecodeURIComponent(rawToken).trim();
        }
        var isHandshakeReq = String(targetSearch || '').indexOf('action=handshake') !== -1;
        if (isHandshakeReq) {
            clearCookieScopeForPortal(portal, mac);
        }
        var candidates = getCandidateUrls(portal, targetSearch, mac);
        var activeAbortFn = null;
        var reqStateObj = {
            portalKey: portalKey,
            mac: mac,
            candidates: candidates,
            idx: 0,
            headers: headers,
            redirectsLeft: 3,
            useFreshSocket: isHandshakeReq,
            aborted: false,
            onAbort: function(fn) {
                activeAbortFn = fn;
            }
        };
        var unbindStalkerAbort = function() {};
        var abortStalkerCatalogFn = function() {
            unbindStalkerAbort();
            reqStateObj.aborted = true;
            if (typeof activeAbortFn === 'function') {
                activeAbortFn();
            }
            if (!res.headersSent) {
                try {
                    res.writeHead(499, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Profile switched — request aborted' }));
                } catch (eStAb) {}
            }
        };
        registerCatalogAbort(abortStalkerCatalogFn);
        unbindStalkerAbort = bindPrematureClientAbort(req, res, function() {
            unregisterCatalogAbort(abortStalkerCatalogFn);
            reqStateObj.aborted = true;
            if (typeof activeAbortFn === 'function') {
                activeAbortFn();
            }
        });
        requestWithFallback(reqStateObj, function(err, result) {
            unbindStalkerAbort();
            unregisterCatalogAbort(abortStalkerCatalogFn);
            if (reqStateObj.aborted || res.writableEnded || res.finished) {
                return;
            }
            if (err) {
                if (!res.headersSent) {
                    res.writeHead(502, { 'Content-Type': 'application/json' });
                }
                res.end(JSON.stringify({ error: err.message }));
                return;
            }
            if (!res.headersSent) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
            }
            res.end(result);
        });
    });
    server.on('connection', function(sock) {
        if (sock && typeof sock.setNoDelay === 'function') {
            try {
                sock.setNoDelay(true);
            } catch (eNd) {}
        }
    });
    server.on('error', function(err) {
        if (err && err.code === 'EADDRINUSE') {
            if (listenPort === PROXY_PORT) {
                server = null;
                startProxyServer(FALLBACK_PORT);
            } else if (listenPort === FALLBACK_PORT) {
                server = null;
                var retryT = setTimeout(function() {
                    if (!server) {
                        startProxyServer(PROXY_PORT);
                    }
                }, 1500);
                if (retryT && typeof retryT.unref === 'function') {
                    retryT.unref();
                }
            }
        }
    });
    if (scheduledDvrTimer) {
        clearInterval(scheduledDvrTimer);
        scheduledDvrTimer = null;
    }
    scheduledDvrTimer = setInterval(tickScheduledDvrJobs, 15000);
    if (scheduledDvrTimer && typeof scheduledDvrTimer.unref === 'function') {
        scheduledDvrTimer.unref();
    }
    server.listen(listenPort, '0.0.0.0', function() {
        activeListenPort = listenPort;
        console.log('Stalker proxy listening on http://127.0.0.1:' + listenPort);
    });
    return server;
}

function startDvrRecordingSession(opts, cb) {
    var recUrl = String((opts && opts.url) || '').trim();
    var rawChName = String((opts && opts.name) || 'channel').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'channel';
    var customUa = sanitizeHeaderValue((opts && opts.ua) || '');
    var customRef = sanitizeHeaderValue((opts && opts.referer) || '');
    var maxDurationMs = Math.max(60000, Number((opts && opts.maxDurationMs) || 7200000));
    var maxBytesCap = Math.max(67108864, Math.min(4294967296, Number((opts && opts.maxBytes) || 1073741824)));
    var scheduleId = String((opts && opts.scheduleId) || '');
    var stopAtMs = Number((opts && opts.stopAtMs) || 0);
    validateSafeUpstreamUrl(recUrl, function(ssrfErr, initialTarget) {
        if (ssrfErr || !initialTarget) {
            if (cb) {
                cb(ssrfErr || new Error('Blocked recording URL'), null);
            }
            return;
        }
        ensureDirSyncSafe(DVR_DIR);
        checkDvrFreeSpaceBytes(DVR_DIR, function(fsErr, freeBytes) {
            if (freeBytes >= 0 && freeBytes < 67108864) {
                if (cb) {
                    cb(new Error('Insufficient free disk space for DVR recording (<64 MB free)'), null);
                }
                return;
            }
            stopActiveRecordingSession();
            pruneOldDvrRecordingsIfNeeded();
            var recFileName = 'vortixtv_rec_' + rawChName + '_' + Date.now() + '.ts';
            var recFilePath = path.join(DVR_DIR, recFileName);
            var fStream = null;
            try {
                fStream = fs.createWriteStream(recFilePath);
            } catch (eFs) {
                fStream = null;
            }
            if (!fStream) {
                if (cb) {
                    cb(new Error('Failed to open DVR output file for writing'), null);
                }
                return;
            }
            var newRecSess = {
                active: true,
                url: recUrl,
                name: rawChName,
                fileName: recFileName,
                filePath: recFilePath,
                scheduleId: scheduleId,
                stopAtMs: stopAtMs,
                startedAt: Date.now(),
                stoppedAt: 0,
                bytes: 0,
                fileStream: fStream,
                upReq: null,
                upRes: null,
                hlsTimer: null,
                isHls: isLikelyHlsUrlStr(recUrl)
            };
            activeRecordingSession = newRecSess;
            var markSchedJobFinished = function(finalStatus, errText) {
                if (!scheduleId) {
                    return;
                }
                for (var ji = 0; ji < scheduledDvrJobs.length; ji++) {
                    if (scheduledDvrJobs[ji] && scheduledDvrJobs[ji].id === scheduleId) {
                        scheduledDvrJobs[ji].status = finalStatus;
                        scheduledDvrJobs[ji].fileName = recFileName;
                        if (errText) {
                            scheduledDvrJobs[ji].error = String(errText);
                        }
                        saveScheduledDvrJobsSync();
                        break;
                    }
                }
            };
            var checkCapsAndMaybeStop = function() {
                var hitSizeCap = newRecSess.bytes >= maxBytesCap;
                var hitDurationCap = (Date.now() - newRecSess.startedAt) >= maxDurationMs;
                var hitStopTime = stopAtMs > 0 && Date.now() >= stopAtMs;
                if (hitSizeCap || hitDurationCap || hitStopTime) {
                    stopActiveRecordingSession();
                    markSchedJobFinished('completed', '');
                    return true;
                }
                return false;
            };
            fStream.on('error', function(eFsRuntime) {
                if (activeRecordingSession === newRecSess) {
                    stopActiveRecordingSession();
                    markSchedJobFinished('failed', eFsRuntime ? eFsRuntime.message : 'Disk write error');
                }
            });
            var startHlsDvrPoller = function(hlsMediaUrl) {
                var seenSegs = {};
                var seenOrder = [];
                var activeMediaUrl = hlsMediaUrl;
                var pollDvrHls = function() {
                    if (activeRecordingSession !== newRecSess || !newRecSess.active) return;
                    if (checkCapsAndMaybeStop()) return;
                    fetchUrlBufferSafe(activeMediaUrl, {
                        maxBytes: 1048576,
                        timeoutMs: 9000,
                        userAgent: customUa || VLC_UA,
                        headers: customRef ? { 'Referer': customRef } : {}
                    }, function(plErr, plRes) {
                        if (activeRecordingSession !== newRecSess || !newRecSess.active) return;
                        if (plErr || !plRes || plRes.statusCode >= 400) {
                            newRecSess.hlsTimer = setTimeout(pollDvrHls, 3000);
                            return;
                        }
                        var parsedPl = parseHlsPlaylistText(plRes.buffer.toString('utf8'), activeMediaUrl);
                        if (parsedPl.isMaster && parsedPl.variants.length > 0) {
                            activeMediaUrl = parsedPl.variants[0].url;
                            newRecSess.hlsTimer = setTimeout(pollDvrHls, 200);
                            return;
                        }
                        var segQueue = [];
                        for (var si = 0; si < parsedPl.segments.length; si++) {
                            var sUrl = parsedPl.segments[si].url;
                            if (!seenSegs[sUrl]) {
                                seenSegs[sUrl] = true;
                                seenOrder.push(sUrl);
                                segQueue.push(sUrl);
                            }
                        }
                        while (seenOrder.length > 120) {
                            delete seenSegs[seenOrder.shift()];
                        }
                        var sIdx = 0;
                        var nextDvrSeg = function() {
                            if (activeRecordingSession !== newRecSess || !newRecSess.active) return;
                            if (checkCapsAndMaybeStop()) return;
                            if (sIdx >= segQueue.length) {
                                var waitMs = Math.max(1500, Math.min(6000, Math.round((parsedPl.targetDurationSec || 4) * 500)));
                                newRecSess.hlsTimer = setTimeout(pollDvrHls, waitMs);
                                return;
                            }
                            var segUrl = segQueue[sIdx++];
                            fetchUrlBufferSafe(segUrl, {
                                maxBytes: 16 * 1024 * 1024,
                                timeoutMs: 12000,
                                userAgent: customUa || VLC_UA,
                                headers: customRef ? { 'Referer': customRef } : {}
                            }, function(sErr, sRes) {
                                if (activeRecordingSession !== newRecSess || !newRecSess.active) return;
                                if (!sErr && sRes && sRes.statusCode < 400 && sRes.buffer && sRes.buffer.length && newRecSess.fileStream) {
                                    newRecSess.bytes += sRes.buffer.length;
                                    try {
                                        newRecSess.fileStream.write(sRes.buffer);
                                    } catch (eHlsWr) {}
                                }
                                if (!checkCapsAndMaybeStop()) {
                                    nextDvrSeg();
                                }
                            });
                        };
                        nextDvrSeg();
                    });
                };
                pollDvrHls();
            };
            var startRecordingUpstream = function(targetUrlStr, redirectsLeft, prevalidatedTarget) {
                if (!activeRecordingSession || activeRecordingSession !== newRecSess || redirectsLeft <= 0) {
                    return;
                }
                if (isLikelyHlsUrlStr(targetUrlStr)) {
                    newRecSess.isHls = true;
                    startHlsDvrPoller(targetUrlStr);
                    return;
                }
                var launchHop = function(safeTarget) {
                    if (!activeRecordingSession || activeRecordingSession !== newRecSess) {
                        return;
                    }
                    var isRecHttps = safeTarget.protocol === 'https:';
                    var recClient = isRecHttps ? https : http;
                    var isRecVod = /\.(?:mkv|mp4|avi|mov)(?:\?|$)/i.test(safeTarget.path || '') ||
                        /\/(?:movie|series)\//i.test(safeTarget.path || '');
                    var recHeaders = {
                        'User-Agent': customUa || (isRecVod ? VLC_UA : MAG_UA),
                        'Accept': '*/*',
                        'Connection': 'keep-alive',
                        'Host': safeTarget.host
                    };
                    var recCookie = getHostCookieHeader(safeTarget.hostname, '', lastActiveMac);
                    if (recCookie) {
                        recHeaders.Cookie = recCookie;
                    }
                    if (customRef) {
                        recHeaders.Referer = customRef;
                    } else if (lastPortalReferer && !isRecVod) {
                        recHeaders.Referer = lastPortalReferer;
                    }
                    var recUpReq = recClient.request({
                        hostname: safeTarget.resolvedIp || safeTarget.hostname,
                        port: safeTarget.port,
                        path: safeTarget.path,
                        method: 'GET',
                        headers: recHeaders,
                        servername: safeTarget.hostname,
                        agent: isRecHttps ? httpsAgent : httpAgent,
                        timeout: 20000,
                        rejectUnauthorized: false
                    }, function(recRes) {
                        if (recRes.headers && recRes.headers['set-cookie']) {
                            storeSetCookies(safeTarget.hostname, recRes.headers['set-cookie'], lastActiveMac);
                        }
                        if (recRes.statusCode >= 300 && recRes.statusCode < 400 && recRes.headers.location && redirectsLeft > 1) {
                            var nextRecUrl = url.resolve(targetUrlStr, recRes.headers.location);
                            recRes.resume();
                            if (isLikelyHlsUrlStr(nextRecUrl)) {
                                newRecSess.isHls = true;
                                startHlsDvrPoller(nextRecUrl);
                            } else {
                                startRecordingUpstream(nextRecUrl, redirectsLeft - 1, null);
                            }
                            return;
                        }
                        if (recRes.statusCode && recRes.statusCode >= 400) {
                            recRes.resume();
                            if (activeRecordingSession === newRecSess) {
                                stopActiveRecordingSession();
                                markSchedJobFinished('failed', 'HTTP ' + recRes.statusCode);
                            }
                            return;
                        }
                        var recCt = String((recRes.headers && recRes.headers['content-type']) || '').toLowerCase();
                        if (recCt.indexOf('mpegurl') !== -1 || recCt.indexOf('x-mpegurl') !== -1) {
                            recRes.resume();
                            newRecSess.isHls = true;
                            startHlsDvrPoller(targetUrlStr);
                            return;
                        }
                        newRecSess.upRes = recRes;
                        recRes.on('data', function(chunk) {
                            if (!activeRecordingSession || activeRecordingSession !== newRecSess) {
                                return;
                            }
                            var bChunk = Buffer.isBuffer(chunk) ? chunk : allocBufferUtf8(chunk);
                            newRecSess.bytes += bChunk.length;
                            if (newRecSess.fileStream) {
                                try {
                                    var canContinueWriting = newRecSess.fileStream.write(bChunk);
                                    if (!canContinueWriting && typeof recRes.pause === 'function') {
                                        recRes.pause();
                                        newRecSess.fileStream.once('drain', function() {
                                            if (activeRecordingSession === newRecSess && newRecSess.upRes === recRes && typeof recRes.resume === 'function') {
                                                try {
                                                    recRes.resume();
                                                } catch (eResDvr) {}
                                            }
                                        });
                                    }
                                } catch (eWr) {}
                            }
                            checkCapsAndMaybeStop();
                        });
                        recRes.on('end', function() {
                            if (activeRecordingSession === newRecSess) {
                                stopActiveRecordingSession();
                                markSchedJobFinished('completed', '');
                            }
                        });
                        recRes.on('error', function(recErr) {
                            if (activeRecordingSession === newRecSess) {
                                stopActiveRecordingSession();
                                markSchedJobFinished('failed', recErr ? recErr.message : 'Stream error');
                            }
                        });
                    });
                    recUpReq.on('socket', function(sock) {
                        guardUpstreamSocketLookup(sock, recUpReq);
                    });
                    recUpReq.on('timeout', function() {
                        try {
                            recUpReq.abort();
                        } catch (eRecTo) {}
                        if (activeRecordingSession === newRecSess) {
                            stopActiveRecordingSession();
                            markSchedJobFinished('failed', 'Timeout');
                        }
                    });
                    recUpReq.on('error', function(eUp) {
                        if (activeRecordingSession === newRecSess) {
                            stopActiveRecordingSession();
                            markSchedJobFinished('failed', eUp ? eUp.message : 'Connection error');
                        }
                    });
                    recUpReq.end();
                    newRecSess.upReq = recUpReq;
                };
                if (prevalidatedTarget) {
                    launchHop(prevalidatedTarget);
                } else {
                    validateSafeUpstreamUrl(targetUrlStr, function(hopErr, hopTarget) {
                        if (hopErr || !hopTarget) {
                            if (activeRecordingSession === newRecSess) {
                                stopActiveRecordingSession();
                                markSchedJobFinished('failed', hopErr ? hopErr.message : 'Redirect blocked');
                            }
                            return;
                        }
                        launchHop(hopTarget);
                    });
                }
            };
            startRecordingUpstream(recUrl, 5, initialTarget);
            if (cb) {
                cb(null, newRecSess);
            }
        });
    });
}

function launchScheduledDvrJob(targetJob, remMs) {
    startDvrRecordingSession({
        url: targetJob.url,
        name: targetJob.chName + '_' + targetJob.progName,
        ua: targetJob.ua,
        referer: targetJob.referer,
        scheduleId: targetJob.id,
        stopAtMs: targetJob.stopTs * 1000,
        maxDurationMs: remMs
    }, function(startErr, sessObj) {
        if (startErr || !sessObj) {
            targetJob.status = 'failed';
            targetJob.error = startErr ? startErr.message : 'Failed to start scheduled recording';
        } else {
            targetJob.fileName = sessObj.fileName || '';
        }
        saveScheduledDvrJobsSync();
    });
}

function tickScheduledDvrJobs() {
    var nowMs = Date.now();
    var nowSec = Math.floor(nowMs / 1000);
    var changed = false;
    if (activeRecordingSession && activeRecordingSession.active && activeRecordingSession.scheduleId && activeRecordingSession.stopAtMs > 0 && nowMs >= activeRecordingSession.stopAtMs) {
        var finId = activeRecordingSession.scheduleId;
        var finFile = activeRecordingSession.fileName || '';
        stopActiveRecordingSession();
        for (var k = 0; k < scheduledDvrJobs.length; k++) {
            if (scheduledDvrJobs[k] && scheduledDvrJobs[k].id === finId) {
                scheduledDvrJobs[k].status = 'completed';
                scheduledDvrJobs[k].fileName = finFile;
                changed = true;
            }
        }
    }
    var keptJobs = [];
    for (var i = 0; i < scheduledDvrJobs.length; i++) {
        var job = scheduledDvrJobs[i];
        if (!job) {
            changed = true;
            continue;
        }
        if ((job.status === 'completed' || job.status === 'failed' || job.status === 'missed') && (nowSec - Number(job.stopTs || 0)) > 172800) {
            changed = true;
            continue;
        }
        if (job.status === 'pending' && nowSec >= Number(job.stopTs || 0)) {
            job.status = 'missed';
            changed = true;
        }
        keptJobs.push(job);
    }
    if (keptJobs.length !== scheduledDvrJobs.length) {
        scheduledDvrJobs = keptJobs;
        changed = true;
    }
    if (!activeRecordingSession) {
        for (var j = 0; j < scheduledDvrJobs.length; j++) {
            var cand = scheduledDvrJobs[j];
            if (cand && cand.status === 'pending' && nowSec >= cand.startTs && nowSec < (cand.stopTs - 10)) {
                cand.status = 'recording';
                changed = true;
                var remMs = Math.max(60000, Math.min(14400000, (cand.stopTs - nowSec) * 1000));
                launchScheduledDvrJob(cand, remMs);
                break;
            }
        }
    }
    if (changed) {
        saveScheduledDvrJobsSync();
    }
}

function stopProxyServer(cb) {
    if (scheduledDvrTimer) {
        clearInterval(scheduledDvrTimer);
        scheduledDvrTimer = null;
    }
    if (pruneTimer) {
        clearInterval(pruneTimer);
        pruneTimer = null;
    }
    try {
        stopCookieRefreshSession();
    } catch (eStopCr) {}
    try {
        resetAllProxySessions();
    } catch (eStopReset) {}
    if (tsHlsPruneTimer) {
        clearInterval(tsHlsPruneTimer);
        tsHlsPruneTimer = null;
    }
    if (!server) {
        if (cb) {
            cb();
        }
        return;
    }
    var s = server;
    server = null;
    if (typeof s.closeAllConnections === 'function') {
        s.closeAllConnections();
    }
    s.close(function() {
        if (cb) {
            cb();
        }
    });
}

module.exports = {
    startProxyServer: startProxyServer,
    stopProxyServer: stopProxyServer,
    isLoopbackClient: isLoopbackClient,
    isBlockedUpstreamIp: isBlockedUpstreamIp,
    validateVortixTvClient: validateVortixTvClient,
    verifyLanPairingPin: verifyLanPairingPin,
    sanitizeDvrFileName: sanitizeDvrFileName,
    sanitizeHeaderValue: sanitizeHeaderValue,
    validateBackupPayload: validateBackupPayload,
    normalizeScheduledRecording: normalizeScheduledRecording,
    sniffStreamPayload: sniffStreamPayload,
    computeStreamDiagnosticVerdict: computeStreamDiagnosticVerdict,
    validateAndNormalizeSubtitleUpload: validateAndNormalizeSubtitleUpload,
    isXzMagicBuffer: isXzMagicBuffer,
    decompressXzToChunks: decompressXzToChunks,
    decompressXzBuffer: decompressXzBuffer,
    decompressArchiveOrEncodingBuffer: decompressArchiveOrEncodingBuffer,
    parseXmltvCompact: parseXmltvCompact,
    createStreamingXmltvParser: createStreamingXmltvParser,
    parseXmltvDateSecProxy: parseXmltvDateSecProxy,
    rewriteM3u8Manifest: rewriteM3u8Manifest,
    extractAuthQueryFromUrlProxy: extractAuthQueryFromUrlProxy,
    appendMissingAuthQueryProxy: appendMissingAuthQueryProxy,
    hasPlayableM3uTextProxy: hasPlayableM3uTextProxy,
    resetAllProxySessions: resetAllProxySessions,
    bindPrematureClientAbort: bindPrematureClientAbort,
    pipeFileStreamSafely: pipeFileStreamSafely,
    parseHlsMasterTrackMeta: parseHlsMasterTrackMeta,
    parseMkvTrackMeta: parseMkvTrackMeta,
    parseMp4TrackMeta: parseMp4TrackMeta,
    extractTrackMetaFromBuffer: extractTrackMetaFromBuffer,
    isPrivateLanHost: isPrivateLanHost,
    validateNasTargetConfig: validateNasTargetConfig,
    mergeXmltvCompactCatalogs: mergeXmltvCompactCatalogs,
    createTimeshiftRingBuffer: createTimeshiftRingBuffer,
    pushTimeshiftChunk: pushTimeshiftChunk,
    getTimeshiftBufferedSec: getTimeshiftBufferedSec,
    getTimeshiftSliceFromOffset: getTimeshiftSliceFromOffset,
    parsePatPmtPidFromTsPacket: parsePatPmtPidFromTsPacket,
    alignAndExtractTsPackets: alignAndExtractTsPackets,
    buildTsHlsPlaylist: buildTsHlsPlaylist,
    stopTsHlsSession: stopTsHlsSession,
    buildRemoteSetupHtml: buildRemoteSetupHtml,
    normalizeSubtitleSearchResults: normalizeSubtitleSearchResults,
    isDirectSubtitleDownloadUrl: isDirectSubtitleDownloadUrl,
    sanitizeOpenSubBaseHost: sanitizeOpenSubBaseHost,
    cleanSubtitleSearchTitle: cleanSubtitleSearchTitle,
    mapIsoLangToStremioCodes: mapIsoLangToStremioCodes,
    normalizeStremioSubtitleResults: normalizeStremioSubtitleResults,
    generateLanSyncCode: generateLanSyncCode,
    isLikelyHlsUrlStr: isLikelyHlsUrlStr,
    parseHlsPlaylistText: parseHlsPlaylistText,
    decodeSubtitleBufferSmart: decodeSubtitleBufferSmart,
    indexProxyCatalogItems: indexProxyCatalogItems,
    searchProxyCatalogIndex: searchProxyCatalogIndex,
    searchProxyCatalogIndexAsync: searchProxyCatalogIndexAsync,
    scoreAndSearchBucketList: scoreAndSearchBucketList,
    scoreAndSearchDiskIndexFile: scoreAndSearchDiskIndexFile,
    serializeCompactIndexRow: serializeCompactIndexRow,
    parseCompactIndexRow: parseCompactIndexRow,
    cancelActiveCatalogPrewarm: cancelActiveCatalogPrewarm,
    buildXtreamCatalogPrewarmUrl: buildXtreamCatalogPrewarmUrl,
    createStreamingJsonArrayObjectParser: createStreamingJsonArrayObjectParser,
    shouldPauseCatalogPrewarmForTvMemory: shouldPauseCatalogPrewarmForTvMemory,
    CATALOG_PREWARM_MAX_RSS_BYTES: CATALOG_PREWARM_MAX_RSS_BYTES,
    CATALOG_INDEX_DISK_MAX_ITEMS_PER_KIND: CATALOG_INDEX_DISK_MAX_ITEMS_PER_KIND,
    registerXmltvAbort: registerXmltvAbort,
    abortActiveXmltvRequests: abortActiveXmltvRequests,
    shouldEvictXmltvCacheForLiveStream: shouldEvictXmltvCacheForLiveStream,
    clearXmltvCompactCache: clearXmltvCompactCache,
    checkDvrFreeSpaceBytes: checkDvrFreeSpaceBytes,
    pruneProxyMemory: pruneProxyMemory,
    STREAM_PIPE_HWM_BYTES: STREAM_PIPE_HWM_BYTES,
    pipeWithHighThroughputBuffer: pipeWithHighThroughputBuffer,
    computeSustainedSpeedMbps: computeSustainedSpeedMbps,
    shouldAbortPreviousVodRangeStream: shouldAbortPreviousVodRangeStream,
    allocBufferUtf8: allocBufferUtf8,
    allocBufferEncoding: allocBufferEncoding,
    allocBufferFromBytes: allocBufferFromBytes,
    allocBufferZero: allocBufferZero,
    allocBufferUnsafeSafe: allocBufferUnsafeSafe,
    REMOTE_CONTROL_ALLOWED_KEYS: REMOTE_CONTROL_ALLOWED_KEYS,
    validateLanRemoteCommand: validateLanRemoteCommand,
    sanitizeTvRemoteStateSnapshot: sanitizeTvRemoteStateSnapshot,
    isValidCookieDomainForHost: isValidCookieDomainForHost,
    parseCookieExpiryEpochSec: parseCookieExpiryEpochSec,
    normalizeCookieRefreshIntervalMin: normalizeCookieRefreshIntervalMin,
    computeNextCookieProbeDelayMs: computeNextCookieProbeDelayMs,
    replaceAuthQueryInUrlProxy: replaceAuthQueryInUrlProxy,
    extractChannelCookieFromM3uText: extractChannelCookieFromM3uText,
    storeSetCookies: storeSetCookies,
    getHostCookieHeader: getHostCookieHeader,
    probeCdnCookiesForStream: probeCdnCookiesForStream,
    startCookieRefreshSession: startCookieRefreshSession,
    stopCookieRefreshSession: stopCookieRefreshSession,
    getCookieRefreshStatus: getCookieRefreshStatus,
    clearProxyCookieAndVariantCaches: clearProxyCookieAndVariantCaches,
    parseHlsMasterVariants: parseHlsMasterVariants,
    cacheHlsMasterVariants: cacheHlsMasterVariants,
    getCachedHlsMasterVariants: getCachedHlsMasterVariants,
    getPairingPin: function() {
        return currentPairingPin;
    },
    getDataDir: function() {
        return DATA_DIR;
    },
    getAllLocalIpv4Addresses: getAllLocalIpv4Addresses,
    onStart: function() {
        startProxyServer(PROXY_PORT);
    },
    onRequest: function() {
        startProxyServer(PROXY_PORT);
    },
    onStop: function() {
        stopProxyServer();
    },
    onExit: function() {
        stopProxyServer();
    }
};

function isTizenServiceRuntimeEnv() {
    if (typeof process !== 'undefined' && process && process.env && (process.env.NODE_TEST_CONTEXT || process.env.VORTIX_TEST_MODE)) {
        return false;
    }
    if (typeof tizen !== 'undefined') {
        return true;
    }
    if (typeof process !== 'undefined' && process && process.env && (process.env.TIZEN_APP_ID || process.env.APP_ID || process.env.WRT_SERVICE)) {
        return true;
    }
    if (typeof __dirname === 'string' && /(?:apps_rw|wgt[\/\\]service)/i.test(__dirname)) {
        return true;
    }
    return false;
}

if ((typeof require !== 'undefined' && require && require.main === module) || isTizenServiceRuntimeEnv()) {
    startProxyServer(PROXY_PORT);
}
