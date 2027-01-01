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
            setUiButtonLabel(btnEpgRecEl, 'Cancel Rec [RED]');
        } else {
            btnEpgRecEl.classList.remove('scheduled');
            setUiButtonLabel(btnEpgRecEl, 'Schedule Rec [RED]');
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
                    setUiButtonLabel(playBtn, 'Watch Live Channel');
                    playBtn.classList.remove('btn-disabled-pending');
                } else {
                    setUiButtonLabel(playBtn, 'Play Clip (Pending)');
                    playBtn.classList.add('btn-disabled-pending');
                }
            } else if (isRecordingSched && !curItem.fileName) {
                setUiButtonLabel(playBtn, 'Watch Live Channel');
                playBtn.classList.remove('btn-disabled-pending');
            } else {
                setUiButtonLabel(playBtn, 'Play Clip');
                playBtn.classList.remove('btn-disabled-pending');
            }
        }
        if (usbBtn) {
            if (isPendingSched || isRecordingSched) {
                setUiButtonLabel(usbBtn, 'Export (Pending)');
                usbBtn.classList.add('btn-disabled-pending');
            } else {
                setUiButtonLabel(usbBtn, 'Export to USB');
                usbBtn.classList.remove('btn-disabled-pending');
            }
        }
        if (delBtn) {
            setUiButtonLabel(delBtn, (curItem && curItem.isScheduledJob) ? 'Cancel Schedule' : 'Delete Clip');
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
            setUiButtonLabel(btnEpgOffsetEl, 'EPG Offset: ' + (next > 0 ? ('+' + next) : next) + 'h [YELLOW]');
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
            setUiButtonLabel(btnResumeContinueEl, ((typeof tr === 'function') ? tr('resume_btn_from', null, 'Resume from') : 'Resume from') + ' ' + posLabel);
        }
        if (btnResumeRestartEl) {
            setUiButtonLabel(btnResumeRestartEl, (typeof tr === 'function') ? tr('resume_btn_restart', null, 'Start From Beginning') : 'Start From Beginning');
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
            label: ((typeof tr === 'function') ? tr('skip_intro_label', null, 'Skip Intro') : 'Skip Intro') + ' (+' + skipSec + 's' + (source === 'learned' ? ' ★' : '') + ')',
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
        showToast(((typeof tr === 'function') ? tr('skip_intro_done', null, 'Skipped Intro') : 'Skipped Intro') + ' (+' + st.skipSec + 's)');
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
        var activeTab = epDrawerSeasonsEl.querySelector('.ep-season-tab.active');
        if (activeTab) {
            var tabLeft = activeTab.offsetLeft;
            var tabRight = tabLeft + activeTab.offsetWidth;
            var sLeft = epDrawerSeasonsEl.scrollLeft;
            var sRight = sLeft + epDrawerSeasonsEl.clientWidth;
            if (tabLeft < sLeft) {
                epDrawerSeasonsEl.scrollLeft = Math.max(0, tabLeft - 8);
            } else if (tabRight > sRight) {
                epDrawerSeasonsEl.scrollLeft = tabRight - epDrawerSeasonsEl.clientWidth + 8;
            }
        }
        var selRow = epDrawerListEl.querySelector('.ep-drawer-item.selected');
        if (selRow) {
            var rowTop = selRow.offsetTop;
            var rowBottom = rowTop + selRow.offsetHeight;
            var viewTop = epDrawerListEl.scrollTop;
            var viewBottom = viewTop + epDrawerListEl.clientHeight;
            if (rowTop < viewTop) {
                epDrawerListEl.scrollTop = Math.max(0, rowTop - 6);
            } else if (rowBottom > viewBottom) {
                epDrawerListEl.scrollTop = rowBottom - epDrawerListEl.clientHeight + 6;
            }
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
