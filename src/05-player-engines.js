'use strict';
    var bufferingDiagPollTimer = null;
    function clearBufferingWatchdog() {
        if (bufferingWatchdogTimer) {
            if (bufferingWatchdogIsInterval) {
                clearInterval(bufferingWatchdogTimer);
            } else {
                clearTimeout(bufferingWatchdogTimer);
            }
            bufferingWatchdogTimer = null;
            bufferingWatchdogIsInterval = false;
        }
        if (bufferingDiagPollTimer) {
            clearInterval(bufferingDiagPollTimer);
            bufferingDiagPollTimer = null;
        }
    }

    function unwrapProxyStreamUrl(rawUrl) {
        var str = String(rawUrl || '').trim();
        var markers = ['/stream?url=', '/dash-proxy?url='];
        for (var i = 0; i < markers.length; i++) {
            var idx = str.indexOf(markers[i]);
            if (idx !== -1) {
                var encoded = str.substring(idx + markers[i].length).split('&')[0];
                try {
                    return decodeURIComponent(encoded);
                } catch (eDec) {
                    return encoded;
                }
            }
        }
        return str;
    }

    function pollStreamDiagDuringBuffer(item, streamUrl, activeSession) {
        if (!streamUrl || activeSession !== playSessionId || streamUrl.indexOf('/stream?url=') === -1) {
            return;
        }
        var diagTargetUrl = unwrapProxyStreamUrl(streamUrl);
        proxyFetch(api.proxyUrl + '/stream-diag?url=' + encodeURIComponent(diagTargetUrl))
            .then(function(r) { return r.json(); })
            .then(function(d) {
                if (!d || activeSession !== playSessionId) {
                    return;
                }
                var curConnStartTs = (typeof avplayConnectStartedAt !== 'undefined' && Number(avplayConnectStartedAt) > 0) ?
                    Number(avplayConnectStartedAt) : 0;
                if (curConnStartTs > 0 && d.startTs && Number(d.startTs) < (curConnStartTs - 1500)) {
                    return;
                }
                var isTransientActive5xx = Boolean(d.active && d.httpStatus && (d.httpStatus === 429 || d.httpStatus >= 500));
                var isHardProviderFailure = Boolean(
                    !isPlaybackHealthy && !isTransientActive5xx && (
                        (d.httpStatus && d.httpStatus >= 400) ||
                        d.isHtmlError ||
                        (!d.active && d.verdict && d.verdict.status === 'provider_error')
                    )
                );
                if (isHardProviderFailure) {
                    clearBufferingWatchdog();
                    var fastFailCode = (d.httpStatus && d.httpStatus >= 400) ? ('PROVIDER_HTTP_' + d.httpStatus) : 'PROVIDER_ERROR';
                    handlePlaybackErrorOrRetry(item, streamUrl, fastFailCode, activeSession);
                    return;
                }
                if (!osdStatus) {
                    return;
                }
                var isProviderIssue = d.verdict && (
                    d.verdict.source === 'provider' ||
                    d.verdict.status === 'provider_error' ||
                    d.verdict.status === 'provider_slow'
                );
                if (isProviderIssue && (d.elapsedMs || 0) >= 2200) {
                    var shortReason;
                    if (d.httpStatus && d.httpStatus >= 400) {
                        shortReason = 'PROVIDER HTTP ' + d.httpStatus;
                    } else {
                        shortReason = 'PROVIDER 0 KB/s (IDLE FEED)';
                    }
                    osdStatus.textContent = shortReason;
                } else if (d.isTranscoding) {
                    osdStatus.textContent = d.vTranscode ? 'TRANSCODING H.264+AAC...' : 'TRANSCODING AUDIO...';
                } else if (d.kBps > 0) {
                    osdStatus.textContent = 'BUFFERING (' + d.kBps + ' KB/s)';
                }
            })
            .catch(function() {});
    }

    var vodLoadingSimTimer = null;
    function ensureVodLoadingVisualDom() {
        var el = document.getElementById('vod-loading-overlay');
        if (el) {
            return el;
        }
        el = document.createElement('div');
        el.id = 'vod-loading-overlay';
        el.className = 'vod-loading-overlay';
        el.innerHTML =
            '<div class="vod-loading-spinner-wrap">' +
                '<div class="vod-loading-spinner"></div>' +
                '<span id="vod-loading-pct" class="vod-loading-pct">0%</span>' +
            '</div>';
        document.body.appendChild(el);
        return el;
    }

    function showVodLoadingVisual(titleText, subText, percentNum) {
        var el = ensureVodLoadingVisualDom();
        var pctEl = document.getElementById('vod-loading-pct');
        var rawPct = Number(percentNum);
        var pct = isNaN(rawPct) ? 12 : Math.max(1, Math.min(99, Math.round(rawPct)));
        if (pctEl) {
            pctEl.textContent = pct + '%';
        }
        el.classList.add('visible');
    }

    function hideVodLoadingVisual() {
        if (vodLoadingSimTimer) {
            clearInterval(vodLoadingSimTimer);
            vodLoadingSimTimer = null;
        }
        var el = document.getElementById('vod-loading-overlay');
        if (el) {
            el.classList.remove('visible');
        }
    }

    function startBufferingWatchdog(item, streamUrl, activeSession) {
        clearBufferingWatchdog();
        if (activePlaybackBackend === 'shaka') {
            var loadStartTs = shakaLoadStartAt || Date.now();
            bufferingWatchdogIsInterval = true;
            bufferingWatchdogTimer = setInterval(function() {
                if (activeSession !== playSessionId || activePlaybackBackend !== 'shaka') {
                    clearBufferingWatchdog();
                    return;
                }
                if (shakaUserPaused || isPaused) {
                    shakaLastActivityAt = Date.now();
                    shakaLastProgressAt = Date.now();
                    return;
                }
                var nowTs = Date.now();
                var latestActivityTs = Math.max(shakaLastActivityAt || 0, shakaLastProgressAt || 0);
                var idleMs = latestActivityTs > 0 ? (nowTs - latestActivityTs) : (nowTs - loadStartTs);
                var totalElapsedMs = nowTs - loadStartTs;
                var isLiveShaka = !isPlayingVod && !isPlayingCatchup;
                var maxIdleMs = isLiveShaka ? 12000 : 20000;
                var maxTotalMs = isLiveShaka ? 24000 : 45000;
                if (idleMs >= maxIdleMs || totalElapsedMs >= maxTotalMs) {
                    clearBufferingWatchdog();
                    handlePlaybackErrorOrRetry(item, streamUrl, 'SHAKA_BUFFER_TIMEOUT', activeSession);
                }
            }, 1000);
            return;
        }
        if (streamUrl && String(streamUrl).indexOf('/stream?url=') !== -1) {
            bufferingDiagPollTimer = setInterval(function() {
                pollStreamDiagDuringBuffer(item, streamUrl, activeSession);
            }, isLegacyTizen4Device ? 1800 : 1200);
        }
        var isLiveFastSwitch = item && !item.isVod && !item.isEpisode && !item.isCatchup;
        var watchdogMs = computeLiveAvPlayWatchdogMs(isLiveFastSwitch, retryCount, isPlaybackHealthy, avplayConnectStartedAt, Date.now()); if (typeof adjustAvPlayHlsWatchdogMs === 'function') { watchdogMs = adjustAvPlayHlsWatchdogMs(watchdogMs, isLiveFastSwitch, isPlaybackHealthy, streamUrl, item, typeof shaka !== 'undefined' && Boolean(shaka.Player)); }
        bufferingWatchdogIsInterval = false;
        bufferingWatchdogTimer = setTimeout(function() {
            if (activeSession !== playSessionId) {
                return;
            }
            handlePlaybackErrorOrRetry(item, streamUrl, 'BUFFER_TIMEOUT', activeSession);
        }, watchdogMs);
    }

    function computeLiveAvPlayWatchdogMs(isLiveFastSwitch, retryCountVal, isPlaybackHealthyVal, connectStartedAtMs, nowMs) {
        if (!isLiveFastSwitch) {
            return 65000;
        }
        var baseWatchdogMs = (Number(retryCountVal) || 0) === 0 ? 14000 : 15000;
        var watchdogMs = baseWatchdogMs;
        if (!isPlaybackHealthyVal && Number(connectStartedAtMs) > 0) {
            var maxTotalLiveConnectMs = 18000;
            var curNow = typeof nowMs === 'number' ? nowMs : Date.now();
            var elapsedConnectMs = Math.max(0, curNow - Number(connectStartedAtMs));
            var remainingConnectMs = Math.max(4000, maxTotalLiveConnectMs - elapsedConnectMs);
            watchdogMs = Math.min(baseWatchdogMs, remainingConnectMs);
        }
        return watchdogMs;
    }

    function isCurrentlyPlayingEntry(entry) {
        if (!currentPlayingItem || !entry || entry.isSeason) {
            return false;
        }
        var curIsVod = Boolean(currentPlayingItem.isVod || currentPlayingItem.isEpisode);
        var entryIsVod = Boolean(entry.isVod || entry.isEpisode);
        if (curIsVod !== entryIsVod) {
            return false;
        }
        if (currentPlayingItem.isCatchup && currentPlayingItem.channelRef && !entryIsVod) {
            return String(currentPlayingItem.channelRef.id) === String(entry.id);
        }
        return String(currentPlayingItem.id) === String(entry.id);
    }

    function syncContainerPlayingIndicators(containerEl) {
        if (!containerEl || !containerEl.children) {
            return;
        }
        var children = containerEl.children;
        for (var i = 0; i < children.length; i++) {
            var node = children[i];
            if (!node || !node._entryRef) {
                continue;
            }
            var playing = isCurrentlyPlayingEntry(node._entryRef);
            node._isPlay = playing;
            if (node.classList) {
                if (playing) {
                    node.classList.add('playing');
                } else {
                    node.classList.remove('playing');
                }
            }
            if (node._playBadge && node._playBadge.classList) {
                if (playing) {
                    node._playBadge.classList.add('visible');
                } else {
                    node._playBadge.classList.remove('visible');
                }
            }
        }
    }

    function syncPlayingRowIndicators() {
        syncContainerPlayingIndicators(itemsListEl);
        syncContainerPlayingIndicators(miniZapListEl);
    }

    var pendingVodResumeMs = 0;
    var pendingVodResumeTimer = null;

    function stopShakaStallWatchdog() {
        if (shakaStallTimer) {
            clearInterval(shakaStallTimer);
            shakaStallTimer = null;
        }
    }

    function unbindShakaCueListener() {
        if (shakaCueTrackBound && shakaCueTrackHandler && typeof shakaCueTrackBound.removeEventListener === 'function') {
            try {
                shakaCueTrackBound.removeEventListener('cuechange', shakaCueTrackHandler);
            } catch (eCueRem) {}
        }
        shakaCueTrackBound = null;
        shakaCueTrackHandler = null;
        if (shakaActiveTextDisplayer && typeof shakaActiveTextDisplayer.destroy === 'function') {
            try {
                shakaActiveTextDisplayer.destroy();
            } catch (eDispDest) {}
        }
        shakaActiveTextDisplayer = null;
    }

    function clearAvPlayOpenDeferTimer() {
        if (avplayOpenDeferTimer) {
            clearTimeout(avplayOpenDeferTimer);
            avplayOpenDeferTimer = null;
        }
    }

    function clearAvPlayDeferredCloseTimer() {
        if (avplayDeferredCloseTimer) {
            clearTimeout(avplayDeferredCloseTimer);
            avplayDeferredCloseTimer = null;
        }
    }

    function clearAvPlayPostPlaySyncTimer() {
        if (avplayPostPlaySyncTimer) {
            clearTimeout(avplayPostPlaySyncTimer);
            avplayPostPlaySyncTimer = null;
        }
    }

    function clearAvPlayDisplayRectSyncTimer() {
        if (avplayDisplayRectSyncTimer) {
            clearTimeout(avplayDisplayRectSyncTimer);
            avplayDisplayRectSyncTimer = null;
        }
    }

    function clearAvPlayRectReopenTimer() {
        if (avplayRectReopenTimer) {
            clearTimeout(avplayRectReopenTimer);
            avplayRectReopenTimer = null;
        }
    }

    function clearHealthyHistoryPersistTimer() {
        if (healthyHistoryPersistTimer) {
            clearTimeout(healthyHistoryPersistTimer);
            healthyHistoryPersistTimer = null;
        }
    }

    function scheduleHealthyHistoryPersist(item, activeSession) {
        if (!item || item.isSeason || item._historyPersistedSession === activeSession) {
            return;
        }
        clearHealthyHistoryPersistTimer();
        var persistDelayMs = (item.isVod || item.isEpisode) ? 800 : (isLegacyTizen4Device ? 2200 : 1200);
        healthyHistoryPersistTimer = setTimeout(function() {
            healthyHistoryPersistTimer = null;
            if (activeSession !== playSessionId || !isPlaybackHealthy || hasActivePlaybackError) {
                return;
            }
            item._historyPersistedSession = activeSession;
            pushRecentItem(item);
            if (!isPlayingVod && !isPlayingCatchup) {
                saveLastLiveChannel(item);
            }
            syncPlayingRowIndicators();
        }, persistDelayMs);
    }

    function abortLocalProxyStreamsFast(reason) {
        if (!isLocalProxyReachable || !api || !api.proxyUrl) {
            return;
        }
        try {
            var abortUrl = api.proxyUrl + '/abort-streams?r=' + encodeURIComponent(String(reason || 'stop'));
            if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
                try {
                    if (navigator.sendBeacon(abortUrl)) {
                        return;
                    }
                } catch (eBeacon) {}
            }
            proxyFetch(abortUrl, { method: 'POST', keepalive: true }).catch(function() {});
        } catch (eAbProxy) {}
    }

    function isAvPlayStateReadyOrPlaying() {
        if (typeof webapis === 'undefined' || !webapis.avplay) {
            return false;
        }
        try {
            if (typeof webapis.avplay.getState !== 'function') {
                return Boolean(avplaySessionOpened);
            }
            var st = webapis.avplay.getState() || 'NONE';
            return st === 'READY' || st === 'PLAYING' || st === 'PAUSED';
        } catch (eStChk) {
            return false;
        }
    }

    function executeAvPlayNativeClose() {
        if (typeof webapis === 'undefined' || !webapis.avplay) {
            return false;
        }
        var avState = 'NONE';
        try {
            if (typeof webapis.avplay.getState === 'function') {
                avState = webapis.avplay.getState() || 'NONE';
            } else {
                avState = 'PLAYING';
            }
        } catch (eSt) {
            avState = 'PLAYING';
        }
        if (avState !== 'NONE') {
            try {
                if (typeof webapis.avplay.setListener === 'function') {
                    webapis.avplay.setListener({});
                }
            } catch (eClrList) {}
            if (avState === 'PLAYING' || avState === 'PAUSED' || avState === 'READY') {
                try {
                    if (typeof webapis.avplay.setSpeed === 'function') {
                        webapis.avplay.setSpeed(1);
                    }
                } catch (exSpd) {}
                try {
                    webapis.avplay.stop();
                } catch (ex1) {}
            }
            try {
                webapis.avplay.close();
            } catch (ex2) {}
            avplayLastClosedAt = Date.now();
            return true;
        }
        return false;
    }

    function closeAvPlaySafely(deferIfPreparing) {
        if (typeof clearAvPlayOpenDeferTimer === 'function') {
            clearAvPlayOpenDeferTimer();
        }
        if (typeof clearAvPlayDeferredCloseTimer === 'function') {
            clearAvPlayDeferredCloseTimer();
        }
        if (typeof clearAvPlayPostPlaySyncTimer === 'function') {
            clearAvPlayPostPlaySyncTimer();
        }
        var wasPreparing = Boolean(avplayPrepareInFlight);
        var wasBuffering = Boolean(typeof avplayBufferingActive !== 'undefined' && avplayBufferingActive);
        var wasOpened = Boolean(avplaySessionOpened || avplayPrepareInFlight);
        var wasProxiedStream = Boolean(typeof avplayActiveUrl === 'string' && avplayActiveUrl.indexOf('/stream?') !== -1);
        avplaySessionOpened = false;
        avplayPrepareInFlight = false;
        if (typeof avplayBufferingActive !== 'undefined') {
            avplayBufferingActive = false;
        }
        avplayActiveUrl = '';
        if (wasProxiedStream && typeof abortLocalProxyStreamsFast === 'function') {
            abortLocalProxyStreamsFast(wasPreparing ? 'prepare_abort' : (wasBuffering ? 'buffer_abort' : 'close'));
        }
        if (typeof webapis === 'undefined' || !webapis.avplay) {
            return false;
        }
        if (!wasOpened) {
            var quickState = 'NONE';
            try {
                if (typeof webapis.avplay.getState === 'function') {
                    quickState = webapis.avplay.getState() || 'NONE';
                }
            } catch (eQst) {}
            if (quickState === 'NONE') {
                return false;
            }
        }
        // Calling webapis.avplay.stop()/close() synchronously while prepareAsync() OR an active/buffering
        // Live TV stream is waiting on a stalled socket blocks Samsung WebKit's main thread, freezing the OSD
        // and triggering Samsung TV Watchdog app exit. Defer close across all Tizen models when preparing/buffering/proxied.
        var shouldDeferNativeClose = Boolean(deferIfPreparing !== false && (wasPreparing || wasBuffering || wasProxiedStream));
        if (shouldDeferNativeClose) {
            try { if (typeof webapis.avplay.setListener === 'function') { webapis.avplay.setListener({}); } } catch (eDetList) {}
            var closeDelayMs = wasProxiedStream ? 60 : (wasPreparing ? 45 : 35);
            avplayDeferredCloseTimer = setTimeout(function() {
                avplayDeferredCloseTimer = null;
                if (!avplaySessionOpened && !avplayPrepareInFlight) { executeAvPlayNativeClose(); }
            }, closeDelayMs);
            return true;
        }
        return executeAvPlayNativeClose();
    }

    function teardownShakaPlayerInstance(hideVideoSurface) {
        stopShakaStallWatchdog();
        unbindShakaCueListener();
        shakaUserPaused = false;
        shakaPendingResumeMs = 0;
        if (shakaVideoEl) {
            shakaVideoEl.onloadedmetadata = null;
            shakaVideoEl.onprogress = null;
            shakaVideoEl.oncanplay = null;
            shakaVideoEl.onwaiting = null;
            shakaVideoEl.onplaying = null;
            shakaVideoEl.ontimeupdate = null;
            shakaVideoEl.onended = null;
            shakaVideoEl.onerror = null;
            shakaVideoEl.onresize = null;
            try {
                if (!shakaVideoEl.paused) {
                    shakaVideoEl.pause();
                }
            } catch (ePause) {}
            if (hideVideoSurface) {
                shakaVideoEl.classList.remove('active');
            }
        }
        function detachVideoMediaKeysSafely(videoEl) {
            if (!videoEl || !videoEl.mediaKeys || typeof videoEl.setMediaKeys !== 'function') {
                return Promise.resolve();
            }
            return Promise.race([
                Promise.resolve().then(function() { return videoEl.setMediaKeys(null); }),
                new Promise(function(resolve) { setTimeout(resolve, 600); })
            ]).catch(function() {});
        }
        if (!shakaInstance) {
            if (activeShakaTeardownPromise) {
                return activeShakaTeardownPromise;
            }
            if (shakaVideoEl && hideVideoSurface && (shakaVideoEl.mediaKeys || shakaVideoEl.hasAttribute('src') || shakaVideoEl.src)) {
                if (!shakaVideoEl.mediaKeys) {
                    try {
                        shakaVideoEl.removeAttribute('src');
                        shakaVideoEl.load();
                    } catch (eResetSync) {}
                    return Promise.resolve();
                }
                return detachVideoMediaKeysSafely(shakaVideoEl).then(function() {
                    if (shakaVideoEl && !shakaInstance && (shakaVideoEl.hasAttribute('src') || shakaVideoEl.src)) {
                        try {
                            shakaVideoEl.removeAttribute('src');
                            shakaVideoEl.load();
                        } catch (eReset) {}
                    }
                });
            }
            return Promise.resolve();
        }
        var oldPlayer = shakaInstance;
        shakaInstance = null;
        try {
            var oldNet = typeof oldPlayer.getNetworkingEngine === 'function' ? oldPlayer.getNetworkingEngine() : null;
            if (oldNet) {
                if (typeof oldNet.clearAllRequestFilters === 'function') { oldNet.clearAllRequestFilters(); }
                if (typeof oldNet.clearAllResponseFilters === 'function') { oldNet.clearAllResponseFilters(); }
            }
        } catch (eClrNet) {}
        var priorTeardown = activeShakaTeardownPromise || Promise.resolve();
        var teardownPromise = priorTeardown.catch(function() {}).then(function() {
            return Promise.race([
                Promise.resolve().then(function() { return oldPlayer.unload(); }),
                new Promise(function(resolve) { setTimeout(resolve, 800); })
            ]).catch(function() {});
        }).then(function() {
            return Promise.race([
                Promise.resolve().then(function() { return oldPlayer.destroy(); }),
                new Promise(function(resolve) { setTimeout(resolve, 1500); })
            ]).catch(function() {});
        }).then(function() {
            // Explicitly release hardware EME/CDM MediaKeys on Samsung Tizen so the next DRM or AVPlay channel never hits a 1-CDM lockup
            if (shakaVideoEl && !shakaInstance) {
                return detachVideoMediaKeysSafely(shakaVideoEl);
            }
        }).then(function() {
            if (shakaVideoEl && !shakaInstance && (shakaVideoEl.hasAttribute('src') || shakaVideoEl.src)) {
                try {
                    shakaVideoEl.removeAttribute('src');
                    shakaVideoEl.load();
                } catch (eVidClr) {}
            }
            if (activeShakaTeardownPromise === teardownPromise) {
                activeShakaTeardownPromise = null;
            }
        });
        activeShakaTeardownPromise = teardownPromise;
        return teardownPromise;
    }

    function stopPlayback(opts) {
        var preserveRectReopen = Boolean(opts && opts.preserveRectReopen);
        var prevBackend = activePlaybackBackend;
        var hadShaka = Boolean(shakaInstance || activeShakaTeardownPromise);
        isPlaybackHealthy = false;
        document.body.classList.remove('playing-live');
        document.body.classList.remove('sim-play-bg');
        document.body.classList.remove('playback-error-bg');
        currentPlaybackSpeed = 1;
        pendingVodResumeMs = 0;
        if (pendingVodResumeTimer) {
            clearTimeout(pendingVodResumeTimer);
            pendingVodResumeTimer = null;
        }
        clearAvPlayOpenDeferTimer();
        clearAvPlayPostPlaySyncTimer();
        clearAvPlayDisplayRectSyncTimer();
        clearAvPlayRectReopenTimer();
        if (!preserveRectReopen) {
            avplayRectReopenInFlight = false;
        }
        avplayFirstFrameRectSynced = false;
        avplayPreparedRectKey = '';
        avplayPreparedRectMode = '';
        if (typeof avplayAppliedNativeMode !== 'undefined') { avplayAppliedNativeMode = ''; }
        if (typeof avplayLastAppliedRectKey !== 'undefined') { avplayLastAppliedRectKey = ''; }
        clearHealthyHistoryPersistTimer();
        avplayBufferingActive = false;
        hideVodLoadingVisual();
        clearNextEpisodePrompt();
        clearPlaybackRetryTimer();
        clearBufferingWatchdog();
        stopShakaStallWatchdog();
        if (shakaDecodeRecoveryTimer) {
            clearTimeout(shakaDecodeRecoveryTimer);
            shakaDecodeRecoveryTimer = null;
        }
        stopExternalSubtitleTicker();
        stopPlaybackSubtitlePoll();
        if (!preserveRectReopen && typeof stopStreamCookieRefreshSession === 'function') { stopStreamCookieRefreshSession(); }
        currentExternalSubActive = false;
        clearSubtitleBox();
        if (!preserveRectReopen && osdTechBadgesEl) {
            osdTechBadgesEl._lastTelemetrySig = '';
            osdTechBadgesEl.innerHTML = '';
        }
        if (typeof exitOsdControlFocus === 'function') {
            exitOsdControlFocus();
        }
        if (typeof hideSkipIntroButton === 'function') {
            hideSkipIntroButton();
        }
        if (typeof resetVodSeekState === 'function') {
            resetVodSeekState();
        } else if (seekDebounceTimer) {
            clearTimeout(seekDebounceTimer);
            seekDebounceTimer = null;
        }
        if (zapTimeout) {
            clearTimeout(zapTimeout);
            zapTimeout = null;
        }
        activePlaybackBackend = 'none';
        if (avPlayerEl && avPlayerEl.classList) {
            if (!preserveRectReopen) {
                avPlayerEl.classList.remove('active');
                if (typeof applyAvPlayElementBounds === 'function') {
                    applyAvPlayElementBounds({ x: 0, y: 0, width: 1920, height: 1080, mode: 'fullscreen' }, avPlayerEl);
                }
            }
        }
        if (prevBackend === 'shaka' || hadShaka) {
            var wasShakaProxied = Boolean(shakaVideoEl && shakaVideoEl.src && String(shakaVideoEl.src).indexOf('/stream?') !== -1);
            if (wasShakaProxied && typeof abortLocalProxyStreamsFast === 'function') {
                abortLocalProxyStreamsFast('shaka_close');
            }
            var immediateTeardown = teardownShakaPlayerInstance(true);
            shakaPlayChain = shakaPlayChain.catch(function() {}).then(function() {
                return immediateTeardown;
            }).catch(function() {});
        } else if (shakaVideoEl && shakaVideoEl.classList) {
            shakaVideoEl.classList.remove('active');
        }
        closeAvPlaySafely(preserveRectReopen ? false : undefined);
        if (typeof stopLiveTimeshiftClient === 'function') {
            stopLiveTimeshiftClient(true);
        }
        if (!preserveRectReopen) {
            setScreensaverDisabled(false);
            syncPlayingRowIndicators();
        }
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
        if (!preserveRectReopen && typeof refreshStatsHudIfVisible === 'function') {
            refreshStatsHudIfVisible();
        }
    }
    function findNextEpisodeInList(list, currentEpId) {
        if (!Array.isArray(list) || list.length < 2) {
            return null;
        }
        for (var i = 0; i < list.length - 1; i++) {
            if (list[i] && String(list[i].id) === String(currentEpId) && list[i + 1] && list[i + 1].isEpisode) {
                return list[i + 1];
            }
        }
        return null;
    }
    function findNextEpisode(currentEpItem) {
        if (!currentEpItem || !currentEpItem.isEpisode) {
            return null;
        }
        var fromPlaying = findNextEpisodeInList(playingEpisodeList, currentEpItem.id);
        if (fromPlaying) {
            return fromPlaying;
        }
        var fromActive = findNextEpisodeInList(activeSeriesPlaylist, currentEpItem.id);
        if (fromActive) {
            return fromActive;
        }
        var fromCurrent = findNextEpisodeInList(currentItems, currentEpItem.id);
        if (fromCurrent) {
            return fromCurrent;
        }
        if (currentEpItem.nextEpSnapshot && currentEpItem.nextEpSnapshot.isEpisode) {
            return currentEpItem.nextEpSnapshot;
        }
        return null;
    }
    function advanceToNextEpisode(nextEp) {
        if (!nextEp) {
            return;
        }
        if (currentPlayingItem && currentPlayingItem.isEpisode) {
            markItemWatched(currentPlayingItem.id);
            if (vodDurationMs > 0) {
                saveResumeTime(currentPlayingItem.id, vodDurationMs / 1000, vodDurationMs / 1000);
            }
        }
        clearNextEpisodePrompt();
        for (var i = 0; i < currentItems.length; i++) {
            if (currentItems[i] && String(currentItems[i].id) === String(nextEp.id)) {
                itemIdx = i;
                break;
            }
        }
        if (itemsListEl) {
            itemsListEl._forceRebuild = true;
        }
        renderItems();
        updatePreviewPanel();
        showToast('⏭ Auto-Playing: ' + nextEp.name);
        nextEp._fromBingeAutoAdvance = true;
        playItem(nextEp);
    }
    function shouldAutoPlayNextEpisode(item, nextEp, dismissedId) {
        if (typeof isAutoPlayNextEpisodeEnabled === 'function' && !isAutoPlayNextEpisodeEnabled()) {
            return false;
        }
        if (!item || !item.isEpisode || !nextEp || !nextEp.isEpisode) {
            return false;
        }
        if (dismissedId !== null && dismissedId !== undefined && String(dismissedId) === String(item.id)) {
            return false;
        }
        return true;
    }
    function computeNextEpisodeCountdownPct(countdownSec, totalSec) {
        var total = Math.max(1, Number(totalSec) || 10);
        var rem = Math.max(0, Math.min(total, Number(countdownSec) || 0));
        return Math.round((rem / total) * 100);
    }
    function cancelNextEpisodePromptByUser() {
        if (currentPlayingItem) {
            nextEpDismissedForId = currentPlayingItem.id;
        }
        clearNextEpisodePrompt();
        showToast('Auto-play next episode cancelled');
    }
    function clearNextEpisodePrompt() {
        nextEpCandidate = null;
        if (nextEpTimer) {
            clearInterval(nextEpTimer);
            nextEpTimer = null;
        }
        if (nextEpBanner) {
            nextEpBanner.classList.remove('visible');
        }
        if (nextEpProgressFillEl) {
            nextEpProgressFillEl.style.width = '100%';
        }
    }
    function triggerNextEpisodePrompt(nextEp) {
        if (!nextEp || nextEpCandidate || (typeof isAutoPlayNextEpisodeEnabled === 'function' && !isAutoPlayNextEpisodeEnabled())) {
            return;
        }
        var totalCountdownSec = (typeof getNextEpisodeCountdownSec === 'function') ? getNextEpisodeCountdownSec() : 10;
        nextEpCandidate = nextEp;
        nextEpCountdown = totalCountdownSec;
        var localizedSub = (typeof tr === 'function')
            ? tr('next_ep_sub', null, 'Press OK to Play Now • Press BACK to Cancel')
            : 'Press OK to Play Now • Press BACK to Cancel';
        if (nextEpTitleEl) {
            nextEpTitleEl.textContent = '⏭ ' + nextEp.name;
        }
        if (nextEpBingePillEl) {
            var upcomingCount = (bingeSessionState && bingeSessionState.seriesKey && bingeSessionState.seriesKey === getSeriesIntroSkipKey(nextEp))
                ? (Math.max(1, Number(bingeSessionState.count) || 1) + 1)
                : 0;
            if (upcomingCount >= 2) {
                nextEpBingePillEl.textContent = 'BINGE · ' + ((typeof tr === 'function') ? tr('binge_ep_session', { n: upcomingCount }, 'Ep ' + upcomingCount + ' in session') : ('Ep ' + upcomingCount + ' in session'));
                nextEpBingePillEl.classList.add('visible');
            } else {
                nextEpBingePillEl.textContent = '';
                nextEpBingePillEl.classList.remove('visible');
            }
        }
        if (nextEpCountdownPillEl) {
            nextEpCountdownPillEl.textContent = nextEpCountdown + 's';
        }
        if (nextEpSubEl) {
            nextEpSubEl.textContent = localizedSub;
        }
        if (nextEpProgressFillEl) {
            nextEpProgressFillEl.style.width = computeNextEpisodeCountdownPct(nextEpCountdown, totalCountdownSec) + '%';
        }
        if (nextEpBanner) {
            nextEpBanner.classList.add('visible');
        }
        if (nextEpTimer) {
            clearInterval(nextEpTimer);
        }
        nextEpTimer = setInterval(function() {
            var isVideoPaused = Boolean(isPaused || (activePlaybackBackend === 'shaka' && shakaVideoEl && shakaVideoEl.paused));
            if (isVideoPaused) {
                return;
            }
            nextEpCountdown--;
            if (nextEpCountdown <= 0) {
                var target = nextEpCandidate;
                clearNextEpisodePrompt();
                if (target) {
                    advanceToNextEpisode(target);
                }
            } else {
                if (nextEpCountdownPillEl) {
                    nextEpCountdownPillEl.textContent = nextEpCountdown + 's';
                }
                if (nextEpProgressFillEl) {
                    nextEpProgressFillEl.style.width = computeNextEpisodeCountdownPct(nextEpCountdown, totalCountdownSec) + '%';
                }
            }
        }, 1000);
    }
    if (nextEpCancelBtnEl) {
        nextEpCancelBtnEl.onclick = function(ev) {
            ev.stopPropagation();
            if (nextEpCandidate) {
                cancelNextEpisodePromptByUser();
            }
        };
    }
    if (nextEpBanner) {
        nextEpBanner.onclick = function(ev) {
            ev.stopPropagation();
            if (nextEpCandidate) {
                advanceToNextEpisode(nextEpCandidate);
            }
        };
    }
    function computeAdaptiveVodSeekStep(streakCount, mode) {
        var n = Math.max(1, Number(streakCount) || 1);
        if (mode === 'chapter') {
            return 600000;
        }
        if (mode === 'ffrw') {
            if (n <= 1) { return 30000; }
            if (n <= 3) { return 60000; }
            if (n <= 5) { return 120000; }
            if (n <= 8) { return 300000; }
            return 600000;
        }
        // Default D-pad fine-to-fast progressive ladder: 10s -> 30s -> 1m -> 2m -> 5m
        if (n <= 2) { return 10000; }
        if (n <= 4) { return 30000; }
        if (n <= 7) { return 60000; }
        if (n <= 10) { return 120000; }
        return 300000;
    }

    function formatVodSeekStepBadge(stepMs) {
        var sec = Math.round(Math.abs(Number(stepMs) || 0) / 1000);
        if (sec <= 0) {
            return '';
        }
        if (sec >= 60 && sec % 60 === 0) {
            return (sec / 60) + 'm';
        }
        return sec + 's';
    }

    function formatClockHHMM(epochMs) {
        if (typeof formatDisplayClockHM === 'function') { return formatDisplayClockHM(epochMs); }
        var d = new Date(epochMs);
        if (isNaN(d.getTime())) { return ''; }
        return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    }

    function computeVodSeekPreviewState(currentMs, targetMs, durationMs, stepMs, nowEpochMs) {
        var dur = Math.max(0, Number(durationMs) || 0);
        var cur = Math.max(0, Math.min(dur, Number(currentMs) || 0));
        var maxTarget = dur > 2000 ? (dur - 2000) : dur;
        var tgt = Math.max(0, Math.min(maxTarget, Number(targetMs) || 0));
        var curPct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
        var pct = dur > 0 ? Math.min(100, Math.max(0, (tgt / dur) * 100)) : 0;
        var diffSec = Math.round((tgt - cur) / 1000);
        var direction = diffSec > 0 ? 'fwd' : (diffSec < 0 ? 'rew' : 'stay');
        var rangeLeftPct = Math.min(curPct, pct);
        var rangeWidthPct = Math.abs(pct - curPct);
        var remainingMs = Math.max(0, dur - tgt);
        var remainingSec = Math.floor(remainingMs / 1000);
        var baseNow = typeof nowEpochMs === 'number' && isFinite(nowEpochMs) ? nowEpochMs : Date.now();
        var endsAtClock = remainingMs > 0 ? formatClockHHMM(baseNow + remainingMs) : '';
        var tooltipClampPct = Math.min(92, Math.max(8, pct));
        return {
            targetMs: tgt,
            currentMs: cur,
            durationMs: dur,
            pct: pct,
            currentPct: curPct,
            rangeLeftPct: rangeLeftPct,
            rangeWidthPct: rangeWidthPct,
            direction: direction,
            diffSec: diffSec,
            remainingSec: remainingSec,
            endsAtClock: endsAtClock,
            tooltipClampPct: tooltipClampPct,
            stepBadge: formatVodSeekStepBadge(stepMs)
        };
    }

    function hideVodSeekOverlayUi() {
        if (vodProgressWrap) {
            vodProgressWrap.classList.remove('is-scrubbing');
        }
        if (vodSeekMarker) {
            vodSeekMarker.classList.remove('visible');
            vodSeekMarker.classList.remove('is-hover-only');
        }
        if (vodSeekRangeEl) {
            vodSeekRangeEl.classList.remove('visible');
            vodSeekRangeEl.classList.remove('is-rew');
            vodSeekRangeEl.style.width = '0%';
        }
        if (vodSeekTooltipEl) {
            vodSeekTooltipEl.classList.remove('visible');
        }
        if (vodSeekPreview) {
            vodSeekPreview.textContent = '';
        }
    }

    var lastRenderedVodBufPct = '';
    var lastRenderedVodBookmarkKey = '';
    var lastRenderedVodRemText = '';
    var lastRenderedVodPlayPauseGlyph = '';
    function resetVodSeekState() {
        if (seekDebounceTimer) {
            clearTimeout(seekDebounceTimer);
            seekDebounceTimer = null;
        }
        if (vodSeekWatchdogTimer) {
            clearTimeout(vodSeekWatchdogTimer);
            vodSeekWatchdogTimer = null;
        }
        if (typeof vodSeekLoadingVisualTimer !== 'undefined' && vodSeekLoadingVisualTimer) {
            clearTimeout(vodSeekLoadingVisualTimer);
            vodSeekLoadingVisualTimer = null;
        }
        if (typeof vodSeekAttemptToken !== 'undefined') {
            vodSeekAttemptToken++;
        }
        seekTargetMs = null;
        vodSeekStreakCount = 0;
        vodSeekLastDir = 0;
        vodSeekLastTapAt = 0;
        vodSeekLastStepMs = 0;
        vodSeekInFlight = false;
        vodQueuedSeekMs = null;
        vodSeekDragging = false;
        vodSeekHoverActive = false;
        hideVodSeekOverlayUi();
        lastRenderedVodBufPct = '';
        lastRenderedVodBookmarkKey = '';
        lastRenderedVodRemText = '';
        lastRenderedVodPlayPauseGlyph = '';
        if (vodBufferBar) {
            vodBufferBar.style.width = '0%';
        }
        if (vodBookmarkMarkerEl) {
            vodBookmarkMarkerEl.classList.remove('visible');
        }
        if (vodTimeRemEl) {
            vodTimeRemEl.textContent = '';
        }
    }

    function refreshVodTimelineExtras() {
        if ((!isPlayingVod && !isPlayingCatchup) || vodDurationMs <= 0) {
            return;
        }
        // 1. Buffered ahead bar (Shaka / HTML5 video)
        if (vodBufferBar) {
            var bufPct = 0;
            try {
                if (activePlaybackBackend === 'shaka' && shakaVideoEl && shakaVideoEl.buffered && shakaVideoEl.buffered.length > 0) {
                    var curS = vodCurrentMs / 1000;
                    var bestEnd = 0;
                    for (var bi = 0; bi < shakaVideoEl.buffered.length; bi++) {
                        var bStart = shakaVideoEl.buffered.start(bi);
                        var bEnd = shakaVideoEl.buffered.end(bi);
                        if (curS >= bStart - 1 && curS <= bEnd + 1) {
                            bestEnd = bEnd;
                            break;
                        }
                        if (bEnd > bestEnd) {
                            bestEnd = bEnd;
                        }
                    }
                    bufPct = Math.round(Math.min(100, Math.max(0, ((bestEnd * 1000) / vodDurationMs) * 100)) * 10) / 10;
                }
            } catch (eBuf) {}
            var bufWidthStr = bufPct + '%';
            if (bufWidthStr !== lastRenderedVodBufPct) {
                lastRenderedVodBufPct = bufWidthStr;
                vodBufferBar.style.width = bufWidthStr;
            }
        }
        // 2. Scene Bookmark diamond pin on timeline
        if (vodBookmarkMarkerEl) {
            var bmSec = (isPlayingVod && currentPlayingItem && currentPlayingItem.id && typeof getVodBookmarkSec === 'function')
                ? getVodBookmarkSec(currentPlayingItem.id)
                : 0;
            var nextBmKey = (bmSec > 0 && (bmSec * 1000) < vodDurationMs) ? (String(currentPlayingItem.id) + ':' + bmSec + ':' + vodDurationMs) : '';
            if (nextBmKey !== lastRenderedVodBookmarkKey) {
                lastRenderedVodBookmarkKey = nextBmKey;
                if (nextBmKey) {
                    var bmPct = Math.min(99, Math.max(1, ((bmSec * 1000) / vodDurationMs) * 100));
                    vodBookmarkMarkerEl.style.left = bmPct + '%';
                    vodBookmarkMarkerEl.classList.add('visible');
                } else {
                    vodBookmarkMarkerEl.classList.remove('visible');
                }
            }
        }
        // 3. Remaining time readout (clean, without Ends clock clutter)
        if (vodTimeRemEl) {
            var refMs = seekTargetMs !== null ? seekTargetMs : vodCurrentMs;
            var remMs = Math.max(0, vodDurationMs - refMs);
            var remSec = Math.floor(remMs / 1000);
            var remText = remSec > 0 ? ('-' + formatTimeHMS(remSec)) : '';
            if (remText !== lastRenderedVodRemText) {
                lastRenderedVodRemText = remText;
                vodTimeRemEl.textContent = remText;
            }
        }
        // 4. Play/Pause transport centerpiece icon state (SVG toggle via class, zero DOM churn)
        if (btnVodPlayPauseEl) {
            var playPauseState = isPaused ? 'paused' : 'playing';
            if (playPauseState !== lastRenderedVodPlayPauseGlyph) {
                lastRenderedVodPlayPauseGlyph = playPauseState;
                if (btnVodPlayPauseEl.classList) {
                    if (isPaused) {
                        btnVodPlayPauseEl.classList.add('is-paused');
                    } else {
                        btnVodPlayPauseEl.classList.remove('is-paused');
                    }
                }
                var ppLabel = isPaused ? 'Play' : 'Pause';
                btnVodPlayPauseEl.setAttribute('title', ppLabel);
                btnVodPlayPauseEl.setAttribute('aria-label', ppLabel);
            }
        }
        // 5. Smart Skip Intro visibility for Series episodes
        if (currentPlayingItem && currentPlayingItem.isEpisode && typeof updateSkipIntroVisibility === 'function') {
            updateSkipIntroVisibility();
        }
    }

    function renderVodSeekPreviewUi(previewMs, stepMs, isHoverOnly) {
        if ((!isPlayingVod && !isPlayingCatchup) || vodDurationMs <= 0) {
            return null;
        }
        var st = computeVodSeekPreviewState(vodCurrentMs, previewMs, vodDurationMs, stepMs, Date.now());
        if (vodProgressWrap && !isHoverOnly) {
            vodProgressWrap.classList.add('is-scrubbing');
        }
        if (vodSeekMarker) {
            vodSeekMarker.style.left = st.pct + '%';
            vodSeekMarker.classList.add('visible');
            if (isHoverOnly) {
                vodSeekMarker.classList.add('is-hover-only');
            } else {
                vodSeekMarker.classList.remove('is-hover-only');
            }
        }
        if (vodSeekRangeEl) {
            if (!isHoverOnly && st.rangeWidthPct > 0.1) {
                vodSeekRangeEl.style.left = st.rangeLeftPct + '%';
                vodSeekRangeEl.style.width = st.rangeWidthPct + '%';
                vodSeekRangeEl.classList.add('visible');
                if (st.direction === 'rew') {
                    vodSeekRangeEl.classList.add('is-rew');
                } else {
                    vodSeekRangeEl.classList.remove('is-rew');
                }
            } else {
                vodSeekRangeEl.classList.remove('visible');
            }
        }
        var sign = st.diffSec >= 0 ? '+' : '-';
        var deltaText = sign + formatTimeHMS(Math.abs(st.diffSec));
        if (vodSeekTooltipEl) {
            vodSeekTooltipEl.style.left = st.tooltipClampPct + '%';
            vodSeekTooltipEl.classList.add('visible');
            if (vodSeekTooltipTimeEl) {
                vodSeekTooltipTimeEl.textContent = formatTimeHMS(st.targetMs / 1000);
            }
            if (vodSeekTooltipDeltaEl) {
                vodSeekTooltipDeltaEl.textContent = deltaText;
                if (st.direction === 'rew') {
                    vodSeekTooltipDeltaEl.classList.add('is-rew');
                } else {
                    vodSeekTooltipDeltaEl.classList.remove('is-rew');
                }
            }
            if (vodSeekTooltipHintEl) {
                vodSeekTooltipHintEl.textContent = isHoverOnly ? 'Click or Drag to Seek' : 'OK Jump Now • BACK Cancel';
            }
        }
        if (vodSeekPreview) {
            vodSeekPreview.textContent = (!vodSeekTooltipEl && !isHoverOnly)
                ? (formatTimeHMS(st.targetMs / 1000) + ' (' + deltaText + ')')
                : '';
        }
        refreshVodTimelineExtras();
        return st;
    }

    function executeSafeVodSeek(finalMs) {
        if ((!isPlayingVod && !isPlayingCatchup) || vodDurationMs <= 0 || finalMs === null || finalMs === undefined) {
            return;
        }
        var clampedMs = Math.max(0, Math.min(vodDurationMs > 2000 ? (vodDurationMs - 2000) : vodDurationMs, Math.floor(Number(finalMs) || 0)));
        if (clampedMs >= 120000) {
            if (typeof vodSessionResumedFromMs !== 'undefined') {
                vodSessionResumedFromMs = Math.max(vodSessionResumedFromMs || 0, clampedMs);
            }
            if (currentPlayingItem && currentPlayingItem.id) {
                skipIntroUsedForId = String(currentPlayingItem.id);
            }
            if (typeof hideSkipIntroButton === 'function') {
                hideSkipIntroButton();
            }
        }
        if (lastSkipIntroMeta && currentPlayingItem && currentPlayingItem.isEpisode &&
            String(currentPlayingItem.id) === String(lastSkipIntroMeta.itemId) &&
            (Date.now() - lastSkipIntroMeta.at) <= 10000) {
            var learnedSec = Math.round((clampedMs - lastSkipIntroMeta.fromMs) / 1000);
            if (learnedSec >= 15 && learnedSec <= 180 && Math.abs(learnedSec - lastSkipIntroMeta.skipSec) >= 5) {
                saveSeriesIntroSkipSec(currentPlayingItem, learnedSec);
                showToast('⏭ Learned intro length (' + learnedSec + 's) for this series');
            }
            lastSkipIntroMeta = null;
        }
        clearSubtitleBox();
        try {
            if (activePlaybackBackend === 'shaka' && shakaVideoEl) {
                var targetSec = clampedMs / 1000;
                // Clamp safely within Shaka/HTML5 seekable range when available
                try {
                    if (shakaVideoEl.seekable && shakaVideoEl.seekable.length > 0) {
                        var skStart = shakaVideoEl.seekable.start(0);
                        var skEnd = shakaVideoEl.seekable.end(shakaVideoEl.seekable.length - 1);
                        if (isFinite(skStart) && isFinite(skEnd) && skEnd > skStart) {
                            targetSec = Math.max(skStart, Math.min(Math.max(skStart, skEnd - 0.5), targetSec));
                            clampedMs = Math.floor(targetSec * 1000);
                        }
                    }
                } catch (eSkRange) {}
                shakaVideoEl.currentTime = Math.max(0, targetSec);
                vodCurrentMs = clampedMs;
                if (vodProgressBar && vodDurationMs > 0) {
                    vodProgressBar.style.width = Math.min(100, Math.max(0, (vodCurrentMs / vodDurationMs) * 100)) + '%';
                }
                if (isPlayingVod && currentPlayingItem && currentPlayingItem.id && vodDurationMs > 0) {
                    saveResumeTime(currentPlayingItem.id, Math.floor(vodCurrentMs / 1000), Math.floor(vodDurationMs / 1000));
                }
                refreshVodTimelineExtras();
                showOSD(formatOsdTitle(currentPlayingItem), isPaused ? 'PAUSED' : (isPlayingCatchup ? 'CATCH-UP' : 'PLAYING'));
                if (typeof refreshStatsHudIfVisible === 'function') {
                    refreshStatsHudIfVisible();
                }
            } else if (typeof webapis !== 'undefined' && webapis.avplay) {
                // Coalesce overlapping Samsung AVPlay seekTo calls so Tizen decoder never crashes/freezes
                if (vodSeekInFlight) {
                    vodQueuedSeekMs = clampedMs;
                    return;
                }
                vodSeekInFlight = true;
                vodQueuedSeekMs = null;
                var mySeekToken = ++vodSeekAttemptToken;
                if (vodSeekWatchdogTimer) {
                    clearTimeout(vodSeekWatchdogTimer);
                    vodSeekWatchdogTimer = null;
                }
                if (vodSeekLoadingVisualTimer) {
                    clearTimeout(vodSeekLoadingVisualTimer);
                    vodSeekLoadingVisualTimer = null;
                }
                // Keep post-seek resume buffer healthy (7-8s) to prevent TCP slow-start rebuffer loops, then restore full buffer
                try {
                    var seekLikely4k = (typeof isLikely4kContent === 'function') && currentPlayingItem
                        ? Boolean(isLikely4kContent(currentPlayingItem, currentPlaybackRawUrl || ''))
                        : false;
                    var seekVodCfg = getVodBufferConfig(getPreferredVodBufferSize());
                    var targetSeekResumeBuf = Math.min(seekVodCfg.avplayResumeSec, seekLikely4k ? 7 : 8);
                    if (typeof webapis.avplay.setBufferingParam === 'function') {
                        webapis.avplay.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', targetSeekResumeBuf);
                    }
                } catch (eSeekBuf) {}
                // Pause active decoder briefly before seekTo so Samsung AVPlay switches keyframes cleanly without UI stall
                var pausedBeforeSeek = false;
                try {
                    var avStateNow = typeof webapis.avplay.getState === 'function' ? webapis.avplay.getState() : '';
                    if (!isPaused && avStateNow === 'PLAYING' && typeof webapis.avplay.pause === 'function') {
                        webapis.avplay.pause();
                        pausedBeforeSeek = true;
                    }
                } catch (ePreSeekPause) {}
                vodSeekLoadingVisualTimer = setTimeout(function() {
                    vodSeekLoadingVisualTimer = null;
                    if (vodSeekInFlight && mySeekToken === vodSeekAttemptToken && currentPlayingItem) {
                        showVodLoadingVisual(formatOsdTitle(currentPlayingItem), 'Seeking to ' + formatTimeHMS(Math.floor(clampedMs / 1000)) + '...', 70);
                    }
                }, 220);
                var finishSafeAvPlaySeek = function(ok, errStatus) {
                    if (mySeekToken !== vodSeekAttemptToken) {
                        return;
                    }
                    vodSeekAttemptToken++;
                    vodSeekInFlight = false;
                    if (vodSeekWatchdogTimer) {
                        clearTimeout(vodSeekWatchdogTimer);
                        vodSeekWatchdogTimer = null;
                    }
                    if (vodSeekLoadingVisualTimer) {
                        clearTimeout(vodSeekLoadingVisualTimer);
                        vodSeekLoadingVisualTimer = null;
                    }
                    hideVodLoadingVisual();
                    if (pausedBeforeSeek && !isPaused) {
                        try {
                            var avStateAfter = typeof webapis.avplay.getState === 'function' ? webapis.avplay.getState() : '';
                            if (avStateAfter === 'PAUSED' || avStateAfter === 'READY') { webapis.avplay.play(); }
                        } catch (ePostSeekPlay) {}
                    }
                    if (ok && typeof restoreAvPlaySteadyVodBuffer === 'function') {
                        restoreAvPlaySteadyVodBuffer(isPlayingVod || isPlayingCatchup);
                    }
                    if (ok) {
                        vodCurrentMs = clampedMs;
                        if (vodProgressBar && vodDurationMs > 0) {
                            vodProgressBar.style.width = Math.min(100, Math.max(0, (vodCurrentMs / vodDurationMs) * 100)) + '%';
                        }
                        if (isPlayingVod && currentPlayingItem && currentPlayingItem.id && vodDurationMs > 0) {
                            saveResumeTime(currentPlayingItem.id, Math.floor(vodCurrentMs / 1000), Math.floor(vodDurationMs / 1000));
                        }
                        refreshVodTimelineExtras();
                        if (vodQueuedSeekMs !== null) {
                            var nextMs = vodQueuedSeekMs;
                            vodQueuedSeekMs = null;
                            executeSafeVodSeek(nextMs);
                        } else {
                            showOSD(formatOsdTitle(currentPlayingItem), isPaused ? 'PAUSED' : (isPlayingCatchup ? 'CATCH-UP' : 'PLAYING'));
                        }
                    } else if (vodQueuedSeekMs !== null) {
                        var queuedFallbackMs = vodQueuedSeekMs;
                        vodQueuedSeekMs = null;
                        executeSafeVodSeek(queuedFallbackMs);
                    } else if (errStatus) {
                        showOSD(formatOsdTitle(currentPlayingItem), errStatus);
                    }
                };
                vodSeekWatchdogTimer = setTimeout(function() {
                    finishSafeAvPlaySeek(false, '');
                }, 16000);
                webapis.avplay.seekTo(clampedMs, function() {
                    finishSafeAvPlaySeek(true, '');
                }, function() {
                    finishSafeAvPlaySeek(false, 'Seek Unsupported');
                });
            }
        } catch (ex) {
            vodSeekInFlight = false;
            vodQueuedSeekMs = null;
            if (vodSeekLoadingVisualTimer) {
                clearTimeout(vodSeekLoadingVisualTimer);
                vodSeekLoadingVisualTimer = null;
            }
            hideVodLoadingVisual();
        }
    }

    function commitPendingVodSeek() {
        if (seekDebounceTimer) {
            clearTimeout(seekDebounceTimer);
            seekDebounceTimer = null;
        }
        var finalMs = seekTargetMs;
        seekTargetMs = null;
        vodSeekStreakCount = 0;
        vodSeekLastDir = 0;
        vodSeekLastStepMs = 0;
        hideVodSeekOverlayUi();
        if (finalMs !== null && finalMs !== undefined) {
            executeSafeVodSeek(finalMs);
        }
        if (typeof scheduleOsdAutoHide === 'function' && osdBar && osdBar.classList && osdBar.classList.contains('visible')) { scheduleOsdAutoHide(); }
    }

    function cancelPendingVodSeek() {
        if (seekDebounceTimer) {
            clearTimeout(seekDebounceTimer);
            seekDebounceTimer = null;
        }
        seekTargetMs = null;
        vodSeekStreakCount = 0;
        vodSeekLastDir = 0;
        vodSeekLastStepMs = 0;
        vodSeekDragging = false;
        hideVodSeekOverlayUi();
        refreshVodTimelineExtras();
        showOSD(formatOsdTitle(currentPlayingItem), isPaused ? 'PAUSED' : (isPlayingCatchup ? 'CATCH-UP' : 'PLAYING'));
    }

    function scrubVodByOffset(deltaMs, opts) {
        if ((!isPlayingVod && !isPlayingCatchup) || vodDurationMs <= 0) {
            return;
        }
        var options = opts || {};
        var baseMs = seekTargetMs !== null ? seekTargetMs : vodCurrentMs;
        var maxTarget = vodDurationMs > 2000 ? (vodDurationMs - 2000) : vodDurationMs;
        seekTargetMs = Math.max(0, Math.min(maxTarget, baseMs + deltaMs));
        var stepBadgeMs = options.stepMs !== undefined ? options.stepMs : Math.abs(deltaMs);
        vodSeekLastStepMs = stepBadgeMs;
        renderVodSeekPreviewUi(seekTargetMs, stepBadgeMs, false);
        showOSD(formatOsdTitle(currentPlayingItem), options.statusLabel || 'SEEKING');
        if (seekDebounceTimer) {
            clearTimeout(seekDebounceTimer);
            seekDebounceTimer = null;
        }
        if (options.immediate) {
            commitPendingVodSeek();
            return;
        }
        var waitMs = typeof options.debounceMs === 'number' ? options.debounceMs : 750;
        seekDebounceTimer = setTimeout(function() {
            commitPendingVodSeek();
        }, waitMs);
    }

    function scrubVodAdaptive(direction, mode) {
        if ((!isPlayingVod && !isPlayingCatchup) || vodDurationMs <= 0) {
            return;
        }
        var dir = direction >= 0 ? 1 : -1;
        var now = Date.now();
        // Reset acceleration streak when reversing direction or after a >1.1s pause
        if (dir !== vodSeekLastDir || (now - vodSeekLastTapAt) > 1100 || seekTargetMs === null) {
            vodSeekStreakCount = 1;
        } else {
            vodSeekStreakCount++;
        }
        vodSeekLastDir = dir;
        vodSeekLastTapAt = now;
        var stepMs = computeAdaptiveVodSeekStep(vodSeekStreakCount, mode || 'dpad');
        scrubVodByOffset(dir * stepMs, {
            stepMs: stepMs,
            debounceMs: 750,
            statusLabel: (dir > 0 ? 'FWD ' : 'REW ') + formatVodSeekStepBadge(stepMs)
        });
    }

    function jumpVodToPercent(digit) {
        if ((!isPlayingVod && !isPlayingCatchup) || vodDurationMs <= 0) {
            return false;
        }
        var d = Number(digit);
        if (isNaN(d) || d < 0 || d > 9) {
            return false;
        }
        var pct = d * 10;
        var targetMs = Math.floor((pct / 100) * vodDurationMs);
        seekTargetMs = targetMs;
        renderVodSeekPreviewUi(targetMs, 0, false);
        showOSD(formatOsdTitle(currentPlayingItem), 'JUMP ' + pct + '%');
        commitPendingVodSeek();
        showToast('⏩ Jumped to ' + pct + '% (' + formatTimeHMS(targetMs / 1000) + ')');
        return true;
    }

    try {
        window.__vortixVodSeekHelpers = {
            computeAdaptiveVodSeekStep: computeAdaptiveVodSeekStep,
            formatVodSeekStepBadge: formatVodSeekStepBadge,
            computeVodSeekPreviewState: computeVodSeekPreviewState,
            scrubVodAdaptive: scrubVodAdaptive,
            scrubVodByOffset: scrubVodByOffset,
            commitPendingVodSeek: commitPendingVodSeek,
            cancelPendingVodSeek: cancelPendingVodSeek,
            jumpVodToPercent: jumpVodToPercent,
            getState: function() {
                return {
                    vodCurrentMs: vodCurrentMs,
                    vodDurationMs: vodDurationMs,
                    seekTargetMs: seekTargetMs,
                    streakCount: vodSeekStreakCount,
                    lastStepMs: vodSeekLastStepMs,
                    inFlight: vodSeekInFlight,
                    queuedSeekMs: vodQueuedSeekMs
                };
            }
        };
    } catch (eExposeVodSeek) {}

    function alignRectCoordToStep(val, step) {
        var n = Math.round(Number(val) || 0);
        var s = Number(step) > 1 ? Number(step) : 1;
        return Math.round(n / s) * s;
    }

    function resolveTargetAvPlayDisplayRect(opts) {
        var o = opts || {};
        var screenW = Number(o.screenW) > 0 ? Number(o.screenW) : 1920;
        var screenH = Number(o.screenH) > 0 ? Number(o.screenH) : 1080;
        if (o.epgMiniActive && o.epgBoxRect && Number(o.epgBoxRect.width) > 40 && Number(o.epgBoxRect.height) > 40) {
            return {
                x: Math.round(Number(o.epgBoxRect.left) || 0),
                y: Math.round(Number(o.epgBoxRect.top) || 0),
                width: Math.round(Number(o.epgBoxRect.width)),
                height: Math.round(Number(o.epgBoxRect.height)),
                mode: 'epg_mini'
            };
        }
        if (o.guidePipActive) {
            var scaleX = screenW / 1920;
            var scaleY = screenH / 1080;
            // Exact 16:9 hardware-aligned rect filling #col-info (x=1390..1920) cleanly to the left: (1400, 716, 512, 288)
            return {
                x: alignRectCoordToStep(1400 * scaleX, 8),
                y: alignRectCoordToStep(716 * scaleY, 4),
                width: Math.max(128, alignRectCoordToStep(512 * scaleX, 16)),
                height: Math.max(72, alignRectCoordToStep(288 * scaleY, 4)),
                mode: 'guide_pip'
            };
        }
        if (o.aspectMode && typeof resolveAspectFrameRect === 'function') {
            var framedRect = resolveAspectFrameRect(o.aspectMode, screenW, screenH);
            if (framedRect) { return framedRect; }
        }
        return { x: 0, y: 0, width: Math.round(screenW), height: Math.round(screenH), mode: 'fullscreen' };
    }

    function getAvPlayDisplayRectKey(rect) {
        if (!rect || typeof rect !== 'object') {
            return '';
        }
        return [
            String(rect.mode || 'fullscreen'),
            Math.round(Number(rect.x) || 0),
            Math.round(Number(rect.y) || 0),
            Math.round(Number(rect.width) || 1920),
            Math.round(Number(rect.height) || 1080)
        ].join(':');
    }

    function resolveAvPlayNativeDisplayMethod(targetRect) {
        var r = targetRect || { mode: 'fullscreen' };
        // Proven on Samsung Tizen 4K TVs (StremioK & xtivio-iptv):
        // Sub-rect PiP boxes MUST use PLAYER_DISPLAY_MODE_FULL_SCREEN set STRICTLY BEFORE
        // setDisplayRect(). PLAYER_DISPLAY_MODE_LETTER_BOX causes Samsung firmware to reset
        // or clip the hardware video plane to the fullscreen corner on 4K TVs.
        if (r.mode === 'guide_pip' || r.mode === 'epg_mini' || r.mode === 'aspect_framed') {
            return 'PLAYER_DISPLAY_MODE_FULL_SCREEN';
        }
        var aspectPref = (typeof currentAspect !== 'undefined' && currentAspect) ? currentAspect : 'PLAYER_DISPLAY_MODE_LETTER_BOX';
        // Samsung Tizen AVPlay only defines LETTER_BOX, FULL_SCREEN, and AUTO_ASPECT_RATIO.
        // Map Zoom / Crop & framed sub-rect ratios to official FULL_SCREEN so firmware never rejects an enum.
        if (aspectPref === 'PLAYER_DISPLAY_MODE_ZOOM' || aspectPref === 'PLAYER_DISPLAY_MODE_FULL_SCREEN' || aspectPref.indexOf('VORTIX_ASPECT_') === 0) {
            return 'PLAYER_DISPLAY_MODE_FULL_SCREEN';
        }
        if (aspectPref === 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO') {
            return 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO';
        }
        return 'PLAYER_DISPLAY_MODE_LETTER_BOX';
    }

    function setAvPlayDisplayMethodSafely(targetRect) {
        if (typeof webapis === 'undefined' || !webapis.avplay || typeof webapis.avplay.setDisplayMethod !== 'function') {
            return '';
        }
        var desiredMethod = resolveAvPlayNativeDisplayMethod(targetRect);
        try {
            webapis.avplay.setDisplayMethod(desiredMethod);
            return desiredMethod;
        } catch (eMethod1) {
            if (desiredMethod !== 'PLAYER_DISPLAY_MODE_FULL_SCREEN') {
                try {
                    webapis.avplay.setDisplayMethod('PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO');
                    return 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO';
                } catch (eAutoFallback) {
                    try {
                        webapis.avplay.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
                        return 'PLAYER_DISPLAY_MODE_LETTER_BOX';
                    } catch (eLbFallback) {}
                }
            }
        }
        return '';
    }

    function applyAvPlayElementBounds(targetRect, explicitEl) {
        var el = explicitEl || (typeof document !== 'undefined' ? document.getElementById('av-player') : null);
        if (!el) {
            return;
        }
        if (el.classList) {
            el.classList.remove('guide-mini-pip');
        }
        // Keep <object id="av-player"> locked at full 1920x1080 at all times so Samsung Tizen's
        // hardware video plane is scaled purely by webapis.avplay.setDisplayRect(x, y, w, h)
        // without CSS plugin-viewport clipping.
        if (typeof el.setAttribute === 'function') {
            try {
                el.setAttribute('width', '1920');
                el.setAttribute('height', '1080');
            } catch (eAttr) {}
        }
        if (!el.style) {
            return;
        }
        el.style.left = '0px';
        el.style.top = '0px';
        el.style.width = '1920px';
        el.style.height = '1080px';
    }

    function computeCurrentTargetAvPlayRect() {
        var cssWinW = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1920;
        var cssWinH = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 1080;
        var epgMiniPrefOn = true;
        try {
            if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
                epgMiniPrefOn = (localStorage.getItem('cfg_epg_mini_player') || 'on') !== 'off';
            }
        } catch (ePref) {}
        var hasPlaybackActive = Boolean(
            (activePlaybackBackend !== 'none' || avplayRectReopenInFlight) &&
            currentPlayingItem
        );
        var epgMiniOn = Boolean(
            epgModalOpen &&
            epgViewMode === 'grid' &&
            epgMiniPrefOn &&
            hasPlaybackActive
        );
        var isCurrentVodForRect = Boolean(
            (typeof isPlayingVod !== 'undefined' && isPlayingVod) ||
            (typeof isPlayingCatchup !== 'undefined' && isPlayingCatchup) ||
            (currentPlayingItem && (currentPlayingItem.isVod || currentPlayingItem.isEpisode || currentPlayingItem.isCatchup || currentPlayingItem.type === 'vod' || currentPlayingItem.type === 'series'))
        );
        var guidePipPermittedForRect = (typeof isGuideMiniPipAllowedForCurrentPlayback === 'function')
            ? isGuideMiniPipAllowedForCurrentPlayback(currentPlayingItem, isCurrentVodForRect)
            : Boolean(
                typeof isGuideMiniPipEnabled === 'function' &&
                isGuideMiniPipEnabled() &&
                !isCurrentVodForRect
            );
        var guidePipOn = Boolean(
            guidePipPermittedForRect &&
            uiVisible &&
            !settingsOpen &&
            !epgModalOpen &&
            !multiViewOpen &&
            hasPlaybackActive
        );
        var boxEl = (epgMiniOn && typeof document !== 'undefined') ? document.getElementById('epg-grid-preview-box') : null;
        var epgRect = null;
        if (boxEl && typeof boxEl.getBoundingClientRect === 'function') {
            try {
                var rawEpgRect = boxEl.getBoundingClientRect();
                if (rawEpgRect && rawEpgRect.width > 40 && rawEpgRect.height > 40) {
                    var normX = 1920 / (cssWinW > 0 ? cssWinW : 1920);
                    var normY = 1080 / (cssWinH > 0 ? cssWinH : 1080);
                    epgRect = {
                        left: rawEpgRect.left * normX,
                        top: rawEpgRect.top * normY,
                        width: rawEpgRect.width * normX,
                        height: rawEpgRect.height * normY
                    };
                }
            } catch (eBox) {}
        }
        return resolveTargetAvPlayDisplayRect({
            epgMiniActive: epgMiniOn,
            guidePipActive: guidePipOn,
            epgBoxRect: epgRect,
            aspectMode: (typeof currentAspect !== 'undefined' ? currentAspect : ''),
            screenW: 1920,
            screenH: 1080
        });
    }

    function isGuideMiniPipTransitionBlockingModalOpen() {
        return Boolean(
            (typeof settingsOpen !== 'undefined' && settingsOpen) || (typeof epgModalOpen !== 'undefined' && epgModalOpen) ||
            (typeof multiViewOpen !== 'undefined' && multiViewOpen) || (typeof trailerModalOpen !== 'undefined' && trailerModalOpen) ||
            (typeof vodDetailsModalOpen !== 'undefined' && vodDetailsModalOpen) || (typeof exitModalOpen !== 'undefined' && exitModalOpen) ||
            (typeof homeHubOpen !== 'undefined' && homeHubOpen) || (typeof dvrModalOpen !== 'undefined' && dvrModalOpen) ||
            (typeof catPrefixModalOpen !== 'undefined' && catPrefixModalOpen) || (typeof customGroupsOpen !== 'undefined' && customGroupsOpen) ||
            (typeof channelEditorOpen !== 'undefined' && channelEditorOpen) || (typeof keymapModalOpen !== 'undefined' && keymapModalOpen) ||
            (typeof syncCodeModalOpen !== 'undefined' && syncCodeModalOpen) || (typeof profilePickerOpen !== 'undefined' && profilePickerOpen) ||
            (typeof isAppExiting !== 'undefined' && isAppExiting)
        );
    }

    function captureCurrentAvPlaySeekMsForReopen() {
        if (!isPlayingVod && !isPlayingCatchup) {
            return 0;
        }
        var curMs = 0;
        try {
            if (typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.getCurrentTime === 'function') {
                curMs = Number(webapis.avplay.getCurrentTime()) || 0;
            }
        } catch (eCur) {}
        if (!(curMs > 0) && typeof vodCurrentMs === 'number' && vodCurrentMs > 0) {
            curMs = Number(vodCurrentMs) || 0;
        }
        return curMs > 1000 ? Math.floor(curMs) : 0;
    }

    function computeAvPlayRectReopenDebounceMs(item, streamUrl) {
        var likely4k = (typeof isLikely4kContent === 'function') ? Boolean(isLikely4kContent(item, streamUrl)) : false;
        return likely4k ? 260 : 20;
    }

    function computeAvPlay4kMiniPipStreamingProps(opts) {
        var o = opts || {};
        var isUdPanel = Boolean(o.isUdPanel);
        var isLikely4k = Boolean(o.isLikely4k);
        var isHls = Boolean(o.isHls);
        var isMiniPip = Boolean(o.isMiniPip);
        var isLegacyTizen4 = Boolean(o.isLegacyTizen4);
        var allow4kMode = isUdPanel && isLikely4k && (!isMiniPip || !isHls);
        if (isHls) {
            var hlsStartBitrate = isMiniPip ? 'STARTBITRATE=LOWEST' : 'STARTBITRATE=AVERAGE';
            var hlsAdaptiveInfo = (allow4kMode && !isLegacyTizen4) ?
                ('FIXED_MAX_RESOLUTION=3840X2160|' + hlsStartBitrate) :
                (!isLegacyTizen4 ? ('FIXED_MAX_RESOLUTION=1920X1080|' + hlsStartBitrate) : hlsStartBitrate);
            return {
                adaptiveInfo: hlsAdaptiveInfo,
                setMode4k: Boolean(allow4kMode && isLegacyTizen4),
                allow4kMode: allow4kMode
            };
        }
        if (allow4kMode) {
            return {
                adaptiveInfo: !isLegacyTizen4 ? 'FIXED_MAX_RESOLUTION=3840X2160' : '',
                setMode4k: Boolean(isLegacyTizen4),
                allow4kMode: true
            };
        }
        return {
            adaptiveInfo: '',
            setMode4k: false,
            allow4kMode: false
        };
    }

    function computeShakaMiniPipEffectiveMaxHeight(baseMaxHeight, isMiniPipActive) {
        var base = Number(baseMaxHeight);
        var hasFiniteBase = isFinite(base) && base > 0;
        if (isMiniPipActive) {
            return hasFiniteBase ? Math.min(base, 720) : 720;
        }
        return hasFiniteBase ? base : Infinity;
    }

    function syncShakaMiniPipAbrRestrictions(shouldPip) {
        if (typeof shakaInstance === 'undefined' || !shakaInstance || typeof shakaInstance.configure !== 'function') {
            shakaMiniPipAbrCapped = false;
            return false;
        }
        var targetPip = Boolean(shouldPip);
        if (targetPip === Boolean(shakaMiniPipAbrCapped)) {
            return false;
        }
        var baseH = (typeof shakaBaseMaxHeight === 'number' && shakaBaseMaxHeight > 0) ? shakaBaseMaxHeight : 1080;
        var nextH = computeShakaMiniPipEffectiveMaxHeight(baseH, targetPip);
        try {
            shakaInstance.configure({
                abr: {
                    enabled: targetPip ? true : (typeof shakaManualHeightPref === 'number' ? shakaManualHeightPref <= 0 : true),
                    restrictions: isFinite(nextH) ? { maxHeight: nextH } : {}
                }
            });
            shakaMiniPipAbrCapped = targetPip;
            return true;
        } catch (eShPipAbr) {
            return false;
        }
    }

    function scheduleAvPlayRectReopen() {
        clearAvPlayRectReopenTimer();
        if (activePlaybackBackend !== 'avplay' || !currentPlayingItem || !currentPlaybackRawUrl || isGuideMiniPipTransitionBlockingModalOpen()) {
            return false;
        }
        var scheduledSession = playSessionId;
        var scheduledItem = currentPlayingItem;
        var debounceMs = (typeof computeAvPlayRectReopenDebounceMs === 'function') ?
            computeAvPlayRectReopenDebounceMs(scheduledItem, currentPlaybackRawUrl) :
            20;
        avplayRectReopenTimer = setTimeout(function() {
            avplayRectReopenTimer = null;
            if (scheduledSession !== playSessionId || activePlaybackBackend !== 'avplay' ||
                !currentPlayingItem || currentPlayingItem !== scheduledItem || !currentPlaybackRawUrl ||
                isGuideMiniPipTransitionBlockingModalOpen()) {
                return;
            }
            var latestRect = computeCurrentTargetAvPlayRect();
            if (!avplayPreparedRectMode || latestRect.mode === avplayPreparedRectMode) {
                return;
            }
            if (latestRect.mode !== 'guide_pip' && avplayPreparedRectMode !== 'guide_pip') {
                return;
            }
            var resumeSeekMs = captureCurrentAvPlaySeekMsForReopen();
            if (resumeSeekMs > 0) {
                currentPlayingItem._pendingRectSeekMs = resumeSeekMs;
            }
            currentPlayingItem._isRectReopen = true;
            avplayRectReopenInFlight = true;
            playUrl(currentPlaybackRawUrl, currentPlayingItem, scheduledSession);
        }, debounceMs);
        return true;
    }

    function computeAvPlayVodResumePlan(opts) {
        var o = opts || {};
        var isVodOrCatchup = Boolean(o.isVodOrCatchup);
        var isFastRectReopen = Boolean(o.isFastRectReopen);
        var isLikely4k = Boolean(o.isLikely4k);
        var baseInit = Number(o.baseInitSec) || 4;
        var baseResume = Number(o.baseResumeSec) || 10;
        var rectSeekMs = Number(o.pendingRectSeekMs) > 1000 ? Math.floor(Number(o.pendingRectSeekMs)) : 0;
        var savedSec = Number(o.savedResumeSec) || 0;
        var forceZero = Boolean(o.forceStartFromZero);
        var resumeTargetMs = 0;
        if (rectSeekMs > 1000) {
            resumeTargetMs = rectSeekMs;
        } else if (isVodOrCatchup && !forceZero && savedSec > 15) {
            resumeTargetMs = Math.floor(savedSec * 1000);
        }
        var isResuming = Boolean(isVodOrCatchup && resumeTargetMs > 1000);
        var effectiveInitSec = baseInit;
        var effectiveResumeSec = baseResume;
        if (isResuming && !isFastRectReopen) {
            // Probe fast at 00:00:00 (2-3s) before READY seekTo, but keep a stable 8-10s post-seek cushion
            // so cold Range TCP slow-start never triggers 3-4 consecutive rebuffer stalls (steady-state restores baseResume).
            effectiveInitSec = Math.min(baseInit, isLikely4k ? 2 : 3);
            effectiveResumeSec = Math.min(baseResume, isLikely4k ? 8 : 10);
        }
        return {
            resumeTargetMs: resumeTargetMs,
            isResuming: isResuming,
            initBufSec: effectiveInitSec,
            resumeBufSec: effectiveResumeSec,
            steadyResumeBufSec: baseResume
        };
    }

    function triggerAsyncAvPlayResumeSeek(targetMs, item, activeSession, onDone) {
        var clampedMs = Math.max(0, Math.floor(Number(targetMs) || 0));
        if (clampedMs <= 0 || typeof webapis === 'undefined' || !webapis.avplay || typeof webapis.avplay.seekTo !== 'function') {
            if (typeof onDone === 'function') { onDone(false); }
            return false;
        }
        if (vodDurationMs > 15000 && clampedMs > (vodDurationMs - 5000)) {
            clampedMs = Math.max(0, vodDurationMs - 5000);
        }
        var settled = false;
        vodSeekInFlight = true;
        if (vodSeekWatchdogTimer) {
            clearTimeout(vodSeekWatchdogTimer);
            vodSeekWatchdogTimer = null;
        }
        function finishResumeSeek(ok) {
            if (settled) { return; }
            settled = true;
            vodSeekInFlight = false;
            if (vodSeekWatchdogTimer) {
                clearTimeout(vodSeekWatchdogTimer);
                vodSeekWatchdogTimer = null;
            }
            if (activeSession !== playSessionId) {
                if (typeof onDone === 'function') { onDone(false); }
                return;
            }
            if (ok) {
                vodCurrentMs = clampedMs;
                if (typeof vodSessionResumedFromMs !== 'undefined') {
                    vodSessionResumedFromMs = Math.max(vodSessionResumedFromMs || 0, clampedMs);
                }
                if (clampedMs >= 120000) {
                    if (item && item.id) {
                        skipIntroUsedForId = String(item.id);
                    }
                    if (typeof hideSkipIntroButton === 'function') {
                        hideSkipIntroButton();
                    }
                }
                if (!uiVisible) {
                    showOSD(formatOsdTitle(item), 'Resumed at ' + formatTimeHMS(Math.floor(clampedMs / 1000)));
                }
            }
            if (typeof onDone === 'function') { onDone(ok); }
        }
        vodSeekWatchdogTimer = setTimeout(function() {
            finishResumeSeek(false);
        }, 15000);
        try {
            // Always pass success & error callbacks so Samsung Tizen AVPlay runs seekTo asynchronously off the UI thread
            webapis.avplay.seekTo(clampedMs, function() {
                finishResumeSeek(true);
            }, function() {
                finishResumeSeek(false);
            });
            return true;
        } catch (eAsyncResSeek) {
            finishResumeSeek(false);
            return false;
        }
    }

    try {
        window.__vortixPipHelpers = {
            resolveTargetAvPlayDisplayRect: resolveTargetAvPlayDisplayRect,
            resolveShakaVideoZoomPlan: function(m, w, h, p) {
                return typeof resolveShakaVideoZoomPlan === 'function' ? resolveShakaVideoZoomPlan(m, w, h, p) : { stretch: false, zoom: false, overscan: false, scale: 1 };
            },
            resolveAvPlayNativeDisplayMethod: resolveAvPlayNativeDisplayMethod,
            setAvPlayDisplayMethodSafely: setAvPlayDisplayMethodSafely,
            getAvPlayDisplayRectKey: getAvPlayDisplayRectKey,
            applyAvPlayElementBounds: applyAvPlayElementBounds,
            computeCurrentTargetAvPlayRect: computeCurrentTargetAvPlayRect,
            computeAvPlayRectReopenDebounceMs: computeAvPlayRectReopenDebounceMs,
            computeAvPlay4kMiniPipStreamingProps: computeAvPlay4kMiniPipStreamingProps,
            computeShakaMiniPipEffectiveMaxHeight: computeShakaMiniPipEffectiveMaxHeight,
            syncShakaMiniPipAbrRestrictions: syncShakaMiniPipAbrRestrictions,
            scheduleAvPlayRectReopen: scheduleAvPlayRectReopen,
            computeAvPlayVodResumePlan: computeAvPlayVodResumePlan,
            applyAvPlayDisplayRect: function(overrideRect, isDeferredResync, opts) {
                return applyAvPlayDisplayRect(overrideRect, isDeferredResync, opts);
            }
        };
    } catch (eExposePip) {}

    function applyAvPlayDisplayRect(overrideRect, isDeferredResync, opts) {
        var o = opts || {};
        var targetRect = overrideRect || computeCurrentTargetAvPlayRect();
        var avEl = typeof document !== 'undefined' ? document.getElementById('av-player') : null;
        applyAvPlayElementBounds(null, avEl);

        if (typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.setDisplayRect === 'function') {
            var curAvState = 'READY';
            try {
                if (typeof webapis.avplay.getState === 'function') {
                    curAvState = String(webapis.avplay.getState() || 'NONE').toUpperCase();
                }
            } catch (eSt) {}
            if (curAvState === 'IDLE' || curAvState === 'READY' || curAvState === 'PLAYING' || curAvState === 'PAUSED') {
                var isOpaqueCoveringModalOpen = Boolean(
                    ((typeof settingsOpen !== 'undefined' && settingsOpen) || (typeof trailerModalOpen !== 'undefined' && trailerModalOpen) ||
                    (typeof vodDetailsModalOpen !== 'undefined' && vodDetailsModalOpen) || (typeof exitModalOpen !== 'undefined' && exitModalOpen) ||
                    (typeof homeHubOpen !== 'undefined' && homeHubOpen) || (typeof dvrModalOpen !== 'undefined' && dvrModalOpen) ||
                    (typeof catPrefixModalOpen !== 'undefined' && catPrefixModalOpen) || (typeof customGroupsOpen !== 'undefined' && customGroupsOpen) ||
                    (typeof channelEditorOpen !== 'undefined' && channelEditorOpen) || (typeof keymapModalOpen !== 'undefined' && keymapModalOpen) ||
                    (typeof syncCodeModalOpen !== 'undefined' && syncCodeModalOpen) || (typeof profilePickerOpen !== 'undefined' && profilePickerOpen)) &&
                    !(typeof epgModalOpen !== 'undefined' && epgModalOpen) && !(typeof multiViewOpen !== 'undefined' && multiViewOpen)
                );
                // Never corrupt an active Mini-PiP hardware scaler surface to fullscreen+LETTER_BOX
                // behind an opaque modal like Settings (which blocks IDLE reopen); returning to Live TV
                // would otherwise inherit a stale fullscreen+LETTER_BOX surface and crop Mini-Picture.
                if (isOpaqueCoveringModalOpen && !overrideRect && !o.preparingSession &&
                    (curAvState === 'PLAYING' || curAvState === 'PAUSED') &&
                    avplayPreparedRectMode === 'guide_pip' && targetRect.mode === 'fullscreen') {
                    if (typeof clearAvPlayDisplayRectSyncTimer === 'function') {
                        clearAvPlayDisplayRectSyncTimer();
                    }
                    return targetRect;
                }
                var nextRectKey = getAvPlayDisplayRectKey(targetRect);
                var appliedNativeMode = (typeof avplayAppliedNativeMode !== 'undefined') ? avplayAppliedNativeMode : '';
                var lastAppliedKey = (typeof avplayLastAppliedRectKey !== 'undefined') ? avplayLastAppliedRectKey : '';
                var nativeModeMatchesTarget = Boolean(!appliedNativeMode || appliedNativeMode === targetRect.mode);
                var samePreparedModeWhilePlaying = Boolean(
                    (curAvState === 'PLAYING' || curAvState === 'PAUSED') &&
                    avplayPreparedRectMode &&
                    targetRect.mode === avplayPreparedRectMode &&
                    nativeModeMatchesTarget
                );
                if (typeof clearAvPlayRectReopenTimer === 'function') {
                    clearAvPlayRectReopenTimer();
                }
                // Avoid redundant PLAYING setDisplayRect calls during callback resyncs (onbufferingcomplete)
                // when the exact Mini-PiP rect is already applied, preventing AVPlay scaler flushes/buffering.
                if (o.rectOnly && !o.forceRect && samePreparedModeWhilePlaying && lastAppliedKey && lastAppliedKey === nextRectKey) {
                    return targetRect;
                }
                var shouldSetMethodFirst = Boolean(
                    !o.rectOnly &&
                    (o.forceDisplayMethod || !samePreparedModeWhilePlaying)
                );
                var applyNativeRectAndMethod = function() {
                    if (shouldSetMethodFirst) {
                        var appliedMethod = setAvPlayDisplayMethodSafely(targetRect);
                        if (!appliedMethod && typeof webapis.avplay.setDisplayMethod === 'function') {
                            throw new Error('AVPLAY_DISPLAY_METHOD_REJECTED');
                        }
                    }
                    webapis.avplay.setDisplayRect(targetRect.x, targetRect.y, targetRect.width, targetRect.height);
                    if (typeof avplayAppliedNativeMode !== 'undefined') {
                        avplayAppliedNativeMode = targetRect.mode;
                    }
                    if (typeof avplayLastAppliedRectKey !== 'undefined') {
                        avplayLastAppliedRectKey = nextRectKey;
                    }
                };
                var appliedCleanly = false;
                try {
                    applyNativeRectAndMethod();
                    appliedCleanly = true;
                } catch (ex) {
                    if (curAvState === 'PLAYING' && typeof webapis.avplay.pause === 'function' && typeof webapis.avplay.play === 'function') {
                        try {
                            webapis.avplay.pause();
                            applyNativeRectAndMethod();
                            webapis.avplay.play();
                            appliedCleanly = true;
                        } catch (exPauseRetry) {}
                    }
                }
                // Keep the live AVPlay stream running continuously across fullscreen <-> guide_pip
                // transitions without closing/reopening the session (avoids ~3s live-edge rewind).
                if (appliedCleanly || o.preparingSession || curAvState === 'IDLE' || curAvState === 'READY') {
                    avplayPreparedRectKey = nextRectKey;
                    avplayPreparedRectMode = targetRect.mode;
                }
            }
        }
        if (!overrideRect && !isDeferredResync && !o.preparingSession && !o.rectOnly && typeof clearAvPlayDisplayRectSyncTimer === 'function') {
            clearAvPlayDisplayRectSyncTimer();
            if (targetRect.mode === 'guide_pip' || targetRect.mode === 'epg_mini') {
                avplayDisplayRectSyncTimer = setTimeout(function() {
                    avplayDisplayRectSyncTimer = null;
                    if (activePlaybackBackend === 'avplay' && currentPlayingItem) {
                        applyAvPlayDisplayRect(null, true, { skipReopen: true, rectOnly: true, forceRect: true });
                    }
                }, 150);
            }
        }
        return targetRect;
    }

    function updateOsdStreamTelemetry() {
        if (!osdTechBadgesEl) {
            return;
        }
        var badges = [];
        var telCtx = {
            title: currentPlayingItem ? String(currentPlayingItem.name || '') : '',
            isBuffering: (typeof isStreamActivelyBuffering === 'function') ? isStreamActivelyBuffering(-1) : false
        };
        if (activePlaybackBackend === 'shaka' && shakaInstance) {
            try {
                var sVariants = shakaInstance.getVariantTracks ? shakaInstance.getVariantTracks() : [];
                var activeVar = null;
                for (var sv = 0; sv < sVariants.length; sv++) {
                    if (sVariants[sv] && sVariants[sv].active) {
                        activeVar = sVariants[sv];
                        break;
                    }
                }
                if (activeVar) {
                    var sh = Number(activeVar.height || 0);
                    var sw = Number(activeVar.width || 0);
                    if (sh > 0) shakaLastActiveHeight = sh;
                    telCtx.width = sw;
                    telCtx.height = sh;
                    if (activeVar.videoCodec) telCtx.videoCodec = String(activeVar.videoCodec);
                    if (activeVar.audioCodec) telCtx.audioCodec = String(activeVar.audioCodec);
                    if (activeVar.channelsCount) telCtx.audioChannels = Number(activeVar.channelsCount);
                    if (activeVar.hdr) telCtx.hdr = String(activeVar.hdr);
                    if (activeVar.frameRate) telCtx.fps = Number(activeVar.frameRate);
                    if (activeVar.bandwidth) telCtx.bitrateBps = Number(activeVar.bandwidth);
                }
                var shSt = (typeof shakaInstance.getStats === 'function') ? shakaInstance.getStats() : null;
                if (shSt) {
                    if (shSt.streamBandwidth > 0) telCtx.bitrateBps = Number(shSt.streamBandwidth);
                    if (typeof shSt.droppedFrames === 'number') telCtx.droppedFrames = shSt.droppedFrames;
                }
                if (shakaVideoEl && shakaVideoEl.buffered && shakaVideoEl.buffered.length > 0) {
                    telCtx.bufferSec = Math.max(0, shakaVideoEl.buffered.end(shakaVideoEl.buffered.length - 1) - (shakaVideoEl.currentTime || 0));
                    if (typeof isStreamActivelyBuffering === 'function') telCtx.isBuffering = isStreamActivelyBuffering(telCtx.bufferSec);
                }
            } catch (eShTelemetry) {}
            var shakaUrlLower = String(currentPlaybackRawUrl || '').toLowerCase();
            var isShakaHlsBadge = /\.m3u8(?:$|[?#])/.test(shakaUrlLower) ||
                /[?&](?:output|type|extension)=m3u8(?:&|$)/.test(shakaUrlLower) ||
                Boolean(currentPlayingItem && (currentPlayingItem.manifestType === 'hls' || currentPlayingItem.mimeType === 'application/vnd.apple.mpegurl'));
            telCtx.protocol = isShakaHlsBadge ? 'HLS' : 'MPEG-DASH';
            if (currentPlayingItem && currentPlayingItem.drmType) {
                telCtx.drmType = String(currentPlayingItem.drmType);
            }
        }
        try {
            if (activePlaybackBackend !== 'shaka' && isAvPlayStateReadyOrPlaying() && webapis.avplay.getCurrentStreamInfo) {
                var streams = webapis.avplay.getCurrentStreamInfo() || [];
                for (var i = 0; i < streams.length; i++) {
                    var s = streams[i];
                    if (!s || !s.extra_info) continue;
                    var info = typeof s.extra_info === 'object' ? s.extra_info : JSON.parse(s.extra_info);
                    var sType = String(s.type || '').toUpperCase();
                    if (sType === 'VIDEO') {
                        telCtx.width = Number(info.Width || info.width || telCtx.width || 0);
                        telCtx.height = Number(info.Height || info.height || telCtx.height || 0);
                        var vCodec = String(info.fourCC || info.codec || '').trim();
                        if (vCodec) telCtx.videoCodec = vCodec;
                        var avFps = Number(info.Frame_rate || info.frame_rate || info.framerate || info.fps || 0);
                        if (avFps >= 23 && avFps <= 120) telCtx.fps = avFps;
                        var avBps = Number(info.Bit_rate || info.bit_rate || info.bitrate || 0);
                        if (avBps >= 150000) telCtx.bitrateBps = avBps;
                        if (info.hdr || info.HDR || info.color_transfer) {
                            telCtx.hdr = String(info.hdr || info.HDR || info.color_transfer);
                        }
                    } else if (sType === 'AUDIO') {
                        var avACodec = String(info.fourCC || info.codec || info.audio_type || '').trim();
                        if (avACodec && !telCtx.audioCodec) telCtx.audioCodec = avACodec;
                        var avACh = Number(info.channels || info.Channels || info.channel_count || 0);
                        if (avACh > 0 && !telCtx.audioChannels) telCtx.audioChannels = avACh;
                    }
                }
                if (typeof applyResolvedAvPlayTelemetryToCtx === 'function') { applyResolvedAvPlayTelemetryToCtx(telCtx); }
            }
        } catch (ex) {}
        if (audioTracks.length > 0 && audioTracks[audioIdx]) {
            try {
                var aInfo = parseTrackExtraInfo(audioTracks[audioIdx]);
                var aCodec = sanitizeTrackStr(getExtraField(aInfo, ['fourcc', 'codec', 'audio_type']));
                var aCh = Number(getExtraField(aInfo, ['channels', 'channel_count']) || 0);
                var aLangObj = resolveTrackLanguageInfo(extractTrackLangCode(audioTracks[audioIdx]));
                if (aCodec) telCtx.audioCodec = aCodec;
                if (aCh > 0) telCtx.audioChannels = aCh;
                if (aLangObj && aLangObj.code) telCtx.audioLang = aLangObj.code;
            } catch (ex2) {}
        }
        if (subtitlesEnabled && textIdx >= 0 && textTracks[textIdx]) {
            try {
                var sLangObj = resolveTrackLanguageInfo(extractTrackLangCode(textTracks[textIdx]));
                if (sLangObj && sLangObj.code) {
                    telCtx.subLang = sLangObj.code;
                } else if (sLangObj && sLangObj.name) {
                    telCtx.subLang = sLangObj.name.slice(0, 10);
                }
            } catch (exSubBadge) {}
        }
        telCtx.includeHealth = Boolean(activePlaybackBackend !== 'none' && currentPlayingItem);
        if (typeof buildOsdQualityBadges === 'function') {
            badges = buildOsdQualityBadges(telCtx);
        }
        if ((isPlayingVod || isPlayingCatchup) && currentPlaybackSpeed !== 1) {
            badges.push({ text: tr('osd_speed_badge', { speed: currentPlaybackSpeed }, currentPlaybackSpeed + 'x SPEED'), uhd: false, kind: '' });
        }
        if (isPlayingVod && currentPlayingItem && currentPlayingItem.isEpisode && bingeSessionState && bingeSessionState.count >= 2) {
            badges.push({ text: 'BINGE · ' + tr('osd_binge_ep', { n: bingeSessionState.count }, 'Ep ' + bingeSessionState.count), uhd: true, kind: 'uhd' });
        }
        var badgeSigParts = [];
        for (var bs = 0; bs < badges.length; bs++) {
            badgeSigParts.push(badges[bs].text + ':' + (badges[bs].kind || (badges[bs].uhd ? 'uhd' : (badges[bs].drm ? 'drm' : ''))));
        }
        var nextTelemetrySig = badgeSigParts.join('|');
        if (osdTechBadgesEl._lastTelemetrySig === nextTelemetrySig) {
            return;
        }
        osdTechBadgesEl._lastTelemetrySig = nextTelemetrySig;
        osdTechBadgesEl.innerHTML = '';
        for (var b = 0; b < badges.length; b++) {
            var span = document.createElement('span');
            var bKind = badges[b].kind || (badges[b].uhd ? 'uhd' : (badges[b].drm ? 'drm' : ''));
            span.className = 'osd-tech-pill' + (bKind ? (' ' + bKind) : '');
            span.textContent = badges[b].text;
            osdTechBadgesEl.appendChild(span);
        }
        if (typeof refreshStatsHudIfVisible === 'function') {
            refreshStatsHudIfVisible();
        }
    }

    function formatAvPlayHttpHeaderString(headersObj) {
        if (!headersObj || typeof headersObj !== 'object') {
            return '';
        }
        var lines = [];
        var keys = Object.keys(headersObj);
        for (var i = 0; i < keys.length; i++) {
            var k = String(keys[i] || '').trim();
            var v = String(headersObj[k] || '').trim();
            if (k && v) {
                lines.push(k + ': ' + v);
            }
        }
        return lines.join('\n');
    }
