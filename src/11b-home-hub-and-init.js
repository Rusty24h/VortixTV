    // --- F8: Cross-Device Share Sync Code (VTX1:... & 6-Digit LAN Relay) ---
    var syncCodeModalOpen = false;
    function encodeUtf8ToBase64(str) {
        try {
            return btoa(unescape(encodeURIComponent(String(str || ''))));
        } catch (e) {
            return '';
        }
    }
    function decodeBase64ToUtf8(b64) {
        try {
            return decodeURIComponent(escape(atob(String(b64 || '').trim())));
        } catch (e) {
            return '';
        }
    }
    function buildPortableSyncCode(payloadObj) {
        var obj = payloadObj || buildBackupPayload();
        var jsonStr = JSON.stringify(obj);
        var b64 = encodeUtf8ToBase64(jsonStr);
        return b64 ? ('VTX1:' + b64) : '';
    }
    function parsePortableSyncCode(codeStr) {
        var raw = String(codeStr || '').trim();
        if (!raw) return null;
        if (raw.indexOf('VTX1:') === 0) {
            var decoded = decodeBase64ToUtf8(raw.slice(5));
            if (!decoded) return null;
            try {
                var parsed = JSON.parse(decoded);
                return (parsed && typeof parsed === 'object') ? parsed : null;
            } catch (e) {
                return null;
            }
        }
        if (raw.charAt(0) === '{') {
            try {
                var j = JSON.parse(raw);
                return (j && typeof j === 'object') ? j : null;
            } catch (e2) {
                return null;
            }
        }
        return null;
    }
    function applyPortableSyncCodeString(codeStr, skipReload) {
        var parsed = parsePortableSyncCode(codeStr);
        if (!parsed) {
            return false;
        }
        return applyRestoredBackupData(parsed, skipReload);
    }
    var syncCodeFocusRow = 1;
    var syncCodeFocusCol = 0;
    function getSyncCodeFocusGrid() {
        var inp = document.getElementById('inp-sync-code-text');
        var btnApply = document.getElementById('btn-sync-modal-apply');
        var btnClose = document.getElementById('btn-sync-modal-close');
        return [
            [inp].filter(Boolean),
            [btnApply, btnClose].filter(Boolean)
        ].filter(function(r) { return r.length > 0; });
    }
    function updateSyncCodeFocusVisuals() {
        var modal = document.getElementById('sync-code-modal');
        if (!modal) { return; }
        var prev = modal.querySelectorAll('.focused');
        for (var i = 0; i < prev.length; i++) {
            prev[i].classList.remove('focused');
        }
        var grid = getSyncCodeFocusGrid();
        if (grid.length === 0) { return; }
        if (syncCodeFocusRow < 0) { syncCodeFocusRow = 0; }
        if (syncCodeFocusRow >= grid.length) { syncCodeFocusRow = grid.length - 1; }
        var rowArr = grid[syncCodeFocusRow];
        if (syncCodeFocusCol < 0) { syncCodeFocusCol = 0; }
        if (syncCodeFocusCol >= rowArr.length) { syncCodeFocusCol = rowArr.length - 1; }
        if (rowArr[syncCodeFocusCol] && rowArr[syncCodeFocusCol].classList) {
            rowArr[syncCodeFocusCol].classList.add('focused');
        }
    }
    function handleSyncCodeModalKeydown(e, k) {
        if (k.isBack) {
            e.preventDefault();
            if (k.isInputFocused && document.activeElement && document.activeElement.blur) {
                document.activeElement.blur();
            } else {
                closeSyncCodeModal();
            }
            return true;
        }
        var grid = getSyncCodeFocusGrid();
        if (k.isInputFocused) {
            var activeInp = document.activeElement;
            if (k.isDown || k.isImeDone) {
                e.preventDefault();
                if (activeInp && activeInp.blur) { activeInp.blur(); }
                syncCodeFocusRow = Math.min(grid.length - 1, 1);
                syncCodeFocusCol = 0;
                updateSyncCodeFocusVisuals();
                return true;
            }
            if (k.isEnter && typeof applySyncCodeInput === 'function') {
                e.preventDefault();
                if (activeInp && activeInp.blur) { activeInp.blur(); }
                applySyncCodeInput();
                return true;
            }
            return false;
        }
        e.preventDefault();
        if (grid.length === 0) { return true; }
        if (k.isUp || k.isDown) {
            syncCodeFocusRow = (syncCodeFocusRow + 1) % grid.length;
            syncCodeFocusCol = Math.min(syncCodeFocusCol, grid[syncCodeFocusRow].length - 1);
            updateSyncCodeFocusVisuals();
        } else if (k.isLeft) {
            syncCodeFocusCol = (syncCodeFocusCol - 1 + grid[syncCodeFocusRow].length) % grid[syncCodeFocusRow].length;
            updateSyncCodeFocusVisuals();
        } else if (k.isRight) {
            syncCodeFocusCol = (syncCodeFocusCol + 1) % grid[syncCodeFocusRow].length;
            updateSyncCodeFocusVisuals();
        } else if (k.isEnter) {
            var el = grid[syncCodeFocusRow] && grid[syncCodeFocusRow][syncCodeFocusCol];
            if (el && el.id === 'inp-sync-code-text') {
                if (typeof el.focus === 'function') { el.focus(); }
            } else if (el && typeof el.click === 'function') {
                el.click();
            }
        }
        return true;
    }
    function parseLanSyncInputString(raw) {
        var val = String(raw || '').trim();
        if (!val) return null;
        var mHostPortCode = val.match(/^([0-9]{1,3}(?:\.[0-9]{1,3}){3}):(\d{2,5}):(\d{6})$/);
        if (mHostPortCode) {
            return { kind: 'lan_peer', host: mHostPortCode[1], port: parseInt(mHostPortCode[2], 10) || 3005, code: mHostPortCode[3] };
        }
        var mHostCode = val.match(/^([0-9]{1,3}(?:\.[0-9]{1,3}){3}):(\d{6})$/);
        if (mHostCode) {
            return { kind: 'lan_peer', host: mHostCode[1], port: 3005, code: mHostCode[2] };
        }
        if (/^\d{6}$/.test(val)) {
            return { kind: 'local_code', code: val };
        }
        if (val.indexOf('VTX1:') === 0 || val.charAt(0) === '{') {
            return { kind: 'portable', payload: val };
        }
        return null;
    }
    function openSyncCodeModal(mode) {
        syncCodeModalOpen = true;
        syncCodeFocusRow = (mode === 'import') ? 0 : 1;
        syncCodeFocusCol = (mode === 'import') ? 0 : 1;
        var modal = document.getElementById('sync-code-modal');
        var shortEl = document.getElementById('sync-modal-short-code');
        var inp = document.getElementById('inp-sync-code-text');
        var st = document.getElementById('sync-modal-status');
        if (modal) modal.classList.add('visible');
        if (mode === 'export') {
            var vtxCode = buildPortableSyncCode(buildBackupPayload());
            if (inp) inp.value = vtxCode;
            if (shortEl) shortEl.textContent = '...';
            if (st) st.textContent = 'Generating LAN sync code...';
            proxyFetch(api.proxyUrl + '/sync-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ payload: vtxCode })
            }).then(function(r) { return r.json(); }).then(function(d) {
                if (d && d.ok && d.code) {
                    var shareCode = d.lanShareCode || (d.lanIp ? (d.lanIp + ':' + d.code) : d.code);
                    if (shortEl) shortEl.textContent = shareCode;
                    if (st) st.textContent = 'Enter ' + shareCode + ' on another TV on the same Wi-Fi, or copy the VTX1 text.';
                } else {
                    if (shortEl) shortEl.textContent = 'OFFLINE';
                    if (st) st.textContent = 'Local proxy unavailable — copy the portable VTX1 text above.';
                }
            }).catch(function() {
                if (shortEl) shortEl.textContent = 'OFFLINE';
                if (st) st.textContent = 'Copy the portable VTX1 text above to import on another TV.';
            });
        } else {
            if (shortEl) shortEl.textContent = 'IMPORT';
            if (inp) inp.value = '';
            if (st) st.textContent = 'Enter LAN_IP:CODE (e.g. 192.168.1.50:482910), a 6-digit code, or VTX1:... text.';
        }
        updateSyncCodeFocusVisuals();
    }
    function closeSyncCodeModal() {
        syncCodeModalOpen = false;
        var inp = document.getElementById('inp-sync-code-text');
        if (inp && document.activeElement === inp && typeof inp.blur === 'function') {
            inp.blur();
        }
        var modal = document.getElementById('sync-code-modal');
        if (modal) modal.classList.remove('visible');
    }
    function applySyncCodeInput() {
        var inp = document.getElementById('inp-sync-code-text');
        var st = document.getElementById('sync-modal-status');
        var val = inp ? String(inp.value || '').trim() : '';
        if (!val) {
            if (st) st.textContent = '⚠ Enter IP:CODE, a 6-digit code, or paste VTX1:... text first.';
            return;
        }
        var parsedInput = parseLanSyncInputString(val);
        if (parsedInput && parsedInput.kind === 'lan_peer') {
            if (st) st.textContent = '⏳ Pulling sync package from ' + parsedInput.host + '...';
            var pullUrl = api.proxyUrl + '/sync-code/pull?host=' + encodeURIComponent(parsedInput.host) +
                '&port=' + encodeURIComponent(String(parsedInput.port || 3005)) +
                '&code=' + encodeURIComponent(parsedInput.code);
            proxyFetch(pullUrl, { method: 'GET' })
                .then(function(r) { return r.json(); })
                .then(function(d) {
                    if (d && d.ok && d.payload) {
                        if (applyPortableSyncCodeString(d.payload, false)) {
                            closeSyncCodeModal();
                        } else if (st) {
                            st.textContent = '⚠ Sync payload from peer TV could not be parsed.';
                        }
                    } else if (st) {
                        st.textContent = '✕ ' + ((d && d.error) ? d.error : 'Could not fetch sync code from peer TV');
                    }
                })
                .catch(function() {
                    if (st) st.textContent = '✕ Failed to contact peer TV on LAN.';
                });
            return;
        }
        if (parsedInput && parsedInput.kind === 'local_code') {
            if (st) st.textContent = '⏳ Fetching 6-digit LAN sync code ' + parsedInput.code + '...';
            proxyFetch(api.proxyUrl + '/sync-code?code=' + encodeURIComponent(parsedInput.code), { method: 'GET' })
                .then(function(r) { return r.json(); })
                .then(function(d) {
                    if (d && d.ok && d.payload) {
                        if (applyPortableSyncCodeString(d.payload, false)) {
                            closeSyncCodeModal();
                        } else if (st) {
                            st.textContent = '⚠ Sync payload could not be parsed.';
                        }
                    } else if (st) {
                        st.textContent = '✕ ' + ((d && d.error) ? d.error : '6-digit code not found');
                    }
                })
                .catch(function() {
                    if (st) st.textContent = '✕ Failed to contact local sync relay.';
                });
            return;
        }
        if (applyPortableSyncCodeString(val, false)) {
            closeSyncCodeModal();
        } else if (st) {
            st.textContent = '⚠ Invalid sync code. Expected IP:CODE, 6-digit code, or VTX1:... text.';
        }
    }

    // --- Feature #2: Bulk Category Prefix Filter ("Quick Clean" for Mega Portals) ---
    function isBuiltInOrVirtualCatId(catId) {
        var s = String(catId || '');
        if (!s || s === '*' || s === 'new' || s === 'cont' || s === 'fav' || s === 'rec') {
            return true;
        }
        if (s.indexOf('custom_') === 0) {
            return true;
        }
        return false;
    }

    function detectCategoryPrefixToken(rawTitle, depth) {
        var d = depth || 0;
        var title = String(rawTitle || '').replace(/\u00a0/g, ' ').trim();
        if (!title) return 'OTHER';
        // Remove leading ornamental stars/symbols/emojis
        title = title.replace(/^[\s★☆•●◆◇▶►✦✧🔥⚡🎬📺🌍🌐]+/, '').trim();
        if (!title) return 'OTHER';

        var WRAPPER_TOKENS = { VOD: 1, SRS: 1, SER: 1, MOV: 1, MOVIES: 1, SERIES: 1, EU: 1, AM: 1, AS: 1, AF: 1 };
        var BRAND_NORMALIZE = {
            PRIME: 'AMAZON', APPLE: 'APPLE+', DISNEY: 'DISNEY+', PARAMOUNT: 'PARAMOUNT+', DISCOVERY: 'DISCOVERY+',
            DOCUMENTARY: 'DOCU', ADULTS: 'ADULT', DEUTSCH: 'DE', GER: 'DE', GERMAN: 'DE', ITALY: 'IT', ITA: 'IT',
            ITALIAN: 'IT', PORTUGAL: 'PT', SPANISH: 'ES', ESP: 'ES', POLISH: 'PL', SWEDEN: 'SE', NETHERLAND: 'NL',
            NETHERLANDS: 'NL', NORWAY: 'NO', DENMARK: 'DK', FINLAND: 'FI', ROMANIA: 'RO', BULGARIA: 'BG', GREECE: 'GR',
            RUSSIA: 'RU', RUSSIAN: 'RU', ALB: 'AL', ALBANIA: 'AL', UKRAIN: 'UA', HUNGARIA: 'HU', SWISS: 'CH',
            AUSTRIA: 'AT', BELGIUM: 'BE', IRELAND: 'IE', CYPRUS: 'CY', MALTA: 'MT', CAN: 'CA', QUEBEC: 'CA',
            ENG: 'EN', ENGLISH: 'EN', ARB: 'AR', TUR: 'TR', TURKISH: 'TR', BRA: 'BR', BRAZIL: 'BR',
            IND: 'IN', INDIAN: 'IN', BOLLYWOOD: 'IN', PUNJABI: 'IN', 'EX-YU': 'EXYU', 'MULTI-LANG': 'MULTI', FIFA: 'SPORTS'
        };
        var normalizeTok = function(t) {
            if (BRAND_NORMALIZE[t]) return BRAND_NORMALIZE[t];
            if (t === 'ARABIC' && d > 0) return 'AR';
            return t;
        };

        // 0. Leading wrapped pipe prefix: "|UK| Sports", "|AR| Movies", "|4K| Cinema"
        var mWrapPipe = title.match(/^[\|┃│¦]\s*([A-Za-z0-9\/\+]{2,14})\s*[\|┃│¦](.*)$/);
        if (mWrapPipe && mWrapPipe[1]) {
            var wpTok = mWrapPipe[1].toUpperCase();
            if (d < 2 && WRAPPER_TOKENS[wpTok] && mWrapPipe[2] && mWrapPipe[2].trim()) {
                var wpSub = detectCategoryPrefixToken(mWrapPipe[2].trim(), d + 1);
                if (wpSub !== 'OTHER') return wpSub;
            }
            return normalizeTok(wpTok);
        }
        // Strip solitary leading pipe/separator before further matching
        title = title.replace(/^[\|┃│¦:\-–—•»›\s]+/, '').trim();
        if (!title) return 'OTHER';

        // 0b. Arabic mega-portal categories (e.g. رمضانك ..., مسلسلات عربية ..., أفلام ...)
        if (/^[\u0600-\u06FF]/.test(title)) {
            if (/^رمضان/.test(title)) {
                return 'RAMADAN';
            }
            return 'ARABIC';
        }

        // 1. Bracketed prefix: [UK] Sports, (AR) Movies, 【FR】 Cinema
        var mBracket = title.match(/^[\[\(\{【]\s*([A-Za-z0-9\/\+]{2,14})\s*[\]\)\}】]/);
        if (mBracket && mBracket[1]) {
            return normalizeTok(mBracket[1].toUpperCase());
        }

        // 2. Explicit separator prefix: "VOD | EN - Marvel", "SRS | RAMADAN", "EU | FR | Général", "UK | Sports"
        var mSep = title.match(/^([A-Za-z0-9][A-Za-z0-9\/\+]{0,13})\s*[\|┃│¦:\-–—\/•»›]\s*(.*)$/);
        if (mSep && mSep[1]) {
            var tok = mSep[1].toUpperCase();
            var rest = (mSep[2] || '').trim();
            if (d < 2 && WRAPPER_TOKENS[tok] && rest) {
                var innerTok = detectCategoryPrefixToken(rest, d + 1);
                if (innerTok !== 'OTHER') {
                    return innerTok;
                }
            }
            if (tok.length >= 2 && tok.length <= 14) {
                return normalizeTok(tok);
            }
        }

        // 3. Space-separated or inner-wrapper token normalization
        var mSpace = title.match(/^([A-Za-z0-9\/\+\-]{2,14})(?:\s+|$|[\[\(])/);
        if (mSpace && mSpace[1]) {
            var lead = mSpace[1].toUpperCase();
            if (lead === 'FOR' && /^FOR\s+ADULTS/i.test(title)) return 'ADULT';
            if (lead === 'STAND' && /^STAND\s+UP/i.test(title)) return 'COMEDY';
            if (lead === 'SOUTH' && /^SOUTH\s+INDIAN/i.test(title)) return 'IN';
            var normLead = normalizeTok(lead);
            if (normLead !== lead) return normLead;
            var KNOWN_PREFIXES = {
                UK: 1, US: 1, USA: 1, CA: 1, AR: 1, FR: 1, DE: 1,
                ES: 1, IT: 1, TR: 1, NL: 1, PT: 1, BR: 1,
                PL: 1, RU: 1, IN: 1, PK: 1, GR: 1, SE: 1, NO: 1, DK: 1, FI: 1,
                BE: 1, CH: 1, AT: 1, AU: 1, AUS: 1, NZ: 1, MX: 1, LA: 1, LAT: 1, RO: 1,
                BG: 1, HU: 1, CZ: 1, SK: 1, HR: 1, RS: 1, AL: 1, EXYU: 1, IR: 1, IL: 1,
                AF: 1, ZA: 1, JP: 1, KR: 1, CN: 1, PH: 1, TH: 1, VN: 1, ID: 1, MY: 1,
                EN: 1, EU: 1, INT: 1, ASIA: 1, WORLD: 1, GLOBAL: 1, MULTI: 1,
                '4K': 1, '8K': 1, UHD: 1, FHD: 1, HD: 1, VIP: 1, PPV: 1, '24/7': 1, XXX: 1, TOP: 1, IMDB: 1,
                SPORTS: 1, SPORT: 1, KIDS: 1, NEWS: 1, MOVIES: 1, SERIES: 1, MUSIC: 1, ANIME: 1,
                VOD: 1, LIVE: 1, BEIN: 1, OSN: 1, SKY: 1, HBO: 1, MAX: 1, NETFLIX: 1,
                DISNEY: 1, 'DISNEY+': 1, AMAZON: 1, 'APPLE+': 1, 'PARAMOUNT+': 1, 'DISCOVERY+': 1,
                PEACOCK: 1, SHAHID: 1, MARVEL: 1, VIAPLAY: 1, JOYN: 1, UNIVERSAL: 1, DREAMWORKS: 1,
                SHOWTIME: 1, NICKELODEON: 1, RAMADAN: 1, DOCU: 1, ADULT: 1,
                ARABIC: 1, FRENCH: 1, HORROR: 1, COMEDY: 1, ACTION: 1, DRAMA: 1
            };
            if (KNOWN_PREFIXES[lead] || d > 0) {
                return lead;
            }
            if (/^[A-Z]{2,3}$/.test(mSpace[1]) && mSpace[1].length <= 3 && /\s+\S+/.test(title)) {
                return lead;
            }
        }

        return 'OTHER';
    }

    function extractCategoryPrefixGroups(cats, hiddenMap) {
        var list = Array.isArray(cats) ? cats : [];
        var hMap = hiddenMap || {};
        var mapByPrefix = {};
        var prefixOrder = [];
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            if (!c || isBuiltInOrVirtualCatId(c.id)) {
                continue;
            }
            var idStr = String(c.id);
            var prefix = detectCategoryPrefixToken(c.title || c.name || '');
            if (!mapByPrefix[prefix]) {
                mapByPrefix[prefix] = {
                    prefix: prefix,
                    catIds: [],
                    totalCount: 0,
                    visibleCount: 0
                };
                prefixOrder.push(prefix);
            }
            var g = mapByPrefix[prefix];
            g.catIds.push(idStr);
            g.totalCount++;
            if (!hMap[idStr]) {
                g.visibleCount++;
            }
        }
        var groups = [];
        for (var j = 0; j < prefixOrder.length; j++) {
            var grp = mapByPrefix[prefixOrder[j]];
            grp.allVisible = grp.totalCount > 0 && grp.visibleCount === grp.totalCount;
            grp.someVisible = grp.visibleCount > 0;
            groups.push(grp);
        }
        groups.sort(function(a, b) {
            if (a.prefix === 'OTHER' && b.prefix !== 'OTHER') return 1;
            if (b.prefix === 'OTHER' && a.prefix !== 'OTHER') return -1;
            if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
            return a.prefix < b.prefix ? -1 : (a.prefix > b.prefix ? 1 : 0);
        });
        return groups;
    }

    function computeHiddenCatIdsFromPrefixSelection(cats, selectedPrefixMap, groups) {
        var list = Array.isArray(cats) ? cats : [];
        var selMap = selectedPrefixMap || {};
        var grpList = Array.isArray(groups) ? groups : extractCategoryPrefixGroups(list, {});
        var catPrefixLookup = {};
        for (var g = 0; g < grpList.length; g++) {
            var ids = grpList[g].catIds || [];
            for (var k = 0; k < ids.length; k++) {
                catPrefixLookup[String(ids[k])] = grpList[g].prefix;
            }
        }
        var hiddenIds = [];
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            if (!c || isBuiltInOrVirtualCatId(c.id)) {
                continue;
            }
            var idStr = String(c.id);
            var pfx = catPrefixLookup[idStr] || detectCategoryPrefixToken(c.title || c.name || '');
            if (selMap[pfx] === false) {
                hiddenIds.push(idStr);
            }
        }
        return hiddenIds;
    }

    function getRawCatsForPrefixMode(mId) {
        if (mId === 'live') {
            return (Array.isArray(liveGenres) && liveGenres.length > 0) ? liveGenres : (getActiveContentModeId() === 'live' ? rawCats : []);
        }
        if (mId === 'vod') {
            return (Array.isArray(vodCats) && vodCats.length > 0) ? vodCats : (getActiveContentModeId() === 'vod' ? rawCats : []);
        }
        if (mId === 'series') {
            return (Array.isArray(seriesCats) && seriesCats.length > 0) ? seriesCats : (getActiveContentModeId() === 'series' ? rawCats : []);
        }
        return rawCats || [];
    }

    function populateCatPrefixStateFromCats(mId, cats) {
        var hMap = (typeof getHiddenCatMap === 'function') ? getHiddenCatMap(mId) : {};
        catPrefixGroups = extractCategoryPrefixGroups(cats, hMap);
        catPrefixSelectedMap = {};
        for (var i = 0; i < catPrefixGroups.length; i++) {
            catPrefixSelectedMap[catPrefixGroups[i].prefix] = catPrefixGroups[i].someVisible;
        }
        catPrefixGridIdx = 0;
        if (catPrefixGroups.length === 0 && catPrefixFocusZone === 'grid') {
            catPrefixFocusZone = 'tabs';
        }
    }

    function loadCatPrefixModalMode(modeId) {
        var mId = (modeId === 'vod' || modeId === 'series' || modeId === 'live') ? modeId : getActiveContentModeId();
        catPrefixModalMode = mId;
        catPrefixLoading = false;
        var cats = getRawCatsForPrefixMode(mId);
        populateCatPrefixStateFromCats(mId, cats);
        if (catPrefixGroups.length === 0 && typeof api !== 'undefined' && api) {
            var fetchPromise = null;
            if (mId === 'vod' && typeof api.fetchVodCategories === 'function') {
                fetchPromise = api.fetchVodCategories();
            } else if (mId === 'series' && typeof api.fetchSeriesCategories === 'function') {
                fetchPromise = api.fetchSeriesCategories();
            } else if (mId === 'live' && typeof api.fetchLiveCatalog === 'function') {
                fetchPromise = api.fetchLiveCatalog(false).then(function(catalog) {
                    return (catalog && Array.isArray(catalog.genres)) ? catalog.genres : [];
                });
            }
            if (fetchPromise && typeof fetchPromise.then === 'function') {
                catPrefixLoading = true;
                renderCatPrefixFilterModal();
                fetchPromise.then(function(fetchedCats) {
                    var list = Array.isArray(fetchedCats) ? fetchedCats : [];
                    if (list.length > 0) {
                        if (mId === 'vod') vodCats = list;
                        else if (mId === 'series') seriesCats = list;
                        else liveGenres = list;
                    }
                    if (!catPrefixModalOpen || catPrefixModalMode !== mId) return;
                    catPrefixLoading = false;
                    populateCatPrefixStateFromCats(mId, list);
                    if (catPrefixGroups.length > 0 && catPrefixFocusZone === 'tabs') {
                        catPrefixFocusZone = 'grid';
                    }
                    renderCatPrefixFilterModal();
                }).catch(function() {
                    if (!catPrefixModalOpen || catPrefixModalMode !== mId) return;
                    catPrefixLoading = false;
                    renderCatPrefixFilterModal();
                });
                return;
            }
        }
        renderCatPrefixFilterModal();
    }

    function openCatPrefixFilterModal(modeOverride) {
        var modal = document.getElementById('cat-prefix-modal');
        if (!modal) return false;
        catPrefixModalOpen = true;
        catPrefixFocusZone = 'grid';
        catPrefixActionIdx = 2; // Apply Filter default
        catPrefixGridIdx = 0;
        modal.classList.add('visible');
        loadCatPrefixModalMode(modeOverride || getActiveContentModeId());
        return true;
    }

    function closeCatPrefixFilterModal() {
        var modal = document.getElementById('cat-prefix-modal');
        catPrefixModalOpen = false;
        catPrefixLoading = false;
        if (modal) modal.classList.remove('visible');
        return true;
    }

    function getCatPrefixGridColCount() {
        return 4;
    }

    function scrollCatPrefixCardIntoView(gridEl, cardEl) {
        if (!gridEl || !cardEl || !gridEl.getBoundingClientRect || !cardEl.getBoundingClientRect) return;
        var gRect = gridEl.getBoundingClientRect();
        var cRect = cardEl.getBoundingClientRect();
        var pad = 16;
        if (cRect.top < gRect.top + pad) {
            gridEl.scrollTop = Math.max(0, gridEl.scrollTop - ((gRect.top + pad) - cRect.top));
        } else if (cRect.bottom > gRect.bottom - pad) {
            gridEl.scrollTop = gridEl.scrollTop + (cRect.bottom - (gRect.bottom - pad));
        }
    }

    function renderCatPrefixFilterModal() {
        var tabsEl = document.getElementById('cat-prefix-mode-tabs');
        var gridEl = document.getElementById('cat-prefix-grid');
        var summaryEl = document.getElementById('cat-prefix-summary');
        var actionsEl = document.getElementById('cat-prefix-actions');
        if (!gridEl) return;

        if (tabsEl) {
            var tabBtns = tabsEl.querySelectorAll('.cat-prefix-tab');
            for (var t = 0; t < tabBtns.length; t++) {
                var tm = tabBtns[t].getAttribute('data-prefix-mode');
                tabBtns[t].classList.toggle('active', tm === catPrefixModalMode);
                tabBtns[t].classList.toggle('focused', catPrefixFocusZone === 'tabs' && tm === catPrefixModalMode);
            }
        }

        var totalCats = 0;
        var keptCats = 0;
        for (var c = 0; c < catPrefixGroups.length; c++) {
            totalCats += catPrefixGroups[c].totalCount;
            if (catPrefixSelectedMap[catPrefixGroups[c].prefix] !== false) {
                keptCats += catPrefixGroups[c].totalCount;
            }
        }
        if (summaryEl) {
            summaryEl.textContent = catPrefixLoading ? 'Loading...' : (keptCats + ' / ' + totalCats);
        }

        gridEl.innerHTML = '';
        if (catPrefixLoading) {
            var loadDiv = document.createElement('div');
            loadDiv.className = 'cat-prefix-empty';
            loadDiv.textContent = 'Loading categories from portal...';
            gridEl.appendChild(loadDiv);
        } else if (catPrefixGroups.length === 0) {
            var emptyDiv = document.createElement('div');
            emptyDiv.className = 'cat-prefix-empty';
            emptyDiv.textContent = tr('cat_prefix_empty', null, 'No loaded categories for this section yet. Open the section once to load its categories.');
            gridEl.appendChild(emptyDiv);
        } else {
            if (catPrefixGridIdx >= catPrefixGroups.length) {
                catPrefixGridIdx = Math.max(0, catPrefixGroups.length - 1);
            }
            var frag = document.createDocumentFragment ? document.createDocumentFragment() : null;
            for (var i = 0; i < catPrefixGroups.length; i++) {
                (function(grp, idx) {
                    var isSel = catPrefixSelectedMap[grp.prefix] !== false;
                    var isFoc = catPrefixFocusZone === 'grid' && idx === catPrefixGridIdx;
                    var card = document.createElement('button');
                    card.type = 'button';
                    card.className = 'cat-prefix-card' + (isSel ? ' selected' : '') + (isFoc ? ' focused' : '');
                    card.setAttribute('data-prefix-idx', String(idx));
                    var checkSpan = document.createElement('span');
                    checkSpan.className = 'cat-prefix-check';
                    checkSpan.textContent = isSel ? '✓' : '';
                    var labelSpan = document.createElement('span');
                    labelSpan.className = 'cat-prefix-name';
                    labelSpan.textContent = grp.prefix;
                    var countSpan = document.createElement('span');
                    countSpan.className = 'cat-prefix-count';
                    countSpan.textContent = String(grp.totalCount);
                    card.appendChild(checkSpan);
                    card.appendChild(labelSpan);
                    card.appendChild(countSpan);
                    card.onclick = function() {
                        catPrefixFocusZone = 'grid';
                        catPrefixGridIdx = idx;
                        catPrefixSelectedMap[grp.prefix] = !isSel;
                        renderCatPrefixFilterModal();
                    };
                    if (frag) frag.appendChild(card);
                    else gridEl.appendChild(card);
                })(catPrefixGroups[i], i);
            }
            if (frag) gridEl.appendChild(frag);
            var focCard = gridEl.querySelector('.cat-prefix-card.focused');
            if (focCard) {
                scrollCatPrefixCardIntoView(gridEl, focCard);
            }
        }

        if (actionsEl) {
            var actBtns = actionsEl.querySelectorAll('.cat-prefix-action-btn');
            for (var a = 0; a < actBtns.length; a++) {
                actBtns[a].classList.toggle('focused', catPrefixFocusZone === 'actions' && a === catPrefixActionIdx);
            }
        }
    }

    function setAllCatPrefixSelections(selectedVal) {
        for (var i = 0; i < catPrefixGroups.length; i++) {
            catPrefixSelectedMap[catPrefixGroups[i].prefix] = Boolean(selectedVal);
        }
        renderCatPrefixFilterModal();
    }

    function applyCatPrefixFilterSelection() {
        var mId = catPrefixModalMode || getActiveContentModeId();
        var cats = getRawCatsForPrefixMode(mId);
        var nextHidden = computeHiddenCatIdsFromPrefixSelection(cats, catPrefixSelectedMap, catPrefixGroups);
        hiddenCatsCache[mId] = nextHidden;
        hiddenCatsMapCache[mId] = null;
        catsFilterMemo = null;
        itemsFilterMemo = null;
        safeSetStorage(getProfileScopedKey('hidden_cats_' + mId), JSON.stringify(nextHidden));

        var totalEligible = 0;
        for (var i = 0; i < catPrefixGroups.length; i++) {
            totalEligible += catPrefixGroups[i].totalCount;
        }
        var keptCount = Math.max(0, totalEligible - nextHidden.length);
        if (mId === getActiveContentModeId()) {
            if (typeof applyColumnFilters === 'function') applyColumnFilters();
            if (catsListEl) catsListEl._forceRebuild = true;
            if (catIdx >= currentCats.length) catIdx = 0;
            if (typeof renderUI === 'function') renderUI();
            if (currentCats[catIdx] && typeof selectCategory === 'function') {
                selectCategory(catIdx, true);
            }
        }
        if (typeof scheduleBackupSyncToProxy === 'function') {
            scheduleBackupSyncToProxy();
        }
        closeCatPrefixFilterModal();
        showToast('✓ ' + tr('cat_prefix_applied_toast', { kept: keptCount, total: totalEligible }, 'Showing ' + keptCount + ' of ' + totalEligible + ' categories'));
        return true;
    }

    function handleCatPrefixFilterKeydown(e, nav) {
        if (!catPrefixModalOpen) return false;
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var n = nav || {};
        var cols = getCatPrefixGridColCount();
        var modeList = ['live', 'vod', 'series'];
        var actionCount = 4;

        if (n.isBack) {
            closeCatPrefixFilterModal();
            return true;
        }
        if (n.isGreen && catPrefixGroups.length > 0 && !catPrefixLoading) {
            applyCatPrefixFilterSelection();
            return true;
        }
        if (catPrefixFocusZone === 'tabs') {
            var curM = Math.max(0, modeList.indexOf(catPrefixModalMode));
            if (n.isLeft) {
                loadCatPrefixModalMode(modeList[(curM - 1 + modeList.length) % modeList.length]);
            } else if (n.isRight) {
                loadCatPrefixModalMode(modeList[(curM + 1) % modeList.length]);
            } else if (n.isUp) {
                catPrefixFocusZone = 'actions';
                catPrefixActionIdx = 2;
                renderCatPrefixFilterModal();
            } else if (n.isDown || n.isEnter) {
                catPrefixFocusZone = catPrefixGroups.length > 0 ? 'grid' : 'actions';
                renderCatPrefixFilterModal();
            }
            return true;
        }
        if (catPrefixFocusZone === 'grid') {
            var count = catPrefixGroups.length;
            if (count === 0) {
                catPrefixFocusZone = 'actions';
                renderCatPrefixFilterModal();
                return true;
            }
            if (n.isLeft) {
                catPrefixGridIdx = Math.max(0, catPrefixGridIdx - 1);
                renderCatPrefixFilterModal();
            } else if (n.isRight) {
                catPrefixGridIdx = Math.min(count - 1, catPrefixGridIdx + 1);
                renderCatPrefixFilterModal();
            } else if (n.isChUp) {
                catPrefixGridIdx = Math.max(0, catPrefixGridIdx - (cols * 4));
                renderCatPrefixFilterModal();
            } else if (n.isChDown) {
                catPrefixGridIdx = Math.min(count - 1, catPrefixGridIdx + (cols * 4));
                renderCatPrefixFilterModal();
            } else if (n.isUp) {
                if (catPrefixGridIdx - cols >= 0) {
                    catPrefixGridIdx -= cols;
                } else {
                    catPrefixFocusZone = 'tabs';
                }
                renderCatPrefixFilterModal();
            } else if (n.isDown) {
                if (catPrefixGridIdx + cols < count) {
                    catPrefixGridIdx += cols;
                } else {
                    catPrefixFocusZone = 'actions';
                }
                renderCatPrefixFilterModal();
            } else if (n.isEnter) {
                var grp = catPrefixGroups[catPrefixGridIdx];
                if (grp) {
                    catPrefixSelectedMap[grp.prefix] = !(catPrefixSelectedMap[grp.prefix] !== false);
                    renderCatPrefixFilterModal();
                }
            }
            return true;
        }
        if (catPrefixFocusZone === 'actions') {
            if (n.isLeft) {
                catPrefixActionIdx = Math.max(0, catPrefixActionIdx - 1);
                renderCatPrefixFilterModal();
            } else if (n.isRight) {
                catPrefixActionIdx = Math.min(actionCount - 1, catPrefixActionIdx + 1);
                renderCatPrefixFilterModal();
            } else if (n.isUp) {
                catPrefixFocusZone = catPrefixGroups.length > 0 ? 'grid' : 'tabs';
                renderCatPrefixFilterModal();
            } else if (n.isDown) {
                catPrefixFocusZone = 'tabs';
                renderCatPrefixFilterModal();
            } else if (n.isEnter) {
                if (catPrefixActionIdx === 0) setAllCatPrefixSelections(true);
                else if (catPrefixActionIdx === 1) setAllCatPrefixSelections(false);
                else if (catPrefixActionIdx === 2) applyCatPrefixFilterSelection();
                else closeCatPrefixFilterModal();
            }
            return true;
        }
        return true;
    }

    try {
        window.__vortixCatPrefix = {
            detectPrefix: detectCategoryPrefixToken,
            extractGroups: extractCategoryPrefixGroups,
            computeHiddenIds: computeHiddenCatIdsFromPrefixSelection,
            open: openCatPrefixFilterModal,
            close: closeCatPrefixFilterModal,
            apply: applyCatPrefixFilterSelection,
            setAll: setAllCatPrefixSelections,
            seedPreviewCats: function(mId, cats) {
                if (!Array.isArray(cats)) return;
                if (mId === 'vod') vodCats = cats.slice();
                else if (mId === 'series') seriesCats = cats.slice();
                else liveGenres = cats.slice();
            },
            getState: function() {
                return {
                    open: Boolean(catPrefixModalOpen),
                    mode: catPrefixModalMode,
                    loading: Boolean(catPrefixLoading),
                    groupCount: catPrefixGroups.length,
                    focusZone: catPrefixFocusZone,
                    gridIdx: catPrefixGridIdx,
                    actionIdx: catPrefixActionIdx
                };
            }
        };
    } catch (eExposeCatPfx) {}

    function syncTiviMateSettingsInputs() {
        if (selStreamFormatEl) selStreamFormatEl.value = getPreferredLiveStreamFormat();
        if (selVodBufferSizeEl) selVodBufferSizeEl.value = getPreferredVodBufferSize();
        if (selStreamHealthHudEl) selStreamHealthHudEl.value = isStreamHealthHudPrefEnabled() ? 'on' : 'off';
        if (selEpgTransparencyEl) selEpgTransparencyEl.value = localStorage.getItem('cfg_epg_transparency') || 'opaque';
        if (selEpgMiniPlayerEl) selEpgMiniPlayerEl.value = localStorage.getItem('cfg_epg_mini_player') || 'on';
        if (selGuideOverlayModeEl) selGuideOverlayModeEl.value = localStorage.getItem('cfg_guide_overlay_mode') || 'standard';
        if (selMergedPlaylistsEl) selMergedPlaylistsEl.value = localStorage.getItem('cfg_merged_playlists') || 'off';
        if (selGuidePipEl) selGuidePipEl.value = localStorage.getItem('cfg_guide_pip') || 'on';
        if (selDedupChannelsEl) selDedupChannelsEl.value = localStorage.getItem('cfg_dedup_channels') || 'off';
        if (selEpgFuzzyEl) selEpgFuzzyEl.value = localStorage.getItem('cfg_epg_fuzzy') || 'on';
        if (selAudioDelayEl) selAudioDelayEl.value = String(audioSyncDelayMs || 0);
        if (selAudioPassthroughEl) selAudioPassthroughEl.value = localStorage.getItem('cfg_audio_passthrough') || 'auto';
        if (selAfrModeEl) selAfrModeEl.value = localStorage.getItem('cfg_afr_mode') || 'off';
        if (selTimeshiftEnabledEl) selTimeshiftEnabledEl.value = localStorage.getItem('cfg_timeshift_enabled') || 'on';
        if (selAutoReconnectEl) selAutoReconnectEl.value = String(getAutoReconnectMaxAttempts());
        if (selAutoBootEl) selAutoBootEl.value = localStorage.getItem('cfg_auto_boot') || 'off';
        if (inpEpgExtraUrlsEl) inpEpgExtraUrlsEl.value = localStorage.getItem('cfg_epg_extra_urls') || '';
        if (selLogoPriorityEl) selLogoPriorityEl.value = localStorage.getItem('cfg_logo_priority') || 'playlist';
        if (inpNasTargetEl) inpNasTargetEl.value = localStorage.getItem('cfg_nas_target') || '';
        if (inpNasUserEl) inpNasUserEl.value = localStorage.getItem('cfg_nas_user') || '';
        if (inpNasPassEl) inpNasPassEl.value = localStorage.getItem('cfg_nas_pass') || '';
        if (selNasAutoExportEl) selNasAutoExportEl.value = localStorage.getItem('cfg_nas_auto_export') || 'off';
        if (inpTmdbKeyEl) inpTmdbKeyEl.value = localStorage.getItem('cfg_tmdb_api_key') || '';
        if (inpOpensubKeyEl) inpOpensubKeyEl.value = localStorage.getItem('cfg_opensub_api_key') || '';
        if (inpOpensubUserEl) inpOpensubUserEl.value = localStorage.getItem('cfg_opensub_user') || '';
        if (inpOpensubPassEl) inpOpensubPassEl.value = localStorage.getItem('cfg_opensub_pass') || '';
        if (inpTraktClientIdEl) inpTraktClientIdEl.value = localStorage.getItem('cfg_trakt_client_id') || '';
        if (inpTraktUserEl) inpTraktUserEl.value = localStorage.getItem('cfg_trakt_user') || '';
        if (inpTraktTokenEl) inpTraktTokenEl.value = localStorage.getItem('cfg_trakt_token') || '';
        if (selClockFormatEl) selClockFormatEl.value = clockFormatPref || (localStorage.getItem('cfg_clock_format') === '12h' ? '12h' : '24h');
        if (selDefaultVodLayoutEl) selDefaultVodLayoutEl.value = (vodViewMode === 'list') ? 'list' : 'grid';
        var selAmbSyncEl = document.getElementById('sel-ambient-timeout');
        if (selAmbSyncEl && typeof getAmbientTimeoutMin === 'function') {
            selAmbSyncEl.value = String(getAmbientTimeoutMin());
        }
        if (selHideEmptyCatsEl) selHideEmptyCatsEl.value = hideEmptyCatsPref ? 'on' : 'off';
        if (selHideAdultCatsEl) selHideAdultCatsEl.value = hideAdultCatsPref ? 'on' : 'off';
        if (selAudioNightModeEl) selAudioNightModeEl.value = audioNightModePref || 'off';
        if (selDefaultAspectEl) selDefaultAspectEl.value = localStorage.getItem('cfg_default_aspect') || currentAspect || 'PLAYER_DISPLAY_MODE_LETTER_BOX';
        if (selAspectCycleModesEl) selAspectCycleModesEl.value = (typeof normalizeAspectCycleModesPref === 'function') ? normalizeAspectCycleModesPref(localStorage.getItem('cfg_aspect_cycle_modes') || aspectCycleModesPref) : (localStorage.getItem('cfg_aspect_cycle_modes') || aspectCycleModesPref || 'all');
        if (selDpadLiveActionEl) selDpadLiveActionEl.value = (typeof normalizeDpadLiveActionPref === 'function') ? normalizeDpadLiveActionPref(localStorage.getItem('cfg_dpad_live_action') || dpadLiveActionPref) : (localStorage.getItem('cfg_dpad_live_action') || dpadLiveActionPref || 'switch_channel');
        if (selAutoplayNextEl) selAutoplayNextEl.value = autoPlayNextPref ? 'on' : 'off';
        if (selNextEpCountdownEl) selNextEpCountdownEl.value = String(nextEpCountdownSecPref || 10);
        if (selZapDelayEl) selZapDelayEl.value = String(typeof zapDelayMsPref === 'number' ? zapDelayMsPref : 480);
        if (selDefaultSleepTimerEl) selDefaultSleepTimerEl.value = String(defaultSleepTimerMinPref || 0);
        if (selSubDualEnabledEl) selSubDualEnabledEl.value = subtitleDualEnabled ? 'on' : 'off';
        if (selSubSecondaryLangEl) selSubSecondaryLangEl.value = subtitleSecondaryLang || 'eng';
        if (selSubOffsetPxEl) selSubOffsetPxEl.value = String(subtitleOffsetPx || 0);
        if (selEpgRefreshIntervalEl) selEpgRefreshIntervalEl.value = String(typeof epgRefreshIntervalHoursPref === 'number' ? epgRefreshIntervalHoursPref : 12);
        if (selCookieRefreshIntervalEl && typeof getCookieRefreshIntervalMin === 'function') selCookieRefreshIntervalEl.value = String(getCookieRefreshIntervalMin());
        if (selHideLockedPreviewsEl) selHideLockedPreviewsEl.value = hideLockedPreviewsPref ? 'on' : 'off';
        if (selBackupReminderEl) selBackupReminderEl.value = String(backupReminderDaysPref || 0);
        if (typeof refreshCacheAndBackupStatusUi === 'function') { refreshCacheAndBackupStatusUi(); }
    }
    function persistTiviMateSettingsFromInputs(prof) {
        if (selStreamFormatEl) {
            var prevStreamFmt = getPreferredLiveStreamFormat();
            var nextStreamFmt = normalizeLiveStreamFormatPref(selStreamFormatEl.value);
            safeSetStorage('cfg_stream_format', nextStreamFmt);
            if (prevStreamFmt !== nextStreamFmt && typeof showToast === 'function') {
                var sfOpt = selStreamFormatEl.options && selStreamFormatEl.options[selStreamFormatEl.selectedIndex];
                var sfLabel = sfOpt ? sfOpt.textContent : nextStreamFmt.toUpperCase();
                showToast(tr('stream_format_label', null, 'Live Stream Format') + ': ' + sfLabel);
            }
        }
        if (selVodBufferSizeEl) {
            var prevVodBuf = getPreferredVodBufferSize();
            var nextVodBuf = normalizeVodBufferSizePref(selVodBufferSizeEl.value);
            vodBufferSizePref = nextVodBuf;
            safeSetStorage('cfg_vod_buffer_size', nextVodBuf);
            if (prevVodBuf !== nextVodBuf && typeof showToast === 'function') {
                var vbOpt = selVodBufferSizeEl.options && selVodBufferSizeEl.options[selVodBufferSizeEl.selectedIndex];
                var vbLabel = vbOpt ? vbOpt.textContent : getVodBufferConfig(nextVodBuf).label;
                showToast(tr('vod_buffer_size', null, 'VOD Buffer Size') + ': ' + vbLabel);
            }
        }
        if (selStreamHealthHudEl) {
            var wantHudOn = selStreamHealthHudEl.value === 'on';
            safeSetStorage('cfg_stream_health_hud', wantHudOn ? 'on' : 'off');
            if (Boolean(statsHudVisible) !== wantHudOn) {
                toggleStatsHud(wantHudOn, false);
            }
        }
        if (selEpgTransparencyEl) safeSetStorage('cfg_epg_transparency', selEpgTransparencyEl.value);
        if (selEpgMiniPlayerEl) safeSetStorage('cfg_epg_mini_player', selEpgMiniPlayerEl.value);
        if (selGuideOverlayModeEl) safeSetStorage('cfg_guide_overlay_mode', selGuideOverlayModeEl.value);
        if (selMergedPlaylistsEl) safeSetStorage('cfg_merged_playlists', selMergedPlaylistsEl.value);
        if (selGuidePipEl) {
            safeSetStorage('cfg_guide_pip', selGuidePipEl.value);
            if (typeof syncGuideMiniPipState === 'function') {
                syncGuideMiniPipState();
            }
        }
        if (selDedupChannelsEl) {
            var prevDedupOn = (typeof isChannelDedupEnabled === 'function') ? isChannelDedupEnabled() : false;
            var nextDedupVal = (selDedupChannelsEl.value === 'on') ? 'on' : 'off';
            safeSetStorage('cfg_dedup_channels', nextDedupVal);
            if (prevDedupOn !== (nextDedupVal === 'on') && typeof invalidateCatalogCacheForDedupToggle === 'function') {
                invalidateCatalogCacheForDedupToggle(prof);
            }
        }
        if (selEpgFuzzyEl) safeSetStorage('cfg_epg_fuzzy', selEpgFuzzyEl.value);
        if (selAudioDelayEl) applyAudioSyncDelayMs(Number(selAudioDelayEl.value) || 0);
        if (selAudioPassthroughEl) safeSetStorage('cfg_audio_passthrough', selAudioPassthroughEl.value);
        if (selAfrModeEl) safeSetStorage('cfg_afr_mode', selAfrModeEl.value);
        if (selTimeshiftEnabledEl) safeSetStorage('cfg_timeshift_enabled', selTimeshiftEnabledEl.value);
        if (selAutoReconnectEl) safeSetStorage('cfg_auto_reconnect', selAutoReconnectEl.value);
        if (selAutoBootEl) applyAutoBootPreference(selAutoBootEl.value);
        if (inpEpgExtraUrlsEl) {
            var extraUrls = String(inpEpgExtraUrlsEl.value || '').trim();
            safeSetStorage('cfg_epg_extra_urls', extraUrls);
            if (prof) prof.extraEpgUrls = extraUrls;
        }
        if (selLogoPriorityEl) {
            cachedLogoPriorityPref = selLogoPriorityEl.value || 'playlist';
            safeSetStorage('cfg_logo_priority', cachedLogoPriorityPref);
        }
        if (inpNasTargetEl) safeSetStorage('cfg_nas_target', String(inpNasTargetEl.value || '').trim());
        if (inpNasUserEl) safeSetStorage('cfg_nas_user', String(inpNasUserEl.value || '').trim());
        if (inpNasPassEl) safeSetStorage('cfg_nas_pass', String(inpNasPassEl.value || ''));
        if (selNasAutoExportEl) safeSetStorage('cfg_nas_auto_export', selNasAutoExportEl.value);
        if (inpTmdbKeyEl) safeSetStorage('cfg_tmdb_api_key', String(inpTmdbKeyEl.value || '').trim());
        var prevOsKey = String(localStorage.getItem('cfg_opensub_api_key') || '').trim();
        var prevOsUser = String(localStorage.getItem('cfg_opensub_user') || '').trim();
        var prevOsPass = String(localStorage.getItem('cfg_opensub_pass') || '');
        if (inpOpensubKeyEl) safeSetStorage('cfg_opensub_api_key', String(inpOpensubKeyEl.value || '').trim());
        if (inpOpensubUserEl) safeSetStorage('cfg_opensub_user', String(inpOpensubUserEl.value || '').trim());
        if (inpOpensubPassEl) safeSetStorage('cfg_opensub_pass', String(inpOpensubPassEl.value || ''));
        var nextOsKey = String(localStorage.getItem('cfg_opensub_api_key') || '').trim();
        var nextOsUser = String(localStorage.getItem('cfg_opensub_user') || '').trim();
        var nextOsPass = String(localStorage.getItem('cfg_opensub_pass') || '');
        if (prevOsKey !== nextOsKey || prevOsUser !== nextOsUser || prevOsPass !== nextOsPass) {
            safeSetStorage('cfg_opensub_token', '');
            safeSetStorage('cfg_opensub_base_url', '');
        }
        if (inpTraktClientIdEl) safeSetStorage('cfg_trakt_client_id', String(inpTraktClientIdEl.value || '').trim());
        if (inpTraktUserEl) safeSetStorage('cfg_trakt_user', String(inpTraktUserEl.value || '').trim());
        if (inpTraktTokenEl) safeSetStorage('cfg_trakt_token', String(inpTraktTokenEl.value || '').trim());
        if (selClockFormatEl) {
            clockFormatPref = (selClockFormatEl.value === '12h') ? '12h' : '24h';
            safeSetStorage('cfg_clock_format', clockFormatPref);
            if (typeof updateClock === 'function') { updateClock(); }
        }
        if (selDefaultVodLayoutEl) {
            vodViewMode = (selDefaultVodLayoutEl.value === 'list') ? 'list' : 'grid';
            safeSetStorage('cfg_vod_view', vodViewMode);
        }
        if (selHideEmptyCatsEl) {
            hideEmptyCatsPref = (selHideEmptyCatsEl.value === 'on');
            safeSetStorage('cfg_hide_empty_cats', hideEmptyCatsPref ? 'on' : 'off');
        }
        if (selHideAdultCatsEl) {
            hideAdultCatsPref = (selHideAdultCatsEl.value === 'on');
            safeSetStorage('cfg_hide_adult_cats', hideAdultCatsPref ? 'on' : 'off');
        }
        if (selAudioNightModeEl) {
            var nmVal = selAudioNightModeEl.value || 'off';
            audioNightModePref = (nmVal === 'gentle' || nmVal === 'night') ? nmVal : 'off';
            safeSetStorage('cfg_audio_night_mode', audioNightModePref);
            if (typeof applyAudioNightModeToVideo === 'function' && shakaVideoEl) { applyAudioNightModeToVideo(shakaVideoEl, audioNightModePref); }
        }
        if (selDefaultAspectEl) {
            currentAspect = selDefaultAspectEl.value || 'PLAYER_DISPLAY_MODE_LETTER_BOX';
            safeSetStorage('cfg_default_aspect', currentAspect);
            if (typeof applyCurrentAspectRatioToPlayers === 'function') { applyCurrentAspectRatioToPlayers(); }
        }
        if (selAspectCycleModesEl) {
            aspectCycleModesPref = (typeof normalizeAspectCycleModesPref === 'function')
                ? normalizeAspectCycleModesPref(selAspectCycleModesEl.value)
                : (selAspectCycleModesEl.value || 'all');
            safeSetStorage('cfg_aspect_cycle_modes', aspectCycleModesPref);
        }
        if (selDpadLiveActionEl) {
            dpadLiveActionPref = (typeof normalizeDpadLiveActionPref === 'function')
                ? normalizeDpadLiveActionPref(selDpadLiveActionEl.value)
                : (selDpadLiveActionEl.value === 'show_info' ? 'show_info' : 'switch_channel');
            safeSetStorage('cfg_dpad_live_action', dpadLiveActionPref);
        }
        if (selAutoplayNextEl) {
            autoPlayNextPref = (selAutoplayNextEl.value !== 'off');
            safeSetStorage('cfg_autoplay_next', autoPlayNextPref ? 'on' : 'off');
        }
        if (selNextEpCountdownEl) {
            nextEpCountdownSecPref = Number(selNextEpCountdownEl.value) || 10;
            safeSetStorage('cfg_next_ep_countdown', String(nextEpCountdownSecPref));
        }
        if (selZapDelayEl) {
            var zd = Number(selZapDelayEl.value);
            zapDelayMsPref = (isFinite(zd) && zd >= 0) ? zd : 480;
            safeSetStorage('cfg_zap_delay_ms', String(zapDelayMsPref));
        }
        if (selDefaultSleepTimerEl) {
            defaultSleepTimerMinPref = Number(selDefaultSleepTimerEl.value) || 0;
            safeSetStorage('cfg_default_sleep_timer', String(defaultSleepTimerMinPref));
        }
        if (selSubDualEnabledEl) {
            subtitleDualEnabled = (selSubDualEnabledEl.value === 'on');
            safeSetStorage('cfg_sub_dual_enabled', subtitleDualEnabled ? 'on' : 'off');
        }
        if (selSubSecondaryLangEl) {
            subtitleSecondaryLang = selSubSecondaryLangEl.value || 'eng';
            safeSetStorage('cfg_sub_secondary_lang', subtitleSecondaryLang);
        }
        if (selSubOffsetPxEl) {
            subtitleOffsetPx = Math.max(-60, Math.min(120, Math.round((Number(selSubOffsetPxEl.value) || 0) / 10) * 10));
            safeSetStorage('cfg_sub_offset_px', String(subtitleOffsetPx));
        }
        if (selEpgRefreshIntervalEl) {
            var erh = Number(selEpgRefreshIntervalEl.value);
            epgRefreshIntervalHoursPref = (isFinite(erh) && erh >= 0) ? erh : 12;
            safeSetStorage('cfg_epg_refresh_hours', String(epgRefreshIntervalHoursPref));
        }
        if (selHideLockedPreviewsEl) {
            hideLockedPreviewsPref = (selHideLockedPreviewsEl.value !== 'off');
            safeSetStorage('cfg_hide_locked_previews', hideLockedPreviewsPref ? 'on' : 'off');
        }
        if (selBackupReminderEl) {
            backupReminderDaysPref = Number(selBackupReminderEl.value) || 0;
            safeSetStorage('cfg_backup_reminder_days', String(backupReminderDaysPref));
            if (typeof refreshCacheAndBackupStatusUi === 'function') { refreshCacheAndBackupStatusUi(); }
        }
        var selAmbPersistEl = document.getElementById('sel-ambient-timeout');
        if (selAmbPersistEl && typeof setAmbientTimeoutMin === 'function') {
            setAmbientTimeoutMin(selAmbPersistEl.value, true);
        }
        if (selCookieRefreshIntervalEl && typeof setCookieRefreshIntervalMin === 'function') {
            setCookieRefreshIntervalMin(selCookieRefreshIntervalEl.value, true);
        }
        applyEpgAndGuideVisualPrefs();
        applyAudioPassthroughAndAfr();
        applyAllChannelOverridesToList(allChannels);
        syncGuideMiniPipState();
    }
    function cycleSelectOption(selEl) {
        if (!selEl || !selEl.options || selEl.options.length === 0) return false;
        selEl.selectedIndex = (selEl.selectedIndex + 1) % selEl.options.length;
        try {
            selEl.dispatchEvent(new Event('change'));
            return true;
        } catch (eEv) {
            return false;
        }
    }
    function handleTiviMateSettingsEnter(focusedEl) {
        if (!focusedEl) return false;
        if (focusedEl.getAttribute && (focusedEl.getAttribute('data-sub-preset') || focusedEl.getAttribute('data-sub-color'))) {
            if (typeof focusedEl.onclick === 'function') {
                focusedEl.onclick();
            } else if (typeof focusedEl.click === 'function') {
                focusedEl.click();
            }
            return true;
        }
        if (typeof btnSubResetDefaultsEl !== 'undefined' && focusedEl === btnSubResetDefaultsEl) {
            if (typeof btnSubResetDefaultsEl.onclick === 'function') {
                btnSubResetDefaultsEl.onclick();
            }
            return true;
        }
        if (focusedEl === btnClearEpgPosterCacheEl) {
            if (typeof clearEpgAndPosterCache === 'function') { clearEpgAndPosterCache(true); }
            return true;
        }
        if (focusedEl === btnOpenCatPrefixEl) {
            openCatPrefixFilterModal();
            return true;
        }
        if (focusedEl === btnOpenKeymapEl) {
            openKeymapModal();
            return true;
        }
        if (focusedEl === btnNasTestEl) {
            saveAndTestNasTarget();
            return true;
        }
        if (focusedEl === btnOpensubLoginEl) {
            persistTiviMateSettingsFromInputs(profiles[editingProfileIndex]);
            loginOpenSubtitlesAccount(false);
            return true;
        }
        if (focusedEl === btnTraktSyncEl) {
            persistTiviMateSettingsFromInputs(profiles[editingProfileIndex]);
            syncTraktAllWatched();
            return true;
        }
        if (focusedEl === btnSyncExportEl) {
            openSyncCodeModal('export');
            return true;
        }
        if (focusedEl === btnSyncImportEl) {
            openSyncCodeModal('import');
            return true;
        }
        if (focusedEl === btnRunSpeedDiagEl) {
            runNetworkSpeedDiagnostics();
            return true;
        }
        if (focusedEl === btnApplyDiagBuffersEl) {
            applyRecommendedDiagnosticBuffers();
            return true;
        }
        var cycleList = [
            selStreamFormatEl, selVodBufferSizeEl, selStreamHealthHudEl,
            selEpgTransparencyEl, selEpgMiniPlayerEl, selGuideOverlayModeEl, selMergedPlaylistsEl,
            selGuidePipEl, selDedupChannelsEl, selEpgFuzzyEl,
            selClockFormatEl, selDefaultVodLayoutEl, selHideEmptyCatsEl, selHideAdultCatsEl,
            selAudioDelayEl, selAudioPassthroughEl, selAfrModeEl, selAudioNightModeEl, selDefaultAspectEl, selAspectCycleModesEl, selDpadLiveActionEl,
            selAutoplayNextEl, selNextEpCountdownEl, selZapDelayEl, selDefaultSleepTimerEl,
            selTimeshiftEnabledEl,
            selAutoReconnectEl, selAutoBootEl, selLogoPriorityEl, selEpgRefreshIntervalEl, selNasAutoExportEl,
            selHideLockedPreviewsEl, selBackupReminderEl,
            selSubDualEnabledEl, selSubSecondaryLangEl, selSubOffsetPxEl,
            selSubColorEl, selSubSizeEl, selSubFontEl, selSubTextOpacityEl,
            selSubBgOpacityEl, selSubBgColorEl, selSubEdgeEl, selSubPosEl, selSubDelayEl
        ];
        for (var i = 0; i < cycleList.length; i++) {
            if (focusedEl && focusedEl === cycleList[i]) {
                var dispatched = cycleSelectOption(focusedEl);
                if (!dispatched && typeof focusedEl.onchange === 'function') {
                    focusedEl.onchange();
                }
                persistTiviMateSettingsFromInputs(profiles[editingProfileIndex]);
                return true;
            }
        }
        return false;
    }

    // --- Feature #5: Unified Home Hub + Live Sports & Events Spotlight ---
    var SPORTS_DISCIPLINE_RULES = [
        { key: 'football', icon: '\u26BD', label: 'FOOTBALL', accent: '#22c55e', re: /\b(?:champions\s*league|europa\s*league|conference\s*league|premier\s*league|la\s*liga|laliga|serie\s*a|bundesliga|ligue\s*1|fa\s*cup|carabao\s*cup|copa\s*del\s*rey|coppa\s*italia|dfb[\s-]?pokal|world\s*cup|nations\s*league|afcon|copa\s*am[e\u00e9]rica|eredivisie|primeira\s*liga|\bmls\b|el\s*cl[a\u00e1]sico|soccer|football|futebol|f[u\u00fa]tbol|fussball|calcio)\b/i },
        { key: 'f1', icon: '\uD83C\uDFCE', label: 'F1 / MOTOR', accent: '#ef4444', re: /\b(?:formula\s*1|f1\b|grand\s*prix|motogp|moto\s*[23]|nascar|indycar|\bwrc\b|rally|le\s*mans|superbike|wsbk|qualifying|sprint\s*race)\b/i },
        { key: 'nba', icon: '\uD83C\uDFC0', label: 'BASKETBALL', accent: '#f97316', re: /\b(?:nba|wnba|euroleague|basketball|ncaa\s*basketball|fiba|baloncesto)\b/i },
        { key: 'ufc', icon: '\uD83E\uDD4A', label: 'COMBAT', accent: '#ec4899', re: /\b(?:ufc|mma|bellator|pfl|boxing|fight\s*night|heavyweight|wwe|aew|wrestling|kickboxing|muay\s*thai|one\s*championship)\b/i },
        { key: 'tennis', icon: '\uD83C\uDFBE', label: 'TENNIS', accent: '#eab308', re: /\b(?:atp|wta|wimbledon|roland\s*garros|french\s*open|australian\s*open|us\s*open\s*tennis|grand\s*slam|davis\s*cup|tennis)\b/i },
        { key: 'nfl', icon: '\uD83C\uDFC8', label: 'NFL / RUGBY', accent: '#3b82f6', re: /\b(?:nfl|super\s*bowl|college\s*football|rugby|six\s*nations|premiership\s*rugby)\b/i },
        { key: 'nhl', icon: '\uD83C\uDFD2', label: 'HOCKEY', accent: '#06b6d4', re: /\b(?:nhl|stanley\s*cup|ice\s*hockey|khl|hockey)\b/i },
        { key: 'cricket', icon: '\uD83C\uDFCF', label: 'CRICKET', accent: '#10b981', re: /\b(?:ipl|cricket|test\s*match|t20|odi\s*cricket|the\s*ashes|big\s*bash)\b/i },
        { key: 'golf', icon: '\u26F3', label: 'GOLF', accent: '#84cc16', re: /\b(?:pga\s*tour|pga|ryder\s*cup|lpga|liv\s*golf|the\s*masters|golf)\b/i }
    ];
    var SPORTS_NETWORK_RE = /\b(?:sports?|espn|bein|dazn|sky\s*sport|tnt\s*sport|bt\s*sport|eurosport|canal\+?\s*sport|fox\s*sport|cbs\s*sport|nbc\s*sport|tsn|sportsnet|sport\s*tv|supersport|arena\s*sport|rmc\s*sport|eleven\s*sport|viaplay\s*sport|setanta|match\s*tv|alkass|ssc\s*sport|abudhabi\s*sport|ad\s*sport|ppv|ufc|nba\s*tv|nfl\s*network|f1\s*tv|football|soccer|tennis\s*channel|golf\s*channel|cricket)\b/i;
    var SPORTS_MATCHUP_RE = /\b(?:vs\.?|v\.|versus)\b|\s@\s|\bmatchday\b|\bkick[\s-]?off\b|\bgrand\s*prix\b|\bfight\s*night\b|\bquarter[\s-]?final|\bsemi[\s-]?final|\bfinal\b|\blive\s*match\b/i;
    var SPORTS_NOISE_RE = /\b(?:evening\s*news|news\s*at\s*\d|world\s*news|weather\s*forecast|teleshopping|infomercial|paid\s*programming|off[\s-]?air|no\s*broadcast|test\s*card|cartoon|kids\s*club|cooking\s*show|soap\s*opera|movie\s*:|film\s*:)\b/i;
    var SPORTS_PLACEHOLDER_CHANNEL_RE = /\b(?:no\s*(?:match|event|events|game|games|live|live\s*event|signal|broadcast|program|schedule)|sin\s*(?:evento|partido)|aucun\s*(?:match|evenement|\u00e9v\u00e9nement)|pas\s*de\s*(?:match|evenement|\u00e9v\u00e9nement)|kein\s*(?:spiel|event)|offline|off[\s-]?air|not\s*active|standby|info\s*channel)\b/i;

    function isSportsPlaceholderOrBannerChannel(chName) {
        var s = String(chName || '').trim();
        if (!s) return true;
        if (/(?:[#=*_~\u2022\u2500\u2550\u2588]{3,}|-{4,})/.test(s)) return true;
        if (/^[#*=\u2022\u2500\u2550\u2588]{2,}.*[#*=\u2022\u2500\u2550\u2588]{2,}$/.test(s)) return true;
        if (SPORTS_PLACEHOLDER_CHANNEL_RE.test(s)) return true;
        return false;
    }

    function isSportsChannelOrCategory(ch, catTitle) {
        var chName = ch && ch.name ? String(ch.name) : '';
        var catStr = catTitle ? String(catTitle) : '';
        var combined = (chName + ' ' + catStr).trim();
        if (!combined) return false;
        if (SPORTS_NETWORK_RE.test(combined)) return true;
        for (var i = 0; i < SPORTS_DISCIPLINE_RULES.length; i++) {
            if (SPORTS_DISCIPLINE_RULES[i].re.test(combined)) return true;
        }
        return false;
    }

    function detectSportsEventMeta(progTitle, progDesc, channelName, catTitle) {
        var titleStr = String(progTitle || '').trim();
        var descStr = String(progDesc || '').trim();
        var chStr = String(channelName || '').trim();
        var catStr = String(catTitle || '').trim();
        if (!titleStr) return null;
        if (SPORTS_NOISE_RE.test(titleStr)) return null;

        var progCombined = titleStr + (descStr ? (' ' + descStr) : '');
        var isSportsNet = isSportsChannelOrCategory({ name: chStr }, catStr);
        var isMatchup = SPORTS_MATCHUP_RE.test(titleStr);
        var matchedRule = null;

        for (var i = 0; i < SPORTS_DISCIPLINE_RULES.length; i++) {
            if (SPORTS_DISCIPLINE_RULES[i].re.test(progCombined)) {
                matchedRule = SPORTS_DISCIPLINE_RULES[i];
                break;
            }
        }
        if (!matchedRule && isSportsNet) {
            var netCombined = chStr + ' ' + catStr;
            for (var j = 0; j < SPORTS_DISCIPLINE_RULES.length; j++) {
                if (SPORTS_DISCIPLINE_RULES[j].re.test(netCombined)) {
                    matchedRule = SPORTS_DISCIPLINE_RULES[j];
                    break;
                }
            }
        }

        if (!matchedRule && !isSportsNet) {
            return null;
        }
        if (!matchedRule && isSportsNet && !isMatchup && titleStr.length < 4) {
            return null;
        }

        var score = 0;
        if (matchedRule) score += 25;
        if (isMatchup) score += 35;
        if (isSportsNet) score += 15;
        if (/\blive\b/i.test(titleStr)) score += 12;

        return {
            matched: true,
            sportKey: matchedRule ? matchedRule.key : 'sports',
            icon: matchedRule ? matchedRule.icon : '\uD83C\uDFC6',
            sportLabel: matchedRule ? matchedRule.label : 'SPORTS',
            accent: matchedRule ? matchedRule.accent : '#38bdf8',
            isMatchup: isMatchup,
            score: score
        };
    }

    function scoreSportsChannelQuality(chName) {
        var s = String(chName || '').toUpperCase();
        if (/\b(?:4K|UHD|2160P?)\b/.test(s)) return 4;
        if (/\b(?:FHD|1080P?|RAW|HEVC)\b/.test(s)) return 3;
        if (/\b(?:HD|720P?)\b/.test(s)) return 2;
        return 1;
    }

    function normalizeSportsEventDedupKey(title, sportKey) {
        return String(sportKey || 'sports') + '|' + String(title || '').toLowerCase()
            .replace(/\b(?:live|replay|repeat|hd|fhd|uhd|4k|sd)\b/g, ' ')
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
    }

    function collectLiveSportsSpotlightItems(opts) {
        var cfg = opts || {};
        var channels = Array.isArray(cfg.channels) ? cfg.channels : [];
        var genreNameById = (cfg.genreNameById && typeof cfg.genreNameById === 'object') ? cfg.genreNameById : {};
        var lookupPrograms = (typeof cfg.lookupPrograms === 'function') ? cfg.lookupPrograms : null;
        var nowSec = (typeof cfg.nowSec === 'number' && isFinite(cfg.nowSec)) ? cfg.nowSec : Math.floor(Date.now() / 1000);
        var hiddenCatMap = (cfg.hiddenCatMap && typeof cfg.hiddenCatMap === 'object') ? cfg.hiddenCatMap : {};
        var hiddenItemMap = (cfg.hiddenItemMap && typeof cfg.hiddenItemMap === 'object') ? cfg.hiddenItemMap : {};
        var favLiveMap = (cfg.favLiveMap && typeof cfg.favLiveMap === 'object') ? cfg.favLiveMap : {};
        var hideAdult = cfg.hideAdult !== false;
        var maxItems = Math.max(1, Math.min(20, Number(cfg.maxItems) || 12));
        var lookaheadSec = (typeof cfg.lookaheadSec === 'number' && cfg.lookaheadSec > 0) ? cfg.lookaheadSec : (8 * 3600);
        var formatClockFn = (typeof cfg.formatClockFn === 'function') ? cfg.formatClockFn : function(ms) {
            var d = new Date(ms);
            var hh = d.getHours();
            var mm = d.getMinutes();
            return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
        };

        var sportsFirst = [];
        var sportsCatOnly = [];
        var otherPool = [];
        for (var i = 0; i < channels.length; i++) {
            var ch = channels[i];
            if (!ch || !ch.id || !ch.name || ch.isVod || ch.isSeries) continue;
            if (isSportsPlaceholderOrBannerChannel(ch.name)) continue;
            if (hideAdult && (Number(ch.censored) === 1 || (typeof isAdultContentItem === 'function' && isAdultContentItem(ch)))) continue;
            var gid = String(ch.genreId || ch.categoryId || '');
            if (gid && hiddenCatMap[gid]) continue;
            if (hiddenItemMap[String(ch.id)]) continue;
            var catTitle = gid && genreNameById[gid] ? String(genreNameById[gid]) : '';
            if (SPORTS_NETWORK_RE.test(String(ch.name || ''))) {
                sportsFirst.push({ ch: ch, catTitle: catTitle, isSportsNet: true, isNamedSportsNet: true });
            } else if (isSportsChannelOrCategory(ch, catTitle)) {
                sportsCatOnly.push({ ch: ch, catTitle: catTitle, isSportsNet: true, isNamedSportsNet: false });
            } else if (otherPool.length < 400) {
                otherPool.push({ ch: ch, catTitle: catTitle, isSportsNet: false, isNamedSportsNet: false });
            }
        }

        var scanPool = sportsFirst.concat(sportsCatOnly).slice(0, 1200).concat(otherPool);
        var liveCandidates = [];
        var upcomingCandidates = [];
        var fallbackChannels = [];

        for (var s = 0; s < scanPool.length; s++) {
            var entry = scanPool[s];
            var c = entry.ch;
            var rawProgs = lookupPrograms ? lookupPrograms(c) : [];
            var hasEpgList = Array.isArray(rawProgs) && rawProgs.length > 0;
            var matchedAnyEpg = false;

            if (hasEpgList) {
                var normList = (typeof normalizeEpgEntries === 'function') ? normalizeEpgEntries(rawProgs, c) : rawProgs;
                var bestUpcoming = null;
                for (var p = 0; p < normList.length; p++) {
                    var pr = normList[p];
                    if (!pr) continue;
                    var pName = String(pr.name || pr.title || '').trim();
                    if (!pName) continue;
                    var stTs = Number(pr.start_timestamp || pr.startTs || 0);
                    var spTs = Number(pr.stop_timestamp || pr.stopTs || 0);
                    if (!stTs || !spTs || spTs <= stTs) continue;
                    if ((spTs - stTs) > (8 * 3600)) continue;

                    var isLiveNow = (stTs <= nowSec && spTs > nowSec);
                    var isUpcomingSoon = (!isLiveNow && stTs > nowSec && stTs <= nowSec + lookaheadSec);
                    if (!isLiveNow && !isUpcomingSoon) continue;

                    var meta = detectSportsEventMeta(pName, pr.descr || pr.desc || '', c.name, entry.catTitle);
                    if (!meta) continue;
                    matchedAnyEpg = true;

                    var qScore = scoreSportsChannelQuality(c.name);
                    var favBoost = favLiveMap[String(c.id)] ? 15 : 0;

                    if (isLiveNow) {
                        var pct = Math.max(2, Math.min(99, Math.round(((nowSec - stTs) / (spTs - stTs)) * 100)));
                        var remMin = Math.max(1, Math.ceil((spTs - nowSec) / 60));
                        liveCandidates.push({
                            status: 'live',
                            eventTitle: pName,
                            channel: c,
                            sportMeta: meta,
                            progressPct: pct,
                            remMin: remMin,
                            startsInMin: 0,
                            startTs: stTs,
                            stopTs: spTs,
                            kickoffShort: formatClockFn(stTs * 1000),
                            timeWindow: formatClockFn(stTs * 1000) + '–' + formatClockFn(spTs * 1000),
                            qualityScore: qScore,
                            rankScore: 200 + meta.score + (qScore * 3) + favBoost
                        });
                    } else if (isUpcomingSoon) {
                        if (!bestUpcoming || stTs < bestUpcoming.startTs) {
                            var inMin = Math.max(1, Math.round((stTs - nowSec) / 60));
                            bestUpcoming = {
                                status: 'upcoming',
                                eventTitle: pName,
                                channel: c,
                                sportMeta: meta,
                                progressPct: 0,
                                remMin: 0,
                                startsInMin: inMin,
                                startTs: stTs,
                                stopTs: spTs,
                                kickoffShort: formatClockFn(stTs * 1000),
                                timeWindow: formatClockFn(stTs * 1000) + '–' + formatClockFn(spTs * 1000),
                                qualityScore: qScore,
                                rankScore: 100 + meta.score + (qScore * 3) + favBoost
                            };
                        }
                    }
                }
                if (bestUpcoming) {
                    upcomingCandidates.push(bestUpcoming);
                }
            }

            if (!matchedAnyEpg && entry.isSportsNet && fallbackChannels.length < 36) {
                var netMeta = detectSportsEventMeta(c.name, '', c.name, entry.catTitle) || {
                    matched: true,
                    sportKey: 'sports',
                    icon: '\uD83C\uDFC6',
                    sportLabel: 'SPORTS',
                    accent: '#38bdf8',
                    isMatchup: false,
                    score: 10
                };
                var fqScore = scoreSportsChannelQuality(c.name);
                var fFavBoost = favLiveMap[String(c.id)] ? 20 : 0;
                var fNamedBoost = entry.isNamedSportsNet ? 18 : 0;
                fallbackChannels.push({
                    status: 'channel',
                    eventTitle: String(c.name || ''),
                    channel: c,
                    sportMeta: netMeta,
                    progressPct: 0,
                    remMin: 0,
                    startsInMin: 0,
                    startTs: 0,
                    stopTs: 0,
                    kickoffShort: '',
                    timeWindow: '',
                    qualityScore: fqScore,
                    rankScore: 20 + netMeta.score + (fqScore * 4) + fFavBoost + fNamedBoost
                });
            }
        }

        var dedupBest = function(list, sortFn) {
            list.sort(sortFn);
            var out = [];
            var seenEvent = {};
            var seenCh = {};
            for (var d = 0; d < list.length; d++) {
                var item = list[d];
                var cid = String(item.channel.id);
                var eKey = normalizeSportsEventDedupKey(item.eventTitle, item.sportMeta.sportKey);
                if (seenCh[cid] || (eKey && seenEvent[eKey])) continue;
                seenCh[cid] = true;
                if (eKey) seenEvent[eKey] = true;
                out.push(item);
            }
            return out;
        };

        var liveSorted = dedupBest(liveCandidates, function(a, b) {
            if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
            return a.startTs - b.startTs;
        });
        var upcomingSorted = dedupBest(upcomingCandidates, function(a, b) {
            if (a.startTs !== b.startTs) return a.startTs - b.startTs;
            return b.rankScore - a.rankScore;
        });

        var combined = [];
        var usedChIds = {};
        for (var li = 0; li < liveSorted.length && combined.length < maxItems; li++) {
            combined.push(liveSorted[li]);
            usedChIds[String(liveSorted[li].channel.id)] = true;
        }
        for (var ui = 0; ui < upcomingSorted.length && combined.length < maxItems; ui++) {
            var upId = String(upcomingSorted[ui].channel.id);
            if (usedChIds[upId]) continue;
            combined.push(upcomingSorted[ui]);
            usedChIds[upId] = true;
        }
        if (combined.length < 6 && fallbackChannels.length > 0) {
            fallbackChannels.sort(function(a, b) {
                return b.rankScore - a.rankScore;
            });
            var fallbackCap = Math.min(maxItems, 8);
            var usedFallbackNames = {};
            for (var fi = 0; fi < fallbackChannels.length && combined.length < fallbackCap; fi++) {
                var fbId = String(fallbackChannels[fi].channel.id);
                var fbNameKey = normalizeSportsEventDedupKey(fallbackChannels[fi].channel.name, 'ch');
                if (usedChIds[fbId] || (fbNameKey && usedFallbackNames[fbNameKey])) continue;
                combined.push(fallbackChannels[fi]);
                usedChIds[fbId] = true;
                if (fbNameKey) usedFallbackNames[fbNameKey] = true;
            }
        }
        return combined;
    }

    var sportsEpgHydrationStamp = {};
    function hydrateSportsSpotlightEpg() {
        var profId = activeProfileId || 'default';
        var nowMs = Date.now();
        if (sportsEpgHydrationStamp[profId] && (nowMs - sportsEpgHydrationStamp[profId]) < 300000) {
            return;
        }
        if (!Array.isArray(allChannels) || allChannels.length === 0 || !api || typeof api.fetchShortEpg !== 'function') {
            return;
        }
        var loadedXml = (api && typeof api.getLoadedXmltvCatalog === 'function') ? api.getLoadedXmltvCatalog() : (api && api.xmltvCatalog ? api.xmltvCatalog : null);
        var genreMap = {};
        if (Array.isArray(liveGenres)) {
            for (var g = 0; g < liveGenres.length; g++) {
                if (liveGenres[g] && liveGenres[g].id !== undefined) {
                    genreMap[String(liveGenres[g].id)] = String(liveGenres[g].title || liveGenres[g].name || '');
                }
            }
        }
        var primaryTargets = [];
        var secondaryTargets = [];
        for (var i = 0; i < allChannels.length && primaryTargets.length < 8; i++) {
            var ch = allChannels[i];
            if (!ch || !ch.id || !ch.name) continue;
            if (isSportsPlaceholderOrBannerChannel(ch.name)) continue;
            var gid = String(ch.genreId || ch.categoryId || '');
            var catLbl = gid ? genreMap[gid] : '';
            var isNamedNet = SPORTS_NETWORK_RE.test(String(ch.name || ''));
            if (!isNamedNet && !isSportsChannelOrCategory(ch, catLbl)) continue;
            var cached = (typeof shortEpgCache === 'object' && shortEpgCache) ? shortEpgCache[String(ch.id)] : null;
            if (cached && Array.isArray(cached.list) && cached.list.length > 0) continue;
            if (loadedXml && typeof lookupXmltvChannelPrograms === 'function') {
                var xmlHas = lookupXmltvChannelPrograms(loadedXml, ch, true);
                if (xmlHas && xmlHas.length > 0) continue;
            }
            if (isNamedNet) {
                primaryTargets.push(ch);
            } else if (secondaryTargets.length < 8) {
                secondaryTargets.push(ch);
            }
        }
        var targets = primaryTargets.concat(secondaryTargets).slice(0, 8);
        if (targets.length === 0) return;
        sportsEpgHydrationStamp[profId] = nowMs;
        var promises = [];
        for (var t = 0; t < targets.length; t++) {
            promises.push(api.fetchShortEpg(targets[t].id, true).catch(function() { return []; }));
        }
        Promise.all(promises).then(function() {
            if (activeProfileId === profId && typeof homeHubOpen !== 'undefined' && homeHubOpen && typeof renderHomeHub === 'function') {
                renderHomeHub();
            }
        }).catch(function() {});
    }

    function homeHubTr(key, fallback, vars) {
        if (typeof tr === 'function') {
            return tr(key, vars || null, fallback);
        }
        var out = String(fallback || '');
        if (vars && typeof vars === 'object') {
            for (var k in vars) {
                if (Object.prototype.hasOwnProperty.call(vars, k)) {
                    out = out.replace('{' + k + '}', String(vars[k]));
                }
            }
        }
        return out;
    }

    function buildHomeHubShelvesModel(inputs) {
        var data = inputs || {};
        var shelves = [];
        var resumeList = Array.isArray(data.continueItems) ? data.continueItems : [];
        if (resumeList.length > 0) {
            var contCards = [];
            for (var ci = 0; ci < resumeList.length && contCards.length < 12; ci++) {
                var cIt = resumeList[ci];
                if (!cIt || !cIt.name) continue;
                var pct = (typeof cIt._resumePct === 'number' && isFinite(cIt._resumePct)) ? Math.max(0, Math.min(100, Math.round(cIt._resumePct))) : 0;
                contCards.push({
                    kind: 'media',
                    item: cIt,
                    title: String(cIt.name || ''),
                    sub: String(cIt._resumeLabel || (cIt.isSeries ? 'Series' : 'Movie')),
                    badge: cIt.isSeries || cIt.isEpisode ? 'SERIES' : 'RESUME',
                    poster: String(cIt.logo || cIt.poster || ''),
                    isLogo: false,
                    progressPct: pct
                });
            }
            if (contCards.length > 0) {
                shelves.push({ id: 'continue', title: 'Continue Watching', cards: contCards });
            }
        }
        var sportsEvents = Array.isArray(data.sportsEvents) ? data.sportsEvents : [];
        if (sportsEvents.length > 0) {
            var sportsCards = [];
            for (var si = 0; si < sportsEvents.length && sportsCards.length < 12; si++) {
                var spEv = sportsEvents[si];
                if (!spEv || !spEv.channel || !spEv.eventTitle) continue;
                var sMeta = spEv.sportMeta || { icon: '\uD83C\uDFC6', sportLabel: 'SPORTS', accent: '#38bdf8' };
                var statusLabel = '';
                var timeDetail = '';
                if (spEv.status === 'live') {
                    statusLabel = homeHubTr('home_sports_live_now', 'LIVE');
                    timeDetail = spEv.remMin > 0
                        ? (spEv.timeWindow ? (spEv.timeWindow + ' \u00B7 ') : '') + homeHubTr('home_sports_min_left', '{n}m left', { n: spEv.remMin })
                        : (spEv.timeWindow || statusLabel);
                } else if (spEv.status === 'upcoming') {
                    statusLabel = spEv.kickoffShort || homeHubTr('home_sports_starts_at', 'UPCOMING');
                    if (spEv.startsInMin > 0 && spEv.startsInMin < 180) {
                        timeDetail = homeHubTr('home_sports_starts_at', 'Starts {t}', { t: spEv.kickoffShort || '' }) + ' \u00B7 ' + homeHubTr('home_sports_in_min', 'in {n}m', { n: spEv.startsInMin });
                    } else {
                        timeDetail = homeHubTr('home_sports_starts_at', 'Starts {t}', { t: spEv.kickoffShort || '' });
                    }
                } else {
                    statusLabel = homeHubTr('home_sports_live_now', 'LIVE');
                    timeDetail = homeHubTr('home_sports_live_broadcast', 'Live Sports Channel');
                }
                sportsCards.push({
                    kind: 'sports',
                    item: spEv.channel,
                    title: String(spEv.eventTitle || ''),
                    channelName: String(spEv.channel.name || ''),
                    status: spEv.status || 'channel',
                    statusLabel: statusLabel,
                    timeDetail: timeDetail,
                    kickoffShort: String(spEv.kickoffShort || ''),
                    sportIcon: String(sMeta.icon || '\uD83C\uDFC6'),
                    sportLabel: String(sMeta.sportLabel || 'SPORTS'),
                    sportAccent: String(sMeta.accent || '#38bdf8'),
                    poster: String(spEv.channel.logo || ''),
                    progressPct: (typeof spEv.progressPct === 'number' && isFinite(spEv.progressPct)) ? Math.max(0, Math.min(100, Math.round(spEv.progressPct))) : 0,
                    startTs: Number(spEv.startTs || 0)
                });
            }
            if (sportsCards.length > 0) {
                shelves.push({
                    id: 'sports',
                    title: homeHubTr('home_sports_shelf_title', 'Live Sports & Events'),
                    isSports: true,
                    cards: sportsCards
                });
            }
        }
        var favLive = Array.isArray(data.favLiveItems) ? data.favLiveItems : [];
        if (favLive.length > 0) {
            var favCards = [];
            for (var fi = 0; fi < favLive.length && favCards.length < 12; fi++) {
                var fIt = favLive[fi];
                if (!fIt || !fIt.name) continue;
                favCards.push({
                    kind: 'media',
                    item: fIt,
                    title: String(fIt.name || ''),
                    sub: fIt._epgNow ? String(fIt._epgNow) : 'Live TV Favorite',
                    badge: 'LIVE ★',
                    poster: String(fIt.logo || ''),
                    isLogo: true,
                    progressPct: 0
                });
            }
            if (favCards.length > 0) {
                shelves.push({ id: 'favorites', title: 'Favorite Live Channels', cards: favCards });
            }
        }
        var favMedia = Array.isArray(data.favMediaItems) ? data.favMediaItems : [];
        if (favMedia.length > 0) {
            var favMediaCards = [];
            for (var fm = 0; fm < favMedia.length && favMediaCards.length < 12; fm++) {
                var fmIt = favMedia[fm];
                if (!fmIt || !fmIt.name) continue;
                favMediaCards.push({
                    kind: 'media',
                    item: fmIt,
                    title: String(fmIt.name || ''),
                    sub: fmIt.year ? String(fmIt.year) : (fmIt.isSeries ? 'Favorite Series' : 'Favorite Movie'),
                    badge: fmIt.isSeries ? 'SERIES ★' : 'MOVIE ★',
                    poster: String(fmIt.poster || fmIt.logo || ''),
                    isLogo: false,
                    progressPct: 0
                });
            }
            if (favMediaCards.length > 0) {
                shelves.push({ id: 'favorites_vod', title: 'Favorite Movies & Series', cards: favMediaCards });
            }
        }
        var recItems = Array.isArray(data.recentItems) ? data.recentItems : [];
        if (recItems.length > 0) {
            var recCards = [];
            for (var ri = 0; ri < recItems.length && recCards.length < 12; ri++) {
                var rIt = recItems[ri];
                if (!rIt || !rIt.name) continue;
                var isVodRec = Boolean(rIt.isVod || rIt.isSeries || rIt.isEpisode);
                recCards.push({
                    kind: 'media',
                    item: rIt,
                    title: String(rIt.name || ''),
                    sub: isVodRec ? (rIt.year ? String(rIt.year) : (rIt.isSeries ? 'Series' : 'Movie')) : 'Live TV',
                    badge: rIt.isSeries ? 'SERIES' : (isVodRec ? 'VOD' : 'LIVE'),
                    poster: String(rIt.logo || rIt.poster || ''),
                    isLogo: !isVodRec,
                    progressPct: 0
                });
            }
            if (recCards.length > 0) {
                shelves.push({ id: 'recent', title: 'Recently Watched', cards: recCards });
            }
        }
        shelves.push({
            id: 'quick',
            title: 'Quick Jump',
            isQuick: true,
            cards: [
                { kind: 'quick', action: 'live', icon: 'live', title: 'Live TV', sub: 'Browse channels & EPG' },
                { kind: 'quick', action: 'vod', icon: 'vod', title: 'Movies', sub: '4-column cinema poster wall' },
                { kind: 'quick', action: 'series', icon: 'series', title: 'Series', sub: 'Seasons & episodes' },
                { kind: 'quick', action: 'search', icon: 'search', title: 'Global Search', sub: 'Find channels, movies & shows' },
                { kind: 'quick', action: 'epg', icon: 'epg', title: 'TV Guide', sub: 'Full schedule & catch-up' }
            ]
        });
        return shelves;
    }

    function collectHomeHubShelvesData() {
        var continueItems = [];
        var seenCont = {};
        try {
            var vodRecs = (typeof getRecentItems === 'function') ? getRecentItems(true) : [];
            for (var i = 0; i < vodRecs.length; i++) {
                var v = vodRecs[i];
                if (!v || !v.id) continue;
                var resInfo = (typeof getResumeInfo === 'function') ? getResumeInfo(v.id) : null;
                if (resInfo && resInfo.pos > 15) {
                    var copyC = {};
                    for (var ck in v) {
                        if (Object.prototype.hasOwnProperty.call(v, ck)) copyC[ck] = v[ck];
                    }
                    copyC._resumePct = (resInfo.dur > 0) ? Math.round((resInfo.pos / resInfo.dur) * 100) : 15;
                    copyC._resumeLabel = 'Resume at ' + formatTimeHMS(resInfo.pos);
                    continueItems.push(copyC);
                    seenCont[String(v.id)] = true;
                }
            }
            if (typeof vodResumeMap === 'object' && vodResumeMap) {
                var rKeys = Object.keys(vodResumeMap);
                for (var rk = 0; rk < rKeys.length && continueItems.length < 12; rk++) {
                    var idKey = rKeys[rk];
                    if (seenCont[idKey]) continue;
                    var entry = vodResumeMap[idKey];
                    if (!entry || !entry.pos || entry.pos < 15) continue;
                    if (entry.item && entry.item.name) {
                        var copyM = {};
                        for (var mk in entry.item) {
                            if (Object.prototype.hasOwnProperty.call(entry.item, mk)) copyM[mk] = entry.item[mk];
                        }
                        copyM._resumePct = (entry.dur > 0) ? Math.round((entry.pos / entry.dur) * 100) : 15;
                        copyM._resumeLabel = 'Resume at ' + formatTimeHMS(entry.pos);
                        continueItems.push(copyM);
                        seenCont[idKey] = true;
                    }
                }
            }
        } catch (eCont) {}

        var sportsEvents = [];
        try {
            var loadedXmlSp = (api && typeof api.getLoadedXmltvCatalog === 'function') ? api.getLoadedXmltvCatalog() : (api && api.xmltvCatalog ? api.xmltvCatalog : null);
            var genreNameMap = {};
            if (Array.isArray(liveGenres)) {
                for (var gi = 0; gi < liveGenres.length; gi++) {
                    if (liveGenres[gi] && liveGenres[gi].id !== undefined) {
                        genreNameMap[String(liveGenres[gi].id)] = String(liveGenres[gi].title || liveGenres[gi].name || '');
                    }
                }
            }
            var hiddenCatMapSp = (typeof getHiddenCatMap === 'function') ? getHiddenCatMap('live') : {};
            var hiddenItemMapSp = (typeof getHiddenItemMap === 'function') ? getHiddenItemMap('live') : {};
            var favLiveMapSp = (typeof getFavLookupMap === 'function') ? getFavLookupMap('live') : {};
            var poolChannels = (Array.isArray(allChannels) && allChannels.length > 0) ? allChannels : [];
            if (poolChannels.length > 0) {
                sportsEvents = collectLiveSportsSpotlightItems({
                    channels: poolChannels,
                    genreNameById: genreNameMap,
                    lookupPrograms: function(ch) {
                        if (loadedXmlSp && typeof lookupXmltvChannelPrograms === 'function') {
                            var xList = lookupXmltvChannelPrograms(loadedXmlSp, ch, true);
                            if (xList && xList.length > 0) return xList;
                        }
                        var cachedShort = (typeof shortEpgCache === 'object' && shortEpgCache) ? shortEpgCache[String(ch.id)] : null;
                        return (cachedShort && Array.isArray(cachedShort.list)) ? cachedShort.list : [];
                    },
                    hiddenCatMap: hiddenCatMapSp,
                    hiddenItemMap: hiddenItemMapSp,
                    favLiveMap: favLiveMapSp,
                    hideAdult: true,
                    formatClockFn: (typeof formatClockHHMM === 'function') ? formatClockHHMM : null,
                    maxItems: 12
                });
            }
        } catch (eSp) {}

        var favLiveItems = [];
        try {
            var resolvedFavLive = (typeof resolveFavoriteLiveChannels === 'function') ? resolveFavoriteLiveChannels() : [];
            for (var fi = 0; fi < resolvedFavLive.length && favLiveItems.length < 12; fi++) {
                var chObj = resolvedFavLive[fi];
                if (!chObj || !chObj.name) continue;
                var chCopy = {};
                for (var fk in chObj) {
                    if (Object.prototype.hasOwnProperty.call(chObj, fk)) chCopy[fk] = chObj[fk];
                }
                var fid = String(chObj.id || '');
                var cachedEpg = (shortEpgCache && shortEpgCache[fid] && Array.isArray(shortEpgCache[fid].list)) ? shortEpgCache[fid].list : null;
                if (cachedEpg && cachedEpg.length > 0 && typeof parseShortEpgNowNext === 'function') {
                    var parsedN = parseShortEpgNowNext(cachedEpg);
                    if (parsedN && parsedN.now) chCopy._epgNow = parsedN.now;
                }
                favLiveItems.push(chCopy);
            }
        } catch (eFav) {}

        var favMediaItems = [];
        try {
            var fVods = (typeof resolveFavoriteMediaItems === 'function') ? resolveFavoriteMediaItems('vod') : [];
            var fSers = (typeof resolveFavoriteMediaItems === 'function') ? resolveFavoriteMediaItems('series') : [];
            var mergedFavMedia = fVods.concat(fSers);
            for (var fmi = 0; fmi < mergedFavMedia.length && favMediaItems.length < 12; fmi++) {
                if (mergedFavMedia[fmi] && mergedFavMedia[fmi].name) {
                    favMediaItems.push(mergedFavMedia[fmi]);
                }
            }
        } catch (eFavMedia) {}

        var recentItems = [];
        var seenRec = {};
        try {
            var liveRec = (typeof getRecentItems === 'function') ? getRecentItems(false) : [];
            var mediaRec = (typeof getRecentItems === 'function') ? getRecentItems(true) : [];
            var mergedRec = liveRec.concat(mediaRec);
            for (var ri = 0; ri < mergedRec.length && recentItems.length < 12; ri++) {
                var rItem = mergedRec[ri];
                if (!rItem || !rItem.id || !rItem.name) continue;
                var isVodOrSeriesRec = Boolean(rItem.isVod || rItem.isSeries || rItem.isEpisode);
                if (!isVodOrSeriesRec && typeof resolveLiveItemWithCatalogMeta === 'function') {
                    rItem = resolveLiveItemWithCatalogMeta(rItem) || rItem;
                }
                var rKey = (isVodOrSeriesRec ? 'v:' : 'l:') + String(rItem.id);
                if (seenRec[rKey]) continue;
                seenRec[rKey] = true;
                recentItems.push(rItem);
            }
        } catch (eRec) {}

        return buildHomeHubShelvesModel({
            continueItems: continueItems,
            sportsEvents: sportsEvents,
            favLiveItems: favLiveItems,
            favMediaItems: favMediaItems,
            recentItems: recentItems
        });
    }

    var favHydrationInFlight = {};
    var favHydrationDone = {};

    function refreshFavoritesViewsAfterHydration(modeId) {
        try {
            if (typeof homeHubOpen !== 'undefined' && homeHubOpen && typeof renderHomeHub === 'function') {
                renderHomeHub();
            }
            if (seriesStack.length === 0 && currentCats[catIdx] && currentCats[catIdx].id === 'fav') {
                var activeM = getActiveContentModeId();
                if (!modeId || modeId === 'all' || activeM === modeId) {
                    if (activeM === 'live' && typeof resolveFavoriteLiveChannels === 'function') {
                        rawItems = resolveFavoriteLiveChannels();
                    } else if ((activeM === 'vod' || activeM === 'series') && typeof resolveFavoriteMediaItems === 'function') {
                        rawItems = resolveFavoriteMediaItems(activeM);
                    }
                    applyColumnFilters();
                    if (itemsListEl) {
                        itemsListEl._forceRebuild = true;
                    }
                    renderUI();
                }
            }
        } catch (eRefFav) {}
    }

    function hydrateUnresolvedFavorites(targetMode) {
        var modeScope = targetMode || 'all';
        var reqProfId = activeProfileId;
        if (!reqProfId || typeof api === 'undefined' || !api) {
            return;
        }
        var pType = (typeof api.getProviderType === 'function') ? api.getProviderType() : '';
        if (modeScope === 'all' || modeScope === 'live') {
            var liveInfo = {};
            if (typeof resolveFavoriteLiveChannels === 'function') {
                resolveFavoriteLiveChannels(liveInfo);
            }
            var missLive = Array.isArray(liveInfo.missingIds) ? liveInfo.missingIds : [];
            var liveKey = reqProfId + ':live';
            if (missLive.length > 0 && !favHydrationInFlight[liveKey] && !favHydrationDone[liveKey]) {
                favHydrationInFlight[liveKey] = true;
                var missMap = {};
                for (var ml = 0; ml < missLive.length; ml++) {
                    missMap[String(missLive[ml])] = true;
                }
                var finishLiveHydration = function(foundList) {
                    favHydrationInFlight[liveKey] = false;
                    favHydrationDone[liveKey] = true;
                    if (activeProfileId !== reqProfId) {
                        return;
                    }
                    var addedCount = 0;
                    if (Array.isArray(foundList)) {
                        for (var f = 0; f < foundList.length; f++) {
                            var ch = foundList[f];
                            if (!ch || !ch.id || !missMap[String(ch.id)]) continue;
                            if (typeof saveFavoriteLiveMetaEntry === 'function') {
                                saveFavoriteLiveMetaEntry(ch);
                            }
                            if (!channelByIdMap[String(ch.id)]) {
                                allChannels.push(ch);
                                addedCount++;
                            }
                        }
                    }
                    if (addedCount > 0) {
                        rebuildGenreChannelCounts(true);
                    }
                    refreshFavoritesViewsAfterHydration('live');
                };
                var genreList = Array.isArray(liveInfo.missingGenreIds) ? liveInfo.missingGenreIds : [];
                if (genreList.length > 0 && typeof api.fetchLiveGenrePage === 'function') {
                    var collected = [];
                    var seq = Promise.resolve();
                    for (var gi = 0; gi < genreList.length && gi < 6; gi++) {
                        (function(gid) {
                            seq = seq.then(function() {
                                if (activeProfileId !== reqProfId) return;
                                return api.fetchLiveGenrePage(gid, 1).then(function(res) {
                                    var arr = (res && Array.isArray(res.items)) ? res.items : [];
                                    for (var a = 0; a < arr.length; a++) {
                                        collected.push(arr[a]);
                                    }
                                }).catch(function() {});
                            });
                        })(genreList[gi]);
                    }
                    seq.then(function() {
                        finishLiveHydration(collected);
                    }).catch(function() {
                        favHydrationInFlight[liveKey] = false;
                    });
                } else if (pType === 'xtream' && typeof api.xtreamRequest === 'function') {
                    var activeProfX = (typeof getActiveProfile === 'function') ? getActiveProfile() : null;
                    var xAuthH = activeProfX ? {
                        base: normalizeXtreamServerUrl(activeProfX.xtreamUrl || ''),
                        user: encodeURIComponent(String(activeProfX.xtreamUser || '').trim()),
                        pass: encodeURIComponent(String(activeProfX.xtreamPass || '').trim())
                    } : null;
                    api.xtreamRequest('get_live_streams', null).then(function(rows) {
                        var arr = Array.isArray(rows) ? rows : [];
                        var matched = [];
                        for (var i = 0; i < arr.length; i++) {
                            var st = arr[i];
                            if (!st || st.stream_id === undefined) continue;
                            var sid = String(st.stream_id);
                            var fullId = 'xt_live_' + sid;
                            if (!missMap[fullId] && !missMap[sid]) continue;
                            var stName = String(st.name || ('Channel ' + (i + 1)));
                            var hasArch = Number(st.tv_archive) === 1;
                            matched.push({
                                id: fullId,
                                xtreamStreamId: sid,
                                epgChannelId: String(st.epg_channel_id || ''),
                                num: Number(st.num) || (i + 1),
                                name: stName,
                                cmd: xAuthH ? buildXtreamDirectStreamUrl(xAuthH, 'live', sid, null) : '',
                                directUrl: true,
                                useTmpLink: 0,
                                genreId: String(st.category_id || '*'),
                                logo: String(st.stream_icon || ''),
                                archive: hasArch ? 1 : 0,
                                archiveDuration: (Number(st.tv_archive_duration) || (hasArch ? 3 : 0)) * 24,
                                censored: (String(st.is_adult) === '1' || ADULT_RE.test(stName)) ? 1 : 0,
                                isVod: false,
                                isSeries: false
                            });
                        }
                        finishLiveHydration(matched);
                    }).catch(function() {
                        favHydrationInFlight[liveKey] = false;
                    });
                } else if (pType === 'stalker' && typeof api.stalkerRequest === 'function') {
                    api.stalkerRequest({ type: 'itv', action: 'get_all_channels' }).then(function(json) {
                        var rawChs = (json && json.js && Array.isArray(json.js.data)) ? json.js.data : [];
                        var matchedS = [];
                        for (var s = 0; s < rawChs.length; s++) {
                            var c = rawChs[s];
                            if (!c || c.id === undefined) continue;
                            if (!missMap[String(c.id)]) continue;
                            matchedS.push(normalizeChannelObj(c, s + 1, c.tv_genre_id || '*'));
                        }
                        finishLiveHydration(matchedS);
                    }).catch(function() {
                        favHydrationInFlight[liveKey] = false;
                    });
                } else {
                    favHydrationInFlight[liveKey] = false;
                }
            }
        }
        if ((modeScope === 'all' || modeScope === 'vod' || modeScope === 'series') && pType === 'xtream' && typeof api.xtreamRequest === 'function') {
            var modesToCheck = (modeScope === 'all') ? ['vod', 'series'] : [modeScope];
            for (var mci = 0; mci < modesToCheck.length; mci++) {
                (function(mId) {
                    var mInfo = {};
                    if (typeof resolveFavoriteMediaItems === 'function') {
                        resolveFavoriteMediaItems(mId, mInfo);
                    }
                    var missM = Array.isArray(mInfo.missingIds) ? mInfo.missingIds : [];
                    var mKey = reqProfId + ':' + mId;
                    if (missM.length === 0 || favHydrationInFlight[mKey] || favHydrationDone[mKey]) {
                        return;
                    }
                    favHydrationInFlight[mKey] = true;
                    var missMMap = {};
                    for (var mm = 0; mm < missM.length; mm++) {
                        missMMap[String(missM[mm])] = true;
                    }
                    var actionName = (mId === 'series') ? 'get_series' : 'get_vod_streams';
                    var activeProfM = (typeof getActiveProfile === 'function') ? getActiveProfile() : null;
                    var xAuthM = activeProfM ? {
                        base: normalizeXtreamServerUrl(activeProfM.xtreamUrl || ''),
                        user: encodeURIComponent(String(activeProfM.xtreamUser || '').trim()),
                        pass: encodeURIComponent(String(activeProfM.xtreamPass || '').trim())
                    } : null;
                    api.xtreamRequest(actionName, null).then(function(rows) {
                        favHydrationInFlight[mKey] = false;
                        favHydrationDone[mKey] = true;
                        if (activeProfileId !== reqProfId) return;
                        var arr = Array.isArray(rows) ? rows : [];
                        var hydratedById = {};
                        for (var r = 0; r < arr.length; r++) {
                            var row = arr[r];
                            if (!row) continue;
                            var rawId = (mId === 'series') ? row.series_id : row.stream_id;
                            if (rawId === undefined || rawId === null) continue;
                            var rid = String(rawId);
                            var fullMId = (mId === 'series' ? 'xt_ser_' : 'xt_vod_') + rid;
                            if (!missMMap[fullMId] && !missMMap[rid]) continue;
                            if (mId === 'series') {
                                hydratedById[fullMId] = hydratedById[rid] = {
                                    id: fullMId,
                                    xtreamSeriesId: rid,
                                    name: String(row.name || 'Series'),
                                    cmd: '',
                                    desc: String(row.plot || ''),
                                    year: String(row.releaseDate || row.year || '').slice(0, 4),
                                    rating: String(row.rating_5based || row.rating || ''),
                                    poster: String(row.cover || ''),
                                    genreId: String(row.category_id || '*'),
                                    isVod: true,
                                    isSeries: true,
                                    streamType: 'series'
                                };
                            } else {
                                var ext = String(row.container_extension || 'mp4');
                                hydratedById[fullMId] = hydratedById[rid] = {
                                    id: fullMId,
                                    xtreamStreamId: rid,
                                    name: String(row.name || 'Movie'),
                                    cmd: xAuthM ? buildXtreamDirectStreamUrl(xAuthM, 'movie', rid, ext) : '',
                                    directUrl: true,
                                    useTmpLink: 0,
                                    desc: String(row.plot || ''),
                                    year: String(row.year || ''),
                                    rating: String(row.rating_5based || row.rating || ''),
                                    poster: String(row.stream_icon || ''),
                                    genreId: String(row.category_id || '*'),
                                    isVod: true,
                                    isSeries: false
                                };
                            }
                        }
                        var curList = getFavList(mId).slice();
                        var updatedAny = false;
                        for (var k = 0; k < curList.length; k++) {
                            var curEnt = curList[k];
                            var curKey = (curEnt && typeof curEnt === 'object' && curEnt.id !== undefined) ? String(curEnt.id) : String(curEnt);
                            if (hydratedById[curKey] && (!curEnt || typeof curEnt !== 'object' || !curEnt.name)) {
                                curList[k] = hydratedById[curKey];
                                updatedAny = true;
                            }
                        }
                        if (updatedAny) {
                            safeSetStorage(getProfileScopedKey(getFavBaseKey(mId)), JSON.stringify(curList));
                            invalidateFavCaches();
                            refreshFavoritesViewsAfterHydration(mId);
                        }
                    }).catch(function() {
                        favHydrationInFlight[mKey] = false;
                    });
                })(modesToCheck[mci]);
            }
        }
    }

    function renderHomeHub() {
        var container = document.getElementById('home-hub-shelves');
        if (!container) return;
        var profilePill = document.getElementById('home-hub-profile-pill');
        if (profilePill) {
            var curProf = (typeof getActiveProfile === 'function') ? getActiveProfile() : null;
            profilePill.textContent = (curProf && curProf.name) ? curProf.name : 'VortixTV';
        }
        homeHubShelves = collectHomeHubShelvesData();
        if (homeHubShelfIdx >= homeHubShelves.length) {
            homeHubShelfIdx = Math.max(0, homeHubShelves.length - 1);
        }
        var activeShelf = homeHubShelves[homeHubShelfIdx];
        if (activeShelf && homeHubCardIdx >= activeShelf.cards.length) {
            homeHubCardIdx = Math.max(0, activeShelf.cards.length - 1);
        }
        container.innerHTML = '';
        var frag = document.createDocumentFragment();
        for (var si = 0; si < homeHubShelves.length; si++) {
            var sh = homeHubShelves[si];
            var shelfEl = document.createElement('div');
            shelfEl.className = 'home-shelf' + (sh.isSports ? ' home-shelf-sports' : '');
            shelfEl.setAttribute('data-shelf-id', sh.id || '');
            var titleRow = document.createElement('div');
            titleRow.className = 'home-shelf-title-row';
            var h3 = document.createElement('h3');
            h3.className = 'home-shelf-title';
            h3.textContent = sh.title;
            var cnt = document.createElement('span');
            cnt.className = 'home-shelf-count';
            cnt.textContent = sh.cards.length + (sh.cards.length === 1 ? ' item' : ' items');
            titleRow.appendChild(h3);
            titleRow.appendChild(cnt);
            shelfEl.appendChild(titleRow);

            var rowEl = document.createElement('div');
            rowEl.className = 'home-shelf-row';
            for (var ci = 0; ci < sh.cards.length; ci++) {
                (function(sIndex, cIndex, cardData) {
                    var isFoc = Boolean(activeCol === 'home' && sIndex === homeHubShelfIdx && cIndex === homeHubCardIdx);
                    var cardEl = document.createElement('div');
                    if (cardData.kind === 'quick') {
                        cardEl.className = 'home-quick-card' + (isFoc ? ' focused' : '');
                        cardEl.setAttribute('data-home-action', cardData.action || '');
                        var ic = document.createElement('div');
                        ic.className = 'home-quick-icon';
                        var qSvgMap = {
                            live: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>',
                            vod: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/><line x1="17" y1="17" x2="22" y2="17"/></svg>',
                            series: '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
                            search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
                            epg: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>'
                        };
                        ic.innerHTML = qSvgMap[cardData.action] || '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
                        var tt = document.createElement('div');
                        tt.className = 'home-quick-title';
                        tt.textContent = cardData.title || '';
                        var ds = document.createElement('div');
                        ds.className = 'home-quick-desc';
                        ds.textContent = cardData.sub || '';
                        cardEl.appendChild(ic);
                        cardEl.appendChild(tt);
                        cardEl.appendChild(ds);
                    } else if (cardData.kind === 'sports') {
                        var isLiveSp = (cardData.status === 'live' || cardData.status === 'channel');
                        cardEl.className = 'home-sports-card' + (isLiveSp ? ' is-live' : ' is-upcoming') + (isFoc ? ' focused' : '');
                        cardEl.setAttribute('data-sports-status', cardData.status || 'channel');
                        cardEl.setAttribute('role', 'button');
                        cardEl.setAttribute('aria-label', (cardData.title || '') + ' — ' + (cardData.channelName || ''));

                        var spTop = document.createElement('div');
                        spTop.className = 'home-sports-top';
                        var spStatus = document.createElement('span');
                        spStatus.className = 'home-sports-status' + (isLiveSp ? ' is-live' : ' is-upcoming');
                        if (isLiveSp) {
                            var spDot = document.createElement('span');
                            spDot.className = 'home-sports-dot';
                            spStatus.appendChild(spDot);
                        }
                        var spStatusTxt = document.createElement('span');
                        spStatusTxt.textContent = cardData.statusLabel || 'LIVE';
                        spStatus.appendChild(spStatusTxt);

                        var spDiscipline = document.createElement('span');
                        spDiscipline.className = 'home-sports-discipline';
                        spDiscipline.textContent = (cardData.sportIcon ? (cardData.sportIcon + ' ') : '') + (cardData.sportLabel || 'SPORTS');
                        spTop.appendChild(spStatus);
                        spTop.appendChild(spDiscipline);

                        var spMain = document.createElement('div');
                        spMain.className = 'home-sports-main';
                        var spLogoBox = document.createElement('div');
                        spLogoBox.className = 'home-sports-logo';
                        if (cardData.poster && /^https?:\/\//i.test(cardData.poster)) {
                            var spImg = document.createElement('img');
                            spImg.alt = cardData.channelName || '';
                            spImg.src = (typeof proxyPosterUrl === 'function') ? proxyPosterUrl(cardData.poster) : cardData.poster;
                            spImg.onerror = function() {
                                this.style.display = 'none';
                            };
                            spLogoBox.appendChild(spImg);
                        } else {
                            var spFallback = document.createElement('span');
                            spFallback.className = 'home-sports-logo-icon';
                            spFallback.textContent = cardData.sportIcon || '\uD83C\uDFC6';
                            spLogoBox.appendChild(spFallback);
                        }
                        var spCopy = document.createElement('div');
                        spCopy.className = 'home-sports-copy';
                        var spTitle = document.createElement('div');
                        spTitle.className = 'home-sports-title';
                        spTitle.textContent = cardData.title || '';
                        var spCh = document.createElement('div');
                        spCh.className = 'home-sports-channel';
                        spCh.textContent = cardData.channelName || '';
                        spCopy.appendChild(spTitle);
                        spCopy.appendChild(spCh);
                        spMain.appendChild(spLogoBox);
                        spMain.appendChild(spCopy);

                        var spFoot = document.createElement('div');
                        spFoot.className = 'home-sports-footer';
                        var spTime = document.createElement('span');
                        spTime.className = 'home-sports-time';
                        spTime.textContent = cardData.timeDetail || '';
                        spFoot.appendChild(spTime);

                        cardEl.appendChild(spTop);
                        cardEl.appendChild(spMain);
                        cardEl.appendChild(spFoot);

                        if (cardData.progressPct > 0) {
                            var spTrack = document.createElement('div');
                            spTrack.className = 'home-card-progress-track';
                            var spFill = document.createElement('div');
                            spFill.className = 'home-card-progress-fill home-sports-progress-fill';
                            spFill.style.width = cardData.progressPct + '%';
                            spTrack.appendChild(spFill);
                            cardEl.appendChild(spTrack);
                        }
                    } else {
                        cardEl.className = 'home-card' + (isFoc ? ' focused' : '');
                        var mediaEl = document.createElement('div');
                        mediaEl.className = 'home-card-media' + (cardData.isLogo ? ' is-logo' : '');
                        if (cardData.poster && /^https?:\/\//i.test(cardData.poster)) {
                            var img = document.createElement('img');
                            img.alt = cardData.title || '';
                            img.src = (typeof proxyPosterUrl === 'function') ? proxyPosterUrl(cardData.poster) : cardData.poster;
                            img.onerror = function() {
                                this.style.display = 'none';
                            };
                            mediaEl.appendChild(img);
                        } else {
                            var fbIcon = document.createElement('div');
                            fbIcon.className = 'home-card-fallback-icon';
                            fbIcon.textContent = cardData.isLogo ? '📺' : '🎬';
                            mediaEl.appendChild(fbIcon);
                        }
                        if (cardData.badge) {
                            var bd = document.createElement('span');
                            bd.className = 'home-card-badge';
                            bd.textContent = cardData.badge;
                            mediaEl.appendChild(bd);
                        }
                        if (cardData.progressPct > 0) {
                            var pTrack = document.createElement('div');
                            pTrack.className = 'home-card-progress-track';
                            var pFill = document.createElement('div');
                            pFill.className = 'home-card-progress-fill';
                            pFill.style.width = cardData.progressPct + '%';
                            pTrack.appendChild(pFill);
                            mediaEl.appendChild(pTrack);
                        }
                        var bodyEl = document.createElement('div');
                        bodyEl.className = 'home-card-body';
                        var tEl = document.createElement('div');
                        tEl.className = 'home-card-title';
                        tEl.textContent = cardData.title || '';
                        var sEl = document.createElement('div');
                        sEl.className = 'home-card-sub';
                        sEl.textContent = cardData.sub || '';
                        bodyEl.appendChild(tEl);
                        bodyEl.appendChild(sEl);
                        cardEl.appendChild(mediaEl);
                        cardEl.appendChild(bodyEl);
                    }
                    cardEl.onclick = function(ev) {
                        if (ev && ev.stopPropagation) ev.stopPropagation();
                        activeCol = 'home';
                        homeHubShelfIdx = sIndex;
                        homeHubCardIdx = cIndex;
                        activateHomeHubCard(sIndex, cIndex);
                    };
                    rowEl.appendChild(cardEl);
                })(si, ci, sh.cards[ci]);
            }
            shelfEl.appendChild(rowEl);
            frag.appendChild(shelfEl);
        }
        container.appendChild(frag);
        var focusedNode = container.querySelector('.home-card.focused, .home-quick-card.focused, .home-sports-card.focused');
        if (focusedNode && typeof focusedNode.scrollIntoView === 'function') {
            try {
                focusedNode.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            } catch (eScr) {}
        }
    }

    function openHomeHub() {
        if (settingsOpen && typeof closeSettings === 'function') {
            closeSettings(true);
        }
        homeHubOpen = true;
        homeHubShelfIdx = 0;
        homeHubCardIdx = 0;
        modeIdx = getModeIndexById('home');
        activeCol = 'home';
        if (document.body && document.body.classList) {
            document.body.classList.add('home-hub-active');
            document.body.classList.remove('cinema-grid-active');
        }
        if (homeHubPanelEl) {
            homeHubPanelEl.classList.add('visible');
        }
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
        renderModes();
        updateColumnFocusClasses();
        renderHomeHub();
        if (typeof hydrateUnresolvedFavorites === 'function') {
            setTimeout(function() {
                hydrateUnresolvedFavorites('all');
            }, 350);
        }
        setTimeout(function() {
            hydrateSportsSpotlightEpg();
        }, 450);
    }

    function closeHomeHub(skipModeRestore) {
        homeHubOpen = false;
        if (document.body && document.body.classList) {
            document.body.classList.remove('home-hub-active');
        }
        if (homeHubPanelEl) {
            homeHubPanelEl.classList.remove('visible');
            homeHubPanelEl.classList.remove('focused');
        }
        if (!skipModeRestore) {
            var restoreIdx = (modes[lastContentModeIdx] && isContentModeId(modes[lastContentModeIdx].id)) ? lastContentModeIdx : getModeIndexById('live');
            if (modes[modeIdx] && modes[modeIdx].id === 'home') {
                modeIdx = restoreIdx;
            }
            if (activeCol === 'home') {
                activeCol = 'cats';
            }
            if (!Array.isArray(rawCats) || rawCats.length === 0) {
                switchMode(restoreIdx);
                return;
            }
            if (typeof syncCinemaGridLayout === 'function') {
                syncCinemaGridLayout();
            }
            renderModes();
            updateColumnFocusClasses();
            if (typeof syncGuideMiniPipState === 'function') {
                syncGuideMiniPipState();
            }
        }
    }

    function activateHomeHubCard(sIdx, cIdx) {
        var shelf = homeHubShelves[sIdx];
        var card = shelf && shelf.cards ? shelf.cards[cIdx] : null;
        if (!card) return;
        if (card.kind === 'quick') {
            var act = card.action;
            if (act === 'search') {
                openSearch();
                return;
            }
            if (act === 'epg') {
                closeHomeHub(false);
                var targetEpgCh = (currentPlayingItem && !currentPlayingItem.isVod && !currentPlayingItem.isSeries) ? currentPlayingItem : (allChannels && allChannels[0] ? allChannels[0] : null);
                openEpgModal(targetEpgCh);
                return;
            }
            closeHomeHub(true);
            var targetIdx = getModeIndexById(act);
            switchMode(targetIdx);
            activeCol = 'cats';
            updateColumnFocusClasses();
            return;
        }
        if ((card.kind === 'media' || card.kind === 'sports') && card.item) {
            var it = card.item;
            var isLiveCard = !it.isVod && !it.isSeries && !it.isEpisode;
            if (isLiveCard && typeof resolveLiveItemWithCatalogMeta === 'function') {
                it = resolveLiveItemWithCatalogMeta(it) || it;
            }
            if (card.kind === 'sports' && card.status === 'upcoming' && typeof showToast === 'function') {
                showToast((card.sportIcon ? (card.sportIcon + ' ') : '') + homeHubTr('home_sports_tuned_upcoming', 'Starts {t} — tuned to {ch}', { t: card.kickoffShort || '', ch: it.name || '' }));
            }
            closeHomeHub(false);
            if ((it.isVod || it.isSeries) && !it.isEpisode && typeof openVodDetailsModal === 'function') {
                openVodDetailsModal(it);
                return;
            }
            if (isLiveCard && typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(it)) {
                syncLiveChannelCursorOnZap(it);
                return;
            }
            setOverlayVisible(false);
            var needsColdM3uDrmHydration = Boolean(
                isLiveCard &&
                (!Array.isArray(allChannels) || allChannels.length === 0) &&
                (typeof hasItemDrmOrHeaderMeta !== 'function' || !hasItemDrmOrHeaderMeta(it)) &&
                api && typeof api.getProviderType === 'function' && api.getProviderType() === 'm3u' &&
                typeof api.fetchLiveCatalog === 'function'
            );
            if (needsColdM3uDrmHydration) {
                var reqHomeProfId = activeProfileId;
                showOSD(formatOsdTitle(it), 'Loading channel metadata...');
                api.fetchLiveCatalog(false).then(function(cat) {
                    if (activeProfileId !== reqHomeProfId) {
                        return;
                    }
                    if (cat && Array.isArray(cat.genres) && cat.genres.length > 3 && liveGenres.length <= 3) {
                        liveGenres = cat.genres;
                    }
                    if (cat && Array.isArray(cat.channels) && cat.channels.length > 0 && allChannels.length === 0) {
                        allChannels = cat.channels;
                        allChannelsFullLoaded = true;
                        if (typeof applyAllChannelOverridesToList === 'function') {
                            applyAllChannelOverridesToList(allChannels);
                        }
                        rebuildGenreChannelCounts();
                    }
                    var hydratedIt = (typeof resolveLiveItemWithCatalogMeta === 'function') ? (resolveLiveItemWithCatalogMeta(it) || it) : it;
                    playItem(hydratedIt);
                }).catch(function() {
                    if (activeProfileId === reqHomeProfId) {
                        playItem(it);
                    }
                });
                return;
            }
            playItem(it);
        }
    }

    function handleHomeHubKeydown(nav) {
        if (!homeHubOpen || activeCol !== 'home') {
            return false;
        }
        var shelf = homeHubShelves[homeHubShelfIdx];
        if (!shelf || !shelf.cards || shelf.cards.length === 0) {
            activeCol = 'modes';
            updateColumnFocusClasses();
            return true;
        }
        if (nav.uiPrev) {
            if (homeHubCardIdx > 0) {
                homeHubCardIdx--;
                renderHomeHub();
            } else {
                activeCol = 'modes';
                updateColumnFocusClasses();
                renderHomeHub();
            }
            return true;
        }
        if (nav.uiNext) {
            if (homeHubCardIdx + 1 < shelf.cards.length) {
                homeHubCardIdx++;
                renderHomeHub();
            }
            return true;
        }
        if (nav.isUp) {
            if (homeHubShelfIdx > 0) {
                homeHubShelfIdx--;
                var prevSh = homeHubShelves[homeHubShelfIdx];
                homeHubCardIdx = Math.min(homeHubCardIdx, Math.max(0, (prevSh ? prevSh.cards.length : 1) - 1));
                renderHomeHub();
            }
            return true;
        }
        if (nav.isDown) {
            if (homeHubShelfIdx + 1 < homeHubShelves.length) {
                homeHubShelfIdx++;
                var nextSh = homeHubShelves[homeHubShelfIdx];
                homeHubCardIdx = Math.min(homeHubCardIdx, Math.max(0, (nextSh ? nextSh.cards.length : 1) - 1));
                renderHomeHub();
            }
            return true;
        }
        if (nav.isEnter) {
            activateHomeHubCard(homeHubShelfIdx, homeHubCardIdx);
            return true;
        }
        if (nav.isBack) {
            activeCol = 'modes';
            updateColumnFocusClasses();
            renderHomeHub();
            return true;
        }
        return false;
    }

    function initTiviMateFeatures() {
        applyEpgAndGuideVisualPrefs();
        applyAudioSyncDelayMs(audioSyncDelayMs);
        applyAudioPassthroughAndAfr();
        applySubtitleAppearance();
        if (isStreamHealthHudPrefEnabled()) {
            toggleStatsHud(true, true);
        }

        var bindClick = function(id, fn) {
            var el = document.getElementById(id);
            if (el) el.onclick = fn;
        };
        bindClick('btn-cats-prefix-clean', function(ev) {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            openCatPrefixFilterModal();
        });
        bindClick('btn-items-view-toggle', function(ev) {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            if (typeof toggleVodGridListView === 'function') {
                toggleVodGridListView();
            }
        });
        bindClick('btn-open-cat-prefix', function(ev) {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            openCatPrefixFilterModal();
        });
        var pfxTabs = document.querySelectorAll('#cat-prefix-mode-tabs .cat-prefix-tab');
        for (var pt = 0; pt < pfxTabs.length; pt++) {
            (function(tb) {
                tb.onclick = function() {
                    catPrefixFocusZone = 'tabs';
                    loadCatPrefixModalMode(tb.getAttribute('data-prefix-mode'));
                };
            })(pfxTabs[pt]);
        }
        bindClick('btn-cat-prefix-all', function() { setAllCatPrefixSelections(true); });
        bindClick('btn-cat-prefix-none', function() { setAllCatPrefixSelections(false); });
        bindClick('btn-cat-prefix-apply', applyCatPrefixFilterSelection);
        bindClick('btn-cat-prefix-close', closeCatPrefixFilterModal);
        bindClick('btn-open-keymap', openKeymapModal);
        bindClick('btn-nas-test', saveAndTestNasTarget);
        bindClick('btn-dvr-nas', exportSelectedDvrClipToNas);
        bindClick('btn-opensub-login', function() {
            persistTiviMateSettingsFromInputs(profiles[editingProfileIndex]);
            loginOpenSubtitlesAccount(false);
        });
        bindClick('btn-trakt-sync', function() {
            persistTiviMateSettingsFromInputs(profiles[editingProfileIndex]);
            syncTraktAllWatched();
        });
        bindClick('btn-sync-export', function() { openSyncCodeModal('export'); });
        bindClick('btn-sync-import', function() { openSyncCodeModal('import'); });
        bindClick('btn-sync-modal-apply', applySyncCodeInput);
        bindClick('btn-sync-modal-close', closeSyncCodeModal);
        bindClick('btn-run-speed-diag', runNetworkSpeedDiagnostics);
        bindClick('btn-apply-diag-buffers', applyRecommendedDiagnosticBuffers);
        bindClick('btn-resume-continue', function() { confirmResumePromptChoice(false); });
        bindClick('btn-resume-restart', function() { confirmResumePromptChoice(true); });
        bindClick('skip-intro-btn', function() { performSkipIntro(); });
        bindClick('skip-intro-minus', function(ev) {
            if (ev && ev.stopPropagation) { ev.stopPropagation(); }
            stepCurrentSeriesIntroSkip(-15);
        });
        bindClick('skip-intro-plus', function(ev) {
            if (ev && ev.stopPropagation) { ev.stopPropagation(); }
            stepCurrentSeriesIntroSkip(15);
        });
        bindClick('btn-discovery-clear', function(ev) {
            if (ev && ev.stopPropagation) { ev.stopPropagation(); }
            clearMetadataDiscoveryFilter(false);
        });
        bindClick('tracks-style-bg', function() { cycleSubtitleBg(); });
        bindClick('tracks-style-pos', function() { cycleSubtitlePos(); });
        if (osdQuickActionsEl) {
            var qaBtns = osdQuickActionsEl.querySelectorAll('button[data-osd-action]');
            for (var qi = 0; qi < qaBtns.length; qi++) {
                (function(btnEl) {
                    btnEl.onclick = function(ev) {
                        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                        triggerOsdQuickAction(btnEl.getAttribute('data-osd-action'));
                    };
                })(qaBtns[qi]);
            }
        }
        bindClick('guide-pip-badge', function() {
            if (typeof tryResumeAlreadyPlayingItem === 'function' && currentPlayingItem && tryResumeAlreadyPlayingItem(currentPlayingItem)) {
                return;
            }
            setOverlayVisible(false);
        });
        if (shakaVideoEl && !shakaVideoEl._guidePipClickBound) {
            shakaVideoEl._guidePipClickBound = true;
            shakaVideoEl.addEventListener('click', function(ev) {
                if (uiVisible && shakaVideoEl.classList && shakaVideoEl.classList.contains('guide-mini-pip')) {
                    if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                    if (typeof tryResumeAlreadyPlayingItem === 'function' && currentPlayingItem && tryResumeAlreadyPlayingItem(currentPlayingItem)) {
                        return;
                    }
                    setOverlayVisible(false);
                }
            });
        }
        bindClick('dvr-tab-clips', function() { switchDvrModalTab('clips'); });
        bindClick('dvr-tab-rules', function() { switchDvrModalTab('rules'); });
        bindClick('btn-dvr-rule-add', addWatchlistRuleFromInputs);
        bindClick('btn-dvr-rules-eval', function() { runWatchlistRulesCheckNow(true); });
        bindClick('btn-dvr-rules-close', closeDvrModal);
        bindClick('btn-ce-scan-dead', startDeadChannelScan);
        bindClick('btn-ce-scan-stop', stopDeadChannelScan);
        bindClick('btn-audio-sync-minus', function() { stepAudioSyncDelayMs(-50); });
        bindClick('btn-audio-sync-plus', function() { stepAudioSyncDelayMs(50); });
        bindClick('btn-audio-sync-reset', function() { applyAudioSyncDelayMs(0); showToast('Audio Sync Reset: 0 ms'); });

        bindClick('btn-ts-rew', function() { seekLiveTimeshiftBy(-15); });
        bindClick('btn-ts-toggle', toggleLiveTimeshiftPause);
        bindClick('btn-ts-fwd', function() { seekLiveTimeshiftBy(15); });
        bindClick('btn-ts-live', jumpLiveTimeshiftToEdge);

        bindClick('btn-mv-layout', function() {
            var b = document.getElementById('btn-mv-layout');
            if (b && typeof b.blur === 'function') b.blur();
            toggleMultiViewLayout();
        });
        bindClick('mv-layout-label', toggleMultiViewLayout);
        bindClick('btn-mv-pick', function() {
            var b = document.getElementById('btn-mv-pick');
            if (b && typeof b.blur === 'function') b.blur();
            if (multiViewPickerOpen) {
                closeMultiViewChannelPicker();
            } else {
                openMultiViewChannelPicker();
            }
        });
        bindClick('btn-mv-fullscreen', function() {
            var b = document.getElementById('btn-mv-fullscreen');
            if (b && typeof b.blur === 'function') b.blur();
            promoteMultiViewTileToFullscreen();
        });
        bindClick('btn-mv-close', closeMultiViewOverlay);
        bindClick('btn-mv-picker-close', closeMultiViewChannelPicker);
        var mvFilt = document.getElementById('inp-mv-filter');
        if (mvFilt) {
            mvFilt.oninput = function() { renderMultiViewPickerList(mvFilt.value); };
        }
        var mvTiles = document.querySelectorAll('#mv-grid .mv-tile');
        for (var ti = 0; ti < mvTiles.length; ti++) {
            (function(idx) {
                mvTiles[idx].onclick = function() {
                    multiViewFocusIdx = idx;
                    multiViewAudioIdx = idx;
                    syncMultiViewUi();
                    if (!multiViewSlots[idx] && !multiViewPickerOpen) {
                        openMultiViewChannelPicker();
                    }
                };
            })(ti);
        }

        bindClick('btn-cg-close', closeCustomGroupsModal);
        bindClick('btn-cg-create', function() {
            var inp = document.getElementById('inp-cg-name');
            if (!inp || !inp.value.trim()) {
                showToast('Enter a group name first');
                return;
            }
            var created = createCustomGroup(inp.value);
            inp.value = '';
            if (created) {
                showToast('Created group: ' + created.name);
                renderCustomGroupsModal();
            }
        });

        bindClick('btn-ce-tab-channel', function() { switchChannelEditorTab('channel'); });
        bindClick('btn-ce-tab-group', function() { switchChannelEditorTab('group'); });
        bindClick('btn-ce-close', closeChannelEditorModal);
        bindClick('btn-ce-group-close', closeChannelEditorModal);
        var epgSearchInp = document.getElementById('inp-ce-epg-search');
        if (epgSearchInp) {
            epgSearchInp.oninput = renderChannelEditorEpgCandidates;
        }
        bindClick('btn-ce-save', function() {
            if (!channelEditorTargetCh) {
                showToast('No channel selected');
                return;
            }
            var gv = function(id) { var el = document.getElementById(id); return el ? el.value : ''; };
            saveChannelOverride(channelEditorTargetCh, {
                customName: gv('inp-ce-name'),
                customNum: gv('inp-ce-num'),
                customLogo: gv('inp-ce-logo'),
                epgIdOverride: gv('inp-ce-epg-id'),
                epgOffsetOverride: gv('sel-ce-epg-offset'),
                userAgent: gv('inp-ce-ua'),
                httpReferer: gv('inp-ce-referer'),
                catchupType: gv('sel-ce-catchup')
            });
            showToast('Saved overrides for ' + channelEditorTargetCh.name);
            closeChannelEditorModal();
        });
        bindClick('btn-ce-reset', function() {
            if (!channelEditorTargetCh) return;
            resetChannelOverride(channelEditorTargetCh);
            showToast('Channel overrides reset');
            closeChannelEditorModal();
        });
        bindClick('btn-ce-group-save', function() {
            if (!channelEditorTargetCat) return;
            var inp = document.getElementById('inp-ce-group-name');
            saveGroupOverrideName(channelEditorTargetCat.id, inp ? inp.value : '');
            showToast('Category renamed');
            closeChannelEditorModal();
        });
        bindClick('btn-ce-group-up', function() {
            if (!channelEditorTargetCat) return;
            if (moveCategoryOrder(channelEditorTargetCat.id, -1)) {
                showToast('Moved category up');
            }
        });
        bindClick('btn-ce-group-down', function() {
            if (!channelEditorTargetCat) return;
            if (moveCategoryOrder(channelEditorTargetCat.id, 1)) {
                showToast('Moved category down');
            }
        });
        bindClick('btn-ce-group-reset', function() {
            if (!channelEditorTargetCat) return;
            saveGroupOverrideName(channelEditorTargetCat.id, '');
            saveGroupOrder(getActiveContentModeId(), []);
            showToast('Category name & order reset');
            closeChannelEditorModal();
        });

        bindClick('btn-km-tab-player', function() {
            keymapActiveTab = 'player';
            keymapFocusIdx = 0;
            keymapFocusArea = 'rows';
            var el = document.getElementById('km-list');
            if (el) el.scrollTop = 0;
            renderKeymapModal();
        });
        bindClick('btn-km-tab-guide', function() {
            keymapActiveTab = 'guide';
            keymapFocusIdx = 0;
            keymapFocusArea = 'rows';
            var el = document.getElementById('km-list');
            if (el) el.scrollTop = 0;
            renderKeymapModal();
        });
        bindClick('btn-km-reset', function() {
            resetRemoteKeymap(keymapActiveTab);
            renderKeymapModal();
            showToast('Remote keymap reset to defaults');
        });
        bindClick('btn-km-close', closeKeymapModal);

        var liveChangeSelects = [
            selStreamFormatEl, selVodBufferSizeEl, selStreamHealthHudEl,
            selEpgTransparencyEl, selEpgMiniPlayerEl, selGuideOverlayModeEl, selMergedPlaylistsEl,
            selGuidePipEl, selDedupChannelsEl, selEpgFuzzyEl,
            selAudioDelayEl, selAudioPassthroughEl, selAfrModeEl, selTimeshiftEnabledEl,
            selAutoReconnectEl, selAutoBootEl, selLogoPriorityEl, selNasAutoExportEl
        ];
        for (var si = 0; si < liveChangeSelects.length; si++) {
            if (liveChangeSelects[si]) {
                liveChangeSelects[si].addEventListener('change', function() {
                    persistTiviMateSettingsFromInputs(profiles[editingProfileIndex]);
                });
            }
        }
        if (typeof initAmbientScreensaver === 'function') {
            initAmbientScreensaver();
        }
        if (typeof initCookieRefreshSettings === 'function') {
            initCookieRefreshSettings();
        }
        if (typeof startLanRemoteControlBridge === 'function') {
            startLanRemoteControlBridge();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() {
            initTiviMateFeatures();
            initApp();
        });
    } else {
        initTiviMateFeatures();
        initApp();
    }
