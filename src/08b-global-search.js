    function getRecentSearches() {
        var list = safeGetJson('cfg_recent_searches', []);
        return Array.isArray(list) ? list : [];
    }
    function saveRecentSearch(rawQuery) {
        var q = String(rawQuery || '').trim();
        if (q.length < 2) {
            return;
        }
        var lowerQ = q.toLowerCase();
        var prev = getRecentSearches();
        var next = [q];
        for (var i = 0; i < prev.length && next.length < 8; i++) {
            var itemStr = String(prev[i] || '').trim();
            if (itemStr && itemStr.toLowerCase() !== lowerQ) {
                next.push(itemStr);
            }
        }
        safeSetStorage('cfg_recent_searches', JSON.stringify(next));
    }
    function clearRecentSearches() {
        safeSetStorage('cfg_recent_searches', '[]');
    }
    function getCachedOrXmltvShortEpgSync(ch, preloadedXmlCat) {
        if (!ch) {
            return null;
        }
        var cached = shortEpgCache[String(ch.id)];
        if (cached && Array.isArray(cached.list) && cached.list.length > 0) {
            return cached.list;
        }
        var activeXml = (arguments.length >= 2) ?
            preloadedXmlCat :
            ((api && typeof api.getLoadedXmltvCatalogSync === 'function') ? api.getLoadedXmltvCatalogSync() : null);
        if (activeXml) {
            var xmlList = lookupXmltvChannelPrograms(activeXml, ch);
            if (Array.isArray(xmlList) && xmlList.length > 0) {
                return xmlList;
            }
        }
        return null;
    }
    function buildRecentSearchResultItems() {
        var recents = getRecentSearches();
        var out = [];
        for (var i = 0; i < recents.length; i++) {
            var rq = String(recents[i] || '').trim();
            if (!rq) {
                continue;
            }
            out.push({
                id: 'recent_q_' + i + '_' + rq.toLowerCase(),
                isRecentSearchResult: true,
                queryText: rq,
                name: rq,
                display: '🕒 ' + rq,
                searchSubtitle: 'Recent search • Press OK to search again'
            });
        }
        if (out.length > 0) {
            out.push({
                id: 'recent_clear_all',
                isClearRecentResult: true,
                name: 'Clear Recent Searches',
                display: '✕ Clear Recent Searches',
                searchSubtitle: 'Remove saved search history'
            });
        }
        return out;
    }
    function updateSearchClearAndStatusUI() {
        var q = searchInput ? String(searchInput.value || '').trim() : '';
        if (btnSearchClearEl) {
            btnSearchClearEl.classList.toggle('is-empty', !q);
            btnSearchClearEl.classList.toggle('focused', searchFocusArea === 'clear');
        }
        if (!searchStatusBarEl) {
            return;
        }
        if (!q) {
            searchStatusBarEl.classList.remove('is-loading');
            var recCount = getRecentSearches().length;
            searchStatusBarEl.textContent = recCount > 0 ?
                ('Recent Searches (' + recCount + ') • Press OK to run or type a new keyword') :
                'Type to search Live TV, EPG programs, Movies, Series, actors, or years';
            return;
        }
        if (searchAsyncPending) {
            searchStatusBarEl.classList.add('is-loading');
            var soFar = searchResults.length;
            var scopeHint = (searchScopeFilter === 'live') ? 'Live TV' :
                (searchScopeFilter === 'vod') ? 'Movies' :
                (searchScopeFilter === 'series') ? 'Series' :
                (searchScopeFilter === 'epg') ? 'EPG' :
                'Live, Movies & Series';
            searchStatusBarEl.textContent = 'Searching "' + q + '" (' + scopeHint + ')...' + (soFar > 0 ? (' • ' + soFar + ' found so far') : '');
            return;
        }
        searchStatusBarEl.classList.remove('is-loading');
        if (searchResults.length === 0) {
            searchStatusBarEl.textContent = '0 matches for "' + q + '"';
            return;
        }
        var cs = searchCountsSummary || {};
        var parts = [];
        if (cs.cats) { parts.push(cs.cats + ' Cat'); }
        if (cs.epg) { parts.push(cs.epg + ' EPG'); }
        if (cs.live) { parts.push(cs.live + ' Live'); }
        if (cs.vod) { parts.push(cs.vod + ' Movies'); }
        if (cs.series) { parts.push(cs.series + ' Series'); }
        searchStatusBarEl.textContent = searchResults.length + ' matches for "' + q + '"' + (parts.length > 0 ? ('  •  ' + parts.join('  •  ')) : '');
    }
    function updateSearchScopeTabsUI() {
        for (var i = 0; i < searchScopeTabs.length; i++) {
            var tab = searchScopeTabs[i];
            var tScope = tab.getAttribute('data-scope') || 'all';
            tab.classList.toggle('active', tScope === searchScopeFilter);
            tab.classList.toggle('focused', searchFocusArea === 'tabs' && i === searchScopeIdx);
        }
        if (searchInput) {
            searchInput.classList.toggle('focused', searchFocusArea === 'input');
        }
        if (searchResultsContainer) {
            searchResultsContainer.classList.toggle('focused', searchFocusArea === 'results');
        }
        updateSearchClearAndStatusUI();
    }
    function cycleSearchScopeTab(stepDelta) {
        if (!searchScopeTabs || searchScopeTabs.length === 0) {
            return;
        }
        var d = typeof stepDelta === 'number' ? stepDelta : 1;
        searchScopeIdx = (searchScopeIdx + d + searchScopeTabs.length) % searchScopeTabs.length;
        searchScopeFilter = searchScopeTabs[searchScopeIdx].getAttribute('data-scope') || 'all';
        updateSearchScopeTabsUI();
        performSearch(searchInput ? searchInput.value : '');
    }
    function clearSearchInputAndRefresh() {
        if (searchDebounce) {
            clearTimeout(searchDebounce);
            searchDebounce = null;
        }
        searchAsyncPending = false;
        searchAutoFocusResultsPending = false;
        searchLastExecutedQuery = '';
        searchLastExecutedScope = 'all';
        searchLastExecutedProfileId = '';
        searchCountsSummary = null;
        if (searchInput) {
            searchInput.value = '';
        }
        searchFocusArea = 'input';
        updateSearchScopeTabsUI();
        performSearch('', { force: true });
        if (searchInput && typeof searchInput.focus === 'function') {
            searchInput.focus();
        }
    }
    function bindSearchScopeTabClick(tabIdx, tabEl) {
        tabEl.onclick = function(ev) {
            ev.stopPropagation();
            searchScopeIdx = tabIdx;
            searchScopeFilter = tabEl.getAttribute('data-scope') || 'all';
            searchFocusArea = 'input';
            updateSearchScopeTabsUI();
            if (searchInput && typeof searchInput.focus === 'function') {
                searchInput.focus();
            }
            performSearch(searchInput ? searchInput.value : '');
        };
    }
    if (searchScopeTabs.length > 0) {
        for (var t = 0; t < searchScopeTabs.length; t++) {
            bindSearchScopeTabClick(t, searchScopeTabs[t]);
        }
    }
    if (btnSearchClearEl) {
        btnSearchClearEl.onclick = function(ev) {
            ev.stopPropagation();
            clearSearchInputAndRefresh();
        };
    }

    var searchPollTimer = null;
    var searchIdbPackedCache = null;
    var searchTriggeredProxyPrewarm = false;
    var searchLastExecutedQuery = '';
    var searchLastExecutedScope = 'all';
    var searchLastExecutedProfileId = '';
    function isSearchUpToDateFor(rawQuery) {
        return normalizeSearchInputQuery(rawQuery) === searchLastExecutedQuery &&
            (searchScopeFilter || 'all') === searchLastExecutedScope &&
            (activeProfileId || 'prof_default') === searchLastExecutedProfileId;
    }
    function confirmSearchInputSubmission() {
        if (!searchInput) {
            return;
        }
        if (searchDebounce) {
            clearTimeout(searchDebounce);
            searchDebounce = null;
        }
        var rawVal = String(searchInput.value || '');
        var normQ = normalizeSearchInputQuery(rawVal);
        searchInput.blur();
        if (normQ) {
            saveRecentSearch(rawVal.trim());
        }
        if (isSearchUpToDateFor(rawVal) && (searchResults.length > 0 || searchAsyncPending || !normQ)) {
            if (searchResults.length > 0) {
                searchAutoFocusResultsPending = false;
                searchFocusArea = 'results';
                updateSearchScopeTabsUI();
                renderSearchResults();
            } else {
                searchAutoFocusResultsPending = Boolean(normQ && searchAsyncPending);
                updateSearchScopeTabsUI();
            }
            return;
        }
        searchAutoFocusResultsPending = Boolean(normQ);
        performSearch(rawVal);
        if (searchResults.length > 0) {
            searchAutoFocusResultsPending = false;
            searchFocusArea = 'results';
            updateSearchScopeTabsUI();
            renderSearchResults();
        }
    }
    function cancelSearchBackgroundWork() {
        if (searchDebounce) {
            clearTimeout(searchDebounce);
            searchDebounce = null;
        }
        if (searchPollTimer) {
            clearTimeout(searchPollTimer);
            searchPollTimer = null;
        }
        searchIdbPackedCache = null;
        if (api) {
            api.xtreamLiveSearchCache = null;
            var curContentMode = (typeof getActiveContentModeId === 'function') ? getActiveContentModeId() : '';
            if (curContentMode !== 'vod' && api.xtreamVodStreamsCache) {
                api.xtreamVodStreamsCache = null;
            }
            if (curContentMode !== 'series' && api.xtreamSeriesCache) {
                api.xtreamSeriesCache = null;
            }
        }
        if (searchTriggeredProxyPrewarm) {
            searchTriggeredProxyPrewarm = false;
            cancelBackgroundProxyCatalogPrewarm();
        }
    }

    function openSearch() {
        if (settingsOpen) {
            closeSettings();
        }
        if (searchDebounce) {
            clearTimeout(searchDebounce);
            searchDebounce = null;
        }
        if (searchPollTimer) {
            clearTimeout(searchPollTimer);
            searchPollTimer = null;
        }
        searchOpen = true;
        searchFocusArea = 'input';
        searchScopeFilter = 'all';
        searchScopeIdx = 0;
        searchIdx = 0;
        searchAsyncPending = false;
        searchLastExecutedQuery = '';
        searchLastExecutedScope = 'all';
        searchLastExecutedProfileId = '';
        searchCountsSummary = null;
        searchResults = buildRecentSearchResultItems();
        if (searchInput) {
            searchInput.value = '';
        }
        updateSearchScopeTabsUI();
        if (searchModal) {
            searchModal.classList.add('visible');
        }
        renderSearchResults();
        updateContextualHelpBar();
        if (searchInput && typeof searchInput.focus === 'function') {
            setTimeout(function() {
                if (searchOpen && searchInput) {
                    searchInput.focus();
                }
            }, 20);
        }
        var searchProfId = activeProfileId;
        var deferCatPrefetch = (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow());
        if (!deferCatPrefetch && vodCats.length <= 5) {
            api.fetchVodCategories().then(function(cats) {
                if (searchOpen && activeProfileId === searchProfId && Array.isArray(cats) && cats.length > 5 && vodCats.length <= 5) {
                    vodCats = cats;
                }
            }).catch(function() {});
        }
        if (!deferCatPrefetch && seriesCats.length <= 5) {
            api.fetchSeriesCategories().then(function(cats) {
                if (searchOpen && activeProfileId === searchProfId && Array.isArray(cats) && cats.length > 5 && seriesCats.length <= 5) {
                    seriesCats = cats;
                }
            }).catch(function() {});
        }
    }
    function closeSearch() {
        searchOpen = false;
        searchSeq++;
        searchAsyncPending = false;
        searchAutoFocusResultsPending = false;
        searchLastExecutedQuery = '';
        searchLastExecutedScope = 'all';
        searchLastExecutedProfileId = '';
        cancelSearchBackgroundWork();
        searchResults = [];
        searchCountsSummary = null;
        searchIdx = 0;
        if (searchResultsContainer) {
            searchResultsContainer.innerHTML = '';
        }
        if (searchInput) {
            searchInput.blur();
        }
        if (modes[modeIdx] && modes[modeIdx].id === 'search') {
            modeIdx = lastContentModeIdx;
            renderModes();
        }
        if (searchModal) {
            searchModal.classList.remove('visible');
        }
        updateContextualHelpBar();
    }
    function matchCategoryList(categoryArray, q, labelPrefix, targetModeIdx) {
        var list = Array.isArray(categoryArray) ? categoryArray : [];
        var scored = [];
        var modeObj = modes[targetModeIdx];
        var modeId = (modeObj && isContentModeId(modeObj.id)) ? modeObj.id : 'live';
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            if (!c || c.id === '*' || c.id === 'new' || c.id === 'cont' || c.id === 'fav' || c.id === 'rec') {
                continue;
            }
            var title = String(c.title || '');
            if (!window._parentalUnlocked && (Boolean(c.censored) || ADULT_RE.test(title))) {
                continue;
            }
            if (!showHiddenEntries && isHiddenCategory(modeId, c.id)) {
                continue;
            }
            var catScore = scoreSearchTextMatch(q, title, '');
            if (catScore > 0) {
                scored.push({
                    score: catScore,
                    idx: i,
                    entry: {
                        id: 'cat_' + targetModeIdx + '_' + c.id,
                        isCategoryResult: true,
                        targetModeIdx: targetModeIdx,
                        catId: String(c.id),
                        name: title,
                        modeLabel: labelPrefix,
                        censored: Boolean(c.censored),
                        display: '📂 [' + labelPrefix + ' Category] ' + title,
                        searchSubtitle: 'Jump to ' + labelPrefix + ' category'
                    }
                });
            }
        }
        scored.sort(function(a, b) {
            if (b.score !== a.score) {
                return b.score - a.score;
            }
            return a.idx - b.idx;
        });
        var matches = [];
        for (var m = 0; m < scored.length && m < 15; m++) {
            matches.push(scored[m].entry);
        }
        return matches;
    }

    function searchEpgCatalogInChunks(query, channels, epgLookupFn, options) {
        var q = String(query || '').trim().toLowerCase();
        if (!q || !Array.isArray(channels) || channels.length === 0 || typeof epgLookupFn !== 'function') {
            return Promise.resolve([]);
        }
        var opts = options || {};
        var maxResults = opts.maxResults ? Number(opts.maxResults) : 35;
        var shouldCancel = typeof opts.shouldCancel === 'function' ? opts.shouldCancel : null;
        var filterChannelFn = typeof opts.filterChannelFn === 'function' ? opts.filterChannelFn : null;
        var seen = {};
        var nowHits = [];
        var laterHits = [];
        var cursor = 0;
        var total = channels.length;
        return new Promise(function(resolve) {
            function finishEpg() {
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
                resolve(nowHits.concat(laterHits).slice(0, maxResults));
            }
            function stepEpg() {
                if (shouldCancel && shouldCancel()) {
                    resolve([]);
                    return;
                }
                var tStart = Date.now();
                var scanned = 0;
                while (cursor < total) {
                    var ch = channels[cursor++];
                    if (ch && (!filterChannelFn || filterChannelFn(ch))) {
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
                    scanned++;
                    if ((scanned & 15) === 0 && (Date.now() - tStart) >= 5) {
                        break;
                    }
                }
                if (cursor < total) {
                    setTimeout(stepEpg, 12);
                } else {
                    finishEpg();
                }
            }
            stepEpg();
        });
    }

    function normalizeMatchedRawEpgForSearch(rawList, searchQuery) {
        if (!Array.isArray(rawList) || rawList.length === 0) {
            return [];
        }
        var q = String(searchQuery || '').trim().toLowerCase();
        if (!q) {
            return normalizeEpgEntries(rawList);
        }
        var matchedRaw = [];
        for (var ri = 0; ri < rawList.length; ri++) {
            var item = rawList[ri];
            if (!item) {
                continue;
            }
            var rTitle = String(item.name || item.title || '');
            var rDesc = String(item.descr || item.description || item.desc || '');
            if (scoreSearchTextMatch(q, rTitle, rDesc) > 0) {
                matchedRaw.push(item);
            }
        }
        if (matchedRaw.length === 0) {
            return [];
        }
        return normalizeEpgEntries(matchedRaw);
    }

    function getCachedEpgForSearchChannel(ch, activeXmlCat, fullEpgMap, searchQuery) {
        if (!ch) {
            return [];
        }
        var chKey = String(ch.id);
        var cachedShort = shortEpgCache[chKey];
        if (cachedShort && Array.isArray(cachedShort.list) && cachedShort.list.length > 0) {
            return normalizeMatchedRawEpgForSearch(cachedShort.list, searchQuery);
        }
        if (Array.isArray(epgGridProgramsByCh[chKey]) && epgGridProgramsByCh[chKey].length > 0) {
            return epgGridProgramsByCh[chKey];
        }
        if (fullEpgMap && Array.isArray(fullEpgMap[chKey]) && fullEpgMap[chKey].length > 0) {
            return normalizeMatchedRawEpgForSearch(fullEpgMap[chKey], searchQuery);
        }
        if (activeXmlCat) {
            var xmlRaw = lookupXmltvChannelPrograms(activeXmlCat, ch, true);
            if (Array.isArray(xmlRaw) && xmlRaw.length > 0) {
                return normalizeMatchedRawEpgForSearch(xmlRaw, searchQuery);
            }
        }
        return [];
    }

    function activateSearchResultItem(chosen) {
        if (!chosen) {
            return;
        }
        if (chosen.isRecentSearchResult) {
            if (searchInput) {
                searchInput.value = chosen.queryText || chosen.name || '';
            }
            searchFocusArea = 'input';
            updateSearchScopeTabsUI();
            performSearch(searchInput ? searchInput.value : '');
            if (searchResults.length > 0) {
                searchFocusArea = 'results';
                updateSearchScopeTabsUI();
                renderSearchResults();
            }
            return;
        }
        if (chosen.isClearRecentResult) {
            clearRecentSearches();
            searchResults = [];
            searchIdx = 0;
            searchFocusArea = 'input';
            updateSearchScopeTabsUI();
            renderSearchResults();
            if (searchInput && typeof searchInput.focus === 'function') {
                searchInput.focus();
            }
            showToast('Recent searches cleared');
            return;
        }
        if (searchInput && searchInput.value.trim()) {
            saveRecentSearch(searchInput.value);
        }
        closeSearch();
        if (chosen.isCategoryResult) {
            jumpToCategoryFromSearch(chosen);
        } else if (chosen.isEpgProgramResult) {
            if (chosen.epgProg && !chosen.epgProg.isNow && !chosen.epgProg.isPast && chosen.channelRef) {
                openEpgModal(chosen.channelRef, chosen.epgProg.start_timestamp || chosen.startTs || 0);
            } else if (chosen.channelRef) {
                if (typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(chosen.channelRef)) {
                    syncLiveChannelCursorOnZap(chosen.channelRef);
                } else {
                    if (window._parentalUnlocked || !isAdultContentItem(chosen.channelRef)) {
                        setOverlayVisible(false);
                    }
                    playItem(chosen.channelRef);
                    syncLiveChannelCursorOnZap(chosen.channelRef);
                }
            }
        } else if (chosen.isSeries) {
            jumpToSeriesFromSearch(chosen);
        } else if (chosen.isVod && !chosen.isEpisode && typeof openVodDetailsModal === 'function') {
            if (!window._parentalUnlocked && isAdultContentItem(chosen)) {
                openPinModal(function() {
                    openVodDetailsModal(chosen);
                });
            } else {
                openVodDetailsModal(chosen);
            }
        } else {
            if (typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(chosen)) {
                if (!chosen.isVod && !chosen.isSeries) {
                    syncLiveChannelCursorOnZap(chosen);
                }
            } else {
                if (window._parentalUnlocked || !isAdultContentItem(chosen)) {
                    setOverlayVisible(false);
                }
                playItem(chosen);
                if (!chosen.isVod && !chosen.isSeries) {
                    syncLiveChannelCursorOnZap(chosen);
                }
            }
        }
    }

    function applySearchResultsPreservingSelection(nextList) {
        var prevId = (searchResults && searchResults[searchIdx] && searchResults[searchIdx].id !== undefined) ?
            String(searchResults[searchIdx].id) :
            '';
        searchResults = Array.isArray(nextList) ? nextList : [];
        var restoredIdx = -1;
        if (prevId && searchFocusArea === 'results') {
            for (var r = 0; r < searchResults.length; r++) {
                if (searchResults[r] && String(searchResults[r].id) === prevId) {
                    restoredIdx = r;
                    break;
                }
            }
        }
        searchIdx = restoredIdx >= 0 ? restoredIdx : 0;
    }

    function performSearch(query, opts) {
        if (searchDebounce) {
            clearTimeout(searchDebounce);
            searchDebounce = null;
        }
        var q = normalizeSearchInputQuery(query);
        var scope = searchScopeFilter || 'all';
        var profScope = activeProfileId || 'prof_default';
        var forceRun = Boolean(opts && opts.force);
        if (!forceRun && q === searchLastExecutedQuery && scope === searchLastExecutedScope && profScope === searchLastExecutedProfileId && (searchResults.length > 0 || searchAsyncPending || !q)) {
            updateSearchClearAndStatusUI();
            return;
        }
        if (searchPollTimer) {
            clearTimeout(searchPollTimer);
            searchPollTimer = null;
        }
        searchLastExecutedQuery = q;
        searchLastExecutedScope = scope;
        searchLastExecutedProfileId = profScope;
        var mySeq = ++searchSeq;
        if (!q) {
            searchAsyncPending = false;
            searchAutoFocusResultsPending = false;
            searchCountsSummary = null;
            searchResults = buildRecentSearchResultItems();
            searchIdx = 0;
            renderSearchResults();
            updateSearchClearAndStatusUI();
            return;
        }
        var shouldCancelSearch = function() {
            return !searchOpen || mySeq !== searchSeq;
        };
        var allowColdNetworkSearch = q.length >= 2;
        var includeLive = (scope === 'all' || scope === 'live');
        var includeEpg = (scope === 'all' || scope === 'epg');
        var includeVod = (scope === 'all' || scope === 'vod');
        var includeSeries = (scope === 'all' || scope === 'series');

        var liveCatMatches = includeLive ? matchCategoryList(liveGenres, q, 'Live', getModeIndexById('live')) : [];
        var vodCatMatches = includeVod ? matchCategoryList(vodCats, q, 'Movie', getModeIndexById('vod')) : [];
        var seriesCatMatches = includeSeries ? matchCategoryList(seriesCats, q, 'Series', getModeIndexById('series')) : [];
        var allCatMatches = liveCatMatches.concat(vodCatMatches).concat(seriesCatMatches);

        var fullEpgMap = (fullEpgCache[profScope] && fullEpgCache[profScope].map) ? fullEpgCache[profScope].map : null;
        var xmlUrls = (typeof api.getEffectiveXmltvUrls === 'function') ? api.getEffectiveXmltvUrls() : [];
        var activeXmlCat = (typeof api.getLoadedXmltvCatalogSync === 'function') ? api.getLoadedXmltvCatalogSync() : null;

        // Immediately paint fast category matches and searching state without blocking the main thread
        searchAsyncPending = true;
        searchCountsSummary = {
            cats: allCatMatches.length,
            epg: 0,
            live: 0,
            vod: 0,
            series: 0
        };
        applySearchResultsPreservingSelection(allCatMatches);
        renderSearchResults();
        updateSearchClearAndStatusUI();

        var liveMatches = [];
        var epgProgMatches = [];
        var vodMatches = [];
        var seriesMatches = [];

        function publishIncrementalSearchResults(stillPending) {
            if (shouldCancelSearch()) {
                return;
            }
            searchAsyncPending = Boolean(stillPending);
            searchCountsSummary = {
                cats: allCatMatches.length,
                epg: epgProgMatches.length,
                live: liveMatches.length,
                vod: vodMatches.length,
                series: seriesMatches.length
            };
            applySearchResultsPreservingSelection(
                mergeGlobalSearchBuckets({
                    cats: allCatMatches,
                    live: liveMatches,
                    epg: epgProgMatches,
                    vod: vodMatches,
                    series: seriesMatches
                }, q, scope)
            );
            if (searchAutoFocusResultsPending && searchResults.length > 0 && searchFocusArea === 'input') {
                searchAutoFocusResultsPending = false;
                searchFocusArea = 'results';
                updateSearchScopeTabsUI();
            } else if (!stillPending) {
                searchAutoFocusResultsPending = false;
            }
            renderSearchResults();
            updateSearchClearAndStatusUI();
        }

        var hasAnyCachedShortEpg = Boolean(Object.keys(shortEpgCache).length > 0 || (activeXmlCat && !includeEpg));
        var liveCap = (scope === 'live') ? 100 : 40;
        var liveSearchOpts = {
            maxResults: liveCap,
            chunkSize: 1600,
            budgetMs: 5,
            yieldMs: 12,
            shouldCancel: shouldCancelSearch,
            filterFn: function(ch) {
                if (!window._parentalUnlocked && isAdultContentItem(ch)) {
                    return false;
                }
                if (!showHiddenEntries && (isHiddenItem('live', ch.id) || (ch.genreId && isHiddenCategory('live', ch.genreId)))) {
                    return false;
                }
                return true;
            },
            extraScoreFn: function(ch, qStr) {
                return (ch.num !== undefined && String(ch.num) === qStr) ? 1050 : 0;
            },
            getSecondaryText: hasAnyCachedShortEpg ? function(ch) {
                var cachedRec = shortEpgCache[String(ch.id)];
                var chEpgArr = (cachedRec && Array.isArray(cachedRec.list) && cachedRec.list.length > 0)
                    ? cachedRec.list
                    : (!includeEpg ? getCachedOrXmltvShortEpgSync(ch, activeXmlCat) : null);
                if (chEpgArr) {
                    var chParsedNow = parseShortEpgNowNext(chEpgArr);
                    if (chParsedNow.now && chParsedNow.now !== 'No EPG Available') {
                        return chParsedNow.now;
                    }
                }
                return '';
            } : null
        };
        var hasFullLiveCatalogLoaded = Boolean(
            allChannels && allChannels.length > 0 &&
            (typeof allChannelsFullLoaded === 'undefined' ? true : allChannelsFullLoaded) &&
            !(pagedLiveGenresMap && pagedLiveGenresMap['*'])
        );
        function buildLiveSearchPoolSync() {
            var pool = [];
            var seen = {};
            function appendUnique(arr) {
                if (!Array.isArray(arr)) {
                    return;
                }
                for (var ai = 0; ai < arr.length; ai++) {
                    var item = arr[ai];
                    if (!item || item.id === undefined) {
                        continue;
                    }
                    var k = String(item.id);
                    if (!seen[k]) {
                        seen[k] = true;
                        pool.push(item);
                    }
                }
            }
            if (hasFullLiveCatalogLoaded) {
                return allChannels;
            }
            if (allChannels && allChannels.length > 0) {
                appendUnique(allChannels);
            }
            if (api.xtreamLiveSearchCache && api.xtreamLiveSearchCache.profileId === activeProfileId && Array.isArray(api.xtreamLiveSearchCache.items)) {
                appendUnique(api.xtreamLiveSearchCache.items);
                return pool;
            }
            var maps = [api.xtreamLiveByCatCache, api.stalkerLiveByCatCache];
            for (var miMap = 0; miMap < maps.length; miMap++) {
                var map = maps[miMap] || {};
                var mKeys = Object.keys(map);
                for (var mk = 0; mk < mKeys.length; mk++) {
                    appendUnique(map[mKeys[mk]]);
                }
            }
            return pool;
        }
        var localLivePool = buildLiveSearchPoolSync();
        var activeProviderForLiveSearch = api.getProviderType();
        var isM3uColdLiveSearch = Boolean(
            allowColdNetworkSearch &&
            activeProviderForLiveSearch === 'm3u' &&
            !hasFullLiveCatalogLoaded
        );
        var isStalkerPagedLiveSearch = Boolean(
            allowColdNetworkSearch &&
            activeProviderForLiveSearch === 'stalker' &&
            !hasFullLiveCatalogLoaded
        );
        var needFullXtreamLiveFetch = Boolean(
            allowColdNetworkSearch &&
            ((activeProviderForLiveSearch === 'xtream' && (!allChannels || allChannels.length === 0)) ||
             (activeProviderForLiveSearch === 'xtream' && !hasFullLiveCatalogLoaded)) &&
            !(api.xtreamLiveSearchCache && api.xtreamLiveSearchCache.profileId === activeProfileId)
        );
        var liveSearchPromise = !includeLive ?
            Promise.resolve([]) :
            (isM3uColdLiveSearch ?
                api.ensureM3uCatalogLoaded(false).then(function(cat) {
                    if (shouldCancelSearch()) {
                        return [];
                    }
                    var m3uLive = (cat && Array.isArray(cat.liveChannels)) ? cat.liveChannels : localLivePool;
                    if (cat && Array.isArray(cat.liveGenres) && cat.liveGenres.length > 0 && (!Array.isArray(liveGenres) || liveGenres.length <= 3)) {
                        liveGenres = api.getOrderedGenres(cat.liveGenres);
                        liveCatMatches = matchCategoryList(liveGenres, q, 'Live', getModeIndexById('live'));
                        allCatMatches = liveCatMatches.concat(vodCatMatches).concat(seriesCatMatches);
                    }
                    return searchItemsInChunks(m3uLive, q, liveSearchOpts);
                }).catch(function() {
                    return searchItemsInChunks(localLivePool, q, liveSearchOpts);
                }) :
            (needFullXtreamLiveFetch ?
                (function() {
                    if (localLivePool.length > 0) {
                        searchItemsInChunks(localLivePool, q, liveSearchOpts).then(function(partialLive) {
                            if (!shouldCancelSearch() && Array.isArray(partialLive) && partialLive.length > 0 && liveMatches.length === 0) {
                                liveMatches = partialLive;
                                publishIncrementalSearchResults(true);
                            }
                        }).catch(function() {});
                    }
                    var sProf = getActiveProfile();
                    var sProfId = sProf.id;
                    var sEpoch = api.sessionEpoch || 0;
                    var xAuthS = {
                        base: normalizeXtreamServerUrl(sProf.xtreamUrl || ''),
                        user: encodeURIComponent(String(sProf.xtreamUser || '').trim()),
                        pass: encodeURIComponent(String(sProf.xtreamPass || '').trim())
                    };
                    if (!api.xtreamLiveSearchPromise) {
                        api.xtreamLiveSearchPromise = api.xtreamRequest('get_live_streams').then(function(rows) {
                            if (!searchOpen || activeProfileId !== sProfId || api.sessionEpoch !== sEpoch) {
                                return [];
                            }
                            var arr = Array.isArray(rows) ? rows : [];
                            return processArrayInChunks(arr, 1800, function(st, j) {
                                if (!st || st.stream_id === undefined) {
                                    return null;
                                }
                                var stId = String(st.stream_id);
                                var stName = String(st.name || ('Channel ' + (j + 1)));
                                var hasArch = Number(st.tv_archive) === 1;
                                var archDur = (Number(st.tv_archive_duration) || (hasArch ? 3 : 0)) * 24;
                                return {
                                    id: 'xt_live_' + stId,
                                    xtreamStreamId: stId,
                                    epgChannelId: String(st.epg_channel_id || ''),
                                    num: Number(st.num) || (j + 1),
                                    name: stName,
                                    cmd: buildXtreamDirectStreamUrl(xAuthS, 'live', stId, null),
                                    directUrl: true,
                                    useTmpLink: 0,
                                    genreId: String(st.category_id || '*'),
                                    logo: String(st.stream_icon || ''),
                                    archive: hasArch ? 1 : 0,
                                    archiveDuration: archDur,
                                    censored: (String(st.is_adult) === '1' || ADULT_RE.test(stName)) ? 1 : 0,
                                    isVod: false,
                                    isSeries: false
                                };
                            }, function() {
                                return !searchOpen || activeProfileId !== sProfId || api.sessionEpoch !== sEpoch;
                            });
                        }).then(function(mappedLive) {
                            api.xtreamLiveSearchPromise = null;
                            if (searchOpen && activeProfileId === sProfId && api.sessionEpoch === sEpoch && Array.isArray(mappedLive)) {
                                api.xtreamLiveSearchCache = { profileId: sProfId, items: mappedLive };
                            }
                            return mappedLive || [];
                        }).catch(function() {
                            api.xtreamLiveSearchPromise = null;
                            return localLivePool;
                        });
                    }
                    return api.xtreamLiveSearchPromise.then(function(fullLiveArr) {
                        if (shouldCancelSearch()) {
                            return [];
                        }
                        var effectiveLivePool = (Array.isArray(fullLiveArr) && fullLiveArr.length > 0) ? fullLiveArr : localLivePool;
                        return searchItemsInChunks(effectiveLivePool, q, liveSearchOpts);
                    });
                })() :
            (isStalkerPagedLiveSearch ?
                (function() {
                    if (localLivePool.length > 0) {
                        searchItemsInChunks(localLivePool, q, liveSearchOpts).then(function(partialLive) {
                            if (!shouldCancelSearch() && Array.isArray(partialLive) && partialLive.length > 0 && liveMatches.length === 0) {
                                liveMatches = partialLive;
                                publishIncrementalSearchResults(true);
                            }
                        }).catch(function() {});
                    }
                    var ensureGenresP = (Array.isArray(liveGenres) && liveGenres.length > 3) ?
                        Promise.resolve(liveGenres) :
                        (typeof api.request === 'function' ?
                            api.request({ type: 'itv', action: 'get_genres' }).then(function(gRes) {
                                var genresRaw = Array.isArray(gRes) ? gRes : ((gRes && Array.isArray(gRes.data)) ? gRes.data : []);
                                if (genresRaw.length > 0 && typeof api.getOrderedGenres === 'function') {
                                    var ordered = api.getOrderedGenres(genresRaw);
                                    if (Array.isArray(ordered) && ordered.length > 0) {
                                        liveGenres = ordered;
                                        if (!shouldCancelSearch()) {
                                            liveCatMatches = matchCategoryList(liveGenres, q, 'Live', getModeIndexById('live'));
                                            allCatMatches = liveCatMatches.concat(vodCatMatches).concat(seriesCatMatches);
                                        }
                                    }
                                }
                                return liveGenres || [];
                            }).catch(function() { return liveGenres || []; }) :
                            Promise.resolve(liveGenres || []));
                    return ensureGenresP.then(function(genresPool) {
                        if (shouldCancelSearch()) {
                            return [];
                        }
                        var candGenreIds = selectStalkerCandidateGenreIds(genresPool, q, 6);
                        var tasks = [];
                        for (var gi = 0; gi < candGenreIds.length; gi++) {
                            (function(gid) {
                                if (api.stalkerLiveByCatCache && Array.isArray(api.stalkerLiveByCatCache[gid])) {
                                    tasks.push(Promise.resolve(api.stalkerLiveByCatCache[gid]));
                                } else {
                                    tasks.push(api.fetchLiveGenrePage(gid, 1).then(function(res) {
                                        return (res && Array.isArray(res.items)) ? res.items : [];
                                    }).catch(function() { return []; }));
                                }
                            })(candGenreIds[gi]);
                        }
                        tasks.push(api.request({
                            type: 'itv',
                            action: 'get_ordered_list',
                            genre: '*',
                            search: q,
                            force_ch_link_check: '0',
                            fav: '0',
                            sortby: 'number',
                            hd: '0',
                            p: 1
                        }).then(function(res) {
                            var rows = (res && Array.isArray(res.data)) ? res.data : (Array.isArray(res) ? res : []);
                            var out = [];
                            for (var ri = 0; ri < rows.length; ri++) {
                                if (rows[ri]) {
                                    out.push(normalizeChannelObj(rows[ri], ri + 1, rows[ri].tv_genre_id || '*'));
                                }
                            }
                            return out;
                        }).catch(function() { return []; }));
                        return Promise.all(tasks).then(function(batchArrays) {
                            if (shouldCancelSearch()) {
                                return [];
                            }
                            var merged = [];
                            var seenIds = {};
                            function addArr(arr) {
                                if (!Array.isArray(arr)) return;
                                for (var idx2 = 0; idx2 < arr.length; idx2++) {
                                    var chItem = arr[idx2];
                                    if (!chItem || chItem.id === undefined) continue;
                                    var chKey = String(chItem.id);
                                    if (!seenIds[chKey]) {
                                        seenIds[chKey] = true;
                                        merged.push(chItem);
                                    }
                                }
                            }
                            addArr(localLivePool);
                            for (var ba = 0; ba < batchArrays.length; ba++) {
                                addArr(batchArrays[ba]);
                            }
                            return searchItemsInChunks(merged, q, liveSearchOpts);
                        });
                    });
                })() :
                searchItemsInChunks(localLivePool, q, liveSearchOpts))));

        var hasAnyLoadedEpgSource = Boolean(
            activeXmlCat ||
            fullEpgMap ||
            Object.keys(shortEpgCache).length > 0 ||
            Object.keys(epgGridProgramsByCh).length > 0
        );
        var epgSearchPromise = (includeEpg && hasAnyLoadedEpgSource) ?
            searchEpgCatalogInChunks(q, allChannels, function(chObj) {
                return getCachedEpgForSearchChannel(chObj, activeXmlCat, fullEpgMap, q);
            }, {
                maxResults: scope === 'epg' ? 35 : 20,
                shouldCancel: shouldCancelSearch,
                filterChannelFn: function(chObj) {
                    if (!window._parentalUnlocked && isAdultContentItem(chObj)) {
                        return false;
                    }
                    if (!showHiddenEntries && (isHiddenItem('live', chObj.id) || (chObj.genreId && isHiddenCategory('live', chObj.genreId)))) {
                        return false;
                    }
                    return true;
                }
            }) :
            Promise.resolve([]);

        if (scope === 'epg' && allowColdNetworkSearch) {
            if (xmlUrls.length > 0 && !activeXmlCat) {
                api.ensureXmltvLoaded().then(function(loadedXml) {
                    if (loadedXml && !shouldCancelSearch() && searchInput && normalizeSearchInputQuery(searchInput.value) === q) {
                        performSearch(searchInput.value, { force: true });
                    }
                }).catch(function() {});
            }
        }

        function filterVodOrSeriesSearchItem(kind, item) {
            if (!item) {
                return false;
            }
            if (!window._parentalUnlocked && isAdultContentItem(item)) {
                return false;
            }
            if (!showHiddenEntries && (isHiddenItem(kind, item.id) || (item.genreId && isHiddenCategory(kind, item.genreId)))) {
                return false;
            }
            return true;
        }

        function buildLocalPoolFromByCatMap(byCatMap) {
            var pool = [];
            if (!byCatMap) {
                return pool;
            }
            var bKeys = Object.keys(byCatMap);
            for (var bk = 0; bk < bKeys.length; bk++) {
                var bArr = byCatMap[bKeys[bk]];
                if (Array.isArray(bArr) && bArr.length > 0) {
                    for (var bi = 0; bi < bArr.length; bi++) {
                        pool.push(bArr[bi]);
                    }
                }
            }
            return pool;
        }

        function runChunkedCatalogSearch(itemsArr, kind, cap) {
            if (!Array.isArray(itemsArr) || itemsArr.length === 0) {
                return Promise.resolve([]);
            }
            return searchItemsInChunks(itemsArr, q, {
                maxResults: cap,
                chunkSize: 1800,
                budgetMs: 5,
                yieldMs: 12,
                shouldCancel: shouldCancelSearch,
                filterFn: function(it) {
                    return filterVodOrSeriesSearchItem(kind, it);
                },
                getSecondaryText: function(it) {
                    var y = it.year || '';
                    var g = it.genre || '';
                    var c = it.cast || '';
                    var d = it.director || '';
                    var s = it.desc || '';
                    if (!y && !g && !c && !d && !s) {
                        return '';
                    }
                    return y + (g ? (' ' + g) : '') + (c ? (' ' + c) : '') + (d ? (' ' + d) : '') + (s ? (' ' + s) : '');
                }
            });
        }

        var activeProfSearch = getActiveProfile();
        var activeCredSigSearch = getProfileCatalogCacheSig(activeProfSearch);
        var pTypeSearch = api.getProviderType();
        var vodCap = (scope === 'vod') ? 100 : 60;
        var seriesCap = (scope === 'series') ? 100 : 60;

        function queryProxyCatalogSearchForKind(kind, cap) {
            if (!api || !api.proxyUrl || pTypeSearch !== 'xtream') {
                return Promise.resolve({ ready: false, partial: false, items: [] });
            }
            var url = api.proxyUrl + '/catalog-search?profile=' + encodeURIComponent(String(profScope)) +
                '&q=' + encodeURIComponent(q) +
                '&scope=' + encodeURIComponent(kind) +
                '&limit=' + encodeURIComponent(String(cap)) +
                '&sig=' + encodeURIComponent(String(activeCredSigSearch || ''));
            return proxyFetch(url, { method: 'GET' })
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    if (!data || !data.ok || !data.ready) {
                        return { ready: false, partial: Boolean(data && data.partial), status: String((data && data.status) || ''), items: [] };
                    }
                    var rows = (kind === 'vod') ? (data.vod || []) : (data.series || []);
                    var xBase = normalizeXtreamServerUrl(activeProfSearch.xtreamUrl || '');
                    var xUser = encodeURIComponent(String(activeProfSearch.xtreamUser || '').trim());
                    var xPass = encodeURIComponent(String(activeProfSearch.xtreamPass || '').trim());
                    var unpacked = [];
                    for (var ri = 0; ri < rows.length; ri++) {
                        var row = rows[ri];
                        if (!row || !row.id || !row.n) continue;
                        var it;
                        var rawId = String(row.id);
                        var rawName = String(row.n);
                        var rawCat = String(row.c || '*');
                        var isAdltRow = (Number(row.adlt || 0) === 1 || ADULT_RE.test(rawName)) ? 1 : 0;
                        if (kind === 'vod') {
                            var ext = row.ext || 'mp4';
                            it = {
                                id: 'xt_vod_' + rawId,
                                xtreamStreamId: rawId,
                                name: rawName,
                                _qName: rawName.toLowerCase(),
                                poster: String(row.p || ''),
                                logo: String(row.p || ''),
                                year: String(row.y || ''),
                                rating: String(row.r || ''),
                                genreId: rawCat,
                                catId: rawCat,
                                _sortAdded: Number(row.ad || 0) || 0,
                                added: Number(row.ad || 0) || 0,
                                container_extension: ext,
                                censored: isAdltRow,
                                directUrl: true,
                                useTmpLink: 0,
                                isVod: true,
                                isSeries: false,
                                cmd: xBase + '/movie/' + xUser + '/' + xPass + '/' + encodeURIComponent(rawId) + '.' + ext
                            };
                        } else {
                            it = {
                                id: 'xt_ser_' + rawId,
                                xtreamSeriesId: rawId,
                                series_id: rawId,
                                name: rawName,
                                _qName: rawName.toLowerCase(),
                                poster: String(row.p || ''),
                                logo: String(row.p || ''),
                                year: String(row.y || ''),
                                rating: String(row.r || ''),
                                genre: String(row.g || ''),
                                genreId: rawCat,
                                catId: rawCat,
                                censored: isAdltRow,
                                cmd: '',
                                isVod: true,
                                isSeries: true,
                                streamType: 'series'
                            };
                        }
                        if (filterVodOrSeriesSearchItem(kind, it)) {
                            unpacked.push(it);
                        }
                    }
                    if (data.partial) {
                        return { ready: false, partial: true, status: String(data.status || 'warming'), items: unpacked };
                    }
                    return { ready: true, partial: false, status: String(data.status || 'ready'), items: unpacked };
                })
                .catch(function() { return { ready: false, partial: false, status: 'error', items: [] }; });
        }

        function loadPackedIdbRowsCached(kind) {
            var idbKey = (kind === 'vod' ? 'vod_all_' : 'series_all_') + String(profScope);
            var cacheSigKey = idbKey + '|' + String(activeCredSigSearch || '');
            if (searchIdbPackedCache && searchIdbPackedCache[kind + 'Key'] === cacheSigKey && Array.isArray(searchIdbPackedCache[kind + 'Packed'])) {
                return Promise.resolve(searchIdbPackedCache[kind + 'Packed']);
            }
            return vortixIdbGet(idbKey).then(function(rec) {
                if (shouldCancelSearch()) {
                    return null;
                }
                if (rec && rec.sig === activeCredSigSearch && Array.isArray(rec.packed) && rec.packed.length > 0) {
                    if (!searchIdbPackedCache) {
                        searchIdbPackedCache = {};
                    }
                    searchIdbPackedCache[kind + 'Key'] = cacheSigKey;
                    searchIdbPackedCache[kind + 'Packed'] = rec.packed;
                    return rec.packed;
                }
                return null;
            }).catch(function() { return null; });
        }

        function searchXtreamVodFromIdb() {
            return loadPackedIdbRowsCached('vod').then(function(packed) {
                if (shouldCancelSearch() || !packed) {
                    return null;
                }
                var xAuthSearch = {
                    base: normalizeXtreamServerUrl(activeProfSearch.xtreamUrl || ''),
                    user: encodeURIComponent(String(activeProfSearch.xtreamUser || '').trim()),
                    pass: encodeURIComponent(String(activeProfSearch.xtreamPass || '').trim())
                };
                return searchPackedIdbRowsInChunks(packed, q, {
                    maxResults: vodCap,
                    chunkSize: 1800,
                    budgetMs: 5,
                    yieldMs: 12,
                    shouldCancel: shouldCancelSearch,
                    yearIdx: 5,
                    descIdx: 9,
                    filterRowFn: function(row) {
                        if (!window._parentalUnlocked && (row[8] || ADULT_RE.test(String(row[1] || '')))) {
                            return false;
                        }
                        if (!showHiddenEntries && (isHiddenItem('vod', 'xt_vod_' + String(row[0])) || (row[3] && isHiddenCategory('vod', String(row[3]))))) {
                            return false;
                        }
                        return true;
                    },
                    unpackRowFn: function(row) {
                        return unpackXtreamVodRow(row, xAuthSearch);
                    }
                });
            }).catch(function() { return null; });
        }

        function searchXtreamSeriesFromIdb() {
            return loadPackedIdbRowsCached('series').then(function(packed) {
                if (shouldCancelSearch() || !packed) {
                    return null;
                }
                return searchPackedIdbRowsInChunks(packed, q, {
                    maxResults: seriesCap,
                    chunkSize: 1800,
                    budgetMs: 5,
                    yieldMs: 12,
                    shouldCancel: shouldCancelSearch,
                    yearIdx: 4,
                    descIdx: 8,
                    filterRowFn: function(row) {
                        if (!window._parentalUnlocked && (row[7] || ADULT_RE.test(String(row[1] || '')))) {
                            return false;
                        }
                        if (!showHiddenEntries && (isHiddenItem('series', 'xt_ser_' + String(row[0])) || (row[2] && isHiddenCategory('series', String(row[2]))))) {
                            return false;
                        }
                        return true;
                    },
                    unpackRowFn: unpackXtreamSeriesRow
                });
            }).catch(function() { return null; });
        }

        function resolveVodSearchFast() {
            if (!includeVod) {
                return Promise.resolve({ done: true, items: [] });
            }
            if (pTypeSearch === 'm3u') {
                return api.ensureM3uCatalogLoaded(false).then(function(cat) {
                    return runChunkedCatalogSearch(cat && cat.vodItems, 'vod', vodCap).then(function(out) {
                        return { done: true, items: out };
                    });
                }).catch(function() { return { done: true, items: [] }; });
            }
            if (pTypeSearch === 'xtream') {
                if (api.xtreamVodStreamsCache && api.xtreamVodStreamsCache.profileId === activeProfileId) {
                    return runChunkedCatalogSearch(api.xtreamVodStreamsCache.items, 'vod', vodCap).then(function(out) {
                        return { done: true, items: out };
                    });
                }
                if (!allowColdNetworkSearch) {
                    return runChunkedCatalogSearch(buildLocalPoolFromByCatMap(api.xtreamVodByCatCache), 'vod', vodCap).then(function(out) {
                        return { done: true, items: out };
                    });
                }
                return searchXtreamVodFromIdb().then(function(idbOut) {
                    if (shouldCancelSearch()) {
                        return { done: true, items: [] };
                    }
                    if (idbOut !== null) {
                        return { done: true, items: idbOut };
                    }
                    return queryProxyCatalogSearchForKind('vod', vodCap).then(function(proxyRes) {
                        if (shouldCancelSearch()) {
                            return { done: true, items: [] };
                        }
                        if (proxyRes && proxyRes.ready && !proxyRes.partial) {
                            return { done: true, items: proxyRes.items };
                        }
                        return { done: false, items: (proxyRes && Array.isArray(proxyRes.items)) ? proxyRes.items : [] };
                    });
                });
            }
            if (!allowColdNetworkSearch) {
                return Promise.resolve({ done: true, items: [] });
            }
            return api.fetchVodPage('*', 1, q, 'added').then(function(rawVod) {
                var out = [];
                var arr = Array.isArray(rawVod) ? rawVod : [];
                for (var v = 0; v < arr.length && out.length < vodCap; v++) {
                    if (filterVodOrSeriesSearchItem('vod', arr[v])) {
                        out.push(arr[v]);
                    }
                }
                return { done: true, items: out };
            }).catch(function() { return { done: true, items: [] }; });
        }

        function resolveSeriesSearchFast() {
            if (!includeSeries) {
                return Promise.resolve({ done: true, items: [] });
            }
            if (pTypeSearch === 'm3u') {
                return api.ensureM3uCatalogLoaded(false).then(function(cat) {
                    return runChunkedCatalogSearch(cat && cat.seriesItems, 'series', seriesCap).then(function(out) {
                        return { done: true, items: out };
                    });
                }).catch(function() { return { done: true, items: [] }; });
            }
            if (pTypeSearch === 'xtream') {
                if (api.xtreamSeriesCache && api.xtreamSeriesCache.profileId === activeProfileId) {
                    return runChunkedCatalogSearch(api.xtreamSeriesCache.items, 'series', seriesCap).then(function(out) {
                        return { done: true, items: out };
                    });
                }
                if (!allowColdNetworkSearch) {
                    return runChunkedCatalogSearch(buildLocalPoolFromByCatMap(api.xtreamSeriesByCatCache), 'series', seriesCap).then(function(out) {
                        return { done: true, items: out };
                    });
                }
                return searchXtreamSeriesFromIdb().then(function(idbOut) {
                    if (shouldCancelSearch()) {
                        return { done: true, items: [] };
                    }
                    if (idbOut !== null) {
                        return { done: true, items: idbOut };
                    }
                    return queryProxyCatalogSearchForKind('series', seriesCap).then(function(proxyRes) {
                        if (shouldCancelSearch()) {
                            return { done: true, items: [] };
                        }
                        if (proxyRes && proxyRes.ready && !proxyRes.partial) {
                            return { done: true, items: proxyRes.items };
                        }
                        return { done: false, items: (proxyRes && Array.isArray(proxyRes.items)) ? proxyRes.items : [] };
                    });
                });
            }
            if (!allowColdNetworkSearch) {
                return Promise.resolve({ done: true, items: [] });
            }
            return api.fetchSeriesPage('*', 1, q, 'added').then(function(rawSer) {
                var out = [];
                var arr = Array.isArray(rawSer) ? rawSer : [];
                for (var s = 0; s < arr.length && out.length < seriesCap; s++) {
                    if (filterVodOrSeriesSearchItem('series', arr[s])) {
                        out.push(arr[s]);
                    }
                }
                return { done: true, items: out };
            }).catch(function() { return { done: true, items: [] }; });
        }

        function fetchFullXtreamVodAndSearch() {
            return api.fetchVodPage('*', 1, '', 'added').then(function() {
                if (shouldCancelSearch()) {
                    return [];
                }
                if (api.xtreamVodStreamsCache && api.xtreamVodStreamsCache.profileId === activeProfileId) {
                    return runChunkedCatalogSearch(api.xtreamVodStreamsCache.items, 'vod', vodCap);
                }
                return searchXtreamVodFromIdb().then(function(idbOut) {
                    if (idbOut !== null) {
                        return idbOut;
                    }
                    return runChunkedCatalogSearch(buildLocalPoolFromByCatMap(api.xtreamVodByCatCache), 'vod', vodCap);
                });
            }).catch(function() {
                return runChunkedCatalogSearch(buildLocalPoolFromByCatMap(api.xtreamVodByCatCache), 'vod', vodCap);
            });
        }

        function fetchFullXtreamSeriesAndSearch() {
            return api.fetchSeriesPage('*', 1, '', 'added').then(function() {
                if (shouldCancelSearch()) {
                    return [];
                }
                if (api.xtreamSeriesCache && api.xtreamSeriesCache.profileId === activeProfileId) {
                    return runChunkedCatalogSearch(api.xtreamSeriesCache.items, 'series', seriesCap);
                }
                return searchXtreamSeriesFromIdb().then(function(idbOut) {
                    if (idbOut !== null) {
                        return idbOut;
                    }
                    return runChunkedCatalogSearch(buildLocalPoolFromByCatMap(api.xtreamSeriesByCatCache), 'series', seriesCap);
                });
            }).catch(function() {
                return runChunkedCatalogSearch(buildLocalPoolFromByCatMap(api.xtreamSeriesByCatCache), 'series', seriesCap);
            });
        }

        var livePending = Boolean(includeLive);
        var epgPending = Boolean(includeEpg && hasAnyLoadedEpgSource);
        var vodSeriesPending = Boolean(includeVod || includeSeries);
        function isAnySearchPending() {
            return livePending || epgPending || vodSeriesPending;
        }

        liveSearchPromise.then(function(liveRes) {
            if (shouldCancelSearch()) {
                return;
            }
            livePending = false;
            liveMatches = Array.isArray(liveRes) ? liveRes : [];
            publishIncrementalSearchResults(isAnySearchPending());
        });

        epgSearchPromise.then(function(epgRes) {
            if (shouldCancelSearch()) {
                return;
            }
            epgPending = false;
            epgProgMatches = Array.isArray(epgRes) ? epgRes : [];
            if (includeEpg && epgProgMatches.length === 0 && pTypeSearch === 'stalker' && !fullEpgMap && allChannels[0] &&
                (!isStalkerPagedLiveSearch || scope === 'epg')) {
                api.fetchFullEpg(allChannels[0].id).then(function() {
                    if (!shouldCancelSearch() && searchInput && normalizeSearchInputQuery(searchInput.value) === q && fullEpgCache[profScope]) {
                        performSearch(searchInput.value, { force: true });
                    }
                }).catch(function() {});
            }
            publishIncrementalSearchResults(isAnySearchPending());
        });

        if (!vodSeriesPending) {
            return;
        }

        Promise.all([resolveVodSearchFast(), resolveSeriesSearchFast()]).then(function(res) {
            if (shouldCancelSearch()) {
                return;
            }
            var vodFast = res[0] || { done: true, items: [] };
            var seriesFast = res[1] || { done: true, items: [] };
            var needVodCold = includeVod && !vodFast.done && pTypeSearch === 'xtream';
            var needSeriesCold = includeSeries && !seriesFast.done && pTypeSearch === 'xtream';

            if (vodFast.done) {
                vodMatches = Array.isArray(vodFast.items) ? vodFast.items : [];
            }
            if (seriesFast.done) {
                seriesMatches = Array.isArray(seriesFast.items) ? seriesFast.items : [];
            }
            if (!needVodCold && !needSeriesCold) {
                vodSeriesPending = false;
                publishIncrementalSearchResults(isAnySearchPending());
                return;
            }

            var prewarmPriorityKind = (scope === 'series' || (needSeriesCold && !needVodCold)) ? 'series' : 'vod';
            var prewarmP = (typeof triggerBackgroundProxyCatalogPrewarm === 'function') ?
                Promise.resolve(triggerBackgroundProxyCatalogPrewarm(true, prewarmPriorityKind)) :
                Promise.resolve(null);

            var partialProxyVod = (!vodFast.done && Array.isArray(vodFast.items)) ? vodFast.items : [];
            var partialProxySeries = (!seriesFast.done && Array.isArray(seriesFast.items)) ? seriesFast.items : [];

            // Show any partial proxy or cached category hits immediately while full catalogs load
            var partialVodP = (needVodCold && partialProxyVod.length === 0) ?
                runChunkedCatalogSearch(buildLocalPoolFromByCatMap(api.xtreamVodByCatCache), 'vod', vodCap) :
                Promise.resolve(partialProxyVod);
            var partialSeriesP = (needSeriesCold && partialProxySeries.length === 0) ?
                runChunkedCatalogSearch(buildLocalPoolFromByCatMap(api.xtreamSeriesByCatCache), 'series', seriesCap) :
                Promise.resolve(partialProxySeries);

            function runBrowserColdXtreamFallback() {
                var chain = Promise.resolve();
                if (needVodCold) {
                    chain = chain.then(function() {
                        if (shouldCancelSearch()) return;
                        return fetchFullXtreamVodAndSearch().then(function(vRes) {
                            if (shouldCancelSearch()) return;
                            if (Array.isArray(vRes) && (vRes.length > 0 || vodMatches.length === 0)) {
                                vodMatches = vRes;
                            }
                            publishIncrementalSearchResults(needSeriesCold || livePending || epgPending);
                        });
                    });
                }
                if (needSeriesCold) {
                    chain = chain.then(function() {
                        if (shouldCancelSearch()) return;
                        return fetchFullXtreamSeriesAndSearch().then(function(sRes) {
                            if (shouldCancelSearch()) return;
                            if (Array.isArray(sRes) && (sRes.length > 0 || seriesMatches.length === 0)) {
                                seriesMatches = sRes;
                            }
                        });
                    });
                }
                chain.then(function() {
                    if (shouldCancelSearch()) return;
                    vodSeriesPending = false;
                    publishIncrementalSearchResults(isAnySearchPending());
                });
            }

            Promise.all([partialVodP, partialSeriesP, prewarmP]).then(function(partials) {
                if (shouldCancelSearch()) {
                    return;
                }
                if (needVodCold && Array.isArray(partials[0]) && partials[0].length > 0) {
                    vodMatches = partials[0];
                }
                if (needSeriesCold && Array.isArray(partials[1]) && partials[1].length > 0) {
                    seriesMatches = partials[1];
                }
                publishIncrementalSearchResults(true);

                // If the local streaming proxy is indexing this catalog off-thread, poll it cleanly
                // instead of downloading a duplicate 50-120MB JSON blob into Tizen WebKit RAM.
                var prewarmInfo = partials[2];
                if (prewarmInfo && (prewarmInfo.status === 'warming' || prewarmInfo.status === 'ready')) {
                    searchTriggeredProxyPrewarm = true;
                    var pollAttempts = 0;
                    var vodPollDone = !needVodCold;
                    var serPollDone = !needSeriesCold;
                    var pollProxyOnce = function() {
                        searchPollTimer = null;
                        if (shouldCancelSearch()) {
                            return;
                        }
                        pollAttempts++;
                        var qVodP = vodPollDone ? Promise.resolve(null) : queryProxyCatalogSearchForKind('vod', vodCap);
                        var qSerP = serPollDone ? Promise.resolve(null) : queryProxyCatalogSearchForKind('series', seriesCap);
                        Promise.all([qVodP, qSerP]).then(function(pRes) {
                            if (shouldCancelSearch()) {
                                return;
                            }
                            var vr = pRes[0];
                            var sr = pRes[1];
                            if (vr && Array.isArray(vr.items) && (vr.items.length > 0 || (vr.ready && !vr.partial))) {
                                vodMatches = vr.items;
                            }
                            if (vr && vr.ready && !vr.partial) {
                                vodPollDone = true;
                            }
                            if (sr && Array.isArray(sr.items) && (sr.items.length > 0 || (sr.ready && !sr.partial))) {
                                seriesMatches = sr.items;
                            }
                            if (sr && sr.ready && !sr.partial) {
                                serPollDone = true;
                            }
                            var proxyFailedOrStale = Boolean(
                                (vr && (vr.status === 'stale' || vr.status === 'error')) ||
                                (sr && (sr.status === 'stale' || sr.status === 'error'))
                            );
                            var proxyStoppedIncomplete = Boolean(
                                (!vodPollDone && vr && vr.status && vr.status !== 'warming') ||
                                (!serPollDone && sr && sr.status && sr.status !== 'warming')
                            );
                            if (proxyFailedOrStale || proxyStoppedIncomplete) {
                                needVodCold = !vodPollDone;
                                needSeriesCold = !serPollDone;
                                runBrowserColdXtreamFallback();
                                return;
                            }
                            if ((vodPollDone && serPollDone) || pollAttempts >= 60) {
                                if (!vodPollDone || !serPollDone) {
                                    needVodCold = !vodPollDone;
                                    needSeriesCold = !serPollDone;
                                    runBrowserColdXtreamFallback();
                                    return;
                                }
                                vodSeriesPending = false;
                                publishIncrementalSearchResults(isAnySearchPending());
                                return;
                            }
                            publishIncrementalSearchResults(true);
                            searchPollTimer = setTimeout(pollProxyOnce, 900);
                        }).catch(function() {
                            if (shouldCancelSearch()) return;
                            needVodCold = !vodPollDone;
                            needSeriesCold = !serPollDone;
                            runBrowserColdXtreamFallback();
                        });
                    };
                    searchPollTimer = setTimeout(pollProxyOnce, prewarmInfo.status === 'ready' ? 120 : 850);
                    return;
                }

                runBrowserColdXtreamFallback();
            });
        });
    }

    var lastCatalogPrewarmSig = '';
    function cancelBackgroundProxyCatalogPrewarm() {
        try {
            lastCatalogPrewarmSig = '';
            if (!api || !api.proxyUrl) {
                return;
            }
            var profId = String(activeProfileId || 'default');
            proxyFetch(api.proxyUrl + '/catalog-prewarm-cancel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ profileId: profId })
            }).catch(function() {});
        } catch (eCancPre) {}
    }
    function triggerBackgroundProxyCatalogPrewarm(forceNow, priorityKind) {
        try {
            if (!forceNow && typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) {
                return;
            }
            if (!api || !api.proxyUrl || typeof api.getProviderType !== 'function' || api.getProviderType() !== 'xtream') {
                return Promise.resolve(null);
            }
            var prof = (typeof getActiveProfile === 'function') ? getActiveProfile() : null;
            if (!prof || !prof.xtreamUrl || !prof.xtreamUser || !prof.xtreamPass) {
                return Promise.resolve(null);
            }
            var profId = String(activeProfileId || prof.id || 'default');
            var credSig = (typeof getProfileCatalogCacheSig === 'function') ? getProfileCatalogCacheSig(prof) : (String(prof.xtreamUrl) + '|' + String(prof.xtreamUser));
            var dedupKey = profId + '::' + credSig;
            if (!forceNow && lastCatalogPrewarmSig === dedupKey) {
                return Promise.resolve({ status: 'warming' });
            }
            lastCatalogPrewarmSig = dedupKey;
            return proxyFetch(api.proxyUrl + '/catalog-prewarm', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    profileId: profId,
                    sig: credSig,
                    force: Boolean(forceNow),
                    priorityKind: priorityKind === 'series' ? 'series' : 'vod',
                    xtreamUrl: normalizeXtreamServerUrl(prof.xtreamUrl),
                    xtreamUser: String(prof.xtreamUser || '').trim(),
                    xtreamPass: String(prof.xtreamPass || '').trim(),
                    userAgent: String(prof.userAgent || '')
                })
            }).then(function(rPre) {
                return (rPre && rPre.ok) ? rPre.json().catch(function() { return null; }) : null;
            }).then(function(preJson) {
                if (preJson && (preJson.status === 'deferred' || preJson.status === 'incomplete')) {
                    lastCatalogPrewarmSig = '';
                }
                return preJson || null;
            }).catch(function() {
                lastCatalogPrewarmSig = '';
                return null;
            });
        } catch (ePrewarm) {
            return Promise.resolve(null);
        }
    }

    function renderSearchResults() {
        renderList(searchResultsContainer, searchResults, searchIdx, function(item) {
            if (item.isCategoryResult || item.isEpgProgramResult || item.isRecentSearchResult || item.isClearRecentResult) {
                return item.display;
            }
            var yearSuffix = (item.year && String(item.name || '').indexOf('(' + item.year + ')') === -1) ? (' (' + item.year + ')') : '';
            if (item.isSeries) {
                return '📁 [Series] ' + item.name + yearSuffix;
            }
            if (item.isVod) {
                return '🎬 [Movie] ' + item.name + yearSuffix;
            }
            return '📺 [Live] ' + (item.num ? (item.num + '. ') : '') + item.name;
        }, 6);
    }
    function jumpToCategoryFromSearch(catResult) {
        if (!catResult) {
            return;
        }
        var targetMode = (typeof catResult.targetModeIdx === 'number' && modes[catResult.targetModeIdx] && isContentModeId(modes[catResult.targetModeIdx].id)) ? catResult.targetModeIdx : getModeIndexById('live');
        var targetModeId = (modes[targetMode] && modes[targetMode].id) ? modes[targetMode].id : 'live';
        var reqProfId = activeProfileId;
        var myJumpSeq = ++modeSwitchSeq;
        modeIdx = targetMode;
        lastContentModeIdx = targetMode;
        catFilterText = '';
        itemFilterText = '';
        seriesStack = [];
        seriesLoading = false;
        rawItems = [];
        currentItems = [];
        activeCol = 'items';
        setOverlayVisible(true);
        renderModes();
        updateColumnFocusClasses();
        if (catsHeaderEl) {
            catsHeaderEl.textContent = 'Categories';
        }
        if (itemsHeaderEl && modes[modeIdx]) {
            itemsHeaderEl.textContent = modes[modeIdx].title;
        }
        function applyCategorySelection(catsList) {
            if (activeProfileId !== reqProfId || modeSwitchSeq !== myJumpSeq || lastContentModeIdx !== targetMode) {
                return;
            }
            rawCats = catsList || [];
            applyColumnFilters();
            var foundCatIdx = 0;
            for (var i = 0; i < currentCats.length; i++) {
                if (String(currentCats[i].id) === String(catResult.catId)) {
                    foundCatIdx = i;
                    break;
                }
            }
            catIdx = foundCatIdx;
            renderModes();
            renderCats();
            selectCategory(foundCatIdx, false, true);
        }
        if (targetModeId === 'live') {
            if (liveGenres.length > 0) {
                applyCategorySelection(liveGenres);
            } else {
                api.fetchLiveCatalog(false).then(function(cat) {
                    if (activeProfileId !== reqProfId) {
                        return;
                    }
                    liveGenres = cat.genres || [];
                    allChannels = cat.channels || [];
                    allChannelsFullLoaded = allChannels.length > 0;
                    rebuildGenreChannelCounts();
                    applyCategorySelection(liveGenres);
                }).catch(function() {
                    applyCategorySelection([]);
                });
            }
        } else if (targetModeId === 'vod') {
            if (vodCats.length > 0) {
                applyCategorySelection(vodCats);
            } else {
                api.fetchVodCategories().then(function(cats) {
                    if (activeProfileId !== reqProfId) {
                        return;
                    }
                    vodCats = cats || [];
                    applyCategorySelection(vodCats);
                }).catch(function() {
                    applyCategorySelection([]);
                });
            }
        } else if (targetModeId === 'series') {
            if (seriesCats.length > 0) {
                applyCategorySelection(seriesCats);
            } else {
                api.fetchSeriesCategories().then(function(cats) {
                    if (activeProfileId !== reqProfId) {
                        return;
                    }
                    seriesCats = cats || [];
                    applyCategorySelection(seriesCats);
                }).catch(function() {
                    applyCategorySelection([]);
                });
            }
        }
    }
    function jumpToSeriesFromSearch(seriesItem) {
        if (!seriesItem) {
            return;
        }
        var wasSeriesMode = (modes[lastContentModeIdx] && modes[lastContentModeIdx].id === 'series' && seriesCats.length > 0 && rawCats === seriesCats);
        var reqProfId = activeProfileId;
        var seriesModeIdx = getModeIndexById('series');
        modeIdx = seriesModeIdx;
        lastContentModeIdx = seriesModeIdx;
        seriesLoading = false;
        activeCol = 'items';
        setOverlayVisible(true);
        updateColumnFocusClasses();
        if (!wasSeriesMode) {
            catFilterText = '';
            itemFilterText = '';
            seriesStack = [];
            catIdx = 0;
            itemIdx = 0;
            loadedCatSignature = 'series:*';
            rawCats = seriesCats.length > 0 ? seriesCats : [
                { id: '*', title: 'All Series', censored: false },
                { id: 'new', title: '🆕 Recently Added', censored: false },
                { id: 'cont', title: '▶ Continue Watching', censored: false },
                { id: 'fav', title: '★ Favorites', censored: false },
                { id: 'rec', title: '⏱ History', censored: false }
            ];
            rawItems = [seriesItem];
            applyColumnFilters();
            renderModes();
            renderCats();
            if (seriesCats.length <= 5) {
                api.fetchSeriesCategories().then(function(cats) {
                    if (activeProfileId !== reqProfId) {
                        return;
                    }
                    if (Array.isArray(cats) && cats.length > 0) {
                        seriesCats = cats;
                        if (getActiveContentModeId() === 'series') {
                            rawCats = seriesCats;
                            applyColumnFilters();
                            renderCats();
                        }
                    }
                }).catch(function() {});
            }
        } else {
            renderModes();
        }
        stepIntoSeries(seriesItem);
    }
    function updateFilterStatusMsg() {
        if (!filterStatusMsgEl) {
            return;
        }
        var q = inpFilterEl ? String(inpFilterEl.value || '').trim() : '';
        var total = filterTargetCol === 'cats' ? rawCats.length : rawItems.length;
        var matched = filterTargetCol === 'cats' ? currentCats.length : currentItems.length;
        var noun = filterTargetCol === 'cats' ? 'categories' : 'items';
        filterStatusMsgEl.classList.remove('is-loading');
        if (!q) {
            filterStatusMsgEl.textContent = 'Showing all ' + matched + ' ' + noun + ' • Type to filter live';
        } else if (matched === 0) {
            filterStatusMsgEl.textContent = 'No ' + noun + ' match "' + q + '" — Press YELLOW to clear';
        } else {
            filterStatusMsgEl.textContent = matched + ' of ' + total + ' ' + noun + ' match "' + q + '"';
        }
    }
    function applyLiveFilterValue(val, shouldClose) {
        var clean = String(val || '').trim();
        if (filterTargetCol === 'cats') {
            catFilterText = clean;
            catIdx = 0;
        } else {
            itemFilterText = clean;
            itemIdx = 0;
        }
        applyColumnFilters();
        renderUI();
        updateFilterStatusMsg();
        if (shouldClose) {
            closeFilterModal();
        }
    }
    function openFilterModal(targetCol) {
        filterOpen = true;
        filterRow = 0;
        filterCol = 0;
        filterTargetCol = targetCol || (activeCol === 'cats' ? 'cats' : 'items');
        filterInitialText = filterTargetCol === 'cats' ? catFilterText : itemFilterText;
        if (filterModalTitle) {
            filterModalTitle.textContent = filterTargetCol === 'cats' ? 'Filter Categories' : 'Filter Channels / Content';
        }
        if (inpFilterEl) {
            inpFilterEl.value = filterInitialText;
        }
        updateFilterStatusMsg();
        if (filterModal) {
            filterModal.classList.add('visible');
        }
        updateFilterFocus();
        updateContextualHelpBar();
        if (inpFilterEl && typeof inpFilterEl.focus === 'function') {
            setTimeout(function() {
                if (filterOpen && inpFilterEl) {
                    inpFilterEl.focus();
                }
            }, 20);
        }
    }
    function closeFilterModal(restoreInitial) {
        if (restoreInitial) {
            if (filterTargetCol === 'cats') {
                catFilterText = filterInitialText || '';
            } else {
                itemFilterText = filterInitialText || '';
            }
            applyColumnFilters();
            renderUI();
        }
        filterOpen = false;
        if (inpFilterEl) {
            inpFilterEl.blur();
        }
        if (filterModal) {
            filterModal.classList.remove('visible');
        }
        updateContextualHelpBar();
    }
    function updateFilterFocus() {
        return applyGridFocus(filterEls, filterGrid, filterRow, filterCol);
    }
    if (inpFilterEl) {
        inpFilterEl.oninput = function() {
            if (!filterOpen) {
                return;
            }
            applyLiveFilterValue(inpFilterEl.value, false);
        };
    }
    if (btnFilterApplyEl) {
        btnFilterApplyEl.onclick = function() {
            applyLiveFilterValue(inpFilterEl ? inpFilterEl.value : '', true);
        };
    }
    if (btnFilterClearEl) {
        btnFilterClearEl.onclick = function() {
            if (inpFilterEl) {
                inpFilterEl.value = '';
            }
            applyLiveFilterValue('', true);
        };
    }

    function bindWheelSafe(el, handler) {
        if (!el) {
            return;
        }
        try {
            el.addEventListener('wheel', handler, { passive: false });
        } catch (ex) {
            el.addEventListener('wheel', handler, false);
        }
    }

    function bindModalCloseHandlers(cfg) {
        if (!cfg.el) {
            return;
        }
        cfg.el.addEventListener('click', function(ev) {
            if (ev.target === cfg.el) {
                cfg.closeFn();
            }
        });
        var innerBox = cfg.el.firstElementChild;
        if (!cfg.skipCloseX && innerBox && !innerBox.querySelector('.modal-close-x')) {
            var closeX = document.createElement('div');
            closeX.className = 'modal-close-x';
            closeX.textContent = '×';
            closeX.title = 'Close (Back / Esc)';
            closeX.onclick = function(ev) {
                ev.stopPropagation();
                cfg.closeFn();
            };
            innerBox.appendChild(closeX);
        }
    }

    function setupMouseListeners() {
        if (profileBadgeEl) {
            profileBadgeEl.onclick = function(ev) {
                ev.stopPropagation();
                openSettings();
            };
        }
        if (accountBadgeEl) {
            accountBadgeEl.title = 'Click to refresh portal catalog';
            accountBadgeEl.onclick = function(ev) {
                ev.stopPropagation();
                forceRefreshCurrentCatalog();
            };
        }
        if (appBrandEl) {
            appBrandEl.title = 'Click to toggle Fullscreen / Guide';
            appBrandEl.onclick = function(ev) {
                ev.stopPropagation();
                if (settingsOpen) {
                    closeSettings();
                } else if (currentPlayingItem) {
                    setOverlayVisible(!uiVisible);
                }
            };
        }
        if (clockDisplayEl) {
            clockDisplayEl.title = 'Click to cycle Sleep Timer';
            clockDisplayEl.style.cursor = 'pointer';
            clockDisplayEl.onclick = function(ev) {
                ev.stopPropagation();
                cycleSleepTimer();
            };
        }
        if (sleepTimerBadgeEl) {
            sleepTimerBadgeEl.onclick = function(ev) {
                ev.stopPropagation();
                cycleSleepTimer();
            };
        }
        if (reminderBadgeEl) {
            reminderBadgeEl.onclick = function(ev) {
                ev.stopPropagation();
                openEpgModal(currentItems[itemIdx] || currentPlayingItem);
            };
        }
        if (recStatusBadgeEl) {
            recStatusBadgeEl.onclick = function(ev) {
                ev.stopPropagation();
                toggleStreamRecording();
            };
        }
        var modalConfigs = [
            { el: searchModal, closeFn: closeSearch },
            { el: filterModal, closeFn: closeFilterModal },
            { el: epgModal, closeFn: closeEpgModal },
            { el: pinModalEl, closeFn: closePinModal },
            { el: tracksModalEl, closeFn: closeTracksModal },
            { el: document.getElementById('trailer-modal'), closeFn: closeTrailerModal, skipCloseX: true },
            { el: document.getElementById('profile-picker-modal'), closeFn: closeProfilePickerModal, skipCloseX: true },
            { el: document.getElementById('dvr-modal'), closeFn: closeDvrModal },
            { el: exitModalEl, closeFn: closeExitModal },
            { el: document.getElementById('kofi-support-modal'), closeFn: closeKofiSupportModal, skipCloseX: true },
            { el: document.getElementById('release-notify-modal'), closeFn: closeReleaseNotifyModal, skipCloseX: true }
        ];
        for (var m = 0; m < modalConfigs.length; m++) {
            bindModalCloseHandlers(modalConfigs[m]);
        }

        document.addEventListener('dblclick', function(ev) {
            if (exitModalOpen || kofiModalOpen || releaseNotifyModalOpen || settingsOpen || searchOpen || filterOpen || epgModalOpen || pinModalOpen || tracksModalOpen || miniZapOpen || trailerModalOpen || profilePickerOpen || dvrModalOpen) {
                return;
            }
            if (ev.target === document.body || ev.target === overlayEl) {
                if (currentPlayingItem) {
                    setOverlayVisible(!uiVisible);
                }
            }
        });

        if (filterBadgeEl) {
            filterBadgeEl.title = 'Click to clear filters';
            filterBadgeEl.onclick = function(ev) {
                ev.stopPropagation();
                var prevSort = currentSort;
                catFilterText = '';
                itemFilterText = '';
                currentSort = 'added';
                var resetModeId = getActiveContentModeId();
                var resetCat = currentCats[catIdx];
                var needCatalogReload = prevSort !== 'added' &&
                    (resetModeId === 'vod' || resetModeId === 'series') &&
                    seriesStack.length === 0 &&
                    resetCat && resetCat.id !== 'cont' && resetCat.id !== 'fav' && resetCat.id !== 'rec';
                if (needCatalogReload) {
                    applyColumnFilters();
                    selectCategory(catIdx, true);
                } else {
                    applyColumnFilters();
                    renderUI();
                }
                showToast('Filters cleared');
            };
        }
        if (searchInput) {
            var scheduleSearchInputDebounce = function() {
                if (!searchOpen || !searchInput || isSearchUpToDateFor(searchInput.value)) {
                    return;
                }
                if (searchFocusArea !== 'input') {
                    searchFocusArea = 'input';
                    updateSearchScopeTabsUI();
                }
                searchAutoFocusResultsPending = false;
                if (searchDebounce) {
                    clearTimeout(searchDebounce);
                }
                searchDebounce = setTimeout(function() {
                    if (searchOpen && searchInput) {
                        performSearch(searchInput.value);
                    }
                }, 340);
            };
            searchInput.onfocus = function() {
                if (searchOpen && searchFocusArea !== 'input') {
                    searchFocusArea = 'input';
                    updateSearchScopeTabsUI();
                }
            };
            searchInput.oninput = scheduleSearchInputDebounce;
            searchInput.onchange = scheduleSearchInputDebounce;
            searchInput.addEventListener('compositionend', scheduleSearchInputDebounce);
        }
        if (vodProgressWrap) {
            var cachedVodBarRect = null;
            var cachedVodBarRectTs = 0;
            var hoverScrubRaf = null;
            var dragScrubRaf = null;
            var pendingHoverTargetMs = null;
            var pendingDragTargetMs = null;
            var readVodBarRect = function(forceRefresh) {
                var nowTs = Date.now();
                if (!forceRefresh && cachedVodBarRect && (nowTs - cachedVodBarRectTs) < 250) {
                    return cachedVodBarRect;
                }
                cachedVodBarRect = vodProgressWrap.getBoundingClientRect();
                cachedVodBarRectTs = nowTs;
                return cachedVodBarRect;
            };
            window.addEventListener('resize', function() {
                cachedVodBarRect = null;
            });
            var calcVodTargetMsFromEvent = function(ev, forceRefresh) {
                var rect = readVodBarRect(forceRefresh);
                if (!rect || rect.width <= 0) {
                    return vodCurrentMs;
                }
                var ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
                var maxTarget = vodDurationMs > 2000 ? (vodDurationMs - 2000) : vodDurationMs;
                return Math.floor(Math.max(0, Math.min(maxTarget, ratio * vodDurationMs)));
            };
            vodProgressWrap.onmouseenter = function() {
                cachedVodBarRect = null;
            };
            vodProgressWrap.onmousemove = function(ev) {
                if ((!isPlayingVod && !isPlayingCatchup) || vodDurationMs <= 0) {
                    return;
                }
                if (vodSeekDragging) {
                    return;
                }
                vodSeekHoverActive = true;
                if (seekTargetMs === null) {
                    pendingHoverTargetMs = calcVodTargetMsFromEvent(ev, false);
                    if (!hoverScrubRaf && typeof requestAnimationFrame === 'function') {
                        hoverScrubRaf = requestAnimationFrame(function() {
                            hoverScrubRaf = null;
                            if (vodSeekHoverActive && !vodSeekDragging && seekTargetMs === null && pendingHoverTargetMs !== null) {
                                renderVodSeekPreviewUi(pendingHoverTargetMs, 0, true);
                            }
                        });
                    } else if (typeof requestAnimationFrame !== 'function') {
                        renderVodSeekPreviewUi(pendingHoverTargetMs, 0, true);
                    }
                }
            };
            vodProgressWrap.onmouseleave = function() {
                vodSeekHoverActive = false;
                pendingHoverTargetMs = null;
                if (hoverScrubRaf && typeof cancelAnimationFrame === 'function') {
                    cancelAnimationFrame(hoverScrubRaf);
                    hoverScrubRaf = null;
                }
                if (!vodSeekDragging && seekTargetMs === null) {
                    hideVodSeekOverlayUi();
                }
            };
            vodProgressWrap.onmousedown = function(ev) {
                ev.stopPropagation();
                ev.preventDefault();
                if ((!isPlayingVod && !isPlayingCatchup) || vodDurationMs <= 0) {
                    return;
                }
                vodSeekDragging = true;
                if (seekDebounceTimer) {
                    clearTimeout(seekDebounceTimer);
                    seekDebounceTimer = null;
                }
                seekTargetMs = calcVodTargetMsFromEvent(ev, true);
                renderVodSeekPreviewUi(seekTargetMs, 0, false);
                showOSD(formatOsdTitle(currentPlayingItem), 'SCRUBBING');
            };
            window.addEventListener('mousemove', function(ev) {
                if (!vodSeekDragging || (!isPlayingVod && !isPlayingCatchup) || vodDurationMs <= 0) {
                    return;
                }
                pendingDragTargetMs = calcVodTargetMsFromEvent(ev, false);
                seekTargetMs = pendingDragTargetMs;
                if (!dragScrubRaf && typeof requestAnimationFrame === 'function') {
                    dragScrubRaf = requestAnimationFrame(function() {
                        dragScrubRaf = null;
                        if (vodSeekDragging && pendingDragTargetMs !== null) {
                            renderVodSeekPreviewUi(pendingDragTargetMs, 0, false);
                        }
                    });
                } else if (typeof requestAnimationFrame !== 'function') {
                    renderVodSeekPreviewUi(pendingDragTargetMs, 0, false);
                }
            });
            var vodLastDragCommitAt = 0;
            window.addEventListener('mouseup', function() {
                if (!vodSeekDragging) {
                    return;
                }
                vodSeekDragging = false;
                pendingDragTargetMs = null;
                if (dragScrubRaf && typeof cancelAnimationFrame === 'function') {
                    cancelAnimationFrame(dragScrubRaf);
                    dragScrubRaf = null;
                }
                vodLastDragCommitAt = Date.now();
                commitPendingVodSeek();
            });
            vodProgressWrap.onclick = function(ev) {
                ev.stopPropagation();
                if ((!isPlayingVod && !isPlayingCatchup) || vodDurationMs <= 0) {
                    return;
                }
                if (vodSeekDragging || (Date.now() - vodLastDragCommitAt) < 250) {
                    return;
                }
                var targetMs = calcVodTargetMsFromEvent(ev, false);
                scrubVodByOffset(targetMs - vodCurrentMs, { immediate: true, stepMs: 0 });
            };
        }
        if (vodSeekControlsEl) {
            vodSeekControlsEl.onclick = function(ev) {
                ev.stopPropagation();
                var btn = ev.target && ev.target.closest ? ev.target.closest('button') : ev.target;
                if (!btn) {
                    return;
                }
                if (btn.id === 'btn-vod-playpause') {
                    togglePlayPause();
                    refreshVodTimelineExtras();
                    if (typeof scheduleOsdAutoHide === 'function') {
                        scheduleOsdAutoHide();
                    }
                    return;
                }
                var seekAttr = btn.getAttribute('data-seek-ms');
                if (seekAttr !== null && seekAttr !== '') {
                    var delta = Number(seekAttr);
                    if (!isNaN(delta) && delta !== 0) {
                        scrubVodByOffset(delta, { stepMs: Math.abs(delta), debounceMs: 380 });
                    }
                    if (typeof scheduleOsdAutoHide === 'function') {
                        scheduleOsdAutoHide();
                    }
                }
            };
        }
        bindWheelSafe(modesColEl, function(ev) {
            ev.preventDefault();
            activeCol = 'modes';
            var dir = ev.deltaY > 0 ? 1 : -1;
            modeIdx = (modeIdx + dir + modes.length) % modes.length;
            updateColumnFocusClasses();
            renderModes();
            if (settingsOpen) {
                updateSettingsFocus();
            }
        });
        bindWheelSafe(catsColEl, function(ev) {
            ev.preventDefault();
            if (currentCats.length === 0) {
                return;
            }
            userInteractedSinceBoot = true;
            syncModeCursorToActiveContent();
            activeCol = 'cats';
            var dir = ev.deltaY > 0 ? 1 : -1;
            catIdx = (catIdx + dir + currentCats.length) % currentCats.length;
            updateColumnFocusClasses();
            renderCats();
            scheduleCategoryPreview();
        });
        bindWheelSafe(itemsColEl, function(ev) {
            ev.preventDefault();
            if (currentItems.length === 0) {
                return;
            }
            userInteractedSinceBoot = true;
            syncModeCursorToActiveContent();
            activeCol = 'items';
            var inGridWheel = isPosterGridNavActive();
            var wheelGridCols = (typeof getPosterGridCols === 'function') ? getPosterGridCols() : 4;
            var step = inGridWheel ? (ev.deltaY > 0 ? wheelGridCols : -wheelGridCols) : (ev.deltaY > 0 ? 2 : -2);
            itemIdx = Math.max(0, Math.min(currentItems.length - 1, itemIdx + step));
            updateColumnFocusClasses();
            renderItems();
            if (!inGridWheel) {
                updatePreviewPanel();
            }
            loadMoreCatalogIfNeeded();
        });
        bindWheelSafe(epgModalList, function(ev) {
            ev.preventDefault();
            if (epgModalItems.length === 0) {
                return;
            }
            var step = ev.deltaY > 0 ? 1 : -1;
            epgModalIdx = Math.max(0, Math.min(epgModalItems.length - 1, epgModalIdx + step));
            renderEpgModalList();
        });
        bindWheelSafe(epgGridRowsEl, function(ev) {
            ev.preventDefault();
            if (epgViewMode !== 'grid' || epgGridChannels.length === 0) {
                return;
            }
            var step = ev.deltaY > 0 ? 1 : -1;
            epgGridChIdx = Math.max(0, Math.min(epgGridChannels.length - 1, epgGridChIdx + step));
            loadEpgGridVisibleChannels();
        });
        bindWheelSafe(searchResultsContainer, function(ev) {
            ev.preventDefault();
            if (searchResults.length === 0) {
                return;
            }
            searchFocusArea = 'results';
            var step = ev.deltaY > 0 ? 1 : -1;
            searchIdx = Math.max(0, Math.min(searchResults.length - 1, searchIdx + step));
            renderSearchResults();
        });
        bindWheelSafe(tracksListEl, function(ev) {
            ev.preventDefault();
            if (tracksModalItems.length === 0) {
                return;
            }
            var step = ev.deltaY > 0 ? 1 : -1;
            tracksModalIdx = (tracksModalIdx + step + tracksModalItems.length) % tracksModalItems.length;
            renderTracksModalList();
        });
        bindWheelSafe(miniZapListEl, function(ev) {
            ev.preventDefault();
            var zapWheelList = getLiveZapList();
            if (zapWheelList.length === 0) {
                return;
            }
            var step = ev.deltaY > 0 ? 1 : -1;
            miniZapIdx = (miniZapIdx + step + zapWheelList.length) % zapWheelList.length;
            renderMiniZapList();
        });
        bindWheelSafe(document.getElementById('dvr-modal-list'), function(ev) {
            ev.preventDefault();
            if (dvrModalItems.length === 0) {
                return;
            }
            dvrModalFocusArea = 'list';
            var step = ev.deltaY > 0 ? 1 : -1;
            dvrModalIdx = Math.max(0, Math.min(dvrModalItems.length - 1, dvrModalIdx + step));
            renderDvrModalList();
        });
        if (previewDescEl) {
            previewDescEl.onclick = function(ev) {
                ev.stopPropagation();
                if (!uiVisible) {
                    return;
                }
                activeCol = 'info';
                if (canElementScrollVertically(previewDescEl)) {
                    infoFocusZone = 'desc';
                } else {
                    infoFocusZone = 'actions';
                }
                updateColumnFocusClasses();
            };
            bindWheelSafe(previewDescEl, function(ev) {
                if (!canElementScrollVertically(previewDescEl)) {
                    return;
                }
                ev.preventDefault();
                ev.stopPropagation();
                activeCol = 'info';
                infoFocusZone = 'desc';
                stepVerticalElementScroll(previewDescEl, ev.deltaY > 0 ? 72 : -72);
                updateColumnFocusClasses();
            });
        }
    }

    function syncLiveChannelCursorOnZap(targetCh) {
        if (!targetCh || getActiveContentModeId() !== 'live') {
            return;
        }
        for (var i = 0; i < currentItems.length; i++) {
            if (currentItems[i] && String(currentItems[i].id) === String(targetCh.id)) {
                itemIdx = i;
                renderItems();
                if (uiVisible) {
                    updatePreviewPanel();
                }
                break;
            }
        }
    }

    function handleNumInput(digit) {
        if (digit === 0 && numBuffer === '') {
            var canRecallPrevLive = !isPlayingVod && !isPlayingCatchup && (!uiVisible || getActiveContentModeId() === 'live');
            if (canRecallPrevLive && previousLiveChannel) {
                if (miniZapOpen) {
                    closeMiniZapDrawer();
                }
                playItem(previousLiveChannel);
                syncLiveChannelCursorOnZap(previousLiveChannel);
            }
            return;
        }
        numBuffer += String(digit);
        if (numOsdEl) {
            numOsdEl.textContent = numBuffer;
            numOsdEl.classList.add('visible');
        }
        if (numTimeout) {
            clearTimeout(numTimeout);
        }
        numTimeout = setTimeout(function() {
            var targetNum = Number(numBuffer);
            numBuffer = '';
            if (numOsdEl) {
                numOsdEl.classList.remove('visible');
            }
            if (exitModalOpen || kofiModalOpen || releaseNotifyModalOpen || pinModalOpen || settingsOpen || searchOpen || filterOpen || epgModalOpen || tracksModalOpen || trailerModalOpen || profilePickerOpen || dvrModalOpen) {
                return;
            }
            var fastMatch = channelByNumMap[String(targetNum)];
            if (fastMatch) {
                if (miniZapOpen) {
                    closeMiniZapDrawer();
                }
                if (typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(fastMatch)) {
                    syncLiveChannelCursorOnZap(fastMatch);
                } else {
                    playItem(fastMatch);
                    syncLiveChannelCursorOnZap(fastMatch);
                }
                return;
            }
            for (var i = 0; i < allChannels.length; i++) {
                if (Number(allChannels[i].num) === targetNum) {
                    if (miniZapOpen) {
                        closeMiniZapDrawer();
                    }
                    if (typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(allChannels[i])) {
                        syncLiveChannelCursorOnZap(allChannels[i]);
                    } else {
                        playItem(allChannels[i]);
                        syncLiveChannelCursorOnZap(allChannels[i]);
                    }
                    break;
                }
            }
        }, 1200);
    }
