'use strict';
    var multiViewOpen = false;
    var multiViewLayout = '2x2';
    var multiViewFocusIdx = 0;
    var multiViewFocusArea = 'grid';
    var multiViewToolbarIdx = 0;
    var multiViewAudioIdx = 0;
    var multiViewSlots = [null, null, null, null];
    var multiViewShakaPlayers = [null, null, null, null];
    var multiViewTileTimers = [null, null, null, null];
    var multiViewTileGen = [0, 0, 0, 0];
    var multiViewTileTeardownPromises = [Promise.resolve(), Promise.resolve(), Promise.resolve(), Promise.resolve()];
    var multiViewPickerOpen = false;
    var multiViewPickerFocusArea = 'list';
    var multiViewPickerFocusIdx = 0;
    var multiViewPickerItems = [];
    var multiViewPickerRows = [];

    var customGroupsOpen = false;
    var customGroupsSelIdx = 0;
    var channelEditorOpen = false;
    var channelEditorTab = 'channel';
    var channelEditorTargetCh = null;
    var channelEditorTargetCat = null;

    var keymapModalOpen = false;
    var keymapActiveTab = 'player';
    var keymapFocusIdx = 0;
    var keymapFocusArea = 'rows';
    var keymapActionIdx = 1;

    var audioSyncDelayMs = Number(localStorage.getItem('cfg_audio_delay_ms')) || 0;
    var audioDelayCtx = null;
    var audioDelayNode = null;
    var audioDelaySourceBound = null;

    var liveTimeshiftActive = false;
    var liveTimeshiftPaused = false;
    var liveTimeshiftOffsetSec = 0;
    var liveTimeshiftBufferedSec = 0;
    var liveTimeshiftPollTimer = null;

    var profileLiveCatalogCache = {};

    function clonePlainObjEs5(src, extra) {
        var out = {};
        if (src && typeof src === 'object') {
            var ks = Object.keys(src);
            for (var i = 0; i < ks.length; i++) {
                out[ks[i]] = src[ks[i]];
            }
        }
        if (extra && typeof extra === 'object') {
            var ek = Object.keys(extra);
            for (var j = 0; j < ek.length; j++) {
                out[ek[j]] = extra[ek[j]];
            }
        }
        return out;
    }

    // --- 2. Custom Channel Groups / Folders ---
    function loadCustomGroups() {
        var list = safeGetJson('cfg_custom_groups', []);
        return Array.isArray(list) ? list : [];
    }
    function saveCustomGroups(list) {
        safeSetStorage('cfg_custom_groups', JSON.stringify(Array.isArray(list) ? list : []));
        catsFilterMemo = null;
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
    }
    function createCustomGroup(rawName) {
        var clean = String(rawName || '').trim().slice(0, 48);
        if (!clean) {
            return null;
        }
        var groups = loadCustomGroups();
        var grp = {
            id: 'grp_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            name: clean,
            channelIds: []
        };
        groups.push(grp);
        saveCustomGroups(groups);
        return grp;
    }
    function renameCustomGroup(grpId, newName) {
        var clean = String(newName || '').trim().slice(0, 48);
        if (!clean) {
            return false;
        }
        var groups = loadCustomGroups();
        for (var i = 0; i < groups.length; i++) {
            if (groups[i] && groups[i].id === grpId) {
                groups[i].name = clean;
                saveCustomGroups(groups);
                return true;
            }
        }
        return false;
    }
    function deleteCustomGroup(grpId) {
        var groups = loadCustomGroups();
        var kept = [];
        for (var i = 0; i < groups.length; i++) {
            if (groups[i] && groups[i].id !== grpId) {
                kept.push(groups[i]);
            }
        }
        saveCustomGroups(kept);
        return kept.length !== groups.length;
    }
    function toggleChannelInCustomGroup(grpId, chObj) {
        if (!chObj || chObj.id === undefined || chObj.id === null) {
            return false;
        }
        var chKey = String(chObj.id);
        var groups = loadCustomGroups();
        for (var i = 0; i < groups.length; i++) {
            if (groups[i] && groups[i].id === grpId) {
                if (!Array.isArray(groups[i].channelIds)) {
                    groups[i].channelIds = [];
                }
                var idx = groups[i].channelIds.indexOf(chKey);
                if (idx === -1) {
                    groups[i].channelIds.push(chKey);
                    saveCustomGroups(groups);
                    return true;
                }
                groups[i].channelIds.splice(idx, 1);
                saveCustomGroups(groups);
                return false;
            }
        }
        return false;
    }
    function getCustomGroupCategoryEntries() {
        var groups = loadCustomGroups();
        var out = [];
        for (var i = 0; i < groups.length; i++) {
            var g = groups[i];
            if (!g || !g.id || !g.name) {
                continue;
            }
            var cnt = Array.isArray(g.channelIds) ? g.channelIds.length : 0;
            out.push({
                id: 'cg_' + g.id,
                customGroupId: g.id,
                isCustomGroup: true,
                title: '📁 ' + g.name + ' (' + cnt + ')',
                censored: false
            });
        }
        return out;
    }
    function getChannelsForCustomGroup(grpId) {
        var groups = loadCustomGroups();
        var target = null;
        for (var i = 0; i < groups.length; i++) {
            if (groups[i] && groups[i].id === grpId) {
                target = groups[i];
                break;
            }
        }
        if (!target || !Array.isArray(target.channelIds) || target.channelIds.length === 0) {
            return [];
        }
        var out = [];
        for (var j = 0; j < target.channelIds.length; j++) {
            var cid = String(target.channelIds[j]);
            var found = channelByIdMap[cid];
            if (!found) {
                for (var k = 0; k < allChannels.length; k++) {
                    if (allChannels[k] && String(allChannels[k].id) === cid) {
                        found = allChannels[k];
                        break;
                    }
                }
            }
            if (found) {
                out.push(found);
            }
        }
        return out;
    }
    var customGroupsFocusArea = 'list';
    var customGroupsCreateCol = 1;
    var customGroupsRowFocusDel = false;
    function syncCustomGroupsFocusVisuals() {
        var btnClose = document.getElementById('btn-cg-close');
        var inpName = document.getElementById('inp-cg-name');
        var btnCreate = document.getElementById('btn-cg-create');
        if (btnClose) { btnClose.classList.toggle('focused', customGroupsFocusArea === 'close'); }
        if (inpName) { inpName.classList.toggle('focused', customGroupsFocusArea === 'create' && customGroupsCreateCol === 0); }
        if (btnCreate) { btnCreate.classList.toggle('focused', customGroupsFocusArea === 'create' && customGroupsCreateCol === 1); }
        var listEl = document.getElementById('cg-groups-list');
        if (listEl) {
            var rows = listEl.querySelectorAll('.cg-row');
            for (var r = 0; r < rows.length; r++) {
                var isRow = (customGroupsFocusArea === 'list' && r === customGroupsSelIdx);
                rows[r].classList.toggle('focused', isRow && !customGroupsRowFocusDel);
                var delBtn = rows[r].querySelector('.cg-mini-btn.danger');
                if (delBtn) {
                    delBtn.classList.toggle('focused', isRow && customGroupsRowFocusDel);
                }
            }
        }
    }
    function openCustomGroupsModal() {
        customGroupsOpen = true;
        customGroupsSelIdx = 0;
        customGroupsRowFocusDel = false;
        customGroupsCreateCol = 1;
        var groups = loadCustomGroups();
        customGroupsFocusArea = groups.length > 0 ? 'list' : 'create';
        var modal = document.getElementById('custom-groups-modal');
        if (modal) {
            modal.classList.add('visible');
        }
        renderCustomGroupsModal();
        syncCustomGroupsFocusVisuals();
    }
    function closeCustomGroupsModal() {
        customGroupsOpen = false;
        var inp = document.getElementById('inp-cg-name');
        if (inp && document.activeElement === inp && typeof inp.blur === 'function') {
            inp.blur();
        }
        var modal = document.getElementById('custom-groups-modal');
        if (modal) {
            modal.classList.remove('visible');
        }
        applyColumnFilters();
        renderCats();
    }
    function renderCustomGroupsModal() {
        var groups = loadCustomGroups();
        var listEl = document.getElementById('cg-groups-list');
        var assignEl = document.getElementById('cg-assign-list');
        var chChipEl = document.getElementById('cg-assign-channel-label');
        var selCh = (getActiveContentModeId() === 'live' && currentItems[itemIdx]) ? currentItems[itemIdx] : currentPlayingItem;
        if (customGroupsSelIdx >= groups.length) {
            customGroupsSelIdx = Math.max(0, groups.length - 1);
        }
        if (groups.length === 0 && customGroupsFocusArea === 'list') {
            customGroupsFocusArea = 'create';
            customGroupsCreateCol = 1;
            customGroupsRowFocusDel = false;
        }
        if (chChipEl) {
            chChipEl.textContent = selCh ? ('Channel: ' + selCh.name) : 'Select a Live TV channel to assign';
        }
        if (listEl) {
            var prevCgScroll = listEl.scrollTop || 0;
            listEl.innerHTML = '';
            var selCgRowEl = null;
            if (groups.length === 0) {
                var emptyDiv = document.createElement('div');
                emptyDiv.className = 'cg-row';
                emptyDiv.textContent = 'No custom groups yet. Create one above.';
                listEl.appendChild(emptyDiv);
            } else {
                for (var i = 0; i < groups.length; i++) {
                    (function(grp, idx) {
                        var row = document.createElement('div');
                        row.className = 'cg-row' + (idx === customGroupsSelIdx ? ' selected' : '');
                        var lbl = document.createElement('span');
                        lbl.textContent = grp.name + ' (' + (Array.isArray(grp.channelIds) ? grp.channelIds.length : 0) + ')';
                        var acts = document.createElement('div');
                        acts.className = 'cg-row-actions';
                        var delBtn = document.createElement('button');
                        delBtn.type = 'button';
                        delBtn.className = 'cg-mini-btn danger';
                        delBtn.textContent = 'Delete';
                        delBtn.onclick = function(ev) {
                            ev.stopPropagation();
                            deleteCustomGroup(grp.id);
                            renderCustomGroupsModal();
                            showToast('Deleted group "' + grp.name + '"');
                        };
                        acts.appendChild(delBtn);
                        row.appendChild(lbl);
                        row.appendChild(acts);
                        row.onclick = function() {
                            customGroupsSelIdx = idx;
                            customGroupsFocusArea = 'list';
                            customGroupsRowFocusDel = false;
                            if (selCh) {
                                var added = toggleChannelInCustomGroup(grp.id, selCh);
                                showToast((added ? 'Added to ' : 'Removed from ') + grp.name);
                            }
                            renderCustomGroupsModal();
                        };
                        listEl.appendChild(row);
                        if (idx === customGroupsSelIdx) {
                            selCgRowEl = row;
                        }
                    })(groups[i], i);
                }
                listEl.scrollTop = prevCgScroll;
                if (selCgRowEl) {
                    scrollContainerToElementSafe(listEl, selCgRowEl, {
                        pinTop: customGroupsSelIdx === 0,
                        pinBottom: customGroupsSelIdx >= groups.length - 1,
                        topPad: 12,
                        bottomPad: 16
                    });
                }
            }
        }
        if (assignEl) {
            assignEl.innerHTML = '';
            if (!selCh) {
                var noCh = document.createElement('div');
                noCh.className = 'cg-row';
                noCh.textContent = 'Highlight a Live TV channel first.';
                assignEl.appendChild(noCh);
            } else if (groups.length === 0) {
                var noG = document.createElement('div');
                noG.className = 'cg-row';
                noG.textContent = 'Create a group on the left to assign channels.';
                assignEl.appendChild(noG);
            } else {
                var selChId = String(selCh.id);
                for (var g = 0; g < groups.length; g++) {
                    (function(grp) {
                        var isIn = Array.isArray(grp.channelIds) && grp.channelIds.indexOf(selChId) !== -1;
                        var aRow = document.createElement('div');
                        aRow.className = 'cg-row' + (isIn ? ' selected' : '');
                        var txt = document.createElement('span');
                        txt.textContent = (isIn ? '[✓] ' : '[ ] ') + grp.name;
                        aRow.appendChild(txt);
                        aRow.onclick = function() {
                            var added = toggleChannelInCustomGroup(grp.id, selCh);
                            renderCustomGroupsModal();
                            showToast((added ? 'Added "' : 'Removed "') + selCh.name + (added ? '" to ' : '" from ') + grp.name);
                        };
                        assignEl.appendChild(aRow);
                    })(groups[g]);
                }
            }
        }
        syncCustomGroupsFocusVisuals();
    }
    function handleCustomGroupsKeydown(e, k) {
        if (k.isBack) {
            e.preventDefault();
            if (k.isInputFocused && document.activeElement && document.activeElement.blur) {
                document.activeElement.blur();
            } else {
                closeCustomGroupsModal();
            }
            return true;
        }
        if (k.isInputFocused) {
            var inp = document.getElementById('inp-cg-name');
            if (k.isDown || k.isUp || k.isImeDone) {
                e.preventDefault();
                if (inp && typeof inp.blur === 'function') { inp.blur(); }
                if (k.isUp) {
                    customGroupsFocusArea = 'close';
                } else if (k.isDown) {
                    var grpsDn = loadCustomGroups();
                    if (grpsDn.length > 0) {
                        customGroupsFocusArea = 'list';
                        customGroupsRowFocusDel = false;
                    } else {
                        customGroupsFocusArea = 'create';
                        customGroupsCreateCol = 1;
                    }
                }
                syncCustomGroupsFocusVisuals();
                return true;
            }
            if (k.isEnter) {
                e.preventDefault();
                if (inp && inp.value.trim()) {
                    var created = createCustomGroup(inp.value);
                    inp.value = '';
                    if (inp.blur) { inp.blur(); }
                    if (created) {
                        showToast('Created group: ' + created.name);
                        customGroupsFocusArea = 'list';
                        customGroupsSelIdx = Math.max(0, loadCustomGroups().length - 1);
                        renderCustomGroupsModal();
                    }
                }
                return true;
            }
            return false;
        }
        e.preventDefault();
        var groups = loadCustomGroups();
        if (customGroupsFocusArea === 'close') {
            if (k.isDown) {
                customGroupsFocusArea = 'create';
                syncCustomGroupsFocusVisuals();
            } else if (k.isEnter) {
                closeCustomGroupsModal();
            }
            return true;
        }
        if (customGroupsFocusArea === 'create') {
            if (k.isLeft) {
                customGroupsCreateCol = 0;
                syncCustomGroupsFocusVisuals();
            } else if (k.isRight) {
                customGroupsCreateCol = 1;
                syncCustomGroupsFocusVisuals();
            } else if (k.isUp) {
                customGroupsFocusArea = 'close';
                syncCustomGroupsFocusVisuals();
            } else if (k.isDown && groups.length > 0) {
                customGroupsFocusArea = 'list';
                customGroupsRowFocusDel = false;
                syncCustomGroupsFocusVisuals();
            } else if (k.isEnter) {
                if (customGroupsCreateCol === 0) {
                    var cInp = document.getElementById('inp-cg-name');
                    if (cInp && typeof cInp.focus === 'function') { cInp.focus(); }
                } else {
                    var cBtn = document.getElementById('btn-cg-create');
                    if (cBtn && typeof cBtn.click === 'function') { cBtn.click(); }
                }
            }
            return true;
        }
        if (groups.length === 0) {
            customGroupsFocusArea = 'create';
            syncCustomGroupsFocusVisuals();
            return true;
        }
        if (k.isUp) {
            if (customGroupsSelIdx > 0) {
                customGroupsSelIdx--;
                customGroupsRowFocusDel = false;
                renderCustomGroupsModal();
            } else {
                customGroupsFocusArea = 'create';
                customGroupsRowFocusDel = false;
                syncCustomGroupsFocusVisuals();
            }
            return true;
        }
        if (k.isDown) {
            customGroupsSelIdx = (customGroupsSelIdx + 1) % groups.length;
            customGroupsRowFocusDel = false;
            renderCustomGroupsModal();
            return true;
        }
        if (k.isRight) {
            customGroupsRowFocusDel = true;
            syncCustomGroupsFocusVisuals();
            return true;
        }
        if (k.isLeft) {
            customGroupsRowFocusDel = false;
            syncCustomGroupsFocusVisuals();
            return true;
        }
        if (k.isEnter && groups[customGroupsSelIdx]) {
            var targetGrp = groups[customGroupsSelIdx];
            if (customGroupsRowFocusDel) {
                deleteCustomGroup(targetGrp.id);
                customGroupsRowFocusDel = false;
                showToast('Deleted group "' + targetGrp.name + '"');
                renderCustomGroupsModal();
            } else {
                var selCh = (getActiveContentModeId() === 'live' && currentItems[itemIdx]) ? currentItems[itemIdx] : currentPlayingItem;
                if (selCh) {
                    var added = toggleChannelInCustomGroup(targetGrp.id, selCh);
                    showToast((added ? 'Added to ' : 'Removed from ') + targetGrp.name);
                    renderCustomGroupsModal();
                }
            }
            return true;
        }
        return true;
    }

    // --- 3 & 5 & 10. Channel & Group Editor (Rename, Number, Logo Priority, Manual EPG, Per-Channel Offset & Stream Overrides) ---
    var channelOverridesCache = null;
    var groupOverridesCache = null;
    function loadChannelOverrides() {
        if (channelOverridesCache !== null) {
            return channelOverridesCache;
        }
        var map = safeGetJson('cfg_channel_overrides', {});
        channelOverridesCache = (map && typeof map === 'object') ? map : {};
        return channelOverridesCache;
    }
    function getChannelOverrideKey(chObj) {
        if (!chObj) {
            return '';
        }
        return String(chObj.id || chObj.origName || chObj.name || '');
    }
    function getChannelOverride(chObj, cachedMap) {
        var key = getChannelOverrideKey(chObj);
        if (!key) {
            return null;
        }
        var map = cachedMap || loadChannelOverrides();
        return map[key] || null;
    }
    function saveChannelOverride(chObj, ovr) {
        var key = getChannelOverrideKey(chObj);
        if (!key) {
            return false;
        }
        var map = loadChannelOverrides();
        var cleanLogo = String(ovr.customLogo || '').trim();
        if (cleanLogo && !/^https?:\/\//i.test(cleanLogo)) {
            cleanLogo = '';
        }
        map[key] = {
            customName: String(ovr.customName || '').trim().slice(0, 80),
            customNum: String(ovr.customNum || '').trim().slice(0, 6),
            customLogo: cleanLogo,
            epgIdOverride: String(ovr.epgIdOverride || '').trim().slice(0, 120),
            epgOffsetOverride: (ovr.epgOffsetOverride === '' || ovr.epgOffsetOverride === undefined || ovr.epgOffsetOverride === null) ? '' : String(ovr.epgOffsetOverride),
            userAgent: sanitizeHeaderString(ovr.userAgent || ''),
            httpReferer: sanitizeHeaderString(ovr.httpReferer || ''),
            catchupType: String(ovr.catchupType || 'auto')
        };
        channelOverridesCache = map;
        safeSetStorage('cfg_channel_overrides', JSON.stringify(map));
        applyChannelOverrideToObj(chObj);
        return true;
    }
    function resetChannelOverride(chObj) {
        var key = getChannelOverrideKey(chObj);
        if (!key) {
            return;
        }
        var map = loadChannelOverrides();
        delete map[key];
        channelOverridesCache = map;
        safeSetStorage('cfg_channel_overrides', JSON.stringify(map));
        if (chObj.origName) {
            chObj.name = chObj.origName;
            delete chObj._nameLower;
            delete chObj._qName;
            delete chObj._qNameSrc;
        }
        if (chObj.origNum !== undefined) {
            chObj.num = chObj.origNum;
        }
        if (chObj.origLogo !== undefined) {
            chObj.logo = chObj.origLogo;
        }
        chObj._xmltvResolvedKey = undefined;
    }
    function resolveEffectiveChannelLogo(chObj, xmltvCatalog, cachedOvr, cachedPref) {
        if (!chObj) {
            return '';
        }
        var ovr = (cachedOvr !== undefined) ? cachedOvr : getChannelOverride(chObj);
        if (ovr && ovr.customLogo && /^https?:\/\//i.test(ovr.customLogo)) {
            return ovr.customLogo;
        }
        var pref = cachedPref || localStorage.getItem('cfg_logo_priority') || 'playlist';
        var plLogo = String(chObj.origLogo !== undefined ? chObj.origLogo : (chObj.logo || '')).trim();
        var epgLogo = '';
        var cat = (xmltvCatalog !== undefined) ? xmltvCatalog : (api && typeof api.getLoadedXmltvCatalogSync === 'function' ? api.getLoadedXmltvCatalogSync() : null);
        if (cat && cat.channelsById) {
            var k = chObj._xmltvResolvedKey || (ovr && ovr.epgIdOverride) || chObj.epgChannelId || '';
            if (k && cat.channelsById[k] && cat.channelsById[k].icon) {
                epgLogo = cat.channelsById[k].icon;
            }
        }
        if (pref === 'epg') {
            return epgLogo || plLogo;
        }
        return plLogo || epgLogo;
    }
    function applyChannelOverrideToObj(chObj, cachedMap, cachedPref, cachedXmltv) {
        if (!chObj) {
            return;
        }
        if (chObj.origName === undefined) {
            chObj.origName = String(chObj.name || '');
        }
        if (chObj.origNum === undefined) {
            chObj.origNum = chObj.num;
        }
        if (chObj.origLogo === undefined) {
            chObj.origLogo = chObj.logo || '';
        }
        var ovr = getChannelOverride(chObj, cachedMap);
        if (ovr) {
            chObj.name = ovr.customName ? ovr.customName : chObj.origName;
            delete chObj._nameLower;
            delete chObj._qName;
            delete chObj._qNameSrc;
            if (ovr.customNum) {
                chObj.num = ovr.customNum;
            } else {
                chObj.num = chObj.origNum;
            }
            chObj._xmltvResolvedKey = undefined;
        }
        chObj.logo = resolveEffectiveChannelLogo(chObj, cachedXmltv, ovr, cachedPref);
    }
    function applyAllChannelOverridesToList(list) {
        if (!Array.isArray(list) || list.length === 0) {
            return;
        }
        var map = loadChannelOverrides();
        var hasOverrides = Object.keys(map).length > 0;
        var pref = localStorage.getItem('cfg_logo_priority') || 'playlist';
        var xmltvCat = (api && typeof api.getLoadedXmltvCatalogSync === 'function') ? api.getLoadedXmltvCatalogSync() : null;
        var hasXmltvIcons = Boolean(xmltvCat && xmltvCat.channelsById);
        if (!hasOverrides && pref !== 'epg' && !hasXmltvIcons) {
            return;
        }
        for (var i = 0; i < list.length; i++) {
            if (list[i]) {
                applyChannelOverrideToObj(list[i], map, pref, xmltvCat);
            }
        }
    }
    function getChannelEpgOffsetDeltaSec(chObj) {
        var ovr = getChannelOverride(chObj);
        if (!ovr || ovr.epgOffsetOverride === '' || ovr.epgOffsetOverride === undefined) {
            return 0;
        }
        var hrs = Number(ovr.epgOffsetOverride);
        if (isNaN(hrs)) {
            return 0;
        }
        return Math.round(hrs * 3600);
    }
    function loadGroupOverrides() {
        if (groupOverridesCache !== null) {
            return groupOverridesCache;
        }
        var obj = safeGetJson('cfg_group_overrides', {});
        groupOverridesCache = (obj && typeof obj === 'object') ? obj : {};
        return groupOverridesCache;
    }
    function applyGroupOverrideToCat(catObj) {
        if (!catObj || catObj.isCustomGroup) {
            return;
        }
        if (catObj.origTitle === undefined) {
            catObj.origTitle = String(catObj.title || '');
        }
        var map = loadGroupOverrides();
        var ovrName = map[String(catObj.id)];
        catObj.title = ovrName ? ovrName : catObj.origTitle;
    }
    function saveGroupOverrideName(catId, newTitle) {
        var map = loadGroupOverrides();
        var clean = String(newTitle || '').trim().slice(0, 64);
        if (clean) {
            map[String(catId)] = clean;
        } else {
            delete map[String(catId)];
        }
        groupOverridesCache = map;
        safeSetStorage('cfg_group_overrides', JSON.stringify(map));
        catsFilterMemo = null;
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
    }
    function loadGroupOrder(modeId) {
        if (!loadGroupOrder._cache) {
            var rawOrd = safeGetJson('cfg_group_order', {});
            loadGroupOrder._cache = (rawOrd && typeof rawOrd === 'object' && !Array.isArray(rawOrd)) ? rawOrd : {};
        }
        var key = modeId || 'live';
        return Array.isArray(loadGroupOrder._cache[key]) ? loadGroupOrder._cache[key] : [];
    }
    function saveGroupOrder(modeId, orderIds) {
        if (!loadGroupOrder._cache) {
            loadGroupOrder(modeId);
        }
        loadGroupOrder._cache[modeId || 'live'] = Array.isArray(orderIds) ? orderIds.slice() : [];
        safeSetStorage('cfg_group_order', JSON.stringify(loadGroupOrder._cache));
        catsFilterMemo = null;
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
    }
    function sortCategoriesByCustomOrder(catArr, modeId) {
        var ord = loadGroupOrder(modeId || 'live');
        if (!ord || ord.length === 0 || !Array.isArray(catArr) || catArr.length <= 1) {
            return catArr;
        }
        var rankMap = {};
        for (var i = 0; i < ord.length; i++) {
            rankMap[String(ord[i])] = i;
        }
        return catArr.slice().sort(function(a, b) {
            var ra = rankMap.hasOwnProperty(String(a.id)) ? rankMap[String(a.id)] : 999999;
            var rb = rankMap.hasOwnProperty(String(b.id)) ? rankMap[String(b.id)] : 999999;
            return ra - rb;
        });
    }
    function moveCategoryOrder(catId, delta) {
        var modeId = getActiveContentModeId();
        var ids = [];
        for (var i = 0; i < currentCats.length; i++) {
            var c = currentCats[i];
            if (!c || c.isCustomGroup) continue;
            var cid = String(c.id);
            if (cid === '*' || cid === 'new' || cid === 'cont' || cid === 'fav' || cid === 'rec') continue;
            ids.push(cid);
        }
        var curIdx = ids.indexOf(String(catId));
        if (curIdx === -1) {
            return false;
        }
        var nextIdx = Math.max(0, Math.min(ids.length - 1, curIdx + delta));
        if (nextIdx === curIdx) {
            return false;
        }
        var moved = ids.splice(curIdx, 1)[0];
        ids.splice(nextIdx, 0, moved);
        saveGroupOrder(modeId, ids);
        applyColumnFilters();
        renderCats();
        return true;
    }
    function collectAllXmltvChannelEntries(queryText) {
        var cat = (api && typeof api.getLoadedXmltvCatalogSync === 'function') ? api.getLoadedXmltvCatalogSync() : null;
        if (!cat || !cat.channelsById) {
            return [];
        }
        var q = String(queryText || '').toLowerCase().trim();
        var ids = Object.keys(cat.channelsById);
        var out = [];
        for (var i = 0; i < ids.length && out.length < 60; i++) {
            var cid = ids[i];
            var entry = cat.channelsById[cid] || {};
            var dName = (Array.isArray(entry.displayNames) && entry.displayNames[0]) ? entry.displayNames[0] : cid;
            if (q && cid.toLowerCase().indexOf(q) === -1 && dName.toLowerCase().indexOf(q) === -1) {
                continue;
            }
            out.push({ id: cid, label: dName + ' (' + cid + ')' });
        }
        return out;
    }
    function renderChannelEditorEpgCandidates() {
        var box = document.getElementById('ce-epg-candidates');
        var qEl = document.getElementById('inp-ce-epg-search');
        if (!box) {
            return;
        }
        var results = collectAllXmltvChannelEntries(qEl ? qEl.value : '');
        box.innerHTML = '';
        if (results.length === 0) {
            ceEpgCandCount = 0;
            ceEpgIdx = 0;
            var empty = document.createElement('div');
            empty.className = 'cg-row';
            empty.textContent = 'No matching XMLTV IDs loaded. Configure an XMLTV URL in Settings or type an EPG ID manually.';
            box.appendChild(empty);
            return;
        }
        ceEpgCandCount = results.length;
        if (ceEpgIdx >= ceEpgCandCount) {
            ceEpgIdx = Math.max(0, ceEpgCandCount - 1);
        }
        for (var i = 0; i < results.length; i++) {
            (function(item, rowIdx) {
                var row = document.createElement('div');
                row.className = 'cg-row ce-epg-row';
                row.textContent = item.label;
                row.setAttribute('data-epg-id', item.id);
                row.onclick = function() {
                    ceEpgIdx = rowIdx;
                    var idInp = document.getElementById('inp-ce-epg-id');
                    if (idInp) {
                        idInp.value = item.id;
                    }
                    updateChannelEditorFocusVisuals();
                    showToast('Assigned EPG ID: ' + item.id);
                };
                box.appendChild(row);
            })(results[i], i);
        }
        updateChannelEditorFocusVisuals();
    }
    var ceFocusRow = 0;
    var ceFocusCol = 0;
    var ceEpgIdx = 0;
    var ceEpgCandCount = 0;
    function buildChannelEditorFocusGrid() {
        var gid = function(id) { return document.getElementById(id); };
        var rows = [
            [gid('btn-ce-tab-channel'), gid('btn-ce-tab-group')].filter(Boolean)
        ];
        if (channelEditorTab === 'group') {
            rows.push([gid('inp-ce-group-name')].filter(Boolean));
            rows.push([
                gid('btn-ce-group-save'),
                gid('btn-ce-group-up'),
                gid('btn-ce-group-down'),
                gid('btn-ce-group-reset'),
                gid('btn-ce-group-close')
            ].filter(Boolean));
            var scanDeadBtn = gid('btn-ce-scan-dead');
            var scanStopBtn = gid('btn-ce-scan-stop');
            var activeScanBtn = (scanStopBtn && scanStopBtn.style.display !== 'none') ? scanStopBtn : scanDeadBtn;
            if (activeScanBtn) {
                rows.push([activeScanBtn]);
            }
        } else {
            rows.push([gid('inp-ce-name'), gid('inp-ce-num')].filter(Boolean));
            rows.push([gid('inp-ce-logo')].filter(Boolean));
            rows.push([gid('inp-ce-epg-id'), gid('sel-ce-epg-offset')].filter(Boolean));
            rows.push([gid('inp-ce-ua'), gid('sel-ce-catchup')].filter(Boolean));
            rows.push([gid('inp-ce-referer')].filter(Boolean));
            rows.push([gid('inp-ce-epg-search')].filter(Boolean));
            var candBox = gid('ce-epg-candidates');
            if (candBox && ceEpgCandCount > 0) {
                rows.push([candBox]);
            }
            rows.push([gid('btn-ce-save'), gid('btn-ce-reset'), gid('btn-ce-close')].filter(Boolean));
        }
        return rows.filter(function(r) { return r.length > 0; });
    }
    function updateChannelEditorFocusVisuals() {
        var modal = document.getElementById('channel-editor-modal');
        if (!modal) { return; }
        var prev = modal.querySelectorAll('.focused');
        for (var i = 0; i < prev.length; i++) {
            prev[i].classList.remove('focused');
        }
        var grid = buildChannelEditorFocusGrid();
        if (grid.length === 0) { return; }
        if (ceFocusRow < 0) { ceFocusRow = 0; }
        if (ceFocusRow >= grid.length) { ceFocusRow = grid.length - 1; }
        var rowArr = grid[ceFocusRow];
        if (ceFocusCol < 0) { ceFocusCol = 0; }
        if (ceFocusCol >= rowArr.length) { ceFocusCol = rowArr.length - 1; }
        var targetEl = rowArr[ceFocusCol];
        if (!targetEl) { return; }
        if (targetEl.id === 'ce-epg-candidates') {
            var candRows = targetEl.querySelectorAll('.ce-epg-row');
            if (candRows.length > 0) {
                if (ceEpgIdx < 0) { ceEpgIdx = 0; }
                if (ceEpgIdx >= candRows.length) { ceEpgIdx = candRows.length - 1; }
                candRows[ceEpgIdx].classList.add('focused');
                if (typeof candRows[ceEpgIdx].scrollIntoView === 'function') {
                    try { candRows[ceEpgIdx].scrollIntoView({ block: 'nearest' }); } catch (eSc) {}
                }
            }
        } else {
            targetEl.classList.add('focused');
            if (typeof targetEl.scrollIntoView === 'function') {
                try { targetEl.scrollIntoView({ block: 'nearest' }); } catch (eSc2) {}
            }
        }
    }
    function switchChannelEditorTab(tab) {
        channelEditorTab = (tab === 'group') ? 'group' : 'channel';
        var pCh = document.getElementById('ce-panel-channel');
        var pGr = document.getElementById('ce-panel-group');
        var bCh = document.getElementById('btn-ce-tab-channel');
        var bGr = document.getElementById('btn-ce-tab-group');
        if (pCh) pCh.style.display = (channelEditorTab === 'channel') ? '' : 'none';
        if (pGr) pGr.style.display = (channelEditorTab === 'group') ? '' : 'none';
        if (bCh) bCh.classList.toggle('btn-primary', channelEditorTab === 'channel');
        if (bGr) bGr.classList.toggle('btn-primary', channelEditorTab === 'group');
        if (channelEditorOpen) {
            ceFocusRow = 0;
            ceFocusCol = channelEditorTab === 'group' ? 1 : 0;
            updateChannelEditorFocusVisuals();
        }
    }
    function openChannelEditorModal(tab) {
        channelEditorTargetCh = (getActiveContentModeId() === 'live' && currentItems[itemIdx]) ? currentItems[itemIdx] : currentPlayingItem;
        channelEditorTargetCat = currentCats[catIdx] || null;
        channelEditorOpen = true;
        ceFocusRow = 0;
        ceFocusCol = 0;
        ceEpgIdx = 0;
        var modal = document.getElementById('channel-editor-modal');
        if (modal) {
            modal.classList.add('visible');
        }
        switchChannelEditorTab(tab || 'channel');
        var ch = channelEditorTargetCh;
        var ovr = ch ? (getChannelOverride(ch) || {}) : {};
        var setVal = function(id, val) {
            var el = document.getElementById(id);
            if (el) el.value = val;
        };
        setVal('inp-ce-name', ovr.customName || (ch ? (ch.origName || ch.name || '') : ''));
        setVal('inp-ce-num', ovr.customNum || (ch && ch.num ? String(ch.num) : ''));
        setVal('inp-ce-logo', ovr.customLogo || '');
        setVal('inp-ce-epg-id', ovr.epgIdOverride || (ch ? String(ch.epgChannelId || '') : ''));
        setVal('sel-ce-epg-offset', ovr.epgOffsetOverride !== undefined ? String(ovr.epgOffsetOverride) : '');
        setVal('inp-ce-ua', ovr.userAgent || '');
        setVal('inp-ce-referer', ovr.httpReferer || '');
        setVal('sel-ce-catchup', ovr.catchupType || 'auto');
        var gLbl = document.getElementById('ce-group-active-label');
        if (gLbl) {
            gLbl.textContent = 'Selected Category: ' + (channelEditorTargetCat ? channelEditorTargetCat.title : 'None');
        }
        setVal('inp-ce-group-name', channelEditorTargetCat ? String(channelEditorTargetCat.title || '') : '');
        renderChannelEditorEpgCandidates();
        updateChannelEditorFocusVisuals();
    }
    function closeChannelEditorModal() {
        channelEditorOpen = false;
        var ae = document.activeElement;
        if (ae && ae.blur) {
            try { ae.blur(); } catch (eB) {}
        }
        var modal = document.getElementById('channel-editor-modal');
        if (modal) {
            modal.classList.remove('visible');
        }
        applyColumnFilters();
        renderCats();
        renderItems();
        updatePreviewPanel();
    }
    function handleChannelEditorKeydown(e, k) {
        if (k.isBack) {
            e.preventDefault();
            if (k.isInputFocused && document.activeElement && document.activeElement.blur) {
                document.activeElement.blur();
            } else {
                closeChannelEditorModal();
            }
            return true;
        }
        var grid = buildChannelEditorFocusGrid();
        if (grid.length === 0) {
            return true;
        }
        if (k.isInputFocused) {
            var activeInp = document.activeElement;
            if (k.isUp || k.isDown || k.isImeDone) {
                e.preventDefault();
                if (activeInp && activeInp.blur) { activeInp.blur(); }
                if (k.isUp) {
                    ceFocusRow = Math.max(0, ceFocusRow - 1);
                } else if (k.isDown) {
                    ceFocusRow = Math.min(grid.length - 1, ceFocusRow + 1);
                }
                ceFocusCol = Math.min(ceFocusCol, Math.max(0, grid[ceFocusRow].length - 1));
                updateChannelEditorFocusVisuals();
                return true;
            }
            return false;
        }
        e.preventDefault();
        var curEl = grid[ceFocusRow] && grid[ceFocusRow][ceFocusCol];
        if (curEl && curEl.id === 'ce-epg-candidates') {
            var candRows = curEl.querySelectorAll('.ce-epg-row');
            if (k.isUp) {
                if (ceEpgIdx > 0) {
                    ceEpgIdx--;
                } else {
                    ceFocusRow = Math.max(0, ceFocusRow - 1);
                    ceFocusCol = Math.min(ceFocusCol, grid[ceFocusRow].length - 1);
                }
                updateChannelEditorFocusVisuals();
                return true;
            }
            if (k.isDown) {
                if (ceEpgIdx < candRows.length - 1) {
                    ceEpgIdx++;
                } else {
                    ceFocusRow = Math.min(grid.length - 1, ceFocusRow + 1);
                    ceFocusCol = Math.min(ceFocusCol, grid[ceFocusRow].length - 1);
                }
                updateChannelEditorFocusVisuals();
                return true;
            }
            if (k.isEnter && candRows[ceEpgIdx]) {
                if (typeof candRows[ceEpgIdx].click === 'function') {
                    candRows[ceEpgIdx].click();
                }
                return true;
            }
        }
        if (k.isUp) {
            ceFocusRow = (ceFocusRow - 1 + grid.length) % grid.length;
            ceFocusCol = Math.min(ceFocusCol, grid[ceFocusRow].length - 1);
            updateChannelEditorFocusVisuals();
        } else if (k.isDown) {
            ceFocusRow = (ceFocusRow + 1) % grid.length;
            ceFocusCol = Math.min(ceFocusCol, grid[ceFocusRow].length - 1);
            updateChannelEditorFocusVisuals();
        } else if (k.isLeft) {
            ceFocusCol = (ceFocusCol - 1 + grid[ceFocusRow].length) % grid[ceFocusRow].length;
            updateChannelEditorFocusVisuals();
        } else if (k.isRight) {
            ceFocusCol = (ceFocusCol + 1) % grid[ceFocusRow].length;
            updateChannelEditorFocusVisuals();
        } else if (k.isEnter && curEl) {
            var tagN = String(curEl.tagName || '').toUpperCase();
            if (tagN === 'SELECT') {
                if (typeof cycleSelectOption === 'function') {
                    cycleSelectOption(curEl);
                } else if (curEl.options && curEl.options.length > 0) {
                    curEl.selectedIndex = (curEl.selectedIndex + 1) % curEl.options.length;
                }
            } else if (tagN === 'INPUT' || tagN === 'TEXTAREA') {
                if (typeof curEl.focus === 'function') {
                    curEl.focus();
                }
            } else if (typeof curEl.click === 'function') {
                curEl.click();
            }
            updateChannelEditorFocusVisuals();
        }
        return true;
    }

    // --- 4. 2D EPG Live Mini-Player Preview & Guide Transparency ---
    function applyEpgAndGuideVisualPrefs() {
        if (!document.body || !document.body.classList) {
            return;
        }
        var trans = localStorage.getItem('cfg_epg_transparency') || 'opaque';
        document.body.classList.remove('epg-trans-semi', 'epg-trans-translucent');
        if (trans === 'semi') {
            document.body.classList.add('epg-trans-semi');
        } else if (trans === 'translucent') {
            document.body.classList.add('epg-trans-translucent');
        }
        var miniPref = localStorage.getItem('cfg_epg_mini_player') || 'on';
        document.body.classList.toggle('epg-mini-off', miniPref === 'off');
        var overlayMode = localStorage.getItem('cfg_guide_overlay_mode') || 'standard';
        document.body.classList.toggle('guide-overlay-transparent', overlayMode === 'transparent');
    }
    function syncEpgMiniPlayerPreview(focusedCh) {
        var nameEl = document.getElementById('epg-mini-ch-name');
        var lblEl = document.getElementById('epg-mini-ch-label');
        var miniVid = document.getElementById('epg-mini-video');
        var placeholder = document.getElementById('epg-mini-placeholder');
        var activeCh = currentPlayingItem || focusedCh;
        if (nameEl) {
            nameEl.textContent = activeCh ? activeCh.name : 'No Active Stream';
        }
        if (lblEl) {
            lblEl.textContent = currentPlayingItem ? ('Playing: ' + currentPlayingItem.name) : (focusedCh ? ('Select OK to watch ' + focusedCh.name) : 'Live Preview');
        }
        var miniEnabled = (localStorage.getItem('cfg_epg_mini_player') || 'on') !== 'off';
        if (!miniEnabled || !epgModalOpen || epgViewMode !== 'grid') {
            if (document.body && document.body.classList) {
                document.body.classList.remove('epg-mini-active');
            }
            if (shakaVideoEl && shakaVideoEl.classList && shakaVideoEl.classList.contains('epg-mini-docked')) {
                shakaVideoEl.classList.remove('epg-mini-docked');
                shakaVideoEl.style.left = '';
                shakaVideoEl.style.top = '';
                shakaVideoEl.style.width = '';
                shakaVideoEl.style.height = '';
                shakaVideoEl.style.right = '';
                shakaVideoEl.style.bottom = '';
            }
            return;
        }
        var isPlayingNow = Boolean(activePlaybackBackend !== 'none' && currentPlayingItem);
        if (document.body && document.body.classList) {
            document.body.classList.toggle('epg-mini-active', isPlayingNow);
        }
        if (!isPlayingNow) {
            return;
        }
        var boxEl = document.getElementById('epg-grid-preview-box');
        if (activePlaybackBackend === 'avplay' && boxEl) {
            applyAvPlayDisplayRect();
        } else if (miniVid && shakaVideoEl && shakaVideoEl.srcObject) {
            try {
                miniVid.srcObject = shakaVideoEl.srcObject;
                miniVid.style.display = 'block';
                if (placeholder) placeholder.style.display = 'none';
            } catch (eMvSrc) {}
        } else if (shakaVideoEl && boxEl && typeof boxEl.getBoundingClientRect === 'function') {
            try {
                var boxRect = boxEl.getBoundingClientRect();
                if (boxRect && boxRect.width > 40 && boxRect.height > 40) {
                    shakaVideoEl.classList.remove('guide-mini-pip');
                    shakaVideoEl.classList.add('epg-mini-docked');
                    shakaVideoEl.style.left = Math.round(boxRect.left) + 'px';
                    shakaVideoEl.style.top = Math.round(boxRect.top) + 'px';
                    shakaVideoEl.style.right = 'auto';
                    shakaVideoEl.style.bottom = 'auto';
                    shakaVideoEl.style.width = Math.round(boxRect.width) + 'px';
                    shakaVideoEl.style.height = Math.round(boxRect.height) + 'px';
                    if (placeholder) placeholder.style.display = 'none';
                }
            } catch (eDock) {}
        }
    }
    function restoreEpgMiniPlayerPreview() {
        var miniVid = document.getElementById('epg-mini-video');
        var placeholder = document.getElementById('epg-mini-placeholder');
        if (document.body && document.body.classList) {
            document.body.classList.remove('epg-mini-active');
        }
        if (shakaVideoEl && shakaVideoEl.classList) {
            shakaVideoEl.classList.remove('epg-mini-docked');
            shakaVideoEl.style.left = '';
            shakaVideoEl.style.top = '';
            shakaVideoEl.style.right = '';
            shakaVideoEl.style.bottom = '';
            shakaVideoEl.style.width = '';
            shakaVideoEl.style.height = '';
        }
        if (miniVid) {
            try { miniVid.srcObject = null; } catch (eClr) {}
            miniVid.style.display = 'none';
        }
        if (placeholder) {
            placeholder.style.display = '';
        }
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
    }

    // --- 1. Multi-View Split-Screen (1x2 / 2x2) ---
    function setMultiViewTileStatus(idx, text, isError) {
        var st = document.getElementById('mv-status-' + idx);
        if (!st) return;
        var clean = String(text || '').trim();
        st.textContent = clean;
        if (clean) {
            st.classList.add('visible');
        } else {
            st.classList.remove('visible');
        }
        st.classList.toggle('error', Boolean(isError && clean));
    }
    function isLoopbackHttpUrl(u) {
        return /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0)(?:[:/]|$)/i.test(String(u || '').trim());
    }
    function computeMultiViewPlaybackPlan(idx, cleanUrl, chObj, providerType, proxyBaseUrl, proxyAvailable, effHdrs, hasDrm) {
        var stages = [];
        var raw = String(cleanUrl || '').trim();
        if (!raw) return stages;
        var low = raw.toLowerCase();
        var isAlreadyProxy = Boolean(proxyBaseUrl && raw.indexOf(proxyBaseUrl) === 0);
        var isLoopback = isLoopbackHttpUrl(raw);
        var canProxy = Boolean(proxyAvailable && proxyBaseUrl && /^https?:\/\//i.test(raw) && !isAlreadyProxy && !isLoopback);
        var isMpd = low.indexOf('.mpd') !== -1 || low.indexOf('manifest(format=mpd') !== -1;
        var isM3u8 = low.indexOf('.m3u8') !== -1 || low.indexOf('format=m3u8') !== -1 || Boolean(chObj && (chObj.mimeType === 'application/vnd.apple.mpegurl' || chObj.manifestType === 'hls'));
        var isDirectVideoFile = /\.(?:mp4|webm|m4v)(?:$|[?#])/i.test(raw);
        var isXtreamTs = Boolean(/\.ts(?:$|[?#])/i.test(raw) && (providerType === 'xtream' || /\/live\/[^/]+\/[^/]+\/\d+\.ts(?:$|[?#])/i.test(raw)));
        var isExplicitTs = /\.ts(?:$|[?#])/i.test(raw) || /[?&](?:extension|output)=ts\b/i.test(raw);

        var proxiedStreamBase = isAlreadyProxy ? raw : (proxyBaseUrl + '/stream?url=' + encodeURIComponent(raw));
        var proxiedStreamUrl = appendProxyHeaderQuery(proxiedStreamBase, effHdrs);
        proxiedStreamUrl += (proxiedStreamUrl.indexOf('?') !== -1 ? '&' : '?') + 'multi=1';

        var tsHlsBase = proxyBaseUrl + '/ts-hls?action=m3u8&id=mv_' + idx + '&url=' + encodeURIComponent(raw);
        var tsHlsUrl = appendProxyHeaderQuery(tsHlsBase, effHdrs);

        if (isMpd || hasDrm) {
            var drmMime = isMpd ? 'application/dash+xml' : (isM3u8 ? 'application/vnd.apple.mpegurl' : undefined);
            stages.push({ mode: 'shaka', url: raw, mimeType: drmMime, useProxy: canProxy });
            if (canProxy) {
                stages.push({ mode: 'shaka', url: raw, mimeType: drmMime, useProxy: false });
            }
            return stages;
        }
        if (isM3u8) {
            stages.push({ mode: 'shaka', url: raw, mimeType: 'application/vnd.apple.mpegurl', useProxy: canProxy });
            if (canProxy) {
                stages.push({ mode: 'shaka', url: raw, mimeType: 'application/vnd.apple.mpegurl', useProxy: false });
                stages.push({ mode: 'video', url: proxiedStreamUrl });
            } else {
                stages.push({ mode: 'video', url: raw });
            }
            return stages;
        }
        if (isXtreamTs) {
            var xtreamHlsUrl = raw.replace(/\.ts(?=$|[?#])/i, '.m3u8');
            stages.push({ mode: 'shaka', url: xtreamHlsUrl, mimeType: 'application/vnd.apple.mpegurl', useProxy: canProxy });
            if (canProxy) {
                stages.push({ mode: 'shaka', url: tsHlsUrl, mimeType: 'application/vnd.apple.mpegurl', useProxy: false });
                stages.push({ mode: 'video', url: proxiedStreamUrl });
            } else {
                stages.push({ mode: 'shaka', url: xtreamHlsUrl, mimeType: 'application/vnd.apple.mpegurl', useProxy: false });
                stages.push({ mode: 'video', url: raw });
            }
            return stages;
        }
        if (isDirectVideoFile) {
            stages.push({ mode: 'video', url: canProxy ? proxiedStreamUrl : raw });
            if (canProxy) {
                stages.push({ mode: 'video', url: raw });
            }
            return stages;
        }
        if (canProxy) {
            stages.push({ mode: 'shaka', url: tsHlsUrl, mimeType: 'application/vnd.apple.mpegurl', useProxy: false });
            stages.push({ mode: 'video', url: proxiedStreamUrl });
        } else if (!isExplicitTs) {
            stages.push({ mode: 'shaka', url: raw, mimeType: undefined, useProxy: false });
            stages.push({ mode: 'video', url: raw });
        } else {
            stages.push({ mode: 'video', url: raw });
        }
        return stages;
    }
    function destroyMultiViewPlayerAndResetVideo(playerObj, vidEl, idx, expectedGen) {
        var step = Promise.resolve();
        if (playerObj) {
            try {
                var pNet = typeof playerObj.getNetworkingEngine === 'function' ? playerObj.getNetworkingEngine() : null;
                if (pNet) {
                    if (typeof pNet.clearAllRequestFilters === 'function') pNet.clearAllRequestFilters();
                    if (typeof pNet.clearAllResponseFilters === 'function') pNet.clearAllResponseFilters();
                }
            } catch (eMvNet) {}
            step = step.then(function() {
                if (typeof playerObj.unload !== 'function') return;
                return Promise.race([
                    Promise.resolve().then(function() { return playerObj.unload(); }),
                    new Promise(function(resolve) { setTimeout(resolve, 800); })
                ]).catch(function() {});
            }).then(function() {
                if (typeof playerObj.destroy !== 'function') return;
                return Promise.race([
                    Promise.resolve().then(function() { return playerObj.destroy(); }),
                    new Promise(function(resolve) { setTimeout(resolve, 1500); })
                ]).catch(function() {});
            });
        }
        return step.then(function() {
            if (!vidEl || !vidEl.mediaKeys || typeof vidEl.setMediaKeys !== 'function') return;
            if (typeof expectedGen === 'number' && multiViewTileGen[idx] !== expectedGen && multiViewShakaPlayers[idx]) return;
            return Promise.race([
                Promise.resolve().then(function() { return vidEl.setMediaKeys(null); }),
                new Promise(function(resolve) { setTimeout(resolve, 600); })
            ]).catch(function() {});
        }).then(function() {
            if (!vidEl || multiViewShakaPlayers[idx]) return;
            if (vidEl.hasAttribute('src') || vidEl.src) {
                try {
                    vidEl.removeAttribute('src');
                    vidEl.load();
                } catch (eMvReset) {}
            }
        });
    }
    function teardownMultiViewTile(idx) {
        if (idx < 0 || idx > 3) return Promise.resolve();
        multiViewTileGen[idx] = (multiViewTileGen[idx] || 0) + 1;
        var targetGen = multiViewTileGen[idx];
        if (multiViewTileTimers[idx]) {
            clearTimeout(multiViewTileTimers[idx]);
            multiViewTileTimers[idx] = null;
        }
        var oldPlayer = multiViewShakaPlayers[idx];
        multiViewShakaPlayers[idx] = null;
        var v = document.getElementById('mv-video-' + idx);
        if (v) {
            v.onloadeddata = null;
            v.onplaying = null;
            v.oncanplay = null;
            v.onerror = null;
            try {
                v.pause();
            } catch (eMvV) {}
        }
        setMultiViewTileStatus(idx, '', false);
        if (isLocalProxyReachable && api && api.proxyUrl) {
            try {
                fetch(api.proxyUrl + '/ts-hls?action=stop&id=mv_' + idx, { method: 'GET' }).catch(function() {});
            } catch (eStopTsHls) {}
        }
        var prior = multiViewTileTeardownPromises[idx] || Promise.resolve();
        var nextTeardown = prior.catch(function() {}).then(function() {
            return destroyMultiViewPlayerAndResetVideo(oldPlayer, v, idx, targetGen);
        });
        multiViewTileTeardownPromises[idx] = nextTeardown;
        return nextTeardown;
    }
    function syncMultiViewUi() {
        var grid = document.getElementById('mv-grid');
        var lbl = document.getElementById('mv-layout-label');
        var note = document.getElementById('mv-hw-note');
        if (grid) {
            grid.className = 'mv-grid mv-layout-' + multiViewLayout;
        }
        if (lbl) {
            lbl.textContent = (multiViewLayout === '1x2')
                ? ((typeof tr === 'function') ? tr('mv_layout_1x2', null, '1x2 Side-by-Side') : '1x2 Side-by-Side')
                : ((typeof tr === 'function') ? tr('mv_layout_2x2', null, '2x2 Grid') : '2x2 Grid');
        }
        if (note) {
            note.textContent = isLegacyTizen4Device ? 'Tizen 4.0 MSE Multi-View Mode' : '';
        }
        var tiles = document.querySelectorAll('#mv-grid .mv-tile');
        var maxTiles = (multiViewLayout === '1x2') ? 2 : 4;
        if (multiViewFocusIdx >= maxTiles) multiViewFocusIdx = 0;
        if (multiViewAudioIdx >= maxTiles) multiViewAudioIdx = 0;
        for (var i = 0; i < tiles.length; i++) {
            var isFoc = (multiViewFocusArea === 'grid' && i === multiViewFocusIdx);
            var isAud = (i === multiViewAudioIdx);
            tiles[i].classList.toggle('focused', isFoc);
            tiles[i].classList.toggle('audio-active', isAud);
            var v = document.getElementById('mv-video-' + i);
            if (v) {
                v.muted = !isAud;
            }
            var badge = document.getElementById('mv-audio-' + i);
            if (badge) {
                badge.textContent = isAud ? 'AUDIO ON' : 'MUTED';
            }
            var nEl = document.getElementById('mv-name-' + i);
            if (nEl) {
                nEl.textContent = multiViewSlots[i] ? multiViewSlots[i].name : ('Empty Slot ' + (i + 1) + ' — Press YELLOW to Assign');
            }
        }
        var tbIds = ['btn-mv-layout', 'btn-mv-pick', 'btn-mv-fullscreen', 'btn-mv-close'];
        if (multiViewToolbarIdx < 0) multiViewToolbarIdx = 0;
        if (multiViewToolbarIdx >= tbIds.length) multiViewToolbarIdx = tbIds.length - 1;
        for (var tb = 0; tb < tbIds.length; tb++) {
            var tbBtn = document.getElementById(tbIds[tb]);
            if (tbBtn && tbBtn.classList) {
                tbBtn.classList.toggle('focused', multiViewFocusArea === 'toolbar' && tb === multiViewToolbarIdx);
            }
        }
        if (multiViewPickerOpen) {
            var pTitle = document.getElementById('mv-picker-title');
            if (pTitle) {
                pTitle.textContent = 'Assign Channel to Tile ' + (multiViewFocusIdx + 1);
            }
        }
    }
    var multiViewTileRetryCounts = [0, 0, 0, 0];
    function getActiveAccountMaxConnections() {
        var infoStr = String(typeof accountInfoText !== 'undefined' ? accountInfoText : '');
        var m = infoStr.match(/(\d+)\s*\/\s*(\d+)\s*Conns/i);
        if (m && m[2]) {
            var parsed = parseInt(m[2], 10);
            return isNaN(parsed) ? 0 : parsed;
        }
        return 0;
    }
    function assignChannelToMultiViewTile(idx, chObj, isAutoRetry) {
        if (idx < 0 || idx > 3) return;
        if (!isAutoRetry && typeof multiViewTileRetryCounts !== 'undefined' && multiViewTileRetryCounts) {
            multiViewTileRetryCounts[idx] = 0;
        }
        var teardownWait = teardownMultiViewTile(idx);
        var tileGen = multiViewTileGen[idx];
        multiViewSlots[idx] = chObj || null;
        syncMultiViewUi();
        if (!chObj) return;
        var v = document.getElementById('mv-video-' + idx);
        if (!v) return;
        v.muted = (idx !== multiViewAudioIdx);
        setMultiViewTileStatus(idx, 'Loading...', false);

        var ensureProxyReady = isLocalProxyReachable ?
            Promise.resolve(true) :
            (typeof verifyProxyReachable === 'function' ? verifyProxyReachable(2, { silent: true }) : Promise.resolve(false));

        Promise.all([
            api.resolveStream(chObj, false),
            ensureProxyReady,
            teardownWait.catch(function() {})
        ]).then(function(results) {
            var rawUrl = results[0];
            if (!multiViewOpen || multiViewSlots[idx] !== chObj || multiViewTileGen[idx] !== tileGen) return;
            var cleanUrl = String(rawUrl || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
            var pipeHdrs = null;
            if (cleanUrl && (cleanUrl.indexOf('|') !== -1 || cleanUrl.toLowerCase().indexOf('%7c') !== -1) && typeof splitM3uPipeHeaders === 'function') {
                var splitRes = splitM3uPipeHeaders(cleanUrl);
                if (splitRes && splitRes.url) {
                    cleanUrl = String(splitRes.url).trim();
                    pipeHdrs = splitRes.headers || null;
                }
            }
            if (!cleanUrl) {
                setMultiViewTileStatus(idx, 'No URL', true);
                return;
            }
            var mvEffHdrs = resolveEffectivePortalHeaders(getActiveProfile(), chObj);
            if (pipeHdrs) {
                if (pipeHdrs['User-Agent'] && !mvEffHdrs.userAgent) mvEffHdrs.userAgent = pipeHdrs['User-Agent'];
                if (pipeHdrs.Referer && !mvEffHdrs.httpReferer) mvEffHdrs.httpReferer = pipeHdrs.Referer;
                if (pipeHdrs.Origin && !mvEffHdrs.origin) mvEffHdrs.origin = pipeHdrs.Origin;
                if (pipeHdrs.Cookie && !mvEffHdrs.cookie) mvEffHdrs.cookie = pipeHdrs.Cookie;
            }
            var mvStreamHeaders = mergeHeadersCI(
                {
                    'User-Agent': mvEffHdrs.userAgent || '',
                    Referer: mvEffHdrs.httpReferer || '',
                    Origin: mvEffHdrs.origin || '',
                    Cookie: mvEffHdrs.cookie || ''
                },
                pipeHdrs
            );
            mvStreamHeaders = mergeHeadersCI(
                mvStreamHeaders,
                chObj && chObj.streamHeaders ? chObj.streamHeaders : null
            );
            var mvLicHeaders = mergeHeadersCI(
                mvStreamHeaders,
                chObj && chObj.drmHeaders ? chObj.drmHeaders : null
            );
            if (chObj && chObj.drmCustomData && !mvLicHeaders['X-Custom-Data'] && !mvLicHeaders['x-custom-data']) {
                mvLicHeaders['X-Custom-Data'] = String(chObj.drmCustomData);
            }
            var mvDrmTypeLow = chObj && chObj.drmType ? String(chObj.drmType).toLowerCase() : '';
            var mvHasDrm = Boolean(
                mvDrmTypeLow ||
                (chObj.clearKeys && Object.keys(chObj.clearKeys).length > 0) ||
                chObj.clearKeyPair ||
                chObj.clearKeyJwk
            );
            var mvAuthQuery = (chObj && chObj.authQuery) ||
                (chObj && chObj.streamHeaders ? extractAuthQueryFromHeaders(chObj.streamHeaders) : '');
            var providerType = (api && typeof api.getProviderType === 'function') ? api.getProviderType() : '';
            var stages = computeMultiViewPlaybackPlan(
                idx,
                cleanUrl,
                chObj,
                providerType,
                (api && api.proxyUrl) ? api.proxyUrl : '',
                Boolean(isLocalProxyReachable),
                mvEffHdrs,
                mvHasDrm
            );
            if (stages.length === 0) {
                setMultiViewTileStatus(idx, 'Unavailable', true);
                return;
            }
            if (typeof shaka !== 'undefined' && shaka.Player && !shakaPolyfillsInstalled && shaka.polyfill && typeof shaka.polyfill.installAll === 'function') {
                shaka.polyfill.installAll();
                shakaPolyfillsInstalled = true;
            }
            var shakaOk = Boolean(typeof shaka !== 'undefined' && shaka.Player && shaka.Player.isBrowserSupported && shaka.Player.isBrowserSupported());
            var mvUseLicenseProxy = Boolean(isLocalProxyReachable && typeof buildDashProxyTargetUrl === 'function');
            var mvDrmCfg = buildShakaDrmConfiguration(chObj, mvUseLicenseProxy);
            var mvPrefetchCkPromise = (mvDrmTypeLow === 'clearkey' && chObj && chObj.drmLicenseUrl &&
                !(chObj.clearKeys && Object.keys(chObj.clearKeys).length > 0) && !chObj.clearKeyPair && !chObj.clearKeyJwk) ?
                prefetchClearKeyLicenseForItem(chObj, mvLicHeaders, mvUseLicenseProxy).then(function(mvCkRes) {
                    if (mvCkRes && mvCkRes.keys && Object.keys(mvCkRes.keys).length > 0) {
                        mvDrmCfg = buildShakaDrmConfiguration(extendObj(chObj, { clearKeys: mvCkRes.keys }), mvUseLicenseProxy);
                    } else if (mvCkRes && mvCkRes.isDummy && isHlsManifestUrlLike(cleanUrl)) {
                        mvDrmCfg = buildShakaDrmConfiguration(extendObj(chObj, { drmType: '', drmLicenseUrl: '' }), mvUseLicenseProxy);
                    }
                }) :
                Promise.resolve();

            function clearTileStageTimer() {
                if (multiViewTileTimers[idx]) {
                    clearTimeout(multiViewTileTimers[idx]);
                    multiViewTileTimers[idx] = null;
                }
            }
            function bindTileVideoPlayEvents(vidEl) {
                vidEl.onloadeddata = function() {
                    if (multiViewTileGen[idx] === tileGen) {
                        clearTileStageTimer();
                        setMultiViewTileStatus(idx, '', false);
                    }
                };
                vidEl.onplaying = function() {
                    if (multiViewTileGen[idx] === tileGen) {
                        clearTileStageTimer();
                        if (typeof multiViewTileRetryCounts !== 'undefined' && multiViewTileRetryCounts) {
                            multiViewTileRetryCounts[idx] = 0;
                        }
                        setMultiViewTileStatus(idx, '', false);
                    }
                };
                vidEl.oncanplay = function() {
                    if (multiViewTileGen[idx] !== tileGen) return;
                    clearTileStageTimer();
                    setMultiViewTileStatus(idx, '', false);
                    try {
                        vidEl.muted = (idx !== multiViewAudioIdx);
                        var pc = vidEl.play();
                        if (pc && typeof pc.catch === 'function') {
                            pc.catch(function() {
                                try {
                                    vidEl.muted = true;
                                    var pcm = vidEl.play();
                                    if (pcm && typeof pcm.catch === 'function') pcm.catch(function() {});
                                } catch (ePm2) {}
                            });
                        }
                    } catch (eCp) {}
                };
            }

            function runStage(stageIdx) {
                clearTileStageTimer();
                if (!multiViewOpen || multiViewSlots[idx] !== chObj || multiViewTileGen[idx] !== tileGen) return;
                if (stageIdx >= stages.length) {
                    var curRetries = (typeof multiViewTileRetryCounts !== 'undefined' && multiViewTileRetryCounts) ? (multiViewTileRetryCounts[idx] || 0) : 2;
                    if (curRetries < 2) {
                        multiViewTileRetryCounts[idx] = curRetries + 1;
                        setMultiViewTileStatus(idx, 'Reconnecting (' + multiViewTileRetryCounts[idx] + '/2)...', false);
                        multiViewTileTimers[idx] = setTimeout(function() {
                            if (!multiViewOpen || multiViewSlots[idx] !== chObj || multiViewTileGen[idx] !== tileGen) return;
                            assignChannelToMultiViewTile(idx, chObj, true);
                        }, 2200 * multiViewTileRetryCounts[idx]);
                        return;
                    }
                    setMultiViewTileStatus(idx, 'Stream Failed — Press RED to Retry', true);
                    return;
                }
                var stage = stages[stageIdx];
                if (stage.mode === 'shaka' && !shakaOk) {
                    runStage(stageIdx + 1);
                    return;
                }
                var stagePreWait = (stageIdx === 0) ? mvPrefetchCkPromise : Promise.resolve();
                if (multiViewShakaPlayers[idx]) {
                    var prevStagePlayer = multiViewShakaPlayers[idx];
                    multiViewShakaPlayers[idx] = null;
                    stagePreWait = stagePreWait.catch(function() {}).then(function() {
                        return destroyMultiViewPlayerAndResetVideo(prevStagePlayer, v, idx, tileGen);
                    });
                }
                stagePreWait.catch(function() {}).then(function() {
                    if (!multiViewOpen || multiViewSlots[idx] !== chObj || multiViewTileGen[idx] !== tileGen) return;
                    var stageFailed = false;
                    function failToNextStage(activePlayer) {
                        if (stageFailed) return;
                        stageFailed = true;
                        clearTileStageTimer();
                        v.onloadeddata = null;
                        v.onplaying = null;
                        v.oncanplay = null;
                        v.onerror = null;
                        var postWait = Promise.resolve();
                        if (activePlayer) {
                            if (multiViewShakaPlayers[idx] === activePlayer) {
                                multiViewShakaPlayers[idx] = null;
                            }
                            postWait = destroyMultiViewPlayerAndResetVideo(activePlayer, v, idx, tileGen);
                        }
                        postWait.catch(function() {}).then(function() {
                            if (!multiViewOpen || multiViewSlots[idx] !== chObj || multiViewTileGen[idx] !== tileGen) return;
                            runStage(stageIdx + 1);
                        });
                    }
                    if (stageIdx > 0) {
                        setMultiViewTileStatus(idx, stage.url.indexOf('/ts-hls') !== -1 ? 'TS -> HLS...' : 'Retrying...', false);
                    }
                    if (stage.mode === 'shaka') {
                        var p = new shaka.Player();
                        multiViewShakaPlayers[idx] = p;
                        function isHttpConnLimitErr(errObj) {
                            var detail = (errObj && errObj.detail) ? errObj.detail : errObj;
                            if (!detail) return false;
                            var statusCode = (Array.isArray(detail.data) && detail.data.length >= 2) ? Number(detail.data[1]) : 0;
                            return statusCode === 403 || statusCode === 429;
                        }
                        function handleConnLimitStop(activePlayer, statusCode) {
                            if (stageFailed) return;
                            stageFailed = true;
                            clearTileStageTimer();
                            if (multiViewShakaPlayers[idx] === activePlayer) {
                                multiViewShakaPlayers[idx] = null;
                            }
                            destroyMultiViewPlayerAndResetVideo(activePlayer, v, idx, tileGen).catch(function() {});
                            setMultiViewTileStatus(idx, 'Connection Limit (' + (statusCode || 403) + ')', true);
                        }
                        if (typeof p.addEventListener === 'function') {
                            p.addEventListener('error', function(ev) {
                                if (!multiViewOpen || multiViewSlots[idx] !== chObj || multiViewTileGen[idx] !== tileGen) return;
                                if (isHttpConnLimitErr(ev)) {
                                    var stC = (ev && ev.detail && Array.isArray(ev.detail.data)) ? Number(ev.detail.data[1]) : 403;
                                    handleConnLimitStop(p, stC);
                                }
                            });
                        }
                        multiViewTileTimers[idx] = setTimeout(function() {
                            if (!multiViewOpen || multiViewSlots[idx] !== chObj || multiViewTileGen[idx] !== tileGen) return;
                            if (v.readyState >= 2) return;
                            failToNextStage(p);
                        }, 12000);
                        var mvNet = p.getNetworkingEngine();
                        var mvUrlAuth = (typeof extractAuthQueryFromUrl === 'function') ? extractAuthQueryFromUrl(cleanUrl) : '';
                        var mvRuntimeAuthQuery = (typeof mergeAuthQueryStrings === 'function') ? mergeAuthQueryStrings(mvAuthQuery, mvUrlAuth) : (mvAuthQuery || mvUrlAuth);
                        var mvStageUseProxy = Boolean(stage.useProxy && isLocalProxyReachable && typeof buildDashProxyTargetUrl === 'function');
                        if (mvNet) {
                            mvNet.registerRequestFilter(function(type, request) {
                                if (!request || !request.uris || !request.uris[0]) return;
                                if (typeof unwrapDashProxyUrl === 'function') {
                                    request.uris[0] = unwrapDashProxyUrl(request.uris[0]);
                                }
                                var isLicReq = type === shaka.net.NetworkingEngine.RequestType.LICENSE;
                                var targetUri = request.uris[0];
                                if (isLicReq) {
                                    if (mvUseLicenseProxy && targetUri.indexOf('/dash-proxy?') === -1 && (!api.proxyUrl || targetUri.indexOf(api.proxyUrl) !== 0) && !isLoopbackHttpUrl(targetUri)) {
                                        request.uris[0] = buildDashProxyTargetUrl(targetUri, Object.keys(mvLicHeaders).length > 0 ? mvLicHeaders : null);
                                    }
                                } else {
                                    if (mvRuntimeAuthQuery && typeof withAuthQuery === 'function' && targetUri.indexOf('/ts-hls') === -1) {
                                        targetUri = withAuthQuery(targetUri, mvRuntimeAuthQuery);
                                        request.uris[0] = targetUri;
                                    }
                                    if (mvStageUseProxy && targetUri.indexOf('/dash-proxy?') === -1 && targetUri.indexOf('/ts-hls') === -1 && (!api.proxyUrl || targetUri.indexOf(api.proxyUrl) !== 0) && !isLoopbackHttpUrl(targetUri)) {
                                        request.uris[0] = buildDashProxyTargetUrl(targetUri, Object.keys(mvStreamHeaders).length > 0 ? mvStreamHeaders : null);
                                    }
                                }
                            });
                            mvNet.registerResponseFilter(function(type, response) {
                                if (!response) return;
                                var hdrFinal = response.headers && (response.headers['x-final-url'] || response.headers['X-Final-Url']);
                                if (hdrFinal && /^https?:\/\//i.test(String(hdrFinal))) {
                                    response.uri = String(hdrFinal);
                                } else if (response.uri && String(response.uri).indexOf('/dash-proxy?') !== -1 && typeof unwrapDashProxyUrl === 'function') {
                                    response.uri = unwrapDashProxyUrl(response.uri);
                                }
                                if (response.originalUri && String(response.originalUri).indexOf('/dash-proxy?') !== -1 && typeof unwrapDashProxyUrl === 'function') {
                                    response.originalUri = unwrapDashProxyUrl(response.originalUri);
                                }
                                if (type === shaka.net.NetworkingEngine.RequestType.MANIFEST && response.uri && typeof extractAuthQueryFromUrl === 'function') {
                                    var mvRedirAuth = extractAuthQueryFromUrl(response.uri);
                                    if (mvRedirAuth) {
                                        mvRuntimeAuthQuery = (typeof mergeAuthQueryStrings === 'function') ?
                                            mergeAuthQueryStrings(mvRuntimeAuthQuery, mvRedirAuth) :
                                            (mvRuntimeAuthQuery || mvRedirAuth);
                                    }
                                }
                                if (type === shaka.net.NetworkingEngine.RequestType.LICENSE && mvDrmTypeLow === 'clearkey' && response.data && typeof normalizeClearKeyLicenseJson === 'function') {
                                    try {
                                        var mvRawBytes = ArrayBuffer.isView(response.data) ?
                                            new Uint8Array(response.data.buffer, response.data.byteOffset, response.data.byteLength) :
                                            new Uint8Array(response.data);
                                        if (mvRawBytes.length > 0 && mvRawBytes.length <= 65536) {
                                            var mvDecStr = (typeof TextDecoder === 'function') ?
                                                new TextDecoder('utf-8').decode(mvRawBytes).trim() :
                                                String.fromCharCode.apply(null, mvRawBytes).trim();
                                            var mvJwkPayload = normalizeClearKeyLicenseJson(mvDecStr);
                                            if (mvJwkPayload && typeof TextEncoder === 'function') {
                                                response.data = new TextEncoder().encode(mvJwkPayload).buffer;
                                            }
                                        }
                                    } catch (eMvCk) {}
                                }
                            });
                        }
                        var mvIsDvrLive = (typeof isLikelyDvrLiveStream === 'function') && isLikelyDvrLiveStream(cleanUrl, chObj);
                        p.configure({
                            drm: mvDrmCfg,
                            streaming: {
                                bufferingGoal: 8,
                                rebufferingGoal: 1,
                                bufferBehind: 6,
                                evictionGoal: 4,
                                segmentPrefetchLimit: 1,
                                clearDecodingCache: true,
                                ignoreTextStreamFailures: true,
                                lowLatencyMode: false,
                                stallThreshold: 1.5,
                                stallSkip: 0.25,
                                retryParameters: {
                                    maxAttempts: 2,
                                    baseDelay: 400,
                                    backoffFactor: 1.5,
                                    fuzzFactor: 0.3,
                                    timeout: 9000
                                }
                            },
                            abr: {
                                defaultBandwidthEstimate: 900000
                            },
                            manifest: {
                                defaultPresentationDelay: mvIsDvrLive ? 18 : 0,
                                dash: {
                                    ignoreMinBufferTime: true,
                                    ignoreEmptyAdaptationSet: true,
                                    xlinkFailGracefully: true,
                                    autoCorrectDrift: true,
                                    ignoreSuggestedPresentationDelay: !mvIsDvrLive
                                },
                                hls: {
                                    ignoreTextStreamFailures: true,
                                    ignoreManifestProgramDateTime: true
                                },
                                retryParameters: {
                                    maxAttempts: 2,
                                    baseDelay: 300,
                                    backoffFactor: 1.5,
                                    fuzzFactor: 0.3,
                                    timeout: 11000
                                }
                            }
                        });
                        bindTileVideoPlayEvents(v);
                        p.attach(v).then(function() {
                            if (stageFailed || !multiViewOpen || multiViewSlots[idx] !== chObj || multiViewTileGen[idx] !== tileGen) return;
                            return p.load(stage.url, null, stage.mimeType);
                        }).then(function() {
                            if (stageFailed || !multiViewOpen || multiViewSlots[idx] !== chObj || multiViewTileGen[idx] !== tileGen) return;
                            clearTileStageTimer();
                            if (v.readyState >= 2) {
                                setMultiViewTileStatus(idx, '', false);
                            }
                            try {
                                v.muted = (idx !== multiViewAudioIdx);
                                var pr1 = v.play();
                                if (pr1 && typeof pr1.catch === 'function') {
                                    pr1.catch(function() {
                                        try {
                                            v.muted = true;
                                            var pr1m = v.play();
                                            if (pr1m && typeof pr1m.catch === 'function') pr1m.catch(function() {});
                                        } catch (ePm) {}
                                    });
                                }
                            } catch (eP) {}
                        }).catch(function(loadErr) {
                            if (isHttpConnLimitErr(loadErr)) {
                                var stCode = (loadErr && Array.isArray(loadErr.data)) ? Number(loadErr.data[1]) : 403;
                                handleConnLimitStop(p, stCode);
                                return;
                            }
                            failToNextStage(p);
                        });
                    } else {
                        bindTileVideoPlayEvents(v);
                        v.onerror = function() {
                            failToNextStage(null);
                        };
                        multiViewTileTimers[idx] = setTimeout(function() {
                            if (!multiViewOpen || multiViewSlots[idx] !== chObj || multiViewTileGen[idx] !== tileGen) return;
                            if (v.readyState >= 2) return;
                            failToNextStage(null);
                        }, 12000);
                        try {
                            var videoUrl = String(stage.url || '');
                            if (videoUrl.indexOf('/stream?') !== -1 && videoUrl.indexOf('multi=1') === -1) {
                                videoUrl += '&multi=1';
                            }
                            v.src = videoUrl;
                            v.muted = (idx !== multiViewAudioIdx);
                            var pr2 = v.play();
                            if (pr2 && typeof pr2.catch === 'function') {
                                pr2.catch(function() {
                                    try {
                                        v.muted = true;
                                        var pr2m = v.play();
                                        if (pr2m && typeof pr2m.catch === 'function') pr2m.catch(function() {});
                                    } catch (ePmFb) {}
                                });
                            }
                        } catch (eFb) {
                            failToNextStage(null);
                        }
                    }
                });
            }
            runStage(0);
        }).catch(function() {
            if (multiViewTileGen[idx] === tileGen) {
                setMultiViewTileStatus(idx, 'Load Error', true);
            }
        });
    }
    function buildMultiViewPickerChannelPool(qText) {
        var q = String(qText || '').toLowerCase().trim();
        var seen = {};
        var merged = [];
        function collectFrom(arr) {
            if (!Array.isArray(arr)) return;
            for (var i = 0; i < arr.length && merged.length < 300; i++) {
                var ch = arr[i];
                if (!ch || ch.isVod || ch.isSeries) continue;
                var nameStr = String(ch.name || '').trim();
                if (!nameStr) continue;
                if (q && nameStr.toLowerCase().indexOf(q) === -1) continue;
                var key = String(ch.id !== undefined && ch.id !== null ? ch.id : '') + '|' + nameStr;
                if (seen[key]) continue;
                seen[key] = true;
                merged.push(ch);
            }
        }
        if (getActiveContentModeId() === 'live') {
            collectFrom(currentItems);
        }
        collectFrom(allChannels);
        if (merged.length === 0) {
            collectFrom(currentItems);
        }
        return merged;
    }
    function updateMultiViewPickerFocus() {
        var filt = document.getElementById('inp-mv-filter');
        var closeBtn = document.getElementById('btn-mv-picker-close');
        var listEl = document.getElementById('mv-picker-list');
        if (filt && filt.classList) {
            filt.classList.toggle('focused', multiViewPickerFocusArea === 'filter');
        }
        if (closeBtn && closeBtn.classList) {
            closeBtn.classList.toggle('focused', multiViewPickerFocusArea === 'close');
        }
        var rowCount = multiViewPickerRows.length;
        if (multiViewPickerFocusIdx < 0) multiViewPickerFocusIdx = 0;
        if (rowCount > 0 && multiViewPickerFocusIdx >= rowCount) multiViewPickerFocusIdx = rowCount - 1;
        for (var i = 0; i < rowCount; i++) {
            var row = multiViewPickerRows[i];
            if (!row || !row.classList) continue;
            var isRowFoc = (multiViewPickerFocusArea === 'list' && i === multiViewPickerFocusIdx);
            row.classList.toggle('focused', isRowFoc);
            if (isRowFoc && listEl && typeof scrollContainerToElementSafe === 'function') {
                scrollContainerToElementSafe(listEl, row, {
                    pinTop: i === 0,
                    pinBottom: i === rowCount - 1,
                    topPad: 16,
                    bottomPad: 20
                });
            }
        }
    }
    function selectMultiViewPickerChannel(idx) {
        if (idx < 0 || idx >= multiViewPickerItems.length) return;
        var chRef = multiViewPickerItems[idx];
        if (!chRef) return;
        assignChannelToMultiViewTile(multiViewFocusIdx, chRef);
        closeMultiViewChannelPicker();
        showToast('Tile ' + (multiViewFocusIdx + 1) + ': ' + chRef.name);
    }
    function openMultiViewChannelPicker() {
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
            try { document.activeElement.blur(); } catch (eBl) {}
        }
        multiViewPickerOpen = true;
        multiViewPickerFocusArea = 'list';
        var drawer = document.getElementById('mv-picker-drawer');
        var title = document.getElementById('mv-picker-title');
        var filt = document.getElementById('inp-mv-filter');
        if (title) title.textContent = 'Assign Channel to Tile ' + (multiViewFocusIdx + 1);
        if (filt) filt.value = '';
        if (drawer) drawer.style.display = 'flex';
        renderMultiViewPickerList('');
    }
    function closeMultiViewChannelPicker() {
        multiViewPickerOpen = false;
        multiViewPickerFocusArea = 'list';
        var filt = document.getElementById('inp-mv-filter');
        if (filt && document.activeElement === filt && typeof filt.blur === 'function') {
            try { filt.blur(); } catch (eBf) {}
        }
        var drawer = document.getElementById('mv-picker-drawer');
        if (drawer) drawer.style.display = 'none';
    }
    function renderMultiViewPickerList(qText) {
        var listEl = document.getElementById('mv-picker-list');
        if (!listEl) return;
        var pool = buildMultiViewPickerChannelPool(qText);
        multiViewPickerItems = pool;
        multiViewPickerRows = [];
        listEl.innerHTML = '';
        if (pool.length === 0) {
            var emptyDiv = document.createElement('div');
            emptyDiv.className = 'mv-picker-empty';
            emptyDiv.textContent = qText ? 'No matching live channels found.' : 'No live channels loaded.';
            listEl.appendChild(emptyDiv);
            multiViewPickerFocusIdx = 0;
            updateMultiViewPickerFocus();
            return;
        }
        var activeSlot = multiViewSlots[multiViewFocusIdx];
        var matchedIdx = -1;
        for (var i = 0; i < pool.length; i++) {
            var ch = pool[i];
            if (activeSlot && matchedIdx === -1 && String(ch.id) === String(activeSlot.id) && String(ch.name) === String(activeSlot.name)) {
                matchedIdx = i;
            }
            (function(chRef, rowIdx) {
                var row = document.createElement('div');
                row.className = 'cg-row' + (matchedIdx === rowIdx ? ' selected' : '');
                row.setAttribute('role', 'option');
                row.textContent = (chRef.num ? (chRef.num + '. ') : '') + chRef.name;
                row.onclick = function() {
                    multiViewPickerFocusArea = 'list';
                    multiViewPickerFocusIdx = rowIdx;
                    selectMultiViewPickerChannel(rowIdx);
                };
                listEl.appendChild(row);
                multiViewPickerRows.push(row);
            })(ch, i);
        }
        multiViewPickerFocusIdx = matchedIdx >= 0 ? matchedIdx : 0;
        listEl.scrollTop = 0;
        updateMultiViewPickerFocus();
    }
    function isPlaceholderChannelName(chName) {
        var s = String(chName || '').trim();
        if (!s) return true;
        return /^[\s#=*_-]{3,}/.test(s) || /#{3,}|={3,}|NO\s+EVENT$/i.test(s);
    }
    function openMultiViewOverlay() {
        stopPlayback();
        multiViewOpen = true;
        multiViewFocusIdx = 0;
        multiViewFocusArea = 'grid';
        multiViewToolbarIdx = 0;
        multiViewAudioIdx = 0;
        var maxConns = (typeof getActiveAccountMaxConnections === 'function') ? getActiveAccountMaxConnections() : 0;
        if (maxConns === 1) {
            multiViewLayout = '1x2';
            if (typeof showToast === 'function') {
                showToast('Multi-View: Account reports 1 max connection — using 1x2 mode');
            }
        }
        var ov = document.getElementById('multiview-overlay');
        if (ov) ov.classList.add('active');
        var rawPool = (Array.isArray(currentItems) && currentItems.length > 0 && getActiveContentModeId() === 'live') ? currentItems : allChannels;
        var pool = [];
        var fallbackPool = [];
        var startMappedIdx = -1;
        var curSelectedCh = (getActiveContentModeId() === 'live' && itemIdx >= 0 && rawPool[itemIdx]) ? rawPool[itemIdx] : null;
        if (Array.isArray(rawPool)) {
            for (var pi = 0; pi < rawPool.length; pi++) {
                var cand = rawPool[pi];
                if (!cand || cand.isVod || cand.isSeries) continue;
                fallbackPool.push(cand);
                if (isPlaceholderChannelName(cand.name) && cand !== curSelectedCh) continue;
                if (cand === curSelectedCh && !isPlaceholderChannelName(cand.name)) {
                    startMappedIdx = pool.length;
                }
                pool.push(cand);
            }
        }
        if (pool.length === 0) {
            pool = fallbackPool;
        }
        if (startMappedIdx < 0) {
            startMappedIdx = 0;
        }
        var maxAssign = (multiViewLayout === '1x2') ? 2 : 4;
        var avSettleDelay = avplayLastClosedAt > 0 ? Math.max(0, 120 - (Date.now() - avplayLastClosedAt)) : 0;
        for (var s = 0; s < 4; s++) {
            teardownMultiViewTile(s);
            multiViewSlots[s] = (s < maxAssign && pool[startMappedIdx + s]) ? pool[startMappedIdx + s] : null;
        }
        syncMultiViewUi();
        for (var i = 0; i < maxAssign; i++) {
            (function(tileIndex, slotCh) {
                if (!slotCh) return;
                setTimeout(function() {
                    if (!multiViewOpen || multiViewSlots[tileIndex] !== slotCh) return;
                    assignChannelToMultiViewTile(tileIndex, slotCh);
                }, avSettleDelay + (tileIndex * 180));
            })(i, multiViewSlots[i]);
        }
    }
    function closeMultiViewOverlay() {
        multiViewOpen = false;
        closeMultiViewChannelPicker();
        for (var i = 0; i < 4; i++) {
            teardownMultiViewTile(i);
            multiViewSlots[i] = null;
        }
        var ov = document.getElementById('multiview-overlay');
        if (ov) ov.classList.remove('active');
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
    }
    function toggleMultiViewLayout() {
        multiViewLayout = (multiViewLayout === '2x2') ? '1x2' : '2x2';
        if (multiViewLayout === '1x2') {
            teardownMultiViewTile(2);
            teardownMultiViewTile(3);
            multiViewSlots[2] = null;
            multiViewSlots[3] = null;
        } else {
            var pool = buildMultiViewPickerChannelPool('');
            var usedMap = {};
            for (var u = 0; u < 2; u++) {
                if (multiViewSlots[u]) {
                    usedMap[String(multiViewSlots[u].id) + '|' + String(multiViewSlots[u].name)] = true;
                }
            }
            var unusedCands = [];
            for (var pi = 0; pi < pool.length; pi++) {
                if (isPlaceholderChannelName(pool[pi].name)) continue;
                var pKey = String(pool[pi].id) + '|' + String(pool[pi].name);
                if (!usedMap[pKey]) {
                    unusedCands.push(pool[pi]);
                }
            }
            var nextCandIdx = 0;
            for (var s = 2; s < 4; s++) {
                if (!multiViewSlots[s]) {
                    var pickedCand = unusedCands[nextCandIdx] || pool[s] || null;
                    if (pickedCand) {
                        nextCandIdx++;
                        assignChannelToMultiViewTile(s, pickedCand);
                    }
                }
            }
        }
        syncMultiViewUi();
    }
    function promoteMultiViewTileToFullscreen() {
        var ch = multiViewSlots[multiViewFocusIdx];
        closeMultiViewOverlay();
        if (ch) {
            setOverlayVisible(false);
            playItem(ch);
        }
    }
    function handleMultiViewKeydown(e, k) {
        if (k.isBack) {
            e.preventDefault();
            if (multiViewPickerOpen) {
                closeMultiViewChannelPicker();
            } else {
                closeMultiViewOverlay();
            }
            return true;
        }
        if (multiViewPickerOpen) {
            if (k.isInputFocused) {
                var filtEl = document.getElementById('inp-mv-filter');
                if (k.isDown) {
                    e.preventDefault();
                    if (filtEl && typeof filtEl.blur === 'function') filtEl.blur();
                    if (multiViewPickerRows.length > 0) {
                        multiViewPickerFocusArea = 'list';
                        multiViewPickerFocusIdx = 0;
                    } else {
                        multiViewPickerFocusArea = 'close';
                    }
                    updateMultiViewPickerFocus();
                    return true;
                }
                if (k.isEnter) {
                    e.preventDefault();
                    if (filtEl && typeof filtEl.blur === 'function') filtEl.blur();
                    if (multiViewPickerItems.length === 1) {
                        selectMultiViewPickerChannel(0);
                    } else if (multiViewPickerRows.length > 0) {
                        multiViewPickerFocusArea = 'list';
                        multiViewPickerFocusIdx = 0;
                        updateMultiViewPickerFocus();
                    }
                    return true;
                }
                if (k.isRight && filtEl && (!filtEl.value || filtEl.selectionStart === filtEl.value.length)) {
                    e.preventDefault();
                    if (typeof filtEl.blur === 'function') filtEl.blur();
                    multiViewPickerFocusArea = 'close';
                    updateMultiViewPickerFocus();
                    return true;
                }
                return true;
            }
            e.preventDefault();
            if (k.isYellow) {
                closeMultiViewChannelPicker();
                return true;
            }
            var rowCount = multiViewPickerRows.length;
            if (multiViewPickerFocusArea === 'filter') {
                if (k.isDown) {
                    if (rowCount > 0) {
                        multiViewPickerFocusArea = 'list';
                        multiViewPickerFocusIdx = 0;
                    } else {
                        multiViewPickerFocusArea = 'close';
                    }
                    updateMultiViewPickerFocus();
                } else if (k.isRight) {
                    multiViewPickerFocusArea = 'close';
                    updateMultiViewPickerFocus();
                } else if (k.isEnter) {
                    var fIn = document.getElementById('inp-mv-filter');
                    if (fIn && typeof fIn.focus === 'function') fIn.focus();
                }
                return true;
            }
            if (multiViewPickerFocusArea === 'close') {
                if (k.isLeft) {
                    multiViewPickerFocusArea = 'filter';
                    updateMultiViewPickerFocus();
                } else if (k.isDown && rowCount > 0) {
                    multiViewPickerFocusArea = 'list';
                    multiViewPickerFocusIdx = 0;
                    updateMultiViewPickerFocus();
                } else if (k.isEnter) {
                    closeMultiViewChannelPicker();
                }
                return true;
            }
            if (k.isDown) {
                if (rowCount > 0 && multiViewPickerFocusIdx < rowCount - 1) {
                    multiViewPickerFocusIdx++;
                    updateMultiViewPickerFocus();
                }
            } else if (k.isUp) {
                if (multiViewPickerFocusIdx > 0) {
                    multiViewPickerFocusIdx--;
                    updateMultiViewPickerFocus();
                } else {
                    multiViewPickerFocusArea = 'filter';
                    updateMultiViewPickerFocus();
                }
            } else if (k.isChDown) {
                if (rowCount > 0) {
                    multiViewPickerFocusIdx = Math.min(rowCount - 1, multiViewPickerFocusIdx + 8);
                    updateMultiViewPickerFocus();
                }
            } else if (k.isChUp) {
                if (rowCount > 0) {
                    multiViewPickerFocusIdx = Math.max(0, multiViewPickerFocusIdx - 8);
                    updateMultiViewPickerFocus();
                }
            } else if (k.isRight) {
                multiViewPickerFocusArea = 'close';
                updateMultiViewPickerFocus();
            } else if (k.isLeft) {
                multiViewPickerFocusArea = 'filter';
                updateMultiViewPickerFocus();
            } else if (k.isEnter) {
                selectMultiViewPickerChannel(multiViewPickerFocusIdx);
            }
            return true;
        }
        if (k.isInputFocused) {
            return true;
        }
        e.preventDefault();
        if (k.isRed) {
            var retryCh = multiViewSlots[multiViewFocusIdx];
            if (retryCh) {
                showToast('Retrying Tile ' + (multiViewFocusIdx + 1) + '...');
                assignChannelToMultiViewTile(multiViewFocusIdx, retryCh, false);
            }
            return true;
        } else if (k.isGreen) {
            toggleMultiViewLayout();
            return true;
        } else if (k.isYellow) {
            openMultiViewChannelPicker();
            return true;
        } else if (k.isBlue) {
            promoteMultiViewTileToFullscreen();
            return true;
        }
        var maxTiles = (multiViewLayout === '1x2') ? 2 : 4;
        if (multiViewFocusArea === 'toolbar') {
            if (k.isRight) {
                multiViewToolbarIdx = (multiViewToolbarIdx + 1) % 4;
                syncMultiViewUi();
            } else if (k.isLeft) {
                multiViewToolbarIdx = (multiViewToolbarIdx + 3) % 4;
                syncMultiViewUi();
            } else if (k.isDown) {
                multiViewFocusArea = 'grid';
                syncMultiViewUi();
            } else if (k.isEnter) {
                if (multiViewToolbarIdx === 0) {
                    toggleMultiViewLayout();
                } else if (multiViewToolbarIdx === 1) {
                    multiViewFocusArea = 'grid';
                    syncMultiViewUi();
                    openMultiViewChannelPicker();
                } else if (multiViewToolbarIdx === 2) {
                    promoteMultiViewTileToFullscreen();
                } else if (multiViewToolbarIdx === 3) {
                    closeMultiViewOverlay();
                }
            }
            return true;
        }
        if (k.isRight) {
            multiViewFocusIdx = (multiViewFocusIdx + 1) % maxTiles;
            syncMultiViewUi();
        } else if (k.isLeft) {
            multiViewFocusIdx = (multiViewFocusIdx - 1 + maxTiles) % maxTiles;
            syncMultiViewUi();
        } else if (k.isDown) {
            if (maxTiles === 4 && multiViewFocusIdx < 2) {
                multiViewFocusIdx += 2;
                syncMultiViewUi();
            }
        } else if (k.isUp) {
            if (maxTiles === 4 && multiViewFocusIdx >= 2) {
                multiViewFocusIdx -= 2;
            } else {
                multiViewFocusArea = 'toolbar';
            }
            syncMultiViewUi();
        } else if (k.isEnter) {
            multiViewAudioIdx = multiViewFocusIdx;
            syncMultiViewUi();
            showToast('Audio focus: Tile ' + (multiViewAudioIdx + 1));
        }
        return true;
    }

    // --- 6. Custom Remote Button Remapping ---
    var DEFAULT_PLAYER_KEYMAP = {
        ok: 'default',
        left: 'default',
        right: 'default',
        up: 'default',
        down: 'default',
        red: 'audio_track',
        green: 'aspect_ratio',
        yellow: 'favorite',
        blue: 'subtitles',
        ch_up: 'channel_up',
        ch_down: 'channel_down'
    };
    var DEFAULT_GUIDE_KEYMAP = {
        red: 'sort',
        green: 'search',
        yellow: 'favorite',
        blue: 'filter',
        ch_up: 'page_up',
        ch_down: 'page_down'
    };
    var KEYMAP_PLAYER_ACTIONS = [
        { id: 'default', label: 'Default Action' },
        { id: 'audio_track', label: 'Cycle Audio Track' },
        { id: 'aspect_ratio', label: 'Toggle Aspect Ratio' },
        { id: 'subtitles', label: 'Cycle Subtitles' },
        { id: 'favorite', label: 'Toggle Favorite' },
        { id: 'epg_2d', label: 'Open 2D EPG Guide' },
        { id: 'multiview', label: 'Open Multi-View Split-Screen' },
        { id: 'timeshift_pause', label: 'Live Time-Shift Pause/Resume' },
        { id: 'tracks', label: 'Open Audio/Subs & Sync Drawer' },
        { id: 'record', label: 'Start / Stop Recording' },
        { id: 'channel_editor', label: 'Open Channel Editor' },
        { id: 'stats_hud', label: 'Toggle Live Telemetry HUD' },
        { id: 'recall_channel', label: 'Recall Previous Live Channel' },
        { id: 'toggle_mini_pip', label: 'Toggle Guide Mini-PiP' },
        { id: 'channel_up', label: 'Next Live Channel' },
        { id: 'channel_down', label: 'Previous Live Channel' },
        { id: 'show_info', label: 'Show Channel Info / OSD' }
    ];
    var KEYMAP_GUIDE_ACTIONS = [
        { id: 'default', label: 'Default Action' },
        { id: 'sort', label: 'Cycle Sort Order' },
        { id: 'search', label: 'Open Global Search' },
        { id: 'favorite', label: 'Toggle Favorite / Pin' },
        { id: 'filter', label: 'Filter Current List' },
        { id: 'epg_2d', label: 'Open 2D EPG Guide' },
        { id: 'multiview', label: 'Open Multi-View Split-Screen' },
        { id: 'custom_groups', label: 'Open Custom Groups Manager' },
        { id: 'channel_editor', label: 'Open Channel & Group Editor' },
        { id: 'merged_playlists', label: 'Toggle All Playlists View' },
        { id: 'settings', label: 'Open Settings' },
        { id: 'page_up', label: 'Page Up' },
        { id: 'page_down', label: 'Page Down' }
    ];
    function loadRemoteKeymap(mode) {
        var normMode = (mode === 'guide') ? 'guide' : 'player';
        if (!loadRemoteKeymap._cache) {
            loadRemoteKeymap._cache = { guide: null, player: null };
        }
        if (loadRemoteKeymap._cache[normMode]) {
            return loadRemoteKeymap._cache[normMode];
        }
        var defs = (normMode === 'guide') ? DEFAULT_GUIDE_KEYMAP : DEFAULT_PLAYER_KEYMAP;
        var saved = safeGetJson(normMode === 'guide' ? 'cfg_keymap_guide' : 'cfg_keymap_player', null);
        var out = {};
        var keys = Object.keys(defs);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            out[k] = (saved && typeof saved[k] === 'string' && saved[k]) ? saved[k] : defs[k];
        }
        loadRemoteKeymap._cache[normMode] = out;
        return out;
    }
    function saveRemoteKeymap(mode, mapObj) {
        var normMode = (mode === 'guide') ? 'guide' : 'player';
        var defs = (normMode === 'guide') ? DEFAULT_GUIDE_KEYMAP : DEFAULT_PLAYER_KEYMAP;
        var clean = {};
        var keys = Object.keys(defs);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            clean[k] = (mapObj && typeof mapObj[k] === 'string' && mapObj[k]) ? mapObj[k] : defs[k];
        }
        if (!loadRemoteKeymap._cache) {
            loadRemoteKeymap._cache = { guide: null, player: null };
        }
        loadRemoteKeymap._cache[normMode] = clean;
        safeSetStorage(normMode === 'guide' ? 'cfg_keymap_guide' : 'cfg_keymap_player', JSON.stringify(clean));
    }
    function resetRemoteKeymap(mode) {
        var defs = (mode === 'guide') ? DEFAULT_GUIDE_KEYMAP : DEFAULT_PLAYER_KEYMAP;
        saveRemoteKeymap(mode, defs);
    }
    function resolveMappedRemoteAction(mode, keyName) {
        var defs = (mode === 'guide') ? DEFAULT_GUIDE_KEYMAP : DEFAULT_PLAYER_KEYMAP;
        var map = loadRemoteKeymap(mode);
        var assigned = map[keyName] || defs[keyName] || 'default';
        if (assigned === defs[keyName] || assigned === 'default') {
            return '';
        }
        return assigned;
    }
    function executeRemappedAction(actionId) {
        if (!actionId || actionId === 'default') return false;
        if (actionId === 'epg_2d') {
            epgViewMode = 'grid';
            openEpgModal(uiVisible ? currentItems[itemIdx] : currentPlayingItem);
            return true;
        }
        if (actionId === 'multiview') { openMultiViewOverlay(); return true; }
        if (actionId === 'custom_groups') { openCustomGroupsModal(); return true; }
        if (actionId === 'channel_editor') { openChannelEditorModal('channel'); return true; }
        if (actionId === 'merged_playlists') { toggleMergedPlaylistsMode(); return true; }
        if (actionId === 'timeshift_pause') { toggleLiveTimeshiftPause(); return true; }
        if (actionId === 'tracks') { openTracksModal('audio'); return true; }
        if (actionId === 'record') { toggleStreamRecording(); return true; }
        if (actionId === 'audio_track') { cycleAudioTrack(); return true; }
        if (actionId === 'aspect_ratio') { toggleAspectRatio(); return true; }
        if (actionId === 'subtitles') { cycleSubtitles(); return true; }
        if (actionId === 'favorite') {
            var targetFav = uiVisible ? currentItems[itemIdx] : currentPlayingItem;
            if (targetFav) toggleFavorite(targetFav);
            return true;
        }
        if (actionId === 'search') { openSearch(); return true; }
        if (actionId === 'sort') { cycleCurrentSortMode(); return true; }
        if (actionId === 'filter') { openFilterModal(activeCol === 'cats' ? 'cats' : 'items'); return true; }
        if (actionId === 'settings') { openSettings(); return true; }
        if (actionId === 'stats_hud') { if (typeof toggleStatsHud === 'function') toggleStatsHud(); return true; }
        if (actionId === 'recall_channel') { if (typeof recallPreviousLiveChannel === 'function') recallPreviousLiveChannel(); return true; }
        if (actionId === 'toggle_mini_pip') { if (typeof toggleGuideMiniPipPreference === 'function') toggleGuideMiniPipPreference(); return true; }
        if (actionId === 'channel_up') { stepFullscreenLiveChannel(1); return true; }
        if (actionId === 'channel_down') { stepFullscreenLiveChannel(-1); return true; }
        if (actionId === 'show_info') {
            if (typeof updateOsdStreamTelemetry === 'function') { updateOsdStreamTelemetry(); }
            showOSD(formatOsdTitle(currentPlayingItem), isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'VOD' : 'LIVE'));
            return true;
        }
        return false;
    }
    function dispatchRemappedKeyIfCustom(mode, flags) {
        var keyName = '';
        if (flags.isRed) keyName = 'red';
        else if (flags.isGreen) keyName = 'green';
        else if (flags.isYellow) keyName = 'yellow';
        else if (flags.isBlue) keyName = 'blue';
        else if (flags.isChUp) keyName = 'ch_up';
        else if (flags.isChDown) keyName = 'ch_down';
        else if (flags.isEnter) keyName = 'ok';
        else if (flags.isLeft) keyName = 'left';
        else if (flags.isRight) keyName = 'right';
        else if (flags.isUp) keyName = 'up';
        else if (flags.isDown) keyName = 'down';
        if (!keyName) return false;
        var customAct = resolveMappedRemoteAction(mode, keyName);
        if (!customAct) return false;
        return executeRemappedAction(customAct);
    }
    function getActionLabel(mode, actId) {
        var arr = (mode === 'guide') ? KEYMAP_GUIDE_ACTIONS : KEYMAP_PLAYER_ACTIONS;
        for (var i = 0; i < arr.length; i++) {
            if (arr[i].id === actId) return arr[i].label;
        }
        return actId;
    }
    function openKeymapModal() {
        keymapModalOpen = true;
        keymapActiveTab = 'player';
        keymapFocusIdx = 0;
        keymapFocusArea = 'rows';
        keymapActionIdx = 1;
        var modal = document.getElementById('keymap-modal');
        if (modal) modal.classList.add('visible');
        var listEl = document.getElementById('km-list');
        if (listEl) listEl.scrollTop = 0;
        renderKeymapModal();
    }
    function closeKeymapModal() {
        keymapModalOpen = false;
        var modal = document.getElementById('keymap-modal');
        if (modal) modal.classList.remove('visible');
    }
    function renderKeymapModal() {
        var listEl = document.getElementById('km-list');
        var tabP = document.getElementById('btn-km-tab-player');
        var tabG = document.getElementById('btn-km-tab-guide');
        var btnReset = document.getElementById('btn-km-reset');
        var btnClose = document.getElementById('btn-km-close');
        if (tabP) {
            tabP.classList.toggle('btn-primary', keymapActiveTab === 'player');
            tabP.classList.toggle('focused', keymapFocusArea === 'tabs' && keymapActiveTab === 'player');
        }
        if (tabG) {
            tabG.classList.toggle('btn-primary', keymapActiveTab === 'guide');
            tabG.classList.toggle('focused', keymapFocusArea === 'tabs' && keymapActiveTab === 'guide');
        }
        if (btnReset) btnReset.classList.toggle('focused', keymapFocusArea === 'actions' && keymapActionIdx === 0);
        if (btnClose) btnClose.classList.toggle('focused', keymapFocusArea === 'actions' && keymapActionIdx === 1);
        if (!listEl) return;
        var prevScroll = listEl.scrollTop || 0;
        var map = loadRemoteKeymap(keymapActiveTab);
        var keys = Object.keys(map);
        if (keymapFocusIdx >= keys.length) {
            keymapFocusIdx = Math.max(0, keys.length - 1);
        }
        var actionsPool = (keymapActiveTab === 'guide') ? KEYMAP_GUIDE_ACTIONS : KEYMAP_PLAYER_ACTIONS;
        var keyLabels = {
            ok: 'OK / Enter', left: 'Left Arrow', right: 'Right Arrow', up: 'Up Arrow', down: 'Down Arrow',
            red: 'Red Button (R)', green: 'Green Button (G)', yellow: 'Yellow Button (Y)', blue: 'Blue Button (B)',
            ch_up: 'Channel + / PgUp', ch_down: 'Channel - / PgDn'
        };
        listEl.innerHTML = '';
        var selectedRowEl = null;
        for (var i = 0; i < keys.length; i++) {
            (function(kName, idx) {
                var isSel = (keymapFocusArea === 'rows' && idx === keymapFocusIdx);
                var row = document.createElement('div');
                row.className = 'km-row' + (isSel ? ' selected' : '');
                var kSpan = document.createElement('span');
                kSpan.className = 'km-key-label';
                kSpan.textContent = keyLabels[kName] || kName.toUpperCase();
                var aSpan = document.createElement('span');
                aSpan.className = 'km-action-pill';
                aSpan.textContent = getActionLabel(keymapActiveTab, map[kName]);
                row.appendChild(kSpan);
                row.appendChild(aSpan);
                row.onclick = function() {
                    keymapFocusArea = 'rows';
                    keymapFocusIdx = idx;
                    var curIdx = 0;
                    for (var ai = 0; ai < actionsPool.length; ai++) {
                        if (actionsPool[ai].id === map[kName]) { curIdx = ai; break; }
                    }
                    var nextAct = actionsPool[(curIdx + 1) % actionsPool.length];
                    map[kName] = nextAct.id;
                    saveRemoteKeymap(keymapActiveTab, map);
                    renderKeymapModal();
                    showToast((keyLabels[kName] || kName) + ' -> ' + nextAct.label);
                };
                listEl.appendChild(row);
                if (isSel) {
                    selectedRowEl = row;
                }
            })(keys[i], i);
        }
        listEl.scrollTop = prevScroll;
        if (keymapFocusArea === 'actions') {
            listEl.scrollTop = Math.max(0, (listEl.scrollHeight || 0) - (listEl.clientHeight || 0));
        } else if (selectedRowEl) {
            scrollContainerToElementSafe(listEl, selectedRowEl, {
                pinTop: keymapFocusIdx === 0,
                pinBottom: keymapFocusIdx >= keys.length - 1,
                topPad: 16,
                bottomPad: 22
            });
        }
    }
    function handleKeymapKeydown(e, k) {
        e.preventDefault();
        if (k.isBack) {
            closeKeymapModal();
            return true;
        }
        var map = loadRemoteKeymap(keymapActiveTab);
        var keys = Object.keys(map);
        if (keymapFocusArea === 'tabs') {
            if (k.isLeft || k.isRight) {
                keymapActiveTab = (keymapActiveTab === 'player') ? 'guide' : 'player';
                keymapFocusIdx = 0;
                var kmLEl = document.getElementById('km-list');
                if (kmLEl) kmLEl.scrollTop = 0;
                renderKeymapModal();
            } else if (k.isDown && keys.length > 0) {
                keymapFocusArea = 'rows';
                keymapFocusIdx = 0;
                renderKeymapModal();
            } else if (k.isEnter) {
                keymapActiveTab = (keymapActiveTab === 'player') ? 'guide' : 'player';
                keymapFocusIdx = 0;
                renderKeymapModal();
            }
            return true;
        }
        if (keymapFocusArea === 'actions') {
            if (k.isUp && keys.length > 0) {
                keymapFocusArea = 'rows';
                keymapFocusIdx = keys.length - 1;
                renderKeymapModal();
            } else if (k.isLeft || k.isRight) {
                keymapActionIdx = (keymapActionIdx === 0) ? 1 : 0;
                renderKeymapModal();
            } else if (k.isEnter) {
                var actBtn = document.getElementById(keymapActionIdx === 0 ? 'btn-km-reset' : 'btn-km-close');
                if (actBtn && typeof actBtn.click === 'function') {
                    actBtn.click();
                } else if (keymapActionIdx === 1) {
                    closeKeymapModal();
                }
            }
            return true;
        }
        if (k.isUp && keys.length > 0) {
            if (keymapFocusIdx > 0) {
                keymapFocusIdx = keymapFocusIdx - 1;
            } else {
                keymapFocusArea = 'tabs';
            }
            renderKeymapModal();
        } else if (k.isDown && keys.length > 0) {
            if (keymapFocusIdx < keys.length - 1) {
                keymapFocusIdx = keymapFocusIdx + 1;
            } else {
                keymapFocusArea = 'actions';
                keymapActionIdx = 1;
            }
            renderKeymapModal();
        } else if (k.isLeft || k.isRight) {
            keymapActiveTab = (keymapActiveTab === 'player') ? 'guide' : 'player';
            keymapFocusIdx = 0;
            keymapFocusArea = 'rows';
            var kmListEl = document.getElementById('km-list');
            if (kmListEl) kmListEl.scrollTop = 0;
            renderKeymapModal();
        } else if (k.isEnter && keys[keymapFocusIdx]) {
            var rows = document.querySelectorAll('#km-list .km-row');
            if (rows[keymapFocusIdx] && typeof rows[keymapFocusIdx].onclick === 'function') {
                rows[keymapFocusIdx].onclick();
            }
        }
        return true;
    }

    // --- 7. Audio Sync Offset (A/V Delay), Audio Pass-Through & AFR ---
    function clampAudioSyncMs(rawMs) {
        var n = Math.round((Number(rawMs) || 0) / 50) * 50;
        return Math.max(-1000, Math.min(1000, n));
    }
    function syncAudioDelayUi() {
        var valEl = document.getElementById('tracks-audio-sync-val');
        if (valEl) {
            valEl.textContent = (audioSyncDelayMs > 0 ? '+' : '') + audioSyncDelayMs + ' ms';
        }
        if (selAudioDelayEl) {
            selAudioDelayEl.value = String(audioSyncDelayMs);
        }
    }
    var lastAppliedShakaNegSyncMs = 0;
    function applyAudioSyncDelayMs(msVal) {
        var prevDelayMs = audioSyncDelayMs || 0;
        audioSyncDelayMs = clampAudioSyncMs(msVal);
        safeSetStorage('cfg_audio_delay_ms', String(audioSyncDelayMs));
        syncAudioDelayUi();
        if (avplaySessionOpened && typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.setStreamingProperty === 'function') {
            try {
                webapis.avplay.setStreamingProperty('AUDIO_DELAY', String(audioSyncDelayMs));
            } catch (eAvSync) {}
        }
        if (audioSyncDelayMs > 0 && shakaVideoEl && (window.AudioContext || window.webkitAudioContext)) {
            lastAppliedShakaNegSyncMs = 0;
            try {
                if (!audioDelayCtx) {
                    var AC = window.AudioContext || window.webkitAudioContext;
                    audioDelayCtx = new AC();
                }
                if (audioDelayCtx.state === 'suspended' && typeof audioDelayCtx.resume === 'function') {
                    var resP = audioDelayCtx.resume();
                    if (resP && typeof resP.catch === 'function') {
                        resP.catch(function() {});
                    }
                }
                if (audioDelaySourceBound !== shakaVideoEl) {
                    var srcNode = audioDelayCtx.createMediaElementSource(shakaVideoEl);
                    audioDelayNode = audioDelayCtx.createDelay(1.5);
                    srcNode.connect(audioDelayNode);
                    audioDelayNode.connect(audioDelayCtx.destination);
                    audioDelaySourceBound = shakaVideoEl;
                }
                if (audioDelayNode) {
                    audioDelayNode.delayTime.value = Math.min(1.0, audioSyncDelayMs / 1000);
                }
            } catch (eWebAud) {}
        } else {
            if (audioDelayNode) {
                try { audioDelayNode.delayTime.value = 0; } catch (eWebAud0) {}
            }
            if (audioSyncDelayMs < 0 && activePlaybackBackend === 'shaka' && shakaVideoEl && (isPlayingVod || isPlayingCatchup)) {
                var negDeltaSec = (audioSyncDelayMs - lastAppliedShakaNegSyncMs) / 1000;
                if (Math.abs(negDeltaSec) >= 0.04 && isFinite(shakaVideoEl.currentTime)) {
                    try {
                        var targetT = Math.max(0, shakaVideoEl.currentTime - negDeltaSec);
                        if (!isFinite(shakaVideoEl.duration) || targetT < shakaVideoEl.duration) {
                            shakaVideoEl.currentTime = targetT;
                            lastAppliedShakaNegSyncMs = audioSyncDelayMs;
                        }
                    } catch (eNegSync) {}
                }
            } else if (audioSyncDelayMs === 0 && prevDelayMs < 0) {
                lastAppliedShakaNegSyncMs = 0;
            }
        }
    }
    function stepAudioSyncDelayMs(deltaMs) {
        applyAudioSyncDelayMs(audioSyncDelayMs + deltaMs);
        showToast('Audio Sync: ' + (audioSyncDelayMs > 0 ? '+' : '') + audioSyncDelayMs + ' ms');
    }
    function applyAudioPassthroughAndAfr(isIdleSetup) {
        var ptMode = localStorage.getItem('cfg_audio_passthrough') || 'auto';
        var afrMode = localStorage.getItem('cfg_afr_mode') || 'off';
        if (avplaySessionOpened && typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.setStreamingProperty === 'function') {
            var avState = '';
            try {
                if (typeof webapis.avplay.getState === 'function') {
                    avState = String(webapis.avplay.getState() || '').toUpperCase();
                }
            } catch (eAvSt) {}
            var canSetIdleProps = Boolean(isIdleSetup || !avState || avState === 'IDLE' || avState === 'READY');
            if (!canSetIdleProps) {
                return;
            }
            try {
                if (ptMode === 'passthrough') {
                    webapis.avplay.setStreamingProperty('AUDIO_PASSTHROUGH', 'TRUE');
                } else if (ptMode === 'pcm') {
                    webapis.avplay.setStreamingProperty('AUDIO_PASSTHROUGH', 'FALSE');
                }
            } catch (ePt) {}
            try {
                if (afrMode === 'on') {
                    var udCapable = true;
                    if (webapis.productinfo && typeof webapis.productinfo.isUdPanelSupported === 'function') {
                        udCapable = Boolean(webapis.productinfo.isUdPanelSupported());
                    }
                    if (udCapable) {
                        webapis.avplay.setStreamingProperty('ADAPTIVE_INFO', 'FIXED_MAX_RESOLUTION=3840X2160');
                    }
                }
            } catch (eAfr) {}
        }
    }

    // --- 8. Merged "All Playlists" Unified Live View ---
    function isMergedPlaylistsEnabled() {
        return localStorage.getItem('cfg_merged_playlists') === 'on';
    }
    function saveProfileLiveCatalogSnapshot(profId, genres, channels) {
        if (!profId || !Array.isArray(channels) || channels.length === 0) {
            return;
        }
        profileLiveCatalogCache[profId] = {
            genres: Array.isArray(genres) ? genres.slice() : [],
            channels: channels.slice(0, 10000),
            ts: Date.now()
        };
    }
    function mergeProfileLiveCatalogs(profileList, snapshotsByProfId) {
        var mergedGenres = [
            { id: '*', title: 'All Channels (All Playlists)', censored: false },
            { id: 'fav', title: '★ Favorites', censored: false },
            { id: 'rec', title: '⏱ History', censored: false }
        ];
        var mergedChannels = [];
        var seenChIds = {};
        if (!Array.isArray(profileList)) {
            return { genres: mergedGenres, channels: mergedChannels };
        }
        for (var p = 0; p < profileList.length; p++) {
            var prof = profileList[p];
            if (!prof || !prof.id) continue;
            var snap = snapshotsByProfId[prof.id];
            if (!snap || !Array.isArray(snap.channels) || snap.channels.length === 0) continue;
            var pTag = '[' + (prof.name || ('Playlist ' + (p + 1))) + '] ';
            var gList = Array.isArray(snap.genres) ? snap.genres : [];
            for (var g = 0; g < gList.length; g++) {
                var gr = gList[g];
                if (!gr || gr.id === '*' || gr.id === 'fav' || gr.id === 'rec') continue;
                mergedGenres.push({
                    id: 'mp_' + prof.id + '_' + String(gr.id),
                    title: pTag + String(gr.origTitle || gr.title || 'Category'),
                    censored: Boolean(gr.censored),
                    _sourceProfileId: prof.id
                });
            }
            for (var c = 0; c < snap.channels.length; c++) {
                var ch = snap.channels[c];
                if (!ch) continue;
                var mergedId = 'mp_' + prof.id + '_' + String(ch.id);
                if (seenChIds[mergedId]) continue;
                seenChIds[mergedId] = true;
                var clone = clonePlainObjEs5(ch, {
                    id: mergedId,
                    genreId: ch.genreId ? ('mp_' + prof.id + '_' + String(ch.genreId)) : '*',
                    _sourceProfileId: prof.id,
                    _sourceProfileName: prof.name || 'Playlist'
                });
                mergedChannels.push(clone);
            }
        }
        return { genres: mergedGenres, channels: mergedChannels };
    }
    function applyMergedPlaylistsToLiveState() {
        loadProfiles();
        for (var i = 0; i < profiles.length; i++) {
            var pr = profiles[i];
            if (!pr || !pr.id || profileLiveCatalogCache[pr.id]) continue;
            var rawM3u = m3uRawMemoryCache[pr.id] || localStorage.getItem('m3u_raw_' + pr.id);
            if (rawM3u && typeof parseM3uPlaylistCatalog === 'function') {
                try {
                    var parsedM3u = parseM3uPlaylistCatalog(rawM3u, pr.m3uUrl || '');
                    if (parsedM3u && Array.isArray(parsedM3u.liveChannels) && parsedM3u.liveChannels.length > 0) {
                        saveProfileLiveCatalogSnapshot(pr.id, parsedM3u.liveGenres || [], parsedM3u.liveChannels);
                    }
                } catch (ePm) {}
            }
        }
        var snapKeys = Object.keys(profileLiveCatalogCache);
        if (snapKeys.length < 2) {
            return false;
        }
        var merged = mergeProfileLiveCatalogs(profiles, profileLiveCatalogCache);
        if (merged.channels.length > 0) {
            liveGenres = merged.genres;
            allChannels = merged.channels;
            allChannelsFullLoaded = true;
            applyAllChannelOverridesToList(allChannels);
            channelByIdMap = {};
            for (var ci = 0; ci < allChannels.length; ci++) {
                channelByIdMap[String(allChannels[ci].id)] = allChannels[ci];
            }
            return true;
        }
        return false;
    }
    function toggleMergedPlaylistsMode() {
        var nextOn = !isMergedPlaylistsEnabled();
        safeSetStorage('cfg_merged_playlists', nextOn ? 'on' : 'off');
        if (selMergedPlaylistsEl) selMergedPlaylistsEl.value = nextOn ? 'on' : 'off';
        if (nextOn) {
            var didMerge = applyMergedPlaylistsToLiveState();
            rawCats = liveGenres;
            rebuildGenreChannelCounts();
            catsFilterMemo = null;
            applyColumnFilters();
            renderCats();
            selectCategory(0, true);
            showToast(didMerge ? 'Merged "All Playlists" View Active' : 'All Playlists enabled — load 2+ playlists to merge');
        } else {
            liveGenres = [];
            allChannels = [];
            allChannelsFullLoaded = false;
            switchMode(getModeIndexById('live'));
            showToast('Switched back to Single Active Profile');
        }
    }

    // --- 9. SMB / NAS Network Recording & Live Time-Shift Pause/Rewind ---
    function saveAndTestNasTarget() {
        var targetVal = inpNasTargetEl ? String(inpNasTargetEl.value || '').trim() : '';
        var nasUser = inpNasUserEl ? String(inpNasUserEl.value || '').trim() : String(localStorage.getItem('cfg_nas_user') || '').trim();
        var nasPass = inpNasPassEl ? String(inpNasPassEl.value || '') : String(localStorage.getItem('cfg_nas_pass') || '');
        var autoExp = selNasAutoExportEl ? (selNasAutoExportEl.value === 'on') : false;
        safeSetStorage('cfg_nas_target', targetVal);
        safeSetStorage('cfg_nas_user', nasUser);
        safeSetStorage('cfg_nas_pass', nasPass);
        safeSetStorage('cfg_nas_auto_export', autoExp ? 'on' : 'off');
        if (nasTestStatusEl) nasTestStatusEl.textContent = 'Testing NAS/LAN target...';
        proxyFetch(api.proxyUrl + '/record?action=nas_config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ target: targetVal, autoExport: autoExp, username: nasUser, password: nasPass })
        }).then(function(r) { return r.json(); }).then(function(cfgRes) {
            if (!cfgRes || !cfgRes.ok) {
                var errMsg = (cfgRes && cfgRes.error) ? cfgRes.error : 'Invalid NAS target';
                if (nasTestStatusEl) nasTestStatusEl.textContent = 'Error: ' + errMsg;
                showToast('NAS Config Error: ' + errMsg);
                return;
            }
            return proxyFetch(api.proxyUrl + '/record?action=nas_test&target=' + encodeURIComponent(targetVal))
                .then(function(tr) { return tr.json(); })
                .then(function(tRes) {
                    if (tRes && tRes.ok) {
                        if (nasTestStatusEl) nasTestStatusEl.textContent = tRes.message || 'NAS Target Verified';
                        showToast(tRes.message || 'NAS Target Verified');
                    } else {
                        var tErr = (tRes && tRes.error) ? tRes.error : 'NAS test failed';
                        if (nasTestStatusEl) nasTestStatusEl.textContent = 'Error: ' + tErr;
                        showToast('NAS Test Failed: ' + tErr);
                    }
                });
        }).catch(function(e) {
            if (nasTestStatusEl) nasTestStatusEl.textContent = 'Proxy unreachable';
            showToast('NAS test failed: ' + (e && e.message ? e.message : 'network error'));
        });
    }
    function exportSelectedDvrClipToNas() {
        var clip = dvrModalItems[dvrModalIdx];
        if (!clip || !clip.fileName) {
            showToast('Select a finished DVR clip first');
            return;
        }
        showToast('Copying ' + clip.fileName + ' to NAS...');
        proxyFetch(api.proxyUrl + '/record?action=nas_export&file=' + encodeURIComponent(clip.fileName))
            .then(function(r) { return r.json(); })
            .then(function(res) {
                if (res && res.ok) {
                    showToast('Copied to NAS: ' + (res.exported && res.exported.destination ? res.exported.destination : clip.fileName));
                } else {
                    showToast('NAS Copy Error: ' + ((res && res.error) ? res.error : 'Configure NAS target in Settings -> System'));
                }
            }).catch(function() {
                showToast('NAS copy failed — verify proxy & NAS settings');
            });
    }
    function isTimeshiftEnabled() {
        return (localStorage.getItem('cfg_timeshift_enabled') || 'on') !== 'off';
    }
    function updateTimeshiftOsdUi() {
        var bar = document.getElementById('osd-timeshift-bar');
        var btnToggle = document.getElementById('btn-ts-toggle');
        var fill = document.getElementById('osd-ts-fill');
        var stat = document.getElementById('osd-ts-status');
        if (!bar) return;
        if (!liveTimeshiftActive && !liveTimeshiftPaused) {
            bar.style.display = 'none';
            return;
        }
        bar.style.display = 'flex';
        if (btnToggle) {
            if (btnToggle.classList) {
                if (liveTimeshiftPaused) {
                    btnToggle.classList.add('is-paused');
                } else {
                    btnToggle.classList.remove('is-paused');
                }
            }
            var tsToggleText = liveTimeshiftPaused ? tr('btn_resume_live', null, 'Resume') : tr('btn_pause_live', null, 'Pause Live');
            var tsLbl = btnToggle.querySelector ? btnToggle.querySelector('.osd-ts-lbl') : null;
            if (tsLbl) {
                tsLbl.textContent = tsToggleText;
            } else {
                btnToggle.textContent = tsToggleText;
            }
        }
        var pct = Math.min(100, Math.round((liveTimeshiftBufferedSec / 300) * 100));
        if (fill) fill.style.width = Math.max(4, pct) + '%';
        if (stat) {
            if (liveTimeshiftPaused) {
                stat.textContent = 'PAUSED (-' + liveTimeshiftOffsetSec + 's)';
            } else if (liveTimeshiftOffsetSec > 0) {
                stat.textContent = '-' + liveTimeshiftOffsetSec + 's BEHIND LIVE';
            } else {
                stat.textContent = 'BUFFER ' + liveTimeshiftBufferedSec + 's';
            }
        }
    }
    function pollLiveTimeshiftStatus() {
        if (!liveTimeshiftActive) return;
        proxyFetch(api.proxyUrl + '/timeshift/status').then(function(r) { return r.json(); }).then(function(d) {
            if (!liveTimeshiftActive) return;
            if (d && d.ok) {
                liveTimeshiftBufferedSec = Math.max(liveTimeshiftBufferedSec, Number(d.bufferedSec || 0));
                if (liveTimeshiftPaused) {
                    liveTimeshiftOffsetSec = Math.min(300, liveTimeshiftOffsetSec + 1);
                }
                updateTimeshiftOsdUi();
            }
        }).catch(function() {});
    }
    function buildTimeshiftStreamUrl(seekSec) {
        if (!api || !api.proxyUrl) return '';
        var sec = Math.max(0, Math.round(Number(seekSec) || 0));
        return api.proxyUrl + '/timeshift/stream?seekSec=' + encodeURIComponent(String(sec)) + '&_ts=' + Date.now();
    }
    function switchPlaybackToTimeshiftOffset(seekSec) {
        if (!liveTimeshiftActive || !currentPlayingItem) return;
        var tsStreamUrl = buildTimeshiftStreamUrl(seekSec);
        if (!tsStreamUrl) return;
        if (activePlaybackBackend === 'avplay' && typeof webapis !== 'undefined' && webapis.avplay) {
            try {
                closeAvPlaySafely(false);
                webapis.avplay.open(tsStreamUrl);
                avplaySessionOpened = true;
                avplayActiveUrl = tsStreamUrl;
                applyAvPlayDisplayRect(null, false, { preparingSession: true, skipReopen: true });
                webapis.avplay.prepareAsync(function() {
                    if (!liveTimeshiftActive || liveTimeshiftPaused) return;
                    try { webapis.avplay.play(); } catch (eTsAvPlay) {}
                }, function() {});
            } catch (eTsAvOpen) {}
        } else if (shakaVideoEl) {
            try {
                shakaVideoEl.src = tsStreamUrl;
                var prTsLoad = shakaVideoEl.play();
                if (prTsLoad && typeof prTsLoad.catch === 'function') prTsLoad.catch(function() {});
            } catch (eTsShaka) {}
        }
    }
    function startLiveTimeshiftSession(chObj, opts) {
        if (!chObj || liveTimeshiftActive) return;
        liveTimeshiftActive = true;
        liveTimeshiftBufferedSec = 0;
        var shouldCloseAvFirst = Boolean(activePlaybackBackend === 'avplay' && typeof closeAvPlaySafely === 'function');
        if (shouldCloseAvFirst) {
            try { closeAvPlaySafely(false); } catch (eCloseTs) {}
        }
        api.resolveStream(chObj, false).then(function(rawUrl) {
            var clean = String(rawUrl || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
            if (!clean || !liveTimeshiftActive) return;
            var tsHdrs = (typeof resolveEffectivePortalHeaders === 'function') ? resolveEffectivePortalHeaders(getActiveProfile(), chObj) : {};
            var startUrl = api.proxyUrl + '/timeshift/start?url=' + encodeURIComponent(clean) + '&name=' + encodeURIComponent(chObj.name || 'Live');
            if (tsHdrs && tsHdrs.userAgent) startUrl += '&ua=' + encodeURIComponent(tsHdrs.userAgent);
            if (tsHdrs && tsHdrs.httpReferer) startUrl += '&referer=' + encodeURIComponent(tsHdrs.httpReferer);
            if (tsHdrs && tsHdrs.cookie) startUrl += '&cookie=' + encodeURIComponent(tsHdrs.cookie);
            return proxyFetch(startUrl).then(function(r) { return r.json(); }).then(function(res) {
                if (res && res.ok && opts && opts.autoPlayStream && liveTimeshiftActive && !liveTimeshiftPaused) {
                    switchPlaybackToTimeshiftOffset(liveTimeshiftOffsetSec);
                }
            }).catch(function() {});
        }).catch(function() {});
        if (liveTimeshiftPollTimer) clearInterval(liveTimeshiftPollTimer);
        liveTimeshiftPollTimer = setInterval(pollLiveTimeshiftStatus, 1000);
        updateTimeshiftOsdUi();
    }
    function toggleLiveTimeshiftPause() {
        if (!currentPlayingItem || isPlayingVod || isPlayingCatchup) return;
        var justStartedTs = false;
        if (!liveTimeshiftActive) {
            justStartedTs = true;
            startLiveTimeshiftSession(currentPlayingItem);
        }
        liveTimeshiftPaused = !liveTimeshiftPaused;
        if (liveTimeshiftPaused) {
            isPaused = true;
            if (shakaVideoEl && activePlaybackBackend === 'shaka') {
                try { shakaVideoEl.pause(); } catch (eP1) {}
            } else if (!justStartedTs && activePlaybackBackend === 'avplay' && typeof webapis !== 'undefined' && webapis.avplay) {
                try { webapis.avplay.pause(); } catch (eP2) {}
            }
            showOSD(formatOsdTitle(currentPlayingItem), 'TIMESHIFT PAUSED');
        } else {
            isPaused = false;
            if (liveTimeshiftActive && (liveTimeshiftOffsetSec > 2 || activePlaybackBackend === 'avplay')) {
                switchPlaybackToTimeshiftOffset(liveTimeshiftOffsetSec);
            } else if (shakaVideoEl && activePlaybackBackend === 'shaka') {
                try {
                    var prTs1 = shakaVideoEl.play();
                    if (prTs1 && typeof prTs1.catch === 'function') prTs1.catch(function() {});
                } catch (eR1) {}
            } else if (activePlaybackBackend === 'avplay' && typeof webapis !== 'undefined' && webapis.avplay) {
                try { webapis.avplay.play(); } catch (eR2) {}
            }
            showOSD(formatOsdTitle(currentPlayingItem), liveTimeshiftOffsetSec > 0 ? ('TIMESHIFT -' + liveTimeshiftOffsetSec + 's') : 'LIVE');
        }
        updateTimeshiftOsdUi();
    }
    function seekLiveTimeshiftBy(deltaSec) {
        if (!currentPlayingItem || isPlayingVod || isPlayingCatchup) return;
        if (!liveTimeshiftActive) {
            startLiveTimeshiftSession(currentPlayingItem, { autoPlayStream: true });
        }
        liveTimeshiftOffsetSec = Math.max(0, Math.min(Math.max(liveTimeshiftBufferedSec, 60), liveTimeshiftOffsetSec - deltaSec));
        var handledByShakaSeekable = false;
        if (shakaVideoEl && activePlaybackBackend === 'shaka' && shakaVideoEl.seekable && shakaVideoEl.seekable.length > 0) {
            try {
                var endEdge = shakaVideoEl.seekable.end(shakaVideoEl.seekable.length - 1);
                var startEdge = shakaVideoEl.seekable.start(0);
                if ((endEdge - startEdge) > 5) {
                    shakaVideoEl.currentTime = Math.max(startEdge, Math.min(endEdge, endEdge - liveTimeshiftOffsetSec));
                    handledByShakaSeekable = true;
                }
            } catch (eSk) {}
        }
        if (!handledByShakaSeekable && liveTimeshiftActive && !liveTimeshiftPaused) {
            switchPlaybackToTimeshiftOffset(liveTimeshiftOffsetSec);
        }
        updateTimeshiftOsdUi();
        showOSD(formatOsdTitle(currentPlayingItem), liveTimeshiftOffsetSec > 0 ? ('TIMESHIFT -' + liveTimeshiftOffsetSec + 's') : 'LIVE');
    }
    function jumpLiveTimeshiftToEdge() {
        liveTimeshiftPaused = false;
        liveTimeshiftOffsetSec = 0;
        isPaused = false;
        if (shakaVideoEl && activePlaybackBackend === 'shaka' && shakaVideoEl.seekable && shakaVideoEl.seekable.length > 0) {
            try {
                shakaVideoEl.currentTime = shakaVideoEl.seekable.end(shakaVideoEl.seekable.length - 1);
                var prTs2 = shakaVideoEl.play();
                if (prTs2 && typeof prTs2.catch === 'function') prTs2.catch(function() {});
            } catch (eJL) {}
        } else if (liveTimeshiftActive) {
            switchPlaybackToTimeshiftOffset(0);
        } else if (activePlaybackBackend === 'avplay' && typeof webapis !== 'undefined' && webapis.avplay) {
            try { webapis.avplay.play(); } catch (eJLA) {}
        }
        updateTimeshiftOsdUi();
        if (currentPlayingItem) {
            showOSD(formatOsdTitle(currentPlayingItem), 'LIVE');
        }
    }
    function stopLiveTimeshiftClient(silent) {
        if (liveTimeshiftPollTimer) {
            clearInterval(liveTimeshiftPollTimer);
            liveTimeshiftPollTimer = null;
        }
        var wasActive = liveTimeshiftActive;
        liveTimeshiftActive = false;
        liveTimeshiftPaused = false;
        liveTimeshiftOffsetSec = 0;
        liveTimeshiftBufferedSec = 0;
        updateTimeshiftOsdUi();
        if (wasActive && api && api.proxyUrl) {
            proxyFetch(api.proxyUrl + '/timeshift/stop', { method: 'POST' }).catch(function() {});
        }
        if (!silent && wasActive) {
            showToast('Returned to Live Edge');
        }
    }

    // --- 10. Auto-Start on TV Boot, Auto-Reconnect & Settings Wiring ---
    function getAutoReconnectMaxAttempts() {
        var raw = localStorage.getItem('cfg_auto_reconnect');
        if (raw === null || raw === '') {
            return 3;
        }
        var parsed = parseInt(raw, 10);
        return isNaN(parsed) ? 3 : Math.max(0, Math.min(10, parsed));
    }
    function applyAutoBootPreference(mode) {
        var clean = (mode === 'app' || mode === 'last_channel') ? mode : 'off';
        safeSetStorage('cfg_auto_boot', clean);
        if (clean === 'last_channel') {
            safeSetStorage('cfg_startup_mode', 'last_channel');
            safeSetStorage('cfg_startup_mode_user_set', '1');
        }
        try {
            if (typeof tizen !== 'undefined' && tizen.application && typeof tizen.application.getCurrentApplication === 'function') {
                localStorage.setItem('cfg_tizen_boot_pref_ack', clean);
            }
        } catch (eBoot) {}
    }

    // --- 11. OLED Ambient Screensaver & Radio Mode (Burn-In Protection) ---
    var ambientScreensaverActive = false;
    var ambientRadioModeActive = false;
    var ambientLastActivityTs = Date.now();
    var ambientDriftStep = 0;
    var ambientClockTimer = null;
    var ambientDriftTimer = null;
    var ambientIdleMonitorTimer = null;
    var AMBIENT_DRIFT_ANCHORS = [
        { xPct: 10, yPct: 14 },
        { xPct: 50, yPct: 14 },
        { xPct: 52, yPct: 48 },
        { xPct: 12, yPct: 48 },
        { xPct: 30, yPct: 24 },
        { xPct: 14, yPct: 30 },
        { xPct: 48, yPct: 30 },
        { xPct: 32, yPct: 44 }
    ];

    function normalizeAmbientTimeoutMin(raw) {
        if (raw === null || typeof raw === 'undefined' || raw === '') {
            return 5;
        }
        var n = parseInt(String(raw), 10);
        if (n === 0 || n === 2 || n === 5 || n === 10) {
            return n;
        }
        return 5;
    }

    function getAmbientTimeoutMin() {
        try {
            return normalizeAmbientTimeoutMin(localStorage.getItem('cfg_ambient_timeout_min'));
        } catch (eAmbCfg) {
            return 5;
        }
    }

    function setAmbientTimeoutMin(val, silent) {
        var norm = normalizeAmbientTimeoutMin(val);
        safeSetStorage('cfg_ambient_timeout_min', String(norm));
        var selEl = document.getElementById('sel-ambient-timeout');
        if (selEl && selEl.value !== String(norm)) {
            selEl.value = String(norm);
        }
        if (norm === 0 && ambientScreensaverActive && !ambientRadioModeActive) {
            hideAmbientScreensaver(true);
        }
        if (!silent && typeof showToast === 'function') {
            var lbl = norm === 0
                ? tr('ambient_timeout_off', null, 'Off')
                : (norm === 2
                    ? tr('ambient_timeout_2', null, '2 Minutes')
                    : (norm === 5
                        ? tr('ambient_timeout_5', null, '5 Minutes (Default)')
                        : tr('ambient_timeout_10', null, '10 Minutes')));
            showToast('✨ ' + tr('ambient_timeout_label', null, 'OLED Ambient Screensaver') + ': ' + lbl);
        }
        return norm;
    }

    function computeAmbientDriftPosition(stepIdx) {
        var idx = Math.abs(parseInt(stepIdx, 10) || 0) % AMBIENT_DRIFT_ANCHORS.length;
        return {
            xPct: AMBIENT_DRIFT_ANCHORS[idx].xPct,
            yPct: AMBIENT_DRIFT_ANCHORS[idx].yPct,
            index: idx
        };
    }

    function isRadioOrAudioOnlyItem(item, catTitle) {
        if (!item || typeof item !== 'object') {
            return false;
        }
        if (item.isRadio === true || String(item.streamType || '').toLowerCase() === 'radio') {
            return true;
        }
        var foldText = function(raw) {
            return String(raw || '').toLowerCase()
                .replace(/[\u00e0\u00e1\u00e2\u00e3\u00e4\u00e5]/g, 'a')
                .replace(/[\u00e8\u00e9\u00ea\u00eb]/g, 'e')
                .replace(/[\u00ec\u00ed\u00ee\u00ef]/g, 'i')
                .replace(/[\u00f2\u00f3\u00f4\u00f5\u00f6]/g, 'o')
                .replace(/[\u00f9\u00fa\u00fb\u00fc]/g, 'u')
                .replace(/\u00e7/g, 'c')
                .replace(/\u00f1/g, 'n')
                .trim();
        };
        var catStr = foldText(catTitle || item.categoryName || item.category || item.group || '');
        var nameStr = foldText(item.name || item.title || '');
        if (catStr && (/\b(radio|radios|raadio|fm\s*radio|webradio|audio\s*only|audio\s*channels|music\s*audio|dab\+?)\b/i.test(catStr) || /(?:\u0440\u0430\u0434\u0438\u043e|\u0631\u0627\u062f\u064a\u0648|\u0625\u0630\u0627\u0639\u0629|\u0627\u0630\u0627\u0639\u0629)/.test(catStr))) {
            return true;
        }
        if (nameStr) {
            if (/\b(webradio|dab\+?|audio\s*only|stingray\s*music|non-?stop\s*music|lounge\s*radio|chill\s*fm)\b/i.test(nameStr)) {
                return true;
            }
            if (/\b\d{2,3}(?:\.\d)?\s*fm\b/i.test(nameStr) || /\bfm\s*\d{2,3}\b/i.test(nameStr)) {
                return true;
            }
            if ((/\b(?:radio|raadio)\b/i.test(nameStr) || /(?:\u0440\u0430\u0434\u0438\u043e|\u0631\u0627\u062f\u064a\u0648|\u0625\u0630\u0627\u0639\u0629|\u0627\u0630\u0627\u0639\u0629)/.test(nameStr)) &&
                !/\b(radio[-\s]?canada|tele|television|tv|hd|fhd|uhd|4k|news)\b/i.test(nameStr)) {
                return true;
            }
        }
        return false;
    }

    function getActiveCategoryTitleSafe() {
        try {
            if (typeof allCategories !== 'undefined' && Array.isArray(allCategories) && typeof catIdx === 'number' && allCategories[catIdx]) {
                return String(allCategories[catIdx].title || allCategories[catIdx].name || '');
            }
        } catch (eCat) {}
        return '';
    }

    function getCategoryTitleForAmbientItem(item) {
        if (item && typeof item === 'object') {
            var directCat = String(item.categoryName || item.category || item.group || '').trim();
            if (directCat) {
                return directCat;
            }
            var gid = String(item.genreId || item.categoryId || item.category_id || '').trim();
            if (gid) {
                try {
                    var pools = [];
                    if (typeof liveGenres !== 'undefined' && Array.isArray(liveGenres)) pools.push(liveGenres);
                    if (typeof allCategories !== 'undefined' && Array.isArray(allCategories)) pools.push(allCategories);
                    for (var p = 0; p < pools.length; p++) {
                        var arr = pools[p];
                        for (var i = 0; i < arr.length; i++) {
                            if (arr[i] && String(arr[i].id) === gid) {
                                var titleFound = String(arr[i].title || arr[i].name || '').trim();
                                if (titleFound) return titleFound;
                            }
                        }
                    }
                } catch (eCatLookup) {}
            }
        }
        return getActiveCategoryTitleSafe();
    }

    function markAmbientUserActivity() {
        ambientLastActivityTs = Date.now();
    }

    function isAmbientScreensaverVisible() {
        return Boolean(ambientScreensaverActive);
    }

    function formatAmbientClockAndDate(nowDate) {
        var d = nowDate instanceof Date ? nowDate : new Date();
        var use12h = (typeof clockFormatPref !== 'undefined' && clockFormatPref === '12h') ||
            (typeof localStorage !== 'undefined' && localStorage.getItem('cfg_clock_format') === '12h');
        var hh = d.getHours();
        var mm = d.getMinutes();
        var mmStr = mm < 10 ? ('0' + mm) : String(mm);
        var timeStr = '';
        if (use12h) {
            var ampm = hh >= 12 ? 'PM' : 'AM';
            var h12 = hh % 12;
            if (h12 === 0) h12 = 12;
            timeStr = h12 + ':' + mmStr + ' ' + ampm;
        } else {
            var hhStr = hh < 10 ? ('0' + hh) : String(hh);
            timeStr = hhStr + ':' + mmStr;
        }
        var dateStr = '';
        try {
            var langCode = (typeof VortixI18n !== 'undefined' && typeof VortixI18n.getLang === 'function') ? VortixI18n.getLang() : 'en';
            dateStr = d.toLocaleDateString(langCode, { weekday: 'long', month: 'short', day: 'numeric' });
        } catch (eDt) {
            dateStr = d.toDateString();
        }
        return { time: timeStr, date: dateStr };
    }

    function renderAmbientOverlayContent() {
        var ov = document.getElementById('ambient-screensaver-overlay');
        if (!ov) return;
        var clkEl = document.getElementById('ambient-clock');
        var dateEl = document.getElementById('ambient-date');
        var pillEl = document.getElementById('ambient-mode-pill');
        var lblEl = document.getElementById('ambient-now-label');
        var titleEl = document.getElementById('ambient-now-title');
        var subEl = document.getElementById('ambient-now-sub');
        var imgEl = document.getElementById('ambient-art-img');
        var fbEl = document.getElementById('ambient-art-fallback');

        var formatted = formatAmbientClockAndDate(new Date());
        if (clkEl) clkEl.textContent = formatted.time;
        if (dateEl) dateEl.textContent = formatted.date;

        var item = (typeof currentPlayingItem !== 'undefined' && currentPlayingItem) ? currentPlayingItem : null;
        var itemCatTitle = getCategoryTitleForAmbientItem(item);
        var radioNow = ambientRadioModeActive || (item && isRadioOrAudioOnlyItem(item, itemCatTitle));
        if (ov.classList) {
            ov.classList.toggle('is-radio', Boolean(radioNow && !isPaused));
        }
        if (pillEl) {
            if (radioNow) {
                pillEl.textContent = '📻 ' + tr('ambient_badge_radio', null, 'RADIO MODE');
            } else if (item && isPaused) {
                pillEl.textContent = '⏸ ' + tr('ambient_badge_paused', null, 'OLED AMBIENT • PAUSED');
            } else {
                pillEl.textContent = '✨ ' + tr('ambient_badge_idle', null, 'OLED AMBIENT');
            }
        }
        if (lblEl) {
            lblEl.textContent = radioNow
                ? tr('ambient_listening_radio', null, 'LISTENING TO RADIO')
                : (item && isPaused
                    ? tr('ambient_paused_label', null, 'PAUSED')
                    : tr('ambient_now_playing', null, 'NOW PLAYING'));
        }
        if (item) {
            var itemName = String(item.name || item.title || 'VortixTV');
            var subText = '';
            try {
                if (typeof getCurrentEpgProgram === 'function') {
                    var prog = getCurrentEpgProgram(item);
                    if (prog && prog.title) {
                        subText = String(prog.title);
                    }
                }
            } catch (eEpgAmb) {}
            if (!subText) {
                if (radioNow) {
                    subText = tr('ambient_radio_sub', null, 'Audio continues playing while screen dims to protect OLED');
                } else if (isPaused) {
                    subText = tr('ambient_paused_sub', null, 'Playback paused — press any key to resume view');
                } else {
                    subText = itemCatTitle || 'VortixTV';
                }
            }
            if (titleEl) titleEl.textContent = itemName;
            if (subEl) subEl.textContent = subText;
            var artSrc = '';
            try {
                var rawArt = item.logo || item.stream_icon || item.cover || item.screenshot_uri || '';
                if (rawArt) {
                    artSrc = (typeof resolveLogoUrl === 'function') ? resolveLogoUrl(rawArt) : String(rawArt);
                }
            } catch (eArt) {}
            if (imgEl && fbEl) {
                if (artSrc) {
                    imgEl.onerror = function() {
                        imgEl.style.display = 'none';
                        fbEl.style.display = 'inline';
                    };
                    imgEl.src = artSrc;
                    imgEl.style.display = 'block';
                    fbEl.style.display = 'none';
                } else {
                    imgEl.style.display = 'none';
                    fbEl.textContent = radioNow ? '📻' : '📺';
                    fbEl.style.display = 'inline';
                }
            }
        } else {
            if (titleEl) titleEl.textContent = 'VortixTV';
            if (subEl) subEl.textContent = tr('ambient_idle_sub', null, 'Screen dimmed to protect your display');
            if (imgEl) imgEl.style.display = 'none';
            if (fbEl) {
                fbEl.textContent = '✨';
                fbEl.style.display = 'inline';
            }
        }
    }

    function applyAmbientDriftStep(stepIdx) {
        var card = document.getElementById('ambient-float-card');
        if (!card) return null;
        var pos = computeAmbientDriftPosition(stepIdx);
        card.style.left = pos.xPct + '%';
        card.style.top = pos.yPct + '%';
        return pos;
    }

    function showAmbientScreensaver(opts) {
        var o = opts || {};
        var ov = document.getElementById('ambient-screensaver-overlay');
        if (!ov) return false;
        ambientScreensaverActive = true;
        ambientRadioModeActive = Boolean(o.isRadio || (currentPlayingItem && isRadioOrAudioOnlyItem(currentPlayingItem, getCategoryTitleForAmbientItem(currentPlayingItem))));
        renderAmbientOverlayContent();
        applyAmbientDriftStep(ambientDriftStep);
        ov.classList.add('visible');
        if (ambientClockTimer) clearInterval(ambientClockTimer);
        if (ambientDriftTimer) clearInterval(ambientDriftTimer);
        ambientClockTimer = setInterval(function() {
            if (!ambientScreensaverActive) return;
            renderAmbientOverlayContent();
        }, 1000);
        ambientDriftTimer = setInterval(function() {
            if (!ambientScreensaverActive) return;
            ambientDriftStep = (ambientDriftStep + 1) % AMBIENT_DRIFT_ANCHORS.length;
            applyAmbientDriftStep(ambientDriftStep);
        }, 20000);
        if (typeof notifyLanRemoteStateChanged === 'function') {
            notifyLanRemoteStateChanged();
        }
        return true;
    }

    function hideAmbientScreensaver(silent) {
        var wasVisible = ambientScreensaverActive;
        ambientScreensaverActive = false;
        ambientRadioModeActive = false;
        ambientLastActivityTs = Date.now();
        if (ambientClockTimer) {
            clearInterval(ambientClockTimer);
            ambientClockTimer = null;
        }
        if (ambientDriftTimer) {
            clearInterval(ambientDriftTimer);
            ambientDriftTimer = null;
        }
        var ov = document.getElementById('ambient-screensaver-overlay');
        if (ov && ov.classList) {
            ov.classList.remove('visible');
            ov.classList.remove('is-radio');
        }
        if (wasVisible && typeof notifyLanRemoteStateChanged === 'function') {
            notifyLanRemoteStateChanged();
        }
        return wasVisible;
    }

    function toggleAmbientScreensaver(opts) {
        if (ambientScreensaverActive) {
            hideAmbientScreensaver(false);
            return false;
        }
        return showAmbientScreensaver(opts || { manual: true });
    }

    function checkAmbientIdleTick() {
        if (typeof document !== 'undefined' && document.hidden) {
            return;
        }
        if (ambientScreensaverActive) {
            renderAmbientOverlayContent();
            return;
        }
        var timeoutMin = getAmbientTimeoutMin();
        if (timeoutMin <= 0) {
            return;
        }
        var idleMs = Date.now() - ambientLastActivityTs;
        var playingNow = Boolean(typeof currentPlayingItem !== 'undefined' && currentPlayingItem);
        var fullscreenActive = Boolean(!uiVisible && playingNow);
        if (fullscreenActive && !isPaused && isRadioOrAudioOnlyItem(currentPlayingItem, getCategoryTitleForAmbientItem(currentPlayingItem))) {
            if (idleMs >= 15000) {
                showAmbientScreensaver({ isRadio: true, reason: 'radio' });
            }
            return;
        }
        var shouldTriggerIdle = (playingNow && Boolean(isPaused)) || !fullscreenActive;
        if (shouldTriggerIdle && idleMs >= (timeoutMin * 60000)) {
            showAmbientScreensaver({ isRadio: false, reason: (playingNow && isPaused) ? 'paused' : 'idle' });
        }
    }

    function initAmbientScreensaver() {
        var selEl = document.getElementById('sel-ambient-timeout');
        if (selEl) {
            selEl.value = String(getAmbientTimeoutMin());
            if (!selEl._ambientBound) {
                selEl._ambientBound = true;
                selEl.addEventListener('change', function() {
                    setAmbientTimeoutMin(selEl.value, false);
                });
            }
        }
        var ov = document.getElementById('ambient-screensaver-overlay');
        if (ov && !ov._ambientClickBound) {
            ov._ambientClickBound = true;
            ov.addEventListener('click', function(ev) {
                if (ev && ev.stopPropagation) ev.stopPropagation();
                hideAmbientScreensaver(false);
            });
        }
        if (!document._ambientActivityBound) {
            document._ambientActivityBound = true;
            document.addEventListener('mousedown', markAmbientUserActivity);
            document.addEventListener('touchstart', markAmbientUserActivity);
        }
        if (ambientIdleMonitorTimer) {
            clearInterval(ambientIdleMonitorTimer);
        }
        ambientIdleMonitorTimer = setInterval(checkAmbientIdleTick, 10000);
    }

    try {
        window.__VortixAmbient = {
            normalizeAmbientTimeoutMin: normalizeAmbientTimeoutMin,
            getAmbientTimeoutMin: getAmbientTimeoutMin,
            setAmbientTimeoutMin: setAmbientTimeoutMin,
            isRadioOrAudioOnlyItem: isRadioOrAudioOnlyItem,
            computeAmbientDriftPosition: computeAmbientDriftPosition,
            show: showAmbientScreensaver,
            hide: hideAmbientScreensaver,
            toggle: toggleAmbientScreensaver,
            isVisible: isAmbientScreensaverVisible,
            stepDrift: function() {
                ambientDriftStep = (ambientDriftStep + 1) % AMBIENT_DRIFT_ANCHORS.length;
                return applyAmbientDriftStep(ambientDriftStep);
            },
            markActivity: markAmbientUserActivity
        };
    } catch (eExpAmb) {}

    // --- 12. Phone Remote Control Pad Bridge (over LAN) ---
    var lanRemotePollTimer = null;
    var lanRemoteStateTimer = null;
    var lanRemotePollInFlight = false;
    var lanRemotePinSynced = false;

    function dispatchSyntheticTvKey(keyCode, keyName) {
        try {
            var safeKey = String(keyName || '');
            var evt = null;
            if (typeof KeyboardEvent === 'function') {
                try {
                    evt = new KeyboardEvent('keydown', {
                        key: safeKey,
                        code: safeKey,
                        keyCode: keyCode,
                        which: keyCode,
                        bubbles: true,
                        cancelable: true
                    });
                } catch (eKbdCtor) {
                    evt = null;
                }
            }
            if (!evt) {
                evt = document.createEvent('Event');
                evt.initEvent('keydown', true, true);
            }
            try {
                if (evt.keyCode !== keyCode) {
                    Object.defineProperty(evt, 'keyCode', { get: function() { return keyCode; } });
                }
                if (evt.which !== keyCode) {
                    Object.defineProperty(evt, 'which', { get: function() { return keyCode; } });
                }
                if (evt.key !== safeKey) {
                    Object.defineProperty(evt, 'key', { get: function() { return safeKey; } });
                }
                if (typeof evt.code !== 'string' || !evt.code) {
                    Object.defineProperty(evt, 'code', { get: function() { return safeKey; } });
                }
            } catch (eDef) {
                try { evt.keyCode = keyCode; } catch (e1) {}
                try { evt.which = keyCode; } catch (e2) {}
                try { evt.key = safeKey; } catch (e3) {}
                try { evt.code = safeKey; } catch (e4) {}
            }
            document.dispatchEvent(evt);
            return true;
        } catch (eKey) {
            return false;
        }
    }

    function adjustTvAudioVolumeFromRemote(deltaStep) {
        if (typeof tizen !== 'undefined' && tizen.tvaudiocontrol) {
            try {
                if (deltaStep > 0) tizen.tvaudiocontrol.setVolumeUp();
                else tizen.tvaudiocontrol.setVolumeDown();
                var vTiz = tizen.tvaudiocontrol.getVolume();
                showToast('🔊 ' + tr('remote_vol_label', null, 'Volume') + ': ' + vTiz + '%');
                return true;
            } catch (eTvVol) {}
        }
        if (typeof shakaVideoEl !== 'undefined' && shakaVideoEl) {
            try {
                shakaVideoEl.muted = false;
                var nextV = Math.max(0, Math.min(1, Math.round(((shakaVideoEl.volume || 0) + deltaStep) * 10) / 10));
                shakaVideoEl.volume = nextV;
                showToast('🔊 ' + tr('remote_vol_label', null, 'Volume') + ': ' + Math.round(nextV * 100) + '%');
                return true;
            } catch (eHtmlVol) {}
        }
        return false;
    }

    function toggleTvMuteFromRemote() {
        if (typeof tizen !== 'undefined' && tizen.tvaudiocontrol) {
            try {
                var nowMuted = !tizen.tvaudiocontrol.isMute();
                tizen.tvaudiocontrol.setMute(nowMuted);
                showToast(nowMuted ? ('🔇 ' + tr('remote_muted', null, 'Muted')) : ('🔊 ' + tr('remote_unmuted', null, 'Unmuted')));
                return nowMuted;
            } catch (eTvMute) {}
        }
        if (typeof shakaVideoEl !== 'undefined' && shakaVideoEl) {
            try {
                shakaVideoEl.muted = !shakaVideoEl.muted;
                showToast(shakaVideoEl.muted ? ('🔇 ' + tr('remote_muted', null, 'Muted')) : ('🔊 ' + tr('remote_unmuted', null, 'Unmuted')));
                return shakaVideoEl.muted;
            } catch (eHtmlMute) {}
        }
        return false;
    }

    function findChannelForLanRemoteTune(channelId, channelName) {
        var cid = String(channelId || '').trim();
        var cname = String(channelName || '').trim().toLowerCase();
        var pools = [];
        if (typeof allChannels !== 'undefined' && Array.isArray(allChannels)) pools.push(allChannels);
        if (typeof currentItems !== 'undefined' && Array.isArray(currentItems)) pools.push(currentItems);
        var p, i, ch, chId;
        if (cid) {
            for (p = 0; p < pools.length; p++) {
                for (i = 0; i < pools[p].length; i++) {
                    ch = pools[p][i];
                    if (!ch) continue;
                    chId = String(ch.id || ch.stream_id || ch.cmd || '');
                    if (chId && chId === cid) return ch;
                }
            }
        }
        if (cname) {
            for (p = 0; p < pools.length; p++) {
                for (i = 0; i < pools[p].length; i++) {
                    ch = pools[p][i];
                    if (!ch) continue;
                    if (String(ch.name || ch.title || '').trim().toLowerCase() === cname) return ch;
                }
            }
            for (p = 0; p < pools.length; p++) {
                for (i = 0; i < pools[p].length; i++) {
                    ch = pools[p][i];
                    if (!ch) continue;
                    if (String(ch.name || ch.title || '').trim().toLowerCase().indexOf(cname) !== -1) return ch;
                }
            }
        }
        return null;
    }

    function executeLanRemoteCommand(cmd) {
        if (!cmd || typeof cmd !== 'object') return false;
        markAmbientUserActivity();
        var act = String(cmd.action || '').toLowerCase();
        if (act === 'ambient') {
            var ambMode = String(cmd.mode || 'toggle').toLowerCase();
            if (ambMode === 'off') {
                hideAmbientScreensaver(false);
            } else if (ambMode === 'on') {
                showAmbientScreensaver({ manual: true, isRadio: false });
            } else if (ambMode === 'radio') {
                showAmbientScreensaver({ manual: true, isRadio: true });
            } else {
                toggleAmbientScreensaver({ manual: true });
            }
            notifyLanRemoteStateChanged();
            return true;
        }
        if (isAmbientScreensaverVisible()) {
            hideAmbientScreensaver(true);
        }
        if (act === 'search') {
            var q = String(cmd.query || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
            if (!q) return false;
            if (typeof settingsOpen !== 'undefined' && settingsOpen && typeof closeSettings === 'function') {
                closeSettings();
            }
            if (typeof epgModalOpen !== 'undefined' && epgModalOpen && typeof closeEpgModal === 'function') {
                closeEpgModal();
            }
            if (typeof openSearch === 'function') {
                openSearch();
            }
            if (typeof searchInput !== 'undefined' && searchInput) {
                searchInput.value = q;
            }
            if (typeof performSearch === 'function') {
                performSearch(q, { immediate: true });
            }
            if (typeof showToast === 'function') {
                showToast('📱 ' + tr('remote_search_toast', { query: q }, 'Phone Search: ' + q));
            }
            notifyLanRemoteStateChanged();
            return true;
        }
        if (act === 'tune') {
            var targetCh = findChannelForLanRemoteTune(cmd.channelId, cmd.channelName);
            if (!targetCh) {
                if (typeof showToast === 'function') {
                    showToast('📱 ' + tr('remote_channel_not_found', null, 'Channel not found in active catalog'));
                }
                return false;
            }
            if (typeof settingsOpen !== 'undefined' && settingsOpen && typeof closeSettings === 'function') {
                closeSettings();
            }
            if (typeof searchOpen !== 'undefined' && searchOpen && typeof closeSearch === 'function') {
                closeSearch();
            }
            if (typeof epgModalOpen !== 'undefined' && epgModalOpen && typeof closeEpgModal === 'function') {
                closeEpgModal();
            }
            if (typeof closeHomeHub === 'function' && typeof homeHubOpen !== 'undefined' && homeHubOpen) {
                closeHomeHub(true);
            }
            if (typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(targetCh)) {
                if (typeof showToast === 'function') {
                    showToast('📱 ' + String(targetCh.name || targetCh.title || 'Live TV'));
                }
                notifyLanRemoteStateChanged();
                return true;
            }
            if (typeof playItem === 'function') {
                playItem(targetCh);
                if (typeof showToast === 'function') {
                    showToast('📱 ' + String(targetCh.name || targetCh.title || 'Live TV'));
                }
                notifyLanRemoteStateChanged();
                return true;
            }
            return false;
        }
        if (act === 'key') {
            var k = String(cmd.key || '').toLowerCase();
            if (k === 'up') return dispatchSyntheticTvKey(38, 'ArrowUp');
            if (k === 'down') return dispatchSyntheticTvKey(40, 'ArrowDown');
            if (k === 'left') return dispatchSyntheticTvKey(37, 'ArrowLeft');
            if (k === 'right') return dispatchSyntheticTvKey(39, 'ArrowRight');
            if (k === 'ok') return dispatchSyntheticTvKey(13, 'Enter');
            if (k === 'back') return dispatchSyntheticTvKey(27, 'Escape');
            if (k === 'home') {
                if (typeof settingsOpen !== 'undefined' && settingsOpen && typeof closeSettings === 'function') closeSettings();
                if (typeof searchOpen !== 'undefined' && searchOpen && typeof closeSearch === 'function') closeSearch();
                if (typeof epgModalOpen !== 'undefined' && epgModalOpen && typeof closeEpgModal === 'function') closeEpgModal();
                if (typeof vodDetailsModalOpen !== 'undefined' && vodDetailsModalOpen && typeof closeVodDetailsModal === 'function') closeVodDetailsModal();
                if (typeof setOverlayVisible === 'function') setOverlayVisible(true);
                if (typeof openHomeHub === 'function') {
                    openHomeHub();
                } else if (typeof switchMode === 'function') {
                    switchMode('home');
                }
                notifyLanRemoteStateChanged();
                return true;
            }
            if (k === 'epg') {
                if (typeof epgModalOpen !== 'undefined' && epgModalOpen && typeof closeEpgModal === 'function') {
                    closeEpgModal();
                } else if (typeof openEpgModal === 'function') {
                    openEpgModal();
                } else {
                    dispatchSyntheticTvKey(458, 'Guide');
                }
                return true;
            }
            if (k === 'playpause') {
                if (typeof togglePlayPause === 'function' && currentPlayingItem) {
                    togglePlayPause();
                } else {
                    dispatchSyntheticTvKey(10252, 'MediaPlayPause');
                }
                notifyLanRemoteStateChanged();
                return true;
            }
            if (k === 'mute') {
                toggleTvMuteFromRemote();
                notifyLanRemoteStateChanged();
                return true;
            }
            if (k === 'ch_up') return dispatchSyntheticTvKey(427, 'ChannelUp');
            if (k === 'ch_down') return dispatchSyntheticTvKey(428, 'ChannelDown');
            if (k === 'vol_up') return adjustTvAudioVolumeFromRemote(0.1);
            if (k === 'vol_down') return adjustTvAudioVolumeFromRemote(-0.1);
            if (k === 'ambient') {
                toggleAmbientScreensaver({ manual: true });
                return true;
            }
            if (k === 'search_open') {
                if (typeof openSearch === 'function') openSearch();
                return true;
            }
        }
        return false;
    }

    function buildTvRemoteStateSnapshot() {
        var np = null;
        if (typeof currentPlayingItem !== 'undefined' && currentPlayingItem) {
            var epgSub = '';
            try {
                if (typeof getCurrentEpgProgram === 'function') {
                    var prog = getCurrentEpgProgram(currentPlayingItem);
                    if (prog && prog.title) epgSub = String(prog.title);
                }
            } catch (eNpEpg) {}
            var npCatTitle = getCategoryTitleForAmbientItem(currentPlayingItem);
            np = {
                id: String(currentPlayingItem.id || currentPlayingItem.stream_id || currentPlayingItem.cmd || '').slice(0, 120),
                title: String(currentPlayingItem.name || currentPlayingItem.title || 'Live TV').slice(0, 120),
                subtitle: String(epgSub || npCatTitle || '').slice(0, 160),
                mode: (typeof isPlayingVod !== 'undefined' && isPlayingVod) ? 'vod' : 'live',
                isRadio: isRadioOrAudioOnlyItem(currentPlayingItem, npCatTitle)
            };
        }
        var quickChannels = [];
        var seenIds = {};
        var pushQuick = function(ch, isFav, isRecent) {
            if (!ch || quickChannels.length >= 40) return;
            var id = String(ch.id || ch.stream_id || ch.cmd || ch.name || '').trim();
            var name = String(ch.name || ch.title || '').trim();
            if (!id || !name || seenIds[id]) return;
            seenIds[id] = true;
            quickChannels.push({
                id: id.slice(0, 120),
                name: name.slice(0, 96),
                num: ch.number ? String(ch.number).slice(0, 16) : '',
                isFav: Boolean(isFav),
                isRecent: Boolean(isRecent)
            });
        };
        try {
            if (typeof favorites !== 'undefined' && Array.isArray(favorites) && favorites.length > 0 && typeof channelByIdMap !== 'undefined' && channelByIdMap) {
                for (var fi = 0; fi < favorites.length && quickChannels.length < 18; fi++) {
                    var favCh = channelByIdMap[String(favorites[fi])];
                    if (favCh) {
                        pushQuick(favCh, true, false);
                    }
                }
            } else if (typeof allChannels !== 'undefined' && Array.isArray(allChannels)) {
                var favScanCap = Math.min(allChannels.length, 400);
                for (var fi2 = 0; fi2 < favScanCap && quickChannels.length < 18; fi2++) {
                    if (typeof isFavorite === 'function' && isFavorite(allChannels[fi2])) {
                        pushQuick(allChannels[fi2], true, false);
                    }
                }
            }
        } catch (eFavSnap) {}
        try {
            if (typeof watchHistory !== 'undefined' && Array.isArray(watchHistory)) {
                for (var hi = 0; hi < watchHistory.length && quickChannels.length < 28; hi++) {
                    var hItem = watchHistory[hi];
                    if (hItem && (!hItem.mode || hItem.mode === 'live')) {
                        pushQuick(hItem, false, true);
                    }
                }
            }
        } catch (eHistSnap) {}
        try {
            if (typeof allChannels !== 'undefined' && Array.isArray(allChannels)) {
                for (var ci = 0; ci < allChannels.length && quickChannels.length < 40; ci++) {
                    pushQuick(allChannels[ci], false, false);
                }
            }
        } catch (eAllSnap) {}
        return {
            action: 'push_state',
            nowPlaying: np,
            ambientActive: isAmbientScreensaverVisible(),
            isPaused: Boolean(typeof isPaused !== 'undefined' && isPaused),
            isMuted: Boolean(typeof shakaVideoEl !== 'undefined' && shakaVideoEl && shakaVideoEl.muted),
            channels: quickChannels
        };
    }

    function pushLanRemoteStateNow() {
        if (!api || !api.proxyUrl) return;
        try {
            var snap = buildTvRemoteStateSnapshot();
            proxyFetch(api.proxyUrl + '/remote-control', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(snap)
            }).catch(function() {});
        } catch (ePushSt) {}
    }

    function notifyLanRemoteStateChanged() {
        pushLanRemoteStateNow();
    }

    function pollLanRemoteControlOnce() {
        if (lanRemotePollInFlight || !api || !api.proxyUrl) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        lanRemotePollInFlight = true;
        var pinParam = '';
        try {
            if (!lanRemotePinSynced && typeof getOrInitLanSetupPin === 'function') {
                var p = getOrInitLanSetupPin();
                if (/^\d{4}$/.test(p)) {
                    pinParam = '&pin=' + encodeURIComponent(p);
                }
            }
        } catch (ePinP) {}
        proxyFetch(api.proxyUrl + '/remote-control?consume=1' + pinParam)
            .then(function(r) { return r && r.ok ? r.json() : null; })
            .then(function(data) {
                lanRemotePollInFlight = false;
                if (!data || !data.ok) return;
                lanRemotePinSynced = true;
                if (data.pin && /^\d{4}$/.test(String(data.pin))) {
                    if (typeof lanSetupPin !== 'undefined' && lanSetupPin !== String(data.pin)) {
                        lanSetupPin = String(data.pin);
                        try {
                            sessionStorage.setItem('vortixtv_lan_pin', lanSetupPin);
                            localStorage.setItem('vortixtv_lan_pin', lanSetupPin);
                        } catch (ePinSync) {}
                    }
                }
                var cmds = Array.isArray(data.commands) ? data.commands : [];
                for (var i = 0; i < cmds.length; i++) {
                    executeLanRemoteCommand(cmds[i]);
                }
            })
            .catch(function() {
                lanRemotePollInFlight = false;
            });
    }

    function startLanRemoteControlBridge() {
        if (lanRemotePollTimer) clearInterval(lanRemotePollTimer);
        if (lanRemoteStateTimer) clearInterval(lanRemoteStateTimer);
        pollLanRemoteControlOnce();
        setTimeout(pushLanRemoteStateNow, 1200);
        lanRemotePollTimer = setInterval(pollLanRemoteControlOnce, 850);
        lanRemoteStateTimer = setInterval(function() {
            if (typeof document !== 'undefined' && document.hidden) return;
            if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) return;
            pushLanRemoteStateNow();
        }, 4500);
    }

    try {
        window.__VortixRemoteControl = {
            executeCommand: executeLanRemoteCommand,
            buildStateSnapshot: buildTvRemoteStateSnapshot,
            pushStateNow: pushLanRemoteStateNow,
            pollNow: pollLanRemoteControlOnce,
            findChannel: findChannelForLanRemoteTune
        };
    } catch (eExpRc) {}

    /* =========================================================================
       AUTO COOKIE REFRESH (CDN PROBE) — Issue #14
       Periodically probes the CDN in the background via local proxy.js to
       refresh expiring stream cookies (10-15 min TTL) without interrupting
       active AVPlay or Shaka playback.
       ========================================================================= */
    var COOKIE_REFRESH_STORAGE_KEY = 'cfg_cookie_refresh_min';
    var cookieRefreshSessionActive = false;
    var cookieRefreshPollTimer = null;
    var cookieRefreshLastAuthQuery = '';

    function normalizeCookieRefreshIntervalMin(val) {
        if (val === 0 || val === '0' || val === false) {
            return 0;
        }
        var low = String(val === undefined || val === null ? '' : val).trim().toLowerCase();
        if (low === 'off' || low === 'disabled' || low === 'none' || low === 'false') {
            return 0;
        }
        if (!low) {
            return 10;
        }
        var num = Number(low);
        if (!isFinite(num) || num < 0) {
            return 10;
        }
        if (num === 0) {
            return 0;
        }
        var allowed = [5, 8, 10, 12, 15];
        var best = allowed[0];
        var bestDiff = Math.abs(num - best);
        for (var i = 1; i < allowed.length; i++) {
            var diff = Math.abs(num - allowed[i]);
            if (diff < bestDiff) {
                best = allowed[i];
                bestDiff = diff;
            }
        }
        return best;
    }

    function getCookieRefreshIntervalMin() {
        var stored = null;
        try {
            stored = localStorage.getItem(COOKIE_REFRESH_STORAGE_KEY);
        } catch (eCrGet) {}
        if (stored === null || stored === undefined || stored === '') {
            return 10;
        }
        return normalizeCookieRefreshIntervalMin(stored);
    }

    function setCookieRefreshIntervalMin(val, silent) {
        var prev = getCookieRefreshIntervalMin();
        var next = normalizeCookieRefreshIntervalMin(val);
        safeSetStorage(COOKIE_REFRESH_STORAGE_KEY, String(next));
        var selEl = document.getElementById('sel-cookie-refresh-interval');
        if (selEl) {
            selEl.value = String(next);
        }
        if (next === 0 && cookieRefreshSessionActive) {
            stopStreamCookieRefreshSession();
        }
        if (!silent && prev !== next && typeof showToast === 'function') {
            var optLabel = next === 0 ? tr('cookie_refresh_off', null, 'Off') :
                (next === 5 ? tr('cookie_refresh_5', null, 'Every 5 Minutes') :
                (next === 8 ? tr('cookie_refresh_8', null, 'Every 8 Minutes') :
                (next === 10 ? tr('cookie_refresh_10', null, 'Every 10 Minutes (Default)') :
                (next === 12 ? tr('cookie_refresh_12', null, 'Every 12 Minutes') :
                tr('cookie_refresh_15', null, 'Every 15 Minutes')))));
            showToast(tr('cookie_refresh_label', null, 'Auto Cookie Refresh (CDN Probe)') + ': ' + optLabel);
        }
        return next;
    }

    function extractCookieHeaderValueClient(hdrs, item) {
        if (hdrs) {
            if (hdrs.cookie) return String(hdrs.cookie).trim();
            if (hdrs.Cookie) return String(hdrs.Cookie).trim();
            var hKeys = Object.keys(hdrs);
            for (var hi = 0; hi < hKeys.length; hi++) {
                if (String(hKeys[hi]).toLowerCase() === 'cookie' && hdrs[hKeys[hi]]) {
                    return String(hdrs[hKeys[hi]]).trim();
                }
            }
        }
        if (item && item.streamHeaders) {
            var sKeys = Object.keys(item.streamHeaders);
            for (var si = 0; si < sKeys.length; si++) {
                if (String(sKeys[si]).toLowerCase() === 'cookie' && item.streamHeaders[sKeys[si]]) {
                    return String(item.streamHeaders[sKeys[si]]).trim();
                }
            }
        }
        return '';
    }

    function itemUsesCookiesOrToken(effHdrs, item, streamUrl) {
        if (extractCookieHeaderValueClient(effHdrs, item)) {
            return true;
        }
        if (item && item.authQuery && String(item.authQuery).trim()) {
            return true;
        }
        var u = String(streamUrl || (item && item.url) || '').trim();
        if (u && (/(?:__hdnea__|hdnea|hdntl|hdnts|cloudfront-|hmac|exp|policy|signature)=/i.test(u) || /\|[^#]*cookie=/i.test(u))) {
            return true;
        }
        return false;
    }

    function shouldUseProxyForCookieRefresh(effHdrs, item, streamUrl) {
        if (getCookieRefreshIntervalMin() <= 0) {
            return false;
        }
        return itemUsesCookiesOrToken(effHdrs, item, streamUrl);
    }

    function resolveActivePlaylistUrlForCookieRefresh() {
        try {
            var prof = typeof getActiveProfile === 'function' ? getActiveProfile() : null;
            if (!prof) return '';
            var cand = String(prof.m3uUrl || (prof.providerType === 'm3u' ? prof.url : '') || '').trim();
            return /^https?:\/\//i.test(cand) ? cand : '';
        } catch (ePlUrl) {
            return '';
        }
    }

    function stopStreamCookieRefreshSession() {
        if (cookieRefreshPollTimer) {
            clearInterval(cookieRefreshPollTimer);
            cookieRefreshPollTimer = null;
        }
        cookieRefreshLastAuthQuery = '';
        if (!cookieRefreshSessionActive) {
            return;
        }
        cookieRefreshSessionActive = false;
        if (typeof api !== 'undefined' && api && api.proxyUrl && isLocalProxyReachable) {
            try {
                proxyFetch(api.proxyUrl + '/cookie-refresh', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'stop' })
                }).catch(function() {});
            } catch (eCrStop) {}
        }
    }

    function startStreamCookieRefreshSession(rawStreamUrl, item, effHdrs, onAuthQueryUpdate) {
        if (cookieRefreshPollTimer) {
            clearInterval(cookieRefreshPollTimer);
            cookieRefreshPollTimer = null;
        }
        cookieRefreshLastAuthQuery = '';
        var intervalMin = getCookieRefreshIntervalMin();
        var cleanUrl = String(rawStreamUrl || '').trim();
        if (intervalMin <= 0 || !cleanUrl || !/^https?:\/\//i.test(cleanUrl) || !isLocalProxyReachable || typeof api === 'undefined' || !api || !api.proxyUrl) {
            stopStreamCookieRefreshSession();
            return false;
        }
        var hasCookieOrToken = itemUsesCookiesOrToken(effHdrs, item, cleanUrl);
        var isShakaDriven = typeof onAuthQueryUpdate === 'function';
        if (!hasCookieOrToken) {
            stopStreamCookieRefreshSession();
            return false;
        }
        var hdrUa = (effHdrs && (effHdrs.userAgent || effHdrs['User-Agent'] || effHdrs['user-agent'])) || '';
        var hdrRef = (effHdrs && (effHdrs.referer || effHdrs.Referer)) || '';
        var hdrOrigin = (effHdrs && (effHdrs.origin || effHdrs.Origin)) || '';
        var hdrCookie = extractCookieHeaderValueClient(effHdrs, item);
        var payload = {
            action: 'start',
            streamUrl: cleanUrl,
            intervalMin: intervalMin,
            ua: String(hdrUa || ''),
            referer: String(hdrRef || ''),
            origin: String(hdrOrigin || ''),
            cookie: String(hdrCookie || ''),
            playlistUrl: resolveActivePlaylistUrlForCookieRefresh(),
            channelName: String((item && (item.name || item.title)) || '').trim(),
            channelId: String((item && (item.epgId || item.tvgId || item.id)) || '').trim(),
            mac: String((api && api.mac) || '').trim()
        };
        cookieRefreshSessionActive = true;
        try {
            proxyFetch(api.proxyUrl + '/cookie-refresh', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            }).catch(function() {});
        } catch (eCrStart) {}
        if (isShakaDriven) {
            cookieRefreshPollTimer = setInterval(function() {
                if (!cookieRefreshSessionActive || !isLocalProxyReachable || !api || !api.proxyUrl) {
                    return;
                }
                proxyFetch(api.proxyUrl + '/cookie-refresh')
                    .then(function(r) { return r && r.ok ? r.json() : null; })
                    .then(function(st) {
                        if (st && st.active && st.updatedAuthQuery && st.updatedAuthQuery !== cookieRefreshLastAuthQuery) {
                            cookieRefreshLastAuthQuery = st.updatedAuthQuery;
                            try {
                                onAuthQueryUpdate(st.updatedAuthQuery);
                            } catch (eAqCb) {}
                        }
                    })
                    .catch(function() {});
            }, 30000);
        }
        return true;
    }

    function initCookieRefreshSettings() {
        var selEl = document.getElementById('sel-cookie-refresh-interval');
        if (selEl) {
            selEl.value = String(getCookieRefreshIntervalMin());
            if (!selEl._vortixCrBound) {
                selEl._vortixCrBound = true;
                selEl.addEventListener('change', function() {
                    setCookieRefreshIntervalMin(selEl.value, false);
                });
            }
        }
    }

    var activeHlsMasterVariants = [];
    var activeHlsMasterVariantsUrl = '';
    var avplayManualHeightPref = 0;

    function normalizeHlsVariantLookupUrl(rawUrl) {
        var s = String(rawUrl || '').trim();
        if (!s) return '';
        if (typeof unwrapProxyStreamUrl === 'function') {
            s = unwrapProxyStreamUrl(s);
        }
        return s.split('#')[0].split('?')[0].toLowerCase();
    }

    function parseAvPlayAvailableBitratesToVariants(rawStr) {
        var s = String(rawStr || '').trim();
        if (!s) return [];
        var nums = s.match(/\d{5,9}/g) || [];
        var seenBw = {};
        var out = [];
        for (var i = 0; i < nums.length; i++) {
            var bw = Number(nums[i]) || 0;
            if (bw < 150000 || seenBw[bw]) continue;
            seenBw[bw] = true;
            var estH = bw >= 8500000 ? 2160 : (bw >= 3800000 ? 1080 : (bw >= 1800000 ? 720 : (bw >= 900000 ? 480 : 360)));
            var estW = estH === 2160 ? 3840 : (estH === 1080 ? 1920 : (estH === 720 ? 1280 : (estH === 480 ? 854 : 640)));
            out.push({
                bandwidth: bw,
                peakBandwidth: bw,
                width: estW,
                height: estH,
                frameRate: 0,
                codecs: '',
                videoRange: '',
                url: ''
            });
        }
        out.sort(function(a, b) {
            if ((b.height || 0) !== (a.height || 0)) return (b.height || 0) - (a.height || 0);
            return (b.bandwidth || 0) - (a.bandwidth || 0);
        });
        return out;
    }

    function deduplicateHlsVariantsByHeight(variants) {
        if (!Array.isArray(variants) || variants.length === 0) return [];
        var byHeight = {};
        var noHeight = [];
        for (var i = 0; i < variants.length; i++) {
            var v = variants[i];
            if (!v || typeof v !== 'object') continue;
            var h = Number(v.height) || 0;
            if (h <= 0) {
                noHeight.push(v);
                continue;
            }
            if (!byHeight[h] || (Number(v.bandwidth) || 0) > (Number(byHeight[h].bandwidth) || 0)) {
                byHeight[h] = v;
            }
        }
        var out = [];
        var hKeys = Object.keys(byHeight);
        for (var k = 0; k < hKeys.length; k++) {
            out.push(byHeight[hKeys[k]]);
        }
        out.sort(function(a, b) {
            if ((b.height || 0) !== (a.height || 0)) return (b.height || 0) - (a.height || 0);
            return (b.bandwidth || 0) - (a.bandwidth || 0);
        });
        return out.length > 0 ? out : noHeight;
    }

    function getActiveHlsMasterVariants() {
        return activeHlsMasterVariants.slice();
    }

    function resetActiveHlsMasterVariants() {
        activeHlsMasterVariants = [];
        activeHlsMasterVariantsUrl = '';
    }

    function resetPerItemPlaybackState(item, hadPrevError) {
        avplayManualHeightPref = 0;
        resetActiveHlsMasterVariants();
        if (!item) return;
        item._cookieRefreshRecoveryTried = false;
        item._avplayLockedVariantUrl = '';
        item._avplayLockedVariantMeta = null;
        item._avplayMasterHlsUrl = '';
        if (hadPrevError || item._hadShaka1011) {
            item._hadShaka1011 = false;
            if (typeof setHlsEnginePref === 'function') {
                setHlsEnginePref(item.cmd || item.url || '', '');
            }
        }
    }

    function fetchActiveHlsVariantsForStream(rawStreamUrl, item, onLoaded) {
        var cb = typeof onLoaded === 'function' ? onLoaded : function() {};
        var cleanUrl = String(rawStreamUrl || '').trim();
        if (typeof unwrapProxyStreamUrl === 'function') {
            cleanUrl = unwrapProxyStreamUrl(cleanUrl);
        }
        var normKey = normalizeHlsVariantLookupUrl(cleanUrl);
        if (!cleanUrl || !normKey) {
            cb([]);
            return;
        }
        if (normKey === activeHlsMasterVariantsUrl && activeHlsMasterVariants.length > 0) {
            cb(activeHlsMasterVariants.slice());
            return;
        }
        var fallbackFromAvPlay = function() {
            try {
                if (typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.getStreamingProperty === 'function') {
                    var rawAvBw = webapis.avplay.getStreamingProperty('AVAILABLE_BITRATE');
                    var parsedAv = deduplicateHlsVariantsByHeight(parseAvPlayAvailableBitratesToVariants(rawAvBw));
                    if (parsedAv.length > 0) {
                        activeHlsMasterVariantsUrl = normKey;
                        activeHlsMasterVariants = parsedAv;
                        cb(parsedAv.slice());
                        return;
                    }
                }
            } catch (eAvBw) {}
            cb([]);
        };
        if (typeof api === 'undefined' || !api || !api.proxyUrl || !isLocalProxyReachable || !/^https?:\/\//i.test(cleanUrl)) {
            fallbackFromAvPlay();
            return;
        }
        var effHdrs = (typeof resolveEffectivePortalHeaders === 'function' && typeof getActiveProfile === 'function') ?
            resolveEffectivePortalHeaders(getActiveProfile(), item) : {};
        var qUrl = api.proxyUrl + '/hls-variants?url=' + encodeURIComponent(cleanUrl) + '&fetch=1';
        if (typeof appendProxyHeaderQuery === 'function') {
            qUrl = appendProxyHeaderQuery(qUrl, effHdrs);
        }
        proxyFetch(qUrl)
            .then(function(r) { return r && r.ok ? r.json() : null; })
            .then(function(data) {
                var list = (data && Array.isArray(data.variants)) ? deduplicateHlsVariantsByHeight(data.variants) : [];
                if (list.length > 0) {
                    activeHlsMasterVariantsUrl = normKey;
                    activeHlsMasterVariants = list;
                    cb(list.slice());
                    if (typeof updateOsdStreamTelemetry === 'function') {
                        updateOsdStreamTelemetry();
                    }
                } else {
                    fallbackFromAvPlay();
                }
            })
            .catch(function() {
                fallbackFromAvPlay();
            });
    }

    function selectAvPlayHlsQuality(targetHeight, explicitVariantUrl) {
        var hNum = Number(targetHeight) || 0;
        avplayManualHeightPref = hNum > 0 ? hNum : 0;
        var item = (typeof currentPlayingItem !== 'undefined') ? currentPlayingItem : null;
        if (!item) {
            if (typeof showToast === 'function') {
                showToast('Video Quality: ' + (avplayManualHeightPref > 0 ? (avplayManualHeightPref + 'p') : 'Auto ABR'));
            }
            return;
        }
        var masterUrl = String(item._avplayMasterHlsUrl || currentPlaybackRawUrl || item.cmd || '').trim();
        if (typeof unwrapProxyStreamUrl === 'function') {
            masterUrl = unwrapProxyStreamUrl(masterUrl);
        }
        if (masterUrl && !item._avplayMasterHlsUrl) {
            item._avplayMasterHlsUrl = masterUrl;
        }
        if (avplayManualHeightPref <= 0) {
            var wasLockedUrl = Boolean(item._avplayLockedVariantUrl);
            item._avplayLockedVariantUrl = '';
            item._avplayLockedVariantMeta = null;
            try {
                if (typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.setStreamingProperty === 'function') {
                    webapis.avplay.setStreamingProperty('ADAPTIVE_INFO', 'STARTBITRATE=HIGHEST');
                }
            } catch (eAbrReset) {}
            if (wasLockedUrl && masterUrl && typeof playUrl === 'function') {
                var autoSession = ++playSessionId;
                playUrl(masterUrl, item, autoSession);
            }
            if (typeof updateOsdStreamTelemetry === 'function') updateOsdStreamTelemetry();
            if (typeof showOSD === 'function' && typeof formatOsdTitle === 'function') {
                showOSD(formatOsdTitle(item), 'Quality: Auto ABR');
            }
            if (typeof showToast === 'function') showToast('Quality: Auto (Adaptive Bitrate)');
            return;
        }
        var chosen = null;
        var vars = activeHlsMasterVariants || [];
        for (var i = 0; i < vars.length; i++) {
            if (explicitVariantUrl && vars[i].url === explicitVariantUrl) {
                chosen = vars[i];
                break;
            }
            if (Number(vars[i].height) === avplayManualHeightPref) {
                chosen = vars[i];
                break;
            }
        }
        if (!chosen && vars.length > 0) {
            for (var j = 0; j < vars.length; j++) {
                if (Number(vars[j].height) <= avplayManualHeightPref) {
                    chosen = vars[j];
                    break;
                }
            }
            if (!chosen) chosen = vars[vars.length - 1];
        }
        var variantTargetUrl = String(explicitVariantUrl || (chosen && chosen.url) || '').trim();
        item._avplayLockedVariantMeta = chosen || { height: avplayManualHeightPref, width: 0, bandwidth: 0 };
        var qLabel = avplayManualHeightPref >= 2160 ? '4K UHD' : (avplayManualHeightPref >= 1080 ? '1080p FHD' : (avplayManualHeightPref >= 720 ? '720p HD' : (avplayManualHeightPref + 'p SD')));
        if (variantTargetUrl && /^https?:\/\//i.test(variantTargetUrl) && typeof playUrl === 'function') {
            item._avplayLockedVariantUrl = variantTargetUrl;
            var lockSession = ++playSessionId;
            playUrl(masterUrl || variantTargetUrl, item, lockSession);
        } else if (chosen && chosen.bandwidth > 0) {
            try {
                if (typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.setStreamingProperty === 'function') {
                    var minB = Math.max(100000, Math.round(chosen.bandwidth * 0.8));
                    var maxB = Math.round(chosen.bandwidth * 1.25);
                    webapis.avplay.setStreamingProperty('ADAPTIVE_INFO', 'BITRATES=' + minB + '~' + maxB + '|STARTBITRATE=HIGHEST');
                }
            } catch (eAbrLock) {}
        }
        if (typeof updateOsdStreamTelemetry === 'function') updateOsdStreamTelemetry();
        if (typeof showOSD === 'function' && typeof formatOsdTitle === 'function') {
            showOSD(formatOsdTitle(item), 'Quality: ' + qLabel);
        }
        if (typeof showToast === 'function') showToast('Quality Locked: ' + qLabel);
    }

    function attemptCookieRefreshRecoveryForPlayback(item, failedUrl, reason, activeSession, onRecovered, onExhausted) {
        var failCb = typeof onExhausted === 'function' ? onExhausted : function() {};
        var okCb = typeof onRecovered === 'function' ? onRecovered : function() {};
        if (!item || item._cookieRefreshRecoveryTried || (item._pendingSingleProxyFallback && !item._triedProxyOnce) || typeof api === 'undefined' || !api || !api.proxyUrl || !isLocalProxyReachable) {
            return false;
        }
        var rawUrl = (typeof unwrapProxyStreamUrl === 'function') ? unwrapProxyStreamUrl(String(failedUrl || item.cmd || item.url || '')) : String(failedUrl || item.cmd || item.url || '');
        if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
            return false;
        }
        var effHdrs = (typeof resolveEffectivePortalHeaders === 'function' && typeof getActiveProfile === 'function') ?
            resolveEffectivePortalHeaders(getActiveProfile(), item) : {};
        var reasonStr = String(reason || '').toUpperCase();
        var isShaka1011 = reasonStr.indexOf('1011') !== -1;
        var isAuthOrLateDrop = isShaka1011 ||
            reasonStr.indexOf('1001') !== -1 ||
            reasonStr.indexOf('401') !== -1 ||
            reasonStr.indexOf('403') !== -1 ||
            reasonStr.indexOf('LIVE_STREAM_EOF') !== -1 ||
            reasonStr.indexOf('CONNECTION_FAILED') !== -1 ||
            reasonStr.indexOf('PLAYER_ERROR_GENERIC') !== -1;
        if (!isAuthOrLateDrop || !itemUsesCookiesOrToken(effHdrs, item, rawUrl)) {
            return false;
        }
        item._cookieRefreshRecoveryTried = true;
        if (typeof showOSD === 'function' && typeof formatOsdTitle === 'function') {
            showOSD(formatOsdTitle(item), 'Refreshing Session Cookies...');
        }
        var probeBody = {
            action: 'probe',
            streamUrl: rawUrl,
            ua: String((effHdrs && (effHdrs.userAgent || effHdrs['User-Agent'])) || ''),
            referer: String((effHdrs && (effHdrs.referer || effHdrs.Referer)) || ''),
            origin: String((effHdrs && (effHdrs.origin || effHdrs.Origin)) || ''),
            cookie: extractCookieHeaderValueClient(effHdrs, item),
            playlistUrl: resolveActivePlaylistUrlForCookieRefresh(),
            channelName: String(item.name || item.title || '').trim(),
            channelId: String(item.epgId || item.tvgId || item.id || '').trim(),
            mac: String((api && api.mac) || '').trim()
        };
        proxyFetch(api.proxyUrl + '/cookie-refresh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(probeBody)
        })
            .then(function(r) { return r && r.ok ? r.json() : null; })
            .then(function(data) {
                if (typeof playSessionId !== 'undefined' && activeSession !== playSessionId) {
                    return;
                }
                if (data && data.refreshed) {
                    if (data.updatedCookie) {
                        if (!item.streamHeaders || typeof item.streamHeaders !== 'object') {
                            item.streamHeaders = {};
                        }
                        var existingCookieVal = extractCookieHeaderValueClient(item.streamHeaders, null);
                        var mergedCookieMap = {};
                        var mergedCookieOrder = [];
                        var applyCookieSegs = function(rawStr) {
                            var segs = String(rawStr || '').split(';');
                            for (var ci = 0; ci < segs.length; ci++) {
                                var seg = segs[ci].trim();
                                var eq = seg.indexOf('=');
                                if (eq <= 0) continue;
                                var ck = seg.slice(0, eq).trim();
                                var cv = seg.slice(eq + 1).trim();
                                if (!ck) continue;
                                if (!Object.prototype.hasOwnProperty.call(mergedCookieMap, ck)) {
                                    mergedCookieOrder.push(ck);
                                }
                                mergedCookieMap[ck] = cv;
                            }
                        };
                        applyCookieSegs(existingCookieVal);
                        applyCookieSegs(String(data.updatedCookie));
                        var mergedPairs = [];
                        for (var mi = 0; mi < mergedCookieOrder.length; mi++) {
                            mergedPairs.push(mergedCookieOrder[mi] + '=' + mergedCookieMap[mergedCookieOrder[mi]]);
                        }
                        if (mergedPairs.length > 0) {
                            item.streamHeaders.Cookie = mergedPairs.join('; ');
                        }
                    }
                    if (data.updatedAuthQuery) {
                        item.authQuery = String(data.updatedAuthQuery);
                    }
                    var nextUrl = (data.updatedStreamUrl && /^https?:\/\//i.test(String(data.updatedStreamUrl))) ? String(data.updatedStreamUrl) : rawUrl;
                    if (data.updatedStreamUrl && /^https?:\/\//i.test(String(data.updatedStreamUrl))) {
                        item.cmd = String(data.updatedStreamUrl);
                        if (item.url) item.url = String(data.updatedStreamUrl);
                    }
                    var isNonClearKeyHlsAfter1011 = Boolean(
                        isShaka1011 &&
                        !item._hadHealthyLiveDrop &&
                        typeof webapis !== 'undefined' && webapis.avplay &&
                        !(item.drmType && String(item.drmType).toLowerCase() === 'clearkey') &&
                        (typeof isHlsManifestUrlLike === 'function' ? isHlsManifestUrlLike(nextUrl) : /\.m3u8(?:$|[?#])/i.test(nextUrl))
                    );
                    item._preferShakaHls = false;
                    item._triedShakaHls = false;
                    item._triedAvPlayHls = false;
                    item._preferAvPlayLegacyDrm = isNonClearKeyHlsAfter1011;
                    item._hadShaka1011 = false;
                    if (typeof setHlsEnginePref === 'function') {
                        setHlsEnginePref(rawUrl, '');
                        if (nextUrl !== rawUrl) setHlsEnginePref(nextUrl, '');
                    }
                    okCb(nextUrl, data);
                    return;
                }
                failCb();
            })
            .catch(function() {
                if (typeof playSessionId !== 'undefined' && activeSession !== playSessionId) {
                    return;
                }
                failCb();
            });
        return true;
    }

    try {
        window.__VortixCookieRefresh = {
            normalizeIntervalMin: normalizeCookieRefreshIntervalMin,
            getIntervalMin: getCookieRefreshIntervalMin,
            setIntervalMin: setCookieRefreshIntervalMin,
            itemUsesCookiesOrToken: itemUsesCookiesOrToken,
            shouldUseProxyForCookieRefresh: shouldUseProxyForCookieRefresh,
            startSession: startStreamCookieRefreshSession,
            stopSession: stopStreamCookieRefreshSession,
            attemptRecovery: attemptCookieRefreshRecoveryForPlayback
        };
        window.__VortixHlsQuality = {
            parseAvPlayAvailableBitratesToVariants: parseAvPlayAvailableBitratesToVariants,
            deduplicateHlsVariantsByHeight: deduplicateHlsVariantsByHeight,
            getActiveVariants: getActiveHlsMasterVariants,
            setActiveVariantsForTest: function(urlStr, list) {
                activeHlsMasterVariantsUrl = normalizeHlsVariantLookupUrl(urlStr);
                activeHlsMasterVariants = deduplicateHlsVariantsByHeight(list || []);
            },
            resetActiveVariants: resetActiveHlsMasterVariants,
            fetchVariants: fetchActiveHlsVariantsForStream,
            selectAvPlayHlsQuality: selectAvPlayHlsQuality,
            getManualHeightPref: function() { return avplayManualHeightPref; },
            setManualHeightPref: function(h) { avplayManualHeightPref = Number(h) || 0; }
        };
    } catch (eExpCr) {}


