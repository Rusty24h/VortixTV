'use strict';
    function getFavBaseKey(modeId) {
        if (modeId === 'vod') {
            return 'fav_vod_objs';
        }
        if (modeId === 'series') {
            return 'fav_series_objs';
        }
        return 'fav_live';
    }
    function getFavList(modeId) {
        var baseKey = getFavBaseKey(modeId);
        if (modeId === 'live') {
            if (!favLiveCache) {
                favLiveCache = getScopedJsonWithLegacyFallback(baseKey, []);
            }
            return favLiveCache;
        }
        if (modeId === 'vod') {
            if (!favVodCache) {
                favVodCache = getScopedJsonWithLegacyFallback(baseKey, []);
            }
            return favVodCache;
        }
        if (modeId === 'series') {
            if (!favSeriesCache) {
                favSeriesCache = getScopedJsonWithLegacyFallback(baseKey, []);
            }
            return favSeriesCache;
        }
        return getScopedJsonWithLegacyFallback(baseKey, []);
    }
    var catsFilterMemo = null;
    var itemsFilterMemo = null;
    function invalidateFavCaches() {
        favLiveCache = null;
        favVodCache = null;
        favSeriesCache = null;
        favLookupCache = { live: null, vod: null, series: null };
        watchedLookupCache = null;
        vodResumeCache = null;
        pinnedCatsCache = {};
        pinnedCatsMapCache = {};
        hiddenCatsCache = {};
        hiddenCatsMapCache = {};
        hiddenItemsCache = {};
        hiddenItemsMapCache = {};
        catsFilterMemo = null;
        itemsFilterMemo = null;
        channelPrefsCache = null;
        recLiveCache = null;
        recVodCache = null;
        remindersCache = null;
        vodBookmarksCache = null;
    }

    function getFavLookupMap(modeId) {
        if (favLookupCache[modeId]) {
            return favLookupCache[modeId];
        }
        var list = getFavList(modeId);
        var map = {};
        for (var i = 0; i < list.length; i++) {
            var entry = list[i];
            var entryId = (typeof entry === 'object' && entry !== null) ? entry.id : entry;
            if (entryId !== undefined && entryId !== null) {
                map[String(entryId)] = true;
            }
        }
        favLookupCache[modeId] = map;
        return map;
    }
    function unwrapFavoriteItem(item) {
        if (!item) {
            return null;
        }
        if (item.isCatchup && item.channelRef) {
            return item.channelRef;
        }
        if (item.isSeason || item.isEpisode) {
            if (item.parentSeries) {
                return item.parentSeries;
            }
            if (seriesStack.length > 0 && seriesStack[0] && seriesStack[0].parentSeries) {
                return seriesStack[0].parentSeries;
            }
        }
        return item;
    }
    function isFavItem(item) {
        item = unwrapFavoriteItem(item);
        if (!item || item.isSeason || item.isEpisode) {
            return false;
        }
        var modeId = item.isSeries ? 'series' : (item.isVod ? 'vod' : 'live');
        var map = getFavLookupMap(modeId);
        return Boolean(map[String(item.id)]);
    }
    function toggleFavorite(item) {
        item = unwrapFavoriteItem(item);
        if (!item || item.isSeason || item.isEpisode) {
            return;
        }
        var modeId = item.isSeries ? 'series' : (item.isVod ? 'vod' : 'live');
        var scopedKey = getProfileScopedKey(getFavBaseKey(modeId));
        var list = getFavList(modeId).slice();
        var foundIdx = -1;
        for (var i = 0; i < list.length; i++) {
            var entry = list[i];
            var entryId = (typeof entry === 'object' && entry !== null) ? entry.id : entry;
            if (String(entryId) === String(item.id)) {
                foundIdx = i;
                break;
            }
        }
        if (foundIdx !== -1) {
            list.splice(foundIdx, 1);
            if (modeId === 'live' && typeof removeFavoriteLiveMetaEntry === 'function') {
                removeFavoriteLiveMetaEntry(item.id);
            }
            showOSD(item.name, 'Removed ★');
            showToast('★ Removed from Favorites: ' + item.name);
        } else {
            if (modeId === 'live') {
                list.push(String(item.id));
                if (typeof saveFavoriteLiveMetaEntry === 'function') {
                    saveFavoriteLiveMetaEntry(item);
                }
            } else {
                list.push(item);
            }
            showOSD(item.name, 'Added ★');
            showToast('★ Added to Favorites: ' + item.name);
        }
        safeSetStorage(scopedKey, JSON.stringify(list));
        invalidateFavCaches();
        if (seriesStack.length === 0 && currentCats[catIdx] && currentCats[catIdx].id === 'fav' && getActiveContentModeId() === modeId) {
            if (modeId === 'live') {
                rawItems = (typeof resolveFavoriteLiveChannels === 'function') ? resolveFavoriteLiveChannels() : [];
            } else {
                rawItems = (typeof resolveFavoriteMediaItems === 'function') ? resolveFavoriteMediaItems(modeId) : getFavList(modeId);
            }
            applyColumnFilters();
        }
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
        if (itemsListEl) {
            itemsListEl._forceRebuild = true;
        }
        renderCats();
        renderItems();
        updatePreviewPanel();
        scheduleBackupSyncToProxy();
    }
    function isContentModeId(modeId) {
        return modeId === 'live' || modeId === 'vod' || modeId === 'series';
    }
    function getActiveContentModeId() {
        var activeM = modes[lastContentModeIdx];
        if (activeM && isContentModeId(activeM.id)) {
            return activeM.id;
        }
        var curM = modes[modeIdx];
        return (curM && isContentModeId(curM.id)) ? curM.id : 'live';
    }
    function syncModeCursorToActiveContent() {
        var targetIdx = (modes[lastContentModeIdx] && isContentModeId(modes[lastContentModeIdx].id)) ? lastContentModeIdx : getModeIndexById('live');
        if (modeIdx !== targetIdx) {
            modeIdx = targetIdx;
            renderModes();
        }
    }
    function isPosterGridActive() {
        var modeId = getActiveContentModeId();
        return (modeId === 'vod' || modeId === 'series') &&
               seriesStack.length === 0 &&
               vodViewMode !== 'list';
    }
    function isPosterGridNavActive() {
        if (isPosterGridActive()) {
            return true;
        }
        if (seriesStack.length === 0 &&
            vodViewMode !== 'list' &&
            itemsListEl &&
            itemsListEl.classList &&
            itemsListEl.classList.contains('poster-grid-mode') &&
            itemsListEl.querySelector &&
            itemsListEl.querySelector('.poster-card')) {
            return true;
        }
        return false;
    }
    function moveFavoriteItem(delta) {
        var curCat = currentCats[catIdx];
        var selItem = currentItems[itemIdx];
        if (!curCat || curCat.id !== 'fav' || !selItem) {
            showToast('★ Open ★ Favorites category to reorder items');
            return;
        }
        var modeId = getActiveContentModeId();
        var list = getFavList(modeId).slice();
        var foundIdx = -1;
        for (var i = 0; i < list.length; i++) {
            var entry = list[i];
            var entryId = (typeof entry === 'object' && entry !== null) ? entry.id : entry;
            if (String(entryId) === String(selItem.id)) {
                foundIdx = i;
                break;
            }
        }
        if (foundIdx === -1) {
            return;
        }
        var targetIdx = foundIdx + delta;
        if (targetIdx < 0 || targetIdx >= list.length) {
            showToast(delta < 0 ? '★ Already at top of Favorites' : '★ Already at bottom of Favorites');
            return;
        }
        var temp = list[foundIdx];
        list[foundIdx] = list[targetIdx];
        list[targetIdx] = temp;
        safeSetStorage(getProfileScopedKey(getFavBaseKey(modeId)), JSON.stringify(list));
        invalidateFavCaches();
        selectCategory(catIdx, true);
        for (var j = 0; j < currentItems.length; j++) {
            if (currentItems[j] && String(currentItems[j].id) === String(selItem.id)) {
                itemIdx = j;
                break;
            }
        }
        if (itemsListEl) {
            itemsListEl._forceRebuild = true;
        }
        renderItems();
        updatePreviewPanel();
        scheduleBackupSyncToProxy();
        showToast((delta < 0 ? '⬆ Moved Up: ' : '⬇ Moved Down: ') + selItem.name);
    }
    function writeTextToTizenStorage(fileName, content, onDone) {
        if (typeof tizen === 'undefined' || !tizen.filesystem) {
            onDone(false, '');
            return;
        }
        var writeIntoDir = function(dirLabel, dirObj) {
            try {
                var targetFile;
                try {
                    targetFile = dirObj.resolve(fileName);
                } catch (eRes) {
                    targetFile = dirObj.createFile(fileName);
                }
                targetFile.openStream('w', function(fsStream) {
                    try {
                        fsStream.write(content);
                        fsStream.close();
                        onDone(true, dirLabel + '/' + fileName);
                    } catch (eWr) {
                        try { fsStream.close(); } catch (eCl) {}
                        onDone(false, '');
                    }
                }, function() {
                    onDone(false, '');
                }, 'UTF-8');
            } catch (eDir) {
                onDone(false, '');
            }
        };
        var tryDocumentsFallback = function() {
            try {
                tizen.filesystem.resolve('documents', function(docDir) {
                    writeIntoDir('Documents', docDir);
                }, function() {
                    onDone(false, '');
                }, 'rw');
            } catch (eDoc) {
                onDone(false, '');
            }
        };
        try {
            if (typeof tizen.filesystem.listStorages === 'function') {
                tizen.filesystem.listStorages(function(storages) {
                    var usbStorage = null;
                    if (Array.isArray(storages)) {
                        for (var si = 0; si < storages.length; si++) {
                            if (storages[si] && storages[si].type === 'EXTERNAL' && storages[si].state === 'MOUNTED') {
                                usbStorage = storages[si];
                                break;
                            }
                        }
                    }
                    if (usbStorage && usbStorage.label) {
                        tizen.filesystem.resolve(usbStorage.label, function(usbDir) {
                            writeIntoDir('USB (' + usbStorage.label + ')', usbDir);
                        }, tryDocumentsFallback, 'rw');
                    } else {
                        tryDocumentsFallback();
                    }
                }, tryDocumentsFallback);
            } else {
                tryDocumentsFallback();
            }
        } catch (eListSt) {
            tryDocumentsFallback();
        }
    }
    function exportFavoritesM3u() {
        var curModeId = getActiveContentModeId();
        var favIds = getFavList('live');
        var channelsToExport = [];
        for (var i = 0; i < favIds.length; i++) {
            var ch = channelByIdMap[String(favIds[i])];
            if (ch) {
                channelsToExport.push(ch);
            }
        }
        var vodFavs = getFavList('vod');
        if (curModeId === 'vod' || channelsToExport.length === 0) {
            for (var v = 0; v < vodFavs.length; v++) {
                if (vodFavs[v] && typeof vodFavs[v] === 'object') {
                    channelsToExport.push(vodFavs[v]);
                }
            }
        }
        if (channelsToExport.length === 0 && currentItems.length > 0 && !currentItems[0].isSeries) {
            channelsToExport = currentItems.slice(0, 200);
        }
        if (channelsToExport.length === 0) {
            showToast('★ Add channels or movies to Favorites first to export M3U');
            return;
        }
        var portalBase = getPortalBaseUrl();
        var lines = ['#EXTM3U'];
        var exportedCount = 0;
        for (var j = 0; j < channelsToExport.length; j++) {
            var c = channelsToExport[j];
            var streamUrl = extractStreamUrl(c.cmd || '', portalBase);
            if (!streamUrl) {
                continue;
            }
            var logoAttr = c.logo ? (' tvg-logo="' + String(c.logo).replace(/"/g, '') + '"') : '';
            var xmlId = c.epgChannelId || c.xmltvId || '';
            var idAttr = xmlId ? (' tvg-id="' + String(xmlId).replace(/"/g, '') + '"') : '';
            lines.push('#EXTINF:-1' + idAttr + logoAttr + ' group-title="Favorites",' + String(c.name || 'Channel'));
            lines.push(streamUrl);
            exportedCount++;
        }
        if (exportedCount === 0) {
            showToast('⚠ No exportable stream URLs found in Favorites');
            return;
        }
        var m3uContent = lines.join('\n') + '\n';
        var exportFileName = 'vortixtv-favorites-' + new Date().toISOString().slice(0, 10) + '.m3u';
        var lanSyncedPromise = proxyFetch(api.proxyUrl + '/favorites-export', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ m3u: m3uContent, count: exportedCount, fileName: exportFileName })
        }).then(function(r) { return r.json(); }).catch(function() { return null; });

        if (typeof tizen !== 'undefined' && tizen.filesystem) {
            writeTextToTizenStorage(exportFileName, m3uContent, function(savedOnTv, destLabel) {
                lanSyncedPromise.then(function(proxyRes) {
                    if (savedOnTv) {
                        showToast('📋 Saved ' + exportedCount + ' Favorites to ' + destLabel + (proxyRes && proxyRes.ok ? ' & LAN /setup' : ''));
                    } else if (proxyRes && proxyRes.ok) {
                        showToast('📋 Ready! Download ' + exportedCount + ' Favorites via Settings -> LAN /setup');
                    } else {
                        showToast('⚠ Could not access USB or LAN proxy to export Favorites');
                    }
                });
            });
            return;
        }
        try {
            if (typeof Blob !== 'undefined') {
                var blob = new Blob([m3uContent], { type: 'audio/x-mpegurl;charset=utf-8' });
                var objUrl = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = objUrl;
                a.download = exportFileName;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(function() {
                    try {
                        URL.revokeObjectURL(objUrl);
                    } catch (eRev1) {}
                }, 2000);
            }
        } catch (ex) {}
        showToast('📋 Exported ' + exportedCount + ' favorites (.M3U + LAN /setup)');
    }
    function getRemindersList() {
        if (!remindersCache) {
            remindersCache = safeGetJson(getProfileScopedKey('epg_reminders'), []);
        }
        return remindersCache;
    }
    function saveRemindersList(list) {
        remindersCache = list;
        safeSetStorage(getProfileScopedKey('epg_reminders'), JSON.stringify(list));
        updateReminderBadge();
    }
    function isProgramReminderScheduled(chId, startTs) {
        var list = getRemindersList();
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].chId) === String(chId) && Number(list[i].startTs) === Number(startTs)) {
                return true;
            }
        }
        return false;
    }
    function updateReminderBadge() {
        if (!reminderBadgeEl) {
            return;
        }
        var nowSec = Math.floor(Date.now() / 1000);
        var list = getRemindersList();
        var upcoming = [];
        for (var i = 0; i < list.length; i++) {
            if (Number(list[i].startTs) > nowSec - 60) {
                upcoming.push(list[i]);
            }
        }
        if (upcoming.length === 0) {
            reminderBadgeEl.textContent = '';
            reminderBadgeEl.classList.remove('visible');
            return;
        }
        upcoming.sort(function(a, b) { return Number(a.startTs) - Number(b.startTs); });
        var nextRem = upcoming[0];
        var diffMin = Math.max(1, Math.ceil((Number(nextRem.startTs) - nowSec) / 60));
        reminderBadgeEl.textContent = '⏰ ' + nextRem.progName.slice(0, 18) + ' (' + diffMin + 'm)';
        reminderBadgeEl.classList.add('visible');
    }
    function toggleProgramReminder(channel, epgProg) {
        if (!channel || !epgProg || !epgProg.start_timestamp) {
            return;
        }
        var list = getRemindersList().slice();
        var chIdStr = String(channel.id);
        var startTs = Number(epgProg.start_timestamp);
        var foundIdx = -1;
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].chId) === chIdStr && Number(list[i].startTs) === startTs) {
                foundIdx = i;
                break;
            }
        }
        if (foundIdx !== -1) {
            list.splice(foundIdx, 1);
            saveRemindersList(list);
            showToast('⏰ Reminder Cancelled: ' + epgProg.name);
        } else {
            list.push({
                chId: chIdStr,
                chName: String(channel.name || 'Channel'),
                progName: String(epgProg.name || 'Program'),
                startTs: startTs,
                timeLabel: String(epgProg.timeLabel || '')
            });
            saveRemindersList(list);
            showToast('⏰ Reminder Set (Auto-Tune): ' + epgProg.name + ' at ' + (epgProg.timeLabel || 'start'));
        }
        if (epgModalOpen) {
            if (epgViewMode === 'grid') {
                renderEpgGridView();
            } else {
                if (epgModalList) {
                    epgModalList._forceRebuild = true;
                }
                renderEpgModalList();
            }
        }
    }
    function scheduleNextProgramReminderForSelectedChannel() {
        var ch = (modes[modeIdx] && modes[modeIdx].id === 'live') ? currentItems[itemIdx] : currentPlayingItem;
        if (!ch || ch.isVod || ch.isSeries) {
            showToast('⏰ Select a Live TV channel first');
            return;
        }
        api.fetchShortEpg(ch.id).then(function(rawList) {
            var entries = normalizeEpgEntries(rawList);
            var nowSec = Math.floor(Date.now() / 1000);
            var nextProg = null;
            for (var i = 0; i < entries.length; i++) {
                if (entries[i].start_timestamp > nowSec) {
                    nextProg = entries[i];
                    break;
                }
            }
            if (!nextProg) {
                showToast('⏰ No upcoming EPG program found for ' + ch.name);
                return;
            }
            toggleProgramReminder(ch, nextProg);
        }).catch(function() {
            showToast('⏰ Could not load EPG for ' + ch.name);
        });
    }
    function checkScheduledReminders() {
        var list = getRemindersList();
        if (!Array.isArray(list) || list.length === 0) {
            updateReminderBadge();
            return;
        }
        var nowSec = Math.floor(Date.now() / 1000);
        var remaining = [];
        var triggeredList = [];
        var changed = false;
        for (var i = 0; i < list.length; i++) {
            var r = list[i];
            var sTs = Number(r.startTs || 0);
            if (sTs <= nowSec && sTs >= nowSec - 180) {
                triggeredList.push(r);
                changed = true;
            } else if (sTs > nowSec) {
                if (sTs - nowSec <= 45 && !r.warned) {
                    r.warned = true;
                    changed = true;
                    showToast('⏰ Starting in <1m: ' + r.progName + ' on ' + r.chName);
                }
                remaining.push(r);
            } else {
                changed = true;
            }
        }
        if (changed) {
            saveRemindersList(remaining);
        } else {
            updateReminderBadge();
        }
        if (triggeredList.length > 0) {
            var tuned = false;
            var missedNames = [];
            for (var t = 0; t < triggeredList.length; t++) {
                var trig = triggeredList[t];
                var targetCh = channelByIdMap[String(trig.chId)] || null;
                if (!targetCh) {
                    for (var cIdx = 0; cIdx < allChannels.length; cIdx++) {
                        if (allChannels[cIdx] && String(allChannels[cIdx].id) === String(trig.chId)) {
                            targetCh = allChannels[cIdx];
                            break;
                        }
                    }
                }
                if (!tuned && targetCh) {
                    tuned = true;
                    var extraSuffix = triggeredList.length > 1 ? (' (+' + (triggeredList.length - 1) + ' other reminder(s) fired)') : '';
                    showToast('⏰ Auto-Tuning Reminder: ' + trig.progName + ' (' + trig.chName + ')' + extraSuffix);
                    showOSD(targetCh.name, '⏰ REMINDER AUTO-TUNE', trig.progName + extraSuffix, '');
                    if (window._parentalUnlocked || !isAdultContentItem(targetCh)) {
                        setOverlayVisible(false);
                    }
                    playItem(targetCh);
                    syncLiveChannelCursorOnZap(targetCh);
                } else {
                    missedNames.push(trig.progName + ' (' + trig.chName + ')');
                }
            }
            if (!tuned && missedNames.length > 0) {
                showToast('⏰ Reminders Due: ' + missedNames.join(' | '));
            }
        }
    }
    function getVodBookmarksMap() {
        if (!vodBookmarksCache) {
            vodBookmarksCache = safeGetJson(getProfileScopedKey('vod_bookmarks'), {});
        }
        return vodBookmarksCache;
    }
    function getVodBookmarkSec(itemId) {
        if (!itemId) {
            return 0;
        }
        var map = getVodBookmarksMap();
        return Number(map[String(itemId)] || 0);
    }
    function saveOrJumpVodBookmark() {
        var target = currentPlayingItem || currentItems[itemIdx];
        if (!target || (!target.isVod && !target.isEpisode)) {
            showToast('🔖 Scene Bookmarks are for Movies & Series Episodes');
            return;
        }
        var map = getVodBookmarksMap();
        var key = String(target.id);
        var curSec = Math.floor((vodCurrentMs || 0) / 1000);
        if (isPlayingVod && currentPlayingItem && String(currentPlayingItem.id) === key && curSec > 5) {
            if (map[key] && Math.abs(Number(map[key]) - curSec) > 15) {
                var jumpMs = Number(map[key]) * 1000;
                scrubVodByOffset(jumpMs - vodCurrentMs);
                showToast('🔖 Jumped to Scene Bookmark: ' + formatTimeHMS(map[key]));
                return;
            }
            map[key] = curSec;
            vodBookmarksCache = map;
            safeSetStorage(getProfileScopedKey('vod_bookmarks'), JSON.stringify(map));
            showToast('🔖 Saved Scene Bookmark at ' + formatTimeHMS(curSec));
            updatePreviewPanel();
            return;
        }
        if (map[key]) {
            delete map[key];
            vodBookmarksCache = map;
            safeSetStorage(getProfileScopedKey('vod_bookmarks'), JSON.stringify(map));
            showToast('🔖 Cleared Scene Bookmark for ' + target.name);
            updatePreviewPanel();
        } else {
            showToast('🔖 Play Movie/Episode first to bookmark a scene timestamp');
        }
    }
    function updateRecBadge(data) {
        if (!recStatusBadgeEl) {
            return;
        }
        var isRec = Boolean(data && (data.active || data.recording));
        if (!isRec) {
            isRecordingStream = false;
            recStatusBadgeEl.textContent = '';
            recStatusBadgeEl.classList.remove('visible');
            if (recordingPollTimer) {
                clearInterval(recordingPollTimer);
                recordingPollTimer = null;
            }
            return;
        }
        isRecordingStream = true;
        var rawBytes = Number((data && (data.bytes !== undefined ? data.bytes : data.bytesWritten)) || 0);
        var mb = (rawBytes / 1048576).toFixed(1);
        recStatusBadgeEl.textContent = '● REC ' + formatTimeHMS(data.elapsedSec || 0) + ' • ' + mb + ' MB';
        recStatusBadgeEl.classList.add('visible');
    }
    function toggleStreamRecording() {
        if (isRecordingStream) {
            proxyFetch(api.proxyUrl + '/record?action=stop', { method: 'GET' })
                .then(function(r) { return r.json(); })
                .then(function(d) {
                    updateRecBadge({ active: false });
                    var rawBytes = Number((d && (d.bytes !== undefined ? d.bytes : d.bytesWritten)) || 0);
                    var mb = (rawBytes / 1048576).toFixed(2);
                    var savedFile = (d && (d.file || d.fileName)) || 'clip.ts';
                    showToast('■ Stopped Recording: ' + savedFile + ' (' + mb + ' MB)');
                })
                .catch(function() {
                    updateRecBadge({ active: false });
                    showToast('■ Recording stopped');
                });
            return;
        }
        var target = currentPlayingItem || currentItems[itemIdx];
        if (!target || target.isSeason) {
            showToast('● Play or select a Live TV channel first to record');
            return;
        }
        showToast('● Starting stream recording for ' + target.name + '...');
        api.resolveStream(target, false).then(function(url) {
            var cleanUrl = unwrapProxyStreamUrl(String(url || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim());
            if (!cleanUrl) {
                showToast('⚠ Could not resolve stream URL for recording');
                return;
            }
            var effRecHdrs = resolveEffectivePortalHeaders(getActiveProfile(), target);
            var recEndpoint = appendProxyHeaderQuery(
                api.proxyUrl + '/record?action=start&url=' + encodeURIComponent(cleanUrl) + '&name=' + encodeURIComponent(target.name || 'channel'),
                effRecHdrs
            );
            return proxyFetch(recEndpoint, { method: 'GET' }).then(function(r) { return r.json(); }).then(function(d) {
                if (d && (d.active || d.ok || d.recording)) {
                    updateRecBadge(d);
                    showToast('● Recording to persistent DVR storage (Manage in 📼 DVR Clips)');
                    if (recordingPollTimer) {
                        clearInterval(recordingPollTimer);
                    }
                    recordingPollTimer = setInterval(function() {
                        proxyFetch(api.proxyUrl + '/record?action=status', { method: 'GET' })
                            .then(function(r2) { return r2.json(); })
                            .then(function(st) { updateRecBadge(st); })
                            .catch(function() {});
                    }, 2000);
                } else {
                    showToast('⚠ Recording failed: ' + ((d && d.error) || 'Proxy error'));
                }
            });
        }).catch(function(err) {
            showToast('⚠ Recording error: ' + err.message);
        });
    }
    function syncScheduledDvrList() {
        return proxyFetch(api.proxyUrl + '/record?action=schedule_list', { method: 'GET' })
            .then(function(r) { return r.json(); })
            .then(function(d) {
                if (d && Array.isArray(d.schedules)) {
                    scheduledDvrList = d.schedules;
                    if (epgModalOpen) {
                        if (epgViewMode === 'grid') {
                            renderEpgGridView();
                        } else {
                            if (epgModalList) { epgModalList._forceRebuild = true; }
                            renderEpgModalList();
                        }
                    }
                }
                return scheduledDvrList;
            })
            .catch(function() {
                return scheduledDvrList;
            });
    }
    function findScheduledDvrJob(chId, startTs) {
        var cId = String(chId || '');
        var sTs = Number(startTs || 0);
        if (!cId || !sTs || !Array.isArray(scheduledDvrList)) {
            return null;
        }
        for (var i = 0; i < scheduledDvrList.length; i++) {
            var job = scheduledDvrList[i];
            if (job && String(job.chId) === cId && Number(job.startTs) === sTs && job.status !== 'cancelled') {
                return job;
            }
        }
        return null;
    }
    function syncEpgRecButtonState(channel, prog) {
        if (!btnEpgRecEl) {
            return;
        }
        var isScheduled = Boolean(channel && prog && findScheduledDvrJob(channel.id, prog.start_timestamp));
        if (isScheduled) {
            btnEpgRecEl.classList.add('scheduled');
            btnEpgRecEl.textContent = '✕ Cancel Rec [RED]';
        } else {
            btnEpgRecEl.classList.remove('scheduled');
            btnEpgRecEl.textContent = '● Schedule Rec [RED]';
        }
    }
    function toggleScheduledDvrForEpgProgram(channel, prog) {
        if (!channel || !prog || !prog.start_timestamp) {
            showToast('● Select a Live TV program in EPG first');
            return;
        }
        if (prog.isPast) {
            showToast('⚠ Past programs cannot be scheduled — press OK to play Catch-Up if available');
            return;
        }
        var startTs = Number(prog.start_timestamp || 0);
        var stopTs = Number(prog.stop_timestamp || (startTs + 3600));
        if (stopTs <= startTs) {
            stopTs = startTs + 3600;
        }
        var existing = findScheduledDvrJob(channel.id, startTs);
        if (existing) {
            proxyFetch(api.proxyUrl + '/record?action=schedule_cancel&id=' + encodeURIComponent(existing.id) + '&chId=' + encodeURIComponent(String(channel.id)) + '&startTs=' + encodeURIComponent(String(startTs)), { method: 'GET' })
                .then(function(r) { return r.json(); })
                .then(function(d) {
                    if (d && Array.isArray(d.schedules)) {
                        scheduledDvrList = d.schedules;
                    }
                    if (existing.status === 'recording' || isRecordingStream) {
                        proxyFetch(api.proxyUrl + '/record?action=status', { method: 'GET' })
                            .then(function(rs) { return rs.json(); })
                            .then(function(st) { updateRecBadge(st); })
                            .catch(function() { updateRecBadge({ active: false }); });
                    }
                    showToast('✕ Cancelled Scheduled Rec: ' + (prog.name || 'Program'));
                    if (epgModalOpen) {
                        if (epgViewMode === 'grid') {
                            renderEpgGridView();
                        } else {
                            if (epgModalList) { epgModalList._forceRebuild = true; }
                            renderEpgModalList();
                        }
                    }
                    if (dvrModalOpen) {
                        refreshDvrModalList();
                    }
                })
                .catch(function() {
                    showToast('⚠ Failed to cancel scheduled recording');
                });
            return;
        }
        showToast('● Scheduling DVR Recording: ' + (prog.name || channel.name) + '...');
        api.resolveStream(channel, false).then(function(url) {
            var cleanUrl = unwrapProxyStreamUrl(String(url || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim());
            if (!cleanUrl) {
                throw new Error('Could not resolve stream URL');
            }
            var effHdrs = resolveEffectivePortalHeaders(getActiveProfile(), channel);
            var reqBody = {
                chId: String(channel.id),
                chName: String(channel.name || 'Channel'),
                progName: String(prog.name || 'Scheduled Program'),
                url: cleanUrl,
                startTs: startTs,
                stopTs: stopTs,
                userAgent: effHdrs.userAgent || '',
                httpReferer: effHdrs.httpReferer || ''
            };
            return proxyFetch(api.proxyUrl + '/record?action=schedule_add', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(reqBody)
            }).then(function(r) { return r.json(); });
        }).then(function(d) {
            if (!d || !d.ok) {
                throw new Error((d && d.error) || 'Proxy rejected schedule');
            }
            if (Array.isArray(d.schedules)) {
                scheduledDvrList = d.schedules;
            }
            if (d.schedule && d.schedule.status === 'recording') {
                updateRecBadge({ active: true, elapsedSec: 0, bytes: 0 });
                if (recordingPollTimer) {
                    clearInterval(recordingPollTimer);
                }
                recordingPollTimer = setInterval(function() {
                    proxyFetch(api.proxyUrl + '/record?action=status', { method: 'GET' })
                        .then(function(r2) { return r2.json(); })
                        .then(function(st) { updateRecBadge(st); })
                        .catch(function() {});
                }, 2000);
                showToast('● Recording Scheduled Show Now: ' + (prog.name || channel.name));
            } else {
                showToast('● Scheduled DVR Rec: ' + (prog.name || channel.name) + ' (' + (prog.timeLabel || '') + ')');
            }
            if (epgModalOpen) {
                if (epgViewMode === 'grid') {
                    renderEpgGridView();
                } else {
                    if (epgModalList) { epgModalList._forceRebuild = true; }
                    renderEpgModalList();
                }
            }
            if (dvrModalOpen) {
                refreshDvrModalList();
            }
        }).catch(function(err) {
            showToast('⚠ Schedule failed: ' + (err && err.message ? err.message : 'Proxy error'));
        });
    }
    function formatDvrSize(bytes) {
        var num = Number(bytes || 0);
        if (num >= 1048576) {
            return (num / 1048576).toFixed(1) + ' MB';
        }
        return Math.max(1, Math.round(num / 1024)) + ' KB';
    }
    function getDvrActionButtons() {
        var ids = ['btn-dvr-play', 'btn-dvr-usb', 'btn-dvr-nas', 'btn-dvr-delete'];
        if (isRecordingStream) {
            ids.push('btn-dvr-stop');
        }
        ids.push('btn-dvr-close');
        var list = [];
        for (var i = 0; i < ids.length; i++) {
            var el = document.getElementById(ids[i]);
            if (el) {
                list.push({ id: ids[i], el: el });
            }
        }
        return list;
    }
    function updateDvrModalActions() {
        var stopBtn = document.getElementById('btn-dvr-stop');
        if (stopBtn) {
            stopBtn.style.display = isRecordingStream ? '' : 'none';
        }
        var playBtn = document.getElementById('btn-dvr-play');
        var usbBtn = document.getElementById('btn-dvr-usb');
        var delBtn = document.getElementById('btn-dvr-delete');
        var curItem = dvrModalItems[dvrModalIdx] || null;
        var isRecordingSched = Boolean(curItem && curItem.isScheduledJob && curItem.status === 'recording');
        var isPendingSched = Boolean(curItem && curItem.isScheduledJob && !curItem.fileName && !isRecordingSched);
        if (playBtn) {
            if (isPendingSched) {
                if (curItem && curItem.url) {
                    playBtn.textContent = '⚡ Watch Live Channel';
                    playBtn.classList.remove('btn-disabled-pending');
                } else {
                    playBtn.textContent = '▶ Play Clip (Pending)';
                    playBtn.classList.add('btn-disabled-pending');
                }
            } else if (isRecordingSched && !curItem.fileName) {
                playBtn.textContent = '⚡ Watch Live Channel';
                playBtn.classList.remove('btn-disabled-pending');
            } else {
                playBtn.textContent = '▶ Play Clip';
                playBtn.classList.remove('btn-disabled-pending');
            }
        }
        if (usbBtn) {
            if (isPendingSched || isRecordingSched) {
                usbBtn.textContent = '💾 Export (Pending)';
                usbBtn.classList.add('btn-disabled-pending');
            } else {
                usbBtn.textContent = '💾 Export to USB';
                usbBtn.classList.remove('btn-disabled-pending');
            }
        }
        if (delBtn) {
            delBtn.textContent = (curItem && curItem.isScheduledJob) ? '✕ Cancel Schedule' : '✕ Delete Clip';
        }
        var btns = getDvrActionButtons();
        if (dvrModalActionIdx >= btns.length) {
            dvrModalActionIdx = Math.max(0, btns.length - 1);
        }
        for (var i = 0; i < btns.length; i++) {
            if (dvrModalFocusArea === 'actions' && i === dvrModalActionIdx) {
                btns[i].el.classList.add('focused');
            } else {
                btns[i].el.classList.remove('focused');
            }
        }
    }
    function updateDvrDetailPanel() {
        var titleEl = document.getElementById('dvr-detail-title');
        var metaEl = document.getElementById('dvr-detail-meta');
        var item = dvrModalItems[dvrModalIdx] || null;
        if (!item) {
            if (titleEl) {
                titleEl.textContent = 'No saved DVR clips';
            }
            if (metaEl) {
                metaEl.textContent = 'Use "● Record Clip" on Live TV or RED in EPG Guide to record or schedule shows here.';
            }
            return;
        }
        if (item.isScheduledJob) {
            var sDate = item.startTs ? new Date(Number(item.startTs) * 1000).toLocaleString() : '';
            var eDate = item.stopTs ? formatUnixTimeHM(Number(item.stopTs)) : '';
            var isRecSched = item.status === 'recording';
            if (titleEl) {
                titleEl.textContent = (isRecSched ? '🔴 [REC SCHED] ' : '🔴 [SCHEDULED] ') + (item.progName || item.title || 'Program');
            }
            if (metaEl) {
                var sizeLine = item.fileName ? ('\nFile: ' + item.fileName + (item.sizeBytes ? (' (' + formatDvrSize(item.sizeBytes) + ')') : '')) : '';
                metaEl.textContent = 'Channel: ' + (item.chName || 'Channel') + '\nWindow: ' + sDate + (eDate ? (' - ' + eDate) : '') + '\nStatus: ' + String(item.status || 'scheduled').toUpperCase() + sizeLine;
            }
            return;
        }
        var dStr = item.createdAt ? new Date(Number(item.createdAt)).toLocaleString() : '';
        if (titleEl) {
            titleEl.textContent = (item.isRecording ? '🔴 [REC] ' : '📼 ') + (item.title || item.fileName);
        }
        if (metaEl) {
            metaEl.textContent = 'File: ' + item.fileName + '\nSize: ' + formatDvrSize(item.sizeBytes) + (dStr ? ('\nRecorded: ' + dStr) : '');
        }
    }
    function renderDvrModalList() {
        var listEl = document.getElementById('dvr-modal-list');
        if (!listEl) {
            return;
        }
        if (!listEl._dvrClickBound) {
            listEl._dvrClickBound = true;
            listEl.addEventListener('click', function(ev) {
                var t = ev && ev.target ? ev.target : null;
                while (t && t !== listEl && (!t.classList || !t.classList.contains('item'))) {
                    t = t.parentNode;
                }
                if (t && t !== listEl && typeof t._rowIndex === 'number') {
                    dvrModalIdx = t._rowIndex;
                    dvrModalFocusArea = 'list';
                    renderDvrModalList();
                }
            });
        }
        renderList(listEl, dvrModalItems, dvrModalIdx, function(clip) {
            if (clip.isScheduledJob) {
                var sClock = clip.startTs ? formatUnixTimeHM(Number(clip.startTs)) : '';
                var sizeTag = (clip.status === 'recording' && clip.sizeBytes) ? (' • ' + formatDvrSize(clip.sizeBytes)) : '';
                return '🔴 [SCHED ' + sClock + '] ' + (clip.progName || clip.title || 'Program') + ' • ' + (clip.chName || '') + ' (' + String(clip.status || 'scheduled').toUpperCase() + sizeTag + ')';
            }
            return (clip.isRecording ? '🔴 ' : '📼 ') + (clip.title || clip.fileName) + '  (' + formatDvrSize(clip.sizeBytes) + ')';
        }, 12);
        if (dvrModalFocusArea !== 'list' && listEl.children) {
            for (var i = 0; i < listEl.children.length; i++) {
                listEl.children[i].classList.remove('focused');
            }
        }
        updateDvrDetailPanel();
        updateDvrModalActions();
    }
    function refreshDvrModalList() {
        var storageEl = document.getElementById('dvr-storage-info');
        return proxyFetch(api.proxyUrl + '/record?action=list', { method: 'GET' })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                var recClips = (data && Array.isArray(data.recordings)) ? data.recordings : [];
                var schedRaw = (data && Array.isArray(data.schedules)) ? data.schedules : [];
                scheduledDvrList = schedRaw;
                if (data && data.active !== undefined) {
                    isRecordingStream = Boolean(data.active);
                }
                var recByFile = {};
                for (var rf = 0; rf < recClips.length; rf++) {
                    if (recClips[rf] && recClips[rf].fileName) {
                        recByFile[recClips[rf].fileName] = recClips[rf];
                    }
                }
                var mergedFiles = {};
                var combined = [];
                var schedCount = 0;
                for (var s = 0; s < schedRaw.length; s++) {
                    var sj = schedRaw[s];
                    if (sj && sj.status !== 'completed' && sj.status !== 'cancelled') {
                        var matchRec = (sj.fileName && recByFile[sj.fileName]) ? recByFile[sj.fileName] : null;
                        if (matchRec && sj.fileName) {
                            mergedFiles[sj.fileName] = true;
                        }
                        combined.push(extendObj(sj, {
                            isScheduledJob: true,
                            sizeBytes: matchRec ? matchRec.sizeBytes : (sj.sizeBytes || 0),
                            createdAt: matchRec ? matchRec.createdAt : (sj.createdAt || 0)
                        }));
                        schedCount++;
                    }
                }
                for (var rIdx = 0; rIdx < recClips.length; rIdx++) {
                    var rc = recClips[rIdx];
                    if (rc && rc.fileName && mergedFiles[rc.fileName]) {
                        continue;
                    }
                    combined.push(rc);
                }
                dvrModalItems = combined;
                if (dvrModalIdx >= dvrModalItems.length) {
                    dvrModalIdx = Math.max(0, dvrModalItems.length - 1);
                }
                if (storageEl) {
                    storageEl.textContent = recClips.length + ' clip(s)' + (schedCount > 0 ? (' • ' + schedCount + ' scheduled') : '') + (data && data.dataDir ? ' • Persistent' : '');
                }
                if (dvrModalItems.length === 0) {
                    dvrModalFocusArea = 'actions';
                    dvrModalActionIdx = 0;
                }
                var listEl = document.getElementById('dvr-modal-list');
                if (listEl) {
                    listEl._forceRebuild = true;
                }
                renderDvrModalList();
            })
            .catch(function() {
                dvrModalItems = [];
                if (storageEl) {
                    storageEl.textContent = 'Proxy Offline';
                }
                renderDvrModalList();
            });
    }
    function playSelectedDvrClip() {
        var clip = dvrModalItems[dvrModalIdx];
        if (clip && clip.isScheduledJob && !clip.fileName) {
            if (clip.url) {
                closeDvrModal();
                setOverlayVisible(false);
                var knownCh = (clip.chId && channelByIdMap[String(clip.chId)]) ? channelByIdMap[String(clip.chId)] : null;
                if (knownCh) {
                    playItem(knownCh);
                    syncLiveChannelCursorOnZap(knownCh);
                } else {
                    playItem({
                        id: clip.chId ? String(clip.chId) : 'sched_live',
                        name: clip.chName || clip.progName || 'Live Channel',
                        cmd: clip.url,
                        directUrl: true,
                        userAgent: clip.ua || '',
                        httpReferer: clip.referer || '',
                        isVod: false,
                        isSeries: false
                    });
                }
                return;
            }
            showToast('🔴 Scheduled for ' + (clip.startTs ? formatUnixTimeHM(Number(clip.startTs)) : 'later') + ' — clip not recorded yet');
            return;
        }
        if (!clip || !clip.fileName) {
            showToast('📼 Select a DVR recording first');
            return;
        }
        var clipUrl = api.proxyUrl + '/record?action=play&file=' + encodeURIComponent(clip.fileName);
        closeDvrModal();
        var dvrItem = {
            id: 'dvr_' + clip.fileName,
            name: '📼 ' + (clip.title || clip.fileName),
            cmd: clipUrl,
            directUrl: true,
            isDvrClip: true,
            isVod: true,
            isSeries: false
        };
        setOverlayVisible(false);
        playItem(dvrItem);
    }
    function exportSelectedDvrClipToUsb() {
        var clip = dvrModalItems[dvrModalIdx];
        if (clip && clip.isScheduledJob) {
            showToast('💾 Wait until the scheduled recording completes before exporting');
            return;
        }
        if (!clip || !clip.fileName) {
            showToast('💾 Select a DVR recording first');
            return;
        }
        if (typeof tizen === 'undefined' || !tizen.filesystem || typeof tizen.filesystem.listStorages !== 'function') {
            showToast('💾 Download ' + clip.fileName + ' via Settings -> LAN Companion (/setup)');
            return;
        }
        tizen.filesystem.listStorages(function(storages) {
            var usbStorage = null;
            if (Array.isArray(storages)) {
                for (var i = 0; i < storages.length; i++) {
                    if (storages[i] && storages[i].type === 'EXTERNAL' && storages[i].state === 'MOUNTED') {
                        usbStorage = storages[i];
                        break;
                    }
                }
            }
            if (!usbStorage || !usbStorage.label) {
                showToast('💾 Insert USB drive or download via LAN Companion (/setup)');
                return;
            }
            showToast('💾 Exporting ' + clip.fileName + ' to USB...');
            proxyFetch(api.proxyUrl + '/record?action=play&file=' + encodeURIComponent(clip.fileName), { method: 'GET' })
                .then(function(r) {
                    if (!r.ok) {
                        throw new Error('HTTP ' + r.status);
                    }
                    return r.arrayBuffer();
                })
                .then(function(buf) {
                    var bytes = new Uint8Array(buf);
                    tizen.filesystem.resolve(usbStorage.label, function(usbDir) {
                        var outFile;
                        try {
                            outFile = usbDir.resolve(clip.fileName);
                        } catch (eR) {
                            outFile = usbDir.createFile(clip.fileName);
                        }
                        outFile.openStream('w', function(fsStream) {
                            try {
                                fsStream.writeBytes(Array.prototype.slice.call(bytes));
                                fsStream.close();
                                showToast('💾 Saved to USB: ' + clip.fileName);
                            } catch (eWrUsb) {
                                try { fsStream.close(); } catch (eClU) {}
                                showToast('⚠ USB write failed — use LAN Companion (/setup)');
                            }
                        }, function() {
                            showToast('⚠ USB openStream error — use LAN Companion (/setup)');
                        }, 'UTF-8');
                    }, function() {
                        showToast('⚠ USB resolve failed');
                    }, 'rw');
                })
                .catch(function() {
                    showToast('⚠ Failed to read DVR clip for USB export');
                });
        }, function() {
            showToast('💾 Use Settings -> LAN Companion (/setup) to download clip');
        });
    }
    function deleteSelectedDvrClip() {
        var clip = dvrModalItems[dvrModalIdx];
        if (!clip) {
            return;
        }
        if (clip.isScheduledJob) {
            proxyFetch(api.proxyUrl + '/record?action=schedule_cancel&id=' + encodeURIComponent(clip.id || ''), { method: 'GET' })
                .then(function(r) { return r.json(); })
                .then(function(d) {
                    if (d && Array.isArray(d.schedules)) {
                        scheduledDvrList = d.schedules;
                    }
                    if (clip.status === 'recording' || isRecordingStream) {
                        proxyFetch(api.proxyUrl + '/record?action=status', { method: 'GET' })
                            .then(function(rs) { return rs.json(); })
                            .then(function(st) { updateRecBadge(st); })
                            .catch(function() { updateRecBadge({ active: false }); });
                    }
                    showToast('✕ Cancelled scheduled recording: ' + (clip.progName || 'Program'));
                    refreshDvrModalList();
                })
                .catch(function() {
                    showToast('⚠ Could not cancel scheduled recording');
                });
            return;
        }
        if (!clip.fileName) {
            return;
        }
        proxyFetch(api.proxyUrl + '/record?action=delete&file=' + encodeURIComponent(clip.fileName), { method: 'GET' })
            .then(function(r) { return r.json(); })
            .then(function(d) {
                if (d && d.ok) {
                    showToast('✕ Deleted DVR clip: ' + clip.fileName);
                    refreshDvrModalList();
                } else {
                    showToast('⚠ Could not delete clip');
                }
            })
            .catch(function() {
                showToast('⚠ Error deleting DVR clip');
            });
    }
    function openDvrModal() {
        if (searchOpen) closeSearch();
        if (filterOpen) closeFilterModal();
        if (epgModalOpen) closeEpgModal();
        if (pinModalOpen) closePinModal();
        if (tracksModalOpen) closeTracksModal();
        if (trailerModalOpen) closeTrailerModal();
        if (profilePickerOpen) closeProfilePickerModal();
        if (miniZapOpen) closeMiniZapDrawer();
        dvrModalOpen = true;
        dvrModalIdx = 0;
        dvrModalActionIdx = 0;
        dvrModalFocusArea = 'list';
        var modalEl = document.getElementById('dvr-modal');
        if (modalEl) {
            modalEl.style.display = '';
            modalEl.classList.add('visible');
        }
        var btnPlay = document.getElementById('btn-dvr-play');
        var btnUsb = document.getElementById('btn-dvr-usb');
        var btnDel = document.getElementById('btn-dvr-delete');
        var btnStop = document.getElementById('btn-dvr-stop');
        var btnClose = document.getElementById('btn-dvr-close');
        if (btnPlay) btnPlay.onclick = function(ev) { ev.stopPropagation(); playSelectedDvrClip(); };
        if (btnUsb) btnUsb.onclick = function(ev) { ev.stopPropagation(); exportSelectedDvrClipToUsb(); };
        if (btnDel) btnDel.onclick = function(ev) { ev.stopPropagation(); deleteSelectedDvrClip(); };
        if (btnStop) btnStop.onclick = function(ev) { ev.stopPropagation(); toggleStreamRecording(); setTimeout(refreshDvrModalList, 300); };
        if (btnClose) btnClose.onclick = function(ev) { ev.stopPropagation(); closeDvrModal(); };
        if (typeof switchDvrModalTab === 'function') {
            switchDvrModalTab('clips');
        }
        refreshDvrModalList();
        updateContextualHelpBar();
    }
    function closeDvrModal() {
        dvrModalOpen = false;
        var modalEl = document.getElementById('dvr-modal');
        if (modalEl) {
            modalEl.classList.remove('visible');
            modalEl.style.display = '';
        }
        updateContextualHelpBar();
    }
    function runStreamHealthProbe() {
        var target = currentItems[itemIdx] || lockedPreviewItem || currentPlayingItem;
        if (!target || target.isSeason || (target.isSeries && !target.isEpisode)) {
            showToast('📡 Select a channel, movie, or episode to test stream');
            return;
        }
        showToast('📡 Probing stream health & speed for ' + target.name + '...');
        api.resolveStream(target, false).then(function(url) {
            var rawCandidate = unwrapProxyStreamUrl(String(url || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim());
            var pipeInfo = splitM3uPipeHeaders(rawCandidate);
            var cleanUrl = pipeInfo.cleanUrl || rawCandidate;
            if (!cleanUrl) {
                showToast('📡 Stream Probe: Empty stream URL');
                return;
            }
            var mergedHdrs = {};
            if (target.streamHeaders) {
                for (var hk in target.streamHeaders) {
                    if (Object.prototype.hasOwnProperty.call(target.streamHeaders, hk)) {
                        mergedHdrs[String(hk).toLowerCase()] = target.streamHeaders[hk];
                    }
                }
            }
            if (pipeInfo && pipeInfo.headers) {
                for (var pk in pipeInfo.headers) {
                    if (Object.prototype.hasOwnProperty.call(pipeInfo.headers, pk)) {
                        mergedHdrs[String(pk).toLowerCase()] = pipeInfo.headers[pk];
                    }
                }
            }
            var effProbeHdrs = resolveEffectivePortalHeaders(getActiveProfile(), extendObj(target, { streamHeaders: mergedHdrs }));
            var uaHdr = effProbeHdrs.userAgent;
            var refHdr = effProbeHdrs.httpReferer;
            var ckHdr = mergedHdrs.cookie || '';
            var origHdr = mergedHdrs.origin || '';
            var diagUrl = api.proxyUrl + '/stream-diag?probe=1&url=' + encodeURIComponent(cleanUrl);
            if (uaHdr) { diagUrl += '&ua=' + encodeURIComponent(uaHdr); }
            if (refHdr) { diagUrl += '&referer=' + encodeURIComponent(refHdr); }
            if (ckHdr) { diagUrl += '&cookie=' + encodeURIComponent(ckHdr); }
            if (origHdr) { diagUrl += '&origin=' + encodeURIComponent(origHdr); }

            return proxyFetch(diagUrl, { method: 'GET' })
                .then(function(r) { return r.json(); })
                .then(function(d) {
                    if (!d) {
                        showToast('📡 Probe returned no data');
                        return;
                    }
                    var httpCode = Number(d.httpStatus || 0);
                    var kBps = Number(d.kBps || (d.kbps ? Math.round(d.kbps / 8) : 0));
                    var totalB = Number(d.totalBytes || 0);
                    var isErr = (httpCode >= 400) || Boolean(d.isHtmlError) || (d.verdict && d.verdict.status === 'provider_error');
                    var speedText;
                    if (isErr) {
                        speedText = totalB > 0 ? ('Blocked / Error (' + totalB + ' B)') : 'Offline / No Data';
                    } else if (d.isPlaylist) {
                        var kbStr = totalB >= 1024 ? ((totalB / 1024).toFixed(1) + ' KB') : (totalB + ' B');
                        speedText = 'Manifest Ready (' + kbStr + ')';
                    } else if (kBps > 0) {
                        speedText = ((kBps * 8) / 1000).toFixed(1) + ' Mbps (' + kBps + ' KB/s)';
                    } else if (totalB > 0) {
                        speedText = totalB + ' B received';
                    } else {
                        speedText = 'Live Ready';
                    }
                    var ttfb = (d.ttfbMs !== null && d.ttfbMs !== undefined) ? (d.ttfbMs + 'ms TTFB') : 'Timeout / No TTFB';
                    var formatLabel = d.detectedFormat ? String(d.detectedFormat).toUpperCase() : '';
                    if (!formatLabel && d.contentType) {
                        formatLabel = String(d.contentType).split(';')[0].trim().toUpperCase();
                    }
                    if (!formatLabel && d.videoCodec) {
                        formatLabel = ((d.videoCodec || '') + (d.audioCodec ? '/' + d.audioCodec : '')).toUpperCase();
                    }
                    var isTestingActive = Boolean(currentPlayingItem && String(currentPlayingItem.id) === String(target.id));
                    if (isTestingActive && activePlaybackBackend === 'shaka' && shakaInstance && typeof shakaInstance.getVariantTracks === 'function') {
                        try {
                            var vTracks = shakaInstance.getVariantTracks();
                            for (var vt = 0; vt < vTracks.length; vt++) {
                                if (vTracks[vt] && vTracks[vt].active) {
                                    var resTag = vTracks[vt].height ? (vTracks[vt].height + 'p') : '';
                                    var cTag = vTracks[vt].codecs ? String(vTracks[vt].codecs).split(',')[0].split('.')[0].toUpperCase() : '';
                                    var liveParts = [formatLabel || 'DASH', resTag, cTag].filter(Boolean);
                                    if (liveParts.length > 0) {
                                        formatLabel = liveParts.join(' ');
                                    }
                                    break;
                                }
                            }
                        } catch (eTrk) {}
                    }
                    var statusLabel = httpCode > 0 ? ('HTTP ' + httpCode) : (isErr ? 'CONN ERROR' : 'HTTP OK');
                    var summaryParts = ['📡 ' + statusLabel, ttfb, speedText];
                    if (formatLabel) {
                        summaryParts.push(formatLabel);
                    }
                    var summary = summaryParts.join(' • ');
                    showToast(summary);
                    if (previewDescEl) {
                        var verdictText = (d.verdict && (d.verdict.summary || d.verdict.reason)) ? (d.verdict.summary || d.verdict.reason) : (isErr ? 'Stream probe failed.' : 'Stream connection healthy.');
                        var existingDesc = String(previewDescEl.textContent || '').replace(/^📡 [^\n]+\n[^\n]*(?:\n\n|$)/, '');
                        previewDescEl.textContent = summary + '\n' + verdictText + (existingDesc ? ('\n\n' + existingDesc) : '');
                    }
                });
        }).catch(function(err) {
            showToast('📡 Probe Failed: ' + (err && err.message ? err.message : 'Network error'));
        });
    }
    function cycleEpgOffsetHours() {
        var prof = getActiveProfile();
        if (!prof) {
            return;
        }
        var offsets = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
        var cur = Number(prof.epgOffsetHours || 0);
        var idx = offsets.indexOf(cur);
        var next = offsets[(idx + 1) % offsets.length];
        prof.epgOffsetHours = next;
        cachedEpgOffsetSec = Math.round(next * 3600);
        safeSetStorage('cfg_profiles', JSON.stringify(profiles));
        safeSetStorage('cfg_epg_offset', String(next));
        if (selEpgOffsetEl) {
            selEpgOffsetEl.value = String(next);
        }
        if (btnEpgOffsetEl) {
            btnEpgOffsetEl.textContent = '🕒 EPG Offset: ' + (next > 0 ? ('+' + next) : next) + 'h [YELLOW]';
        }
        for (var k = 0; k < shortEpgKeys.length; k++) {
            var entry = shortEpgCache[shortEpgKeys[k]];
            if (entry && entry.list) {
                entry.list._memoSec = 0;
                entry.list._normBucket = 0;
            }
        }
        epgGridProgramsByCh = {};
        if (epgModalOpen && epgModalChannel) {
            openEpgModal(epgModalChannel);
        }
        updatePreviewPanel();
        showToast('🕒 EPG Time-Shift Offset: ' + (next > 0 ? ('+' + next + ' Hours') : (next === 0 ? '0 Hours (Default)' : (next + ' Hours'))));
    }
    function getRecentItems(isVodMode) {
        if (isVodMode) {
            if (!recVodCache) {
                recVodCache = getScopedJsonWithLegacyFallback('rec_vod', []);
            }
            return recVodCache;
        }
        if (!recLiveCache) {
            recLiveCache = getScopedJsonWithLegacyFallback('rec_items', []);
        }
        return recLiveCache;
    }
    function clearCurrentHistory() {
        var activeModeId = getActiveContentModeId();
        var isVodMode = (activeModeId === 'vod' || activeModeId === 'series');
        var baseKey = isVodMode ? 'rec_vod' : 'rec_items';
        safeSetStorage(getProfileScopedKey(baseKey), JSON.stringify([]));
        if (isVodMode) {
            recVodCache = [];
        } else {
            recLiveCache = [];
        }
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
        if (currentCats[catIdx] && currentCats[catIdx].id === 'rec') {
            rawItems = [];
            applyColumnFilters();
        }
        renderUI();
        showToast('⏱ Watch History Cleared');
    }
    function pushRecentItem(item) {
        if (item && item.isCatchup && item.channelRef) { item = item.channelRef; }
        if (!item || item.isSeason) { return; }
        var baseKey = item.isVod ? 'rec_vod' : 'rec_items';
        var scopedKey = getProfileScopedKey(baseKey);
        var list = getRecentItems(item.isVod);
        var filtered = [];
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].id) !== String(item.id)) { filtered.push(list[i]); }
        }
        var recentEntry = {
            id: item.id, num: item.num || 0, name: item.name, origName: item.origName || item.name || '',
            cmd: item.cmd, directUrl: Boolean(item.directUrl), useTmpLink: item.useTmpLink || 0,
            desc: item.desc || '', poster: item.poster || item.logo || '', logo: item.logo || '',
            archive: item.archive || 0, archiveDuration: Number(item.archiveDuration || 0) || 0,
            epgChannelId: String(item.epgChannelId || ''), tvgId: String(item.tvgId || ''),
            tvgName: String(item.tvgName || ''), xtreamStreamId: String(item.xtreamStreamId || ''),
            genreId: item.genreId || '*', censored: item.censored || 0,
            isVod: Boolean(item.isVod), isSeries: Boolean(item.isSeries), isEpisode: Boolean(item.isEpisode),
            streamType: item.streamType || '', seriesNum: item.seriesNum,
            seasonId: item.seasonId || '', seriesId: item.seriesId || ''
        };
        if (typeof copyItemDrmAndHeaderMeta === 'function') { copyItemDrmAndHeaderMeta(item, recentEntry); }
        if (Array.isArray(item.cmds) && item.cmds.length > 0 && (item.cmds.length > 1 || (item.cmds[0] && typeof item.cmds[0] === 'object'))) {
            recentEntry.cmds = item.cmds.slice(0, 6);
        }
        if (item.nextEpSnapshot) {
            var nEp = item.nextEpSnapshot;
            recentEntry.nextEpSnapshot = {
                id: nEp.id, name: nEp.name, cmd: nEp.cmd, directUrl: Boolean(nEp.directUrl),
                useTmpLink: nEp.useTmpLink || 0, genreId: nEp.genreId || item.genreId || '*',
                censored: nEp.censored || item.censored || 0, desc: nEp.desc || '',
                poster: nEp.poster || '', seriesNum: nEp.seriesNum, seasonId: nEp.seasonId || '',
                seriesId: nEp.seriesId || '', isEpisode: true, isVod: true, isSeries: true,
                streamType: nEp.streamType || 'series'
            };
            if (typeof copyItemDrmAndHeaderMeta === 'function') { copyItemDrmAndHeaderMeta(nEp, recentEntry.nextEpSnapshot); }
        }
        filtered.unshift(recentEntry);
        if (filtered.length > 40) { filtered = filtered.slice(0, 40); }
        if (item.isVod) { recVodCache = filtered; } else { recLiveCache = filtered; }
        safeSetStorage(scopedKey, JSON.stringify(filtered));
        if (catsListEl) { catsListEl._forceRebuild = true; }
    }
    function isAdultContentItem(item) {
        if (!item) {
            return false;
        }
        if (typeof item._isAdultCached === 'boolean') {
            return item._isAdultCached;
        }
        if (Boolean(item.censored) && String(item.censored) !== '0' && String(item.censored) !== 'false') {
            item._isAdultCached = true;
            return true;
        }
        if (ADULT_RE.test(String(item.name || ''))) {
            item._isAdultCached = true;
            return true;
        }
        var gId = item.genreId ? String(item.genreId) : '';
        var modeKey = item.isSeries ? 'series' : (item.isVod ? 'vod' : 'live');
        var lookupMap = adultCatLookup[modeKey] || {};
        var result = Boolean(gId && gId !== '*' && lookupMap[gId]);
        var catPool = item.isSeries ? seriesCats : (item.isVod ? vodCats : liveGenres);
        if (!gId || gId === '*' || (catPool && catPool.length > 3)) {
            item._isAdultCached = result;
        }
        return result;
    }
    function saveLastLiveChannel(item) {
        if (!item || item.isVod || item.isSeries) {
            return;
        }
        var currentCat = currentCats[catIdx];
        var catId = currentCat ? currentCat.id : '*';
        var isAdultCat = (currentCat && (Boolean(currentCat.censored) || ADULT_RE.test(String(currentCat.title || '')))) || isAdultContentItem(item);
        if (isAdultCat) {
            return;
        }
        safeSetStorage(getProfileScopedKey('last_live'), JSON.stringify({
            catId: String(catId),
            channelId: String(item.id),
            ts: Date.now()
        }));
    }
    function getLastLiveChannel() {
        return safeGetJson(getProfileScopedKey('last_live'), null);
    }
    function getPinnedCatIds(modeId) {
        var mId = modeId || getActiveContentModeId();
        if (!pinnedCatsCache[mId]) {
            pinnedCatsCache[mId] = safeGetJson(getProfileScopedKey('pinned_cats_' + mId), []);
            pinnedCatsMapCache[mId] = null;
        }
        return pinnedCatsCache[mId];
    }
    function getPinnedCatMap(modeId) {
        var mId = modeId || getActiveContentModeId();
        if (pinnedCatsMapCache[mId]) {
            return pinnedCatsMapCache[mId];
        }
        var pinned = getPinnedCatIds(mId);
        var map = {};
        for (var i = 0; i < pinned.length; i++) {
            map[String(pinned[i])] = true;
        }
        pinnedCatsMapCache[mId] = map;
        return map;
    }
    function isPinnedCategory(modeId, catId) {
        if (!catId || catId === '*' || catId === 'new' || catId === 'cont' || catId === 'fav' || catId === 'rec') {
            return false;
        }
        return Boolean(getPinnedCatMap(modeId)[String(catId)]);
    }
    function togglePinCategory(catObj) {
        if (!catObj || catObj.id === '*' || catObj.id === 'new' || catObj.id === 'cont' || catObj.id === 'fav' || catObj.id === 'rec') {
            showToast('Built-in categories are already at the top');
            return;
        }
        var mId = getActiveContentModeId();
        var pinned = getPinnedCatIds(mId).slice();
        var foundIdx = -1;
        for (var i = 0; i < pinned.length; i++) {
            if (String(pinned[i]) === String(catObj.id)) {
                foundIdx = i;
                break;
            }
        }
        if (foundIdx !== -1) {
            pinned.splice(foundIdx, 1);
            showToast('📌 Unpinned Category: ' + catObj.title);
        } else {
            pinned.unshift(String(catObj.id));
            showToast('📌 Pinned Category to Top: ' + catObj.title);
        }
        pinnedCatsCache[mId] = pinned;
        pinnedCatsMapCache[mId] = null;
        catsFilterMemo = null;
        safeSetStorage(getProfileScopedKey('pinned_cats_' + mId), JSON.stringify(pinned));
        applyColumnFilters();
        for (var c = 0; c < currentCats.length; c++) {
            if (String(currentCats[c].id) === String(catObj.id)) {
                catIdx = c;
                break;
            }
        }
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
        renderCats();
    }
    function getHiddenCatIds(modeId) {
        var mId = modeId || getActiveContentModeId();
        if (!hiddenCatsCache[mId]) {
            hiddenCatsCache[mId] = safeGetJson(getProfileScopedKey('hidden_cats_' + mId), []);
            hiddenCatsMapCache[mId] = null;
        }
        return hiddenCatsCache[mId];
    }
    function getHiddenCatMap(modeId) {
        var mId = modeId || getActiveContentModeId();
        if (hiddenCatsMapCache[mId]) {
            return hiddenCatsMapCache[mId];
        }
        var hidden = getHiddenCatIds(mId);
        var map = {};
        for (var i = 0; i < hidden.length; i++) {
            map[String(hidden[i])] = true;
        }
        hiddenCatsMapCache[mId] = map;
        return map;
    }
    function isHiddenCategory(modeId, catId) {
        if (!catId || catId === '*' || catId === 'new' || catId === 'cont' || catId === 'fav' || catId === 'rec') {
            return false;
        }
        return Boolean(getHiddenCatMap(modeId)[String(catId)]);
    }
    function toggleHideCategory(catObj) {
        if (!catObj || catObj.id === '*' || catObj.id === 'new' || catObj.id === 'cont' || catObj.id === 'fav' || catObj.id === 'rec') {
            showToast('Built-in categories cannot be hidden');
            return;
        }
        var mId = getActiveContentModeId();
        var hidden = getHiddenCatIds(mId).slice();
        var foundIdx = -1;
        for (var i = 0; i < hidden.length; i++) {
            if (String(hidden[i]) === String(catObj.id)) {
                foundIdx = i;
                break;
            }
        }
        if (foundIdx !== -1) {
            hidden.splice(foundIdx, 1);
            showToast('✓ Unhid Category: ' + catObj.title);
        } else {
            hidden.push(String(catObj.id));
            showToast('🚫 Hid Category: ' + catObj.title);
        }
        hiddenCatsCache[mId] = hidden;
        hiddenCatsMapCache[mId] = null;
        catsFilterMemo = null;
        itemsFilterMemo = null;
        safeSetStorage(getProfileScopedKey('hidden_cats_' + mId), JSON.stringify(hidden));
        applyColumnFilters();
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
        renderUI();
        if (foundIdx === -1 && currentCats[catIdx]) {
            selectCategory(catIdx, true);
        }
    }
    function getHiddenItemIds(modeId) {
        var mId = modeId || getActiveContentModeId();
        if (!hiddenItemsCache[mId]) {
            hiddenItemsCache[mId] = safeGetJson(getProfileScopedKey('hidden_items_' + mId), []);
            hiddenItemsMapCache[mId] = null;
        }
        return hiddenItemsCache[mId];
    }
    function getHiddenItemMap(modeId) {
        var mId = modeId || getActiveContentModeId();
        if (hiddenItemsMapCache[mId]) {
            return hiddenItemsMapCache[mId];
        }
        var hidden = getHiddenItemIds(mId);
        var map = {};
        for (var i = 0; i < hidden.length; i++) {
            map[String(hidden[i])] = true;
        }
        hiddenItemsMapCache[mId] = map;
        return map;
    }
    function isHiddenItem(modeId, itemId) {
        if (!itemId) {
            return false;
        }
        return Boolean(getHiddenItemMap(modeId)[String(itemId)]);
    }
    function toggleHideItem(itemObj) {
        if (!itemObj || itemObj.isSeason || itemObj.isEpisode) {
            return;
        }
        var mId = getActiveContentModeId();
        var hidden = getHiddenItemIds(mId).slice();
        var foundIdx = -1;
        for (var i = 0; i < hidden.length; i++) {
            if (String(hidden[i]) === String(itemObj.id)) {
                foundIdx = i;
                break;
            }
        }
        if (foundIdx !== -1) {
            hidden.splice(foundIdx, 1);
            showToast('✓ Unhid: ' + itemObj.name);
        } else {
            hidden.push(String(itemObj.id));
            showToast('🚫 Hid: ' + itemObj.name);
        }
        hiddenItemsCache[mId] = hidden;
        hiddenItemsMapCache[mId] = null;
        itemsFilterMemo = null;
        safeSetStorage(getProfileScopedKey('hidden_items_' + mId), JSON.stringify(hidden));
        applyColumnFilters();
        if (itemsListEl) {
            itemsListEl._forceRebuild = true;
        }
        renderUI();
    }
    function toggleShowHiddenMode() {
        showHiddenEntries = !showHiddenEntries;
        catsFilterMemo = null;
        itemsFilterMemo = null;
        showToast(showHiddenEntries ? '◉ Showing Hidden Categories & Channels' : '🚫 Hiding Filtered Categories & Channels');
        applyColumnFilters();
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
        if (itemsListEl) {
            itemsListEl._forceRebuild = true;
        }
        renderUI();
    }
    function getContinueWatchingItems(isSeriesMode) {
        var rec = getRecentItems(true);
        var out = [];
        for (var i = 0; i < rec.length; i++) {
            var it = rec[i];
            if (!it) {
                continue;
            }
            var matchType = isSeriesMode ? Boolean(it.isSeries || it.isEpisode) : (!it.isSeries && !it.isEpisode);
            if (!matchType) {
                continue;
            }
            var resume = getResumeInfo(it.id);
            if (resume && resume.pos > 15 && resume.dur > 0) {
                var clone = extendObj(it, { _resumeRatio: Math.min(100, Math.round((resume.pos / resume.dur) * 100)), _resumeTs: resume.ts || 0 });
                out.push(clone);
            }
        }
        out.sort(function(a, b) {
            return (b._resumeTs || 0) - (a._resumeTs || 0);
        });
        return out;
    }
    function getContinueWatchingCount(isSeriesMode) {
        var rec = getRecentItems(true);
        var count = 0;
        for (var i = 0; i < rec.length; i++) {
            var it = rec[i];
            if (!it) {
                continue;
            }
            var matchType = isSeriesMode ? Boolean(it.isSeries || it.isEpisode) : (!it.isSeries && !it.isEpisode);
            if (!matchType) {
                continue;
            }
            var resume = getResumeInfo(it.id);
            if (resume && resume.pos > 15 && resume.dur > 0) {
                count++;
            }
        }
        return count;
    }
    function setSleepTimerMinutes(minutes, silent) {
        sleepTimerMinutes = Math.max(0, Number(minutes) || 0);
        if (sleepTimerInterval) {
            clearInterval(sleepTimerInterval);
            sleepTimerInterval = null;
        }
        if (sleepTimerMinutes <= 0) {
            sleepTimerDeadline = 0;
            if (sleepTimerBadgeEl) {
                sleepTimerBadgeEl.textContent = '';
                sleepTimerBadgeEl.classList.remove('visible');
            }
            if (typeof syncOsdQuickActionsVisibility === 'function') { syncOsdQuickActionsVisibility(); }
            if (!silent) { showToast('⏱ Sleep Timer: Off'); }
            return;
        }
        sleepTimerDeadline = Date.now() + (sleepTimerMinutes * 60000);
        function updateSleepBadge() {
            var remMs = sleepTimerDeadline - Date.now();
            if (remMs <= 0) {
                clearInterval(sleepTimerInterval);
                sleepTimerInterval = null;
                if (isPlayingVod && currentPlayingItem && currentPlayingItem.id && vodCurrentMs > 15000 && vodDurationMs > 0) {
                    saveResumeTime(currentPlayingItem.id, vodCurrentMs / 1000, vodDurationMs / 1000);
                }
                sleepTimerMinutes = 0;
                showToast('⏱ Sleep Timer reached — Exiting cleanly');
                performCleanAppExit();
                return;
            }
            var remMin = Math.ceil(remMs / 60000);
            if (sleepTimerBadgeEl) {
                sleepTimerBadgeEl.textContent = '🌙 Sleep: ' + remMin + 'm';
                sleepTimerBadgeEl.classList.add('visible');
            }
        }
        updateSleepBadge();
        sleepTimerInterval = setInterval(updateSleepBadge, 15000);
        if (typeof syncOsdQuickActionsVisibility === 'function') { syncOsdQuickActionsVisibility(); }
        if (!silent) { showToast('🌙 Sleep Timer set for ' + sleepTimerMinutes + ' minutes'); }
    }
    function cycleSleepTimer() {
        var options = [0, 15, 30, 45, 60, 90, 120];
        var curIdx = options.indexOf(sleepTimerMinutes);
        setSleepTimerMinutes(options[(curIdx + 1) % options.length], false);
    }
    function getVodResumeMap() {
        if (!vodResumeCache) {
            vodResumeCache = getScopedJsonWithLegacyFallback('vod_resume', {});
        }
        return vodResumeCache;
    }
    var vodResumeStorageFlushTimer = null;
    var pendingVodResumeFlushKey = '';
    var pendingVodResumeFlushMap = null;
    function flushPendingVodResumeStorage() {
        if (vodResumeStorageFlushTimer) {
            clearTimeout(vodResumeStorageFlushTimer);
            vodResumeStorageFlushTimer = null;
        }
        if (pendingVodResumeFlushKey && pendingVodResumeFlushMap) {
            var k = pendingVodResumeFlushKey;
            var m = pendingVodResumeFlushMap;
            pendingVodResumeFlushKey = '';
            pendingVodResumeFlushMap = null;
            safeSetStorage(k, JSON.stringify(m));
        }
    }
    function scheduleVodResumeStorageFlush(scopedKey, map) {
        pendingVodResumeFlushKey = scopedKey;
        pendingVodResumeFlushMap = map;
        if (vodResumeStorageFlushTimer) {
            clearTimeout(vodResumeStorageFlushTimer);
        }
        vodResumeStorageFlushTimer = setTimeout(flushPendingVodResumeStorage, 180);
    }
    function saveResumeTime(itemId, currentSec, durationSec, immediateFlush) {
        if (!itemId || !durationSec || durationSec <= 0) {
            return;
        }
        var key = String(itemId);
        var scopedKey = getProfileScopedKey('vod_resume');
        var map = getVodResumeMap();
        var membershipChanged = false;
        if (currentSec / durationSec > 0.92) {
            if (map[key]) {
                delete map[key];
                membershipChanged = true;
            }
            markItemWatched(itemId);
        } else if (currentSec < 15) {
            if (!map[key]) {
                return;
            }
            delete map[key];
            membershipChanged = true;
        } else {
            var newPos = Math.floor(currentSec);
            var existing = map[key];
            if (existing && Math.abs(existing.pos - newPos) < 4) {
                return;
            }
            if (!existing) {
                membershipChanged = true;
            }
            map[key] = { pos: newPos, dur: Math.floor(durationSec), ts: Date.now() };
            var mapKeys = Object.keys(map);
            if (mapKeys.length > 100) {
                delete map[mapKeys[0]];
            }
        }
        vodResumeCache = map;
        if (membershipChanged) {
            if (typeof bumpSeriesProgressVersion === 'function') {
                bumpSeriesProgressVersion();
            }
            if (catsListEl) {
                catsListEl._forceRebuild = true;
            }
            if (itemsListEl) {
                itemsListEl._forceRebuild = true;
            }
            if (typeof recordSeriesProgressFromSeasons === 'function' && activeSeriesSeasons && activeSeriesSeasons.length > 0 && seriesStack && seriesStack.length > 0 && seriesStack[0] && seriesStack[0].parentSeries) {
                recordSeriesProgressFromSeasons(seriesStack[0].parentSeries, activeSeriesSeasons);
            }
        }
        if (membershipChanged || immediateFlush) {
            pendingVodResumeFlushKey = '';
            pendingVodResumeFlushMap = null;
            if (vodResumeStorageFlushTimer) {
                clearTimeout(vodResumeStorageFlushTimer);
                vodResumeStorageFlushTimer = null;
            }
            safeSetStorage(scopedKey, JSON.stringify(map));
        } else {
            scheduleVodResumeStorageFlush(scopedKey, map);
        }
    }
    function getResumeInfo(itemId) {
        if (!itemId) {
            return null;
        }
        var map = getVodResumeMap();
        return map[String(itemId)] || null;
    }
    function getWatchedMap() {
        if (!watchedLookupCache) {
            watchedLookupCache = safeGetJson(getProfileScopedKey('vod_watched'), {});
        }
        return watchedLookupCache;
    }
    function markItemWatched(itemId) {
        if (!itemId) {
            return;
        }
        var map = getWatchedMap();
        map[String(itemId)] = Date.now();
        watchedLookupCache = map;
        if (typeof bumpSeriesProgressVersion === 'function') {
            bumpSeriesProgressVersion();
        }
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
        if (itemsListEl) {
            itemsListEl._forceRebuild = true;
        }
        safeSetStorage(getProfileScopedKey('vod_watched'), JSON.stringify(map));
        if (typeof recordSeriesProgressFromSeasons === 'function' && activeSeriesSeasons && activeSeriesSeasons.length > 0 && seriesStack && seriesStack.length > 0 && seriesStack[0] && seriesStack[0].parentSeries) {
            recordSeriesProgressFromSeasons(seriesStack[0].parentSeries, activeSeriesSeasons);
        }
        if (typeof syncTraktWatchedItemById === 'function') {
            syncTraktWatchedItemById(itemId);
        }
    }
    function isItemWatched(itemId) {
        if (!itemId) {
            return false;
        }
        var map = getWatchedMap();
        return Boolean(map[String(itemId)]);
    }
    function unmarkItemWatched(itemId) {
        if (!itemId) {
            return false;
        }
        var map = getWatchedMap();
        var key = String(itemId);
        if (!map[key]) {
            return false;
        }
        delete map[key];
        watchedLookupCache = map;
        if (typeof bumpSeriesProgressVersion === 'function') {
            bumpSeriesProgressVersion();
        }
        if (catsListEl) { catsListEl._forceRebuild = true; }
        if (itemsListEl) { itemsListEl._forceRebuild = true; }
        safeSetStorage(getProfileScopedKey('vod_watched'), JSON.stringify(map));
        return true;
    }
    function toggleItemWatched(item) {
        if (!item || !item.id) {
            return false;
        }
        var wasWatched = isItemWatched(item.id);
        if (wasWatched) {
            unmarkItemWatched(item.id);
            showToast('○ Marked Unwatched: ' + (item.name || 'Item'));
        } else {
            markItemWatched(item.id);
            clearResumeTime(item.id, true);
            showToast('✓ Marked Watched: ' + (item.name || 'Item'));
        }
        if (typeof renderItems === 'function') { renderItems(); }
        if (typeof updatePreviewPanel === 'function') { updatePreviewPanel(true); }
        return !wasWatched;
    }
    function clearResumeTime(itemId, quiet) {
        if (!itemId) {
            return false;
        }
        var key = String(itemId);
        var scopedKey = getProfileScopedKey('vod_resume');
        var map = getVodResumeMap();
        if (!map[key]) {
            return false;
        }
        delete map[key];
        vodResumeCache = map;
        if (typeof bumpSeriesProgressVersion === 'function') {
            bumpSeriesProgressVersion();
        }
        if (catsListEl) { catsListEl._forceRebuild = true; }
        if (itemsListEl) { itemsListEl._forceRebuild = true; }
        safeSetStorage(scopedKey, JSON.stringify(map));
        if (!quiet) {
            showToast('✕ Removed from Continue Watching');
            refreshContinueWatchingViewIfActive();
            if (typeof renderCats === 'function') { renderCats(); }
            if (typeof renderItems === 'function') { renderItems(); }
            if (typeof updatePreviewPanel === 'function') { updatePreviewPanel(true); }
        }
        return true;
    }
    function refreshContinueWatchingViewIfActive() {
        var curCatObj = currentCats[catIdx];
        if (!curCatObj || String(curCatObj.id) !== 'cont' || seriesStack.length > 0) {
            return false;
        }
        var curModeId = getActiveContentModeId();
        if (curModeId !== 'vod' && curModeId !== 'series') {
            return false;
        }
        rawItems = getContinueWatchingItems(curModeId === 'series');
        itemsFilterMemo = null;
        applyColumnFilters();
        if (itemIdx >= currentItems.length) {
            itemIdx = Math.max(0, currentItems.length - 1);
        }
        if (itemsListEl) { itemsListEl._forceRebuild = true; }
        if (catsListEl) { catsListEl._forceRebuild = true; }
        lastQuickActionSig = '';
        return true;
    }
    function removeFromContinueWatching(item) {
        if (!item || !item.id) {
            return false;
        }
        var removed = clearResumeTime(item.id, true);
        if (!removed && item.isSeries) {
            var recPool = getRecentItems(true);
            var targetSerId = String(item.seriesId || item.id);
            for (var i = 0; i < recPool.length; i++) {
                var rItem = recPool[i];
                if (rItem && rItem.isEpisode && String(rItem.seriesId || (rItem.parentSeries && rItem.parentSeries.id) || '') === targetSerId) {
                    if (clearResumeTime(rItem.id, true)) {
                        removed = true;
                    }
                }
            }
        }
        if (removed) {
            refreshContinueWatchingViewIfActive();
            if (typeof renderCats === 'function') { renderCats(); }
            if (typeof renderItems === 'function') { renderItems(); }
            if (typeof syncQuickActionVisibility === 'function') {
                lastQuickActionSig = '';
                syncQuickActionVisibility();
            }
            if (typeof updatePreviewPanel === 'function') { updatePreviewPanel(true); }
            var remName = item.name || 'Item';
            showToast('✕ ' + (typeof tr === 'function' ? tr('toast_cw_removed', { name: remName }, 'Removed from Continue Watching: ' + remName) : ('Removed from Continue Watching: ' + remName)));
        }
        return removed;
    }
    function clearAllContinueWatching(isSeriesMode) {
        var list = getContinueWatchingItems(Boolean(isSeriesMode));
        if (!list.length) {
            showToast(typeof tr === 'function' ? tr('toast_cw_already_empty', null, 'Continue Watching is already empty') : 'Continue Watching is already empty');
            return 0;
        }
        var count = 0;
        for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id && clearResumeTime(list[i].id, true)) {
                count++;
            }
        }
        refreshContinueWatchingViewIfActive();
        if (typeof renderCats === 'function') { renderCats(); }
        if (typeof renderItems === 'function') { renderItems(); }
        if (typeof syncQuickActionVisibility === 'function') {
            lastQuickActionSig = '';
            syncQuickActionVisibility();
        }
        if (typeof updatePreviewPanel === 'function') { updatePreviewPanel(true); }
        showToast('✕ ' + (typeof tr === 'function' ? tr('toast_cw_cleared', { n: count }, 'Cleared ' + count + ' items from Continue Watching') : ('Cleared ' + count + ' item' + (count === 1 ? '' : 's') + ' from Continue Watching')));
        return count;
    }
    function formatEpisodeShortCode(seasonId, epNum) {
        var sRaw = String(seasonId || '').replace(/[^0-9]/g, '');
        var eRaw = String(epNum || '').replace(/[^0-9]/g, '');
        var eNum = Number(eRaw) || 0;
        var sNum = Number(sRaw) || 0;
        if (sNum > 0 && eNum > 0) {
            return 'S' + (sNum < 10 ? ('0' + sNum) : String(sNum)) + 'E' + (eNum < 10 ? ('0' + eNum) : String(eNum));
        }
        if (eNum > 0) {
            return 'Ep ' + eNum;
        }
        return '';
    }
    function bumpSeriesProgressVersion() {
        if (typeof seriesProgressVersion === 'number') {
            seriesProgressVersion++;
        }
        if (typeof seriesProgressMemo === 'object' && seriesProgressMemo !== null) {
            seriesProgressMemo = {};
        }
    }
    function computeSeasonProgress(seasonObj, watchedMap, resumeMap) {
        var eps = (seasonObj && Array.isArray(seasonObj.episodes)) ? seasonObj.episodes : [];
        var total = eps.length;
        if (total === 0) {
            return { watched: 0, total: 0, pct: 0, completed: false, nextEp: null, nextLabel: '', badgeText: '' };
        }
        var wMap = watchedMap || {};
        var rMap = resumeMap || {};
        var parentSeriesObj = (seasonObj && seasonObj.parentSeries) ? seasonObj.parentSeries : null;
        var parentId = (parentSeriesObj && parentSeriesObj.id) ? String(parentSeriesObj.id) : 'ser';
        var sId = (seasonObj && seasonObj.id !== undefined) ? String(seasonObj.id) : '1';
        var watchedCount = 0;
        var inProgressIdx = -1;
        var inProgressTs = -1;
        var lastWatchedIdx = -1;
        var validCount = 0;
        var epIds = new Array(total);
        for (var i = 0; i < total; i++) {
            var epEntry = eps[i];
            var idStr = '';
            if (epEntry && typeof epEntry === 'object') {
                if (epEntry.id !== undefined && epEntry.id !== null) {
                    idStr = String(epEntry.id);
                } else {
                    var objEpNum = (epEntry.seriesNum !== undefined && epEntry.seriesNum !== null) ? epEntry.seriesNum : (i + 1);
                    idStr = parentId + '_s' + sId + '_e' + objEpNum;
                }
            } else {
                var primEpNum = (epEntry !== undefined && epEntry !== null) ? epEntry : (i + 1);
                idStr = parentId + '_s' + sId + '_e' + primEpNum;
            }
            epIds[i] = idStr;
            validCount++;
            var isW = Boolean(idStr && wMap[idStr]);
            if (isW) {
                watchedCount++;
                lastWatchedIdx = i;
            }
            var rInfo = idStr ? rMap[idStr] : null;
            if (rInfo && Number(rInfo.pos) > 15 && (!isW)) {
                var rTs = Number(rInfo.ts) || 0;
                if (rTs >= inProgressTs) {
                    inProgressTs = rTs;
                    inProgressIdx = i;
                }
            }
        }
        var nextIdx = inProgressIdx;
        if (nextIdx === -1 && watchedCount > 0 && watchedCount < validCount) {
            for (var n = lastWatchedIdx + 1; n < total; n++) {
                if (!wMap[epIds[n]]) {
                    nextIdx = n;
                    break;
                }
            }
            if (nextIdx === -1) {
                for (var n2 = 0; n2 < total; n2++) {
                    if (!wMap[epIds[n2]]) {
                        nextIdx = n2;
                        break;
                    }
                }
            }
        }
        var nextEp = null;
        if (nextIdx !== -1) {
            nextEp = (typeof buildEpisodeItemFromSeason === 'function')
                ? buildEpisodeItemFromSeason(seasonObj, eps[nextIdx], nextIdx)
                : eps[nextIdx];
        }
        var pct = Math.min(100, Math.round((watchedCount / validCount) * 100));
        var completed = validCount > 0 && watchedCount >= validCount;
        var nextLabel = nextEp ? (formatEpisodeShortCode(nextEp.seasonId || seasonObj.seasonNum || seasonObj.id, nextEp.seriesNum) || nextEp.name || '') : '';
        var badgeText = completed ? ('✓ ' + watchedCount + '/' + validCount) : (watchedCount + '/' + validCount);
        return {
            watched: watchedCount,
            total: validCount,
            pct: pct,
            completed: completed,
            nextEp: nextEp,
            nextLabel: nextLabel,
            badgeText: badgeText
        };
    }
    function getSeriesProgressCacheMap() {
        if (!seriesProgressCache) {
            seriesProgressCache = safeGetJson(getProfileScopedKey('ser_prog'), {});
        }
        return seriesProgressCache;
    }
    function computeSeriesSummaryFromSeasons(seriesItem, seasonsArr) {
        if (!seriesItem || !seriesItem.id || !Array.isArray(seasonsArr) || seasonsArr.length === 0) {
            return null;
        }
        var wMap = getWatchedMap();
        var rMap = getVodResumeMap();
        var totalEps = 0;
        var watchedEps = 0;
        var chosenNext = null;
        var chosenNextTs = -1;
        var firstUnwatchedAfterWatched = null;
        for (var s = 0; s < seasonsArr.length; s++) {
            var sp = computeSeasonProgress(seasonsArr[s], wMap, rMap);
            totalEps += sp.total;
            watchedEps += sp.watched;
            if (sp.nextEp) {
                var rInf = rMap[String(sp.nextEp.id || '')];
                if (rInf && Number(rInf.pos) > 15) {
                    var ts = Number(rInf.ts) || 0;
                    if (ts >= chosenNextTs) {
                        chosenNextTs = ts;
                        chosenNext = sp.nextEp;
                    }
                } else if (!firstUnwatchedAfterWatched) {
                    firstUnwatchedAfterWatched = sp.nextEp;
                }
            }
        }
        var finalNext = chosenNext || firstUnwatchedAfterWatched;
        var pct = totalEps > 0 ? Math.min(100, Math.round((watchedEps / totalEps) * 100)) : 0;
        var completed = totalEps > 0 && watchedEps >= totalEps;
        var nextLabel = finalNext ? (formatEpisodeShortCode(finalNext.seasonId, finalNext.seriesNum) || finalNext.name || '') : '';
        return {
            watched: watchedEps,
            total: totalEps,
            pct: pct,
            completed: completed,
            nextEpId: finalNext ? String(finalNext.id || '') : '',
            nextSeasonId: finalNext ? String(finalNext.seasonId || '') : '',
            nextEpNum: finalNext ? (finalNext.seriesNum || '') : '',
            nextLabel: nextLabel,
            ts: Date.now()
        };
    }
    function recordSeriesProgressFromSeasons(seriesItem, seasonsArr) {
        var summary = computeSeriesSummaryFromSeasons(seriesItem, seasonsArr);
        if (!summary) {
            return null;
        }
        var map = getSeriesProgressCacheMap();
        var key = String(seriesItem.id);
        var prev = map[key];
        var changed = Boolean(
            !prev ||
            prev.watched !== summary.watched ||
            prev.total !== summary.total ||
            prev.completed !== summary.completed ||
            String(prev.nextEpId || '') !== summary.nextEpId ||
            String(prev.nextSeasonId || '') !== summary.nextSeasonId
        );
        if (changed) {
            map[key] = summary;
            var keys = Object.keys(map);
            if (keys.length > 150) {
                delete map[keys[0]];
            }
            seriesProgressCache = map;
            bumpSeriesProgressVersion();
            safeSetStorage(getProfileScopedKey('ser_prog'), JSON.stringify(map));
        }
        return summary;
    }
    function getSeriesOrSeasonProgressSummary(item) {
        if (!item) { return null; }
        var curVer = (typeof seriesProgressVersion === 'number') ? seriesProgressVersion : -1;
        var hasMemo = (typeof seriesProgressMemo === 'object' && seriesProgressMemo !== null);
        if (item.isSeason && Array.isArray(item.episodes) && item.episodes.length > 0) {
            var pId = (item.parentSeries && item.parentSeries.id) ? String(item.parentSeries.id) : String(item.name || '');
            var seasonMemoKey = 's::' + pId + '::' + String(item.id || '') + '::' + item.episodes.length;
            if (hasMemo && seriesProgressMemo[seasonMemoKey] && seriesProgressMemo[seasonMemoKey].ver === curVer) {
                return seriesProgressMemo[seasonMemoKey].val;
            }
            var seasonRes = computeSeasonProgress(item, getWatchedMap(), getVodResumeMap());
            if (hasMemo) {
                seriesProgressMemo[seasonMemoKey] = { ver: curVer, val: seasonRes };
            }
            return seasonRes;
        }
        if (item.isSeries && !item.isSeason && !item.isEpisode) {
            var serMemoKey = 'sr::' + String(item.id || '');
            if (hasMemo && seriesProgressMemo[serMemoKey] && seriesProgressMemo[serMemoKey].ver === curVer) {
                return seriesProgressMemo[serMemoKey].val;
            }
            var liveSum = null;
            if (Array.isArray(item.seasons) && item.seasons.length > 0) {
                liveSum = computeSeriesSummaryFromSeasons(item, item.seasons);
            } else {
                var cached = getSeriesProgressCacheMap()[String(item.id)];
                if (cached && cached.total > 0) {
                    liveSum = cached;
                }
            }
            var outRes = null;
            if (liveSum && Number(liveSum.total) > 0) {
                var wNum = Number(liveSum.watched) || 0;
                var tNum = Number(liveSum.total) || 0;
                var isComp = Boolean(liveSum.completed);
                outRes = {
                    watched: wNum,
                    total: tNum,
                    pct: Number(liveSum.pct) || 0,
                    completed: isComp,
                    nextEp: null,
                    nextEpId: liveSum.nextEpId || '',
                    nextSeasonId: liveSum.nextSeasonId || '',
                    nextLabel: liveSum.nextLabel || '',
                    badgeText: isComp ? ('✓ ' + wNum + '/' + tNum) : (wNum + '/' + tNum)
                };
            }
            if (hasMemo) {
                seriesProgressMemo[serMemoKey] = { ver: curVer, val: outRes };
            }
            return outRes;
        }
        return null;
    }
    function continueSeriesOrSeasonDirect(item) {
        if (!item) { return false; }
        var wMap = getWatchedMap();
        var rMap = getVodResumeMap();
        if (item.isSeason && Array.isArray(item.episodes) && item.episodes.length > 0) {
            var sp = computeSeasonProgress(item, wMap, rMap);
            var targetSeasonEp = sp.nextEp || buildEpisodeItemFromSeason(item, item.episodes[0], 0);
            if (targetSeasonEp) {
                setOverlayVisible(false);
                playItem(targetSeasonEp);
                return true;
            }
            return false;
        }
        if (item.isSeries && !item.isSeason && !item.isEpisode) {
            var cachedProg = getSeriesOrSeasonProgressSummary(item);
            if (cachedProg && cachedProg.nextEpId) {
                var recVod = getRecentItems(true);
                for (var r = 0; r < recVod.length; r++) {
                    if (recVod[r] && String(recVod[r].id) === String(cachedProg.nextEpId)) {
                        setOverlayVisible(false);
                        playItem(recVod[r]);
                        return true;
                    }
                }
            }
            if (api && typeof api.fetchSeriesSeasons === 'function') {
                showToast('▶ Loading ' + ((cachedProg && cachedProg.nextLabel) ? cachedProg.nextLabel : 'next episode') + '...');
                api.fetchSeriesSeasons(item).then(function(seasons) {
                    if (!Array.isArray(seasons) || seasons.length === 0) { return; }
                    activeSeriesSeasons = seasons.slice();
                    var sum = recordSeriesProgressFromSeasons(item, seasons);
                    var foundEp = null;
                    for (var si = 0; si < seasons.length; si++) {
                        var sProg = computeSeasonProgress(seasons[si], getWatchedMap(), getVodResumeMap());
                        if (sum && sum.nextEpId && Array.isArray(seasons[si].episodes)) {
                            for (var ei = 0; ei < seasons[si].episodes.length; ei++) {
                                var built = buildEpisodeItemFromSeason(seasons[si], seasons[si].episodes[ei], ei);
                                if (built && String(built.id) === String(sum.nextEpId)) {
                                    foundEp = built;
                                    break;
                                }
                            }
                        }
                        if (!foundEp && sProg.nextEp) {
                            foundEp = sProg.nextEp;
                        }
                        if (foundEp) { break; }
                    }
                    if (!foundEp && seasons[0] && Array.isArray(seasons[0].episodes) && seasons[0].episodes.length > 0) {
                        foundEp = buildEpisodeItemFromSeason(seasons[0], seasons[0].episodes[0], 0);
                    }
                    if (foundEp) {
                        setOverlayVisible(false);
                        playItem(foundEp);
                    }
                }).catch(function() {
                    showToast('⚠ Could not load episode');
                });
                return true;
            }
        }
        return false;
    }
    function shouldShowResumePrompt(item, resumeInfo) {
        if (!item || (!item.isVod && !item.isEpisode) || item._resumeChoiceResolved) {
            return { show: false, posSec: 0, durSec: 0, pct: 0 };
        }
        if (!resumeInfo || !Number(resumeInfo.pos) || Number(resumeInfo.pos) < 30) {
            return { show: false, posSec: 0, durSec: 0, pct: 0 };
        }
        var posSec = Math.floor(Number(resumeInfo.pos) || 0);
        var durSec = Math.floor(Number(resumeInfo.dur) || 0);
        if (durSec > 0 && (posSec / durSec) >= 0.92) {
            return { show: false, posSec: posSec, durSec: durSec, pct: 100 };
        }
        var pct = durSec > 0 ? Math.min(99, Math.max(1, Math.round((posSec / durSec) * 100))) : 0;
        return { show: true, posSec: posSec, durSec: durSec, pct: pct };
    }
    function syncResumePromptFocus() {
        if (btnResumeContinueEl) {
            if (resumePromptIdx === 0) { btnResumeContinueEl.classList.add('focused'); }
            else { btnResumeContinueEl.classList.remove('focused'); }
        }
        if (btnResumeRestartEl) {
            if (resumePromptIdx === 1) { btnResumeRestartEl.classList.add('focused'); }
            else { btnResumeRestartEl.classList.remove('focused'); }
        }
    }
    function openResumePromptModal(item, resumeInfo) {
        if (!item || !resumePromptModalEl) {
            return false;
        }
        var chk = shouldShowResumePrompt(item, resumeInfo);
        if (!chk.show) {
            return false;
        }
        resumePromptItem = item;
        resumePromptIdx = 0;
        resumePromptOpen = true;
        if (resumeModalTitleEl) {
            resumeModalTitleEl.textContent = item.name || (typeof tr === 'function' ? tr('resume_eyebrow', null, 'Continue Watching') : 'Continue Watching');
        }
        var posLabel = formatTimeHMS(chk.posSec);
        var durLabel = chk.durSec > 0 ? formatTimeHMS(chk.durSec) : '';
        var stoppedTxt = (typeof tr === 'function') ? tr('resume_stopped_at', null, 'Stopped at') : 'Stopped at';
        if (resumeModalMetaEl) {
            resumeModalMetaEl.textContent = durLabel
                ? (stoppedTxt + ' ' + posLabel + ' / ' + durLabel + ' (' + chk.pct + '%)')
                : (stoppedTxt + ' ' + posLabel);
        }
        if (resumeModalBarFillEl) {
            resumeModalBarFillEl.style.width = (chk.pct > 0 ? chk.pct : 15) + '%';
        }
        if (btnResumeContinueEl) {
            btnResumeContinueEl.textContent = '▶ ' + ((typeof tr === 'function') ? tr('resume_btn_from', null, 'Resume from') : 'Resume from') + ' ' + posLabel;
        }
        if (btnResumeRestartEl) {
            btnResumeRestartEl.textContent = '↺ ' + ((typeof tr === 'function') ? tr('resume_btn_restart', null, 'Start From Beginning') : 'Start From Beginning');
        }
        if (resumeModalPosterEl) {
            var pUrl = item.poster || item.logo || '';
            if (pUrl && /^https?:\/\//i.test(pUrl)) {
                resumeModalPosterEl.src = pUrl;
                resumeModalPosterEl.classList.add('visible');
            } else {
                resumeModalPosterEl.removeAttribute('src');
                resumeModalPosterEl.classList.remove('visible');
            }
        }
        resumePromptModalEl.classList.add('visible');
        syncResumePromptFocus();
        return true;
    }
    function closeResumePromptModal() {
        resumePromptOpen = false;
        resumePromptItem = null;
        if (resumePromptModalEl) {
            resumePromptModalEl.classList.remove('visible');
        }
    }
    function confirmResumePromptChoice(startFromBeginning) {
        var target = resumePromptItem;
        closeResumePromptModal();
        if (!target) {
            return;
        }
        if (startFromBeginning) {
            clearResumeTime(target.id, true);
            target._forceStartFromZero = true;
        } else {
            target._forceStartFromZero = false;
        }
        target._resumeChoiceResolved = true;
        if (window._parentalUnlocked || !isAdultContentItem(target)) {
            setOverlayVisible(false);
        }
        playItem(target);
        delete target._resumeChoiceResolved;
    }

    // Feature 3: Pure Skip Intro & Episodes Drawer helpers
    function getSeriesIntroSkipKey(item) {
        if (!item) { return ''; }
        var raw = item.seriesId || (item.parentSeries && item.parentSeries.id) || item.seriesName || '';
        if (!raw && item.name) {
            raw = String(item.name).replace(/\bS\d+E\d+.*$/i, '').replace(/\s*[-•]\s*Ep.*$/i, '').trim();
        }
        return raw ? ('vod_intro_skip_' + String(raw).toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48)) : '';
    }
    function getSavedSeriesIntroSkipSec(item) {
        var key = getSeriesIntroSkipKey(item);
        if (!key) { return 0; }
        try {
            var v = Number(localStorage.getItem(key));
            return (isFinite(v) && v >= 15 && v <= 180) ? Math.round(v) : 0;
        } catch (eSi) {
            return 0;
        }
    }
    function saveSeriesIntroSkipSec(item, secVal) {
        var key = getSeriesIntroSkipKey(item);
        var clean = Math.round(Number(secVal) || 0);
        if (!key || clean < 15 || clean > 180) { return false; }
        safeSetStorage(key, String(clean));
        return true;
    }
    function adjustSeriesIntroSkipSec(currentSec, deltaSec) {
        var base = Number(currentSec) || 85;
        var next = Math.round(base + (Number(deltaSec) || 0));
        if (next < 15) { next = 15; }
        if (next > 180) { next = 180; }
        return next;
    }
    function getEffectiveSeriesIntroSkipSec(item, durationMs) {
        var saved = getSavedSeriesIntroSkipSec(item);
        if (saved >= 15 && saved <= 180) {
            return saved;
        }
        var dur = Number(durationMs) || 0;
        return (dur > 0 && dur < 2100000) ? 45 : 85;
    }
    function stepCurrentSeriesIntroSkip(deltaSec) {
        if (!currentPlayingItem || !currentPlayingItem.isEpisode) {
            return 0;
        }
        var curSec = getEffectiveSeriesIntroSkipSec(currentPlayingItem, vodDurationMs);
        var nextSec = adjustSeriesIntroSkipSec(curSec, deltaSec);
        saveSeriesIntroSkipSec(currentPlayingItem, nextSec);
        if (typeof syncOsdQuickActionsVisibility === 'function') {
            syncOsdQuickActionsVisibility();
        }
        updateSkipIntroVisibility();
        var serLabel = (currentPlayingItem.parentSeries && currentPlayingItem.parentSeries.name) || currentPlayingItem.seriesName || 'this series';
        showToast('⏱ Saved intro skip for ' + serLabel + ': +' + nextSec + 's');
        return nextSec;
    }
    function cycleCurrentSeriesIntroSkip() {
        if (!currentPlayingItem || !currentPlayingItem.isEpisode) {
            return 0;
        }
        var presets = [30, 45, 60, 75, 85, 90, 105, 120, 150];
        var curSec = getEffectiveSeriesIntroSkipSec(currentPlayingItem, vodDurationMs);
        var nextSec = presets[0];
        for (var i = 0; i < presets.length; i++) {
            if (presets[i] > curSec) {
                nextSec = presets[i];
                break;
            }
        }
        saveSeriesIntroSkipSec(currentPlayingItem, nextSec);
        if (typeof syncOsdQuickActionsVisibility === 'function') {
            syncOsdQuickActionsVisibility();
        }
        updateSkipIntroVisibility();
        showToast('⏱ ' + (typeof tr === 'function' ? tr('toast_intro_skip_saved', { sec: nextSec }, 'Series Intro Skip Length: +' + nextSec + 's') : ('Series Intro Skip Length: +' + nextSec + 's')));
        return nextSec;
    }
    function updateBingeSessionState(prevState, episodeItem, wasAutoAdvance) {
        var prev = prevState || { seriesKey: '', count: 0, lastEpId: '', startedAt: 0 };
        if (!episodeItem || !episodeItem.isEpisode) {
            return { seriesKey: '', count: 0, lastEpId: '', startedAt: 0 };
        }
        var key = getSeriesIntroSkipKey(episodeItem) || String(episodeItem.seriesId || episodeItem.id || '');
        var epId = String(episodeItem.id || '');
        if (!key) {
            return { seriesKey: '', count: 1, lastEpId: epId, startedAt: Date.now() };
        }
        if (prev.seriesKey === key && prev.lastEpId && prev.lastEpId !== epId) {
            return {
                seriesKey: key,
                count: Math.max(2, (Number(prev.count) || 1) + 1),
                lastEpId: epId,
                startedAt: prev.startedAt || Date.now(),
                lastAutoAdvanced: Boolean(wasAutoAdvance)
            };
        }
        if (prev.seriesKey === key && prev.lastEpId === epId) {
            return prev;
        }
        return {
            seriesKey: key,
            count: 1,
            lastEpId: epId,
            startedAt: Date.now(),
            lastAutoAdvanced: false
        };
    }
    function formatBingeStreakBadge(state) {
        if (!state || !(Number(state.count) >= 2)) {
            return '';
        }
        var epCount = Number(state.count);
        return '🔥 ' + (typeof tr === 'function' ? tr('binge_ep_session', { n: epCount }, 'Ep ' + epCount + ' in session') : ('Ep ' + epCount + ' in session'));
    }
    function computeSkipIntroState(item, currentMs, durationMs, savedSeriesSkipSec, alreadySkipped, resumedFromMs) {
        if (!item || !item.isEpisode || alreadySkipped) {
            return { visible: false, skipSec: 0, targetMs: 0, label: '', source: 'none' };
        }
        var cur = Number(currentMs) || 0;
        var dur = Number(durationMs) || 0;
        var resMs = Number(resumedFromMs) || 0;
        if (dur < 600000 || resMs >= 120000) {
            return { visible: false, skipSec: 0, targetMs: 0, label: '', source: 'none' };
        }
        var saved = Number(savedSeriesSkipSec) || 0;
        var skipSec = (saved >= 15 && saved <= 180) ? Math.round(saved) : (dur >= 2100000 ? 85 : 45);
        var source = (saved >= 15 && saved <= 180) ? 'learned' : 'auto';
        var maxWindowMs = Math.min(180000, Math.max(90000, (skipSec * 1000) + 45000));
        if (cur < 5000 || cur > maxWindowMs) {
            return { visible: false, skipSec: skipSec, targetMs: cur + (skipSec * 1000), label: '', source: source };
        }
        var targetMs = Math.min(Math.max(0, dur - 5000), cur + (skipSec * 1000));
        return {
            visible: targetMs > (cur + 10000),
            skipSec: skipSec,
            targetMs: targetMs,
            label: '⏭ ' + ((typeof tr === 'function') ? tr('skip_intro_label', null, 'Skip Intro') : 'Skip Intro') + ' (+' + skipSec + 's' + (source === 'learned' ? ' ★' : '') + ')',
            source: source
        };
    }
    function hideSkipIntroButton() {
        skipIntroActiveState = null;
        if (typeof skipIntroAutoHideTimer !== 'undefined' && skipIntroAutoHideTimer) {
            clearTimeout(skipIntroAutoHideTimer);
            skipIntroAutoHideTimer = null;
        }
        if (skipIntroWrapEl) {
            skipIntroWrapEl.classList.remove('visible');
        }
        if (skipIntroBtnEl) {
            skipIntroBtnEl.classList.remove('visible');
        }
    }
    function updateSkipIntroVisibility() {
        if (!skipIntroBtnEl) { return; }
        if (uiVisible || episodesDrawerOpen || tracksModalOpen || !isPlayingVod || !currentPlayingItem || !currentPlayingItem.isEpisode || seekTargetMs !== null) {
            if (skipIntroActiveState || (skipIntroWrapEl && skipIntroWrapEl.classList.contains('visible')) || skipIntroBtnEl.classList.contains('visible')) {
                hideSkipIntroButton();
            }
            return;
        }
        var curIdStr = String(currentPlayingItem.id || '');
        var resMs = (typeof vodSessionResumedFromMs !== 'undefined') ? (Number(vodSessionResumedFromMs) || 0) : 0;
        if (resMs >= 120000 || vodCurrentMs > 180000) {
            skipIntroUsedForId = curIdStr;
        }
        var alreadyUsed = String(skipIntroUsedForId || '') === curIdStr;
        var savedSec = getSavedSeriesIntroSkipSec(currentPlayingItem);
        var st = computeSkipIntroState(currentPlayingItem, vodCurrentMs, vodDurationMs, savedSec, alreadyUsed, resMs);
        if (st.visible) {
            skipIntroActiveState = st;
            if (skipIntroLabelEl && skipIntroLabelEl.textContent !== st.label) {
                skipIntroLabelEl.textContent = st.label;
            }
            if (skipIntroWrapEl && !skipIntroWrapEl.classList.contains('visible')) {
                skipIntroWrapEl.classList.add('visible');
            }
            if (!skipIntroBtnEl.classList.contains('visible')) {
                skipIntroBtnEl.classList.add('visible');
            }
            if (typeof skipIntroAutoHideTimer !== 'undefined' && !skipIntroAutoHideTimer) {
                skipIntroAutoHideTimer = setTimeout(function() {
                    skipIntroAutoHideTimer = null;
                    if (currentPlayingItem && String(currentPlayingItem.id || '') === curIdStr) {
                        skipIntroUsedForId = curIdStr;
                    }
                    hideSkipIntroButton();
                }, 20000);
            }
        } else if (skipIntroActiveState || (skipIntroWrapEl && skipIntroWrapEl.classList.contains('visible')) || skipIntroBtnEl.classList.contains('visible')) {
            hideSkipIntroButton();
        }
    }
    function performSkipIntro() {
        if (!skipIntroActiveState || !skipIntroActiveState.visible || !currentPlayingItem) {
            return false;
        }
        var st = skipIntroActiveState;
        var origMs = vodCurrentMs;
        var itemIdStr = String(currentPlayingItem.id || '');
        skipIntroUsedForId = itemIdStr;
        lastSkipIntroMeta = null;
        hideSkipIntroButton();
        executeSafeVodSeek(st.targetMs);
        lastSkipIntroMeta = {
            itemId: itemIdStr,
            fromMs: origMs,
            toMs: st.targetMs,
            skipSec: st.skipSec,
            at: Date.now()
        };
        showToast('⏭ ' + ((typeof tr === 'function') ? tr('skip_intro_done', null, 'Skipped Intro') : 'Skipped Intro') + ' (+' + st.skipSec + 's)');
        return true;
    }
    function buildEpisodesDrawerModel(currentItem, playingList, activePlaylist, seasonsPool) {
        var seasons = [];
        var activeSeasonIdx = 0;
        var activeEpIdx = 0;
        var curId = currentItem ? String(currentItem.id || '') : '';
        if (Array.isArray(seasonsPool) && seasonsPool.length > 0) {
            for (var si = 0; si < seasonsPool.length; si++) {
                var sObj = seasonsPool[si];
                if (!sObj || !Array.isArray(sObj.episodes) || sObj.episodes.length === 0) { continue; }
                var builtEps = [];
                for (var ei = 0; ei < sObj.episodes.length; ei++) {
                    var epRaw = sObj.episodes[ei];
                    var epBuilt = (epRaw && epRaw.isEpisode) ? epRaw : (typeof buildEpisodeItemFromSeason === 'function' ? buildEpisodeItemFromSeason(sObj, epRaw, ei) : epRaw);
                    if (epBuilt) {
                        builtEps.push(epBuilt);
                        if (curId && String(epBuilt.id || '') === curId) {
                            activeSeasonIdx = seasons.length;
                            activeEpIdx = builtEps.length - 1;
                        }
                    }
                }
                if (builtEps.length > 0) {
                    seasons.push({
                        id: String(sObj.id || ('s_' + si)),
                        name: sObj.name || ('Season ' + (si + 1)),
                        episodes: builtEps
                    });
                }
            }
        }
        if (seasons.length === 0) {
            var flatPool = (Array.isArray(playingList) && playingList.length > 0)
                ? playingList
                : ((Array.isArray(activePlaylist) && activePlaylist.length > 0) ? activePlaylist : []);
            var epsOnly = [];
            for (var fi = 0; fi < flatPool.length; fi++) {
                if (flatPool[fi] && flatPool[fi].isEpisode) {
                    epsOnly.push(flatPool[fi]);
                    if (curId && String(flatPool[fi].id || '') === curId) {
                        activeEpIdx = epsOnly.length - 1;
                    }
                }
            }
            if (epsOnly.length > 0) {
                seasons.push({ id: 'season_cur', name: 'Episodes', episodes: epsOnly });
            }
        }
        var seriesTitle = (currentItem && (currentItem.seriesName || (currentItem.parentSeries && currentItem.parentSeries.name))) ||
            (currentItem && currentItem.name ? String(currentItem.name).replace(/\s*[-•]\s*(?:S\d+|Ep).*$/i, '').trim() : 'Episodes');
        return {
            seriesTitle: seriesTitle || 'Episodes',
            seasons: seasons,
            activeSeasonIdx: activeSeasonIdx,
            activeEpIdx: activeEpIdx
        };
    }
    function renderEpisodesDrawer() {
        if (!episodesDrawerModel || !epDrawerSeasonsEl || !epDrawerListEl) { return; }
        var seasons = episodesDrawerModel.seasons || [];
        var epDefaultLabel = (typeof tr === 'function') ? tr('osd_qa_episodes', null, 'Episodes') : 'Episodes';
        if (epDrawerTitleEl) {
            epDrawerTitleEl.textContent = episodesDrawerModel.seriesTitle || epDefaultLabel;
        }
        var curSeason = seasons[episodesDrawerSeasonIdx] || seasons[0] || { name: epDefaultLabel, episodes: [] };
        if (epDrawerSubEl) {
            epDrawerSubEl.textContent = curSeason.name + ' • ' + curSeason.episodes.length + ' ' + epDefaultLabel;
        }
        epDrawerSeasonsEl.innerHTML = '';
        for (var si = 0; si < seasons.length; si++) {
            (function(sIdx) {
                var tab = document.createElement('button');
                tab.type = 'button';
                tab.className = 'ep-season-tab' + (sIdx === episodesDrawerSeasonIdx ? ' active' : '');
                tab.textContent = seasons[sIdx].name;
                tab.onclick = function() {
                    episodesDrawerSeasonIdx = sIdx;
                    episodesDrawerEpIdx = 0;
                    renderEpisodesDrawer();
                };
                epDrawerSeasonsEl.appendChild(tab);
            })(si);
        }
        epDrawerListEl.innerHTML = '';
        var eps = curSeason.episodes || [];
        if (episodesDrawerEpIdx >= eps.length) {
            episodesDrawerEpIdx = Math.max(0, eps.length - 1);
        }
        var playingId = currentPlayingItem ? String(currentPlayingItem.id || '') : '';
        for (var ei = 0; ei < eps.length; ei++) {
            (function(eIdx, epObj) {
                var isNow = playingId && String(epObj.id || '') === playingId;
                var watched = isItemWatched(epObj.id);
                var resInfo = getResumeInfo(epObj.id);
                var pct = (resInfo && resInfo.dur > 0) ? Math.min(100, Math.round((resInfo.pos / resInfo.dur) * 100)) : 0;
                var row = document.createElement('div');
                row.className = 'ep-drawer-item' + (eIdx === episodesDrawerEpIdx ? ' selected' : '') + (isNow ? ' is-playing' : '');
                var topRow = document.createElement('div');
                topRow.className = 'ep-drawer-row-top';
                var nm = document.createElement('span');
                nm.className = 'ep-drawer-name';
                nm.textContent = epObj.name || ('Episode ' + (eIdx + 1));
                topRow.appendChild(nm);
                if (isNow) {
                    var bNow = document.createElement('span');
                    bNow.className = 'ep-drawer-badge';
                    bNow.textContent = (typeof tr === 'function') ? tr('ep_badge_now', null, 'NOW PLAYING') : 'NOW PLAYING';
                    topRow.appendChild(bNow);
                } else if (watched) {
                    var bW = document.createElement('span');
                    bW.className = 'ep-drawer-badge is-watched';
                    bW.textContent = '✓ ' + ((typeof tr === 'function') ? tr('ep_badge_watched', null, 'WATCHED') : 'WATCHED');
                    topRow.appendChild(bW);
                }
                row.appendChild(topRow);
                if (pct > 0 && !isNow) {
                    var barWrap = document.createElement('div');
                    barWrap.className = 'ep-drawer-bar';
                    var barFill = document.createElement('div');
                    barFill.className = 'ep-drawer-bar-fill';
                    barFill.style.width = pct + '%';
                    barWrap.appendChild(barFill);
                    row.appendChild(barWrap);
                }
                row.onclick = function() {
                    episodesDrawerEpIdx = eIdx;
                    playSelectedDrawerEpisode();
                };
                epDrawerListEl.appendChild(row);
            })(ei, eps[ei]);
        }
        var selRow = epDrawerListEl.querySelector('.ep-drawer-item.selected');
        if (selRow && typeof selRow.scrollIntoView === 'function') {
            try { selRow.scrollIntoView({ block: 'nearest' }); } catch (eSc) {}
        }
    }
    function openEpisodesDrawer() {
        var seasonsPool = (currentPlayingItem && currentPlayingItem.parentSeries && Array.isArray(currentPlayingItem.parentSeries.seasons))
            ? currentPlayingItem.parentSeries.seasons
            : (typeof activeSeriesSeasons !== 'undefined' ? activeSeriesSeasons : []);
        var model = buildEpisodesDrawerModel(currentPlayingItem, playingEpisodeList, activeSeriesPlaylist, seasonsPool);
        if (!model.seasons || model.seasons.length === 0) {
            showToast('No episode list available for this item');
            return false;
        }
        exitOsdControlFocus();
        hideSkipIntroButton();
        episodesDrawerModel = model;
        episodesDrawerSeasonIdx = model.activeSeasonIdx;
        episodesDrawerEpIdx = model.activeEpIdx;
        episodesDrawerOpen = true;
        if (episodesDrawerEl) {
            episodesDrawerEl.classList.add('visible');
        }
        renderEpisodesDrawer();
        return true;
    }
    function closeEpisodesDrawer() {
        episodesDrawerOpen = false;
        if (episodesDrawerEl) {
            episodesDrawerEl.classList.remove('visible');
        }
    }
    function playSelectedDrawerEpisode() {
        if (!episodesDrawerModel || !episodesDrawerModel.seasons) { return; }
        var curS = episodesDrawerModel.seasons[episodesDrawerSeasonIdx];
        if (!curS || !curS.episodes || !curS.episodes[episodesDrawerEpIdx]) { return; }
        var chosenEp = curS.episodes[episodesDrawerEpIdx];
        closeEpisodesDrawer();
        playingEpisodeList = curS.episodes.slice();
        chosenEp._resumeChoiceResolved = true;
        playItem(chosenEp);
        delete chosenEp._resumeChoiceResolved;
    }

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
        if (btnOsdRestartEl) { btnOsdRestartEl.style.display = canRestart ? 'inline-block' : 'none'; }
        if (btnOsdEpisodesEl) { btnOsdEpisodesEl.style.display = hasSeriesEps ? 'inline-block' : 'none'; }
        if (btnOsdSpeedEl) {
            btnOsdSpeedEl.style.display = isVodMode ? 'inline-block' : 'none';
            btnOsdSpeedEl.textContent = '⏩ ' + ((typeof tr === 'function') ? tr('osd_qa_speed', null, 'Speed') : 'Speed') + ' ' + currentPlaybackSpeed + 'x';
        }
        if (btnOsdAspectEl) {
            var aspKey = currentAspect === 'PLAYER_DISPLAY_MODE_FULL_SCREEN' ? 'osd_aspect_fill' : (currentAspect === 'PLAYER_DISPLAY_MODE_ZOOM' ? 'osd_aspect_zoom' : 'osd_aspect_fit');
            var aspFb = currentAspect === 'PLAYER_DISPLAY_MODE_FULL_SCREEN' ? 'Fill' : (currentAspect === 'PLAYER_DISPLAY_MODE_ZOOM' ? 'Zoom' : 'Fit');
            var aspShort = (typeof tr === 'function') ? tr(aspKey, null, aspFb) : aspFb;
            btnOsdAspectEl.textContent = '📐 ' + aspShort;
        }
        if (btnOsdSleepEl) {
            btnOsdSleepEl.textContent = sleepTimerMinutes > 0 ? ('🌙 ' + sleepTimerMinutes + 'm') : ('🌙 ' + ((typeof tr === 'function') ? tr('osd_qa_sleep', null, 'Sleep') : 'Sleep'));
        }
        if (btnOsdIntroSkipEl) {
            btnOsdIntroSkipEl.style.display = isEpPlaying ? 'inline-block' : 'none';
            if (isEpPlaying) {
                btnOsdIntroSkipEl.textContent = '⏱ ' + ((typeof tr === 'function') ? tr('osd_qa_intro_sec', { sec: effSkipSec }, 'Intro: ' + effSkipSec + 's') : ('Intro: ' + effSkipSec + 's'));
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
        showOSD(formatOsdTitle(currentPlayingItem), isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? (isPaused ? 'PAUSED' : 'PLAYING') : 'LIVE'));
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
                        statusLabel: (delta > 0 ? '⏩ +' : '⏪ ') + Math.round(delta / 1000) + 's'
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
            btnApplyDiagBuffersEl.style.display = 'inline-block';
            btnApplyDiagBuffersEl.textContent = '✓ Apply (' + evObj.recommendedLiveBuffer.toUpperCase() + ' Live / ' + evObj.recommendedVodBuffer.toUpperCase() + ' VOD)';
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
        var targetId = String(targetItem.id || '');
        var targetNameLower = String(targetItem.name || '').trim().toLowerCase();
        var targetIsSeries = Boolean(targetItem.isSeries && !targetItem.isEpisode);
        var tGenres = tokenizeVodMetaList(targetItem.genre);
        var tDirectors = tokenizeVodMetaList(targetItem.director);
        var tActors = tokenizeVodMetaList(targetItem.actors || targetItem.cast);
        var tYear = Number(extractValidReleaseYear(targetItem.year || '', targetItem.name || '') || 0);
        var tCatId = String(targetItem.catId || targetItem.category_id || '');

        var genreSet = {};
        var dirSet = {};
        var actSet = {};
        var i;
        for (i = 0; i < tGenres.length; i++) genreSet[tGenres[i]] = true;
        for (i = 0; i < tDirectors.length; i++) dirSet[tDirectors[i]] = true;
        for (i = 0; i < tActors.length; i++) actSet[tActors[i]] = true;

        var seenIds = {};
        var scored = [];
        for (i = 0; i < pool.length; i++) {
            var cand = pool[i];
            if (!cand || cand.isEpisode || cand.isSeason) continue;
            var candIsSer = Boolean(cand.isSeries && !cand.isEpisode);
            if (candIsSer !== targetIsSeries) continue;
            var cId = String(cand.id || '');
            if (!cId || cId === targetId || seenIds[cId]) continue;
            if (targetNameLower && String(cand.name || '').trim().toLowerCase() === targetNameLower) continue;
            seenIds[cId] = true;

            var score = 0;
            var cGenres = tokenizeVodMetaList(cand.genre);
            for (var g = 0; g < cGenres.length; g++) {
                if (genreSet[cGenres[g]]) score += 3;
            }
            var cDirs = tokenizeVodMetaList(cand.director);
            for (var d = 0; d < cDirs.length; d++) {
                if (dirSet[cDirs[d]]) score += 4;
            }
            var cActs = tokenizeVodMetaList(cand.actors || cand.cast);
            for (var a = 0; a < cActs.length; a++) {
                if (actSet[cActs[a]]) score += 2;
            }
            if (tYear > 1900) {
                var cYear = Number(extractValidReleaseYear(cand.year || '', cand.name || '') || 0);
                if (cYear > 1900 && Math.abs(cYear - tYear) <= 4) {
                    score += 1;
                }
            }
            var cCatId = String(cand.catId || cand.category_id || '');
            if (tCatId && cCatId && cCatId === tCatId) {
                score += 1;
            }
            if (score > 0) {
                var cRating = parseFloat(String(cand.rating || '0').replace(',', '.')) || 0;
                scored.push({ item: cand, score: score, rating: cRating });
            }
        }
        scored.sort(function(a, b) {
            if (b.score !== a.score) return b.score - a.score;
            if (b.rating !== a.rating) return b.rating - a.rating;
            return 0;
        });
        var out = [];
        for (var k = 0; k < scored.length && out.length < limit; k++) {
            out.push(scored[k].item);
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
