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
        var nameStr = String(rawName || '').trim();
        if (!fastRe.test(nameStr)) {
            var fastBase = nameStr.toLowerCase().replace(punctRe, ' ').replace(/^\s+|\s+$/g, '');
            return {
                baseName: nameStr,
                normBase: fastBase || nameStr.toLowerCase(),
                qualityScore: 150,
                qualityTag: 'STD'
            };
        }
        var bracketRe = extractChannelDedupInfo._bracketRe || (extractChannelDedupInfo._bracketRe = /[\[\(]\s*(?:8K|4K|UHD|2160P|FHD|1080P|1080I|HD|720P|SD|480P|576P|HEVC|H\.?265|H\.?264|RAW|VIP|BACKUP|BK\d*|ALT|50FPS|60FPS|LQ|HQ|SERVER\s*\d+)\s*[\]\)]/gi);
        var wordRe = extractChannelDedupInfo._wordRe || (extractChannelDedupInfo._wordRe = /\b(?:8K|4K|UHD|2160P|FHD|1080P|1080I|HD|720P|SD|480P|576P|HEVC|H265|H264|RAW|VIP|BACKUP|BK\d*|ALT|50FPS|60FPS|LQ|HQ|SERVER\s*\d+)\b/gi);
        var upper = nameStr.toUpperCase();
        var score = 150;
        var qualityTag = 'STD';
        if (/\b(8K|4320P)\b/.test(upper)) { score = 500; qualityTag = '8K'; }
        else if (/\b(4K|UHD|2160P)\b/.test(upper)) { score = 400; qualityTag = '4K'; }
        else if (/\b(FHD|1080P|1080I)\b/.test(upper)) { score = 300; qualityTag = 'FHD'; }
        else if (/\b(HD|720P)\b/.test(upper)) { score = 200; qualityTag = 'HD'; }
        else if (/\b(SD|480P|576P|LQ)\b/.test(upper)) { score = 100; qualityTag = 'SD'; }
        if (/\b(HEVC|H\.?265)\b/.test(upper)) { score += 20; }
        if (/\b(60FPS|50FPS|RAW)\b/.test(upper)) { score += 15; }
        if (/\b(BACKUP|BK\d*|ALT|SERVER\s*[2-9])\b/.test(upper)) { score -= 30; }
        bracketRe.lastIndex = 0;
        wordRe.lastIndex = 0;
        var base = nameStr
            .replace(bracketRe, ' ')
            .replace(wordRe, ' ')
            .replace(/\s+/g, ' ')
            .replace(/^[\s\-|:]+|[\s\-|:]+$/g, '');
        var normBase = base.toLowerCase().replace(punctRe, ' ').replace(/^\s+|\s+$/g, '');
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
        var grouped = {};
        var order = [];
        for (var i = 0; i < channels.length; i++) {
            var ch = channels[i];
            if (!ch || !ch.cmd) continue;
            var info = extractChannelDedupInfo(ch.origName || ch.name || '');
            var gKey = String(ch.genreId || '*') + '|' + info.normBase;
            if (!info.normBase || info.normBase.length < 2) {
                order.push({ single: ch });
                continue;
            }
            if (!grouped[gKey]) {
                grouped[gKey] = [];
                order.push({ key: gKey });
            }
            grouped[gKey].push({ ch: ch, score: info.qualityScore, tag: info.qualityTag, idx: i });
        }
        var result = [];
        for (var oi = 0; oi < order.length; oi++) {
            var entry = order[oi];
            if (entry.single) {
                result.push(entry.single);
                continue;
            }
            var bucket = grouped[entry.key];
            if (!bucket || bucket.length === 0) continue;
            if (bucket.length === 1) {
                result.push(bucket[0].ch);
                continue;
            }
            bucket.sort(function(a, b) {
                if (b.score !== a.score) return b.score - a.score;
                return a.idx - b.idx;
            });
            var primary = extendObj({}, bucket[0].ch);
            var bucketNeedsObjCmds = false;
            for (var bChk = 0; bChk < bucket.length; bChk++) {
                var chkCh = bucket[bChk].ch;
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
            var buildDrmMetaFromCh = function(srcCh) {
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
            };
            var mergedCmds = [];
            var seenCmds = {};
            for (var bi = 0; bi < bucket.length; bi++) {
                var bCh = bucket[bi].ch;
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
            result.push(primary);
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
        osdLiveTelemetryTimer = setInterval(function() {
            if (!osdBar || !osdBar.classList || !osdBar.classList.contains('visible') || activePlaybackBackend === 'none') {
                if (osdLiveTelemetryTimer) {
                    clearInterval(osdLiveTelemetryTimer);
                    osdLiveTelemetryTimer = null;
                }
                return;
            }
            if (typeof updateOsdStreamTelemetry === 'function') {
                updateOsdStreamTelemetry();
            }
        }, 1500);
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
            selAudioDelayEl, selAudioPassthroughEl, selAfrModeEl, selAudioNightModeEl, selDefaultAspectEl,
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
                { kind: 'quick', action: 'live', icon: '📺', title: 'Live TV', sub: 'Browse channels & EPG' },
                { kind: 'quick', action: 'vod', icon: '🎬', title: 'Movies', sub: '4-column cinema poster wall' },
                { kind: 'quick', action: 'series', icon: '📚', title: 'Series', sub: 'Seasons & episodes' },
                { kind: 'quick', action: 'search', icon: '🔎', title: 'Global Search', sub: 'Find channels, movies & shows' },
                { kind: 'quick', action: 'epg', icon: '📅', title: 'TV Guide', sub: 'Full schedule & catch-up' }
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
                        ic.textContent = cardData.icon || '▶';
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
