'use strict';
    function normalizeCustomProxyUrl(raw) {
        var s = String(raw || '').trim();
        if (!s) {
            return '';
        }
        if (!/^https?:\/\//i.test(s)) {
            if (/^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:\/.*)?$/.test(s) || /^localhost(?::\d+)?(?:\/.*)?$/i.test(s)) {
                s = 'http://' + s;
            } else {
                return '';
            }
        }
        return s.replace(/\/+$/, '');
    }
    function getCustomProxyUrl() {
        try {
            if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
                return normalizeCustomProxyUrl(localStorage.getItem('cfg_custom_proxy_url'));
            }
        } catch (eCp) {}
        return '';
    }
    function syncCustomProxyUrlField() {
        if (typeof inpCustomProxyUrlEl !== 'undefined' && inpCustomProxyUrlEl) {
            inpCustomProxyUrlEl.value = getCustomProxyUrl();
        }
    }
    function saveCustomProxyUrlFromSettings() {
        if (typeof inpCustomProxyUrlEl === 'undefined' || !inpCustomProxyUrlEl) {
            return '';
        }
        var clean = normalizeCustomProxyUrl(inpCustomProxyUrlEl.value);
        inpCustomProxyUrlEl.value = clean;
        try {
            if (typeof safeSetStorage === 'function') {
                safeSetStorage('cfg_custom_proxy_url', clean);
            } else if (typeof localStorage !== 'undefined' && localStorage) {
                localStorage.setItem('cfg_custom_proxy_url', clean);
            }
        } catch (eSaveCp) {}
        if (typeof api !== 'undefined' && api) {
            api.proxyUrl = clean || PROXY_URL;
        }
        lastProxyHealthyAt = 0;
        isLocalProxyReachable = false;
        return clean;
    }
    function isValidNonLoopbackIpv4(ip) {
        var s = String(ip || '').trim();
        return Boolean(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s) && s !== '0.0.0.0' && s.indexOf('127.') !== 0);
    }
    function getTizenPlatformMajorVersion() {
        try {
            if (typeof tizen !== 'undefined' && tizen && tizen.systeminfo && typeof tizen.systeminfo.getCapability === 'function') {
                var rawVer = String(tizen.systeminfo.getCapability('http://tizen.org/feature/platform.version') || '').trim();
                var parsed = parseInt(rawVer, 10);
                if (!isNaN(parsed) && parsed > 0) {
                    return parsed;
                }
            }
        } catch (ePv) {}
        return 0;
    }
    function refreshTvLanIpAsync() {
        try {
            if (typeof webapis !== 'undefined' && webapis && webapis.network && typeof webapis.network.getIp === 'function') {
                var syncIp = String(webapis.network.getIp() || '').trim();
                if (isValidNonLoopbackIpv4(syncIp)) {
                    cachedTvLanIp = syncIp;
                }
            }
        } catch (eSyncIp) {}
        try {
            if (typeof tizen !== 'undefined' && tizen && tizen.systeminfo && typeof tizen.systeminfo.getPropertyValue === 'function') {
                var netTypes = ['WIFI_NETWORK', 'ETHERNET_NETWORK'];
                for (var ni = 0; ni < netTypes.length; ni++) {
                    tizen.systeminfo.getPropertyValue(netTypes[ni], function(netObj) {
                        var ip = netObj && netObj.ipAddress ? String(netObj.ipAddress).trim() : '';
                        if (isValidNonLoopbackIpv4(ip)) {
                            cachedTvLanIp = ip;
                        }
                    }, function() {});
                }
            }
        } catch (eAsyncIp) {}
    }
    function getTvLanIpProxyCandidates() {
        var list = [];
        var seenIp = {};
        function pushIp(rawIp) {
            var ip = String(rawIp || '').trim();
            if (isValidNonLoopbackIpv4(ip) && !seenIp[ip]) {
                seenIp[ip] = true;
                list.push('http://' + ip + ':3001', 'http://' + ip + ':3000');
            }
        }
        try {
            if (typeof webapis !== 'undefined' && webapis && webapis.network && typeof webapis.network.getIp === 'function') {
                pushIp(webapis.network.getIp());
            }
        } catch (eTvIp) {}
        if (typeof cachedTvLanIp === 'string' && cachedTvLanIp) {
            pushIp(cachedTvLanIp);
        }
        return list;
    }
    function formatShakaDirectErrorTag(useDashProxy) {
        if (useDashProxy) {
            return ' PROXY)';
        }
        var errTag = (typeof lastProxyWakeError === 'string' && lastProxyWakeError) ?
            String(lastProxyWakeError).replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 24) : '';
        return errTag ? (' DIRECT/' + errTag + ')') : ' DIRECT)';
    }
    function markLocalProxyHealthy(resolvedBaseUrl) {
        if (resolvedBaseUrl && /^https?:\/\//i.test(String(resolvedBaseUrl)) && typeof api !== 'undefined' && api) {
            api.proxyUrl = String(resolvedBaseUrl).replace(/\/+$/, '');
        }
        isLocalProxyReachable = true;
        lastProxyHealthyAt = Date.now();
        lastProxyWakeError = '';
        proxyRecoveryAttempts = 0;
        if (proxyRecoveryTimer) {
            clearTimeout(proxyRecoveryTimer);
            proxyRecoveryTimer = null;
        }
        showServiceBanner('');
    }
    function scheduleSilentProxyRecovery() {
        if (isLocalProxyReachable || isAppExiting || proxyRecoveryTimer || proxyRecoveryAttempts >= 4) {
            return;
        }
        var delays = [3000, 5000, 8000, 12000];
        var delayMs = delays[proxyRecoveryAttempts] || 12000;
        proxyRecoveryAttempts++;
        proxyRecoveryTimer = setTimeout(function() {
            proxyRecoveryTimer = null;
            if (isLocalProxyReachable || isAppExiting) {
                return;
            }
            verifyProxyReachable(4, { silent: true }).then(function(ok) {
                if (!ok && !isAppExiting) {
                    scheduleSilentProxyRecovery();
                }
            });
        }, delayMs);
    }
    function proxyFetch(url, opts) {
        var finalOpts = extendObj({}, opts || {});
        if (opts && opts.headers) {
            finalOpts.headers = extendObj({}, opts.headers);
        }
        var fetchPromise = (typeof window !== 'undefined' && typeof window.__tizenSimFetch === 'function') ?
            window.__tizenSimFetch(url, finalOpts) :
            fetch(url, finalOpts);
        if (isLocalProxyTargetUrl(url) && fetchPromise && typeof fetchPromise.then === 'function') {
            return fetchPromise.then(function(res) {
                if (res && typeof res.status === 'number' && res.status > 0 && res.status < 500) {
                    markLocalProxyHealthy();
                }
                return res;
            });
        }
        return fetchPromise;
    }
    function pingProxyCandidate(baseUrl) {
        if (typeof window !== 'undefined' && window.__tizenSimTelemetry) {
            return Promise.resolve(true);
        }
        if (!baseUrl || !/^https?:\/\//i.test(String(baseUrl))) {
            return Promise.resolve(false);
        }
        return new Promise(function(resolve) {
            var controller = (typeof window !== 'undefined' && typeof window.AbortController !== 'undefined') ? new window.AbortController() : null;
            var timer = setTimeout(function() {
                if (controller) {
                    controller.abort();
                }
                resolve(false);
            }, 2500);
            // Preflight-free GET /health (no custom headers) avoids CORS OPTIONS overhead when proxy is busy
            var healthUrl = String(baseUrl).replace(/\/+$/, '') + '/health';
            var reqOpts = {
                method: 'GET',
                cache: 'no-store',
                signal: controller ? controller.signal : undefined
            };
            var reqPromise = (typeof window !== 'undefined' && typeof window.__tizenSimFetch === 'function') ?
                window.__tizenSimFetch(healthUrl, reqOpts) :
                fetch(healthUrl, reqOpts);
            reqPromise.then(function(res) {
                if (!res || res.status !== 200) {
                    clearTimeout(timer);
                    resolve(false);
                    return;
                }
                if (typeof res.json === 'function') {
                    res.json().then(function(data) {
                        clearTimeout(timer);
                        resolve(Boolean(data && (data.status === 'ok' || data.ok === true)));
                    }).catch(function() {
                        clearTimeout(timer);
                        resolve(false);
                    });
                    return;
                }
                clearTimeout(timer);
                resolve(false);
            }).catch(function() {
                clearTimeout(timer);
                resolve(false);
            });
        });
    }
    function verifyProxyReachable(maxAttempts, opts) {
        if (typeof window !== 'undefined' && window.__tizenSimTelemetry) {
            markLocalProxyHealthy();
            return Promise.resolve(true);
        }
        var forceProbe = Boolean(opts && opts.force);
        if (!forceProbe && isLocalProxyReachable && typeof api !== 'undefined' && api && api.proxyUrl &&
            lastProxyHealthyAt > 0 && (Date.now() - lastProxyHealthyAt) < 15000) {
            return Promise.resolve(true);
        }
        if (activeProxyVerifyPromise) {
            return activeProxyVerifyPromise;
        }
        var silent = Boolean(opts && opts.silent);
        var attempts = 0;
        var limit = maxAttempts || 22;
        var originCandidate = (typeof window !== 'undefined' && window.location && /^https?:\/\//i.test(window.location.origin || '')) ?
            String(window.location.origin).replace(/\/+$/, '') :
            '';
        function buildCandidates() {
            var rawCandidates = [];
            var customProxy = typeof getCustomProxyUrl === 'function' ? getCustomProxyUrl() : '';
            if (customProxy) {
                rawCandidates.push(customProxy);
            }
            if (typeof api !== 'undefined' && api && api.proxyUrl) {
                rawCandidates.push(String(api.proxyUrl).replace(/\/+$/, ''));
            }
            rawCandidates.push(
                PROXY_URL,
                FALLBACK_PROXY_URL,
                'http://127.0.0.2:3001',
                'http://127.0.0.2:3000',
                'http://localhost:3001',
                'http://localhost:3000'
            );
            var tvLanCands = typeof getTvLanIpProxyCandidates === 'function' ? getTvLanIpProxyCandidates() : [];
            for (var tli = 0; tli < tvLanCands.length; tli++) {
                rawCandidates.push(tvLanCands[tli]);
            }
            if (originCandidate) {
                rawCandidates.push(originCandidate);
            }
            var dedup = [];
            for (var ci = 0; ci < rawCandidates.length; ci++) {
                var cand = rawCandidates[ci];
                if (cand && dedup.indexOf(cand) === -1) {
                    dedup.push(cand);
                }
            }
            return dedup;
        }
        function probeCandidateRound() {
            var candidates = buildCandidates();
            if (candidates.length === 0) {
                return Promise.resolve(false);
            }
            var firstCand = candidates[0];
            return pingProxyCandidate(firstCand).then(function(firstOk) {
                if (firstOk) {
                    markLocalProxyHealthy(firstCand);
                    return true;
                }
                if (candidates.length <= 1) {
                    return false;
                }
                // Probe remaining fallback hosts in parallel so a stalled 127.0.0.1 on Tizen 10
                // never delays reaching 127.0.0.2 or the TV's own LAN IP.
                return new Promise(function(resolveRound) {
                    var rest = candidates.slice(1);
                    var remaining = rest.length;
                    var resolved = false;
                    for (var ri = 0; ri < rest.length; ri++) {
                        (function(targetBase) {
                            pingProxyCandidate(targetBase).then(function(ok) {
                                if (resolved) {
                                    return;
                                }
                                if (ok) {
                                    resolved = true;
                                    markLocalProxyHealthy(targetBase);
                                    resolveRound(true);
                                    return;
                                }
                                remaining--;
                                if (remaining <= 0) {
                                    resolved = true;
                                    resolveRound(false);
                                }
                            }, function() {
                                if (resolved) {
                                    return;
                                }
                                remaining--;
                                if (remaining <= 0) {
                                    resolved = true;
                                    resolveRound(false);
                                }
                            });
                        })(rest[ri]);
                    }
                });
            });
        }
        function tryNext() {
            attempts++;
            return probeCandidateRound().then(function(okAny) {
                if (okAny) {
                    return true;
                }
                if (attempts < limit) {
                    var retryDelayMs = attempts <= 8 ? 150 : (attempts <= 16 ? 300 : 450);
                    return new Promise(function(r) {
                        setTimeout(r, retryDelayMs);
                    }).then(tryNext);
                }
                isLocalProxyReachable = false;
                if (!silent) {
                    var wakeSuffix = (typeof lastProxyWakeError === 'string' && lastProxyWakeError) ? (' [' + lastProxyWakeError + ']') : '';
                    showServiceBanner('Warning: Local proxy service (' + resolveLocalServiceId() + ') is not responding' + wakeSuffix + '.');
                }
                scheduleSilentProxyRecovery();
                return false;
            });
        }
        activeProxyVerifyPromise = tryNext().then(function(ok) {
            activeProxyVerifyPromise = null;
            return ok;
        }, function() {
            activeProxyVerifyPromise = null;
            return false;
        });
        return activeProxyVerifyPromise;
    }
    function recordProxyWakeErr(err, fallbackCode) {
        if (typeof lastProxyWakeError === 'string' && lastProxyWakeError) {
            return;
        }
        var raw = (err && (err.name || err.message)) ? String(err.name || err.message) : String(fallbackCode || '');
        var clean = raw.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 24);
        if (clean) {
            lastProxyWakeError = clean;
        }
    }
    function loadWrtServiceModule(cb) {
        var win = typeof window !== 'undefined' ? window : null;
        if (win && (typeof win.__vortixWrtService === 'function' || (win.__vortixWrtServiceMod && typeof win.__vortixWrtServiceMod.startService === 'function'))) {
            cb();
            return;
        }
        try {
            if (typeof require === 'function') {
                var cjsWrt = require('wrt:service');
                if (cjsWrt && win) {
                    win.__vortixWrtServiceMod = cjsWrt;
                    if (typeof cjsWrt.Service === 'function') {
                        win.__vortixWrtService = cjsWrt.Service;
                    }
                    cb();
                    return;
                }
            }
        } catch (eCjsWrt) {}
        var tizenMajor = typeof getTizenPlatformMajorVersion === 'function' ? getTizenPlatformMajorVersion() : 0;
        if (tizenMajor > 0 && tizenMajor < 9) {
            cb();
            return;
        }
        if (!win || typeof document === 'undefined' || !document || typeof document.createElement !== 'function' || !document.head || typeof win.addEventListener !== 'function') {
            cb();
            return;
        }
        var settled = false;
        var timer = null;
        function finish() {
            if (settled) {
                return;
            }
            settled = true;
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            try {
                win.removeEventListener('vortix-wrt-service', finish);
            } catch (eRm) {}
            cb();
        }
        win.addEventListener('vortix-wrt-service', finish);
        timer = setTimeout(finish, 2500);
        try {
            var s = document.createElement('script');
            s.type = 'module';
            s.text = "import * as wrtSvc from 'wrt:service'; window.__vortixWrtServiceMod = wrtSvc; window.__vortixWrtService = wrtSvc && (wrtSvc.Service || (wrtSvc.default && wrtSvc.default.Service)); window.dispatchEvent(new Event('vortix-wrt-service'));";
            s.onerror = finish;
            document.head.appendChild(s);
        } catch (eMod) {
            finish();
        }
    }
    function tryStartViaWrtService(svcId, onOk, onFallback) {
        var win = typeof window !== 'undefined' ? window : null;
        var WrtServiceCtor = (win && typeof win.__vortixWrtService === 'function') ? win.__vortixWrtService : null;
        var wrtMod = (win && win.__vortixWrtServiceMod) ? win.__vortixWrtServiceMod : null;
        if (!WrtServiceCtor && !(wrtMod && typeof wrtMod.startService === 'function')) {
            onFallback();
            return;
        }
        var settled = false;
        function okOnce() {
            if (settled) {
                return;
            }
            settled = true;
            onOk();
        }
        function errOnce(err) {
            if (settled) {
                return;
            }
            settled = true;
            recordProxyWakeErr(err, 'WRT_SVC_ERR');
            onFallback();
        }
        try {
            if (WrtServiceCtor) {
                activeWrtServiceHandle = new WrtServiceCtor(svcId);
                if (!activeWrtServiceHandle || typeof activeWrtServiceHandle.start !== 'function') {
                    errOnce(new Error('WRT_NO_START'));
                    return;
                }
                var ret;
                if (activeWrtServiceHandle.start.length >= 1) {
                    ret = activeWrtServiceHandle.start(okOnce, errOnce);
                } else {
                    try {
                        ret = activeWrtServiceHandle.start();
                    } catch (eZeroArg) {
                        ret = activeWrtServiceHandle.start(okOnce, errOnce);
                    }
                }
                if (ret && typeof ret.then === 'function') {
                    ret.then(okOnce, errOnce);
                } else if (activeWrtServiceHandle.start.length === 0) {
                    okOnce();
                }
                return;
            }
            if (wrtMod && typeof wrtMod.startService === 'function') {
                var sRet = wrtMod.startService(svcId);
                if (sRet && typeof sRet.then === 'function') {
                    sRet.then(okOnce, errOnce);
                } else {
                    okOnce();
                }
                return;
            }
        } catch (eWrt) {
            errOnce(eWrt);
            return;
        }
        onFallback();
    }
    function wakeLocalService(opts) {
        if (typeof window !== 'undefined' && window.__tizenSimTelemetry) {
            markLocalProxyHealthy();
            return Promise.resolve(true);
        }
        if (typeof refreshTvLanIpAsync === 'function') {
            refreshTvLanIpAsync();
        }
        lastProxyWakeError = '';
        if (typeof getCustomProxyUrl === 'function' && getCustomProxyUrl()) {
            return verifyProxyReachable(6, opts);
        }
        var svcId = resolveLocalServiceId();
        var webSvcCapReportedFalse = false;
        try {
            if (typeof tizen !== 'undefined' && tizen.systeminfo && typeof tizen.systeminfo.getCapability === 'function') {
                if (tizen.systeminfo.getCapability('http://tizen.org/feature/web.service') === false) {
                    webSvcCapReportedFalse = true;
                }
            }
        } catch (eCap) {}
        function finishProbe(attempts) {
            return verifyProxyReachable(attempts, opts).then(function(ok) {
                if (!ok && !lastProxyWakeError) {
                    lastProxyWakeError = webSvcCapReportedFalse ? 'NO_WEB_SVC' : 'SVC_UNREACH';
                }
                return ok;
            });
        }
        // Ask first: on Tizen 10 calling start() on an already-running service can stall,
        // so probe once across loopback + 127.0.0.2 + TV LAN IP before attempting service launch.
        return verifyProxyReachable(1, { silent: true }).then(function(alreadyUp) {
            if (alreadyUp) {
                return true;
            }
            return new Promise(function(resolve) {
                function tryDirectLaunch(targetId, nextFallback) {
                    try {
                        if (typeof tizen !== 'undefined' && tizen.application && typeof tizen.application.launch === 'function') {
                            tizen.application.launch(targetId, function() {
                                finishProbe(22).then(resolve);
                            }, function(errLaunch) {
                                recordProxyWakeErr(errLaunch, 'LAUNCH_ERR');
                                if (typeof nextFallback === 'function') {
                                    nextFallback();
                                } else {
                                    finishProbe(12).then(resolve);
                                }
                            });
                            return;
                        }
                    } catch (eLaunchFallback) {
                        recordProxyWakeErr(eLaunchFallback, 'LAUNCH_EXC');
                    }
                    if (typeof nextFallback === 'function') {
                        nextFallback();
                    } else {
                        finishProbe(10).then(resolve);
                    }
                }
                function tryLaunchFallbacks() {
                    var altId = (typeof DEFAULT_SERVICE_ID === 'string' && DEFAULT_SERVICE_ID && DEFAULT_SERVICE_ID !== svcId) ? DEFAULT_SERVICE_ID : '';
                    tryDirectLaunch(svcId, altId ? function() {
                        tryDirectLaunch(altId, function() {
                            finishProbe(10).then(resolve);
                        });
                    } : null);
                }
                function launchViaLegacyTizenApis() {
                    try {
                        if (typeof tizen !== 'undefined' && tizen.application && tizen.application.launchAppControl && typeof tizen.ApplicationControl === 'function') {
                            tizen.application.launchAppControl(
                                new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/service'),
                                svcId,
                                function() {
                                    finishProbe(24).then(resolve);
                                },
                                function(errSvcOp) {
                                    recordProxyWakeErr(errSvcOp, 'SVC_OP_ERR');
                                    try {
                                        tizen.application.launchAppControl(
                                            new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/default'),
                                            svcId,
                                            function() {
                                                finishProbe(22).then(resolve);
                                            },
                                            function(errDefault) {
                                                recordProxyWakeErr(errDefault, 'APPCTL_ERR');
                                                tryLaunchFallbacks();
                                            }
                                        );
                                        return;
                                    } catch (eDefOp) {
                                        recordProxyWakeErr(eDefOp, 'APPCTL_EXC');
                                    }
                                    tryLaunchFallbacks();
                                }
                            );
                            return;
                        }
                    } catch (ex) {
                        recordProxyWakeErr(ex, 'APPCTL_EXC');
                    }
                    finishProbe(6).then(resolve);
                }
                loadWrtServiceModule(function() {
                    tryStartViaWrtService(svcId, function() {
                        finishProbe(28).then(resolve);
                    }, launchViaLegacyTizenApis);
                });
            });
        });
    }

    function collectChannelCmdList(c, rawPrimaryCmd, primaryUseTmp) {
        if (!c || !Array.isArray(c.cmds) || c.cmds.length <= 1) {
            return null;
        }
        var list = [];
        var seen = {};
        if (rawPrimaryCmd) {
            seen[rawPrimaryCmd] = true;
            list.push({ cmd: rawPrimaryCmd, useTmp: primaryUseTmp ? 1 : 0 });
        }
        for (var i = 0; i < c.cmds.length && list.length < 4; i++) {
            var entry = c.cmds[i];
            if (!entry) {
                continue;
            }
            var u = String(entry.url || entry.cmd || '').trim();
            if (!u || seen[u]) {
                continue;
            }
            seen[u] = true;
            var isTmp = String(entry.use_http_tmp_link) === '1' ||
                /^(?:ffrt\d*|auto|solution)\s+/i.test(u) ||
                u.indexOf('/ch/') !== -1;
            list.push({ cmd: u, useTmp: isTmp ? 1 : 0 });
        }
        return list.length > 1 ? list : null;
    }

    function normalizeChannelObj(c, defaultIdx, fallbackGenreId) {
        var hasArchive = String(c.enable_tv_archive) === '1' || Number(c.tv_archive_duration) > 0;
        var firstCmdObj = (Array.isArray(c.cmds) && c.cmds.length > 0 && c.cmds[0]) ? c.cmds[0] : null;
        var rawCmd = String(c.cmd || (firstCmdObj && (firstCmdObj.url || firstCmdObj.cmd)) || '').trim();
        var useTmp = String(c.use_http_tmp_link) === '1' ||
            (firstCmdObj && String(firstCmdObj.use_http_tmp_link) === '1') ||
            /^(?:ffrt\d*|auto|solution)\s+/i.test(rawCmd) ||
            rawCmd.indexOf('/ch/') !== -1;
        var rawGenre = (c.tv_genre_id !== undefined && c.tv_genre_id !== null && String(c.tv_genre_id) !== '' && String(c.tv_genre_id) !== '0') ?
            c.tv_genre_id :
            (fallbackGenreId || '*');
        var multiCmds = collectChannelCmdList(c, rawCmd, useTmp);
        var chObj = {
            id: String(c.id || defaultIdx),
            num: Number(c.number) || defaultIdx,
            name: String(c.name || 'Channel ' + defaultIdx),
            cmd: rawCmd,
            useTmpLink: useTmp ? 1 : 0,
            genreId: String(rawGenre).trim(),
            logo: String(c.logo || ''),
            archive: hasArchive ? 1 : 0,
            archiveDuration: Number(c.tv_archive_duration) || (hasArchive ? 168 : 0),
            censored: String(c.censored) === '1' ? 1 : 0,
            isVod: false,
            isSeries: false
        };
        if (multiCmds) {
            chObj.cmds = multiCmds;
        }
        return chObj;
    }

    function updateAccountBadgeFromProfile(profile) {
        if (!accountBadgeEl) {
            return;
        }
        accountBadgeEl.classList.remove('warn');
        accountBadgeEl.classList.remove('connecting');
        if (!profile || typeof profile !== 'object') {
            accountBadgeEl.textContent = '✓ Connected';
            return;
        }
        if (String(profile.blocked) === '1' || Number(profile.status) === 2) {
            accountInfoText = 'Account Blocked';
            accountBadgeEl.textContent = '⚠ ' + accountInfoText;
            accountBadgeEl.classList.add('warn');
            return;
        }
        var dateOnly = extractStalkerExpiryString(profile);
        var acct = (profile.account_info && typeof profile.account_info === 'object') ? profile.account_info : null;
        var rawPlan = profile.tariff_plan_name || profile.tariff_plan || (acct && (acct.tariff_plan_name || acct.tariff_plan)) || '';
        var cleanPlan = String(rawPlan || '').trim();
        var planSuffix = (cleanPlan && cleanPlan !== '0') ? (' • ' + cleanPlan) : '';
        if (dateOnly) {
            accountInfoText = 'Exp: ' + dateOnly + planSuffix;
            accountBadgeEl.textContent = accountInfoText;
        } else if (profile.fname || profile.login) {
            accountInfoText = String(profile.fname || profile.login) + planSuffix;
            accountBadgeEl.textContent = '● ' + accountInfoText;
        } else {
            accountInfoText = 'Active MAC' + planSuffix;
            accountBadgeEl.textContent = '● ' + accountInfoText;
        }
    }

    function extractStalkerExpiryString(profile) {
        if (!profile || typeof profile !== 'object') {
            return '';
        }
        var acct = (profile.account_info && typeof profile.account_info === 'object') ? profile.account_info :
            ((profile.info && typeof profile.info === 'object') ? profile.info : null);
        var candidates = [
            profile.expire_billing_date,
            profile.end_date,
            profile.tariff_expired_date,
            profile.expire_date,
            profile.exp_date,
            profile.expired,
            acct && acct.expire_billing_date,
            acct && acct.end_date,
            acct && acct.tariff_expired_date,
            acct && acct.expire_date,
            acct && acct.exp_date,
            acct && acct.phone,
            profile.phone
        ];
        for (var i = 0; i < candidates.length; i++) {
            var raw = candidates[i];
            if (raw === null || raw === undefined) {
                continue;
            }
            var str = String(raw).trim();
            if (!str) {
                continue;
            }
            str = str.replace(/^(?:exp(?:ires|ire|iry)?|valid\s*until|billing\s*date)\s*[:\-]?\s*/i, '').trim();
            if (!str || str === '0' || /^0000[-\/.]00[-\/.]00/.test(str) || /^(?:null|undefined|none|n\/a|false|-+)$/i.test(str)) {
                continue;
            }
            if (/unlimited|never|lifetime|infinite/i.test(str)) {
                return 'Unlimited';
            }
            if (/^\d{10,13}$/.test(str)) {
                var tsNum = Number(str);
                if (tsNum > 1000000000) {
                    var ms = str.length <= 10 ? tsNum * 1000 : tsNum;
                    var d = new Date(ms);
                    if (!isNaN(d.getTime())) {
                        var yyyy = d.getFullYear();
                        var mm = ('0' + (d.getMonth() + 1)).slice(-2);
                        var dd = ('0' + d.getDate()).slice(-2);
                        return yyyy + '-' + mm + '-' + dd;
                    }
                }
            }
            var isoMatch = str.match(/^(\d{4}[-\/.]\d{2}[-\/.]\d{2}|\d{2}[-\/.]\d{2}[-\/.]\d{4})/);
            if (isoMatch) {
                return isoMatch[1];
            }
            var cleanedHuman = str.replace(/,?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?$/i, '').trim();
            if (/\b20\d{2}\b/.test(cleanedHuman) || /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(cleanedHuman)) {
                return cleanedHuman;
            }
            if (cleanedHuman) {
                return cleanedHuman.split(' ')[0];
            }
        }
        return '';
    }

    function updateAccountBadgeFromXtream(userInfo) {
        if (!accountBadgeEl) {
            return;
        }
        accountBadgeEl.classList.remove('warn');
        accountBadgeEl.classList.remove('connecting');
        if (!userInfo || typeof userInfo !== 'object') {
            accountBadgeEl.textContent = '✓ Xtream Active';
            return;
        }
        var statusStr = userInfo.status ? String(userInfo.status).trim() : 'Active';
        if (statusStr && statusStr.toLowerCase() !== 'active') {
            accountInfoText = 'Xtream ' + statusStr;
            accountBadgeEl.textContent = '⚠ ' + accountInfoText;
            accountBadgeEl.classList.add('warn');
            return;
        }
        var connSuffix = '';
        if (userInfo.max_connections !== undefined && userInfo.max_connections !== null && String(userInfo.max_connections) !== '0' && String(userInfo.max_connections) !== '') {
            connSuffix = ' • ' + Number(userInfo.active_cons || 0) + '/' + String(userInfo.max_connections) + ' Conns';
        }
        var expDate = userInfo.exp_date;
        if (expDate && String(expDate) !== 'null' && String(expDate) !== '0') {
            var sec = Number(expDate);
            if (!isNaN(sec) && sec > 1000000000) {
                var d = new Date(sec * 1000);
                var yyyy = d.getFullYear();
                var mm = ('0' + (d.getMonth() + 1)).slice(-2);
                var dd = ('0' + d.getDate()).slice(-2);
                accountInfoText = 'Exp: ' + yyyy + '-' + mm + '-' + dd + connSuffix;
                accountBadgeEl.textContent = accountInfoText;
                return;
            }
        }
        if (expDate === null || String(expDate) === '0') {
            accountInfoText = 'Exp: Unlimited' + connSuffix;
            accountBadgeEl.textContent = accountInfoText;
            return;
        }
        accountInfoText = String(userInfo.username || 'Xtream Active') + connSuffix;
        accountBadgeEl.textContent = '● ' + accountInfoText;
    }

    function createSessionSwitchedError() {
        var err = new Error('Portal session switched');
        err.isSessionSwitched = true;
        return err;
    }
    function isSessionSwitchedOrAbortError(err) {
        if (!err) {
            return false;
        }
        if (err.isSessionSwitched || err.isAborted || err.name === 'AbortError') {
            return true;
        }
        var msg = String(err.message || err || '');
        return msg === 'Portal session switched' || msg.indexOf('Portal session switched') !== -1 || /\bAbortError\b/i.test(msg);
    }

    function StalkerAPI(proxyUrl) {
        this.proxyUrl = proxyUrl;
        this.token = '';
        this.sessionEpoch = 0;
        this.parentalPin = localStorage.getItem('cfg_pin') || '0000';
        this.watchdogTimer = null;
        this.seriesModule = null;
        this.handshakePromise = null;
        this.authPromise = null;
        this.xtreamAuthPromise = null;
        this.liveRefreshPromise = null;
        this.vodCategoriesPromise = null;
        this.seriesCategoriesPromise = null;
        this.xtreamVodPromise = null;
        this.xtreamSeriesPromise = null;
        this.xtreamVodStreamsCache = null;
        this.xtreamSeriesCache = null;
        this.xtreamVodByCatCache = {};
        this.xtreamVodByCatKeys = [];
        this.xtreamSeriesByCatCache = {};
        this.xtreamSeriesByCatKeys = [];
        this.xtreamLiveByCatCache = {};
        this.xtreamLiveByCatKeys = [];
        this.stalkerLiveByCatCache = {};
        this.stalkerLiveByCatKeys = [];
        this.xtreamLiveSearchCache = null;
        this.xtreamLiveSearchPromise = null;
        this.xtreamInfoCache = {};
        this.xtreamInfoKeys = [];
        this.xtreamInfoInFlight = {};
        this.m3uCatalogCache = null;
        this.m3uLoadPromise = null;
        this.m3uLoadPromiseKey = '';
        this.activeShortEpgController = null;
        this.activeCatalogControllers = [];
    }
    StalkerAPI.prototype.registerCatalogController = function(ctrl) {
        if (!ctrl) {
            return;
        }
        if (!this.activeCatalogControllers) {
            this.activeCatalogControllers = [];
        }
        this.activeCatalogControllers.push(ctrl);
    };
    StalkerAPI.prototype.unregisterCatalogController = function(ctrl) {
        if (!ctrl || !Array.isArray(this.activeCatalogControllers)) {
            return;
        }
        var idx = this.activeCatalogControllers.indexOf(ctrl);
        if (idx !== -1) {
            this.activeCatalogControllers.splice(idx, 1);
        }
    };
    StalkerAPI.prototype.abortAllCatalogRequests = function() {
        if (!Array.isArray(this.activeCatalogControllers)) {
            this.activeCatalogControllers = [];
            return;
        }
        var list = this.activeCatalogControllers;
        this.activeCatalogControllers = [];
        for (var i = 0; i < list.length; i++) {
            if (list[i]) {
                try {
                    list[i].abort();
                } catch (eAbCat) {}
            }
        }
    };
    StalkerAPI.prototype.abortShortEpg = function() {
        if (this.activeShortEpgController) {
            try {
                this.activeShortEpgController.abort();
            } catch (eAb) {}
            this.activeShortEpgController = null;
        }
    };
    StalkerAPI.prototype.getProviderType = function() {
        var prof = getActiveProfile();
        if (prof && (prof.type === 'xtream' || prof.type === 'm3u')) {
            return prof.type;
        }
        return 'stalker';
    };
    StalkerAPI.prototype.resetProviderCaches = function() {
        this.abortShortEpg();
        this.abortAllCatalogRequests();
        this.sessionEpoch = (this.sessionEpoch || 0) + 1;
        this.token = '';
        this.seriesModule = null;
        this.handshakePromise = null;
        this.authPromise = null;
        this.xtreamAuthPromise = null;
        this.liveRefreshPromise = null;
        this.vodCategoriesPromise = null;
        this.seriesCategoriesPromise = null;
        this.xtreamVodPromise = null;
        this.xtreamSeriesPromise = null;
        this.xtreamVodStreamsCache = null;
        this.xtreamSeriesCache = null;
        this.xtreamVodByCatCache = {};
        this.xtreamVodByCatKeys = [];
        this.xtreamSeriesByCatCache = {};
        this.xtreamSeriesByCatKeys = [];
        this.xtreamLiveByCatCache = {};
        this.xtreamLiveByCatKeys = [];
        this.stalkerLiveByCatCache = {};
        this.stalkerLiveByCatKeys = [];
        this.xtreamLiveSearchCache = null;
        this.xtreamLiveSearchPromise = null;
        this.xtreamInfoCache = {};
        this.xtreamInfoKeys = [];
        this.xtreamInfoInFlight = {};
        this.m3uCatalogCache = null;
        this.m3uLoadPromise = null;
        this.m3uLoadPromiseKey = '';
        if (typeof explicitlyLoadedDeferredSigs !== 'undefined') {
            explicitlyLoadedDeferredSigs = {};
        }
        if (typeof deferredCatPending !== 'undefined') {
            deferredCatPending = null;
        }
        if (this.watchdogTimer) {
            clearInterval(this.watchdogTimer);
            this.watchdogTimer = null;
        }
        cachedPortalBaseUrl = null;
        cachedPortalOrigin = null;
        localPaginationCache.listRef = null;
        localPaginationCache.filtered = null;
        xmltvCache = {};
        epgGridProgramsByCh = {};
        epgGridChannels = [];
    };
    StalkerAPI.prototype.xtreamRequest = function(action, extraParams) {
        var self = this;
        var prof = getActiveProfile();
        var reqEpoch = this.sessionEpoch || 0;
        var baseUrl = normalizeXtreamServerUrl(prof.xtreamUrl || localStorage.getItem('cfg_xtream_url') || '');
        var user = String(prof.xtreamUser || localStorage.getItem('cfg_xtream_user') || '').trim();
        var pass = String(prof.xtreamPass || localStorage.getItem('cfg_xtream_pass') || '').trim();
        if (!baseUrl || !user || !pass) {
            return Promise.reject(new Error('Xtream Server URL, Username, or Password not configured'));
        }
        var qs = ['username=' + encodeURIComponent(user), 'password=' + encodeURIComponent(pass)];
        if (action) {
            qs.push('action=' + encodeURIComponent(action));
        }
        var keepInFlight = Boolean(extraParams && extraParams._keepInFlight);
        if (extraParams && typeof extraParams === 'object') {
            var eKeys = Object.keys(extraParams);
            for (var i = 0; i < eKeys.length; i++) {
                var k = eKeys[i];
                if (k === '_keepInFlight') {
                    continue;
                }
                if (extraParams[k] !== undefined && extraParams[k] !== null) {
                    qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(extraParams[k])));
                }
            }
        }
        var infoCacheKey = '';
        if (action === 'get_series_info' || action === 'get_vod_info') {
            var itemTargetId = extraParams && (extraParams.series_id !== undefined ? extraParams.series_id : extraParams.vod_id);
            if (itemTargetId !== undefined && itemTargetId !== null && String(itemTargetId) !== '') {
                infoCacheKey = action + ':' + String(itemTargetId);
                if (this.xtreamInfoCache && this.xtreamInfoCache[infoCacheKey]) {
                    return Promise.resolve(this.xtreamInfoCache[infoCacheKey]);
                }
                if (this.xtreamInfoInFlight && this.xtreamInfoInFlight[infoCacheKey]) {
                    return this.xtreamInfoInFlight[infoCacheKey];
                }
            }
        }
        var targetUrl = baseUrl + '/player_api.php?' + qs.join('&');
        var effHdrs = resolveEffectivePortalHeaders(prof, null);
        var proxiedUrl = appendProxyHeaderQuery(this.proxyUrl + '/xtream?url=' + encodeURIComponent(targetUrl), effHdrs);
        var controller = (typeof window !== 'undefined' && typeof window.AbortController !== 'undefined') ? new window.AbortController() : null;
        if (action === 'get_short_epg' && !keepInFlight) {
            this.abortShortEpg();
            this.activeShortEpgController = controller;
        } else if (controller) {
            this.registerCatalogController(controller);
        }
        var isFullXtreamDump = (action === 'get_vod_streams' || action === 'get_series') && (!extraParams || !extraParams.category_id);
        var reqTimeoutMs = action === 'get_short_epg' ? 6000 : (isFullXtreamDump ? 60000 : 35000);
        var timedOut = false;
        var timeoutId = setTimeout(function() {
            timedOut = true;
            if (controller) {
                try {
                    controller.abort();
                } catch (eAb) {}
            }
        }, reqTimeoutMs);
        var fetchOpts = { method: 'GET' };
        if (effHdrs.userAgent || effHdrs.httpReferer) {
            fetchOpts.headers = {};
            if (effHdrs.userAgent) { fetchOpts.headers['x-proxy-ua'] = effHdrs.userAgent; }
            if (effHdrs.httpReferer) { fetchOpts.headers['x-proxy-referer'] = effHdrs.httpReferer; }
        }
        if (controller) {
            fetchOpts.signal = controller.signal;
        }
        var reqPromise = proxyFetch(proxiedUrl, fetchOpts).then(function(res) {
            clearTimeout(timeoutId);
            self.unregisterCatalogController(controller);
            if (self.sessionEpoch !== reqEpoch) {
                throw createSessionSwitchedError();
            }
            if (!res.ok) {
                var httpErr = new Error('HTTP ' + res.status);
                httpErr.statusCode = res.status;
                httpErr.isHttpStatusError = true;
                throw httpErr;
            }
            return res.json();
        }).catch(function(err) {
            clearTimeout(timeoutId);
            self.unregisterCatalogController(controller);
            if (self.sessionEpoch !== reqEpoch) {
                throw createSessionSwitchedError();
            }
            if (controller && controller.signal && controller.signal.aborted && !timedOut) {
                if (err && typeof err === 'object') {
                    err.isAborted = true;
                }
                throw err;
            }
            if (err && err.isHttpStatusError && isLocalProxyReachable) {
                throw err;
            }
            // If the local proxy timed out on a huge catalog request, do NOT fire a second 35s+ direct request
            if (timedOut && isLocalProxyReachable) {
                throw new Error('Request timed out on large Xtream catalog');
            }
            var fallbackOpts = { method: 'GET' };
            if (controller && !timedOut) {
                fallbackOpts.signal = controller.signal;
            }
            return proxyFetch(targetUrl, fallbackOpts).then(function(res2) {
                if (self.sessionEpoch !== reqEpoch) {
                    throw createSessionSwitchedError();
                }
                if (!res2.ok) {
                    var fbErr = new Error('HTTP ' + res2.status);
                    fbErr.statusCode = res2.status;
                    fbErr.isHttpStatusError = true;
                    throw fbErr;
                }
                return res2.json();
            });
        }).then(function(data) {
            if (infoCacheKey && self.xtreamInfoInFlight) {
                delete self.xtreamInfoInFlight[infoCacheKey];
            }
            if (self.sessionEpoch !== reqEpoch) {
                throw createSessionSwitchedError();
            }
            showServiceBanner('');
            if (data && data.error) {
                throw new Error(String(data.error));
            }
            if (infoCacheKey && data && typeof data === 'object') {
                if (!self.xtreamInfoCache) {
                    self.xtreamInfoCache = {};
                    self.xtreamInfoKeys = [];
                }
                if (!self.xtreamInfoCache[infoCacheKey]) {
                    self.xtreamInfoKeys.push(infoCacheKey);
                    while (self.xtreamInfoKeys.length > 80) {
                        var oldestInfoKey = self.xtreamInfoKeys.shift();
                        if (oldestInfoKey) {
                            delete self.xtreamInfoCache[oldestInfoKey];
                        }
                    }
                }
                self.xtreamInfoCache[infoCacheKey] = data;
            }
            return data;
        }).catch(function(errFinal) {
            if (infoCacheKey && self.xtreamInfoInFlight) {
                delete self.xtreamInfoInFlight[infoCacheKey];
            }
            throw errFinal;
        });
        if (infoCacheKey) {
            if (!this.xtreamInfoInFlight) {
                this.xtreamInfoInFlight = {};
            }
            this.xtreamInfoInFlight[infoCacheKey] = reqPromise;
        }
        return reqPromise;
    };
    StalkerAPI.prototype.ensureM3uCatalogLoaded = function(forceRefresh) {
        var self = this;
        var prof = getActiveProfile();
        var reqEpoch = this.sessionEpoch || 0;
        var m3uUrl = String(prof.m3uUrl || localStorage.getItem('cfg_m3u_url') || '').trim();
        var isLocalM3u = (!m3uUrl || m3uUrl.indexOf('local://') === 0);
        var loadKey = String(prof.id || '') + '|' + m3uUrl;
        var autoUpdateDue = Boolean(
            !forceRefresh &&
            !isLocalM3u &&
            typeof isM3uPlaylistUpdateDue === 'function' &&
            isM3uPlaylistUpdateDue(prof.id, typeof playlistAutoUpdatePref !== 'undefined' ? playlistAutoUpdatePref : 'startup', isLocalM3u)
        );
        var expectedM3uDedup = (typeof isChannelDedupEnabled === 'function') ? isChannelDedupEnabled() : false;
        if (!forceRefresh && !autoUpdateDue && this.m3uCatalogCache && this.m3uCatalogCache.profileId === prof.id && this.m3uCatalogCache.sourceUrl === m3uUrl && Boolean(this.m3uCatalogCache.deduped) === Boolean(expectedM3uDedup)) {
            if (isLocalProxyReachable) {
                showServiceBanner('');
            }
            return Promise.resolve(this.m3uCatalogCache.catalog);
        }
        if (!forceRefresh && this.m3uLoadPromise && this.m3uLoadPromiseKey === loadKey) {
            return this.m3uLoadPromise;
        }
        var cachedRawUrl = String(m3uRawSourceUrlMap[prof.id] || localStorage.getItem('m3u_raw_url_' + prof.id) || '').trim();
        var rawCacheMatchesUrl = isLocalM3u || (cachedRawUrl && cachedRawUrl === m3uUrl);
        var memRaw = rawCacheMatchesUrl ? (m3uRawMemoryCache[prof.id] || localStorage.getItem('m3u_raw_' + prof.id) || '') : '';

        function parseAndStore(rawText, resolvedUrl) {
            if (self.sessionEpoch !== reqEpoch) {
                return Promise.reject(createSessionSwitchedError());
            }
            if (!hasPlayableM3uText(rawText)) {
                return Promise.reject(new Error('Invalid or empty M3U/M3U8 playlist'));
            }
            var parseBaseUrl = String(resolvedUrl || m3uUrl || '').trim();
            return parseM3uPlaylistCatalogAsync(rawText, parseBaseUrl).then(function(parsed) {
                if (self.sessionEpoch !== reqEpoch) {
                    throw createSessionSwitchedError();
                }
                var totalCount = parsed.liveChannels.length + parsed.vodItems.length + parsed.seriesItems.length;
                if (totalCount === 0) {
                    return Promise.reject(new Error('Playlist loaded but contains 0 playable streams'));
                }
                self.m3uCatalogCache = {
                    profileId: prof.id,
                    sourceUrl: m3uUrl,
                    deduped: (typeof isChannelDedupEnabled === 'function') ? isChannelDedupEnabled() : false,
                    catalog: parsed
                };
                if (m3uRawMemoryCache[prof.id] && m3uRawMemoryCache[prof.id].length > 120000) {
                    delete m3uRawMemoryCache[prof.id];
                }
                if (activeProfileId === prof.id) {
                    accountInfoText = 'M3U (' + totalCount + ' items)';
                    if (accountBadgeEl) {
                        accountBadgeEl.textContent = accountInfoText;
                        accountBadgeEl.classList.remove('warn');
                        accountBadgeEl.classList.remove('connecting');
                    }
                    showServiceBanner('');
                }
                return parsed;
            });
        }

        function trackLoadPromise(p) {
            self.m3uLoadPromise = p;
            self.m3uLoadPromiseKey = loadKey;
            function clearIfCurrent() {
                if (self.m3uLoadPromise === p) {
                    self.m3uLoadPromise = null;
                    self.m3uLoadPromiseKey = '';
                }
            }
            p.then(clearIfCurrent, clearIfCurrent);
            return p;
        }

        if (memRaw && ((!forceRefresh && !autoUpdateDue) || isLocalM3u)) {
            return trackLoadPromise(Promise.resolve().then(function() {
                return parseAndStore(memRaw, cachedRawUrl || m3uUrl);
            }));
        }
        if (m3uUrl.indexOf('local://') === 0) {
            return trackLoadPromise(proxyFetch(this.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + prof.id), {
                method: 'GET'
            }).then(function(r) {
                if (!r.ok) {
                    throw new Error('Local M3U file not found in cache — please load the .M3U file again');
                }
                return r.json();
            }).then(function(d) {
                var raw = (d && d.rawText) ? d.rawText : '';
                if (raw.length <= 120000) {
                    m3uRawMemoryCache[prof.id] = raw;
                } else {
                    delete m3uRawMemoryCache[prof.id];
                }
                m3uRawSourceUrlMap[prof.id] = m3uUrl;
                return parseAndStore(raw, m3uUrl);
            }));
        }
        if (!m3uUrl) {
            return Promise.reject(new Error('M3U Playlist URL or Local File not configured'));
        }
        var effM3uHdrs = resolveEffectivePortalHeaders(prof, null);
        var proxiedM3u = appendProxyHeaderQuery(this.proxyUrl + '/m3u?url=' + encodeURIComponent(m3uUrl), effM3uHdrs);
        var m3uFetchOpts = { method: 'GET' };
        if (effM3uHdrs.userAgent || effM3uHdrs.httpReferer) {
            m3uFetchOpts.headers = {};
            if (effM3uHdrs.userAgent) { m3uFetchOpts.headers['x-proxy-ua'] = effM3uHdrs.userAgent; }
            if (effM3uHdrs.httpReferer) { m3uFetchOpts.headers['x-proxy-referer'] = effM3uHdrs.httpReferer; }
        }
        return trackLoadPromise(proxyFetch(proxiedM3u, m3uFetchOpts).then(function(r) {
            if (!r.ok) {
                var httpM3uErr = new Error('HTTP ' + r.status);
                httpM3uErr.statusCode = r.status;
                httpM3uErr.isHttpStatusError = true;
                throw httpM3uErr;
            }
            var finalUrl = (r.headers && typeof r.headers.get === 'function' && r.headers.get('x-final-url')) || m3uUrl;
            return r.text().then(function(txt) {
                return { text: txt, finalUrl: finalUrl };
            });
        }).catch(function(err) {
            if (self.sessionEpoch !== reqEpoch) {
                throw createSessionSwitchedError();
            }
            return proxyFetch(m3uUrl, { method: 'GET' }).then(function(r2) {
                if (!r2.ok) {
                    throw err;
                }
                var finalDirectUrl = (r2 && r2.url) ? r2.url : m3uUrl;
                return r2.text().then(function(txt) {
                    return { text: txt, finalUrl: finalDirectUrl };
                });
            }).catch(function() {
                throw err;
            });
        }).then(function(fetchRes) {
            var rawText = fetchRes && fetchRes.text ? fetchRes.text : '';
            var resolvedUrl = (fetchRes && fetchRes.finalUrl) ? fetchRes.finalUrl : m3uUrl;
            return parseAndStore(rawText, resolvedUrl).then(function(parsed) {
                if (hasPlayableM3uText(rawText)) {
                    if (rawText.length <= 120000) {
                        m3uRawMemoryCache[prof.id] = rawText;
                    } else {
                        delete m3uRawMemoryCache[prof.id];
                    }
                    m3uRawSourceUrlMap[prof.id] = m3uUrl;
                    if (typeof m3uAutoUpdatedSessionMap === 'object' && m3uAutoUpdatedSessionMap) {
                        m3uAutoUpdatedSessionMap[prof.id] = true;
                    }
                    safeSetStorage('m3u_raw_url_' + prof.id, m3uUrl);
                    safeSetStorage('m3u_raw_ts_' + prof.id, String(Date.now()));
                    if (rawText.length <= 1500000) {
                        safeSetStorage('m3u_raw_' + prof.id, rawText);
                    } else {
                        try {
                            localStorage.removeItem('m3u_raw_' + prof.id);
                        } catch (eRmQuota) {}
                    }
                    if (rawText.length <= 4000000) {
                        proxyFetch(self.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + prof.id), {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ rawText: rawText, sourceUrl: m3uUrl, fileName: prof.m3uFileName || 'remote.m3u', ts: Date.now() })
                        }).catch(function() {});
                    }
                }
                return parsed;
            });
        }).catch(function(fetchErr) {
            if (self.sessionEpoch !== reqEpoch) {
                throw fetchErr;
            }
            if (memRaw) {
                if (typeof m3uAutoUpdatedSessionMap === 'object' && m3uAutoUpdatedSessionMap) {
                    m3uAutoUpdatedSessionMap[prof.id] = true;
                }
                return parseAndStore(memRaw, cachedRawUrl || m3uUrl);
            }
            return proxyFetch(self.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + prof.id), {
                method: 'GET'
            }).then(function(rCache) {
                if (!rCache.ok) {
                    throw fetchErr;
                }
                return rCache.json();
            }).then(function(dCache) {
                if (dCache && dCache.rawText && (!dCache.sourceUrl || dCache.sourceUrl === m3uUrl)) {
                    if (dCache.rawText.length <= 120000) {
                        m3uRawMemoryCache[prof.id] = dCache.rawText;
                    } else {
                        delete m3uRawMemoryCache[prof.id];
                    }
                    m3uRawSourceUrlMap[prof.id] = m3uUrl;
                    if (typeof m3uAutoUpdatedSessionMap === 'object' && m3uAutoUpdatedSessionMap) {
                        m3uAutoUpdatedSessionMap[prof.id] = true;
                    }
                    return parseAndStore(dCache.rawText, m3uUrl);
                }
                throw fetchErr;
            });
        }));
    };
    StalkerAPI.prototype.request = function(params, isRetry) {
        var self = this;
        var activeProf = getActiveProfile();
        var portal = String((activeProf && activeProf.portal) || localStorage.getItem('cfg_portal') || '').trim();
        var mac = String((activeProf && activeProf.mac) || localStorage.getItem('cfg_mac') || '').trim();
        if (!portal || !mac) {
            return Promise.reject(new Error('Portal URL or MAC not configured'));
        }
        var reqEpoch = this.sessionEpoch || 0;
        var isHandshakeOrProfile = params.action === 'handshake' || params.action === 'get_profile' || params.action === 'get_main_info';
        var isEpgOrWatchdog = params.action === 'get_short_epg' ||
                              params.action === 'get_epg_info' ||
                              params.type === 'watchdog';
        if (!isHandshakeOrProfile && !isRetry && !isEpgOrWatchdog) {
            if (this.authPromise) {
                return this.authPromise.then(function() {
                    if (self.sessionEpoch !== reqEpoch) {
                        throw createSessionSwitchedError();
                    }
                    return self.request(params, true);
                });
            }
            if (!this.token) {
                return this.ensureAuthenticatedSession().then(function() {
                    if (self.sessionEpoch !== reqEpoch) {
                        throw createSessionSwitchedError();
                    }
                    return self.request(params, true);
                });
            }
        }
        var keepInFlight = Boolean(params && params._keepInFlight);
        var fullParams = extendObj(params, { JsHttpRequest: '1-xml' });
        delete fullParams._retried;
        delete fullParams._keepInFlight;
        if (this.token && fullParams.token === undefined && fullParams.action !== 'handshake') {
            fullParams.token = this.token;
        }
        var qsParts = [];
        var keys = Object.keys(fullParams);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (fullParams[k] !== undefined && fullParams[k] !== null) {
                qsParts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(fullParams[k])));
            }
        }
        var queryString = '?' + qsParts.join('&');
        var headers = {
            'x-stalker-portal': encodeURIComponent(portal),
            'x-stalker-mac': encodeURIComponent(mac),
            'x-stalker-tz': encodeURIComponent(getDeviceTimezone()),
            'x-stalker-search': queryString
        };
        var effStalkerHdrs = resolveEffectivePortalHeaders(activeProf, null);
        if (effStalkerHdrs.userAgent) {
            headers['x-proxy-ua'] = effStalkerHdrs.userAgent;
        }
        if (effStalkerHdrs.httpReferer) {
            headers['x-proxy-referer'] = effStalkerHdrs.httpReferer;
        }
        if (this.token && fullParams.action !== 'handshake') {
            headers['x-stalker-token'] = encodeURIComponent(this.token);
        }
        var isLargeCatalogAction = params.action === 'get_all_channels' ||
                                   params.action === 'get_genres' ||
                                   params.action === 'get_categories';
        var controller = (typeof window !== 'undefined' && typeof window.AbortController !== 'undefined') ? new window.AbortController() : null;
        if (params.action === 'get_short_epg' && !keepInFlight) {
            this.abortShortEpg();
            this.activeShortEpgController = controller;
        } else if (controller) {
            this.registerCatalogController(controller);
        }
        var timedOut = false;
        var reqTimeoutMs = isEpgOrWatchdog ? 6000 : (isLargeCatalogAction ? 35000 : 14000);
        var timeoutId = setTimeout(function() {
            timedOut = true;
            if (controller) {
                try {
                    controller.abort();
                } catch (eAbort) {}
            }
        }, reqTimeoutMs);
        var fetchOpts = {
            method: 'GET',
            headers: headers
        };
        if (controller) {
            fetchOpts.signal = controller.signal;
        }
        return proxyFetch(this.proxyUrl + '/' + queryString, fetchOpts).then(function(res) {
            clearTimeout(timeoutId);
            self.unregisterCatalogController(controller);
            if (!res.ok) {
                throw new Error('HTTP ' + res.status);
            }
            return res.json();
        }).then(function(data) {
            if (self.sessionEpoch !== reqEpoch) {
                throw createSessionSwitchedError();
            }
            showServiceBanner('');
            if (!data || data.error) {
                if (isEpgOrWatchdog && (!data || data.error !== 'AUTH_FAILED')) {
                    return [];
                }
                throw new Error((data && data.error) || 'Empty portal response');
            }
            if (typeof data.text === 'string' && /authorization\s+failed/i.test(data.text)) {
                throw new Error('AUTH_FAILED');
            }
            if (data.js !== undefined) {
                return data.js;
            }
            return data;
        }).catch(function(reqErr) {
            clearTimeout(timeoutId);
            self.unregisterCatalogController(controller);
            if (self.sessionEpoch !== reqEpoch) {
                throw reqErr;
            }
            if (controller && controller.signal && controller.signal.aborted && !timedOut) {
                var abortErr = reqErr || new Error('Aborted');
                abortErr.isAborted = true;
                throw abortErr;
            }
            if (isEpgOrWatchdog) {
                return [];
            }
            if (!isRetry && params.action !== 'handshake' && params.action !== 'get_profile' && params.action !== 'get_main_info') {
                self.token = '';
                return self.ensureAuthenticatedSession().then(function() {
                    if (self.sessionEpoch !== reqEpoch) {
                        throw createSessionSwitchedError();
                    }
                    return self.request(params, true);
                });
            }
            throw reqErr;
        });
    };
    StalkerAPI.prototype.doHandshake = function() {
        var self = this;
        if (this.handshakePromise) {
            return this.handshakePromise;
        }
        var hEpoch = this.sessionEpoch || 0;
        this.handshakePromise = this.request({
            type: 'stb',
            action: 'handshake',
            token: '',
            prehash: '0'
        }, true).then(function(js) {
            if (self.sessionEpoch === hEpoch) {
                self.handshakePromise = null;
                if (js && js.token) {
                    self.token = String(js.token);
                }
            }
            return js;
        }).catch(function(err) {
            if (self.sessionEpoch === hEpoch) {
                self.handshakePromise = null;
            }
            throw err;
        });
        return this.handshakePromise;
    };
    StalkerAPI.prototype.getProfile = function() {
        var self = this;
        var activeProf = getActiveProfile();
        var mac = String((activeProf && activeProf.mac) || localStorage.getItem('cfg_mac') || '00:1A:79:00:00:01').trim();
        var id = deriveMagIdentity(mac);
        var pEpoch = this.sessionEpoch || 0;
        return this.request({
            type: 'stb',
            action: 'get_profile',
            hd: '1',
            ver: 'ImageDescription: 0.2.18-r14-pub-250; PORTAL version: 5.1.0;',
            num_banks: '2',
            sn: id.sn,
            stb_type: 'MAG250',
            image_version: '218',
            video_out: 'hdmi',
            device_id: id.device_id,
            device_id2: id.device_id2,
            signature: id.signature,
            auth_second_step: '0',
            hw_version: '1.7-BD-00',
            not_valid_token: '0',
            client_type: 'STB',
            hw_version_2: id.sn,
            timestamp: Math.floor(Date.now() / 1000),
            timezone: getDeviceTimezone()
        }, true).then(function(profile) {
            if (self.sessionEpoch !== pEpoch) {
                return profile;
            }
            var customPin = localStorage.getItem('cfg_pin');
            if (customPin && customPin.length === 4) {
                self.parentalPin = customPin;
            } else if (profile && profile.parent_password) {
                self.parentalPin = String(profile.parent_password).trim() || '0000';
            } else {
                self.parentalPin = '0000';
            }
            if (extractStalkerExpiryString(profile)) {
                updateAccountBadgeFromProfile(profile);
                return profile;
            }
            return self.request({
                type: 'account_info',
                action: 'get_main_info'
            }, true).then(function(acctInfo) {
                if (self.sessionEpoch !== pEpoch) {
                    return profile;
                }
                if (acctInfo && typeof acctInfo === 'object' && profile && typeof profile === 'object') {
                    profile.account_info = acctInfo;
                    if (!extractStalkerExpiryString(profile)) {
                        var fallbackExp = extractStalkerExpiryString(acctInfo);
                        if (fallbackExp) {
                            profile.expire_billing_date = fallbackExp;
                        }
                    }
                    if (!profile.tariff_plan_name && (acctInfo.tariff_plan_name || acctInfo.tariff_plan)) {
                        profile.tariff_plan_name = acctInfo.tariff_plan_name || acctInfo.tariff_plan;
                    }
                }
                updateAccountBadgeFromProfile(profile);
                return profile;
            }).catch(function() {
                if (self.sessionEpoch === pEpoch) {
                    updateAccountBadgeFromProfile(profile);
                }
                return profile;
            });
        });
    };
    StalkerAPI.prototype.ensureAuthenticatedSession = function() {
        var self = this;
        if (this.getProviderType() === 'xtream') {
            if (this.xtreamAuthPromise) {
                return this.xtreamAuthPromise;
            }
            var xEpoch = this.sessionEpoch || 0;
            var xAuthP = this.xtreamRequest('', null).then(function(data) {
                if (self.sessionEpoch === xEpoch) {
                    self.xtreamAuthPromise = null;
                }
                if (data && data.user_info && String(data.user_info.auth) === '0') {
                    throw new Error('Xtream Authentication Failed');
                }
                updateAccountBadgeFromXtream(data ? data.user_info : null);
                return data;
            }).catch(function(err) {
                if (self.sessionEpoch === xEpoch) {
                    self.xtreamAuthPromise = null;
                }
                throw err;
            });
            this.xtreamAuthPromise = xAuthP;
            return xAuthP;
        }
        if (this.getProviderType() === 'm3u') {
            return this.ensureM3uCatalogLoaded(false);
        }
        if (this.authPromise) {
            return this.authPromise;
        }
        var aEpoch = this.sessionEpoch || 0;
        this.authPromise = this.doHandshake().then(function() {
            return self.getProfile();
        }).then(function(profile) {
            if (self.sessionEpoch === aEpoch) {
                self.authPromise = null;
            }
            return profile;
        }).catch(function(err) {
            if (self.sessionEpoch === aEpoch) {
                self.authPromise = null;
            }
            throw err;
        });
        return this.authPromise;
    };
    StalkerAPI.prototype.boot = function() {
        var self = this;
        if (this.watchdogTimer) {
            clearInterval(this.watchdogTimer);
            this.watchdogTimer = null;
        }
        var pType = this.getProviderType();
        if (pType === 'xtream' || pType === 'm3u') {
            return this.ensureAuthenticatedSession();
        }
        return this.ensureAuthenticatedSession().then(function(profile) {
            self.watchdogTimer = setInterval(function() {
                self.request({
                    type: 'watchdog',
                    action: 'get_events',
                    cur_play_type: isPlayingVod ? '2' : '1',
                    event_active_id: '0',
                    init: '0'
                }, true).catch(function() {});
            }, 120000);
            return profile;
        });
    };

    StalkerAPI.prototype.fetchLiveCatalog = function(forceRefresh) {
        var self = this;
        var activeProf = getActiveProfile();
        if (this.getProviderType() === 'm3u') {
            return this.ensureM3uCatalogLoaded(forceRefresh).then(function(cat) {
                return {
                    genres: self.getOrderedGenres(cat.liveGenres),
                    channels: cat.liveChannels
                };
            });
        }
        var cacheKey = 'stalker_live';
        var reqProfId = activeProf.id;
        function triggerBackgroundRefresh() {
            var deferCount = 0;
            function attemptBackgroundRefresh() {
                if (activeProfileId !== reqProfId) {
                    return;
                }
                var isStrictPlaybackProtect = Boolean(
                    (typeof isActive4kLivePlayback === 'function' && isActive4kLivePlayback()) ||
                    (typeof isLegacyTizen4Device !== 'undefined' && isLegacyTizen4Device && currentPlayingItem && !uiVisible && !isPlayingVod && !isPlayingCatchup)
                );
                if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow() && (isStrictPlaybackProtect || deferCount < 4)) {
                    deferCount++;
                    setTimeout(attemptBackgroundRefresh, isStrictPlaybackProtect ? 15000 : 10000);
                    return;
                }
                self.refreshLiveInBackground().then(function(fresh) {
                    if (activeProfileId !== reqProfId) {
                        return;
                    }
                    if (fresh && Array.isArray(fresh.genres) && fresh.genres.length > 3) {
                        liveGenres = fresh.genres;
                    }
                    if (fresh && Array.isArray(fresh.channels) && fresh.channels.length > 0) {
                        allChannels = fresh.channels;
                        allChannelsFullLoaded = true;
                        if (!uiVisible && typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) {
                            if (catsListEl) { catsListEl._forceRebuild = true; }
                            if (itemsListEl) { itemsListEl._forceRebuild = true; }
                            catsFilterMemo = null;
                            itemsFilterMemo = null;
                            return;
                        }
                        rebuildGenreChannelCounts();
                        if (getActiveContentModeId() === 'live') {
                            rawCats = liveGenres;
                            catsFilterMemo = null;
                            var activeLiveCat = currentCats[catIdx];
                            var activeLiveCatId = activeLiveCat ? String(activeLiveCat.id) : '*';
                            if (activeLiveCatId === '*') {
                                rawItems = allChannels;
                            } else if (genreChannelsMap[activeLiveCatId]) {
                                rawItems = genreChannelsMap[activeLiveCatId];
                            } else {
                                var freshMap = {};
                                for (var i = 0; i < allChannels.length; i++) {
                                    freshMap[String(allChannels[i].id)] = allChannels[i];
                                }
                                for (var j = 0; j < rawItems.length; j++) {
                                    var updated = freshMap[String(rawItems[j].id)];
                                    if (updated) {
                                        rawItems[j].cmd = updated.cmd;
                                        rawItems[j].useTmpLink = updated.useTmpLink;
                                        if (updated.cmds && Array.isArray(updated.cmds)) {
                                            rawItems[j].cmds = updated.cmds;
                                        }
                                    }
                                }
                            }
                            itemsFilterMemo = null;
                            applyColumnFilters();
                            if (uiVisible) {
                                renderCats();
                                renderItems();
                            } else {
                                if (catsListEl) { catsListEl._forceRebuild = true; }
                                if (itemsListEl) { itemsListEl._forceRebuild = true; }
                            }
                        }
                    }
                }).catch(function() {});
            }
            setTimeout(attemptBackgroundRefresh, 8000);
        }
        if (!forceRefresh) {
            var expectedConnSig = buildProfileConnectionSignature(activeProf);
            var isXtreamCatalog = (this.getProviderType() === 'xtream');
            var expectedDedup = (typeof isChannelDedupEnabled === 'function') ? isChannelDedupEnabled() : false;
            var cached = safeGetJson(cacheKey, null);
            var cachedDedupMatches = !isXtreamCatalog || (typeof isCatalogCacheDedupValid === 'function' ? isCatalogCacheDedupValid(cached, expectedDedup) : true);
            if (cached && cached.profileId === activeProf.id &&
                cached.connSig === expectedConnSig &&
                cachedDedupMatches &&
                Array.isArray(cached.genres) && cached.genres.length > 0 &&
                Array.isArray(cached.channels) && cached.channels.length > 0) {
                if (!cached.updatedAt || (Date.now() - cached.updatedAt) > 1800000) {
                    triggerBackgroundRefresh();
                }
                return Promise.resolve({
                    genres: self.getOrderedGenres(cached.genres),
                    channels: cached.channels
                });
            }
            return proxyFetch(this.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent(activeProf.id), {
                method: 'GET'
            }).then(function(r) {
                if (!r.ok) {
                    throw new Error('No proxy cache');
                }
                return r.json();
            }).then(function(diskCached) {
                var diskDedupMatches = !isXtreamCatalog || (typeof isCatalogCacheDedupValid === 'function' ? isCatalogCacheDedupValid(diskCached, expectedDedup) : true);
                if (diskCached && diskCached.connSig === expectedConnSig &&
                    diskDedupMatches &&
                    Array.isArray(diskCached.genres) && diskCached.genres.length > 0 &&
                    Array.isArray(diskCached.channels) && diskCached.channels.length > 0) {
                    if (!diskCached.updatedAt || (Date.now() - diskCached.updatedAt) > 1800000) {
                        triggerBackgroundRefresh();
                    }
                    return {
                        genres: self.getOrderedGenres(diskCached.genres),
                        channels: diskCached.channels
                    };
                }
                return self.refreshLiveInBackground();
            }).catch(function() {
                return self.refreshLiveInBackground();
            });
        }
        return this.refreshLiveInBackground();
    };
    StalkerAPI.prototype.getOrderedGenres = function(rawGenreList) {
        var base = [
            { id: '*', title: 'All Channels', censored: false, _lowerTitle: 'all channels' },
            { id: 'fav', title: '★ Favorites', censored: false, _lowerTitle: '★ favorites' },
            { id: 'rec', title: '⏱ History', censored: false, _lowerTitle: '⏱ history' }
        ];
        var seen = { '*': true, fav: true, rec: true };
        var liveAdultMap = {};
        var list = Array.isArray(rawGenreList) ? rawGenreList : [];
        for (var i = 0; i < list.length; i++) {
            var g = list[i];
            if (!g) {
                continue;
            }
            var gid = String(g.id || '');
            var gtitle = String(g.title || g.name || '').trim();
            if (!gid || !gtitle || seen[gid]) {
                continue;
            }
            seen[gid] = true;
            var isAdult = Boolean(g.censored && String(g.censored) !== '0') || ADULT_RE.test(gtitle);
            if (isAdult) {
                liveAdultMap[gid] = true;
            }
            base.push({
                id: gid,
                title: gtitle,
                censored: isAdult,
                _lowerTitle: g._lowerTitle || gtitle.toLowerCase()
            });
        }
        adultCatLookup.live = liveAdultMap;
        return base;
    };
    StalkerAPI.prototype.refreshLiveInBackground = function(isRetryAttempt) {
        var self = this;
        var activeProf = getActiveProfile();
        var refreshProfId = activeProf.id;
        var refreshEpoch = this.sessionEpoch || 0;
        var shouldCancelChunk = function() {
            return activeProfileId !== refreshProfId || self.sessionEpoch !== refreshEpoch;
        };
        if (this.getProviderType() === 'm3u') {
            return this.ensureM3uCatalogLoaded(true).then(function(cat) {
                return {
                    genres: self.getOrderedGenres(cat.liveGenres),
                    channels: cat.liveChannels
                };
            });
        }
        if (!isRetryAttempt && this.liveRefreshPromise) {
            return this.liveRefreshPromise;
        }
        var runPromise;
        if (this.getProviderType() === 'xtream') {
            var xAuthLive = {
                base: normalizeXtreamServerUrl(activeProf.xtreamUrl || ''),
                user: encodeURIComponent(String(activeProf.xtreamUser || '').trim()),
                pass: encodeURIComponent(String(activeProf.xtreamPass || '').trim())
            };
            runPromise = this.xtreamRequest('get_live_categories').catch(function() { return []; }).then(function(catsArr) {
                if (shouldCancelChunk()) {
                    throw createSessionSwitchedError();
                }
                var list = Array.isArray(catsArr) ? catsArr : [];
                return processArrayInChunks(list, 2500, function(gc) {
                    if (!gc || gc.category_id === undefined) {
                        return null;
                    }
                    var gTitle = String(gc.category_name || 'Category').trim();
                    if (!gTitle) {
                        return null;
                    }
                    var gAdult = ADULT_RE.test(gTitle);
                    return {
                        id: String(gc.category_id),
                        title: gTitle,
                        censored: gAdult ? 1 : 0,
                        _lowerTitle: gTitle.toLowerCase()
                    };
                }, shouldCancelChunk);
            }).then(function(slimGenres) {
                if (shouldCancelChunk()) {
                    throw createSessionSwitchedError();
                }
                if (activeProfileId === refreshProfId && slimGenres.length > 0 && liveGenres.length <= 3) {
                    liveGenres = self.getOrderedGenres(slimGenres);
                    if (getActiveContentModeId() === 'live') {
                        rawCats = liveGenres;
                        applyColumnFilters();
                        renderCats();
                        if (catsHeaderEl) {
                            catsHeaderEl.textContent = 'Categories (' + Math.max(0, currentCats.length - 3) + ')';
                        }
                    }
                }
                // On massive portals (e.g. 600+ to 10,000+ categories), avoid downloading all streams at once to stay well under 380MB DDR RAM
                if (slimGenres.length > 600) {
                    try {
                        localStorage.removeItem('stalker_live');
                    } catch (eRmLarge1) {}
                    return {
                        genres: self.getOrderedGenres(slimGenres),
                        channels: []
                    };
                }
                return self.xtreamRequest('get_live_streams').catch(function() { return []; }).then(function(streamsArr) {
                    if (shouldCancelChunk()) {
                        throw createSessionSwitchedError();
                    }
                    var arr = Array.isArray(streamsArr) ? streamsArr : [];
                    return processArrayInChunks(arr, 1500, function(st, j) {
                        if (!st || st.stream_id === undefined) {
                            return null;
                        }
                        var stId = String(st.stream_id);
                        var stName = String(st.name || ('Channel ' + (j + 1)));
                        var hasArch = Number(st.tv_archive) === 1;
                        var archDur = (Number(st.tv_archive_duration) || (hasArch ? 3 : 0)) * 24;
                        var isAdultCh = String(st.is_adult) === '1' || ADULT_RE.test(stName);
                        return {
                            id: 'xt_live_' + stId,
                            xtreamStreamId: stId,
                            epgChannelId: String(st.epg_channel_id || ''),
                            num: Number(st.num) || (j + 1),
                            name: stName,
                            cmd: buildXtreamDirectStreamUrl(xAuthLive, 'live', stId, null),
                            directUrl: true,
                            useTmpLink: 0,
                            genreId: String(st.category_id || '*'),
                            logo: String(st.stream_icon || ''),
                            archive: hasArch ? 1 : 0,
                            archiveDuration: archDur,
                            censored: isAdultCh ? 1 : 0,
                            isVod: false,
                            isSeries: false
                        };
                    }, shouldCancelChunk).then(function(rawSlimChannels) {
                        if (shouldCancelChunk()) {
                            throw createSessionSwitchedError();
                        }
                        var orderedGenres = self.getOrderedGenres(slimGenres);
                        function scheduleXtreamLiveCacheWrite(finalChannels, isDeduped) {
                            if (slimGenres.length > 0 && Array.isArray(finalChannels) && finalChannels.length > 0) {
                                var cacheDeferCount = 0;
                                function writeCacheWhenSafe() {
                                    if (activeProfileId !== refreshProfId || self.sessionEpoch !== refreshEpoch) {
                                        return;
                                    }
                                    var strictCacheProtect = Boolean(
                                        (typeof isActive4kLivePlayback === 'function' && isActive4kLivePlayback()) ||
                                        (typeof isLegacyTizen4Device !== 'undefined' && isLegacyTizen4Device && currentPlayingItem && !uiVisible && !isPlayingVod && !isPlayingCatchup)
                                    );
                                    if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow() && (strictCacheProtect || cacheDeferCount < 4)) {
                                        cacheDeferCount++;
                                        setTimeout(writeCacheWhenSafe, strictCacheProtect ? 15000 : 10000);
                                        return;
                                    }
                                    try {
                                        if (finalChannels.length > 1200 || slimGenres.length > 250) {
                                            try {
                                                localStorage.removeItem('stalker_live');
                                            } catch (eRm1) {}
                                        }
                                        if (finalChannels.length <= 8000 && slimGenres.length <= 600) {
                                            var payloadStr = JSON.stringify({
                                                profileId: activeProf.id,
                                                connSig: buildProfileConnectionSignature(activeProf),
                                                deduped: Boolean(isDeduped),
                                                updatedAt: Date.now(),
                                                genres: slimGenres,
                                                channels: finalChannels
                                            });
                                            if (finalChannels.length <= 1200 && slimGenres.length <= 250 && payloadStr.length <= 450000) {
                                                safeSetStorage('stalker_live', payloadStr);
                                            }
                                            proxyFetch(self.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent(activeProf.id), {
                                                method: 'POST',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: payloadStr
                                            }).catch(function() {});
                                        }
                                    } catch (eCache) {}
                                }
                                setTimeout(writeCacheWhenSafe, 6000);
                            }
                        }
                        var dedupOn = (typeof isChannelDedupEnabled === 'function' && isChannelDedupEnabled());
                        if (dedupOn && rawSlimChannels.length >= 800 && typeof mergeDuplicateQualityChannelsAsync === 'function') {
                            // Paint raw channels immediately on large Xtream boots and merge quality duplicates in the background
                            setTimeout(function() {
                                if (shouldCancelChunk() || (typeof isChannelDedupEnabled === 'function' && !isChannelDedupEnabled())) {
                                    return;
                                }
                                mergeDuplicateQualityChannelsAsync(rawSlimChannels, 12).then(function(dedupedChannels) {
                                    if (shouldCancelChunk() || !Array.isArray(dedupedChannels) || (typeof isChannelDedupEnabled === 'function' && !isChannelDedupEnabled())) {
                                        return;
                                    }
                                    if (typeof applyBackgroundLiveDedupResult === 'function') {
                                        applyBackgroundLiveDedupResult(rawSlimChannels, dedupedChannels, orderedGenres, refreshProfId, refreshEpoch);
                                    }
                                    scheduleXtreamLiveCacheWrite(dedupedChannels, true);
                                }).catch(function() {});
                            }, 1500);
                            return {
                                genres: orderedGenres,
                                channels: rawSlimChannels,
                                pendingBackgroundDedup: true
                            };
                        }
                        var finalInlineChannels = (dedupOn && typeof mergeDuplicateQualityChannels === 'function')
                            ? mergeDuplicateQualityChannels(rawSlimChannels)
                            : rawSlimChannels;
                        scheduleXtreamLiveCacheWrite(finalInlineChannels, dedupOn);
                        return {
                            genres: orderedGenres,
                            channels: finalInlineChannels
                        };
                    });
                });
            });
        } else {
            runPromise = this.request({ type: 'itv', action: 'get_genres' }).catch(function() {
                return [];
            }).then(function(gRes) {
                if (shouldCancelChunk()) {
                    throw createSessionSwitchedError();
                }
                var genresRaw = Array.isArray(gRes) ? gRes : (gRes && gRes.data ? gRes.data : []);
                return processArrayInChunks(genresRaw, 2500, function(g) {
                    if (!g || g.id === undefined || String(g.id) === '*') {
                        return null;
                    }
                    var title = String(g.title || g.name || 'Category').trim();
                    if (!title) {
                        return null;
                    }
                    var isAdult = String(g.censored || '0') === '1' || ADULT_RE.test(title);
                    return {
                        id: String(g.id),
                        title: title,
                        censored: isAdult ? 1 : 0,
                        _lowerTitle: title.toLowerCase()
                    };
                }, shouldCancelChunk);
            }).then(function(slimGenres) {
                if (shouldCancelChunk()) {
                    throw createSessionSwitchedError();
                }
                if (activeProfileId === refreshProfId && slimGenres.length > 0 && liveGenres.length <= 3) {
                    liveGenres = self.getOrderedGenres(slimGenres);
                    if (getActiveContentModeId() === 'live') {
                        rawCats = liveGenres;
                        applyColumnFilters();
                        renderCats();
                        if (catsHeaderEl) {
                            catsHeaderEl.textContent = 'Categories (' + Math.max(0, currentCats.length - 3) + ')';
                        }
                    }
                }
                // On massive Stalker portals (600+ to 10,000+ categories), skip get_all_channels and use fast paginated get_ordered_list per category
                if (slimGenres.length > 600) {
                    try {
                        localStorage.removeItem('stalker_live');
                    } catch (eRmLarge2) {}
                    return {
                        genres: self.getOrderedGenres(slimGenres),
                        channels: []
                    };
                }
                return self.request({ type: 'itv', action: 'get_all_channels' }).catch(function() {
                    return [];
                }).then(function(chRes) {
                    if (shouldCancelChunk()) {
                        throw createSessionSwitchedError();
                    }
                    var chData = (chRes && Array.isArray(chRes.data)) ? chRes.data : (Array.isArray(chRes) ? chRes : []);
                    if ((slimGenres.length === 0 || chData.length === 0) && !isRetryAttempt) {
                        self.token = '';
                        return self.ensureAuthenticatedSession().then(function() {
                            return self.refreshLiveInBackground(true);
                        });
                    }
                    return processArrayInChunks(chData, 1500, function(c, j) {
                        if (!c) {
                            return null;
                        }
                        return normalizeChannelObj(c, j + 1, '*');
                    }, shouldCancelChunk).then(function(slimChannels) {
                        chData = null;
                        if (shouldCancelChunk()) {
                            throw createSessionSwitchedError();
                        }
                        if (slimGenres.length > 0 && slimChannels.length > 0) {
                            var stalkerCacheDefer = 0;
                            function writeStalkerCacheWhenSafe() {
                                if (activeProfileId !== refreshProfId) {
                                    return;
                                }
                                var strictStalkerProtect = Boolean(
                                    (typeof isActive4kLivePlayback === 'function' && isActive4kLivePlayback()) ||
                                    (typeof isLegacyTizen4Device !== 'undefined' && isLegacyTizen4Device && currentPlayingItem && !uiVisible && !isPlayingVod && !isPlayingCatchup)
                                );
                                if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow() && (strictStalkerProtect || stalkerCacheDefer < 4)) {
                                    stalkerCacheDefer++;
                                    setTimeout(writeStalkerCacheWhenSafe, strictStalkerProtect ? 15000 : 10000);
                                    return;
                                }
                                try {
                                    if (slimChannels.length > 1200 || slimGenres.length > 250) {
                                        try {
                                            localStorage.removeItem('stalker_live');
                                        } catch (eRm2) {}
                                    }
                                    if (slimChannels.length <= 8000 && slimGenres.length <= 600) {
                                        var cachePayloadStr = JSON.stringify({
                                            profileId: activeProf.id,
                                            connSig: buildProfileConnectionSignature(activeProf),
                                            updatedAt: Date.now(),
                                            genres: slimGenres,
                                            channels: slimChannels
                                        });
                                        if (slimChannels.length <= 1200 && slimGenres.length <= 250 && cachePayloadStr.length <= 450000) {
                                            safeSetStorage('stalker_live', cachePayloadStr);
                                        }
                                        proxyFetch(self.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent(activeProf.id), {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: cachePayloadStr
                                        }).catch(function() {});
                                    }
                                } catch (eCache) {}
                            }
                            setTimeout(writeStalkerCacheWhenSafe, 6000);
                        }
                        return {
                            genres: self.getOrderedGenres(slimGenres),
                            channels: slimChannels
                        };
                    });
                });
            });
        }
        if (!isRetryAttempt) {
            this.liveRefreshPromise = runPromise.then(function(res) {
                self.liveRefreshPromise = null;
                return res;
            }).catch(function(err) {
                self.liveRefreshPromise = null;
                throw err;
            });
            return this.liveRefreshPromise;
        }
        return runPromise;
    };
    StalkerAPI.prototype.fetchLiveGenrePage = function(genreId, page, isRetryAttempt) {
        var self = this;
        var pType = this.getProviderType();
        if (pType === 'xtream') {
            var activeProf = getActiveProfile();
            var reqProfId = activeProf.id;
            var reqEpoch = this.sessionEpoch || 0;
            var targetCatId = String(genreId || '*');
            if (targetCatId === '*' && liveGenres.length > 3) {
                for (var gIdx = 0; gIdx < liveGenres.length; gIdx++) {
                    var candId = String(liveGenres[gIdx].id);
                    if (candId !== '*' && candId !== 'fav' && candId !== 'rec' && !liveGenres[gIdx].censored) {
                        targetCatId = candId;
                        break;
                    }
                }
            }
            if (this.xtreamLiveByCatCache && this.xtreamLiveByCatCache[targetCatId]) {
                return Promise.resolve({ items: this.xtreamLiveByCatCache[targetCatId], hasMore: false });
            }
            var xAuthLiveCat = {
                base: normalizeXtreamServerUrl(activeProf.xtreamUrl || ''),
                user: encodeURIComponent(String(activeProf.xtreamUser || '').trim()),
                pass: encodeURIComponent(String(activeProf.xtreamPass || '').trim())
            };
            var reqParams = (targetCatId && targetCatId !== '*') ? { category_id: targetCatId } : null;
            return this.xtreamRequest('get_live_streams', reqParams).then(function(rows) {
                var arr = Array.isArray(rows) ? rows : [];
                return processArrayInChunks(arr, 1500, function(st, j) {
                    if (!st || st.stream_id === undefined) {
                        return null;
                    }
                    var stId = String(st.stream_id);
                    var stName = String(st.name || ('Channel ' + (j + 1)));
                    var hasArch = Number(st.tv_archive) === 1;
                    var archDur = (Number(st.tv_archive_duration) || (hasArch ? 3 : 0)) * 24;
                    var isAdultCh = String(st.is_adult) === '1' || ADULT_RE.test(stName);
                    return {
                        id: 'xt_live_' + stId,
                        xtreamStreamId: stId,
                        epgChannelId: String(st.epg_channel_id || ''),
                        num: Number(st.num) || (j + 1),
                        name: stName,
                        cmd: buildXtreamDirectStreamUrl(xAuthLiveCat, 'live', stId, null),
                        directUrl: true,
                        useTmpLink: 0,
                        genreId: String(st.category_id || targetCatId || '*'),
                        logo: String(st.stream_icon || ''),
                        archive: hasArch ? 1 : 0,
                        archiveDuration: archDur,
                        censored: isAdultCh ? 1 : 0,
                        isVod: false,
                        isSeries: false
                    };
                }, function() {
                    return activeProfileId !== reqProfId || self.sessionEpoch !== reqEpoch;
                });
            }).then(function(items) {
                if (self.sessionEpoch === reqEpoch && targetCatId !== '*') {
                    if (!self.xtreamLiveByCatCache[targetCatId]) {
                        self.xtreamLiveByCatKeys.push(targetCatId);
                        while (self.xtreamLiveByCatKeys.length > 15) {
                            var oldKey = self.xtreamLiveByCatKeys.shift();
                            if (oldKey) {
                                delete self.xtreamLiveByCatCache[oldKey];
                            }
                        }
                    }
                    self.xtreamLiveByCatCache[targetCatId] = items;
                }
                return { items: items, hasMore: false };
            });
        }
        if (pType !== 'stalker') {
            return Promise.resolve({ items: [], hasMore: false });
        }
        var p = page || 1;
        return this.request({
            type: 'itv',
            action: 'get_ordered_list',
            genre: genreId,
            force_ch_link_check: '0',
            fav: '0',
            sortby: 'number',
            hd: '0',
            p: p
        }).then(function(res) {
            var rows = (res && Array.isArray(res.data)) ? res.data : (Array.isArray(res) ? res : []);
            var totalItems = Number(res && res.total_items) || 0;
            var maxPageItems = Number(res && res.max_page_items) || 14;
            var out = [];
            for (var i = 0; i < rows.length; i++) {
                var c = rows[i];
                if (!c) {
                    continue;
                }
                out.push(normalizeChannelObj(c, ((p - 1) * maxPageItems) + i + 1, genreId));
            }
            if (out.length === 0 && p === 1 && !isRetryAttempt) {
                self.token = '';
                return self.ensureAuthenticatedSession().then(function() {
                    return self.fetchLiveGenrePage(genreId, page, true);
                });
            }
            if (out.length > 0 && genreId !== undefined && genreId !== null) {
                var stGenreKey = String(genreId);
                if (!self.stalkerLiveByCatCache) {
                    self.stalkerLiveByCatCache = {};
                    self.stalkerLiveByCatKeys = [];
                }
                var existingSt = self.stalkerLiveByCatCache[stGenreKey];
                if (p === 1 || !Array.isArray(existingSt)) {
                    if (!existingSt) {
                        self.stalkerLiveByCatKeys.push(stGenreKey);
                        if (self.stalkerLiveByCatKeys.length > 20) {
                            var oldStKey = self.stalkerLiveByCatKeys.shift();
                            if (oldStKey && oldStKey !== stGenreKey) {
                                delete self.stalkerLiveByCatCache[oldStKey];
                            }
                        }
                    }
                    self.stalkerLiveByCatCache[stGenreKey] = out.slice(0, 120);
                } else if (existingSt.length < 120) {
                    var seenSt = {};
                    for (var es = 0; es < existingSt.length; es++) {
                        seenSt[String(existingSt[es].id)] = true;
                    }
                    for (var os = 0; os < out.length && existingSt.length < 120; os++) {
                        if (!seenSt[String(out[os].id)]) {
                            seenSt[String(out[os].id)] = true;
                            existingSt.push(out[os]);
                        }
                    }
                }
            }
            var hasMore = false;
            if (totalItems > 0) {
                hasMore = (p * maxPageItems) < totalItems;
            } else {
                hasMore = out.length >= maxPageItems && out.length > 0;
            }
            return {
                items: out,
                hasMore: hasMore,
                totalItems: totalItems
            };
        });
    };

    StalkerAPI.prototype.fetchVodCategories = function(isRetryAttempt) {
        var self = this;
        var reqProfId = activeProfileId;
        var vEpoch = this.sessionEpoch || 0;
        var shouldCancelVodCats = function() {
            return activeProfileId !== reqProfId || self.sessionEpoch !== vEpoch;
        };
        if (this.getProviderType() === 'm3u') {
            return this.ensureM3uCatalogLoaded(false).then(function(cat) {
                return cat.vodCategories;
            });
        }
        if (this.getProviderType() === 'xtream') {
            var activeProfVc = getActiveProfile();
            var vcCacheKey = 'vod_cats_' + String(reqProfId || 'prof_default');
            var vcCredSig = getProfileCatalogCacheSig(activeProfVc);
            var fetchRemoteVodCats = function() {
                return self.xtreamRequest('get_vod_categories').then(function(list) {
                    var arr = Array.isArray(list) ? list : [];
                    var vodAdultMap = {};
                    return processArrayInChunks(arr, 2500, function(c) {
                        if (!c || c.category_id === undefined) {
                            return null;
                        }
                        var title = String(c.category_name || 'Movies').trim();
                        if (!title) {
                            return null;
                        }
                        var cid = String(c.category_id);
                        var isAdult = ADULT_RE.test(title);
                        if (isAdult) {
                            vodAdultMap[cid] = true;
                        }
                        return { id: cid, title: title, censored: isAdult, _lowerTitle: title.toLowerCase() };
                    }, shouldCancelVodCats).then(function(parsedCats) {
                        adultCatLookup.vod = vodAdultMap;
                        var outCats = [
                            { id: '*', title: 'All Movies', censored: false, _lowerTitle: 'all movies' },
                            { id: 'new', title: '🆕 Recently Added', censored: false, _lowerTitle: '🆕 recently added' },
                            { id: 'cont', title: '▶ Continue Watching', censored: false, _lowerTitle: '▶ continue watching' },
                            { id: 'fav', title: '★ Favorites', censored: false, _lowerTitle: '★ favorites' },
                            { id: 'rec', title: '⏱ History', censored: false, _lowerTitle: '⏱ history' }
                        ].concat(parsedCats);
                        if (!shouldCancelVodCats() && outCats.length > 5) {
                            xtreamCatalogRevalidatedMap[vcCacheKey] = true;
                            vortixIdbSet(vcCacheKey, { sig: vcCredSig, ts: Date.now(), cats: outCats });
                        }
                        return outCats;
                    });
                });
            };
            if (!isRetryAttempt) {
                return vortixIdbGet(vcCacheKey).then(function(rec) {
                    if (!shouldCancelVodCats() && rec && rec.sig === vcCredSig && Array.isArray(rec.cats) && rec.cats.length > 5) {
                        var cachedAdultMap = {};
                        for (var ci = 0; ci < rec.cats.length; ci++) {
                            if (rec.cats[ci] && rec.cats[ci].censored) {
                                cachedAdultMap[String(rec.cats[ci].id)] = true;
                            }
                        }
                        adultCatLookup.vod = cachedAdultMap;
                        if (!isCatalogCacheRecordFresh(rec.ts, playlistAutoUpdatePref, xtreamCatalogRevalidatedMap, vcCacheKey)) {
                            xtreamCatalogRevalidatedMap[vcCacheKey] = true;
                            fetchRemoteVodCats().then(function(freshCats) {
                                if (!shouldCancelVodCats() && Array.isArray(freshCats) && freshCats.length > 5) {
                                    vodCats = freshCats;
                                }
                            }).catch(function() {});
                        }
                        return rec.cats;
                    }
                    return fetchRemoteVodCats();
                });
            }
            return fetchRemoteVodCats();
        }
        if (!isRetryAttempt && this.vodCategoriesPromise) {
            return this.vodCategoriesPromise;
        }
        var p = this.request({ type: 'vod', action: 'get_categories' }).then(function(res) {
            var list = Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : []);
            var vodAdultMap = {};
            return processArrayInChunks(list, 2500, function(c) {
                if (!c || String(c.id) === '*') {
                    return null;
                }
                var title = String(c.title || c.name || 'Movies').trim();
                if (!title) {
                    return null;
                }
                var cid = String(c.id);
                var isAdult = String(c.censored) === '1' || ADULT_RE.test(title);
                if (isAdult) {
                    vodAdultMap[cid] = true;
                }
                return { id: cid, title: title, censored: isAdult, _lowerTitle: title.toLowerCase() };
            }, shouldCancelVodCats).then(function(parsedCats) {
                adultCatLookup.vod = vodAdultMap;
                var out = [
                    { id: '*', title: 'All Movies', censored: false, _lowerTitle: 'all movies' },
                    { id: 'new', title: '🆕 Recently Added', censored: false, _lowerTitle: '🆕 recently added' },
                    { id: 'cont', title: '▶ Continue Watching', censored: false, _lowerTitle: '▶ continue watching' },
                    { id: 'fav', title: '★ Favorites', censored: false, _lowerTitle: '★ favorites' },
                    { id: 'rec', title: '⏱ History', censored: false, _lowerTitle: '⏱ history' }
                ].concat(parsedCats);
                if (out.length <= 5 && !isRetryAttempt) {
                    self.token = '';
                    return self.ensureAuthenticatedSession().then(function() {
                        return self.fetchVodCategories(true);
                    });
                }
                return out;
            });
        }).catch(function(err) {
            if (!isRetryAttempt && !shouldCancelVodCats()) {
                self.token = '';
                return self.ensureAuthenticatedSession().then(function() {
                    return self.fetchVodCategories(true);
                });
            }
            throw err;
        });
        if (!isRetryAttempt) {
            this.vodCategoriesPromise = p.then(function(res) {
                if (self.sessionEpoch === vEpoch) {
                    self.vodCategoriesPromise = null;
                }
                return res;
            }).catch(function(err) {
                if (self.sessionEpoch === vEpoch) {
                    self.vodCategoriesPromise = null;
                }
                throw err;
            });
            return this.vodCategoriesPromise;
        }
        return p;
    };
    StalkerAPI.prototype.fetchVodPage = function(categoryId, page, searchQuery, sortBy) {
        var self = this;
        if (this.getProviderType() === 'm3u') {
            return this.ensureM3uCatalogLoaded(false).then(function(cat) {
                return filterAndPaginateLocalList(cat.vodItems, categoryId, page, searchQuery, sortBy);
            });
        }
        if (this.getProviderType() === 'xtream') {
            var activeProf = getActiveProfile();
            var reqProfId = activeProf.id;
            var xVodEpoch = this.sessionEpoch || 0;
            var shouldCancelVod = function() {
                return activeProfileId !== reqProfId || self.sessionEpoch !== xVodEpoch;
            };
            var xAuthVod = {
                base: normalizeXtreamServerUrl(activeProf.xtreamUrl || ''),
                user: encodeURIComponent(String(activeProf.xtreamUser || '').trim()),
                pass: encodeURIComponent(String(activeProf.xtreamPass || '').trim())
            };
            var mapXtreamVodRow = function(m) {
                if (!m || m.stream_id === undefined) {
                    return null;
                }
                var stId = String(m.stream_id);
                var ext = String(m.container_extension || 'mp4').trim();
                var mName = String(m.name || 'Movie');
                var yearMatch = mName.match(/\((\d{4})\)/);
                return {
                    id: 'xt_vod_' + stId,
                    xtreamStreamId: stId,
                    name: mName,
                    _qName: mName.toLowerCase(),
                    cmd: buildXtreamDirectStreamUrl(xAuthVod, 'movie', stId, ext),
                    directUrl: true,
                    useTmpLink: 0,
                    desc: String(m.plot || m.description || ''),
                    year: String(m.year || (yearMatch ? yearMatch[1] : '')),
                    rating: String(m.rating || m.rating_5based || ''),
                    poster: String(m.stream_icon || m.cover || ''),
                    youtube_trailer: String(m.youtube_trailer || m.trailer || ''),
                    genreId: String(m.category_id || categoryId || '*'),
                    _sortAdded: Number(m.added || 0),
                    censored: (String(m.is_adult) === '1' || ADULT_RE.test(mName)) ? 1 : 0,
                    isVod: true,
                    isSeries: false
                };
            };
            if (this.xtreamVodStreamsCache && this.xtreamVodStreamsCache.profileId === activeProf.id) {
                return Promise.resolve(filterAndPaginateLocalList(this.xtreamVodStreamsCache.items, categoryId, page, searchQuery, sortBy));
            }
            var vodCredSig = getProfileCatalogCacheSig(activeProf);
            var vodAllCacheKey = 'vod_all_' + String(reqProfId || 'prof_default');
            var catIdStr = String(categoryId || '*');
            var isSpecificCat = (catIdStr !== '*' && catIdStr !== 'new');
            if (isSpecificCat) {
                if (this.xtreamVodByCatCache && this.xtreamVodByCatCache[catIdStr]) {
                    return Promise.resolve(filterAndPaginateLocalList(this.xtreamVodByCatCache[catIdStr], '*', page, searchQuery, sortBy));
                }
                var vodCatCacheKey = 'vod_cat_' + String(reqProfId || 'prof_default') + '_' + catIdStr;
                var retainVodCatInMemory = function(items) {
                    if (!shouldCancelVod()) {
                        if (!self.xtreamVodByCatCache[catIdStr]) {
                            self.xtreamVodByCatKeys.push(catIdStr);
                        }
                        self.xtreamVodByCatCache[catIdStr] = items;
                        var totalVodCatItems = 0;
                        for (var vk = 0; vk < self.xtreamVodByCatKeys.length; vk++) {
                            var vArr = self.xtreamVodByCatCache[self.xtreamVodByCatKeys[vk]];
                            totalVodCatItems += vArr ? vArr.length : 0;
                        }
                        while (self.xtreamVodByCatKeys.length > 6 || (self.xtreamVodByCatKeys.length > 1 && totalVodCatItems > 25000)) {
                            var oldKey = self.xtreamVodByCatKeys.shift();
                            if (oldKey && self.xtreamVodByCatCache[oldKey]) {
                                totalVodCatItems -= self.xtreamVodByCatCache[oldKey].length;
                                delete self.xtreamVodByCatCache[oldKey];
                            }
                        }
                    }
                };
                var fetchRemoteVodCat = function() {
                    return self.xtreamRequest('get_vod_streams', { category_id: catIdStr }).then(function(rows) {
                        var arr = Array.isArray(rows) ? rows : [];
                        return processArrayInChunks(arr, 1500, mapXtreamVodRow, shouldCancelVod);
                    }).then(function(items) {
                        retainVodCatInMemory(items);
                        if (!shouldCancelVod() && items.length > 0 && items.length <= 25000) {
                            xtreamCatalogRevalidatedMap[vodCatCacheKey] = true;
                            vortixIdbSet(vodCatCacheKey, { sig: vodCredSig, ts: Date.now(), packed: packXtreamVodItemsForIdb(items) });
                        }
                        return items;
                    });
                };
                return vortixIdbGet(vodCatCacheKey).then(function(rec) {
                    if (!shouldCancelVod() && rec && rec.sig === vodCredSig && Array.isArray(rec.packed) && rec.packed.length > 0) {
                        return processArrayInChunks(rec.packed, 2500, function(row) {
                            return unpackXtreamVodRow(row, xAuthVod);
                        }, shouldCancelVod).then(function(items) {
                            retainVodCatInMemory(items);
                            if (!isCatalogCacheRecordFresh(rec.ts, playlistAutoUpdatePref, xtreamCatalogRevalidatedMap, vodCatCacheKey)) {
                                xtreamCatalogRevalidatedMap[vodCatCacheKey] = true;
                                fetchRemoteVodCat().catch(function() {});
                            }
                            return filterAndPaginateLocalList(items, '*', page, searchQuery, sortBy);
                        });
                    }
                    return fetchRemoteVodCat().then(function(items) {
                        return filterAndPaginateLocalList(items, '*', page, searchQuery, sortBy);
                    });
                });
            }
            var retainFullVodInMemory = function(items) {
                if (self.sessionEpoch === xVodEpoch && Array.isArray(items) && items.length <= 260000) {
                    buildCatalogByCategoryIndex(items);
                    // Free competing heavy caches from RAM (Series remains safely persisted in IndexedDB!)
                    self.xtreamVodByCatCache = {};
                    self.xtreamVodByCatKeys = [];
                    self.xtreamSeriesCache = null;
                    if (typeof searchOpen === 'undefined' || !searchOpen) {
                        self.xtreamLiveSearchCache = null;
                    }
                    self.xtreamVodStreamsCache = { profileId: activeProf.id, items: items };
                }
            };
            var fetchRemoteFullVod = function(isBackgroundRefresh) {
                return self.xtreamRequest('get_vod_streams').then(function(rows) {
                    var arr = Array.isArray(rows) ? rows : [];
                    return processArrayInChunks(arr, 1500, mapXtreamVodRow, shouldCancelVod);
                }).then(function(items) {
                    if (!shouldCancelVod() && items.length > 0 && items.length <= 260000) {
                        xtreamCatalogRevalidatedMap[vodAllCacheKey] = true;
                        vortixIdbSet(vodAllCacheKey, { sig: vodCredSig, ts: Date.now(), packed: packXtreamVodItemsForIdb(items) });
                        if (!isBackgroundRefresh || (self.xtreamVodStreamsCache && self.xtreamVodStreamsCache.profileId === activeProf.id)) {
                            retainFullVodInMemory(items);
                        }
                    }
                    return items;
                });
            };
            if (!this.xtreamVodPromise) {
                this.xtreamVodPromise = vortixIdbGet(vodAllCacheKey).then(function(rec) {
                    if (!shouldCancelVod() && rec && rec.sig === vodCredSig && Array.isArray(rec.packed) && rec.packed.length > 0) {
                        return processArrayInChunks(rec.packed, 3000, function(row) {
                            return unpackXtreamVodRow(row, xAuthVod);
                        }, shouldCancelVod).then(function(items) {
                            if (self.sessionEpoch === xVodEpoch) {
                                self.xtreamVodPromise = null;
                                retainFullVodInMemory(items);
                            }
                            if (!isCatalogCacheRecordFresh(rec.ts, playlistAutoUpdatePref, xtreamCatalogRevalidatedMap, vodAllCacheKey)) {
                                xtreamCatalogRevalidatedMap[vodAllCacheKey] = true;
                                fetchRemoteFullVod(true).catch(function() {});
                            }
                            return items;
                        });
                    }
                    return fetchRemoteFullVod(false).then(function(items) {
                        if (self.sessionEpoch === xVodEpoch) {
                            self.xtreamVodPromise = null;
                        }
                        return items;
                    });
                }).catch(function(err) {
                    if (self.sessionEpoch === xVodEpoch) {
                        self.xtreamVodPromise = null;
                    }
                    throw err;
                });
            }
            return this.xtreamVodPromise.then(function(items) {
                return filterAndPaginateLocalList(items, categoryId, page, searchQuery, sortBy);
            });
        }
        var isRecentlyAddedVod = (categoryId === 'new');
        var curPage = page || 1;
        var params = {
            type: 'vod',
            action: 'get_ordered_list',
            category: (isRecentlyAddedVod || !categoryId) ? '*' : categoryId,
            p: curPage,
            sortby: isRecentlyAddedVod ? 'added' : (sortBy === 'rating' ? 'rating' : ((sortBy === 'title_asc' || sortBy === 'title_desc') ? 'name' : 'added'))
        };
        if (searchQuery) {
            params.search = searchQuery;
        }
        function parseVodRows(res) {
            var rows = (res && Array.isArray(res.data)) ? res.data : (Array.isArray(res) ? res : []);
            var out = [];
            for (var i = 0; i < rows.length; i++) {
                var m = rows[i];
                if (!m || String(m.is_series) === '1') {
                    continue;
                }
                out.push({
                    id: String(m.id),
                    name: String(m.name || m.o_name || 'Movie'),
                    cmd: String(m.cmd || ''),
                    desc: String(m.description || m.actors || ''),
                    year: String(m.year || ''),
                    rating: String(m.rating_imdb || m.rating_kinopoisk || ''),
                    poster: String(m.screenshot_uri || m.pic || m.logo || ''),
                    youtube_trailer: String(m.youtube_trailer || m.trailer || m.rtsp_url || ''),
                    director: String(m.director || ''),
                    cast: String(m.actors || m.cast || ''),
                    genre: String(m.genres_str || m.genre || ''),
                    genreId: String(m.category_id || categoryId || '*'),
                    censored: String(m.censored) === '1' ? 1 : 0,
                    isVod: true,
                    isSeries: false
                });
            }
            if (isRecentlyAddedVod && (!sortBy || sortBy === 'added')) {
                out.sort(compareItemsByNewestAdded);
            } else if (sortBy === 'title_asc') {
                out.sort(compareItemsByNameAsc);
            } else if (sortBy === 'title_desc') {
                out.sort(compareItemsByNameDesc);
            } else if (sortBy === 'rating') {
                out.sort(compareItemsByRating);
            } else if (sortBy === 'year') {
                out.sort(compareItemsByYear);
            }
            return out;
        }
        return this.request(params).then(function(res) {
            var out = parseVodRows(res);
            if (out.length === 0 && curPage === 1 && !searchQuery) {
                self.token = '';
                return self.ensureAuthenticatedSession().then(function() {
                    return self.request(params, true).then(parseVodRows);
                });
            }
            return out;
        });
    };
    StalkerAPI.prototype.fetchSeriesCategories = function(isRetryAttempt) {
        var self = this;
        var reqProfId = activeProfileId;
        var sEpoch = this.sessionEpoch || 0;
        var shouldCancelSeriesCats = function() {
            return activeProfileId !== reqProfId || self.sessionEpoch !== sEpoch;
        };
        if (this.getProviderType() === 'm3u') {
            return this.ensureM3uCatalogLoaded(false).then(function(cat) {
                return cat.seriesCategories;
            });
        }
        if (this.getProviderType() === 'xtream') {
            var activeProfSc = getActiveProfile();
            var scCacheKey = 'series_cats_' + String(reqProfId || 'prof_default');
            var scCredSig = getProfileCatalogCacheSig(activeProfSc);
            var fetchRemoteSeriesCats = function() {
                return self.xtreamRequest('get_series_categories').then(function(list) {
                    var arr = Array.isArray(list) ? list : [];
                    var seriesAdultMap = {};
                    return processArrayInChunks(arr, 2500, function(c) {
                        if (!c || c.category_id === undefined) {
                            return null;
                        }
                        var title = String(c.category_name || 'Series').trim();
                        if (!title) {
                            return null;
                        }
                        var cid = String(c.category_id);
                        var isAdult = ADULT_RE.test(title);
                        if (isAdult) {
                            seriesAdultMap[cid] = true;
                        }
                        return {
                            id: cid,
                            title: title,
                            censored: isAdult,
                            _lowerTitle: title.toLowerCase()
                        };
                    }, shouldCancelSeriesCats).then(function(parsedCats) {
                        adultCatLookup.series = seriesAdultMap;
                        var outCats = [
                            { id: '*', title: 'All Series', censored: false, _lowerTitle: 'all series' },
                            { id: 'new', title: '🆕 Recently Added', censored: false, _lowerTitle: '🆕 recently added' },
                            { id: 'cont', title: '▶ Continue Watching', censored: false, _lowerTitle: '▶ continue watching' },
                            { id: 'fav', title: '★ Favorites', censored: false, _lowerTitle: '★ favorites' },
                            { id: 'rec', title: '⏱ History', censored: false, _lowerTitle: '⏱ history' }
                        ].concat(parsedCats);
                        if (!shouldCancelSeriesCats() && outCats.length > 5) {
                            xtreamCatalogRevalidatedMap[scCacheKey] = true;
                            vortixIdbSet(scCacheKey, { sig: scCredSig, ts: Date.now(), cats: outCats });
                        }
                        return outCats;
                    });
                });
            };
            if (!isRetryAttempt) {
                return vortixIdbGet(scCacheKey).then(function(rec) {
                    if (!shouldCancelSeriesCats() && rec && rec.sig === scCredSig && Array.isArray(rec.cats) && rec.cats.length > 5) {
                        var cachedSerAdultMap = {};
                        for (var si = 0; si < rec.cats.length; si++) {
                            if (rec.cats[si] && rec.cats[si].censored) {
                                cachedSerAdultMap[String(rec.cats[si].id)] = true;
                            }
                        }
                        adultCatLookup.series = cachedSerAdultMap;
                        if (!isCatalogCacheRecordFresh(rec.ts, playlistAutoUpdatePref, xtreamCatalogRevalidatedMap, scCacheKey)) {
                            xtreamCatalogRevalidatedMap[scCacheKey] = true;
                            fetchRemoteSeriesCats().then(function(freshCats) {
                                if (!shouldCancelSeriesCats() && Array.isArray(freshCats) && freshCats.length > 5) {
                                    seriesCats = freshCats;
                                }
                            }).catch(function() {});
                        }
                        return rec.cats;
                    }
                    return fetchRemoteSeriesCats();
                });
            }
            return fetchRemoteSeriesCats();
        }
        if (!isRetryAttempt && this.seriesCategoriesPromise) {
            return this.seriesCategoriesPromise;
        }
        function buildSeriesCategoryOut(list) {
            var arr = Array.isArray(list) ? list : (list && Array.isArray(list.data) ? list.data : []);
            var seriesAdultMap = {};
            return processArrayInChunks(arr, 2500, function(c) {
                if (!c || String(c.id) === '*') {
                    return null;
                }
                var title = String(c.title || c.name || 'Series').trim();
                if (!title) {
                    return null;
                }
                var cid = String(c.id);
                var isAdult = String(c.censored) === '1' || ADULT_RE.test(title);
                if (isAdult) {
                    seriesAdultMap[cid] = true;
                }
                return {
                    id: cid,
                    title: title,
                    censored: isAdult,
                    _lowerTitle: title.toLowerCase()
                };
            }, shouldCancelSeriesCats).then(function(parsedCats) {
                adultCatLookup.series = seriesAdultMap;
                return [
                    { id: '*', title: 'All Series', censored: false, _lowerTitle: 'all series' },
                    { id: 'new', title: '🆕 Recently Added', censored: false, _lowerTitle: '🆕 recently added' },
                    { id: 'cont', title: '▶ Continue Watching', censored: false, _lowerTitle: '▶ continue watching' },
                    { id: 'fav', title: '★ Favorites', censored: false, _lowerTitle: '★ favorites' },
                    { id: 'rec', title: '⏱ History', censored: false, _lowerTitle: '⏱ history' }
                ].concat(parsedCats);
            });
        }
        var p = this.request({ type: 'series', action: 'get_categories' }).then(function(res) {
            var list = Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : []);
            if (list.length > 0) {
                self.seriesModule = 'series';
                return buildSeriesCategoryOut(list);
            }
            if (!isRetryAttempt) {
                self.token = '';
                return self.ensureAuthenticatedSession().then(function() {
                    return self.fetchSeriesCategories(true);
                });
            }
            self.seriesModule = 'vod';
            return self.request({ type: 'vod', action: 'get_categories' }, true).then(buildSeriesCategoryOut);
        }).catch(function(err) {
            if (!isRetryAttempt && !shouldCancelSeriesCats()) {
                self.token = '';
                return self.ensureAuthenticatedSession().then(function() {
                    return self.fetchSeriesCategories(true);
                });
            }
            self.seriesModule = 'vod';
            return self.request({ type: 'vod', action: 'get_categories' }, true).then(buildSeriesCategoryOut).catch(function() {
                throw err;
            });
        });
        if (!isRetryAttempt) {
            this.seriesCategoriesPromise = p.then(function(res) {
                if (self.sessionEpoch === sEpoch) {
                    self.seriesCategoriesPromise = null;
                }
                return res;
            }).catch(function(err) {
                if (self.sessionEpoch === sEpoch) {
                    self.seriesCategoriesPromise = null;
                }
                throw err;
            });
            return this.seriesCategoriesPromise;
        }
        return p;
    };
    StalkerAPI.prototype.fetchSeriesPage = function(categoryId, page, searchQuery, sortBy) {
        var self = this;
        if (this.getProviderType() === 'm3u') {
            return this.ensureM3uCatalogLoaded(false).then(function(cat) {
                return filterAndPaginateLocalList(cat.seriesItems, categoryId, page, searchQuery, sortBy);
            });
        }
        if (this.getProviderType() === 'xtream') {
            var activeProf = getActiveProfile();
            var reqProfId = activeProf.id;
            var xSerEpoch = this.sessionEpoch || 0;
            var shouldCancelSeries = function() {
                return activeProfileId !== reqProfId || self.sessionEpoch !== xSerEpoch;
            };
            var mapXtreamSeriesRow = function(s) {
                if (!s || s.series_id === undefined) {
                    return null;
                }
                var serId = String(s.series_id);
                var rawRelStr = String(s.releaseDate || s.year || '');
                var relYearMatch = rawRelStr.match(/\b((?:19|20)\d{2})\b/);
                var relYear = relYearMatch ? relYearMatch[1] : '';
                var serName = String(s.name || 'Series');
                return {
                    id: 'xt_ser_' + serId,
                    xtreamSeriesId: serId,
                    name: serName,
                    _qName: serName.toLowerCase(),
                    cmd: '',
                    desc: String(s.plot || s.cast || ''),
                    year: relYear,
                    rating: String(s.rating || s.rating_5based || ''),
                    poster: String(s.cover || ''),
                    youtube_trailer: String(s.youtube_trailer || s.trailer || ''),
                    genreId: String(s.category_id || categoryId || '*'),
                    _sortAdded: Number(s.last_modified || s.added || 0),
                    censored: (String(s.is_adult) === '1' || ADULT_RE.test(serName)) ? 1 : 0,
                    isVod: true,
                    isSeries: true,
                    streamType: 'series'
                };
            };
            if (this.xtreamSeriesCache && this.xtreamSeriesCache.profileId === activeProf.id) {
                return Promise.resolve(filterAndPaginateLocalList(this.xtreamSeriesCache.items, categoryId, page, searchQuery, sortBy));
            }
            var serCredSig = getProfileCatalogCacheSig(activeProf);
            var serAllCacheKey = 'series_all_' + String(reqProfId || 'prof_default');
            var catIdStr = String(categoryId || '*');
            var isSpecificSeriesCat = (catIdStr !== '*' && catIdStr !== 'new');
            if (isSpecificSeriesCat) {
                if (this.xtreamSeriesByCatCache && this.xtreamSeriesByCatCache[catIdStr]) {
                    return Promise.resolve(filterAndPaginateLocalList(this.xtreamSeriesByCatCache[catIdStr], '*', page, searchQuery, sortBy));
                }
                var serCatCacheKey = 'series_cat_' + String(reqProfId || 'prof_default') + '_' + catIdStr;
                var retainSeriesCatInMemory = function(items) {
                    if (!shouldCancelSeries()) {
                        if (!self.xtreamSeriesByCatCache[catIdStr]) {
                            self.xtreamSeriesByCatKeys.push(catIdStr);
                        }
                        self.xtreamSeriesByCatCache[catIdStr] = items;
                        var totalSerCatItems = 0;
                        for (var sk = 0; sk < self.xtreamSeriesByCatKeys.length; sk++) {
                            var sArr = self.xtreamSeriesByCatCache[self.xtreamSeriesByCatKeys[sk]];
                            totalSerCatItems += sArr ? sArr.length : 0;
                        }
                        while (self.xtreamSeriesByCatKeys.length > 6 || (self.xtreamSeriesByCatKeys.length > 1 && totalSerCatItems > 25000)) {
                            var oldKey = self.xtreamSeriesByCatKeys.shift();
                            if (oldKey && self.xtreamSeriesByCatCache[oldKey]) {
                                totalSerCatItems -= self.xtreamSeriesByCatCache[oldKey].length;
                                delete self.xtreamSeriesByCatCache[oldKey];
                            }
                        }
                    }
                };
                var fetchRemoteSeriesCat = function() {
                    return self.xtreamRequest('get_series', { category_id: catIdStr }).then(function(rows) {
                        var arr = Array.isArray(rows) ? rows : [];
                        return processArrayInChunks(arr, 1500, mapXtreamSeriesRow, shouldCancelSeries);
                    }).then(function(items) {
                        retainSeriesCatInMemory(items);
                        if (!shouldCancelSeries() && items.length > 0 && items.length <= 25000) {
                            xtreamCatalogRevalidatedMap[serCatCacheKey] = true;
                            vortixIdbSet(serCatCacheKey, { sig: serCredSig, ts: Date.now(), packed: packXtreamSeriesItemsForIdb(items) });
                        }
                        return items;
                    });
                };
                return vortixIdbGet(serCatCacheKey).then(function(rec) {
                    if (!shouldCancelSeries() && rec && rec.sig === serCredSig && Array.isArray(rec.packed) && rec.packed.length > 0) {
                        return processArrayInChunks(rec.packed, 2500, unpackXtreamSeriesRow, shouldCancelSeries).then(function(items) {
                            retainSeriesCatInMemory(items);
                            if (!isCatalogCacheRecordFresh(rec.ts, playlistAutoUpdatePref, xtreamCatalogRevalidatedMap, serCatCacheKey)) {
                                xtreamCatalogRevalidatedMap[serCatCacheKey] = true;
                                fetchRemoteSeriesCat().catch(function() {});
                            }
                            return filterAndPaginateLocalList(items, '*', page, searchQuery, sortBy);
                        });
                    }
                    return fetchRemoteSeriesCat().then(function(items) {
                        return filterAndPaginateLocalList(items, '*', page, searchQuery, sortBy);
                    });
                });
            }
            var retainFullSeriesInMemory = function(items) {
                if (self.sessionEpoch === xSerEpoch && Array.isArray(items) && items.length <= 260000) {
                    buildCatalogByCategoryIndex(items);
                    // Free competing heavy caches from RAM (VOD remains safely persisted in IndexedDB!)
                    self.xtreamSeriesByCatCache = {};
                    self.xtreamSeriesByCatKeys = [];
                    self.xtreamVodStreamsCache = null;
                    if (typeof searchOpen === 'undefined' || !searchOpen) {
                        self.xtreamLiveSearchCache = null;
                    }
                    self.xtreamSeriesCache = { profileId: activeProf.id, items: items };
                }
            };
            var fetchRemoteFullSeries = function(isBackgroundRefresh) {
                return self.xtreamRequest('get_series').then(function(rows) {
                    var arr = Array.isArray(rows) ? rows : [];
                    return processArrayInChunks(arr, 1500, mapXtreamSeriesRow, shouldCancelSeries);
                }).then(function(items) {
                    if (!shouldCancelSeries() && items.length > 0 && items.length <= 260000) {
                        xtreamCatalogRevalidatedMap[serAllCacheKey] = true;
                        vortixIdbSet(serAllCacheKey, { sig: serCredSig, ts: Date.now(), packed: packXtreamSeriesItemsForIdb(items) });
                        if (!isBackgroundRefresh || (self.xtreamSeriesCache && self.xtreamSeriesCache.profileId === activeProf.id)) {
                            retainFullSeriesInMemory(items);
                        }
                    }
                    return items;
                });
            };
            if (!this.xtreamSeriesPromise) {
                this.xtreamSeriesPromise = vortixIdbGet(serAllCacheKey).then(function(rec) {
                    if (!shouldCancelSeries() && rec && rec.sig === serCredSig && Array.isArray(rec.packed) && rec.packed.length > 0) {
                        return processArrayInChunks(rec.packed, 3000, unpackXtreamSeriesRow, shouldCancelSeries).then(function(items) {
                            if (self.sessionEpoch === xSerEpoch) {
                                self.xtreamSeriesPromise = null;
                                retainFullSeriesInMemory(items);
                            }
                            if (!isCatalogCacheRecordFresh(rec.ts, playlistAutoUpdatePref, xtreamCatalogRevalidatedMap, serAllCacheKey)) {
                                xtreamCatalogRevalidatedMap[serAllCacheKey] = true;
                                fetchRemoteFullSeries(true).catch(function() {});
                            }
                            return items;
                        });
                    }
                    return fetchRemoteFullSeries(false).then(function(items) {
                        if (self.sessionEpoch === xSerEpoch) {
                            self.xtreamSeriesPromise = null;
                        }
                        return items;
                    });
                }).catch(function(err) {
                    if (self.sessionEpoch === xSerEpoch) {
                        self.xtreamSeriesPromise = null;
                    }
                    throw err;
                });
            }
            return this.xtreamSeriesPromise.then(function(items) {
                return filterAndPaginateLocalList(items, categoryId, page, searchQuery, sortBy);
            });
        }
        var mod = this.seriesModule || 'series';
        var isRecentlyAddedSeries = (categoryId === 'new');
        var curPage = page || 1;
        var params = {
            type: mod,
            action: 'get_ordered_list',
            category: (isRecentlyAddedSeries || !categoryId) ? '*' : categoryId,
            p: curPage,
            sortby: isRecentlyAddedSeries ? 'added' : (sortBy === 'rating' ? 'rating' : ((sortBy === 'title_asc' || sortBy === 'title_desc') ? 'name' : 'added'))
        };
        if (searchQuery) {
            params.search = searchQuery;
        }
        function parseSeriesRows(res, activeMod) {
            var rows = (res && Array.isArray(res.data)) ? res.data : (Array.isArray(res) ? res : []);
            var out = [];
            for (var i = 0; i < rows.length; i++) {
                var s = rows[i];
                if (!s) {
                    continue;
                }
                if (activeMod === 'vod' && String(s.is_series) !== '1') {
                    continue;
                }
                out.push({
                    id: String(s.id),
                    name: String(s.name || s.o_name || 'Series'),
                    cmd: String(s.cmd || ''),
                    desc: String(s.description || ''),
                    year: String(s.year || ''),
                    rating: String(s.rating_imdb || s.rating_kinopoisk || s.rating || ''),
                    poster: String(s.screenshot_uri || s.pic || ''),
                    genreId: String(s.category_id || categoryId || '*'),
                    censored: String(s.censored) === '1' ? 1 : 0,
                    isVod: true,
                    isSeries: true,
                    streamType: activeMod
                });
            }
            if (isRecentlyAddedSeries && (!sortBy || sortBy === 'added')) {
                out.sort(compareItemsByNewestAdded);
            } else if (sortBy === 'title_asc') {
                out.sort(compareItemsByNameAsc);
            } else if (sortBy === 'title_desc') {
                out.sort(compareItemsByNameDesc);
            } else if (sortBy === 'rating') {
                out.sort(compareItemsByRating);
            } else if (sortBy === 'year') {
                out.sort(compareItemsByYear);
            }
            return out;
        }
        return this.request(params).then(function(res) {
            var out = parseSeriesRows(res, mod);
            if (out.length > 0 || curPage !== 1 || searchQuery) {
                return out;
            }
            if (mod === 'vod') {
                var altParams = extendObj(params, { type: 'series' });
                return self.request(altParams, true).then(function(resAlt) {
                    var altOut = parseSeriesRows(resAlt, 'series');
                    if (altOut.length > 0) {
                        self.seriesModule = 'series';
                        return altOut;
                    }
                    self.token = '';
                    return self.ensureAuthenticatedSession().then(function() {
                        return self.request(altParams, true).then(function(resRetry) {
                            var retryOut = parseSeriesRows(resRetry, 'series');
                            if (retryOut.length > 0) {
                                self.seriesModule = 'series';
                            }
                            return retryOut;
                        });
                    });
                });
            }
            self.token = '';
            return self.ensureAuthenticatedSession().then(function() {
                return self.request(params, true).then(function(resRetry) {
                    return parseSeriesRows(resRetry, mod);
                });
            });
        });
    };
    StalkerAPI.prototype.fetchSeriesSeasons = function(seriesItem) {
        if (this.getProviderType() === 'm3u' || (seriesItem && Array.isArray(seriesItem.seasons))) {
            return Promise.resolve(seriesItem.seasons || []);
        }
        if (this.getProviderType() === 'xtream') {
            var activeProf = getActiveProfile();
            var xAuthSeries = {
                base: normalizeXtreamServerUrl(activeProf.xtreamUrl || ''),
                user: encodeURIComponent(String(activeProf.xtreamUser || '').trim()),
                pass: encodeURIComponent(String(activeProf.xtreamPass || '').trim())
            };
            var serId = seriesItem.xtreamSeriesId || String(seriesItem.id).replace(/^xt_ser_/, '');
            return this.xtreamRequest('get_series_info', { series_id: serId }).then(function(res) {
                var episodesObj = (res && res.episodes && typeof res.episodes === 'object') ? res.episodes : {};
                var seasonKeys = Object.keys(episodesObj);
                seasonKeys.sort(function(a, b) { return Number(a) - Number(b); });
                var seasons = [];
                for (var i = 0; i < seasonKeys.length; i++) {
                    var sKey = seasonKeys[i];
                    var epArr = Array.isArray(episodesObj[sKey]) ? episodesObj[sKey] : [];
                    var builtEpisodes = [];
                    for (var j = 0; j < epArr.length; j++) {
                        var ep = epArr[j];
                        if (!ep || ep.id === undefined) {
                            continue;
                        }
                        var epNum = Number(ep.episode_num) || (j + 1);
                        var ext = String(ep.container_extension || 'mp4').trim();
                        var epTitle = ep.title ? String(ep.title).trim() : ('Episode ' + epNum);
                        builtEpisodes.push({
                            id: 'xt_ep_' + ep.id,
                            name: 'E' + epNum + (epTitle.indexOf('Episode') === 0 ? '' : (' - ' + epTitle)),
                            cmd: buildXtreamDirectStreamUrl(xAuthSeries, 'series', ep.id, ext),
                            directUrl: true,
                            useTmpLink: 0,
                            genreId: seriesItem.genreId || '*',
                            censored: seriesItem.censored ? 1 : 0,
                            desc: String((ep.info && ep.info.plot) || seriesItem.desc || ''),
                            poster: String((ep.info && ep.info.movie_image) || seriesItem.poster || ''),
                            runtime: (ep.info && ep.info.duration) ? String(ep.info.duration) : '',
                            _xtreamProbeInfo: (ep.info && typeof ep.info === 'object') ? ep.info : null,
                            seriesNum: epNum,
                            seasonId: String(sKey),
                            seriesId: String(seriesItem.id),
                            parentSeries: seriesItem,
                            isEpisode: true,
                            isVod: true,
                            isSeries: true,
                            streamType: 'series'
                        });
                    }
                    seasons.push({
                        id: String(sKey),
                        name: 'Season ' + sKey,
                        cmd: '',
                        desc: String(seriesItem.desc || ''),
                        poster: String(seriesItem.poster || ''),
                        genreId: seriesItem.genreId || '*',
                        censored: seriesItem.censored ? 1 : 0,
                        episodes: builtEpisodes,
                        parentSeries: seriesItem,
                        isSeason: true,
                        isVod: true,
                        isSeries: true,
                        streamType: 'series'
                    });
                }
                return seasons;
            });
        }
        var mod = seriesItem.streamType || this.seriesModule || 'series';
        return this.request({
            type: mod,
            action: 'get_ordered_list',
            movie_id: seriesItem.id,
            season_id: 0,
            episode_id: 0,
            p: 1
        }).then(function(res) {
            var rows = (res && Array.isArray(res.data)) ? res.data : [];
            var seasons = [];
            for (var i = 0; i < rows.length; i++) {
                var row = rows[i];
                if (!row) {
                    continue;
                }
                var epArray = Array.isArray(row.series) ? row.series : [];
                seasons.push({
                    id: String(row.id || (i + 1)),
                    name: String(row.name || ('Season ' + (i + 1))),
                    cmd: String(row.cmd || seriesItem.cmd || ''),
                    desc: String(row.description || seriesItem.desc || ''),
                    poster: String(row.screenshot_uri || seriesItem.poster || ''),
                    genreId: seriesItem.genreId || '*',
                    censored: seriesItem.censored ? 1 : 0,
                    episodes: epArray,
                    parentSeries: seriesItem,
                    isSeason: true,
                    isVod: true,
                    isSeries: true,
                    streamType: mod
                });
            }
            return seasons;
        });
    };
    function storeShortEpgEntry(key, list) {
        if (!shortEpgCache[key]) {
            shortEpgKeys.push(key);
            if (shortEpgKeys.length > 250) {
                var oldestKey = shortEpgKeys.shift();
                if (oldestKey) {
                    delete shortEpgCache[oldestKey];
                }
            }
        }
        shortEpgCache[key] = { ts: Date.now(), list: list };
    }
    function normalizeXtreamEpgListings(rawListings) {
        var arr = Array.isArray(rawListings) ? rawListings : [];
        var out = [];
        for (var i = 0; i < arr.length; i++) {
            var e = arr[i];
            if (!e) {
                continue;
            }
            var sTs = Number(e.start_timestamp || 0);
            var eTs = Number(e.stop_timestamp || 0);
            if (!sTs && e.start) {
                sTs = Math.floor(new Date(e.start).getTime() / 1000) || 0;
            }
            if (!eTs && e.end) {
                eTs = Math.floor(new Date(e.end).getTime() / 1000) || 0;
            }
            out.push({
                id: String(e.id || i),
                name: decodeXtreamBase64Text(e.title || ''),
                descr: decodeXtreamBase64Text(e.description || ''),
                start_timestamp: sTs,
                stop_timestamp: eTs,
                time: e.start || '',
                time_to: e.end || ''
            });
        }
        return out;
    }
    function mergeXmltvCatalogs(catalogList) {
        var mergedChannels = {};
        var mergedPrograms = {};
        var mergedAliases = {};
        var list = Array.isArray(catalogList) ? catalogList : [];
        for (var i = 0; i < list.length; i++) {
            var cat = list[i];
            if (!cat || !cat.programsByChannel) {
                continue;
            }
            var cKeys = Object.keys(cat.channelsById || {});
            for (var c = 0; c < cKeys.length; c++) {
                if (!mergedChannels[cKeys[c]]) {
                    mergedChannels[cKeys[c]] = cat.channelsById[cKeys[c]];
                }
            }
            var pKeys = Object.keys(cat.programsByChannel);
            for (var p = 0; p < pKeys.length; p++) {
                var pk = pKeys[p];
                var arr = cat.programsByChannel[pk];
                if (Array.isArray(arr) && arr.length > 0 && (!mergedPrograms[pk] || mergedPrograms[pk].length === 0)) {
                    mergedPrograms[pk] = arr;
                }
            }
            var aKeys = Object.keys(cat.aliasToChannelId || {});
            for (var a = 0; a < aKeys.length; a++) {
                var ak = aKeys[a];
                var targetKey = cat.aliasToChannelId[ak];
                if (!mergedAliases[ak] && targetKey && mergedPrograms[targetKey] && mergedPrograms[targetKey].length > 0) {
                    mergedAliases[ak] = targetKey;
                }
            }
        }
        return {
            channelsById: mergedChannels,
            aliasToChannelId: mergedAliases,
            programsByChannel: mergedPrograms
        };
    }

    function isOversizedAggregatorXmltvUrl(urlStr) {
        var low = String(urlStr || '').toLowerCase();
        return /(?:^|[\/_-])all[_-]?sources\d*\.(?:xml(?:\.(?:gz|zip))?|gz|zip)(?:$|[?#])/i.test(low) ||
            /(?:^|[\/_-])epg[_-]?all\d*\.(?:xml(?:\.(?:gz|zip))?|gz|zip)(?:$|[?#])/i.test(low);
    }

    StalkerAPI.prototype.getEffectiveXmltvUrls = function() {
        var prof = getActiveProfile();
        var urls = [];
        var seen = {};
        function pushUrlList(rawSpec, maxTotal, skipMegaAggregators) {
            var parsed = Array.isArray(rawSpec) ? rawSpec : splitXmltvUrlList(rawSpec);
            var hasNonMega = false;
            if (skipMegaAggregators && parsed.length > 1) {
                for (var chk = 0; chk < parsed.length; chk++) {
                    var cu = String(parsed[chk] || '').trim();
                    if (cu && /^https?:\/\/.+/i.test(cu) && !isOversizedAggregatorXmltvUrl(cu)) {
                        hasNonMega = true;
                        break;
                    }
                }
            }
            for (var i = 0; i < parsed.length; i++) {
                var u = String(parsed[i] || '').trim();
                if (!u || !/^https?:\/\/.+/i.test(u) || seen[u]) {
                    continue;
                }
                if (skipMegaAggregators && hasNonMega && isOversizedAggregatorXmltvUrl(u)) {
                    continue;
                }
                if (urls.length >= maxTotal) {
                    break;
                }
                seen[u] = true;
                urls.push(u);
            }
        }
        var customRaw = prof ? String(prof.epgUrl || '').trim() : String(localStorage.getItem('cfg_epg_url') || '').trim();
        if (customRaw) {
            pushUrlList(customRaw, 4, false);
        }
        if (this.m3uCatalogCache && this.m3uCatalogCache.catalog && (!prof || this.m3uCatalogCache.profileId === prof.id)) {
            if (Array.isArray(this.m3uCatalogCache.catalog.epgUrls) && this.m3uCatalogCache.catalog.epgUrls.length > 0) {
                pushUrlList(this.m3uCatalogCache.catalog.epgUrls, 3, true);
            } else if (this.m3uCatalogCache.catalog.epgUrl) {
                pushUrlList(this.m3uCatalogCache.catalog.epgUrl, 3, true);
            }
        }
        if (this.getProviderType() === 'xtream' && prof && prof.xtreamUrl && prof.xtreamUser && prof.xtreamPass) {
            var xBase = normalizeXtreamServerUrl(prof.xtreamUrl);
            if (xBase) {
                pushUrlList(xBase + '/xmltv.php?username=' + encodeURIComponent(prof.xtreamUser) + '&password=' + encodeURIComponent(prof.xtreamPass), 4, false);
            }
        }
        var extraRaw = (prof && prof.extraEpgUrls) ? String(prof.extraEpgUrls) : String(localStorage.getItem('cfg_epg_extra_urls') || '');
        if (extraRaw.trim()) {
            pushUrlList(extraRaw, 5, false);
        }
        return urls;
    };

    StalkerAPI.prototype.getEffectiveXmltvUrl = function() {
        var urls = this.getEffectiveXmltvUrls();
        return urls.length > 0 ? urls[0] : '';
    };

    StalkerAPI.prototype.getLoadedXmltvCatalogSync = function() {
        var urls = this.getEffectiveXmltvUrls();
        if (urls.length === 0) {
            return null;
        }
        var cacheKey = urls.join('||');
        var cached = xmltvCache[cacheKey];
        if (cached && cached.catalog && (Date.now() - cached.ts) < XMLTV_BACKGROUND_REFRESH_MS) {
            return cached.catalog;
        }
        return null;
    };

    function collectActiveXmltvFilterTokens() {
        var tokens = [];
        var seen = {};
        var sourceList = Array.isArray(allChannels) && allChannels.length > 0 ? allChannels : [];
        if (sourceList.length === 0 && api && api.m3uCatalogCache && api.m3uCatalogCache.catalog && Array.isArray(api.m3uCatalogCache.catalog.liveChannels)) {
            sourceList = api.m3uCatalogCache.catalog.liveChannels;
        }
        var maxScan = Math.min(sourceList.length, 2500);
        for (var i = 0; i < maxScan && tokens.length < 6000; i++) {
            var ch = sourceList[i];
            if (!ch) {
                continue;
            }
            var epgIdRaw = String(ch.epgChannelId || '').trim();
            if (epgIdRaw) {
                var idToks = buildXmltvLookupTokens(epgIdRaw, true);
                for (var it = 0; it < idToks.length && tokens.length < 6000; it++) {
                    if (!seen[idToks[it]]) {
                        seen[idToks[it]] = true;
                        tokens.push(idToks[it]);
                    }
                }
            }
            var tvgNameRaw = String(ch.tvgName || '').trim();
            var nameRaw = String(ch.name || '').trim();
            var nameCandidates = [];
            if (tvgNameRaw && tvgNameRaw !== epgIdRaw) {
                nameCandidates.push(tvgNameRaw);
            }
            if (nameRaw && nameRaw !== tvgNameRaw && nameRaw !== epgIdRaw) {
                nameCandidates.push(nameRaw);
            }
            for (var nc = 0; nc < nameCandidates.length && tokens.length < 6000; nc++) {
                var fbToks = buildXmltvLookupTokens(nameCandidates[nc], false);
                for (var ft = 0; ft < fbToks.length && tokens.length < 6000; ft++) {
                    if (!seen[fbToks[ft]]) {
                        seen[fbToks[ft]] = true;
                        tokens.push(fbToks[ft]);
                    }
                }
            }
        }
        return tokens;
    }

    function decodeDirectXmltvResponse(res, xmlUrl) {
        try {
            var clHeader = (res && res.headers && typeof res.headers.get === 'function') ? Number(res.headers.get('content-length') || 0) : 0;
            if (clHeader > 8 * 1024 * 1024) {
                return Promise.reject(new Error('XMLTV file too large for direct browser parse'));
            }
        } catch (eClChk) {}
        if (typeof res.arrayBuffer === 'function') {
            return res.arrayBuffer().then(function(arrBuf) {
                if (arrBuf && arrBuf.byteLength > 8 * 1024 * 1024) {
                    throw new Error('XMLTV file too large for direct browser parse');
                }
                var u8 = new Uint8Array(arrBuf);
                var isGzipMagic = u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b;
                var isZipMagic = u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04;
                if (isGzipMagic) {
                    if (typeof DecompressionStream === 'function') {
                        var ds = new DecompressionStream('gzip');
                        var stream = new Response(new Blob([u8]).stream().pipeThrough(ds));
                        return stream.text();
                    }
                    throw new Error('Compressed XMLTV (.gz) requires local proxy decompression');
                }
                if (isZipMagic) {
                    throw new Error('Compressed XMLTV (.zip) requires local proxy decompression');
                }
                if (typeof TextDecoder === 'function') {
                    return new TextDecoder('utf-8').decode(u8);
                }
                var outStr = '';
                for (var i = 0; i < u8.length; i += 8192) {
                    outStr += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
                }
                return outStr;
            });
        }
        var ctLow = '';
        try {
            ctLow = (res && res.headers && typeof res.headers.get === 'function') ? String(res.headers.get('content-type') || '').toLowerCase() : '';
        } catch (eCtDec) {}
        if (ctLow.indexOf('gzip') !== -1 || ctLow.indexOf('zip') !== -1 || /\.(?:gz|zip)(?:$|[?#])/i.test(String(xmlUrl || ''))) {
            return Promise.reject(new Error('Compressed XMLTV requires local proxy decompression'));
        }
        return res.text().then(function(txt) {
            if (txt && txt.length >= 2) {
                var c0 = txt.charCodeAt(0);
                var c1 = txt.charCodeAt(1);
                if (c0 === 0x1f && (c1 === 0x8b || c1 === 0xfffd)) {
                    throw new Error('Compressed XMLTV (.gz) requires local proxy decompression');
                }
            }
            return txt;
        });
    }

    StalkerAPI.prototype.fetchSingleXmltvCatalog = function(xmlUrl, forceRefresh, sharedFilterTokensJson) {
        var effXmlHdrs = resolveEffectivePortalHeaders(getActiveProfile(), null);
        var proxiedJsonUrl = this.proxyUrl + '/xmltv?url=' + encodeURIComponent(xmlUrl) + '&format=json';
        if (forceRefresh) {
            proxiedJsonUrl += '&nocache=1';
        }
        var bodyPayload = typeof sharedFilterTokensJson === 'string' ?
            sharedFilterTokensJson :
            (function() {
                var filterTokens = collectActiveXmltvFilterTokens();
                return filterTokens.length > 0 ? JSON.stringify({ filterTokens: filterTokens }) : '';
            })();
        var xmlFetchOpts = bodyPayload ?
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: bodyPayload
            } :
            { method: 'GET' };
        if (effXmlHdrs.userAgent) {
            if (!xmlFetchOpts.headers) {
                xmlFetchOpts.headers = {};
            }
            xmlFetchOpts.headers['x-proxy-ua'] = effXmlHdrs.userAgent;
        }
        function handleProxyXmltvResp(r) {
            if (r.status === 413) {
                var tooBigErr = new Error('XMLTV feed too large for TV');
                tooBigErr.skipDirectFallback = true;
                throw tooBigErr;
            }
            if (!r.ok) {
                throw new Error('HTTP ' + r.status);
            }
            var ct = '';
            try {
                ct = (r.headers && typeof r.headers.get === 'function') ? String(r.headers.get('content-type') || '').toLowerCase() : '';
            } catch (eCt) {}
            if (ct.indexOf('application/json') !== -1) {
                return r.json().then(function(parsedJson) {
                    if (parsedJson && parsedJson.programsByChannel && typeof parsedJson.programsByChannel === 'object') {
                        return parsedJson;
                    }
                    throw new Error('Invalid JSON EPG payload');
                });
            }
            return r.text().then(function(rawBody) {
                var trimmed = String(rawBody || '').trim();
                if (trimmed.charAt(0) === '{') {
                    try {
                        var maybeObj = JSON.parse(trimmed);
                        if (maybeObj && maybeObj.programsByChannel && typeof maybeObj.programsByChannel === 'object') {
                            return maybeObj;
                        }
                    } catch (eMaybeJson) {}
                }
                return parseXmltvDocumentAsync(rawBody);
            });
        }
        return proxyFetch(proxiedJsonUrl, xmlFetchOpts).then(handleProxyXmltvResp).catch(function(err) {
            // Never download huge compressed .gz/.zip EPG archives directly into the TV browser tab
            // when the local proxy already rejected them (413) or is reachable!
            var isCompressedUrl = /\.(?:gz|zip)(?:$|[?#])/i.test(String(xmlUrl || ''));
            if ((err && err.skipDirectFallback) || isOversizedAggregatorXmltvUrl(xmlUrl) || (isLocalProxyReachable && isCompressedUrl)) {
                throw err || new Error('XMLTV skipped');
            }
            var plainFetchFn = typeof window !== 'undefined' && typeof window.fetch === 'function' ? window.fetch : fetch;
            return plainFetchFn(xmlUrl, { method: 'GET' }).then(function(r2) {
                if (!r2.ok) {
                    throw new Error('HTTP ' + r2.status);
                }
                return decodeDirectXmltvResponse(r2, xmlUrl);
            }).then(function(rawXml2) {
                return parseXmltvDocumentAsync(rawXml2);
            });
        });
    };

    StalkerAPI.prototype.ensureXmltvLoaded = function(forceRefresh) {
        var self = this;
        var urls = this.getEffectiveXmltvUrls();
        if (urls.length === 0) {
            return Promise.resolve(null);
        }
        var cacheKey = urls.join('||');
        var cached = xmltvCache[cacheKey];
        if (!forceRefresh && cached && cached.catalog && (Date.now() - cached.ts) < XMLTV_BACKGROUND_REFRESH_MS) {
            return Promise.resolve(cached.catalog);
        }
        if (!forceRefresh && cached && !cached.catalog && !cached.promise && (Date.now() - cached.ts) < 300000) {
            return Promise.resolve(null);
        }
        if (cached && cached.promise) {
            return cached.promise;
        }
        if (!xmltvCache[cacheKey]) {
            var xKeys = Object.keys(xmltvCache);
            if (xKeys.length >= 2) {
                delete xmltvCache[xKeys[0]];
            }
        }
        var prevCatalog = (cached && cached.catalog) ? cached.catalog : null;
        var prevTs = (cached && cached.ts) ? cached.ts : Date.now();
        var filterTokens = collectActiveXmltvFilterTokens();
        var sharedFilterJson = filterTokens.length > 0 ? JSON.stringify({ filterTokens: filterTokens }) : '';
        var validCats = [];
        var multiProxyDone = false;
        // Fast-path: when multiple XMLTV feeds are configured and local proxy is reachable,
        // let proxy /xmltv-multi fetch & priority-merge off the Tizen WebView thread.
        var seqChain = Promise.resolve();
        var canUseMultiProxy = (urls.length > 1 && typeof isLocalProxyReachable !== 'undefined' && isLocalProxyReachable && typeof proxyFetch === 'function');
        if (canUseMultiProxy) {
            seqChain = seqChain.then(function() {
                return proxyFetch(self.proxyUrl + '/xmltv-multi', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        urls: urls,
                        filterTokens: filterTokens,
                        nocache: Boolean(forceRefresh)
                    })
                }).then(function(rMulti) {
                    if (!rMulti || !rMulti.ok) {
                        throw new Error('multi_epg_http_' + (rMulti ? rMulti.status : 0));
                    }
                    return rMulti.json();
                }).then(function(mergedJson) {
                    if (mergedJson && mergedJson.programsByChannel && Object.keys(mergedJson.programsByChannel).length > 0) {
                        validCats.push(mergedJson);
                        multiProxyDone = true;
                    }
                }).catch(function() {});
            });
        }
        // Fallback / single-feed: fetch XMLTV feeds sequentially (1 at a time) with a short yield.
        function appendFeedFetchStep(feedUrl, idx) {
            seqChain = seqChain.then(function() {
                if (multiProxyDone) {
                    return;
                }
                if (idx > 0) {
                    return new Promise(function(resolve) { setTimeout(resolve, 80); });
                }
            }).then(function() {
                if (multiProxyDone) {
                    return;
                }
                return self.fetchSingleXmltvCatalog(feedUrl, Boolean(forceRefresh), sharedFilterJson).then(function(resCat) {
                    if (resCat && resCat.programsByChannel && Object.keys(resCat.programsByChannel).length > 0) {
                        validCats.push(resCat);
                    }
                }).catch(function() {});
            });
        }
        for (var ui = 0; ui < urls.length; ui++) {
            appendFeedFetchStep(urls[ui], ui);
        }
        var p = seqChain.then(function() {
            if (validCats.length === 0) {
                xmltvCache[cacheKey] = { ts: prevCatalog ? prevTs : Date.now(), catalog: prevCatalog, promise: null };
                return prevCatalog;
            }
            var finalCatalog = validCats.length === 1 ? validCats[0] : mergeXmltvCatalogs(validCats);
            xmltvCache[cacheKey] = { ts: Date.now(), catalog: finalCatalog, promise: null };
            for (var sk = 0; sk < shortEpgKeys.length; sk++) {
                var eKey = shortEpgKeys[sk];
                if (shortEpgCache[eKey] && (!Array.isArray(shortEpgCache[eKey].list) || shortEpgCache[eKey].list.length === 0)) {
                    delete shortEpgCache[eKey];
                }
            }
            return finalCatalog;
        }).catch(function() {
            xmltvCache[cacheKey] = { ts: prevCatalog ? prevTs : Date.now(), catalog: prevCatalog, promise: null };
            return prevCatalog;
        });
        xmltvCache[cacheKey] = { ts: prevTs, catalog: prevCatalog, promise: p };
        return p;
    };
    StalkerAPI.prototype.refreshStaleXmltvIfNeeded = function(force) {
        var urls = this.getEffectiveXmltvUrls();
        if (urls.length === 0) {
            return Promise.resolve(null);
        }
        if (!force) {
            if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) {
                return Promise.resolve(null);
            }
            var prof = (typeof getActiveProfile === 'function') ? getActiveProfile() : null;
            var hasCustomXml = Boolean(
                (prof && ((prof.epgUrl && String(prof.epgUrl).trim()) || (prof.extraEpgUrls && String(prof.extraEpgUrls).trim()))) ||
                String(localStorage.getItem('cfg_epg_url') || '').trim() ||
                String(localStorage.getItem('cfg_epg_extra_urls') || '').trim()
            );
            var pType = (typeof this.getProviderType === 'function') ? this.getProviderType() : '';
            if (typeof shouldAutoPrefetchXmltvOnLaunch === 'function' &&
                !shouldAutoPrefetchXmltvOnLaunch({ providerType: pType, xmltvUrls: urls, hasCustomXmltv: hasCustomXml })) {
                return Promise.resolve(null);
            }
        }
        var refreshMs = (typeof getEffectiveXmltvRefreshMs === 'function') ? getEffectiveXmltvRefreshMs() : XMLTV_BACKGROUND_REFRESH_MS;
        if (!force && refreshMs <= 0) {
            var manualKey = urls.join('||');
            return Promise.resolve(xmltvCache[manualKey] ? xmltvCache[manualKey].catalog : null);
        }
        var cacheKey = urls.join('||');
        var cached = xmltvCache[cacheKey];
        var isStale = Boolean(force) || !cached || !cached.catalog || (Date.now() - cached.ts) >= (refreshMs || XMLTV_BACKGROUND_REFRESH_MS);
        if (!isStale) {
            return Promise.resolve(cached.catalog);
        }
        return this.ensureXmltvLoaded(true).then(function(catalog) {
            if (catalog && typeof refreshUiAfterXmltvUpdate === 'function') {
                refreshUiAfterXmltvUpdate();
            }
            return catalog;
        }).catch(function() {
            return null;
        });
    };
    StalkerAPI.prototype.fetchShortEpg = function(channelId, keepInFlight) {
        var self = this;
        var key = String(channelId);
        var cached = shortEpgCache[key];
        if (cached && Array.isArray(cached.list) && (cached.list.length > 0 ? (Date.now() - cached.ts) < 300000 : (Date.now() - cached.ts) < 15000)) {
            return Promise.resolve(cached.list);
        }
        var inFlightKey = String(this.sessionEpoch || 0) + ':' + key;
        if (inFlightShortEpgPromises[inFlightKey]) {
            return inFlightShortEpgPromises[inFlightKey];
        }
        var chObj = channelByIdMap[key];
        function trackShortEpg(promiseObj) {
            inFlightShortEpgPromises[inFlightKey] = promiseObj;
            var cleanup = function() {
                if (inFlightShortEpgPromises[inFlightKey] === promiseObj) {
                    delete inFlightShortEpgPromises[inFlightKey];
                }
            };
            promiseObj.then(cleanup, cleanup);
            return promiseObj;
        }
        if (this.getProviderType() === 'm3u') {
            return trackShortEpg(this.ensureXmltvLoaded().then(function(xmlCat) {
                var list = xmlCat ? lookupXmltvChannelPrograms(xmlCat, chObj) : [];
                if (xmlCat && xmlCat.programsByChannel && Object.keys(xmlCat.programsByChannel).length > 0) {
                    storeShortEpgEntry(key, list);
                }
                return list;
            }));
        }
        if (this.getProviderType() === 'xtream') {
            var stId = (chObj && chObj.xtreamStreamId) ? chObj.xtreamStreamId : key.replace(/^xt_live_/, '');
            var resolveXtreamXmltvFallback = function() {
                var syncXml = self.getLoadedXmltvCatalogSync();
                if (syncXml) {
                    var syncList = lookupXmltvChannelPrograms(syncXml, chObj);
                    storeShortEpgEntry(key, syncList);
                    return syncList;
                }
                var prof = getActiveProfile();
                var hasCustomXml = Boolean(
                    (prof && ((prof.epgUrl && String(prof.epgUrl).trim()) || (prof.extraEpgUrls && String(prof.extraEpgUrls).trim()))) ||
                    String(localStorage.getItem('cfg_epg_url') || '').trim() ||
                    String(localStorage.getItem('cfg_epg_extra_urls') || '').trim()
                );
                if (hasCustomXml && self.getEffectiveXmltvUrls().length > 0 && !(typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow())) {
                    self.ensureXmltvLoaded().catch(function() {});
                    return [];
                }
                storeShortEpgEntry(key, []);
                return [];
            };
            return trackShortEpg(this.xtreamRequest('get_short_epg', { stream_id: stId, limit: 10, _keepInFlight: Boolean(keepInFlight) }).then(function(res) {
                var list = normalizeXtreamEpgListings(res && res.epg_listings);
                if (list.length > 0) {
                    storeShortEpgEntry(key, list);
                    return list;
                }
                return resolveXtreamXmltvFallback();
            }).catch(function(err) {
                if (err && (err.isAborted || err.name === 'AbortError' || /abort/i.test(String(err.message || '')))) {
                    return [];
                }
                return resolveXtreamXmltvFallback();
            }));
        }
        return trackShortEpg(this.request({
            type: 'itv',
            action: 'get_short_epg',
            ch_id: channelId,
            size: 10,
            _keepInFlight: Boolean(keepInFlight)
        }, true).then(function(res) {
            var list = [];
            if (Array.isArray(res)) {
                list = res;
            } else if (res && Array.isArray(res.data)) {
                list = res.data;
            }
            if (list.length > 0) {
                storeShortEpgEntry(key, list);
                return list;
            }
            if (self.getEffectiveXmltvUrls().length === 0) {
                storeShortEpgEntry(key, []);
                return [];
            }
            if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) {
                var syncXmlSt1 = self.getLoadedXmltvCatalogSync();
                return syncXmlSt1 ? lookupXmltvChannelPrograms(syncXmlSt1, chObj) : [];
            }
            return self.ensureXmltvLoaded().then(function(xmlCat) {
                var xmlList = xmlCat ? lookupXmltvChannelPrograms(xmlCat, chObj) : [];
                if (xmlCat !== null) {
                    storeShortEpgEntry(key, xmlList);
                }
                return xmlList;
            });
        }).catch(function(err) {
            if (err && (err.isAborted || err.name === 'AbortError' || /abort/i.test(String(err.message || '')))) {
                return [];
            }
            if (self.getEffectiveXmltvUrls().length > 0) {
                if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) {
                    var syncXmlSt2 = self.getLoadedXmltvCatalogSync();
                    return syncXmlSt2 ? lookupXmltvChannelPrograms(syncXmlSt2, chObj) : [];
                }
                return self.ensureXmltvLoaded().then(function(xmlCat) {
                    var xmlList = xmlCat ? lookupXmltvChannelPrograms(xmlCat, chObj) : [];
                    if (xmlCat !== null) {
                        storeShortEpgEntry(key, xmlList);
                    }
                    return xmlList;
                });
            }
            storeShortEpgEntry(key, []);
            return [];
        }));
    };
    StalkerAPI.prototype.fetchFullEpg = function(channelId) {
        var self = this;
        var key = String(channelId);
        var chObj = channelByIdMap[key];
        if (this.getProviderType() === 'm3u') {
            return this.ensureXmltvLoaded().then(function(xmlCat) {
                return xmlCat ? lookupXmltvChannelPrograms(xmlCat, chObj) : [];
            });
        }
        if (this.getProviderType() === 'xtream') {
            var stId = (chObj && chObj.xtreamStreamId) ? chObj.xtreamStreamId : key.replace(/^xt_live_/, '');
            return this.xtreamRequest('get_simple_data_table', { stream_id: stId }).then(function(res) {
                var list = normalizeXtreamEpgListings(res && res.epg_listings);
                if (list.length > 0) {
                    return list;
                }
                return self.fetchShortEpg(channelId);
            }).catch(function() {
                return self.fetchShortEpg(channelId);
            });
        }
        var profScope = activeProfileId || 'prof_default';
        var cachedFull = fullEpgCache[profScope];
        if (cachedFull && (Date.now() - cachedFull.ts) < 600000 && cachedFull.map) {
            if (Array.isArray(cachedFull.map[channelId]) && cachedFull.map[channelId].length > 0) {
                return Promise.resolve(cachedFull.map[channelId]);
            }
        }
        return this.request({
            type: 'itv',
            action: 'get_epg_info',
            period: 24
        }).then(function(res) {
            var map = (res && res.data) ? res.data : res;
            if (map && typeof map === 'object' && !Array.isArray(map)) {
                if (!fullEpgCache[profScope]) {
                    var fKeys = Object.keys(fullEpgCache);
                    if (fKeys.length >= 2) {
                        delete fullEpgCache[fKeys[0]];
                    }
                }
                fullEpgCache[profScope] = { ts: Date.now(), map: map };
            }
            if (map && Array.isArray(map[channelId]) && map[channelId].length > 0) {
                return map[channelId];
            }
            return self.fetchShortEpg(channelId);
        }).catch(function() {
            return self.fetchShortEpg(channelId);
        });
    };

    function cleanCmdPrefix(rawCmd) {
        return String(rawCmd || '').trim().replace(/^(?:ffrt\d*|ffmpeg|auto|solution)\s+/i, '').trim();
    }
    function extractStreamUrl(rawCmd, portalBase, targetItem) {
        var str = cleanCmdPrefix(rawCmd);
        var candidate = '';
        if (/^(?:https?|rtmp|rtsp|mms):\/\//i.test(str) && str.indexOf('|') !== -1) {
            candidate = str;
        } else {
            var match = str.match(/(https?:\/\/[^\s"']+|rtmp:\/\/[^\s"']+|rtsp:\/\/[^\s"']+|mms:\/\/[^\s"']+)/i);
            if (match) {
                candidate = match[1];
            } else if (str.charAt(0) === '/' && portalBase) {
                var originMatch = portalBase.match(/^(https?:\/\/[^\/]+)/i);
                candidate = (originMatch ? originMatch[1] : portalBase) + str.split(/\s+/)[0];
            } else {
                candidate = str.split(/\s+/)[0];
            }
        }
        if (candidate.indexOf('|') !== -1 || candidate.toLowerCase().indexOf('%7c') !== -1) {
            var pipeInfo = splitM3uPipeHeaders(candidate);
            candidate = pipeInfo.url;
            var ownerItem = targetItem || currentPlayingItem;
            if (ownerItem && pipeInfo) {
                attachM3uDrmAndHeaders(ownerItem, null, pipeInfo);
            }
        }
        return candidate;
    }
    function isLocalhostOrInvalidUrl(u) {
        if (!u || u === 'error' || u.indexOf('://') === -1) {
            return true;
        }
        return /:\/\/(?:localhost|127\.0\.0\.1)(?:[:\/]|$)/i.test(u);
    }
    StalkerAPI.prototype.resolveStream = function(item, forceAlternate) {
        var self = this;
        if (item && item.isCatchup && item.channelRef && item.epgProgRef) {
            return self.createArchiveLink(item.channelRef, item.epgProgRef);
        }
        var pType = this.getProviderType();
        var portalBase = getPortalBaseUrl();
        var activeCmdObj = null;
        if (item && Array.isArray(item.cmds) && item.cmds.length > 1) {
            var cIdx = (item._cmdIdx || 0) % item.cmds.length;
            activeCmdObj = item.cmds[cIdx] || item.cmds[0];
            if (activeCmdObj && typeof activeCmdObj === 'object' && (pType === 'm3u' || item.directUrl || activeCmdObj.drmMeta)) {
                var dm = activeCmdObj.drmMeta || {};
                item.drmType = dm.drmType || '';
                item.drmLicenseUrl = dm.drmLicenseUrl || '';
                item.drmCustomData = dm.drmCustomData || '';
                item.drmServerCert = dm.drmServerCert || '';
                item.clearKeyPair = dm.clearKeyPair || '';
                item.clearKeyJwk = dm.clearKeyJwk || '';
                item.clearKeys = dm.clearKeys ? extendObj(dm.clearKeys, null) : undefined;
                item.streamHeaders = dm.streamHeaders ? extendObj(dm.streamHeaders, null) : undefined;
                item.drmHeaders = dm.drmHeaders ? extendObj(dm.drmHeaders, null) : undefined;
                item.userAgent = dm.userAgent || '';
                item.authQuery = dm.authQuery || '';
                item.manifestType = dm.manifestType || '';
                item.mimeType = dm.mimeType || '';
                if (forceAlternate) {
                    item._useDashProxy = false;
                    item._useLicenseProxy = false;
                    item._triedProxyOnce = false;
                    item._preferProxyAvPlay = false;
                    item._pendingSingleProxyFallback = false;
                    item._relaxShakaRestrictions = false;
                    item._preferShakaHls = false;
                    item._preferAvPlayLegacyDrm = false;
                    item._prefetchedClearKeys = null;
                    item._prefetchedClearKeysAt = 0;
                    item._prefetchedClearKeyDummy = false;
                }
            }
        }
        var rawItemCmd = String((typeof activeCmdObj === 'string' ? activeCmdObj : (activeCmdObj && activeCmdObj.cmd)) || (item && item.cmd) || '').trim();
        var effectiveUseTmp = (activeCmdObj && typeof activeCmdObj === 'object') ? Boolean(activeCmdObj.useTmp) : Boolean(item && item.useTmpLink);
        var directUrl = extractStreamUrl(rawItemCmd, portalBase, item);

        var shouldUseAltLiveFormat = Boolean(
            (pType === 'xtream' || pType === 'stalker') &&
            forceAlternate &&
            item && !item.isVod && !item.isEpisode && !item.isCatchup &&
            ((item._altFormatIdx || 0) % 2 === 1)
        );
        var fmtLive = function(u) {
            var formatted = (typeof applyLiveStreamFormatPreference === 'function') ? applyLiveStreamFormatPreference(u, item) : u;
            if (shouldUseAltLiveFormat && typeof buildAlternateLiveFormatUrl === 'function') {
                var swapped = buildAlternateLiveFormatUrl(formatted, item);
                if (swapped) {
                    return swapped;
                }
            }
            return formatted;
        };

        if (pType === 'xtream' || pType === 'm3u' || (item && (item.directUrl || item.isDvrClip) && !activeCmdObj)) {
            return Promise.resolve(fmtLive(directUrl));
        }
        var isLive = !item.isVod && !item.isEpisode;

        if (isLive && forceAlternate && item._preferDirectUrl && !isLocalhostOrInvalidUrl(directUrl)) {
            return Promise.resolve(fmtLive(directUrl));
        }
        var defaultNeedsCreateLink = Boolean(effectiveUseTmp || isLocalhostOrInvalidUrl(directUrl));
        var needsCreateLink = isLive ? (forceAlternate ? true : defaultNeedsCreateLink) : true;
        if (!needsCreateLink) {
            return Promise.resolve(isLive ? fmtLive(directUrl) : directUrl);
        }

        var primaryType = item.isEpisode ? 'vod' : (item.streamType || (item.isVod ? 'vod' : 'itv'));
        var cmdToSend = rawItemCmd;
        var ensureTokenPromise = (!self.token && pType === 'stalker') ?
            self.ensureAuthenticatedSession().catch(function() {}) :
            Promise.resolve();

        return ensureTokenPromise.then(function() {
            var params = {
                type: primaryType,
                action: 'create_link',
                cmd: cmdToSend
            };
            if (item.seriesNum !== undefined && item.seriesNum !== null) {
                params.series = item.seriesNum;
            }
            if (self.token) {
                params.token = self.token;
            }
            return self.request(params, Boolean(item.isVod || item.isEpisode));
        }).then(function(res) {
            var returnedCmd = (res && res.cmd) ? res.cmd : (res && res.url ? res.url : '');
            var resolved = extractStreamUrl(returnedCmd, portalBase);
            if (!isLocalhostOrInvalidUrl(resolved)) {
                return isLive ? fmtLive(resolved) : resolved;
            }
            throw new Error('create_link returned localhost or empty URL');
        }).catch(function() {
            var altType = item.isVod ? (primaryType === 'vod' ? 'series' : 'vod') : 'itv';
            var strippedCmd = cleanCmdPrefix(rawItemCmd);
            var altCmd = (strippedCmd && strippedCmd !== cmdToSend) ? strippedCmd : rawItemCmd;
            var altParams = {
                type: altType,
                action: 'create_link',
                cmd: altCmd,
                forced_storage: 'undefined',
                disable_ad: '0'
            };
            if (item.seriesNum !== undefined && item.seriesNum !== null) {
                altParams.series = item.seriesNum;
            }
            if (self.token) {
                altParams.token = self.token;
            }
            return self.request(altParams).then(function(r2) {
                var ret2 = (r2 && r2.cmd) ? r2.cmd : (r2 && r2.url ? r2.url : '');
                var res2 = extractStreamUrl(ret2, portalBase);
                if (!isLocalhostOrInvalidUrl(res2)) {
                    return isLive ? fmtLive(res2) : res2;
                }
                if (!isLocalhostOrInvalidUrl(directUrl)) {
                    return isLive ? fmtLive(directUrl) : directUrl;
                }
                var fallbackUrl = res2 || directUrl;
                return isLive ? fmtLive(fallbackUrl) : fallbackUrl;
            }).catch(function() {
                return isLive ? fmtLive(directUrl) : directUrl;
            });
        });
    };
    StalkerAPI.prototype.createArchiveLink = function(channel, epgProg) {
        var self = this;
        var startTs = Number((epgProg && (epgProg.raw_start_timestamp !== undefined ? epgProg.raw_start_timestamp : epgProg.start_timestamp)) || 0);
        var stopTs = Number((epgProg && (epgProg.raw_stop_timestamp !== undefined ? epgProg.raw_stop_timestamp : epgProg.stop_timestamp)) || 0);
        var durationSec = stopTs > startTs ? (stopTs - startTs) : 3600;
        var pType = this.getProviderType();

        if (pType === 'xtream') {
            var activeProf = getActiveProfile();
            var xBase = normalizeXtreamServerUrl(activeProf.xtreamUrl || '');
            var xUser = encodeURIComponent(String(activeProf.xtreamUser || '').trim());
            var xPass = encodeURIComponent(String(activeProf.xtreamPass || '').trim());
            var stId = channel.xtreamStreamId || String(channel.id).replace(/^xt_live_/, '');
            var durMin = Math.max(1, Math.round(durationSec / 60));
            var dt = new Date(startTs * 1000);
            var yyyy = dt.getUTCFullYear();
            var mm = ('0' + (dt.getUTCMonth() + 1)).slice(-2);
            var dd = ('0' + dt.getUTCDate()).slice(-2);
            var hh = ('0' + dt.getUTCHours()).slice(-2);
            var min = ('0' + dt.getUTCMinutes()).slice(-2);
            var startFormatted = yyyy + '-' + mm + '-' + dd + ':' + hh + '-' + min;
            return Promise.resolve(xBase + '/timeshift/' + xUser + '/' + xPass + '/' + durMin + '/' + startFormatted + '/' + stId + '.ts');
        }
        if (pType === 'm3u') {
            var baseM3u = String(channel.catchupSource || channel.cmd || '').trim();
            var nowUtcSec = Math.floor(Date.now() / 1000);
            if (startTs > 0 && /\{(?:utc|start|lutc|now|timestamp|end|duration|offset)\}|\$\{(?:utc|start|lutc|now|timestamp|end|duration|offset)\}/i.test(baseM3u)) {
                var endTs = startTs + durationSec;
                var offsetSec = Math.max(0, nowUtcSec - startTs);
                var resolvedTemplate = baseM3u
                    .replace(/\$\{(?:start|utc|timestamp)\}|\{(?:start|utc|timestamp)\}/gi, String(startTs))
                    .replace(/\$\{(?:lutc|now)\}|\{(?:lutc|now)\}/gi, String(nowUtcSec))
                    .replace(/\$\{end\}|\{end\}/gi, String(endTs))
                    .replace(/\$\{duration\}|\{duration\}/gi, String(durationSec))
                    .replace(/\$\{offset\}|\{offset\}/gi, String(offsetSec));
                return Promise.resolve(resolvedTemplate);
            }
            if (startTs > 0 && baseM3u.indexOf('utc=') === -1) {
                var sepM3u = baseM3u.indexOf('?') === -1 ? '?' : '&';
                return Promise.resolve(baseM3u + sepM3u + 'utc=' + startTs + '&lutc=' + nowUtcSec);
            }
            return Promise.resolve(baseM3u);
        }

        var portalBase = getPortalBaseUrl();
        var archiveCmd = channel.cmd;
        return self.request({
            type: 'tv_archive',
            action: 'create_link',
            cmd: 'auto /media/' + epgProg.id + '.mpg',
            ch_id: channel.id,
            start: startTs,
            duration: durationSec
        }).then(function(res) {
            if (res && res.cmd) {
                return extractStreamUrl(res.cmd, portalBase);
            }
            throw new Error('Fallback to itv create_link');
        }).catch(function() {
            return self.request({
                type: 'itv',
                action: 'create_link',
                cmd: archiveCmd,
                forced_storage: 'undefined',
                disable_ad: '0'
            }).then(function(r2) {
                var base = (r2 && r2.cmd) ? extractStreamUrl(r2.cmd, portalBase) : extractStreamUrl(archiveCmd, portalBase);
                if (startTs > 0 && base.indexOf('utc=') === -1) {
                    var sep = base.indexOf('?') === -1 ? '?' : '&';
                    return base + sep + 'utc=' + startTs + '&lutc=' + Math.floor(Date.now() / 1000);
                }
                return base;
            });
        });
    };
    var api = new StalkerAPI(PROXY_URL);
