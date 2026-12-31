    function isEmeAvailableForShaka() {
        return typeof navigator !== 'undefined' &&
            typeof navigator.requestMediaKeySystemAccess === 'function' &&
            typeof window !== 'undefined' &&
            ('MediaKeys' in window);
    }

    function probeKeySystemSupport(keySystemNames) {
        if (!isEmeAvailableForShaka()) {
            return Promise.resolve(false);
        }
        var cencConfigs = [{
            initDataTypes: ['cenc'],
            videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.4D401F"' }],
            audioCapabilities: [{ contentType: 'audio/mp4; codecs="mp4a.40.2"' }]
        }, {
            initDataTypes: ['cenc'],
            videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }]
        }];
        var clearKeyConfigs = [{
            initDataTypes: ['cenc', 'keyids', 'webm'],
            videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.4D401F"' }],
            audioCapabilities: [{ contentType: 'audio/mp4; codecs="mp4a.40.2"' }]
        }];
        var idx = 0;
        function tryNext() {
            if (idx >= keySystemNames.length) {
                return Promise.resolve(false);
            }
            var ks = keySystemNames[idx++];
            var cfgs = (String(ks).indexOf('clearkey') !== -1) ? clearKeyConfigs : cencConfigs;
            return navigator.requestMediaKeySystemAccess(ks, cfgs).then(function() {
                return true;
            }).catch(function() {
                return tryNext();
            });
        }
        return tryNext();
    }

    function isHlsManifestUrlLike(urlStr) {
        var raw = String(urlStr || '').toLowerCase();
        return /\.m3u8(?:$|[?#])/i.test(raw) ||
            /[?&](?:output|type|extension|format)=m3u8(?:&|$)/i.test(raw);
    }

    function detectShakaMimeTypeHint(urlStr, item) {
        var u = String(urlStr || '').toLowerCase().split('?')[0].split('#')[0];
        // Shaka detects .mpd and .m3u8 automatically from URL path
        if (/\.mpd$/.test(u) || /\.m3u8$/.test(u)) {
            return undefined;
        }
        if (item && item.mimeType) {
            return item.mimeType;
        }
        if (/\/manifest$/.test(u) || (item && item.manifestType === 'mpd')) {
            return 'application/dash+xml';
        }
        var isHlsHint = typeof isHlsManifestUrlLike === 'function' ?
            isHlsManifestUrlLike(urlStr) :
            (/\.m3u8(?:$|[?#])/i.test(String(urlStr || '')) || /[?&](?:output|type|extension|format)=m3u8(?:&|$)/i.test(String(urlStr || '')));
        if (isHlsHint || (item && item.manifestType === 'hls')) {
            return 'application/vnd.apple.mpegurl';
        }
        if (/\.ts$/.test(u)) {
            return 'video/mp2t';
        }
        if (/\.mp4$/.test(u)) {
            return 'video/mp4';
        }
        return undefined;
    }

    function isDashOrShakaDrmStream(streamUrl, item) {
        if (item && (item._preferAvPlayLegacyDrm || item._forceAvPlay)) {
            return false;
        }
        var cleanUrl = String(streamUrl || '').toLowerCase();
        var isDashUrl = /\.mpd(?:$|[?#])/i.test(cleanUrl) ||
            /\/manifest(?:\.mpd)?(?:$|[?#])/i.test(cleanUrl) ||
            Boolean(item && (item.mimeType === 'application/dash+xml' || item.manifestType === 'mpd'));
        var isHlsUrlMatch = typeof isHlsManifestUrlLike === 'function' ?
            isHlsManifestUrlLike(cleanUrl) :
            (/\.m3u8(?:$|[?#])/i.test(cleanUrl) || /[?&](?:output|type|extension|format)=m3u8(?:&|$)/i.test(cleanUrl));
        var isHlsUrl = isHlsUrlMatch ||
            Boolean(item && (item.mimeType === 'application/vnd.apple.mpegurl' || item.manifestType === 'hls'));
        var drmType = item && item.drmType ? String(item.drmType).toLowerCase() : '';
        var hasClearKeys = Boolean(item && ((item.clearKeys && Object.keys(item.clearKeys).length > 0) || item.clearKeyPair || item.clearKeyJwk));
        if (drmType === 'clearkey' || hasClearKeys) {
            return true;
        }
        if (isDashUrl) {
            return true;
        }
        if (drmType === 'playready' || drmType === 'widevine') {
            return isEmeAvailableForShaka();
        }
        if (isHlsUrl) {
            // On Samsung Tizen TVs, native AVPlay plays standard non-DRM HLS (.m3u8) directly in hardware:
            // zero JS transmuxing, zero CORS failures, ~1-2s startup instead of ~5s, and zero MSE RAM bloat.
            // Explicit DVR HLS streams (index-dvr.m3u8, /timeshift/, dvr=true) route to Shaka for sliding-window stability.
            var isDvrHls = (typeof isLikelyDvrLiveStream === 'function') && isLikelyDvrLiveStream(streamUrl, item);
            if (typeof webapis !== 'undefined' && webapis.avplay && !(item && item._preferShakaHls) && !isDvrHls) {
                return false;
            }
            return true;
        }
        return false;
    }

    function isDashPlaylistItem(item) {
        if (!item || typeof item !== 'object') {
            return false;
        }
        var mType = item.manifestType ? String(item.manifestType).toLowerCase() : '';
        var mime = item.mimeType ? String(item.mimeType).toLowerCase() : '';
        if (mType === 'mpd' || mime === 'application/dash+xml') {
            return true;
        }
        var rawUrl = '';
        if (item.cmd) {
            rawUrl = String(item.cmd);
        } else if (item.url) {
            rawUrl = String(item.url);
        } else if (Array.isArray(item.cmds) && item.cmds.length > 0 && item.cmds[0]) {
            rawUrl = String(item.cmds[0]);
        }
        var cleanUrl = rawUrl.split('|')[0].replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim().toLowerCase();
        var isHlsLikeItem = typeof isHlsManifestUrlLike === 'function' ?
            isHlsManifestUrlLike(cleanUrl) :
            (/\.m3u8(?:$|[?#])/i.test(cleanUrl) || /[?&](?:output|type|extension|format)=m3u8(?:&|$)/i.test(cleanUrl));
        var isHlsOrTs = isHlsLikeItem || /\.ts(?:$|[?#])/i.test(cleanUrl) ||
            /[?&](?:output|type|extension|format)=(?:ts|mpegts)(?:&|$)/i.test(cleanUrl) ||
            mType === 'hls' || mime === 'application/vnd.apple.mpegurl';
        if (/\.mpd(?:$|[?#])/i.test(cleanUrl)) {
            return true;
        }
        if (/\/manifest(?:\.mpd)?(?:$|[?#])/i.test(cleanUrl) && !isHlsOrTs) {
            return true;
        }
        var drmType = item.drmType ? String(item.drmType).toLowerCase() : '';
        var hasClearKeys = Boolean((item.clearKeys && Object.keys(item.clearKeys).length > 0) || item.clearKeyPair || item.clearKeyJwk);
        if ((drmType === 'clearkey' || drmType === 'widevine' || drmType === 'playready' || hasClearKeys) && !isHlsOrTs) {
            return true;
        }
        return false;
    }

    function shouldShowDashQualityToolButton() {
        var selItem = currentItems[itemIdx] || null;
        if (selItem && isDashPlaylistItem(selItem)) {
            return true;
        }
        if (activePlaybackBackend === 'shaka' && currentPlayingItem) {
            return true;
        }
        if (activePlaybackBackend === 'avplay' && currentPlayingItem) {
            return true;
        }
        return false;
    }

    function pickBestShakaVariantForHeight(vars, targetHeight) {
        if (!Array.isArray(vars) || vars.length === 0 || !targetHeight || targetHeight <= 0) {
            return null;
        }
        var exactMatch = null;
        var highestUnder = null;
        var lowestOver = null;
        for (var i = 0; i < vars.length; i++) {
            var v = vars[i];
            if (!v) {
                continue;
            }
            var vh = Number(v.height) || 0;
            var vbw = Number(v.bandwidth) || 0;
            if (vh === targetHeight) {
                if (!exactMatch || vbw > (Number(exactMatch.bandwidth) || 0)) {
                    exactMatch = v;
                }
            } else if (vh > 0 && vh < targetHeight) {
                var underH = highestUnder ? (Number(highestUnder.height) || 0) : 0;
                var underBw = highestUnder ? (Number(highestUnder.bandwidth) || 0) : 0;
                if (!highestUnder || vh > underH || (vh === underH && vbw > underBw)) {
                    highestUnder = v;
                }
            } else if (vh > targetHeight) {
                var overH = lowestOver ? (Number(lowestOver.height) || 0) : 0;
                var overBw = lowestOver ? (Number(lowestOver.bandwidth) || 0) : 0;
                if (!lowestOver || vh < overH || (vh === overH && vbw > overBw)) {
                    lowestOver = v;
                }
            }
        }
        return exactMatch || highestUnder || lowestOver || null;
    }

    function mergeHeadersCI(baseObj, overrideObj) {
        var out = {};
        var lowToKey = {};
        function ingest(src) {
            if (!src || typeof src !== 'object') {
                return;
            }
            var keys = Object.keys(src);
            for (var i = 0; i < keys.length; i++) {
                var k = String(keys[i] || '').trim();
                var v = String(src[k] !== undefined && src[k] !== null ? src[k] : '').trim();
                if (!k || !v) {
                    continue;
                }
                var low = k.toLowerCase();
                if (lowToKey[low] && lowToKey[low] !== k) {
                    delete out[lowToKey[low]];
                }
                lowToKey[low] = k;
                out[k] = v;
            }
        }
        ingest(baseObj);
        ingest(overrideObj);
        return out;
    }

    function needsProxyForHeaders(headersObj) {
        if (!headersObj || typeof headersObj !== 'object') {
            return false;
        }
        var keys = Object.keys(headersObj);
        for (var i = 0; i < keys.length; i++) {
            var low = String(keys[i] || '').toLowerCase();
            var val = String(headersObj[keys[i]] || '').trim();
            if (!val) {
                continue;
            }
            if (low === 'user-agent' || low === 'referer' || low === 'referrer' || low === 'origin' || low === 'cookie') {
                return true;
            }
        }
        return false;
    }

    function needsAvPlayHeaderProxy(effHdrs, item) {
        // AVPlay supports USER_AGENT and COOKIE natively via setStreamingProperty,
        // so only Referer, Origin, or custom headers require routing through /stream proxy.
        if (effHdrs && (sanitizeHeaderString(effHdrs.httpReferer) || sanitizeHeaderString(effHdrs.origin))) {
            return true;
        }
        if (item && item.streamHeaders && typeof item.streamHeaders === 'object') {
            var keys = Object.keys(item.streamHeaders);
            for (var i = 0; i < keys.length; i++) {
                var low = String(keys[i] || '').toLowerCase();
                var val = String(item.streamHeaders[keys[i]] || '').trim();
                if (!val) {
                    continue;
                }
                if (low === 'referer' || low === 'referrer' || low === 'origin' || low === 'authorization') {
                    return true;
                }
            }
        }
        return false;
    }

    function isCorsSafeLicenseHeader(headerName) {
        var low = String(headerName || '').toLowerCase();
        return low === 'x-axdrm-message' || low === 'soapaction' || low === 'content-type' || low === 'authorization';
    }

    function needsProxyForLicenseHeaders(headersObj, customData) {
        if (customData) {
            return true;
        }
        if (!headersObj || typeof headersObj !== 'object') {
            return false;
        }
        var keys = Object.keys(headersObj);
        for (var i = 0; i < keys.length; i++) {
            if (!isCorsSafeLicenseHeader(keys[i])) {
                return true;
            }
        }
        return false;
    }

    function isTransientShakaBlip(code, httpStatus) {
        if (code === 1002 || code === 1003) {
            return true;
        }
        if (code === 1001) {
            if (!httpStatus) {
                return true;
            }
            return (httpStatus >= 500 && httpStatus !== 511) || httpStatus === 429 || httpStatus === 408;
        }
        return false;
    }

    function isShakaRenderingFrames() {
        return Boolean(
            shakaVideoEl &&
            !shakaVideoEl.paused &&
            !shakaVideoEl.ended &&
            shakaVideoEl.readyState >= 3 &&
            shakaVideoEl.currentTime > 0
        );
    }

    function computeSafeAbrCeiling(currentHeight) {
        if (!currentHeight || currentHeight > 720) {
            return 720;
        }
        if (currentHeight > 576) {
            return 576;
        }
        if (currentHeight > 480) {
            return 480;
        }
        return 360;
    }

    function selectShakaVideoQuality(targetHeight) {
        var hNum = Number(targetHeight) || 0;
        shakaManualHeightPref = hNum > 0 ? hNum : 0;
        safeSetStorage('cfg_shaka_max_height', String(shakaManualHeightPref));
        lastQuickActionSig = '';
        syncQuickActionVisibility();
        if (!shakaInstance) {
            showToast('Video Quality: ' + (shakaManualHeightPref > 0 ? (shakaManualHeightPref + 'p Target') : 'Auto ABR'));
            return;
        }
        try {
            if (shakaManualHeightPref <= 0) {
                var curUrl = (currentPlayingItem && currentPlayingItem.cmd) ? String(currentPlayingItem.cmd).split('|')[0] : '';
                var hasDrm = Boolean(currentPlayingItem && (currentPlayingItem.drmType || (currentPlayingItem.clearKeys && Object.keys(currentPlayingItem.clearKeys).length > 0) || currentPlayingItem.clearKeyPair || currentPlayingItem.clearKeyJwk));
                var autoCap = (curUrl && shakaSafeMaxHeightByUrl[curUrl]) || (hasDrm ? 1080 : 1080);
                shakaBaseMaxHeight = autoCap;
                shakaMiniPipAbrCapped = false;
                var effAutoCap = (typeof computeShakaMiniPipEffectiveMaxHeight === 'function' && document.body && document.body.classList.contains('guide-pip-active')) ?
                    computeShakaMiniPipEffectiveMaxHeight(autoCap, true) : autoCap;
                shakaInstance.configure({
                    abr: {
                        enabled: true,
                        restrictions: { maxHeight: effAutoCap }
                    }
                });
                if (effAutoCap !== autoCap) {
                    shakaMiniPipAbrCapped = true;
                }
                updateOsdStreamTelemetry();
                showOSD(formatOsdTitle(currentPlayingItem), 'Quality: Auto ABR');
                showToast('Quality: Auto (Adaptive Bitrate)');
            } else {
                var vars = shakaInstance.getVariantTracks ? shakaInstance.getVariantTracks() : [];
                var bestMatch = pickBestShakaVariantForHeight(vars, shakaManualHeightPref);
                var lockCapHeight = (bestMatch && Number(bestMatch.height) > shakaManualHeightPref) ? Number(bestMatch.height) : shakaManualHeightPref;
                shakaBaseMaxHeight = lockCapHeight;
                shakaMiniPipAbrCapped = false;
                shakaInstance.configure({
                    abr: {
                        enabled: false,
                        restrictions: { maxHeight: lockCapHeight }
                    }
                });
                if (bestMatch && typeof shakaInstance.selectVariantTrack === 'function') {
                    shakaInstance.selectVariantTrack(bestMatch, true);
                }
                updateOsdStreamTelemetry();
                showOSD(formatOsdTitle(currentPlayingItem), 'Quality: ' + shakaManualHeightPref + 'p');
                showToast('Quality Locked: ' + shakaManualHeightPref + 'p');
            }
        } catch (eQual) {}
    }

    function unwrapDashProxyUrl(u) {
        if (!u) {
            return u;
        }
        var s = String(u);
        if (s.indexOf('/dash-proxy?') === -1) {
            return s;
        }
        var m = s.match(/[?&]url=([^&]+)/i);
        if (m && m[1]) {
            try {
                return decodeURIComponent(m[1]);
            } catch (eDec) {
                return m[1];
            }
        }
        return s;
    }

    function buildDashProxyTargetUrl(targetUri, headersObj) {
        if (!targetUri || !/^https?:\/\//i.test(targetUri)) {
            return targetUri;
        }
        var cleanUri = unwrapDashProxyUrl(targetUri);
        var proxied = api.proxyUrl + '/dash-proxy?url=' + encodeURIComponent(cleanUri);
        var merged = headersObj && typeof headersObj === 'object' ? extendObj(headersObj, null) : {};
        var effHdrs = resolveEffectivePortalHeaders(getActiveProfile(), null);
        if (effHdrs.userAgent && !merged['User-Agent'] && !merged['user-agent']) {
            merged['User-Agent'] = effHdrs.userAgent;
        }
        if (effHdrs.httpReferer && !merged.Referer && !merged.referer) {
            merged.Referer = effHdrs.httpReferer;
        }
        if (effHdrs.origin && !merged.Origin && !merged.origin) { merged.Origin = effHdrs.origin; }
        if (Object.keys(merged).length > 0) {
            try {
                proxied += '&hdrs=' + encodeURIComponent(JSON.stringify(merged));
            } catch (eHdrSer) {}
        }
        return proxied;
    }

    function buildShakaDrmConfiguration(item, useDashProxy) {
        var cfg = {
            clearKeys: {},
            servers: {},
            parseInbandPsshEnabled: true,
            retryParameters: {
                maxAttempts: 2,
                baseDelay: 400,
                backoffFactor: 2,
                fuzzFactor: 0.5,
                timeout: 8000
            }
        };
        if (!item) {
            return cfg;
        }
        var drmType = String(item.drmType || '').toLowerCase();
        var licUrl = item.drmLicenseUrl || '';
        if (licUrl && useDashProxy) {
            var mergedLicHdrs = mergeHeadersCI(item.streamHeaders, item.drmHeaders);
            licUrl = buildDashProxyTargetUrl(licUrl, Object.keys(mergedLicHdrs).length > 0 ? mergedLicHdrs : null);
        }
        if (drmType === 'clearkey' || (item.clearKeys && Object.keys(item.clearKeys).length > 0) || item.clearKeyPair || item.clearKeyJwk) {
            cfg.preferredKeySystems = ['org.w3.clearkey'];
            if (item.clearKeys && Object.keys(item.clearKeys).length > 0) {
                var ckKeys = Object.keys(item.clearKeys);
                for (var cki = 0; cki < ckKeys.length; cki++) {
                    var rawCkKid = ckKeys[cki];
                    var normCkKid = coerceClearKeyTokenToHex(rawCkKid);
                    var normCkVal = coerceClearKeyTokenToHex(item.clearKeys[rawCkKid]);
                    if (normCkKid && normCkVal) {
                        cfg.clearKeys[normCkKid] = normCkVal;
                    }
                }
                if (Object.keys(cfg.clearKeys).length > 0) {
                    return cfg;
                }
            }
            if (item.clearKeyPair) {
                var p = String(item.clearKeyPair).split(':');
                var k1 = coerceClearKeyTokenToHex(p[0]);
                var k2 = coerceClearKeyTokenToHex(p[1]);
                if (k1 && k2) {
                    cfg.clearKeys[k1] = k2;
                    return cfg;
                }
            }
            if (item.clearKeyJwk) {
                try {
                    var jwkObj = (typeof item.clearKeyJwk === 'string') ? JSON.parse(item.clearKeyJwk) : item.clearKeyJwk;
                    if (jwkObj && Array.isArray(jwkObj.keys)) {
                        for (var ji = 0; ji < jwkObj.keys.length; ji++) {
                            var jk = jwkObj.keys[ji];
                            if (jk && jk.kid && jk.k) {
                                var jKidHex = coerceClearKeyTokenToHex(jk.kid);
                                var jKeyHex = coerceClearKeyTokenToHex(jk.k);
                                if (jKidHex && jKeyHex) {
                                    cfg.clearKeys[jKidHex] = jKeyHex;
                                }
                            }
                        }
                        if (Object.keys(cfg.clearKeys).length > 0) {
                            return cfg;
                        }
                    }
                } catch (eCkJwk) {}
            }
            if (licUrl) {
                cfg.servers['org.w3.clearkey'] = licUrl;
                return cfg;
            }
        }
        if (drmType === 'playready' && licUrl) {
            cfg.servers['com.microsoft.playready'] = licUrl;
            cfg.servers['com.microsoft.playready.recommendation'] = licUrl;
            cfg.servers['com.microsoft.playready.recommendation.3000'] = licUrl;
            cfg.servers['com.microsoft.playready.hardware'] = licUrl;
            cfg.preferredKeySystems = [
                'com.microsoft.playready.recommendation',
                'com.microsoft.playready',
                'com.microsoft.playready.hardware'
            ];
            return cfg;
        }
        if (drmType === 'widevine' && licUrl) {
            cfg.servers['com.widevine.alpha'] = licUrl;
            cfg.preferredKeySystems = ['com.widevine.alpha'];
            if (item.drmServerCert && typeof item.drmServerCert === 'string') {
                try {
                    var certB64 = item.drmServerCert.trim().replace(/^["']|["']$/g, '').replace(/-/g, '+').replace(/_/g, '/');
                    while (certB64.length % 4 !== 0) {
                        certB64 += '=';
                    }
                    var atobCert = (typeof window !== 'undefined' && typeof window.atob === 'function') ?
                        window.atob :
                        (typeof atob === 'function' ? atob : null);
                    if (atobCert && certB64) {
                        var certBin = atobCert(certB64);
                        if (certBin && certBin.length > 0) {
                            var certBytes = new Uint8Array(certBin.length);
                            for (var cbIdx = 0; cbIdx < certBin.length; cbIdx++) {
                                certBytes[cbIdx] = certBin.charCodeAt(cbIdx) & 0xff;
                            }
                            cfg.advanced = {
                                'com.widevine.alpha': {
                                    serverCertificate: certBytes
                                }
                            };
                        }
                    }
                } catch (eCert) {}
            }
            return cfg;
        }
        return cfg;
    }

    function prefetchClearKeyLicenseForItem(item, effectiveLicenseHeaders, useLicenseProxy) {
        var emptyRes = { keys: null, isDummy: false };
        if (!item || typeof fetch !== 'function') {
            return Promise.resolve(emptyRes);
        }
        var drmTypeLow = String(item.drmType || '').toLowerCase();
        var licUrl = String(item.drmLicenseUrl || '').trim();
        if (drmTypeLow !== 'clearkey' || !licUrl || !/^https?:\/\//i.test(licUrl)) {
            return Promise.resolve(emptyRes);
        }
        if ((item.clearKeys && Object.keys(item.clearKeys).length > 0) || item.clearKeyPair || item.clearKeyJwk) {
            return Promise.resolve(emptyRes);
        }
        var nowTs = Date.now();
        if (item._prefetchedClearKeys && item._prefetchedClearKeysAt && (nowTs - item._prefetchedClearKeysAt) < 120000) {
            return Promise.resolve({ keys: extendObj(item._prefetchedClearKeys, null), isDummy: false });
        }
        if (item._prefetchedClearKeyDummy && item._prefetchedClearKeysAt && (nowTs - item._prefetchedClearKeysAt) < 120000) {
            return Promise.resolve({ keys: null, isDummy: true });
        }
        if (item._prefetchedClearKeyMissAt && (nowTs - item._prefetchedClearKeyMissAt) < 120000) {
            return Promise.resolve(emptyRes);
        }
        var licMerged = mergeHeadersCI(effectiveLicenseHeaders || null, item.drmHeaders || null);
        var fetchTarget = (useLicenseProxy && api && api.proxyUrl) ?
            buildDashProxyTargetUrl(licUrl, Object.keys(licMerged).length > 0 ? licMerged : null) :
            licUrl;

        function timedFetchText(method, bodyStr) {
            var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
            var toId = null;
            var opts = { method: method };
            if (ctrl) {
                opts.signal = ctrl.signal;
            }
            if (bodyStr) {
                opts.headers = { 'Content-Type': 'application/json' };
                opts.body = bodyStr;
            }
            var fetchP = fetch(fetchTarget, opts).then(function(r) {
                if (!r || !r.ok) {
                    return { ok: false, status: r ? r.status : 0, text: '' };
                }
                return r.text().then(function(txt) {
                    return { ok: true, status: r.status, text: txt || '' };
                });
            }).catch(function() {
                return { ok: false, status: 0, text: '' };
            });
            var timeoutP = new Promise(function(resolve) {
                toId = setTimeout(function() {
                    if (ctrl) {
                        try { ctrl.abort(); } catch (eAb) {}
                    }
                    resolve({ ok: false, status: 0, text: '' });
                }, 2500);
            });
            return Promise.race([fetchP, timeoutP]).then(function(res) {
                if (toId) {
                    clearTimeout(toId);
                }
                return res;
            });
        }

        return timedFetchText('GET', null).then(function(getRes) {
            if (getRes && getRes.ok && getRes.text) {
                var parsedGet = extractClearKeyMapFromLicenseText(getRes.text);
                if (parsedGet.keys || parsedGet.isDummy) {
                    return parsedGet;
                }
            }
            if (!getRes || !getRes.ok || !getRes.text) {
                return timedFetchText('POST', '{"kids":[],"type":"temporary"}').then(function(postRes) {
                    if (postRes && postRes.ok && postRes.text) {
                        return extractClearKeyMapFromLicenseText(postRes.text);
                    }
                    return emptyRes;
                });
            }
            return emptyRes;
        }).then(function(finalCk) {
            if (finalCk && finalCk.keys && Object.keys(finalCk.keys).length > 0) {
                item._prefetchedClearKeys = extendObj(finalCk.keys, null);
                item._prefetchedClearKeyDummy = false;
                item._prefetchedClearKeyMissAt = 0;
                item._prefetchedClearKeysAt = Date.now();
                return { keys: extendObj(finalCk.keys, null), isDummy: false };
            }
            if (finalCk && finalCk.isDummy) {
                item._prefetchedClearKeys = null;
                item._prefetchedClearKeyDummy = true;
                item._prefetchedClearKeyMissAt = 0;
                item._prefetchedClearKeysAt = Date.now();
                return { keys: null, isDummy: true };
            }
            item._prefetchedClearKeyMissAt = Date.now();
            return emptyRes;
        }).catch(function() {
            item._prefetchedClearKeyMissAt = Date.now();
            return emptyRes;
        });
    }

    function extractShakaCuePlainText(cue) {
        if (!cue) {
            return '';
        }
        if (cue.lineBreak) {
            return '\n';
        }
        if (Array.isArray(cue.nestedCues) && cue.nestedCues.length > 0) {
            var nestedParts = [];
            for (var i = 0; i < cue.nestedCues.length; i++) {
                var childTxt = extractShakaCuePlainText(cue.nestedCues[i]);
                if (childTxt) {
                    nestedParts.push(childTxt);
                }
            }
            return nestedParts.join('').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n');
        }
        return String(cue.payload || '').replace(/\r\n?/g, '\n');
    }

    function cleanShakaSubtitleText(raw) {
        return String(raw || '')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/\{[^}]*\}/g, '')
            .replace(/<[^>]+>/g, '')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n[ \t]+/g, '\n')
            .trim();
    }

    function createVortixShakaTextDisplayer(videoEl) {
        var cues = [];
        var visible = Boolean(subtitlesEnabled);
        var destroyed = false;
        var lastRendered = '';
        var pollTimer = null;

        function disableNativeVideoTextTracks() {
            if (!videoEl || !videoEl.textTracks || videoEl.textTracks.length === 0) {
                return;
            }
            try {
                for (var i = 0; i < videoEl.textTracks.length; i++) {
                    if (videoEl.textTracks[i] && videoEl.textTracks[i].mode !== 'disabled') {
                        videoEl.textTracks[i].mode = 'disabled';
                    }
                }
            } catch (eDisNative) {}
        }

        function renderAtCurrentTime() {
            disableNativeVideoTextTracks();
            if (destroyed || !visible || !subtitlesEnabled || !videoEl) {
                if (lastRendered !== '') {
                    lastRendered = '';
                    clearSubtitleBox();
                }
                return;
            }
            var curSec = Number(videoEl.currentTime || 0) - ((Number(subtitleDelayMs) || 0) / 1000);
            var activeLines = [];
            for (var i = 0; i < cues.length; i++) {
                var c = cues[i];
                if (!c) { continue; }
                if (curSec >= c.startTime && curSec < c.endTime) {
                    if (c.text && activeLines.indexOf(c.text) === -1) {
                        activeLines.push(c.text);
                    }
                }
            }
            var joined = activeLines.join('\n').trim();
            if (joined !== lastRendered) {
                lastRendered = joined;
                if (joined) {
                    showSubtitleCueNow(joined, 0);
                } else {
                    clearSubtitleBox();
                }
            }
        }

        function onMediaTick() {
            if (!destroyed) {
                renderAtCurrentTime();
            }
        }

        if (videoEl && typeof videoEl.addEventListener === 'function') {
            videoEl.addEventListener('timeupdate', onMediaTick);
            videoEl.addEventListener('seeking', onMediaTick);
            videoEl.addEventListener('seeked', onMediaTick);
            videoEl.addEventListener('ended', onMediaTick);
        }
        pollTimer = setInterval(function() {
            if (!destroyed && visible && subtitlesEnabled && videoEl && !videoEl.paused && cues.length > 0) {
                renderAtCurrentTime();
            }
        }, 250);

        var displayer = {
            append: function(newCues) {
                if (destroyed || !Array.isArray(newCues) || newCues.length === 0) {
                    return;
                }
                for (var i = 0; i < newCues.length; i++) {
                    var nc = newCues[i];
                    if (!nc || typeof nc.startTime !== 'number' || typeof nc.endTime !== 'number' || nc.endTime <= nc.startTime) {
                        continue;
                    }
                    var cleaned = cleanShakaSubtitleText(extractShakaCuePlainText(nc));
                    if (!cleaned) {
                        continue;
                    }
                    var duplicate = false;
                    for (var j = cues.length - 1; j >= 0 && j >= cues.length - 40; j--) {
                        if (cues[j].startTime === nc.startTime && cues[j].endTime === nc.endTime && cues[j].text === cleaned) {
                            duplicate = true;
                            break;
                        }
                    }
                    if (!duplicate) {
                        cues.push({
                            startTime: nc.startTime,
                            endTime: nc.endTime,
                            text: cleaned
                        });
                    }
                }
                if (cues.length > 800 && videoEl) {
                    var pruneBefore = Number(videoEl.currentTime || 0) - 120;
                    var kept = [];
                    for (var k = 0; k < cues.length; k++) {
                        if (cues[k].endTime >= pruneBefore) {
                            kept.push(cues[k]);
                        }
                    }
                    cues = kept;
                }
                renderAtCurrentTime();
            },
            remove: function(startTime, endTime) {
                if (destroyed) {
                    return false;
                }
                var remaining = [];
                for (var i = 0; i < cues.length; i++) {
                    var c = cues[i];
                    if (c.startTime < startTime || c.endTime > endTime) {
                        remaining.push(c);
                    }
                }
                cues = remaining;
                renderAtCurrentTime();
                return true;
            },
            isTextVisible: function() {
                return Boolean(!destroyed && visible && subtitlesEnabled);
            },
            setTextVisibility: function(on) {
                visible = Boolean(on);
                if (!visible) {
                    lastRendered = '';
                    clearSubtitleBox();
                } else {
                    renderAtCurrentTime();
                }
            },
            configure: function() {},
            setTextLanguage: function() {},
            clear: function() {
                cues = [];
                lastRendered = '';
                clearSubtitleBox();
            },
            resetCues: function() {
                cues = [];
                lastRendered = '';
                clearSubtitleBox();
            },
            refresh: function() {
                renderAtCurrentTime();
            },
            destroy: function() {
                destroyed = true;
                visible = false;
                cues = [];
                lastRendered = '';
                if (pollTimer) {
                    clearInterval(pollTimer);
                    pollTimer = null;
                }
                if (videoEl && typeof videoEl.removeEventListener === 'function') {
                    videoEl.removeEventListener('timeupdate', onMediaTick);
                    videoEl.removeEventListener('seeking', onMediaTick);
                    videoEl.removeEventListener('seeked', onMediaTick);
                    videoEl.removeEventListener('ended', onMediaTick);
                }
                if (shakaActiveTextDisplayer === displayer) {
                    shakaActiveTextDisplayer = null;
                }
                clearSubtitleBox();
                return Promise.resolve();
            }
        };

        shakaActiveTextDisplayer = displayer;
        disableNativeVideoTextTracks();
        return displayer;
    }

    function bindActiveShakaSubtitleTrack() {
        if (shakaActiveTextDisplayer) {
            try {
                if (shakaVideoEl && shakaVideoEl.textTracks) {
                    for (var d = 0; d < shakaVideoEl.textTracks.length; d++) {
                        if (shakaVideoEl.textTracks[d] && shakaVideoEl.textTracks[d].mode !== 'disabled') {
                            shakaVideoEl.textTracks[d].mode = 'disabled';
                        }
                    }
                }
                if (typeof shakaActiveTextDisplayer.setTextVisibility === 'function') {
                    shakaActiveTextDisplayer.setTextVisibility(Boolean(subtitlesEnabled));
                }
            } catch (eSyncCustom) {}
            return;
        }
        unbindShakaCueListener();
        if (!shakaVideoEl || !shakaVideoEl.textTracks || !subtitlesEnabled) {
            return;
        }
        try {
            var boundAny = false;
            var createShakaCueChangeHandler = function(trackRef) {
                return function() {
                    try {
                        var activeCues = trackRef.activeCues;
                        if (!activeCues || activeCues.length === 0) {
                            clearSubtitleBox();
                            return;
                        }
                        var lines = [];
                        for (var c = 0; c < activeCues.length; c++) {
                            if (activeCues[c] && activeCues[c].text) {
                                var cueStr = String(activeCues[c].text);
                                if (lines.indexOf(cueStr) === -1) {
                                    lines.push(cueStr);
                                }
                            }
                        }
                        if (lines.length > 0) {
                            renderSubtitleCue(lines.join('\n'), 6000);
                        } else {
                            clearSubtitleBox();
                        }
                    } catch (eCueRead) {}
                };
            };
            for (var i = 0; i < shakaVideoEl.textTracks.length; i++) {
                var tt = shakaVideoEl.textTracks[i];
                if (!boundAny && tt && (tt.mode === 'showing' || tt.mode === 'hidden')) {
                    boundAny = true;
                    tt.mode = 'hidden';
                    shakaCueTrackBound = tt;
                    shakaCueTrackHandler = createShakaCueChangeHandler(tt);
                    tt.addEventListener('cuechange', shakaCueTrackHandler);
                } else if (tt && tt.mode === 'showing') {
                    tt.mode = 'disabled';
                }
            }
        } catch (eBindCue) {}
    }

    function isLikely4kContent(item, streamUrl) {
        var combined = ((item && item.name ? String(item.name) : '') + ' ' +
            (item && item.quality ? String(item.quality) : '') + ' ' +
            String(streamUrl || '')).toUpperCase();
        return /(?:^|[\s\[\(\|_\-\/\.])(4K|UHD|2160P|3840P|3840X2160)(?:$|[\s\]\)\|_\-\/\.])/.test(combined);
    }

    function computeShakaMemorySafeBufferConfig(isVodOrCatchup, bufferMode, isHls, vodBufferSize) {
        var mode = String(bufferMode || 'fast').toLowerCase();
        if (isVodOrCatchup) {
            var resolvedVodBuf = vodBufferSize;
            if (resolvedVodBuf === undefined && typeof getPreferredVodBufferSize === 'function') {
                resolvedVodBuf = getPreferredVodBufferSize();
            }
            var vKey = String(resolvedVodBuf || 'balanced').trim().toLowerCase();
            if (vKey === 'fast' || vKey === 'low' || vKey === '5' || vKey === '5s') {
                return {
                    bufferingGoal: 8,
                    rebufferingGoal: 1.5,
                    bufferBehind: 6,
                    evictionGoal: 4,
                    segmentPrefetchLimit: 1
                };
            }
            if (vKey === 'stable' || vKey === 'high' || vKey === '15' || vKey === '15s') {
                return {
                    bufferingGoal: 22,
                    rebufferingGoal: 3,
                    bufferBehind: 12,
                    evictionGoal: 4,
                    segmentPrefetchLimit: 1
                };
            }
            if (vKey === 'max' || vKey === 'maximum' || vKey === '20' || vKey === '20s') {
                return {
                    bufferingGoal: 30,
                    rebufferingGoal: 4,
                    bufferBehind: 14,
                    evictionGoal: 4,
                    segmentPrefetchLimit: 1
                };
            }
            return {
                bufferingGoal: 14,
                rebufferingGoal: 2,
                bufferBehind: 10,
                evictionGoal: 4,
                segmentPrefetchLimit: 1
            };
        }
        var liveGoal = mode === 'stable' ? 10 : (mode === 'balanced' ? 8 : 6);
        return {
            bufferingGoal: liveGoal,
            rebufferingGoal: isHls ? 1 : 2,
            bufferBehind: 6,
            evictionGoal: 4,
            segmentPrefetchLimit: 1
        };
    }

    function computeInitialShakaBandwidthEstimate(isLegacyTizen4, lastDiag, savedMbpsOverride) {
        var measured = 0;
        if (lastDiag && lastDiag.speedMbps !== null && lastDiag.speedMbps !== undefined && isFinite(Number(lastDiag.speedMbps))) {
            measured = Number(lastDiag.speedMbps);
        }
        if (measured <= 0 && savedMbpsOverride !== undefined && savedMbpsOverride !== null && isFinite(Number(savedMbpsOverride))) {
            measured = Number(savedMbpsOverride);
        }
        if (measured <= 0) {
            try {
                var storedSpd = localStorage.getItem('cfg_last_speed_mbps');
                if (storedSpd && isFinite(Number(storedSpd))) {
                    measured = Number(storedSpd);
                }
            } catch (eSpRd) {}
        }
        if (measured >= 8) {
            return Math.max(2500000, Math.min(150000000, Math.round(measured * 800000)));
        }
        return isLegacyTizen4 ? 8000000 : 25000000;
    }

    function playUrlViaShaka(streamUrl, item, activeSession) {
        if (activeSession !== playSessionId) {
            return;
        }
        if (typeof shaka === 'undefined' || !shaka.Player) {
            showOSD(formatOsdTitle(item), 'Shaka Player Not Loaded — Trying AVPlay');
            if (item) {
                item._preferAvPlayLegacyDrm = true;
            }
            playUrl(streamUrl, item, activeSession);
            return;
        }
        if (!shakaPolyfillsInstalled) {
            shaka.polyfill.installAll();
            shakaPolyfillsInstalled = true;
        }
        if (!shaka.Player.isBrowserSupported()) {
            showOSD(formatOsdTitle(item), 'MSE/EME Unsupported — Trying AVPlay');
            if (item) {
                item._preferAvPlayLegacyDrm = true;
            }
            playUrl(streamUrl, item, activeSession);
            return;
        }
        if (!shakaVideoEl) {
            shakaVideoEl = document.getElementById('shaka-video');
        }
        if (!shakaVideoEl) {
            handlePlaybackErrorOrRetry(item, streamUrl, 'SHAKA_NO_VIDEO_EL', activeSession);
            return;
        }

        var checkDrmPromise = Promise.resolve(true);
        var drmTypeLow = item && item.drmType ? String(item.drmType).toLowerCase() : '';
        if (drmTypeLow === 'playready' && item && item.drmLicenseUrl) {
            checkDrmPromise = probeKeySystemSupport([
                'com.microsoft.playready.recommendation',
                'com.microsoft.playready',
                'com.microsoft.playready.hardware'
            ]);
        }
        var effInitShakaHdrs = resolveEffectivePortalHeaders(getActiveProfile(), item);
        var effectiveStreamHeaders = mergeHeadersCI(
            {
                'User-Agent': effInitShakaHdrs.userAgent || '',
                Referer: effInitShakaHdrs.httpReferer || '',
                Origin: effInitShakaHdrs.origin || ''
            },
            item && item.streamHeaders ? item.streamHeaders : null
        );
        var effectiveLicenseHeaders = mergeHeadersCI(
            effectiveStreamHeaders,
            item && item.drmHeaders ? item.drmHeaders : null
        );
        var autoNeedsStreamProxy = needsProxyForHeaders(effectiveStreamHeaders);
        var autoNeedsLicenseProxy = Boolean(
            item && item.drmLicenseUrl && (
                needsProxyForLicenseHeaders(effectiveLicenseHeaders, item.drmCustomData) ||
                needsProxyForHeaders(effectiveLicenseHeaders) ||
                drmTypeLow === 'clearkey'
            )
        );
        if (item && !item._bypassDashProxy) {
            if (autoNeedsStreamProxy && !item._useDashProxy) {
                item._useDashProxy = true;
            }
            if (autoNeedsLicenseProxy && !item._useLicenseProxy) {
                item._useLicenseProxy = true;
            }
        }
        var wantsProxyInitially = Boolean(item && !item._bypassDashProxy && (item._useDashProxy || item._useLicenseProxy));
        var checkProxyPromise = (wantsProxyInitially && !isLocalProxyReachable && item && !item._proxyCheckedOnce && !item._bypassDashProxy) ?
            verifyProxyReachable(4, { silent: true }).then(function(ok) {
                if (ok) { if (item) { item._proxyCheckedOnce = true; } return true; }
                if (typeof wakeLocalService === 'function') { return wakeLocalService({ silent: true }).then(function(wOk) { if (item) { item._proxyCheckedOnce = true; } return Boolean(wOk); }); }
                if (item) { item._proxyCheckedOnce = true; }
                return false;
            }) :
            Promise.resolve(isLocalProxyReachable);

        shakaPlayChain = shakaPlayChain.catch(function() {}).then(function() {
            if (activeSession !== playSessionId) {
                return;
            }
            return Promise.all([checkDrmPromise, checkProxyPromise]).then(function(checks) {
                var playReadyOk = checks[0];
                if (activeSession !== playSessionId) {
                    return;
                }
                if (item && item.drmType && !isEmeAvailableForShaka()) {
                    if (typeof webapis !== 'undefined' && webapis.avplay && !item._preferAvPlayLegacyDrm &&
                        (drmTypeLow === 'playready' || drmTypeLow === 'widevine')) {
                        item._preferAvPlayLegacyDrm = true;
                        playUrl(streamUrl, item, activeSession);
                        return;
                    }
                    hasActivePlaybackError = true;
                    hideVodLoadingVisual();
                    showOSD(formatOsdTitle(item), 'EME DRM Unavailable Here (Use http://localhost or HTTPS)');
                    return;
                }
                if (drmTypeLow === 'playready' && !playReadyOk && (typeof webapis === 'undefined' || !webapis.avplay)) {
                    clearBufferingWatchdog();
                    hasActivePlaybackError = true;
                    hideVodLoadingVisual();
                    showOSD(formatOsdTitle(item), 'PlayReady DRM Requires Samsung Tizen TV or Edge Browser');
                    showToast('🔒 PlayReady CDM unavailable in this desktop browser (Requires Samsung Tizen TV / Edge)');
                    return;
                }

                return teardownShakaPlayerInstance(false).then(function() {
                    if (activeSession !== playSessionId) {
                        return;
                    }
                    closeAvPlaySafely();
                    var avSettleRemaining = avplayLastClosedAt > 0 ? Math.max(0, 60 - (Date.now() - avplayLastClosedAt)) : 0;
                    if (avSettleRemaining > 0) {
                        return new Promise(function(resolve) { setTimeout(resolve, avSettleRemaining); });
                    }
                }).then(function() {
                    if (activeSession !== playSessionId) {
                        return;
                    }
                    activePlaybackBackend = 'shaka';
                    if (avPlayerEl && avPlayerEl.classList) {
                        avPlayerEl.classList.remove('active');
                    }
                    shakaUserPaused = false;
                    shakaLoadStartAt = Date.now();
                    shakaLastActivityAt = shakaLoadStartAt;
                    shakaLastProgressTime = -1;
                    shakaLastProgressAt = shakaLoadStartAt;
                    var shakaVodLastSavedSec = 0;
                    var hasSyncedTracks = false;
                    var isHlsStream = isHlsManifestUrlLike(streamUrl) ||
                        Boolean(item && (item.mimeType === 'application/vnd.apple.mpegurl' || item.manifestType === 'hls'));
                    var hasDrmOrClearKey = Boolean(
                        item && (
                            item.drmType ||
                            (item.clearKeys && Object.keys(item.clearKeys).length > 0) ||
                            item.clearKeyPair ||
                            item.clearKeyJwk
                        )
                    );

                    shakaVideoEl.classList.add('active');
                    if (typeof applyCurrentAspectRatioToPlayers === 'function') {
                        applyCurrentAspectRatioToPlayers();
                    } else if (currentAspect === 'PLAYER_DISPLAY_MODE_FULL_SCREEN') {
                        shakaVideoEl.classList.add('stretch');
                    } else {
                        shakaVideoEl.classList.remove('stretch');
                    }
                    if (typeof syncGuideMiniPipState === 'function') {
                        syncGuideMiniPipState();
                    }
                    shakaVideoEl.playbackRate = currentPlaybackSpeed || 1;
                    shakaVideoEl.muted = Boolean(playerMuted);

                    var localPlayer = new shaka.Player();
                    var shakaInstanceHandled = false;
                    shakaInstance = localPlayer;
                    var useDashProxy = Boolean(
                        isLocalProxyReachable &&
                        (!item || !item._bypassDashProxy) &&
                        item && item._useDashProxy
                    );
                    var useLicenseProxy = Boolean(
                        isLocalProxyReachable &&
                        (!item || !item._bypassDashProxy) &&
                        item && (item._useDashProxy || item._useLicenseProxy)
                    );
                    var prefetchCkPromise = (drmTypeLow === 'clearkey' && item && item.drmLicenseUrl &&
                        !(item.clearKeys && Object.keys(item.clearKeys).length > 0) && !item.clearKeyPair && !item.clearKeyJwk) ?
                        prefetchClearKeyLicenseForItem(item, effectiveLicenseHeaders, useLicenseProxy) :
                        Promise.resolve({ keys: null, isDummy: false });

                    return prefetchCkPromise.then(function(prefetchedCk) {
                    if (activeSession !== playSessionId || shakaInstance !== localPlayer) {
                        return;
                    }
                    if (isHlsStream && prefetchedCk && prefetchedCk.isDummy && typeof webapis !== 'undefined' && webapis.avplay && item && !item._preferAvPlayLegacyDrm) {
                        item._preferAvPlayLegacyDrm = true;
                        teardownShakaPlayerInstance(true).then(function() {
                            if (activeSession === playSessionId) {
                                playUrl(streamUrl, item, activeSession);
                            }
                        });
                        return;
                    }
                    var authQuery = (item && item.authQuery) ||
                        (item && item.streamHeaders ? extractAuthQueryFromHeaders(item.streamHeaders) : '');
                    var runtimeAuthQuery = mergeAuthQueryStrings(authQuery, extractAuthQueryFromUrl(streamUrl));
                    if (typeof startStreamCookieRefreshSession === 'function') { startStreamCookieRefreshSession(streamUrl, item, effectiveStreamHeaders, function(nq) { runtimeAuthQuery = mergeAuthQueryStrings(runtimeAuthQuery, nq); }); }
                    var netEngine = localPlayer.getNetworkingEngine();
                    if (netEngine) {
                        netEngine.registerRequestFilter(function(type, request) {
                            shakaLastActivityAt = Date.now();
                            if (request.uris && request.uris[0]) {
                                request.uris[0] = unwrapDashProxyUrl(request.uris[0]);
                            }
                            function hasReqHeaderCI(hdrObj, targetName) {
                                var lowT = String(targetName || '').toLowerCase();
                                var hKeys = Object.keys(hdrObj || {});
                                for (var hi = 0; hi < hKeys.length; hi++) {
                                    if (hKeys[hi].toLowerCase() === lowT) {
                                        return true;
                                    }
                                }
                                return false;
                            }
                            function setReqHeaderCI(hdrObj, targetName, targetVal) {
                                var lowT = String(targetName || '').toLowerCase();
                                var hKeys = Object.keys(hdrObj || {});
                                for (var hi = 0; hi < hKeys.length; hi++) {
                                    if (hKeys[hi].toLowerCase() === lowT) {
                                        delete hdrObj[hKeys[hi]];
                                    }
                                }
                                hdrObj[targetName] = targetVal;
                            }
                            var isLicense = type === shaka.net.NetworkingEngine.RequestType.LICENSE;
                            if (isLicense) {
                                var licMerged = mergeHeadersCI(effectiveStreamHeaders, item && item.drmHeaders ? item.drmHeaders : null);
                                if (item && item.drmCustomData && !hasReqHeaderCI(licMerged, 'X-Custom-Data')) {
                                    licMerged['X-Custom-Data'] = String(item.drmCustomData);
                                }
                                if (useLicenseProxy && request.uris && request.uris[0]) {
                                    request.uris[0] = buildDashProxyTargetUrl(request.uris[0], Object.keys(licMerged).length > 0 ? licMerged : null);
                                } else if (Object.keys(licMerged).length > 0) {
                                    var dKeys = Object.keys(licMerged);
                                    for (var dk = 0; dk < dKeys.length; dk++) {
                                        var dKey = dKeys[dk];
                                        var lowDk = dKey.toLowerCase();
                                        if (lowDk === 'cookie' || lowDk === 'user-agent' || lowDk === 'referer' || lowDk === 'origin') {
                                            continue;
                                        }
                                        if (!isCorsSafeLicenseHeader(lowDk)) {
                                            continue;
                                        }
                                        if ((lowDk === 'content-type' || lowDk === 'soapaction') && hasReqHeaderCI(request.headers, lowDk)) {
                                            continue;
                                        }
                                        setReqHeaderCI(request.headers, dKey, licMerged[dKey]);
                                    }
                                }
                            } else {
                                if (runtimeAuthQuery && request.uris && request.uris[0]) {
                                    request.uris[0] = withAuthQuery(request.uris[0], runtimeAuthQuery);
                                }
                                if (useDashProxy && request.uris && request.uris[0]) {
                                    request.uris[0] = buildDashProxyTargetUrl(request.uris[0], effectiveStreamHeaders);
                                } else if (item && item.streamHeaders) {
                                    var sKeys = Object.keys(item.streamHeaders);
                                    for (var sk = 0; sk < sKeys.length; sk++) {
                                        var sKey = sKeys[sk];
                                        var lowSk = sKey.toLowerCase();
                                        if (lowSk !== 'cookie' && lowSk !== 'user-agent' && lowSk !== 'referer' && lowSk !== 'origin') {
                                            setReqHeaderCI(request.headers, sKey, item.streamHeaders[sKey]);
                                        }
                                    }
                                }
                            }
                        });
                        netEngine.registerResponseFilter(function(type, response) {
                            shakaLastActivityAt = Date.now();
                            if (response) {
                                var hdrFinal = response.headers && (response.headers['x-final-url'] || response.headers['X-Final-Url']);
                                if (hdrFinal && /^https?:\/\//i.test(String(hdrFinal))) {
                                    response.uri = String(hdrFinal);
                                } else if (response.uri && String(response.uri).indexOf('/dash-proxy?') !== -1) {
                                    response.uri = unwrapDashProxyUrl(response.uri);
                                }
                                if (response.originalUri && String(response.originalUri).indexOf('/dash-proxy?') !== -1) {
                                    response.originalUri = unwrapDashProxyUrl(response.originalUri);
                                }
                                if (type === shaka.net.NetworkingEngine.RequestType.MANIFEST && response.uri) {
                                    var redirAuthQ = extractAuthQueryFromUrl(response.uri);
                                    if (redirAuthQ) {
                                        runtimeAuthQuery = mergeAuthQueryStrings(runtimeAuthQuery, redirAuthQ);
                                    }
                                }
                                if (type === shaka.net.NetworkingEngine.RequestType.LICENSE && drmTypeLow === 'clearkey' && response.data) {
                                    try {
                                        var rawBytes = ArrayBuffer.isView(response.data) ?
                                            new Uint8Array(response.data.buffer, response.data.byteOffset, response.data.byteLength) :
                                            new Uint8Array(response.data);
                                        if (rawBytes.length > 0 && rawBytes.length <= 65536) {
                                            var decStr = '';
                                            if (typeof TextDecoder === 'function') {
                                                decStr = new TextDecoder('utf-8').decode(rawBytes).trim();
                                            } else {
                                                var decChars = [];
                                                for (var dci = 0; dci < rawBytes.length; dci++) {
                                                    decChars.push(String.fromCharCode(rawBytes[dci]));
                                                }
                                                decStr = decChars.join('').trim();
                                            }
                                            var jwkPayload = normalizeClearKeyLicenseJson(decStr);
                                            if (jwkPayload) {
                                                if (typeof TextEncoder === 'function') {
                                                    response.data = new TextEncoder().encode(jwkPayload).buffer;
                                                } else {
                                                    var outArr = new Uint8Array(jwkPayload.length);
                                                    for (var oi = 0; oi < jwkPayload.length; oi++) {
                                                        outArr[oi] = jwkPayload.charCodeAt(oi) & 0xff;
                                                    }
                                                    response.data = outArr.buffer;
                                                }
                                            }
                                        }
                                    } catch (eCkNorm) {}
                                }
                            }
                        });
                    }

                    var shakaMemBufCfg = computeShakaMemorySafeBufferConfig(
                        Boolean(isPlayingVod || isPlayingCatchup),
                        bufferModePref,
                        isHlsStream,
                        getPreferredVodBufferSize()
                    );
                    var drmItemForCfg = item;
                    if (prefetchedCk && prefetchedCk.keys && Object.keys(prefetchedCk.keys).length > 0) {
                        drmItemForCfg = extendObj(item, { clearKeys: prefetchedCk.keys });
                    } else if (isHlsStream && prefetchedCk && prefetchedCk.isDummy) {
                        drmItemForCfg = extendObj(item, { drmType: '', drmLicenseUrl: '' });
                    }
                    var drmCfg = buildShakaDrmConfiguration(drmItemForCfg, useLicenseProxy);
                    var effectiveMaxHeight = (item && item._relaxShakaRestrictions) ?
                        Infinity :
                        (shakaManualHeightPref > 0 ?
                            shakaManualHeightPref :
                            (shakaSafeMaxHeightByUrl[streamUrl] || (hasDrmOrClearKey ? 1080 : 1080)));
                    shakaBaseMaxHeight = effectiveMaxHeight;
                    var isShakaVodTarget = Boolean(isPlayingVod || isPlayingCatchup || (item && (item.isVod || item.isEpisode || item.isCatchup || item.type === 'vod' || item.type === 'series')));
                    var isShakaPipPermitted = (typeof isGuideMiniPipAllowedForCurrentPlayback === 'function')
                        ? isGuideMiniPipAllowedForCurrentPlayback(item, isShakaVodTarget)
                        : Boolean(isGuideMiniPipEnabled() && !isShakaVodTarget);
                    var isShakaOpeningInMiniPip = Boolean(isShakaPipPermitted && uiVisible && !settingsOpen && !epgModalOpen && !multiViewOpen);
                    var activeInitialMaxHeight = computeShakaMiniPipEffectiveMaxHeight(effectiveMaxHeight, isShakaOpeningInMiniPip);
                    shakaMiniPipAbrCapped = isShakaOpeningInMiniPip;
                    var playerCfg = {
                        drm: drmCfg,
                        textDisplayFactory: function(_player) {
                            return createVortixShakaTextDisplayer(shakaVideoEl);
                        },
                        streaming: {
                            bufferingGoal: shakaMemBufCfg.bufferingGoal,
                            rebufferingGoal: shakaMemBufCfg.rebufferingGoal,
                            bufferBehind: shakaMemBufCfg.bufferBehind,
                            evictionGoal: shakaMemBufCfg.evictionGoal,
                            segmentPrefetchLimit: shakaMemBufCfg.segmentPrefetchLimit,
                            clearDecodingCache: true,
                            ignoreTextStreamFailures: true,
                            lowLatencyMode: false,
                            stallThreshold: 1.5,
                            stallSkip: 0.25,
                            retryParameters: {
                                maxAttempts: 4,
                                baseDelay: 400,
                                backoffFactor: 2,
                                fuzzFactor: 0.4,
                                timeout: 15000
                            }
                        },
                        abr: {
                            enabled: isShakaOpeningInMiniPip ? true : (shakaManualHeightPref <= 0),
                            switchInterval: 6,
                            bandwidthUpgradeTarget: 0.85,
                            bandwidthDowngradeTarget: 0.95,
                            defaultBandwidthEstimate: 2500000,
                            restrictions: isFinite(activeInitialMaxHeight) ? { maxHeight: activeInitialMaxHeight } : {}
                        },
                        manifest: {
                            dash: {
                                ignoreMinBufferTime: true,
                                ignoreEmptyAdaptationSet: true,
                                xlinkFailGracefully: true,
                                autoCorrectDrift: true,
                                ignoreSuggestedPresentationDelay: !(isPlayingVod || isPlayingCatchup)
                            },
                            hls: {
                                ignoreTextStreamFailures: true,
                                ignoreManifestProgramDateTime: Boolean(item && shakaPdtFallbackUrls[streamUrl])
                            },
                            retryParameters: {
                                maxAttempts: 1,
                                baseDelay: 400,
                                backoffFactor: 2,
                                fuzzFactor: 0.4,
                                timeout: 10000
                            }
                        }
                    };
                    playerCfg.abr.defaultBandwidthEstimate = computeInitialShakaBandwidthEstimate(
                        isLegacyTizen4Device,
                        typeof lastSpeedDiagEvaluation !== 'undefined' ? lastSpeedDiagEvaluation : null
                    );
                    if (!isLegacyTizen4Device && (isPlayingVod || isPlayingCatchup) && playerCfg.streaming.segmentPrefetchLimit < 3) {
                        playerCfg.streaming.segmentPrefetchLimit = 3;
                    }
                    var useDvrSafeDelay = Boolean(!(isPlayingVod || isPlayingCatchup) && ((item && item._dvrSafeDelay) || isLikelyDvrLiveStream(streamUrl, item)));
                    if (useDvrSafeDelay) {
                        playerCfg.manifest.dash.ignoreSuggestedPresentationDelay = false;
                        playerCfg.manifest.defaultPresentationDelay = 18;
                        playerCfg.manifest.retryParameters.maxAttempts = 3;
                        playerCfg.manifest.retryParameters.timeout = 12000;
                    }
                    localPlayer.configure(playerCfg);

                    function canFallbackShakaToAvPlay(code) {
                        if (typeof webapis === 'undefined' || !webapis.avplay || !item || item._preferAvPlayLegacyDrm || item._triedAvPlayHls) {
                            return false;
                        }
                        if ((drmTypeLow === 'playready' || drmTypeLow === 'widevine' || drmTypeLow === 'widevine_cdm') &&
                            (code === 6001 || code === 6002 || code === 6007 || code === 6008 || code === 6012 || code === 6020)) {
                            return true;
                        }
                        if (isHlsStream && !item.drmType && (code === 4000 || code === 4032 || code === 4012 || code === 4020 || code === 4024 || code === 4036)) {
                            return true;
                        }
                        return false;
                    }

                    function fallbackToAvPlayCleanly() {
                        clearBufferingWatchdog();
                        stopShakaStallWatchdog();
                        if (shakaDecodeRecoveryTimer) {
                            clearTimeout(shakaDecodeRecoveryTimer);
                            shakaDecodeRecoveryTimer = null;
                        }
                        if (item) {
                            item._preferAvPlayLegacyDrm = true; item._preferShakaHls = false; item._triedAvPlayHls = true; item._triedShakaHls = true;
                            if (isHlsStream && !item.drmType && typeof setHlsEnginePref === 'function') { setHlsEnginePref(streamUrl, 'avplay'); }
                        }
                        teardownShakaPlayerInstance(true).then(function() {
                            if (activeSession !== playSessionId) {
                                return;
                            }
                            var avFallbackUrl = streamUrl;
                            var isMpdFallback = /\.mpd(?:$|[?#])/i.test(String(avFallbackUrl || '')) ||
                                Boolean(item && (item.mimeType === 'application/dash+xml' || item.manifestType === 'mpd'));
                            if (!isMpdFallback && needsAvPlayHeaderProxy(effInitShakaHdrs, item) && isLocalProxyReachable && avFallbackUrl &&
                                avFallbackUrl.indexOf('/stream?url=') === -1 && /^https?:\/\//i.test(avFallbackUrl)) {
                                var fbHdrs = {
                                    userAgent: effectiveStreamHeaders['User-Agent'] || effInitShakaHdrs.userAgent || '',
                                    httpReferer: effectiveStreamHeaders.Referer || effInitShakaHdrs.httpReferer || '',
                                    origin: effectiveStreamHeaders.Origin || effInitShakaHdrs.origin || '',
                                    cookie: effectiveStreamHeaders.Cookie || effInitShakaHdrs.cookie || ''
                                };
                                avFallbackUrl = appendProxyHeaderQuery(api.proxyUrl + '/stream?url=' + encodeURIComponent(avFallbackUrl), fbHdrs);
                            }
                            playUrl(avFallbackUrl, item, activeSession);
                        });
                    }

                    function recoverFromDecodeErrorAndResume(errLabel) {
                        if (activeSession !== playSessionId || shakaInstance !== localPlayer) {
                            return;
                        }
                        var itemRecoveries = (item && Number(item._shakaDecodeRecoveries)) || 0;
                        if (uiVisible || shakaDecodeRecoveryCount >= 1 || itemRecoveries >= 1) {
                            if (!uiVisible && typeof webapis !== 'undefined' && webapis.avplay && item && !item._preferAvPlayLegacyDrm && !item._triedAvPlayHls &&
                                ((isHlsStream && !item.drmType) || drmTypeLow === 'playready' || drmTypeLow === 'widevine' || drmTypeLow === 'widevine_cdm')) {
                                fallbackToAvPlayCleanly();
                                return;
                            }
                            handlePlaybackErrorOrRetry(item, streamUrl, errLabel || 'SHAKA_DECODE_LIMIT', activeSession);
                            return;
                        }
                        shakaDecodeRecoveryCount++;
                        if (item) {
                            item._shakaDecodeRecoveries = itemRecoveries + 1;
                        }
                        var resumeSec = (shakaVideoEl && shakaVideoEl.currentTime > 1) ? Number(shakaVideoEl.currentTime) : 0;
                        var nextSafeHeight = computeSafeAbrCeiling(shakaLastActiveHeight || effectiveMaxHeight);
                        shakaSafeMaxHeightByUrl[streamUrl] = nextSafeHeight;
                        if (shakaManualHeightPref > nextSafeHeight) {
                            shakaManualHeightPref = 0;
                        }
                        if (resumeSec > 1) {
                            shakaPendingResumeMs = Math.floor(resumeSec * 1000);
                        }
                        clearBufferingWatchdog();
                        stopShakaStallWatchdog();
                        showOSD(formatOsdTitle(item), 'Optimizing Resolution (' + nextSafeHeight + 'p)...');
                        if (shakaDecodeRecoveryTimer) {
                            clearTimeout(shakaDecodeRecoveryTimer);
                        }
                        shakaDecodeRecoveryTimer = setTimeout(function() {
                            shakaDecodeRecoveryTimer = null;
                            if (activeSession !== playSessionId) {
                                return;
                            }
                            playUrlViaShaka(streamUrl, item, activeSession);
                        }, 350);
                    }

                    localPlayer.addEventListener('error', function(ev) {
                        if (activeSession !== playSessionId || shakaInstance !== localPlayer || shakaInstanceHandled) {
                            return;
                        }
                        var err = ev && ev.detail ? ev.detail : ev;
                        var eCode = err && err.code ? Number(err.code) : 0;
                        if (eCode === 7000) {
                            return;
                        }
                        var eSeverity = (err && err.severity !== undefined) ? Number(err.severity) : 2;
                        if (eSeverity === 1) {
                            return;
                        }
                        var httpStatus = (err && Array.isArray(err.data) && typeof err.data[1] === 'number') ? err.data[1] : 0;
                        if (isTransientShakaBlip(eCode, httpStatus) && isShakaRenderingFrames()) {
                            return;
                        }
                        if (eCode === 4032 && item && !item._relaxShakaRestrictions) {
                            shakaInstanceHandled = true;
                            item._relaxShakaRestrictions = true;
                            clearBufferingWatchdog();
                            stopShakaStallWatchdog();
                            playUrlViaShaka(streamUrl, item, activeSession);
                            return;
                        }
                        if (!isPlayingVod && !isPlayingCatchup && !isHlsStream &&
                            (eCode === 1011 || (eCode === 1001 && (httpStatus === 404 || httpStatus === 410))) &&
                            item && !item._dvrSafeDelay) {
                            shakaInstanceHandled = true;
                            item._dvrSafeDelay = true;
                            clearBufferingWatchdog();
                            stopShakaStallWatchdog();
                            playUrlViaShaka(streamUrl, item, activeSession);
                            return;
                        }
                        if (canFallbackShakaToAvPlay(eCode)) {
                            shakaInstanceHandled = true;
                            fallbackToAvPlayCleanly();
                            return;
                        }
                        if ((eCode === 3014 || eCode === 3015 || eCode === 3016) && shakaVideoEl && shakaVideoEl.currentTime > 1) {
                            shakaInstanceHandled = true;
                            recoverFromDecodeErrorAndResume('SHAKA_DECODE_' + eCode);
                            return;
                        }
                        if ((eCode === 1001 || eCode === 1002 || eCode === 6007) && item && api && api.proxyUrl && (isLocalProxyReachable || !item._proxyCheckedOnce) && !item._triedProxyOnce && !item._bypassDashProxy) {
                            if ((!useDashProxy && !item._useDashProxy) || (eCode === 6007 && !useLicenseProxy && !item._useLicenseProxy)) {
                                item._useDashProxy = true;
                                item._useLicenseProxy = true;
                                item._pendingSingleProxyFallback = true;
                            }
                        }
                        shakaInstanceHandled = true;
                        var evHttpCode = (err && Array.isArray(err.data) && Number(err.data[1])) || 0;
                        var evErrLabel = (eCode === 1001 && evHttpCode === 511) ?
                            'HTTP 511 — Stream Blocked by Provider (IP/VPN Lock)' :
                            (eCode === 1001 && evHttpCode > 0 ? ('SHAKA_ERR_1001 (HTTP ' + evHttpCode + (typeof formatShakaDirectErrorTag === 'function' ? formatShakaDirectErrorTag(useDashProxy) : (useDashProxy ? ' PROXY)' : ' DIRECT)'))) : ('SHAKA_ERR_' + (eCode || 'UNKNOWN')));
                        handlePlaybackErrorOrRetry(item, streamUrl, evErrLabel, activeSession);
                    });

                    localPlayer.addEventListener('buffering', function(ev) {
                        if (activeSession !== playSessionId || shakaInstance !== localPlayer) {
                            return;
                        }
                        var isBuf = Boolean(ev && ev.buffering);
                        if (isBuf) {
                            if (isPlayingVod || isPlayingCatchup) {
                                showVodLoadingVisual(formatOsdTitle(item), 'Buffering Stream...', 25);
                            } else if (!uiVisible) {
                                showOSD(formatOsdTitle(item), 'BUFFERING...');
                            }
                        } else if (playbackStartedAt > 0 || isShakaRenderingFrames()) {
                            clearBufferingWatchdog();
                            hideVodLoadingVisual();
                            isPlaybackHealthy = true;
                            hasActivePlaybackError = false;
                            document.body.classList.add('playing-live');
                            var liveStatusLabel = isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'VOD' : 'LIVE');
                            if (!uiVisible && osdStatus) {
                                osdStatus.textContent = liveStatusLabel;
                            }
                        }
                    });

                    localPlayer.addEventListener('adaptation', function() {
                        if (activeSession !== playSessionId || shakaInstance !== localPlayer) {
                            return;
                        }
                        updateOsdStreamTelemetry();
                    });

                    shakaVideoEl.onwaiting = function() {
                        if (activeSession !== playSessionId) {
                            return;
                        }
                        if (isPlayingVod || isPlayingCatchup) {
                            showVodLoadingVisual(formatOsdTitle(item), 'Buffering...', 20);
                        }
                    };

                    shakaVideoEl.onerror = function() {
                        if (activeSession !== playSessionId || !shakaVideoEl || shakaInstance !== localPlayer || shakaInstanceHandled) {
                            return;
                        }
                        var vErr = shakaVideoEl.error;
                        if (!vErr) {
                            return;
                        }
                        var vMsg = String(vErr.message || '');
                        if (vErr.code === 4 && (!shakaVideoEl.getAttribute('src') || /empty src/i.test(vMsg))) {
                            return;
                        }
                        var nowErr = Date.now();
                        if ((nowErr - shakaLastVideoErrAt) < 3000) {
                            return;
                        }
                        shakaLastVideoErrAt = nowErr;
                        if ((vErr.code === 3 || vErr.code === 4) && shakaVideoEl.currentTime > 1) {
                            recoverFromDecodeErrorAndResume('VIDEO_ERR_' + vErr.code);
                            return;
                        }
                        handlePlaybackErrorOrRetry(item, streamUrl, 'VIDEO_ERR_' + (vErr.code || 'UNKNOWN'), activeSession);
                    };

                    shakaVideoEl.onplaying = function() {
                        if (activeSession !== playSessionId) {
                            return;
                        }
                        clearBufferingWatchdog();
                        hideVodLoadingVisual();
                        playbackStartedAt = playbackStartedAt || Date.now();
                        shakaLastProgressAt = Date.now();
                        isPlaybackHealthy = true;
                        hasActivePlaybackError = false;
                        document.body.classList.add('playing-live');
                        if (audioDelayCtx && audioDelayCtx.state === 'suspended' && typeof audioDelayCtx.resume === 'function') {
                            try {
                                var audResP = audioDelayCtx.resume();
                                if (audResP && typeof audResP.catch === 'function') {
                                    audResP.catch(function() {});
                                }
                            } catch (eAudRes) {}
                        }
                        scheduleHealthyHistoryPersist(item, activeSession);
                        if (useDashProxy || useLicenseProxy) {
                            markLocalProxyHealthy();
                        } else {
                            showServiceBanner('');
                        }
                        setScreensaverDisabled(true);
                        if (!hasSyncedTracks) {
                            hasSyncedTracks = true;
                            refreshTrackLists();
                            syncInitialActiveTracks();
                            applySavedTrackPrefsForCurrentItem();
                            updateOsdStreamTelemetry();
                            bindActiveShakaSubtitleTrack();
                        }
                        if (shakaPendingResumeMs > 0) {
                            var rMs = shakaPendingResumeMs;
                            shakaPendingResumeMs = 0;
                            try {
                                if (Math.abs((Number(shakaVideoEl.currentTime) || 0) - (rMs / 1000)) > 5) {
                                    shakaVideoEl.currentTime = rMs / 1000;
                                }
                                vodCurrentMs = rMs;
                                if (typeof vodSessionResumedFromMs !== 'undefined') { vodSessionResumedFromMs = Math.max(vodSessionResumedFromMs || 0, rMs); }
                                if (rMs >= 120000 && item && item.id) {
                                    skipIntroUsedForId = String(item.id);
                                    if (typeof hideSkipIntroButton === 'function') { hideSkipIntroButton(); }
                                }
                                if (isPlayingVod) { showOSD(formatOsdTitle(item), 'Resumed at ' + formatTimeHMS(Math.floor(rMs / 1000))); }
                            } catch (eSeekRes) {}
                        }
                    };

                    shakaVideoEl.onresize = function() {
                        if (activeSession !== playSessionId || shakaInstance !== localPlayer) {
                            return;
                        }
                        updateOsdStreamTelemetry();
                    };

                    shakaVideoEl.ontimeupdate = function() {
                        if (activeSession !== playSessionId || !shakaVideoEl) {
                            return;
                        }
                        var curTimeSec = Number(shakaVideoEl.currentTime) || 0;
                        if (curTimeSec !== shakaLastProgressTime) {
                            shakaLastProgressTime = curTimeSec;
                            shakaLastProgressAt = Date.now();
                        }
                        if (playbackStartedAt > 0 && (Date.now() - playbackStartedAt) > 10000 && retryCount > 0) {
                            retryCount = 0;
                        }
                        vodCurrentMs = Math.floor(curTimeSec * 1000);
                        if (isPlayingVod || isPlayingCatchup) {
                            if (shakaVideoEl.duration && isFinite(shakaVideoEl.duration)) {
                                vodDurationMs = Math.floor(shakaVideoEl.duration * 1000);
                            }
                            var curSecInt = Math.floor(curTimeSec);
                            if (vodDurationMs > 0) {
                                var durSecInt = Math.floor(vodDurationMs / 1000);
                                if (osdBar && osdBar.classList.contains('visible')) {
                                    var pct = Math.min(100, Math.max(0, (vodCurrentMs / vodDurationMs) * 100));
                                    if (vodProgressBar) {
                                        vodProgressBar.style.width = pct + '%';
                                    }
                                    if (vodTimeDurEl && vodTimeLabel) {
                                        vodTimeLabel.textContent = formatTimeHMS(curSecInt);
                                        vodTimeDurEl.textContent = formatTimeHMS(durSecInt);
                                    } else if (vodTimeLabel) {
                                        vodTimeLabel.textContent = formatTimeHMS(curSecInt) + ' / ' + formatTimeHMS(durSecInt);
                                    }
                                    refreshVodTimelineExtras();
                                }
                                if (item && item.isEpisode && typeof updateSkipIntroVisibility === 'function') {
                                    updateSkipIntroVisibility();
                                }
                                if (isPlayingVod && Math.abs(curSecInt - shakaVodLastSavedSec) >= 15) {
                                    shakaVodLastSavedSec = curSecInt;
                                    saveResumeTime(item.id, curSecInt, durSecInt);
                                }
                                var remSec = (vodDurationMs - vodCurrentMs) / 1000;
                                if (item && item.isEpisode && remSec <= 15 && remSec > 1 && nextEpDismissedForId !== item.id) {
                                    var nextEp = findNextEpisode(item);
                                    if (nextEp) {
                                        triggerNextEpisodePrompt(nextEp);
                                    }
                                }
                            }
                        }
                    };

                    shakaVideoEl.onended = function() {
                        if (activeSession !== playSessionId) {
                            return;
                        }
                        clearBufferingWatchdog();
                        clearSubtitleBox();
                        if (!isPlayingVod && !isPlayingCatchup && item) {
                            if (shakaInstance && typeof shakaInstance.isLive === 'function' && !shakaInstance.isLive() && shakaVideoEl) {
                                var endedNow = Date.now();
                                var endedDur = Number(shakaVideoEl.duration) || 0;
                                if ((endedNow - shakaLastEndedAt) < 10000) {
                                    shakaEndedLoopCount++;
                                } else {
                                    shakaEndedLoopCount = 1;
                                }
                                shakaLastEndedAt = endedNow;
                                if (endedDur >= 3 && shakaEndedLoopCount <= 2) {
                                    try {
                                        shakaVideoEl.currentTime = 0;
                                        var loopPlay = shakaVideoEl.play();
                                        if (loopPlay && typeof loopPlay.catch === 'function') { loopPlay.catch(function() {}); }
                                        return;
                                    } catch (eLoop) {}
                                }
                            }
                            handlePlaybackErrorOrRetry(item, streamUrl, 'SHAKA_LIVE_ENDED', activeSession);
                            return;
                        }
                        if (isPlayingVod && item) {
                            markItemWatched(item.id);
                            if (vodDurationMs > 0) {
                                saveResumeTime(item.id, vodDurationMs / 1000, vodDurationMs / 1000);
                            }
                        }
                        isPlayingVod = false;
                        isPlayingCatchup = false;
                        isPaused = false;
                        var nextEp2 = item && item.isEpisode ? findNextEpisode(item) : null;
                        if (shouldAutoPlayNextEpisode(item, nextEp2, nextEpDismissedForId)) {
                            advanceToNextEpisode(nextEp2);
                        } else {
                            currentPlayingItem = null;
                            stopPlayback();
                            setOverlayVisible(true);
                        }
                    };

                    startBufferingWatchdog(item, streamUrl, activeSession);
                    stopShakaStallWatchdog();
                    shakaStallTimer = setInterval(function() {
                        if (activeSession !== playSessionId || activePlaybackBackend !== 'shaka' || !shakaVideoEl) {
                            stopShakaStallWatchdog();
                            return;
                        }
                        if (shakaUserPaused || isPaused || shakaVideoEl.ended) {
                            shakaLastProgressAt = Date.now();
                            return;
                        }
                        if (shakaVideoEl.paused && shakaVideoEl.readyState >= 2) {
                            try {
                                var rp = shakaVideoEl.play();
                                if (rp && typeof rp.catch === 'function') { rp.catch(function() {}); }
                            } catch (eRP) {}
                        }
                        if (playbackStartedAt > 0 && shakaLastProgressAt > 0) {
                            var stallIdleMs = Date.now() - shakaLastProgressAt;
                            var netIdleMs = Date.now() - shakaLastActivityAt;
                            if ((stallIdleMs >= 15000 && netIdleMs >= 10000) || stallIdleMs >= 60000) {
                                stopShakaStallWatchdog();
                                handlePlaybackErrorOrRetry(item, streamUrl, 'SHAKA_STALL_TIMEOUT', activeSession);
                            }
                        }
                    }, 2000);

                    return Promise.race([
                        localPlayer.attach(shakaVideoEl),
                        new Promise(function(_, reject) {
                            setTimeout(function() { reject(new Error('attach-timeout')); }, 8000);
                        })
                    ]).then(function() {
                        if (activeSession !== playSessionId || shakaInstance !== localPlayer) {
                            return;
                        }
                        var targetManifestUrl = withAuthQuery(streamUrl, runtimeAuthQuery || authQuery);
                        currentPlaybackRawUrl = String(targetManifestUrl || streamUrl || '').trim();
                        var mimeHint = detectShakaMimeTypeHint(targetManifestUrl, item);
                        var shakaInitialStartSec = undefined;
                        if (isPlayingVod && !(item && item._forceStartFromZero)) {
                            var shakaPreResume = getResumeInfo(item.id);
                            if (shakaPreResume && shakaPreResume.pos > 15) {
                                shakaInitialStartSec = Math.floor(shakaPreResume.pos);
                            } else if (shakaPendingResumeMs > 15000) {
                                shakaInitialStartSec = Math.floor(shakaPendingResumeMs / 1000);
                            }
                            if (shakaInitialStartSec !== undefined) {
                                shakaPendingResumeMs = 0;
                                if (typeof vodSessionResumedFromMs !== 'undefined') { vodSessionResumedFromMs = Math.max(vodSessionResumedFromMs || 0, shakaInitialStartSec * 1000); }
                            }
                        }
                        var loadPromise = mimeHint ?
                            localPlayer.load(targetManifestUrl, shakaInitialStartSec, mimeHint) :
                            (shakaInitialStartSec !== undefined ? localPlayer.load(targetManifestUrl, shakaInitialStartSec) : localPlayer.load(targetManifestUrl));
                        loadPromise.then(function() {
                        if (activeSession !== playSessionId || shakaInstance !== localPlayer) {
                            return;
                        }
                        clearBufferingWatchdog();
                        hideVodLoadingVisual();
                        playbackStartedAt = Date.now();
                        shakaLastProgressAt = playbackStartedAt;
                        isPlaybackHealthy = true;
                        hasActivePlaybackError = false;
                        if (item && Array.isArray(item.cmds) && item.cmds.length > 1) {
                            healthyBackupLinkIdxByChannelId[String(item.id)] = item._cmdIdx || 0;
                        }
                        document.body.classList.add('playing-live');
                        setScreensaverDisabled(true);
                        if (shakaManualHeightPref > 0 && shakaInstance && typeof shakaInstance.getVariantTracks === 'function') {
                            try {
                                var initVars = shakaInstance.getVariantTracks() || [];
                                var chosenManual = pickBestShakaVariantForHeight(initVars, shakaManualHeightPref);
                                if (chosenManual && typeof shakaInstance.selectVariantTrack === 'function') {
                                    shakaInstance.selectVariantTrack(chosenManual, false);
                                }
                            } catch (eInitMan) {}
                        }
                        if (!hasSyncedTracks) {
                            hasSyncedTracks = true;
                            refreshTrackLists();
                            syncInitialActiveTracks();
                            applySavedTrackPrefsForCurrentItem();
                            if (shakaInstance) {
                                if (typeof shakaInstance.setTextVisibility === 'function') {
                                    shakaInstance.setTextVisibility(Boolean(subtitlesEnabled));
                                } else if (typeof shakaInstance.setTextTrackVisibility === 'function') {
                                    shakaInstance.setTextTrackVisibility(Boolean(subtitlesEnabled));
                                }
                            }
                            updateOsdStreamTelemetry();
                            bindActiveShakaSubtitleTrack();
                        }
                        if (isPlayingVod) {
                            if (item && item._forceStartFromZero) {
                                shakaPendingResumeMs = 0;
                            } else if (shakaInitialStartSec === undefined) {
                                var resume = getResumeInfo(item.id);
                                if (resume && resume.pos > 15 && shakaPendingResumeMs <= 0) {
                                    shakaPendingResumeMs = Math.floor(resume.pos * 1000);
                                }
                            }
                        } else if (item && !shortEpgCache[String(item.id)]) {
                            api.fetchShortEpg(item.id).then(function(epgList) {
                                if (activeSession === playSessionId && currentPlayingItem && String(currentPlayingItem.id) === String(item.id)) {
                                    var parsed = parseShortEpgNowNext(epgList);
                                    if (epgNow) { epgNow.textContent = parsed.now; }
                                    if (epgNext) { epgNext.textContent = parsed.next; }
                                    updateOsdEpgProgressBar();
                                    updateInlineRowEpg(item.id, parsed.now);
                                    if (!uiVisible && !hasActivePlaybackError) {
                                        showOSD(formatOsdTitle(item), 'LIVE', parsed.now, parsed.next);
                                    }
                                }
                            }).catch(function() {});
                        }
                        if (shakaVideoEl && shakaVideoEl.paused && !shakaUserPaused) {
                            try {
                                var pRes = shakaVideoEl.play();
                                if (pRes && typeof pRes.catch === 'function') { pRes.catch(function() {}); }
                            } catch (eAutoPlay) {}
                        }
                        var statusTxt = isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'VOD' : 'LIVE');
                        if (!uiVisible) {
                            showOSD(formatOsdTitle(item), statusTxt);
                        } else if (osdStatus) {
                            osdStatus.textContent = statusTxt;
                        }
                    }).catch(function(loadErr) {
                        if (activeSession !== playSessionId || shakaInstance !== localPlayer || shakaInstanceHandled) {
                            return;
                        }
                        clearBufferingWatchdog();
                        var eCode = loadErr && loadErr.code ? Number(loadErr.code) : 0;
                        if (eCode === 7000) {
                            return;
                        }
                        if (eCode === 4032 && item && !item._relaxShakaRestrictions) {
                            shakaInstanceHandled = true;
                            item._relaxShakaRestrictions = true;
                            playUrlViaShaka(streamUrl, item, activeSession);
                            return;
                        }
                        var loadErrStatus = (loadErr && Array.isArray(loadErr.data) && Number(loadErr.data[1])) || 0;
                        if (!isPlayingVod && !isPlayingCatchup && !isHlsStream &&
                            (eCode === 1011 || (eCode === 1001 && (loadErrStatus === 404 || loadErrStatus === 410))) &&
                            item && !item._dvrSafeDelay) {
                            shakaInstanceHandled = true;
                            item._dvrSafeDelay = true;
                            playUrlViaShaka(streamUrl, item, activeSession);
                            return;
                        }
                        if (canFallbackShakaToAvPlay(eCode)) {
                            shakaInstanceHandled = true;
                            fallbackToAvPlayCleanly();
                            return;
                        }
                        if (drmTypeLow === 'playready' && (eCode === 6001 || eCode === 6002 || eCode === 6007 || eCode === 6012 || eCode === 6020) && (typeof webapis === 'undefined' || !webapis.avplay)) {
                            shakaInstanceHandled = true;
                            hasActivePlaybackError = true;
                            hideVodLoadingVisual();
                            showOSD(formatOsdTitle(item), 'PlayReady DRM Requires Samsung Tizen TV or Edge Browser');
                            return;
                        }
                        if ((eCode === 1001 || eCode === 1002 || eCode === 4000 || eCode === 6007) && item && api && api.proxyUrl && (isLocalProxyReachable || !item._proxyCheckedOnce) && !item._triedProxyOnce && !item._bypassDashProxy) {
                            if ((!useDashProxy && !item._useDashProxy) || (eCode === 6007 && !useLicenseProxy && !item._useLicenseProxy)) {
                                item._useDashProxy = true;
                                item._useLicenseProxy = true;
                                item._pendingSingleProxyFallback = true;
                            }
                        }
                        if (eCode === 0 && loadErr instanceof TypeError && !shakaPdtFallbackUrls[streamUrl]) {
                            shakaPdtFallbackUrls[streamUrl] = true;
                        }
                        shakaInstanceHandled = true;
                        var loadHttpCode = (loadErr && Array.isArray(loadErr.data) && Number(loadErr.data[1])) || 0;
                        var loadErrLabel = (eCode === 1001 && loadHttpCode === 511) ?
                            'HTTP 511 — Stream Blocked by Provider (IP/VPN Lock)' :
                            (eCode === 1001 && loadHttpCode > 0 ? ('SHAKA_1001 (HTTP ' + loadHttpCode + (typeof formatShakaDirectErrorTag === 'function' ? formatShakaDirectErrorTag(useDashProxy) : (useDashProxy ? ' PROXY)' : ' DIRECT)'))) : ('SHAKA_' + (eCode || (loadErr && loadErr.message) || 'LOAD_ERR')));
                        handlePlaybackErrorOrRetry(item, streamUrl, loadErrLabel, activeSession);
                        });
                    }).catch(function(attachErr) {
                        if (activeSession === playSessionId && shakaInstance === localPlayer && !shakaInstanceHandled) {
                            shakaInstanceHandled = true;
                            clearBufferingWatchdog();
                            handlePlaybackErrorOrRetry(item, streamUrl, (attachErr && attachErr.message) || 'SHAKA_ATTACH_ERR', activeSession);
                        }
                    });
                    });
                });
            });
        }).catch(function(outerErr) {
            if (activeSession === playSessionId) {
                clearBufferingWatchdog();
                handlePlaybackErrorOrRetry(item, streamUrl, (outerErr && outerErr.message) || 'SHAKA_FATAL', activeSession);
            }
        });
    }

    function isUnsupportedWebPageStreamUrl(urlStr) {
        var u = String(urlStr || '').trim();
        if (!u || !/^https?:\/\//i.test(u)) {
            return false;
        }
        var lowPath = u.toLowerCase().split('?')[0].split('#')[0];
        if (/\.(?:m3u8|mpd|ts|mp4|mkv|webm|flv|m4s|aac|mp3)(?:$)/i.test(lowPath)) {
            return false;
        }
        return /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be|twitch\.tv|dailymotion\.com|vimeo\.com)\//i.test(u);
    }

    function isBrowserHtml5PlayableUrl(rawUrl, resolvedUrl, item) {
        var checkUrl = unwrapProxyStreamUrl(resolvedUrl || rawUrl || '');
        var rawClean = unwrapProxyStreamUrl(rawUrl || '');
        var cType = String((item && item._resolvedContentType) || '').toLowerCase();
        var isHtmlMime = /video\/(?:mp4|webm|quicktime|ogg)/i.test(cType);
        var pathOnly = String(checkUrl || '').toLowerCase().split('?')[0].split('#')[0];
        var rawPathOnly = String(rawClean || '').toLowerCase().split('?')[0].split('#')[0];
        if (/\.(?:mkv|ts|avi|flv|wmv|rmvb|vob|mpg|mpeg|m2ts)(?:$)/i.test(pathOnly) && !isHtmlMime) {
            return false;
        }
        return isHtmlMime ||
            /\.(?:mp4|m4v|webm|mov|ogv|ogg)(?:$)/i.test(pathOnly) ||
            /\.(?:mp4|m4v|webm|mov|ogv|ogg)(?:$)/i.test(rawPathOnly);
    }

    function activateBrowserSimulatedPlayFallback(item, activeSession) {
        clearBufferingWatchdog();
        activePlaybackBackend = 'avplay';
        if (shakaVideoEl) {
            shakaVideoEl.onloadedmetadata = null;
            shakaVideoEl.onprogress = null;
            shakaVideoEl.oncanplay = null;
            shakaVideoEl.onwaiting = null;
            shakaVideoEl.onplaying = null;
            shakaVideoEl.ontimeupdate = null;
            shakaVideoEl.onended = null;
            shakaVideoEl.onerror = null;
            shakaVideoEl.classList.remove('active');
            try {
                if (shakaVideoEl.hasAttribute('src') || shakaVideoEl.src) {
                    shakaVideoEl.removeAttribute('src');
                    shakaVideoEl.load();
                }
            } catch (eSimClr) {}
        }
        if (avPlayerEl && avPlayerEl.classList) {
            avPlayerEl.classList.remove('active');
        }
        isPlaybackHealthy = true;
        hasActivePlaybackError = false;
        document.body.classList.add('playing-live');
        document.body.classList.add('sim-play-bg');
        document.body.classList.remove('playback-error-bg');
        scheduleHealthyHistoryPersist(item, activeSession);
        refreshTrackLists();
        applySavedTrackPrefsForCurrentItem();
        if (isPlayingVod || isPlayingCatchup) {
            if (vodLoadingSimTimer) {
                clearInterval(vodLoadingSimTimer);
                vodLoadingSimTimer = null;
            }
            var simPct = 25;
            vodLoadingSimTimer = setInterval(function() {
                simPct += 25;
                if (simPct <= 100) {
                    showVodLoadingVisual(formatOsdTitle(item), 'Buffering VOD Stream: ' + simPct + '%', simPct);
                } else {
                    hideVodLoadingVisual();
                }
            }, 260);
        }
        showOSD(formatOsdTitle(item), 'SIMULATED PLAY');
    }

    function tryPlayUrlViaHtml5BrowserVideo(rawUrl, streamUrl, item, activeSession) {
        if (!isBrowserHtml5PlayableUrl(rawUrl, streamUrl, item)) {
            return false;
        }
        if (!shakaVideoEl && typeof document !== 'undefined') {
            shakaVideoEl = document.getElementById('shaka-video');
        }
        if (!shakaVideoEl) {
            return false;
        }
        var targetVideoUrl = String(streamUrl || rawUrl || '').trim();
        var isAlreadyLocal = targetVideoUrl.indexOf('/stream?url=') !== -1 ||
            targetVideoUrl.indexOf('/record?action=play') !== -1 ||
            /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//i.test(targetVideoUrl);
        if (!isAlreadyLocal && isLocalProxyReachable && api && api.proxyUrl && /^https?:\/\//i.test(targetVideoUrl)) {
            var effHtmlHdrs = resolveEffectivePortalHeaders(getActiveProfile(), item);
            targetVideoUrl = appendProxyHeaderQuery(api.proxyUrl + '/stream?url=' + encodeURIComponent(targetVideoUrl), effHtmlHdrs);
        }
        activePlaybackBackend = 'shaka';
        shakaInstance = null;
        shakaUserPaused = false;
        isPaused = false;
        shakaLastVideoErrAt = 0;
        shakaLoadStartAt = Date.now();
        shakaLastActivityAt = shakaLoadStartAt;
        shakaLastProgressAt = shakaLoadStartAt;
        shakaLastProgressTime = 0;
        shakaPendingResumeMs = 0;
        var htmlVodLastSavedSec = 0;
        var hasSyncedHtmlTracks = false;
        if (isPlayingVod && item && !(item._forceStartFromZero)) {
            var htmlResume = getResumeInfo(item.id);
            if (htmlResume && htmlResume.pos > 15) {
                shakaPendingResumeMs = Math.floor(htmlResume.pos * 1000);
            }
        }
        if (avPlayerEl && avPlayerEl.classList) {
            avPlayerEl.classList.remove('active');
        }
        document.body.classList.remove('sim-play-bg');
        document.body.classList.remove('playback-error-bg');
        shakaVideoEl.classList.add('active');
        if (typeof applyCurrentAspectRatioToPlayers === 'function') {
            applyCurrentAspectRatioToPlayers();
        }
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState({ skipReopen: true });
        }
        shakaVideoEl.muted = Boolean(playerMuted);
        shakaVideoEl.playbackRate = currentPlaybackSpeed || 1;
        shakaVideoEl.onloadedmetadata = function() {
            if (activeSession !== playSessionId || !shakaVideoEl) { return; }
            shakaLastActivityAt = Date.now();
            if (shakaVideoEl.duration && isFinite(shakaVideoEl.duration) && shakaVideoEl.duration > 0) {
                vodDurationMs = Math.floor(shakaVideoEl.duration * 1000);
            }
            if (shakaPendingResumeMs > 0 && isPlayingVod) {
                var targetSec = shakaPendingResumeMs / 1000;
                if (vodDurationMs > 15000 && targetSec > (vodDurationMs / 1000) - 5) { targetSec = Math.max(0, (vodDurationMs / 1000) - 5); }
                shakaPendingResumeMs = 0;
                try {
                    shakaVideoEl.currentTime = targetSec;
                    vodCurrentMs = Math.floor(targetSec * 1000);
                    if (typeof vodSessionResumedFromMs !== 'undefined') { vodSessionResumedFromMs = Math.max(vodSessionResumedFromMs || 0, vodCurrentMs); }
                    if (vodCurrentMs >= 120000 && item && item.id) {
                        skipIntroUsedForId = String(item.id);
                        if (typeof hideSkipIntroButton === 'function') { hideSkipIntroButton(); }
                    }
                    if (shakaVideoEl.paused && !shakaUserPaused) {
                        var resumePlayP = shakaVideoEl.play();
                        if (resumePlayP && typeof resumePlayP.catch === 'function') {
                            resumePlayP.catch(function(rErr) {
                                if (activeSession === playSessionId && shakaVideoEl && rErr && rErr.name === 'NotAllowedError' && !shakaVideoEl.muted) {
                                    shakaVideoEl.muted = true;
                                    try { var rM = shakaVideoEl.play(); if (rM && typeof rM.catch === 'function') { rM.catch(function() {}); } } catch (eRm) {}
                                }
                            });
                        }
                    }
                } catch (eMetaSeek) {}
            }
        };
        shakaVideoEl.onprogress = function() {
            if (activeSession === playSessionId) { shakaLastActivityAt = Date.now(); }
        };
        shakaVideoEl.oncanplay = function() {
            if (activeSession === playSessionId) { shakaLastActivityAt = Date.now(); }
        };
        shakaVideoEl.onwaiting = function() {
            if (activeSession !== playSessionId) { return; }
            if (isPlayingVod || isPlayingCatchup) {
                showVodLoadingVisual(formatOsdTitle(item), 'Buffering...', 35);
            }
        };
        shakaVideoEl.onplaying = function() {
            if (activeSession !== playSessionId || !shakaVideoEl) { return; }
            clearBufferingWatchdog();
            hideVodLoadingVisual();
            playbackStartedAt = playbackStartedAt || Date.now();
            shakaLastProgressAt = Date.now();
            shakaLastActivityAt = shakaLastProgressAt;
            isPlaybackHealthy = true;
            hasActivePlaybackError = false;
            document.body.classList.add('playing-live');
            document.body.classList.remove('sim-play-bg');
            document.body.classList.remove('playback-error-bg');
            setScreensaverDisabled(true);
            scheduleHealthyHistoryPersist(item, activeSession);
            if (!hasSyncedHtmlTracks) {
                hasSyncedHtmlTracks = true;
                refreshTrackLists();
                syncInitialActiveTracks();
                applySavedTrackPrefsForCurrentItem();
                updateOsdStreamTelemetry();
            }
            var statusLbl = isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'VOD' : 'LIVE');
            if (!uiVisible) {
                showOSD(formatOsdTitle(item), statusLbl);
            } else if (osdStatus) {
                osdStatus.textContent = statusLbl;
            }
        };
        shakaVideoEl.ontimeupdate = function() {
            if (activeSession !== playSessionId || !shakaVideoEl) { return; }
            var curSec = Number(shakaVideoEl.currentTime) || 0;
            if (curSec !== shakaLastProgressTime) {
                shakaLastProgressTime = curSec;
                shakaLastProgressAt = Date.now();
            }
            vodCurrentMs = Math.floor(curSec * 1000);
            if (isPlayingVod || isPlayingCatchup) {
                if (shakaVideoEl.duration && isFinite(shakaVideoEl.duration) && shakaVideoEl.duration > 0) {
                    vodDurationMs = Math.floor(shakaVideoEl.duration * 1000);
                }
                var curSecInt = Math.floor(curSec);
                if (vodDurationMs > 0) {
                    var durSecInt = Math.floor(vodDurationMs / 1000);
                    if (osdBar && osdBar.classList.contains('visible')) {
                        if (vodProgressBar) { vodProgressBar.style.width = Math.min(100, Math.max(0, (vodCurrentMs / vodDurationMs) * 100)) + '%'; }
                        if (vodTimeDurEl && vodTimeLabel) {
                            vodTimeLabel.textContent = formatTimeHMS(curSecInt);
                            vodTimeDurEl.textContent = formatTimeHMS(durSecInt);
                        } else if (vodTimeLabel) {
                            vodTimeLabel.textContent = formatTimeHMS(curSecInt) + ' / ' + formatTimeHMS(durSecInt);
                        }
                        refreshVodTimelineExtras();
                    }
                    if (item && item.isEpisode && typeof updateSkipIntroVisibility === 'function') {
                        updateSkipIntroVisibility();
                    }
                    if (isPlayingVod && Math.abs(curSecInt - htmlVodLastSavedSec) >= 15) {
                        htmlVodLastSavedSec = curSecInt;
                        saveResumeTime(item.id, curSecInt, durSecInt);
                    }
                    var remSec = (vodDurationMs - vodCurrentMs) / 1000;
                    if (item && item.isEpisode && remSec <= 15 && remSec > 1 && nextEpDismissedForId !== item.id) {
                        var nextEpH = findNextEpisode(item);
                        if (nextEpH) { triggerNextEpisodePrompt(nextEpH); }
                    }
                }
            }
        };
        shakaVideoEl.onended = function() {
            if (activeSession !== playSessionId) { return; }
            clearBufferingWatchdog();
            clearSubtitleBox();
            if (isPlayingVod && item) {
                markItemWatched(item.id);
                if (vodDurationMs > 0) { saveResumeTime(item.id, vodDurationMs / 1000, vodDurationMs / 1000); }
            }
            isPlayingVod = false;
            isPlayingCatchup = false;
            isPaused = false;
            var nextEpEnd = item && item.isEpisode ? findNextEpisode(item) : null;
            if (shouldAutoPlayNextEpisode(item, nextEpEnd, nextEpDismissedForId)) {
                advanceToNextEpisode(nextEpEnd);
            } else {
                currentPlayingItem = null;
                stopPlayback();
                setOverlayVisible(true);
            }
        };
        shakaVideoEl.onerror = function() {
            if (activeSession !== playSessionId || !shakaVideoEl) { return; }
            var vErr = shakaVideoEl.error;
            if (!vErr) { return; }
            var vMsg = String(vErr.message || '');
            if (vErr.code === 4 && (!shakaVideoEl.getAttribute('src') || /empty src/i.test(vMsg))) {
                return;
            }
            if (playbackStartedAt <= 0) {
                activateBrowserSimulatedPlayFallback(item, activeSession);
                return;
            }
            handlePlaybackErrorOrRetry(item, targetVideoUrl, 'HTML5_VIDEO_ERR_' + (vErr.code || 'UNKNOWN'), activeSession);
        };
        startBufferingWatchdog(item, targetVideoUrl, activeSession);
        shakaVideoEl.preload = (shakaPendingResumeMs > 0 && isPlayingVod) ? 'metadata' : 'auto';
        shakaVideoEl.src = targetVideoUrl;
        if (!(shakaPendingResumeMs > 0 && isPlayingVod)) {
            try {
                var playPromise = shakaVideoEl.play();
                if (playPromise && typeof playPromise.catch === 'function') {
                    playPromise.catch(function(playErr) {
                        if (activeSession !== playSessionId || !shakaVideoEl) { return; }
                        if (playErr && playErr.name === 'NotAllowedError' && !shakaVideoEl.muted) {
                            shakaVideoEl.muted = true;
                            try {
                                var mutedRetry = shakaVideoEl.play();
                                if (mutedRetry && typeof mutedRetry.catch === 'function') { mutedRetry.catch(function() {}); }
                            } catch (eMutedRetry) {}
                        }
                    });
                }
            } catch (eHtmlPlay) {}
        }
        return true;
    }

    function playUrl(streamUrl, item, sessionToken) {
        if (sessionToken !== undefined && sessionToken !== playSessionId) {
            return;
        }
        var hadActiveShakaBefore = Boolean(activePlaybackBackend === 'shaka' || shakaInstance || activeShakaTeardownPromise);
        if (activePlaybackBackend !== 'none' || shakaInstance || avplaySessionOpened || avplayPrepareInFlight) {
            stopPlayback({ preserveRectReopen: Boolean(item && item._isRectReopen) });
        }
        if (streamUrl && (String(streamUrl).indexOf('|') !== -1 || String(streamUrl).toLowerCase().indexOf('%7c') !== -1)) {
            var inlinePipe = splitM3uPipeHeaders(streamUrl);
            streamUrl = inlinePipe.url;
            if (item) {
                attachM3uDrmAndHeaders(item, null, inlinePipe);
            }
        }
        var isProxyStreamUrl = String(streamUrl || '').indexOf('/stream?url=') !== -1 ||
            String(streamUrl || '').indexOf('/dash-proxy?url=') !== -1 ||
            String(streamUrl || '').indexOf('/record?action=play') !== -1;
        if (!streamUrl || (!isProxyStreamUrl && isLocalhostOrInvalidUrl(streamUrl))) {
            hasActivePlaybackError = true;
            hideVodLoadingVisual();
            showOSD(formatOsdTitle(item), 'Stream Link Error (Invalid URL) — Press OK to Retry');
            return;
        }
        if (!isProxyStreamUrl && isUnsupportedWebPageStreamUrl(streamUrl)) {
            hasActivePlaybackError = true;
            hideVodLoadingVisual();
            showOSD(formatOsdTitle(item), 'Unsupported Web Page Stream (YouTube/Twitch) — Direct Stream Required');
            return;
        }
        startPlaybackSubtitlePoll();
        var activeSession = sessionToken || playSessionId;
        var hasSyncedTracksOnBuffer = false;
        if ((isPlayingVod || isPlayingCatchup) && !(item && item._isRectReopen)) {
            var preVodBufCfg = getVodBufferConfig(getPreferredVodBufferSize());
            showVodLoadingVisual(formatOsdTitle(item), 'Buffering VOD Stream (' + preVodBufCfg.label + ' Buffer)...', 20);
        }

        // Route MPEG-DASH (.mpd) and ClearKey / PlayReady / Widevine EME DRM via Shaka Player;
        // standard non-DRM HLS (.m3u8) runs directly on Samsung native AVPlay for ~1-2s startup & zero MSE overhead.
        if (typeof applySessionHlsEnginePref === 'function') { applySessionHlsEnginePref(streamUrl, item); }
        if (isDashOrShakaDrmStream(streamUrl, item)) {
            playUrlViaShaka(streamUrl, item, activeSession);
            return;
        }

        var rawUnproxiedUrl = streamUrl;
        currentPlaybackRawUrl = String(rawUnproxiedUrl || streamUrl || '').trim();
        var isAvPlayHlsStream = isHlsManifestUrlLike(streamUrl) ||
            Boolean(item && (item.mimeType === 'application/vnd.apple.mpegurl' || item.manifestType === 'hls'));
        if (isAvPlayHlsStream && item && item._avplayLockedVariantUrl && /^https?:\/\//i.test(item._avplayLockedVariantUrl)) {
            streamUrl = item._avplayLockedVariantUrl;
        }
        if (!isProxyStreamUrl && item && item.authQuery) {
            streamUrl = withAuthQuery(streamUrl, item.authQuery);
        }
        var effPreAvHdrs = resolveEffectivePortalHeaders(getActiveProfile(), item);
        var shouldProxyLiveForTizen4 = Boolean(isLegacyTizen4Device && !isPlayingVod && !isPlayingCatchup && !isAvPlayHlsStream);
        if (!isProxyStreamUrl && isLocalProxyReachable && /^https?:\/\//i.test(streamUrl) && (shouldProxyLiveForTizen4 || needsAvPlayHeaderProxy(effPreAvHdrs, item) || (typeof shouldUseProxyForCookieRefresh === 'function' && shouldUseProxyForCookieRefresh(effPreAvHdrs, item, streamUrl)))) {
            var liveFlagQuery = (!isPlayingVod && !isPlayingCatchup) ? '&live=1' : '';
            streamUrl = appendProxyHeaderQuery(api.proxyUrl + '/stream?url=' + encodeURIComponent(streamUrl) + liveFlagQuery, effPreAvHdrs);
        }
        if (typeof startStreamCookieRefreshSession === 'function') { startStreamCookieRefreshSession(rawUnproxiedUrl, item, effPreAvHdrs); }
        if (isAvPlayHlsStream && typeof fetchActiveHlsVariantsForStream === 'function') {
            fetchActiveHlsVariantsForStream(rawUnproxiedUrl, item);
        }

        function openAvPlaySession() {
            if (activeSession !== playSessionId) {
                return;
            }
            activePlaybackBackend = 'avplay';
            if (shakaVideoEl && shakaVideoEl.classList) {
                shakaVideoEl.classList.remove('active');
            }
            try {
                if (typeof webapis === 'undefined' || !webapis.avplay) {
                    clearBufferingWatchdog();
                    if (avPlayerEl && avPlayerEl.classList) {
                        avPlayerEl.classList.remove('active');
                    }
                    if (tryPlayUrlViaHtml5BrowserVideo(rawUnproxiedUrl, streamUrl, item, activeSession)) {
                        return;
                    }
                    activateBrowserSimulatedPlayFallback(item, activeSession);
                    return;
                }
                if (avPlayerEl && avPlayerEl.classList) {
                    avPlayerEl.classList.add('active');
                }
                if (avplayDeferredCloseTimer) {
                    clearAvPlayDeferredCloseTimer();
                    executeAvPlayNativeClose();
                } else if (!isLegacyTizen4Device || avplaySessionOpened) {
                    executeAvPlayNativeClose();
                }
                avplaySessionOpened = true;
                avplayFirstFrameRectSynced = false;
                avplayActiveUrl = streamUrl;
                avplayConnectStartedAt = Date.now();
                webapis.avplay.open(streamUrl);
                try {
                    var effAvHdrs = resolveEffectivePortalHeaders(getActiveProfile(), item);
                    var customUa = effAvHdrs.userAgent;
                    var streamUserAgent = customUa || ((isPlayingVod || api.getProviderType() !== 'stalker') ?
                        'VLC/3.0.20 LibVLC/3.0.20' :
                        'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3');
                    webapis.avplay.setStreamingProperty('USER_AGENT', streamUserAgent);
                    var avCookieVal = effAvHdrs.cookie || (item && item.streamHeaders && (item.streamHeaders.Cookie || item.streamHeaders.cookie));
                    if (avCookieVal) {
                        webapis.avplay.setStreamingProperty('COOKIE', String(avCookieVal));
                    }
                } catch (eUa) {}
                var isFastRectReopen = Boolean(item && item._isRectReopen);
                var plannedRectForOpen = (typeof computeCurrentTargetAvPlayRect === 'function') ? computeCurrentTargetAvPlayRect() : null;
                var isMiniPipTargetOpen = Boolean(plannedRectForOpen && (plannedRectForOpen.mode === 'guide_pip' || plannedRectForOpen.mode === 'epg_mini'));
                var isLikely4kStream = false;
                try {
                    var isUdCapablePanel = Boolean(webapis.productinfo && typeof webapis.productinfo.isUdPanelSupported === 'function' &&
                        webapis.productinfo.isUdPanelSupported());
                    isLikely4kStream = Boolean(isLikely4kContent(item, streamUrl));
                    var av4kProps = (typeof computeAvPlay4kMiniPipStreamingProps === 'function') ?
                        computeAvPlay4kMiniPipStreamingProps({
                            isUdPanel: isUdCapablePanel,
                            isLikely4k: isLikely4kStream,
                            isHls: isAvPlayHlsStream,
                            isMiniPip: isMiniPipTargetOpen,
                            isLegacyTizen4: isLegacyTizen4Device
                        }) : null;
                    if (isAvPlayHlsStream) {
                        var knownFastMbps = 0;
                        try {
                            knownFastMbps = (typeof lastSpeedDiagEvaluation !== 'undefined' && lastSpeedDiagEvaluation && Number(lastSpeedDiagEvaluation.speedMbps) > 0)
                                ? Number(lastSpeedDiagEvaluation.speedMbps)
                                : Number(localStorage.getItem('cfg_last_speed_mbps') || 0);
                        } catch (eFastSp) {}
                        var hlsStartBitrate = isMiniPipTargetOpen ? 'STARTBITRATE=LOWEST' : 'STARTBITRATE=AVERAGE';
                        if (!isMiniPipTargetOpen && isUdCapablePanel && knownFastMbps >= 25) {
                            hlsStartBitrate = 'STARTBITRATE=HIGHEST';
                        }
                        var hlsAdaptiveProps = (av4kProps && av4kProps.adaptiveInfo) ? av4kProps.adaptiveInfo :
                            (!isLegacyTizen4Device ? ((isUdCapablePanel ? 'FIXED_MAX_RESOLUTION=3840X2160|' : 'FIXED_MAX_RESOLUTION=1920X1080|') + hlsStartBitrate) : hlsStartBitrate);
                        webapis.avplay.setStreamingProperty('ADAPTIVE_INFO', hlsAdaptiveProps);
                        if (av4kProps && av4kProps.setMode4k) {
                            webapis.avplay.setStreamingProperty('SET_MODE_4K', 'TRUE');
                        }
                    } else if (av4kProps && av4kProps.allow4kMode) {
                        var nonHlsAdaptiveInfo = av4kProps.adaptiveInfo || (!isLegacyTizen4Device ? 'FIXED_MAX_RESOLUTION=3840X2160' : '');
                        if (nonHlsAdaptiveInfo) {
                            webapis.avplay.setStreamingProperty('ADAPTIVE_INFO', nonHlsAdaptiveInfo);
                        }
                        if (av4kProps.setMode4k) {
                            webapis.avplay.setStreamingProperty('SET_MODE_4K', 'TRUE');
                        }
                    }
                } catch (e4k) {}
                try {
                    if (typeof applyAudioPassthroughAndAfr === 'function') {
                        applyAudioPassthroughAndAfr(true);
                    }
                    if (audioSyncDelayMs !== 0 && typeof webapis.avplay.setStreamingProperty === 'function') {
                        webapis.avplay.setStreamingProperty('AUDIO_DELAY', String(audioSyncDelayMs));
                    }
                } catch (eAvIdleProps) {}
                try {
                    if (item && item.drmType && typeof webapis.avplay.setDrm === 'function') {
                        var drmKind = String(item.drmType || '').toLowerCase();
                        var avHttpHeaderStr = formatAvPlayHttpHeaderString(item.drmHeaders || item.streamHeaders);
                        if (drmKind === 'widevine' || drmKind === 'widevine_cdm') {
                            var wvParams = {
                                LicenseServer: item.drmLicenseUrl || '',
                                DeviceTypeID: 60
                            };
                            if (avHttpHeaderStr) { wvParams.HttpHeader = avHttpHeaderStr; }
                            if (item.drmHeaders && typeof item.drmHeaders === 'object') { wvParams.HttpRequestHeaders = item.drmHeaders; }
                            if (item.drmCustomData) { wvParams.CustomData = String(item.drmCustomData); }
                            try {
                                webapis.avplay.setDrm('WIDEVINE_CDM', 'SetProperties', JSON.stringify(wvParams));
                            } catch (eWv5) {
                                try { webapis.avplay.setDrm('WIDEVINE', 'SetProperties', JSON.stringify(wvParams)); } catch (eWv4a) {}
                            }
                        } else if (drmKind === 'playready') {
                            var prParams = {
                                LicenseServer: item.drmLicenseUrl || '',
                                DeleteLicenseAfterUse: true
                            };
                            if (item.drmCustomData) { prParams.CustomData = String(item.drmCustomData); }
                            if (avHttpHeaderStr) { prParams.HttpHeader = avHttpHeaderStr; }
                            if (item.drmHeaders && typeof item.drmHeaders === 'object') { prParams.HttpRequestHeaders = item.drmHeaders; }
                            webapis.avplay.setDrm('PLAYREADY', 'SetProperties', JSON.stringify(prParams));
                        }
                    }
                } catch (eDrm) {}
                if (typeof syncGuideMiniPipState === 'function') {
                    syncGuideMiniPipState({ skipReopen: true, skipRectApply: true });
                }
                applyAvPlayDisplayRect(null, false, { preparingSession: true, skipReopen: true });
                var vodBufCfg = getVodBufferConfig(getPreferredVodBufferSize());
                var preOpenSavedResume = (isPlayingVod && item && !item._forceStartFromZero) ? getResumeInfo(item.id) : null;
                var vodResumePlan = computeAvPlayVodResumePlan({
                    isVodOrCatchup: Boolean(isPlayingVod || isPlayingCatchup),
                    isFastRectReopen: isFastRectReopen,
                    isLikely4k: isLikely4kStream,
                    baseInitSec: vodBufCfg.avplayInitSec,
                    baseResumeSec: vodBufCfg.avplayResumeSec,
                    pendingRectSeekMs: (item && Number(item._pendingRectSeekMs) > 0) ? Number(item._pendingRectSeekMs) : 0,
                    savedResumeSec: preOpenSavedResume ? preOpenSavedResume.pos : 0,
                    forceStartFromZero: Boolean(item && item._forceStartFromZero)
                });
                try {
                    var initBufSec = isFastRectReopen ?
                        ((isPlayingVod || isPlayingCatchup) ? 2 : (isAvPlayHlsStream ? 2 : 1)) :
                        ((isPlayingVod || isPlayingCatchup) ? vodBufCfg.avplayInitSec : (isAvPlayHlsStream ? 2 : 1));
                    var resumeBufSec = (isPlayingVod || isPlayingCatchup) ? vodBufCfg.avplayResumeSec : (isAvPlayHlsStream ? 4 : 2);
                    if (vodResumePlan.isResuming && !isFastRectReopen) {
                        initBufSec = vodResumePlan.initBufSec;
                        resumeBufSec = vodResumePlan.resumeBufSec;
                    }
                    if (!isPlayingVod && !isPlayingCatchup) {
                        // Preserve full Live TV buffer headroom in Mini-Picture too so Mini-Picture
                        // never starves on a 1s buffer while Fullscreen plays smoothly.
                        if (bufferModePref === 'balanced') {
                            initBufSec = isAvPlayHlsStream ? 3 : 2;
                            resumeBufSec = isAvPlayHlsStream ? 5 : 4;
                        } else if (bufferModePref === 'stable') {
                            initBufSec = 4;
                            resumeBufSec = 6;
                        }
                        if (isLikely4kStream) {
                            initBufSec = Math.min(initBufSec, 2);
                            resumeBufSec = Math.min(resumeBufSec, 4);
                        }
                    }
                    webapis.avplay.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', initBufSec);
                    webapis.avplay.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', resumeBufSec);
                    try {
                        webapis.avplay.setTimeoutForBuffering((isPlayingVod || isPlayingCatchup) ? 35 : 15);
                    } catch (eTimeBuf) {}
                } catch (eBuf) {}
                var lastSavedSec = 0;
                var lastRenderedPlaySec = -1;
                var avplayTrackSyncAttempts = 0;
                var avplayLastTrackSyncAt = 0;
                var vodSteadyBufRestored = !vodResumePlan.isResuming;
                var isLive4kStream = Boolean(isLikely4kStream && !isPlayingVod && !isPlayingCatchup);
                function scheduleDeferredAvPlayCallbackSync(delayMs, allowRectSync) {
                    clearAvPlayPostPlaySyncTimer();
                    avplayPostPlaySyncTimer = setTimeout(function() {
                        avplayPostPlaySyncTimer = null;
                        if (activeSession !== playSessionId || avplayPrepareInFlight || activePlaybackBackend !== 'avplay') return;
                        var prevAudLen = audioTracks.length;
                        refreshTrackLists();
                        if (prevAudLen === 0 && audioTracks.length > 0) syncInitialActiveTracks();
                        if (audioTracks.length > 0 || prevAudLen > 0) applySavedTrackPrefsForCurrentItem();
                        updateOsdStreamTelemetry();
                        if (allowRectSync && typeof syncGuideMiniPipState === 'function') syncGuideMiniPipState({ skipReopen: true, rectOnly: true });
                    }, Math.max(0, Number(delayMs) || 0));
                }
                startBufferingWatchdog(item, streamUrl, activeSession);
                webapis.avplay.setListener({
                    onbufferingstart: function() {
                        if (activeSession !== playSessionId) return;
                        avplayBufferingActive = true;
                        startBufferingWatchdog(item, streamUrl, activeSession);
                        if ((isPlayingVod || isPlayingCatchup) && !(item && item._isRectReopen)) {
                            showVodLoadingVisual(formatOsdTitle(item), 'Buffering VOD Stream (' + vodBufCfg.label + ' Buffer)...', 15);
                        } else if (isPlaybackHealthy) {
                            var nowBufTs = Date.now(); var keptBursts = [];
                            for (var bi = 0; bi < rebufferBurstTimestamps.length; bi++) {
                                if ((nowBufTs - rebufferBurstTimestamps[bi]) <= 60000) keptBursts.push(rebufferBurstTimestamps[bi]);
                            }
                            keptBursts.push(nowBufTs);
                            rebufferBurstTimestamps = keptBursts;
                            if (rebufferBurstTimestamps.length >= 3 && bufferModePref !== 'stable') {
                                bufferModePref = (bufferModePref === 'fast') ? 'balanced' : 'stable';
                                safeSetStorage('cfg_buffer_mode', bufferModePref);
                                rebufferBurstTimestamps = [];
                                showToast('Auto-Stabilizer: Buffer stepped to ' + ((bufferModePref === 'balanced') ? 'Balanced (2s)' : 'High Stability (4s)'));
                            }
                        }
                        if (!uiVisible) {
                            var nowBufOsd = Date.now();
                            if (!osdBar || !osdBar.classList.contains('visible') || (nowBufOsd - avplayLastBufferingOsdAt) >= 1500) {
                                avplayLastBufferingOsdAt = nowBufOsd;
                                showOSD(formatOsdTitle(item), 'BUFFERING...');
                            }
                        }
                    },
                    onbufferingprogress: function(percent) {
                        if (activeSession !== playSessionId) return;
                        var pctVal = Math.max(1, Math.min(100, Number(percent) || 0));
                        if ((isPlayingVod || isPlayingCatchup) && !(item && item._isRectReopen)) {
                            showVodLoadingVisual(formatOsdTitle(item), 'Buffering VOD Stream: ' + pctVal + '% (' + vodBufCfg.label + ' Buffer)', pctVal);
                        }
                        if (!uiVisible && osdStatus) osdStatus.textContent = 'BUFFERING ' + pctVal + '%';
                    },
                    onbufferingcomplete: function() {
                        if (activeSession !== playSessionId) return;
                        avplayBufferingActive = false;
                        clearBufferingWatchdog();
                        hideVodLoadingVisual();
                        if (!vodSteadyBufRestored && (isPlayingVod || isPlayingCatchup) && !vodSeekInFlight && pendingVodResumeMs <= 0) {
                            vodSteadyBufRestored = true;
                            if (typeof restoreAvPlaySteadyVodBuffer === 'function') { restoreAvPlaySteadyVodBuffer(true); }
                        }
                        isPlaybackHealthy = true;
                        hasActivePlaybackError = false;
                        avplayRectReopenInFlight = false;
                        if (item && item._isRectReopen) {
                            try { delete item._isRectReopen; } catch (eClrReopen) { item._isRectReopen = false; }
                        }
                        if (item && Array.isArray(item.cmds) && item.cmds.length > 1) {
                            healthyBackupLinkIdxByChannelId[String(item.id)] = item._cmdIdx || 0;
                        }
                        document.body.classList.add('playing-live');
                        showServiceBanner('');
                        scheduleHealthyHistoryPersist(item, activeSession);
                        if (!hasSyncedTracksOnBuffer || (!isLive4kStream && audioTracks.length === 0 && avplayTrackSyncAttempts < 2)) {
                            hasSyncedTracksOnBuffer = true;
                            avplayTrackSyncAttempts++;
                            avplayLastTrackSyncAt = Date.now();
                            scheduleDeferredAvPlayCallbackSync(isLive4kStream ? 1100 : 120, true);
                        } else if (typeof syncGuideMiniPipState === 'function') {
                            setTimeout(function() {
                                if (activeSession === playSessionId && !avplayPrepareInFlight && activePlaybackBackend === 'avplay') {
                                    syncGuideMiniPipState({ skipReopen: true, rectOnly: true });
                                }
                            }, 0);
                        }
                        var liveStatusLabel = isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'VOD' : 'LIVE');
                        if (!uiVisible) showOSD(formatOsdTitle(item), liveStatusLabel);
                        else if (osdStatus) osdStatus.textContent = liveStatusLabel;
                    },
                    oncurrentplaytime: function(currentTimeMs) {
                        if (activeSession !== playSessionId) return;
                        avplayBufferingActive = false;
                        if (osdStatus && osdStatus.textContent && String(osdStatus.textContent).toUpperCase().indexOf('BUFFER') !== -1) {
                            osdStatus.textContent = isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'VOD' : 'LIVE');
                        }
                        if (!avplayFirstFrameRectSynced) {
                            avplayFirstFrameRectSynced = true;
                            if (document.body && document.body.classList &&
                                (document.body.classList.contains('guide-pip-avplay') || document.body.classList.contains('epg-mini-active'))) {
                                setTimeout(function() {
                                    if (activeSession === playSessionId && !avplayPrepareInFlight && activePlaybackBackend === 'avplay') {
                                        applyAvPlayDisplayRect(null, true, { skipReopen: true, rectOnly: true });
                                    }
                                }, 0);
                            }
                        }
                        if (!isPlaybackHealthy) {
                            clearBufferingWatchdog();
                            hideVodLoadingVisual();
                            isPlaybackHealthy = true;
                            hasActivePlaybackError = false;
                            if (!document.body.classList.contains('playing-live')) document.body.classList.add('playing-live');
                            scheduleHealthyHistoryPersist(item, activeSession);
                        } else if (bufferingWatchdogTimer) {
                            clearBufferingWatchdog();
                        }
                        if (retryCount > 0 && playbackStartedAt > 0 && (Date.now() - playbackStartedAt) > 10000) retryCount = 0;
                        if (item && item._cookieRefreshRecoveryTried && playbackStartedAt > 0 && (Date.now() - playbackStartedAt) > 20000) item._cookieRefreshRecoveryTried = false;
                        // Defer track-info IPC off the native oncurrentplaytime callback (and skip 3.5s retry on 4K Live TV) to prevent Tizen AVPlay IPC deadlocks.
                        if (!hasSyncedTracksOnBuffer || (!isLive4kStream && audioTracks.length === 0 && avplayTrackSyncAttempts < 2 && (Date.now() - avplayLastTrackSyncAt) >= 3500)) {
                            hasSyncedTracksOnBuffer = true;
                            avplayTrackSyncAttempts++;
                            avplayLastTrackSyncAt = Date.now();
                            scheduleDeferredAvPlayCallbackSync(isLive4kStream ? 1100 : 0, false);
                        }
                        if (!isPlayingVod && !isPlayingCatchup) return;
                        vodCurrentMs = Number(currentTimeMs) || 0;
                        if ((isPlayingVod || isPlayingCatchup) && pendingVodResumeMs > 0 && vodCurrentMs > 0 && !vodSeekInFlight) {
                            var deferredResumeTargetMs = pendingVodResumeMs;
                            pendingVodResumeMs = 0;
                            if (pendingVodResumeTimer) { clearTimeout(pendingVodResumeTimer); pendingVodResumeTimer = null; }
                            if (Math.abs(vodCurrentMs - deferredResumeTargetMs) > 15000) {
                                triggerAsyncAvPlayResumeSeek(deferredResumeTargetMs, item, activeSession);
                            }
                        }
                        if (isPlayingVod || isPlayingCatchup) {
                            var curSec = Math.floor(vodCurrentMs / 1000);
                            if (curSec === lastRenderedPlaySec) { return; }
                            lastRenderedPlaySec = curSec;
                            if (!vodDurationMs) {
                                try { vodDurationMs = Number(webapis.avplay.getDuration()) || 0; } catch (ex) {}
                            }
                            if (vodDurationMs > 0) {
                                var durSec = Math.floor(vodDurationMs / 1000);
                                if (osdBar && osdBar.classList.contains('visible')) {
                                    var pct = Math.min(100, Math.max(0, (vodCurrentMs / vodDurationMs) * 100));
                                    if (vodProgressBar) { vodProgressBar.style.width = pct + '%'; }
                                    if (vodTimeDurEl && vodTimeLabel) {
                                        vodTimeLabel.textContent = formatTimeHMS(curSec);
                                        vodTimeDurEl.textContent = formatTimeHMS(durSec);
                                    } else if (vodTimeLabel) {
                                        vodTimeLabel.textContent = formatTimeHMS(curSec) + ' / ' + formatTimeHMS(durSec);
                                    }
                                    refreshVodTimelineExtras();
                                }
                                if (item && item.isEpisode && typeof updateSkipIntroVisibility === 'function') {
                                    updateSkipIntroVisibility();
                                }
                                if (isPlayingVod && Math.abs(curSec - lastSavedSec) >= 15) {
                                    lastSavedSec = curSec;
                                    saveResumeTime(item.id, curSec, durSec);
                                }
                                var remainingSec = (vodDurationMs - vodCurrentMs) / 1000;
                                if (item.isEpisode && remainingSec <= 15 && remainingSec > 1 && nextEpDismissedForId !== item.id) {
                                    var nextEp = findNextEpisode(item);
                                    if (nextEp) { triggerNextEpisodePrompt(nextEp); }
                                }
                            }
                        }
                    },
                    onsubtitlechange: function(duration, text) {
                        if (activeSession !== playSessionId || currentExternalSubActive) { return; }
                        renderSubtitleCue(text, duration);
                    },
                    onstreamcompleted: function() {
                        if (activeSession !== playSessionId) { return; }
                        clearBufferingWatchdog();
                        clearSubtitleBox();
                        if (!isPlayingVod && !isPlayingCatchup && item) {
                            if (isAvPlayHlsStream && !item._triedShakaHls && typeof shaka !== 'undefined' && shaka.Player &&
                                (!playbackStartedAt || (Date.now() - playbackStartedAt) < 12000)) {
                                handlePlaybackErrorOrRetry(item, rawUnproxiedUrl, 'LIVE_STREAM_EOF', activeSession);
                                return;
                            }
                            if (playbackStartedAt > 0 && (Date.now() - playbackStartedAt) > 10000) { retryCount = 0; }
                            handlePlaybackErrorOrRetry(item, streamUrl, 'LIVE_STREAM_EOF', activeSession);
                            return;
                        }
                        if (isPlayingVod && item) {
                            markItemWatched(item.id);
                            if (vodDurationMs > 0) { saveResumeTime(item.id, vodDurationMs / 1000, vodDurationMs / 1000); }
                        }
                        isPlayingVod = false;
                        isPlayingCatchup = false;
                        isPaused = false;
                        var nextEp = item && item.isEpisode ? findNextEpisode(item) : null;
                        if (shouldAutoPlayNextEpisode(item, nextEp, nextEpDismissedForId)) {
                            advanceToNextEpisode(nextEp);
                        } else {
                            currentPlayingItem = null;
                            stopPlayback();
                            setOverlayVisible(true);
                        }
                    },
                    onevent: function(eventType, eventData) {
                        if (activeSession !== playSessionId) { return; }
                        if (String(eventType || '').indexOf('ADAPTIVE') !== -1 || String(eventType || '').indexOf('BITRATE') !== -1) {
                            updateOsdStreamTelemetry();
                        }
                    },
                    onerror: function(eventType) {
                        if (activeSession !== playSessionId) { return; }
                        clearBufferingWatchdog();
                        handlePlaybackErrorOrRetry(item, streamUrl, eventType, activeSession);
                    }
                });
                avplayPrepareInFlight = true;
                webapis.avplay.prepareAsync(function() {
                    if (activeSession !== playSessionId) {
                        if (activePlaybackBackend !== 'avplay') {
                            closeAvPlaySafely(false);
                        }
                        return;
                    }
                    avplayPrepareInFlight = false;
                    clearBufferingWatchdog();
                    playbackStartedAt = Date.now();
                    isPlaybackHealthy = true;
                    hasActivePlaybackError = false;
                    if (item && Array.isArray(item.cmds) && item.cmds.length > 1) {
                        healthyBackupLinkIdxByChannelId[String(item.id)] = item._cmdIdx || 0;
                    }
                    document.body.classList.add('playing-live');
                    scheduleHealthyHistoryPersist(item, activeSession);
                    if (!playerMuted) {
                        try {
                            if (typeof tizen !== 'undefined' && tizen.tvaudiocontrol && typeof tizen.tvaudiocontrol.setMute === 'function') {
                                tizen.tvaudiocontrol.setMute(false);
                            }
                        } catch (eTzMute) {}
                        try {
                            if (typeof webapis !== 'undefined' && webapis.tvaudiocontrol && typeof webapis.tvaudiocontrol.setMute === 'function') {
                                webapis.tvaudiocontrol.setMute(false);
                            }
                        } catch (eWaMute) {}
                    }
                    setScreensaverDisabled(true);
                    if (typeof syncGuideMiniPipState === 'function') {
                        syncGuideMiniPipState({ skipReopen: true, skipRectApply: true });
                    }
                    var readyDesiredRect = computeCurrentTargetAvPlayRect();
                    applyAvPlayDisplayRect(null, false, { preparingSession: true, skipReopen: true });
                    try {
                        if (webapis.avplay.setSilentSubtitle) { webapis.avplay.setSilentSubtitle(!subtitlesEnabled); }
                    } catch (eSubInit) {}
                    var readyResumeTargetMs = 0;
                    if (isPlayingVod || isPlayingCatchup) {
                        try { vodDurationMs = Number(webapis.avplay.getDuration()) || 0; } catch (ex) { vodDurationMs = 0; }
                        var rectSeekMs = (item && Number(item._pendingRectSeekMs) > 0) ? Math.floor(Number(item._pendingRectSeekMs)) : 0;
                        if (item && item._pendingRectSeekMs !== undefined) {
                            try { delete item._pendingRectSeekMs; } catch (eDelRs) { item._pendingRectSeekMs = 0; }
                        }
                        var resume = (rectSeekMs > 0) ? { pos: rectSeekMs / 1000 } :
                            ((isPlayingVod && !(item && item._forceStartFromZero)) ? getResumeInfo(item.id) : null);
                        if ((resume && resume.pos > 15) || rectSeekMs > 1000) {
                            readyResumeTargetMs = rectSeekMs > 1000 ? rectSeekMs : Math.floor(resume.pos * 1000);
                            if (vodDurationMs > 15000 && readyResumeTargetMs > (vodDurationMs - 5000)) {
                                readyResumeTargetMs = Math.max(0, vodDurationMs - 5000);
                            }
                        }
                    }

                    function startAvPlayPlaybackNow(alreadyResumedMs, fallbackDeferredMs) {
                        if (activeSession !== playSessionId || activePlaybackBackend !== 'avplay') {
                            return;
                        }
                        try {
                            webapis.avplay.play();
                        } catch (eStartPlay) {}
                        if (readyDesiredRect && (readyDesiredRect.mode === 'guide_pip' || readyDesiredRect.mode === 'epg_mini') &&
                            typeof clearAvPlayDisplayRectSyncTimer === 'function') {
                            clearAvPlayDisplayRectSyncTimer();
                            avplayDisplayRectSyncTimer = setTimeout(function() {
                                avplayDisplayRectSyncTimer = null;
                                if (activeSession !== playSessionId || avplayPrepareInFlight || activePlaybackBackend !== 'avplay') {
                                    return;
                                }
                                var postPlayRect = computeCurrentTargetAvPlayRect();
                                if (postPlayRect.mode === 'guide_pip' || postPlayRect.mode === 'epg_mini') {
                                    try {
                                        webapis.avplay.setDisplayRect(postPlayRect.x, postPlayRect.y, postPlayRect.width, postPlayRect.height);
                                    } catch (ePostRect) {}
                                }
                            }, 150);
                        }
                        avplayRectReopenInFlight = false;
                        if (item && item._isRectReopen) {
                            try { delete item._isRectReopen; } catch (eClrReadyReopen) { item._isRectReopen = false; }
                        }
                        isPaused = false;
                        if (!hasSyncedTracksOnBuffer) {
                            hasSyncedTracksOnBuffer = true;
                            avplayTrackSyncAttempts++;
                            avplayLastTrackSyncAt = Date.now();
                            scheduleDeferredAvPlayCallbackSync(isLive4kStream ? 1200 : 350, false);
                        }
                        if (alreadyResumedMs > 0) {
                            vodCurrentMs = alreadyResumedMs;
                            if (typeof vodSessionResumedFromMs !== 'undefined') { vodSessionResumedFromMs = Math.max(vodSessionResumedFromMs || 0, alreadyResumedMs); }
                            if (alreadyResumedMs >= 120000 && item && item.id) {
                                skipIntroUsedForId = String(item.id);
                                if (typeof hideSkipIntroButton === 'function') { hideSkipIntroButton(); }
                            }
                            if (!avplayBufferingActive) { hideVodLoadingVisual(); }
                            if (!uiVisible) { showOSD(formatOsdTitle(item), 'Resumed at ' + formatTimeHMS(Math.floor(alreadyResumedMs / 1000))); }
                        } else if (fallbackDeferredMs > 1000 && (isPlayingVod || isPlayingCatchup)) {
                            if (typeof vodSessionResumedFromMs !== 'undefined') {
                                vodSessionResumedFromMs = Math.max(vodSessionResumedFromMs || 0, fallbackDeferredMs);
                            }
                            if (fallbackDeferredMs >= 120000) {
                                if (item && item.id) {
                                    skipIntroUsedForId = String(item.id);
                                }
                                if (typeof hideSkipIntroButton === 'function') {
                                    hideSkipIntroButton();
                                }
                            }
                            pendingVodResumeMs = fallbackDeferredMs;
                            if (pendingVodResumeTimer) { clearTimeout(pendingVodResumeTimer); }
                            pendingVodResumeTimer = setTimeout(function() {
                                pendingVodResumeTimer = null;
                                if (activeSession === playSessionId && (isPlayingVod || isPlayingCatchup) && pendingVodResumeMs > 0 && !vodSeekInFlight) {
                                    var fallbackResumeMs = pendingVodResumeMs;
                                    pendingVodResumeMs = 0;
                                    triggerAsyncAvPlayResumeSeek(fallbackResumeMs, item, activeSession);
                                }
                            }, 700);
                        }
                    }

                    if (readyResumeTargetMs > 1000 && typeof webapis.avplay.seekTo === 'function') {
                        // Seek asynchronously in READY state BEFORE play() so 4K VOD jumps directly to resume offset without decoding 00:00:00 or freezing the UI thread
                        if (!(item && item._isRectReopen)) {
                            showVodLoadingVisual(formatOsdTitle(item), 'Resuming at ' + formatTimeHMS(Math.floor(readyResumeTargetMs / 1000)) + '...', 65);
                        }
                        triggerAsyncAvPlayResumeSeek(readyResumeTargetMs, item, activeSession, function(readySeekOk) {
                            if (activeSession !== playSessionId || activePlaybackBackend !== 'avplay') {
                                return;
                            }
                            if (readySeekOk) {
                                startAvPlayPlaybackNow(readyResumeTargetMs, 0);
                            } else {
                                // Firmware requires PLAYING state for seekTo: start play() and run async deferred seek
                                startAvPlayPlaybackNow(0, readyResumeTargetMs);
                            }
                        });
                    } else {
                        startAvPlayPlaybackNow(0, 0);
                    }
                    if (!isPlayingVod && !isPlayingCatchup && item && !shortEpgCache[String(item.id)]) {
                        api.fetchShortEpg(item.id).then(function(epgList) {
                            if (activeSession === playSessionId && currentPlayingItem && String(currentPlayingItem.id) === String(item.id)) {
                                var parsed = parseShortEpgNowNext(epgList);
                                if (epgNow) { epgNow.textContent = parsed.now; }
                                if (epgNext) { epgNext.textContent = parsed.next; }
                                updateOsdEpgProgressBar();
                                updateInlineRowEpg(item.id, parsed.now);
                                if (!uiVisible && !hasActivePlaybackError) {
                                    showOSD(formatOsdTitle(item), 'LIVE', parsed.now, parsed.next);
                                }
                            }
                        }).catch(function() {});
                    }
                }, function(prepErr) {
                    if (activeSession !== playSessionId) { return; }
                    avplayPrepareInFlight = false;
                    clearBufferingWatchdog();
                    handlePlaybackErrorOrRetry(item, streamUrl, prepErr || 'PREPARE_FAILED', activeSession);
                });
            } catch (ex3) {
                avplayPrepareInFlight = false;
                clearBufferingWatchdog();
                handlePlaybackErrorOrRetry(item, streamUrl, 'INIT_ERROR', activeSession);
            }
        }

        function scheduleAvPlayAfterHardwareSettle(extraSettleMs) {
            if (activeSession !== playSessionId) {
                return;
            }
            var isFastRectReopenSettle = Boolean(item && item._isRectReopen && !isLegacyTizen4Device && !avplayDeferredCloseTimer && !(extraSettleMs > 0));
            var sinceClose = avplayLastClosedAt > 0 ? (Date.now() - avplayLastClosedAt) : 9999;
            var deferredCloseWaitMs = avplayDeferredCloseTimer ? 130 : 0;
            // Give Live TV Mini-Picture reopens a brief 180ms TCP release window so single-connection
            // IPTV servers finish closing the fullscreen socket before opening the Mini-Picture stream.
            var liveRectReopenGraceMs = (item && item._isRectReopen && !isPlayingVod && !isPlayingCatchup) ? 180 : 0;
            var minCloseSettleMs = (!isPlayingVod && !isPlayingCatchup) ? 110 : 60;
            var waitMs = isFastRectReopenSettle ? liveRectReopenGraceMs : Math.max(extraSettleMs || 0, deferredCloseWaitMs, liveRectReopenGraceMs, Math.max(0, minCloseSettleMs - sinceClose));
            if (waitMs > 0 && typeof webapis !== 'undefined' && webapis.avplay) {
                clearAvPlayOpenDeferTimer();
                avplayOpenDeferTimer = setTimeout(function() {
                    avplayOpenDeferTimer = null;
                    openAvPlaySession();
                }, waitMs);
            } else {
                openAvPlaySession();
            }
        }

        if (activeShakaTeardownPromise) {
            activeShakaTeardownPromise.catch(function() {}).then(function() {
                scheduleAvPlayAfterHardwareSettle(60);
            });
            return;
        }
        scheduleAvPlayAfterHardwareSettle(hadActiveShakaBefore ? 60 : 0);
    }
    function clearPlaybackRetryTimer() {
        if (playbackRetryTimer) {
            clearTimeout(playbackRetryTimer);
            playbackRetryTimer = null;
        }
        playbackRetrySessionId = -1;
    }

    function handlePlaybackErrorOrRetry(item, failedUrl, reason, activeSession) {
        if (activeSession !== playSessionId || !item) {
            return;
        }
        avplayRectReopenInFlight = false;
        if (item._isRectReopen) {
            try { delete item._isRectReopen; } catch (eClrErrReopen) { item._isRectReopen = false; }
        }
        if (playbackRetryTimer && playbackRetrySessionId === activeSession) {
            return;
        }
        var wasHealthyLiveDrop = Boolean(isPlaybackHealthy || item._hadHealthyLiveDrop);
        if (isPlaybackHealthy) {
            item._hadHealthyLiveDrop = true;
        }
        isPlaybackHealthy = false;
        document.body.classList.remove('playing-live');
        document.body.classList.remove('sim-play-bg');
        if (isPlayingVod && item.id && vodCurrentMs > 15000 && vodDurationMs > 0) {
            saveResumeTime(item.id, Math.floor(vodCurrentMs / 1000), Math.floor(vodDurationMs / 1000));
        }
        if (!(item._pendingSingleProxyFallback && !item._triedProxyOnce) && typeof attemptCookieRefreshRecoveryForPlayback === 'function' && attemptCookieRefreshRecoveryForPlayback(item, failedUrl, reason, activeSession, function(nextUrl) { playUrl(nextUrl, item, activeSession); }, function() { handlePlaybackErrorOrRetry(item, failedUrl, reason, activeSession); })) { return; }
        if (typeof resolveHlsFallbackAction === 'function') {
            var fbRawUrl = unwrapProxyStreamUrl(currentPlaybackRawUrl || failedUrl);
            var fbAction = resolveHlsFallbackAction({
                isHls: isHlsManifestUrlLike(fbRawUrl) || Boolean(item.mimeType === 'application/vnd.apple.mpegurl' || item.manifestType === 'hls'),
                currentBackend: activePlaybackBackend, reason: reason,
                hasShaka: Boolean(typeof shaka !== 'undefined' && shaka.Player), hasAvPlay: Boolean(typeof webapis !== 'undefined' && webapis.avplay),
                triedShaka: Boolean(item._triedShakaHls), triedAvPlay: Boolean(item._triedAvPlayHls),
                isClearKeyDrm: Boolean(item.drmType && String(item.drmType).toLowerCase() === 'clearkey'),
                isDvrHls: Boolean(typeof isLikelyDvrLiveStream === 'function' && isLikelyDvrLiveStream(fbRawUrl, item))
            });
            if (fbAction === 'shaka' || fbAction === 'avplay') {
                item._triedShakaHls = true; item._triedAvPlayHls = true;
                item._preferShakaHls = (fbAction === 'shaka'); item._preferAvPlayLegacyDrm = (fbAction === 'avplay');
                var isLateAuthDrop = Boolean(fbAction === 'shaka' && wasHealthyLiveDrop && playbackStartedAt > 0 && (Date.now() - playbackStartedAt) > 15000);
                if (typeof setHlsEnginePref === 'function' && !isLateAuthDrop) { setHlsEnginePref(fbRawUrl, fbAction); }
                showOSD(formatOsdTitle(item), fbAction === 'shaka' ? 'Switching to Adaptive Player...' : 'Switching to Native Player...');
                playUrl(fbRawUrl, item, activeSession);
                return;
            }
        }
        var isOverlayOpen = Boolean(typeof uiVisible !== 'undefined' && uiVisible);
        var linkCount = (item.cmds && Array.isArray(item.cmds) && item.cmds.length > 1) ? item.cmds.length : 1;
        var cleanFailedLiveUrl = (typeof unwrapProxyStreamUrl === 'function') ? unwrapProxyStreamUrl(String(failedUrl || '')) : String(failedUrl || '');
        var allowOneShotProxyFallback = Boolean(item._pendingSingleProxyFallback && !item._triedProxyOnce);
        if (!item._triedBackupLinkIndices) {
            item._triedBackupLinkIndices = {};
        }
        item._triedBackupLinkIndices[String(item._cmdIdx || 0)] = true;
        var nextBackup = null;
        if (!isOverlayOpen && linkCount > 1) {
            if (typeof selectNextBackupStreamLink === 'function') {
                nextBackup = selectNextBackupStreamLink(item, item._triedBackupLinkIndices, failedUrl);
            } else if (retryCount < Math.min(2, linkCount - 1)) {
                var fbIdx = ((item._cmdIdx || 0) + 1) % linkCount;
                nextBackup = { index: fbIdx, label: 'Link ' + (fbIdx + 1), linkNumber: fbIdx + 1, totalLinks: linkCount };
            }
        }
        var canTryNextLink = Boolean(nextBackup);
        var autoReconnectMax = (typeof getAutoReconnectMaxAttempts === 'function') ? getAutoReconnectMaxAttempts() : 0;
        var isCatchupNow = Boolean(typeof isPlayingCatchup !== 'undefined' && isPlayingCatchup);
        var activeProvTypeErr = (api && typeof api.getProviderType === 'function') ? api.getProviderType() : '';
        var isXtreamProvider = activeProvTypeErr === 'xtream';
        var isStalkerProvider = activeProvTypeErr === 'stalker';
        var altLiveFormatUrl = (typeof buildAlternateLiveFormatUrl === 'function') ?
            buildAlternateLiveFormatUrl(cleanFailedLiveUrl, item) :
            (/\.(?:ts|m3u8)(?=$|[?#])/i.test(cleanFailedLiveUrl) ?
                cleanFailedLiveUrl.replace(/\.(ts|m3u8)(?=$|[?#])/i, function(_m, ext) { return ext.toLowerCase() === 'ts' ? '.m3u8' : '.ts'; }) :
                (/([?&](?:output|type|extension)=)(?:m3u8|ts|mpegts)(?=&|$)/i.test(cleanFailedLiveUrl) ?
                    cleanFailedLiveUrl.replace(/([?&](?:output|type|extension)=)(m3u8|ts|mpegts)(?=&|$)/gi, function(_m, pfx, v) { return pfx + (v.toLowerCase() === 'm3u8' ? 'ts' : 'm3u8'); }) :
                    ''));
        var canTryXtreamAltFormat = Boolean(
            !isOverlayOpen && !isPlayingVod && !isCatchupNow && (isXtreamProvider || isStalkerProvider) &&
            !((item._altFormatIdx || 0) > 0) &&
            Boolean(altLiveFormatUrl)
        );
        var canLiveAutoReconnect = Boolean(!isOverlayOpen && !isPlayingVod && !isCatchupNow && wasHealthyLiveDrop && autoReconnectMax > 0 && retryCount < autoReconnectMax);
        if (allowOneShotProxyFallback || canTryNextLink || canTryXtreamAltFormat || canLiveAutoReconnect) {
            var isProxyRetry = allowOneShotProxyFallback;
            var isSwitchingLink = (canTryNextLink || canTryXtreamAltFormat) && !allowOneShotProxyFallback;
            var retryDelayMs = 200;
            if (allowOneShotProxyFallback) {
                item._pendingSingleProxyFallback = false;
                item._triedProxyOnce = true;
                showOSD(formatOsdTitle(item), 'Retrying via Local Proxy...');
            } else if (canTryNextLink && nextBackup) {
                retryCount++;
                item._cmdIdx = nextBackup.index;
                item._triedBackupLinkIndices[String(nextBackup.index)] = true;
                showOSD(formatOsdTitle(item), 'Failover: ' + nextBackup.label + ' (' + nextBackup.linkNumber + '/' + nextBackup.totalLinks + ')...');
                showToast('🔄 Switched to Backup Stream: ' + nextBackup.label + ' (' + nextBackup.linkNumber + '/' + nextBackup.totalLinks + ')');
            } else if (canTryXtreamAltFormat) {
                item._altFormatIdx = 1;
                retryDelayMs = 600;
                var nextFmtLabel = /(?:\.m3u8|[?&](?:output|type|extension)=m3u8)/i.test(altLiveFormatUrl) ? 'HLS' : 'MPEG-TS';
                showOSD(formatOsdTitle(item), 'Trying ' + nextFmtLabel + ' Stream...');
            } else {
                retryCount++;
                retryDelayMs = Math.min(4000, 1200 * retryCount);
                showOSD(formatOsdTitle(item), 'Reconnecting (' + retryCount + '/' + autoReconnectMax + ')...');
                showToast('Reconnecting live stream (' + retryCount + '/' + autoReconnectMax + ')...');
            }
            clearPlaybackRetryTimer();
            playbackRetrySessionId = activeSession;
            playbackRetryTimer = setTimeout(function() {
                playbackRetryTimer = null;
                playbackRetrySessionId = -1;
                if (activeSession !== playSessionId) {
                    return;
                }
                if (!isProxyRetry && typeof uiVisible !== 'undefined' && uiVisible) {
                    if (typeof stopPlayback === 'function') {
                        stopPlayback();
                    }
                    hasActivePlaybackError = true;
                    hideVodLoadingVisual();
                    return;
                }
                api.resolveStream(item, isSwitchingLink).then(function(newUrl) {
                    if (activeSession !== playSessionId) {
                        return;
                    }
                    var cleanCandidate = String(newUrl || failedUrl || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
                    playUrl(cleanCandidate, item, activeSession);
                }).catch(function() {
                    if (activeSession !== playSessionId) {
                        return;
                    }
                    var fallbackCandidate = String(failedUrl || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
                    playUrl(fallbackCandidate, item, activeSession);
                });
            }, retryDelayMs);
        } else {
            clearPlaybackRetryTimer();
            if (typeof stopPlayback === 'function') {
                stopPlayback();
            }
            hasActivePlaybackError = true;
            hideVodLoadingVisual();
            var errNowTxt = (typeof epgNow !== 'undefined' && epgNow && epgNow.textContent && epgNow.textContent !== 'Loading EPG...') ? epgNow.textContent : 'No EPG Available';
            var errNextTxt = (typeof epgNext !== 'undefined' && epgNext && epgNext.textContent && epgNext.textContent !== 'Loading EPG...') ? epgNext.textContent : '';
            showOSD(formatOsdTitle(item), 'Stream Unavailable (' + String(reason) + ') — Press OK to Retry', errNowTxt, errNextTxt);
            if (failedUrl && !isOverlayOpen) {
                var diagFailedUrl = unwrapProxyStreamUrl(failedUrl);
                proxyFetch(api.proxyUrl + '/stream-diag?url=' + encodeURIComponent(diagFailedUrl))
                    .then(function(r) { return r.json(); })
                    .then(function(d) {
                        var isIdleDiag = Boolean(d && d.verdict && (d.verdict.status === 'idle' || d.verdict.status === 'unknown'));
                        var isHealthyDiag = Boolean(d && d.verdict && d.verdict.status === 'healthy');
                        var summaryText = (!isIdleDiag && !isHealthyDiag && d && d.verdict) ? (d.verdict.summary || d.verdict.reason || d.verdict.label) : '';
                        if (summaryText && activeSession === playSessionId && !(typeof uiVisible !== 'undefined' && uiVisible)) {
                            var isProv = d.verdict.source === 'provider' || d.verdict.status === 'provider_error' || d.verdict.status === 'provider_slow';
                            var statusLabel = isProv ? 'PROVIDER OFFLINE' : 'STREAM ERROR';
                            showOSD(formatOsdTitle(item), statusLabel, summaryText, 'Press OK to Retry • Tools/Settings for options');
                            showToast('📡 ' + summaryText);
                        }
                    })
                    .catch(function() {});
            }
        }
    }

    function resolveVodRedirectPreOpen(rawUrl, item, callback) {
        var clean = String(rawUrl || '').trim();
        if (!clean || clean.indexOf('/stream?url=') !== -1 || !/^https?:\/\//i.test(clean) || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(clean)) {
            callback(clean);
            return;
        }
        var done = false;
        var timer = setTimeout(function() {
            if (!done) {
                done = true;
                callback(clean);
            }
        }, 1800);
        try {
            var q = api.proxyUrl + '/vod-resolve?url=' + encodeURIComponent(clean);
            var effVodHdrs = resolveEffectivePortalHeaders(getActiveProfile(), item);
            var ua = effVodHdrs.userAgent;
            var ref = effVodHdrs.httpReferer;
            var ck = (item && item.streamHeaders && (item.streamHeaders.Cookie || item.streamHeaders.cookie)) || '';
            if (ua) q += '&ua=' + encodeURIComponent(ua);
            if (ref) q += '&referer=' + encodeURIComponent(ref);
            if (ck) q += '&cookie=' + encodeURIComponent(ck);
            proxyFetch(q)
                .then(function(r) { return r.json(); })
                .then(function(info) {
                    if (done) return;
                    done = true;
                    clearTimeout(timer);
                    if (item && info && info.contentType) {
                        item._resolvedContentType = String(info.contentType);
                    }
                    if (info && info.ok && info.finalUrl && /^https?:\/\//i.test(info.finalUrl)) {
                        callback(String(info.finalUrl));
                    } else {
                        callback(clean);
                    }
                })
                .catch(function() {
                    if (done) return;
                    done = true;
                    clearTimeout(timer);
                    callback(clean);
                });
        } catch (eRes) {
            if (!done) {
                done = true;
                clearTimeout(timer);
                callback(clean);
            }
        }
    }

    function playItem(item) {
        if (!item) { return; }
        if (!item.isVod && !item.isEpisode && !item.isCatchup && typeof resolveLiveItemWithCatalogMeta === 'function') { item = resolveLiveItemWithCatalogMeta(item) || item; }
        var nowPlayTs = Date.now();
        var itemBounceKey = String(item.id || '') + '|' + String(item.cmd || '');
        if (!hasActivePlaybackError && currentPlayingItem && itemBounceKey === lastPlayItemKey && (nowPlayTs - lastPlayItemAt) < 400) {
            return;
        }
        lastPlayItemKey = itemBounceKey;
        lastPlayItemAt = nowPlayTs;
        if (!window._parentalUnlocked && isAdultContentItem(item)) {
            if (!currentPlayingItem && !uiVisible) {
                setOverlayVisible(true);
            }
            openPinModal(function() {
                lastPlayItemKey = '';
                lastPlayItemAt = 0;
                playItem(item);
            });
            return;
        }
        if (item.isVod || item.isEpisode || userInteractedSinceBoot) {
            setOverlayVisible(false);
        }
        if (currentPlayingItem && !currentPlayingItem.isVod && !currentPlayingItem.isCatchup && !item.isVod &&
            String(currentPlayingItem.id) !== String(item.id)) {
            previousLiveChannel = currentPlayingItem;
        }
        var mySession = ++playSessionId;
        if (typeof previewProbeDebounceTimer !== 'undefined' && previewProbeDebounceTimer) {
            clearTimeout(previewProbeDebounceTimer);
            previewProbeDebounceTimer = null;
        }
        if (previewEpgTimeout) {
            clearTimeout(previewEpgTimeout);
            previewEpgTimeout = null;
        }
        api.abortShortEpg();
        if (typeof warmPreloadTimer !== 'undefined' && warmPreloadTimer) {
            clearTimeout(warmPreloadTimer);
            warmPreloadTimer = null;
        }
        if (typeof xmltvPrefetchTimer !== 'undefined' && xmltvPrefetchTimer) {
            clearTimeout(xmltvPrefetchTimer);
            xmltvPrefetchTimer = null;
        }
        if (!item.isVod && !item.isEpisode && typeof cancelBackgroundProxyCatalogPrewarm === 'function') {
            cancelBackgroundProxyCatalogPrewarm();
        }
        pendingZapIdx = -1;
        pendingZapListRef = null;
        pendingZapTargetId = '';
        stopPlayback();
        currentPlayingItem = item;
        syncPlayingRowIndicators();
        var prevHadPlaybackErr = Boolean(hasActivePlaybackError);
        isPlaybackHealthy = false;
        hasActivePlaybackError = false;
        isPlayingVod = Boolean(item.isVod || item.isEpisode);
        isPlayingCatchup = false;
        currentPlaybackSpeed = 1;
        vodDurationMs = 0; vodCurrentMs = 0;
        if (typeof vodSessionResumedFromMs !== 'undefined') { vodSessionResumedFromMs = 0; }
        retryCount = 0; shakaDecodeRecoveryCount = 0; shakaEndedLoopCount = 0; shakaLastEndedAt = 0;
        if (shakaDecodeRecoveryTimer) { clearTimeout(shakaDecodeRecoveryTimer); shakaDecodeRecoveryTimer = null; }
        playbackStartedAt = 0;
        item._shakaDecodeRecoveries = 0; item._hadHealthyLiveDrop = false;
        item._prefetchedClearKeys = null; item._prefetchedClearKeysAt = 0; item._prefetchedClearKeyDummy = false;
        item._triedProxyOnce = false; item._proxyCheckedOnce = false; item._bypassDashProxy = false;
        item._pendingSingleProxyFallback = false; item._preferAvPlayLegacyDrm = false;
        item._preferShakaHls = false; item._triedShakaHls = false; item._triedAvPlayHls = false;
        item._relaxShakaRestrictions = false;
        if (typeof resetPerItemPlaybackState === 'function') { resetPerItemPlaybackState(item, prevHadPlaybackErr); }
        item._triedBackupLinkIndices = {};
        try { delete item._isRectReopen; } catch (eClrPlayReopen) { item._isRectReopen = false; }
        try { delete item._pendingRectSeekMs; } catch (eClrPlaySeek) { item._pendingRectSeekMs = 0; }
        skipIntroUsedForId = '';
        lastSkipIntroMeta = null;
        if (typeof exitOsdControlFocus === 'function') {
            exitOsdControlFocus();
        }
        if (typeof hideSkipIntroButton === 'function') {
            hideSkipIntroButton();
        }
        if (item._keepCmdIdx) {
            delete item._keepCmdIdx;
        } else if (Array.isArray(item.cmds) && item.cmds.length > 1 &&
            healthyBackupLinkIdxByChannelId[String(item.id)] !== undefined &&
            healthyBackupLinkIdxByChannelId[String(item.id)] < item.cmds.length) {
            item._cmdIdx = healthyBackupLinkIdxByChannelId[String(item.id)];
        } else {
            item._cmdIdx = 0;
        }
        item._altFormatIdx = 0;
        audioTracks = [];
        textTracks = [];
        audioIdx = 0;
        textIdx = -1;
        hasAppliedSavedTrackPrefs = false;
        var savedMediaPref = getItemMediaPrefs(item);
        if (savedMediaPref && savedMediaPref.aspect) {
            currentAspect = savedMediaPref.aspect;
        } else {
            currentAspect = localStorage.getItem('cfg_default_aspect') || 'PLAYER_DISPLAY_MODE_LETTER_BOX';
        }
        var effectiveSubDefault = (typeof prefSubLang === 'string') ? prefSubLang : (localStorage.getItem('cfg_pref_sub_lang') || '');
        if (savedMediaPref && savedMediaPref.subOn !== undefined) {
            subtitlesEnabled = (savedMediaPref.subOn === false) ? false : true;
        } else {
            subtitlesEnabled = (effectiveSubDefault === 'off') ? false : true;
        }
        if (item.isEpisode) {
            var wasAutoBinge = Boolean(item._fromBingeAutoAdvance);
            try { delete item._fromBingeAutoAdvance; } catch (eDelBinge) { item._fromBingeAutoAdvance = false; }
            bingeSessionState = updateBingeSessionState(bingeSessionState, item, wasAutoBinge);
            if (currentItems.length > 0 && currentItems[0] && currentItems[0].isEpisode) {
                playingEpisodeList = currentItems.slice();
            }
            var nextSnap = findNextEpisode(item);
            if (nextSnap) {
                item.nextEpSnapshot = nextSnap;
            }
        } else {
            bingeSessionState = { seriesKey: '', count: 0, lastEpId: '', startedAt: 0 };
        }
        nextEpDismissedForId = null;
        clearNextEpisodePrompt();

        var cachedEpg = !isPlayingVod ? shortEpgCache[String(item.id)] : null;
        var initialEpgList = (cachedEpg && Array.isArray(cachedEpg.list) && cachedEpg.list.length > 0) ? cachedEpg.list : null;
        if (!initialEpgList && !isPlayingVod && api && typeof api.getLoadedXmltvCatalogSync === 'function') {
            var loadedXmlForOsd = api.getLoadedXmltvCatalogSync();
            if (loadedXmlForOsd) {
                var xmlOsdList = lookupXmltvChannelPrograms(loadedXmlForOsd, item);
                if (xmlOsdList && xmlOsdList.length > 0) {
                    initialEpgList = xmlOsdList;
                }
            }
        }
        var hasM3uEpgConfigured = Boolean(
            api && typeof api.getProviderType === 'function' && api.getProviderType() === 'm3u' &&
            typeof api.getEffectiveXmltvUrls === 'function' && api.getEffectiveXmltvUrls().length > 0
        );
        var isM3uWithoutEpg = Boolean(
            !item.isVod && api && typeof api.getProviderType === 'function' &&
            api.getProviderType() === 'm3u' && !hasM3uEpgConfigured
        );
        var initialNow = item.isVod ? (item.desc || 'Movie / Series') : (isM3uWithoutEpg ? 'No EPG Available' : 'Loading EPG...');
        var initialNext = '';
        if (initialEpgList) {
            var parsedCached = parseShortEpgNowNext(initialEpgList);
            initialNow = parsedCached.now;
            initialNext = parsedCached.next;
        }
        showOSD(formatOsdTitle(item), 'CONNECTING...', initialNow, initialNext, undefined, { deferLogo: true });
        avplayConnectStartedAt = Date.now();
        if (isPlayingVod) {
            var initVodBufCfg = getVodBufferConfig(getPreferredVodBufferSize());
            showVodLoadingVisual(formatOsdTitle(item), 'Connecting to VOD stream • Preparing ' + initVodBufCfg.label + ' Buffer...', 10);
        } else {
            // Arm connect watchdog immediately so even a hanging resolveStream() can never leave CONNECTING... stuck
            startBufferingWatchdog(item, '', mySession);
        }

        api.resolveStream(item, false).then(function(url) {
            if (mySession !== playSessionId) {
                return;
            }
            var cleanUrl = String(url || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
            if (cleanUrl && (cleanUrl.indexOf('|') !== -1 || cleanUrl.toLowerCase().indexOf('%7c') !== -1)) {
                var prePipe = splitM3uPipeHeaders(cleanUrl);
                cleanUrl = prePipe.url;
                attachM3uDrmAndHeaders(item, null, prePipe);
            }
            if (isPlayingVod && isLocalProxyReachable) {
                resolveVodRedirectPreOpen(cleanUrl, item, function(finalVodUrl) {
                    if (mySession !== playSessionId) {
                        return;
                    }
                    playUrl(finalVodUrl, item, mySession);
                });
            } else {
                playUrl(cleanUrl, item, mySession);
            }
        }).catch(function(err) {
            if (mySession !== playSessionId) {
                return;
            }
            clearBufferingWatchdog();
            clearPlaybackRetryTimer();
            stopPlayback();
            hasActivePlaybackError = true;
            hideVodLoadingVisual();
            var linkErrMsg = (err && err.message) ? String(err.message) : 'Failed';
            showOSD(formatOsdTitle(item), 'Stream Link Error (' + linkErrMsg + ') — Press OK to Retry');
        });
    }
    function playCatchupProgram(channel, epgProg) {
        if (!channel || !epgProg) {
            return;
        }
        if (!window._parentalUnlocked && isAdultContentItem(channel)) {
            if (!currentPlayingItem && !uiVisible) {
                setOverlayVisible(true);
            }
            openPinModal(function() {
                playCatchupProgram(channel, epgProg);
            });
            return;
        }
        setOverlayVisible(false);
        var mySession = ++playSessionId;
        stopPlayback();
        var chOvrCu = (typeof getChannelOverride === 'function') ? getChannelOverride(channel) : null;
        var catchupItem = {
            id: 'arch_' + channel.id + '_' + epgProg.start_timestamp,
            name: channel.name + ' — ' + epgProg.name,
            cmd: channel.cmd,
            isVod: false,
            isCatchup: true,
            catchupTypeOverride: (chOvrCu && chOvrCu.catchupType && chOvrCu.catchupType !== 'auto') ? chOvrCu.catchupType : '',
            channelRef: channel,
            epgProgRef: epgProg
        };
        currentPlayingItem = catchupItem;
        syncPlayingRowIndicators();
        isPlaybackHealthy = false;
        hasActivePlaybackError = false;
        isPlayingVod = false;
        isPlayingCatchup = true;
        currentPlaybackSpeed = 1;
        retryCount = 0;
        playbackStartedAt = 0;
        audioTracks = [];
        textTracks = [];
        audioIdx = 0;
        textIdx = -1;
        hasAppliedSavedTrackPrefs = false;
        var catchupPref = getItemMediaPrefs(channel);
        if (catchupPref && catchupPref.aspect) {
            currentAspect = catchupPref.aspect;
        } else {
            currentAspect = localStorage.getItem('cfg_default_aspect') || 'PLAYER_DISPLAY_MODE_LETTER_BOX';
        }
        var catchupSubDef = (typeof prefSubLang === 'string') ? prefSubLang : (localStorage.getItem('cfg_pref_sub_lang') || '');
        if (catchupPref && catchupPref.subOn !== undefined) {
            subtitlesEnabled = (catchupPref.subOn === false) ? false : true;
        } else {
            subtitlesEnabled = (catchupSubDef === 'off') ? false : true;
        }
        vodDurationMs = Math.max(0, (Number(epgProg.stop_timestamp) - Number(epgProg.start_timestamp)) * 1000);
        vodCurrentMs = 0;
        showOSD(catchupItem.name, 'CATCH-UP', 'Archive: ' + epgProg.timeLabel, epgProg.descr || '');
        api.createArchiveLink(channel, epgProg).then(function(url) {
            if (mySession !== playSessionId) {
                return;
            }
            var cleanArchiveUrl = String(url || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
            catchupItem.cmd = cleanArchiveUrl;
            setOverlayVisible(false);
            pushRecentItem(channel);
            playUrl(cleanArchiveUrl, catchupItem, mySession);
        }).catch(function(err) {
            if (mySession !== playSessionId) {
                return;
            }
            clearPlaybackRetryTimer();
            stopPlayback();
            hasActivePlaybackError = true;
            var archErrMsg = (err && err.message) ? String(err.message) : 'Failed';
            showOSD(channel.name, 'Archive Unavailable (' + archErrMsg + ') — Press OK to Retry');
        });
    }
