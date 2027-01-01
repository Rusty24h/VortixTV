'use strict';
    function extractAuthQueryFromUrl(rawUrl) {
        var s = String(rawUrl || '').trim();
        if (!s || s.indexOf('?') === -1) {
            return '';
        }
        var hashIdx = s.indexOf('#');
        if (hashIdx !== -1) {
            s = s.slice(0, hashIdx);
        }
        var qIdx = s.indexOf('?');
        var queryStr = s.slice(qIdx + 1);
        if (!queryStr) {
            return '';
        }
        var allowedKeys = [
            '__hdnea__', 'hdnea', 'hdntl', 'hdnts', 'token', 'auth',
            'policy', 'signature', 'key-pair-id', 'hmac', 'st', 'exp',
            'sig', 'session', 'dvr', 'wmsauthsign'
        ];
        var parts = queryStr.split('&');
        var out = [];
        var seen = {};
        for (var i = 0; i < parts.length; i++) {
            var seg = parts[i];
            if (!seg) continue;
            var eq = seg.indexOf('=');
            if (eq === -1) continue;
            var name = seg.slice(0, eq).trim();
            var val = seg.slice(eq + 1).trim();
            if (!name || !val) continue;
            var lowName = name.toLowerCase();
            if (allowedKeys.indexOf(lowName) === -1) continue;
            if (seen[lowName]) continue;
            seen[lowName] = true;
            out.push(name + '=' + val);
        }
        return out.length > 0 ? out.join('&') : '';
    }

    function mergeAuthQueryStrings(baseQuery, extraQuery) {
        var combined = [];
        var seen = {};
        var sources = [String(baseQuery || ''), String(extraQuery || '')];
        for (var si = 0; si < sources.length; si++) {
            var q = sources[si].replace(/^[?&]+/, '');
            if (!q) continue;
            var parts = q.split('&');
            for (var pi = 0; pi < parts.length; pi++) {
                var seg = parts[pi];
                if (!seg) continue;
                var eq = seg.indexOf('=');
                if (eq === -1) continue;
                var k = seg.slice(0, eq).trim();
                var v = seg.slice(eq + 1).trim();
                if (!k || !v) continue;
                var lowK = k.toLowerCase();
                if (seen[lowK]) continue;
                seen[lowK] = true;
                combined.push(k + '=' + v);
            }
        }
        return combined.join('&');
    }

    function isLikelyDvrLiveStream(urlStr, item) {
        if (item && (item.dvr || item._dvrSafeDelay)) {
            return true;
        }
        var u = String(urlStr || '').trim();
        if (!u) {
            return false;
        }
        return /(?:[\/_?&-])dvr(?:[\/_=&.-]|$)/i.test(u) ||
            /index-dvr/i.test(u) ||
            /\/wdvlive\//i.test(u) ||
            /\/timeshift\//i.test(u) ||
            /[?&](?:dvr|begin|utc|timeshift)=/i.test(u) ||
            /manifest_dvr/i.test(u);
    }

    function shouldFallbackAvPlayHlsToShaka(eventType) {
        return /NOT_SUPPORTED_FORMAT|INVALID_FORMAT|NOT_SUPPORTED_CODEC|NOT_SUPPORTED_FILE|INVALID_URI|INVALID_OPERATION|CONNECTION_FAILED|BUFFER_TIMEOUT|PREPARE_FAILED|INIT_ERROR|TIMEOUT|PLAYER_ERROR_GENERIC|LIVE_STREAM_EOF/i.test(String(eventType || ''));
    }

    function shouldFallbackShakaHlsToAvPlay(eventType) {
        return /SHAKA_BUFFER_TIMEOUT|SHAKA_STALL_TIMEOUT|SHAKA_LIVE_ENDED|SHAKA_LOAD_ERR|SHAKA_ATTACH_ERR|SHAKA_FATAL|SHAKA_DECODE_|SHAKA_(?:ERR_)?(?:1011|3014|3015|3016|4000|4012|4020|4024|4032|4036)\b/i.test(String(eventType || ''));
    }

    var hlsEnginePrefByUrlKey = {};

    function normalizeHlsEnginePrefKey(rawUrl) {
        var s = String(rawUrl || '').trim();
        if (!s) {
            return '';
        }
        var markers = ['/stream?url=', '/dash-proxy?url='];
        for (var i = 0; i < markers.length; i++) {
            var idx = s.indexOf(markers[i]);
            if (idx !== -1) {
                var enc = s.substring(idx + markers[i].length).split('&')[0];
                try {
                    s = decodeURIComponent(enc);
                } catch (eDec) {
                    s = enc;
                }
                break;
            }
        }
        return s.split('#')[0].split('?')[0].toLowerCase();
    }

    function getHlsEnginePref(rawUrl) {
        var key = normalizeHlsEnginePrefKey(rawUrl);
        return (key && hlsEnginePrefByUrlKey[key]) ? hlsEnginePrefByUrlKey[key] : '';
    }

    function setHlsEnginePref(rawUrl, engine) {
        var key = normalizeHlsEnginePrefKey(rawUrl);
        if (!key) {
            return;
        }
        if (engine === 'shaka' || engine === 'avplay') {
            hlsEnginePrefByUrlKey[key] = engine;
        } else {
            delete hlsEnginePrefByUrlKey[key];
        }
    }

    function resetHlsEnginePrefs() {
        hlsEnginePrefByUrlKey = {};
    }

    function isLikely4kOrHdrHlsForAvPlay(streamUrl, item) {
        var combined = ((item && (item.name || item.title) ? String(item.name || item.title) : '') + ' ' +
            (item && item.quality ? String(item.quality) : '') + ' ' +
            String(streamUrl || '')).toUpperCase();
        return /(?:^|[\s\[\(\|_\-\/\.])(4K|UHD|2160P|3840X2160|HDR|HDR10\+?|DV|DOLBY\s*VISION|HEVC|H\.?265)(?:$|[\s\]\)\|_\-\/\.])/.test(combined);
    }

    function hasAvPlayHeaderProtectedHls(item) {
        if (!item || typeof item !== 'object') {
            return false;
        }
        if (item.origin && String(item.origin).trim()) {
            return true;
        }
        if (item.httpReferer && String(item.httpReferer).trim()) {
            return true;
        }
        if (item.streamHeaders && typeof item.streamHeaders === 'object') {
            var keys = Object.keys(item.streamHeaders);
            for (var i = 0; i < keys.length; i++) {
                var low = String(keys[i] || '').toLowerCase();
                var val = String(item.streamHeaders[keys[i]] || '').trim();
                if (!val) {
                    continue;
                }
                if (low === 'origin' || low === 'referer' || low === 'referrer') {
                    return true;
                }
            }
        }
        if (typeof getActiveProfile === 'function') {
            var prof = getActiveProfile();
            if (prof && ((prof.origin && String(prof.origin).trim()) || (prof.httpReferer && String(prof.httpReferer).trim()))) {
                return true;
            }
        }
        return false;
    }

    function adjustAvPlayHlsWatchdogMs(baseWatchdogMs, isLiveFastSwitch, isPlaybackHealthyVal, streamUrl, item, hasShakaFallback) {
        var wd = Number(baseWatchdogMs) || 14000;
        if (!isLiveFastSwitch || isPlaybackHealthyVal || !hasShakaFallback) {
            return wd;
        }
        if (item && (item._triedShakaHls || item._forceAvPlay || item._preferAvPlayLegacyDrm)) {
            return wd;
        }
        var rawU = normalizeHlsEnginePrefKey(streamUrl);
        var isHls = /\.m3u8(?:$|[?#])/i.test(rawU) ||
            /[?&](?:output|type|extension|format)=m3u8(?:&|$)/i.test(String(streamUrl || '')) ||
            Boolean(item && (item.mimeType === 'application/vnd.apple.mpegurl' || item.manifestType === 'hls'));
        if (!isHls) {
            return wd;
        }
        var capMs = isLikely4kOrHdrHlsForAvPlay(rawU, item) ? 9000 : 6000;
        return Math.min(wd, capMs);
    }

    function applySessionHlsEnginePref(streamUrl, item) {
        if (!item || item._triedShakaHls || item._triedAvPlayHls || item._forceAvPlay || item._preferAvPlayLegacyDrm || item._preferShakaHls) {
            return '';
        }
        var isHls = /\.(?:m3u8)(?:$|[?#])/i.test(String(streamUrl || '')) ||
            /[?&](?:output|type|extension|format)=m3u8(?:&|$)/i.test(String(streamUrl || '')) ||
            Boolean(item.mimeType === 'application/vnd.apple.mpegurl' || item.manifestType === 'hls');
        if (!isHls || (item.drmType && String(item.drmType).toLowerCase() !== 'none')) {
            return '';
        }
        var pref = getHlsEnginePref(streamUrl);
        if (pref === 'shaka') {
            item._preferShakaHls = true;
            return 'shaka';
        }
        if (pref === 'avplay') {
            item._preferAvPlayLegacyDrm = true;
            return 'avplay';
        }
        return '';
    }

    function resolveHlsFallbackAction(opts) {
        var o = opts || {};
        if (!o.isHls) {
            return 'none';
        }
        var backend = String(o.currentBackend || '').toLowerCase();
        var reason = String(o.reason || '');
        if (backend === 'avplay' && o.hasShaka && !o.triedShaka && shouldFallbackAvPlayHlsToShaka(reason)) {
            return 'shaka';
        }
        if (backend === 'shaka' && o.hasAvPlay && !o.triedAvPlay && !o.isClearKeyDrm && !o.isDvrHls && shouldFallbackShakaHlsToAvPlay(reason)) {
            return 'avplay';
        }
        return 'none';
    }

    function parseM3uAttributesMap(attrLine) {
        var attrs = {};
        if (!attrLine || attrLine.indexOf('=') === -1) {
            return attrs;
        }
        var len = attrLine.length;
        var i = 0;
        while (i < len) {
            // Skip delimiters until attribute key char [a-zA-Z0-9_.-]
            var c = attrLine.charCodeAt(i);
            while (i < len && !((c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95 || c === 46 || c === 45)) {
                i++;
                if (i < len) c = attrLine.charCodeAt(i);
            }
            if (i >= len) break;
            var keyStart = i;
            var hasUpper = false;
            while (i < len) {
                c = attrLine.charCodeAt(i);
                if (c >= 65 && c <= 90) {
                    hasUpper = true;
                    i++;
                } else if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 46 || c === 45) {
                    i++;
                } else {
                    break;
                }
            }
            var keyEnd = i;
            // Skip optional spaces before '='
            while (i < len && (attrLine.charCodeAt(i) === 32 || attrLine.charCodeAt(i) === 9)) {
                i++;
            }
            if (i >= len || attrLine.charCodeAt(i) !== 61) { // '='
                continue;
            }
            i++; // consume '='
            while (i < len && (attrLine.charCodeAt(i) === 32 || attrLine.charCodeAt(i) === 9)) {
                i++;
            }
            var val = '';
            if (i < len) {
                var qc = attrLine.charCodeAt(i);
                if (qc === 34 || qc === 39) { // '"' or "'"
                    i++;
                    var vStart = i;
                    var closePos = attrLine.indexOf(qc === 34 ? '"' : "'", vStart);
                    if (closePos === -1) {
                        continue;
                    }
                    val = attrLine.slice(vStart, closePos);
                    i = closePos + 1;
                } else {
                    var uStart = i;
                    while (i < len) {
                        var uc = attrLine.charCodeAt(i);
                        if (uc <= 32 || uc === 44) break; // whitespace or ','
                        i++;
                    }
                    val = attrLine.slice(uStart, i);
                }
            }
            var key = attrLine.slice(keyStart, keyEnd);
            if (hasUpper) {
                key = key.toLowerCase();
            }
            attrs[key] = val.length > 0 && (val.charCodeAt(0) <= 32 || val.charCodeAt(val.length - 1) <= 32) ? val.trim() : val;
        }
        return attrs;
    }

    function parseM3uHeaderAttributesMap(attrLine) {
        var attrs = {};
        if (!attrLine || attrLine.indexOf('=') === -1) {
            return attrs;
        }
        var regex = parseM3uHeaderAttributesMap._re || (parseM3uHeaderAttributesMap._re = /([a-zA-Z0-9_.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/g);
        regex.lastIndex = 0;
        var match;
        while ((match = regex.exec(attrLine)) !== null) {
            var key = match[1].toLowerCase();
            var val = match[2] !== undefined ? match[2] : (match[3] !== undefined ? match[3] : (match[4] || ''));
            attrs[key] = val.trim();
        }
        return attrs;
    }

    function splitXmltvUrlList(rawVal) {
        var s = String(rawVal || '').trim();
        if (!s) {
            return [];
        }
        var normalized = s.replace(/,\s*(?=["']?https?:\/\/)/gi, ' ');
        var parts = normalized.split(/[\s;]+/);
        var out = [];
        var seen = {};
        for (var i = 0; i < parts.length; i++) {
            var u = String(parts[i] || '').replace(/^["',]+|["',]+$/g, '').trim();
            if (!u || !/^https?:\/\/.+/i.test(u)) {
                continue;
            }
            if (!seen[u]) {
                seen[u] = true;
                out.push(u);
                if (out.length >= 6) {
                    break;
                }
            }
        }
        return out;
    }

    function splitHeaderPairsPreservingValues(rawHeaderPart) {
        var str = String(rawHeaderPart || '').trim();
        if (!str) {
            return [];
        }
        var pipeChunks = str.split('|');
        var pairs = [];
        for (var c = 0; c < pipeChunks.length; c++) {
            var chunk = pipeChunks[c].trim();
            if (!chunk) {
                continue;
            }
            var start = 0;
            var ampRe = /&([A-Za-z][A-Za-z0-9_-]{1,32})\s*=/g;
            var match;
            while ((match = ampRe.exec(chunk)) !== null) {
                var candidateKey = match[1].toLowerCase();
                var isKnownHeader = (
                    candidateKey === 'user-agent' ||
                    candidateKey === 'http-user-agent' ||
                    candidateKey === 'referer' ||
                    candidateKey === 'referrer' ||
                    candidateKey === 'http-referer' ||
                    candidateKey === 'http-referrer' ||
                    candidateKey === 'origin' ||
                    candidateKey === 'http-origin' ||
                    candidateKey === 'cookie' ||
                    candidateKey === 'http-cookie' ||
                    candidateKey === 'authorization' ||
                    candidateKey === 'accept' ||
                    candidateKey === 'accept-language' ||
                    candidateKey === 'content-type' ||
                    candidateKey === 'soapaction' ||
                    candidateKey === 'drmscheme' ||
                    candidateKey === 'drmlicense' ||
                    candidateKey.indexOf('x-') === 0 ||
                    candidateKey.indexOf('edge-') === 0 ||
                    candidateKey.indexOf('sec-') === 0
                );
                if (isKnownHeader) {
                    var seg = chunk.slice(start, match.index).trim();
                    if (seg) {
                        pairs.push(seg);
                    }
                    start = match.index + 1;
                }
            }
            var tail = chunk.slice(start).trim();
            if (tail) {
                pairs.push(tail);
            }
        }
        return pairs;
    }

    function decodePipeHeaderValue(hKey, rawVal) {
        var val = String(rawVal || '').trim();
        if (!val) {
            return '';
        }
        var lowK = String(hKey || '').toLowerCase();
        var isCookieKey = (lowK === 'cookie' || lowK === 'http-cookie');
        var preservePlus = (
            isCookieKey ||
            lowK === 'authorization' ||
            lowK === 'drmlicense' ||
            lowK.indexOf('x-') === 0
        );
        try {
            if (val.indexOf('%') !== -1) {
                if (isCookieKey) {
                    var isOuterEncodedCookie = (val.indexOf('=') === -1 && /%3d/i.test(val)) || /^[^=;\s]+%3d/i.test(val);
                    return isOuterEncodedCookie ? decodeURIComponent(val) : val;
                }
                return decodeURIComponent(preservePlus ? val : val.replace(/\+/g, '%20'));
            }
            if (!preservePlus && lowK === 'user-agent' && val.indexOf('+') !== -1 && val.indexOf(' ') === -1) {
                return val.replace(/\+/g, ' ');
            }
        } catch (eDec) {}
        return val;
    }

    function splitM3uPipeHeaders(rawUrlLine) {
        var str = String(rawUrlLine || '').trim();
        var pipeIdx = str.indexOf('|');
        var encIdx = -1;
        if (str.indexOf('%') !== -1) {
            var lowStr = str.toLowerCase();
            var searchFrom = 0;
            while (searchFrom < lowStr.length) {
                var candEnc = lowStr.indexOf('%7c', searchFrom);
                if (candEnc === -1) {
                    break;
                }
                var afterEnc = str.slice(candEnc + 3).trim();
                if (/^(?:http-)?(?:user-agent|referer|referrer|origin|cookie|authorization|accept|accept-language|content-type|soapaction|drmscheme|drmlicense|x-[a-z0-9_-]+|edge-[a-z0-9_-]+|sec-[a-z0-9_-]+)\s*[:=]/i.test(afterEnc)) {
                    encIdx = candEnc;
                    break;
                }
                searchFrom = candEnc + 3;
            }
        }
        var delimLen = 1;
        if (encIdx !== -1 && (pipeIdx === -1 || encIdx < pipeIdx)) {
            pipeIdx = encIdx;
            delimLen = 3;
        }
        if (pipeIdx === -1) {
            return { url: str, headers: {}, userAgent: '', inlineDrmScheme: '', inlineDrmLicense: '' };
        }
        var cleanUrl = str.slice(0, pipeIdx).trim();
        if (cleanUrl.slice(-1) === '?') {
            cleanUrl = cleanUrl.slice(0, -1);
        }
        var rawHeaderPart = str.slice(pipeIdx + delimLen).trim();
        var headers = {};
        var userAgent = '';
        var inlineDrmScheme = '';
        var inlineDrmLicense = '';
        var edgeParams = [];
        if (rawHeaderPart) {
            var pairs = splitHeaderPairsPreservingValues(rawHeaderPart);
            for (var p = 0; p < pairs.length; p++) {
                var kv = pairs[p];
                var eqIdx = kv.indexOf('=');
                if (eqIdx === -1) {
                    eqIdx = kv.indexOf(':');
                }
                if (eqIdx > 0) {
                    var hKey = kv.slice(0, eqIdx).trim();
                    var hVal = decodePipeHeaderValue(hKey, kv.slice(eqIdx + 1));
                    if (!hKey || !hVal) {
                        continue;
                    }
                    if (/^drmscheme$/i.test(hKey)) {
                        inlineDrmScheme = normalizeM3uDrmType(hVal);
                        continue;
                    }
                    if (/^drmlicense$/i.test(hKey)) {
                        inlineDrmLicense = hVal;
                        continue;
                    }
                    if (hKey.indexOf('edge-') === 0) {
                        edgeParams.push(hKey + '=' + hVal);
                        continue;
                    }
                    var canonicalKey = hKey;
                    var lowKey = hKey.toLowerCase();
                    if (lowKey === 'http-user-agent' || lowKey === 'user-agent') {
                        canonicalKey = 'User-Agent';
                        userAgent = hVal;
                    } else if (lowKey === 'http-referrer' || lowKey === 'http-referer' || lowKey === 'referrer' || lowKey === 'referer') {
                        canonicalKey = 'Referer';
                    } else if (lowKey === 'http-origin' || lowKey === 'origin') {
                        canonicalKey = 'Origin';
                    } else if (lowKey === 'http-cookie' || lowKey === 'cookie') {
                        canonicalKey = 'Cookie';
                    }
                    headers[canonicalKey] = hVal;
                }
            }
        }
        if (edgeParams.length > 0) {
            cleanUrl += (cleanUrl.indexOf('?') !== -1 ? '&' : '?') + edgeParams.join('&');
        }
        return {
            url: cleanUrl,
            headers: headers,
            userAgent: userAgent,
            inlineDrmScheme: inlineDrmScheme,
            inlineDrmLicense: inlineDrmLicense
        };
    }

    function normalizeM3uDrmType(rawType) {
        var low = String(rawType || '').trim().toLowerCase();
        if (!low) {
            return '';
        }
        if (low.indexOf('widevine') !== -1 || low.indexOf('com.widevine.alpha') !== -1) {
            return 'widevine';
        }
        if (low.indexOf('playready') !== -1 || low.indexOf('com.microsoft.playready') !== -1) {
            return 'playready';
        }
        if (low.indexOf('clearkey') !== -1 || low.indexOf('org.w3.clearkey') !== -1 || low.indexOf('clear_key') !== -1) {
            return 'clearkey';
        }
        return low;
    }

    function parseKodiLicenseKeySpec(rawSpec, currentDrmType, drmState) {
        var spec = String(rawSpec || '').trim();
        if (!spec || !drmState) {
            return;
        }
        if ((spec.charAt(0) === '"' && spec.charAt(spec.length - 1) === '"') ||
            (spec.charAt(0) === "'" && spec.charAt(spec.length - 1) === "'")) {
            var unquoted = spec.slice(1, -1).trim();
            if (unquoted.charAt(0) === '{') {
                spec = unquoted;
            }
        }
        if (!drmState.clearKeys) {
            drmState.clearKeys = {};
        }
        // 1. JSON or unquoted Kodi dict: {"kid":"key",...}, {"keys":[...]}, {"kid":"...","k":"..."}, wrapped {"base64":{"keys":[...]}}, or {kid1:key1,kid2:key2}
        if (spec.charAt(0) === '{') {
            var parsedObj = null;
            try {
                parsedObj = JSON.parse(spec);
            } catch (eJson) {
                parsedObj = {};
                var inner = spec.replace(/^\{/, '').replace(/\}$/, '');
                var rawPairs = inner.split(',');
                for (var rp = 0; rp < rawPairs.length; rp++) {
                    var seg = rawPairs[rp].trim();
                    if (!seg) {
                        continue;
                    }
                    var ci = seg.indexOf(':');
                    if (ci === -1) {
                        continue;
                    }
                    var uk = seg.slice(0, ci).trim().replace(/^["']|["']$/g, '');
                    var uv = seg.slice(ci + 1).trim().replace(/^["']|["']$/g, '');
                    if (uk && uv) {
                        parsedObj[uk] = uv;
                    }
                }
            }
            var jwkKeyList = null;
            var mapSourceObj = null;
            if (parsedObj && typeof parsedObj === 'object') {
                if (Array.isArray(parsedObj.keys)) {
                    jwkKeyList = parsedObj.keys;
                } else if (parsedObj.kid && parsedObj.k) {
                    jwkKeyList = [parsedObj];
                } else {
                    var ckWrappers = ['base64', 'data', 'clearkey', 'clearKey', 'result', 'response', 'hex'];
                    for (var cwi = 0; cwi < ckWrappers.length; cwi++) {
                        var wCand = parsedObj[ckWrappers[cwi]];
                        if (wCand && typeof wCand === 'object') {
                            if (Array.isArray(wCand.keys)) {
                                jwkKeyList = wCand.keys;
                                break;
                            }
                            if (!mapSourceObj && !Array.isArray(wCand)) {
                                mapSourceObj = wCand;
                            }
                        }
                    }
                    if (!jwkKeyList && !mapSourceObj) {
                        mapSourceObj = parsedObj;
                    }
                }
            }
            if (jwkKeyList && jwkKeyList.length > 0) {
                drmState.clearKeyJwk = spec;
                for (var jk = 0; jk < jwkKeyList.length; jk++) {
                    var entry = jwkKeyList[jk];
                    if (!entry || !entry.kid || !entry.k) {
                        continue;
                    }
                    var jwkKid = coerceClearKeyTokenToHex(entry.kid);
                    var jwkKey = coerceClearKeyTokenToHex(entry.k);
                    if (jwkKid && jwkKey) {
                        drmState.clearKeys[jwkKid] = jwkKey;
                        if (!drmState.clearKeyPair) {
                            drmState.clearKeyPair = jwkKid + ':' + jwkKey;
                        }
                    }
                }
                if (Object.keys(drmState.clearKeys).length > 0) {
                    if (!drmState.drmType) {
                        drmState.drmType = 'clearkey';
                    }
                    return;
                }
            }
            if (mapSourceObj && typeof mapSourceObj === 'object') {
                var pKeys = Object.keys(mapSourceObj);
                var matchedCount = 0;
                for (var pk = 0; pk < pKeys.length; pk++) {
                    var rawK = pKeys[pk];
                    var cKid = coerceClearKeyTokenToHex(rawK);
                    var cVal = coerceClearKeyTokenToHex(mapSourceObj[rawK]);
                    if (cKid && cVal) {
                        drmState.clearKeys[cKid] = cVal;
                        if (!drmState.clearKeyPair) {
                            drmState.clearKeyPair = cKid + ':' + cVal;
                        }
                        matchedCount++;
                    }
                }
                if (matchedCount > 0) {
                    if (!drmState.drmType) {
                        drmState.drmType = 'clearkey';
                    }
                    return;
                }
            }
        }

        // 2. Single or multi-pair KID:KEY (hex, UUID with hyphens, or base64url)
        if (!/^https?:\/\//i.test(spec) && spec.indexOf(':') !== -1) {
            var keyPairSegments = spec.split(/[,;\s]+/);
            var parsedKeyPairs = 0;
            for (var kp = 0; kp < keyPairSegments.length; kp++) {
                var kSeg = keyPairSegments[kp].trim();
                if (!kSeg || kSeg.indexOf(':') === -1) {
                    continue;
                }
                var colonIdx = kSeg.indexOf(':');
                var sKid = coerceClearKeyTokenToHex(kSeg.slice(0, colonIdx));
                var sKey = coerceClearKeyTokenToHex(kSeg.slice(colonIdx + 1));
                if (sKid && sKey) {
                    drmState.clearKeys[sKid] = sKey;
                    if (!drmState.clearKeyPair) {
                        drmState.clearKeyPair = sKid + ':' + sKey;
                    }
                    parsedKeyPairs++;
                }
            }
            if (parsedKeyPairs > 0) {
                if (!drmState.drmType) {
                    drmState.drmType = 'clearkey';
                }
                return;
            }
        }

        // 3. Pipe-separated License URL form: https://lic.example.com|Header=Val&...|CustomData|ResponseFilter
        var parts = spec.split('|');
        var licUrl = String(parts[0] || '').trim();
        if (/^https?:\/\//i.test(licUrl)) {
            drmState.drmLicenseUrl = licUrl;
            if (!drmState.drmType) {
                drmState.drmType = normalizeM3uDrmType(currentDrmType) ||
                    (/playready/i.test(licUrl) ? 'playready' : (/clearkey/i.test(licUrl) ? 'clearkey' : 'widevine'));
            }
        }
        if (parts.length > 1 && parts[1]) {
            var hdrPairs = splitHeaderPairsPreservingValues(parts[1]);
            for (var h = 0; h < hdrPairs.length; h++) {
                var pair = hdrPairs[h];
                var eq = pair.indexOf('=');
                if (eq === -1) {
                    eq = pair.indexOf(':');
                }
                if (eq > 0) {
                    var k = pair.slice(0, eq).trim();
                    var v = decodePipeHeaderValue(k, pair.slice(eq + 1));
                    if (k && v) {
                        drmState.drmHeaders[k] = v;
                    }
                }
            }
        }
        if (parts.length > 2 && parts[2]) {
            var bodySpec = String(parts[2]).trim();
            if (bodySpec && !/^[rRbB](?:\{SSM\})?$/.test(bodySpec)) {
                drmState.drmCustomData = bodySpec;
            }
        }
    }

    function normalizeClearKeyLicenseJson(rawText) {
        var trimmed = String(rawText || '').trim();
        if (!trimmed) {
            return null;
        }
        if (trimmed.charAt(0) !== '{') {
            // Support plain-text ClearKey servers returning "KID:KEY" (single or multi-pair)
            if (trimmed.indexOf(':') !== -1 && trimmed.indexOf('<') === -1 && trimmed.length <= 4096) {
                var plainSegs = trimmed.split(/[\r\n,;]+/);
                var plainKeys = [];
                for (var pi = 0; pi < plainSegs.length; pi++) {
                    var pLine = plainSegs[pi].trim();
                    var pCol = pLine.indexOf(':');
                    if (pCol <= 0) {
                        continue;
                    }
                    var pKid = coerceClearKeyTokenToHex(pLine.slice(0, pCol));
                    var pVal = coerceClearKeyTokenToHex(pLine.slice(pCol + 1));
                    if (pKid && pVal) {
                        var pbKid = hexStrToBase64Url(pKid);
                        var pbKey = hexStrToBase64Url(pVal);
                        if (pbKid && pbKey) {
                            plainKeys.push({ kty: 'oct', k: pbKey, kid: pbKid });
                        }
                    }
                }
                if (plainKeys.length > 0) {
                    return JSON.stringify({ keys: plainKeys, type: 'temporary' });
                }
            }
            return null;
        }
        var parsed = null;
        try {
            parsed = JSON.parse(trimmed);
        } catch (eCkParse) {
            return null;
        }
        if (!parsed || typeof parsed !== 'object') {
            return null;
        }
        var rawKeysArr = null;
        var mapCandidate = null;
        var licenseType = 'temporary';
        if (Array.isArray(parsed.keys)) {
            rawKeysArr = parsed.keys;
            if (parsed.type) {
                licenseType = String(parsed.type);
            }
        } else {
            var wrapperProps = ['base64', 'data', 'clearkey', 'clearKey', 'result', 'response', 'hex'];
            for (var wi = 0; wi < wrapperProps.length; wi++) {
                var wObj = parsed[wrapperProps[wi]];
                if (wObj && typeof wObj === 'object') {
                    if (Array.isArray(wObj.keys)) {
                        rawKeysArr = wObj.keys;
                        if (wObj.type) {
                            licenseType = String(wObj.type);
                        }
                        break;
                    }
                    if (!mapCandidate && !Array.isArray(wObj)) {
                        mapCandidate = wObj;
                    }
                }
            }
            if (!rawKeysArr && !mapCandidate) {
                mapCandidate = parsed;
            }
        }
        var normalizedKeys = [];
        if (rawKeysArr && rawKeysArr.length > 0) {
            for (var ki = 0; ki < rawKeysArr.length; ki++) {
                var entry = rawKeysArr[ki];
                if (!entry || typeof entry !== 'object') {
                    continue;
                }
                var hKid = coerceClearKeyTokenToHex(entry.kid);
                var hKey = coerceClearKeyTokenToHex(entry.k);
                if (hKid && hKey) {
                    var bKid = hexStrToBase64Url(hKid);
                    var bKey = hexStrToBase64Url(hKey);
                    if (bKid && bKey) {
                        normalizedKeys.push({ kty: 'oct', k: bKey, kid: bKid });
                    }
                }
            }
        } else if (mapCandidate && typeof mapCandidate === 'object') {
            var mKeys = Object.keys(mapCandidate);
            for (var mi = 0; mi < mKeys.length; mi++) {
                var mKid = coerceClearKeyTokenToHex(mKeys[mi]);
                var mKey = coerceClearKeyTokenToHex(mapCandidate[mKeys[mi]]);
                if (mKid && mKey) {
                    var mbKid = hexStrToBase64Url(mKid);
                    var mbKey = hexStrToBase64Url(mKey);
                    if (mbKid && mbKey) {
                        normalizedKeys.push({ kty: 'oct', k: mbKey, kid: mbKid });
                    }
                }
            }
        }
        if (normalizedKeys.length === 0) {
            return null;
        }
        return JSON.stringify({ keys: normalizedKeys, type: licenseType || 'temporary' });
    }

    function extractClearKeyMapFromLicenseText(rawText) {
        var out = { keys: null, isDummy: false };
        var trimmed = String(rawText || '').trim();
        if (!trimmed) {
            return out;
        }
        var jwkStr = normalizeClearKeyLicenseJson(trimmed);
        if (jwkStr) {
            try {
                var parsedJwk = JSON.parse(jwkStr);
                if (parsedJwk && Array.isArray(parsedJwk.keys)) {
                    var hexMap = {};
                    var count = 0;
                    for (var i = 0; i < parsedJwk.keys.length; i++) {
                        var entry = parsedJwk.keys[i];
                        if (!entry || !entry.kid || !entry.k) {
                            continue;
                        }
                        var hKid = coerceClearKeyTokenToHex(entry.kid);
                        var hKey = coerceClearKeyTokenToHex(entry.k);
                        if (hKid && hKey) {
                            hexMap[hKid] = hKey;
                            count++;
                        }
                    }
                    if (count > 0) {
                        out.keys = hexMap;
                        return out;
                    }
                }
            } catch (eExCk) {}
        }
        // Detect placeholder/dummy ClearKey JSON payloads (e.g. {"base64":{"keys":[{"kty":"oct","k":"AAA","kid":"AAA"}]}})
        if (trimmed.charAt(0) === '{') {
            try {
                var rawObj = JSON.parse(trimmed);
                var rawArr = null;
                if (rawObj && Array.isArray(rawObj.keys)) {
                    rawArr = rawObj.keys;
                } else if (rawObj && typeof rawObj === 'object') {
                    var wProps = ['base64', 'data', 'clearkey', 'clearKey', 'result', 'response', 'hex'];
                    for (var wi = 0; wi < wProps.length; wi++) {
                        var cand = rawObj[wProps[wi]];
                        if (cand && typeof cand === 'object' && Array.isArray(cand.keys)) {
                            rawArr = cand.keys;
                            break;
                        }
                    }
                }
                if (rawArr && rawArr.length > 0) {
                    var sawPlaceholder = false;
                    for (var ri = 0; ri < rawArr.length; ri++) {
                        var rEntry = rawArr[ri];
                        if (rEntry && typeof rEntry === 'object' && (rEntry.kid !== undefined || rEntry.k !== undefined)) {
                            var rKid = String(rEntry.kid || '').trim();
                            var rKey = String(rEntry.k || '').trim();
                            if ((rKid && rKid.length < 16) || (rKey && rKey.length < 16) || /^A+$/i.test(rKid) || /^0+$/.test(rKid)) {
                                sawPlaceholder = true;
                            }
                        }
                    }
                    if (sawPlaceholder) {
                        out.isDummy = true;
                    }
                }
            } catch (eDummyCk) {}
        }
        return out;
    }

    function attachM3uDrmAndHeaders(targetObj, drmState, pipeInfo) {
        if (!targetObj) {
            return;
        }
        var effectiveState = drmState;
        if (pipeInfo && (pipeInfo.inlineDrmScheme || pipeInfo.inlineDrmLicense)) {
            effectiveState = extendObj(drmState || { drmHeaders: {}, streamHeaders: {}, clearKeys: {} });
            if (!effectiveState.drmHeaders) {
                effectiveState.drmHeaders = {};
            }
            if (!effectiveState.streamHeaders) {
                effectiveState.streamHeaders = {};
            }
            if (!effectiveState.clearKeys) {
                effectiveState.clearKeys = {};
            }
            if (pipeInfo.inlineDrmScheme) {
                effectiveState.drmType = pipeInfo.inlineDrmScheme;
            }
            if (pipeInfo.inlineDrmLicense) {
                parseKodiLicenseKeySpec(pipeInfo.inlineDrmLicense, effectiveState.drmType, effectiveState);
            }
        }
        var mergedStreamHeaders = mergeHeadersCI(targetObj.streamHeaders || {}, null);
        var mergedDrmHeaders = mergeHeadersCI(targetObj.drmHeaders || {}, null);
        var mergedClearKeys = extendObj(targetObj.clearKeys || {}, null);
        var k;
        if (effectiveState && effectiveState.streamHeaders) {
            mergedStreamHeaders = mergeHeadersCI(mergedStreamHeaders, effectiveState.streamHeaders);
        }
        if (pipeInfo && pipeInfo.headers) {
            var pipeHdrsToMerge = pipeInfo.headers;
            var prevStreamCookie = mergedStreamHeaders.Cookie || mergedStreamHeaders.cookie || '';
            var nextPipeCookie = pipeInfo.headers.Cookie || pipeInfo.headers.cookie || '';
            if (prevStreamCookie && nextPipeCookie && prevStreamCookie.indexOf('%') !== -1 && nextPipeCookie.indexOf('%') === -1) {
                try {
                    if (decodeURIComponent(prevStreamCookie) === nextPipeCookie) {
                        pipeHdrsToMerge = extendObj(pipeInfo.headers, null);
                        delete pipeHdrsToMerge.Cookie;
                        delete pipeHdrsToMerge.cookie;
                    }
                } catch (ePipeCkCmp) {}
            }
            mergedStreamHeaders = mergeHeadersCI(mergedStreamHeaders, pipeHdrsToMerge);
            mergedDrmHeaders = mergeHeadersCI(mergedDrmHeaders, pipeHdrsToMerge);
        }
        if (effectiveState && effectiveState.drmHeaders) {
            mergedDrmHeaders = mergeHeadersCI(mergedDrmHeaders, effectiveState.drmHeaders);
        }
        if (effectiveState && effectiveState.clearKeys) {
            for (k in effectiveState.clearKeys) {
                if (Object.prototype.hasOwnProperty.call(effectiveState.clearKeys, k)) {
                    mergedClearKeys[k] = effectiveState.clearKeys[k];
                }
            }
        }
        if (effectiveState && effectiveState.drmType) {
            targetObj.drmType = effectiveState.drmType;
        }
        if (effectiveState && effectiveState.drmLicenseUrl) {
            targetObj.drmLicenseUrl = effectiveState.drmLicenseUrl;
        }
        if (effectiveState && effectiveState.drmCustomData) {
            targetObj.drmCustomData = effectiveState.drmCustomData;
        }
        if (effectiveState && effectiveState.drmServerCert) {
            targetObj.drmServerCert = effectiveState.drmServerCert;
        }
        if (effectiveState && effectiveState.clearKeyPair) {
            targetObj.clearKeyPair = effectiveState.clearKeyPair;
        }
        if (effectiveState && effectiveState.clearKeyJwk) {
            targetObj.clearKeyJwk = effectiveState.clearKeyJwk;
        }
        if (effectiveState && effectiveState.manifestType) {
            var normMType = String(effectiveState.manifestType || '').trim().toLowerCase();
            if (normMType === 'dash' || normMType === 'mpeg-dash' || normMType === 'application/dash+xml') {
                normMType = 'mpd';
            } else if (normMType === 'm3u8' || normMType === 'application/vnd.apple.mpegurl' || normMType === 'application/x-mpegurl') {
                normMType = 'hls';
            }
            targetObj.manifestType = normMType;
            if (normMType === 'mpd') {
                targetObj.mimeType = 'application/dash+xml';
            } else if (normMType === 'hls') {
                targetObj.mimeType = 'application/vnd.apple.mpegurl';
            }
        }
        if (Object.keys(mergedClearKeys).length > 0) {
            targetObj.clearKeys = mergedClearKeys;
            if (!targetObj.drmType) {
                targetObj.drmType = 'clearkey';
            }
        }
        if (Object.keys(mergedDrmHeaders).length > 0) {
            targetObj.drmHeaders = mergedDrmHeaders;
        }
        if (Object.keys(mergedStreamHeaders).length > 0) {
            targetObj.streamHeaders = mergedStreamHeaders;
            var authQ = extractAuthQueryFromHeaders(mergedStreamHeaders);
            if (authQ) {
                targetObj.authQuery = authQ;
            }
        }
        var ua = (pipeInfo && pipeInfo.userAgent) || (effectiveState && effectiveState.userAgent) || '';
        if (ua) {
            targetObj.userAgent = ua;
        }
    }

    function resolveRelativeM3uUrl(rawLine, baseUrl) {
        var trimmed = String(rawLine || '').trim();
        if (!trimmed) {
            return '';
        }
        var pipeIdx = trimmed.indexOf('|');
        var uriOnly = pipeIdx !== -1 ? trimmed.slice(0, pipeIdx).trim() : trimmed;
        var pipeSuffix = pipeIdx !== -1 ? trimmed.slice(pipeIdx) : '';
        if (/^(https?|rtmp|rtsp|mms):\/\//i.test(uriOnly)) {
            return uriOnly + pipeSuffix;
        }
        if (uriOnly.indexOf('//') === 0) {
            var baseProto = (baseUrl && /^http:\/\//i.test(baseUrl)) ? 'http:' : 'https:';
            return baseProto + uriOnly + pipeSuffix;
        }
        var cleanBase = String(baseUrl || '').trim();
        if (!cleanBase || !/^https?:\/\//i.test(cleanBase)) {
            return '';
        }
        try {
            if (typeof URL === 'function') {
                return new URL(uriOnly, cleanBase).toString() + pipeSuffix;
            }
        } catch (eRelUrl) {}
        var mOrigin = cleanBase.match(/^(https?:\/\/[^\/?#]+)/i);
        if (!mOrigin) {
            return '';
        }
        var origin = mOrigin[1];
        if (uriOnly.charAt(0) === '/') {
            return origin + uriOnly + pipeSuffix;
        }
        var withoutQuery = cleanBase.split(/[?#]/)[0];
        var lastSlash = withoutQuery.lastIndexOf('/');
        var baseDir = (lastSlash > origin.length - 1) ? withoutQuery.slice(0, lastSlash + 1) : (origin + '/');
        return baseDir + uriOnly + pipeSuffix;
    }

    function deriveHlsTitleFromUrl(urlStr) {
        var clean = String(urlStr || '').split('|')[0].split(/[?#]/)[0];
        var parts = clean.replace(/^https?:\/\/[^\/]+/i, '').split('/');
        var candidate = '';
        for (var i = parts.length - 1; i >= 0; i--) {
            var seg = String(parts[i] || '').trim();
            if (!seg) {
                continue;
            }
            var stripped = seg.replace(/\.(m3u8?|mpd|ts|mp4|mkv)$/i, '');
            if (stripped && !/^(index|master|playlist|manifest|live|chunklist|prog_index|stream)$/i.test(stripped)) {
                candidate = stripped;
                break;
            }
            if (!candidate && stripped) {
                candidate = stripped;
            }
        }
        if (!candidate) {
            var hostM = clean.match(/^https?:\/\/([^\/:]+)/i);
            candidate = hostM ? hostM[1] : 'HLS Stream';
        }
        try {
            candidate = decodeURIComponent(candidate);
        } catch (eDecT) {}
        candidate = candidate.replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
        return candidate || 'HLS Stream';
    }

    function parseHlsStreamInfAttributes(attrStr) {
        var out = {};
        var s = String(attrStr || '');
        var re = /([A-Z0-9-]+)=("([^"]*)"|([^,\s]*))/gi;
        var m;
        while ((m = re.exec(s)) !== null) {
            out[String(m[1] || '').toUpperCase()] = (m[3] !== undefined ? m[3] : (m[4] || '')).trim();
        }
        return out;
    }

    function detectHlsStreamManifest(rawText) {
        var full = String(rawText || '');
        var txt = full.length > 8192 ? full.slice(0, 8192) : full;
        var hasStreamInf = /^\s*#EXT-X-STREAM-INF:/im.test(txt);
        var hasMediaTags = /^\s*#EXT-X-(?:TARGETDURATION|MEDIA-SEQUENCE|PLAYLIST-TYPE|ENDLIST|MAP|BYTERANGE|DISCONTINUITY)\b/im.test(txt);
        var hasIptvExtinf = /^\s*#EXTINF:\s*(?:-1|0)\b/im.test(txt) || /^\s*#EXTINF:[^\r\n]*(?:tvg-|group-title=)/im.test(txt);
        if (hasStreamInf && !hasIptvExtinf) {
            return { isHlsManifest: true, isMaster: true, isMedia: false };
        }
        if (hasMediaTags && !hasIptvExtinf) {
            return { isHlsManifest: true, isMaster: false, isMedia: true };
        }
        return { isHlsManifest: false, isMaster: false, isMedia: false };
    }

    function hasPlayableM3uText(rawText) {
        var full = String(rawText || '');
        var sample = (full.length > 16384 ? full.slice(0, 16384) : full).trim();
        if (!sample) {
            return false;
        }
        if (/#ext/i.test(sample)) {
            return true;
        }
        return /^(?:https?|rtmp|rtsp|mms):\/\/\S+/im.test(sample);
    }

    function createM3uParserState(rawText, sourceUrl) {
        var cleanRaw = String(rawText || '');
        if (cleanRaw.charCodeAt(0) === 0xFEFF) {
            cleanRaw = cleanRaw.slice(1);
        }
        var cleanSourceUrl = String(sourceUrl || '').trim();
        var lines = cleanRaw.split(/\r?\n/);
        var liveGenresList = [];
        var liveGenresSeen = {};
        var m3uChannelsByKey = {};
        var vodCatsList = [];
        var vodCatsSeen = {};
        var seriesCatsList = [];
        var seriesCatsSeen = {};
        var liveChannels = [];
        var vodItems = [];
        var seriesGroupsMap = {};
        var seriesGroupsKeys = [];
        var pendingInf = null;
        var currentExtGrp = '';
        var headerEpgUrl = '';
        var headerEpgUrls = [];
        var headerEpgSeen = {};
        var hlsCheck = detectHlsStreamManifest(cleanRaw);
        if (hlsCheck.isHlsManifest) {
            var hlsCatId = 'm3u_live_hls_streams';
            var baseStreamTitle = deriveHlsTitleFromUrl(cleanSourceUrl);
            var addedHlsUrls = {};
            var pushHlsLiveEntry = function(name, streamHref) {
                var cleanHref = String(streamHref || '').trim();
                if (!cleanHref || addedHlsUrls[cleanHref]) {
                    return;
                }
                addedHlsUrls[cleanHref] = true;
                if (!liveGenresSeen[hlsCatId]) {
                    liveGenresSeen[hlsCatId] = true;
                    liveGenresList.push({ id: hlsCatId, title: 'HLS Streams', censored: 0 });
                }
                liveChannels.push({
                    id: 'm3u_ch_' + (liveChannels.length + 1),
                    num: liveChannels.length + 1,
                    name: name,
                    tvgName: '',
                    cmd: cleanHref,
                    directUrl: true,
                    useTmpLink: 0,
                    genreId: hlsCatId,
                    logo: '',
                    epgChannelId: '',
                    archive: 0,
                    archiveDuration: 0,
                    catchupSource: '',
                    censored: 0,
                    isVod: false,
                    isSeries: false,
                    manifestType: 'hls',
                    mimeType: 'application/vnd.apple.mpegurl'
                });
            };
            if (cleanSourceUrl && /^https?:\/\//i.test(cleanSourceUrl)) {
                pushHlsLiveEntry(
                    hlsCheck.isMaster ? (baseStreamTitle + ' (Auto ABR)') : baseStreamTitle,
                    cleanSourceUrl
                );
            }
            if (hlsCheck.isMaster) {
                var pendingVariantMeta = null;
                var variantIdx = 0;
                for (var hi = 0; hi < lines.length; hi++) {
                    var hLine = lines[hi].replace(/^\uFEFF/, '').trim();
                    if (!hLine) {
                        continue;
                    }
                    if (/^#EXT-X-STREAM-INF:/i.test(hLine)) {
                        pendingVariantMeta = parseHlsStreamInfAttributes(hLine.slice(18));
                        continue;
                    }
                    if (hLine.charAt(0) === '#') {
                        continue;
                    }
                    if (pendingVariantMeta) {
                        variantIdx++;
                        var resolvedVariantUrl = resolveRelativeM3uUrl(hLine, cleanSourceUrl);
                        if (resolvedVariantUrl) {
                            var labelParts = [];
                            if (pendingVariantMeta.NAME) {
                                labelParts.push(pendingVariantMeta.NAME);
                            }
                            if (pendingVariantMeta.RESOLUTION) {
                                var resM = pendingVariantMeta.RESOLUTION.match(/(\d+)x(\d+)/i);
                                labelParts.push(resM ? (resM[2] + 'p') : pendingVariantMeta.RESOLUTION);
                            }
                            var bwNum = Number(pendingVariantMeta['AVERAGE-BANDWIDTH'] || pendingVariantMeta.BANDWIDTH || 0);
                            if (bwNum > 0) {
                                labelParts.push(bwNum >= 1000000 ? ((bwNum / 1000000).toFixed(1) + ' Mbps') : (Math.round(bwNum / 1000) + ' kbps'));
                            }
                            var vLabel = labelParts.length > 0 ? (baseStreamTitle + ' — ' + labelParts.join(' • ')) : (baseStreamTitle + ' — Variant ' + variantIdx);
                            pushHlsLiveEntry(vLabel, resolvedVariantUrl);
                        }
                        pendingVariantMeta = null;
                    }
                }
            }
            return {
                totalLines: 0,
                processRange: function() {},
                finalize: function() {
                    return {
                        liveGenres: liveGenresList,
                        liveChannels: liveChannels,
                        vodCategories: [
                            { id: '*', title: 'All Movies', censored: false },
                            { id: 'new', title: '🆕 Recently Added', censored: false },
                            { id: 'cont', title: '▶ Continue Watching', censored: false },
                            { id: 'fav', title: '★ Favorites', censored: false },
                            { id: 'rec', title: '⏱ History', censored: false }
                        ],
                        vodItems: [],
                        seriesCategories: [
                            { id: '*', title: 'All Series', censored: false },
                            { id: 'new', title: '🆕 Recently Added', censored: false },
                            { id: 'cont', title: '▶ Continue Watching', censored: false },
                            { id: 'fav', title: '★ Favorites', censored: false },
                            { id: 'rec', title: '⏱ History', censored: false }
                        ],
                        seriesItems: [],
                        epgUrl: '',
                        epgUrls: []
                    };
                }
            };
        }
        var pendingDrm = null;
        var pendingDrmDirty = false;

        function ensurePendingDrm() {
            if (!pendingDrm) {
                pendingDrm = {
                    drmType: '',
                    drmLicenseUrl: '',
                    drmHeaders: {},
                    drmCustomData: '',
                    drmServerCert: '',
                    clearKeyPair: '',
                    clearKeyJwk: '',
                    clearKeys: {},
                    manifestType: '',
                    streamHeaders: {},
                    userAgent: ''
                };
            }
            pendingDrmDirty = true;
            return pendingDrm;
        }

        function addHeaderEpgCandidates(rawSpec) {
            var parsedUrls = splitXmltvUrlList(rawSpec);
            for (var u = 0; u < parsedUrls.length; u++) {
                if (!headerEpgSeen[parsedUrls[u]] && headerEpgUrls.length < 6) {
                    headerEpgSeen[parsedUrls[u]] = true;
                    headerEpgUrls.push(parsedUrls[u]);
                }
            }
            if (!headerEpgUrl && headerEpgUrls.length > 0) {
                headerEpgUrl = headerEpgUrls[0];
            }
        }

        function resetPendingDrm() {
            if (pendingDrmDirty || pendingDrm) {
                pendingDrm = null;
                pendingDrmDirty = false;
            }
        }

        var seriesFastGuardRe = /\b(?:S\d{1,2}\s*E\d{1,3}|Season\s*\d{1,2}\s*Episode\s*\d{1,3}|\d{1,2}x\d{2,3})\b/i;
        var seriesRe1 = /^(.*?)\s*[-–:|]?\s*\bS(\d{1,2})\s*E(\d{1,3})\b\s*[-–:|]?\s*(.*)$/i;
        var seriesRe2 = /^(.*?)\s*[-–:|]?\s*\bSeason\s*(\d{1,2})\s*Episode\s*(\d{1,3})\b\s*[-–:|]?\s*(.*)$/i;
        var seriesRe3 = /^(.*?)\s*[-–:|]?\s*\b(\d{1,2})x(\d{2,3})\b\s*[-–:|]?\s*(.*)$/i;
        var re24x7 = /\b24\s*x\s*7\b/i;
        var reCommentedUrl = /^#\s*(?:https?|rtmps?|rtsp|mms[ht]?|udp|rtp):\/\//i;
        var adultRe = ADULT_RE;
        var reExtM3u = /^#EXTM3U\b/i;
        var reExtXTvg = /^#EXT-X-TVG-URL:/i;
        var reBareTvg = /^#?(?:url-tvg|x-tvg-url|tvg-url|epg-url|url-epg|x-epg-url)\s*[:=]/i;
        var reBareTvgStrip = /^#?[^:=]+[:=]/i;
        var reExtInf = /^#EXTINF:/i;
        var reExtGrp = /^#EXTGRP:/i;
        var reKodiVlcHttp = /^#(?:KODIPROP|EXTVLCOPT|EXTHTTP):/i;
        var reKodiProp = /^#KODIPROP:/i;
        var reExtVlcOpt = /^#EXTVLCOPT:/i;
        var reExtHttp = /^#EXTHTTP:/i;
        var reStreamProto = /^(https?|rtmps?|rtsp|mms[ht]?|udp|rtp):\/\//i;
        var hasHttpSource = Boolean(cleanSourceUrl && /^https?:\/\//i.test(cleanSourceUrl));
        var reWhitespace = /\s/;
        var reSeriesPathUrl = /\/series\//i;
        var reSeriesGroup = /\b(?:series|tv\s*shows?)\b/i;
        var reMovieUrl = /\/(?:movie|vod)\//i;
        var reVideoFile = /\.(mp4|mkv|avi|mov|wmv|m4v|flv)($|\?)/i;
        var reVodGroup = /\bvod\b/i;
        var reMoviesGroup = /\b(?:movies?|cinema|films?)\b/i;
        var reLiveExt = /\.(?:mpd|m3u8|ts)(?:$|\?)/i;
        var reYearParen = /\((\d{4})\)/;
        var reSlugNonAlnum = /[^a-z0-9]+/g;
        var reNonAscii = /[^\x00-\x7f]/;
        var epgAttrKeys = ['url-tvg', 'x-tvg-url', 'tvg-url', 'epg-url', 'url-epg', 'x-epg-url'];
        var groupMetaCache = {};

        function getGroupMeta(grpName) {
            var cached = groupMetaCache[grpName];
            if (cached) {
                return cached;
            }
            var lowGrp = grpName.toLowerCase().trim();
            var slug = lowGrp.replace(reSlugNonAlnum, '_');
            if (!slug || /^_+$/.test(slug) || reNonAscii.test(grpName)) {
                var h = 2166136261;
                for (var gi = 0; gi < lowGrp.length; gi++) {
                    h ^= lowGrp.charCodeAt(gi);
                    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
                }
                slug = (slug.replace(/^_+|_+$/g, '') || 'grp') + '_' + ('00000000' + h.toString(16)).slice(-8);
            }
            var meta = {
                sCatId: 'm3u_scat_' + slug,
                vCatId: 'm3u_vcat_' + slug,
                lGenreId: 'm3u_live_' + slug,
                isAdult: adultRe.test(grpName),
                isSeriesGroup: reSeriesGroup.test(grpName),
                isExplicitVodGroup: reVodGroup.test(grpName),
                isMoviesNamedGroup: reMoviesGroup.test(grpName)
            };
            groupMetaCache[grpName] = meta;
            return meta;
        }

        function processRange(startLine, endLine) {
            for (var i = startLine; i < endLine; i++) {
                var rawLine = lines[i];
                if (!rawLine) {
                    continue;
                }
                if (rawLine.charCodeAt(0) === 0xFEFF) {
                    rawLine = rawLine.slice(1);
                }
                var line = rawLine.trim();
                if (!line) {
                    continue;
                }
                if (line.charCodeAt(0) === 35) {
                    var c1 = line.charCodeAt(1);
                    var isFastExtInf = (c1 === 69 || c1 === 101) && reExtInf.test(line);
                    if (isFastExtInf) {
                        // If a previous #EXTINF had no stream URL (e.g. commented out), drop its stale DRM/headers
                        if (pendingInf && pendingDrmDirty) {
                            resetPendingDrm();
                        }
                        var inQuotes = false;
                        var commaIdx = -1;
                        var lLen = line.length;
                        for (var c = 8; c < lLen; c++) {
                            var chCode = line.charCodeAt(c);
                            if (chCode === 34) {
                                inQuotes = !inQuotes;
                            } else if (chCode === 44 && !inQuotes) {
                                commaIdx = c;
                                break;
                            }
                        }
                        if (commaIdx === -1) {
                            var fallbackComma = line.lastIndexOf(',');
                            if (fallbackComma > 8) {
                                commaIdx = fallbackComma;
                            }
                        }
                        var attrPart = commaIdx !== -1 ? line.slice(8, commaIdx) : line.slice(8);
                        var rawTitle = commaIdx !== -1 ? line.slice(commaIdx + 1).trim() : '';
                        var attrs = parseM3uAttributesMap(attrPart);
                        var title = rawTitle || attrs['tvg-name'] || 'Untitled Stream';
                        var grpTitle = attrs['group-title'] || currentExtGrp || 'General';
                        if (attrs['drm-type'] || attrs['license-type'] || attrs['inputstream.adaptive.license_type']) {
                            var dSt1 = ensurePendingDrm();
                            dSt1.drmType = normalizeM3uDrmType(attrs['drm-type'] || attrs['license-type'] || attrs['inputstream.adaptive.license_type']);
                        }
                        if (attrs['license-key'] || attrs['drm-license-url'] || attrs.clearkey || attrs['inputstream.adaptive.license_key']) {
                            var dSt2 = ensurePendingDrm();
                            parseKodiLicenseKeySpec(attrs['license-key'] || attrs['drm-license-url'] || attrs.clearkey || attrs['inputstream.adaptive.license_key'], dSt2.drmType, dSt2);
                        }
                        if (attrs['http-user-agent'] || attrs['user-agent']) {
                            var dSt3 = ensurePendingDrm();
                            dSt3.userAgent = attrs['http-user-agent'] || attrs['user-agent'];
                            dSt3.streamHeaders['User-Agent'] = dSt3.userAgent;
                        }
                        if (attrs['http-referrer'] || attrs['http-referer']) {
                            var dSt4 = ensurePendingDrm();
                            dSt4.streamHeaders.Referer = attrs['http-referrer'] || attrs['http-referer'];
                        }
                        pendingInf = { title: title, attrs: attrs, groupTitle: grpTitle };
                        continue;
                    }
                    if (reCommentedUrl.test(line)) {
                        pendingInf = null;
                        resetPendingDrm();
                        continue;
                    }
                    if (reKodiVlcHttp.test(line)) {
                        ensurePendingDrm();
                        if (reKodiProp.test(line)) {
                            var kodiRaw = line.slice(10).trim();
                            var kEq = kodiRaw.indexOf('=');
                            if (kEq > 0) {
                                var kKey = kodiRaw.slice(0, kEq).trim().toLowerCase();
                                var kVal = kodiRaw.slice(kEq + 1).trim();
                                if (kKey.indexOf('manifest_type') !== -1) {
                                    var mTypeLow = kVal.toLowerCase();
                                    if (mTypeLow === 'dash' || mTypeLow === 'mpeg-dash' || mTypeLow === 'application/dash+xml') {
                                        mTypeLow = 'mpd';
                                    } else if (mTypeLow === 'm3u8' || mTypeLow === 'application/vnd.apple.mpegurl' || mTypeLow === 'application/x-mpegurl') {
                                        mTypeLow = 'hls';
                                    }
                                    pendingDrm.manifestType = mTypeLow;
                                } else if (kKey.indexOf('license_type') !== -1 || kKey.indexOf('drm_legacy') !== -1) {
                                    if (kKey.indexOf('drm_legacy') !== -1 && kVal.indexOf('|') !== -1) {
                                        var legParts = kVal.split('|');
                                        pendingDrm.drmType = normalizeM3uDrmType(legParts[0]);
                                        parseKodiLicenseKeySpec(legParts.slice(1).join('|'), pendingDrm.drmType, pendingDrm);
                                    } else {
                                        pendingDrm.drmType = normalizeM3uDrmType(kVal);
                                    }
                                } else if (kKey.indexOf('license_key') !== -1) {
                                    parseKodiLicenseKeySpec(kVal, pendingDrm.drmType, pendingDrm);
                                } else if (kKey.indexOf('stream_headers') !== -1 || kKey.indexOf('manifest_headers') !== -1) {
                                    var shInfo = splitM3uPipeHeaders('http://x|' + kVal);
                                    for (var shk in shInfo.headers) {
                                        if (Object.prototype.hasOwnProperty.call(shInfo.headers, shk)) {
                                            pendingDrm.streamHeaders[shk] = shInfo.headers[shk];
                                        }
                                    }
                                    if (shInfo.userAgent) {
                                        pendingDrm.userAgent = shInfo.userAgent;
                                    }
                                } else if (kKey.indexOf('license_headers') !== -1) {
                                    var lhInfo = splitM3uPipeHeaders('http://x|' + kVal);
                                    for (var lhk in lhInfo.headers) {
                                        if (Object.prototype.hasOwnProperty.call(lhInfo.headers, lhk)) {
                                            pendingDrm.drmHeaders[lhk] = lhInfo.headers[lhk];
                                        }
                                    }
                                } else if (kKey.indexOf('server_certificate') !== -1) {
                                    pendingDrm.drmServerCert = kVal;
                                } else if (kKey.indexOf('license_data') !== -1) {
                                    pendingDrm.drmCustomData = kVal;
                                } else if (kKey === 'http-cookie' || kKey === 'cookie') {
                                    var existingKodiCk = pendingDrm.streamHeaders.Cookie || pendingDrm.streamHeaders.cookie || '';
                                    if (!existingKodiCk || (existingKodiCk.indexOf('%') === -1 && kVal.indexOf('%') !== -1)) {
                                        delete pendingDrm.streamHeaders.cookie;
                                        pendingDrm.streamHeaders.Cookie = kVal;
                                    }
                                } else if (kKey === 'http-user-agent' || kKey === 'user-agent') {
                                    pendingDrm.userAgent = kVal;
                                    delete pendingDrm.streamHeaders['user-agent'];
                                    pendingDrm.streamHeaders['User-Agent'] = kVal;
                                } else if (kKey === 'http-referrer' || kKey === 'http-referer' || kKey === 'referer') {
                                    delete pendingDrm.streamHeaders.referer;
                                    pendingDrm.streamHeaders.Referer = kVal;
                                } else if (kKey === 'http-origin' || kKey === 'origin') {
                                    delete pendingDrm.streamHeaders.origin;
                                    pendingDrm.streamHeaders.Origin = kVal;
                                }
                            }
                        } else if (reExtVlcOpt.test(line)) {
                            var vlcRaw = line.slice(11).trim();
                            var vEq = vlcRaw.indexOf('=');
                            if (vEq > 0) {
                                var vKey = vlcRaw.slice(0, vEq).trim().toLowerCase();
                                var vVal = vlcRaw.slice(vEq + 1).trim();
                                if (vKey === 'http-user-agent' || vKey === 'user-agent') {
                                    pendingDrm.userAgent = vVal;
                                    delete pendingDrm.streamHeaders['user-agent'];
                                    pendingDrm.streamHeaders['User-Agent'] = vVal;
                                } else if (vKey === 'http-referrer' || vKey === 'http-referer' || vKey === 'referer') {
                                    delete pendingDrm.streamHeaders.referer;
                                    pendingDrm.streamHeaders.Referer = vVal;
                                } else if (vKey === 'http-origin' || vKey === 'origin') {
                                    delete pendingDrm.streamHeaders.origin;
                                    pendingDrm.streamHeaders.Origin = vVal;
                                } else if (vKey === 'http-cookie' || vKey === 'cookie') {
                                    var prevCk = pendingDrm.streamHeaders.Cookie || pendingDrm.streamHeaders.cookie || '';
                                    var keepEncodedPrev = false;
                                    if (prevCk && prevCk.indexOf('%') !== -1 && vVal.indexOf('%') === -1) {
                                        try {
                                            if (decodeURIComponent(prevCk) === vVal) {
                                                keepEncodedPrev = true;
                                            }
                                        } catch (eCkCmp) {}
                                    }
                                    if (!keepEncodedPrev) {
                                        delete pendingDrm.streamHeaders.cookie;
                                        pendingDrm.streamHeaders.Cookie = vVal;
                                    }
                                } else if (vKey === 'http-authorization' || vKey === 'authorization') {
                                    pendingDrm.streamHeaders.Authorization = vVal;
                                } else if (vKey === 'http-extra-headers') {
                                    var extraPairs = vVal.split(/\s*(?:;|\\r?\\n|\r?\n)\s*/);
                                    for (var epi = 0; epi < extraPairs.length; epi++) {
                                        var ep = extraPairs[epi];
                                        var epColon = ep.indexOf(':');
                                        if (epColon <= 0) {
                                            continue;
                                        }
                                        var epName = ep.slice(0, epColon).trim();
                                        var epVal = ep.slice(epColon + 1).trim();
                                        if (!epName || !epVal) {
                                            continue;
                                        }
                                        var epLow = epName.toLowerCase();
                                        if (epLow === 'user-agent') {
                                            pendingDrm.userAgent = epVal;
                                            delete pendingDrm.streamHeaders['user-agent'];
                                            pendingDrm.streamHeaders['User-Agent'] = epVal;
                                        } else if (epLow === 'referer' || epLow === 'referrer') {
                                            delete pendingDrm.streamHeaders.referer;
                                            pendingDrm.streamHeaders.Referer = epVal;
                                        } else if (epLow === 'origin') {
                                            delete pendingDrm.streamHeaders.origin;
                                            pendingDrm.streamHeaders.Origin = epVal;
                                        } else if (epLow === 'cookie') {
                                            delete pendingDrm.streamHeaders.cookie;
                                            pendingDrm.streamHeaders.Cookie = epVal;
                                        } else {
                                            pendingDrm.streamHeaders[epName] = epVal;
                                        }
                                    }
                                }
                            }
                        } else if (reExtHttp.test(line)) {
                            var httpJsonRaw = line.slice(9).trim();
                            try {
                                var parsedHttpObj = JSON.parse(httpJsonRaw);
                                if (parsedHttpObj && typeof parsedHttpObj === 'object') {
                                    for (var hk in parsedHttpObj) {
                                        if (Object.prototype.hasOwnProperty.call(parsedHttpObj, hk)) {
                                            var hv = String(parsedHttpObj[hk] || '');
                                            var lowHk = hk.toLowerCase();
                                            var canonHk = hk;
                                            if (lowHk === 'user-agent') {
                                                canonHk = 'User-Agent';
                                                pendingDrm.userAgent = hv;
                                            } else if (lowHk === 'referer' || lowHk === 'referrer') {
                                                canonHk = 'Referer';
                                            } else if (lowHk === 'origin') {
                                                canonHk = 'Origin';
                                            } else if (lowHk === 'cookie') {
                                                canonHk = 'Cookie';
                                            }
                                            pendingDrm.streamHeaders[canonHk] = hv;
                                            pendingDrm.drmHeaders[canonHk] = hv;
                                        }
                                    }
                                }
                            } catch (eExtHttp) {}
                        }
                        continue;
                    }
                    if (reExtGrp.test(line)) {
                        currentExtGrp = line.slice(8).trim();
                        if (pendingInf && (!pendingInf.groupTitle || pendingInf.groupTitle === 'General') && currentExtGrp) {
                            pendingInf.groupTitle = currentExtGrp;
                        }
                        continue;
                    }
                    if (reExtM3u.test(line)) {
                        // Combined playlists may concatenate multiple #EXTM3U sections; prevent #EXTGRP or pending DRM bleed
                        currentExtGrp = '';
                        if (pendingInf) {
                            pendingInf = null;
                            resetPendingDrm();
                        }
                        var hdrAttrs = parseM3uHeaderAttributesMap(line.slice(7));
                        for (var ek = 0; ek < epgAttrKeys.length; ek++) {
                            if (hdrAttrs[epgAttrKeys[ek]]) {
                                addHeaderEpgCandidates(hdrAttrs[epgAttrKeys[ek]]);
                            }
                        }
                        continue;
                    }
                    if (reExtXTvg.test(line)) {
                        addHeaderEpgCandidates(line.slice(14));
                        continue;
                    }
                    if (reBareTvg.test(line)) {
                        addHeaderEpgCandidates(line.replace(reBareTvgStrip, ''));
                        continue;
                    }
                    continue;
                }
                var resolvedLineUrl = '';
                var c0Url = line.charCodeAt(0);
                if ((c0Url === 104 || c0Url === 72) && (line.indexOf('http://') === 0 || line.indexOf('https://') === 0)) {
                    resolvedLineUrl = line;
                } else {
                    var isDirectProto = reStreamProto.test(line);
                    if (!isDirectProto && line.indexOf('//') !== 0 && reBareTvg.test(line)) {
                        addHeaderEpgCandidates(line.replace(reBareTvgStrip, ''));
                        continue;
                    }
                    if (isDirectProto || line.indexOf('//') === 0) {
                        resolvedLineUrl = resolveRelativeM3uUrl(line, cleanSourceUrl);
                    } else if (pendingInf && hasHttpSource && !reWhitespace.test(line)) {
                        resolvedLineUrl = resolveRelativeM3uUrl(line, cleanSourceUrl);
                    }
                    if (!resolvedLineUrl || !reStreamProto.test(resolvedLineUrl)) {
                        continue;
                    }
                }
                var pipeParsed = null;
                var streamUrl = resolvedLineUrl;
                var hasPipeOrEnc = (resolvedLineUrl.indexOf('|') !== -1 || resolvedLineUrl.indexOf('%') !== -1);
                if (hasPipeOrEnc) {
                    pipeParsed = splitM3uPipeHeaders(resolvedLineUrl);
                    streamUrl = pipeParsed.url;
                    if (!pipeParsed.inlineDrmScheme && !pipeParsed.inlineDrmLicense && !pipeParsed.userAgent && Object.keys(pipeParsed.headers).length === 0) {
                        pipeParsed = null;
                    }
                }
                var curDrmSnapshot = pendingDrmDirty ? pendingDrm : null;
                if (pendingDrmDirty) {
                    resetPendingDrm();
                }
                var needsDrmAttach = Boolean(curDrmSnapshot || pipeParsed);
                var info = pendingInf || {
                    title: deriveHlsTitleFromUrl(streamUrl) || ('Channel ' + (liveChannels.length + 1)),
                    attrs: {},
                    groupTitle: currentExtGrp || 'General'
                };
                pendingInf = null;

                var groupTitle = info.groupTitle ? String(info.groupTitle).trim() : 'General';
                if (!groupTitle) groupTitle = 'General';
                var grpMeta = getGroupMeta(groupTitle);
                var infoAttrs = info.attrs;
                var logo = infoAttrs['tvg-logo'] || infoAttrs.logo || '';
                var tvgId = infoAttrs['tvg-id'] || infoAttrs['channel-id'] || infoAttrs['epg-id'] || '';
                var tvgName = infoAttrs['tvg-name'] || '';
                var chnoAttr = infoAttrs['tvg-chno'] || infoAttrs['channel-number'] || '';
                var catchupDays = Number(infoAttrs['catchup-days'] || infoAttrs['tvg-rec'] || 0);
                var catchupSource = infoAttrs['catchup-source'] || '';
                var hasCatchup = Boolean(infoAttrs.catchup || catchupDays > 0 || catchupSource);
                var isCensored = grpMeta.isAdult || adultRe.test(info.title);

                var isMovieUrl = reMovieUrl.test(streamUrl);
                var isVideoFile = reVideoFile.test(streamUrl);
                var hasLiveChannelSignal = Boolean(
                    tvgId ||
                    hasCatchup ||
                    (curDrmSnapshot && (curDrmSnapshot.drmType || curDrmSnapshot.drmLicenseUrl || curDrmSnapshot.manifestType === 'mpd' || curDrmSnapshot.manifestType === 'hls')) ||
                    reLiveExt.test(streamUrl)
                );
                var epMatch = null;
                if (seriesFastGuardRe.test(info.title)) {
                    epMatch = info.title.match(seriesRe1) || info.title.match(seriesRe2) || (!hasLiveChannelSignal ? info.title.match(seriesRe3) : null);
                    if (epMatch && !isVideoFile && hasLiveChannelSignal && re24x7.test(info.title)) {
                        epMatch = null;
                    }
                }
                var isSeriesPath = reSeriesPathUrl.test(streamUrl) || (grpMeta.isSeriesGroup && (!hasLiveChannelSignal || isVideoFile));

                if ((epMatch && epMatch[1] && epMatch[1].trim().length > 0) || isSeriesPath) {
                    var seriesTitle = (epMatch && epMatch[1] && epMatch[1].trim()) ? epMatch[1].trim() : info.title;
                    var seasonNum = epMatch ? (parseInt(epMatch[2], 10) || 1) : 1;
                    var epNum = epMatch ? (parseInt(epMatch[3], 10) || 1) : 1;
                    var epSubTitle = epMatch ? String(epMatch[4] || '').trim() : '';
                    var sCatId = grpMeta.sCatId;
                    if (!seriesCatsSeen[sCatId]) {
                        seriesCatsSeen[sCatId] = true;
                        seriesCatsList.push({ id: sCatId, title: groupTitle, censored: grpMeta.isAdult });
                    }
                    var seriesKey = sCatId + '__' + seriesTitle.toLowerCase();
                    if (!seriesGroupsMap[seriesKey]) {
                        var seriesId = 'm3u_ser_' + (seriesGroupsKeys.length + 1);
                        var serYearMatch = seriesTitle.match(reYearParen);
                        var seriesItem = {
                            id: seriesId,
                            name: seriesTitle,
                            cmd: streamUrl,
                            directUrl: true,
                            genreId: sCatId,
                            poster: logo,
                            logo: logo,
                            desc: groupTitle,
                            year: String(info.attrs['tvg-year'] || info.attrs.year || (serYearMatch ? serYearMatch[1] : '')),
                            rating: String(info.attrs['tvg-rating'] || info.attrs.rating || ''),
                            censored: isCensored ? 1 : 0,
                            isVod: true,
                            isSeries: true,
                            streamType: 'series',
                            seasons: []
                        };
                        if (needsDrmAttach) {
                            attachM3uDrmAndHeaders(seriesItem, curDrmSnapshot, pipeParsed);
                        }
                        seriesGroupsMap[seriesKey] = { seriesItem: seriesItem, seasonsMap: {} };
                        seriesGroupsKeys.push(seriesKey);
                    }
                    var grp = seriesGroupsMap[seriesKey];
                    var sKey = String(seasonNum);
                    if (!grp.seasonsMap[sKey]) {
                        var seasonObj = {
                            id: sKey,
                            name: 'Season ' + seasonNum,
                            cmd: streamUrl,
                            desc: seriesTitle + ' — Season ' + seasonNum,
                            poster: logo || grp.seriesItem.poster || '',
                            genreId: sCatId,
                            censored: isCensored ? 1 : 0,
                            episodes: [],
                            parentSeries: grp.seriesItem,
                            isSeason: true,
                            isVod: true,
                            isSeries: true,
                            streamType: 'series'
                        };
                        if (needsDrmAttach) {
                            attachM3uDrmAndHeaders(seasonObj, curDrmSnapshot, pipeParsed);
                        }
                        grp.seasonsMap[sKey] = seasonObj;
                        grp.seriesItem.seasons.push(seasonObj);
                    }
                    var nextEpIdx = grp.seasonsMap[sKey].episodes.length + 1;
                    var resolvedEpNum = epMatch ? epNum : nextEpIdx;
                    var epItem = {
                        id: grp.seriesItem.id + '_s' + seasonNum + '_e' + resolvedEpNum + '_' + nextEpIdx,
                        name: epSubTitle ? ('E' + resolvedEpNum + ' - ' + epSubTitle) : ('Episode ' + resolvedEpNum),
                        cmd: streamUrl,
                        directUrl: true,
                        useTmpLink: 0,
                        genreId: sCatId,
                        poster: logo || grp.seriesItem.poster || '',
                        logo: logo || grp.seriesItem.poster || '',
                        desc: seriesTitle + ' • Season ' + seasonNum + ', Episode ' + resolvedEpNum,
                        seriesNum: resolvedEpNum,
                        seasonId: sKey,
                        seriesId: grp.seriesItem.id,
                        parentSeries: grp.seriesItem,
                        censored: isCensored ? 1 : 0,
                        isEpisode: true,
                        isVod: true,
                        isSeries: true,
                        streamType: 'series'
                    };
                    if (needsDrmAttach) {
                        attachM3uDrmAndHeaders(epItem, curDrmSnapshot, pipeParsed);
                    }
                    grp.seasonsMap[sKey].episodes.push(epItem);
                    continue;
                }

                var isExplicitVodGroup = grpMeta.isExplicitVodGroup;
                var isMoviesNamedGroup = grpMeta.isMoviesNamedGroup;
                var isMoviePath = isMovieUrl || isExplicitVodGroup || (isMoviesNamedGroup && !hasLiveChannelSignal);

                if (isMoviePath || (isVideoFile && !isSeriesPath)) {
                    var vCatId = grpMeta.vCatId;
                    if (!vodCatsSeen[vCatId]) {
                        vodCatsSeen[vCatId] = true;
                        vodCatsList.push({ id: vCatId, title: groupTitle, censored: grpMeta.isAdult });
                    }
                    var vodYearMatch = info.title.match(reYearParen);
                    var newVodObj = {
                        id: 'm3u_vod_' + (vodItems.length + 1),
                        name: info.title,
                        cmd: streamUrl,
                        directUrl: true,
                        useTmpLink: 0,
                        genreId: vCatId,
                        poster: logo,
                        logo: logo,
                        desc: groupTitle,
                        year: String(infoAttrs['tvg-year'] || infoAttrs.year || (vodYearMatch ? vodYearMatch[1] : '')),
                        rating: String(infoAttrs['tvg-rating'] || infoAttrs.rating || ''),
                        censored: isCensored ? 1 : 0,
                        isVod: true,
                        isSeries: false
                    };
                    if (needsDrmAttach) {
                        attachM3uDrmAndHeaders(newVodObj, curDrmSnapshot, pipeParsed);
                    }
                    vodItems.push(newVodObj);
                    continue;
                }

                var lGenreId = grpMeta.lGenreId;
                if (!liveGenresSeen[lGenreId]) {
                    liveGenresSeen[lGenreId] = true;
                    liveGenresList.push({
                        id: lGenreId,
                        title: groupTitle,
                        censored: grpMeta.isAdult ? 1 : 0
                    });
                }
                var newM3uChannel = {
                    id: 'm3u_ch_' + (liveChannels.length + 1),
                    num: chnoAttr ? (parseInt(chnoAttr, 10) || (liveChannels.length + 1)) : (liveChannels.length + 1),
                    name: info.title,
                    tvgName: tvgName,
                    cmd: streamUrl,
                    directUrl: true,
                    useTmpLink: 0,
                    genreId: lGenreId,
                    logo: logo,
                    epgChannelId: tvgId,
                    archive: hasCatchup ? 1 : 0,
                    archiveDuration: catchupDays > 0 ? (catchupDays * 24) : (hasCatchup ? 72 : 0),
                    catchupSource: catchupSource,
                    censored: isCensored ? 1 : 0,
                    isVod: false,
                    isSeries: false
                };
                if (needsDrmAttach) {
                    attachM3uDrmAndHeaders(newM3uChannel, curDrmSnapshot, pipeParsed);
                }
                // Preserve EVERY channel entry in combined/merged playlists while also linking same-name alternates for failover
                var m3uChKey = lGenreId + '__' + info.title.toLowerCase();
                var existingM3uCh = m3uChannelsByKey[m3uChKey];
                if (existingM3uCh && existingM3uCh.cmd !== streamUrl) {
                    if (!existingM3uCh.cmds) {
                        var primaryCmdEntry = { cmd: existingM3uCh.cmd, useTmp: 0 };
                        if (existingM3uCh.drmType || existingM3uCh.drmLicenseUrl || existingM3uCh.drmServerCert || existingM3uCh.clearKeys || existingM3uCh.streamHeaders || existingM3uCh.drmHeaders || existingM3uCh.manifestType || existingM3uCh.mimeType) {
                            primaryCmdEntry.drmMeta = {
                                drmType: existingM3uCh.drmType || '',
                                drmLicenseUrl: existingM3uCh.drmLicenseUrl || '',
                                drmCustomData: existingM3uCh.drmCustomData || '',
                                drmServerCert: existingM3uCh.drmServerCert || '',
                                clearKeyPair: existingM3uCh.clearKeyPair || '',
                                clearKeyJwk: existingM3uCh.clearKeyJwk || '',
                                clearKeys: existingM3uCh.clearKeys ? extendObj(existingM3uCh.clearKeys, null) : null,
                                streamHeaders: existingM3uCh.streamHeaders ? extendObj(existingM3uCh.streamHeaders, null) : null,
                                drmHeaders: existingM3uCh.drmHeaders ? extendObj(existingM3uCh.drmHeaders, null) : null,
                                userAgent: existingM3uCh.userAgent || '',
                                authQuery: existingM3uCh.authQuery || '',
                                manifestType: existingM3uCh.manifestType || '',
                                mimeType: existingM3uCh.mimeType || ''
                            };
                        }
                        existingM3uCh.cmds = [primaryCmdEntry];
                    }
                    if (existingM3uCh.cmds.length < 4) {
                        var altCmdEntry = { cmd: streamUrl, useTmp: 0 };
                        if (needsDrmAttach) {
                            var altTemp = {};
                            attachM3uDrmAndHeaders(altTemp, curDrmSnapshot, pipeParsed);
                            if (altTemp.drmType || altTemp.drmLicenseUrl || altTemp.clearKeys || altTemp.streamHeaders || altTemp.drmHeaders || altTemp.manifestType || altTemp.mimeType) {
                                altCmdEntry.drmMeta = altTemp;
                            }
                        }
                        existingM3uCh.cmds.push(altCmdEntry);
                    }
                } else if (!existingM3uCh) {
                    m3uChannelsByKey[m3uChKey] = newM3uChannel;
                }
                liveChannels.push(newM3uChannel);
            }
        }

        function compareSeasonsById(a, b) {
            return Number(a.id) - Number(b.id);
        }
        function compareEpisodesByNum(a, b) {
            return (a.seriesNum || 0) - (b.seriesNum || 0);
        }

        function finalize(skipDedup) {
            var seriesItems = [];
            for (var sk = 0; sk < seriesGroupsKeys.length; sk++) {
                var gEntry = seriesGroupsMap[seriesGroupsKeys[sk]];
                gEntry.seriesItem.seasons.sort(compareSeasonsById);
                for (var sn = 0; sn < gEntry.seriesItem.seasons.length; sn++) {
                    gEntry.seriesItem.seasons[sn].episodes.sort(compareEpisodesByNum);
                }
                seriesItems.push(gEntry.seriesItem);
            }
            var finalLiveChannels = (!skipDedup && typeof isChannelDedupEnabled === 'function' && isChannelDedupEnabled() && typeof mergeDuplicateQualityChannels === 'function')
                ? mergeDuplicateQualityChannels(liveChannels)
                : liveChannels;
            return {
                liveGenres: liveGenresList,
                liveChannels: finalLiveChannels,
                vodCategories: [
                    { id: '*', title: 'All Movies', censored: false },
                    { id: 'new', title: '🆕 Recently Added', censored: false },
                    { id: 'cont', title: '▶ Continue Watching', censored: false },
                    { id: 'fav', title: '★ Favorites', censored: false },
                    { id: 'rec', title: '⏱ History', censored: false }
                ].concat(vodCatsList),
                vodItems: vodItems,
                seriesCategories: [
                    { id: '*', title: 'All Series', censored: false },
                    { id: 'new', title: '🆕 Recently Added', censored: false },
                    { id: 'cont', title: '▶ Continue Watching', censored: false },
                    { id: 'fav', title: '★ Favorites', censored: false },
                    { id: 'rec', title: '⏱ History', censored: false }
                ].concat(seriesCatsList),
                seriesItems: seriesItems,
                epgUrl: headerEpgUrl,
                epgUrls: headerEpgUrls
            };
        }

        return {
            totalLines: lines.length,
            processRange: processRange,
            finalize: finalize
        };
    }

    function parseM3uPlaylistCatalog(rawText, sourceUrl) {
        var state = createM3uParserState(rawText, sourceUrl);
        state.processRange(0, state.totalLines);
        return state.finalize(false);
    }

    function parseM3uPlaylistCatalogAsync(rawText, sourceUrl) {
        var chunkSize = 350;
        if (String(rawText || '').length <= 60000) {
            return Promise.resolve(parseM3uPlaylistCatalog(rawText, sourceUrl));
        }
        var state = createM3uParserState(rawText, sourceUrl);
        return new Promise(function(resolve) {
            var cursor = 0;
            function finishM3u() {
                var shouldDedup = (typeof isChannelDedupEnabled === 'function' && isChannelDedupEnabled());
                if (shouldDedup && typeof mergeDuplicateQualityChannelsAsync === 'function') {
                    var rawCat = state.finalize(true);
                    mergeDuplicateQualityChannelsAsync(rawCat.liveChannels, 6).then(function(mergedLive) {
                        rawCat.liveChannels = mergedLive;
                        resolve(rawCat);
                    });
                } else {
                    resolve(state.finalize(false));
                }
            }
            function nextChunk() {
                var tStart = Date.now();
                while (cursor < state.totalLines) {
                    var end = Math.min(cursor + chunkSize, state.totalLines);
                    state.processRange(cursor, end);
                    cursor = end;
                    if ((Date.now() - tStart) >= 6) {
                        break;
                    }
                }
                if (cursor < state.totalLines) {
                    setTimeout(nextChunk, 4);
                } else {
                    setTimeout(finishM3u, 4);
                }
            }
            setTimeout(nextChunk, 0);
        });
    }

    function decodeXmlTextEntities(str) {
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

    function extractXmlElementText(rawInner) {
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
        return decodeXmlTextEntities(s).trim();
    }

    function normalizeXmltvLookupKey(val) {
        var re = normalizeXmltvLookupKey._re || (normalizeXmltvLookupKey._re = /[\s\u00A0\-_.:\/\\|()[\]{}'",+!?@#%^&*=~\x60<>]+/g);
        return String(val || '').toLowerCase().replace(re, '');
    }

    function buildXmltvLookupTokens(rawStr, isChannelId) {
        var s = String(rawStr || '').trim();
        if (!s) {
            return [];
        }
        var noTldRe = buildXmltvLookupTokens._noTldRe || (buildXmltvLookupTokens._noTldRe = /\.[a-z0-9]{2,12}$/i);
        var prefixNumRe = buildXmltvLookupTokens._prefixNumRe || (buildXmltvLookupTokens._prefixNumRe = /^(?:ts|ch|jio|tp|sl|tv|id|epg)[_-]?(\d{1,6})(?:\.[a-z0-9_-]+)?$/i);
        var out = [];
        var seen = {};
        function add(val) {
            var norm = normalizeXmltvLookupKey(val);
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
                var noTld = s.replace(noTldRe, '').trim();
                if (noTld && noTld !== s) {
                    add(noTld);
                }
            }
            var atIdx = s.indexOf('@');
            if (atIdx > 0) {
                add(s.slice(0, atIdx));
            }
            var prefixNum = s.match(prefixNumRe);
            if (prefixNum && prefixNum[1]) {
                add(prefixNum[1]);
            }
        }
        var stripped = stripChannelNameForEpgLookup(s);
        if (stripped && stripped !== s) {
            add(stripped);
        }
        return out;
    }

    function parseXmltvDateSec(raw) {
        var s = String(raw || '').trim();
        if (!s) {
            return 0;
        }
        var len = s.length;
        if (len === 14 || (len === 20 && s.charCodeAt(14) === 32 && (s.charCodeAt(15) === 43 || s.charCodeAt(15) === 45))) {
            var allDigits = true;
            for (var dIdx = 0; dIdx < 14; dIdx++) {
                var cCode = s.charCodeAt(dIdx);
                if (cCode < 48 || cCode > 57) {
                    allDigits = false;
                    break;
                }
            }
            if (allDigits && len === 20) {
                for (var tIdx = 16; tIdx < 20; tIdx++) {
                    var tCode = s.charCodeAt(tIdx);
                    if (tCode < 48 || tCode > 57) {
                        allDigits = false;
                        break;
                    }
                }
            }
            if (allDigits) {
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
        var compactRe = parseXmltvDateSec._compactRe || (parseXmltvDateSec._compactRe = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s*(?:(?:UTC|GMT)\s*([+-]\d{2}:?\d{2}|[+-]\d{2})|(Z|UTC|GMT|[+-]\d{2}:?\d{2}|[+-]\d{2})))?/i);
        var m = s.match(compactRe);
        if (!m) {
            var isoRe = parseXmltvDateSec._isoRe || (parseXmltvDateSec._isoRe = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:\s*(?:(?:UTC|GMT)\s*([+-]\d{2}:?\d{2}|[+-]\d{2})|(Z|UTC|GMT|[+-]\d{2}:?\d{2}|[+-]\d{2})))?/i);
            var iso = s.match(isoRe);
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
            var offsetMs = sign * ((tzH * 60) + tzM) * 60000;
            utcMs -= offsetMs;
        }
        return Math.floor(utcMs / 1000);
    }

    function finalizeXmltvCatalog(channelsById, programsByChannel, fallbackByChannel) {
        var aliasToChannelId = {};
        if (fallbackByChannel) {
            var fbKeys = Object.keys(fallbackByChannel);
            for (var fi = 0; fi < fbKeys.length; fi++) {
                var fk = fbKeys[fi];
                if (!programsByChannel[fk] || programsByChannel[fk].length === 0) {
                    programsByChannel[fk] = fallbackByChannel[fk];
                }
            }
        }
        var progKeyByNorm = {};
        var chKeys = Object.keys(programsByChannel);
        for (var k = 0; k < chKeys.length; k++) {
            var pKey = chKeys[k];
            var list = programsByChannel[pKey];
            if (!Array.isArray(list) || list.length === 0) {
                delete programsByChannel[pKey];
                continue;
            }
            list.sort(compareXmltvProgByStart);
            var normPk = normalizeXmltvLookupKey(pKey);
            if (normPk && !progKeyByNorm[normPk]) {
                progKeyByNorm[normPk] = pKey;
            }
            var pkTokens = buildXmltvLookupTokens(pKey, true);
            for (var pt = 0; pt < pkTokens.length; pt++) {
                if (!aliasToChannelId[pkTokens[pt]]) {
                    aliasToChannelId[pkTokens[pt]] = pKey;
                }
            }
        }
        var cIds = Object.keys(channelsById);
        for (var ci = 0; ci < cIds.length; ci++) {
            var cid = cIds[ci];
            var resolvedProgKey = programsByChannel[cid] ? cid : '';
            if (!resolvedProgKey) {
                var normCid = normalizeXmltvLookupKey(cid);
                resolvedProgKey = normCid ? progKeyByNorm[normCid] : '';
            }
            if (!resolvedProgKey || !programsByChannel[resolvedProgKey]) {
                continue;
            }
            // Skip re-tokenizing cid when it was already indexed directly as pKey in the first pass
            if (cid !== resolvedProgKey) {
                var cidTokens = buildXmltvLookupTokens(cid, true);
                for (var ct = 0; ct < cidTokens.length; ct++) {
                    if (ct === 0 || !aliasToChannelId[cidTokens[ct]]) {
                        aliasToChannelId[cidTokens[ct]] = resolvedProgKey;
                    }
                }
            }
            var dNames = (channelsById[cid] && channelsById[cid].displayNames) || [];
            for (var n = 0; n < dNames.length; n++) {
                var dnTokens = buildXmltvLookupTokens(dNames[n], false);
                for (var dt = 0; dt < dnTokens.length; dt++) {
                    if (!aliasToChannelId[dnTokens[dt]]) {
                        aliasToChannelId[dnTokens[dt]] = resolvedProgKey;
                    }
                }
            }
        }
        return {
            channelsById: channelsById,
            aliasToChannelId: aliasToChannelId,
            programsByChannel: programsByChannel
        };
    }

    function parseXmltvDocument(xmlText, nowSecOverride) {
        var text = String(xmlText || '');
        if (text.charCodeAt(0) === 0xFEFF) {
            text = text.slice(1);
        }
        var channelsById = {};
        var programsByChannel = {};
        var fallbackByChannel = {};
        if (!text || (text.indexOf('<programme') === -1 && !/<programme\b/i.test(text))) {
            return {
                channelsById: channelsById,
                aliasToChannelId: {},
                programsByChannel: programsByChannel
            };
        }
        var nowSec = typeof nowSecOverride === 'number' && nowSecOverride > 0 ? nowSecOverride : Math.floor(Date.now() / 1000);
        var minStopSec = nowSec - 86400;
        var maxStartSec = nowSec + 259200;

        // Zero-regex fast attribute extractor for lowercase XMLTV attributes (falls back to regex only on unusual spacing/casing)
        function extractAttrFast(attrsStr, attrName, fallbackRe) {
            var needle = attrName + '="';
            var pos = attrsStr.indexOf(needle);
            while (pos !== -1) {
                if (pos === 0 || attrsStr.charCodeAt(pos - 1) <= 32) {
                    var vStart = pos + needle.length;
                    var vEnd = attrsStr.indexOf('"', vStart);
                    if (vEnd !== -1) {
                        return attrsStr.slice(vStart, vEnd);
                    }
                }
                pos = attrsStr.indexOf(needle, pos + 1);
            }
            var m = fallbackRe.exec(attrsStr);
            return m ? (m[1] || m[2] || '') : '';
        }

        function extractTagFast(bodyStr, openTag, closeTag, fallbackRe) {
            var oPos = bodyStr.indexOf(openTag);
            if (oPos !== -1) {
                var afterOpen = bodyStr.charCodeAt(oPos + openTag.length);
                if (afterOpen === 62 || afterOpen <= 32) {
                    var gtPos = afterOpen === 62 ? (oPos + openTag.length) : bodyStr.indexOf('>', oPos + openTag.length);
                    if (gtPos !== -1) {
                        var cPos = bodyStr.indexOf(closeTag, gtPos + 1);
                        if (cPos !== -1) {
                            return bodyStr.slice(gtPos + 1, cPos);
                        }
                    }
                }
            }
            var m = fallbackRe.exec(bodyStr);
            return m ? m[1] : null;
        }

        var useFastLowerCh = (text.indexOf('<channel') !== -1 && text.indexOf('<CHANNEL') === -1);
        var useFastLowerProg = (text.indexOf('<programme') !== -1 && text.indexOf('<PROGRAMME') === -1);
        var chIdAttrRe = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/i;
        var dnRe = /<display-name\b[^>]*>([\s\S]*?)<\/display-name>/gi;
        var iconRe = /<icon\b[^>]*\bsrc\s*=\s*(?:"(https?:\/\/[^"]+)"|'(https?:\/\/[^']+)')/i;

        function ingestChannel(rawIdStr, body) {
            var rawId = decodeXmlTextEntities(rawIdStr).trim();
            if (!rawId) return;
            var names = [];
            if (body) {
                var dnPos = body.indexOf('<display-name');
                if (dnPos !== -1) {
                    var dnCursor = dnPos;
                    while (dnCursor !== -1) {
                        var dnGt = body.indexOf('>', dnCursor + 13);
                        if (dnGt === -1) break;
                        var dnClose = body.indexOf('</display-name>', dnGt + 1);
                        if (dnClose === -1) break;
                        var dn = extractXmlElementText(body.slice(dnGt + 1, dnClose));
                        if (dn) names.push(dn);
                        dnCursor = body.indexOf('<display-name', dnClose + 15);
                    }
                } else if (body.indexOf('DISPLAY-NAME') !== -1 || body.indexOf('Display-Name') !== -1) {
                    dnRe.lastIndex = 0;
                    var dnMatch;
                    while ((dnMatch = dnRe.exec(body)) !== null) {
                        var dn2 = extractXmlElementText(dnMatch[1]);
                        if (dn2) names.push(dn2);
                    }
                }
            }
            var chIcon1 = '';
            if (body && (body.indexOf('<icon') !== -1 || body.indexOf('<ICON') !== -1)) {
                var iconM1 = iconRe.exec(body);
                chIcon1 = iconM1 ? (iconM1[1] || iconM1[2] || '') : '';
            }
            channelsById[rawId] = { id: rawId, displayNames: names, icon: chIcon1 };
        }

        if (useFastLowerCh) {
            var chCursor = 0;
            while (true) {
                var openPos = text.indexOf('<channel', chCursor);
                if (openPos === -1) break;
                var nextCh = text.charCodeAt(openPos + 8);
                if (nextCh !== 32 && nextCh !== 9 && nextCh !== 10 && nextCh !== 13 && nextCh !== 62 && nextCh !== 47) {
                    chCursor = openPos + 8;
                    continue;
                }
                var tagEnd = text.indexOf('>', openPos + 8);
                if (tagEnd === -1) break;
                var chAttrs = text.slice(openPos + 8, tagEnd);
                var rawChId = extractAttrFast(chAttrs, 'id', chIdAttrRe);
                if (text.charCodeAt(tagEnd - 1) === 47) { // self-closing />
                    if (rawChId) ingestChannel(rawChId, '');
                    chCursor = tagEnd + 1;
                } else {
                    var closePos = text.indexOf('</channel>', tagEnd + 1);
                    if (closePos === -1) break;
                    if (rawChId) ingestChannel(rawChId, text.slice(tagEnd + 1, closePos));
                    chCursor = closePos + 10;
                }
            }
        } else {
            var chRe = /<channel\b[^>]*\bid\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*(?:\/>|>([\s\S]*?)<\/channel>)/gi;
            var chMatch;
            while ((chMatch = chRe.exec(text)) !== null) {
                ingestChannel(chMatch[1] || chMatch[2] || '', chMatch[3] || '');
            }
        }

        var chAttrRe = /\bchannel\s*=\s*(?:"([^"]+)"|'([^']+)')/i;
        var startAttrRe = /\bstart\s*=\s*(?:"([^"]+)"|'([^']+)')/i;
        var stopAttrRe = /\bstop\s*=\s*(?:"([^"]+)"|'([^']+)')/i;
        var titleTagRe = /<title\b[^>]*>([\s\S]*?)<\/title>/i;
        var descTagRe = /<desc\b[^>]*>([\s\S]*?)<\/desc>/i;
        var idx = 0;

        function ingestProgramme(attrsPart, pBody) {
            var chIdRaw = extractAttrFast(attrsPart, 'channel', chAttrRe);
            if (!chIdRaw) return;
            var chId = chIdRaw.indexOf('&') !== -1 ? decodeXmlTextEntities(chIdRaw).trim() : chIdRaw.trim();
            if (!chId) return;
            var startTs = parseXmltvDateSec(extractAttrFast(attrsPart, 'start', startAttrRe));
            if (!startTs) return;
            var stopTs = parseXmltvDateSec(extractAttrFast(attrsPart, 'stop', stopAttrRe));
            if (!stopTs || stopTs <= startTs) {
                stopTs = startTs + 1800;
            }
            var inWindow = (stopTs >= minStopSec && startTs <= maxStartSec);
            if (inWindow) {
                var winList = programsByChannel[chId];
                if (!winList) {
                    winList = [];
                    programsByChannel[chId] = winList;
                }
                if (winList.length >= 160) return;
            } else {
                if (programsByChannel[chId] && programsByChannel[chId].length > 0) return;
                var fbList = fallbackByChannel[chId];
                if (!fbList) {
                    fbList = [];
                    fallbackByChannel[chId] = fbList;
                }
                if (fbList.length >= 40) return;
            }
            var rawTitle = extractTagFast(pBody, '<title', '</title>', titleTagRe);
            var rawDesc = (pBody.indexOf('<desc') !== -1 || pBody.indexOf('<DESC') !== -1)
                ? extractTagFast(pBody, '<desc', '</desc>', descTagRe)
                : null;
            var title = rawTitle !== null ? extractXmlElementText(rawTitle) : 'Program';
            var descr = rawDesc !== null ? extractXmlElementText(rawDesc) : '';
            idx++;
            var pItem = {
                id: 'xmltv_' + idx,
                name: title || 'Program',
                descr: descr,
                start_timestamp: startTs,
                stop_timestamp: stopTs
            };
            if (inWindow) {
                programsByChannel[chId].push(pItem);
            } else {
                fallbackByChannel[chId].push(pItem);
            }
        }

        if (useFastLowerProg) {
            var progCursor = 0;
            while (true) {
                var pOpen = text.indexOf('<programme', progCursor);
                if (pOpen === -1) break;
                var pNext = text.charCodeAt(pOpen + 10);
                if (pNext !== 32 && pNext !== 9 && pNext !== 10 && pNext !== 13 && pNext !== 62) {
                    progCursor = pOpen + 10;
                    continue;
                }
                var pTagEnd = text.indexOf('>', pOpen + 10);
                if (pTagEnd === -1) break;
                var pClose = text.indexOf('</programme>', pTagEnd + 1);
                if (pClose === -1) break;
                ingestProgramme(text.slice(pOpen + 10, pTagEnd), text.slice(pTagEnd + 1, pClose));
                progCursor = pClose + 12;
            }
        } else {
            var progRe = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/gi;
            var progMatch;
            while ((progMatch = progRe.exec(text)) !== null) {
                ingestProgramme(progMatch[1] || '', progMatch[2] || '');
            }
        }
        return finalizeXmltvCatalog(channelsById, programsByChannel, fallbackByChannel);
    }

    function compareXmltvProgByStart(a, b) {
        return a.start_timestamp - b.start_timestamp;
    }

    function finalizeXmltvCatalogAsync(channelsById, programsByChannel, fallbackByChannel) {
        return new Promise(function(resolve) {
            var aliasToChannelId = {};
            if (fallbackByChannel) {
                var fbKeys = Object.keys(fallbackByChannel);
                for (var fi = 0; fi < fbKeys.length; fi++) {
                    var fk = fbKeys[fi];
                    if (!programsByChannel[fk] || programsByChannel[fk].length === 0) {
                        programsByChannel[fk] = fallbackByChannel[fk];
                    }
                }
            }
            var progKeyByNorm = {};
            var chKeys = Object.keys(programsByChannel);
            var cIds = Object.keys(channelsById);
            var kCursor = 0;
            var ciCursor = 0;

            function stepPrograms() {
                var t0 = Date.now();
                var n = 0;
                while (kCursor < chKeys.length) {
                    var pKey = chKeys[kCursor++];
                    var list = programsByChannel[pKey];
                    if (!Array.isArray(list) || list.length === 0) {
                        delete programsByChannel[pKey];
                    } else {
                        list.sort(compareXmltvProgByStart);
                        var normPk = normalizeXmltvLookupKey(pKey);
                        if (normPk && !progKeyByNorm[normPk]) {
                            progKeyByNorm[normPk] = pKey;
                        }
                        var pkTokens = buildXmltvLookupTokens(pKey, true);
                        for (var pt = 0; pt < pkTokens.length; pt++) {
                            if (!aliasToChannelId[pkTokens[pt]]) {
                                aliasToChannelId[pkTokens[pt]] = pKey;
                            }
                        }
                    }
                    n++;
                    if ((n & 15) === 0 && (Date.now() - t0) >= 6) {
                        setTimeout(stepPrograms, 4);
                        return;
                    }
                }
                setTimeout(stepChannels, 4);
            }

            function stepChannels() {
                var t0 = Date.now();
                var n = 0;
                while (ciCursor < cIds.length) {
                    var cid = cIds[ciCursor++];
                    var resolvedProgKey = programsByChannel[cid] ? cid : '';
                    if (!resolvedProgKey) {
                        var normCid = normalizeXmltvLookupKey(cid);
                        resolvedProgKey = normCid ? progKeyByNorm[normCid] : '';
                    }
                    if (resolvedProgKey && programsByChannel[resolvedProgKey]) {
                        if (cid !== resolvedProgKey) {
                            var cidTokens = buildXmltvLookupTokens(cid, true);
                            for (var ct = 0; ct < cidTokens.length; ct++) {
                                if (ct === 0 || !aliasToChannelId[cidTokens[ct]]) {
                                    aliasToChannelId[cidTokens[ct]] = resolvedProgKey;
                                }
                            }
                        }
                        var dNames = (channelsById[cid] && channelsById[cid].displayNames) || [];
                        for (var dIdx = 0; dIdx < dNames.length; dIdx++) {
                            var dnTokens = buildXmltvLookupTokens(dNames[dIdx], false);
                            for (var dt = 0; dt < dnTokens.length; dt++) {
                                if (!aliasToChannelId[dnTokens[dt]]) {
                                    aliasToChannelId[dnTokens[dt]] = resolvedProgKey;
                                }
                            }
                        }
                    }
                    n++;
                    if ((n & 15) === 0 && (Date.now() - t0) >= 6) {
                        setTimeout(stepChannels, 4);
                        return;
                    }
                }
                resolve({
                    channelsById: channelsById,
                    aliasToChannelId: aliasToChannelId,
                    programsByChannel: programsByChannel
                });
            }

            setTimeout(stepPrograms, 4);
        });
    }

    function parseXmltvDocumentAsync(xmlText) {
        var text = String(xmlText || '');
        if (text.charCodeAt(0) === 0xFEFF) {
            text = text.slice(1);
        }
        if (text.length <= 60000) {
            return Promise.resolve(parseXmltvDocument(text));
        }
        return new Promise(function(resolve) {
            var channelsById = {};
            var programsByChannel = {};
            var fallbackByChannel = {};
            if (!text || (text.indexOf('<programme') === -1 && !/<programme\b/i.test(text))) {
                resolve({
                    channelsById: channelsById,
                    aliasToChannelId: {},
                    programsByChannel: programsByChannel
                });
                return;
            }
            var nowSec = Math.floor(Date.now() / 1000);
            var minStopSec = nowSec - 86400;
            var maxStartSec = nowSec + 259200;
            var useFastLowerCh = (text.indexOf('<channel') !== -1 && text.indexOf('<CHANNEL') === -1);
            var useFastLowerProg = (text.indexOf('<programme') !== -1 && text.indexOf('<PROGRAMME') === -1);
            var chRe = /<channel\b[^>]*\bid\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*(?:\/>|>([\s\S]*?)<\/channel>)/gi;
            var chIdAttrRe = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/i;
            var dnRe = /<display-name\b[^>]*>([\s\S]*?)<\/display-name>/gi;
            var iconAttrRe = /<icon\b[^>]*\bsrc\s*=\s*(?:"(https?:\/\/[^"]+)"|'(https?:\/\/[^']+)')/i;
            var progRe = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/gi;
            var chAttrRe = /\bchannel\s*=\s*(?:"([^"]+)"|'([^']+)')/i;
            var startAttrRe = /\bstart\s*=\s*(?:"([^"]+)"|'([^']+)')/i;
            var stopAttrRe = /\bstop\s*=\s*(?:"([^"]+)"|'([^']+)')/i;
            var titleTagRe = /<title\b[^>]*>([\s\S]*?)<\/title>/i;
            var descTagRe = /<desc\b[^>]*>([\s\S]*?)<\/desc>/i;
            var chCursor = 0;
            var progCursor = 0;
            var idx = 0;

            function storeParsedChannel(rawId, body) {
                var cleanId = decodeXmlTextEntities(rawId).trim();
                if (!cleanId) return;
                var names = [];
                if (body && body.indexOf('display-name') !== -1) {
                    dnRe.lastIndex = 0;
                    var dnMatch;
                    while ((dnMatch = dnRe.exec(body)) !== null) {
                        var dn = extractXmlElementText(dnMatch[1]);
                        if (dn) names.push(dn);
                    }
                }
                var chIcon2 = '';
                if (body && body.indexOf('<icon') !== -1) {
                    var iconM2 = iconAttrRe.exec(body);
                    chIcon2 = iconM2 ? (iconM2[1] || iconM2[2] || '') : '';
                }
                channelsById[cleanId] = { id: cleanId, displayNames: names, icon: chIcon2 };
            }

            function processChannelSlice() {
                var tStart = Date.now();
                var count = 0;
                if (useFastLowerCh) {
                    while (true) {
                        var openPos = text.indexOf('<channel', chCursor);
                        if (openPos === -1) break;
                        var nextCh = text.charCodeAt(openPos + 8);
                        if (nextCh !== 32 && nextCh !== 9 && nextCh !== 10 && nextCh !== 13 && nextCh !== 62 && nextCh !== 47) {
                            chCursor = openPos + 8;
                            continue;
                        }
                        var tagEnd = text.indexOf('>', openPos + 8);
                        if (tagEnd === -1) break;
                        var openTag = text.slice(openPos + 8, tagEnd);
                        var isSelfClose = tagEnd > 0 && text.charCodeAt(tagEnd - 1) === 47;
                        var body = '';
                        if (isSelfClose) {
                            chCursor = tagEnd + 1;
                        } else {
                            var closePos = text.indexOf('</channel>', tagEnd + 1);
                            if (closePos === -1) {
                                chCursor = tagEnd + 1;
                                break;
                            }
                            body = text.slice(tagEnd + 1, closePos);
                            chCursor = closePos + 10;
                        }
                        var idM = chIdAttrRe.exec(openTag);
                        if (idM) {
                            storeParsedChannel(idM[1] || idM[2] || '', body);
                        }
                        count++;
                        if ((count & 15) === 0 && (Date.now() - tStart) >= 6) {
                            setTimeout(processChannelSlice, 4);
                            return;
                        }
                    }
                } else {
                    var chMatch;
                    while ((chMatch = chRe.exec(text)) !== null) {
                        storeParsedChannel(chMatch[1] || chMatch[2] || '', chMatch[3] || '');
                        count++;
                        if ((count & 15) === 0 && (Date.now() - tStart) >= 6) {
                            setTimeout(processChannelSlice, 4);
                            return;
                        }
                    }
                }
                setTimeout(processProgrammeSlice, 4);
            }

            function ingestProgrammeBlock(attrsPart, pBody) {
                var chAttr = chAttrRe.exec(attrsPart);
                if (!chAttr) return;
                var startAttr = startAttrRe.exec(attrsPart);
                if (!startAttr) return;
                var stopAttr = stopAttrRe.exec(attrsPart);
                var chId = decodeXmlTextEntities(chAttr[1] || chAttr[2] || '').trim();
                var startTs = parseXmltvDateSec(startAttr[1] || startAttr[2] || '');
                var stopTs = parseXmltvDateSec((stopAttr && (stopAttr[1] || stopAttr[2])) || '');
                if (!chId || !startTs) return;
                if (!stopTs || stopTs <= startTs) {
                    stopTs = startTs + 1800;
                }
                var inWindow = (stopTs >= minStopSec && startTs <= maxStartSec);
                if (inWindow) {
                    if (!programsByChannel[chId]) {
                        programsByChannel[chId] = [];
                    }
                    if (programsByChannel[chId].length >= 160) return;
                } else {
                    if (programsByChannel[chId] && programsByChannel[chId].length > 0) return;
                    if (!fallbackByChannel[chId]) {
                        fallbackByChannel[chId] = [];
                    }
                    if (fallbackByChannel[chId].length >= 40) return;
                }
                var titleMatch = pBody.indexOf('<title') !== -1 ? titleTagRe.exec(pBody) : null;
                var descMatch = pBody.indexOf('<desc') !== -1 ? descTagRe.exec(pBody) : null;
                var title = titleMatch ? extractXmlElementText(titleMatch[1]) : 'Program';
                var descr = descMatch ? extractXmlElementText(descMatch[1]) : '';
                idx++;
                var pItem = {
                    id: 'xmltv_' + idx,
                    name: title || 'Program',
                    descr: descr,
                    start_timestamp: startTs,
                    stop_timestamp: stopTs
                };
                if (inWindow) {
                    programsByChannel[chId].push(pItem);
                } else {
                    fallbackByChannel[chId].push(pItem);
                }
            }

            function processProgrammeSlice() {
                var tStart = Date.now();
                var count = 0;
                if (useFastLowerProg) {
                    while (true) {
                        var pOpen = text.indexOf('<programme', progCursor);
                        if (pOpen === -1) break;
                        var pNext = text.charCodeAt(pOpen + 10);
                        if (pNext !== 32 && pNext !== 9 && pNext !== 10 && pNext !== 13 && pNext !== 62) {
                            progCursor = pOpen + 10;
                            continue;
                        }
                        var pTagEnd = text.indexOf('>', pOpen + 10);
                        if (pTagEnd === -1) break;
                        var pClose = text.indexOf('</programme>', pTagEnd + 1);
                        if (pClose === -1) break;
                        ingestProgrammeBlock(text.slice(pOpen + 10, pTagEnd), text.slice(pTagEnd + 1, pClose));
                        progCursor = pClose + 12;
                        count++;
                        if ((count & 15) === 0 && (Date.now() - tStart) >= 6) {
                            setTimeout(processProgrammeSlice, 4);
                            return;
                        }
                    }
                } else {
                    var progMatch;
                    while ((progMatch = progRe.exec(text)) !== null) {
                        ingestProgrammeBlock(progMatch[1] || '', progMatch[2] || '');
                        count++;
                        if ((count & 15) === 0 && (Date.now() - tStart) >= 6) {
                            setTimeout(processProgrammeSlice, 4);
                            return;
                        }
                    }
                }
                finalizeXmltvCatalogAsync(channelsById, programsByChannel, fallbackByChannel).then(resolve);
            }

            setTimeout(processChannelSlice, 4);
        });
    }

    function stripChannelNameForEpgLookup(rawName) {
        var s = String(rawName || '');
        if (!s) return '';
        var pfxRe = stripChannelNameForEpgLookup._pfxRe || (stripChannelNameForEpgLookup._pfxRe = /^\s*(?:\[[A-Z0-9]{2,6}\]|\([A-Z0-9]{2,6}\)|\|[A-Z0-9]{2,6}\||[A-Z]{2,3}\s*[:|\-])\s*/i);
        var brkRe = stripChannelNameForEpgLookup._brkRe || (stripChannelNameForEpgLookup._brkRe = /[\[\(]\s*(?:FHD|UHD|4K|HD|SD|1080p|720p|480p|HEVC|H\.?265|H\.?264|RAW|VIP|DRM|BACKUP|MULTI|AUTO|LQ|HQ|50FPS|60FPS|LIVE)\s*[\]\)]/gi);
        var wrdRe = stripChannelNameForEpgLookup._wrdRe || (stripChannelNameForEpgLookup._wrdRe = /\b(?:FHD|UHD|4K|HD|SD|1080p|720p|480p|HEVC|H265|H264|RAW|VIP|DRM|BACKUP|MULTI|AUTO|LQ|HQ|50FPS|60FPS)\b/gi);
        var wsRe = stripChannelNameForEpgLookup._wsRe || (stripChannelNameForEpgLookup._wsRe = /\s+/g);
        if (s.indexOf(':') !== -1 || s.indexOf('|') !== -1 || s.indexOf('-') !== -1 || s.indexOf('[') !== -1 || s.indexOf('(') !== -1) {
            s = s.replace(pfxRe, '');
            if (s.indexOf('[') !== -1 || s.indexOf('(') !== -1) {
                s = s.replace(brkRe, ' ');
            }
        }
        s = s.replace(wrdRe, ' ');
        if (s.indexOf('  ') !== -1) {
            s = s.replace(wsRe, ' ');
        }
        return s.trim();
    }

    function resolveXmltvKeyCandidate(catalog, candidate) {
        var raw = String(candidate || '').trim();
        if (!raw) {
            return '';
        }
        if (catalog.programsByChannel[raw] && catalog.programsByChannel[raw].length > 0) {
            return raw;
        }
        var norm = normalizeXmltvLookupKey(raw);
        if (norm && catalog.aliasToChannelId) {
            var mapped = catalog.aliasToChannelId[norm];
            if (mapped && catalog.programsByChannel[mapped] && catalog.programsByChannel[mapped].length > 0) {
                return mapped;
            }
        }
        return '';
    }

    function lookupXmltvChannelPrograms(catalog, channelObj, skipFuzzy) {
        if (!catalog || !channelObj || !catalog.programsByChannel) {
            return [];
        }
        var chOvr = (typeof getChannelOverride === 'function') ? getChannelOverride(channelObj) : null;
        var manualEpgId = chOvr && chOvr.epgIdOverride ? String(chOvr.epgIdOverride).trim() : '';
        if (channelObj._xmltvCatalogRef === catalog &&
            channelObj._xmltvManualOvr === manualEpgId &&
            typeof channelObj._xmltvResolvedKey === 'string') {
            return channelObj._xmltvResolvedKey ? (catalog.programsByChannel[channelObj._xmltvResolvedKey] || []) : [];
        }
        var resolvedKey = '';
        function tryCandidateWithTokens(rawCandidate, isChannelId) {
            if (resolvedKey || !rawCandidate) {
                return;
            }
            var direct = resolveXmltvKeyCandidate(catalog, rawCandidate);
            if (direct) {
                resolvedKey = direct;
                return;
            }
            var toks = buildXmltvLookupTokens(rawCandidate, isChannelId);
            for (var ti = 0; ti < toks.length; ti++) {
                var mapped = catalog.aliasToChannelId ? catalog.aliasToChannelId[toks[ti]] : '';
                if (mapped && catalog.programsByChannel[mapped] && catalog.programsByChannel[mapped].length > 0) {
                    resolvedKey = mapped;
                    return;
                }
            }
        }
        if (manualEpgId) {
            tryCandidateWithTokens(manualEpgId, true);
        }
        tryCandidateWithTokens(String(channelObj.epgChannelId || '').trim(), true);
        tryCandidateWithTokens(String(channelObj.tvgName || '').trim(), false);
        tryCandidateWithTokens(String(channelObj.origName || channelObj.name || '').trim(), false);
        if (!resolvedKey && !skipFuzzy && typeof isEpgFuzzyMatchEnabled === 'function' && isEpgFuzzyMatchEnabled() && typeof findFuzzyXmltvChannelMatch === 'function') {
            resolvedKey = findFuzzyXmltvChannelMatch(catalog, String(channelObj.origName || channelObj.name || channelObj.tvgName || ''));
        }
        if (resolvedKey && catalog.channelsById && catalog.channelsById[resolvedKey] && catalog.channelsById[resolvedKey].icon) {
            var matchedEpgIcon = String(catalog.channelsById[resolvedKey].icon || '').trim();
            if (matchedEpgIcon) {
                channelObj._epgFallbackLogo = matchedEpgIcon;
                if (typeof cachedLogoPriorityPref !== 'string' || !cachedLogoPriorityPref) {
                    try { cachedLogoPriorityPref = localStorage.getItem('cfg_logo_priority') || 'playlist'; } catch (eLp) { cachedLogoPriorityPref = 'playlist'; }
                }
                if (!channelObj.logo || cachedLogoPriorityPref === 'epg') {
                    channelObj.logo = matchedEpgIcon;
                }
            }
        }
        if (!skipFuzzy || resolvedKey) {
            channelObj._xmltvCatalogRef = catalog;
            channelObj._xmltvManualOvr = manualEpgId;
            channelObj._xmltvResolvedKey = resolvedKey;
        }
        return resolvedKey ? (catalog.programsByChannel[resolvedKey] || []) : [];
    }

    function getItemLowerName(it) {
        if (!it) {
            return '';
        }
        if (typeof it._nameLower === 'string') {
            return it._nameLower;
        }
        var low = String(it.name || '').toLowerCase();
        it._nameLower = low;
        return low;
    }
    function compareItemsByNameAsc(a, b) {
        var na = getItemLowerName(a);
        var nb = getItemLowerName(b);
        if (na < nb) {
            return -1;
        }
        if (na > nb) {
            return 1;
        }
        return 0;
    }
    function compareItemsByNameDesc(a, b) {
        var na = getItemLowerName(a);
        var nb = getItemLowerName(b);
        if (na > nb) {
            return -1;
        }
        if (na < nb) {
            return 1;
        }
        return 0;
    }
    function extractNumericIdForSort(it) {
        if (!it) {
            return 0;
        }
        if (typeof it._sortNumId === 'number') {
            return it._sortNumId;
        }
        var raw = String(it.xtreamStreamId || it.xtreamSeriesId || it.id || '');
        var m = raw.match(/(\d+)$/);
        var parsed = m ? parseInt(m[1], 10) : 0;
        it._sortNumId = parsed;
        return parsed;
    }
    function compareItemsByNewestAdded(a, b) {
        var aa = Number((a && a._sortAdded) || 0);
        var ab = Number((b && b._sortAdded) || 0);
        if (aa !== ab) {
            return ab - aa;
        }
        var ya = (a && typeof a._sortYear === 'number') ? a._sortYear : (parseInt(String((a && a.year) || '0'), 10) || 0);
        var yb = (b && typeof b._sortYear === 'number') ? b._sortYear : (parseInt(String((b && b.year) || '0'), 10) || 0);
        if (a && typeof a._sortYear !== 'number') {
            a._sortYear = ya;
        }
        if (b && typeof b._sortYear !== 'number') {
            b._sortYear = yb;
        }
        if (ya !== yb) {
            return yb - ya;
        }
        return extractNumericIdForSort(b) - extractNumericIdForSort(a);
    }
    function parseNumericRatingForSort(it) {
        if (!it) {
            return -1;
        }
        if (typeof it._sortRating === 'number') {
            return it._sortRating;
        }
        var raw = String(it.rating || '').replace(',', '.').match(/(\d+(?:\.\d+)?)/);
        var val = raw ? parseFloat(raw[1]) : -1;
        if (!isFinite(val)) {
            val = -1;
        }
        it._sortRating = val;
        return val;
    }
    function parseReleaseYearForSort(it) {
        if (!it) {
            return 0;
        }
        if (typeof it._sortYear === 'number' && it._sortYear > 0) {
            return it._sortYear;
        }
        if (it._sortYearChecked) {
            return 0;
        }
        var y = 0;
        var yField = it.year;
        if (yField) {
            var yNum = parseInt(String(yField), 10);
            if (yNum >= 1900 && yNum <= 2099) {
                y = yNum;
            }
        }
        if (!y) {
            var rawStr = (yField ? (String(yField) + ' ') : '') + String(it.name || '');
            var ym = rawStr.match(/\b((?:19|20)\d{2})\b/);
            y = ym ? parseInt(ym[1], 10) : 0;
        }
        it._sortYear = y;
        it._sortYearChecked = true;
        return y;
    }
    function compareItemsByRating(a, b) {
        var ra = parseNumericRatingForSort(a);
        var rb = parseNumericRatingForSort(b);
        if (rb !== ra) {
            return rb - ra;
        }
        var ya = parseReleaseYearForSort(a);
        var yb = parseReleaseYearForSort(b);
        if (yb !== ya) {
            return yb - ya;
        }
        return compareItemsByNameAsc(a, b);
    }
    function compareItemsByYear(a, b) {
        var ya = parseReleaseYearForSort(a);
        var yb = parseReleaseYearForSort(b);
        if (yb !== ya) {
            return yb - ya;
        }
        var ra = parseNumericRatingForSort(a);
        var rb = parseNumericRatingForSort(b);
        if (rb !== ra) {
            return rb - ra;
        }
        return compareItemsByNameAsc(a, b);
    }
    function getAvailableSortModesForMode(modeId) {
        if (modeId === 'vod' || modeId === 'series') {
            return ['added', 'title_asc', 'title_desc', 'rating', 'year'];
        }
        return ['added', 'title_asc', 'title_desc'];
    }
    function formatSortModeLabel(sortKey) {
        if (sortKey === 'title_asc') {
            return 'A-Z';
        }
        if (sortKey === 'title_desc') {
            return 'Z-A';
        }
        if (sortKey === 'rating') {
            return 'RATING';
        }
        if (sortKey === 'year') {
            return 'YEAR';
        }
        return 'ADDED';
    }
    function filterColumnEntries(list, filterQuery, sortKey, isCategory, lookupEpgFn) {
        var arr = Array.isArray(list) ? list : [];
        var q = String(filterQuery || '').trim().toLowerCase();
        var sKey = String(sortKey || 'added');
        var out;
        if (q) {
            var scored = [];
            for (var i = 0; i < arr.length; i++) {
                var entry = arr[i];
                if (!entry) {
                    continue;
                }
                var primaryText = isCategory ? (entry.title || '') : ((typeof getItemLowerName === 'function') ? getItemLowerName(entry) : (entry.name || ''));
                // Fast path: any primary name match returns score >= 350 and ignores secondary metadata/EPG
                var sc = scoreSearchTextMatch(q, primaryText, '');
                if (sc === 0 && !isCategory) {
                    var metaText = '';
                    if (entry.year || entry.genre || entry.cast || entry.director || entry.desc) {
                        metaText = (entry.year || '') + ' ' + (entry.genre || '') + ' ' + (entry.cast || '') + ' ' + (entry.director || '') + ' ' + (entry.desc || '');
                    }
                    if (!entry.isVod && !entry.isSeries && typeof lookupEpgFn === 'function') {
                        var epgTxt = lookupEpgFn(entry);
                        if (epgTxt) {
                            metaText = metaText ? (metaText + ' ' + epgTxt) : epgTxt;
                        }
                    }
                    if (metaText) {
                        sc = scoreSearchTextMatch(q, primaryText, metaText);
                    }
                }
                if (sc > 0) {
                    scored.push({ item: entry, score: sc, idx: i });
                }
            }
            scored.sort(function(a, b) {
                if (!isCategory && sKey === 'title_asc') {
                    var ca = compareItemsByNameAsc(a.item, b.item);
                    if (ca !== 0) { return ca; }
                } else if (!isCategory && sKey === 'title_desc') {
                    var cd = compareItemsByNameDesc(a.item, b.item);
                    if (cd !== 0) { return cd; }
                } else if (!isCategory && sKey === 'rating') {
                    var cr = compareItemsByRating(a.item, b.item);
                    if (cr !== 0) { return cr; }
                } else if (!isCategory && sKey === 'year') {
                    var cy = compareItemsByYear(a.item, b.item);
                    if (cy !== 0) { return cy; }
                }
                if (b.score !== a.score) {
                    return b.score - a.score;
                }
                return a.idx - b.idx;
            });
            out = [];
            for (var j = 0; j < scored.length; j++) {
                out.push(scored[j].item);
            }
            return out;
        }
        if (!isCategory && (sKey === 'title_asc' || sKey === 'title_desc' || sKey === 'rating' || sKey === 'year')) {
            out = arr.slice();
            var sLen = out.length;
            if (sKey === 'title_asc' || sKey === 'title_desc') {
                for (var si = 0; si < sLen; si++) {
                    getItemLowerName(out[si]);
                }
                if (sKey === 'title_asc') {
                    out.sort(function(a, b) {
                        var na = a ? a._nameLower : '';
                        var nb = b ? b._nameLower : '';
                        return na < nb ? -1 : (na > nb ? 1 : 0);
                    });
                } else {
                    out.sort(function(a, b) {
                        var na = a ? a._nameLower : '';
                        var nb = b ? b._nameLower : '';
                        return na > nb ? -1 : (na < nb ? 1 : 0);
                    });
                }
            } else if (sKey === 'rating') {
                for (var ri = 0; ri < sLen; ri++) {
                    var rit = out[ri];
                    if (rit) {
                        parseNumericRatingForSort(rit);
                        parseReleaseYearForSort(rit);
                        getItemLowerName(rit);
                    }
                }
                out.sort(function(a, b) {
                    var ra = a ? a._sortRating : -1;
                    var rb = b ? b._sortRating : -1;
                    if (rb !== ra) { return rb - ra; }
                    var ya = a ? a._sortYear : 0;
                    var yb = b ? b._sortYear : 0;
                    if (yb !== ya) { return yb - ya; }
                    var na = a ? a._nameLower : '';
                    var nb = b ? b._nameLower : '';
                    return na < nb ? -1 : (na > nb ? 1 : 0);
                });
            } else if (sKey === 'year') {
                for (var yi = 0; yi < sLen; yi++) {
                    var yit = out[yi];
                    if (yit) {
                        parseReleaseYearForSort(yit);
                        parseNumericRatingForSort(yit);
                        getItemLowerName(yit);
                    }
                }
                out.sort(function(a, b) {
                    var ya = a ? a._sortYear : 0;
                    var yb = b ? b._sortYear : 0;
                    if (yb !== ya) { return yb - ya; }
                    var ra = a ? a._sortRating : -1;
                    var rb = b ? b._sortRating : -1;
                    if (rb !== ra) { return rb - ra; }
                    var na = a ? a._nameLower : '';
                    var nb = b ? b._nameLower : '';
                    return na < nb ? -1 : (na > nb ? 1 : 0);
                });
            }
            return out;
        }
        return arr;
    }
    var CLIENT_LATIN_FOLD_MAP = {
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
    var CLIENT_FAST_FOLD_RE = /[\u00e0-\u00ff\u0101\u0103\u0105\u0107\u010d\u010f\u0111\u0113\u0119\u011b\u011f\u012b\u0131\u0142\u0144\u0148\u014d\u0151\u0153\u0155\u0159\u015b\u015f\u0161\u0163\u0165\u016b\u016f\u0171\u017a\u017c\u017e]/g;
    var CLIENT_NEEDS_NFD_RE = /[\u0180-\u04ff\u1e00-\u1eff]/;
    function foldClientLatinDiacriticsFast(s) {
        if (!s) {
            return '';
        }
        var out = s.replace(CLIENT_FAST_FOLD_RE, function(ch) {
            return CLIENT_LATIN_FOLD_MAP[ch] || ch;
        });
        if (CLIENT_NEEDS_NFD_RE.test(out) && typeof out.normalize === 'function') {
            out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        }
        return out;
    }
    function normalizeSearchComparable(str) {
        var s = String(str || '').toLowerCase();
        if (/[\u00c0-\u04ff\u1e00-\u1eff]/.test(s)) {
            if (typeof foldClientLatinDiacriticsFast === 'function') {
                s = foldClientLatinDiacriticsFast(s);
            } else {
                if (typeof s.normalize === 'function') {
                    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                }
                s = s.replace(/[\u00f8\u0142\u00df\u0111\u0131\u00e6\u0153]/g, function(ch) {
                    if (ch === '\u00f8') return 'o';
                    if (ch === '\u0142') return 'l';
                    if (ch === '\u00df') return 'ss';
                    if (ch === '\u0111') return 'd';
                    if (ch === '\u0131') return 'i';
                    if (ch === '\u00e6') return 'ae';
                    if (ch === '\u0153') return 'oe';
                    return ch;
                });
            }
        }
        return s
            .replace(/[\u2013\u2014\-_|/:.,!?()\[\]{}'"•]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }
    var SEARCH_PUNCT_RE = /[\u2013\u2014\-_|/:.,!?()\[\]{}'"•]/;
    function scoreSearchTextMatch(query, primaryText, secondaryText) {
        var key = String(query || '');
        var qd = (scoreSearchTextMatch._qKey === key && scoreSearchTextMatch._qDesc) ? scoreSearchTextMatch._qDesc : null;
        var latinDiacRe = /[\u00c0-\u024f\u0300-\u036f\u1e00-\u1eff]/;
        var nonAsciiDiacRe = /[\u00c0-\u04ff\u1e00-\u1eff]/;
        if (!qd) {
            var qRawInit = key.replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase();
            if (!qRawInit) {
                qd = { empty: true };
            } else {
                var qHasSpaceInit = qRawInit.indexOf(' ') !== -1;
                var qHasPunctInit = SEARCH_PUNCT_RE.test(qRawInit);
                var qHasNonAsciiInit = /[^\x00-\x7f]/.test(qRawInit);
                var qNormInit = (qHasPunctInit || qHasNonAsciiInit) ? normalizeSearchComparable(qRawInit) : qRawInit;
                var rawParts = (qNormInit || qRawInit).split(' ');
                var initTokens = [];
                for (var ti = 0; ti < rawParts.length; ti++) {
                    if (rawParts[ti]) {
                        initTokens.push(rawParts[ti]);
                    }
                }
                var qCompactInit = (qNormInit && qNormInit.length >= 4) ? qNormInit.replace(/\s+/g, '') : '';
                var reqAsciiInit = '';
                if (!qHasNonAsciiInit) {
                    for (var rti = 0; rti < initTokens.length && !reqAsciiInit; rti++) {
                        var rTok = initTokens[rti];
                        for (var rci = 0; rci < rTok.length; rci++) {
                            var rCh = rTok.charAt(rci);
                            if ('bfmpqvwx0123456789'.indexOf(rCh) !== -1) {
                                reqAsciiInit = rCh;
                                break;
                            }
                        }
                    }
                }
                qd = {
                    empty: initTokens.length === 0,
                    qRaw: qRawInit,
                    qHasSpace: qHasSpaceInit,
                    qHasPunct: qHasPunctInit,
                    qHasNonAscii: qHasNonAsciiInit,
                    qNorm: qNormInit,
                    tokens: initTokens,
                    qCompact: qCompactInit,
                    reqAsciiChar: reqAsciiInit,
                    diacriticRe: qHasNonAsciiInit ? nonAsciiDiacRe : latinDiacRe
                };
            }
            scoreSearchTextMatch._qKey = key;
            scoreSearchTextMatch._qDesc = qd;
        }
        if (qd.empty) {
            return 0;
        }
        function hasBoundedCompound(hay, qComp) {
            var qLen = qComp.length;
            if (qLen < 4 || hay.length < qLen) {
                return false;
            }
            var cq0 = qComp.charAt(0);
            var cPos = hay.indexOf(cq0);
            while (cPos !== -1) {
                var cPrev = cPos > 0 ? hay.charCodeAt(cPos - 1) : 0;
                if (cPos === 0 || !((cPrev >= 97 && cPrev <= 122) || (cPrev >= 48 && cPrev <= 57))) {
                    var cqi = 1;
                    var cpi = cPos + 1;
                    while (cqi < qLen && cpi < hay.length) {
                        var cpc = hay.charCodeAt(cpi);
                        if (cpc === qComp.charCodeAt(cqi)) {
                            cqi++;
                            cpi++;
                        } else if (!((cpc >= 97 && cpc <= 122) || (cpc >= 48 && cpc <= 57))) {
                            cpi++;
                        } else {
                            break;
                        }
                    }
                    if (cqi === qLen) {
                        return true;
                    }
                }
                cPos = hay.indexOf(cq0, cPos + 1);
            }
            return false;
        }
        var qRaw = qd.qRaw;
        var pRaw = String(primaryText || '').toLowerCase();
        if (pRaw === qRaw) {
            return 1000;
        }
        if (pRaw.indexOf(qRaw) === 0) {
            return 800;
        }
        var qHasSpace = qd.qHasSpace;
        var qHasPunct = qd.qHasPunct;
        var qHasNonAscii = qd.qHasNonAscii;
        var tokens = qd.tokens;
        var qCompact = qd.qCompact;
        var reqAsciiChar = qd.reqAsciiChar;
        if (!qHasPunct && !qHasNonAscii) {
            if (!qHasSpace) {
                var directIdx = pRaw.indexOf(qRaw);
                if (directIdx !== -1) {
                    var bestDirectScore = 500;
                    var scanIdx = directIdx;
                    while (scanIdx !== -1) {
                        var prevChar = scanIdx === 0 ? ' ' : pRaw.charAt(scanIdx - 1);
                        var nextChar = (scanIdx + qRaw.length >= pRaw.length) ? ' ' : pRaw.charAt(scanIdx + qRaw.length);
                        var prevSep = (prevChar === ' ' || SEARCH_PUNCT_RE.test(prevChar));
                        var nextSep = (nextChar === ' ' || SEARCH_PUNCT_RE.test(nextChar));
                        if (prevSep && nextSep) {
                            return 650;
                        }
                        if (prevSep && bestDirectScore < 580) {
                            bestDirectScore = 580;
                        }
                        scanIdx = pRaw.indexOf(qRaw, scanIdx + 1);
                    }
                    return bestDirectScore;
                }
                if (reqAsciiChar && pRaw.indexOf(reqAsciiChar) === -1 && !/[\u1e00-\u1eff]/.test(pRaw)) {
                    if (!secondaryText) {
                        return 0;
                    }
                    var sReq = String(secondaryText || '').toLowerCase();
                    if (sReq.indexOf(qRaw) !== -1) {
                        return 220;
                    }
                    if (!latinDiacRe.test(sReq)) {
                        return 0;
                    }
                } else if (!latinDiacRe.test(pRaw) && !(qCompact.length >= 4 && hasBoundedCompound(pRaw, qCompact))) {
                    if (!secondaryText) {
                        return 0;
                    }
                    var sFast = String(secondaryText || '').toLowerCase();
                    if (sFast.indexOf(qRaw) !== -1) {
                        return 220;
                    }
                    if (!latinDiacRe.test(sFast)) {
                        return 0;
                    }
                }
            } else {
                var allFastTokens = true;
                for (var fti = 0; fti < tokens.length; fti++) {
                    if (pRaw.indexOf(tokens[fti]) === -1) {
                        allFastTokens = false;
                        break;
                    }
                }
                if (!allFastTokens) {
                    var canMatchPrimaryMulti = false;
                    if (!(reqAsciiChar && pRaw.indexOf(reqAsciiChar) === -1 && !/[\u1e00-\u1eff]/.test(pRaw))) {
                        if (qCompact.length >= 4 && hasBoundedCompound(pRaw, qCompact)) {
                            canMatchPrimaryMulti = true;
                        } else if (latinDiacRe.test(pRaw)) {
                            var pFoldMulti = (typeof foldClientLatinDiacriticsFast === 'function')
                                ? foldClientLatinDiacriticsFast(pRaw)
                                : normalizeSearchComparable(pRaw);
                            var allFolded = true;
                            for (var mfi = 0; mfi < tokens.length; mfi++) {
                                if (pFoldMulti.indexOf(tokens[mfi]) === -1) {
                                    allFolded = false;
                                    break;
                                }
                            }
                            if (allFolded || (qCompact.length >= 4 && hasBoundedCompound(pFoldMulti, qCompact))) {
                                canMatchPrimaryMulti = true;
                            }
                        }
                    }
                    if (!canMatchPrimaryMulti) {
                        if (!secondaryText) {
                            return 0;
                        }
                        var sFastMulti = String(secondaryText || '').toLowerCase();
                        if (!latinDiacRe.test(sFastMulti)) {
                            if (sFastMulti.indexOf(qRaw) !== -1) {
                                return 220;
                            }
                            var combinedFast = pRaw + ' ' + sFastMulti;
                            var allInFastCombined = true;
                            for (var cfj = 0; cfj < tokens.length; cfj++) {
                                if (combinedFast.indexOf(tokens[cfj]) === -1) {
                                    allInFastCombined = false;
                                    break;
                                }
                            }
                            return allInFastCombined ? 150 : 0;
                        }
                    }
                }
            }
        }
        var pHasDiacritic = qd.diacriticRe.test(pRaw);
        var pHasPunct = SEARCH_PUNCT_RE.test(pRaw);
        var qNorm = qd.qNorm;
        var pNorm = (pHasPunct || pHasDiacritic) ? normalizeSearchComparable(pRaw) : pRaw;
        if (qNorm && pNorm === qNorm) {
            return 1000;
        }
        if (qNorm && pNorm.indexOf(qNorm) === 0) {
            return 800;
        }
        if (qNorm && (' ' + pNorm + ' ').indexOf(' ' + qNorm + ' ') !== -1) {
            return 650;
        }
        if (qNorm && (' ' + pNorm).indexOf(' ' + qNorm) !== -1) {
            return 580;
        }
        if (pRaw.indexOf(qRaw) !== -1 || (qNorm && pNorm.indexOf(qNorm) !== -1)) {
            return 500;
        }
        var allTokensInPrimary = true;
        var allTokensWordPrefix = true;
        var paddedPNorm = ' ' + pNorm;
        for (var i = 0; i < tokens.length; i++) {
            var tok = tokens[i];
            if (pRaw.indexOf(tok) === -1 && pNorm.indexOf(tok) === -1) {
                allTokensInPrimary = false;
                break;
            }
            if (paddedPNorm.indexOf(' ' + tok) === -1) {
                allTokensWordPrefix = false;
            }
        }
        if (allTokensInPrimary) {
            return (tokens.length > 1 && !allTokensWordPrefix) ? 320 : 350;
        }
        if (qCompact.length >= 4 && (pHasPunct || pNorm.indexOf(' ') !== -1) && hasBoundedCompound(pNorm, qCompact)) {
            var compactMatched = false;
            if (pRaw) {
                var joinStripped = pRaw.replace(/[-'._\u2019]+/g, '');
                var ji = joinStripped.indexOf(qCompact);
                while (ji !== -1) {
                    if (ji === 0 || /[\s|/:,!?()\[\]{}]/.test(joinStripped.charAt(ji - 1))) {
                        compactMatched = true;
                        break;
                    }
                    ji = joinStripped.indexOf(qCompact, ji + 1);
                }
            }
            if (!compactMatched && pNorm) {
                var cWords = pNorm.split(' ');
                for (var wi = 0; wi < cWords.length && !compactMatched; wi++) {
                    if (!cWords[wi]) continue;
                    var cAcc = cWords[wi];
                    if (cAcc.indexOf(qCompact) === 0) {
                        compactMatched = true;
                        break;
                    }
                    var allPrefixSingles = (cWords[wi].length === 1);
                    for (var wj = wi + 1; wj < cWords.length && (wj - wi) < 6; wj++) {
                        if (!cWords[wj]) continue;
                        var spanLen = (wj - wi) + 1;
                        if (spanLen > 2 && !allPrefixSingles) {
                            break;
                        }
                        cAcc += cWords[wj];
                        if (cAcc.length >= qCompact.length) {
                            if (cAcc.indexOf(qCompact) === 0 && (spanLen <= 2 || cWords[wj].length === 1)) {
                                compactMatched = true;
                            }
                            break;
                        }
                        if (cWords[wj].length !== 1) {
                            allPrefixSingles = false;
                        }
                    }
                }
            }
            if (compactMatched) {
                return 480;
            }
        }
        if (secondaryText) {
            var sRaw = String(secondaryText || '').toLowerCase();
            var sNorm = (SEARCH_PUNCT_RE.test(sRaw) || /[^\x00-\x7f]/.test(sRaw)) ? normalizeSearchComparable(sRaw) : sRaw;
            var combinedRaw = pRaw + ' ' + sRaw;
            var combinedNorm = pNorm + ' ' + sNorm;
            if (sRaw.indexOf(qRaw) !== -1 || (qNorm && sNorm.indexOf(qNorm) !== -1)) {
                return 220;
            }
            var allInCombined = true;
            for (var j = 0; j < tokens.length; j++) {
                var cTok = tokens[j];
                if (combinedRaw.indexOf(cTok) === -1 && combinedNorm.indexOf(cTok) === -1) {
                    allInCombined = false;
                    break;
                }
            }
            if (allInCombined) {
                return 150;
            }
        }
        return 0;
    }
    function searchItemsInChunks(items, query, options) {
        var opts = options || {};
        var qRaw = String(query || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase();
        if (!qRaw || !Array.isArray(items) || items.length === 0) {
            return Promise.resolve([]);
        }
        var maxResults = Math.max(1, Number(opts.maxResults) || 30);
        var chunkSize = Math.max(200, Number(opts.chunkSize) || 1800);
        var budgetMs = Math.max(4, Number(opts.budgetMs) || 10);
        var yieldMs = (opts.yieldMs !== undefined && Number(opts.yieldMs) >= 0) ? Number(opts.yieldMs) : 0;
        var shouldCancel = typeof opts.shouldCancel === 'function' ? opts.shouldCancel : null;
        var filterFn = typeof opts.filterFn === 'function' ? opts.filterFn : null;
        var getSecondaryText = typeof opts.getSecondaryText === 'function' ? opts.getSecondaryText : null;
        var extraScoreFn = typeof opts.extraScoreFn === 'function' ? opts.extraScoreFn : null;
        var nonAsciiRe = /[^\x00-\x7f]/;
        var latinDiacRe = /[\u00c0-\u024f\u0300-\u036f\u1e00-\u1eff]/;
        var isSimpleQuery = (qRaw.indexOf(' ') === -1 && !SEARCH_PUNCT_RE.test(qRaw) && !nonAsciiRe.test(qRaw));
        var qLen = qRaw.length;
        var qFirstChar = qRaw.charAt(0);
        var scored = [];
        var highScoreCount = 0;
        var cursor = 0;
        var total = items.length;
        var maxPool = Math.max(maxResults * 4, 120);

        function isWordSepChar(ch) {
            return !ch || ch === ' ' || SEARCH_PUNCT_RE.test(ch);
        }

        function isBoundedCompoundHit(pRaw) {
            if (qLen < 4 || pRaw.length < qLen) {
                return false;
            }
            var pos = pRaw.indexOf(qFirstChar);
            while (pos !== -1) {
                var prevC = pos > 0 ? pRaw.charCodeAt(pos - 1) : 0;
                if (pos === 0 || !((prevC >= 97 && prevC <= 122) || (prevC >= 48 && prevC <= 57))) {
                    var qi = 1;
                    var pi = pos + 1;
                    while (qi < qLen && pi < pRaw.length) {
                        var pc = pRaw.charCodeAt(pi);
                        if (pc === qRaw.charCodeAt(qi)) {
                            qi++;
                            pi++;
                        } else if (!((pc >= 97 && pc <= 122) || (pc >= 48 && pc <= 57))) {
                            pi++;
                        } else {
                            break;
                        }
                    }
                    if (qi === qLen) {
                        return true;
                    }
                }
                pos = pRaw.indexOf(qFirstChar, pos + 1);
            }
            return false;
        }

        function compareScoredMatches(a, b) {
            if (b.score !== a.score) {
                return b.score - a.score;
            }
            var aLen = (a.item && a.item.name) ? a.item.name.length : 9999;
            var bLen = (b.item && b.item.name) ? b.item.name.length : 9999;
            if (aLen !== bLen) {
                return aLen - bLen;
            }
            return a.idx - b.idx;
        }

        return new Promise(function(resolve) {
            function finalizeMatches() {
                scored.sort(compareScoredMatches);
                var out = [];
                var lim = Math.min(scored.length, maxResults);
                for (var r = 0; r < lim; r++) {
                    out.push(scored[r].item);
                }
                resolve(out);
            }

            function processSlice() {
                if (shouldCancel && shouldCancel()) {
                    resolve([]);
                    return;
                }
                var tStart = Date.now();
                var processedInTick = 0;
                while (cursor < total) {
                    var idx = cursor++;
                    var it = items[idx];
                    if (it) {
                        if (!filterFn || filterFn(it)) {
                            var sc = extraScoreFn ? Number(extraScoreFn(it, qRaw) || 0) : 0;
                            if (sc <= 0) {
                                var pRaw = (typeof it._qName === 'string' && it._qNameSrc === it.name) ? it._qName : '';
                                if (!pRaw && it.name) {
                                    pRaw = String(it.name).toLowerCase();
                                    it._qName = pRaw;
                                    it._qNameSrc = it.name;
                                }
                                if (isSimpleQuery) {
                                    var dIdx = pRaw.indexOf(qRaw);
                                    if (dIdx !== -1) {
                                        if (pRaw.length === qLen) {
                                            sc = 1000;
                                        } else if (dIdx === 0) {
                                            sc = 800;
                                        } else {
                                            var bestSc = 500;
                                            var sIdx = dIdx;
                                            while (sIdx !== -1) {
                                                var prevC = sIdx === 0 ? ' ' : pRaw.charAt(sIdx - 1);
                                                var nextC = (sIdx + qLen >= pRaw.length) ? ' ' : pRaw.charAt(sIdx + qLen);
                                                var prevSep = isWordSepChar(prevC);
                                                var nextSep = isWordSepChar(nextC);
                                                if (prevSep && nextSep) {
                                                    bestSc = 650;
                                                    break;
                                                }
                                                if (prevSep && bestSc < 580) {
                                                    bestSc = 580;
                                                }
                                                sIdx = pRaw.indexOf(qRaw, sIdx + 1);
                                            }
                                            sc = bestSc;
                                        }
                                    } else {
                                        if (latinDiacRe.test(pRaw) || (qLen >= 4 && isBoundedCompoundHit(pRaw))) {
                                            sc = scoreSearchTextMatch(qRaw, pRaw, '');
                                        }
                                        if (sc <= 0 && getSecondaryText && highScoreCount < maxResults) {
                                            var secFast = getSecondaryText(it);
                                            if (secFast && String(secFast).toLowerCase().indexOf(qRaw) !== -1) {
                                                sc = 220;
                                            }
                                        }
                                    }
                                } else {
                                    sc = scoreSearchTextMatch(qRaw, pRaw, '');
                                    if (sc <= 0 && getSecondaryText && highScoreCount < maxResults) {
                                        var secMulti = getSecondaryText(it);
                                        if (secMulti) {
                                            sc = scoreSearchTextMatch(qRaw, pRaw, secMulti);
                                        }
                                    }
                                }
                            }
                            if (sc > 0) {
                                if (sc >= 800) {
                                    highScoreCount++;
                                }
                                scored.push({ item: it, score: sc, idx: idx });
                                if (scored.length > maxPool * 2) {
                                    scored.sort(compareScoredMatches);
                                    scored.length = maxPool;
                                }
                            }
                        }
                    }
                    processedInTick++;
                    if ((processedInTick & 31) === 0 && (Date.now() - tStart) >= budgetMs) {
                        break;
                    }
                    if (processedInTick >= chunkSize) {
                        processedInTick = 0;
                        if ((Date.now() - tStart) >= budgetMs) {
                            break;
                        }
                    }
                }
                if (cursor < total) {
                    setTimeout(processSlice, yieldMs);
                } else {
                    finalizeMatches();
                }
            }
            processSlice();
        });
    }

    function searchPackedIdbRowsInChunks(packedRows, query, options) {
        var opts = options || {};
        var qRaw = String(query || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').trim().toLowerCase();
        if (!qRaw || !Array.isArray(packedRows) || packedRows.length === 0) {
            return Promise.resolve([]);
        }
        var maxResults = Math.max(1, Number(opts.maxResults) || 40);
        var chunkSize = Math.max(200, Number(opts.chunkSize) || 1800);
        var budgetMs = Math.max(4, Number(opts.budgetMs) || 6);
        var yieldMs = (opts.yieldMs !== undefined && Number(opts.yieldMs) >= 0) ? Number(opts.yieldMs) : 0;
        var shouldCancel = typeof opts.shouldCancel === 'function' ? opts.shouldCancel : null;
        var filterRowFn = typeof opts.filterRowFn === 'function' ? opts.filterRowFn : null;
        var unpackRowFn = typeof opts.unpackRowFn === 'function' ? opts.unpackRowFn : null;
        var yearIdx = (opts.yearIdx !== undefined) ? Number(opts.yearIdx) : -1;
        var descIdx = (opts.descIdx !== undefined) ? Number(opts.descIdx) : -1;
        var nonAsciiRe = /[^\x00-\x7f]/;
        var isSimpleQuery = (qRaw.indexOf(' ') === -1 && !SEARCH_PUNCT_RE.test(qRaw) && !nonAsciiRe.test(qRaw));
        var qLen = qRaw.length;
        var qFirstChar = qRaw.charAt(0);
        var scored = [];
        var highScoreCount = 0;
        var cursor = 0;
        var total = packedRows.length;
        var maxPool = Math.max(maxResults * 4, 120);

        function isWordSepChar(ch) {
            return !ch || ch === ' ' || SEARCH_PUNCT_RE.test(ch);
        }

        function isBoundedCompoundHit(pRaw) {
            if (qLen < 4 || pRaw.length < qLen) {
                return false;
            }
            var pos = pRaw.indexOf(qFirstChar);
            while (pos !== -1) {
                var prevC = pos > 0 ? pRaw.charCodeAt(pos - 1) : 0;
                if (pos === 0 || !((prevC >= 97 && prevC <= 122) || (prevC >= 48 && prevC <= 57))) {
                    var qi = 1;
                    var pi = pos + 1;
                    while (qi < qLen && pi < pRaw.length) {
                        var pc = pRaw.charCodeAt(pi);
                        if (pc === qRaw.charCodeAt(qi)) {
                            qi++;
                            pi++;
                        } else if (!((pc >= 97 && pc <= 122) || (pc >= 48 && pc <= 57))) {
                            pi++;
                        } else {
                            break;
                        }
                    }
                    if (qi === qLen) {
                        return true;
                    }
                }
                pos = pRaw.indexOf(qFirstChar, pos + 1);
            }
            return false;
        }

        function compareScoredRows(a, b) {
            if (b.score !== a.score) {
                return b.score - a.score;
            }
            if (a.nameLen !== b.nameLen) {
                return a.nameLen - b.nameLen;
            }
            return a.idx - b.idx;
        }

        function getRowSecondary(row) {
            var y = (yearIdx >= 0 && row[yearIdx]) ? String(row[yearIdx]) : '';
            var d = (descIdx >= 0 && row[descIdx]) ? String(row[descIdx]) : '';
            if (y && d) {
                return y + ' ' + d;
            }
            return y || d || '';
        }

        return new Promise(function(resolve) {
            function finalizeRows() {
                scored.sort(compareScoredRows);
                var out = [];
                var lim = Math.min(scored.length, maxResults);
                for (var r = 0; r < lim; r++) {
                    var winRow = scored[r].row;
                    var unpacked = unpackRowFn ? unpackRowFn(winRow) : winRow;
                    if (unpacked) {
                        out.push(unpacked);
                    }
                }
                resolve(out);
            }

            function processRowSlice() {
                if (shouldCancel && shouldCancel()) {
                    resolve([]);
                    return;
                }
                var tStart = Date.now();
                var processedInTick = 0;
                while (cursor < total) {
                    var idx = cursor++;
                    var row = packedRows[idx];
                    if (Array.isArray(row) && row[0] && row[1]) {
                        if (!filterRowFn || filterRowFn(row)) {
                            var pRaw = String(row[1]).toLowerCase();
                            var sc = 0;
                            if (isSimpleQuery) {
                                var dIdx = pRaw.indexOf(qRaw);
                                if (dIdx !== -1) {
                                    if (pRaw.length === qLen) {
                                        sc = 1000;
                                    } else if (dIdx === 0) {
                                        sc = 800;
                                    } else {
                                        var bestSc = 500;
                                        var sIdx = dIdx;
                                        while (sIdx !== -1) {
                                            var prevC = sIdx === 0 ? ' ' : pRaw.charAt(sIdx - 1);
                                            var nextC = (sIdx + qLen >= pRaw.length) ? ' ' : pRaw.charAt(sIdx + qLen);
                                            var prevSep = isWordSepChar(prevC);
                                            var nextSep = isWordSepChar(nextC);
                                            if (prevSep && nextSep) {
                                                bestSc = 650;
                                                break;
                                            }
                                            if (prevSep && bestSc < 580) {
                                                bestSc = 580;
                                            }
                                            sIdx = pRaw.indexOf(qRaw, sIdx + 1);
                                        }
                                        sc = bestSc;
                                    }
                                } else {
                                    if (nonAsciiRe.test(pRaw) || (qLen >= 4 && isBoundedCompoundHit(pRaw))) {
                                        sc = scoreSearchTextMatch(qRaw, pRaw, '');
                                    }
                                    if (sc <= 0 && highScoreCount < maxResults) {
                                        var secFast = getRowSecondary(row);
                                        if (secFast && secFast.toLowerCase().indexOf(qRaw) !== -1) {
                                            sc = 220;
                                        }
                                    }
                                }
                            } else {
                                sc = scoreSearchTextMatch(qRaw, pRaw, '');
                                if (sc <= 0 && highScoreCount < maxResults) {
                                    var secMulti = getRowSecondary(row);
                                    if (secMulti) {
                                        sc = scoreSearchTextMatch(qRaw, pRaw, secMulti);
                                    }
                                }
                            }
                            if (sc > 0) {
                                if (sc >= 800) {
                                    highScoreCount++;
                                }
                                scored.push({ row: row, score: sc, nameLen: pRaw.length, idx: idx });
                                if (scored.length > maxPool * 2) {
                                    scored.sort(compareScoredRows);
                                    scored.length = maxPool;
                                }
                            }
                        }
                    }
                    processedInTick++;
                    if ((processedInTick & 31) === 0 && (Date.now() - tStart) >= budgetMs) {
                        break;
                    }
                    if (processedInTick >= chunkSize) {
                        processedInTick = 0;
                        if ((Date.now() - tStart) >= budgetMs) {
                            break;
                        }
                    }
                }
                if (cursor < total) {
                    setTimeout(processRowSlice, yieldMs);
                } else {
                    finalizeRows();
                }
            }
            processRowSlice();
        });
    }

    function normalizeSearchInputQuery(raw) {
        return String(raw || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function searchEpgCatalog(query, channels, epgLookupFn, options) {
        var q = normalizeSearchInputQuery(query);
        if (!q || !Array.isArray(channels) || typeof epgLookupFn !== 'function') {
            return [];
        }
        var maxResults = (options && options.maxResults) ? Number(options.maxResults) : 35;
        var seen = {};
        var nowHits = [];
        var laterHits = [];
        for (var i = 0; i < channels.length; i++) {
            var ch = channels[i];
            if (!ch) {
                continue;
            }
            if (options && typeof options.filterChannelFn === 'function' && !options.filterChannelFn(ch)) {
                continue;
            }
            var progs = epgLookupFn(ch) || [];
            for (var ep = 0; ep < progs.length; ep++) {
                var pr = progs[ep];
                if (!pr || pr.isPast) {
                    continue;
                }
                var progTitle = String(pr.name || pr.title || '');
                var progDesc = String(pr.descr || pr.description || pr.desc || '');
                var epgScore = scoreSearchTextMatch(q, progTitle, progDesc);
                if (epgScore <= 0) {
                    continue;
                }
                var startTs = Number(pr.start_timestamp || pr.startSec || 0);
                var dedupeKey = String(ch.id) + '|' + String(startTs || ep) + '|' + progTitle;
                if (seen[dedupeKey]) {
                    continue;
                }
                seen[dedupeKey] = true;
                var rawRange = String(pr.timeLabel || pr.timeRange || '');
                var startClock = rawRange ? rawRange.split(' - ')[0] : '';
                var entry = {
                    id: 'epg_' + ch.id + '_' + (startTs || ep),
                    isEpgProgramResult: true,
                    channelRef: ch,
                    epgProg: pr,
                    isNow: Boolean(pr.isNow),
                    startTs: startTs,
                    _matchScore: epgScore,
                    name: progTitle,
                    display: '📅 [' + (pr.isNow ? 'ON NOW' : (startClock || 'SOON')) + ' • ' + ch.name + '] ' + progTitle,
                    searchSubtitle: (pr.isNow ? 'ON NOW' : (rawRange || startClock || 'Upcoming')) + '  •  ' + ch.name + (progDesc ? (' — ' + progDesc) : '')
                };
                if (pr.isNow) {
                    nowHits.push(entry);
                } else {
                    laterHits.push(entry);
                }
            }
        }
        nowHits.sort(function(a, b) {
            if ((b._matchScore || 0) !== (a._matchScore || 0)) {
                return (b._matchScore || 0) - (a._matchScore || 0);
            }
            return (a.startTs || 0) - (b.startTs || 0);
        });
        laterHits.sort(function(a, b) {
            if ((b._matchScore || 0) !== (a._matchScore || 0)) {
                return (b._matchScore || 0) - (a._matchScore || 0);
            }
            return (a.startTs || 0) - (b.startTs || 0);
        });
        return nowHits.concat(laterHits).slice(0, maxResults);
    }

    function mergeGlobalSearchBuckets(buckets, query, scope) {
        var b = buckets || {};
        var cats = Array.isArray(b.cats) ? b.cats : [];
        var live = Array.isArray(b.live) ? b.live : [];
        var epg = Array.isArray(b.epg) ? b.epg : [];
        var vod = Array.isArray(b.vod) ? b.vod : [];
        var series = Array.isArray(b.series) ? b.series : [];
        var cleanScope = String(scope || 'all').toLowerCase();
        if (cleanScope === 'epg') {
            return cats.concat(epg);
        }
        var q = String(query || '').trim().toLowerCase();
        var strongEpg = [];
        var weakEpg = [];
        for (var i = 0; i < epg.length; i++) {
            var item = epg[i];
            if (!item) {
                continue;
            }
            var progTitle = String(item.name || (item.epgProg && (item.epgProg.name || item.epgProg.title)) || '');
            var titleScore = q ? scoreSearchTextMatch(q, progTitle, '') : 0;
            if (titleScore >= 400) {
                strongEpg.push(item);
            } else {
                weakEpg.push(item);
            }
        }
        return cats.concat(live).concat(strongEpg).concat(vod).concat(series).concat(weakEpg);
    }

    function selectStalkerCandidateGenreIds(genres, query, maxGenres) {
        var list = Array.isArray(genres) ? genres : [];
        var q = String(query || '').trim().toLowerCase();
        if (!q || list.length === 0) {
            return [];
        }
        var noiseRe = /^(?:hd|fhd|uhd|sd|4k|8k|hevc|h265|h264|raw|vip|tv|live|news|plus|channel|stream|backup|low|high|lq|hq|the|and|for)$/;
        var rawTokens = q.split(/[^a-z0-9]+/);
        var tokens = [];
        for (var t = 0; t < rawTokens.length; t++) {
            var tk = rawTokens[t];
            if (tk && tk.length >= 3 && !noiseRe.test(tk) && tokens.indexOf(tk) === -1) {
                tokens.push(tk);
            }
        }
        var scored = [];
        for (var i = 0; i < list.length; i++) {
            var g = list[i];
            if (!g || !g.id || g.id === '*' || g.id === 'fav' || g.id === 'rec' || g.id === 'cont') {
                continue;
            }
            if (!window._parentalUnlocked && isAdultContentItem(g)) {
                continue;
            }
            var title = String(g.title || g.name || '');
            if (!title) {
                continue;
            }
            var score = scoreSearchTextMatch(q, title, '');
            if (score <= 0 && tokens.length > 0) {
                var lowTitle = title.toLowerCase();
                var hitCount = 0;
                for (var ti = 0; ti < tokens.length; ti++) {
                    if (lowTitle.indexOf(tokens[ti]) !== -1) {
                        hitCount++;
                        score += (tokens[ti].length >= 5 ? 180 : 120);
                    }
                }
                if (hitCount >= 2) {
                    score += hitCount * 140;
                }
            }
            if (score > 0) {
                scored.push({ id: String(g.id), score: score, idx: i });
            }
        }
        scored.sort(function(a, b) {
            if (b.score !== a.score) {
                return b.score - a.score;
            }
            return a.idx - b.idx;
        });
        var cap = maxGenres || 3;
        var out = [];
        for (var k = 0; k < scored.length && out.length < cap; k++) {
            out.push(scored[k].id);
        }
        return out;
    }

    function filterAndPaginateLocalList(allList, categoryId, page, searchQuery, sortBy) {
        var list = Array.isArray(allList) ? allList : [];
        var q = String(searchQuery || '').trim().toLowerCase();
        var catId = String(categoryId || '*');
        var sortKey = String(sortBy || '');
        var isNewVirtualCat = (catId === 'new');
        var p = Math.max(1, Number(page) || 1);
        var pageSize = 60;
        var startIdx = (p - 1) * pageSize;
        var filtered;

        // O(1) direct slice for unfiltered full catalog or pre-indexed category bucket
        if (!q && !isNewVirtualCat && (!sortKey || sortKey === 'added')) {
            if (catId === '*') {
                return list.slice(startIdx, startIdx + pageSize);
            }
            if (allList && allList._byCatIndex && allList._byCatIndexLen === list.length) {
                var directBucket = allList._byCatIndex[catId];
                return Array.isArray(directBucket) ? directBucket.slice(startIdx, startIdx + pageSize) : [];
            }
        }

        if (
            Array.isArray(allList) &&
            localPaginationCache.listRef === allList &&
            localPaginationCache.listLen === list.length &&
            localPaginationCache.catId === catId &&
            localPaginationCache.query === q &&
            localPaginationCache.sortBy === sortKey &&
            Array.isArray(localPaginationCache.filtered)
        ) {
            filtered = localPaginationCache.filtered;
        } else if (q) {
            var searchSource = (catId !== '*' && !isNewVirtualCat && allList && allList._byCatIndex && allList._byCatIndexLen === list.length) ?
                (allList._byCatIndex[catId] || []) :
                list;
            var scoredMatches = [];
            var isSimpleQ = (q.indexOf(' ') === -1 && !SEARCH_PUNCT_RE.test(q));
            for (var si = 0; si < searchSource.length; si++) {
                var sit = searchSource[si];
                if (!sit) {
                    continue;
                }
                if (searchSource === list && catId !== '*' && !isNewVirtualCat && String(sit.genreId) !== catId) {
                    continue;
                }
                var sitName = (typeof sit._qName === 'string' && sit._qNameSrc === sit.name) ? sit._qName : '';
                if (!sitName && sit.name) {
                    sitName = String(sit.name).toLowerCase();
                    sit._qName = sitName;
                    sit._qNameSrc = sit.name;
                }
                var sc = 0;
                if (isSimpleQ && sitName.indexOf(q) !== -1) {
                    sc = sitName === q ? 1000 : (sitName.indexOf(q) === 0 ? 800 : 500);
                } else {
                    var metaText = (sit.year || '') + ' ' + (sit.genre || '') + ' ' + (sit.cast || '') + ' ' + (sit.director || '') + ' ' + (sit.desc || '');
                    sc = scoreSearchTextMatch(q, sitName, metaText);
                }
                if (sc > 0) {
                    scoredMatches.push({ item: sit, score: sc, idx: si });
                }
            }
            scoredMatches.sort(function(a, b) {
                if (b.score !== a.score) {
                    return b.score - a.score;
                }
                return a.idx - b.idx;
            });
            filtered = [];
            for (var sj = 0; sj < scoredMatches.length; sj++) {
                filtered.push(scoredMatches[sj].item);
            }
            if (Array.isArray(allList)) {
                localPaginationCache.listRef = allList;
                localPaginationCache.listLen = list.length;
                localPaginationCache.catId = catId;
                localPaginationCache.query = q;
                localPaginationCache.sortBy = sortKey;
                localPaginationCache.filtered = filtered;
            }
        } else {
            if (catId !== '*' && !isNewVirtualCat && allList && allList._byCatIndex && allList._byCatIndexLen === list.length) {
                var indexedBucket = allList._byCatIndex[catId];
                filtered = Array.isArray(indexedBucket) ? indexedBucket.slice() : [];
            } else {
                filtered = [];
                for (var i = 0; i < list.length; i++) {
                    var it = list[i];
                    if (!it) {
                        continue;
                    }
                    if (catId !== '*' && !isNewVirtualCat && String(it.genreId) !== catId) {
                        continue;
                    }
                    filtered.push(it);
                }
            }
            if (isNewVirtualCat) {
                filtered.sort(compareItemsByNewestAdded);
            } else if (sortKey === 'title_asc') {
                filtered.sort(compareItemsByNameAsc);
            } else if (sortKey === 'title_desc') {
                filtered.sort(compareItemsByNameDesc);
            } else if (sortKey === 'rating') {
                filtered.sort(compareItemsByRating);
            } else if (sortKey === 'year') {
                filtered.sort(compareItemsByYear);
            }
            if (Array.isArray(allList)) {
                localPaginationCache.listRef = allList;
                localPaginationCache.listLen = list.length;
                localPaginationCache.catId = catId;
                localPaginationCache.query = q;
                localPaginationCache.sortBy = sortKey;
                localPaginationCache.filtered = filtered;
            }
        }
        return filtered.slice(startIdx, startIdx + pageSize);
    }
    function optimizePosterImageUrl(rawUrl, isGridThumb) {
        var resolved = resolveLogoUrl(rawUrl);
        if (!resolved) {
            return '';
        }
        // Downscale giant TMDB full-res posters (original/w1280/w780/w600_and_h900_bestv2) to save Samsung TV GPU RAM
        if (resolved.indexOf('image.tmdb.org/t/p/') !== -1) {
            var targetSize = isGridThumb ? 'w300' : 'w500';
            return resolved.replace(
                /(\/t\/p\/)(original|w1280|w780|w600_and_h900_bestv2|w500|w400|w342)(\/)/i,
                '$1' + targetSize + '$3'
            );
        }
        return resolved;
    }
    function resolveLogoUrl(rawLogo) {
        if (!rawLogo) {
            return '';
        }
        var trimmed = String(rawLogo).trim();
        if (!trimmed) {
            return '';
        }
        if (trimmed.indexOf('http://') === 0 || trimmed.indexOf('https://') === 0 || trimmed.indexOf('data:') === 0 || trimmed.indexOf('blob:') === 0) {
            return trimmed;
        }
        if (trimmed.indexOf('//') === 0) {
            return 'http:' + trimmed;
        }
        var base = getPortalBaseUrl();
        if (!base) {
            return '';
        }
        if (trimmed.charAt(0) === '/') {
            return (cachedPortalOrigin || base) + trimmed;
        }
        return base + '/' + trimmed;
    }

    function isLocalProxyTargetUrl(url) {
        var s = String(url || '');
        if (!s) {
            return false;
        }
        if (s.indexOf(PROXY_URL) === 0 || s.indexOf(FALLBACK_PROXY_URL) === 0) {
            return true;
        }
        if (typeof api !== 'undefined' && api && api.proxyUrl && s.indexOf(api.proxyUrl) === 0) {
            return true;
        }
        return /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)/i.test(s);
    }
    function showServiceBanner(msg, opts) {
        if (!serviceBannerEl) {
            return;
        }
        if (serviceBannerAutoHideTimer) {
            clearTimeout(serviceBannerAutoHideTimer);
            serviceBannerAutoHideTimer = null;
        }
        var isProxyWarn = Boolean(msg && String(msg).indexOf('Local proxy service') !== -1);
        if (typeof window !== 'undefined' && window.__tizenSimTelemetry && isProxyWarn) {
            serviceBannerEl.classList.remove('visible');
            return;
        }
        if (isProxyWarn && isPlaybackHealthy && !uiVisible && document.body && document.body.classList && document.body.classList.contains('playing-live')) {
            serviceBannerEl.classList.remove('visible');
            scheduleSilentProxyRecovery();
            return;
        }
        if (msg) {
            serviceBannerEl.textContent = msg;
            serviceBannerEl.classList.add('visible');
            var autoHideMs = (opts && typeof opts.autoHideMs === 'number') ? opts.autoHideMs : 7000;
            if (autoHideMs > 0) {
                serviceBannerAutoHideTimer = setTimeout(function() {
                    serviceBannerAutoHideTimer = null;
                    if (serviceBannerEl) {
                        serviceBannerEl.classList.remove('visible');
                    }
                }, autoHideMs);
            }
        } else {
            serviceBannerEl.classList.remove('visible');
        }
    }
