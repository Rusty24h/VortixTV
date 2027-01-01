'use strict';
    function scheduleCoalescedNavRender(wantItems, wantCats) {
        if (wantItems) {
            pendingNavRenderItems = true;
        }
        if (wantCats) {
            pendingNavRenderCats = true;
        }
        if (navRenderRafId) {
            return;
        }
        var rafFn = (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') ?
            window.requestAnimationFrame :
            function(cb) { return setTimeout(cb, 16); };
        navRenderRafId = rafFn(function() {
            navRenderRafId = null;
            var doItems = pendingNavRenderItems;
            var doCats = pendingNavRenderCats;
            pendingNavRenderItems = false;
            pendingNavRenderCats = false;
            if (doCats) {
                renderCats();
            }
            if (doItems) {
                renderItems();
            }
        });
    }

    function schedulePreviewPanelDebounced(delayMs) {
        if (previewDebounceTimer) {
            clearTimeout(previewDebounceTimer);
        }
        previewDebounceTimer = setTimeout(function() {
            previewDebounceTimer = null;
            updatePreviewPanel();
        }, typeof delayMs === 'number' ? delayMs : (isLegacyTizen4Device ? 150 : 110));
    }

    function hideImgOnError(e) {
        var target = e && (e.currentTarget || e.target);
        if (target) {
            var failedSrc = target.currentSrc || target.getAttribute('src') || target.getAttribute('data-deferred-src') || '';
            if (failedSrc) {
                markLogoUrlFailed(failedSrc);
            }
        }
        if (target && target.parentNode) {
            var ph = document.createElement('span');
            ph.className = 'item-logo-placeholder';
            ph.textContent = target.getAttribute('data-monogram') || 'TV';
            target.parentNode.replaceChild(ph, target);
        } else if (target && target.style) {
            target.style.display = 'none';
        }
    }

    function createListItemRow(container, entry, rowIndex, selectedIdx, labelFn) {
        var row = document.createElement('div');
        var isRowSelected = (rowIndex === selectedIdx);
        var isPlayableList = (container === itemsListEl || container === miniZapListEl);
        var isRowPlaying = isPlayableList && isCurrentlyPlayingEntry(entry);
        row.className = 'item' + (isRowSelected ? ' selected' : '') + (isRowPlaying ? ' playing' : '');
        row._rowIndex = rowIndex;
        row._isSel = isRowSelected;
        row._isPlay = isRowPlaying;
        row._entryRef = entry || null;
        row._entryId = (entry && entry.id !== undefined && entry.id !== null) ? String(entry.id) : '';

        if (isPlayableList && entry && !entry.isSeason) {
            var playBadge = document.createElement('span');
            playBadge.className = 'item-play-badge' + (isRowPlaying ? ' visible' : '');
            playBadge.textContent = '▶';
            row.appendChild(playBadge);
            row._playBadge = playBadge;
        }
        if ((container === itemsListEl || container === miniZapListEl) && entry && !entry.isVod && entry.num) {
            var numPill = document.createElement('span');
            numPill.className = 'item-num-pill';
            numPill.textContent = entry.num;
            row.appendChild(numPill);
        }
        var isSearchLogoItem = (container === searchResultsContainer && entry &&
            !entry.isCategoryResult && !entry.isRecentSearchResult && !entry.isClearRecentResult);
        var isLiveChannelRow = ((container === itemsListEl || container === miniZapListEl) && entry && !entry.isVod && !entry.isSeries && !entry.isSeason);
        if (isLiveChannelRow || isSearchLogoItem) {
            var rawThumb = isSearchLogoItem ?
                ((entry.channelRef && entry.channelRef.logo) || entry.logo || entry.poster || '') :
                (entry.logo || '');
            var logoSrc = rawThumb ? resolveLogoUrl(rawThumb) : '';
            var thumbTitle = (entry.channelRef && entry.channelRef.name) || entry.name || 'TV';
            var monogram = entry._monogram || (entry._monogram = getChannelStationMonogram(thumbTitle));
            if (logoSrc && !isLogoUrlFailed(logoSrc)) {
                var img = document.createElement('img');
                img.className = 'item-logo';
                img.loading = 'lazy';
                img.decoding = 'async';
                img.alt = '';
                img.setAttribute('data-monogram', monogram);
                img.onload = function(ev) {
                    var t = ev && (ev.currentTarget || ev.target);
                    if (isBlockedImgurPlaceholder(t)) {
                        hideImgOnError(ev);
                    }
                };
                img.onerror = hideImgOnError;
                if ((isFastNavigating || isPlaybackHealthy) && !isRowSelected) {
                    img.setAttribute('data-deferred-src', logoSrc);
                    scheduleDeferredImageFlush(isPlaybackHealthy ? 170 : undefined);
                } else {
                    img.src = logoSrc;
                }
                row.appendChild(img);
            } else {
                var logoPh = document.createElement('span');
                logoPh.className = 'item-logo-placeholder';
                logoPh.textContent = monogram;
                row.appendChild(logoPh);
            }
        }
        var curModeIdForRow = getActiveContentModeId();
        if (container === catsListEl && entry && isPinnedCategory(curModeIdForRow, entry.id)) {
            var pinSpan = document.createElement('span');
            pinSpan.className = 'cat-pin-badge';
            pinSpan.textContent = '📌';
            row.appendChild(pinSpan);
        }
        var isHiddenRowEntry = (container === catsListEl && entry && isHiddenCategory(curModeIdForRow, entry.id)) ||
                               (container === itemsListEl && entry && isHiddenItem(curModeIdForRow, entry.id));
        if (isHiddenRowEntry) {
            row.className += ' hidden-entry';
        }
        if (container === modesListEl && entry && entry.svgIcon) {
            var svgWrap = document.createElement('span');
            if (entry.svgIcon === 'power') {
                svgWrap.className = 'mode-power-icon';
            } else {
                svgWrap.className = 'mode-nav-icon';
            }
            svgWrap.innerHTML = getModeSvgMarkup(entry.svgIcon);
            row.appendChild(svgWrap);
        }
        var textStack = document.createElement('div');
        textStack.className = 'item-text-stack';
        var span = document.createElement('span');
        span.className = 'item-label';
        span.textContent = (isHiddenRowEntry ? '🚫 ' : '') + labelFn(entry, rowIndex);
        textStack.appendChild(span);
        row._textStack = textStack;

        if (container === miniZapListEl && entry) {
            var mzEpgList = (typeof getCachedOrXmltvShortEpgSync === 'function') ? getCachedOrXmltvShortEpgSync(entry) : null;
            var mzSubParts = [];
            if (mzEpgList && mzEpgList.length > 0) {
                var parsedMzEpg = parseShortEpgNowNext(mzEpgList);
                if (parsedMzEpg.now && parsedMzEpg.now !== 'No EPG Available') {
                    mzSubParts.push('NOW: ' + parsedMzEpg.now + (parsedMzEpg.remMin > 0 ? (' (-' + parsedMzEpg.remMin + 'm)') : ''));
                }
            }
            if (entry.archive) {
                mzSubParts.push('Catch-Up');
            }
            if (mzSubParts.length > 0) {
                var mzSubEl = document.createElement('span');
                mzSubEl.className = 'item-epg-sub';
                mzSubEl.textContent = mzSubParts.join('  •  ');
                textStack.appendChild(mzSubEl);
            }
        }

        if (container === searchResultsContainer && entry) {
            var sSubText = entry.searchSubtitle || '';
            if (!sSubText && !entry.isVod && !entry.isSeries && !entry.isCategoryResult && !entry.isEpgProgramResult && !entry.isRecentSearchResult && !entry.isClearRecentResult) {
                var liveSearchEpg = getCachedOrXmltvShortEpgSync(entry);
                var sParts = [];
                if (liveSearchEpg) {
                    var parsedSEpg = parseShortEpgNowNext(liveSearchEpg);
                    if (parsedSEpg.now && parsedSEpg.now !== 'No EPG Available') {
                        sParts.push('NOW: ' + parsedSEpg.now + (parsedSEpg.remMin > 0 ? (' (-' + parsedSEpg.remMin + 'm)') : ''));
                    }
                }
                if (entry.archive) {
                    sParts.push('Catch-Up');
                }
                sSubText = sParts.length > 0 ? sParts.join('  •  ') : 'Live TV Channel — Press OK to Watch';
            } else if (!sSubText && (entry.isVod || entry.isSeries)) {
                var mParts = [];
                if (entry.year) {
                    mParts.push(entry.year);
                }
                if (entry.rating && String(entry.rating) !== '0') {
                    var srNum = parseFloat(entry.rating);
                    if (!isNaN(srNum) && isFinite(srNum) && srNum > 0) {
                        mParts.push('★ ' + (Math.round(srNum * 10) / 10).toFixed(1));
                    } else if (!/^\s*0+(?:\.0+)?\s*$/.test(String(entry.rating))) {
                        mParts.push('★ ' + String(entry.rating).trim());
                    }
                }
                if (entry.genre) {
                    mParts.push(entry.genre);
                }
                sSubText = mParts.length > 0 ? mParts.join('  •  ') : (entry.isSeries ? 'TV Series — Press OK to Browse Seasons' : 'Movie — Press OK for Details');
            }
            if (sSubText) {
                var sSubEl = document.createElement('span');
                sSubEl.className = 'item-epg-sub';
                sSubEl.textContent = sSubText;
                textStack.appendChild(sSubEl);
            }
        }

        if (container === itemsListEl && entry && !entry.isVod && !entry.isSeries) {
            var cachedChEpg = shortEpgCache[String(entry.id)];
            var inlineEpgList = (cachedChEpg && Array.isArray(cachedChEpg.list) && cachedChEpg.list.length > 0) ? cachedChEpg.list : null;
            if (!inlineEpgList && !(isFastNavigating && !isRowSelected) && api && typeof api.getLoadedXmltvCatalogSync === 'function') {
                var loadedXmlCat = api.getLoadedXmltvCatalogSync();
                if (loadedXmlCat) {
                    var xmlMatched = lookupXmltvChannelPrograms(loadedXmlCat, entry);
                    if (xmlMatched && xmlMatched.length > 0) {
                        inlineEpgList = xmlMatched;
                    }
                }
            }
            if (inlineEpgList && inlineEpgList.length > 0) {
                var parsedInline = parseShortEpgNowNext(inlineEpgList);
                if (parsedInline.now && parsedInline.now !== 'No EPG Available') {
                    var epgSub = document.createElement('span');
                    epgSub.className = 'item-epg-sub';
                    epgSub.textContent = parsedInline.now + (parsedInline.remMin > 0 ? ('  • -' + parsedInline.remMin + 'm') : '');
                    textStack.appendChild(epgSub);
                    row._epgSubEl = epgSub;
                    if (parsedInline.progressPct > 0) {
                        var barTrack = document.createElement('div');
                        barTrack.className = 'item-epg-bar-track visible';
                        var barFill = document.createElement('div');
                        barFill.className = 'item-epg-bar-fill';
                        barFill.style.width = parsedInline.progressPct + '%';
                        barTrack.appendChild(barFill);
                        textStack.appendChild(barTrack);
                        row._epgBarTrackEl = barTrack;
                        row._epgBarFillEl = barFill;
                    }
                }
            }
        }
        row.appendChild(textStack);
        if (container === miniZapListEl && entry && isFavItem(entry)) {
            var mzFavBadge = document.createElement('span');
            mzFavBadge.className = 'mini-zap-fav-badge';
            mzFavBadge.textContent = '★';
            row.appendChild(mzFavBadge);
        }

        if (container === catsListEl && entry) {
            var curModeId = curModeIdForRow;
            var catCount = null;
            if (entry.id === 'cont') {
                catCount = getContinueWatchingCount(curModeId === 'series');
            } else if (entry.id === 'fav') {
                catCount = getFavList(curModeId).length;
            } else if (entry.id === 'rec') {
                if (curModeId === 'live') {
                    catCount = getRecentItems(false).length;
                } else {
                    var recPool = getRecentItems(true);
                    var wantSeries = (curModeId === 'series');
                    var recModeCount = 0;
                    for (var rcIdx = 0; rcIdx < recPool.length; rcIdx++) {
                        if (recPool[rcIdx] && Boolean(recPool[rcIdx].isSeries) === wantSeries) {
                            recModeCount++;
                        }
                    }
                    catCount = recModeCount;
                }
            } else if (curModeId === 'live' && genreChannelCounts[String(entry.id)] !== undefined) {
                catCount = genreChannelCounts[String(entry.id)];
            }
            if (catCount !== null && catCount > 0) {
                var countPill = document.createElement('span');
                countPill.className = 'cat-count-pill';
                countPill.textContent = catCount;
                row.appendChild(countPill);
            }
            var isAdult = Boolean(entry.censored) || (entry._isAdultCat === undefined ? (entry._isAdultCat = ADULT_RE.test(String(entry.title || ''))) : entry._isAdultCat);
            if (isAdult) {
                var lockBadge = document.createElement('span');
                lockBadge.className = 'cat-lock-badge' + (window._parentalUnlocked ? ' unlocked' : '');
                lockBadge.textContent = window._parentalUnlocked ? '🔓' : '🔒';
                row.appendChild(lockBadge);
            }
        }

        if (container === itemsListEl && entry) {
            var curCatRowObj = currentCats[catIdx];
            var isContCatRow = Boolean(curCatRowObj && String(curCatRowObj.id) === 'cont' && seriesStack.length === 0);
            var progSummaryRow = (entry.isSeason || (entry.isSeries && !entry.isEpisode)) ? getSeriesOrSeasonProgressSummary(entry) : null;
            if (entry.isVod && !entry.isSeason) {
                var resumeObj = getResumeInfo(entry.id);
                if (resumeObj && resumeObj.pos > 15 && resumeObj.dur > 0) {
                    var progTrack = document.createElement('div');
                    progTrack.className = 'item-progress-track';
                    var progFill = document.createElement('div');
                    progFill.className = 'item-progress-fill';
                    var rPct = Math.min(100, Math.max(4, Math.round((resumeObj.pos / resumeObj.dur) * 100)));
                    progFill.style.width = rPct + '%';
                    progTrack.appendChild(progFill);
                    row.appendChild(progTrack);
                }
            } else if (progSummaryRow && progSummaryRow.total > 0 && progSummaryRow.watched > 0) {
                var serProgTrack = document.createElement('div');
                serProgTrack.className = 'item-progress-track';
                var serProgFill = document.createElement('div');
                serProgFill.className = 'item-progress-fill';
                serProgFill.style.width = Math.min(100, Math.max(4, progSummaryRow.pct)) + '%';
                serProgTrack.appendChild(serProgFill);
                row.appendChild(serProgTrack);
            }
            if (progSummaryRow && progSummaryRow.total > 0 && (entry.isSeason || progSummaryRow.watched > 0)) {
                var seasonProgBadge = document.createElement('span');
                seasonProgBadge.className = 'item-season-prog-badge' + (progSummaryRow.completed ? ' completed' : '');
                seasonProgBadge.textContent = progSummaryRow.badgeText;
                seasonProgBadge.title = tr('season_watched_tooltip', { watched: progSummaryRow.watched, total: progSummaryRow.total }, progSummaryRow.watched + ' of ' + progSummaryRow.total + ' episodes watched');
                row.appendChild(seasonProgBadge);
            }
            if (entry.isVod && !entry.isSeason && isItemWatched(entry.id)) {
                var watchedBadge = document.createElement('span');
                watchedBadge.className = 'item-watched-badge';
                watchedBadge.title = tr('pill_watched', null, 'Watched');
                watchedBadge.textContent = '✓';
                row.appendChild(watchedBadge);
            }
            if (entry.archive) {
                var archBadge = document.createElement('span');
                archBadge.className = 'item-badge archive';
                archBadge.title = tr('title_catchup_avail', null, 'Catch-Up Archive Available');
                archBadge.textContent = '⏱';
                row.appendChild(archBadge);
            }
            if (isContCatRow) {
                var contRemoveBtn = document.createElement('button');
                contRemoveBtn.type = 'button';
                contRemoveBtn.className = 'item-cont-remove-btn';
                contRemoveBtn.textContent = '✕';
                contRemoveBtn.title = tr('cw_remove_title', null, 'Remove from Continue Watching');
                contRemoveBtn.setAttribute('aria-label', tr('cw_remove_title', null, 'Remove from Continue Watching') + ': ' + (entry.name || 'item'));
                contRemoveBtn.onclick = function(ev) {
                    ev.stopPropagation();
                    removeFromContinueWatching(entry);
                };
                row.appendChild(contRemoveBtn);
            }
            if (!entry.isSeason && !entry.isEpisode) {
                var favStar = document.createElement('span');
                var isFav = isFavItem(entry);
                favStar.className = 'item-fav-btn' + (isFav ? ' active' : '');
                favStar.textContent = '★';
                favStar.title = isFav ? tr('title_rem_fav', null, 'Remove from Favorites') : tr('title_add_fav', null, 'Add to Favorites');
                favStar.onclick = function(ev) {
                    ev.stopPropagation();
                    toggleFavorite(entry);
                };
                row._favBtnEl = favStar;
                row.appendChild(favStar);
            }
        }

        row.onclick = function(ev) {
            ev.stopPropagation();
            userInteractedSinceBoot = true;
            var rIdx = typeof row._rowIndex === 'number' ? row._rowIndex : rowIndex;
            if (container === modesListEl) {
                activeCol = 'modes';
                modeIdx = rIdx;
                renderModes();
                switchMode(modeIdx);
                if (modes[modeIdx] && isContentModeId(modes[modeIdx].id)) {
                    activeCol = 'cats';
                    updateColumnFocusClasses();
                }
            } else if (container === catsListEl) {
                syncModeCursorToActiveContent();
                activeCol = 'items';
                catIdx = rIdx;
                renderCats();
                updateColumnFocusClasses();
                selectCategory(catIdx, false, true);
            } else if (container === itemsListEl) {
                syncModeCursorToActiveContent();
                activeCol = 'items';
                updateColumnFocusClasses();
                if (itemIdx !== rIdx) {
                    itemIdx = rIdx;
                    renderItems();
                    updatePreviewPanel();
                    loadMoreCatalogIfNeeded();
                }
                activateCurrentItemSelection();
            } else if (container === epgModalList) {
                if (epgModalIdx === rIdx) {
                    triggerSelectedEpgProgram();
                } else {
                    epgModalIdx = rIdx;
                    renderEpgModalList();
                }
            } else if (container === searchResultsContainer) {
                searchFocusArea = 'results';
                searchIdx = rIdx;
                renderSearchResults();
                var chosen = searchResults[searchIdx];
                if (chosen) {
                    activateSearchResultItem(chosen);
                }
            } else if (container === tracksListEl) {
                tracksModalIdx = rIdx;
                renderTracksModalList();
                activateSelectedTrackModalRow();
            } else if (container === miniZapListEl) {
                miniZapIdx = rIdx;
                var zapClickList = getLiveZapList();
                if (zapClickList[miniZapIdx]) {
                    var zapTargetCh = zapClickList[miniZapIdx];
                    if (zapClickList === currentItems) {
                        itemIdx = miniZapIdx;
                        renderItems();
                    }
                    closeMiniZapDrawer();
                    if (typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(zapTargetCh)) {
                        syncLiveChannelCursorOnZap(zapTargetCh);
                    } else {
                        playItem(zapTargetCh);
                        syncLiveChannelCursorOnZap(zapTargetCh);
                    }
                }
            }
        };
        row.ondblclick = function(ev) {
            ev.stopPropagation();
            var rIdx = typeof row._rowIndex === 'number' ? row._rowIndex : rowIndex;
            if (container === itemsListEl) {
                itemIdx = rIdx;
                activateCurrentItemSelection();
            } else if (container === epgModalList) {
                epgModalIdx = rIdx;
                triggerSelectedEpgProgram();
            } else if (container === tracksListEl) {
                tracksModalIdx = rIdx;
                renderTracksModalList();
                activateSelectedTrackModalRow();
            }
        };

        return row;
    }

    function syncRenderedListSelection(container, start, selectedIdx) {
        var children = container.children;
        var isPlayableList = (container === itemsListEl || container === miniZapListEl);
        for (var c = 0; c < children.length; c++) {
            var actualIdx = start + c;
            var node = children[c];
            node._rowIndex = actualIdx;
            var isSel = (actualIdx === selectedIdx);
            var isPlay = (isPlayableList && node._entryRef) ? isCurrentlyPlayingEntry(node._entryRef) : false;
            if (node._isSel === isSel && node._isPlay === isPlay) {
                continue;
            }
            node._isSel = isSel;
            node._isPlay = isPlay;
            if (node.classList) {
                if (isSel) {
                    node.classList.add('selected');
                } else {
                    node.classList.remove('selected');
                }
                if (isPlayableList) {
                    if (isPlay) {
                        node.classList.add('playing');
                    } else {
                        node.classList.remove('playing');
                    }
                }
            } else {
                node.className = 'item' + (isSel ? ' selected' : '') + (isPlay ? ' playing' : '');
            }
            if (node._playBadge && node._playBadge.classList) {
                if (isPlay) {
                    node._playBadge.classList.add('visible');
                } else {
                    node._playBadge.classList.remove('visible');
                }
            }
        }
    }

    function renderList(container, items, selectedIdx, labelFn, windowSize) {
        if (!container) {
            return;
        }
        var list = Array.isArray(items) ? items : [];
        if (list.length === 0) {
            container._lastItemsRef = null;
            container._lastLen = 0;
            container._lastStart = -1;
            container._lastEnd = -1;
            container._lastFirstId = '';
            container._lastLastId = '';
            updateVirtualScrollIndicator(container, 0, 0, 0);
            var emptyMsg = 'No items found';
            var canRetryEmpty = false;
            if (container === miniZapListEl) {
                emptyMsg = miniZapFavOnly ? 'No favorite Live TV channels — Press YELLOW to view all' : 'No Live TV channels available';
            } else if (container === searchResultsContainer) {
                var sq = searchInput ? String(searchInput.value || '').trim() : '';
                if (!sq) {
                    emptyMsg = 'Type a channel, EPG show, movie, actor, or series above';
                } else if (searchAsyncPending) {
                    emptyMsg = tr('empty_searching_vod', { q: sq }, 'Searching Movies & Series for "' + sq + '"...');
                } else {
                    emptyMsg = tr('empty_no_search_matches', { q: sq }, 'No matches found for "' + sq + '" — Try another keyword or switch scope');
                }
            } else if (container === itemsListEl) {
                var curCatObj = currentCats[catIdx];
                var curCatId = curCatObj ? String(curCatObj.id) : '*';
                if (itemFilterText) {
                    emptyMsg = tr('empty_no_filter_matches', { q: itemFilterText }, 'No matches for "' + itemFilterText + '" — Press OK or BLUE to clear');
                    canRetryEmpty = true;
                } else if (curCatId === 'fav') {
                    emptyMsg = tr('empty_no_favs', null, 'No favorites yet — Press ★ or YELLOW on any item to add');
                } else if (curCatId === 'rec') {
                    emptyMsg = tr('empty_no_history', null, 'No watch history recorded yet');
                } else if (curCatId === 'cont') {
                    emptyMsg = tr('cw_empty_msg', null, 'No in-progress movies or episodes yet');
                } else if (!vodLoading && !liveCatalogLoading && !seriesLoading) {
                    emptyMsg = tr('empty_no_items', null, 'No items found — Press OK to Retry');
                    canRetryEmpty = true;
                }
            }
            var emptyDiv = document.createElement('div');
            emptyDiv.className = 'item' + (canRetryEmpty ? ' selected' : '');
            emptyDiv.textContent = emptyMsg;
            if (canRetryEmpty) {
                emptyDiv.onclick = function(ev) {
                    ev.stopPropagation();
                    activateCurrentItemSelection();
                };
            }
            container._gridRef = null;
            container.innerHTML = '';
            container.appendChild(emptyDiv);
            return;
        }
        var win = windowSize || 12;
        var half = Math.floor(win / 2);
        var start;
        var end;
        var canUseBufferedWindow = !container._forceRebuild &&
            container._lastItemsRef === list &&
            container._lastLen === list.length &&
            typeof container._lastStart === 'number' &&
            typeof container._lastEnd === 'number' &&
            (container._lastEnd - container._lastStart) === Math.min(win, list.length);
        if (canUseBufferedWindow) {
            var prevStart = container._lastStart;
            var prevEnd = container._lastEnd;
            var margin = win >= 8 ? 2 : 1;
            var topBound = prevStart > 0 ? (prevStart + margin) : 0;
            var botBound = prevEnd < list.length ? (prevEnd - 1 - margin) : (list.length - 1);
            if (selectedIdx < topBound) {
                start = Math.max(0, selectedIdx - margin);
            } else if (selectedIdx > botBound) {
                start = Math.min(Math.max(0, list.length - win), selectedIdx - win + 1 + margin);
            } else {
                start = prevStart;
            }
            end = Math.min(list.length, start + win);
            if (end - start < win) {
                start = Math.max(0, end - win);
            }
        } else {
            start = Math.max(0, selectedIdx - half);
            end = Math.min(list.length, start + win);
            if (end - start < win) {
                start = Math.max(0, end - win);
            }
        }
        updateVirtualScrollIndicator(container, list.length, start, end);
        var children = container.children;
        var firstId = list[start] ? ((list[start].id || list[start].catId || '') + ':' + (list[start].title || list[start].name || '')) : '';
        var lastId = list[end - 1] ? ((list[end - 1].id || list[end - 1].catId || '') + ':' + (list[end - 1].title || list[end - 1].name || '')) : '';
        var sameWindow = !container._forceRebuild &&
            container._lastItemsRef === list &&
            container._lastLen === list.length &&
            container._lastStart === start &&
            container._lastEnd === end &&
            container._lastFirstId === firstId &&
            container._lastLastId === lastId &&
            children && children.length === (end - start);
        if (sameWindow) {
            syncRenderedListSelection(container, start, selectedIdx);
            return;
        }
        var canShiftSingleRow = canUseBufferedWindow &&
            children &&
            children.length === (end - start) &&
            Math.abs(start - container._lastStart) === 1;
        if (canShiftSingleRow) {
            if (start === container._lastStart + 1 && container.firstElementChild) {
                releaseDetachedCardMedia(container.firstElementChild);
                container.removeChild(container.firstElementChild);
                container.appendChild(createListItemRow(container, list[end - 1], end - 1, selectedIdx, labelFn));
            } else if (start === container._lastStart - 1 && container.lastElementChild) {
                releaseDetachedCardMedia(container.lastElementChild);
                container.removeChild(container.lastElementChild);
                container.insertBefore(createListItemRow(container, list[start], start, selectedIdx, labelFn), container.firstElementChild);
            }
            container._lastStart = start;
            container._lastEnd = end;
            container._lastFirstId = firstId;
            container._lastLastId = lastId;
            syncRenderedListSelection(container, start, selectedIdx);
            return;
        }
        container._forceRebuild = false;
        container._gridRef = null;
        container._lastItemsRef = list;
        container._lastLen = list.length;
        container._lastStart = start;
        container._lastEnd = end;
        container._lastFirstId = firstId;
        container._lastLastId = lastId;
        for (var dIdx = 0; dIdx < container.children.length; dIdx++) {
            releaseDetachedCardMedia(container.children[dIdx]);
        }
        container.innerHTML = '';
        var frag = document.createDocumentFragment();
        for (var i = start; i < end; i++) {
            frag.appendChild(createListItemRow(container, list[i], i, selectedIdx, labelFn));
        }
        container.appendChild(frag);
    }

    function extractDiscoveryTagsForItem(item) {
        if (!item || (!item.isVod && !item.isSeries) || item.isSeason || item.isEpisode) {
            return [];
        }
        var tags = [];
        var seen = {};
        function pushParts(rawVal, type, icon, maxCount) {
            if (!rawVal) { return; }
            var parts = String(rawVal).split(/[,\/|;•]+/);
            var added = 0;
            for (var i = 0; i < parts.length && added < maxCount; i++) {
                var clean = String(parts[i] || '').replace(/^\s+|\s+$/g, '');
                if (!clean || clean.length < 2 || /^(?:n\/a|unknown|none|-)$/i.test(clean)) {
                    continue;
                }
                var normKey = type + ':' + clean.toLowerCase();
                if (seen[normKey]) { continue; }
                seen[normKey] = true;
                tags.push({
                    type: type,
                    query: clean,
                    label: icon + ' ' + clean
                });
                added++;
            }
        }
        pushParts(item.genre, 'genre', '🎭', 3);
        pushParts(item.director, 'director', '🎬', 2);
        pushParts(item.cast, 'actor', '👤', 5);
        return tags;
    }

    function matchesMetadataDiscoveryFilter(item, filterObj, extMetaMap) {
        if (!item || !filterObj || !filterObj.query) {
            return true;
        }
        var qLow = String(filterObj.query || '').toLowerCase().replace(/^\s+|\s+$/g, '');
        if (!qLow) { return true; }
        var ext = null;
        if (extMetaMap && item.id !== undefined) {
            var k1 = (item.isSeries ? 'ser:' : 'vod:') + String(item.id);
            ext = extMetaMap[k1] || extMetaMap[String(item.id)] || null;
        }
        var fieldVal = '';
        if (filterObj.type === 'genre') {
            fieldVal = (item.genre || '') + ' ' + ((ext && ext.genre) ? ext.genre : '');
        } else if (filterObj.type === 'director') {
            fieldVal = (item.director || '') + ' ' + ((ext && ext.director) ? ext.director : '');
        } else if (filterObj.type === 'actor') {
            fieldVal = (item.cast || '') + ' ' + ((ext && ext.cast) ? ext.cast : '');
        } else {
            fieldVal = (item.genre || '') + ' ' + (item.director || '') + ' ' + (item.cast || '');
        }
        if (String(fieldVal).toLowerCase().indexOf(qLow) !== -1) {
            return true;
        }
        // Fallback: also match inside description/name when providers inline credits in plot
        var fallbackStr = String(item.desc || '') + ' ' + ((ext && ext.desc) ? ext.desc : '');
        return fallbackStr.toLowerCase().indexOf(qLow) !== -1;
    }

    function syncDiscoveryFilterBarUi() {
        if (!discoveryFilterBarEl) { return; }
        if (activeDiscoveryFilter && activeDiscoveryFilter.query) {
            var discKey = activeDiscoveryFilter.type === 'director' ? 'disc_filter_director' :
                (activeDiscoveryFilter.type === 'actor' ? 'disc_filter_actor' : 'disc_filter_genre');
            var discIcon = activeDiscoveryFilter.type === 'director' ? '🎬 ' :
                (activeDiscoveryFilter.type === 'actor' ? '👤 ' : '🎭 ');
            var discFb = (activeDiscoveryFilter.type === 'director' ? 'Director: ' :
                (activeDiscoveryFilter.type === 'actor' ? 'Actor: ' : 'Genre: ')) + activeDiscoveryFilter.query + ' (' + currentItems.length + ')';
            if (discoveryFilterLabelEl) {
                discoveryFilterLabelEl.textContent = discIcon + tr(discKey, { q: activeDiscoveryFilter.query, n: currentItems.length }, discFb);
            }
            discoveryFilterBarEl.classList.add('visible');
        } else {
            if (discoveryFilterLabelEl) {
                discoveryFilterLabelEl.textContent = '';
            }
            discoveryFilterBarEl.classList.remove('visible');
        }
    }

    function clearMetadataDiscoveryFilter(quiet) {
        if (!activeDiscoveryFilter) { return false; }
        activeDiscoveryFilter = null;
        itemsFilterMemo = null;
        applyColumnFilters();
        if (itemsListEl) { itemsListEl._forceRebuild = true; }
        renderUI();
        if (!quiet) {
            showToast('✕ ' + tr('toast_disc_cleared', null, 'Cleared discovery filter'));
        }
        return true;
    }

    function applyMetadataDiscoveryFilter(type, query) {
        var cleanQ = String(query || '').replace(/^\s+|\s+$/g, '');
        if (!cleanQ) { return false; }
        if (activeDiscoveryFilter && activeDiscoveryFilter.type === type && activeDiscoveryFilter.query.toLowerCase() === cleanQ.toLowerCase()) {
            clearMetadataDiscoveryFilter(false);
            return false;
        }
        if (seriesStack.length > 0) {
            while (seriesStack.length > 0) {
                stepOutSeries();
            }
        }
        activeDiscoveryFilter = { type: type || 'genre', query: cleanQ };
        itemsFilterMemo = null;
        itemIdx = 0;
        applyColumnFilters();
        if (itemsListEl) { itemsListEl._forceRebuild = true; }
        activeCol = 'items';
        infoFocusZone = 'actions';
        renderUI();
        var tIcon = type === 'director' ? '🎬' : (type === 'actor' ? '👤' : '🎭');
        showToast(tIcon + ' ' + tr('toast_disc_matches', { n: currentItems.length, q: cleanQ }, 'Discovered ' + currentItems.length + ' matches for "' + cleanQ + '"'));
        return true;
    }

    function applyColumnFilters() {
        var curModeId = getActiveContentModeId();
        var pinnedIds = getPinnedCatIds(curModeId);
        var pinnedLookup = getPinnedCatMap(curModeId);
        var hiddenCatIds = getHiddenCatIds(curModeId);
        var hiddenCatLookup = getHiddenCatMap(curModeId);
        var hiddenItemIds = getHiddenItemIds(curModeId);
        var hiddenItemLookup = getHiddenItemMap(curModeId);
        var cFilter = (catFilterText || '').toLowerCase().trim();
        var iFilter = (itemFilterText || '').toLowerCase().trim();
        var discSig = activeDiscoveryFilter ? (activeDiscoveryFilter.type + ':' + activeDiscoveryFilter.query.toLowerCase()) : '';

        if (catsFilterMemo &&
            catsFilterMemo.rawRef === rawCats &&
            catsFilterMemo.rawLen === rawCats.length &&
            catsFilterMemo.modeId === curModeId &&
            catsFilterMemo.cFilter === cFilter &&
            catsFilterMemo.showHidden === showHiddenEntries &&
            catsFilterMemo.hideEmpty === Boolean(hideEmptyCatsPref) &&
            catsFilterMemo.hideAdult === Boolean(hideAdultCatsPref) &&
            catsFilterMemo.pinnedRef === pinnedIds &&
            catsFilterMemo.pinnedLen === pinnedIds.length &&
            catsFilterMemo.hiddenCatsRef === hiddenCatIds &&
            catsFilterMemo.hiddenCatsLen === hiddenCatIds.length) {
            currentCats = catsFilterMemo.result;
        } else {
            var builtInCats = [];
            var customGroupCats = (curModeId === 'live' && typeof getCustomGroupCategoryEntries === 'function') ? getCustomGroupCategoryEntries() : [];
            var pinnedCats = [];
            var regularCats = [];
            for (var r = 0; r < rawCats.length; r++) {
                var rc = rawCats[r];
                if (!rc) {
                    continue;
                }
                if (typeof applyGroupOverrideToCat === 'function') {
                    applyGroupOverrideToCat(rc);
                }
                var rcIdStr = String(rc.id);
                var isBuiltIn = (rcIdStr === '*' || rcIdStr === 'new' || rcIdStr === 'cont' || rcIdStr === 'fav' || rcIdStr === 'rec');
                if (!isBuiltIn && !showHiddenEntries && hiddenCatLookup[rcIdStr]) {
                    continue;
                }
                if (!isBuiltIn && hideAdultCatsPref && (Boolean(rc.censored) || ADULT_RE.test(String(rc.title || '')))) {
                    continue;
                }
                if (!isBuiltIn && hideEmptyCatsPref) {
                    var knownCatCount = (curModeId === 'live' && genreChannelCounts && genreChannelCounts[rcIdStr] !== undefined)
                        ? Number(genreChannelCounts[rcIdStr])
                        : ((rc.count !== undefined && rc.count !== null) ? Number(rc.count) : -1);
                    if (knownCatCount === 0) {
                        continue;
                    }
                }
                if (isBuiltIn) {
                    builtInCats.push(rc);
                } else if (pinnedLookup[rcIdStr]) {
                    pinnedCats.push(rc);
                } else {
                    regularCats.push(rc);
                }
            }
            if (typeof sortCategoriesByCustomOrder === 'function') {
                regularCats = sortCategoriesByCustomOrder(regularCats, curModeId);
            }
            var orderedRawCats = builtInCats.concat(customGroupCats).concat(pinnedCats).concat(regularCats);
            currentCats = filterColumnEntries(orderedRawCats, cFilter, 'added', true);
            catsFilterMemo = {
                rawRef: rawCats,
                rawLen: rawCats.length,
                modeId: curModeId,
                cFilter: cFilter,
                showHidden: showHiddenEntries,
                hideEmpty: Boolean(hideEmptyCatsPref),
                hideAdult: Boolean(hideAdultCatsPref),
                pinnedRef: pinnedIds,
                pinnedLen: pinnedIds.length,
                hiddenCatsRef: hiddenCatIds,
                hiddenCatsLen: hiddenCatIds.length,
                result: currentCats
            };
        }

        var firstRawItem = rawItems.length > 0 ? rawItems[0] : null;
        var lastRawItem = rawItems.length > 0 ? rawItems[rawItems.length - 1] : null;
        if (itemsFilterMemo &&
            itemsFilterMemo.rawRef === rawItems &&
            itemsFilterMemo.rawLen === rawItems.length &&
            itemsFilterMemo.firstItem === firstRawItem &&
            itemsFilterMemo.lastItem === lastRawItem &&
            itemsFilterMemo.modeId === curModeId &&
            itemsFilterMemo.iFilter === iFilter &&
            itemsFilterMemo.discSig === discSig &&
            itemsFilterMemo.sort === currentSort &&
            itemsFilterMemo.showHidden === showHiddenEntries &&
            itemsFilterMemo.hiddenItemsRef === hiddenItemIds &&
            itemsFilterMemo.hiddenItemsLen === hiddenItemIds.length &&
            itemsFilterMemo.hiddenCatsRef === hiddenCatIds &&
            itemsFilterMemo.hiddenCatsLen === hiddenCatIds.length) {
            currentItems = itemsFilterMemo.result;
        } else {
            var baseItems = rawItems;
            var hasHiddenFilter = !showHiddenEntries && (hiddenItemIds.length > 0 || hiddenCatIds.length > 0);
            if (hasHiddenFilter || activeDiscoveryFilter) {
                baseItems = [];
                for (var bi = 0; bi < rawItems.length; bi++) {
                    var itemCandidate = rawItems[bi];
                    if (!itemCandidate) {
                        continue;
                    }
                    if (hasHiddenFilter && hiddenItemLookup[String(itemCandidate.id)]) {
                        continue;
                    }
                    if (hasHiddenFilter && itemCandidate.genreId && hiddenCatLookup[String(itemCandidate.genreId)]) {
                        continue;
                    }
                    if (activeDiscoveryFilter && !matchesMetadataDiscoveryFilter(itemCandidate, activeDiscoveryFilter, vodExtendedMetaCache)) {
                        continue;
                    }
                    baseItems.push(itemCandidate);
                }
            }
            var preloadedFilterXmlCat = (api && typeof api.getLoadedXmltvCatalogSync === 'function') ?
                api.getLoadedXmltvCatalogSync() :
                null;
            var lookupItemEpgTitle = function(chEntry) {
                if (!chEntry || typeof getCachedOrXmltvShortEpgSync !== 'function') {
                    return '';
                }
                var epgArr = getCachedOrXmltvShortEpgSync(chEntry, preloadedFilterXmlCat);
                if (epgArr && epgArr.length > 0) {
                    var parsedItemEpg = parseShortEpgNowNext(epgArr);
                    return (parsedItemEpg.now && parsedItemEpg.now !== 'No EPG Available') ? parsedItemEpg.now : '';
                }
                return '';
            };
            currentItems = filterColumnEntries(baseItems, iFilter, currentSort, false, lookupItemEpgTitle);
            itemsFilterMemo = {
                rawRef: rawItems,
                rawLen: rawItems.length,
                firstItem: firstRawItem,
                lastItem: lastRawItem,
                modeId: curModeId,
                iFilter: iFilter,
                discSig: discSig,
                sort: currentSort,
                showHidden: showHiddenEntries,
                hiddenItemsRef: hiddenItemIds,
                hiddenItemsLen: hiddenItemIds.length,
                hiddenCatsRef: hiddenCatIds,
                hiddenCatsLen: hiddenCatIds.length,
                result: currentItems
            };
        }
        if (catIdx >= currentCats.length) {
            catIdx = Math.max(0, currentCats.length - 1);
        }
        if (itemIdx >= currentItems.length) {
            itemIdx = Math.max(0, currentItems.length - 1);
        }
        syncDiscoveryFilterBarUi();
        if (filterBadgeEl) {
            var activeFilters = [];
            if (cFilter) {
                activeFilters.push('Cat: ' + catFilterText);
            }
            if (iFilter) {
                activeFilters.push('Item: ' + itemFilterText);
            }
            if (activeDiscoveryFilter && activeDiscoveryFilter.query) {
                activeFilters.push(activeDiscoveryFilter.query);
            }
            if (currentSort !== 'added') {
                activeFilters.push('Sort: ' + formatSortModeLabel(currentSort));
            }
            if (showHiddenEntries) {
                activeFilters.push('Showing Hidden');
            } else if (hiddenCatIds.length > 0 || hiddenItemIds.length > 0) {
                activeFilters.push('Hidden: ' + (hiddenCatIds.length + hiddenItemIds.length));
            }
            if (activeFilters.length > 0) {
                filterBadgeEl.textContent = activeFilters.join(' | ');
                filterBadgeEl.classList.add('visible');
            } else {
                filterBadgeEl.classList.remove('visible');
            }
        }
    }
    function updateInlineRowEpg(channelId, nowText) {
        if (!itemsListEl || !itemsListEl.children || !nowText || nowText === 'No EPG Available') {
            return;
        }
        var targetId = String(channelId);
        var cachedCh = shortEpgCache[targetId];
        var parsed = (cachedCh && Array.isArray(cachedCh.list) && cachedCh.list.length > 0) ? parseShortEpgNowNext(cachedCh.list) : null;
        var remMin = parsed && parsed.remMin > 0 ? parsed.remMin : 0;
        var pct = parsed && parsed.progressPct > 0 ? parsed.progressPct : 0;
        var children = itemsListEl.children;
        for (var i = 0; i < children.length; i++) {
            var row = children[i];
            if (row && row._entryId === targetId && row._textStack) {
                if (!row._epgSubEl) {
                    var epgSub = document.createElement('span');
                    epgSub.className = 'item-epg-sub';
                    row._textStack.appendChild(epgSub);
                    row._epgSubEl = epgSub;
                }
                row._epgSubEl.textContent = nowText + (remMin > 0 ? ('  • -' + remMin + 'm') : '');
                if (pct > 0) {
                    if (!row._epgBarTrackEl) {
                        var barTrack = document.createElement('div');
                        barTrack.className = 'item-epg-bar-track visible';
                        var barFill = document.createElement('div');
                        barFill.className = 'item-epg-bar-fill';
                        barTrack.appendChild(barFill);
                        row._textStack.appendChild(barTrack);
                        row._epgBarTrackEl = barTrack;
                        row._epgBarFillEl = barFill;
                    } else {
                        row._epgBarTrackEl.classList.add('visible');
                    }
                    row._epgBarFillEl.style.width = pct + '%';
                } else if (row._epgBarTrackEl) {
                    row._epgBarTrackEl.classList.remove('visible');
                }
                break;
            }
        }
    }
    function hydrateVisibleInlineEpgRows() {
        if (!itemsListEl || !itemsListEl.children || itemsListEl.children.length === 0) {
            return;
        }
        var loadedXmlCat = (api && typeof api.getLoadedXmltvCatalogSync === 'function') ? api.getLoadedXmltvCatalogSync() : null;
        var children = itemsListEl.children;
        for (var i = 0; i < children.length; i++) {
            var row = children[i];
            if (!row || row._epgSubEl || !row._textStack || !row._entryRef) {
                continue;
            }
            var entry = row._entryRef;
            if (entry.isVod || entry.isSeries || entry.isSeason) {
                continue;
            }
            var cachedCh = shortEpgCache[String(entry.id)];
            var list = (cachedCh && Array.isArray(cachedCh.list) && cachedCh.list.length > 0) ? cachedCh.list : null;
            if (!list && loadedXmlCat) {
                var xmlList = lookupXmltvChannelPrograms(loadedXmlCat, entry);
                if (xmlList && xmlList.length > 0) {
                    list = xmlList;
                }
            }
            if (!list || list.length === 0) {
                continue;
            }
            var parsed = parseShortEpgNowNext(list);
            if (!parsed || !parsed.now || parsed.now === 'No EPG Available') {
                continue;
            }
            var epgSub = document.createElement('span');
            epgSub.className = 'item-epg-sub';
            epgSub.textContent = parsed.now + (parsed.remMin > 0 ? ('  • -' + parsed.remMin + 'm') : '');
            row._textStack.appendChild(epgSub);
            row._epgSubEl = epgSub;
            if (parsed.progressPct > 0) {
                var barTrack = document.createElement('div');
                barTrack.className = 'item-epg-bar-track visible';
                var barFill = document.createElement('div');
                barFill.className = 'item-epg-bar-fill';
                barFill.style.width = parsed.progressPct + '%';
                barTrack.appendChild(barFill);
                row._textStack.appendChild(barTrack);
                row._epgBarTrackEl = barTrack;
                row._epgBarFillEl = barFill;
            }
        }
    }
    function renderModes() {
        renderList(modesListEl, modes, modeIdx, function(m) {
            return (m.icon ? (m.icon + '  ') : '') + getModeDisplayTitle(m);
        }, 8);
    }
    function renderCats() {
        if (catsHeaderEl) {
            var catHeading = tr('categories', null, 'Categories');
            if (currentCats.length > 0) {
                catsHeaderEl.textContent = catHeading + ' (' + (catIdx + 1) + '/' + currentCats.length + ')';
            } else {
                catsHeaderEl.textContent = catHeading;
            }
        }
        renderList(catsListEl, currentCats, catIdx, function(c) {
            return getVirtualCategoryDisplayTitle(c);
        }, 12);
    }
    function buildPosterFallbackSvgHtml(titleText) {
        var monogram = String(titleText || 'VOD').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 2).toUpperCase() || 'TV';
        return '<div class="poster-card-svg-fallback">' +
            '<svg class="poster-fallback-emblem" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><line x1="7" y1="4" x2="7" y2="20"/><line x1="17" y1="4" x2="17" y2="20"/><line x1="2" y1="12" x2="22" y2="12"/></svg>' +
            '<span class="poster-fallback-mono">' + monogram + '</span>' +
            '</div>';
    }

    function createPosterCardNode(entry, index, selectedIdx) {
        var card = document.createElement('div');
        var isCardPlaying = isCurrentlyPlayingEntry(entry);
        card.className = 'poster-card' + (index === selectedIdx ? ' selected' : '') + (isCardPlaying ? ' playing' : '');
        card._entryRef = entry || null;
        card._cardIndex = index;
        card.setAttribute('data-index', String(index));
        card.onclick = function(e) {
            e.stopPropagation();
            userInteractedSinceBoot = true;
            syncModeCursorToActiveContent();
            activeCol = 'items';
            itemIdx = typeof card._cardIndex === 'number' ? card._cardIndex : index;
            renderUI();
            activateCurrentItemSelection();
        };

        var imgWrap = document.createElement('div');
        imgWrap.className = 'poster-card-img-wrap';

        var posterSrc = entry.poster || entry.logo || '';
        var resolvedPosterSrc = posterSrc ? optimizePosterImageUrl(posterSrc, true) : '';
        if (resolvedPosterSrc && !isLogoUrlFailed(resolvedPosterSrc)) {
            var img = document.createElement('img');
            img.className = 'poster-card-img';
            img.alt = entry.name || '';
            img.loading = 'lazy';
            img.decoding = 'async';
            img.onerror = function() {
                markLogoUrlFailed(img.currentSrc || img.getAttribute('src') || resolvedPosterSrc);
                img.style.display = 'none';
                if (!imgWrap.querySelector('.poster-card-svg-fallback')) {
                    var holder = document.createElement('div');
                    holder.innerHTML = buildPosterFallbackSvgHtml(entry.name);
                    if (holder.firstChild) {
                        imgWrap.insertBefore(holder.firstChild, imgWrap.firstChild);
                    }
                }
            };
            img.onload = function() {
                if (isBlockedImgurPlaceholder(img) && typeof img.onerror === 'function') {
                    img.onerror();
                }
            };
            // Always stage poster thumbnails through staggered deferred wave flushing so D-pad navigation never stalls on image decoding
            img.setAttribute('data-deferred-src', resolvedPosterSrc);
            scheduleDeferredImageFlush(isFastNavigating ? 200 : (isPlaybackHealthy ? 170 : 110));
            imgWrap.appendChild(img);
        } else {
            imgWrap.innerHTML = buildPosterFallbackSvgHtml(entry.name);
        }

        var numericRating = Number(entry.rating);
        if (entry.rating && !isNaN(numericRating) && numericRating > 0) {
            var rateBadge = document.createElement('div');
            rateBadge.className = 'poster-badge-rating';
            rateBadge.textContent = '★ ' + (Math.round(numericRating * 10) / 10).toFixed(1);
            imgWrap.appendChild(rateBadge);
        }

        var watched = isItemWatched(entry.id);
        var curCatCardObj = currentCats[catIdx];
        var isContCard = Boolean(curCatCardObj && String(curCatCardObj.id) === 'cont' && seriesStack.length === 0);
        if (isContCard) {
            var cardRemBtn = document.createElement('button');
            cardRemBtn.type = 'button';
            cardRemBtn.className = 'poster-badge-remove';
            cardRemBtn.textContent = '✕';
            cardRemBtn.title = tr('cw_remove_title', null, 'Remove from Continue Watching');
            cardRemBtn.setAttribute('aria-label', tr('cw_remove_title', null, 'Remove from Continue Watching') + ': ' + (entry.name || 'item'));
            cardRemBtn.onclick = function(ev) {
                ev.stopPropagation();
                removeFromContinueWatching(entry);
            };
            imgWrap.appendChild(cardRemBtn);
        } else if (!entry.isSeason && !entry.isEpisode && isFavItem(entry)) {
            var favBadge = document.createElement('div');
            favBadge.className = 'poster-badge-fav';
            favBadge.textContent = '★';
            imgWrap.appendChild(favBadge);
        } else if (watched) {
            var watchedBadge = document.createElement('div');
            watchedBadge.className = 'poster-badge-watched';
            watchedBadge.textContent = '✓';
            imgWrap.appendChild(watchedBadge);
        }

        var cardSeriesProg = (entry.isSeason || (entry.isSeries && !entry.isEpisode)) ? getSeriesOrSeasonProgressSummary(entry) : null;
        if (cardSeriesProg && cardSeriesProg.total > 0 && (entry.isSeason || cardSeriesProg.watched > 0)) {
            var cardProgBadge = document.createElement('div');
            cardProgBadge.className = 'poster-badge-progress' + (cardSeriesProg.completed ? ' completed' : '');
            cardProgBadge.textContent = cardSeriesProg.badgeText;
            imgWrap.appendChild(cardProgBadge);
        }

        var resume = getResumeInfo(entry.id);
        var barPct = 0;
        if (resume && resume.pos > 0 && resume.dur > 0) {
            barPct = Math.min(100, Math.max(4, Math.round((resume.pos / resume.dur) * 100)));
        } else if (cardSeriesProg && cardSeriesProg.total > 0 && cardSeriesProg.watched > 0) {
            barPct = Math.min(100, Math.max(4, cardSeriesProg.pct));
        } else if (watched) {
            barPct = 100;
        }
        if (barPct > 0) {
            var resBar = document.createElement('div');
            resBar.className = 'poster-resume-bar';
            var resFill = document.createElement('div');
            resFill.className = 'poster-resume-fill';
            resFill.style.width = barPct + '%';
            resBar.appendChild(resFill);
            imgWrap.appendChild(resBar);
        }

        card.appendChild(imgWrap);

        var infoWrap = document.createElement('div');
        infoWrap.className = 'poster-card-info';

        var titleEl = document.createElement('div');
        titleEl.className = 'poster-card-title';
        titleEl.textContent = entry.name || 'Untitled';
        infoWrap.appendChild(titleEl);

        if (entry.year) {
            var yearEl = document.createElement('div');
            yearEl.className = 'poster-card-year';
            yearEl.textContent = String(entry.year);
            infoWrap.appendChild(yearEl);
        }

        card.appendChild(infoWrap);
        return card;
    }

    function syncPosterGridSelection(container, start, selectedIdx) {
        var children = container.children;
        for (var c = 0; c < children.length; c++) {
            var actualIdx = start + c;
            var cardNode = children[c];
            cardNode._cardIndex = actualIdx;
            cardNode.setAttribute('data-index', String(actualIdx));
            if (actualIdx === selectedIdx) {
                cardNode.classList.add('selected');
            } else {
                cardNode.classList.remove('selected');
            }
            if (isCurrentlyPlayingEntry(cardNode._entryRef)) {
                cardNode.classList.add('playing');
            } else {
                cardNode.classList.remove('playing');
            }
        }
    }

    function releaseDetachedCardMedia(node) {
        if (!node) {
            return;
        }
        node.onclick = null;
        node.ondblclick = null;
        if (node._favBtnEl) {
            node._favBtnEl.onclick = null;
            node._favBtnEl = null;
        }
        node._entryRef = null;
        node._playBadge = null;
        node._epgSubEl = null;
        node._epgBarTrackEl = null;
        node._epgBarFillEl = null;
        node._textStack = null;
        var imgs = node.getElementsByTagName ? node.getElementsByTagName('img') : [];
        for (var i = 0; i < imgs.length; i++) {
            imgs[i].onload = null;
            imgs[i].onerror = null;
            imgs[i].removeAttribute('data-deferred-src');
            try {
                imgs[i].src = '';
            } catch (eImgClr) {}
            imgs[i].removeAttribute('src');
        }
    }

    function renderPosterGrid(container, items, selectedIdx) {
        if (!container) {
            return;
        }
        var list = Array.isArray(items) ? items : [];
        if (list.length === 0) {
            container._gridRef = null;
            container.classList.remove('poster-grid-mode');
            renderList(container, items, selectedIdx, null, 12);
            return;
        }
        var gridCols = (typeof getPosterGridCols === 'function') ? getPosterGridCols() : 4;
        var visibleRows = 2;
        var win = gridCols * visibleRows;
        var selectedRow = Math.floor(selectedIdx / gridCols);
        var maxStartRow = Math.max(0, Math.ceil(list.length / gridCols) - visibleRows);
        var prevStartRow = (container._gridRef === list && typeof container._gridStartRow === 'number')
            ? container._gridStartRow
            : Math.max(0, selectedRow - (visibleRows - 1));
        var startRow = prevStartRow;
        if (selectedRow < startRow) {
            startRow = selectedRow;
        } else if (selectedRow >= startRow + visibleRows) {
            startRow = selectedRow - visibleRows + 1;
        }
        if (startRow < 0) {
            startRow = 0;
        }
        if (startRow > maxStartRow) {
            startRow = maxStartRow;
        }
        container._gridStartRow = startRow;
        var start = startRow * gridCols;
        var end = Math.min(list.length, start + win);
        updateVirtualScrollIndicator(container, list.length, start, end);

        var firstId = list[start] ? (list[start].id || list[start].name) : '';
        var lastId = list[end - 1] ? (list[end - 1].id || list[end - 1].name) : '';
        var children = container.children;
        var isPosterCardsReady = children && children.length === (end - start) &&
            children[0] && children[0].classList && children[0].classList.contains('poster-card');
        var sameWindow = !container._forceRebuild &&
            container._gridRef === list &&
            container._gridLen === list.length &&
            container._gridStart === start &&
            container._gridEnd === end &&
            container._gridFirstId === firstId &&
            container._gridLastId === lastId &&
            isPosterCardsReady;

        if (sameWindow) {
            syncPosterGridSelection(container, start, selectedIdx);
            return;
        }

        var canShiftGridRow = !container._forceRebuild &&
            container._gridRef === list &&
            container._gridLen === list.length &&
            typeof container._gridStart === 'number' &&
            typeof container._gridEnd === 'number' &&
            (end - start) === win &&
            (container._gridEnd - container._gridStart) === win &&
            Math.abs(start - container._gridStart) === gridCols &&
            isPosterCardsReady;

        if (canShiftGridRow) {
            var s;
            if (start === container._gridStart + gridCols) {
                for (s = 0; s < gridCols; s++) {
                    if (container.firstElementChild) {
                        releaseDetachedCardMedia(container.firstElementChild);
                        container.removeChild(container.firstElementChild);
                    }
                }
                var appendFrag = document.createDocumentFragment();
                for (s = end - gridCols; s < end; s++) {
                    if (list[s]) {
                        appendFrag.appendChild(createPosterCardNode(list[s], s, selectedIdx));
                    }
                }
                container.appendChild(appendFrag);
            } else if (start === container._gridStart - gridCols) {
                for (s = 0; s < gridCols; s++) {
                    if (container.lastElementChild) {
                        releaseDetachedCardMedia(container.lastElementChild);
                        container.removeChild(container.lastElementChild);
                    }
                }
                var anchorCard = container.firstElementChild;
                var prependFrag = document.createDocumentFragment();
                for (s = start; s < start + gridCols; s++) {
                    if (list[s]) {
                        prependFrag.appendChild(createPosterCardNode(list[s], s, selectedIdx));
                    }
                }
                container.insertBefore(prependFrag, anchorCard);
            }
            container._gridStart = start;
            container._gridEnd = end;
            container._gridFirstId = firstId;
            container._gridLastId = lastId;
            syncPosterGridSelection(container, start, selectedIdx);
            return;
        }

        container._forceRebuild = false;
        container._gridRef = list;
        container._gridLen = list.length;
        container._gridStart = start;
        container._gridEnd = end;
        container._gridFirstId = firstId;
        container._gridLastId = lastId;
        container._lastItemsRef = null;

        for (var rIdx = 0; rIdx < container.children.length; rIdx++) {
            releaseDetachedCardMedia(container.children[rIdx]);
        }
        container.innerHTML = '';
        var frag = document.createDocumentFragment();
        for (var i = start; i < end; i++) {
            if (list[i]) {
                frag.appendChild(createPosterCardNode(list[i], i, selectedIdx));
            }
        }
        container.appendChild(frag);
    }

    function syncCinemaGridLayout() {
        var isCinema = Boolean(typeof isCinemaGridActive === 'function' ? isCinemaGridActive() : (isPosterGridActive() && !settingsOpen && !(typeof homeHubOpen !== 'undefined' && homeHubOpen)));
        var prevCinema = Boolean(typeof document !== 'undefined' && document.body && document.body.classList && document.body.classList.contains('cinema-grid-active'));
        if (typeof document !== 'undefined' && document.body && document.body.classList) {
            document.body.classList.toggle('cinema-grid-active', isCinema);
        }
        var viewToggleBtn = document.getElementById('btn-items-view-toggle');
        if (viewToggleBtn) {
            viewToggleBtn.style.display = 'none';
        }
        if (typeof itemsHeaderBtnFocused !== 'undefined' && itemsHeaderBtnFocused) {
            itemsHeaderBtnFocused = false;
        }
        if (isCinema && activeCol === 'info') {
            activeCol = 'items';
        }
        if (prevCinema !== isCinema && typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
    }

    function toggleVodGridListView() {
        vodViewMode = (vodViewMode === 'grid') ? 'list' : 'grid';
        safeSetStorage('cfg_vod_view', vodViewMode);
        if (typeof selDefaultVodLayoutEl !== 'undefined' && selDefaultVodLayoutEl) {
            selDefaultVodLayoutEl.value = (vodViewMode === 'list') ? 'list' : 'grid';
        }
        if (previewProbeDebounceTimer) {
            clearTimeout(previewProbeDebounceTimer);
            previewProbeDebounceTimer = null;
        }
        if (vodMetaDebounceTimer) {
            clearTimeout(vodMetaDebounceTimer);
            vodMetaDebounceTimer = null;
        }
        lockedPreviewItem = null;
        if (itemsListEl) {
            itemsListEl._forceRebuild = true;
            itemsListEl._gridStartRow = 0;
        }
        syncCinemaGridLayout();
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
        showToast(vodViewMode === 'grid' ? '▦ View: 4-Column Cinema Poster Grid' : ('☰ ' + tr('toast_view_list', null, 'View: List')));
        renderItems();
        updateColumnFocusClasses();
        updatePreviewPanel();
    }

    function renderItems() {
        syncCinemaGridLayout();
        var activeModeObj = (modes[lastContentModeIdx] && isContentModeId(modes[lastContentModeIdx].id)) ? modes[lastContentModeIdx] : (modes[getModeIndexById('live')] || modes[0] || null);
        if (itemsHeaderEl && seriesStack.length === 0 && activeModeObj) {
            var baseTitle = getModeDisplayTitle(activeModeObj);
            if (currentItems.length > 0) {
                itemsHeaderEl.textContent = baseTitle + ' (' + (itemIdx + 1) + '/' + currentItems.length + ')';
            } else {
                itemsHeaderEl.textContent = baseTitle;
            }
        }
        if (deferredCatPending && currentItems.length === 0 && !vodLoading && seriesStack.length === 0) {
            renderDeferredCatalogPrompt(deferredCatPending);
            return;
        }
        if (isPosterGridActive()) {
            if (itemsListEl) {
                itemsListEl.classList.add('poster-grid-mode');
            }
            renderPosterGrid(itemsListEl, currentItems, itemIdx);
        } else {
            if (itemsListEl) {
                itemsListEl._gridRef = null;
                itemsListEl.classList.remove('poster-grid-mode');
            }
            renderList(itemsListEl, currentItems, itemIdx, function(it) {
                var resume = it.isVod ? getResumeInfo(it.id) : null;
                var resumeSuffix = resume ? (' [' + formatTimeHMS(resume.pos) + ']') : '';
                return it.name + resumeSuffix;
            }, 12);
        }
    }
    function updateInfoActionsFocus() {
        if (previewDescEl) {
            if (activeCol === 'info' && infoFocusZone === 'desc') {
                previewDescEl.classList.add('desc-focused');
            } else {
                previewDescEl.classList.remove('desc-focused');
            }
        }
        for (var ci = 0; ci < discoveryChipButtons.length; ci++) {
            var chipBtn = discoveryChipButtons[ci];
            if (chipBtn && chipBtn.classList) {
                if (activeCol === 'info' && infoFocusZone === 'chips' && ci === infoChipIdx) {
                    chipBtn.classList.add('focused');
                } else {
                    chipBtn.classList.remove('focused');
                }
            }
        }
        syncPreviewDescScrollState(false, false);
        var focusedPill = null;
        for (var i = 0; i < quickActionButtons.length; i++) {
            var pill = quickActionButtons[i].el;
            if (activeCol === 'info' && infoFocusZone === 'actions' && i === infoActionIdx) {
                pill.classList.add('focused');
                focusedPill = pill;
            } else {
                pill.classList.remove('focused');
            }
        }
        if (activeCol === 'info' && infoFocusZone === 'actions' && focusedPill) {
            var bar = document.getElementById('preview-quick-actions');
            if (bar && bar.clientHeight > 0) {
                if (infoActionIdx <= 1) {
                    bar.scrollTop = 0;
                } else if (infoActionIdx === quickActionButtons.length - 1) {
                    bar.scrollTop = Math.max(0, bar.scrollHeight - bar.clientHeight);
                } else {
                    var pillTop = (focusedPill.offsetParent === bar) ?
                        focusedPill.offsetTop :
                        Math.max(0, focusedPill.offsetTop - bar.offsetTop);
                    var pillBottom = pillTop + focusedPill.offsetHeight;
                    var viewTop = bar.scrollTop;
                    var viewBottom = viewTop + bar.clientHeight;
                    if (pillTop < viewTop + 14) {
                        bar.scrollTop = Math.max(0, pillTop - 12);
                    } else if (pillBottom > viewBottom - 14) {
                        bar.scrollTop = Math.min(
                            Math.max(0, bar.scrollHeight - bar.clientHeight),
                            Math.max(0, pillBottom - bar.clientHeight + 14)
                        );
                    }
                }
            }
            if (typeof infoColEl !== 'undefined' && infoColEl && infoColEl.scrollHeight > (infoColEl.clientHeight + 2)) {
                if (infoActionIdx === quickActionButtons.length - 1) {
                    infoColEl.scrollTop = Math.max(0, infoColEl.scrollHeight - infoColEl.clientHeight);
                } else if (typeof scrollContainerToElementSafe === 'function') {
                    scrollContainerToElementSafe(infoColEl, focusedPill, { topPad: 18, bottomPad: 24 });
                }
            }
        } else if (activeCol === 'info' && infoFocusZone === 'chips' && discoveryChipButtons[infoChipIdx]) {
            var activeChipEl = discoveryChipButtons[infoChipIdx];
            var chipsWrap = document.getElementById('preview-discovery-chips');
            if (chipsWrap && chipsWrap.scrollHeight > (chipsWrap.clientHeight + 2) && typeof scrollContainerToElementSafe === 'function') {
                scrollContainerToElementSafe(chipsWrap, activeChipEl, { topPad: 6, bottomPad: 8 });
            }
            if (typeof infoColEl !== 'undefined' && infoColEl && infoColEl.scrollTop > 0) {
                infoColEl.scrollTop = 0;
            }
        } else if (activeCol === 'info' && infoFocusZone === 'desc' && previewDescEl) {
            if (typeof infoColEl !== 'undefined' && infoColEl && infoColEl.scrollTop > 0 && typeof scrollContainerToElementSafe === 'function') {
                scrollContainerToElementSafe(infoColEl, previewDescEl, { topPad: 18, bottomPad: 24 });
            }
        } else if (activeCol !== 'info' && typeof infoColEl !== 'undefined' && infoColEl && infoColEl.scrollTop > 0) {
            infoColEl.scrollTop = 0;
        }
    }
    function enforceReadableColumnLayout() {
        if (layoutEnforced) {
            return;
        }
        layoutEnforced = true;
        document.body.classList.remove('compact-nav');
        if (modesColEl && modesColEl.style) {
            modesColEl.style.flex = '0 0 218px';
            modesColEl.style.width = '218px';
            modesColEl.style.minWidth = '218px';
            modesColEl.style.maxWidth = '218px';
        }
        if (catsColEl && catsColEl.style) {
            catsColEl.style.flex = '0 0 446px';
            catsColEl.style.width = '446px';
            catsColEl.style.minWidth = '446px';
            catsColEl.style.maxWidth = '446px';
        }
        if (itemsColEl && itemsColEl.style) {
            itemsColEl.style.flex = '0 0 726px';
            itemsColEl.style.width = '726px';
            itemsColEl.style.minWidth = '726px';
            itemsColEl.style.maxWidth = '726px';
        }
        if (infoColEl && infoColEl.style) {
            infoColEl.style.flex = '0 0 530px';
            infoColEl.style.width = '530px';
            infoColEl.style.minWidth = '530px';
            infoColEl.style.maxWidth = '530px';
        }
    }
    var lastHelpBarSig = '';
    function updateContextualHelpBar() {
        if (!helpContextActionsEl) {
            return;
        }
        var _t = function(k, fb) {
            if (typeof window !== 'undefined' && window.VortixI18n && typeof window.VortixI18n.t === 'function') {
                return window.VortixI18n.t(k);
            }
            return fb;
        };
        var hints = [];
        var isRtlHelp = (typeof isUiRtlActive === 'function') ? isUiRtlActive() : false;
        if (exitModalOpen) {
            hints.push({ key: '◀▶', desc: _t('help_choose', 'Choose') });
            hints.push({ key: 'OK', desc: _t('help_confirm', 'Confirm') });
            hints.push({ key: 'BACK', desc: _t('btn_cancel', 'Cancel') });
        } else if (dvrModalOpen) {
            hints.push({ key: '▲▼', desc: 'Clips / Actions' });
            hints.push({ key: '◀▶', desc: 'Switch Column' });
            hints.push({ key: 'OK', desc: _t('help_execute', 'Play / Execute') });
            hints.push({ key: 'BACK', desc: _t('btn_close', 'Close') });
        } else if (epgModalOpen) {
            hints.push({ key: '▲▼◀▶', desc: _t('help_navigate', 'Navigate') });
            hints.push({ key: 'OK', desc: _t('help_watch', 'Watch / Remind') });
            hints.push({ key: 'RED', desc: 'Schedule Rec' });
            hints.push({ key: 'GREEN', desc: _t('qa_grid_list', 'Grid / List') });
            hints.push({ key: 'YELLOW', desc: _t('epg_timeshift', 'EPG Offset') });
            hints.push({ key: 'BACK', desc: _t('btn_close', 'Close') });
        } else if (searchOpen) {
            hints.push({ key: '▲▼◀▶', desc: _t('help_navigate', 'Scope & Results') });
            hints.push({ key: 'OK', desc: _t('help_confirm', 'Select') });
            hints.push({ key: 'BACK', desc: _t('btn_close', 'Exit') });
        } else if (settingsOpen) {
            hints.push({ key: '▲▼◀▶', desc: _t('help_navigate', 'Navigate') });
            hints.push({ key: 'OK', desc: _t('help_select_toggle', 'Select / Toggle') });
            hints.push({ key: 'BACK', desc: _t('btn_close', 'Close') });
        } else if (typeof tracksModalOpen !== 'undefined' && tracksModalOpen) {
            hints.push({ key: '▲▼', desc: tracksModalMode === 'quality' ? 'Quality' : 'Tracks' });
            hints.push({ key: 'OK', desc: _t('help_apply', 'Apply') });
            hints.push({ key: 'BACK', desc: _t('btn_close', 'Close') });
        } else if (filterOpen) {
            hints.push({ key: '▲▼◀▶', desc: _t('help_navigate', 'Options') });
            hints.push({ key: 'YELLOW', desc: _t('btn_clear', 'Clear') });
            hints.push({ key: 'OK', desc: _t('btn_done', 'Done') });
            hints.push({ key: 'BACK', desc: _t('btn_cancel', 'Cancel') });
        } else if (miniZapOpen) {
            hints.push({ key: '▲▼', desc: _t('channels', 'Channel') });
            hints.push({ key: 'YELLOW', desc: miniZapFavOnly ? _t('vcat_all_channels', 'All Channels') : _t('vcat_favorites', 'Favorites') });
            hints.push({ key: 'OK', desc: _t('help_watch', 'Watch') });
            hints.push({ key: 'BACK', desc: _t('btn_close', 'Close') });
        } else if (typeof homeHubOpen !== 'undefined' && homeHubOpen && activeCol === 'home') {
            hints.push({ key: '▲▼◀▶', desc: _t('help_navigate', 'Navigate') });
            hints.push({ key: 'OK', desc: _t('help_confirm', 'Select') });
            hints.push({ key: 'BACK', desc: _t('help_modes', 'Modes') });
        } else if (activeCol === 'modes') {
            hints.push({ key: '▲▼', desc: _t('help_modes', 'Modes') });
            hints.push({ key: 'OK / ' + (isRtlHelp ? '◀' : '▶'), desc: _t('help_confirm', 'Select') });
            hints.push({ key: 'BLUE', desc: _t('help_switch_portal', 'Switch Portal') });
            hints.push({ key: 'BACK', desc: _t('mode_exit', 'Exit App') });
        } else if (activeCol === 'cats') {
            hints.push({ key: '▲▼', desc: _t('categories', 'Categories') });
            hints.push({ key: isRtlHelp ? '▶' : '◀', desc: _t('help_modes', 'Modes') });
            hints.push({ key: 'OK / ' + (isRtlHelp ? '◀' : '▶'), desc: _t('help_items', 'Items') });
            hints.push({ key: 'YELLOW', desc: _t('help_pin_cat', 'Pin Cat') });
            hints.push({ key: 'BACK', desc: _t('mode_exit', 'Exit App') });
        } else if (activeCol === 'items') {
            var mId = getActiveContentModeId();
            hints.push({ key: 'OK', desc: _t('help_play', 'Play') });
            if (mId === 'live') {
                hints.push({ key: 'GUIDE', desc: 'EPG' });
                hints.push({ key: 'YELLOW', desc: _t('help_favorite', 'Favorite') });
                hints.push({ key: isRtlHelp ? '◀' : '▶', desc: _t('help_actions', 'Actions') });
                hints.push({ key: 'BACK', desc: _t('mode_exit', 'Exit App') });
            } else {
                hints.push({ key: 'YELLOW', desc: _t('help_favorite', 'Favorite') });
                hints.push({ key: 'GREEN', desc: _t('mode_search', 'Search') });
                if (typeof isCinemaGridActive === 'function' && isCinemaGridActive()) {
                    hints.push({ key: '▲▼◀▶', desc: _t('help_navigate', 'Navigate') });
                } else {
                    hints.push({ key: isRtlHelp ? '◀' : '▶', desc: _t('help_actions', 'Actions') });
                }
                hints.push({ key: 'BACK', desc: _t('mode_exit', 'Exit App') });
            }
        } else if (activeCol === 'info') {
            hints.push({ key: '▲▼◀▶', desc: _t('help_actions', 'Action Grid') });
            hints.push({ key: 'OK', desc: _t('help_execute', 'Execute') });
            hints.push({ key: isRtlHelp ? '▶' : '◀', desc: _t('help_items', 'Items') });
        }
        var sigParts = [];
        for (var sIdx = 0; sIdx < hints.length; sIdx++) {
            sigParts.push(hints[sIdx].key + ':' + hints[sIdx].desc);
        }
        var nextSig = sigParts.join('|');
        if (nextSig === lastHelpBarSig && helpContextActionsEl.childNodes && helpContextActionsEl.childNodes.length === hints.length) {
            return;
        }
        lastHelpBarSig = nextSig;
        helpContextActionsEl.innerHTML = '';
        var frag = document.createDocumentFragment ? document.createDocumentFragment() : null;
        for (var i = 0; i < hints.length; i++) {
            var itemDiv = document.createElement('span');
            itemDiv.className = 'keycap-item';
            var capSpan = document.createElement('span');
            var keyUpper = String(hints[i].key || '').toUpperCase();
            var colorCls = '';
            if (keyUpper === 'RED') {
                colorCls = 'red';
            } else if (keyUpper === 'GREEN') {
                colorCls = 'green';
            } else if (keyUpper === 'YELLOW') {
                colorCls = 'yellow';
            } else if (keyUpper === 'BLUE') {
                colorCls = 'blue';
            }
            if (colorCls) {
                capSpan.className = 'keycap keycap-color ' + colorCls;
                var dotEl = document.createElement('i');
                dotEl.className = 'dot ' + colorCls;
                capSpan.appendChild(dotEl);
                capSpan.appendChild(document.createTextNode(hints[i].key));
            } else {
                capSpan.className = 'keycap';
                capSpan.textContent = hints[i].key;
            }
            itemDiv.appendChild(capSpan);
            var descNode = document.createTextNode(' ' + hints[i].desc);
            itemDiv.appendChild(descNode);
            if (frag) {
                frag.appendChild(itemDiv);
            } else {
                helpContextActionsEl.appendChild(itemDiv);
            }
        }
        if (frag) {
            helpContextActionsEl.appendChild(frag);
        }
    }

    function updateColumnFocusClasses() {
        enforceReadableColumnLayout();
        if (modesColEl) {
            if (activeCol === 'modes') {
                modesColEl.classList.add('focused');
            } else {
                modesColEl.classList.remove('focused');
            }
        }
        if (catsColEl) {
            if (activeCol === 'cats') {
                catsColEl.classList.add('focused');
            } else {
                catsColEl.classList.remove('focused');
                if (typeof catsHeaderBtnFocused !== 'undefined') {
                    catsHeaderBtnFocused = false;
                }
            }
            catsColEl.classList.toggle('cats-header-focused', activeCol === 'cats' && Boolean(typeof catsHeaderBtnFocused !== 'undefined' && catsHeaderBtnFocused));
        }
        var prefixCleanBtn = document.getElementById('btn-cats-prefix-clean');
        if (prefixCleanBtn) {
            prefixCleanBtn.classList.toggle('focused', activeCol === 'cats' && Boolean(typeof catsHeaderBtnFocused !== 'undefined' && catsHeaderBtnFocused));
        }
        if (itemsColEl) {
            if (activeCol === 'items') {
                itemsColEl.classList.add('focused');
            } else {
                itemsColEl.classList.remove('focused');
                if (typeof itemsHeaderBtnFocused !== 'undefined') {
                    itemsHeaderBtnFocused = false;
                }
            }
            itemsColEl.classList.toggle('items-header-focused', activeCol === 'items' && Boolean(typeof itemsHeaderBtnFocused !== 'undefined' && itemsHeaderBtnFocused));
        }
        var itemsViewBtn = document.getElementById('btn-items-view-toggle');
        if (itemsViewBtn) {
            itemsViewBtn.classList.toggle('focused', activeCol === 'items' && Boolean(typeof itemsHeaderBtnFocused !== 'undefined' && itemsHeaderBtnFocused));
        }
        if (infoColEl) {
            if (activeCol === 'info') {
                infoColEl.classList.add('focused');
            } else {
                infoColEl.classList.remove('focused');
            }
        }
        if (typeof homeHubPanelEl !== 'undefined' && homeHubPanelEl) {
            if (activeCol === 'home' && typeof homeHubOpen !== 'undefined' && homeHubOpen) {
                homeHubPanelEl.classList.add('focused');
            } else {
                homeHubPanelEl.classList.remove('focused');
            }
        }
        if (settingsModal) {
            if (activeCol === 'settings' && settingsOpen) {
                settingsModal.classList.add('focused');
            } else {
                settingsModal.classList.remove('focused');
            }
        }
        updateInfoActionsFocus();
        updateContextualHelpBar();
    }
    function renderUI() {
        updateColumnFocusClasses();
        renderModes();
        renderCats();
        renderItems();
        updatePreviewPanel();
    }

    function resolveQuickActionVisual(act) {
        var raw = String((act && act.label) || '');
        var cleanLabel = raw.replace(/^(?:[\u25B6\u2605\u26A1\u2B06\u2B07\u23F0\u25A6\u23E9\u25CF\u23F1\u21C5\u2699\u25B4]|\uD83C[\uDF00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|\uFE0F)+\s*/g, '').trim() || raw;
        var svg = (act && act.iconHtml) ? act.iconHtml : '';
        var isPrimaryCta = false;
        if (!svg) {
            var s = 'class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
            if (cleanLabel.indexOf('Play') === 0) {
                isPrimaryCta = true;
                svg = '<svg ' + s + '><polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/></svg>';
            } else if (cleanLabel.indexOf('Trailer') === 0) {
                svg = '<svg ' + s + '><rect x="2" y="4" width="20" height="16" rx="2"/><polygon points="10 9 15 12 10 15 10 9" fill="currentColor" stroke="none"/></svg>';
            } else if (cleanLabel.indexOf('Favorite') === 0) {
                svg = '<svg ' + s + '><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
            } else if (cleanLabel.indexOf('Who\'s') === 0) {
                svg = '<svg ' + s + '><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>';
            } else if (cleanLabel.indexOf('Switch Portal') === 0) {
                svg = '<svg ' + s + '><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>';
            } else if (cleanLabel.indexOf('Fav Up') === 0) {
                svg = '<svg ' + s + '><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>';
            } else if (cleanLabel.indexOf('Fav Down') === 0) {
                svg = '<svg ' + s + '><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>';
            } else if (cleanLabel.indexOf('EPG') === 0) {
                svg = '<svg ' + s + '><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="4" x2="9" y2="20"/></svg>';
            } else if (cleanLabel.indexOf('Remind') === 0) {
                svg = '<svg ' + s + '><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
            } else if (cleanLabel.indexOf('Audio') === 0) {
                svg = '<svg ' + s + '><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
            } else if (cleanLabel.indexOf('Grid') === 0) {
                svg = '<svg ' + s + '><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>';
            } else if (cleanLabel.indexOf('Speed') === 0) {
                svg = '<svg ' + s + '><polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/></svg>';
            } else if (cleanLabel.indexOf('Bookmark') === 0) {
                svg = '<svg ' + s + '><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>';
            } else if (cleanLabel.indexOf('Record') === 0) {
                svg = '<svg ' + s + '><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="#ef4444" stroke="none"/></svg>';
            } else if (cleanLabel.indexOf('DVR') === 0) {
                svg = '<svg ' + s + '><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="12" r="2"/><line x1="8" y1="14" x2="16" y2="14"/></svg>';
            } else if (cleanLabel.indexOf('Export') === 0) {
                svg = '<svg ' + s + '><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
            } else if (cleanLabel.indexOf('Hide') === 0) {
                svg = '<svg ' + s + '><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
            } else if (cleanLabel.indexOf('Aspect') === 0) {
                svg = '<svg ' + s + '><rect x="2" y="5" width="20" height="14" rx="2"/><polyline points="8 9 6 9 6 11"/><polyline points="16 15 18 15 18 13"/></svg>';
            } else if (cleanLabel.indexOf('Sleep') === 0) {
                svg = '<svg ' + s + '><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
            } else if (cleanLabel.indexOf('Sort') === 0) {
                svg = '<svg ' + s + '><line x1="3" y1="6" x2="21" y2="6"/><line x1="6" y1="12" x2="18" y2="12"/><line x1="10" y1="18" x2="14" y2="18"/></svg>';
            } else if (cleanLabel.indexOf('Refresh') === 0) {
                svg = '<svg ' + s + '><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>';
            } else if (act && act.group === 'toggle_more') {
                svg = '<svg ' + s + '><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>';
            }
        }
        return { label: cleanLabel, iconHtml: svg, isPrimaryCta: isPrimaryCta };
    }

    function bindQuickActionPill(bar, act) {
        var visual = resolveQuickActionVisual(act);
        var pill = document.createElement('span');
        pill.className = 'quick-action-pill' +
            (act.group === 'toggle_more' ? ' toggle-more-pill' : '') +
            (visual.isPrimaryCta ? ' primary-cta-pill' : '');
        var labelNode = document.createTextNode(visual.label);
        if (visual.iconHtml) {
            var iconWrap = document.createElement('span');
            iconWrap.innerHTML = visual.iconHtml;
            if (iconWrap.firstChild) {
                pill.appendChild(iconWrap.firstChild);
            }
            pill.appendChild(labelNode);
        } else {
            pill.appendChild(labelNode);
        }
        var entryObj = {
            id: act.id || '',
            el: pill,
            labelNode: labelNode,
            fn: act.fn,
            group: act.group || 'primary',
            label: act.label
        };
        pill.onclick = function(ev) {
            ev.stopPropagation();
            activeCol = 'info';
            for (var k = 0; k < quickActionButtons.length; k++) {
                if (quickActionButtons[k] === entryObj) {
                    infoActionIdx = k;
                    break;
                }
            }
            updateColumnFocusClasses();
            act.fn();
        };
        bar.appendChild(pill);
        allQuickActionPills.push(entryObj);
    }

    function syncQuickActionVisibility() {
        if (allQuickActionPills.length === 0) {
            return;
        }
        var curModeId = getActiveContentModeId();
        var curCat = currentCats[catIdx];
        var curCatId = curCat ? String(curCat.id) : '*';
        var isFavCat = (curCatId === 'fav');
        var isHistoryCat = (curCatId === 'rec');
        var isContCat = (curCatId === 'cont' && seriesStack.length === 0);
        var selItem = currentItems[itemIdx];
        var selIsVodOrSer = Boolean(selItem && (selItem.isVod || selItem.isSeries || selItem.isEpisode));
        var selIsVodPlayable = Boolean(selItem && (selItem.isVod || selItem.isEpisode) && !selItem.isSeason);
        var selIsWatched = selIsVodPlayable ? isItemWatched(selItem.id) : false;
        var selHasResume = selIsVodPlayable ? Boolean(getResumeInfo(selItem.id)) : false;
        var selSeriesProg = (selItem && (selItem.isSeason || (selItem.isSeries && !selItem.isEpisode))) ? getSeriesOrSeasonProgressSummary(selItem) : null;
        var selContinueLabel = (selSeriesProg && selSeriesProg.nextLabel) ? selSeriesProg.nextLabel : '';
        var isLiveMode = (curModeId === 'live') && !selIsVodOrSer;
        var isVodOrSeries = (curModeId === 'vod' || curModeId === 'series') || selIsVodOrSer;
        var isCompactVodPipSidebar = Boolean(
            isVodOrSeries &&
            typeof document !== 'undefined' &&
            document.body &&
            document.body.classList &&
            document.body.classList.contains('guide-pip-active')
        );
        var hasMultiPortals = Array.isArray(profiles) && profiles.length > 1;
        var isDashContext = shouldShowDashQualityToolButton();
        var qualPrefTag = shakaManualHeightPref > 0 ? (shakaManualHeightPref + 'p') : 'auto';
        var sig = curModeId + '|' + curCatId + '|' + (selIsVodOrSer ? 'V' : 'L') + '|' + (selIsVodPlayable ? 'P' : 'N') + '|' + (selIsWatched ? 'W' : 'U') + '|' + (selHasResume ? 'R' : '0') + '|' + selContinueLabel + '|' + (isContCat ? 'C' : '0') + '|' + (moreToolsExpanded ? '1' : '0') + '|' + (hasMultiPortals ? 'M' : 'S') + '|' + (isDashContext ? 'D' : 'N') + '|' + qualPrefTag + '|' + (isCompactVodPipSidebar ? 'CP' : 'NF');
        if (sig === lastQuickActionSig && quickActionButtons.length > 0) {
            return;
        }
        lastQuickActionSig = sig;
        quickActionButtons = [];
        for (var i = 0; i < allQuickActionPills.length; i++) {
            var p = allQuickActionPills[i];
            var g = p.group;
            var show = false;
            if (g === 'primary') {
                show = true;
                if (i === 0) {
                    var primLbl = (typeof isVodDetailsEligibleItem === 'function' && isVodDetailsEligibleItem(selItem))
                        ? tr('vod_details_open', null, 'Open Details')
                        : tr('qa_play', null, 'Play / Fullscreen');
                    if (p.labelNode) {
                        p.labelNode.nodeValue = primLbl;
                    } else {
                        p.el.textContent = primLbl;
                    }
                }
            } else if (g === 'series_continue') {
                show = Boolean(selContinueLabel);
                var contLbl = '▶ ' + tr('qa_continue_ep', { ep: selContinueLabel }, 'Continue ' + selContinueLabel);
                if (p.labelNode) {
                    p.labelNode.nodeValue = contLbl;
                } else {
                    p.el.textContent = contLbl;
                }
            } else if (g === 'dash_only') {
                show = isDashContext;
                if (p.labelNode) {
                    p.labelNode.nodeValue = shakaManualHeightPref > 0 ? tr('qa_quality_locked', { h: shakaManualHeightPref }, 'Quality: ' + shakaManualHeightPref + 'p') : tr('qa_quality_res', null, 'Quality & Res');
                }
            } else if (g === 'portal_switch') {
                show = (!isCompactVodPipSidebar && hasMultiPortals) || moreToolsExpanded;
            } else if (g === 'live_primary') {
                show = isLiveMode;
            } else if (g === 'vod_only_primary') {
                show = isVodOrSeries && (!isCompactVodPipSidebar || moreToolsExpanded);
            } else if (g === 'vod_primary') {
                show = isVodOrSeries || moreToolsExpanded;
            } else if (g === 'vod_more') {
                show = isVodOrSeries && moreToolsExpanded;
            } else if (g === 'vod_watched_toggle') {
                show = (!isCompactVodPipSidebar && selIsVodPlayable) || (selIsVodPlayable && moreToolsExpanded);
                var wLabel = selIsWatched ? ('○ ' + tr('qa_mark_unwatched', null, 'Mark Unwatched')) : ('✓ ' + tr('qa_mark_watched', null, 'Mark Watched'));
                if (p.labelNode) {
                    p.labelNode.nodeValue = wLabel;
                } else {
                    p.el.textContent = wLabel;
                }
            } else if (g === 'vod_resume_only') {
                show = (!isCompactVodPipSidebar && ((selIsVodPlayable && selHasResume) || (isContCat && Boolean(selItem)))) || (moreToolsExpanded && selIsVodPlayable && selHasResume);
            } else if (g === 'cont_clear_all') {
                show = isContCat && currentItems.length > 1;
            } else if (g === 'fav_context') {
                show = isFavCat || (isLiveMode && moreToolsExpanded);
            } else if (g === 'history_context') {
                show = isHistoryCat || moreToolsExpanded;
            } else if (g === 'more') {
                show = moreToolsExpanded;
            } else if (g === 'toggle_more') {
                show = true;
                var moreLbl = moreToolsExpanded ? tr('qa_fewer_tools', null, 'Fewer Tools') : tr('qa_more_tools', null, 'More Tools');
                if (p.labelNode) {
                    p.labelNode.nodeValue = moreLbl;
                } else {
                    p.el.textContent = moreLbl;
                }
            }
            p.fullSpan = false;
            if (p.el && p.el.classList) {
                p.el.classList.remove('full-span-pill');
            }
            p.el.style.display = show ? 'inline-flex' : 'none';
            if (show) {
                quickActionButtons.push(p);
            }
        }
        var toggleCount = (quickActionButtons.length > 0 && quickActionButtons[quickActionButtons.length - 1].group === 'toggle_more') ? 1 : 0;
        var gridPillCount = quickActionButtons.length - toggleCount;
        if (gridPillCount > 0 && (gridPillCount % 2) === 1) {
            var trailingPill = quickActionButtons[gridPillCount - 1];
            trailingPill.fullSpan = true;
            if (trailingPill.el && trailingPill.el.classList) {
                trailingPill.el.classList.add('full-span-pill');
            }
        }
        if (infoActionIdx >= quickActionButtons.length) {
            infoActionIdx = Math.max(0, quickActionButtons.length - 1);
        }
        updateInfoActionsFocus();
    }

    function ensureQuickActionBar() {
        var topRightEl = document.getElementById('top-right') || document.getElementById('top-bar');
        if (topRightEl && !document.getElementById('top-status-cluster')) {
            var clusterEl = document.createElement('div');
            clusterEl.id = 'top-status-cluster';
            clusterEl.className = 'status-cluster';
            var badgeEls = [profileBadgeEl, accountBadgeEl, filterBadgeEl, sleepTimerBadgeEl, reminderBadgeEl, recStatusBadgeEl];
            for (var b = 0; b < badgeEls.length; b++) {
                if (badgeEls[b] && badgeEls[b].parentNode === topRightEl) {
                    clusterEl.appendChild(badgeEls[b]);
                }
            }
            if (clockDisplayEl && clockDisplayEl.parentNode === topRightEl) {
                topRightEl.insertBefore(clusterEl, clockDisplayEl);
            } else {
                topRightEl.appendChild(clusterEl);
            }
        }
        var helpBarEl = document.getElementById('help-bar');
        if (helpBarEl && !document.getElementById('help-context-actions')) {
            var helpCtxEl = document.createElement('div');
            helpCtxEl.id = 'help-context-actions';
            helpCtxEl.className = 'keycap-hints';
            helpBarEl.appendChild(helpCtxEl);
        }
        if (!previewDescEl || !previewDescEl.parentNode) {
            return;
        }
        if (!document.getElementById('preview-epg-now')) {
            var epgNowEl = document.createElement('div');
            epgNowEl.id = 'preview-epg-now';
            epgNowEl.className = 'preview-epg-now';
            previewDescEl.parentNode.insertBefore(epgNowEl, previewDescEl);
        }
        if (!document.getElementById('preview-epg-progress-wrap')) {
            var epgProgWrap = document.createElement('div');
            epgProgWrap.id = 'preview-epg-progress-wrap';
            epgProgWrap.className = 'preview-epg-bar-wrap';
            var epgProgFill = document.createElement('div');
            epgProgFill.id = 'preview-epg-progress-fill';
            epgProgFill.className = 'preview-epg-bar-fill';
            epgProgWrap.appendChild(epgProgFill);
            previewDescEl.parentNode.insertBefore(epgProgWrap, previewDescEl);
        }
        if (!previewUpNextCardEl) {
            previewUpNextCardEl = document.getElementById('preview-upnext-card');
        }
        if (!previewUpNextCardEl) {
            previewUpNextCardEl = document.createElement('div');
            previewUpNextCardEl.id = 'preview-upnext-card';
            previewUpNextCardEl.className = 'preview-upnext-card';
            previewDescEl.parentNode.insertBefore(previewUpNextCardEl, previewDescEl);
        }
        var bar = document.getElementById('preview-quick-actions');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'preview-quick-actions';
            bar.className = 'quick-action-bar';
            previewDescEl.parentNode.appendChild(bar);
        }
        if (allQuickActionPills.length > 0) {
            syncQuickActionVisibility();
            return;
        }
        var actions = [
            { label: '▶ ' + tr('qa_play', null, 'Play / Fullscreen'), group: 'primary', fn: function() { activateCurrentItemSelection(); } },
            { label: '▶ ' + tr('qa_continue_ep_default', null, 'Continue Episode'), group: 'series_continue', fn: function() {
                if (currentItems[itemIdx]) {
                    continueSeriesOrSeasonDirect(currentItems[itemIdx]);
                }
            } },
            { label: '🎬 ' + tr('qa_trailer', null, 'Trailer'), group: 'vod_only_primary', fn: function() { openTrailerModalForSelected(); } },
            { label: '✓ ' + tr('qa_mark_watched', null, 'Mark Watched'), group: 'vod_watched_toggle', fn: function() {
                if (currentItems[itemIdx]) {
                    toggleItemWatched(currentItems[itemIdx]);
                    lastQuickActionSig = '';
                    syncQuickActionVisibility();
                    updatePreviewPanel(true);
                }
            } },
            { label: '✕ ' + tr('qa_remove_continue', null, 'Remove Continue'), group: 'vod_resume_only', fn: function() {
                if (currentItems[itemIdx]) {
                    removeFromContinueWatching(currentItems[itemIdx]);
                }
            } },
            { label: '🗑 ' + tr('qa_clear_continue_list', null, 'Clear Continue List'), group: 'cont_clear_all', fn: function() {
                clearAllContinueWatching(getActiveContentModeId() === 'series');
            } },
            { label: '★ ' + tr('vcat_favorites', null, 'Favorites'), group: 'primary', fn: function() {
                if (currentItems[itemIdx]) {
                    toggleFavorite(currentItems[itemIdx]);
                }
            } },
            { label: '👤 ' + tr('whos_watching', null, 'Who\'s Watching'), group: 'portal_switch', fn: function() { openProfilePickerModal(); } },
            { label: '⚡ ' + tr('help_switch_portal', null, 'Switch Portal'), group: 'portal_switch', fn: function() { cycleActivePortalProfile(); } },
            { label: '⬆ ' + tr('qa_fav_up', null, 'Fav Up'), group: 'fav_context', fn: function() { moveFavoriteItem(-1); } },
            { label: '⬇ ' + tr('qa_fav_down', null, 'Fav Down'), group: 'fav_context', fn: function() { moveFavoriteItem(1); } },
            { label: '📅 ' + tr('qa_epg', null, 'EPG Guide'), group: 'live_primary', fn: function() { openEpgModal(currentItems[itemIdx]); } },
            { label: '⏰ ' + tr('qa_remind_next', null, 'Remind Next'), group: 'more', fn: function() { scheduleNextProgramReminderForSelectedChannel(); } },
            { label: '🔊 ' + tr('qa_audio_subs', null, 'Audio / Subs'), group: 'vod_primary', fn: function() { openTracksModal('audio'); } },
            { id: 'dash_quality', label: tr('qa_quality_res', null, 'Quality & Res'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="18" x2="12" y2="21"/></svg>', group: 'dash_only', fn: function() { openTracksModal('quality'); } },
            { label: '▦ ' + tr('qa_grid_list', null, 'Grid / List View'), group: 'vod_only_primary', fn: function() {
                toggleVodGridListView();
            } },
            { label: '⏩ ' + tr('osd_qa_speed', null, 'Speed'), group: 'vod_more', fn: function() { cyclePlaybackSpeed(); } },
            { label: '🔖 ' + tr('qa_bookmark', null, 'Bookmark'), group: 'vod_more', fn: function() { saveOrJumpVodBookmark(); } },
            { label: '● ' + tr('qa_record_clip', null, 'Record Clip'), group: 'live_primary', fn: function() { toggleStreamRecording(); } },
            { label: tr('qa_multiview', null, 'Multi-View'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></svg>', group: 'live_primary', fn: function() { if (typeof openMultiViewOverlay === 'function') openMultiViewOverlay(); } },
            { label: tr('qa_custom_groups', null, 'Custom Groups'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>', group: 'live_primary', fn: function() { if (typeof openCustomGroupsModal === 'function') openCustomGroupsModal(); } },
            { label: tr('qa_edit_channel', null, 'Edit Channel'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>', group: 'more', fn: function() { if (typeof openChannelEditorModal === 'function') openChannelEditorModal('channel'); } },
            { label: tr('qa_all_playlists', null, 'All Playlists'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>', group: 'more', fn: function() { if (typeof toggleMergedPlaylistsMode === 'function') toggleMergedPlaylistsMode(); } },
            { label: tr('qa_recall_prev', null, 'Prev Channel'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>', group: 'live_primary', fn: function() { if (typeof recallPreviousLiveChannel === 'function') recallPreviousLiveChannel(); } },
            { label: tr('qa_stats_hud', null, 'Stats HUD'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>', group: 'more', fn: function() { if (typeof toggleStatsHud === 'function') toggleStatsHud(); } },
            { label: tr('qa_mini_pip', null, 'Mini-PiP'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><rect x="11" y="9" width="9" height="6" rx="1"/></svg>', group: 'more', fn: function() { if (typeof toggleGuideMiniPipPreference === 'function') toggleGuideMiniPipPreference(); } },
            { label: '📼 ' + tr('qa_dvr_clips', null, 'DVR Clips'), group: 'more', fn: function() { openDvrModal(); } },
            { label: tr('qa_test_stream', null, 'Test Stream'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="2 12 6 12 9 4 15 20 18 12 22 12"/></svg>', group: 'more', fn: function() { runStreamHealthProbe(); } },
            { label: '📋 ' + tr('qa_export_fav_m3u', null, 'Export Fav M3U'), group: 'fav_context', fn: function() { exportFavoritesM3u(); } },
            { label: '🚫 ' + tr('qa_hide_item', null, 'Hide / Unhide Item'), group: 'more', fn: function() {
                if (currentItems[itemIdx]) {
                    toggleHideItem(currentItems[itemIdx]);
                }
            } },
            { label: '📂 ' + tr('qa_hide_cat', null, 'Hide / Unhide Cat'), group: 'more', fn: function() {
                if (currentCats[catIdx]) {
                    toggleHideCategory(currentCats[catIdx]);
                }
            } },
            { label: tr('qa_show_hidden', null, 'Show Hidden Toggle'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>', group: 'more', fn: function() { toggleShowHiddenMode(); } },
            { label: '📐 ' + tr('qa_aspect_ratio', null, 'Aspect Ratio'), group: 'more', fn: function() { toggleAspectRatio(); } },
            { label: '⏱ ' + tr('qa_sleep_timer', null, 'Sleep Timer'), group: 'more', fn: function() { cycleSleepTimer(); } },
            { label: '⇅ ' + tr('qa_sort', null, 'Sort'), group: 'more', fn: function() { cycleCurrentSortMode(); } },
            { label: tr('qa_filter', null, 'Filter'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>', group: 'more', fn: function() { openFilterModal('items'); } },
            { label: '🔄 ' + tr('qa_refresh', null, 'Refresh'), group: 'more', fn: function() { forceRefreshCurrentCatalog(); } },
            { label: tr('qa_clear_history', null, 'Clear History'), iconHtml: '<svg class="qa-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>', group: 'history_context', fn: function() { clearCurrentHistory(); } },
            { label: '⚙ ' + tr('qa_more_tools', null, 'More Tools'), group: 'toggle_more', fn: function() {
                var prevIdx = infoActionIdx;
                moreToolsExpanded = !moreToolsExpanded;
                if (infoColEl) {
                    if (moreToolsExpanded) {
                        infoColEl.classList.add('tools-expanded');
                        infoColEl.classList.add('more-tools-open');
                    } else {
                        infoColEl.classList.remove('tools-expanded');
                        infoColEl.classList.remove('more-tools-open');
                    }
                }
                lastQuickActionSig = '';
                syncQuickActionVisibility();
                if (moreToolsExpanded) {
                    infoActionIdx = Math.min(prevIdx, Math.max(0, quickActionButtons.length - 2));
                } else {
                    if (bar) {
                        bar.scrollTop = 0;
                    }
                    infoActionIdx = Math.max(0, quickActionButtons.length - 1);
                }
                updateInfoActionsFocus();
            } }
        ];
        bar.innerHTML = '';
        for (var i = 0; i < actions.length; i++) {
            bindQuickActionPill(bar, actions[i]);
        }
        syncQuickActionVisibility();
    }

    function setPreviewEpgProgress(pct, visible, nowText, remMin, isLiveNow) {
        var nowEl = document.getElementById('preview-epg-now');
        if (nowEl) {
            if (visible && nowText && nowText !== 'No EPG Available') {
                var cleanNow = String(nowText).replace(/\s{2,}/g, ' · ');
                var badgeText = (isLiveNow !== false) ? 'NOW' : 'EPG';
                var nextNowHtml = '<span class="preview-epg-now-badge">' + badgeText + '</span>' +
                    '<span class="preview-epg-now-title"></span>' +
                    (remMin > 0 ? ('<span class="preview-epg-now-rem">-' + remMin + 'm</span>') : '');
                if (nowEl._lastSig !== (badgeText + '|' + cleanNow + '|' + (remMin || 0))) {
                    nowEl._lastSig = badgeText + '|' + cleanNow + '|' + (remMin || 0);
                    nowEl.innerHTML = nextNowHtml;
                    var tSpan = nowEl.querySelector('.preview-epg-now-title');
                    if (tSpan) { tSpan.textContent = cleanNow; }
                }
                nowEl.classList.add('visible');
            } else {
                nowEl._lastSig = '';
                nowEl.classList.remove('visible');
                if (nowEl.innerHTML) { nowEl.innerHTML = ''; }
            }
        }
        var wrap = document.getElementById('preview-epg-progress-wrap');
        var fill = document.getElementById('preview-epg-progress-fill');
        if (!wrap || !fill) {
            return;
        }
        if (visible && pct > 0) {
            wrap.classList.add('visible');
            fill.style.width = Math.min(100, Math.max(0, pct)) + '%';
        } else {
            wrap.classList.remove('visible');
            fill.style.width = '0%';
        }
    }

    if (previewPosterEl && previewPosterWrapEl) {
        previewPosterEl.onerror = function() {
            var badPrevSrc = previewPosterEl.currentSrc || previewPosterEl.getAttribute('src') || '';
            if (badPrevSrc) {
                markLogoUrlFailed(badPrevSrc);
            }
            previewPosterWrapEl.classList.remove('visible');
            previewPosterEl.removeAttribute('src');
        };
        previewPosterEl.onload = function() {
            if (isBlockedImgurPlaceholder(previewPosterEl) && typeof previewPosterEl.onerror === 'function') {
                previewPosterEl.onerror();
            }
        };
    }

    function schedulePreviewPosterLoad(rawUrl, expectedItemId) {
        if (posterLoadTimer) {
            clearTimeout(posterLoadTimer);
            posterLoadTimer = null;
        }
        var resolved = optimizePosterImageUrl(rawUrl || '', false);
        if (!resolved || isLogoUrlFailed(resolved)) {
            if (previewPosterWrapEl) {
                previewPosterWrapEl.classList.remove('visible');
            }
            return;
        }
        posterLoadTimer = setTimeout(function() {
            var cur = isPosterGridNavActive() ? lockedPreviewItem : currentItems[itemIdx];
            if (!cur || String(cur.id) !== String(expectedItemId)) {
                return;
            }
            if (previewPosterEl && previewPosterWrapEl) {
                previewPosterEl.decoding = 'async';
                if (previewPosterEl.getAttribute('src') !== resolved) {
                    previewPosterEl.src = resolved;
                }
                previewPosterWrapEl.classList.add('visible');
            }
        }, isPlaybackHealthy ? 180 : 120);
    }

    var lastPreviewUpNextSig = '';
    function renderPreviewUpNextCard(rawList, channelObj) {
        if (!previewUpNextCardEl) {
            return;
        }
        if (!channelObj || channelObj.isVod || channelObj.isSeries || !Array.isArray(rawList) || rawList.length === 0) {
            if (lastPreviewUpNextSig !== 'hidden') {
                lastPreviewUpNextSig = 'hidden';
                previewUpNextCardEl.style.display = 'none';
                previewUpNextCardEl.innerHTML = '';
            }
            return;
        }
        var normList = normalizeEpgEntries(rawList);
        if (!normList || normList.length === 0) {
            if (lastPreviewUpNextSig !== 'hidden') {
                lastPreviewUpNextSig = 'hidden';
                previewUpNextCardEl.style.display = 'none';
                previewUpNextCardEl.innerHTML = '';
            }
            return;
        }
        var nowIdx = -1;
        for (var i = 0; i < normList.length; i++) {
            if (normList[i].isNow) {
                nowIdx = i;
                break;
            }
        }
        var upcoming = [];
        var startIdx = (nowIdx !== -1) ? (nowIdx + 1) : 0;
        for (var j = startIdx; j < normList.length && upcoming.length < 3; j++) {
            if (!normList[j].isPast) {
                upcoming.push(normList[j]);
            }
        }
        if (upcoming.length === 0) {
            if (lastPreviewUpNextSig !== 'hidden') {
                lastPreviewUpNextSig = 'hidden';
                previewUpNextCardEl.style.display = 'none';
                previewUpNextCardEl.innerHTML = '';
            }
            return;
        }
        var isArch = Boolean(channelObj && channelObj.archive);
        var upNextSigParts = [isArch ? '1' : '0'];
        var timeLabels = [];
        for (var s = 0; s < upcoming.length; s++) {
            var sp = upcoming[s];
            var tLbl = sp.start_timestamp ? formatUnixTimeHM(sp.start_timestamp) : (sp.timeLabel || '--:--');
            timeLabels.push(tLbl);
            upNextSigParts.push(tLbl + '\t' + (sp.name || 'Program'));
        }
        var nextUpSig = upNextSigParts.join('|');
        if (nextUpSig === lastPreviewUpNextSig && previewUpNextCardEl.style.display === 'block') {
            return;
        }
        lastPreviewUpNextSig = nextUpSig;
        previewUpNextCardEl.innerHTML = '';
        var frag = document.createDocumentFragment ? document.createDocumentFragment() : null;
        var hdr = document.createElement('div');
        hdr.className = 'preview-upnext-header upnext-card-header';
        hdr.textContent = 'UP NEXT';
        var listWrap = document.createElement('div');
        listWrap.className = 'preview-upnext-list';
        for (var u = 0; u < upcoming.length; u++) {
            var prog = upcoming[u];
            var row = document.createElement('div');
            row.className = 'upnext-row';
            var timePill = document.createElement('span');
            timePill.className = 'upnext-time-pill';
            timePill.textContent = timeLabels[u];
            row.appendChild(timePill);
            var titleSpan = document.createElement('span');
            titleSpan.className = 'upnext-prog-title';
            titleSpan.textContent = prog.name || 'Program';
            row.appendChild(titleSpan);
            if (isArch) {
                var archSpan = document.createElement('span');
                archSpan.className = 'upnext-archive-badge';
                archSpan.textContent = '⏱';
                row.appendChild(archSpan);
            }
            listWrap.appendChild(row);
        }
        if (frag) {
            frag.appendChild(hdr);
            frag.appendChild(listWrap);
            previewUpNextCardEl.appendChild(frag);
        } else {
            previewUpNextCardEl.appendChild(hdr);
            previewUpNextCardEl.appendChild(listWrap);
        }
        previewUpNextCardEl.style.display = 'block';
    }

    var lastPreviewMetaSig = '';
    function renderPreviewMetaPills(pills, resumePct) {
        if (!previewMetaEl) {
            return;
        }
        if (!Array.isArray(pills) || pills.length === 0) {
            if (lastPreviewMetaSig !== 'empty') {
                lastPreviewMetaSig = 'empty';
                previewMetaEl.innerHTML = '';
            }
            return;
        }
        var clampedResume = resumePct > 0 ? Math.min(100, Math.max(4, Math.round(resumePct))) : 0;
        var sigParts = [String(clampedResume)];
        for (var s = 0; s < pills.length; s++) {
            sigParts.push((pills[s].cls || '') + ':' + (pills[s].text || ''));
        }
        var nextMetaSig = sigParts.join('|');
        if (nextMetaSig === lastPreviewMetaSig) {
            return;
        }
        lastPreviewMetaSig = nextMetaSig;
        previewMetaEl.innerHTML = '';
        var frag = document.createDocumentFragment ? document.createDocumentFragment() : null;
        var wrap = document.createElement('div');
        wrap.className = 'preview-meta-pills';
        for (var i = 0; i < pills.length; i++) {
            var span = document.createElement('span');
            span.className = 'meta-pill' + (pills[i].cls ? (' ' + pills[i].cls) : '');
            span.textContent = pills[i].text;
            wrap.appendChild(span);
        }
        if (frag) {
            frag.appendChild(wrap);
        } else {
            previewMetaEl.appendChild(wrap);
        }
        if (clampedResume > 0) {
            var track = document.createElement('div');
            track.className = 'preview-resume-track';
            var fill = document.createElement('div');
            fill.className = 'preview-resume-fill';
            fill.style.width = clampedResume + '%';
            track.appendChild(fill);
            if (frag) {
                frag.appendChild(track);
            } else {
                previewMetaEl.appendChild(track);
            }
        }
        if (frag) {
            previewMetaEl.appendChild(frag);
        }
    }

    function extractYoutubeTrailerId(rawVal) {
        if (!rawVal) {
            return '';
        }
        var str = String(rawVal).trim();
        if (!str || /^(?:0|null|false|none|n\/a|undefined)$/i.test(str)) {
            return '';
        }
        if (str === 'aqz-KE-bpKQ') {
            return '';
        }
        if (/^[A-Za-z0-9_-]{11}$/.test(str)) {
            return str;
        }
        var m = str.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|\/v\/)([A-Za-z0-9_-]{11})/);
        if (m && m[1] && m[1] !== 'aqz-KE-bpKQ') {
            return m[1];
        }
        return '';
    }

    function extractValidReleaseYear(rawYear, rawName) {
        var yrMatch = String(rawYear || '').match(/\b((?:19|20)\d{2})\b/);
        if (yrMatch) {
            return yrMatch[1];
        }
        var nameYrMatch = String(rawName || '').match(/[\(\[]\s*((?:19|20)\d{2})(?:\s*[-–]\s*(?:(?:19|20)\d{2})?)?\s*[\)\]]/);
        if (nameYrMatch) {
            return nameYrMatch[1];
        }
        var trailingYrMatch = String(rawName || '').match(/\b((?:19|20)\d{2})\s*$/);
        return trailingYrMatch ? trailingYrMatch[1] : '';
    }

    function cleanMediaTitleForTrailer(rawName, isSeries) {
        var s = String(rawName || '')
            .replace(/[★☆🎬🔥📺⚡💎]+/g, ' ')
            .trim();
        var prev = '';
        while (s !== prev) {
            prev = s;
            s = s
                .replace(/^\s*(?:\|[A-Za-z0-9_\-\s]{1,14}\||\[[A-Za-z0-9_\-\s]{1,14}\]|\([A-Za-z0-9_\-\s]{1,10}\))\s*[-:|]*\s*/i, '')
                .replace(/^\s*(?:4K|UHD|FHD|HD|SD|EN|ENG|US|USA|UK|FR|ES|ESP|DE|GER|AR|ARA|TR|TUR|NL|PT|BR|IT|PL|RU|IN|VIP|TOP|NEW|HOT|NF|AMZN|DSNP|HBO|APPLE)(?:[\s\-_]+(?:4K|UHD|FHD|HD|IMDB|TV|MOVIES|SERIES|VIP|TOP))*\s*[-:|]+\s*/i, '')
                .trim();
        }
        s = s
            .replace(/\[[^\]]*(?:4K|UHD|FHD|HD|SD|2160p|1080p|720p|HDR|HEVC|x265|x264|H\.?264|H\.?265|MULTI|SUB|DUB|DUAL|CAM|TS|WEB|BLURAY|BDRIP|DVDRIP|AAC|AC3|ATMOS|NF|AMZN|19\d{2}|20\d{2})[^\]]*\]/gi, ' ')
            .replace(/\([^\)]*(?:4K|UHD|FHD|HD|SD|2160p|1080p|720p|HDR|HEVC|x265|x264|MULTI|SUBBED|DUBBED|DUAL\s*AUDIO|CAM|UNRATED|EXTENDED|DIRECTOR'?S\s*CUT|COMPLETE)[^\)]*\)/gi, ' ')
            .replace(/[\(\[]\s*(?:19|20)\d{2}(?:\s*[-–]\s*(?:(?:19|20)\d{2})?)?\s*[\)\]]/g, ' ')
            .replace(/\b(?:4K|UHD|FHD|2160p|1080p|720p|480p|HDR10\+?|DV|DOLBY\s*VISION|HEVC|x265|x264|BluRay|BDRip|WEBRip|WEB-?DL|HDTV|DVDRip|CAMRip|Dual\s*Audio|Multi[\-\s]?Sub)\b/gi, ' ');
        if (isSeries) {
            s = s
                .replace(/\b(?:S\d{1,2}(?:E\d{1,3})?|Season\s*\d{1,2}|Complete\s*Series|Complete)\b/gi, ' ');
        }
        s = s
            .replace(/\s*[-–:|]+\s*$/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        return s;
    }

    function buildTrailerSearchSpec(item) {
        var target = (item && (item.isSeason || item.isEpisode)) ? unwrapFavoriteItem(item) : item;
        if (!target) {
            target = item || {};
        }
        var isSer = Boolean(target.isSeries || (item && item.isSeries));
        var rawName = String(target.name || (item && item.name) || '').trim();
        var cleanTitle = cleanMediaTitleForTrailer(rawName, isSer);
        if (!cleanTitle) {
            cleanTitle = rawName.replace(/\s+/g, ' ').trim() || 'Movie';
        }
        var validYear = extractValidReleaseYear(target.year || (item && item.year) || '', rawName);
        if (validYear && cleanTitle.indexOf(validYear) !== -1) {
            validYear = '';
        }
        var searchQuery = cleanTitle + (validYear ? (' ' + validYear) : '') + (isSer ? ' tv series official trailer' : ' official trailer');
        return {
            targetItem: target,
            cleanTitle: cleanTitle,
            year: validYear,
            isSeries: isSer,
            query: searchQuery.replace(/\s+/g, ' ').trim()
        };
    }

    var activeTrailerCandidates = [];
    var activeTrailerSearchQuery = '';
    var activeTrailerResolvePromise = null;
    var trailerMessageBridgeBound = false;
    var youtubeNativeLaunchInFlight = false;
    var trailerFocusedBtnIdx = 1; // 0 = Native YouTube App, 1 = Close Trailer
    function updateTrailerModalFocus() {
        var btnNativeEl = document.getElementById('btn-trailer-native');
        var btnCloseEl = document.getElementById('btn-trailer-close');
        if (btnNativeEl) {
            btnNativeEl.classList.toggle('focused', trailerFocusedBtnIdx === 0);
        }
        if (btnCloseEl) {
            btnCloseEl.classList.toggle('focused', trailerFocusedBtnIdx === 1);
        }
    }

    function ensureTrailerIframeMessageBridge() {
        if (trailerMessageBridgeBound) {
            return;
        }
        trailerMessageBridgeBound = true;
        var exitAnyTrailerFullscreen = function() {
            if (!trailerModalOpen) {
                return;
            }
            var fsEl = document.fullscreenElement || document.webkitFullscreenElement || null;
            if (!fsEl) {
                return;
            }
            try {
                if (typeof document.exitFullscreen === 'function') {
                    document.exitFullscreen();
                } else if (typeof document.webkitExitFullscreen === 'function') {
                    document.webkitExitFullscreen();
                }
            } catch (eFs) {}
        };
        document.addEventListener('fullscreenchange', exitAnyTrailerFullscreen, false);
        document.addEventListener('webkitfullscreenchange', exitAnyTrailerFullscreen, false);
        window.addEventListener('message', function(ev) {
            if (!trailerModalOpen || !ev || !ev.data || ev.data.type !== 'vortix-trailer-key') {
                return;
            }
            var origin = String(ev.origin || '').toLowerCase();
            var allowedOrigin = (api && api.proxyUrl) ? String(api.proxyUrl).toLowerCase() : '';
            if (origin && origin !== 'null' && allowedOrigin && origin !== allowedOrigin &&
                origin.indexOf('http://127.0.0.1') !== 0 && origin.indexOf('http://127.0.0.2') !== 0 && origin.indexOf('http://localhost') !== 0) {
                return;
            }
            if (ev.data.action === 'green') {
                launchNativeSamsungYouTubeApp(activeTrailerYoutubeId, activeTrailerSearchQuery);
            } else if (ev.data.action === 'back') {
                closeTrailerModal();
            }
        });
    }

    function renderTrailerIframeIntoModal(trailerResult, itemTitle) {
        var rawId = (trailerResult && typeof trailerResult === 'object') ? trailerResult.videoId : trailerResult;
        var candidates = (trailerResult && typeof trailerResult === 'object' && Array.isArray(trailerResult.candidates)) ? trailerResult.candidates : [];
        var cleanId = extractYoutubeTrailerId(rawId);
        activeTrailerYoutubeId = cleanId;
        activeTrailerCandidates = candidates;
        var wrapEl = document.getElementById('trailer-frame-wrap') || document.getElementById('trailer-iframe-wrap');
        if (!wrapEl) {
            return;
        }
        wrapEl.textContent = '';
        if (!cleanId) {
            var emptyBox = document.createElement('div');
            emptyBox.className = 'trailer-empty-box';
            var emptyCard = document.createElement('div');
            emptyCard.className = 'trailer-empty-card';
            var emptyTitle = document.createElement('div');
            emptyTitle.className = 'trailer-empty-title';
            emptyTitle.textContent = 'Official Trailer Not Found';
            var emptyDesc = document.createElement('div');
            emptyDesc.className = 'trailer-empty-desc';
            emptyDesc.appendChild(document.createTextNode('No embeddable trailer matched "' + String(activeTrailerSearchQuery || itemTitle || '') + '". Press '));
            var greenHint = document.createElement('b');
            greenHint.textContent = 'GREEN';
            emptyDesc.appendChild(greenHint);
            emptyDesc.appendChild(document.createTextNode(' to search directly in the Native Samsung YouTube TV App, or '));
            var backHint = document.createElement('b');
            backHint.textContent = 'BACK';
            emptyDesc.appendChild(backHint);
            emptyDesc.appendChild(document.createTextNode(' to close.'));
            emptyCard.appendChild(emptyTitle);
            emptyCard.appendChild(emptyDesc);
            emptyBox.appendChild(emptyCard);
            wrapEl.appendChild(emptyBox);
            return;
        }
        var altIds = [];
        for (var i = 0; i < candidates.length; i++) {
            var cId = extractYoutubeTrailerId(candidates[i]);
            if (cId && cId !== cleanId && altIds.indexOf(cId) === -1) {
                altIds.push(cId);
            }
        }
        var isGlassUi = Boolean(typeof document !== 'undefined' && document.body && document.body.classList && document.body.classList.contains('ui-liquid-glass'));
        var embedSrc = '';
        if (api && api.proxyUrl && isLocalProxyReachable) {
            embedSrc = api.proxyUrl + '/trailer-embed?v=' + encodeURIComponent(cleanId) +
                (altIds.length > 0 ? ('&alts=' + encodeURIComponent(altIds.join(','))) : '') +
                (activeTrailerSearchQuery ? ('&q=' + encodeURIComponent(activeTrailerSearchQuery)) : '') +
                (isGlassUi ? '&ui=glass' : '') +
                '&title=' + encodeURIComponent(String(itemTitle || 'Official Trailer'));
        } else {
            embedSrc = 'https://www.youtube.com/embed/' + encodeURIComponent(cleanId) +
                '?autoplay=1&rel=0&modestbranding=1&playsinline=1&fs=0';
        }
        var frameEl = document.createElement('iframe');
        frameEl.setAttribute('tabindex', '-1');
        frameEl.setAttribute('allowtransparency', 'true');
        frameEl.src = embedSrc;
        frameEl.title = String(itemTitle || 'Official Trailer');
        frameEl.style.cssText = 'border:0;width:100%;height:100%;display:block;background:transparent !important;overflow:hidden;';
        frameEl.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
        frameEl.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        wrapEl.appendChild(frameEl);
        if (typeof trailerModalOpen !== 'undefined' && trailerModalOpen && typeof syncTrailerPunchThroughCutout === 'function') {
            syncTrailerPunchThroughCutout();
        }
    }

    function resolveYoutubeTrailerIdForItem(item) {
        if (!item) {
            activeTrailerSearchQuery = '';
            return Promise.resolve({ videoId: '', candidates: [] });
        }
        var spec = buildTrailerSearchSpec(item);
        var targetItem = spec.targetItem || item;
        activeTrailerSearchQuery = spec.query;

        var directId = extractYoutubeTrailerId(targetItem.youtube_trailer || targetItem.trailer || item.youtube_trailer || item.trailer || '');
        if (directId) {
            return Promise.resolve({ videoId: directId, candidates: [directId] });
        }
        var cacheKey = (targetItem.isSeries ? 'ser_' : 'vod_') + String(targetItem.id);
        if (vodExtendedMetaCache[cacheKey] && vodExtendedMetaCache[cacheKey].youtube_trailer) {
            var cachedId = extractYoutubeTrailerId(vodExtendedMetaCache[cacheKey].youtube_trailer);
            if (cachedId) {
                targetItem.youtube_trailer = cachedId;
                return Promise.resolve({ videoId: cachedId, candidates: [cachedId] });
            }
        }

        var xtreamLookupPromise = Promise.resolve('');
        if (api.getProviderType() === 'xtream' && (targetItem.isVod || targetItem.isSeries) && !targetItem.isSeason && !targetItem.isEpisode) {
            var rawId = targetItem.xtreamSeriesId || targetItem.xtreamStreamId || String(targetItem.id).replace(/^(?:xt_vod_|xt_ser_|xc_vod_|xc_ser_)/, '');
            var act = targetItem.isSeries ? 'get_series_info' : 'get_vod_info';
            var paramObj = targetItem.isSeries ? { series_id: rawId } : { vod_id: rawId };
            xtreamLookupPromise = api.xtreamRequest(act, paramObj).then(function(res) {
                var info = (res && res.info) ? res.info : {};
                var found = extractYoutubeTrailerId(info.youtube_trailer || (res && res.movie_data && res.movie_data.youtube_trailer) || '');
                if (found) {
                    targetItem.youtube_trailer = found;
                }
                return found;
            }).catch(function() {
                return '';
            });
        }
        return xtreamLookupPromise.then(function(xtId) {
            if (xtId) {
                return { videoId: xtId, candidates: [xtId] };
            }
            var searchUrl = api.proxyUrl + '/trailer-search?q=' + encodeURIComponent(spec.query) +
                '&type=' + encodeURIComponent(spec.isSeries ? 'series' : 'movie') +
                (spec.year ? ('&year=' + encodeURIComponent(spec.year)) : '');
            return proxyFetch(searchUrl, { method: 'GET' })
                .then(function(r) { return r.json(); })
                .then(function(d) {
                    var searchedId = extractYoutubeTrailerId(d && d.videoId);
                    var rawCands = (d && Array.isArray(d.candidates)) ? d.candidates : [];
                    var validCands = [];
                    for (var ci = 0; ci < rawCands.length; ci++) {
                        var cid = extractYoutubeTrailerId(rawCands[ci]);
                        if (cid && validCands.indexOf(cid) === -1) {
                            validCands.push(cid);
                        }
                    }
                    if (searchedId) {
                        targetItem.youtube_trailer = searchedId;
                        if (validCands.indexOf(searchedId) === -1) {
                            validCands.unshift(searchedId);
                        }
                        return { videoId: searchedId, candidates: validCands };
                    }
                    return { videoId: '', candidates: [] };
                })
                .catch(function() {
                    return { videoId: '', candidates: [] };
                });
        });
    }

    function syncTrailerPunchThroughCutout() {
        var modalEl = document.getElementById('trailer-modal');
        var wrapEl = document.getElementById('trailer-frame-wrap') || document.getElementById('trailer-iframe-wrap');
        var uiEl = document.getElementById('ui-overlay');
        if (!modalEl || !wrapEl) {
            return;
        }
        var dimEl = document.getElementById('trailer-dim-overlay');
        if (!dimEl) {
            dimEl = document.createElement('div');
            dimEl.id = 'trailer-dim-overlay';
            dimEl.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;z-index:0;pointer-events:none;';
            var mkStrip = function(sid) {
                var st = document.createElement('div');
                st.id = sid;
                st.className = 'trailer-dim-strip';
                st.style.cssText = 'position:absolute;background:rgba(0,0,0,0.78);pointer-events:none;';
                dimEl.appendChild(st);
                return st;
            };
            mkStrip('trailer-dim-top');
            mkStrip('trailer-dim-bottom');
            mkStrip('trailer-dim-left');
            mkStrip('trailer-dim-right');
            modalEl.insertBefore(dimEl, modalEl.firstChild);
        }
        dimEl.style.clipPath = '';
        dimEl.style.webkitClipPath = '';

        var r = wrapEl.getBoundingClientRect();
        var bl = 16;
        var br = 16;
        var bt = 0;
        var bb = 0;
        if (window.getComputedStyle) {
            try {
                var cs = window.getComputedStyle(wrapEl);
                bl = parseFloat(cs.borderLeftWidth) || 0;
                br = parseFloat(cs.borderRightWidth) || 0;
                bt = parseFloat(cs.borderTopWidth) || 0;
                bb = parseFloat(cs.borderBottomWidth) || 0;
            } catch (eCs) {}
        }
        var W = Math.max(1920, window.innerWidth || 1920);
        var H = Math.max(1080, window.innerHeight || 1080);
        var L = Math.max(0, Math.round(r.left + bl));
        var T = Math.max(0, Math.round(r.top + bt));
        var R = Math.min(W, Math.round(r.right - br));
        var B = Math.min(H, Math.round(r.bottom - bb));
        if (R > L && B > T) {
            var holePoly = 'polygon(0px 0px, ' + W + 'px 0px, ' + W + 'px ' + H + 'px, 0px ' + H + 'px, 0px ' + T + 'px, ' +
                L + 'px ' + T + 'px, ' + L + 'px ' + B + 'px, ' + R + 'px ' + B + 'px, ' +
                R + 'px ' + T + 'px, ' + L + 'px ' + T + 'px, 0px ' + T + 'px)';
            if (uiEl) {
                uiEl.style.clipPath = holePoly;
                uiEl.style.webkitClipPath = holePoly;
            }
            var vodDetEl = document.getElementById('vod-details-modal');
            if (vodDetEl) {
                vodDetEl.style.clipPath = holePoly;
                vodDetEl.style.webkitClipPath = holePoly;
            }
            var topEl = document.getElementById('trailer-dim-top');
            var botEl = document.getElementById('trailer-dim-bottom');
            var leftEl = document.getElementById('trailer-dim-left');
            var rightEl = document.getElementById('trailer-dim-right');
            if (topEl && botEl && leftEl && rightEl) {
                topEl.style.left = '0px';
                topEl.style.top = '0px';
                topEl.style.width = W + 'px';
                topEl.style.height = T + 'px';

                botEl.style.left = '0px';
                botEl.style.top = B + 'px';
                botEl.style.width = W + 'px';
                botEl.style.height = Math.max(0, H - B) + 'px';

                leftEl.style.left = '0px';
                leftEl.style.top = T + 'px';
                leftEl.style.width = L + 'px';
                leftEl.style.height = (B - T) + 'px';

                rightEl.style.left = R + 'px';
                rightEl.style.top = T + 'px';
                rightEl.style.width = Math.max(0, W - R) + 'px';
                rightEl.style.height = (B - T) + 'px';
            }
            dimEl.style.display = 'block';
        }
    }

    function clearTrailerPunchThroughCutout() {
        var uiEl = document.getElementById('ui-overlay');
        if (uiEl) {
            uiEl.style.clipPath = '';
            uiEl.style.webkitClipPath = '';
        }
        var vodDetEl = document.getElementById('vod-details-modal');
        if (vodDetEl) {
            vodDetEl.style.clipPath = '';
            vodDetEl.style.webkitClipPath = '';
        }
        var dimEl = document.getElementById('trailer-dim-overlay');
        if (dimEl) {
            dimEl.style.clipPath = '';
            dimEl.style.webkitClipPath = '';
            dimEl.style.display = 'none';
        }
    }

    function openTrailerModalForSelected() {
        var item = (typeof vodDetailsModalOpen !== 'undefined' && vodDetailsModalOpen && typeof vodDetailsItem !== 'undefined' && vodDetailsItem)
            ? vodDetailsItem
            : ((isPosterGridActive() && lockedPreviewItem) ? lockedPreviewItem : (currentItems[itemIdx] || currentPlayingItem));
        if (!item) {
            showToast('Select a movie or series first');
            return;
        }
        ensureTrailerIframeMessageBridge();
        var spec = buildTrailerSearchSpec(item);
        var displayTitle = spec.cleanTitle || (spec.targetItem && spec.targetItem.name) || item.name || 'Preview';
        activeTrailerSearchQuery = spec.query;
        activeTrailerYoutubeId = '';
        activeTrailerCandidates = [];
        activeTrailerResolvePromise = null;

        var modalEl = document.getElementById('trailer-modal');
        var titleEl = document.getElementById('trailer-modal-title') || document.getElementById('trailer-title');
        var wrapEl = document.getElementById('trailer-frame-wrap') || document.getElementById('trailer-iframe-wrap');
        var btnNativeEl = document.getElementById('btn-trailer-native');
        var btnCloseEl = document.getElementById('btn-trailer-close');
        if (titleEl) {
            setUiButtonLabel(titleEl, 'Official Trailer — ' + displayTitle);
        }
        if (btnNativeEl) {
            btnNativeEl.onclick = function(ev) {
                ev.stopPropagation();
                trailerFocusedBtnIdx = 0;
                updateTrailerModalFocus();
                launchNativeSamsungYouTubeApp(activeTrailerYoutubeId, activeTrailerSearchQuery);
            };
        }
        if (btnCloseEl) {
            btnCloseEl.onclick = function(ev) {
                ev.stopPropagation();
                closeTrailerModal();
            };
        }
        if (activePlaybackBackend !== 'none' || avplaySessionOpened || shakaInstance) {
            stopPlayback();
        }
        trailerFocusedBtnIdx = 1;
        updateTrailerModalFocus();
        if (document.body && document.body.classList) {
            document.body.classList.add('trailer-open');
        }
        if (modalEl) {
            modalEl.style.display = '';
            modalEl.classList.add('visible');
        }
        trailerModalOpen = true;
        syncTrailerPunchThroughCutout();
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(function() {
                if (trailerModalOpen) {
                    syncTrailerPunchThroughCutout();
                }
            });
        }

        var targetItem = spec.targetItem || item;
        var immediateId = extractYoutubeTrailerId(targetItem.youtube_trailer || targetItem.trailer || item.youtube_trailer || item.trailer || '');
        if (immediateId) {
            renderTrailerIframeIntoModal({ videoId: immediateId, candidates: [immediateId] }, displayTitle);
            return;
        }
        if (wrapEl) {
            wrapEl.innerHTML = '<div class="trailer-loading-box"><div class="trailer-loading-card">🎬 Searching Official Trailer for ' + String(displayTitle || '').replace(/</g, '&lt;') + '...</div></div>';
        }
        var resolveProm = resolveYoutubeTrailerIdForItem(item);
        activeTrailerResolvePromise = resolveProm;
        resolveProm.then(function(resolved) {
            if (activeTrailerResolvePromise === resolveProm) {
                activeTrailerResolvePromise = null;
            }
            if (!trailerModalOpen) {
                return;
            }
            renderTrailerIframeIntoModal(resolved, displayTitle);
        });
    }

    function closeTrailerModal() {
        trailerModalOpen = false;
        activeTrailerYoutubeId = '';
        activeTrailerCandidates = [];
        activeTrailerResolvePromise = null;
        clearTrailerPunchThroughCutout();
        if (document.body && document.body.classList) {
            document.body.classList.remove('trailer-open');
        }
        var modalEl = document.getElementById('trailer-modal');
        var wrapEl = document.getElementById('trailer-frame-wrap') || document.getElementById('trailer-iframe-wrap');
        if (wrapEl) {
            wrapEl.innerHTML = '';
        }
        if (modalEl) {
            modalEl.classList.remove('visible');
            modalEl.style.display = '';
        }
    }

    function buildSamsungYouTubeDeepLinkSpec(ytId, fallbackQuery) {
        var cleanId = extractYoutubeTrailerId(ytId);
        var query = String(fallbackQuery || activeTrailerSearchQuery || 'official trailer').trim() || 'official trailer';
        var tvWatchUrl = cleanId ?
            ('https://www.youtube.com/tv?v=' + cleanId) :
            ('https://www.youtube.com/tv#/search?q=' + encodeURIComponent(query));
        var desktopWatchUrl = cleanId ?
            ('https://www.youtube.com/watch?v=' + cleanId) :
            ('https://www.youtube.com/results?search_query=' + encodeURIComponent(query));
        var extraEntries = [
            { key: 'PAYLOAD', values: [JSON.stringify({ values: tvWatchUrl })] },
            { key: 'url', values: [tvWatchUrl] }
        ];
        if (cleanId) {
            extraEntries.push({ key: 'in_app_dial', values: ['v=' + cleanId] });
            extraEntries.push({ key: 'v', values: [cleanId] });
            extraEntries.push({ key: 'video_id', values: [cleanId] });
            extraEntries.push({ key: 'content_id', values: [cleanId] });
        }
        return {
            cleanId: cleanId,
            query: query,
            tvWatchUrl: tvWatchUrl,
            desktopWatchUrl: desktopWatchUrl,
            appIds: ['9Ur5IzDKqV.TizenYouTube', '111299001912', 'com.samsung.tv.cobalt-yt', 'com.samsung.tv.cobalt.youtube', 'org.tizen.youtube'],
            extraEntries: extraEntries
        };
    }

    function executeSamsungYouTubeAppLaunch(ytId, fallbackQuery) {
        var spec = buildSamsungYouTubeDeepLinkSpec(ytId || activeTrailerYoutubeId, fallbackQuery);
        var cleanId = spec.cleanId;
        var hasTizenApp = (typeof tizen !== 'undefined' && tizen.application && typeof tizen.application.launchAppControl === 'function');

        var launchViaTizenAppControl = function() {
            try {
                if (hasTizenApp) {
                    var appData = [];
                    if (typeof tizen.ApplicationControlData === 'function') {
                        for (var ei = 0; ei < spec.extraEntries.length; ei++) {
                            try {
                                appData.push(new tizen.ApplicationControlData(spec.extraEntries[ei].key, spec.extraEntries[ei].values));
                            } catch (eData) {}
                        }
                    }
                    var appDataOrNull = appData.length > 0 ? appData : null;
                    var appCtrlWithTvUri = new tizen.ApplicationControl(
                        'http://tizen.org/appcontrol/operation/view',
                        spec.tvWatchUrl,
                        null,
                        null,
                        appDataOrNull
                    );
                    var appCtrlWithNullUri = new tizen.ApplicationControl(
                        'http://tizen.org/appcontrol/operation/view',
                        null,
                        null,
                        null,
                        appDataOrNull
                    );
                    var appCtrlBrowser = new tizen.ApplicationControl(
                        'http://tizen.org/appcontrol/operation/view',
                        spec.desktopWatchUrl,
                        null,
                        null,
                        null
                    );

                    var ytAppIds = spec.appIds;
                    var attempts = [];
                    for (var i1 = 0; i1 < ytAppIds.length; i1++) {
                        attempts.push({ mode: 'appControl', ctrl: appCtrlWithTvUri, appId: ytAppIds[i1] });
                    }
                    for (var i2 = 0; i2 < ytAppIds.length; i2++) {
                        attempts.push({ mode: 'appControl', ctrl: appCtrlWithNullUri, appId: ytAppIds[i2] });
                    }
                    if (typeof tizen.application.launch === 'function') {
                        for (var i3 = 0; i3 < ytAppIds.length; i3++) {
                            attempts.push({ mode: 'launch', appId: ytAppIds[i3] });
                        }
                    }
                    attempts.push({ mode: 'browserFallback', ctrl: appCtrlBrowser, appId: null });

                    var attemptIdx = 0;
                    var onLaunchSuccess = function(mode) {
                        youtubeNativeLaunchInFlight = false;
                        if (trailerModalOpen) {
                            closeTrailerModal();
                        }
                        if (mode === 'browserFallback') {
                            showToast('🚀 Opened YouTube Trailer in TV Browser');
                        } else {
                            showToast(cleanId ? '🚀 Launched Native Samsung YouTube App' : '🚀 Launched YouTube TV App');
                        }
                    };
                    var tryNextAttempt = function() {
                        if (attemptIdx >= attempts.length) {
                            youtubeNativeLaunchInFlight = false;
                            showToast(cleanId ? ('📺 Playing Trailer in Built-In Player (' + cleanId + ')') : '📺 YouTube TV App unavailable');
                            return;
                        }
                        var step = attempts[attemptIdx++];
                        try {
                            if (step.mode === 'launch') {
                                tizen.application.launch(step.appId, function() {
                                    onLaunchSuccess('launch');
                                }, function() {
                                    tryNextAttempt();
                                });
                            } else {
                                tizen.application.launchAppControl(step.ctrl, step.appId, function() {
                                    onLaunchSuccess(step.mode);
                                }, function() {
                                    tryNextAttempt();
                                });
                            }
                        } catch (eAttempt) {
                            tryNextAttempt();
                        }
                    };
                    tryNextAttempt();
                    return;
                }
            } catch (eYt) {}
            youtubeNativeLaunchInFlight = false;
            showToast(cleanId ? ('📺 Native Samsung YouTube App Launch: v=' + cleanId) : ('🔍 YouTube Search: ' + spec.query));
        };

        // On Samsung Tizen TVs, try local DIAL (POST :8080/ws/apps/YouTube with v=<videoId>) first so Cobalt YouTube autoplays the exact trailer video instead of landing on the Home screen.
        if (hasTizenApp && cleanId && api && api.proxyUrl && isLocalProxyReachable) {
            var dialUrl = api.proxyUrl + '/launch-youtube-dial?v=' + encodeURIComponent(cleanId);
            var dialDone = false;
            var dialGuardTimer = setTimeout(function() {
                if (!dialDone) {
                    dialDone = true;
                    launchViaTizenAppControl();
                }
            }, 800);
            proxyFetch(dialUrl, { method: 'GET' })
                .then(function(r) { return r.json(); })
                .then(function(d) {
                    if (dialDone) {
                        return;
                    }
                    dialDone = true;
                    clearTimeout(dialGuardTimer);
                    if (d && d.ok) {
                        youtubeNativeLaunchInFlight = false;
                        if (trailerModalOpen) {
                            closeTrailerModal();
                        }
                        showToast('🚀 Playing Trailer in Samsung YouTube App');
                    } else {
                        launchViaTizenAppControl();
                    }
                })
                .catch(function() {
                    if (dialDone) {
                        return;
                    }
                    dialDone = true;
                    clearTimeout(dialGuardTimer);
                    launchViaTizenAppControl();
                });
            return;
        }

        launchViaTizenAppControl();
    }

    function launchNativeSamsungYouTubeApp(ytId, fallbackQuery) {
        if (youtubeNativeLaunchInFlight) {
            return;
        }
        youtubeNativeLaunchInFlight = true;
        setTimeout(function() { youtubeNativeLaunchInFlight = false; }, 2200);

        var immediateId = extractYoutubeTrailerId(ytId) || activeTrailerYoutubeId;
        if (immediateId || !activeTrailerResolvePromise) {
            executeSamsungYouTubeAppLaunch(immediateId, fallbackQuery);
            return;
        }
        var pendingProm = activeTrailerResolvePromise;
        var resolvedDone = false;
        var waitTimer = setTimeout(function() {
            if (!resolvedDone) {
                resolvedDone = true;
                executeSamsungYouTubeAppLaunch(activeTrailerYoutubeId, fallbackQuery);
            }
        }, 1500);
        Promise.resolve(pendingProm).then(function(res) {
            if (resolvedDone) {
                return;
            }
            resolvedDone = true;
            clearTimeout(waitTimer);
            var foundId = (res && typeof res === 'object') ? res.videoId : res;
            executeSamsungYouTubeAppLaunch(foundId || activeTrailerYoutubeId, fallbackQuery);
        }).catch(function() {
            if (resolvedDone) {
                return;
            }
            resolvedDone = true;
            clearTimeout(waitTimer);
            executeSamsungYouTubeAppLaunch(activeTrailerYoutubeId, fallbackQuery);
        });
    }

    function isValidRuntimeStr(val) {
        if (val === null || val === undefined) {
            return false;
        }
        var s = String(val).trim();
        if (!s) {
            return false;
        }
        if (/^(?:0+|0+[:.]0+(?:[:.]0+)?|0+\s*(?:m|min|mins|minutes|sec|s|h|hr|hrs)|n\/a|null|none|undefined)$/i.test(s)) {
            return false;
        }
        return true;
    }

    function formatRuntimeDisplay(val) {
        if (!isValidRuntimeStr(val)) {
            return '';
        }
        var s = String(val).trim();
        if (/^\d{1,3}$/.test(s)) {
            return s + ' min';
        }
        return s;
    }

    var vodMetaDebounceTimer = null;
    function fetchExtendedVodOrSeriesMeta(item) {
        if (vodMetaDebounceTimer) {
            clearTimeout(vodMetaDebounceTimer);
            vodMetaDebounceTimer = null;
        }
        if (!item || (!item.isVod && !item.isSeries) || item.isSeason || item.isEpisode) {
            return;
        }
        var cacheKey = (item.isSeries ? 'ser_' : 'vod_') + String(item.id);
        if (vodExtendedMetaCache[cacheKey]) {
            var cached = vodExtendedMetaCache[cacheKey];
            item.rating = cached.rating || item.rating;
            item.runtime = isValidRuntimeStr(cached.runtime) ? formatRuntimeDisplay(cached.runtime) : (isValidRuntimeStr(item.runtime) ? formatRuntimeDisplay(item.runtime) : '');
            item.genre = cached.genre || item.genre;
            item.director = cached.director || item.director;
            item.cast = cached.cast || item.cast;
            item.desc = cached.desc || item.desc;
            item.youtube_trailer = extractYoutubeTrailerId(cached.youtube_trailer) || extractYoutubeTrailerId(item.youtube_trailer);
            if (cached._xtreamProbeInfo && !item._xtreamProbeInfo) {
                item._xtreamProbeInfo = cached._xtreamProbeInfo;
            }
            return;
        }
        if (api.getProviderType() === 'xtream') {
            vodMetaDebounceTimer = setTimeout(function() {
                vodMetaDebounceTimer = null;
                var activePrevItem = isPosterGridNavActive() ? lockedPreviewItem : currentItems[itemIdx];
                if (!activePrevItem || String(activePrevItem.id) !== String(item.id)) {
                    return;
                }
                var rawId = item.xtreamSeriesId || item.xtreamStreamId || String(item.id).replace(/^(?:xt_vod_|xt_ser_|xc_vod_|xc_ser_)/, '');
                var act = item.isSeries ? 'get_series_info' : 'get_vod_info';
                var paramObj = item.isSeries ? { series_id: rawId } : { vod_id: rawId };
                api.xtreamRequest(act, paramObj).then(function(res) {
                    var info = (res && res.info) ? res.info : {};
                    var cleanYtId = extractYoutubeTrailerId(info.youtube_trailer || (res && res.movie_data && res.movie_data.youtube_trailer) || item.youtube_trailer || '');
                    var resolvedRuntime = isValidRuntimeStr(info.duration) ? formatRuntimeDisplay(info.duration) :
                        (isValidRuntimeStr(info.episode_run_time) ? formatRuntimeDisplay(info.episode_run_time) :
                        (isValidRuntimeStr(item.runtime) ? formatRuntimeDisplay(item.runtime) : ''));
                    var probeInfoPayload = (!item.isSeries && info && (info.audio || info.subtitle || info.subtitles)) ? info : null;
                    if (item.isSeries && res && res.episodes && typeof res.episodes === 'object') {
                        var epSKeys = Object.keys(res.episodes);
                        for (var sk = 0; sk < epSKeys.length; sk++) {
                            var epArr = res.episodes[epSKeys[sk]];
                            if (Array.isArray(epArr) && epArr.length > 0 && epArr[0] && epArr[0].info) {
                                var epInf = epArr[0].info;
                                if (!probeInfoPayload && (epInf.audio || epInf.subtitle || epInf.subtitles)) {
                                    probeInfoPayload = epInf;
                                }
                                if (!resolvedRuntime) {
                                    if (isValidRuntimeStr(epInf.duration)) {
                                        resolvedRuntime = String(epInf.duration).trim();
                                    } else if (Number(epInf.duration_secs) >= 60) {
                                        resolvedRuntime = Math.round(Number(epInf.duration_secs) / 60) + ' min';
                                    }
                                }
                                if (resolvedRuntime && probeInfoPayload) {
                                    break;
                                }
                            }
                        }
                    }
                    var enriched = {
                        rating: info.rating || info.rating_5based || item.rating || '',
                        runtime: resolvedRuntime,
                        genre: info.genre || item.genre || '',
                        director: info.director || item.director || '',
                        cast: info.cast || info.actors || item.cast || '',
                        desc: info.plot || info.description || item.desc || '',
                        youtube_trailer: cleanYtId,
                        _xtreamProbeInfo: probeInfoPayload
                    };
                    vodExtendedMetaCache[cacheKey] = enriched;
                    item.rating = enriched.rating;
                    item.runtime = enriched.runtime;
                    item.genre = enriched.genre;
                    item.director = enriched.director;
                    item.cast = enriched.cast;
                    item.desc = enriched.desc;
                    item.youtube_trailer = enriched.youtube_trailer;
                    if (probeInfoPayload) {
                        item._xtreamProbeInfo = probeInfoPayload;
                    }
                    var curActivePrev = isPosterGridNavActive() ? lockedPreviewItem : currentItems[itemIdx];
                    if (curActivePrev && String(curActivePrev.id) === String(item.id)) {
                        updatePreviewPanel(false, true);
                    }
                    if (typeof enrichVodOrSeriesFromTmdb === 'function') {
                        enrichVodOrSeriesFromTmdb(item, cacheKey);
                    }
                }).catch(function() {
                    if (typeof enrichVodOrSeriesFromTmdb === 'function') {
                        enrichVodOrSeriesFromTmdb(item, cacheKey);
                    }
                });
            }, 380);
        } else if (typeof enrichVodOrSeriesFromTmdb === 'function') {
            vodMetaDebounceTimer = setTimeout(function() {
                vodMetaDebounceTimer = null;
                enrichVodOrSeriesFromTmdb(item, cacheKey);
            }, 380);
        }
    }

    function canElementScrollVertically(el) {
        if (!el) {
            return false;
        }
        return (Number(el.scrollHeight) || 0) > ((Number(el.clientHeight) || 0) + 4);
    }

    function stepVerticalElementScroll(el, deltaPx) {
        if (!el) {
            return { scrolled: false, atTop: true, atBottom: true, scrollTop: 0, maxScroll: 0 };
        }
        var maxScroll = Math.max(0, (Number(el.scrollHeight) || 0) - (Number(el.clientHeight) || 0));
        if (maxScroll <= 4) {
            return { scrolled: false, atTop: true, atBottom: true, scrollTop: 0, maxScroll: 0 };
        }
        var prevTop = Math.max(0, Math.min(maxScroll, Number(el.scrollTop) || 0));
        var nextTop = Math.max(0, Math.min(maxScroll, prevTop + (Number(deltaPx) || 0)));
        el.scrollTop = nextTop;
        return {
            scrolled: nextTop !== prevTop,
            atTop: nextTop <= 1,
            atBottom: nextTop >= (maxScroll - 2),
            scrollTop: nextTop,
            maxScroll: maxScroll
        };
    }

    var lastDescScrollCanScroll = null;
    var lastDescScrollHintText = null;
    var lastDescScrollHintVis = null;
    function syncPreviewDescScrollState(resetScroll, forceMeasure) {
        if (!previewDescEl) {
            return;
        }
        if (resetScroll) {
            previewDescEl.scrollTop = 0;
        }
        if (resetScroll || forceMeasure || lastDescScrollCanScroll === null) {
            lastDescScrollCanScroll = canElementScrollVertically(previewDescEl);
        }
        var canScroll = Boolean(lastDescScrollCanScroll);
        if (previewDescHintEl) {
            var nextText = '';
            var nextVis = false;
            if (canScroll) {
                nextVis = true;
                if (activeCol === 'info' && infoFocusZone === 'desc') {
                    nextText = tr('synopsis_scrolling_hint', null, '▲▼ Scrolling Synopsis • OK / DOWN: Actions');
                } else {
                    nextText = tr('synopsis_scroll_hint', null, '▼ Scroll Synopsis');
                }
            }
            if (nextText !== lastDescScrollHintText) {
                lastDescScrollHintText = nextText;
                previewDescHintEl.textContent = nextText;
            }
            if (nextVis !== lastDescScrollHintVis) {
                lastDescScrollHintVis = nextVis;
                if (nextVis) {
                    previewDescHintEl.classList.add('visible');
                } else {
                    previewDescHintEl.classList.remove('visible');
                }
            }
        }
    }

    function getSynopsisScrollDebugState() {
        return {
            activeCol: activeCol,
            infoFocusZone: infoFocusZone,
            infoActionIdx: infoActionIdx,
            scrollTop: previewDescEl ? (Number(previewDescEl.scrollTop) || 0) : 0,
            scrollHeight: previewDescEl ? (Number(previewDescEl.scrollHeight) || 0) : 0,
            clientHeight: previewDescEl ? (Number(previewDescEl.clientHeight) || 0) : 0,
            canScroll: canElementScrollVertically(previewDescEl),
            hintVisible: Boolean(previewDescHintEl && previewDescHintEl.classList && previewDescHintEl.classList.contains('visible'))
        };
    }

    var lastPreviewDiscoverySig = '';
    function renderPreviewDiscoveryChips(item) {
        if (!previewDiscoveryChipsEl) {
            discoveryChipButtons = [];
            return;
        }
        var tags = item ? extractDiscoveryTagsForItem(item) : [];
        var activeKey = (activeDiscoveryFilter && activeDiscoveryFilter.query)
            ? (activeDiscoveryFilter.type + ':' + activeDiscoveryFilter.query.toLowerCase())
            : '';
        var sigParts = [activeKey];
        for (var s = 0; s < tags.length; s++) {
            sigParts.push(tags[s].type + ':' + tags[s].query);
        }
        var nextSig = sigParts.join('|');
        if (nextSig === lastPreviewDiscoverySig && discoveryChipButtons.length === tags.length) {
            return;
        }
        lastPreviewDiscoverySig = nextSig;
        previewDiscoveryChipsEl.innerHTML = '';
        discoveryChipButtons = [];
        if (tags.length === 0) {
            previewDiscoveryChipsEl.classList.remove('visible');
            if (infoFocusZone === 'chips') {
                infoFocusZone = quickActionButtons.length > 0 ? 'actions' : 'desc';
            }
            return;
        }
        var frag = document.createDocumentFragment ? document.createDocumentFragment() : null;
        for (var i = 0; i < tags.length; i++) {
            (function(tagObj, idx) {
                var btn = document.createElement('button');
                btn.type = 'button';
                var isAct = activeKey && activeKey === (tagObj.type + ':' + tagObj.query.toLowerCase());
                btn.className = 'discovery-chip chip-' + tagObj.type + (isAct ? ' active-chip' : '');
                btn.textContent = tagObj.label;
                btn.setAttribute('data-disc-type', tagObj.type);
                btn.setAttribute('data-disc-query', tagObj.query);
                btn.setAttribute('aria-label', 'Filter by ' + tagObj.type + ' ' + tagObj.query);
                btn.onclick = function(ev) {
                    if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                    applyMetadataDiscoveryFilter(tagObj.type, tagObj.query);
                };
                discoveryChipButtons.push(btn);
                if (frag) {
                    frag.appendChild(btn);
                } else {
                    previewDiscoveryChipsEl.appendChild(btn);
                }
            })(tags[i], i);
        }
        if (frag) {
            previewDiscoveryChipsEl.appendChild(frag);
        }
        previewDiscoveryChipsEl.classList.add('visible');
        if (infoChipIdx >= discoveryChipButtons.length) {
            infoChipIdx = Math.max(0, discoveryChipButtons.length - 1);
        }
        updateInfoActionsFocus();
    }

    var lastPreviewBackdropUrl = '';
    function applyPreviewBackdropArtwork(backdropUrl) {
        if (!lastPreviewBackdropUrl && !backdropUrl) {
            return;
        }
        lastPreviewBackdropUrl = '';
        var colInfo = document.getElementById('col-info');
        if (colInfo && colInfo.style && colInfo.style.backgroundImage) {
            colInfo.style.backgroundImage = '';
            colInfo.style.backgroundSize = '';
            colInfo.style.backgroundPosition = '';
        }
    }

    function syncVodBrowseBodyClass() {
        if (typeof document === 'undefined' || !document.body || !document.body.classList) {
            return;
        }
        var activeContentMode = (typeof getActiveContentModeId === 'function') ? getActiveContentModeId() : '';
        var isVodBrowse = Boolean(activeContentMode === 'vod' || activeContentMode === 'series');
        document.body.classList.toggle('vod-browse-mode', isVodBrowse);
        if (typeof syncCinemaGridLayout === 'function') {
            syncCinemaGridLayout();
        }
    }

    function updatePreviewPanel(forceFromSelection, skipTrackProbe) {
        if (typeof syncVodBrowseBodyClass === 'function') {
            syncVodBrowseBodyClass();
        }
        ensureQuickActionBar();
        syncQuickActionVisibility();
        if (previewEpgTimeout) {
            clearTimeout(previewEpgTimeout);
            previewEpgTimeout = null;
        }
        if (previewDebounceTimer) {
            clearTimeout(previewDebounceTimer);
            previewDebounceTimer = null;
        }
        // v2.1.0 Click-to-Load Details & EPG (lockedPreviewItem) in 3x3 Poster Grid Mode
        var inPosterGrid = isPosterGridNavActive();
        var item = currentItems[itemIdx];
        if (inPosterGrid && !forceFromSelection) {
            item = lockedPreviewItem || null;
        } else if (item) {
            lockedPreviewItem = item;
        }
        if (!item) {
            lastPreviewDescItemId = '';
            applyPreviewBackdropArtwork('');
            if (infoFocusZone === 'desc' || infoFocusZone === 'chips') {
                infoFocusZone = 'actions';
                if (previewDescEl) {
                    previewDescEl.classList.remove('desc-focused');
                }
            }
            renderPreviewDiscoveryChips(null);
            setPreviewEpgProgress(0, false);
            renderPreviewUpNextCard([], null);
            schedulePreviewPosterLoad('', '');
            if (inPosterGrid && currentItems.length > 0) {
                if (previewTitleEl) {
                    previewTitleEl.textContent = 'Select a poster';
                }
                if (previewMetaEl) {
                    lastPreviewMetaSig = '';
                    previewMetaEl.textContent = 'Press OK or click any poster';
                }
                if (previewDescEl) {
                    previewDescEl.textContent = 'Synopsis, rating, cast, and trailer load only when you click or press OK on a poster.';
                }
            } else {
                if (previewTitleEl) {
                    previewTitleEl.textContent = tr('select_item', null, 'Select an item');
                }
                if (previewMetaEl) {
                    lastPreviewMetaSig = '';
                    previewMetaEl.textContent = accountInfoText ? ('Account: ' + accountInfoText) : '';
                }
                if (previewDescEl) {
                    previewDescEl.textContent = '';
                }
            }
            syncPreviewDescScrollState(true, true);
            return;
        }
        var nextDescItemKey = String(item.id !== undefined ? item.id : (item.name || ''));
        var isNewDescItem = nextDescItemKey !== lastPreviewDescItemId;
        lastPreviewDescItemId = nextDescItemKey;
        if (isNewDescItem && (infoFocusZone === 'desc' || infoFocusZone === 'chips')) {
            infoFocusZone = 'actions';
            if (previewDescEl) {
                previewDescEl.classList.remove('desc-focused');
            }
        }
        if (hideLockedPreviewsPref && !window._parentalUnlocked && typeof isAdultContentItem === 'function' && isAdultContentItem(item)) {
            applyPreviewBackdropArtwork('');
            renderPreviewDiscoveryChips(null);
            setPreviewEpgProgress(0, false);
            renderPreviewUpNextCard([], null);
            schedulePreviewPosterLoad('', '');
            if (previewTitleEl) {
                previewTitleEl.textContent = '🔒 ' + tr('locked_preview_title', null, 'Protected Content');
            }
            renderPreviewMetaPills([{ text: '🔒 ' + tr('locked_preview_badge', null, 'Parental Lock Active'), cls: 'gold' }], 0);
            if (previewDescEl) {
                previewDescEl.textContent = tr('locked_preview_desc', null, 'Channel artwork, synopsis, and EPG schedule are hidden until you unlock Parental Controls with your 4-digit PIN.');
            }
            syncPreviewDescScrollState(true, true);
            return;
        }
        if (previewTitleEl) {
            var nextTitleTxt = (isFavItem(item) ? '★ ' : '') + item.name;
            if (previewTitleEl.textContent !== nextTitleTxt) {
                previewTitleEl.textContent = nextTitleTxt;
            }
        }
        if (item.isVod || item.isSeries) {
            setPreviewEpgProgress(0, false);
            renderPreviewUpNextCard([], null);
            fetchExtendedVodOrSeriesMeta(item);
            if (!skipTrackProbe && !item.isSeason) {
                schedulePreviewTrackProbe(item, Boolean(forceFromSelection));
            }
            var typeLabel = item.isSeries ? ('📁 ' + tr('vod_type_series', null, 'TV Series')) : ('🎬 ' + tr('vod_type_movie', null, 'Movie'));
            if (item.isSeason) {
                var epCount = Array.isArray(item.episodes) ? item.episodes.length : 0;
                typeLabel = '📂 ' + (epCount > 0 ? tr('season_episodes_n', { n: epCount }, epCount + ' Episodes') : tr('vod_type_season', null, 'Season'));
            } else if (item.isEpisode) {
                typeLabel = '📺 ' + tr('vod_type_episode', { n: item.seriesNum || '' }, 'Episode ' + (item.seriesNum || '')) + (item.seasonId ? (' • S' + item.seasonId) : '');
            }
            var vodPills = [{ text: typeLabel, cls: 'type' }];
            if (item.year) {
                vodPills.push({ text: '📅 ' + item.year, cls: '' });
            }
            if (item.rating) {
                var rawRatingNum = parseFloat(String(item.rating).replace(',', '.'));
                var displayRating = (!isNaN(rawRatingNum) && isFinite(rawRatingNum) && rawRatingNum > 0) ?
                    rawRatingNum.toFixed(1).replace(/\.0$/, '') :
                    String(item.rating);
                vodPills.push({ text: '★ ' + displayRating + ' IMDb', cls: 'gold' });
            }
            if (isValidRuntimeStr(item.runtime)) {
                vodPills.push({ text: '⏱ ' + formatRuntimeDisplay(item.runtime), cls: '' });
            }
            if (item.genre) {
                vodPills.push({ text: '🎭 ' + item.genre, cls: '' });
            }
            var prevSerProg = (item.isSeason || (item.isSeries && !item.isEpisode)) ? getSeriesOrSeasonProgressSummary(item) : null;
            if (prevSerProg && prevSerProg.total > 0 && (item.isSeason || prevSerProg.watched > 0)) {
                vodPills.push({
                    text: prevSerProg.completed
                        ? ('✓ ' + tr('season_complete_frac', { watched: prevSerProg.watched, total: prevSerProg.total }, 'Complete (' + prevSerProg.watched + '/' + prevSerProg.total + ')'))
                        : ('📺 ' + tr('season_watched_pct', { watched: prevSerProg.watched, total: prevSerProg.total, pct: prevSerProg.pct }, prevSerProg.watched + '/' + prevSerProg.total + ' Watched (' + prevSerProg.pct + '%)')),
                    cls: prevSerProg.completed ? 'watched' : 'resume'
                });
            }
            if (/\b(4K|UHD|2160p)\b/i.test(item.name || '')) {
                vodPills.push({ text: '4K UHD', cls: 'quality' });
            } else if (/\b(FHD|1080p)\b/i.test(item.name || '')) {
                vodPills.push({ text: '1080p', cls: 'quality' });
            }
            if (item.youtube_trailer) {
                vodPills.push({ text: '🎬 ' + tr('qa_trailer', null, 'Trailer'), cls: 'quality' });
            }
            if (!item.isSeason && isItemWatched(item.id)) {
                vodPills.push({ text: '✓ ' + tr('pill_watched', null, 'Watched'), cls: 'watched' });
            }
            var resume = getResumeInfo(item.id);
            var resumePct = 0;
            if (resume) {
                vodPills.push({ text: '▶ ' + tr('pill_resume', null, 'Resume') + ' ' + formatTimeHMS(resume.pos), cls: 'resume' });
                if (resume.dur > 0) {
                    resumePct = Math.round((resume.pos / resume.dur) * 100);
                }
            } else if (prevSerProg && prevSerProg.total > 0 && prevSerProg.watched > 0) {
                resumePct = prevSerProg.pct;
            }
            var bmSec = getVodBookmarkSec(item.id);
            if (bmSec > 0) {
                vodPills.push({ text: '🔖 ' + formatTimeHMS(bmSec), cls: '' });
            }
            var probeKeyPrev = getPrePlaybackProbeKey(item);
            var probedPrev = probeKeyPrev ? previewTrackProbeCache[probeKeyPrev] : null;
            if (probedPrev && probedPrev.status === 'ready') {
                var aLen = Array.isArray(probedPrev.audio) ? probedPrev.audio.length : 0;
                var sLen = Array.isArray(probedPrev.subtitles) ? probedPrev.subtitles.length : 0;
                if (aLen > 0 || sLen > 0) {
                    vodPills.push({ text: '🔊 ' + tr('pill_audio_subs_count', { a: aLen, s: sLen }, aLen + ' Audio • ' + sLen + ' Subs'), cls: 'quality' });
                }
            }
            renderPreviewMetaPills(vodPills, resumePct);
            if (previewDescEl) {
                var creditParts = [];
                if (item.director) {
                    creditParts.push('🎬 ' + tr('pill_director', null, 'Director') + ': ' + item.director);
                }
                if (item.cast) {
                    creditParts.push('👥 ' + tr('pill_cast', null, 'Cast') + ': ' + item.cast);
                }
                var synopsisText = item.desc || tr('pill_no_synopsis', null, 'No synopsis available.');
                var fullDescText = creditParts.length > 0 ? (creditParts.join('\n') + '\n\n' + synopsisText) : synopsisText;
                if (previewDescEl.textContent !== fullDescText) {
                    previewDescEl.textContent = fullDescText;
                }
            }
            syncPreviewDescScrollState(isNewDescItem, true);
            renderPreviewDiscoveryChips(item);
            applyPreviewBackdropArtwork('');
            schedulePreviewPosterLoad(item.poster || item.logo || '', item.id);
            if (typeof vodDetailsModalOpen !== 'undefined' && vodDetailsModalOpen && vodDetailsItem && String(vodDetailsItem.id) === String(item.id) && typeof refreshVodDetailsModal === 'function') {
                refreshVodDetailsModal(false);
            }
            return;
        }
        applyPreviewBackdropArtwork('');
        renderPreviewDiscoveryChips(null);
        var livePills = [{ text: 'CH #' + (item.num || (itemIdx + 1)), cls: 'type' }];
        if (/\b(4K|UHD)\b/i.test(item.name || '')) {
            livePills.push({ text: '4K UHD', cls: 'gold' });
        } else if (/\b(FHD|1080p)\b/i.test(item.name || '')) {
            livePills.push({ text: '1080p FHD', cls: 'quality' });
        } else if (/\bHD\b/i.test(item.name || '')) {
            livePills.push({ text: 'HD', cls: 'quality' });
        }
        if (item.archive) {
            livePills.push({ text: '⏱ Catch-Up Archive', cls: 'watched' });
        }
        renderPreviewMetaPills(livePills, 0);
        schedulePreviewPosterLoad(item.poster || '', item.id);
        var cachedEpg = shortEpgCache[String(item.id)];
        var syncPreviewList = (cachedEpg && (Date.now() - cachedEpg.ts) < 300000) ? cachedEpg.list : null;
        if (!syncPreviewList && api && typeof api.getLoadedXmltvCatalogSync === 'function') {
            var loadedXmlPrev = api.getLoadedXmltvCatalogSync();
            if (loadedXmlPrev) {
                var xmlPrevList = lookupXmltvChannelPrograms(loadedXmlPrev, item);
                if (xmlPrevList && xmlPrevList.length > 0) {
                    syncPreviewList = xmlPrevList;
                }
            }
        }
        if (Array.isArray(syncPreviewList)) {
            if (syncPreviewList.length > 0) {
                var parsedCached = parseShortEpgNowNext(syncPreviewList);
                setPreviewEpgProgress(parsedCached.progressPct, true, parsedCached.now, parsedCached.remMin, parsedCached.isNow);
                renderPreviewUpNextCard(syncPreviewList, item);
                if (previewDescEl) {
                    var cachedDesc = (parsedCached.desc || 'No program synopsis available.');
                    if (previewDescEl.textContent !== cachedDesc) {
                        previewDescEl.textContent = cachedDesc;
                    }
                }
            } else {
                setPreviewEpgProgress(0, false);
                renderPreviewUpNextCard([], item);
                if (previewDescEl && previewDescEl.textContent !== 'No EPG information available.') {
                    previewDescEl.textContent = 'No EPG information available.';
                }
            }
            syncPreviewDescScrollState(isNewDescItem, true);
            return;
        }
        setPreviewEpgProgress(0, false);
        renderPreviewUpNextCard([], item);
        if (previewDescEl && previewDescEl.textContent !== 'Loading program info...') {
            previewDescEl.textContent = 'Loading program info...';
        }
        syncPreviewDescScrollState(isNewDescItem, true);
        previewEpgTimeout = setTimeout(function() {
            if (!currentItems[itemIdx] || String(currentItems[itemIdx].id) !== String(item.id)) {
                return;
            }
            api.fetchShortEpg(item.id).then(function(epgList) {
                if (!currentItems[itemIdx] || String(currentItems[itemIdx].id) !== String(item.id)) {
                    return;
                }
                if (!Array.isArray(epgList) || epgList.length === 0) {
                    setPreviewEpgProgress(0, false);
                    renderPreviewUpNextCard([], item);
                    if (previewDescEl) {
                        previewDescEl.textContent = 'No EPG information available.';
                    }
                    syncPreviewDescScrollState(false, true);
                    return;
                }
                var parsed = parseShortEpgNowNext(epgList);
                updateInlineRowEpg(item.id, parsed.now);
                setPreviewEpgProgress(parsed.progressPct, true, parsed.now, parsed.remMin, parsed.isNow);
                renderPreviewUpNextCard(epgList, item);
                if (previewDescEl) {
                    previewDescEl.textContent = (parsed.desc || 'No program synopsis available.');
                }
                syncPreviewDescScrollState(false, true);
            }).catch(function() {
                if (!currentItems[itemIdx] || String(currentItems[itemIdx].id) !== String(item.id)) {
                    return;
                }
                setPreviewEpgProgress(0, false);
                renderPreviewUpNextCard([], item);
                if (previewDescEl) {
                    previewDescEl.textContent = 'No EPG information available.';
                }
                syncPreviewDescScrollState(false, true);
            });
        }, 380);
    }

    function getConfiguredProfilesCount() {
        var count = 0;
        if (Array.isArray(profiles)) {
            for (var i = 0; i < profiles.length; i++) {
                if (isProfileConfigured(profiles[i])) {
                    count++;
                }
            }
        }
        return count;
    }

    function getEffectiveStartupMode() {
        var savedMode = localStorage.getItem('cfg_startup_mode');
        var userSet = localStorage.getItem('cfg_startup_mode_user_set') === '1';
        if (userSet && savedMode) {
            return savedMode;
        }
        if (savedMode === 'profile_picker') {
            return 'profile_picker';
        }
        if (getConfiguredProfilesCount() >= 2) {
            return 'profile_picker';
        }
        return savedMode || 'last_channel';
    }

    function tryAutoResumeLastLiveChannel() {
        if (hasAutoResumedOnBoot) {
            return false;
        }
        if (profilePickerOpen) {
            return false;
        }
        hasAutoResumedOnBoot = true;
        if (userInteractedSinceBoot || currentPlayingItem) {
            return false;
        }
        var effMode = getEffectiveStartupMode();
        if (effMode === 'guide' || effMode === 'profile_picker' || effMode === 'home') {
            return false;
        }
        if (effMode === 'favorites') {
            var favLiveList = getFavList('live');
            if (favLiveList && favLiveList.length > 0) {
                for (var f = 0; f < currentCats.length; f++) {
                    if (String(currentCats[f].id) === 'fav') {
                        selectCategory(f, true);
                        return true;
                    }
                }
            }
            return false;
        }
        var saved = getLastLiveChannel();
        if (!saved || !saved.channelId) {
            return false;
        }
        var targetCatPos = 0;
        for (var i = 0; i < currentCats.length; i++) {
            if (String(currentCats[i].id) === String(saved.catId)) {
                var isAdult = Boolean(currentCats[i].censored) || ADULT_RE.test(String(currentCats[i].title || ''));
                if (!isAdult) {
                    targetCatPos = i;
                }
                break;
            }
        }
        selectCategory(targetCatPos, true);
        for (var j = 0; j < currentItems.length; j++) {
            if (String(currentItems[j].id) === String(saved.channelId)) {
                if (isAdultContentItem(currentItems[j])) {
                    return false;
                }
                itemIdx = j;
                activeCol = 'items';
                renderUI();
                playItem(currentItems[j]);
                return true;
            }
        }
        return false;
    }

    var xmltvPrefetchTimer = null;
    function prefetchActiveXmltvAndRefreshUI(reqProfId, deferAttempt) {
        if (!api || typeof api.getEffectiveXmltvUrls !== 'function' || typeof api.ensureXmltvLoaded !== 'function') {
            return;
        }
        var effXmlUrls = api.getEffectiveXmltvUrls();
        if (effXmlUrls.length === 0) {
            return;
        }
        var prof = (typeof getActiveProfile === 'function') ? getActiveProfile() : null;
        var hasCustomXml = Boolean(
            (prof && ((prof.epgUrl && String(prof.epgUrl).trim()) || (prof.extraEpgUrls && String(prof.extraEpgUrls).trim()))) ||
            String(localStorage.getItem('cfg_epg_url') || '').trim() ||
            String(localStorage.getItem('cfg_epg_extra_urls') || '').trim()
        );
        var pType = (typeof api.getProviderType === 'function') ? api.getProviderType() : '';
        if (typeof shouldAutoPrefetchXmltvOnLaunch === 'function' &&
            !shouldAutoPrefetchXmltvOnLaunch({ providerType: pType, xmltvUrls: effXmlUrls, hasCustomXmltv: hasCustomXml })) {
            return;
        }
        if (deferAttempt === undefined) {
            if (xmltvPrefetchTimer) {
                clearTimeout(xmltvPrefetchTimer);
                xmltvPrefetchTimer = null;
            }
            xmltvPrefetchTimer = setTimeout(function() {
                xmltvPrefetchTimer = null;
                if (activeProfileId === reqProfId) {
                    prefetchActiveXmltvAndRefreshUI(reqProfId, 0);
                }
            }, 4000);
            return;
        }
        var attemptNum = Number(deferAttempt) || 0;
        var strictXmlProtect = Boolean(
            (typeof isActive4kLivePlayback === 'function' && isActive4kLivePlayback()) ||
            (typeof isLegacyTizen4Device !== 'undefined' && isLegacyTizen4Device && currentPlayingItem && !uiVisible && !isPlayingVod && !isPlayingCatchup)
        );
        if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow() && (strictXmlProtect || attemptNum < 4)) {
            if (xmltvPrefetchTimer) {
                clearTimeout(xmltvPrefetchTimer);
                xmltvPrefetchTimer = null;
            }
            xmltvPrefetchTimer = setTimeout(function() {
                xmltvPrefetchTimer = null;
                if (activeProfileId === reqProfId) {
                    prefetchActiveXmltvAndRefreshUI(reqProfId, attemptNum + 1);
                }
            }, strictXmlProtect ? 15000 : 10000);
            return;
        }
        api.ensureXmltvLoaded().then(function(xmlCat) {
            if (!xmlCat || activeProfileId !== reqProfId) {
                return;
            }
            if (itemsListEl) {
                itemsListEl._forceRebuild = true;
            }
            if (!uiVisible && typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) {
                return;
            }
            if (typeof refreshUiAfterXmltvUpdate === 'function') {
                refreshUiAfterXmltvUpdate();
            } else if (uiVisible && getActiveContentModeId() === 'live') {
                renderItems();
                updatePreviewPanel();
            }
            if (epgModalOpen && epgModalChannel) {
                if (epgViewMode === 'grid') {
                    renderEpgGridView();
                } else {
                    openEpgModal(epgModalChannel);
                }
            }
        }).catch(function() {});
    }

    function scheduleWarmPreloadVodAndSeries(deferAttempt) {
        // Offload Xtream VOD & Series indexing to the background Node.js proxy service
        // ONLY when the TV is not in active 4K Live TV or early Live TV startup so RAM stays lean.
        if (warmPreloadTimer) {
            clearTimeout(warmPreloadTimer);
            warmPreloadTimer = null;
        }
        var attemptNum = Number(deferAttempt) || 0;
        var waitMs = attemptNum > 0 ? 15000 : 12000;
        warmPreloadTimer = setTimeout(function() {
            warmPreloadTimer = null;
            if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) {
                if (attemptNum < 6) {
                    scheduleWarmPreloadVodAndSeries(attemptNum + 1);
                }
                return;
            }
            if (!searchOpen && typeof triggerBackgroundProxyCatalogPrewarm === 'function') {
                triggerBackgroundProxyCatalogPrewarm(false);
            }
        }, waitMs);
    }

    function switchMode(newModeIdx) {
        if (newModeIdx !== undefined) {
            modeIdx = newModeIdx;
        }
        var mode = modes[modeIdx];
        if (!mode) {
            return;
        }
        if (mode.id === 'home') {
            if (typeof openHomeHub === 'function') {
                openHomeHub();
            }
            return;
        }
        if (mode.id === 'search') {
            openSearch();
            return;
        }
        if (mode.id === 'profiles') {
            openProfilePickerModal();
            return;
        }
        if (mode.id === 'settings') {
            openSettings();
            return;
        }
        if (mode.id === 'exit') {
            openExitModal();
            return;
        }
        if (typeof homeHubOpen !== 'undefined' && homeHubOpen && typeof closeHomeHub === 'function') {
            closeHomeHub(true);
        }
        if (settingsOpen) {
            closeSettings();
        }
        if (profilePickerOpen) {
            closeProfilePickerModal();
        }
        if (previewEpgTimeout) {
            clearTimeout(previewEpgTimeout);
            previewEpgTimeout = null;
        }
        if (previewDebounceTimer) {
            clearTimeout(previewDebounceTimer);
            previewDebounceTimer = null;
        }
        if (catHoverTimer) {
            clearTimeout(catHoverTimer);
            catHoverTimer = null;
        }
        if (posterLoadTimer) {
            clearTimeout(posterLoadTimer);
            posterLoadTimer = null;
        }
        if (typeof vodDetailsModalOpen !== 'undefined' && vodDetailsModalOpen && typeof closeVodDetailsModal === 'function') {
            closeVodDetailsModal(true);
        }
        var curItemForSwitch = (typeof currentPlayingItem !== 'undefined') ? currentPlayingItem : null;
        var hasActiveMediaForSwitch = Boolean(
            curItemForSwitch ||
            (typeof activePlaybackBackend !== 'undefined' && activePlaybackBackend !== 'none') ||
            (typeof avplayRectReopenInFlight !== 'undefined' && avplayRectReopenInFlight)
        );
        var isCurrentPlayingVodMedia = Boolean(
            (typeof isPlayingVod !== 'undefined' && isPlayingVod) ||
            (curItemForSwitch && (
                curItemForSwitch.isVod ||
                curItemForSwitch.isEpisode ||
                curItemForSwitch.type === 'vod' ||
                curItemForSwitch.type === 'series'
            ))
        );
        if (typeof shouldStopPlaybackOnModeSwitch === 'function' &&
            shouldStopPlaybackOnModeSwitch(mode.id, {
                hasPlayback: hasActiveMediaForSwitch,
                isVodOrSeries: isCurrentPlayingVodMedia
            })) {
            if (typeof stopPlayback === 'function') {
                stopPlayback();
            }
        }
        lastContentModeIdx = modeIdx;
        if (typeof syncVodBrowseBodyClass === 'function') {
            syncVodBrowseBodyClass();
        }
        if (typeof syncCinemaGridLayout === 'function') {
            syncCinemaGridLayout();
        }
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
        lockedPreviewItem = null;
        seriesStack = [];
        seriesLoading = false;
        catFilterText = '';
        itemFilterText = '';
        if (mode.id !== 'vod' && mode.id !== 'series' && (currentSort === 'rating' || currentSort === 'year')) {
            currentSort = 'added';
        }
        catIdx = 0;
        itemIdx = 0;
        vodPage = 1;
        vodLoading = false;
        vodHasMore = true;
        liveGenrePaged = false;
        loadedCatSignature = '';
        deferredCatPending = null;
        rawItems = [];
        currentItems = [];
        catsFilterMemo = null;
        itemsFilterMemo = null;
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
        if (itemsListEl) {
            itemsListEl._forceRebuild = true;
        }
        var myModeSeq = ++modeSwitchSeq;
        var reqProfId = activeProfileId;
        if (catsHeaderEl) {
            catsHeaderEl.textContent = 'Categories';
        }
        if (itemsHeaderEl) {
            itemsHeaderEl.textContent = mode.title;
        }

        if (mode.id === 'live') {
            if (liveGenres.length > 3 && (allChannels.length > 0 || liveGenres.length > 603)) {
                liveCatalogLoading = false;
                if (allChannels.length === 0 && liveGenres.length > 603) {
                    liveGenrePaged = true;
                }
                rebuildGenreChannelCounts();
                rawCats = liveGenres;
                applyColumnFilters();
                updateColumnFocusClasses();
                renderModes();
                renderCats();
                if (!tryAutoResumeLastLiveChannel()) {
                    selectCategory(0, true);
                    if (currentPlayingItem && !currentPlayingItem.isVod && !currentPlayingItem.isSeries) {
                        syncLiveChannelCursorOnZap(currentPlayingItem.isCatchup && currentPlayingItem.channelRef ? currentPlayingItem.channelRef : currentPlayingItem);
                    }
                }
                scheduleWarmPreloadVodAndSeries();
                return;
            }
            liveCatalogLoading = true;
            rawCats = [
                { id: '*', title: 'All Channels', censored: false },
                { id: 'fav', title: '★ Favorites', censored: false },
                { id: 'rec', title: '⏱ History', censored: false }
            ];
            rawItems = [];
            applyColumnFilters();
            renderUI();
            if (catsHeaderEl) {
                catsHeaderEl.textContent = 'Categories (Loading...)';
            }
            if (itemsListEl) {
                itemsListEl._lastItemsRef = null;
                itemsListEl._gridRef = null;
                itemsListEl.classList.remove('poster-grid-mode');
                itemsListEl.innerHTML = '<div class="item">Loading Live TV channels...</div>';
            }

            api.fetchLiveCatalog(false).then(function(catalog) {
                if (activeProfileId !== reqProfId) {
                    return;
                }
                liveCatalogLoading = false;
                if (catalog && Array.isArray(catalog.genres) && catalog.genres.length > 3) {
                    liveGenres = catalog.genres;
                }
                if (catalog && Array.isArray(catalog.channels) && catalog.channels.length > 0) {
                    allChannels = catalog.channels;
                    allChannelsFullLoaded = true;
                }
                if (typeof applyAllChannelOverridesToList === 'function') {
                    applyAllChannelOverridesToList(allChannels);
                }
                var mergedOn = Boolean(typeof isMergedPlaylistsEnabled === 'function' && isMergedPlaylistsEnabled());
                if (typeof saveProfileLiveCatalogSnapshot === 'function' && (mergedOn || !(typeof isLegacyTizen4Device !== 'undefined' && isLegacyTizen4Device))) {
                    saveProfileLiveCatalogSnapshot(reqProfId, liveGenres, allChannels);
                }
                if (mergedOn && typeof applyMergedPlaylistsToLiveState === 'function') {
                    applyMergedPlaylistsToLiveState();
                }
                rebuildGenreChannelCounts();
                if (modeSwitchSeq === myModeSeq && getActiveContentModeId() === 'live') {
                    rawCats = liveGenres.length > 3 ? liveGenres : ((catalog && catalog.genres) ? catalog.genres : rawCats);
                    applyColumnFilters();
                    catIdx = Math.min(catIdx, Math.max(0, currentCats.length - 1));
                    renderModes();
                    renderCats();
                    if (!tryAutoResumeLastLiveChannel()) {
                        selectCategory(catIdx, true);
                        if (currentPlayingItem && !currentPlayingItem.isVod && !currentPlayingItem.isSeries) {
                            syncLiveChannelCursorOnZap(currentPlayingItem.isCatchup && currentPlayingItem.channelRef ? currentPlayingItem.channelRef : currentPlayingItem);
                        }
                    }
                }
                prefetchActiveXmltvAndRefreshUI(reqProfId);
                if (typeof hydrateUnresolvedFavorites === 'function') {
                    (function scheduleFavHydrate(favAttempt) {
                        var waitFavMs = favAttempt > 0 ? 12000 : 5000;
                        setTimeout(function() {
                            if (activeProfileId !== reqProfId) {
                                return;
                            }
                            if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) {
                                if (favAttempt < 6) {
                                    scheduleFavHydrate(favAttempt + 1);
                                }
                                return;
                            }
                            hydrateUnresolvedFavorites('all');
                        }, waitFavMs);
                    })(0);
                }
                scheduleWarmPreloadVodAndSeries();
            }).catch(function(err) {
                if (activeProfileId !== reqProfId) {
                    return;
                }
                liveCatalogLoading = false;
                if (modeSwitchSeq === myModeSeq && getActiveContentModeId() === 'live') {
                    renderCats();
                }
                if (!isSessionSwitchedOrAbortError(err)) {
                    showOSD('Live TV', 'Catalog Error: ' + err.message);
                }
                showToast('⚠ Retrying Live TV Categories...');
                setTimeout(function() {
                    if (activeProfileId !== reqProfId || modeSwitchSeq !== myModeSeq) {
                        return;
                    }
                    if (getActiveContentModeId() === 'live' && liveGenres.length <= 3) {
                        liveCatalogLoading = true;
                        api.fetchLiveCatalog(true).then(function(catalog2) {
                            if (activeProfileId !== reqProfId) {
                                return;
                            }
                            liveCatalogLoading = false;
                            if (catalog2 && Array.isArray(catalog2.genres) && catalog2.genres.length > 3) {
                                liveGenres = catalog2.genres;
                            }
                            if (catalog2 && Array.isArray(catalog2.channels) && catalog2.channels.length > 0) {
                                allChannels = catalog2.channels;
                                allChannelsFullLoaded = true;
                            }
                            rebuildGenreChannelCounts();
                            if (modeSwitchSeq === myModeSeq && getActiveContentModeId() === 'live') {
                                rawCats = liveGenres.length > 3 ? liveGenres : ((catalog2 && catalog2.genres) ? catalog2.genres : rawCats);
                                applyColumnFilters();
                                catIdx = Math.min(catIdx, Math.max(0, currentCats.length - 1));
                                renderModes();
                                renderCats();
                                selectCategory(catIdx, true);
                            }
                            prefetchActiveXmltvAndRefreshUI(reqProfId);
                        }).catch(function() {
                            if (activeProfileId === reqProfId) {
                                liveCatalogLoading = false;
                                if (modeSwitchSeq === myModeSeq && getActiveContentModeId() === 'live') {
                                    renderCats();
                                    selectCategory(catIdx, true);
                                }
                            }
                        });
                    } else if (getActiveContentModeId() === 'live') {
                        selectCategory(catIdx, true);
                    }
                }, 1500);
            });
        } else if (mode.id === 'vod') {
            if (vodCats.length > 5) {
                rawCats = vodCats;
                applyColumnFilters();
                updateColumnFocusClasses();
                renderModes();
                renderCats();
                updatePreviewPanel();
                selectCategory(0, true);
                return;
            }
            rawCats = [
                { id: '*', title: 'All Movies', censored: false },
                { id: 'new', title: '🆕 Recently Added', censored: false },
                { id: 'cont', title: '▶ Continue Watching', censored: false },
                { id: 'fav', title: '★ Favorites', censored: false },
                { id: 'rec', title: '⏱ History', censored: false }
            ];
            rawItems = [];
            applyColumnFilters();
            renderUI();
            if (catsHeaderEl) {
                catsHeaderEl.textContent = 'Categories (Loading...)';
            }
            if (itemsListEl) {
                itemsListEl._lastItemsRef = null;
                itemsListEl._gridRef = null;
                itemsListEl.classList.remove('poster-grid-mode');
                itemsListEl.innerHTML = '<div class="item">Loading Movie Categories...</div>';
            }

            api.fetchVodCategories().then(function(cats) {
                if (activeProfileId !== reqProfId) {
                    return;
                }
                if (Array.isArray(cats) && cats.length > 5) {
                    vodCats = cats;
                }
                if (modeSwitchSeq === myModeSeq && getActiveContentModeId() === 'vod') {
                    rawCats = vodCats.length > 5 ? vodCats : (cats || rawCats);
                    applyColumnFilters();
                    catIdx = Math.min(catIdx, Math.max(0, currentCats.length - 1));
                    renderModes();
                    renderCats();
                    selectCategory(catIdx, true);
                }
            }).catch(function() {
                if (activeProfileId !== reqProfId || modeSwitchSeq !== myModeSeq) {
                    return;
                }
                if (getActiveContentModeId() === 'vod') {
                    renderCats();
                    selectCategory(0, true);
                }
                showToast('⚠ Retrying VOD Categories...');
                setTimeout(function() {
                    if (activeProfileId !== reqProfId || modeSwitchSeq !== myModeSeq) {
                        return;
                    }
                    if (getActiveContentModeId() === 'vod' && vodCats.length <= 5) {
                        api.fetchVodCategories(true).then(function(cats2) {
                            if (activeProfileId !== reqProfId) {
                                return;
                            }
                            if (Array.isArray(cats2) && cats2.length > 5) {
                                vodCats = cats2;
                            }
                            if (modeSwitchSeq === myModeSeq && getActiveContentModeId() === 'vod') {
                                rawCats = vodCats.length > 5 ? vodCats : (cats2 || rawCats);
                                applyColumnFilters();
                                catIdx = Math.min(catIdx, Math.max(0, currentCats.length - 1));
                                renderModes();
                                renderCats();
                                selectCategory(catIdx, true);
                            }
                        }).catch(function() {});
                    }
                }, 1200);
            });
        } else if (mode.id === 'series') {
            if (seriesCats.length > 5) {
                rawCats = seriesCats;
                applyColumnFilters();
                updateColumnFocusClasses();
                renderModes();
                renderCats();
                updatePreviewPanel();
                selectCategory(0, true);
                return;
            }
            rawCats = [
                { id: '*', title: 'All Series', censored: false },
                { id: 'new', title: '🆕 Recently Added', censored: false },
                { id: 'cont', title: '▶ Continue Watching', censored: false },
                { id: 'fav', title: '★ Favorites', censored: false },
                { id: 'rec', title: '⏱ History', censored: false }
            ];
            rawItems = [];
            applyColumnFilters();
            renderUI();
            if (catsHeaderEl) {
                catsHeaderEl.textContent = 'Categories (Loading...)';
            }
            if (itemsListEl) {
                itemsListEl._lastItemsRef = null;
                itemsListEl._gridRef = null;
                itemsListEl.classList.remove('poster-grid-mode');
                itemsListEl.innerHTML = '<div class="item">Loading Series Categories...</div>';
            }

            api.fetchSeriesCategories().then(function(cats) {
                if (activeProfileId !== reqProfId) {
                    return;
                }
                if (Array.isArray(cats) && cats.length > 5) {
                    seriesCats = cats;
                }
                if (modeSwitchSeq === myModeSeq && getActiveContentModeId() === 'series') {
                    rawCats = seriesCats.length > 5 ? seriesCats : (cats || rawCats);
                    applyColumnFilters();
                    catIdx = Math.min(catIdx, Math.max(0, currentCats.length - 1));
                    renderModes();
                    renderCats();
                    selectCategory(catIdx, true);
                }
            }).catch(function() {
                if (activeProfileId !== reqProfId || modeSwitchSeq !== myModeSeq) {
                    return;
                }
                if (getActiveContentModeId() === 'series') {
                    renderCats();
                    selectCategory(0, true);
                }
                showToast('⚠ Retrying Series Categories...');
                setTimeout(function() {
                    if (activeProfileId !== reqProfId || modeSwitchSeq !== myModeSeq) {
                        return;
                    }
                    if (getActiveContentModeId() === 'series' && seriesCats.length <= 5) {
                        api.fetchSeriesCategories(true).then(function(cats2) {
                            if (activeProfileId !== reqProfId) {
                                return;
                            }
                            if (Array.isArray(cats2) && cats2.length > 5) {
                                seriesCats = cats2;
                            }
                            if (modeSwitchSeq === myModeSeq && getActiveContentModeId() === 'series') {
                                rawCats = seriesCats.length > 5 ? seriesCats : (cats2 || rawCats);
                                applyColumnFilters();
                                catIdx = Math.min(catIdx, Math.max(0, currentCats.length - 1));
                                renderModes();
                                renderCats();
                                selectCategory(catIdx, true);
                            }
                        }).catch(function() {});
                    }
                }, 1200);
            });
        }
    }

    var explicitlyLoadedDeferredSigs = {};
    var deferredCatPending = null;

    function isDeferredFullCatalogCategory(modeId, cat, providerTypeOverride) {
        if (modeId !== 'vod' && modeId !== 'series') {
            return false;
        }
        if (!cat) {
            return false;
        }
        var cid = String(cat.id || '');
        if (cid === '*') {
            return true;
        }
        var pType = providerTypeOverride || (api && typeof api.getProviderType === 'function' ? api.getProviderType() : '');
        if (pType === 'xtream' && cid === 'new') {
            return true;
        }
        return false;
    }

    function isDeferredFullCatalogAlreadyLoaded(modeId, catId) {
        var profSig = String(activeProfileId || '') + ':' + String(modeId || '') + ':' + String(catId || '');
        if (explicitlyLoadedDeferredSigs[profSig]) {
            return true;
        }
        if (modeId === 'vod' && api && api.xtreamVodStreamsCache && api.xtreamVodStreamsCache.profileId === activeProfileId) {
            return true;
        }
        if (modeId === 'series' && api && api.xtreamSeriesCache && api.xtreamSeriesCache.profileId === activeProfileId) {
            return true;
        }
        if (api && api.m3uCatalogCache && api.m3uCatalogCache.profileId === activeProfileId && api.m3uCatalogCache.catalog) {
            return true;
        }
        return false;
    }

    function renderDeferredCatalogPrompt(pendingInfo) {
        if (!itemsListEl || !pendingInfo) {
            return;
        }
        for (var rIdx = 0; rIdx < itemsListEl.children.length; rIdx++) {
            releaseDetachedCardMedia(itemsListEl.children[rIdx]);
        }
        itemsListEl._lastItemsRef = null;
        itemsListEl._gridRef = null;
        itemsListEl.classList.remove('poster-grid-mode');
        itemsListEl.innerHTML = '';
        updateVirtualScrollIndicator(itemsListEl, 0, 0, 0);

        var card = document.createElement('div');
        card.className = 'deferred-cat-prompt';
        card.setAttribute('data-deferred-cat', String(pendingInfo.catId || '*'));

        var title = document.createElement('div');
        title.className = 'deferred-cat-prompt-title';
        var localizedCatLabel = getVirtualCategoryDisplayTitle({ id: pendingInfo.catId, title: pendingInfo.title || 'All Items' });
        title.textContent = '📂 ' + tr('deferred_load_title', { title: localizedCatLabel }, 'Press OK or click to load ' + localizedCatLabel);
        card.appendChild(title);

        var sub = document.createElement('div');
        sub.className = 'deferred-cat-prompt-sub';
        sub.textContent = tr('deferred_load_sub', null, 'Full movie & series catalogs are loaded on demand to keep large playlists fast. Pick a category on the left for instant browsing, or press OK here to load everything.');
        card.appendChild(sub);

        card.onclick = function(ev) {
            ev.stopPropagation();
            userInteractedSinceBoot = true;
            activeCol = 'items';
            updateColumnFocusClasses();
            selectCategory(catIdx, true, true);
        };
        itemsListEl.appendChild(card);
    }

    function scheduleCategoryPreview() {
        if (catHoverTimer) {
            clearTimeout(catHoverTimer);
        }
        var curModeId = getActiveContentModeId();
        var hoverDelayMs = (curModeId === 'vod' || curModeId === 'series') ? 350 : 160;
        catHoverTimer = setTimeout(function() {
            catHoverTimer = null;
            if (activeCol !== 'cats') {
                return;
            }
            var cat = currentCats[catIdx];
            if (!cat) {
                return;
            }
            var isAdultCat = Boolean(cat.censored) || ADULT_RE.test(String(cat.title || ''));
            if (isAdultCat && !window._parentalUnlocked) {
                return;
            }
            selectCategory(catIdx, false, false);
        }, hoverDelayMs);
    }

    function selectCategory(targetCatIdx, forceReload, explicitUserSelect) {
        if (targetCatIdx !== undefined) {
            catIdx = targetCatIdx;
        }
        if (posterLoadTimer) {
            clearTimeout(posterLoadTimer);
            posterLoadTimer = null;
        }
        syncQuickActionVisibility();
        var cat = currentCats[catIdx];
        if (!cat) {
            deferredCatPending = null;
            rawItems = [];
            applyColumnFilters();
            renderUI();
            return;
        }
        var isAdultCat = Boolean(cat.censored) || ADULT_RE.test(String(cat.title || ''));
        if (isAdultCat && !window._parentalUnlocked) {
            openPinModal(function() {
                activeCol = 'items';
                updateColumnFocusClasses();
                selectCategory(catIdx, true, true);
            });
            return;
        }

        var activeModeId = getActiveContentModeId();
        var myModeSeq = modeSwitchSeq;
        var reqProfId = activeProfileId;
        var sig = activeModeId + ':' + String(cat.id);
        var isDynamicBuiltIn = (cat.id === 'cont' || cat.id === 'fav' || cat.id === 'rec');
        var isDeferredCat = isDeferredFullCatalogCategory(activeModeId, cat);
        if (isDeferredCat) {
            var deferredProfSig = String(activeProfileId || '') + ':' + sig;
            if (explicitUserSelect) {
                explicitlyLoadedDeferredSigs[deferredProfSig] = true;
                deferredCatPending = null;
            } else if (!isDeferredFullCatalogAlreadyLoaded(activeModeId, cat.id)) {
                deferredCatPending = {
                    modeId: activeModeId,
                    catId: String(cat.id),
                    title: String(cat.title || (activeModeId === 'series' ? 'All Series' : 'All Movies'))
                };
                loadedCatSignature = '';
                rawItems = [];
                itemIdx = 0;
                seriesStack = [];
                seriesLoading = false;
                vodPage = 1;
                vodLoading = false;
                vodHasMore = false;
                applyColumnFilters();
                renderUI();
                return;
            }
        } else {
            deferredCatPending = null;
        }
        var gridDomMatches = !itemsListEl || !itemsListEl.classList ||
            (isPosterGridActive() === itemsListEl.classList.contains('poster-grid-mode'));
        if (!forceReload && !isDynamicBuiltIn && loadedCatSignature === sig && seriesStack.length === 0 && gridDomMatches && (rawItems.length > 0 || vodLoading)) {
            renderUI();
            return;
        }
        loadedCatSignature = sig;
        activeDiscoveryFilter = null;
        if (isPosterGridActive()) {
            lockedPreviewItem = null;
            if (previewProbeDebounceTimer) {
                clearTimeout(previewProbeDebounceTimer);
                previewProbeDebounceTimer = null;
            }
            if (vodMetaDebounceTimer) {
                clearTimeout(vodMetaDebounceTimer);
                vodMetaDebounceTimer = null;
            }
        }
        itemIdx = 0;
        seriesStack = [];
        seriesLoading = false;
        vodPage = 1;
        vodLoading = false;
        vodHasMore = true;
        liveGenrePaged = false;

        if (activeModeId === 'live') {
            if (cat.isCustomGroup && typeof getChannelsForCustomGroup === 'function') {
                rawItems = getChannelsForCustomGroup(cat.customGroupId);
                applyColumnFilters();
                renderUI();
                return;
            }
            if (cat.id === 'fav') {
                var liveFavMetaInfo = {};
                rawItems = (typeof resolveFavoriteLiveChannels === 'function') ? resolveFavoriteLiveChannels(liveFavMetaInfo) : [];
                applyColumnFilters();
                renderUI();
                if (liveFavMetaInfo.missingIds && liveFavMetaInfo.missingIds.length > 0 && typeof hydrateUnresolvedFavorites === 'function') {
                    if (rawItems.length === 0 && itemsListEl) {
                        itemsListEl.innerHTML = '<div class="item">Loading favorite channels...</div>';
                    }
                    hydrateUnresolvedFavorites('live');
                }
            } else if (cat.id === 'rec') {
                rawItems = getRecentItems(false);
                applyColumnFilters();
                renderUI();
            } else {
                var catKeyStr = String(cat.id);
                var savedLivePageState = pagedLiveGenresMap[catKeyStr];
                var isPagedStalkerPortal = Boolean(
                    api &&
                    typeof api.getProviderType === 'function' &&
                    api.getProviderType() === 'stalker' &&
                    pagedLiveGenresMap &&
                    pagedLiveGenresMap['*']
                );
                if (savedLivePageState && Array.isArray(savedLivePageState.items) && savedLivePageState.items.length > 0) {
                    rawItems = savedLivePageState.items;
                } else if (cat.id === '*') {
                    rawItems = allChannels;
                } else if (isPagedStalkerPortal && !savedLivePageState) {
                    rawItems = [];
                } else {
                    rawItems = genreChannelsMap[catKeyStr] || [];
                }
                if (rawItems.length === 0) {
                    if (cat.id === '*' && liveCatalogLoading) {
                        rawItems = [];
                        currentItems = [];
                        updateColumnFocusClasses();
                        renderModes();
                        renderCats();
                        if (itemsListEl) {
                            itemsListEl._lastItemsRef = null;
                            itemsListEl._gridRef = null;
                            itemsListEl.innerHTML = '<div class="item">Loading Live TV channels...</div>';
                        }
                        return;
                    }
                    vodLoading = true;
                    liveGenrePaged = true;
                    rawItems = [];
                    currentItems = [];
                    updateColumnFocusClasses();
                    renderModes();
                    renderCats();
                    updatePreviewPanel();
                    if (itemsListEl) {
                        itemsListEl._lastItemsRef = null;
                        itemsListEl._gridRef = null;
                        itemsListEl.innerHTML = '<div class="item">Loading channels...</div>';
                    }
                    api.fetchLiveGenrePage(cat.id, 1).then(function(res) {
                        var pageItems = (res && res.items) ? res.items : [];
                        var hasMorePages = Boolean(res && res.hasMore);
                        var totalCatItems = (res && typeof res.totalItems === 'number' && res.totalItems > 0) ? res.totalItems : pageItems.length;
                        pagedLiveGenresMap[catKeyStr] = {
                            page: 1,
                            hasMore: hasMorePages,
                            totalItems: totalCatItems,
                            items: pageItems
                        };
                        for (var n = 0; n < pageItems.length; n++) {
                            if (!channelByIdMap[String(pageItems[n].id)]) {
                                allChannels.push(pageItems[n]);
                            }
                        }
                        rebuildGenreChannelCounts(true);
                        if (catsListEl) {
                            catsListEl._forceRebuild = true;
                        }
                        if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                            return;
                        }
                        vodLoading = false;
                        rawItems = pageItems;
                        vodHasMore = hasMorePages;
                        applyColumnFilters();
                        renderUI();
                    }).catch(function() {
                        if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                            return;
                        }
                        loadedCatSignature = '';
                        vodLoading = false;
                        rawItems = [];
                        vodHasMore = false;
                        applyColumnFilters();
                        renderUI();
                    });
                } else {
                    if (savedLivePageState) {
                        liveGenrePaged = true;
                        vodPage = savedLivePageState.page || 1;
                        vodHasMore = Boolean(savedLivePageState.hasMore);
                    }
                    applyColumnFilters();
                    renderUI();
                }
            }
        } else if (activeModeId === 'vod') {
            if (cat.id === 'cont') {
                rawItems = getContinueWatchingItems(false);
                vodHasMore = false;
                applyColumnFilters();
                renderUI();
            } else if (cat.id === 'fav') {
                var vodFavMetaInfo = {};
                rawItems = (typeof resolveFavoriteMediaItems === 'function') ? resolveFavoriteMediaItems('vod', vodFavMetaInfo) : getFavList('vod');
                vodHasMore = false;
                applyColumnFilters();
                renderUI();
                if (vodFavMetaInfo.missingIds && vodFavMetaInfo.missingIds.length > 0 && typeof hydrateUnresolvedFavorites === 'function') {
                    hydrateUnresolvedFavorites('vod');
                }
            } else if (cat.id === 'rec') {
                rawItems = getRecentItems(true).filter(function(x) { return !x.isSeries; });
                vodHasMore = false;
                applyColumnFilters();
                renderUI();
            } else {
                vodLoading = true;
                rawItems = [];
                currentItems = [];
                updateColumnFocusClasses();
                renderModes();
                renderCats();
                updatePreviewPanel();
                if (itemsHeaderEl) {
                    itemsHeaderEl.textContent = 'Movies';
                }
                if (itemsListEl) {
                    itemsListEl._lastItemsRef = null;
                    itemsListEl._gridRef = null;
                    itemsListEl.classList.remove('poster-grid-mode');
                    itemsListEl.innerHTML = '<div class="item">Loading Movies...</div>';
                }
                api.fetchVodPage(cat.id, 1, '', currentSort).then(function(items) {
                    if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                        return;
                    }
                    vodLoading = false;
                    rawItems = items || [];
                    vodHasMore = rawItems.length >= 10;
                    applyColumnFilters();
                    renderUI();
                }).catch(function() {
                    if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                        return;
                    }
                    // Do not auto-retry full unfiltered Xtream VOD dumps after a timeout/failure
                    if (api.getProviderType() === 'xtream' && (cat.id === '*' || cat.id === 'new')) {
                        loadedCatSignature = '';
                        vodLoading = false;
                        rawItems = [];
                        vodHasMore = false;
                        applyColumnFilters();
                        renderUI();
                        showToast('⚠ Large movie catalog timed out — pick a specific category on the left');
                        return;
                    }
                    setTimeout(function() {
                        if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                            return;
                        }
                        api.fetchVodPage(cat.id, 1, '', currentSort).then(function(itemsRetry) {
                            if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                                return;
                            }
                            vodLoading = false;
                            rawItems = itemsRetry || [];
                            vodHasMore = rawItems.length >= 10;
                            applyColumnFilters();
                            renderUI();
                        }).catch(function() {
                            if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                                return;
                            }
                            loadedCatSignature = '';
                            vodLoading = false;
                            rawItems = [];
                            applyColumnFilters();
                            renderUI();
                        });
                    }, 500);
                });
            }
        } else if (activeModeId === 'series') {
            if (cat.id === 'cont') {
                rawItems = getContinueWatchingItems(true);
                vodHasMore = false;
                applyColumnFilters();
                renderUI();
            } else if (cat.id === 'fav') {
                var serFavMetaInfo = {};
                rawItems = (typeof resolveFavoriteMediaItems === 'function') ? resolveFavoriteMediaItems('series', serFavMetaInfo) : getFavList('series');
                vodHasMore = false;
                applyColumnFilters();
                renderUI();
                if (serFavMetaInfo.missingIds && serFavMetaInfo.missingIds.length > 0 && typeof hydrateUnresolvedFavorites === 'function') {
                    hydrateUnresolvedFavorites('series');
                }
            } else if (cat.id === 'rec') {
                rawItems = getRecentItems(true).filter(function(x) { return Boolean(x.isSeries); });
                vodHasMore = false;
                applyColumnFilters();
                renderUI();
            } else {
                vodLoading = true;
                rawItems = [];
                currentItems = [];
                updateColumnFocusClasses();
                renderModes();
                renderCats();
                updatePreviewPanel();
                if (itemsHeaderEl) {
                    itemsHeaderEl.textContent = 'Series';
                }
                if (itemsListEl) {
                    itemsListEl._lastItemsRef = null;
                    itemsListEl._gridRef = null;
                    itemsListEl.classList.remove('poster-grid-mode');
                    itemsListEl.innerHTML = '<div class="item">Loading TV Series...</div>';
                }
                api.fetchSeriesPage(cat.id, 1, '', currentSort).then(function(items) {
                    if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                        return;
                    }
                    vodLoading = false;
                    rawItems = items || [];
                    vodHasMore = rawItems.length >= 10;
                    applyColumnFilters();
                    renderUI();
                }).catch(function() {
                    if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                        return;
                    }
                    // Do not auto-retry full unfiltered Xtream Series dumps after a timeout/failure
                    if (api.getProviderType() === 'xtream' && (cat.id === '*' || cat.id === 'new')) {
                        loadedCatSignature = '';
                        vodLoading = false;
                        rawItems = [];
                        vodHasMore = false;
                        applyColumnFilters();
                        renderUI();
                        showToast('⚠ Large series catalog timed out — pick a specific category on the left');
                        return;
                    }
                    setTimeout(function() {
                        if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                            return;
                        }
                        api.fetchSeriesPage(cat.id, 1, '', currentSort).then(function(itemsRetry) {
                            if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                                return;
                            }
                            vodLoading = false;
                            rawItems = itemsRetry || [];
                            vodHasMore = rawItems.length >= 10;
                            applyColumnFilters();
                            renderUI();
                        }).catch(function() {
                            if (loadedCatSignature !== sig || modeSwitchSeq !== myModeSeq || activeProfileId !== reqProfId) {
                                return;
                            }
                            loadedCatSignature = '';
                            vodLoading = false;
                            rawItems = [];
                            applyColumnFilters();
                            renderUI();
                        });
                    }, 500);
                });
            }
        }
    }

    function loadMoreCatalogIfNeeded() {
        var activeModeId = getActiveContentModeId();
        var cat = currentCats[catIdx];
        if (!cat || cat.id === 'cont' || cat.id === 'fav' || cat.id === 'rec') {
            return;
        }
        if (seriesStack.length > 0) {
            return;
        }
        if (vodLoading || !vodHasMore) {
            return;
        }
        var preloadMargin = isPosterGridActive() ? 6 : 3;
        if (itemIdx < currentItems.length - preloadMargin) {
            return;
        }
        var reqSig = loadedCatSignature;
        var reqModeSeq = modeSwitchSeq;
        if (activeModeId === 'live' && liveGenrePaged) {
            vodLoading = true;
            var nextLivePage = vodPage + 1;
            api.fetchLiveGenrePage(cat.id, nextLivePage).then(function(res) {
                var moreLive = (res && res.items) ? res.items : [];
                var hasMoreLive = Boolean(res && res.hasMore) && moreLive.length > 0;
                var prevPagedEntry = pagedLiveGenresMap[String(cat.id)] || {};
                var combinedCatItems = Array.isArray(prevPagedEntry.items) ? prevPagedEntry.items.concat(moreLive) : rawItems.concat(moreLive);
                var updatedTotalItems = (res && typeof res.totalItems === 'number' && res.totalItems > 0) ?
                    res.totalItems :
                    Math.max(prevPagedEntry.totalItems || 0, combinedCatItems.length);
                pagedLiveGenresMap[String(cat.id)] = {
                    page: moreLive.length > 0 ? nextLivePage : vodPage,
                    hasMore: hasMoreLive,
                    totalItems: updatedTotalItems,
                    items: combinedCatItems
                };
                for (var n = 0; n < moreLive.length; n++) {
                    if (!channelByIdMap[String(moreLive[n].id)]) {
                        allChannels.push(moreLive[n]);
                    }
                }
                rebuildGenreChannelCounts(true);
                if (loadedCatSignature !== reqSig || modeSwitchSeq !== reqModeSeq) {
                    return;
                }
                vodLoading = false;
                if (moreLive.length === 0) {
                    vodHasMore = false;
                    return;
                }
                vodPage = nextLivePage;
                vodHasMore = hasMoreLive;
                rawItems = combinedCatItems;
                applyColumnFilters();
                renderItems();
            }).catch(function() {
                if (loadedCatSignature === reqSig && modeSwitchSeq === reqModeSeq) {
                    vodLoading = false;
                }
            });
            return;
        }
        var loader = null;
        if (activeModeId === 'vod') {
            loader = api.fetchVodPage(cat.id, vodPage + 1, '', currentSort);
        } else if (activeModeId === 'series') {
            loader = api.fetchSeriesPage(cat.id, vodPage + 1, '', currentSort);
        }
        if (!loader) {
            return;
        }
        vodLoading = true;
        var nextPage = vodPage + 1;
        loader.then(function(moreItems) {
            if (loadedCatSignature !== reqSig || modeSwitchSeq !== reqModeSeq) {
                return;
            }
            vodLoading = false;
            if (!Array.isArray(moreItems) || moreItems.length === 0) {
                vodHasMore = false;
                return;
            }
            vodPage = nextPage;
            rawItems = rawItems.concat(moreItems);
            applyColumnFilters();
            renderItems();
        }).catch(function() {
            if (loadedCatSignature === reqSig && modeSwitchSeq === reqModeSeq) {
                vodLoading = false;
            }
        });
    }
    function buildEpisodeItemFromSeason(seasonObj, epEntry, idx) {
        var parentSeriesObj = (seasonObj && seasonObj.parentSeries) ? seasonObj.parentSeries : null;
        var parentId = (parentSeriesObj && parentSeriesObj.id) ? String(parentSeriesObj.id) : 'ser';
        var sId = seasonObj && seasonObj.id !== undefined ? String(seasonObj.id) : '1';
        var inheritedGenreId = (seasonObj && seasonObj.genreId) || (parentSeriesObj && parentSeriesObj.genreId) || '*';
        var inheritedCensored = ((seasonObj && seasonObj.censored) || (parentSeriesObj && parentSeriesObj.censored)) ? 1 : 0;
        if (epEntry && typeof epEntry === 'object' && epEntry.isEpisode) {
            if (!epEntry.seasonId) {
                epEntry.seasonId = sId;
            }
            if (!epEntry.seriesId) {
                epEntry.seriesId = parentId;
            }
            if (!epEntry.parentSeries && parentSeriesObj) {
                epEntry.parentSeries = parentSeriesObj;
            }
            if (!epEntry.genreId && inheritedGenreId) {
                epEntry.genreId = inheritedGenreId;
            }
            if (!epEntry.censored && inheritedCensored) {
                epEntry.censored = 1;
            }
            return epEntry;
        }
        var epNum = (epEntry !== undefined && epEntry !== null) ? epEntry : (idx + 1);
        return {
            id: parentId + '_s' + sId + '_e' + epNum,
            name: 'Episode ' + epNum,
            cmd: seasonObj.cmd,
            desc: seasonObj.desc,
            poster: seasonObj.poster,
            genreId: inheritedGenreId,
            censored: inheritedCensored,
            seriesNum: epNum,
            seasonId: sId,
            seriesId: parentId,
            parentSeries: parentSeriesObj,
            isEpisode: true,
            isVod: true,
            isSeries: true,
            streamType: seasonObj.streamType
        };
    }

    function stepIntoSeries(item) {
        if (!item || seriesLoading) {
            return;
        }
        if (!window._parentalUnlocked && isAdultContentItem(item)) {
            openPinModal(function() {
                stepIntoSeries(item);
            });
            return;
        }
        if (item.isSeries && !item.isSeason && !item.isEpisode) {
            seriesLoading = true;
            var reqSeriesProfId = activeProfileId;
            var reqSeriesCatSig = loadedCatSignature;
            showToast('Loading seasons for ' + item.name + '...');
            api.fetchSeriesSeasons(item).then(function(seasons) {
                seriesLoading = false;
                if (activeProfileId !== reqSeriesProfId || loadedCatSignature !== reqSeriesCatSig || getActiveContentModeId() !== 'series') {
                    return;
                }
                activeSeriesSeasons = Array.isArray(seasons) ? seasons.slice() : [];
                recordSeriesProgressFromSeasons(item, activeSeriesSeasons);
                seriesStack.push({
                    parentSeries: item,
                    rawItems: rawItems.slice(),
                    itemIdx: itemIdx,
                    itemFilterText: itemFilterText,
                    header: itemsHeaderEl ? itemsHeaderEl.textContent : 'Series'
                });
                itemFilterText = '';
                rawItems = seasons;
                itemIdx = 0;
                itemsFilterMemo = null;
                if (itemsListEl) {
                    itemsListEl._forceRebuild = true;
                }
                if (itemsHeaderEl) {
                    itemsHeaderEl.textContent = item.name + ' — Seasons';
                }
                applyColumnFilters();
                renderUI();
            }).catch(function(err) {
                seriesLoading = false;
                if (activeProfileId !== reqSeriesProfId || loadedCatSignature !== reqSeriesCatSig || getActiveContentModeId() !== 'series') {
                    return;
                }
                showOSD(item.name, 'Failed to load seasons: ' + err.message);
            });
        } else if (item.isSeason) {
            var episodes = [];
            var epList = Array.isArray(item.episodes) ? item.episodes : [];
            for (var i = 0; i < epList.length; i++) {
                episodes.push(buildEpisodeItemFromSeason(item, epList[i], i));
            }
            var seasonsPool = (item.parentSeries && Array.isArray(item.parentSeries.seasons) && item.parentSeries.seasons.length > 0) ?
                item.parentSeries.seasons :
                activeSeriesSeasons;
            var fullSeriesEpisodes = [];
            if (Array.isArray(seasonsPool) && seasonsPool.length > 0) {
                for (var sIdx = 0; sIdx < seasonsPool.length; sIdx++) {
                    var sObj = seasonsPool[sIdx];
                    if (!sObj) {
                        continue;
                    }
                    if (String(sObj.id) === String(item.id)) {
                        for (var ce = 0; ce < episodes.length; ce++) {
                            fullSeriesEpisodes.push(episodes[ce]);
                        }
                    } else {
                        var sEpList = Array.isArray(sObj.episodes) ? sObj.episodes : [];
                        for (var seIdx = 0; seIdx < sEpList.length; seIdx++) {
                            var builtOther = buildEpisodeItemFromSeason(sObj, sEpList[seIdx], seIdx);
                            if (sObj.name && String(builtOther.name).indexOf(sObj.name) === -1) {
                                builtOther = extendObj(builtOther, {
                                    name: sObj.name + ' • ' + builtOther.name
                                });
                            }
                            fullSeriesEpisodes.push(builtOther);
                        }
                    }
                }
            }
            var playlistToLink = fullSeriesEpisodes.length > 0 ? fullSeriesEpisodes : episodes.slice();
            for (var k = 0; k < playlistToLink.length - 1; k++) {
                playlistToLink[k].nextEpSnapshot = playlistToLink[k + 1];
            }
            activeSeriesPlaylist = playlistToLink;
            seriesStack.push({
                rawItems: rawItems.slice(),
                itemIdx: itemIdx,
                itemFilterText: itemFilterText,
                header: itemsHeaderEl ? itemsHeaderEl.textContent : 'Seasons'
            });
            itemFilterText = '';
            rawItems = episodes;
            var targetEpIdx = 0;
            var lastWatchedIdx = -1;
            var resumeEpIdx = -1;
            var playingEpIdx = -1;
            for (var eIdx = 0; eIdx < episodes.length; eIdx++) {
                var epObj = episodes[eIdx];
                if (currentPlayingItem && String(currentPlayingItem.id) === String(epObj.id)) {
                    playingEpIdx = eIdx;
                    break;
                }
                var epResume = getResumeInfo(epObj.id);
                if (epResume && epResume.pos > 15) {
                    resumeEpIdx = eIdx;
                }
                if (isItemWatched(epObj.id)) {
                    lastWatchedIdx = eIdx;
                }
            }
            if (playingEpIdx !== -1) {
                targetEpIdx = playingEpIdx;
            } else if (resumeEpIdx !== -1) {
                targetEpIdx = resumeEpIdx;
            } else if (lastWatchedIdx !== -1) {
                targetEpIdx = Math.min(episodes.length - 1, lastWatchedIdx + 1);
            }
            itemIdx = targetEpIdx;
            itemsFilterMemo = null;
            if (itemsListEl) {
                itemsListEl._forceRebuild = true;
            }
            if (itemsHeaderEl) {
                itemsHeaderEl.textContent = item.name + ' — Episodes';
            }
            applyColumnFilters();
            renderUI();
        }
    }
    function stepOutSeries() {
        if (seriesStack.length === 0) {
            return false;
        }
        var prev = seriesStack.pop();
        if (seriesStack.length === 0) {
            activeSeriesSeasons = [];
        }
        rawItems = prev.rawItems;
        itemIdx = prev.itemIdx;
        itemFilterText = prev.itemFilterText || '';
        itemsFilterMemo = null;
        if (itemsListEl) {
            itemsListEl._forceRebuild = true;
        }
        if (itemsHeaderEl) {
            itemsHeaderEl.textContent = prev.header;
        }
        applyColumnFilters();
        renderUI();
        return true;
    }

    function formatProfileSelectLabel(p) {
        if (!p) {
            return 'Profile';
        }
        var activePrefix = (p.id && p.id === activeProfileId) ? '● ' : '';
        var t = (p.type || 'stalker').toLowerCase();
        if (t === 'xtream') {
            return activePrefix + p.name + ' [Xtream: ' + (p.xtreamUser || 'No User') + ']';
        }
        if (t === 'm3u') {
            return activePrefix + p.name + ' [M3U: ' + (p.m3uFileName || (p.m3uUrl ? 'URL' : 'Empty')) + ']';
        }
        return activePrefix + p.name + ' [MAG: ' + (p.mac || 'No MAC') + ']';
    }

    function saveCurrentInputsToEditingProfile() {
        if (!profiles || editingProfileIndex < 0 || editingProfileIndex >= profiles.length) {
            return;
        }
        var p = profiles[editingProfileIndex];
        if (!p) {
            return;
        }
        if (selProviderTypeEl && selProviderTypeEl.value) {
            p.type = selProviderTypeEl.value;
        }
        if (inpProfileNameEl && typeof inpProfileNameEl.value === 'string') {
            p.name = inpProfileNameEl.value.trim() || ('Portal ' + (editingProfileIndex + 1));
        }
        if (inpPortalEl && typeof inpPortalEl.value === 'string') {
            p.portal = inpPortalEl.value.trim();
        }
        if (inpMacEl && typeof inpMacEl.value === 'string') {
            p.mac = inpMacEl.value.trim();
        }
        if (inpXtreamUrlEl && typeof inpXtreamUrlEl.value === 'string') {
            p.xtreamUrl = inpXtreamUrlEl.value.trim();
        }
        if (inpXtreamUserEl && typeof inpXtreamUserEl.value === 'string') {
            p.xtreamUser = inpXtreamUserEl.value.trim();
        }
        if (inpXtreamPassEl && typeof inpXtreamPassEl.value === 'string') {
            p.xtreamPass = inpXtreamPassEl.value.trim();
        }
        if (inpM3uUrlEl && typeof inpM3uUrlEl.value === 'string') {
            p.m3uUrl = inpM3uUrlEl.value.trim();
        }
        if (inpEpgUrlEl && typeof inpEpgUrlEl.value === 'string') {
            p.epgUrl = inpEpgUrlEl.value.trim();
        }
        if (inpProfileUaEl && typeof inpProfileUaEl.value === 'string') {
            p.userAgent = sanitizeHeaderString(inpProfileUaEl.value);
        }
        if (inpProfileRefererEl && typeof inpProfileRefererEl.value === 'string') {
            p.httpReferer = sanitizeHeaderString(inpProfileRefererEl.value);
        }
        if (selEpgOffsetEl) {
            p.epgOffsetHours = Number(selEpgOffsetEl.value) || 0;
        }
    }
