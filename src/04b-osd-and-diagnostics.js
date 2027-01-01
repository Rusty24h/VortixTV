    // Feature 4: Pure Automatic Backup-Link Failover selector
    function selectNextBackupStreamLink(item, triedIndicesMap, failedUrl) {
        if (!item || !Array.isArray(item.cmds) || item.cmds.length <= 1) {
            return null;
        }
        var tried = triedIndicesMap || {};
        var total = item.cmds.length;
        var curIdx = ((Number(item._cmdIdx) || 0) % total + total) % total;
        var normFailed = String(failedUrl || '').trim();
        for (var offset = 1; offset < total; offset++) {
            var candIdx = (curIdx + offset) % total;
            if (tried[String(candIdx)]) {
                continue;
            }
            var rawEntry = item.cmds[candIdx];
            var cmdStr = '';
            var qualTag = '';
            if (rawEntry && typeof rawEntry === 'object') {
                cmdStr = String(rawEntry.cmd || rawEntry.url || '').trim();
                qualTag = String(rawEntry.quality || rawEntry.label || '').trim();
            } else {
                cmdStr = String(rawEntry || '').trim();
            }
            if (!cmdStr) {
                continue;
            }
            if (normFailed && cmdStr === normFailed) {
                continue;
            }
            if (!qualTag) {
                var qMatch = cmdStr.match(/(?:^|[^a-z0-9])(4K|UHD|FHD|1080P|HD|720P|SD|HEVC)(?:$|[^a-z0-9])/i);
                qualTag = qMatch ? qMatch[1].toUpperCase() : ('Link ' + (candIdx + 1));
            }
            return {
                index: candIdx,
                cmd: cmdStr,
                label: qualTag,
                linkNumber: candIdx + 1,
                totalLinks: total
            };
        }
        return null;
    }

    // Feature 5: Pure Live TV Catch-Up "Restart Program" resolver
    function channelSupportsCatchup(channel) {
        if (!channel) { return false; }
        var chOvr = (typeof getChannelOverride === 'function') ? getChannelOverride(channel) : null;
        if (chOvr && chOvr.catchupType && chOvr.catchupType !== 'auto' && chOvr.catchupType !== 'none') {
            return true;
        }
        return Boolean(
            Number(channel.archive) === 1 ||
            Number(channel.tv_archive) === 1 ||
            Number(channel.archiveDuration) > 0 ||
            Number(channel.tv_archive_duration) > 0 ||
            channel.catchup ||
            channel.catchupSource
        );
    }
    function resolveLiveChannelRestartProgram(channel, nowSec, epgList) {
        if (!channel || !channelSupportsCatchup(channel)) {
            return null;
        }
        var now = Number(nowSec) || Math.floor(Date.now() / 1000);
        var fmtHM = (typeof formatDisplayClockHM === 'function') ? formatDisplayClockHM : function(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); };
        if (Array.isArray(epgList) && epgList.length > 0) {
            for (var i = 0; i < epgList.length; i++) {
                var p = epgList[i];
                if (!p) { continue; }
                var st = Number(p.start_timestamp || p.startTs || 0);
                var en = Number(p.stop_timestamp || p.endTs || 0);
                if (st > 0 && st <= now && (en <= 0 || en > now)) {
                    return {
                        name: p.name || p.title || (channel.name + ' (Current Program)'),
                        descr: p.descr || p.description || '',
                        start_timestamp: st,
                        stop_timestamp: en > st ? en : (st + 3600),
                        timeLabel: p.timeLabel || fmtHM(st * 1000)
                    };
                }
            }
        }
        var fallbackStart = now - 1800;
        return {
            name: (channel.name || 'Live Channel') + ' (Last 30m)',
            descr: 'Catch-up instant restart',
            start_timestamp: fallbackStart,
            stop_timestamp: now + 1800,
            timeLabel: fmtHM(fallbackStart * 1000)
        };
    }
    function restartCurrentLiveProgram() {
        if (!currentPlayingItem || isPlayingVod || isPlayingCatchup) {
            return false;
        }
        var epgPool = [];
        try {
            var cached = shortEpgCache[String(currentPlayingItem.id)];
            if (Array.isArray(cached) && cached.length > 0) {
                epgPool = cached;
            }
        } catch (eEp) {}
        if (epgPool.length === 0 && typeof lookupXmltvChannelPrograms === 'function' && typeof api !== 'undefined' && api && api.xmltvCatalog) {
            try {
                var xProgs = lookupXmltvChannelPrograms(api.xmltvCatalog, currentPlayingItem, false);
                if (Array.isArray(xProgs) && xProgs.length > 0) {
                    epgPool = xProgs;
                }
            } catch (eXp) {}
        }
        var targetProg = resolveLiveChannelRestartProgram(currentPlayingItem, Math.floor(Date.now() / 1000), epgPool);
        if (!targetProg) {
            showToast('Catch-Up archive is not enabled on this channel');
            return false;
        }
        exitOsdControlFocus();
        showToast('⏮ Restarting: ' + targetProg.name);
        playCatchupProgram(currentPlayingItem, targetProg);
        return true;
    }

    // Feature 1: D-Pad Navigable Fullscreen OSD Controls (Samsung One Remote)
    var lastOsdQaSig = '';
    function syncOsdQuickActionsVisibility() {
        if (!osdQuickActionsEl) { return; }
        var isVodMode = Boolean(isPlayingVod || isPlayingCatchup);
        var canRestart = Boolean(!isVodMode && currentPlayingItem && channelSupportsCatchup(currentPlayingItem));
        var hasSeriesEps = Boolean(isPlayingVod && currentPlayingItem && currentPlayingItem.isEpisode && (
            (Array.isArray(playingEpisodeList) && playingEpisodeList.length > 1) ||
            (Array.isArray(activeSeriesPlaylist) && activeSeriesPlaylist.length > 1) ||
            (currentPlayingItem.parentSeries && Array.isArray(currentPlayingItem.parentSeries.seasons) && currentPlayingItem.parentSeries.seasons.length > 0)
        ));
        var isEpPlaying = Boolean(isPlayingVod && currentPlayingItem && currentPlayingItem.isEpisode);
        var effSkipSec = isEpPlaying ? getEffectiveSeriesIntroSkipSec(currentPlayingItem, vodDurationMs) : 0;
        var nextQaSig = [
            isVodMode ? 1 : 0,
            canRestart ? 1 : 0,
            hasSeriesEps ? 1 : 0,
            currentPlaybackSpeed,
            currentAspect,
            sleepTimerMinutes,
            isEpPlaying ? 1 : 0,
            effSkipSec
        ].join('|');
        if (nextQaSig === lastOsdQaSig) {
            return;
        }
        lastOsdQaSig = nextQaSig;
        function setOsdQaLabel(btn, text) {
            if (!btn) { return; }
            var lbl = btn.querySelector ? btn.querySelector('.osd-qa-lbl') : null;
            if (lbl) {
                lbl.textContent = text;
            } else {
                btn.textContent = text;
            }
        }
        if (btnOsdRestartEl) { btnOsdRestartEl.style.display = canRestart ? 'inline-flex' : 'none'; }
        if (btnOsdEpisodesEl) { btnOsdEpisodesEl.style.display = hasSeriesEps ? 'inline-flex' : 'none'; }
        if (btnOsdSpeedEl) {
            btnOsdSpeedEl.style.display = isVodMode ? 'inline-flex' : 'none';
            setOsdQaLabel(btnOsdSpeedEl, ((typeof tr === 'function') ? tr('osd_qa_speed', null, 'Speed') : 'Speed') + ' ' + currentPlaybackSpeed + 'x');
        }
        if (btnOsdAspectEl) {
            var aspShort = (typeof getAspectRatioOsdShortLabel === 'function')
                ? getAspectRatioOsdShortLabel(currentAspect)
                : ((typeof tr === 'function')
                    ? tr(currentAspect === 'PLAYER_DISPLAY_MODE_FULL_SCREEN' ? 'osd_aspect_fill' : (currentAspect === 'PLAYER_DISPLAY_MODE_ZOOM' ? 'osd_aspect_zoom' : 'osd_aspect_fit'), null, currentAspect === 'PLAYER_DISPLAY_MODE_FULL_SCREEN' ? 'Fill' : (currentAspect === 'PLAYER_DISPLAY_MODE_ZOOM' ? 'Zoom' : 'Fit'))
                    : 'Fit');
            setOsdQaLabel(btnOsdAspectEl, aspShort);
        }
        if (btnOsdSleepEl) {
            setOsdQaLabel(btnOsdSleepEl, sleepTimerMinutes > 0 ? (sleepTimerMinutes + 'm') : ((typeof tr === 'function') ? tr('osd_qa_sleep', null, 'Sleep') : 'Sleep'));
        }
        if (btnOsdIntroSkipEl) {
            btnOsdIntroSkipEl.style.display = isEpPlaying ? 'inline-flex' : 'none';
            if (isEpPlaying) {
                setOsdQaLabel(btnOsdIntroSkipEl, (typeof tr === 'function') ? tr('osd_qa_intro_sec', { sec: effSkipSec }, 'Intro: ' + effSkipSec + 's') : ('Intro: ' + effSkipSec + 's'));
            }
        }
    }
    function getVisibleOsdRows() {
        var rows = [];
        var isVodMode = Boolean(isPlayingVod || isPlayingCatchup);
        function collectButtons(container, selector) {
            var out = [];
            if (!container) { return out; }
            var btns = container.querySelectorAll(selector || 'button');
            for (var i = 0; i < btns.length; i++) {
                if (btns[i] && btns[i].style.display !== 'none') {
                    out.push(btns[i]);
                }
            }
            return out;
        }
        if (isVodMode) {
            var seekBtns = collectButtons(document.getElementById('vod-seek-controls'), 'button');
            if (seekBtns.length > 0) { rows.push({ key: 'seek', btns: seekBtns }); }
        } else {
            var tsBar = document.getElementById('osd-timeshift-bar');
            if (tsBar && tsBar.style.display !== 'none') {
                var tsBtns = collectButtons(tsBar, 'button');
                if (tsBtns.length > 0) { rows.push({ key: 'timeshift', btns: tsBtns }); }
            }
        }
        var qaBtns = collectButtons(osdQuickActionsEl, 'button');
        if (qaBtns.length > 0) { rows.push({ key: 'qa', btns: qaBtns }); }
        if (!isVodMode) {
            var recStrip = document.getElementById('osd-recent-strip');
            if (recStrip && recStrip.classList && recStrip.classList.contains('visible')) {
                var recBtns = collectButtons(recStrip, '.osd-recent-chip');
                if (recBtns.length > 0) { rows.push({ key: 'recent', btns: recBtns }); }
            }
        }
        return rows;
    }
    function getVisibleOsdRowButtons(rowIdx) {
        var rows = getVisibleOsdRows();
        if (rowIdx >= 0 && rowIdx < rows.length) {
            return rows[rowIdx].btns;
        }
        return [];
    }
    function clearOsdControlFocusVisuals() {
        if (!osdBar) { return; }
        var focused = osdBar.querySelectorAll('.osd-ctrl-focus');
        for (var i = 0; i < focused.length; i++) {
            focused[i].classList.remove('osd-ctrl-focus');
        }
    }
    function applyOsdControlFocusVisuals() {
        clearOsdControlFocusVisuals();
        if (!osdControlsFocused) { return; }
        var rows = getVisibleOsdRows();
        if (rows.length === 0) {
            osdControlsFocused = false;
            return;
        }
        if (osdFocusRow < 0) { osdFocusRow = 0; }
        if (osdFocusRow >= rows.length) { osdFocusRow = rows.length - 1; }
        var btns = rows[osdFocusRow].btns;
        if (osdFocusCol < 0) { osdFocusCol = 0; }
        if (osdFocusCol >= btns.length) { osdFocusCol = btns.length - 1; }
        btns[osdFocusCol].classList.add('osd-ctrl-focus');
    }
    function enterOsdControlFocus(preferredRow) {
        if (!currentPlayingItem || uiVisible) { return false; }
        syncOsdQuickActionsVisibility();
        var isVodMode = Boolean(isPlayingVod || isPlayingCatchup);
        var rows = getVisibleOsdRows();
        if (rows.length === 0) { return false; }
        osdControlsFocused = true;
        if (preferredRow !== undefined && preferredRow >= 0 && preferredRow < rows.length) {
            osdFocusRow = preferredRow;
        } else if (isVodMode) {
            osdFocusRow = 0;
        } else {
            osdFocusRow = 0;
            for (var r = 0; r < rows.length; r++) {
                if (rows[r].key === 'qa') {
                    osdFocusRow = r;
                    break;
                }
            }
        }
        var btns = rows[osdFocusRow].btns;
        osdFocusCol = (rows[osdFocusRow].key === 'seek' && btns.length >= 4) ? 3 : 0;
        showOSD(formatOsdTitle(currentPlayingItem), isPaused ? 'PAUSED' : (isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'PLAYING' : 'LIVE')));
        applyOsdControlFocusVisuals();
        return true;
    }
    function exitOsdControlFocus(hideOsdNow) {
        osdControlsFocused = false;
        clearOsdControlFocusVisuals();
        if (hideOsdNow && osdBar && osdBar.classList) {
            osdBar.classList.remove('visible');
            if (osdTimeout) { clearTimeout(osdTimeout); osdTimeout = null; }
        }
    }
    function navigateOsdControls(dir) {
        if (!osdControlsFocused) { return false; }
        var rows = getVisibleOsdRows();
        if (rows.length === 0) {
            exitOsdControlFocus(false);
            return false;
        }
        if (dir === 'left' || dir === 'right') {
            var btns = getVisibleOsdRowButtons(osdFocusRow);
            if (btns.length > 0) {
                osdFocusCol = (osdFocusCol + (dir === 'right' ? 1 : -1) + btns.length) % btns.length;
                applyOsdControlFocusVisuals();
            }
            scheduleOsdAutoHide();
            return true;
        }
        if (dir === 'down') {
            if (osdFocusRow < rows.length - 1) {
                osdFocusRow++;
                osdFocusCol = Math.min(osdFocusCol, Math.max(0, rows[osdFocusRow].btns.length - 1));
                applyOsdControlFocusVisuals();
            }
            scheduleOsdAutoHide();
            return true;
        }
        if (dir === 'up') {
            if (osdFocusRow > 0) {
                osdFocusRow--;
                osdFocusCol = (rows[osdFocusRow].key === 'seek' && rows[osdFocusRow].btns.length >= 4) ? 3 : Math.min(osdFocusCol, Math.max(0, rows[osdFocusRow].btns.length - 1));
                applyOsdControlFocusVisuals();
                scheduleOsdAutoHide();
            } else {
                exitOsdControlFocus(false);
                scheduleOsdAutoHide();
            }
            return true;
        }
        return false;
    }
    function triggerOsdQuickAction(actionName) {
        if (actionName === 'restart') {
            restartCurrentLiveProgram();
        } else if (actionName === 'episodes') {
            openEpisodesDrawer();
        } else if (actionName === 'tracks') {
            exitOsdControlFocus();
            openTracksModal('audio');
        } else if (actionName === 'speed') {
            cyclePlaybackSpeed();
            applyOsdControlFocusVisuals();
        } else if (actionName === 'aspect') {
            toggleAspectRatio();
            syncOsdQuickActionsVisibility();
            applyOsdControlFocusVisuals();
        } else if (actionName === 'sleep') {
            cycleSleepTimer();
            syncOsdQuickActionsVisibility();
            applyOsdControlFocusVisuals();
        } else if (actionName === 'intro_skip') {
            cycleCurrentSeriesIntroSkip();
            applyOsdControlFocusVisuals();
        } else if (actionName === 'stats') {
            if (typeof toggleStatsHud === 'function') {
                toggleStatsHud();
            }
        } else if (actionName === 'ambient') {
            if (typeof toggleAmbientScreensaver === 'function') {
                exitOsdControlFocus(true);
                toggleAmbientScreensaver({ manual: true });
            }
        }
    }
    function activateFocusedOsdControl() {
        if (!osdControlsFocused) { return false; }
        var btns = getVisibleOsdRowButtons(osdFocusRow);
        var btn = btns[osdFocusCol];
        if (!btn) { return false; }
        var action = btn.getAttribute('data-osd-action');
        if (action) {
            triggerOsdQuickAction(action);
            return true;
        }
        if (btn.id === 'btn-vod-playpause') {
            togglePlayPause();
            applyOsdControlFocusVisuals();
            scheduleOsdAutoHide();
            return true;
        }
        var seekMsAttr = btn.getAttribute('data-seek-ms');
        if (seekMsAttr) {
            var delta = Number(seekMsAttr) || 0;
            if (delta !== 0 && (isPlayingVod || isPlayingCatchup) && vodDurationMs > 0) {
                if (typeof scrubVodByOffset === 'function') {
                    scrubVodByOffset(delta, {
                        stepMs: Math.abs(delta),
                        debounceMs: 380,
                        statusLabel: (delta > 0 ? '+' : '') + Math.round(delta / 1000) + 's'
                    });
                } else {
                    var target = Math.max(0, Math.min(vodDurationMs > 2000 ? (vodDurationMs - 2000) : vodDurationMs, vodCurrentMs + delta));
                    executeSafeVodSeek(target);
                }
            }
            applyOsdControlFocusVisuals();
            scheduleOsdAutoHide();
            return true;
        }
        if (btn.classList && btn.classList.contains('osd-recent-chip')) {
            exitOsdControlFocus(false);
            if (typeof btn.click === 'function') { btn.click(); }
            return true;
        }
        if (typeof btn.click === 'function') {
            btn.click();
            applyOsdControlFocusVisuals();
            scheduleOsdAutoHide();
            return true;
        }
        return false;
    }

    // Feature 7: Built-In Connection & Server Speed Diagnostics
    function evaluateNetworkDiagnostics(latencyMs, speedMbps) {
        var lat = (latencyMs !== null && latencyMs !== undefined && isFinite(Number(latencyMs))) ? Math.max(0, Math.round(Number(latencyMs))) : null;
        var spd = (speedMbps !== null && speedMbps !== undefined && isFinite(Number(speedMbps))) ? Math.max(0, Math.round(Number(speedMbps) * 10) / 10) : null;
        var rating = 'good';
        var recLive = 'balanced';
        var recVod = 'balanced';
        var verdict = '';
        if (spd !== null && spd < 8) {
            rating = 'slow';
            recLive = 'stable';
            recVod = 'fast';
            verdict = 'Slow Wi-Fi / internet (' + spd + ' Mbps). Recommended: Stable Live buffer & Fast (5s) VOD buffer for quicker seeking.';
        } else if (spd !== null && spd < 20) {
            rating = 'fair';
            recLive = (lat !== null && lat > 250) ? 'stable' : 'balanced';
            recVod = 'balanced';
            verdict = 'Moderate speed (' + spd + ' Mbps' + (lat !== null ? (', portal ' + lat + 'ms') : '') + '). Balanced (10s) VOD buffer is ideal.';
        } else if (lat !== null && lat > 450) {
            rating = 'fair';
            recLive = 'stable';
            recVod = 'stable';
            verdict = 'Your internet is fast' + (spd !== null ? (' (' + spd + ' Mbps)') : '') + ', but the IPTV server is slow (' + lat + 'ms ping) — buffering is likely server-side.';
        } else if (spd !== null && spd >= 35) {
            rating = 'excellent';
            recLive = 'fast';
            recVod = 'balanced';
            verdict = 'Excellent TV connection (' + spd + ' Mbps' + (lat !== null ? (', portal ' + lat + 'ms') : '') + '). If streams buffer, the bottleneck is the IPTV server.';
        } else {
            rating = 'good';
            recLive = 'fast';
            recVod = 'balanced';
            verdict = 'Healthy connection' + (spd !== null ? (' (' + spd + ' Mbps)') : '') + (lat !== null ? (' • Portal ping ' + lat + 'ms') : '') + '.';
        }
        return {
            rating: rating,
            latencyMs: lat,
            speedMbps: spd,
            recommendedLiveBuffer: recLive,
            recommendedVodBuffer: recVod,
            verdict: verdict
        };
    }
    function renderSpeedDiagEvaluation(evObj) {
        lastSpeedDiagEvaluation = evObj;
        if (evObj && evObj.speedMbps !== null && isFinite(Number(evObj.speedMbps)) && Number(evObj.speedMbps) > 0) {
            try { safeSetStorage('cfg_last_speed_mbps', String(evObj.speedMbps)); } catch (eSpSave) {}
        }
        if (!speedDiagResultEl || !evObj) { return; }
        speedDiagResultEl.classList.remove('is-good', 'is-warn', 'is-bad');
        if (evObj.rating === 'excellent' || evObj.rating === 'good') {
            speedDiagResultEl.classList.add('is-good');
        } else if (evObj.rating === 'fair') {
            speedDiagResultEl.classList.add('is-warn');
        } else {
            speedDiagResultEl.classList.add('is-bad');
        }
        var spdTxt = evObj.speedMbps !== null ? (evObj.speedMbps + ' Mbps') : 'N/A';
        if (evObj.peakMbps !== null && evObj.peakMbps !== undefined && isFinite(Number(evObj.peakMbps)) && Number(evObj.peakMbps) > Number(evObj.speedMbps || 0) + 2) {
            spdTxt += ' (Peak ' + evObj.peakMbps + ' Mbps)';
        }
        var latTxt = evObj.latencyMs !== null ? (evObj.latencyMs + ' ms') : 'Not configured';
        speedDiagResultEl.textContent = 'Speed: ' + spdTxt + '  •  Portal Ping: ' + latTxt + '  —  ' + evObj.verdict;
        if (btnApplyDiagBuffersEl) {
            btnApplyDiagBuffersEl.style.display = 'inline-flex';
            setUiButtonLabel(btnApplyDiagBuffersEl, 'Apply (' + evObj.recommendedLiveBuffer.toUpperCase() + ' Live / ' + evObj.recommendedVodBuffer.toUpperCase() + ' VOD)');
        }
        if (typeof rebuildSettingsGrid === 'function') {
            try { rebuildSettingsGrid(); } catch (eSg) {}
        }
    }
    function applyRecommendedDiagnosticBuffers() {
        if (!lastSpeedDiagEvaluation) { return false; }
        var recLive = lastSpeedDiagEvaluation.recommendedLiveBuffer || 'balanced';
        var recVod = lastSpeedDiagEvaluation.recommendedVodBuffer || 'balanced';
        bufferModePref = recLive;
        safeSetStorage('cfg_buffer_mode', recLive);
        if (selBufferModeEl) { selBufferModeEl.value = recLive; }
        vodBufferSizePref = recVod;
        safeSetStorage('cfg_vod_buffer_size', recVod);
        if (selVodBufferSizeEl) { selVodBufferSizeEl.value = recVod; }
        showToast('✓ Applied Recommended Buffers: Live ' + recLive.toUpperCase() + ' / VOD ' + recVod.toUpperCase());
        return true;
    }
    function runNetworkSpeedDiagnostics() {
        if (speedDiagResultEl) {
            speedDiagResultEl.classList.remove('is-good', 'is-warn', 'is-bad');
            speedDiagResultEl.textContent = '⏳ ' + ((typeof tr === 'function') ? tr('speed_diag_running', null, 'Measuring TV download throughput (4 parallel streams) and IPTV portal latency...') : 'Measuring TV download throughput (4 parallel streams) and IPTV portal latency...');
        }
        if (btnApplyDiagBuffersEl) {
            btnApplyDiagBuffersEl.style.display = 'none';
        }
        var prof = (typeof getActiveProfile === 'function') ? getActiveProfile() : null;
        var portalTarget = '';
        if (prof) {
            portalTarget = prof.type === 'xtream' ? (prof.xtreamUrl || '') : (prof.type === 'm3u' ? (prof.m3uUrl || '') : (prof.portal || ''));
        }
        var proxyDiagUrl = (typeof api !== 'undefined' && api && api.proxyUrl)
            ? (api.proxyUrl + '/speed-diag' + (portalTarget ? ('?portalUrl=' + encodeURIComponent(portalTarget)) : ''))
            : '';
        function runClientFallbackDiag() {
            var startTs = Date.now();
            var sampleUrl = window.location.href.split('#')[0];
            fetch(sampleUrl, { cache: 'no-store' })
                .then(function(r) {
                    var lat = Math.max(1, Date.now() - startTs);
                    return r.text().then(function(txt) {
                        var elSec = Math.max(0.02, (Date.now() - startTs) / 1000);
                        var bytes = Math.max(1024, txt ? txt.length : 1024);
                        var estMbps = Math.min(250, Math.round(((bytes * 8) / elSec / 1000000) * 10) / 10);
                        var navDown = (typeof navigator !== 'undefined' && navigator.connection && Number(navigator.connection.downlink) > 0)
                            ? Number(navigator.connection.downlink)
                            : estMbps;
                        renderSpeedDiagEvaluation(evaluateNetworkDiagnostics(lat, navDown));
                    });
                })
                .catch(function() {
                    var navSpd = (typeof navigator !== 'undefined' && navigator.connection && Number(navigator.connection.downlink) > 0)
                        ? Number(navigator.connection.downlink)
                        : null;
                    renderSpeedDiagEvaluation(evaluateNetworkDiagnostics(null, navSpd));
                });
        }
        if (proxyDiagUrl && typeof proxyFetch === 'function') {
            proxyFetch(proxyDiagUrl)
                .then(function(r) {
                    if (!r || !r.ok) { throw new Error('proxy diag unavailable'); }
                    return r.json();
                })
                .then(function(data) {
                    if (!data || !data.ok) { throw new Error('invalid diag payload'); }
                    var evalObj = evaluateNetworkDiagnostics(data.portalLatencyMs, data.downloadMbps);
                    if (data.peakMbps !== undefined && data.peakMbps !== null) {
                        evalObj.peakMbps = data.peakMbps;
                    }
                    if (data.streamsUsed) {
                        evalObj.streamsUsed = data.streamsUsed;
                    }
                    renderSpeedDiagEvaluation(evalObj);
                })
                .catch(function() {
                    runClientFallbackDiag();
                });
        } else {
            runClientFallbackDiag();
        }
    }

    function adjustVolume(delta) {
        playerVolume = Math.max(0, Math.min(100, playerVolume + delta));
        playerMuted = (playerVolume === 0);
        safeSetStorage('cfg_volume', String(playerVolume));
        try {
            if (typeof tizen !== 'undefined' && tizen.tvaudiocontrol) {
                tizen.tvaudiocontrol.setMute(playerMuted);
                tizen.tvaudiocontrol.setVolume(playerVolume);
            }
        } catch (ex) {}
        var vids = document.querySelectorAll('video, audio');
        for (var i = 0; i < vids.length; i++) {
            try {
                vids[i].muted = playerMuted;
                vids[i].volume = playerVolume / 100;
            } catch (ex2) {}
        }
        showToast((playerMuted ? '🔇 Muted' : '🔊 Volume: ' + playerVolume + '%'));
    }
    function toggleMute() {
        playerMuted = !playerMuted;
        try {
            if (typeof tizen !== 'undefined' && tizen.tvaudiocontrol) {
                tizen.tvaudiocontrol.setMute(playerMuted);
            }
        } catch (ex) {}
        var vids = document.querySelectorAll('video, audio');
        for (var i = 0; i < vids.length; i++) {
            try {
                vids[i].muted = playerMuted;
            } catch (ex2) {}
        }
        showToast(playerMuted ? '🔇 Audio Muted' : '🔊 Audio Unmuted (' + playerVolume + '%)');
    }
    function forceRefreshCurrentCatalog() {
        showToast('🔄 Refreshing catalog from portal...');
        try {
            localStorage.removeItem('stalker_live');
        } catch (ex) {}
        api.resetProviderCaches();
        if (typeof resetHlsEnginePrefs === 'function') {
            resetHlsEnginePrefs();
        }
        if (api && api.proxyUrl) {
            proxyFetch(api.proxyUrl + '/cookie-refresh', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'clear' })
            }).catch(function() {});
        }
        var activeProf = getActiveProfile();
        if (activeProf && activeProf.id) {
            if (activeProf.type === 'm3u' && activeProf.m3uUrl && activeProf.m3uUrl.indexOf('local://') !== 0) {
                delete m3uRawMemoryCache[activeProf.id];
                delete m3uRawSourceUrlMap[activeProf.id];
                if (typeof m3uAutoUpdatedSessionMap === 'object' && m3uAutoUpdatedSessionMap) {
                    delete m3uAutoUpdatedSessionMap[activeProf.id];
                }
                try {
                    localStorage.removeItem('m3u_raw_' + activeProf.id);
                    localStorage.removeItem('m3u_raw_url_' + activeProf.id);
                    localStorage.removeItem('m3u_raw_ts_' + activeProf.id);
                } catch (eRmM3u) {}
                proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + activeProf.id) + '&action=delete', {
                    method: 'GET'
                }).catch(function() {});
            }
            proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent(activeProf.id) + '&action=delete&mac=' + encodeURIComponent(activeProf.mac || ''), {
                method: 'GET'
            }).catch(function() {});
        }
        liveGenres = [];
        allChannels = [];
        allChannelsFullLoaded = false;
        vodCats = [];
        seriesCats = [];
        loadedCatSignature = '';
        if (searchOpen) {
            closeSearch();
        }
        var refreshModeIdx = (modes[lastContentModeIdx] && isContentModeId(modes[lastContentModeIdx].id)) ? lastContentModeIdx : getModeIndexById('live');
        switchMode(refreshModeIdx);
    }

    function buildBackupPayload() {
        var payload = {
            version: 2,
            exportedAt: new Date().toISOString(),
            profiles: profiles,
            activeProfileId: activeProfileId,
            theme: localStorage.getItem('cfg_theme') || 'blue',
            uiFontSize: normalizeUiFontSize(localStorage.getItem('cfg_ui_font_size')),
            uiStyleMode: typeof normalizeUiStyleMode === 'function' ? normalizeUiStyleMode(localStorage.getItem('cfg_ui_style')) : 'classic',
            uiEffectsMode: normalizeUiEffectsMode(localStorage.getItem('cfg_ui_effects')),
            storage: {}
        };
        for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (k && k !== 'stalker_live' && k !== 'vortixtv_local_backup' && k.indexOf('m3u_raw_') !== 0) {
                payload.storage[k] = localStorage.getItem(k);
            }
        }
        return payload;
    }

    function syncBackupToProxyNow() {
        try {
            var payload = buildBackupPayload();
            var jsonStr = JSON.stringify(payload);
            if (jsonStr.length <= 500000) {
                safeSetStorage('vortixtv_local_backup', jsonStr);
            }
            return proxyFetch(api.proxyUrl + '/backup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: jsonStr
            }).catch(function() {});
        } catch (eBkSync) {
            return Promise.resolve();
        }
    }

    function scheduleBackupSyncToProxy() {
        if (backupSyncTimer) {
            clearTimeout(backupSyncTimer);
        }
        backupSyncTimer = setTimeout(function() {
            backupSyncTimer = null;
            syncBackupToProxyNow();
        }, 800);
    }

    function exportBackupJson() {
        var payload = buildBackupPayload();
        var jsonStr = JSON.stringify(payload, null, 2);
        safeSetStorage('cfg_last_backup_at', String(Date.now()));
        if (typeof refreshCacheAndBackupStatusUi === 'function') { refreshCacheAndBackupStatusUi(); }
        if (jsonStr.length <= 500000) {
            safeSetStorage('vortixtv_local_backup', jsonStr);
        }
        proxyFetch(api.proxyUrl + '/backup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: jsonStr
        }).then(function() {
            showToast('⬇ Backup saved to TV / Proxy storage');
        }).catch(function() {
            showToast('⬇ Backup snapshot saved');
        });
        try {
            if (typeof tizen === 'undefined' && typeof Blob !== 'undefined') {
                var blob = new Blob([jsonStr], { type: 'application/json' });
                var backupObjUrl = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = backupObjUrl;
                a.download = 'vortixtv-backup-' + new Date().toISOString().slice(0, 10) + '.json';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(function() {
                    try {
                        URL.revokeObjectURL(backupObjUrl);
                    } catch (eRev2) {}
                }, 2000);
            }
        } catch (ex) {}
    }

    function applyRestoredBackupData(data, skipReload) {
        var parsed = data;
        if (typeof parsed === 'string') {
            try {
                parsed = JSON.parse(parsed);
            } catch (eParseStr) {
                return false;
            }
        }
        if (parsed && typeof parsed === 'object' && parsed.backup !== undefined && !parsed.storage && !parsed.profiles) {
            var inner = parsed.backup;
            if (typeof inner === 'string') {
                try {
                    inner = JSON.parse(inner);
                } catch (eParseInner) {
                    return false;
                }
            }
            parsed = inner;
        }
        if (!parsed || typeof parsed !== 'object') {
            return false;
        }
        var wroteAnything = false;
        if (parsed.storage && typeof parsed.storage === 'object' && !Array.isArray(parsed.storage)) {
            var keys = Object.keys(parsed.storage);
            for (var i = 0; i < keys.length; i++) {
                var sKey = String(keys[i] || '');
                if (!sKey || sKey === '__proto__' || sKey === 'constructor' || sKey === 'prototype' || sKey.length > 128) {
                    continue;
                }
                if (!/^(?:cfg_|fav_|hist_|resume_|watched_|hidden_|pinned_|vortix|stalker_|m3u_|epg_|rec_|rem_|custom_|dvr_|watchlist_|keymap_|group_|ch_|profile_)/i.test(sKey)) {
                    continue;
                }
                var rawVal = parsed.storage[sKey];
                if (rawVal !== undefined && rawVal !== null) {
                    safeSetStorage(sKey, typeof rawVal === 'string' ? rawVal : JSON.stringify(rawVal));
                    wroteAnything = true;
                }
            }
        }
        if (Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
            if (!parsed.storage || !parsed.storage.cfg_profiles) {
                safeSetStorage('cfg_profiles', JSON.stringify(parsed.profiles));
            }
            wroteAnything = true;
        }
        if (parsed.activeProfileId && (!parsed.storage || !parsed.storage.cfg_active_profile)) {
            safeSetStorage('cfg_active_profile', String(parsed.activeProfileId));
            wroteAnything = true;
        }
        if (parsed.theme && (!parsed.storage || !parsed.storage.cfg_theme)) {
            safeSetStorage('cfg_theme', String(parsed.theme));
            wroteAnything = true;
        }
        if (parsed.uiFontSize && (!parsed.storage || !parsed.storage.cfg_ui_font_size)) {
            safeSetStorage('cfg_ui_font_size', normalizeUiFontSize(parsed.uiFontSize));
            wroteAnything = true;
        }
        if (parsed.uiStyleMode && (!parsed.storage || !parsed.storage.cfg_ui_style)) {
            safeSetStorage('cfg_ui_style', typeof normalizeUiStyleMode === 'function' ? normalizeUiStyleMode(parsed.uiStyleMode) : 'classic');
            wroteAnything = true;
        }
        if (parsed.uiEffectsMode && (!parsed.storage || !parsed.storage.cfg_ui_effects)) {
            safeSetStorage('cfg_ui_effects', normalizeUiEffectsMode(parsed.uiEffectsMode));
            wroteAnything = true;
        }
        if (!wroteAnything) {
            return false;
        }
        if (typeof channelOverridesCache !== 'undefined') channelOverridesCache = null;
        if (typeof groupOverridesCache !== 'undefined') groupOverridesCache = null;
        if (typeof customGroupsCache !== 'undefined') customGroupsCache = null;
        if (typeof loadGroupOrder === 'function') loadGroupOrder._cache = null;
        if (typeof loadRemoteKeymap === 'function') loadRemoteKeymap._cache = null;
        showToast('📦 Backup restored! Rebooting...');
        if (!skipReload) {
            setTimeout(function() {
                window.location.reload();
            }, 600);
        }
        return true;
    }

    function importBackupJson() {
        if (typeof tizen !== 'undefined') {
            proxyFetch(api.proxyUrl + '/backup', { method: 'GET' }).then(function(r) {
                if (!r.ok) {
                    throw new Error('No proxy backup');
                }
                return r.json();
            }).then(function(data) {
                if (!applyRestoredBackupData(data)) {
                    throw new Error('Invalid proxy backup');
                }
            }).catch(function() {
                var localSnap = safeGetJson('vortixtv_local_backup', null);
                if (!applyRestoredBackupData(localSnap)) {
                    showToast('No saved backup found on TV');
                }
            });
            return;
        }
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = function(ev) {
            var file = ev.target && ev.target.files ? ev.target.files[0] : null;
            if (!file) {
                return;
            }
            var reader = new FileReader();
            reader.onload = function() {
                try {
                    var data = JSON.parse(String(reader.result || '{}'));
                    if (!applyRestoredBackupData(data)) {
                        showToast('Invalid backup file');
                    }
                } catch (ex) {
                    showToast('Failed to parse backup file');
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }

    function getFocusedModalElement(grid, r, c) {
        var row = grid[r] || grid[0] || [];
        var colIdx = Math.max(0, Math.min(row.length - 1, c));
        return row[colIdx] || null;
    }
    function applyGridFocus(allEls, grid, r, c) {
        var target = getFocusedModalElement(grid, r, c);
        for (var i = 0; i < allEls.length; i++) {
            if (allEls[i] === target) {
                allEls[i].classList.add('focused');
            } else {
                allEls[i].classList.remove('focused');
            }
        }
        return target;
    }
    function setScreensaverDisabled(disabled) {
        try {
            if (typeof webapis !== 'undefined' && webapis.appcommon) {
                var state = disabled ? webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF : webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_ON;
                webapis.appcommon.setScreenSaver(state, function() {}, function() {});
            }
        } catch (ex) {}
    }
    function formatTimeHMS(totalSeconds) {
        var sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
        var h = Math.floor(sec / 3600);
        var m = Math.floor((sec % 3600) / 60);
        var s = sec % 60;
        var mm = (m < 10 ? '0' : '') + m;
        var ss = (s < 10 ? '0' : '') + s;
        if (h > 0) {
            return ((h < 10 ? '0' : '') + h) + ':' + mm + ':' + ss;
        }
        return mm + ':' + ss;
    }
    function formatOsdTitle(item) {
        if (!item) {
            return 'Channel';
        }
        if (!item.isVod && !item.isEpisode && item.num) {
            return item.num + '. ' + item.name;
        }
        return item.name;
    }
    var lastOsdEpgSig = '';
    function updateOsdEpgProgressBar() {
        if (!osdEpgProgressWrap || !osdEpgProgressFill) {
            return;
        }
        var nextRemText = '';
        var nextPct = 0;
        var showBar = false;
        if (!isPlayingVod && !isPlayingCatchup && currentPlayingItem) {
            var cached = shortEpgCache[String(currentPlayingItem.id)];
            if (cached && Array.isArray(cached.list) && cached.list.length > 0) {
                var parsed = parseShortEpgNowNext(cached.list);
                if (parsed.remMin > 0) {
                    nextRemText = '-' + parsed.remMin + 'm left';
                }
                if (parsed.progressPct > 0) {
                    showBar = true;
                    nextPct = Math.min(100, Math.max(0, parsed.progressPct));
                }
            }
        }
        var nextEpgSig = (showBar ? 1 : 0) + '|' + nextPct + '|' + nextRemText;
        if (nextEpgSig === lastOsdEpgSig) {
            return;
        }
        lastOsdEpgSig = nextEpgSig;
        if (osdEpgRemEl) {
            if (osdEpgRemEl.textContent !== nextRemText) {
                osdEpgRemEl.textContent = nextRemText;
            }
            if (nextRemText) {
                osdEpgRemEl.classList.add('visible');
            } else {
                osdEpgRemEl.classList.remove('visible');
            }
        }
        if (showBar) {
            osdEpgProgressWrap.classList.add('visible');
            osdEpgProgressFill.style.width = nextPct + '%';
        } else {
            osdEpgProgressWrap.classList.remove('visible');
            osdEpgProgressFill.style.width = '0%';
        }
    }
    var lastOsdLogoSig = '';
    var lastOsdChNumSig = '';
    var osdLogoDeferTimer = null;
    function syncOsdStationIdentity(overrideItem) {
        var deferLogo = arguments.length > 1 ? Boolean(arguments[1]) : false;
        var activeItem = overrideItem || currentPlayingItem;
        if (!activeItem) {
            if (osdLogoDeferTimer) { clearTimeout(osdLogoDeferTimer); osdLogoDeferTimer = null; }
            if (osdChNumEl && lastOsdChNumSig !== '') {
                lastOsdChNumSig = '';
                osdChNumEl.textContent = '';
                osdChNumEl.classList.remove('visible');
            }
            lastOsdLogoSig = '';
            return;
        }
        var isVodOrEp = Boolean(activeItem.isVod || activeItem.isEpisode || (!overrideItem && isPlayingVod));
        var nextChNumSig = (!isVodOrEp && activeItem.num) ? ('CH ' + activeItem.num) : '';
        if (osdChNumEl && nextChNumSig !== lastOsdChNumSig) {
            lastOsdChNumSig = nextChNumSig;
            osdChNumEl.textContent = nextChNumSig;
            if (nextChNumSig) { osdChNumEl.classList.add('visible'); } else { osdChNumEl.classList.remove('visible'); }
        }
        if (osdLogoBoxEl) {
            var logoSrc = activeItem.logo || activeItem.poster || '';
            var monoText = activeItem._monogram || (activeItem._monogram = getChannelStationMonogram(activeItem.name));
            var nextLogoSig = String(activeItem.id || '') + '|' + logoSrc + '|' + monoText;
            if (nextLogoSig === lastOsdLogoSig) {
                if (!osdLogoDeferTimer || deferLogo) { return; }
            }
            lastOsdLogoSig = nextLogoSig;
            if (osdLogoDeferTimer) { clearTimeout(osdLogoDeferTimer); osdLogoDeferTimer = null; }
            var oldImgs = osdLogoBoxEl.getElementsByTagName ? osdLogoBoxEl.getElementsByTagName('img') : [];
            for (var oi = 0; oi < oldImgs.length; oi++) { oldImgs[oi].onload = null; oldImgs[oi].onerror = null; try { oldImgs[oi].src = ''; } catch (eOi) {} }
            var mountLogoNow = function() {
                if (!osdLogoBoxEl || lastOsdLogoSig !== nextLogoSig) { return; }
                osdLogoBoxEl.innerHTML = '';
                if (!logoSrc) { osdLogoBoxEl.textContent = monoText; return; }
                var img = document.createElement('img');
                img.alt = '';
                img.decoding = 'async';
                img.src = resolveLogoUrl(logoSrc);
                img.onerror = function() { if (osdLogoBoxEl && lastOsdLogoSig === nextLogoSig) { osdLogoBoxEl.textContent = monoText; } };
                osdLogoBoxEl.appendChild(img);
            };
            if (deferLogo && logoSrc) {
                osdLogoBoxEl.textContent = monoText;
                osdLogoDeferTimer = setTimeout(function() { osdLogoDeferTimer = null; mountLogoNow(); }, 220);
            } else { mountLogoNow(); }
        }
    }
    var lastOsdTitleText = null;
    var lastOsdStatusText = null;
    var lastOsdStatusCls = '';
    var lastOsdNowText = null;
    var lastOsdNextText = null;
    var lastOsdVodBarVisible = null;
    var lastOsdVodTimeSig = '';
    function showOSD(title, status, nowText, nextText, overrideItem, osdOpts) {
        if (!osdBar) {
            return;
        }
        var isSurfingOsd = Boolean(osdOpts && osdOpts.surfing);
        var targetItem = overrideItem || currentPlayingItem;
        syncOsdStationIdentity(overrideItem, Boolean(osdOpts && osdOpts.deferLogo));
        if (title !== undefined && osdTitle) {
            var resolvedTitle = (targetItem && !targetItem.isVod && !targetItem.isEpisode && targetItem.num && osdChNumEl) ?
                (targetItem.name || title) :
                title;
            if (resolvedTitle !== lastOsdTitleText) {
                lastOsdTitleText = resolvedTitle;
                osdTitle.textContent = resolvedTitle;
            }
        }
        if (status !== undefined && osdStatus) {
            var statusStr = String(status || '');
            if (statusStr !== lastOsdStatusText) {
                lastOsdStatusText = statusStr;
                osdStatus.textContent = status;
            }
            if (osdStatus.classList) {
                var stUpper = statusStr.toUpperCase();
                var nextStCls = '';
                if (stUpper === 'LIVE') {
                    nextStCls = 'live';
                } else if (stUpper.indexOf('SURF') !== -1 || stUpper.indexOf('ZAP') !== -1) {
                    nextStCls = 'surf';
                } else if (stUpper.indexOf('BUFFER') !== -1 || stUpper.indexOf('RETRY') !== -1 || stUpper.indexOf('FAIL') !== -1 || stUpper.indexOf('ERROR') !== -1 || stUpper.indexOf('OFFLINE') !== -1) {
                    nextStCls = 'warn';
                }
                if (nextStCls !== lastOsdStatusCls) {
                    lastOsdStatusCls = nextStCls;
                    osdStatus.classList.remove('is-live');
                    osdStatus.classList.remove('is-warn');
                    osdStatus.classList.remove('is-surf');
                    if (nextStCls === 'live') {
                        osdStatus.classList.add('is-live');
                    } else if (nextStCls === 'warn') {
                        osdStatus.classList.add('is-warn');
                    } else if (nextStCls === 'surf') {
                        osdStatus.classList.add('is-surf');
                    }
                }
            }
        }
        if (nowText !== undefined && epgNow && nowText !== lastOsdNowText) {
            lastOsdNowText = nowText;
            epgNow.textContent = nowText;
        }
        if (nextText !== undefined && epgNext && nextText !== lastOsdNextText) {
            lastOsdNextText = nextText;
            epgNext.textContent = nextText;
        }
        updateOsdEpgProgressBar();
        var showVodBar = Boolean(isPlayingVod || isPlayingCatchup);
        if (showVodBar !== lastOsdVodBarVisible) {
            lastOsdVodBarVisible = showVodBar;
            if (vodProgressWrap) {
                if (showVodBar) {
                    vodProgressWrap.classList.add('visible');
                } else {
                    vodProgressWrap.classList.remove('visible');
                }
            }
            if (vodTimeRow) {
                if (showVodBar) {
                    vodTimeRow.classList.add('visible');
                } else {
                    vodTimeRow.classList.remove('visible');
                }
            }
        }
        if (showVodBar && vodTimeRow && vodDurationMs > 0) {
            var curOsdSec = Math.floor(vodCurrentMs / 1000);
            var durOsdSec = Math.floor(vodDurationMs / 1000);
            var osdPct = Math.round(Math.min(100, Math.max(0, (vodCurrentMs / vodDurationMs) * 100)) * 10) / 10;
            var nextTimeSig = curOsdSec + '|' + durOsdSec + '|' + osdPct;
            if (nextTimeSig !== lastOsdVodTimeSig) {
                lastOsdVodTimeSig = nextTimeSig;
                if (vodProgressBar) {
                    vodProgressBar.style.width = osdPct + '%';
                }
                if (vodTimeDurEl && vodTimeLabel) {
                    vodTimeLabel.textContent = formatTimeHMS(curOsdSec);
                    vodTimeDurEl.textContent = formatTimeHMS(durOsdSec);
                } else if (vodTimeLabel) {
                    vodTimeLabel.textContent = formatTimeHMS(curOsdSec) + ' / ' + formatTimeHMS(durOsdSec);
                }
            }
            if (typeof refreshVodTimelineExtras === 'function') {
                refreshVodTimelineExtras();
            }
        }
        if (!isSurfingOsd) {
            try { if (typeof renderOsdRecentChannelsStrip === 'function') { renderOsdRecentChannelsStrip(); } } catch (eOsdRec) {}
            try { if (typeof syncOsdQuickActionsVisibility === 'function') { syncOsdQuickActionsVisibility(); } } catch (eOsdQa) {}
        }
        if (typeof document !== 'undefined' && document.body && document.body.classList) {
            var showErrBackdrop = Boolean(!uiVisible && typeof hasActivePlaybackError !== 'undefined' && hasActivePlaybackError && !isPlaybackHealthy);
            if (showErrBackdrop) {
                if (!document.body.classList.contains('playback-error-bg')) {
                    document.body.classList.add('playback-error-bg');
                }
            } else if (document.body.classList.contains('playback-error-bg')) {
                document.body.classList.remove('playback-error-bg');
            }
        }
        if (uiVisible) {
            if (osdBar.classList.contains('visible')) { osdBar.classList.remove('visible'); }
            if (osdTimeout) { clearTimeout(osdTimeout); osdTimeout = null; }
            if (typeof syncLiveOsdTelemetryTimer === 'function') { syncLiveOsdTelemetryTimer(false); }
            return;
        }
        if (!osdBar.classList.contains('visible')) { osdBar.classList.add('visible'); }
        if (!isSurfingOsd) {
            if (typeof updateOsdStreamTelemetry === 'function') { updateOsdStreamTelemetry(); }
            if (typeof syncLiveOsdTelemetryTimer === 'function') { syncLiveOsdTelemetryTimer(true); }
        }
        if (typeof shouldKeepOsdPinned === 'function' && shouldKeepOsdPinned()) {
            if (osdTimeout) { clearTimeout(osdTimeout); osdTimeout = null; }
            return;
        }
        scheduleOsdAutoHide();
    }

    function scheduleOsdAutoHide(customDelayMs) {
        if (osdTimeout) { clearTimeout(osdTimeout); osdTimeout = null; }
        if (!osdBar || uiVisible) { return; }
        if (typeof shouldKeepOsdPinned === 'function' && shouldKeepOsdPinned()) { return; }
        var waitMs = (typeof customDelayMs === 'number' && customDelayMs > 0) ? customDelayMs : (osdTimeoutDurationMs || 5000);
        osdTimeout = setTimeout(function() {
            osdTimeout = null;
            if (!osdBar || uiVisible) { return; }
            if (typeof shouldKeepOsdPinned === 'function' && shouldKeepOsdPinned()) { return; }
            if (!liveTimeshiftPaused && (!seekDebounceTimer || (!isPlayingVod && !isPlayingCatchup))) {
                osdBar.classList.remove('visible');
                if (typeof syncLiveOsdTelemetryTimer === 'function') { syncLiveOsdTelemetryTimer(false); }
                if (osdControlsFocused) { exitOsdControlFocus(false); }
            } else if (!liveTimeshiftPaused && seekDebounceTimer && (isPlayingVod || isPlayingCatchup)) {
                scheduleOsdAutoHide(1500);
            }
        }, waitMs);
    }

    function shouldKeepOsdPinned(stateOverride) {
        var st = stateOverride || {
            hasError: Boolean(typeof hasActivePlaybackError !== 'undefined' && hasActivePlaybackError),
            vodSeekDragging: Boolean(typeof vodSeekDragging !== 'undefined' && vodSeekDragging),
            isVodOrCatchup: Boolean((typeof isPlayingVod !== 'undefined' && isPlayingVod) || (typeof isPlayingCatchup !== 'undefined' && isPlayingCatchup)),
            osdControlsFocused: Boolean(typeof osdControlsFocused !== 'undefined' && osdControlsFocused)
        };
        if (st.hasError) { return true; }
        if (st.vodSeekDragging && st.isVodOrCatchup) { return true; }
        return false;
    }

    // =========================================================================
    // Dedicated Full-Screen Cinema VOD & Series Details View (Option 1)
    // =========================================================================
    function isVodDetailsEligibleItem(item) {
        return Boolean(item && (item.isVod || item.isSeries) && !item.isEpisode && !item.isSeason);
    }

    function playVodDetailsMovieNow(item, forceStartFromZero) {
        if (!item) {
            return;
        }
        if (!window._parentalUnlocked && isAdultContentItem(item)) {
            openPinModal(function() {
                playVodDetailsMovieNow(item, forceStartFromZero);
            });
            return;
        }
        item._resumeChoiceResolved = true;
        item._forceStartFromZero = Boolean(forceStartFromZero);
        closeVodDetailsModal(true);
        setOverlayVisible(false);
        playItem(item);
    }

    function openVodDetailsModal(item) {
        if (!item) {
            return false;
        }
        var modalEl = document.getElementById('vod-details-modal');
        if (!modalEl) {
            return false;
        }
        vodDetailsItem = item;
        vodDetailsModalOpen = true;
        vodDetailsFocusZone = 'actions';
        vodDetailsActionIdx = 0;
        vodDetailsMoreIdx = 0;
        vodDetailsChipIdx = 0;
        vodDetailsChipRows = [];
        vodDetailsChipRowIdx = 0;
        vodDetailsChipColIdx = 0;
        vodDetailsMoreOpen = false;
        vodDetailsSeasons = [];
        vodDetailsSeasonIdx = 0;
        vodDetailsEpisodes = [];
        vodDetailsEpIdx = 0;
        vodDetailsSeasonsLoading = false;
        vodDetailsSimilarItems = [];
        vodDetailsSimilarIdx = 0;
        vodDetailsSeasonBtns = [];
        vodDetailsEpCards = [];
        vodDetailsSimilarCards = [];
        lockedPreviewItem = item;

        modalEl.classList.add('visible');
        if (document.body && document.body.classList) {
            document.body.classList.add('vod-details-open');
        }
        var rightScrollEl = modalEl.querySelector('.vod-details-right');
        if (rightScrollEl) {
            rightScrollEl.scrollTop = 0;
        }
        var backBtn = document.getElementById('btn-vod-details-back');
        if (backBtn && !backBtn._vodBound) {
            backBtn._vodBound = true;
            backBtn.onclick = function(ev) {
                if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                closeVodDetailsModal(false);
            };
        }
        var posterImgEl = document.getElementById('vod-details-poster-img');
        var posterFrameEl = document.getElementById('vod-details-poster-frame');
        if (posterImgEl && !posterImgEl._vodBound) {
            posterImgEl._vodBound = true;
            posterImgEl.onerror = function() {
                var badSrc = posterImgEl.currentSrc || posterImgEl.getAttribute('src') || '';
                if (badSrc && typeof markLogoUrlFailed === 'function') {
                    markLogoUrlFailed(badSrc);
                }
                posterImgEl.classList.remove('visible');
                posterImgEl.removeAttribute('src');
                if (posterFrameEl) {
                    posterFrameEl.classList.remove('has-poster');
                }
            };
            posterImgEl.onload = function() {
                if (typeof isBlockedImgurPlaceholder === 'function' && isBlockedImgurPlaceholder(posterImgEl)) {
                    posterImgEl.onerror();
                    return;
                }
                posterImgEl.classList.add('visible');
                if (posterFrameEl) {
                    posterFrameEl.classList.add('has-poster');
                }
            };
        }
        if (typeof fetchExtendedVodOrSeriesMeta === 'function') {
            fetchExtendedVodOrSeriesMeta(item);
        }
        if (typeof schedulePreviewTrackProbe === 'function' && !item.isSeason) {
            schedulePreviewTrackProbe(item, true);
        }
        if (item.isSeries && !item.isEpisode) {
            loadVodDetailsSeriesSeasons(item);
        }
        refreshVodDetailsModal(true);
        return true;
    }

    function closeVodDetailsModal(startingPlayback) {
        if (!vodDetailsModalOpen) {
            return false;
        }
        vodDetailsModalOpen = false;
        vodDetailsMoreOpen = false;
        var modalEl = document.getElementById('vod-details-modal');
        if (modalEl) {
            modalEl.classList.remove('visible');
        }
        if (document.body && document.body.classList) {
            document.body.classList.remove('vod-details-open');
        }
        if (typeof isPosterGridNavActive === 'function' && isPosterGridNavActive()) {
            lockedPreviewItem = null;
        } else if (lockedPreviewItem === vodDetailsItem) {
            lockedPreviewItem = null;
        }
        if (!startingPlayback) {
            if (typeof updateColumnFocusClasses === 'function') { updateColumnFocusClasses(); }
            if (typeof renderItems === 'function') { renderItems(); }
            if (typeof updatePreviewPanel === 'function') { updatePreviewPanel(false, true); }
        }
        return true;
    }

    function tokenizeVodMetaList(rawStr) {
        var s = String(rawStr || '').trim();
        if (!s) return [];
        var parts = s.split(/[,\/|&;]+/);
        var out = [];
        var seen = {};
        for (var i = 0; i < parts.length; i++) {
            var tok = String(parts[i] || '').trim().toLowerCase();
            if (tok.length >= 2 && !seen[tok]) {
                seen[tok] = true;
                out.push(tok);
            }
        }
        return out;
    }

    function findSimilarVodItems(targetItem, pool, maxCount) {
        if (!targetItem || !Array.isArray(pool) || pool.length === 0) {
            return [];
        }
        var limit = Number(maxCount || 10);
        if (limit <= 0) {
            return [];
        }
        var targetId = String(targetItem.id || '');
        var targetNameLower = String(targetItem.name || '').trim().toLowerCase();
        var targetIsSeries = Boolean(targetItem.isSeries && !targetItem.isEpisode);
        var hasTokenizer = (typeof tokenizeVodMetaList === 'function');
        var tGenres = targetItem.genre ? (hasTokenizer ? tokenizeVodMetaList(targetItem.genre) : []) : [];
        var tDirectors = targetItem.director ? (hasTokenizer ? tokenizeVodMetaList(targetItem.director) : []) : [];
        var tActorsRaw = targetItem.actors || targetItem.cast;
        var tActors = tActorsRaw ? (hasTokenizer ? tokenizeVodMetaList(tActorsRaw) : []) : [];
        var hasYearHelper = (typeof extractValidReleaseYear === 'function');
        var tYear = hasYearHelper ? Number(extractValidReleaseYear(targetItem.year || '', targetItem.name || '') || 0) : 0;
        var tCatId = String(targetItem.catId || targetItem.category_id || '');

        var hasTGenres = tGenres.length > 0;
        var hasTDirs = tDirectors.length > 0;
        var hasTActs = tActors.length > 0;
        var hasTYear = tYear > 1900;
        if (!hasTGenres && !hasTDirs && !hasTActs && !hasTYear && !tCatId) {
            return [];
        }

        var genreSet = null;
        var dirSet = null;
        var actSet = null;
        var i;
        if (hasTGenres) {
            genreSet = {};
            for (i = 0; i < tGenres.length; i++) genreSet[tGenres[i]] = true;
        }
        if (hasTDirs) {
            dirSet = {};
            for (i = 0; i < tDirectors.length; i++) dirSet[tDirectors[i]] = true;
        }
        if (hasTActs) {
            actSet = {};
            for (i = 0; i < tActors.length; i++) actSet[tActors[i]] = true;
        }

        // Fast inline delimiter token scorer matching tokenizeVodMetaList(/[,\/|&;]+/) semantics without array allocations
        function countSetMatchesFast(rawVal, lookupSet) {
            var s = String(rawVal);
            var len = s.length;
            if (len < 2) return 0;
            var matches = 0;
            var seenLocal = null;
            var firstMatched = '';
            var start = 0;
            for (var p = 0; p <= len; p++) {
                var cc = (p < len) ? s.charCodeAt(p) : 44;
                // delimiters: ',' (44), '/' (47), '|' (124), '&' (38), ';' (59)
                if (cc === 44 || cc === 47 || cc === 124 || cc === 38 || cc === 59) {
                    var segStart = start;
                    var segEnd = p;
                    while (segStart < segEnd && s.charCodeAt(segStart) <= 32) segStart++;
                    while (segEnd > segStart && s.charCodeAt(segEnd - 1) <= 32) segEnd--;
                    if ((segEnd - segStart) >= 2) {
                        var tok = s.slice(segStart, segEnd).toLowerCase();
                        if (lookupSet[tok]) {
                            if (matches === 0) {
                                firstMatched = tok;
                                matches = 1;
                            } else if (tok !== firstMatched) {
                                if (!seenLocal) {
                                    seenLocal = {};
                                    seenLocal[firstMatched] = true;
                                }
                                if (!seenLocal[tok]) {
                                    seenLocal[tok] = true;
                                    matches++;
                                }
                            }
                        }
                    }
                    start = p + 1;
                }
            }
            return matches;
        }

        var seenIds = {};
        var topItems = []; // maintained descending by (score, rating), capped at limit
        var minScore = 0;
        var minRating = -1e9;
        var poolLen = pool.length;

        for (i = 0; i < poolLen; i++) {
            var cand = pool[i];
            if (!cand || cand.isEpisode || cand.isSeason) continue;
            var candIsSer = Boolean(cand.isSeries && !cand.isEpisode);
            if (candIsSer !== targetIsSeries) continue;
            var rawCId = cand.id;
            var cId = (typeof rawCId === 'string') ? rawCId : (rawCId !== undefined && rawCId !== null ? String(rawCId) : '');
            if (!cId || cId === targetId || seenIds[cId]) continue;

            var score = 0;
            if (hasTGenres && cand.genre) {
                score += countSetMatchesFast(cand.genre, genreSet) * 3;
            }
            if (hasTDirs && cand.director) {
                score += countSetMatchesFast(cand.director, dirSet) * 4;
            }
            if (hasTActs) {
                var cActsRaw = cand.actors || cand.cast;
                if (cActsRaw) {
                    score += countSetMatchesFast(cActsRaw, actSet) * 2;
                }
            }
            if (hasTYear) {
                var cYear = cand._simYear;
                if (cYear === undefined) {
                    var cyRaw = cand.year;
                    if (typeof cyRaw === 'number') {
                        cYear = (cyRaw >= 1900 && cyRaw <= 2099) ? cyRaw : 0;
                    } else if (typeof cyRaw === 'string' && cyRaw.length === 4) {
                        var y0 = cyRaw.charCodeAt(0);
                        var y1 = cyRaw.charCodeAt(1);
                        var y2 = cyRaw.charCodeAt(2);
                        var y3 = cyRaw.charCodeAt(3);
                        if ((y0 === 49 || y0 === 50) && y1 >= 48 && y1 <= 57 && y2 >= 48 && y2 <= 57 && y3 >= 48 && y3 <= 57) {
                            cYear = (y0 - 48) * 1000 + (y1 - 48) * 100 + (y2 - 48) * 10 + (y3 - 48);
                        } else {
                            cYear = hasYearHelper ? Number(extractValidReleaseYear(cyRaw, cand.name || '') || 0) : 0;
                        }
                    } else {
                        cYear = hasYearHelper ? Number(extractValidReleaseYear(cyRaw || '', cand.name || '') || 0) : 0;
                    }
                    cand._simYear = cYear;
                }
                if (cYear > 1900) {
                    var yDiff = cYear - tYear;
                    if (yDiff >= -4 && yDiff <= 4) {
                        score += 1;
                    }
                }
            }
            if (tCatId) {
                var rawCat = cand.catId !== undefined && cand.catId !== null && cand.catId !== '' ? cand.catId : cand.category_id;
                if (rawCat !== undefined && rawCat !== null && rawCat !== '') {
                    var cCatId = (typeof rawCat === 'string') ? rawCat : String(rawCat);
                    if (cCatId === tCatId) {
                        score += 1;
                    }
                }
            }
            if (score <= 0) {
                continue;
            }
            if (topItems.length >= limit && score < minScore) {
                continue;
            }
            if (seenIds[cId]) {
                continue;
            }
            if (targetNameLower && String(cand.name || '').trim().toLowerCase() === targetNameLower) {
                continue;
            }
            seenIds[cId] = true;

            var rRaw = cand.rating;
            var cRating = 0;
            if (typeof rRaw === 'number') {
                cRating = isNaN(rRaw) ? 0 : rRaw;
            } else if (rRaw) {
                var rStr = String(rRaw);
                cRating = parseFloat(rStr.indexOf(',') !== -1 ? rStr.replace(',', '.') : rStr) || 0;
            }
            if (topItems.length >= limit && score === minScore && cRating <= minRating) {
                continue;
            }
            // Insert into fixed-size descending topItems (stable on equal score & rating)
            var insIdx = topItems.length;
            while (insIdx > 0) {
                var prev = topItems[insIdx - 1];
                if (prev.score > score || (prev.score === score && prev.rating >= cRating)) {
                    break;
                }
                insIdx--;
            }
            if (insIdx < limit) {
                topItems.splice(insIdx, 0, { item: cand, score: score, rating: cRating });
                if (topItems.length > limit) {
                    topItems.length = limit;
                }
                if (topItems.length === limit) {
                    var tail = topItems[limit - 1];
                    minScore = tail.score;
                    minRating = tail.rating;
                }
            }
        }
        var out = new Array(topItems.length);
        for (var k = 0; k < topItems.length; k++) {
            out[k] = topItems[k].item;
        }
        return out;
    }

    function collectLocalSimilarVodPool(targetItem) {
        var combined = [];
        var pushArr = function(arr) {
            if (!Array.isArray(arr)) return;
            for (var i = 0; i < arr.length; i++) {
                if (arr[i]) combined.push(arr[i]);
            }
        };
        if (targetItem && targetItem.isSeries) {
            if (typeof allSeriesItems !== 'undefined') pushArr(allSeriesItems);
        } else {
            if (typeof allVodItems !== 'undefined') pushArr(allVodItems);
        }
        if (typeof currentItems !== 'undefined') pushArr(currentItems);
        if (typeof rawItems !== 'undefined') pushArr(rawItems);
        return combined;
    }

    function playVodDetailsEpisodeNow(epObj, epIdx) {
        if (!epObj) return;
        if (!window._parentalUnlocked && isAdultContentItem(epObj)) {
            openPinModal(function() {
                playVodDetailsEpisodeNow(epObj, epIdx);
            });
            return;
        }
        var targetEp = epObj;
        var curSeasonObj = (Array.isArray(vodDetailsSeasons) && vodDetailsSeasons[vodDetailsSeasonIdx]) ? vodDetailsSeasons[vodDetailsSeasonIdx] : null;
        if (!targetEp.isEpisode && curSeasonObj && typeof buildEpisodeItemFromSeason === 'function') {
            targetEp = buildEpisodeItemFromSeason(curSeasonObj, targetEp, (typeof epIdx === 'number' && epIdx >= 0) ? epIdx : 0);
        }
        var curSeasonEps = (Array.isArray(vodDetailsEpisodes) && vodDetailsEpisodes.length > 0) ? vodDetailsEpisodes.slice() : [targetEp];
        var fullSeriesEps = [];
        if (Array.isArray(vodDetailsSeasons) && vodDetailsSeasons.length > 0) {
            activeSeriesSeasons = vodDetailsSeasons.slice();
            for (var si = 0; si < vodDetailsSeasons.length; si++) {
                var sObj = vodDetailsSeasons[si];
                if (!sObj) continue;
                var sBuilt = (si === vodDetailsSeasonIdx) ? curSeasonEps : buildVodDetailsEpisodesForSeason(sObj);
                for (var ei = 0; ei < sBuilt.length; ei++) {
                    if (sBuilt[ei]) fullSeriesEps.push(sBuilt[ei]);
                }
            }
        }
        var playlistToLink = fullSeriesEps.length > 0 ? fullSeriesEps : curSeasonEps;
        for (var k = 0; k < playlistToLink.length - 1; k++) {
            playlistToLink[k].nextEpSnapshot = playlistToLink[k + 1];
        }
        for (var m = 0; m < playlistToLink.length; m++) {
            if (playlistToLink[m] && String(playlistToLink[m].id) === String(targetEp.id)) {
                targetEp = playlistToLink[m];
                break;
            }
        }
        activeSeriesPlaylist = playlistToLink;
        playingEpisodeList = curSeasonEps;
        targetEp._resumeChoiceResolved = true;
        targetEp._forceStartFromZero = false;
        closeVodDetailsModal(true);
        setOverlayVisible(false);
        playItem(targetEp);
    }

    function buildVodDetailsEpisodesForSeason(seasonObj) {
        if (!seasonObj || !Array.isArray(seasonObj.episodes)) {
            return [];
        }
        var out = [];
        for (var i = 0; i < seasonObj.episodes.length; i++) {
            var epRaw = seasonObj.episodes[i];
            if (!epRaw) continue;
            var epObj = epRaw.isEpisode
                ? epRaw
                : (typeof buildEpisodeItemFromSeason === 'function' ? buildEpisodeItemFromSeason(seasonObj, epRaw, i) : epRaw);
            if (epObj) out.push(epObj);
        }
        return out;
    }

    function selectVodDetailsSeason(seasonIdx) {
        if (!Array.isArray(vodDetailsSeasons) || vodDetailsSeasons.length === 0) {
            vodDetailsSeasonIdx = 0;
            vodDetailsEpisodes = [];
            return;
        }
        var nextIdx = Math.max(0, Math.min(vodDetailsSeasons.length - 1, Number(seasonIdx) || 0));
        vodDetailsSeasonIdx = nextIdx;
        vodDetailsEpisodes = buildVodDetailsEpisodesForSeason(vodDetailsSeasons[nextIdx]);
        vodDetailsEpIdx = 0;
        // Prefer focusing the first unwatched or in-progress episode
        for (var e = 0; e < vodDetailsEpisodes.length; e++) {
            var ep = vodDetailsEpisodes[e];
            var epRes = ep ? getResumeInfo(ep.id) : null;
            if ((epRes && epRes.pos > 15) || (ep && !isItemWatched(ep.id))) {
                vodDetailsEpIdx = e;
                break;
            }
        }
        renderVodDetailsInlineShelves(vodDetailsItem);
        updateVodDetailsFocus();
    }

    function loadVodDetailsSeriesSeasons(item) {
        if (!item || !item.isSeries || item.isEpisode) return;
        var cached = (Array.isArray(item._loadedSeasons) && item._loadedSeasons.length > 0)
            ? item._loadedSeasons
            : ((Array.isArray(item.seasons) && item.seasons.length > 0) ? item.seasons : null);
        if (cached) {
            vodDetailsSeasons = cached;
            vodDetailsSeasonsLoading = false;
            var pickIdx = 0;
            for (var s = 0; s < cached.length; s++) {
                var epsCheck = buildVodDetailsEpisodesForSeason(cached[s]);
                var hasUnwatched = false;
                for (var e = 0; e < epsCheck.length; e++) {
                    if (epsCheck[e] && !isItemWatched(epsCheck[e].id)) {
                        hasUnwatched = true;
                        break;
                    }
                }
                if (hasUnwatched) {
                    pickIdx = s;
                    break;
                }
            }
            vodDetailsSeasonIdx = pickIdx;
            vodDetailsEpisodes = buildVodDetailsEpisodesForSeason(cached[pickIdx]);
            vodDetailsEpIdx = 0;
            for (var ei = 0; ei < vodDetailsEpisodes.length; ei++) {
                if (vodDetailsEpisodes[ei] && !isItemWatched(vodDetailsEpisodes[ei].id)) {
                    vodDetailsEpIdx = ei;
                    break;
                }
            }
            return;
        }
        if (api && typeof api.fetchSeriesSeasons === 'function') {
            var reqId = String(item.id || '');
            vodDetailsSeasonsLoading = true;
            api.fetchSeriesSeasons(item).then(function(seasons) {
                var list = Array.isArray(seasons) ? seasons : [];
                item._loadedSeasons = list;
                if (!vodDetailsModalOpen || !vodDetailsItem || String(vodDetailsItem.id || '') !== reqId) {
                    return;
                }
                vodDetailsSeasonsLoading = false;
                vodDetailsSeasons = list;
                selectVodDetailsSeason(0);
            }).catch(function() {
                if (vodDetailsModalOpen && vodDetailsItem && String(vodDetailsItem.id || '') === reqId) {
                    vodDetailsSeasonsLoading = false;
                    renderVodDetailsInlineShelves(vodDetailsItem);
                }
            });
        }
    }

    function renderVodDetailsInlineShelves(item) {
        var epSec = document.getElementById('vod-details-episodes-section');
        var seasonsBar = document.getElementById('vod-details-seasons-bar');
        var epListEl = document.getElementById('vod-details-episodes-list');
        var epCountEl = document.getElementById('vod-details-episodes-count');
        var simSec = document.getElementById('vod-details-similar-section');
        var simListEl = document.getElementById('vod-details-similar-list');

        vodDetailsSeasonBtns = [];
        vodDetailsEpCards = [];
        vodDetailsSimilarCards = [];

        if (!item) return;
        var isSer = Boolean(item.isSeries && !item.isEpisode);

        if (isSer) {
            if (simSec) simSec.style.display = 'none';
            if (epSec) epSec.style.display = 'block';
            if (seasonsBar) {
                seasonsBar.innerHTML = '';
                for (var s = 0; s < vodDetailsSeasons.length; s++) {
                    (function(sObj, sIdx) {
                        var btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'vod-season-pill' + (sIdx === vodDetailsSeasonIdx ? ' active' : '');
                        btn.textContent = String(sObj.name || sObj.title || ('Season ' + (sObj.season_number || (sIdx + 1))));
                        btn.onclick = function(ev) {
                            if (ev && ev.stopPropagation) ev.stopPropagation();
                            vodDetailsFocusZone = 'seasons';
                            selectVodDetailsSeason(sIdx);
                        };
                        seasonsBar.appendChild(btn);
                        vodDetailsSeasonBtns.push({ el: btn, idx: sIdx });
                    })(vodDetailsSeasons[s], s);
                }
            }
            if (epCountEl) {
                epCountEl.textContent = vodDetailsSeasonsLoading
                    ? tr('vod_details_loading_eps', null, 'Loading...')
                    : (vodDetailsEpisodes.length > 0 ? (vodDetailsEpisodes.length + ' ' + tr('vod_details_ep_unit', null, 'Episodes')) : '');
            }
            if (epListEl) {
                epListEl.innerHTML = '';
                if (vodDetailsSeasonsLoading) {
                    var loadMsg = document.createElement('div');
                    loadMsg.className = 'vod-shelf-status';
                    loadMsg.textContent = tr('vod_details_loading_eps', null, 'Loading episodes...');
                    epListEl.appendChild(loadMsg);
                } else if (vodDetailsEpisodes.length === 0) {
                    var emptyMsg = document.createElement('div');
                    emptyMsg.className = 'vod-shelf-status';
                    emptyMsg.textContent = tr('vod_details_no_eps', null, 'Press Seasons & Episodes above to browse episodes.');
                    epListEl.appendChild(emptyMsg);
                } else {
                    var frag = document.createDocumentFragment ? document.createDocumentFragment() : null;
                    for (var e = 0; e < vodDetailsEpisodes.length; e++) {
                        (function(ep, eIdx) {
                            var card = document.createElement('button');
                            card.type = 'button';
                            var watched = isItemWatched(ep.id);
                            var resInfo = getResumeInfo(ep.id);
                            var pct = (resInfo && resInfo.dur > 0 && resInfo.pos > 15)
                                ? Math.min(100, Math.max(4, Math.round((resInfo.pos / resInfo.dur) * 100)))
                                : (watched ? 100 : 0);
                            card.className = 'vod-ep-card' + (watched ? ' is-watched' : '');
                            var epNum = ep.episodeNum || ep.epNum || (eIdx + 1);
                            var epNumLabel = 'E' + (epNum < 10 ? ('0' + epNum) : String(epNum));

                            var topRow = document.createElement('div');
                            topRow.className = 'vod-ep-card-top';
                            var numSpan = document.createElement('span');
                            numSpan.className = 'vod-ep-num';
                            numSpan.textContent = epNumLabel;
                            topRow.appendChild(numSpan);
                            if (watched) {
                                var wSpan = document.createElement('span');
                                wSpan.className = 'vod-ep-watched';
                                wSpan.textContent = '✓';
                                topRow.appendChild(wSpan);
                            } else if (resInfo && resInfo.pos > 15) {
                                var rSpan = document.createElement('span');
                                rSpan.className = 'vod-ep-resume';
                                rSpan.textContent = formatTimeHMS(resInfo.pos);
                                topRow.appendChild(rSpan);
                            } else if (isValidRuntimeStr(ep.runtime)) {
                                var durSpan = document.createElement('span');
                                durSpan.className = 'vod-ep-dur';
                                durSpan.textContent = formatRuntimeDisplay(ep.runtime);
                                topRow.appendChild(durSpan);
                            }

                            var titleDiv = document.createElement('div');
                            titleDiv.className = 'vod-ep-title';
                            titleDiv.textContent = String(ep.name || ('Episode ' + epNum));

                            card.appendChild(topRow);
                            card.appendChild(titleDiv);

                            if (pct > 0) {
                                var pTrack = document.createElement('div');
                                pTrack.className = 'vod-ep-prog-track';
                                var pFill = document.createElement('div');
                                pFill.className = 'vod-ep-prog-fill';
                                pFill.style.width = pct + '%';
                                pTrack.appendChild(pFill);
                                card.appendChild(pTrack);
                            }

                            card.onclick = function(ev) {
                                if (ev && ev.stopPropagation) ev.stopPropagation();
                                vodDetailsFocusZone = 'episodes';
                                vodDetailsEpIdx = eIdx;
                                updateVodDetailsFocus();
                                playVodDetailsEpisodeNow(ep, eIdx);
                            };
                            if (frag) frag.appendChild(card);
                            else epListEl.appendChild(card);
                            vodDetailsEpCards.push({ el: card, ep: ep, idx: eIdx });
                        })(vodDetailsEpisodes[e], e);
                    }
                    if (frag) epListEl.appendChild(frag);
                }
            }
            return;
        }

        // Movie: inline "More Like This" strip matched locally (zero extra API calls; 6 visible at once, scroll right for more)
        if (epSec) epSec.style.display = 'none';
        var pool = collectLocalSimilarVodPool(item);
        vodDetailsSimilarItems = findSimilarVodItems(item, pool, 18);
        var simCountEl = document.getElementById('vod-details-similar-count');
        if (simSec && simListEl) {
            simListEl.innerHTML = '';
            simListEl.scrollLeft = 0;
            if (vodDetailsSimilarItems.length === 0) {
                simSec.style.display = 'none';
                if (simCountEl) simCountEl.textContent = '';
            } else {
                simSec.style.display = 'block';
                if (simCountEl) {
                    simCountEl.textContent = vodDetailsSimilarItems.length > 6
                        ? ('1 / ' + vodDetailsSimilarItems.length + ' \u2022 \u25c0\u25b6')
                        : String(vodDetailsSimilarItems.length);
                }
                var sFrag = document.createDocumentFragment ? document.createDocumentFragment() : null;
                for (var m = 0; m < vodDetailsSimilarItems.length; m++) {
                    (function(simItem, mIdx) {
                        var sCard = document.createElement('button');
                        sCard.type = 'button';
                        sCard.className = 'vod-similar-card';
                        var posterWrap = document.createElement('div');
                        posterWrap.className = 'vod-similar-poster';
                        var simPoster = simItem.poster || simItem.logo || '';
                        var optSimPoster = (typeof optimizePosterImageUrl === 'function') ? optimizePosterImageUrl(simPoster, true) : simPoster;
                        if (optSimPoster && !(typeof isLogoUrlFailed === 'function' && isLogoUrlFailed(optSimPoster))) {
                            var img = document.createElement('img');
                            img.alt = '';
                            img.loading = 'lazy';
                            img.decoding = 'async';
                            img.src = optSimPoster;
                            img.onerror = function() { img.style.display = 'none'; };
                            posterWrap.appendChild(img);
                        }
                        var fallbackMono = document.createElement('span');
                        fallbackMono.className = 'vod-similar-fallback';
                        fallbackMono.textContent = String(simItem.name || '').slice(0, 22);
                        posterWrap.appendChild(fallbackMono);

                        var nameEl = document.createElement('div');
                        nameEl.className = 'vod-similar-name';
                        nameEl.textContent = String(simItem.name || '');

                        var subMeta = [];
                        var simYr = extractValidReleaseYear(simItem.year || '', simItem.name || '');
                        if (simYr) subMeta.push(simYr);
                        if (simItem.rating) subMeta.push('★ ' + String(simItem.rating).slice(0, 4));
                        var metaLine = document.createElement('div');
                        metaLine.className = 'vod-similar-meta';
                        metaLine.textContent = subMeta.join(' · ');

                        sCard.appendChild(posterWrap);
                        sCard.appendChild(nameEl);
                        sCard.appendChild(metaLine);
                        sCard.onclick = function(ev) {
                            if (ev && ev.stopPropagation) ev.stopPropagation();
                            openVodDetailsModal(simItem);
                        };
                        if (sFrag) sFrag.appendChild(sCard);
                        else simListEl.appendChild(sCard);
                        vodDetailsSimilarCards.push({ el: sCard, item: simItem, idx: mIdx });
                    })(vodDetailsSimilarItems[m], m);
                }
                if (sFrag) simListEl.appendChild(sFrag);
            }
        }
    }

    function buildVodDetailsActionDefs(item) {
        var isSer = Boolean(item && item.isSeries && !item.isEpisode);
        var resumeInfo = (!isSer && item) ? getResumeInfo(item.id) : null;
        var serProg = isSer ? getSeriesOrSeasonProgressSummary(item) : null;
        var isWatched = (!isSer && item) ? isItemWatched(item.id) : false;
        var isFav = item ? isFavItem(item) : false;
        var primary = [];

        if (isSer) {
            primary.push({
                id: 'episodes',
                cta: true,
                label: '📺 ' + tr('vod_details_episodes', null, 'Seasons & Episodes'),
                fn: function() {
                    if (vodDetailsEpCards.length > 0) {
                        vodDetailsFocusZone = 'episodes';
                        updateVodDetailsFocus();
                    } else if (vodDetailsSeasonBtns.length > 0) {
                        vodDetailsFocusZone = 'seasons';
                        updateVodDetailsFocus();
                    } else {
                        closeVodDetailsModal(true);
                        stepIntoSeries(item);
                    }
                }
            });
            if (serProg && serProg.nextLabel) {
                primary.push({
                    id: 'continue_ep',
                    cta: false,
                    label: '▶ ' + tr('qa_continue_ep', { ep: serProg.nextLabel }, 'Continue ' + serProg.nextLabel),
                    fn: function() {
                        closeVodDetailsModal(true);
                        continueSeriesOrSeasonDirect(item);
                    }
                });
            }
        } else if (resumeInfo && resumeInfo.pos > 15) {
            primary.push({
                id: 'resume',
                cta: true,
                label: '↺ ' + tr('pill_resume', null, 'Resume') + ' ' + formatTimeHMS(resumeInfo.pos),
                fn: function() {
                    playVodDetailsMovieNow(item, false);
                }
            });
            primary.push({
                id: 'start_over',
                cta: false,
                label: '▶ ' + tr('vod_details_start_over', null, 'Start Over'),
                fn: function() {
                    playVodDetailsMovieNow(item, true);
                }
            });
        } else {
            primary.push({
                id: 'play',
                cta: true,
                label: '▶ ' + tr('vod_details_play_movie', null, 'Play Movie'),
                fn: function() {
                    playVodDetailsMovieNow(item, false);
                }
            });
        }

        primary.push({
            id: 'trailer',
            cta: false,
            label: '🎬 ' + tr('qa_trailer', null, 'Trailer'),
            fn: function() {
                openTrailerModalForSelected();
            }
        });
        primary.push({
            id: 'favorite',
            cta: false,
            activeState: isFav,
            label: (isFav ? '★ ' : '☆ ') + tr('vcat_favorites', null, 'Favorites'),
            fn: function() {
                toggleFavorite(item);
                refreshVodDetailsModal(false);
            }
        });
        if (!isSer) {
            primary.push({
                id: 'watched',
                cta: false,
                activeState: isWatched,
                label: isWatched ? ('○ ' + tr('qa_mark_unwatched', null, 'Mark Unwatched')) : ('✓ ' + tr('qa_mark_watched', null, 'Mark Watched')),
                fn: function() {
                    toggleItemWatched(item);
                    lastQuickActionSig = '';
                    refreshVodDetailsModal(false);
                }
            });
        }
        primary.push({
            id: 'tracks',
            cta: false,
            label: '🔊 ' + tr('qa_audio_subs', null, 'Audio / Subs'),
            fn: function() {
                openTracksModal('audio');
            }
        });
        primary.push({
            id: 'more_toggle',
            cta: false,
            activeState: vodDetailsMoreOpen,
            label: vodDetailsMoreOpen ? ('✕ ' + tr('qa_fewer_tools', null, 'Fewer Tools')) : ('⚙ ' + tr('qa_more_tools', null, 'More Tools')),
            fn: function() {
                vodDetailsMoreOpen = !vodDetailsMoreOpen;
                refreshVodDetailsModal(false);
                if (vodDetailsMoreOpen && vodDetailsMoreBtns.length > 0) {
                    vodDetailsFocusZone = 'more';
                    vodDetailsMoreIdx = 0;
                    updateVodDetailsFocus();
                } else {
                    vodDetailsFocusZone = 'actions';
                    updateVodDetailsFocus();
                }
            }
        });

        var moreTools = [];
        if (!isSer && resumeInfo) {
            moreTools.push({
                id: 'remove_continue',
                label: '✕ ' + tr('qa_remove_continue', null, 'Remove Continue'),
                fn: function() {
                    removeFromContinueWatching(item);
                    refreshVodDetailsModal(false);
                }
            });
        }
        if (!isSer) {
            moreTools.push({
                id: 'bookmark',
                label: '🔖 ' + tr('qa_bookmark', null, 'Bookmark'),
                fn: function() {
                    saveOrJumpVodBookmark();
                    refreshVodDetailsModal(false);
                }
            });
        }
        moreTools.push({
            id: 'hide_item',
            label: '🚫 ' + tr('qa_hide_item', null, 'Hide / Unhide Item'),
            fn: function() {
                toggleHideItem(item);
                closeVodDetailsModal(false);
            }
        });
        moreTools.push({
            id: 'test_stream',
            label: '⚡ ' + tr('qa_test_stream', null, 'Test Stream'),
            fn: function() {
                runStreamHealthProbe();
            }
        });
        moreTools.push({
            id: 'aspect',
            label: '📐 ' + tr('qa_aspect_ratio', null, 'Aspect Ratio'),
            fn: function() {
                toggleAspectRatio();
            }
        });
        moreTools.push({
            id: 'sleep',
            label: '⏱ ' + tr('qa_sleep_timer', null, 'Sleep Timer'),
            fn: function() {
                cycleSleepTimer();
            }
        });

        return { primary: primary, more: moreTools };
    }

    function syncVodDetailsSynopsisHint() {
        var synEl = document.getElementById('vod-details-synopsis');
        var hintEl = document.getElementById('vod-details-synopsis-hint');
        if (!synEl || !hintEl) {
            return false;
        }
        var canScroll = canElementScrollVertically(synEl);
        if (!canScroll) {
            hintEl.classList.remove('visible');
            hintEl.textContent = '';
            return false;
        }
        hintEl.classList.add('visible');
        hintEl.textContent = (vodDetailsFocusZone === 'synopsis')
            ? tr('vod_details_scrolling_hint', null, '\u25b2\u25bc Scrolling Synopsis \u2022 OK / DOWN: Continue')
            : tr('vod_details_scroll_hint', null, '\u25bc Press DOWN to scroll synopsis');
        return true;
    }

    function scrollVodDetailsChildIntoView(container, el, axis) {
        if (!container || !el || !container.getBoundingClientRect || !el.getBoundingClientRect) return;
        var cRect = container.getBoundingClientRect();
        var eRect = el.getBoundingClientRect();
        var pad = 28;
        if (axis === 'x') {
            if (eRect.left < cRect.left + pad) {
                container.scrollLeft = Math.max(0, container.scrollLeft - ((cRect.left + pad) - eRect.left));
            } else if (eRect.right > cRect.right - pad) {
                container.scrollLeft = container.scrollLeft + (eRect.right - (cRect.right - pad));
            }
        } else {
            if (eRect.top < cRect.top + pad) {
                container.scrollTop = Math.max(0, container.scrollTop - ((cRect.top + pad) - eRect.top));
            } else if (eRect.bottom > cRect.bottom - pad) {
                container.scrollTop = container.scrollTop + (eRect.bottom - (cRect.bottom - pad));
            }
        }
    }

    function updateVodDetailsFocus() {
        var synEl = document.getElementById('vod-details-synopsis');
        var backBtn = document.getElementById('btn-vod-details-back');
        var modalEl = document.getElementById('vod-details-modal');
        var rightColEl = modalEl ? modalEl.querySelector('.vod-details-right') : null;
        var i;
        var focusedNode = null;
        if (backBtn) {
            backBtn.classList.toggle('focused', vodDetailsFocusZone === 'back');
        }
        for (i = 0; i < vodDetailsActionBtns.length; i++) {
            if (vodDetailsActionBtns[i] && vodDetailsActionBtns[i].el) {
                var aFoc = (vodDetailsFocusZone === 'actions' && i === vodDetailsActionIdx);
                vodDetailsActionBtns[i].el.classList.toggle('focused', aFoc);
                if (aFoc) focusedNode = vodDetailsActionBtns[i].el;
            }
        }
        for (i = 0; i < vodDetailsMoreBtns.length; i++) {
            if (vodDetailsMoreBtns[i] && vodDetailsMoreBtns[i].el) {
                var mFoc = (vodDetailsFocusZone === 'more' && i === vodDetailsMoreIdx);
                vodDetailsMoreBtns[i].el.classList.toggle('focused', mFoc);
                if (mFoc) focusedNode = vodDetailsMoreBtns[i].el;
            }
        }
        if (synEl) {
            var sFoc = (vodDetailsFocusZone === 'synopsis');
            synEl.classList.toggle('focused', sFoc);
            if (sFoc) focusedNode = synEl;
        }
        var activeChipEntry = (vodDetailsChipRows[vodDetailsChipRowIdx] && vodDetailsChipRows[vodDetailsChipRowIdx][vodDetailsChipColIdx])
            ? vodDetailsChipRows[vodDetailsChipRowIdx][vodDetailsChipColIdx]
            : null;
        if (activeChipEntry && typeof activeChipEntry.flatIdx === 'number') {
            vodDetailsChipIdx = activeChipEntry.flatIdx;
        }
        for (i = 0; i < vodDetailsChipBtns.length; i++) {
            if (vodDetailsChipBtns[i] && vodDetailsChipBtns[i].el) {
                var cFoc = (vodDetailsFocusZone === 'chips' && i === vodDetailsChipIdx);
                vodDetailsChipBtns[i].el.classList.toggle('focused', cFoc);
                if (cFoc) focusedNode = vodDetailsChipBtns[i].el;
            }
        }
        for (i = 0; i < vodDetailsSeasonBtns.length; i++) {
            if (vodDetailsSeasonBtns[i] && vodDetailsSeasonBtns[i].el) {
                var seaFoc = (vodDetailsFocusZone === 'seasons' && i === vodDetailsSeasonIdx);
                vodDetailsSeasonBtns[i].el.classList.toggle('focused', seaFoc);
                if (seaFoc) focusedNode = vodDetailsSeasonBtns[i].el;
            }
        }
        for (i = 0; i < vodDetailsEpCards.length; i++) {
            if (vodDetailsEpCards[i] && vodDetailsEpCards[i].el) {
                var epFoc = (vodDetailsFocusZone === 'episodes' && i === vodDetailsEpIdx);
                vodDetailsEpCards[i].el.classList.toggle('focused', epFoc);
                if (epFoc) focusedNode = vodDetailsEpCards[i].el;
            }
        }
        for (i = 0; i < vodDetailsSimilarCards.length; i++) {
            if (vodDetailsSimilarCards[i] && vodDetailsSimilarCards[i].el) {
                var simFoc = (vodDetailsFocusZone === 'similar' && i === vodDetailsSimilarIdx);
                vodDetailsSimilarCards[i].el.classList.toggle('focused', simFoc);
                if (simFoc) focusedNode = vodDetailsSimilarCards[i].el;
            }
        }
        if (vodDetailsFocusZone === 'back') {
            if (rightColEl) rightColEl.scrollTop = 0;
        } else if (focusedNode) {
            if (vodDetailsFocusZone === 'seasons') {
                scrollVodDetailsChildIntoView(document.getElementById('vod-details-seasons-bar'), focusedNode, 'x');
            } else if (vodDetailsFocusZone === 'episodes') {
                scrollVodDetailsChildIntoView(document.getElementById('vod-details-episodes-list'), focusedNode, 'x');
            } else if (vodDetailsFocusZone === 'similar') {
                scrollVodDetailsChildIntoView(document.getElementById('vod-details-similar-list'), focusedNode, 'x');
                var simCnt = document.getElementById('vod-details-similar-count');
                if (simCnt && vodDetailsSimilarCards.length > 0) {
                    simCnt.textContent = (vodDetailsSimilarIdx + 1) + ' / ' + vodDetailsSimilarCards.length + ' \u2022 \u25c0\u25b6';
                }
            }
            if (rightColEl) {
                scrollVodDetailsChildIntoView(rightColEl, focusedNode, 'y');
            }
        }
        syncVodDetailsSynopsisHint();
    }

    function refreshVodDetailsModal(resetScroll) {
        if (!vodDetailsModalOpen || !vodDetailsItem) {
            return;
        }
        var item = vodDetailsItem;
        var isSer = Boolean(item.isSeries && !item.isEpisode);

        // Top kicker & category
        var typeEl = document.getElementById('vod-details-type');
        var catEl = document.getElementById('vod-details-cat');
        if (typeEl) {
            typeEl.textContent = isSer ? tr('vod_type_series', null, 'TV SERIES') : tr('vod_type_movie', null, 'MOVIE');
        }
        if (catEl) {
            var resolvedCatTitle = '';
            var catPool = isSer ? (typeof seriesCats !== 'undefined' ? seriesCats : null) : (typeof vodCats !== 'undefined' ? vodCats : null);
            if (catPool && item.catId !== undefined && item.catId !== null) {
                for (var ci = 0; ci < catPool.length; ci++) {
                    if (catPool[ci] && String(catPool[ci].id) === String(item.catId) && catPool[ci].title) { resolvedCatTitle = catPool[ci].title; break; }
                }
            }
            var activeModeNow = (typeof getActiveContentModeId === 'function') ? getActiveContentModeId() : '';
            var curCat = (!resolvedCatTitle && activeModeNow === (isSer ? 'series' : 'vod') && typeof currentCats !== 'undefined' && currentCats[catIdx]) ? currentCats[catIdx] : null;
            catEl.textContent = resolvedCatTitle || (curCat && curCat.title) || (isSer ? tr('mode_series', null, 'Series') : tr('mode_vod', null, 'Movies'));
        }

        // Background Live TV indicator pill
        var livePillEl = document.getElementById('vod-details-live-pill');
        var liveTextEl = document.getElementById('vod-details-live-text');
        var hasBgLiveTv = Boolean(
            currentPlayingItem &&
            !currentPlayingItem.isVod &&
            !currentPlayingItem.isSeries &&
            (activePlaybackBackend !== 'none' || avplayRectReopenInFlight)
        );
        if (livePillEl) {
            livePillEl.style.display = hasBgLiveTv ? 'inline-flex' : 'none';
            if (hasBgLiveTv && liveTextEl) {
                liveTextEl.textContent = tr('vod_details_live_bg', { ch: currentPlayingItem.name || 'Live TV' }, 'Live TV running: ' + String(currentPlayingItem.name || 'Live TV').slice(0, 32));
            }
        }

        // Poster & blurred cinema backdrop
        var posterFrameEl = document.getElementById('vod-details-poster-frame');
        var posterImgEl = document.getElementById('vod-details-poster-img');
        var fallbackTitleEl = document.getElementById('vod-details-poster-fallback-title');
        var backdropEl = document.getElementById('vod-details-backdrop');
        if (fallbackTitleEl) {
            fallbackTitleEl.textContent = item.name || '';
        }
        var rawPoster = item.poster || item.logo || '';
        var resolvedPoster = (typeof optimizePosterImageUrl === 'function') ? optimizePosterImageUrl(rawPoster, false) : rawPoster;
        if (posterImgEl && posterFrameEl) {
            if (resolvedPoster && !(typeof isLogoUrlFailed === 'function' && isLogoUrlFailed(resolvedPoster))) {
                if (posterImgEl.getAttribute('src') !== resolvedPoster) {
                    posterImgEl.classList.remove('visible');
                    posterFrameEl.classList.remove('has-poster');
                    posterImgEl.src = resolvedPoster;
                } else if (posterImgEl.complete && posterImgEl.naturalWidth > 0) {
                    posterImgEl.classList.add('visible');
                    posterFrameEl.classList.add('has-poster');
                }
            } else {
                posterImgEl.classList.remove('visible');
                posterImgEl.removeAttribute('src');
                posterFrameEl.classList.remove('has-poster');
            }
        }
        if (backdropEl) {
            var rawBg = item.backdrop || rawPoster || '';
            var resolvedBg = (typeof optimizePosterImageUrl === 'function') ? optimizePosterImageUrl(rawBg, false) : rawBg;
            if (resolvedBg && !(typeof isLogoUrlFailed === 'function' && isLogoUrlFailed(resolvedBg))) {
                backdropEl.style.backgroundImage = 'url("' + resolvedBg.replace(/"/g, '%22') + '")';
                backdropEl.classList.add('has-image');
            } else {
                backdropEl.style.backgroundImage = '';
                backdropEl.classList.remove('has-image');
            }
        }

        // Watch progress card (Movie resume or Series episode progress)
        var progCardEl = document.getElementById('vod-details-progress-card');
        var progLblEl = document.getElementById('vod-details-progress-label');
        var progPctEl = document.getElementById('vod-details-progress-pct');
        var progFillEl = document.getElementById('vod-details-progress-fill');
        var resumeInfo = !isSer ? getResumeInfo(item.id) : null;
        var serProg = isSer ? getSeriesOrSeasonProgressSummary(item) : null;
        var showProg = false;
        var progPct = 0;
        var progText = '';
        if (resumeInfo && resumeInfo.pos > 15) {
            showProg = true;
            progPct = (resumeInfo.dur > 0) ? Math.min(100, Math.max(2, Math.round((resumeInfo.pos / resumeInfo.dur) * 100))) : 0;
            progText = tr('pill_resume', null, 'Resume') + ' ' + formatTimeHMS(resumeInfo.pos);
        } else if (serProg && serProg.total > 0 && serProg.watched > 0) {
            showProg = true;
            progPct = Math.min(100, Math.max(0, Number(serProg.pct) || 0));
            progText = serProg.completed
                ? tr('season_complete_frac', { watched: serProg.watched, total: serProg.total }, 'Complete (' + serProg.watched + '/' + serProg.total + ')')
                : (serProg.watched + '/' + serProg.total + ' ' + tr('pill_watched', null, 'Watched'));
        }
        if (progCardEl) {
            progCardEl.style.display = showProg ? 'block' : 'none';
            if (showProg) {
                if (progLblEl) { progLblEl.textContent = progText; }
                if (progPctEl) { progPctEl.textContent = progPct > 0 ? (progPct + '%') : ''; }
                if (progFillEl) { progFillEl.style.width = progPct + '%'; }
            }
        }

        // Left technical strip (quality, probed tracks, bookmark)
        var qualityTag = '';
        if (/\b(4K|UHD|2160p)\b/i.test(item.name || '')) {
            qualityTag = '4K UHD';
        } else if (/\b(FHD|1080p)\b/i.test(item.name || '')) {
            qualityTag = '1080p FHD';
        } else if (/\b(720p|HD)\b/i.test(item.name || '')) {
            qualityTag = 'HD';
        }
        var techEl = document.getElementById('vod-details-tech-strip');
        if (techEl) {
            var techItems = [];
            var probeKey = getPrePlaybackProbeKey(item);
            var probed = probeKey ? previewTrackProbeCache[probeKey] : null;
            if (probed && probed.status === 'ready') {
                var aLen = Array.isArray(probed.audio) ? probed.audio.length : 0;
                var sLen = Array.isArray(probed.subtitles) ? probed.subtitles.length : 0;
                if (aLen > 0 || sLen > 0) {
                    techItems.push({ text: '🔊 ' + tr('pill_audio_subs_count', { a: aLen, s: sLen }, aLen + ' Audio · ' + sLen + ' Subs'), cls: '' });
                }
            }
            var bmSec = !isSer ? getVodBookmarkSec(item.id) : 0;
            if (bmSec > 0) {
                techItems.push({ text: '🔖 ' + formatTimeHMS(bmSec), cls: '' });
            }
            if (!isSer && isItemWatched(item.id)) {
                techItems.push({ text: '✓ ' + tr('pill_watched', null, 'Watched'), cls: 'tech-green' });
            }
            techEl.innerHTML = '';
            if (techItems.length > 0) {
                for (var t = 0; t < techItems.length; t++) {
                    var tSpan = document.createElement('span');
                    tSpan.className = 'vod-details-tech-item' + (techItems[t].cls ? (' ' + techItems[t].cls) : '');
                    tSpan.textContent = techItems[t].text;
                    techEl.appendChild(tSpan);
                }
                techEl.style.display = 'flex';
            } else {
                techEl.style.display = 'none';
            }
        }

        // Hero title
        var titleEl = document.getElementById('vod-details-title');
        if (titleEl) {
            titleEl.textContent = item.name || '';
        }

        // Clean typographic metadata line (dot-separated, zero pill clutter)
        var metaEl = document.getElementById('vod-details-meta');
        if (metaEl) {
            var metaSegs = [];
            var validYr = extractValidReleaseYear(item.year || '', item.name || '');
            if (validYr) {
                metaSegs.push({ text: validYr, cls: '' });
            }
            if (isValidRuntimeStr(item.runtime)) {
                metaSegs.push({ text: formatRuntimeDisplay(item.runtime), cls: '' });
            }
            if (item.rating) {
                var rNum = parseFloat(String(item.rating).replace(',', '.'));
                var rDisp = (!isNaN(rNum) && isFinite(rNum) && rNum > 0) ? rNum.toFixed(1).replace(/\.0$/, '') : String(item.rating);
                metaSegs.push({ text: '★ ' + rDisp + ' IMDb', cls: 'vod-meta-rating' });
            }
            if (item.genre) {
                metaSegs.push({ text: String(item.genre).trim(), cls: '' });
            }
            if (qualityTag) {
                metaSegs.push({ text: qualityTag, cls: 'vod-meta-quality' });
            }
            if (!isSer && isItemWatched(item.id)) {
                metaSegs.push({ text: '✓ ' + tr('pill_watched', null, 'Watched'), cls: 'vod-meta-watched' });
            }
            metaEl.innerHTML = '';
            for (var m = 0; m < metaSegs.length; m++) {
                if (m > 0) {
                    var dot = document.createElement('span');
                    dot.className = 'vod-meta-dot';
                    dot.textContent = '·';
                    metaEl.appendChild(dot);
                }
                var mSpan = document.createElement('span');
                mSpan.className = 'vod-meta-seg' + (metaSegs[m].cls ? (' ' + metaSegs[m].cls) : '');
                mSpan.textContent = metaSegs[m].text;
                metaEl.appendChild(mSpan);
            }
        }

        // Primary Actions & Secondary Tools
        var actDefs = buildVodDetailsActionDefs(item);
        var actionsBarEl = document.getElementById('vod-details-actions');
        var moreBarEl = document.getElementById('vod-details-more-bar');
        vodDetailsActionBtns = [];
        vodDetailsMoreBtns = [];
        if (actionsBarEl) {
            actionsBarEl.innerHTML = '';
            for (var a = 0; a < actDefs.primary.length; a++) {
                (function(def, idx) {
                    var btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'vod-detail-btn' +
                        (def.cta ? ' btn-cta' : '') +
                        (def.activeState ? ' btn-active-state' : '');
                    btn.setAttribute('data-vod-action', def.id);
                    btn.textContent = def.label;
                    btn.onclick = function(ev) {
                        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                        vodDetailsFocusZone = 'actions';
                        vodDetailsActionIdx = idx;
                        updateVodDetailsFocus();
                        def.fn();
                    };
                    actionsBarEl.appendChild(btn);
                    vodDetailsActionBtns.push({ id: def.id, el: btn, fn: def.fn });
                })(actDefs.primary[a], a);
            }
        }
        if (moreBarEl) {
            moreBarEl.innerHTML = '';
            moreBarEl.style.display = (vodDetailsMoreOpen && actDefs.more.length > 0) ? 'flex' : 'none';
            if (vodDetailsMoreOpen) {
                for (var b = 0; b < actDefs.more.length; b++) {
                    (function(mDef, mIdx) {
                        var mBtn = document.createElement('button');
                        mBtn.type = 'button';
                        mBtn.className = 'vod-detail-btn btn-secondary-tool';
                        mBtn.setAttribute('data-vod-more', mDef.id);
                        mBtn.textContent = mDef.label;
                        mBtn.onclick = function(ev) {
                            if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                            vodDetailsFocusZone = 'more';
                            vodDetailsMoreIdx = mIdx;
                            updateVodDetailsFocus();
                            mDef.fn();
                        };
                        moreBarEl.appendChild(mBtn);
                        vodDetailsMoreBtns.push({ id: mDef.id, el: mBtn, fn: mDef.fn });
                    })(actDefs.more[b], b);
                }
            }
        }

        // Pure Synopsis (clean, spacious, zero collision with Cast/Director!)
        var synEl = document.getElementById('vod-details-synopsis');
        if (synEl) {
            var plotText = String(item.desc || '').trim() || tr('pill_no_synopsis', null, 'No synopsis available.');
            if (synEl.textContent !== plotText) {
                synEl.textContent = plotText;
            }
            if (resetScroll) {
                synEl.scrollTop = 0;
            }
        }

        // Structured Credits & Clickable Discovery Chips (Genres / Director / Cast)
        var creditsEl = document.getElementById('vod-details-credits');
        vodDetailsChipBtns = [];
        vodDetailsChipRows = [];
        if (creditsEl) {
            creditsEl.innerHTML = '';
            var allTags = extractDiscoveryTagsForItem(item);
            var grouped = { genre: [], director: [], actor: [] };
            for (var g = 0; g < allTags.length; g++) {
                if (grouped[allTags[g].type]) {
                    grouped[allTags[g].type].push(allTags[g]);
                }
            }
            var activeKey = (activeDiscoveryFilter && activeDiscoveryFilter.query)
                ? (activeDiscoveryFilter.type + ':' + activeDiscoveryFilter.query.toLowerCase())
                : '';
            var rowSpecs = [
                { type: 'genre', label: tr('vod_details_genres', null, 'Genres'), list: grouped.genre },
                { type: 'director', label: tr('pill_director', null, 'Director'), list: grouped.director },
                { type: 'actor', label: tr('pill_cast', null, 'Cast'), list: grouped.actor }
            ];
            var rowsAdded = 0;
            for (var rs = 0; rs < rowSpecs.length; rs++) {
                var spec = rowSpecs[rs];
                if (!spec.list || spec.list.length === 0) {
                    continue;
                }
                var thisRowIdx = rowsAdded;
                rowsAdded++;
                var rowEl = document.createElement('div');
                rowEl.className = 'vod-credit-row';
                var lblEl = document.createElement('div');
                lblEl.className = 'vod-credit-label';
                lblEl.textContent = spec.label;
                var chipsWrap = document.createElement('div');
                chipsWrap.className = 'vod-credit-chips';
                var rowEntries = [];
                for (var c = 0; c < spec.list.length; c++) {
                    (function(tagObj, rIdx, cIdx, flatIdx) {
                        var cBtn = document.createElement('button');
                        cBtn.type = 'button';
                        var isAct = activeKey && activeKey === (tagObj.type + ':' + tagObj.query.toLowerCase());
                        cBtn.className = 'vod-detail-chip chip-' + tagObj.type + (isAct ? ' active-chip' : '');
                        cBtn.textContent = tagObj.query;
                        cBtn.setAttribute('data-disc-type', tagObj.type);
                        cBtn.setAttribute('data-disc-query', tagObj.query);
                        cBtn.onclick = function(ev) {
                            if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                            vodDetailsChipRowIdx = rIdx;
                            vodDetailsChipColIdx = cIdx;
                            vodDetailsChipIdx = flatIdx;
                            closeVodDetailsModal(false);
                            applyMetadataDiscoveryFilter(tagObj.type, tagObj.query);
                        };
                        chipsWrap.appendChild(cBtn);
                        var entry = { el: cBtn, type: tagObj.type, query: tagObj.query, flatIdx: flatIdx };
                        vodDetailsChipBtns.push(entry);
                        rowEntries.push(entry);
                    })(spec.list[c], thisRowIdx, c, vodDetailsChipBtns.length);
                }
                vodDetailsChipRows.push(rowEntries);
                rowEl.appendChild(lblEl);
                rowEl.appendChild(chipsWrap);
                creditsEl.appendChild(rowEl);
            }
            creditsEl.style.display = rowsAdded > 0 ? 'flex' : 'none';
        }

        // Render Feature #3 inline Series Seasons/Episodes or Movie "More Like This"
        renderVodDetailsInlineShelves(item);

        // Clamp indices & focus zone safely
        if (vodDetailsActionIdx >= vodDetailsActionBtns.length) {
            vodDetailsActionIdx = Math.max(0, vodDetailsActionBtns.length - 1);
        }
        if (vodDetailsMoreIdx >= vodDetailsMoreBtns.length) {
            vodDetailsMoreIdx = Math.max(0, vodDetailsMoreBtns.length - 1);
        }
        if (vodDetailsChipRowIdx >= vodDetailsChipRows.length) {
            vodDetailsChipRowIdx = Math.max(0, vodDetailsChipRows.length - 1);
        }
        var curChipRow = vodDetailsChipRows[vodDetailsChipRowIdx] || [];
        if (vodDetailsChipColIdx >= curChipRow.length) {
            vodDetailsChipColIdx = Math.max(0, curChipRow.length - 1);
        }
        if (vodDetailsChipIdx >= vodDetailsChipBtns.length) {
            vodDetailsChipIdx = Math.max(0, vodDetailsChipBtns.length - 1);
        }
        if (vodDetailsSeasonIdx >= vodDetailsSeasonBtns.length) {
            vodDetailsSeasonIdx = Math.max(0, vodDetailsSeasonBtns.length - 1);
        }
        if (vodDetailsEpIdx >= vodDetailsEpCards.length) {
            vodDetailsEpIdx = Math.max(0, vodDetailsEpCards.length - 1);
        }
        if (vodDetailsSimilarIdx >= vodDetailsSimilarCards.length) {
            vodDetailsSimilarIdx = Math.max(0, vodDetailsSimilarCards.length - 1);
        }
        if (vodDetailsFocusZone === 'more' && (!vodDetailsMoreOpen || vodDetailsMoreBtns.length === 0)) {
            vodDetailsFocusZone = 'actions';
        }
        if (vodDetailsFocusZone === 'chips' && vodDetailsChipBtns.length === 0) {
            vodDetailsFocusZone = 'actions';
        }
        if (vodDetailsFocusZone === 'seasons' && vodDetailsSeasonBtns.length === 0) {
            vodDetailsFocusZone = 'actions';
        }
        if (vodDetailsFocusZone === 'episodes' && vodDetailsEpCards.length === 0) {
            vodDetailsFocusZone = vodDetailsSeasonBtns.length > 0 ? 'seasons' : 'actions';
        }
        if (vodDetailsFocusZone === 'similar' && vodDetailsSimilarCards.length === 0) {
            vodDetailsFocusZone = 'actions';
        }
        updateVodDetailsFocus();
    }

    function getVodDetailsOrderedZones(synScrollable) {
        var zones = ['back', 'actions'];
        if (vodDetailsMoreOpen && vodDetailsMoreBtns.length > 0) zones.push('more');
        if (synScrollable) zones.push('synopsis');
        if (vodDetailsChipBtns.length > 0) zones.push('chips');
        if (vodDetailsSeasonBtns.length > 0) zones.push('seasons');
        if (vodDetailsEpCards.length > 0) zones.push('episodes');
        if (vodDetailsSimilarCards.length > 0) zones.push('similar');
        return zones;
    }

    function handleVodDetailsKeydown(e, nav) {
        if (!vodDetailsModalOpen) {
            return false;
        }
        if (e && typeof e.preventDefault === 'function') {
            e.preventDefault();
        }
        var n = nav || {};
        var synEl = document.getElementById('vod-details-synopsis');
        var synScrollable = canElementScrollVertically(synEl);
        var zones = getVodDetailsOrderedZones(synScrollable);
        var zPos = zones.indexOf(vodDetailsFocusZone);
        if (zPos === -1) zPos = 0;

        if (n.isBack) {
            if (vodDetailsFocusZone === 'more' && vodDetailsMoreOpen) {
                vodDetailsMoreOpen = false;
                vodDetailsFocusZone = 'actions';
                refreshVodDetailsModal(false);
                return true;
            }
            closeVodDetailsModal(false);
            return true;
        }
        if (n.isYellow && vodDetailsItem) {
            toggleFavorite(vodDetailsItem);
            refreshVodDetailsModal(false);
            return true;
        }
        if (n.isBlue) {
            openTracksModal('audio');
            return true;
        }

        var moveZoneDown = function() {
            if (zPos + 1 < zones.length) {
                vodDetailsFocusZone = zones[zPos + 1];
                if (vodDetailsFocusZone === 'chips') {
                    vodDetailsChipRowIdx = 0;
                    vodDetailsChipColIdx = 0;
                }
                updateVodDetailsFocus();
            }
        };
        var moveZoneUp = function() {
            if (zPos > 0) {
                vodDetailsFocusZone = zones[zPos - 1];
                if (vodDetailsFocusZone === 'chips') {
                    vodDetailsChipRowIdx = Math.max(0, vodDetailsChipRows.length - 1);
                    vodDetailsChipColIdx = 0;
                }
                updateVodDetailsFocus();
            }
        };

        if (vodDetailsFocusZone === 'back') {
            if (n.isDown) {
                moveZoneDown();
            } else if (n.isEnter) {
                closeVodDetailsModal(false);
            }
            return true;
        }

        if (vodDetailsFocusZone === 'actions') {
            if (n.uiPrev && vodDetailsActionBtns.length > 0) {
                vodDetailsActionIdx = Math.max(0, vodDetailsActionIdx - 1);
                updateVodDetailsFocus();
            } else if (n.uiNext && vodDetailsActionBtns.length > 0) {
                vodDetailsActionIdx = Math.min(vodDetailsActionBtns.length - 1, vodDetailsActionIdx + 1);
                updateVodDetailsFocus();
            } else if (n.isUp) {
                moveZoneUp();
            } else if (n.isDown) {
                moveZoneDown();
            } else if (n.isEnter && vodDetailsActionBtns[vodDetailsActionIdx]) {
                vodDetailsActionBtns[vodDetailsActionIdx].fn();
            }
            return true;
        }

        if (vodDetailsFocusZone === 'more') {
            if (n.uiPrev && vodDetailsMoreBtns.length > 0) {
                vodDetailsMoreIdx = Math.max(0, vodDetailsMoreIdx - 1);
                updateVodDetailsFocus();
            } else if (n.uiNext && vodDetailsMoreBtns.length > 0) {
                vodDetailsMoreIdx = Math.min(vodDetailsMoreBtns.length - 1, vodDetailsMoreIdx + 1);
                updateVodDetailsFocus();
            } else if (n.isUp) {
                moveZoneUp();
            } else if (n.isDown) {
                moveZoneDown();
            } else if (n.isEnter && vodDetailsMoreBtns[vodDetailsMoreIdx]) {
                vodDetailsMoreBtns[vodDetailsMoreIdx].fn();
            }
            return true;
        }

        if (vodDetailsFocusZone === 'synopsis') {
            if (n.isUp) {
                var upStep = stepVerticalElementScroll(synEl, -110);
                if (!upStep.scrolled) moveZoneUp();
            } else if (n.isDown) {
                var dnStep = stepVerticalElementScroll(synEl, 110);
                if (!dnStep.scrolled) moveZoneDown();
            } else if (n.isEnter) {
                moveZoneDown();
            }
            return true;
        }

        if (vodDetailsFocusZone === 'chips') {
            var cRow = vodDetailsChipRows[vodDetailsChipRowIdx] || [];
            if (n.uiPrev && cRow.length > 0) {
                vodDetailsChipColIdx = Math.max(0, vodDetailsChipColIdx - 1);
                updateVodDetailsFocus();
            } else if (n.uiNext && cRow.length > 0) {
                vodDetailsChipColIdx = Math.min(cRow.length - 1, vodDetailsChipColIdx + 1);
                updateVodDetailsFocus();
            } else if (n.isUp) {
                if (vodDetailsChipRowIdx > 0) {
                    vodDetailsChipRowIdx--;
                    var prevRow = vodDetailsChipRows[vodDetailsChipRowIdx] || [];
                    vodDetailsChipColIdx = Math.min(vodDetailsChipColIdx, Math.max(0, prevRow.length - 1));
                    updateVodDetailsFocus();
                } else {
                    moveZoneUp();
                }
            } else if (n.isDown) {
                if (vodDetailsChipRowIdx + 1 < vodDetailsChipRows.length) {
                    vodDetailsChipRowIdx++;
                    var nextRow = vodDetailsChipRows[vodDetailsChipRowIdx] || [];
                    vodDetailsChipColIdx = Math.min(vodDetailsChipColIdx, Math.max(0, nextRow.length - 1));
                    updateVodDetailsFocus();
                } else {
                    moveZoneDown();
                }
            } else if (n.isEnter && cRow[vodDetailsChipColIdx]) {
                var pickedChip = cRow[vodDetailsChipColIdx];
                closeVodDetailsModal(false);
                applyMetadataDiscoveryFilter(pickedChip.type, pickedChip.query);
            }
            return true;
        }

        if (vodDetailsFocusZone === 'seasons') {
            if (n.uiPrev && vodDetailsSeasonBtns.length > 0) {
                var prevSea = Math.max(0, vodDetailsSeasonIdx - 1);
                if (prevSea !== vodDetailsSeasonIdx) selectVodDetailsSeason(prevSea);
            } else if (n.uiNext && vodDetailsSeasonBtns.length > 0) {
                var nextSea = Math.min(vodDetailsSeasonBtns.length - 1, vodDetailsSeasonIdx + 1);
                if (nextSea !== vodDetailsSeasonIdx) selectVodDetailsSeason(nextSea);
            } else if (n.isUp) {
                moveZoneUp();
            } else if (n.isDown || n.isEnter) {
                moveZoneDown();
            }
            return true;
        }

        if (vodDetailsFocusZone === 'episodes') {
            if (n.uiPrev && vodDetailsEpCards.length > 0) {
                vodDetailsEpIdx = Math.max(0, vodDetailsEpIdx - 1);
                updateVodDetailsFocus();
            } else if (n.uiNext && vodDetailsEpCards.length > 0) {
                vodDetailsEpIdx = Math.min(vodDetailsEpCards.length - 1, vodDetailsEpIdx + 1);
                updateVodDetailsFocus();
            } else if (n.isUp) {
                moveZoneUp();
            } else if (n.isEnter && vodDetailsEpCards[vodDetailsEpIdx]) {
                playVodDetailsEpisodeNow(vodDetailsEpCards[vodDetailsEpIdx].ep, vodDetailsEpIdx);
            }
            return true;
        }

        if (vodDetailsFocusZone === 'similar') {
            if (n.uiPrev && vodDetailsSimilarCards.length > 0) {
                vodDetailsSimilarIdx = Math.max(0, vodDetailsSimilarIdx - 1);
                updateVodDetailsFocus();
            } else if (n.uiNext && vodDetailsSimilarCards.length > 0) {
                vodDetailsSimilarIdx = Math.min(vodDetailsSimilarCards.length - 1, vodDetailsSimilarIdx + 1);
                updateVodDetailsFocus();
            } else if (n.isUp) {
                moveZoneUp();
            } else if (n.isEnter && vodDetailsSimilarCards[vodDetailsSimilarIdx]) {
                openVodDetailsModal(vodDetailsSimilarCards[vodDetailsSimilarIdx].item);
            }
            return true;
        }
        return true;
    }

    try {
        window.__vortixVodDetails = {
            open: openVodDetailsModal,
            close: closeVodDetailsModal,
            refresh: refreshVodDetailsModal,
            isEligible: isVodDetailsEligibleItem,
            findSimilar: findSimilarVodItems,
            selectSeason: selectVodDetailsSeason,
            playEpisode: playVodDetailsEpisodeNow,
            seedPreviewPool: function(items) {
                if (Array.isArray(items)) {
                    rawItems = items.slice();
                    currentItems = items.slice();
                }
            },
            getState: function() {
                return {
                    open: Boolean(vodDetailsModalOpen),
                    itemId: vodDetailsItem ? String(vodDetailsItem.id || '') : '',
                    focusZone: vodDetailsFocusZone,
                    actionIdx: vodDetailsActionIdx,
                    moreOpen: Boolean(vodDetailsMoreOpen),
                    actionCount: vodDetailsActionBtns.length,
                    moreCount: vodDetailsMoreBtns.length,
                    chipCount: vodDetailsChipBtns.length,
                    chipRowIdx: vodDetailsChipRowIdx,
                    chipColIdx: vodDetailsChipColIdx,
                    chipRowCount: vodDetailsChipRows.length,
                    seasonCount: vodDetailsSeasonBtns.length,
                    seasonIdx: vodDetailsSeasonIdx,
                    episodeCount: vodDetailsEpCards.length,
                    epIdx: vodDetailsEpIdx,
                    similarCount: vodDetailsSimilarCards.length,
                    similarIdx: vodDetailsSimilarIdx
                };
            }
        };
    } catch (eExposeVodDetails) {}
