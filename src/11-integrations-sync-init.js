'use strict';
    function isEpgFuzzyMatchEnabled() {
        try {
            return (localStorage.getItem('cfg_epg_fuzzy') || 'on') !== 'off';
        } catch (e) {
            return true;
        }
    }
    function normalizeFuzzyBaseName(rawName) {
        var s = String(rawName || '');
        s = s.replace(/^\s*(?:\[[A-Za-z0-9\s]{1,8}\]|\([A-Za-z0-9\s]{1,8}\)|\|[A-Za-z0-9\s]{1,8}\||[A-Za-z]{2,3}\s*[:|\-\/])\s*/g, '');
        s = s.replace(/[\[\(]\s*(?:FHD|UHD|4K|8K|HD|SD|1080p|720p|480p|HEVC|H\.?265|H\.?264|RAW|VIP|DRM|BACKUP|MULTI|AUTO|LQ|HQ|50FPS|60FPS|LIVE|EN|US|UK|CA|FR|DE|ES|IT|AR|TR|NL|PT|PL|RU)\s*[\]\)]/gi, ' ');
        s = s.replace(/\b(?:FHD|UHD|4K|8K|HD|SD|1080p|720p|480p|HEVC|H265|H264|RAW|VIP|DRM|BACKUP|MULTI|AUTO|LQ|HQ|50FPS|60FPS|SERVER\s*\d+|BK\d*)\b/gi, ' ');
        s = s.replace(/\+\s*1\b/g, ' plus1 ');
        s = s.replace(/\bIII\b/g, ' 3 ').replace(/\bII\b/g, ' 2 ').replace(/\bIV\b/g, ' 4 ');
        s = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/^\s+|\s+$/g, '');
        return s;
    }
    function computeBigramDiceSimilarity(a, b) {
        var s1 = String(a || '').toLowerCase().replace(/\s+/g, '');
        var s2 = String(b || '').toLowerCase().replace(/\s+/g, '');
        if (!s1 || !s2) return 0;
        if (s1 === s2) return 1;
        if (s1.length < 2 || s2.length < 2) {
            return s1 === s2 ? 1 : 0;
        }
        var counts = {};
        var total1 = s1.length - 1;
        var total2 = s2.length - 1;
        for (var i = 0; i < total1; i++) {
            var bg = s1.slice(i, i + 2);
            counts[bg] = (counts[bg] || 0) + 1;
        }
        var overlap = 0;
        for (var j = 0; j < total2; j++) {
            var bg2 = s2.slice(j, j + 2);
            if (counts[bg2] && counts[bg2] > 0) {
                overlap++;
                counts[bg2]--;
            }
        }
        return (2 * overlap) / (total1 + total2);
    }
    function findFuzzyXmltvChannelMatch(catalog, rawName) {
        if (!catalog || !catalog.programsByChannel) return '';
        var cleanTarget = normalizeFuzzyBaseName(rawName);
        if (!cleanTarget || cleanTarget.length < 3) return '';
        var targetCompact = cleanTarget.replace(/\s+/g, '');
        if (!targetCompact || targetCompact.length < 3) return '';
        if (!catalog._fuzzyEntries || !catalog._fuzzyCompactMap || !catalog._fuzzyGramIndex) {
            var entries = [];
            var compactMap = {};
            var gramIndex = {};
            var seenId = {};
            var chIds = Object.keys(catalog.programsByChannel);
            for (var i = 0; i < chIds.length; i++) {
                var cid = chIds[i];
                if (!catalog.programsByChannel[cid] || catalog.programsByChannel[cid].length === 0) continue;
                var meta = (catalog.channelsById && catalog.channelsById[cid]) ? catalog.channelsById[cid] : null;
                var candidates = [cid];
                if (meta && Array.isArray(meta.displayNames)) {
                    for (var d = 0; d < meta.displayNames.length; d++) {
                        candidates.push(meta.displayNames[d]);
                    }
                }
                for (var c = 0; c < candidates.length; c++) {
                    var normC = normalizeFuzzyBaseName(candidates[c]);
                    if (normC && normC.length >= 3) {
                        var compactC = normC.replace(/\s+/g, '');
                        if (!compactC || compactC.length < 3) continue;
                        var dedupK = cid + '|' + compactC;
                        if (!seenId[dedupK]) {
                            seenId[dedupK] = true;
                            var entryIdx = entries.length;
                            entries.push({ id: cid, norm: normC, compact: compactC });
                            if (!compactMap[compactC]) {
                                compactMap[compactC] = cid;
                            }
                            var gLenIdx = compactC.length >= 4 ? 3 : 2;
                            var seenG = {};
                            for (var giIdx = 0; giIdx <= compactC.length - gLenIdx; giIdx++) {
                                var gram = compactC.slice(giIdx, giIdx + gLenIdx);
                                if (seenG[gram]) continue;
                                seenG[gram] = true;
                                var bucket = gramIndex[gram];
                                if (!bucket) {
                                    gramIndex[gram] = [entryIdx];
                                } else if (bucket.length < 260) {
                                    bucket.push(entryIdx);
                                }
                            }
                        }
                    }
                }
            }
            catalog._fuzzyEntries = entries;
            catalog._fuzzyCompactMap = compactMap;
            catalog._fuzzyGramIndex = gramIndex;
            catalog._fuzzyResultCache = {};
            catalog._fuzzyResultCacheSize = 0;
        }
        if (catalog._fuzzyResultCache && typeof catalog._fuzzyResultCache[targetCompact] === 'string') {
            return catalog._fuzzyResultCache[targetCompact];
        }
        var exactHit = catalog._fuzzyCompactMap[targetCompact];
        if (exactHit) {
            if (catalog._fuzzyResultCacheSize < 12000) {
                catalog._fuzzyResultCache[targetCompact] = exactHit;
                catalog._fuzzyResultCacheSize++;
            }
            return exactHit;
        }
        var list = catalog._fuzzyEntries;
        var gramIndexRef = catalog._fuzzyGramIndex;
        var maxLenDiff = Math.max(5, Math.floor(targetCompact.length * 0.55));
        var gLen = targetCompact.length >= 4 ? 3 : 2;
        var hitCounts = {};
        var candIndices = [];
        var seenT = {};
        var totalQueryGrams = 0;
        for (var gi = 0; gi <= targetCompact.length - gLen; gi++) {
            var qg = targetCompact.slice(gi, gi + gLen);
            if (seenT[qg]) continue;
            seenT[qg] = true;
            totalQueryGrams++;
            var b = gramIndexRef[qg];
            if (!b) continue;
            for (var bi = 0; bi < b.length; bi++) {
                var eIdx = b[bi];
                if (!hitCounts[eIdx]) {
                    hitCounts[eIdx] = 1;
                    candIndices.push(eIdx);
                } else {
                    hitCounts[eIdx]++;
                }
            }
        }
        var minHits = (totalQueryGrams >= 4 && candIndices.length > 48) ? 2 : 1;
        var bestId = '';
        var bestScore = 0;
        for (var ci = 0; ci < candIndices.length; ci++) {
            var idx = candIndices[ci];
            if (hitCounts[idx] < minHits) continue;
            var row = list[idx];
            if (Math.abs(row.compact.length - targetCompact.length) > maxLenDiff) {
                continue;
            }
            var sim = computeBigramDiceSimilarity(targetCompact, row.compact);
            if (sim > bestScore) {
                bestScore = sim;
                bestId = row.id;
                if (bestScore >= 0.99) break;
            }
        }
        var resolved = bestScore >= 0.78 ? bestId : '';
        if (catalog._fuzzyResultCacheSize < 12000) {
            catalog._fuzzyResultCache[targetCompact] = resolved;
            catalog._fuzzyResultCacheSize++;
        }
        return resolved;
    }

    // --- F7: Smart Channel Quality Deduplication & Backup Link Grouping ---
    var liveDedupNeedsReload = false;
    function isChannelDedupEnabled() {
        try {
            return (localStorage.getItem('cfg_dedup_channels') || 'off') === 'on';
        } catch (e) {
            return false;
        }
    }
    function isCatalogCacheDedupValid(cachedObj, expectedDedup) {
        if (!cachedObj || typeof cachedObj !== 'object') {
            return false;
        }
        var cachedDedup = (typeof cachedObj.deduped === 'boolean') ? cachedObj.deduped : true;
        return cachedDedup === Boolean(expectedDedup);
    }
    function invalidateCatalogCacheForDedupToggle(prof) {
        liveDedupNeedsReload = true;
        try {
            localStorage.removeItem('stalker_live');
        } catch (eRmDedup) {}
        if (typeof api !== 'undefined' && api) {
            api.m3uCatalogCache = null;
            api.liveRefreshPromise = null;
        }
        if (typeof profileLiveCatalogCache === 'object' && profileLiveCatalogCache) {
            if (prof && prof.id) {
                delete profileLiveCatalogCache[prof.id];
            }
            if (typeof activeProfileId !== 'undefined' && activeProfileId) {
                delete profileLiveCatalogCache[activeProfileId];
            }
        }
        if (typeof api !== 'undefined' && api && api.proxyUrl && typeof proxyFetch === 'function') {
            var targetProfId = (prof && prof.id) ? prof.id : ((typeof activeProfileId !== 'undefined') ? activeProfileId : '');
            var targetMac = (prof && prof.mac) ? prof.mac : '';
            if (targetProfId) {
                proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent(targetProfId) + '&action=delete&mac=' + encodeURIComponent(targetMac), {
                    method: 'POST'
                }).catch(function() {});
            }
        }
    }
    function extractChannelDedupInfo(rawName) {
        var fastRe = extractChannelDedupInfo._fastRe || (extractChannelDedupInfo._fastRe = /(?:8K|4320P|4K|UHD|2160P|FHD|1080[PI]|HD|720P|SD|480P|576P|LQ|HQ|HEVC|H\.?26[45]|RAW|VIP|BACKUP|BK\d*|ALT|50FPS|60FPS|SERVER\s*\d+)/i);
        var punctRe = extractChannelDedupInfo._punctRe || (extractChannelDedupInfo._punctRe = /[\s\-_|:,.\[\]()\/\\!@#%^&*=?~`'"<>]+/g);
        var trimEdgeRe = extractChannelDedupInfo._trimEdgeRe || (extractChannelDedupInfo._trimEdgeRe = /^\s+|\s+$/g);
        var nameStr = String(rawName || '').trim();
        if (!fastRe.test(nameStr)) {
            var fastBase = nameStr.toLowerCase().replace(punctRe, ' ').replace(trimEdgeRe, '');
            return {
                baseName: nameStr,
                normBase: fastBase || nameStr.toLowerCase(),
                qualityScore: 150,
                qualityTag: 'STD'
            };
        }
        var bracketRe = extractChannelDedupInfo._bracketRe || (extractChannelDedupInfo._bracketRe = /[\[\(]\s*(?:8K|4K|UHD|2160P|FHD|1080P|1080I|HD|720P|SD|480P|576P|HEVC|H\.?265|H\.?264|RAW|VIP|BACKUP|BK\d*|ALT|50FPS|60FPS|LQ|HQ|SERVER\s*\d+)\s*[\]\)]/gi);
        var wordRe = extractChannelDedupInfo._wordRe || (extractChannelDedupInfo._wordRe = /\b(?:8K|4K|UHD|2160P|FHD|1080P|1080I|HD|720P|SD|480P|576P|HEVC|H265|H264|RAW|VIP|BACKUP|BK\d*|ALT|50FPS|60FPS|LQ|HQ|SERVER\s*\d+)\b/gi);
        var scoreTokRe = extractChannelDedupInfo._scoreTokRe || (extractChannelDedupInfo._scoreTokRe = /\b(?:8K|4320P|4K|UHD|2160P|FHD|1080[PI]|HD|720P|SD|480P|576P|LQ|HEVC|H\.?265|60FPS|50FPS|RAW|BACKUP|BK\d*|ALT|SERVER\s*[2-9])\b/g);
        var wsRe = extractChannelDedupInfo._wsRe || (extractChannelDedupInfo._wsRe = /\s+/g);
        var edgePipeRe = extractChannelDedupInfo._edgePipeRe || (extractChannelDedupInfo._edgePipeRe = /^[\s\-|:]+|[\s\-|:]+$/g);

        var upper = nameStr.toUpperCase();
        var tierRank = 0; // 5=8K, 4=4K, 3=FHD, 2=HD, 1=SD
        var hasHevc = false;
        var hasFpsRaw = false;
        var hasBackup = false;
        scoreTokRe.lastIndex = 0;
        var sm;
        while ((sm = scoreTokRe.exec(upper)) !== null) {
            var tok = sm[0];
            var c0 = tok.charCodeAt(0);
            if (c0 === 56 || (c0 === 52 && tok === '4320P')) { // 8K, 4320P
                if (tierRank < 5) tierRank = 5;
            } else if (c0 === 52 || c0 === 85 || c0 === 50) { // 4K, 480P, UHD, 2160P
                if (tok === '480P') {
                    if (tierRank < 1) tierRank = 1;
                } else if (tierRank < 4) {
                    tierRank = 4;
                }
            } else if (c0 === 70 || c0 === 49) { // FHD, 1080P, 1080I
                if (tierRank < 3) tierRank = 3;
            } else if (c0 === 72) { // HD, HEVC, H265, H.265
                if (tok === 'HD') {
                    if (tierRank < 2) tierRank = 2;
                } else {
                    hasHevc = true;
                }
            } else if (c0 === 55) { // 720P
                if (tierRank < 2) tierRank = 2;
            } else if (c0 === 83) { // SD, SERVER [2-9]
                if (tok === 'SD') {
                    if (tierRank < 1) tierRank = 1;
                } else {
                    hasBackup = true;
                }
            } else if (c0 === 53) { // 576P, 50FPS
                if (tok === '576P') {
                    if (tierRank < 1) tierRank = 1;
                } else {
                    hasFpsRaw = true;
                }
            } else if (c0 === 76) { // LQ
                if (tierRank < 1) tierRank = 1;
            } else if (c0 === 54 || c0 === 82) { // 60FPS, RAW
                hasFpsRaw = true;
            } else if (c0 === 66 || c0 === 65) { // BACKUP, BK*, ALT
                hasBackup = true;
            }
        }
        var score = tierRank === 5 ? 500 : (tierRank === 4 ? 400 : (tierRank === 3 ? 300 : (tierRank === 2 ? 200 : (tierRank === 1 ? 100 : 150))));
        var qualityTag = tierRank === 5 ? '8K' : (tierRank === 4 ? '4K' : (tierRank === 3 ? 'FHD' : (tierRank === 2 ? 'HD' : (tierRank === 1 ? 'SD' : 'STD'))));
        if (hasHevc) score += 20;
        if (hasFpsRaw) score += 15;
        if (hasBackup) score -= 30;

        bracketRe.lastIndex = 0;
        wordRe.lastIndex = 0;
        var base = nameStr;
        if (base.indexOf('[') !== -1 || base.indexOf('(') !== -1) {
            base = base.replace(bracketRe, ' ');
        }
        base = base.replace(wordRe, ' ').replace(wsRe, ' ').replace(edgePipeRe, '');
        var normBase = base.toLowerCase().replace(punctRe, ' ').replace(trimEdgeRe, '');
        return {
            baseName: base || nameStr,
            normBase: normBase || nameStr.toLowerCase(),
            qualityScore: score,
            qualityTag: qualityTag
        };
    }
    function mergeDuplicateQualityChannels(channels) {
        if (!Array.isArray(channels) || channels.length < 2) {
            return Array.isArray(channels) ? channels : [];
        }
        function buildDrmMetaFromCh(srcCh) {
            if (!srcCh || !(srcCh.drmType || srcCh.drmLicenseUrl || srcCh.drmServerCert || srcCh.clearKeys || srcCh.clearKeyPair || srcCh.clearKeyJwk || srcCh.streamHeaders || srcCh.drmHeaders || srcCh.manifestType || srcCh.mimeType)) {
                return null;
            }
            return {
                drmType: srcCh.drmType || '',
                drmLicenseUrl: srcCh.drmLicenseUrl || '',
                drmCustomData: srcCh.drmCustomData || '',
                drmServerCert: srcCh.drmServerCert || '',
                clearKeyPair: srcCh.clearKeyPair || '',
                clearKeyJwk: srcCh.clearKeyJwk || '',
                clearKeys: srcCh.clearKeys ? extendObj(srcCh.clearKeys, null) : null,
                streamHeaders: srcCh.streamHeaders ? extendObj(srcCh.streamHeaders, null) : null,
                drmHeaders: srcCh.drmHeaders ? extendObj(srcCh.drmHeaders, null) : null,
                userAgent: srcCh.userAgent || '',
                authQuery: srcCh.authQuery || '',
                manifestType: srcCh.manifestType || '',
                mimeType: srcCh.mimeType || ''
            };
        }
        function compareBucketItems(a, b) {
            if (b.score !== a.score) return b.score - a.score;
            return a.idx - b.idx;
        }
        var groupedFirstSlot = {}; // gKey -> index in result[]
        var groupedBuckets = {};   // gKey -> array of { ch, score, idx } ONLY when duplicates exist
        var groupedFirstMeta = {}; // gKey -> { score, idx } for first item before promotion
        var result = [];
        var multiKeys = [];
        var multiSlots = [];
        var total = channels.length;
        for (var i = 0; i < total; i++) {
            var ch = channels[i];
            if (!ch || !ch.cmd) continue;
            var info = extractChannelDedupInfo(ch.origName || ch.name || '');
            if (!info.normBase || info.normBase.length < 2) {
                result.push(ch);
                continue;
            }
            var gKey = (ch.genreId || '*') + '|' + info.normBase;
            var existingSlot = groupedFirstSlot[gKey];
            if (existingSlot === undefined) {
                groupedFirstSlot[gKey] = result.length;
                groupedFirstMeta[gKey] = { score: info.qualityScore, idx: i };
                result.push(ch);
            } else {
                var bucket = groupedBuckets[gKey];
                if (!bucket) {
                    var fm = groupedFirstMeta[gKey];
                    bucket = [
                        { ch: result[existingSlot], score: fm.score, idx: fm.idx },
                        { ch: ch, score: info.qualityScore, idx: i }
                    ];
                    groupedBuckets[gKey] = bucket;
                    multiKeys.push(gKey);
                    multiSlots.push(existingSlot);
                } else {
                    bucket.push({ ch: ch, score: info.qualityScore, idx: i });
                }
            }
        }
        for (var mi = 0; mi < multiKeys.length; mi++) {
            var mBucket = groupedBuckets[multiKeys[mi]];
            mBucket.sort(compareBucketItems);
            var primary = extendObj({}, mBucket[0].ch);
            var bucketNeedsObjCmds = false;
            for (var bChk = 0; bChk < mBucket.length; bChk++) {
                var chkCh = mBucket[bChk].ch;
                if (chkCh.drmType || chkCh.drmLicenseUrl || chkCh.drmServerCert || chkCh.clearKeys || chkCh.clearKeyPair || chkCh.clearKeyJwk || chkCh.streamHeaders || chkCh.drmHeaders || chkCh.manifestType || chkCh.mimeType) {
                    bucketNeedsObjCmds = true;
                    break;
                }
                if (Array.isArray(chkCh.cmds)) {
                    for (var cChk = 0; cChk < chkCh.cmds.length; cChk++) {
                        if (chkCh.cmds[cChk] && typeof chkCh.cmds[cChk] === 'object') {
                            bucketNeedsObjCmds = true;
                            break;
                        }
                    }
                    if (bucketNeedsObjCmds) break;
                }
            }
            var mergedCmds = [];
            var seenCmds = {};
            for (var bi = 0; bi < mBucket.length; bi++) {
                var bCh = mBucket[bi].ch;
                if (Array.isArray(bCh.cmds) && bCh.cmds.length > 0) {
                    for (var ci = 0; ci < bCh.cmds.length; ci++) {
                        var rawEntry = bCh.cmds[ci];
                        var rawUrl1 = (rawEntry && typeof rawEntry === 'object') ? String(rawEntry.cmd || '').trim() : String(rawEntry || '').trim();
                        if (rawUrl1 && !seenCmds[rawUrl1]) {
                            seenCmds[rawUrl1] = true;
                            if (bucketNeedsObjCmds) {
                                if (rawEntry && typeof rawEntry === 'object') {
                                    mergedCmds.push(rawEntry);
                                } else {
                                    var dm1 = buildDrmMetaFromCh(bCh);
                                    mergedCmds.push(dm1 ? { cmd: rawUrl1, useTmp: bCh.useTmpLink ? 1 : 0, drmMeta: dm1 } : { cmd: rawUrl1, useTmp: bCh.useTmpLink ? 1 : 0 });
                                }
                            } else {
                                mergedCmds.push(rawUrl1);
                            }
                        }
                    }
                } else {
                    var cleanC2 = String(bCh.cmd || '').trim();
                    if (cleanC2 && !seenCmds[cleanC2]) {
                        seenCmds[cleanC2] = true;
                        if (bucketNeedsObjCmds) {
                            var dm2 = buildDrmMetaFromCh(bCh);
                            mergedCmds.push(dm2 ? { cmd: cleanC2, useTmp: bCh.useTmpLink ? 1 : 0, drmMeta: dm2 } : { cmd: cleanC2, useTmp: bCh.useTmpLink ? 1 : 0 });
                        } else {
                            mergedCmds.push(cleanC2);
                        }
                    }
                }
                if (!primary.logo && bCh.logo) primary.logo = bCh.logo;
                if (!primary.epgChannelId && bCh.epgChannelId) primary.epgChannelId = bCh.epgChannelId;
            }
            var firstMergedUrl = mergedCmds.length > 0 ?
                ((mergedCmds[0] && typeof mergedCmds[0] === 'object') ? String(mergedCmds[0].cmd || '') : String(mergedCmds[0] || '')) :
                '';
            primary.cmd = firstMergedUrl || primary.cmd;
            if (mergedCmds.length > 1) {
                primary.cmds = mergedCmds;
                primary._mergedVariantCount = mergedCmds.length;
            }
            result[multiSlots[mi]] = primary;
        }
        return result;
    }
    function mergeDuplicateQualityChannelsAsync(channels, budgetMs) {
        if (!Array.isArray(channels) || channels.length < 800) {
            return Promise.resolve(mergeDuplicateQualityChannels(channels));
        }
        var maxMs = Math.max(6, Number(budgetMs) || 10);
        return new Promise(function(resolve) {
            var grouped = {};
            var order = [];
            var i = 0;
            var total = channels.length;
            var oi = 0;
            var result = [];
            function buildDrmMetaAsync(srcCh) {
                if (!srcCh || !(srcCh.drmType || srcCh.drmLicenseUrl || srcCh.drmServerCert || srcCh.clearKeys || srcCh.clearKeyPair || srcCh.clearKeyJwk || srcCh.streamHeaders || srcCh.drmHeaders || srcCh.manifestType || srcCh.mimeType)) {
                    return null;
                }
                return {
                    drmType: srcCh.drmType || '',
                    drmLicenseUrl: srcCh.drmLicenseUrl || '',
                    drmCustomData: srcCh.drmCustomData || '',
                    drmServerCert: srcCh.drmServerCert || '',
                    clearKeyPair: srcCh.clearKeyPair || '',
                    clearKeyJwk: srcCh.clearKeyJwk || '',
                    clearKeys: srcCh.clearKeys ? extendObj(srcCh.clearKeys, null) : null,
                    streamHeaders: srcCh.streamHeaders ? extendObj(srcCh.streamHeaders, null) : null,
                    drmHeaders: srcCh.drmHeaders ? extendObj(srcCh.drmHeaders, null) : null,
                    userAgent: srcCh.userAgent || '',
                    authQuery: srcCh.authQuery || '',
                    manifestType: srcCh.manifestType || '',
                    mimeType: srcCh.mimeType || ''
                };
            }
            function stepGroup() {
                if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) {
                    setTimeout(stepGroup, 2000);
                    return;
                }
                var t0 = Date.now();
                var n = 0;
                while (i < total) {
                    var ch = channels[i];
                    var idx = i++;
                    if (ch && ch.cmd) {
                        var info = extractChannelDedupInfo(ch.origName || ch.name || '');
                        if (!info.normBase || info.normBase.length < 2) {
                            order.push({ single: ch });
                        } else {
                            var gKey = String(ch.genreId || '*') + '|' + info.normBase;
                            if (!grouped[gKey]) {
                                grouped[gKey] = [];
                                order.push({ key: gKey });
                            }
                            grouped[gKey].push({ ch: ch, score: info.qualityScore, tag: info.qualityTag, idx: idx });
                        }
                    }
                    n++;
                    if ((n & 63) === 0 && (Date.now() - t0) >= maxMs) {
                        setTimeout(stepGroup, 4);
                        return;
                    }
                }
                setTimeout(stepMerge, 4);
            }
            function stepMerge() {
                if (typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow()) {
                    setTimeout(stepMerge, 2000);
                    return;
                }
                var t0 = Date.now();
                var n = 0;
                while (oi < order.length) {
                    var entry = order[oi++];
                    if (entry.single) {
                        result.push(entry.single);
                    } else {
                        var bucket = grouped[entry.key];
                        if (bucket && bucket.length > 0) {
                            if (bucket.length === 1) {
                                result.push(bucket[0].ch);
                            } else {
                                bucket.sort(function(a, b) {
                                    if (b.score !== a.score) return b.score - a.score;
                                    return a.idx - b.idx;
                                });
                                var primary = extendObj({}, bucket[0].ch);
                                var needsObj = false;
                                for (var bChk = 0; bChk < bucket.length; bChk++) {
                                    var chkCh = bucket[bChk].ch;
                                    if (chkCh.drmType || chkCh.drmLicenseUrl || chkCh.drmServerCert || chkCh.clearKeys || chkCh.clearKeyPair || chkCh.clearKeyJwk || chkCh.streamHeaders || chkCh.drmHeaders || chkCh.manifestType || chkCh.mimeType) {
                                        needsObj = true;
                                        break;
                                    }
                                    if (Array.isArray(chkCh.cmds)) {
                                        for (var cChk = 0; cChk < chkCh.cmds.length; cChk++) {
                                            if (chkCh.cmds[cChk] && typeof chkCh.cmds[cChk] === 'object') {
                                                needsObj = true;
                                                break;
                                            }
                                        }
                                        if (needsObj) break;
                                    }
                                }
                                var mergedCmds = [];
                                var seenCmds = {};
                                for (var bi = 0; bi < bucket.length; bi++) {
                                    var bCh = bucket[bi].ch;
                                    if (Array.isArray(bCh.cmds) && bCh.cmds.length > 0) {
                                        for (var ci = 0; ci < bCh.cmds.length; ci++) {
                                            var rawE = bCh.cmds[ci];
                                            var c1 = (rawE && typeof rawE === 'object') ? String(rawE.cmd || '').trim() : String(rawE || '').trim();
                                            if (c1 && !seenCmds[c1]) {
                                                seenCmds[c1] = true;
                                                if (needsObj) {
                                                    if (rawE && typeof rawE === 'object') {
                                                        mergedCmds.push(rawE);
                                                    } else {
                                                        var dmA1 = buildDrmMetaAsync(bCh);
                                                        mergedCmds.push(dmA1 ? { cmd: c1, useTmp: bCh.useTmpLink ? 1 : 0, drmMeta: dmA1 } : { cmd: c1, useTmp: bCh.useTmpLink ? 1 : 0 });
                                                    }
                                                } else {
                                                    mergedCmds.push(c1);
                                                }
                                            }
                                        }
                                    } else {
                                        var c2 = String(bCh.cmd || '').trim();
                                        if (c2 && !seenCmds[c2]) {
                                            seenCmds[c2] = true;
                                            if (needsObj) {
                                                var dmA2 = buildDrmMetaAsync(bCh);
                                                mergedCmds.push(dmA2 ? { cmd: c2, useTmp: bCh.useTmpLink ? 1 : 0, drmMeta: dmA2 } : { cmd: c2, useTmp: bCh.useTmpLink ? 1 : 0 });
                                            } else {
                                                mergedCmds.push(c2);
                                            }
                                        }
                                    }
                                    if (!primary.logo && bCh.logo) primary.logo = bCh.logo;
                                    if (!primary.epgChannelId && bCh.epgChannelId) primary.epgChannelId = bCh.epgChannelId;
                                }
                                var firstUrlA = mergedCmds.length > 0 ?
                                    ((mergedCmds[0] && typeof mergedCmds[0] === 'object') ? String(mergedCmds[0].cmd || '') : String(mergedCmds[0] || '')) :
                                    '';
                                primary.cmd = firstUrlA || primary.cmd;
                                if (mergedCmds.length > 1) {
                                    primary.cmds = mergedCmds;
                                    primary._mergedVariantCount = mergedCmds.length;
                                }
                                result.push(primary);
                            }
                        }
                    }
                    n++;
                    if ((n & 127) === 0 && (Date.now() - t0) >= maxMs) {
                        setTimeout(stepMerge, 4);
                        return;
                    }
                }
                resolve(result);
            }
            setTimeout(stepGroup, 0);
        });
    }
    function resolveSelectionIndexAfterLiveDedup(prevItem, nextList, fallbackIdx) {
        if (!Array.isArray(nextList) || nextList.length === 0) {
            return 0;
        }
        var clampedFallback = Math.max(0, Math.min(Number(fallbackIdx) || 0, nextList.length - 1));
        if (!prevItem) {
            return clampedFallback;
        }
        var prevId = prevItem.id !== undefined ? String(prevItem.id) : '';
        var prevCmd = String(prevItem.cmd || '').trim();
        var i;
        if (prevId) {
            for (i = 0; i < nextList.length; i++) {
                if (nextList[i] && String(nextList[i].id) === prevId) {
                    return i;
                }
            }
        }
        if (prevCmd) {
            for (i = 0; i < nextList.length; i++) {
                var cand = nextList[i];
                if (!cand) {
                    continue;
                }
                if (String(cand.cmd || '').trim() === prevCmd) {
                    return i;
                }
                if (Array.isArray(cand.cmds)) {
                    for (var c = 0; c < cand.cmds.length; c++) {
                        var ce = cand.cmds[c];
                        var cUrl = (ce && typeof ce === 'object') ? String(ce.cmd || '').trim() : String(ce || '').trim();
                        if (cUrl && cUrl === prevCmd) {
                            return i;
                        }
                    }
                }
            }
        }
        return clampedFallback;
    }
    function applyBackgroundLiveDedupResult(rawChannelsRef, dedupedChannels, orderedGenres, refreshProfId, refreshEpoch) {
        if (!Array.isArray(dedupedChannels) || dedupedChannels.length === 0) {
            return false;
        }
        if (activeProfileId !== refreshProfId || (api && api.sessionEpoch !== refreshEpoch)) {
            return false;
        }
        var isMergedActive = Boolean(typeof isMergedPlaylistsEnabled === 'function' && isMergedPlaylistsEnabled());
        if (!isMergedActive && allChannels !== rawChannelsRef) {
            return false;
        }
        var prevSelectedLiveItem = (getActiveContentModeId() === 'live' && currentItems && currentItems[itemIdx])
            ? currentItems[itemIdx]
            : null;
        var prevIdx = itemIdx;
        if (typeof applyAllChannelOverridesToList === 'function') {
            applyAllChannelOverridesToList(dedupedChannels);
        }
        if (typeof saveProfileLiveCatalogSnapshot === 'function') {
            saveProfileLiveCatalogSnapshot(refreshProfId, orderedGenres || liveGenres, dedupedChannels);
        }
        if (isMergedActive && typeof applyMergedPlaylistsToLiveState === 'function') {
            applyMergedPlaylistsToLiveState();
        } else {
            allChannels = dedupedChannels;
        }
        rebuildGenreChannelCounts();
        if (getActiveContentModeId() === 'live') {
            var activeLiveCat = currentCats[catIdx];
            var activeLiveCatId = activeLiveCat ? String(activeLiveCat.id) : '*';
            if (activeLiveCat && activeLiveCat.isCustomGroup && typeof getChannelsForCustomGroup === 'function') {
                rawItems = getChannelsForCustomGroup(activeLiveCat.customGroupId);
            } else if (activeLiveCatId === 'fav') {
                var favIds = getFavList('live');
                var favChs = [];
                for (var fi = 0; fi < favIds.length; fi++) {
                    var fItem = channelByIdMap[String(favIds[fi])];
                    if (fItem) { favChs.push(fItem); }
                }
                rawItems = favChs;
            } else if (activeLiveCatId === 'rec') {
                rawItems = getRecentItems(false);
            } else if (activeLiveCatId === '*') {
                rawItems = allChannels;
            } else if (genreChannelsMap[activeLiveCatId]) {
                rawItems = genreChannelsMap[activeLiveCatId];
            }
            catsFilterMemo = null;
            itemsFilterMemo = null;
            applyColumnFilters();
            itemIdx = resolveSelectionIndexAfterLiveDedup(prevSelectedLiveItem, currentItems, prevIdx);
            if (catsListEl) {
                catsListEl._forceRebuild = true;
            }
            if (itemsListEl) {
                itemsListEl._forceRebuild = true;
            }
            if (uiVisible) {
                renderCats();
                renderItems();
                updatePreviewPanel();
            }
        }
        return true;
    }

    // --- F2: Online Subtitle Search & Download inside Tracks Modal ---
    function cleanTitleForOnlineSearch(rawTitle) {
        return String(rawTitle || '')
            .replace(/^\s*(?:\[[A-Za-z0-9\s\-]{1,12}\]|\([A-Za-z0-9\s\-]{1,10}\)|[A-Za-z]{2,3}\s*[:|\-])\s*/g, '')
            .replace(/[\[\(]\s*(?:MULTI(?:[\s\-_/]+(?:SUBS?|AUDIO|LANG))?|[A-Za-z]{2,3}[\s\-_/]+(?:SUBS?|DUBS?|AUDIO)|(?:SUBS?|DUBS?)[\s\-_/]+[A-Za-z]{2,3}|4K|UHD|FHD|HD|SD|1080p|720p|2160p|HEVC|H\.?265|BLURAY|WEB-?DL|WEBRIP|CAM|HDTS|EXTENDED|UNRATED|DUAL(?:[\s\-_/]+AUDIO)?|SUBBED|DUBBED|SUB|DUB|VOSTFR)\s*[\]\)]/gi, ' ')
            .replace(/\b(?:4K|UHD|FHD|1080p|720p|2160p|HEVC|H265|BLURAY|WEBRIP|WEB-DL|MULTI-?SUBS?|MULTI-?AUDIO|VOSTFR)\b/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }
    function syncOnlineSubtitleSearchBar(item) {
        var inp = document.getElementById('inp-sub-search');
        var sel = document.getElementById('sel-sub-search-lang');
        var btn = document.getElementById('btn-sub-search');
        if (inp) {
            inp.value = item ? cleanTitleForOnlineSearch(item.origName || item.name || '') : '';
        }
        if (sel) {
            var prefL = String(localStorage.getItem('cfg_pref_sub_lang') || '').toLowerCase().slice(0, 2);
            if (prefL && sel.querySelector('option[value="' + prefL + '"]')) {
                sel.value = prefL;
            }
        }
        if (btn && !btn._subSearchBound) {
            btn._subSearchBound = true;
            btn.onclick = function(ev) {
                ev.stopPropagation();
                performOnlineSubtitleSearch();
            };
        }
    }
    function extractMediaEpisodeCoords(item) {
        var out = { season: '', episode: '', tmdbId: '', imdbId: '' };
        if (!item || typeof item !== 'object') return out;
        var rawTmdb = item.tmdb_id || item.tmdbId || item.tmdb || '';
        if (rawTmdb && /^\d+$/.test(String(rawTmdb).trim())) {
            out.tmdbId = String(rawTmdb).trim();
        }
        var rawImdb = item.imdb_id || item.imdbId || item.imdb || '';
        if (rawImdb) {
            var imMatch = String(rawImdb).trim().match(/tt\d{5,10}/i);
            if (imMatch) out.imdbId = imMatch[0].toLowerCase();
        }
        var sNum = item.seasonId || item.season_num || item.season || '';
        var eNum = item.seriesNum || item.episode_num || item.episode || '';
        var nameStr = String(item.name || '');
        var seMatch = nameStr.match(/\bS0?(\d{1,2})\s*E0?(\d{1,3})\b/i);
        if (seMatch) {
            if (!sNum) sNum = seMatch[1];
            if (!eNum) eNum = seMatch[2];
        }
        if (sNum && /^\d+$/.test(String(sNum).trim())) out.season = String(parseInt(sNum, 10));
        if (eNum && /^\d+$/.test(String(eNum).trim())) out.episode = String(parseInt(eNum, 10));
        return out;
    }
    function loginOpenSubtitlesAccount(silent) {
        var osKey = String(localStorage.getItem('cfg_opensub_api_key') || '').trim();
        var osUser = String(localStorage.getItem('cfg_opensub_user') || '').trim();
        var osPass = String(localStorage.getItem('cfg_opensub_pass') || '');
        if (!osKey || !osUser || !osPass) {
            if (!silent) {
                showToast('⚠ Enter OpenSubtitles API Key, Username & Password first (or leave blank for keyless subtitles)');
            }
            return Promise.resolve({ ok: false, error: 'Missing OpenSubtitles credentials' });
        }
        if (!silent) {
            showToast('🔑 Signing in to OpenSubtitles.com...');
        }
        return proxyFetch(api.proxyUrl + '/opensubtitles-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ apiKey: osKey, username: osUser, password: osPass })
        })
            .then(function(r) { return r.json(); })
            .then(function(d) {
                if (d && d.ok && d.token) {
                    safeSetStorage('cfg_opensub_token', String(d.token));
                    safeSetStorage('cfg_opensub_base_url', String(d.baseUrl || 'api.opensubtitles.com'));
                    if (!silent) {
                        var quotaHint = (d.user && d.user.allowed_downloads) ? (' (' + d.user.allowed_downloads + ' DL/day)') : '';
                        showToast('✅ OpenSubtitles signed in' + quotaHint);
                    }
                    return { ok: true, token: String(d.token), baseUrl: String(d.baseUrl || 'api.opensubtitles.com'), user: d.user || null };
                }
                safeSetStorage('cfg_opensub_token', '');
                var errMsg = (d && d.error) ? String(d.error) : 'OpenSubtitles login failed';
                if (!silent) {
                    showToast('⚠ ' + errMsg);
                }
                return { ok: false, error: errMsg };
            })
            .catch(function() {
                if (!silent) {
                    showToast('⚠ OpenSubtitles sign-in failed (check connection / proxy)');
                }
                return { ok: false, error: 'Network error' };
            });
    }
    function buildOpenSubtitlesRequestHeaders() {
        var headers = {};
        var osKey = String(localStorage.getItem('cfg_opensub_api_key') || '').trim();
        if (osKey) {
            headers['X-OpenSubtitles-Key'] = osKey;
        }
        var osToken = String(localStorage.getItem('cfg_opensub_token') || '').trim();
        if (osToken) {
            headers['X-OpenSubtitles-Token'] = osToken;
        }
        var osBaseUrl = String(localStorage.getItem('cfg_opensub_base_url') || '').trim();
        if (osBaseUrl) {
            headers['X-OpenSubtitles-Base-Url'] = osBaseUrl;
        }
        return headers;
    }
    function performOnlineSubtitleSearch() {
        var inp = document.getElementById('inp-sub-search');
        var sel = document.getElementById('sel-sub-search-lang');
        var q = inp ? String(inp.value || '').trim() : '';
        var lang = sel ? String(sel.value || 'en').trim() : 'en';
        var activeSubItem = currentPlayingItem || (typeof lockedPreviewItem !== 'undefined' && lockedPreviewItem) || (Array.isArray(currentItems) ? currentItems[itemIdx] : null);
        var coords = extractMediaEpisodeCoords(activeSubItem);
        if (!q && !coords.tmdbId && !coords.imdbId) {
            showToast('Enter a movie or episode title to search subtitles');
            return;
        }
        showToast('🔎 Searching online subtitles for "' + (q || coords.imdbId || ('TMDB #' + coords.tmdbId)) + '"...');
        var headers = buildOpenSubtitlesRequestHeaders();
        var searchUrl = api.proxyUrl + '/subtitles-search?q=' + encodeURIComponent(q) + '&lang=' + encodeURIComponent(lang);
        if (activeSubItem && (activeSubItem.isSeries || activeSubItem.isEpisode || activeSubItem.isSeason || (coords.season && coords.episode))) {
            searchUrl += '&type=series';
        }
        if (coords.tmdbId) searchUrl += '&tmdb_id=' + encodeURIComponent(coords.tmdbId);
        if (coords.imdbId) searchUrl += '&imdb_id=' + encodeURIComponent(coords.imdbId);
        if (coords.season) searchUrl += '&season=' + encodeURIComponent(coords.season);
        if (coords.episode) searchUrl += '&episode=' + encodeURIComponent(coords.episode);
        proxyFetch(searchUrl, { method: 'GET', headers: headers })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (!tracksModalOpen) return;
                var results = (data && Array.isArray(data.results)) ? data.results : [];
                if (results.length === 0) {
                    tracksOnlineSearchResults = [];
                    showToast(data && data.error ? ('⚠ ' + data.error) : 'No online subtitles found for "' + q + '"');
                    openTracksModal('sub', { preserveFocus: true });
                    return;
                }
                var mappedOnline = [];
                for (var ri = 0; ri < results.length && ri < 15; ri++) {
                    var sr = results[ri];
                    var rawSubTitle = String(sr.title || ('Online Sub #' + (ri + 1)));
                    var varMatch = rawSubTitle.match(/\s*\[(HI|SDH|Forced)\]\s*$/i);
                    var subVariant = varMatch ? varMatch[1].toUpperCase() : '';
                    var cleanSubLabelTitle = varMatch ? rawSubTitle.replace(/\s*\[(HI|SDH|Forced)\]\s*$/i, '').trim() : rawSubTitle;
                    var srcBadge = sr.downloads ? (sr.downloads + ' DL') :
                        (sr.source === 'OpenSubtitles Free' ? 'FREE' : (sr.source ? String(sr.source).toUpperCase() : 'DOWNLOAD'));
                    if (subVariant) {
                        srcBadge = subVariant + ' • ' + srcBadge;
                    }
                    mappedOnline.push({
                        id: 'online_sub_' + ri,
                        kind: 'online_sub',
                        fileId: sr.fileId || '',
                        downloadUrl: sr.downloadUrl || '',
                        title: rawSubTitle,
                        lang: sr.lang || lang,
                        label: '[' + String(sr.lang || lang).toUpperCase() + '] ' + (cleanSubLabelTitle || 'Subtitle'),
                        meta: srcBadge
                    });
                }
                tracksOnlineSearchResults = mappedOnline;
                tracksFocusZone = 'list';
                openTracksModal('sub', { preserveFocus: true });
                var firstSubIdx = -1;
                for (var fi = 0; fi < tracksModalItems.length; fi++) {
                    if (tracksModalItems[fi].kind === 'online_sub') {
                        firstSubIdx = fi;
                        break;
                    }
                }
                if (firstSubIdx !== -1) {
                    tracksModalIdx = firstSubIdx;
                    syncTracksFocusVisuals();
                    renderTracksModalList();
                }
                showToast('🌐 Found ' + results.length + ' online subtitle(s)');
            })
            .catch(function() {
                showToast('⚠ Online subtitle search failed (check connection / proxy)');
            });
    }
    function downloadAndApplyOnlineSubtitle(entry, retriedAfterLogin) {
        if (!entry) return;
        if (!retriedAfterLogin) {
            showToast('⬇ Downloading subtitle: ' + (entry.title || 'Subtitle') + '...');
        }
        var osKey = String(localStorage.getItem('cfg_opensub_api_key') || '').trim();
        var osUser = String(localStorage.getItem('cfg_opensub_user') || '').trim();
        var osPass = String(localStorage.getItem('cfg_opensub_pass') || '');
        var osToken = String(localStorage.getItem('cfg_opensub_token') || '').trim();
        var hasOsLoginCreds = Boolean(osKey && osUser && osPass);
        var needsPreLogin = Boolean(entry.fileId && !entry.downloadUrl && hasOsLoginCreds && !osToken && !retriedAfterLogin);
        var startPromise = needsPreLogin ? loginOpenSubtitlesAccount(true) : Promise.resolve({ ok: true });
        startPromise.then(function() {
            var headers = buildOpenSubtitlesRequestHeaders();
            var fetchUrl = api.proxyUrl + '/subtitles-fetch?title=' + encodeURIComponent(entry.title || 'Online Subtitle') +
                (entry.lang ? ('&lang=' + encodeURIComponent(entry.lang)) : '') +
                (entry.downloadUrl ? ('&url=' + encodeURIComponent(entry.downloadUrl)) : '') +
                (entry.fileId ? ('&file_id=' + encodeURIComponent(entry.fileId)) : '');
            return proxyFetch(fetchUrl, { method: 'GET', headers: headers })
                .then(function(r) { return r.json(); })
                .then(function(d) {
                    if ((!d || !d.ok || !d.rawText) && !retriedAfterLogin && hasOsLoginCreds && d && (d.needsLogin || d.statusCode === 401 || d.statusCode === 406)) {
                        safeSetStorage('cfg_opensub_token', '');
                        return loginOpenSubtitlesAccount(true).then(function(loginRes) {
                            if (loginRes && loginRes.ok) {
                                downloadAndApplyOnlineSubtitle(entry, true);
                                return;
                            }
                            showToast('⚠ ' + ((loginRes && loginRes.error) ? loginRes.error : ((d && d.error) ? d.error : 'Could not download subtitle')));
                        });
                    }
                    if (!d || !d.ok || !d.rawText) {
                        showToast('⚠ ' + ((d && d.error) ? d.error : 'Could not download subtitle'));
                        return;
                    }
                    applyReceivedExternalSubtitle({
                        name: d.name || entry.title || 'Online Subtitle',
                        format: d.format || 'srt',
                        rawText: d.rawText
                    }, false);
                    closeTracksModal();
                });
        }).catch(function() {
            showToast('⚠ Subtitle download failed');
        });
    }

    var lastAutoOnlineSubAttemptKey = '';
    function pickBestAutoOnlineSubtitleResult(results, prefLang) {
        if (!Array.isArray(results) || results.length === 0) {
            return null;
        }
        var wantLang = String(prefLang || '').toLowerCase().slice(0, 2);
        var best = null;
        var bestScore = -1;
        for (var i = 0; i < results.length; i++) {
            var r = results[i];
            if (!r || (!r.downloadUrl && !r.fileId)) {
                continue;
            }
            var rLang = String(r.lang || '').toLowerCase().slice(0, 2);
            var titleStr = String(r.title || '');
            var isHiOrForced = /\[(HI|SDH|Forced)\]/i.test(titleStr);
            var score = 100;
            if (wantLang && rLang === wantLang) {
                score += 60;
            }
            if (!isHiOrForced) {
                score += 40;
            }
            if (r.downloadUrl) {
                score += 20;
            }
            var dlNum = Number(r.downloads) || 0;
            if (dlNum > 0) {
                score += Math.min(30, Math.floor(Math.log(dlNum + 1) * 3));
            }
            if (score > bestScore) {
                bestScore = score;
                best = r;
            }
        }
        return best;
    }

    function maybeAutoFetchOnlineSubtitleForPlayback(item, prefLangHint) {
        var enabled = (typeof autoOnlineSubPref === 'string' ? autoOnlineSubPref : localStorage.getItem('cfg_auto_online_sub')) === 'on';
        if (!enabled || !item || (!item.isVod && !item.isEpisode) || currentExternalSubActive) {
            return;
        }
        var attemptKey = String(playSessionId) + ':' + String(item.id || item.name || '');
        if (lastAutoOnlineSubAttemptKey === attemptKey) {
            return;
        }
        lastAutoOnlineSubAttemptKey = attemptKey;
        var rawLang = String(prefLangHint || localStorage.getItem('cfg_pref_sub_lang') || '').trim().toLowerCase();
        if (rawLang === 'off') {
            return;
        }
        var langMap3to2 = { eng: 'en', ara: 'ar', spa: 'es', fre: 'fr', ger: 'de', tur: 'tr', por: 'pt', ita: 'it', rus: 'ru', hin: 'hi' };
        var lang2 = langMap3to2[rawLang] || (rawLang ? rawLang.slice(0, 2) : '');
        if (!lang2) {
            var uiL = String(localStorage.getItem('cfg_ui_lang') || 'en').toLowerCase().slice(0, 2);
            lang2 = uiL || 'en';
        }
        var q = cleanTitleForOnlineSearch(item.origName || item.name || '');
        var coords = extractMediaEpisodeCoords(item);
        if (!q && !coords.tmdbId && !coords.imdbId) {
            return;
        }
        var targetItemId = String(item.id || '');
        var targetSessId = playSessionId;
        var headers = buildOpenSubtitlesRequestHeaders();
        var searchUrl = api.proxyUrl + '/subtitles-search?q=' + encodeURIComponent(q) + '&lang=' + encodeURIComponent(lang2);
        if (item.isSeries || item.isEpisode || (coords.season && coords.episode)) {
            searchUrl += '&type=series';
        }
        if (coords.tmdbId) searchUrl += '&tmdb_id=' + encodeURIComponent(coords.tmdbId);
        if (coords.imdbId) searchUrl += '&imdb_id=' + encodeURIComponent(coords.imdbId);
        if (coords.season) searchUrl += '&season=' + encodeURIComponent(coords.season);
        if (coords.episode) searchUrl += '&episode=' + encodeURIComponent(coords.episode);
        proxyFetch(searchUrl, { method: 'GET', headers: headers })
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (playSessionId !== targetSessId || !currentPlayingItem || String(currentPlayingItem.id || '') !== targetItemId || currentExternalSubActive) {
                    return;
                }
                var results = (data && Array.isArray(data.results)) ? data.results : [];
                var picked = pickBestAutoOnlineSubtitleResult(results, lang2);
                if (!picked) {
                    return;
                }
                var fetchUrl = api.proxyUrl + '/subtitles-fetch?title=' + encodeURIComponent(picked.title || 'Online Subtitle') +
                    '&lang=' + encodeURIComponent(picked.lang || lang2) +
                    (picked.downloadUrl ? ('&url=' + encodeURIComponent(picked.downloadUrl)) : '') +
                    (picked.fileId ? ('&file_id=' + encodeURIComponent(picked.fileId)) : '');
                return proxyFetch(fetchUrl, { method: 'GET', headers: headers })
                    .then(function(fr) { return fr.json(); })
                    .then(function(fd) {
                        if (playSessionId !== targetSessId || !currentPlayingItem || String(currentPlayingItem.id || '') !== targetItemId || currentExternalSubActive) {
                            return;
                        }
                        if (!fd || !fd.ok || !fd.rawText) {
                            return;
                        }
                        applyReceivedExternalSubtitle({
                            name: fd.name || picked.title || 'Auto Subtitle',
                            format: fd.format || 'srt',
                            rawText: fd.rawText
                        }, true);
                        showToast('🌐 Auto-loaded subtitle [' + String(picked.lang || lang2).toUpperCase() + ']');
                    });
            })
            .catch(function() {});
    }

    // --- F3: TMDB Metadata Enrichment & Trakt Watch History Sync ---
    var tmdbInFlightMap = {};
    function getTmdbPreferredLanguage() {
        var code = 'en';
        try {
            if (typeof window !== 'undefined' && window.VortixI18n && typeof window.VortixI18n.getLang === 'function') {
                code = String(window.VortixI18n.getLang() || 'en');
            } else {
                code = String(localStorage.getItem('cfg_ui_lang') || 'en');
            }
        } catch (eLg) {}
        var map = {
            en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT',
            ar: 'ar-SA', tr: 'tr-TR', ru: 'ru-RU', nl: 'nl-NL', pl: 'pl-PL',
            'pt-BR': 'pt-BR', 'pt-PT': 'pt-PT', 'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW',
            ja: 'ja-JP', ko: 'ko-KR', hi: 'hi-IN', fa: 'fa-IR', he: 'he-IL',
            ro: 'ro-RO', el: 'el-GR', sv: 'sv-SE', da: 'da-DK', no: 'nb-NO',
            fi: 'fi-FI', cs: 'cs-CZ', hu: 'hu-HU', uk: 'uk-UA', vi: 'vi-VN',
            th: 'th-TH', id: 'id-ID', ms: 'ms-MY'
        };
        return map[code] || (code.indexOf('-') !== -1 ? code : (code + '-' + code.toUpperCase()));
    }
    function pickBestTmdbTrailerKey(videos) {
        if (!Array.isArray(videos) || videos.length === 0) return '';
        var bestKey = '';
        var bestScore = -1;
        for (var vi = 0; vi < videos.length; vi++) {
            var vObj = videos[vi];
            if (!vObj || String(vObj.site || '').toLowerCase() !== 'youtube' || !vObj.key) continue;
            var vType = String(vObj.type || '').toLowerCase();
            var score = 1;
            if (vType === 'trailer' && vObj.official === true) score = 100;
            else if (vType === 'trailer') score = 80;
            else if (vType === 'teaser' && vObj.official === true) score = 60;
            else if (vType === 'teaser') score = 40;
            if (score > bestScore) {
                bestScore = score;
                bestKey = String(vObj.key);
            }
        }
        return bestKey;
    }
    function enrichVodOrSeriesFromTmdb(item, cacheKey) {
        var apiKey = String(localStorage.getItem('cfg_tmdb_api_key') || '').trim();
        if (!apiKey || !item || (!item.isVod && !item.isSeries)) return;
        var hasComplete = Boolean(item.rating && item.desc && item.youtube_trailer && item.poster);
        if (hasComplete || tmdbInFlightMap[cacheKey]) return;
        tmdbInFlightMap[cacheKey] = true;
        var kind = item.isSeries ? 'tv' : 'movie';
        var tmdbLang = getTmdbPreferredLanguage();
        var shortLang = tmdbLang.split('-')[0] || 'en';
        var directTmdbId = String(item.tmdb_id || item.tmdbId || '').trim();
        var idPromise;
        if (directTmdbId && /^\d+$/.test(directTmdbId)) {
            idPromise = Promise.resolve(directTmdbId);
        } else {
            var cleanQ = cleanTitleForOnlineSearch(item.name || '').replace(/\(\s*(?:19|20)\d{2}\s*\)/g, '').trim();
            if (!cleanQ) {
                delete tmdbInFlightMap[cacheKey];
                return;
            }
            var searchUrl = 'https://api.themoviedb.org/3/search/' + kind + '?api_key=' + encodeURIComponent(apiKey) +
                '&language=' + encodeURIComponent(tmdbLang) + '&query=' + encodeURIComponent(cleanQ);
            if (item.year && /^\d{4}$/.test(String(item.year))) {
                searchUrl += (kind === 'tv' ? '&first_air_date_year=' : '&year=') + encodeURIComponent(String(item.year));
            }
            idPromise = fetch(searchUrl)
                .then(function(r) { return r.ok ? r.json() : null; })
                .then(function(searchJson) {
                    var hit = (searchJson && Array.isArray(searchJson.results) && searchJson.results[0]) ? searchJson.results[0] : null;
                    if (!hit || !hit.id) return '';
                    if (!item.desc && hit.overview) item.desc = String(hit.overview);
                    if (!item.rating && hit.vote_average) item.rating = Number(hit.vote_average).toFixed(1);
                    if (!item.poster && hit.poster_path) item.poster = 'https://image.tmdb.org/t/p/w500' + hit.poster_path;
                    if (!item.backdrop && hit.backdrop_path) item.backdrop = 'https://image.tmdb.org/t/p/w780' + hit.backdrop_path;
                    return String(hit.id);
                });
        }
        idPromise.then(function(resolvedId) {
            if (!resolvedId) {
                delete tmdbInFlightMap[cacheKey];
                return;
            }
            item.tmdb_id = resolvedId;
            var detailUrl = 'https://api.themoviedb.org/3/' + kind + '/' + encodeURIComponent(resolvedId) +
                '?api_key=' + encodeURIComponent(apiKey) +
                '&language=' + encodeURIComponent(tmdbLang) +
                '&include_video_language=' + encodeURIComponent(shortLang + ',en,null') +
                '&append_to_response=videos,credits,external_ids';
            return fetch(detailUrl).then(function(dr) { return dr.ok ? dr.json() : null; }).then(function(det) {
                if (det && !det.overview && tmdbLang !== 'en-US') {
                    var enFallbackUrl = 'https://api.themoviedb.org/3/' + kind + '/' + encodeURIComponent(resolvedId) +
                        '?api_key=' + encodeURIComponent(apiKey) + '&language=en-US';
                    return fetch(enFallbackUrl).then(function(er) { return er.ok ? er.json() : null; }).then(function(enDet) {
                        if (enDet && enDet.overview) det.overview = enDet.overview;
                        return det;
                    }).catch(function() { return det; });
                }
                return det;
            }).then(function(det) {
                delete tmdbInFlightMap[cacheKey];
                if (det) {
                    if (!item.desc && det.overview) item.desc = String(det.overview);
                    if (!item.rating && det.vote_average) item.rating = Number(det.vote_average).toFixed(1);
                    if (!item.poster && det.poster_path) item.poster = 'https://image.tmdb.org/t/p/w500' + det.poster_path;
                    if (!item.backdrop && det.backdrop_path) item.backdrop = 'https://image.tmdb.org/t/p/w780' + det.backdrop_path;
                    if (!item.imdb_id) {
                        var extImdb = det.imdb_id || (det.external_ids && det.external_ids.imdb_id) || '';
                        if (extImdb) item.imdb_id = String(extImdb);
                    }
                    if (!item.runtime) {
                        var rtMin = Number(det.runtime || (Array.isArray(det.episode_run_time) ? det.episode_run_time[0] : 0)) || 0;
                        if (rtMin > 0) item.runtime = rtMin + ' min';
                    }
                    if (!item.genre && Array.isArray(det.genres) && det.genres.length > 0) {
                        var gNames = [];
                        for (var gi = 0; gi < det.genres.length && gi < 3; gi++) {
                            if (det.genres[gi] && det.genres[gi].name) gNames.push(det.genres[gi].name);
                        }
                        if (gNames.length > 0) item.genre = gNames.join(', ');
                    }
                    if (!item.director) {
                        var dNames = [];
                        if (det.credits && Array.isArray(det.credits.crew)) {
                            for (var di = 0; di < det.credits.crew.length && dNames.length < 2; di++) {
                                var crewObj = det.credits.crew[di];
                                if (crewObj && String(crewObj.job || '').toLowerCase() === 'director' && crewObj.name) {
                                    dNames.push(crewObj.name);
                                }
                            }
                        }
                        if (dNames.length === 0 && Array.isArray(det.created_by)) {
                            for (var cbi = 0; cbi < det.created_by.length && dNames.length < 2; cbi++) {
                                if (det.created_by[cbi] && det.created_by[cbi].name) {
                                    dNames.push(det.created_by[cbi].name);
                                }
                            }
                        }
                        if (dNames.length > 0) item.director = dNames.join(', ');
                    }
                    if (!item.cast && det.credits && Array.isArray(det.credits.cast)) {
                        var cNames = [];
                        for (var ci = 0; ci < det.credits.cast.length && ci < 5; ci++) {
                            if (det.credits.cast[ci] && det.credits.cast[ci].name) cNames.push(det.credits.cast[ci].name);
                        }
                        if (cNames.length > 0) item.cast = cNames.join(', ');
                    }
                    if (!item.youtube_trailer && det.videos && Array.isArray(det.videos.results)) {
                        var bestTrailer = pickBestTmdbTrailerKey(det.videos.results);
                        if (bestTrailer) item.youtube_trailer = bestTrailer;
                    }
                }
                vodExtendedMetaCache[cacheKey] = extendObj(vodExtendedMetaCache[cacheKey] || {}, {
                    rating: item.rating || '',
                    runtime: item.runtime || '',
                    genre: item.genre || '',
                    director: item.director || '',
                    cast: item.cast || '',
                    desc: item.desc || '',
                    backdrop: item.backdrop || '',
                    tmdb_id: item.tmdb_id || '',
                    imdb_id: item.imdb_id || '',
                    youtube_trailer: item.youtube_trailer || ''
                });
                var curActivePrev = isPosterGridNavActive() ? lockedPreviewItem : currentItems[itemIdx];
                if (curActivePrev && String(curActivePrev.id) === String(item.id)) {
                    updatePreviewPanel(false, true);
                }
            });
        }).catch(function() {
            delete tmdbInFlightMap[cacheKey];
        });
    }
    function buildTraktHistoryEntryForItem(target) {
        if (!target || typeof target !== 'object') return null;
        var coords = extractMediaEpisodeCoords(target);
        var rawClean = cleanTitleForOnlineSearch(target.seriesName || target.name || '');
        var cleanName = String(rawClean || '')
            .replace(/[\s\-_|:]*\bS\d{1,2}\s*E\d{1,3}\b.*$/i, '')
            .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, '')
            .replace(/[\s\-_|:]+$/, '')
            .trim();
        if (!cleanName && !coords.tmdbId && !coords.imdbId) return null;
        var ids = {};
        if (coords.tmdbId) ids.tmdb = parseInt(coords.tmdbId, 10);
        if (coords.imdbId) ids.imdb = coords.imdbId;
        var entry = {};
        if (cleanName) entry.title = cleanName;
        var yr = parseInt(target.year, 10);
        if (!isNaN(yr) && yr > 1900 && yr < 2100) entry.year = yr;
        if (Object.keys(ids).length > 0) entry.ids = ids;
        var isShow = Boolean(target.isSeries || target.isEpisode || (coords.season && coords.episode));
        if (isShow) {
            if (coords.season && coords.episode) {
                entry.seasons = [{ number: parseInt(coords.season, 10), episodes: [{ number: parseInt(coords.episode, 10) }] }];
            }
            return { type: 'show', entry: entry };
        }
        return { type: 'movie', entry: entry };
    }
    function syncTraktWatchedItemById(itemId) {
        var token = String(localStorage.getItem('cfg_trakt_token') || '').trim();
        var clientId = String(localStorage.getItem('cfg_trakt_client_id') || '').trim();
        if (!token || !itemId) return;
        var target = (currentPlayingItem && String(currentPlayingItem.id) === String(itemId)) ? currentPlayingItem : null;
        if (!target || (!target.isVod && !target.isSeries && !target.isEpisode)) return;
        var built = buildTraktHistoryEntryForItem(target);
        if (!built) return;
        var movies = built.type === 'movie' ? [built.entry] : [];
        var shows = built.type === 'show' ? [built.entry] : [];
        if (isLocalProxyReachable && api && api.proxyUrl) {
            proxyFetch(api.proxyUrl + '/trakt-sync', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'scrobble_history',
                    token: token,
                    clientId: clientId,
                    movies: movies,
                    shows: shows
                })
            }).catch(function() {});
            return;
        }
        var hdrs = {
            'Content-Type': 'application/json',
            'trakt-api-version': '2',
            'Authorization': 'Bearer ' + token
        };
        if (clientId) hdrs['trakt-api-key'] = clientId;
        fetch('https://api.trakt.tv/sync/history', {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({ movies: movies, shows: shows })
        }).catch(function() {});
    }
    function syncTraktAllWatched() {
        var token = String(localStorage.getItem('cfg_trakt_token') || '').trim();
        var clientId = String(localStorage.getItem('cfg_trakt_client_id') || '').trim();
        var user = String(localStorage.getItem('cfg_trakt_user') || '').trim();
        if (!token) {
            showToast('⚠ Enter a Trakt Access Token in Settings or /setup first');
            return;
        }
        if (!clientId) {
            showToast('⚠ Enter your Trakt Client ID in Settings -> System first');
            return;
        }
        var watched = getWatchedMap() || {};
        var watchedIds = Object.keys(watched);
        var moviesToPush = [];
        var showsToPush = [];
        var itemLookup = {};
        var pools = [
            (typeof currentItems !== 'undefined' && Array.isArray(currentItems)) ? currentItems : [],
            (typeof allVodItems !== 'undefined' && Array.isArray(allVodItems)) ? allVodItems : [],
            (typeof allSeriesItems !== 'undefined' && Array.isArray(allSeriesItems)) ? allSeriesItems : []
        ];
        for (var p = 0; p < pools.length; p++) {
            for (var j = 0; j < pools[p].length; j++) {
                var cIt = pools[p][j];
                if (cIt && cIt.id !== undefined) itemLookup[String(cIt.id)] = cIt;
            }
        }
        for (var wi = 0; wi < watchedIds.length && (moviesToPush.length + showsToPush.length) < 120; wi++) {
            var wObj = itemLookup[String(watchedIds[wi])];
            if (!wObj) continue;
            var built = buildTraktHistoryEntryForItem(wObj);
            if (!built) continue;
            if (built.type === 'movie') moviesToPush.push(built.entry);
            else showsToPush.push(built.entry);
        }
        showToast('🔄 Two-way syncing ' + watchedIds.length + ' watched item(s) with Trakt' + (user ? (' (' + user + ')') : '') + '...');
        proxyFetch(api.proxyUrl + '/trakt-sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'verify_and_sync',
                token: token,
                clientId: clientId,
                user: user,
                movies: moviesToPush,
                shows: showsToPush
            })
        }).then(function(r) { return r.json(); }).then(function(res) {
            if (!res || !res.ok) {
                showToast('⚠ Trakt sync error: ' + ((res && res.error) ? res.error : 'check Client ID & token'));
                return;
            }
            var pulledMerged = 0;
            var pulledAll = (Array.isArray(res.pulledMovies) ? res.pulledMovies : []).concat(Array.isArray(res.pulledShows) ? res.pulledShows : []);
            if (pulledAll.length > 0 && typeof markItemWatched === 'function') {
                var byTmdb = {};
                var byTitle = {};
                var allKeys = Object.keys(itemLookup);
                for (var ak = 0; ak < allKeys.length; ak++) {
                    var li = itemLookup[allKeys[ak]];
                    if (!li) continue;
                    if (li.tmdb_id) byTmdb[String(li.tmdb_id)] = li;
                    var normT = cleanTitleForOnlineSearch(li.name || '').toLowerCase();
                    if (normT) byTitle[normT] = li;
                }
                for (var pi = 0; pi < pulledAll.length; pi++) {
                    var pe = pulledAll[pi];
                    if (!pe) continue;
                    var matched = (pe.tmdb && byTmdb[String(pe.tmdb)]) || (pe.title && byTitle[String(pe.title).toLowerCase()]) || null;
                    if (matched && !isItemWatched(matched.id)) {
                        markItemWatched(matched.id);
                        pulledMerged++;
                    }
                }
            }
            var pushedCount = Number(res.pushedCount || 0);
            showToast('✓ Trakt synced (' + (res.username || user || 'account') + '): ' + pushedCount + ' pushed, ' + pulledMerged + ' pulled');
        }).catch(function() {
            showToast('⚠ Could not reach local Trakt sync proxy');
        });
    }

    // --- F4 + Feature #5: Clean Quality & Audio Badges + Enhanced Stream Health HUD ---
    var statsHudVisible = false;
    var statsHudTimer = null;

    function normalizeVideoCodecBadge(rawCodec) {
        var s = String(rawCodec || '').trim().toUpperCase();
        if (!s) return '';
        if (s.indexOf('HEVC') !== -1 || s.indexOf('HVC1') !== -1 || s.indexOf('HEV1') !== -1 || s.indexOf('H265') !== -1 || s.indexOf('H.265') !== -1) return 'HEVC';
        if (s.indexOf('AVC') !== -1 || s.indexOf('H264') !== -1 || s.indexOf('H.264') !== -1) return 'H.264';
        if (s.indexOf('AV01') !== -1 || s === 'AV1') return 'AV1';
        if (s.indexOf('VP09') !== -1 || s.indexOf('VP9') !== -1) return 'VP9';
        if (s.indexOf('MP2V') !== -1 || s.indexOf('MPEG2') !== -1) return 'MPEG2';
        return s.split('.')[0].slice(0, 8);
    }

    function normalizeAudioCodecBadge(rawCodec, channels) {
        var s = String(rawCodec || '').trim().toUpperCase();
        var ch = Number(channels || 0);
        var label = '';
        if (s.indexOf('ATMOS') !== -1 || s.indexOf('EC-3+JOC') !== -1 || s.indexOf('EAC3_JOC') !== -1) {
            label = 'ATMOS';
        } else if (s.indexOf('EC-3') !== -1 || s.indexOf('EAC3') !== -1 || s.indexOf('EC3') !== -1 || s.indexOf('DDP') !== -1 || s.indexOf('DD+') !== -1) {
            label = 'EAC3';
        } else if (s.indexOf('AC-3') !== -1 || s.indexOf('AC3') !== -1 || s.indexOf('A52') !== -1 || s.indexOf('DOLBY') !== -1) {
            label = 'AC3';
        } else if (s.indexOf('DTS') !== -1) {
            label = 'DTS';
        } else if (s.indexOf('MP4A') !== -1 || s.indexOf('AAC') !== -1) {
            label = 'AAC';
        } else if (s.indexOf('OPUS') !== -1) {
            label = 'OPUS';
        } else if (s.indexOf('MP3') !== -1 || s.indexOf('MPA') !== -1) {
            label = 'MP3';
        } else if (s) {
            label = s.split('.')[0].slice(0, 8);
        }
        var chStr = '';
        if (ch >= 8) chStr = '7.1';
        else if (ch >= 6) chStr = '5.1';
        else if (ch === 2) chStr = '2.0';
        else if (ch === 1) chStr = '1.0';
        if (label && chStr && label !== 'ATMOS') {
            return label + ' ' + chStr;
        }
        return label || chStr;
    }

    function isSamsungTizenTv() {
        try {
            if (typeof tizen !== 'undefined' || (typeof webapis !== 'undefined' && webapis && webapis.avplay)) {
                return true;
            }
            if (typeof navigator !== 'undefined' && navigator && navigator.userAgent) {
                return /Tizen|SMART-TV|SamsungBrowser.*TV/i.test(String(navigator.userAgent));
            }
        } catch (eTzDet) {}
        return false;
    }

    function detectHdrBadgeFromContext(ctx) {
        var hdrRaw = String((ctx && ctx.hdr) || '').trim().toUpperCase();
        var codecRaw = String((ctx && ctx.videoCodec) || '').trim().toUpperCase();
        var titleRaw = String((ctx && ctx.title) || '').trim().toUpperCase();
        var combined = hdrRaw + ' ' + codecRaw + ' ' + titleRaw;
        var isSamsungTv = (ctx && ctx.isSamsungTizen !== undefined) ? Boolean(ctx.isSamsungTizen) : (typeof isSamsungTizenTv === 'function' ? isSamsungTizenTv() : false);
        var supportsDv = Boolean(ctx && ctx.supportsDolbyVision === true);
        if (/\b(DV|DOLBY\s*VISION|DOVI)\b/.test(combined) || codecRaw.indexOf('DVH1') !== -1 || codecRaw.indexOf('DVHE') !== -1) {
            if (isSamsungTv && !supportsDv) {
                return /\bHDR10\+(?!\w)/.test(combined) ? 'HDR10+' : 'HDR10';
            }
            return 'DOLBY VISION';
        }
        if (/\bHDR10\+(?!\w)/.test(combined)) {
            return 'HDR10+';
        }
        if (/\bHDR10\b/.test(combined) || /\bPQ\b/.test(hdrRaw) || /\bSMPTE2084\b/.test(hdrRaw)) {
            return 'HDR10';
        }
        if (/\bHLG\b/.test(hdrRaw) || /\bARIB-STD-B67\b/.test(hdrRaw)) {
            return 'HLG HDR';
        }
        if (/\bHDR\b/.test(combined)) {
            return 'HDR';
        }
        return '';
    }

    function queryAvPlayCurrentBitrateBps() {
        try {
            if (typeof webapis === 'undefined' || !webapis.avplay || typeof webapis.avplay.getStreamingProperty !== 'function') {
                return 0;
            }
            var propNames = ['CURRENT_BANDWITH', 'CURRENT_BANDWIDTH'];
            for (var pi = 0; pi < propNames.length; pi++) {
                try {
                    var raw = webapis.avplay.getStreamingProperty(propNames[pi]);
                    var n = Number(String(raw || '').replace(/[^\d.]/g, '')) || 0;
                    if (n >= 100000) {
                        return n;
                    }
                } catch (eProp) {}
            }
        } catch (eAvBwQ) {}
        return 0;
    }

    function resolveEffectiveAvPlayVideoMeta(avMeta, hlsVariants, liveBitrateBps, lockedVariantMeta) {
        var meta = avMeta || {};
        var w = Number(meta.width || 0);
        var h = Number(meta.height || 0);
        var fps = Number(meta.fps || 0);
        var bitrateBps = Math.max(Number(meta.bitrateBps || 0), Number(liveBitrateBps || 0));
        var videoCodec = String(meta.videoCodec || '').trim();
        var hdr = String(meta.hdr || '').trim();
        if (lockedVariantMeta && typeof lockedVariantMeta === 'object' && Number(lockedVariantMeta.height) > 0) {
            var lh = Number(lockedVariantMeta.height);
            var lw = Number(lockedVariantMeta.width) || (lh >= 2160 ? 3840 : (lh >= 1080 ? 1920 : (lh >= 720 ? 1280 : (lh >= 480 ? 854 : 640))));
            if (h <= 0 || Math.abs(h - lh) >= 120) {
                w = lw;
                h = lh;
            }
            if (!fps && Number(lockedVariantMeta.frameRate) >= 23) fps = Number(lockedVariantMeta.frameRate);
            if (!hdr && lockedVariantMeta.videoRange && lockedVariantMeta.videoRange !== 'SDR') hdr = String(lockedVariantMeta.videoRange);
            if (!videoCodec && lockedVariantMeta.codecs) videoCodec = String(lockedVariantMeta.codecs);
            if (bitrateBps <= 0 && Number(lockedVariantMeta.bandwidth) > 0) bitrateBps = Number(lockedVariantMeta.bandwidth);
        }
        var vars = Array.isArray(hlsVariants) ? hlsVariants : [];
        if (vars.length > 0 && bitrateBps >= 150000) {
            var bestVar = null;
            var bestDiff = Infinity;
            for (var vi = 0; vi < vars.length; vi++) {
                var v = vars[vi];
                if (!v || !(Number(v.height) > 0)) continue;
                var vBw = Number(v.bandwidth || v.peakBandwidth || 0);
                if (vBw <= 0) continue;
                var diff = Math.abs(vBw - bitrateBps);
                var ratio = bitrateBps / vBw;
                if (ratio >= 0.5 && ratio <= 1.85 && diff < bestDiff) {
                    bestDiff = diff;
                    bestVar = v;
                }
            }
            if (!bestVar) {
                for (var vj = 0; vj < vars.length; vj++) {
                    var v2 = vars[vj];
                    var v2Bw = Number(v2 && (v2.bandwidth || v2.peakBandwidth) || 0);
                    if (v2 && Number(v2.height) > 0 && v2Bw > 0 && bitrateBps >= v2Bw * 0.8) {
                        bestVar = v2;
                        break;
                    }
                }
            }
            if (bestVar && (h <= 0 || (Number(bestVar.height) > h && (h <= 540 || bitrateBps >= Number(bestVar.bandwidth || 0) * 0.8)))) {
                h = Number(bestVar.height);
                w = Number(bestVar.width) || (h >= 2160 ? 3840 : (h >= 1080 ? 1920 : (h >= 720 ? 1280 : (h >= 480 ? 854 : 640))));
                if (!fps && Number(bestVar.frameRate) >= 23) fps = Number(bestVar.frameRate);
                if (!hdr && bestVar.videoRange && bestVar.videoRange !== 'SDR') hdr = String(bestVar.videoRange);
                if (!videoCodec && bestVar.codecs) videoCodec = String(bestVar.codecs);
            }
        } else if (bitrateBps >= 2000000 && (h <= 0 || h <= 480)) {
            if (bitrateBps >= 9500000) {
                w = 3840;
                h = 2160;
            } else if (bitrateBps >= 4200000) {
                w = 1920;
                h = 1080;
            } else {
                w = 1280;
                h = 720;
            }
        }
        return {
            width: w,
            height: h,
            bitrateBps: bitrateBps,
            fps: fps,
            videoCodec: videoCodec,
            hdr: hdr
        };
    }

    function applyResolvedAvPlayTelemetryToCtx(telCtx) {
        if (!telCtx || activePlaybackBackend === 'shaka') return telCtx;
        var liveBw = queryAvPlayCurrentBitrateBps();
        var vars = (typeof getActiveHlsMasterVariants === 'function') ? getActiveHlsMasterVariants() : [];
        var lockedMeta = (typeof currentPlayingItem !== 'undefined' && currentPlayingItem && currentPlayingItem._avplayLockedVariantMeta) ? currentPlayingItem._avplayLockedVariantMeta : null;
        var eff = resolveEffectiveAvPlayVideoMeta(telCtx, vars, liveBw, lockedMeta);
        if (eff.width) telCtx.width = eff.width;
        if (eff.height) telCtx.height = eff.height;
        if (eff.bitrateBps >= 150000) telCtx.bitrateBps = eff.bitrateBps;
        if (eff.fps >= 23 && eff.fps <= 120) telCtx.fps = eff.fps;
        if (eff.videoCodec && !telCtx.videoCodec) telCtx.videoCodec = eff.videoCodec;
        if (eff.hdr && !telCtx.hdr) telCtx.hdr = eff.hdr;
        return telCtx;
    }

    function isStreamActivelyBuffering(bufferSecNum) {
        if (activePlaybackBackend === 'avplay') {
            var avBufFlag = Boolean(typeof avplayBufferingActive !== 'undefined' && avplayBufferingActive);
            if (!avBufFlag) {
                if (typeof isPlaybackHealthy !== 'undefined' && isPlaybackHealthy) {
                    return false;
                }
                try {
                    if (typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.getState === 'function' && webapis.avplay.getState() === 'PLAYING') {
                        return false;
                    }
                } catch (eAvSt) {}
                return Boolean(typeof liveBufferRetryTimer !== 'undefined' && liveBufferRetryTimer);
            }
            return true;
        }
        if (activePlaybackBackend === 'shaka') {
            if (typeof shakaVideoEl !== 'undefined' && shakaVideoEl) {
                if (!shakaVideoEl.paused && shakaVideoEl.readyState < 3 && (typeof bufferSecNum !== 'number' || bufferSecNum < 0 || bufferSecNum < 0.8)) {
                    return true;
                }
                if (shakaVideoEl.readyState >= 3 && (typeof bufferSecNum !== 'number' || bufferSecNum < 0 || bufferSecNum >= 1.0)) {
                    return false;
                }
            }
            return Boolean(typeof liveBufferRetryTimer !== 'undefined' && liveBufferRetryTimer);
        }
        return false;
    }

    var osdLiveTelemetryTimer = null;
    function syncLiveOsdTelemetryTimer(isVisible) {
        if (osdLiveTelemetryTimer) {
            clearInterval(osdLiveTelemetryTimer);
            osdLiveTelemetryTimer = null;
        }
        if (!isVisible || activePlaybackBackend === 'none') {
            return;
        }
        var is4kLiveTick = Boolean(!isPlayingVod && !isPlayingCatchup && currentPlayingItem && typeof isLikely4kContent === 'function' && isLikely4kContent(currentPlayingItem, currentPlaybackRawUrl || ''));
        osdLiveTelemetryTimer = setInterval(function() {
            if (!osdBar || !osdBar.classList || !osdBar.classList.contains('visible') || activePlaybackBackend === 'none') {
                if (osdLiveTelemetryTimer) { clearInterval(osdLiveTelemetryTimer); osdLiveTelemetryTimer = null; }
                return;
            }
            if ((typeof avplayPrepareInFlight !== 'undefined' && avplayPrepareInFlight) || (typeof avplayBufferingActive !== 'undefined' && avplayBufferingActive) || (typeof zapTimeout !== 'undefined' && zapTimeout)) {
                return;
            }
            if (typeof updateOsdStreamTelemetry === 'function') {
                updateOsdStreamTelemetry();
            }
        }, is4kLiveTick ? 3000 : 1500);
    }

    function evaluateStreamHealthStatus(bufferSec, isBuffering, droppedFrames) {
        var buf = (typeof bufferSec === 'number' && !isNaN(bufferSec) && isFinite(bufferSec) && bufferSec >= 0) ? bufferSec : -1;
        var drops = Number(droppedFrames || 0);
        if (isBuffering) {
            return {
                state: 'stalling',
                label: 'STALLING',
                pct: buf >= 0 ? Math.min(28, Math.max(6, Math.round((buf / 6) * 100))) : 12
            };
        }
        if (buf >= 0) {
            var pct = Math.min(100, Math.max(4, Math.round((buf / 6) * 100)));
            if (buf < 1.0) {
                return { state: 'stalling', label: 'STALLING', pct: pct };
            }
            if (buf < 2.2 || drops >= 30) {
                return { state: 'low', label: 'LOW BUFFER', pct: pct };
            }
            return { state: 'healthy', label: 'HEALTHY', pct: pct };
        }
        if (drops >= 30) {
            return { state: 'low', label: 'LOW BUFFER', pct: 45 };
        }
        return { state: 'healthy', label: 'HEALTHY', pct: 82 };
    }

    function buildOsdQualityBadges(ctx) {
        var c = ctx || {};
        var badges = [];
        var w = Number(c.width || 0);
        var h = Number(c.height || 0);
        var titleUpper = String(c.title || '').toUpperCase();

        // 1. Resolution badge
        if (w >= 3800 || h >= 2100) {
            badges.push({ text: '4K UHD', uhd: true, kind: 'uhd' });
        } else if (w >= 1900 || h >= 1000) {
            badges.push({ text: '1080p FHD', uhd: false, kind: '' });
        } else if (w >= 1200 || h >= 700) {
            badges.push({ text: '720p HD', uhd: false, kind: '' });
        } else if (h > 0) {
            badges.push({ text: h + 'p SD', uhd: false, kind: '' });
        } else if (titleUpper) {
            if (/\b(4K|UHD|2160P)\b/.test(titleUpper)) {
                badges.push({ text: '4K UHD', uhd: true, kind: 'uhd' });
            } else if (/\b(FHD|1080P)\b/.test(titleUpper)) {
                badges.push({ text: '1080p FHD', uhd: false, kind: '' });
            } else if (/\b(720P|HD)\b/.test(titleUpper)) {
                badges.push({ text: 'HD', uhd: false, kind: '' });
            }
        }

        // 2. HDR badge
        var hdrTag = detectHdrBadgeFromContext(c);
        if (hdrTag) {
            badges.push({ text: hdrTag, uhd: true, kind: 'hdr' });
        }

        // 3. Frame Rate badge
        var fps = Number(c.fps || 0);
        if (fps >= 23 && fps <= 120) {
            badges.push({ text: Math.round(fps) + ' FPS', uhd: false, kind: 'fps' });
        } else if (/\b(60FPS|60\s*FPS)\b/.test(titleUpper)) {
            badges.push({ text: '60 FPS', uhd: false, kind: 'fps' });
        } else if (/\b(50FPS|50\s*FPS|RAW)\b/.test(titleUpper)) {
            badges.push({ text: '50 FPS', uhd: false, kind: 'fps' });
        }

        // 4. Video Codec badge
        var vCodec = normalizeVideoCodecBadge(c.videoCodec);
        if (!vCodec && titleUpper) {
            if (titleUpper.indexOf('HEVC') !== -1 || titleUpper.indexOf('H265') !== -1 || titleUpper.indexOf('H.265') !== -1) {
                vCodec = 'HEVC';
            }
        }
        if (vCodec) {
            badges.push({ text: vCodec, uhd: false, kind: '' });
        }

        // 5. Audio Codec + Channels badge
        var aBadge = normalizeAudioCodecBadge(c.audioCodec, c.audioChannels);
        if (!aBadge && titleUpper) {
            if (titleUpper.indexOf('ATMOS') !== -1) aBadge = 'ATMOS';
            else if (titleUpper.indexOf('5.1') !== -1) aBadge = '5.1';
        }
        if (aBadge) {
            badges.push({ text: aBadge, uhd: false, kind: 'audio' });
        } else if (c.audioLang) {
            badges.push({ text: String(c.audioLang).toUpperCase(), uhd: false, kind: 'audio' });
        }

        // 6. Live Bitrate badge (Mbps)
        var bps = Number(c.bitrateBps || 0);
        if (bps >= 150000) {
            var mbps = (bps / 1000000);
            var mbpsTxt = mbps >= 10 ? mbps.toFixed(1) : mbps.toFixed(2);
            badges.push({ text: mbpsTxt + ' Mbps', uhd: false, kind: 'bitrate' });
        }

        // 7. Protocol / DRM / Subtitles
        if (c.protocol) {
            badges.push({ text: String(c.protocol).toUpperCase(), uhd: false, kind: '' });
        }
        if (c.drmType) {
            badges.push({ text: String(c.drmType).toUpperCase(), drm: true, kind: 'drm' });
        }
        if (c.subLang) {
            badges.push({ text: 'SUB: ' + String(c.subLang).toUpperCase(), uhd: false, kind: '' });
        }

        // 8. Compact Health Indicator Pill when actively playing
        if (c.includeHealth) {
            var health = evaluateStreamHealthStatus(c.bufferSec, Boolean(c.isBuffering), c.droppedFrames);
            var hKind = health.state === 'stalling' ? 'health-stall' : (health.state === 'low' ? 'health-low' : 'health-ok');
            var hTxt = (typeof c.bufferSec === 'number' && !isNaN(c.bufferSec) && c.bufferSec >= 0)
                ? ('● ' + c.bufferSec.toFixed(1) + 's')
                : ('● ' + health.label);
            badges.push({ text: hTxt, uhd: false, kind: hKind });
        }

        return badges;
    }

    function collectLiveStreamTelemetry() {
        var engine = activePlaybackBackend === 'shaka' ? 'SHAKA (HLS/DASH)' : (activePlaybackBackend === 'avplay' ? 'TIZEN AVPLAY' : 'IDLE');
        var resTxt = '—';
        var codecTxt = '—';
        var fpsTxt = '—';
        var bwTxt = '—';
        var bufTxt = '—';
        var dropTxt = '0';
        var bufferSecNum = -1;
        var droppedNum = 0;
        var audioTxt = (audioTracks[audioIdx] ? parseTrackLabel(audioTracks[audioIdx], audioIdx + 1) : 'Default');
        var aspectTxt = getAspectRatioDisplayLabel(currentAspect);
        var linkTxt = (currentPlayingItem && Array.isArray(currentPlayingItem.cmds) && currentPlayingItem.cmds.length > 1)
            ? (((currentPlayingItem._cmdIdx || 0) % currentPlayingItem.cmds.length) + 1) + ' / ' + currentPlayingItem.cmds.length
            : '1 / 1';
        var isBufferingNow = isStreamActivelyBuffering(-1);
        if (activePlaybackBackend === 'shaka' && shakaInstance) {
            try {
                var st = (typeof shakaInstance.getStats === 'function') ? shakaInstance.getStats() : null;
                if (st) {
                    if (st.width && st.height) resTxt = st.width + 'x' + st.height;
                    if (st.streamBandwidth > 0) bwTxt = (st.streamBandwidth / 1000000).toFixed(2) + ' Mbps';
                    else if (st.estimatedBandwidth > 0) bwTxt = (st.estimatedBandwidth / 1000000).toFixed(2) + ' Mbps (est)';
                    if (typeof st.droppedFrames === 'number') {
                        droppedNum = st.droppedFrames;
                        dropTxt = String(st.droppedFrames);
                    }
                }
                var vList = (typeof shakaInstance.getVariantTracks === 'function') ? shakaInstance.getVariantTracks() : [];
                for (var vi = 0; vi < vList.length; vi++) {
                    if (vList[vi] && vList[vi].active) {
                        if (vList[vi].width && vList[vi].height) resTxt = vList[vi].width + 'x' + vList[vi].height;
                        if (vList[vi].videoCodec) codecTxt = normalizeVideoCodecBadge(vList[vi].videoCodec) || String(vList[vi].videoCodec).toUpperCase();
                        if (vList[vi].frameRate) fpsTxt = Math.round(vList[vi].frameRate) + ' fps';
                        if (vList[vi].bandwidth && bwTxt === '—') bwTxt = (vList[vi].bandwidth / 1000000).toFixed(2) + ' Mbps';
                        break;
                    }
                }
                if (shakaVideoEl && shakaVideoEl.buffered && shakaVideoEl.buffered.length > 0) {
                    var curT = shakaVideoEl.currentTime || 0;
                    var endT = shakaVideoEl.buffered.end(shakaVideoEl.buffered.length - 1);
                    bufferSecNum = Math.max(0, endT - curT);
                    bufTxt = bufferSecNum.toFixed(1) + ' s';
                }
                isBufferingNow = isStreamActivelyBuffering(bufferSecNum);
            } catch (eShHud) {}
        } else if (activePlaybackBackend === 'shaka' && shakaVideoEl) {
            try {
                if (shakaVideoEl.videoWidth && shakaVideoEl.videoHeight) {
                    resTxt = shakaVideoEl.videoWidth + 'x' + shakaVideoEl.videoHeight;
                }
                if (shakaVideoEl.buffered && shakaVideoEl.buffered.length > 0) {
                    var htmlCurT = shakaVideoEl.currentTime || 0;
                    var htmlEndT = shakaVideoEl.buffered.end(shakaVideoEl.buffered.length - 1);
                    bufferSecNum = Math.max(0, htmlEndT - htmlCurT);
                    bufTxt = bufferSecNum.toFixed(1) + ' s';
                }
                isBufferingNow = isStreamActivelyBuffering(bufferSecNum);
            } catch (eHtmlHud) {}
        } else if (activePlaybackBackend === 'avplay' && typeof webapis !== 'undefined' && webapis.avplay) {
            try {
                var rawAvMeta = { width: 0, height: 0, bitrateBps: 0, fps: 0, videoCodec: '', hdr: '' };
                var aStreams = webapis.avplay.getCurrentStreamInfo ? (webapis.avplay.getCurrentStreamInfo() || []) : [];
                for (var ai = 0; ai < aStreams.length; ai++) {
                    if (aStreams[ai] && String(aStreams[ai].type || '').toUpperCase() === 'VIDEO' && aStreams[ai].extra_info) {
                        var vInf = typeof aStreams[ai].extra_info === 'object' ? aStreams[ai].extra_info : JSON.parse(aStreams[ai].extra_info);
                        rawAvMeta.width = Number(vInf.Width || vInf.width || rawAvMeta.width || 0);
                        rawAvMeta.height = Number(vInf.Height || vInf.height || rawAvMeta.height || 0);
                        if (vInf.fourCC || vInf.codec) rawAvMeta.videoCodec = String(vInf.fourCC || vInf.codec);
                        var bRate = Number(vInf.Bit_rate || vInf.bit_rate || vInf.bitrate || 0);
                        if (bRate > rawAvMeta.bitrateBps) rawAvMeta.bitrateBps = bRate;
                        var rawFps = Number(vInf.Frame_rate || vInf.frame_rate || vInf.framerate || vInf.fps || 0);
                        if (rawFps >= 23 && rawFps <= 120) rawAvMeta.fps = rawFps;
                    }
                }
                var liveAvBw = queryAvPlayCurrentBitrateBps();
                var activeHlsVars = (typeof getActiveHlsMasterVariants === 'function') ? getActiveHlsMasterVariants() : [];
                var lockedVarMeta = (currentPlayingItem && currentPlayingItem._avplayLockedVariantMeta) ? currentPlayingItem._avplayLockedVariantMeta : null;
                var effAv = resolveEffectiveAvPlayVideoMeta(rawAvMeta, activeHlsVars, liveAvBw, lockedVarMeta);
                if (effAv.width && effAv.height) resTxt = effAv.width + 'x' + effAv.height;
                if (effAv.videoCodec) codecTxt = normalizeVideoCodecBadge(effAv.videoCodec) || String(effAv.videoCodec).toUpperCase();
                if (effAv.bitrateBps > 10000) bwTxt = (effAv.bitrateBps / 1000000).toFixed(2) + ' Mbps';
                if (effAv.fps >= 23 && effAv.fps <= 120) fpsTxt = Math.round(effAv.fps) + ' fps';
                isBufferingNow = isStreamActivelyBuffering(-1);
                if (bufferSecNum < 0 && !isBufferingNow && typeof isPlaybackHealthy !== 'undefined' && isPlaybackHealthy) {
                    bufTxt = 'Active (HW)';
                }
            } catch (eAvHud) {}
        }
        var activeRawUrl = String(currentPlaybackRawUrl || '');
        var fmtTxt = 'AUTO';
        if (/\.m3u8(?:$|[?#])/i.test(activeRawUrl) || /[?&](?:output|type|extension)=m3u8(?:&|$)/i.test(activeRawUrl)) {
            fmtTxt = 'HLS (.m3u8)';
        } else if (/\.mpd(?:$|[?#])/i.test(activeRawUrl)) {
            fmtTxt = 'MPEG-DASH (.mpd)';
        } else if (/\.ts(?:$|[?#])/i.test(activeRawUrl) || /[?&](?:output|type|extension)=(?:ts|mpegts)(?:&|$)/i.test(activeRawUrl)) {
            fmtTxt = 'MPEG-TS (.ts)';
        } else if (/\.mp4(?:$|[?#])/i.test(activeRawUrl)) {
            fmtTxt = 'MP4';
        } else if (/\.mkv(?:$|[?#])/i.test(activeRawUrl)) {
            fmtTxt = 'MKV';
        }
        var healthObj = evaluateStreamHealthStatus(bufferSecNum, isBufferingNow, droppedNum);
        return {
            engine: engine,
            channel: currentPlayingItem ? String(currentPlayingItem.name || 'Stream') : 'None',
            format: fmtTxt,
            resolution: resTxt,
            codec: codecTxt,
            fps: fpsTxt,
            bitrate: bwTxt,
            buffer: bufTxt,
            bufferSec: bufferSecNum,
            dropped: dropTxt,
            droppedNum: droppedNum,
            audio: audioTxt,
            aspect: aspectTxt,
            link: linkTxt,
            isBuffering: isBufferingNow,
            health: healthObj
        };
    }
    function renderStatsHud() {
        var box = document.getElementById('stats-hud-overlay');
        var rowsEl = document.getElementById('stats-hud-rows');
        var engEl = document.getElementById('stats-hud-engine');
        var healthPillEl = document.getElementById('stats-hud-health-pill');
        var bufFillEl = document.getElementById('stats-hud-buf-fill');
        if (!box || !rowsEl) return;
        var overlayBlockingHud = Boolean(
            (typeof uiVisible !== 'undefined' && uiVisible) ||
            (typeof settingsOpen !== 'undefined' && settingsOpen) ||
            (typeof homeHubOpen !== 'undefined' && homeHubOpen) ||
            (typeof profilePickerOpen !== 'undefined' && profilePickerOpen)
        );
        if (!statsHudVisible || overlayBlockingHud) {
            box.classList.remove('visible');
            return;
        }
        var snap = collectLiveStreamTelemetry();
        var engText = String(snap.engine || '');
        if (engEl && engEl.textContent !== engText) engEl.textContent = engText;
        var health = snap.health || { state: 'healthy', label: 'HEALTHY', pct: 80 };
        if (healthPillEl) {
            if (healthPillEl.textContent !== health.label) {
                healthPillEl.textContent = health.label;
            }
            var nextHealthCls = 'stats-hud-health-pill is-' + health.state;
            if (healthPillEl.className !== nextHealthCls) {
                healthPillEl.className = nextHealthCls;
            }
        }
        if (bufFillEl) {
            var nextFillW = Math.max(4, Math.min(100, Number(health.pct) || 0)) + '%';
            if (bufFillEl.style.width !== nextFillW) {
                bufFillEl.style.width = nextFillW;
            }
            var nextFillCls = 'stats-hud-buf-fill is-' + health.state;
            if (bufFillEl.className !== nextFillCls) {
                bufFillEl.className = nextFillCls;
            }
        }
        var pairs = [
            ['Stream', snap.channel],
            ['Format', snap.format],
            ['Resolution', snap.resolution],
            ['Video Codec', snap.codec],
            ['Frame Rate', snap.fps],
            ['Bitrate', snap.bitrate],
            ['Buffer Ahead', snap.buffer],
            ['Dropped Frames', snap.dropped],
            ['Audio Track', snap.audio],
            ['Aspect Ratio', snap.aspect],
            ['Server Link', snap.link]
        ];
        if (lastSpeedDiagEvaluation) {
            var diagSpdStr = lastSpeedDiagEvaluation.speedMbps !== null ? (lastSpeedDiagEvaluation.speedMbps + ' Mbps') : 'N/A';
            var diagLatStr = lastSpeedDiagEvaluation.latencyMs !== null ? (' • ' + lastSpeedDiagEvaluation.latencyMs + 'ms') : '';
            pairs.push(['Network Test', diagSpdStr + diagLatStr]);
        }
        var existingRows = rowsEl._hudRows;
        var canReuseRows = Array.isArray(existingRows) && existingRows.length === pairs.length && rowsEl.children.length === pairs.length;
        if (canReuseRows) {
            for (var u = 0; u < pairs.length; u++) {
                var rowObj = existingRows[u];
                if (rowObj.kEl.textContent !== pairs[u][0]) {
                    rowObj.kEl.textContent = pairs[u][0];
                }
                var valStr = String(pairs[u][1] || '');
                if (rowObj.lastVal !== valStr) {
                    rowObj.lastVal = valStr;
                    rowObj.vEl.textContent = valStr;
                }
            }
        } else {
            rowsEl.innerHTML = '';
            var nextRows = [];
            var frag = document.createDocumentFragment ? document.createDocumentFragment() : null;
            for (var i = 0; i < pairs.length; i++) {
                var r = document.createElement('div');
                r.className = 'stats-hud-row';
                var k = document.createElement('span');
                k.className = 'stats-hud-k';
                k.textContent = pairs[i][0];
                var v = document.createElement('span');
                v.className = 'stats-hud-v';
                var initVal = String(pairs[i][1] || '');
                v.textContent = initVal;
                r.appendChild(k);
                r.appendChild(v);
                nextRows.push({ kEl: k, vEl: v, lastVal: initVal });
                if (frag) {
                    frag.appendChild(r);
                } else {
                    rowsEl.appendChild(r);
                }
            }
            if (frag) {
                rowsEl.appendChild(frag);
            }
            rowsEl._hudRows = nextRows;
        }
        if (!box.classList.contains('visible')) {
            box.classList.add('visible');
        }
    }
    function refreshStatsHudIfVisible() {
        if (statsHudVisible) {
            renderStatsHud();
        }
    }
    function isStreamHealthHudPrefEnabled() {
        try {
            return (localStorage.getItem('cfg_stream_health_hud') || 'off') === 'on';
        } catch (e) {
            return false;
        }
    }
    function toggleStatsHud(forceState, silent) {
        statsHudVisible = (typeof forceState === 'boolean') ? forceState : !statsHudVisible;
        if (statsHudTimer) {
            clearInterval(statsHudTimer);
            statsHudTimer = null;
        }
        if (selStreamHealthHudEl) {
            selStreamHealthHudEl.value = statsHudVisible ? 'on' : 'off';
        }
        safeSetStorage('cfg_stream_health_hud', statsHudVisible ? 'on' : 'off');
        renderStatsHud();
        if (statsHudVisible) {
            statsHudTimer = setInterval(renderStatsHud, 1000);
            if (!silent) showToast('📊 ' + tr('stream_health_hud_label', null, 'Stream Health Overlay') + ': ON');
        } else {
            if (!silent) showToast('📊 ' + tr('stream_health_hud_label', null, 'Stream Health Overlay') + ': OFF');
        }
    }
    try {
        window.__vortixStreamTelemetry = {
            isSamsungTizenTv: isSamsungTizenTv,
            detectHdrBadgeFromContext: detectHdrBadgeFromContext,
            resolveEffectiveAvPlayVideoMeta: resolveEffectiveAvPlayVideoMeta,
            isStreamActivelyBuffering: isStreamActivelyBuffering,
            buildOsdQualityBadges: buildOsdQualityBadges,
            evaluateStreamHealthStatus: evaluateStreamHealthStatus,
            normalizeVideoCodecBadge: normalizeVideoCodecBadge,
            normalizeAudioCodecBadge: normalizeAudioCodecBadge,
            collectLiveStreamTelemetry: collectLiveStreamTelemetry,
            renderStatsHud: renderStatsHud,
            toggleStatsHud: toggleStatsHud,
            syncLiveOsdTelemetryTimer: syncLiveOsdTelemetryTimer,
            isHudVisible: function() { return Boolean(statsHudVisible); }
        };
    } catch (eExposeTel) {}

    // --- F5: Guide Mini-PiP, 1-Press Recall & Recent Channels OSD Strip ---
    function isGuideMiniPipEnabled() {
        try {
            return (localStorage.getItem('cfg_guide_pip') || 'on') !== 'off';
        } catch (e) {
            return true;
        }
    }
    function isGuideMiniPipAllowedForCurrentPlayback(overrideItem, overrideIsVod) {
        if (!isGuideMiniPipEnabled()) {
            return false;
        }
        var targetItem = (typeof overrideItem !== 'undefined') ? overrideItem : (typeof currentPlayingItem !== 'undefined' ? currentPlayingItem : null);
        var vodFlag = (typeof overrideIsVod === 'boolean')
            ? overrideIsVod
            : Boolean(
                (typeof isPlayingVod !== 'undefined' && isPlayingVod) ||
                (typeof isPlayingCatchup !== 'undefined' && isPlayingCatchup) ||
                (targetItem && (targetItem.isVod || targetItem.isEpisode || targetItem.isCatchup || targetItem.type === 'vod' || targetItem.type === 'series'))
            );
        if (vodFlag) {
            return false;
        }
        var activeBrowseMode = (typeof getActiveContentModeId === 'function') ? getActiveContentModeId() : 'live';
        return activeBrowseMode === 'live';
    }
    function syncGuideMiniPipState(opts) {
        var badge = document.getElementById('guide-pip-badge');
        var nameEl = document.getElementById('guide-pip-name');
        var hasEffectiveBackend = Boolean(activePlaybackBackend !== 'none' || avplayRectReopenInFlight);
        var effectiveBackend = avplayRectReopenInFlight ? 'avplay' : activePlaybackBackend;
        var isCurrentVodMedia = Boolean(
            (typeof isPlayingVod !== 'undefined' && isPlayingVod) ||
            (typeof isPlayingCatchup !== 'undefined' && isPlayingCatchup) ||
            (currentPlayingItem && (currentPlayingItem.isVod || currentPlayingItem.isEpisode || currentPlayingItem.isCatchup || currentPlayingItem.type === 'vod' || currentPlayingItem.type === 'series'))
        );
        var activeBrowseMode = (typeof getActiveContentModeId === 'function') ? getActiveContentModeId() : 'live';
        var pipPermittedForMedia = isGuideMiniPipEnabled() && !isCurrentVodMedia && (activeBrowseMode === 'live');
        var cinemaGridOn = Boolean(typeof isCinemaGridActive === 'function' && isCinemaGridActive());
        var shouldPip = Boolean(
            pipPermittedForMedia &&
            uiVisible &&
            !settingsOpen &&
            !(typeof homeHubOpen !== 'undefined' && homeHubOpen) &&
            !cinemaGridOn &&
            !epgModalOpen &&
            !multiViewOpen &&
            hasEffectiveBackend &&
            currentPlayingItem
        );
        if (document.body && document.body.classList) {
            document.body.classList.toggle('guide-pip-active', shouldPip);
            document.body.classList.toggle('guide-pip-avplay', Boolean(shouldPip && effectiveBackend === 'avplay'));
        }
        if (shakaVideoEl && shakaVideoEl.classList) {
            shakaVideoEl.classList.toggle('guide-mini-pip', Boolean(shouldPip && effectiveBackend === 'shaka'));
            if (typeof syncShakaAspectClasses === 'function') {
                syncShakaAspectClasses();
            }
        }
        if (effectiveBackend === 'shaka' && typeof syncShakaMiniPipAbrRestrictions === 'function') {
            syncShakaMiniPipAbrRestrictions(shouldPip);
        }
        if (!(opts && opts.skipRectApply)) {
            applyAvPlayDisplayRect(null, false, opts);
        }
        if (badge) {
            badge.classList.toggle('visible', shouldPip);
            if (nameEl && currentPlayingItem) {
                nameEl.textContent = String(currentPlayingItem.name || 'Live Preview').slice(0, 28);
            }
        }
        if (typeof syncQuickActionVisibility === 'function') {
            syncQuickActionVisibility();
        }
    }
    function toggleGuideMiniPipPreference() {
        var nextVal = isGuideMiniPipEnabled() ? 'off' : 'on';
        safeSetStorage('cfg_guide_pip', nextVal);
        if (selGuidePipEl) selGuidePipEl.value = nextVal;
        syncGuideMiniPipState();
        showToast(nextVal === 'on' ? '📺 Guide Mini-PiP: Enabled' : '📺 Guide Mini-PiP: Disabled');
    }
    function recallPreviousLiveChannel() {
        var target = previousLiveChannel;
        if (!target) {
            var recList = getRecentItems(false);
            for (var i = 0; i < recList.length; i++) {
                if (recList[i] && (!currentPlayingItem || String(recList[i].id) !== String(currentPlayingItem.id))) {
                    target = recList[i];
                    break;
                }
            }
        }
        if (!target) {
            showToast('↩ No previous Live TV channel in recall history');
            return;
        }
        if (miniZapOpen) closeMiniZapDrawer();
        showToast('↩ PRE-CH: ' + (target.name || 'Previous Channel'));
        playItem(target);
        syncLiveChannelCursorOnZap(target);
    }
    var lastOsdRecentStripSig = '';
    function renderOsdRecentChannelsStrip() {
        var strip = document.getElementById('osd-recent-strip');
        if (!strip) return;
        if (isPlayingVod || isPlayingCatchup) {
            if (lastOsdRecentStripSig !== 'hidden') {
                lastOsdRecentStripSig = 'hidden';
                strip.classList.remove('visible');
                strip.innerHTML = '';
            }
            return;
        }
        var recLive = getRecentItems(false);
        var picks = [];
        var sigParts = [];
        for (var i = 0; i < recLive.length && picks.length < 5; i++) {
            var rItem = recLive[i];
            if (!rItem || !rItem.name) continue;
            if (currentPlayingItem && String(rItem.id) === String(currentPlayingItem.id)) continue;
            picks.push(rItem);
            sigParts.push(String(rItem.id || '') + ':' + String(rItem.name || '').slice(0, 22));
        }
        if (picks.length === 0) {
            if (lastOsdRecentStripSig !== 'empty') {
                lastOsdRecentStripSig = 'empty';
                strip.classList.remove('visible');
                strip.innerHTML = '';
            }
            return;
        }
        var nextStripSig = sigParts.join('|');
        if (nextStripSig === lastOsdRecentStripSig && strip.classList.contains('visible')) {
            return;
        }
        lastOsdRecentStripSig = nextStripSig;
        strip.innerHTML = '';
        var lbl = document.createElement('span');
        lbl.className = 'osd-recent-label';
        lbl.textContent = 'Recent:';
        strip.appendChild(lbl);
        for (var p = 0; p < picks.length; p++) {
            (function(ch) {
                var chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'osd-recent-chip';
                chip.textContent = String(ch.name || 'Channel').slice(0, 22);
                chip.onclick = function(ev) {
                    ev.stopPropagation();
                    playItem(ch);
                    syncLiveChannelCursorOnZap(ch);
                };
                strip.appendChild(chip);
            })(picks[p]);
        }
        strip.classList.add('visible');
    }

    // --- F6: Recurring Series DVR Rules & EPG Watchlist Auto-Tune ---
    var dvrModalActiveTab = 'clips';
    var watchlistRulesEvalTimer = null;
    var watchlistAutotuneTimer = null;
    var watchlistAutotunePending = null;
    var watchlistTriggeredProgKeys = {};
    var watchlistRulesCache = null;
    function getWatchlistRules() {
        if (watchlistRulesCache !== null) {
            return watchlistRulesCache.slice();
        }
        var raw = safeGetJson('cfg_dvr_watchlist_rules', []);
        watchlistRulesCache = Array.isArray(raw) ? raw : [];
        return watchlistRulesCache.slice();
    }
    function saveWatchlistRules(list) {
        var safeList = Array.isArray(list) ? list : [];
        watchlistRulesCache = safeList.slice();
        safeSetStorage('cfg_dvr_watchlist_rules', JSON.stringify(safeList));
    }
    function addWatchlistRule(keyword, channelFilter, mode) {
        var kw = String(keyword || '').trim();
        if (!kw) return null;
        var list = getWatchlistRules();
        var rule = {
            id: 'wlr_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            keyword: kw,
            channelFilter: String(channelFilter || '').trim(),
            mode: (mode === 'autotune') ? 'autotune' : 'record',
            createdAt: Date.now()
        };
        list.unshift(rule);
        saveWatchlistRules(list);
        return rule;
    }
    function deleteWatchlistRule(ruleId) {
        var list = getWatchlistRules();
        var next = [];
        for (var i = 0; i < list.length; i++) {
            if (list[i] && String(list[i].id) !== String(ruleId)) {
                next.push(list[i]);
            }
        }
        saveWatchlistRules(next);
    }
    var dvrModalTabFocusIdx = 0;
    var dvrRulesFocusRow = 0;
    var dvrRulesFocusCol = 0;
    function updateDvrTabFocusVisuals() {
        var tabClips = document.getElementById('dvr-tab-clips');
        var tabRules = document.getElementById('dvr-tab-rules');
        if (tabClips) {
            tabClips.classList.toggle('focused', dvrModalActiveTab === 'clips' && dvrModalFocusArea === 'tabs' && dvrModalTabFocusIdx === 0);
        }
        if (tabRules) {
            tabRules.classList.toggle('focused', dvrModalActiveTab === 'clips' && dvrModalFocusArea === 'tabs' && dvrModalTabFocusIdx === 1);
        }
    }
    function buildDvrRulesFocusGrid() {
        var gid = function(id) { return document.getElementById(id); };
        var rows = [
            [gid('dvr-tab-clips'), gid('dvr-tab-rules')].filter(Boolean),
            [gid('inp-dvr-rule-kw'), gid('inp-dvr-rule-ch'), gid('sel-dvr-rule-mode'), gid('btn-dvr-rule-add')].filter(Boolean)
        ];
        var rulesListEl = gid('dvr-rules-list');
        if (rulesListEl) {
            var delBtns = rulesListEl.querySelectorAll('.dvr-rule-del-btn');
            for (var i = 0; i < delBtns.length; i++) {
                rows.push([delBtns[i]]);
            }
        }
        rows.push([gid('btn-dvr-rules-eval'), gid('btn-dvr-rules-close')].filter(Boolean));
        return rows.filter(function(r) { return r.length > 0; });
    }
    function updateDvrRulesFocusVisuals() {
        var modalEl = document.getElementById('dvr-modal');
        if (!modalEl) { return; }
        var prev = modalEl.querySelectorAll('.focused');
        for (var i = 0; i < prev.length; i++) {
            prev[i].classList.remove('focused');
        }
        if (dvrModalActiveTab !== 'rules') { return; }
        var grid = buildDvrRulesFocusGrid();
        if (grid.length === 0) { return; }
        if (dvrRulesFocusRow < 0) { dvrRulesFocusRow = 0; }
        if (dvrRulesFocusRow >= grid.length) { dvrRulesFocusRow = grid.length - 1; }
        var rowArr = grid[dvrRulesFocusRow];
        if (dvrRulesFocusCol < 0) { dvrRulesFocusCol = 0; }
        if (dvrRulesFocusCol >= rowArr.length) { dvrRulesFocusCol = rowArr.length - 1; }
        var target = rowArr[dvrRulesFocusCol];
        if (target && target.classList) {
            target.classList.add('focused');
            if (typeof target.scrollIntoView === 'function') {
                try { target.scrollIntoView({ block: 'nearest' }); } catch (eDrvSc) {}
            }
        }
    }
    function handleDvrRulesKeydown(e, k) {
        if (k.isBack) {
            e.preventDefault();
            if (k.isInputFocused && document.activeElement && document.activeElement.blur) {
                document.activeElement.blur();
            } else {
                closeDvrModal();
            }
            return true;
        }
        var grid = buildDvrRulesFocusGrid();
        if (k.isInputFocused) {
            var activeInp = document.activeElement;
            if (k.isUp || k.isDown || k.isImeDone) {
                e.preventDefault();
                if (activeInp && activeInp.blur) { activeInp.blur(); }
                if (k.isUp) {
                    dvrRulesFocusRow = Math.max(0, dvrRulesFocusRow - 1);
                } else if (k.isDown) {
                    dvrRulesFocusRow = Math.min(grid.length - 1, dvrRulesFocusRow + 1);
                }
                dvrRulesFocusCol = Math.min(dvrRulesFocusCol, Math.max(0, grid[dvrRulesFocusRow].length - 1));
                updateDvrRulesFocusVisuals();
                return true;
            }
            if (k.isEnter && typeof addWatchlistRuleFromInputs === 'function') {
                e.preventDefault();
                if (activeInp && activeInp.blur) { activeInp.blur(); }
                addWatchlistRuleFromInputs();
                return true;
            }
            return false;
        }
        e.preventDefault();
        if (grid.length === 0) { return true; }
        if (k.isUp) {
            dvrRulesFocusRow = (dvrRulesFocusRow - 1 + grid.length) % grid.length;
            dvrRulesFocusCol = Math.min(dvrRulesFocusCol, grid[dvrRulesFocusRow].length - 1);
            updateDvrRulesFocusVisuals();
        } else if (k.isDown) {
            dvrRulesFocusRow = (dvrRulesFocusRow + 1) % grid.length;
            dvrRulesFocusCol = Math.min(dvrRulesFocusCol, grid[dvrRulesFocusRow].length - 1);
            updateDvrRulesFocusVisuals();
        } else if (k.isLeft) {
            dvrRulesFocusCol = (dvrRulesFocusCol - 1 + grid[dvrRulesFocusRow].length) % grid[dvrRulesFocusRow].length;
            updateDvrRulesFocusVisuals();
        } else if (k.isRight) {
            dvrRulesFocusCol = (dvrRulesFocusCol + 1) % grid[dvrRulesFocusRow].length;
            updateDvrRulesFocusVisuals();
        } else if (k.isEnter) {
            var el = grid[dvrRulesFocusRow] && grid[dvrRulesFocusRow][dvrRulesFocusCol];
            if (!el) { return true; }
            var tagN = String(el.tagName || '').toUpperCase();
            if (tagN === 'SELECT') {
                if (typeof cycleSelectOption === 'function') {
                    cycleSelectOption(el);
                } else if (el.options && el.options.length > 0) {
                    el.selectedIndex = (el.selectedIndex + 1) % el.options.length;
                }
            } else if (tagN === 'INPUT') {
                if (typeof el.focus === 'function') { el.focus(); }
            } else if (typeof el.click === 'function') {
                el.click();
            }
            updateDvrRulesFocusVisuals();
        }
        return true;
    }
    function switchDvrModalTab(tab) {
        dvrModalActiveTab = (tab === 'rules') ? 'rules' : 'clips';
        dvrModalTabFocusIdx = (dvrModalActiveTab === 'rules') ? 1 : 0;
        var bodyClips = document.getElementById('dvr-modal-body');
        var paneRules = document.getElementById('dvr-rules-pane');
        var tabClips = document.getElementById('dvr-tab-clips');
        var tabRules = document.getElementById('dvr-tab-rules');
        if (bodyClips) bodyClips.style.display = (dvrModalActiveTab === 'clips') ? '' : 'none';
        if (paneRules) paneRules.style.display = (dvrModalActiveTab === 'rules') ? 'block' : 'none';
        if (tabClips) tabClips.classList.toggle('btn-primary', dvrModalActiveTab === 'clips');
        if (tabRules) tabRules.classList.toggle('btn-primary', dvrModalActiveTab === 'rules');
        if (dvrModalActiveTab === 'rules') {
            dvrRulesFocusRow = 0;
            dvrRulesFocusCol = 1;
            renderDvrWatchlistRules();
            updateDvrRulesFocusVisuals();
        } else {
            updateDvrTabFocusVisuals();
        }
    }
    function renderDvrWatchlistRules() {
        var listEl = document.getElementById('dvr-rules-list');
        if (!listEl) return;
        var rules = getWatchlistRules();
        listEl.innerHTML = '';
        if (rules.length === 0) {
            var empty = document.createElement('div');
            empty.className = 'ce-scan-status';
            empty.textContent = 'No Watchlist or Series DVR rules yet. Add a keyword above (e.g. "Champions League", "News").';
            listEl.appendChild(empty);
            updateDvrRulesFocusVisuals();
            return;
        }
        for (var i = 0; i < rules.length; i++) {
            (function(rule) {
                var row = document.createElement('div');
                row.className = 'item';
                row.style.display = 'flex';
                row.style.justifyContent = 'space-between';
                row.style.alignItems = 'center';
                var lbl = document.createElement('span');
                lbl.textContent = (rule.mode === 'autotune' ? '📺 [AUTO-TUNE] ' : '🔴 [AUTO-REC] ') + rule.keyword + (rule.channelFilter ? (' • Ch: ' + rule.channelFilter) : ' • Any Channel');
                var delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'btn btn-danger dvr-rule-del-btn';
                delBtn.textContent = '✕';
                delBtn.onclick = function(ev) {
                    ev.stopPropagation();
                    deleteWatchlistRule(rule.id);
                    renderDvrWatchlistRules();
                    showToast('✕ Removed rule: ' + rule.keyword);
                };
                row.appendChild(lbl);
                row.appendChild(delBtn);
                listEl.appendChild(row);
            })(rules[i]);
        }
        updateDvrRulesFocusVisuals();
    }
    function addWatchlistRuleFromInputs() {
        var kwEl = document.getElementById('inp-dvr-rule-kw');
        var chEl = document.getElementById('inp-dvr-rule-ch');
        var modeEl = document.getElementById('sel-dvr-rule-mode');
        var kw = kwEl ? String(kwEl.value || '').trim() : '';
        if (!kw) {
            showToast('Enter a program or series keyword first');
            return;
        }
        var rule = addWatchlistRule(kw, chEl ? chEl.value : '', modeEl ? modeEl.value : 'record');
        if (kwEl) kwEl.value = '';
        if (chEl) chEl.value = '';
        renderDvrWatchlistRules();
        if (rule) {
            showToast('✓ Added Watchlist rule: ' + rule.keyword);
        }
    }
    function cancelWatchlistAutotune(showNotice) {
        if (watchlistAutotuneTimer) {
            clearInterval(watchlistAutotuneTimer);
            watchlistAutotuneTimer = null;
        }
        watchlistAutotunePending = null;
        var banner = document.getElementById('watchlist-autotune-banner');
        if (banner) banner.classList.remove('visible');
        if (showNotice) showToast('✕ Watchlist Auto-Tune cancelled');
    }
    function executeWatchlistAutotuneNow() {
        var pending = watchlistAutotunePending;
        cancelWatchlistAutotune(false);
        if (pending && pending.channel) {
            setOverlayVisible(false);
            playItem(pending.channel);
            syncLiveChannelCursorOnZap(pending.channel);
            showToast('📺 Auto-tuned to ' + pending.channel.name);
        }
    }
    function showWatchlistAutotuneBanner(ch, prog) {
        if (!ch || !prog) return;
        cancelWatchlistAutotune(false);
        var secsLeft = 5;
        watchlistAutotunePending = { channel: ch, program: prog };
        var banner = document.getElementById('watchlist-autotune-banner');
        var titleEl = document.getElementById('watchlist-autotune-title');
        var subEl = document.getElementById('watchlist-autotune-sub');
        var updateBannerText = function() {
            if (titleEl) titleEl.textContent = '📺 Watchlist: ' + String(prog.name || 'Program');
            if (subEl) subEl.textContent = 'Auto-tuning to ' + String(ch.name || 'Channel') + ' in ' + secsLeft + 's • OK: Now • BACK: Cancel';
        };
        updateBannerText();
        if (banner) banner.classList.add('visible');
        watchlistAutotuneTimer = setInterval(function() {
            secsLeft--;
            if (secsLeft <= 0) {
                executeWatchlistAutotuneNow();
            } else {
                updateBannerText();
            }
        }, 1000);
    }
    function evaluateEpgWatchlistRules(channels, lookupFn, opts) {
        var rules = (opts && Array.isArray(opts.rules)) ? opts.rules : getWatchlistRules();
        var nowSec = (opts && typeof opts.nowSec === 'number') ? opts.nowSec : Math.floor(Date.now() / 1000);
        var chList = Array.isArray(channels) ? channels : [];
        var matches = [];
        if (rules.length === 0 || chList.length === 0 || typeof lookupFn !== 'function') {
            return matches;
        }
        var maxScan = Math.min(chList.length, 2500);
        for (var ci = 0; ci < maxScan; ci++) {
            var ch = chList[ci];
            if (!ch) continue;
            var chNameLow = String(ch.name || '').toLowerCase();
            var progs = lookupFn(ch) || [];
            for (var pi = 0; pi < progs.length; pi++) {
                var pr = progs[pi];
                if (!pr) continue;
                var startTs = Number(pr.start_timestamp || 0);
                var stopTs = Number(pr.stop_timestamp || (startTs + 1800));
                if (stopTs <= nowSec || startTs > (nowSec + 86400)) continue;
                var titleLow = String(pr.name || pr.title || '').toLowerCase();
                for (var ri = 0; ri < rules.length; ri++) {
                    var rule = rules[ri];
                    if (!rule || !rule.keyword) continue;
                    var kwLow = String(rule.keyword).toLowerCase();
                    if (titleLow.indexOf(kwLow) === -1) continue;
                    if (rule.channelFilter && chNameLow.indexOf(String(rule.channelFilter).toLowerCase()) === -1) continue;
                    matches.push({ rule: rule, channel: ch, program: pr, startTs: startTs, stopTs: stopTs });
                    break;
                }
            }
        }
        return matches;
    }
    function runWatchlistRulesCheckNow(interactive) {
        var loadedXml = (api && typeof api.getLoadedXmltvCatalogSync === 'function') ? api.getLoadedXmltvCatalogSync() : null;
        if (!Array.isArray(allChannels) || allChannels.length === 0) {
            if (interactive) showToast('No Live channels loaded to evaluate');
            return;
        }
        var hasShortEpg = Boolean(typeof shortEpgCache === 'object' && shortEpgCache && Object.keys(shortEpgCache).length > 0);
        if (!loadedXml && !hasShortEpg) {
            if (interactive) showToast('No loaded XMLTV or cached portal EPG to evaluate');
            return;
        }
        var nowSec = Math.floor(Date.now() / 1000);
        var rulesSnapshot = getWatchlistRules();
        if (rulesSnapshot.length === 0) {
            if (interactive) showToast('✓ Evaluated rules: 0 match(es), 0 DVR schedule(s) queued');
            return;
        }
        var lookupForWatchlist = function(ch) {
            var xmlList = loadedXml ? lookupXmltvChannelPrograms(loadedXml, ch, true) : [];
            if (xmlList && xmlList.length > 0) return xmlList;
            var cachedShort = (typeof shortEpgCache === 'object' && shortEpgCache) ? shortEpgCache[String(ch.id)] : null;
            return (cachedShort && Array.isArray(cachedShort.list)) ? cachedShort.list : [];
        };
        var processWatchlistHits = function(hits) {
            var queuedRec = 0;
            var triggeredTune = false;
            for (var i = 0; i < hits.length; i++) {
                var h = hits[i];
                var hitKey = String(h.rule.id) + '|' + String(h.channel.id) + '|' + String(h.startTs);
                if (watchlistTriggeredProgKeys[hitKey]) continue;
                if (h.rule.mode === 'autotune') {
                    if (h.startTs <= nowSec + 120 && h.stopTs > nowSec && !triggeredTune) {
                        watchlistTriggeredProgKeys[hitKey] = true;
                        triggeredTune = true;
                        showWatchlistAutotuneBanner(h.channel, h.program);
                    }
                } else {
                    watchlistTriggeredProgKeys[hitKey] = true;
                    queuedRec++;
                    (function(hitObj) {
                        var rawCmd = String((hitObj.channel && hitObj.channel.cmd) || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
                        var urlPromise = /^https?:\/\//i.test(rawCmd)
                            ? Promise.resolve(rawCmd)
                            : ((api && typeof api.resolveStream === 'function') ? api.resolveStream(hitObj.channel, false).catch(function() { return ''; }) : Promise.resolve(''));
                        urlPromise.then(function(resolvedUrl) {
                            var finalRecUrl = String(resolvedUrl || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
                            if (!/^https?:\/\//i.test(finalRecUrl)) return;
                            var recHdrs = (typeof resolveEffectivePortalHeaders === 'function') ? resolveEffectivePortalHeaders(getActiveProfile(), hitObj.channel) : {};
                            var schedUrl = api.proxyUrl + '/record?action=schedule_add&chId=' + encodeURIComponent(String(hitObj.channel.id)) +
                                '&chName=' + encodeURIComponent(String(hitObj.channel.name || '')) +
                                '&progName=' + encodeURIComponent(String(hitObj.program.name || '')) +
                                '&startTs=' + encodeURIComponent(String(hitObj.startTs)) +
                                '&stopTs=' + encodeURIComponent(String(hitObj.stopTs)) +
                                '&url=' + encodeURIComponent(finalRecUrl);
                            if (recHdrs && recHdrs.userAgent) schedUrl += '&ua=' + encodeURIComponent(recHdrs.userAgent);
                            if (recHdrs && recHdrs.httpReferer) schedUrl += '&referer=' + encodeURIComponent(recHdrs.httpReferer);
                            if (recHdrs && recHdrs.cookie) schedUrl += '&cookie=' + encodeURIComponent(recHdrs.cookie);
                            proxyFetch(schedUrl, { method: 'GET' }).catch(function() {});
                        });
                    })(h);
                }
            }
            if (interactive) {
                showToast('✓ Evaluated rules: ' + hits.length + ' match(es), ' + queuedRec + ' DVR schedule(s) queued');
            }
        };
        if (interactive || allChannels.length <= 300) {
            processWatchlistHits(evaluateEpgWatchlistRules(allChannels, lookupForWatchlist, { rules: rulesSnapshot, nowSec: nowSec }));
            return;
        }
        var maxScanBg = Math.min(allChannels.length, 2500);
        var chunkOffset = 0;
        var chunkSize = 250;
        var combinedHits = [];
        var stepWatchlistChunk = function() {
            if ((typeof isFastNavigating !== 'undefined' && isFastNavigating) ||
                (typeof vodSeekInFlight !== 'undefined' && vodSeekInFlight)) {
                return;
            }
            var endIdx = Math.min(maxScanBg, chunkOffset + chunkSize);
            var slice = allChannels.slice(chunkOffset, endIdx);
            var chunkHits = evaluateEpgWatchlistRules(slice, lookupForWatchlist, { rules: rulesSnapshot, nowSec: nowSec });
            for (var ci = 0; ci < chunkHits.length; ci++) {
                combinedHits.push(chunkHits[ci]);
            }
            chunkOffset = endIdx;
            if (chunkOffset < maxScanBg) {
                setTimeout(stepWatchlistChunk, 8);
            } else {
                processWatchlistHits(combinedHits);
            }
        };
        setTimeout(stepWatchlistChunk, 8);
    }
    function startWatchlistRulesAutoEvalLoop() {
        if (watchlistRulesEvalTimer) {
            clearInterval(watchlistRulesEvalTimer);
        }
        watchlistRulesEvalTimer = setInterval(function() {
            if ((typeof isFastNavigating !== 'undefined' && isFastNavigating) ||
                (typeof vodSeekInFlight !== 'undefined' && vodSeekInFlight)) {
                return;
            }
            if (getWatchlistRules().length > 0) {
                runWatchlistRulesCheckNow(false);
            }
        }, 60000);
    }

    // --- F7b: Category Dead-Channel Scanner inside Channel & Group Editor ---
    var deadScanActive = false;
    var deadScanAborted = false;
    function setHiddenItem(modeId, itemId, shouldHide) {
        if (!itemId) return;
        var mId = modeId || 'live';
        var hidden = getHiddenItemIds(mId).slice();
        var idStr = String(itemId);
        var idx = -1;
        for (var i = 0; i < hidden.length; i++) {
            if (String(hidden[i]) === idStr) {
                idx = i;
                break;
            }
        }
        if (shouldHide && idx === -1) {
            hidden.push(idStr);
        } else if (!shouldHide && idx !== -1) {
            hidden.splice(idx, 1);
        } else {
            return;
        }
        hiddenItemsCache[mId] = hidden;
        hiddenItemsMapCache[mId] = null;
        itemsFilterMemo = null;
        safeSetStorage(getProfileScopedKey('hidden_items_' + mId), JSON.stringify(hidden));
    }
    function stopDeadChannelScan() {
        deadScanAborted = true;
        deadScanActive = false;
        var bStart = document.getElementById('btn-ce-scan-dead');
        var bStop = document.getElementById('btn-ce-scan-stop');
        if (bStart) bStart.style.display = '';
        if (bStop) bStop.style.display = 'none';
    }
    function startDeadChannelScan() {
        if (deadScanActive) return;
        var targetCat = channelEditorTargetCat || currentCats[catIdx];
        if (!targetCat) {
            showToast('Select a Live TV category first');
            return;
        }
        var pool = [];
        for (var i = 0; i < allChannels.length; i++) {
            var ch = allChannels[i];
            if (!ch || !ch.cmd) continue;
            if (String(targetCat.id) === '*' || String(ch.genreId) === String(targetCat.id)) {
                pool.push(ch);
            }
        }
        if (pool.length === 0) {
            showToast('No direct live channels in this category to scan');
            return;
        }
        deadScanActive = true;
        deadScanAborted = false;
        var bStart = document.getElementById('btn-ce-scan-dead');
        var bStop = document.getElementById('btn-ce-scan-stop');
        var stEl = document.getElementById('ce-scan-status');
        if (bStart) bStart.style.display = 'none';
        if (bStop) bStop.style.display = '';
        var total = Math.min(pool.length, 400);
        var nextIdx = 0;
        var doneCount = 0;
        var deadCount = 0;
        var aliveCount = 0;
        var updateStatus = function(finished) {
            if (stEl) {
                stEl.textContent = (finished ? '✓ Scan complete: ' : '🔍 Scanning ') + doneCount + '/' + total + ' • ' + aliveCount + ' Alive • ' + deadCount + ' Dead (hidden)';
            }
        };
        updateStatus(false);
        var finishScan = function() {
            stopDeadChannelScan();
            updateStatus(true);
            applyColumnFilters();
            renderItems();
            showToast('🔍 Scan complete: ' + deadCount + ' dead channel(s) hidden');
        };
        var worker = function() {
            if (deadScanAborted || nextIdx >= total) {
                if (doneCount >= total || deadScanAborted) {
                    finishScan();
                }
                return;
            }
            var curCh = pool[nextIdx++];
            var rawCmd = String(curCh.cmd || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
            var urlPromise = /^https?:\/\//i.test(rawCmd)
                ? Promise.resolve(rawCmd)
                : ((api && typeof api.resolveStream === 'function') ? api.resolveStream(curCh, false).catch(function() { return ''; }) : Promise.resolve(''));
            urlPromise.then(function(resolved) {
                if (deadScanAborted) {
                    finishScan();
                    return;
                }
                var probeTarget = String(resolved || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
                if (!/^https?:\/\//i.test(probeTarget)) {
                    doneCount++;
                    deadCount++;
                    setHiddenItem('live', curCh.id, true);
                    updateStatus(false);
                    if (doneCount >= total) finishScan();
                    else if (!deadScanAborted) worker();
                    return;
                }
                var scanHdrs = (typeof resolveEffectivePortalHeaders === 'function') ? resolveEffectivePortalHeaders(getActiveProfile(), curCh) : {};
                var probeUrl = api.proxyUrl + '/probe-stream?url=' + encodeURIComponent(probeTarget) +
                    ((scanHdrs && scanHdrs.userAgent) ? ('&ua=' + encodeURIComponent(scanHdrs.userAgent)) : '');
                return proxyFetch(probeUrl, { method: 'GET' })
                    .then(function(r) { return r.json(); })
                    .then(function(res) {
                        doneCount++;
                        if (res && res.ok && res.alive === false) {
                            deadCount++;
                            setHiddenItem('live', curCh.id, true);
                        } else {
                            aliveCount++;
                        }
                        updateStatus(false);
                        if (doneCount >= total) {
                            finishScan();
                        } else if (!deadScanAborted) {
                            worker();
                        }
                    });
            }).catch(function() {
                doneCount++;
                updateStatus(false);
                if (doneCount >= total) {
                    finishScan();
                } else if (!deadScanAborted) {
                    worker();
                }
            });
        };
        var concurrency = Math.min(3, total);
        for (var w = 0; w < concurrency; w++) {
            worker();
        }
    }
