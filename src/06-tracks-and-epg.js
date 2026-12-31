'use strict';
    var TRACK_LANG_DISPLAY_NAMES = {
        en: 'English', eng: 'English',
        ar: 'Arabic', ara: 'Arabic', arb: 'Arabic',
        fr: 'French', fre: 'French', fra: 'French',
        es: 'Spanish', spa: 'Spanish', esp: 'Spanish',
        de: 'German', ger: 'German', deu: 'German',
        it: 'Italian', ita: 'Italian',
        pt: 'Portuguese', por: 'Portuguese',
        'pt-br': 'Portuguese (Brazil)', pob: 'Portuguese (Brazil)',
        'pt-pt': 'Portuguese (Portugal)',
        ru: 'Russian', rus: 'Russian',
        tr: 'Turkish', tur: 'Turkish',
        hi: 'Hindi', hin: 'Hindi',
        nl: 'Dutch', dut: 'Dutch', nld: 'Dutch',
        pl: 'Polish', pol: 'Polish',
        sv: 'Swedish', swe: 'Swedish',
        no: 'Norwegian', nor: 'Norwegian', nb: 'Norwegian', nob: 'Norwegian', nn: 'Norwegian', nno: 'Norwegian',
        da: 'Danish', dan: 'Danish',
        fi: 'Finnish', fin: 'Finnish',
        el: 'Greek', gre: 'Greek', ell: 'Greek',
        he: 'Hebrew', heb: 'Hebrew', iw: 'Hebrew',
        ko: 'Korean', kor: 'Korean',
        ja: 'Japanese', jpn: 'Japanese',
        zh: 'Chinese', chi: 'Chinese', zho: 'Chinese', cmn: 'Chinese', yue: 'Cantonese',
        'zh-cn': 'Chinese (Simplified)', 'zh-hans': 'Chinese (Simplified)', chs: 'Chinese (Simplified)',
        'zh-tw': 'Chinese (Traditional)', 'zh-hant': 'Chinese (Traditional)', 'zh-hk': 'Chinese (Traditional)', cht: 'Chinese (Traditional)',
        vi: 'Vietnamese', vie: 'Vietnamese',
        th: 'Thai', tha: 'Thai',
        id: 'Indonesian', ind: 'Indonesian', 'in': 'Indonesian',
        ms: 'Malay', may: 'Malay', msa: 'Malay',
        fil: 'Filipino', tl: 'Filipino', tgl: 'Filipino',
        ur: 'Urdu', urd: 'Urdu',
        fa: 'Persian', per: 'Persian', fas: 'Persian',
        bn: 'Bengali', ben: 'Bengali',
        uk: 'Ukrainian', ukr: 'Ukrainian',
        cs: 'Czech', cze: 'Czech', ces: 'Czech',
        hu: 'Hungarian', hun: 'Hungarian',
        ro: 'Romanian', rum: 'Romanian', ron: 'Romanian',
        sl: 'Slovenian', slv: 'Slovenian',
        sr: 'Serbian', srp: 'Serbian', scc: 'Serbian',
        hr: 'Croatian', hrv: 'Croatian', scr: 'Croatian',
        bg: 'Bulgarian', bul: 'Bulgarian',
        sk: 'Slovak', slo: 'Slovak', slk: 'Slovak',
        ca: 'Catalan', cat: 'Catalan',
        af: 'Afrikaans', afr: 'Afrikaans',
        sw: 'Swahili', swa: 'Swahili',
        sq: 'Albanian', alb: 'Albanian', sqi: 'Albanian',
        bs: 'Bosnian', bos: 'Bosnian',
        mk: 'Macedonian', mac: 'Macedonian', mkd: 'Macedonian',
        et: 'Estonian', est: 'Estonian',
        lv: 'Latvian', lav: 'Latvian',
        lt: 'Lithuanian', lit: 'Lithuanian',
        is: 'Icelandic', ice: 'Icelandic', isl: 'Icelandic',
        ku: 'Kurdish', kur: 'Kurdish',
        ta: 'Tamil', tam: 'Tamil',
        te: 'Telugu', tel: 'Telugu',
        ml: 'Malayalam', mal: 'Malayalam',
        kn: 'Kannada', kan: 'Kannada',
        mr: 'Marathi', mar: 'Marathi',
        gu: 'Gujarati', guj: 'Gujarati',
        pa: 'Punjabi', pan: 'Punjabi',
        eu: 'Basque', baq: 'Basque', eus: 'Basque',
        gl: 'Galician', glg: 'Galician',
        cy: 'Welsh', wel: 'Welsh', cym: 'Welsh',
        ga: 'Irish', gle: 'Irish',
        mt: 'Maltese', mlt: 'Maltese',
        ka: 'Georgian', geo: 'Georgian', kat: 'Georgian',
        hy: 'Armenian', arm: 'Armenian', hye: 'Armenian',
        az: 'Azerbaijani', aze: 'Azerbaijani',
        kk: 'Kazakh', kaz: 'Kazakh',
        uz: 'Uzbek', uzb: 'Uzbek',
        my: 'Burmese', bur: 'Burmese', mya: 'Burmese',
        km: 'Khmer', khm: 'Khmer',
        si: 'Sinhala', sin: 'Sinhala',
        ne: 'Nepali', nep: 'Nepali',
        am: 'Amharic', amh: 'Amharic',
        so: 'Somali', som: 'Somali',
        zu: 'Zulu', zul: 'Zulu',
        la: 'Latin', lat: 'Latin',
        mul: 'Multiple Languages'
    };

    var TRACK_LANG_NAME_ALIASES = {
        english: 'eng', arabic: 'ara', french: 'fre', francais: 'fre', 'français': 'fre',
        spanish: 'spa', espanol: 'spa', 'español': 'spa', castellano: 'spa', latino: 'spa',
        german: 'ger', deutsch: 'ger', italian: 'ita', italiano: 'ita',
        portuguese: 'por', portugues: 'por', 'português': 'por', brazilian: 'pt-br',
        russian: 'rus', 'русский': 'rus', turkish: 'tur', turkce: 'tur', 'türkçe': 'tur',
        hindi: 'hin', 'हिन्दी': 'hin', dutch: 'dut', nederlands: 'dut',
        polish: 'pol', polski: 'pol', swedish: 'swe', svenska: 'swe',
        norwegian: 'nor', norsk: 'nor', danish: 'dan', dansk: 'dan',
        finnish: 'fin', suomi: 'fin', greek: 'gre', 'ελληνικά': 'gre',
        hebrew: 'heb', 'עברית': 'heb', korean: 'kor', '한국어': 'kor',
        japanese: 'jpn', '日本語': 'jpn', chinese: 'chi', mandarin: 'chi', cantonese: 'yue',
        vietnamese: 'vie', 'tiếng việt': 'vie', thai: 'tha', 'ไทย': 'tha',
        indonesian: 'ind', malay: 'may', filipino: 'fil', tagalog: 'fil',
        urdu: 'urd', 'اردو': 'urd', persian: 'per', farsi: 'per', 'فارسی': 'per',
        bengali: 'ben', bangla: 'ben', ukrainian: 'ukr', 'українська': 'ukr',
        czech: 'cze', 'čeština': 'cze', hungarian: 'hun', magyar: 'hun',
        romanian: 'rum', 'română': 'rum', slovenian: 'slv', slovene: 'slv',
        serbian: 'srp', croatian: 'hrv', hrvatski: 'hrv', bulgarian: 'bul',
        slovak: 'slo', catalan: 'cat', afrikaans: 'afr', swahili: 'swa',
        albanian: 'alb', bosnian: 'bos', macedonian: 'mac', estonian: 'est',
        latvian: 'lav', lithuanian: 'lit', icelandic: 'ice', kurdish: 'kur',
        tamil: 'tam', telugu: 'tel', malayalam: 'mal', kannada: 'kan',
        marathi: 'mar', gujarati: 'guj', punjabi: 'pan',
        'عربي': 'ara', 'عربية': 'ara', 'العربية': 'ara'
    };

    var TRACK_SUBTITLE_TYPE_MAP = {
        '0': 'TEXT', '1': 'SMI', '2': 'SRT', '3': 'SUB', '4': 'ASS', '5': 'TTML', '6': 'VTT'
    };

    function sanitizeTrackStr(val) {
        if (val === undefined || val === null) {
            return '';
        }
        return String(val).replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/^\s+|\s+$/g, '');
    }

    function isPlaceholderTrackLang(val) {
        var s = sanitizeTrackStr(val).toLowerCase();
        if (!s) {
            return true;
        }
        return (
            s === 'und' || s === 'unk' || s === 'unknown' || s === 'none' ||
            s === 'null' || s === 'undefined' || s === 'n/a' || s === 'na' ||
            s === '-1' || s === '0' || s === 'default' || s === 'track' ||
            s === 'subtitle' || s === 'subtitles' || s === 'sub' || s === 'text' ||
            s === 'audio' || s === 'sound' || s === 'zxx'
        );
    }

    function parseTrackExtraInfo(trackObj) {
        var out = {};
        if (!trackObj || trackObj.extra_info === undefined || trackObj.extra_info === null) {
            return out;
        }
        var raw = trackObj.extra_info;
        var parsed = null;
        if (typeof raw === 'object') {
            parsed = raw;
        } else {
            var rawStr = sanitizeTrackStr(raw);
            if (!rawStr) {
                return out;
            }
            if (rawStr.charAt(0) === '{') {
                try {
                    parsed = JSON.parse(rawStr);
                } catch (eJson) {
                    // Samsung Tizen AVPlay TEXT extra_info sometimes contains unescaped quotes or malformed JSON
                    parsed = {};
                    var reQuoted = /"([^"]+)"\s*:\s*(?:"((?:[^"\\]|\\.)*)"|([^,}\]]+))/g;
                    var mQ;
                    while ((mQ = reQuoted.exec(rawStr)) !== null) {
                        var qk = sanitizeTrackStr(mQ[1]);
                        var qv = sanitizeTrackStr(mQ[2] !== undefined ? mQ[2] : mQ[3]);
                        if (qk && qv !== '') {
                            parsed[qk] = qv;
                        }
                    }
                    var reBare = /([A-Za-z0-9_]+)\s*[:=]\s*"?([^",;}\]]+)"?/g;
                    var mB;
                    while ((mB = reBare.exec(rawStr)) !== null) {
                        var bk = sanitizeTrackStr(mB[1]);
                        var bv = sanitizeTrackStr(mB[2]);
                        if (bk && bv !== '' && parsed[bk] === undefined) {
                            parsed[bk] = bv;
                        }
                    }
                }
            } else {
                // Tizen 4.0-9.0 raw key-value extra_info fallback (e.g. "track_lang=eng;fourCC=mp4a;channels=2")
                parsed = {};
                var kvPairs = rawStr.split(/[;,]/);
                for (var kvi = 0; kvi < kvPairs.length; kvi++) {
                    var eqIdx = kvPairs[kvi].indexOf('=');
                    if (eqIdx === -1) {
                        eqIdx = kvPairs[kvi].indexOf(':');
                    }
                    if (eqIdx !== -1) {
                        var kName = sanitizeTrackStr(kvPairs[kvi].slice(0, eqIdx));
                        var kVal = sanitizeTrackStr(kvPairs[kvi].slice(eqIdx + 1)).replace(/^["']|["']$/g, '');
                        if (kName) {
                            parsed[kName] = kVal;
                        }
                    }
                }
            }
        }
        if (parsed && typeof parsed === 'object') {
            var keys = Object.keys(parsed);
            for (var ki = 0; ki < keys.length; ki++) {
                var origK = keys[ki];
                var lowerK = String(origK || '').toLowerCase();
                var val = parsed[origK];
                if (lowerK && val !== undefined && val !== null) {
                    out[lowerK] = typeof val === 'string' ? sanitizeTrackStr(val) : val;
                }
            }
        }
        return out;
    }

    function getExtraField(infoMap, keyList) {
        if (!infoMap || !keyList) {
            return '';
        }
        for (var i = 0; i < keyList.length; i++) {
            var k = String(keyList[i] || '').toLowerCase();
            if (infoMap[k] !== undefined && infoMap[k] !== null && sanitizeTrackStr(infoMap[k]) !== '') {
                return sanitizeTrackStr(infoMap[k]);
            }
        }
        return '';
    }

    function resolveTrackLanguageInfo(rawVal) {
        var clean = sanitizeTrackStr(rawVal);
        if (!clean || isPlaceholderTrackLang(clean)) {
            return null;
        }
        var lower = clean.toLowerCase().replace(/_/g, '-');
        if (TRACK_LANG_DISPLAY_NAMES[lower]) {
            return {
                code: lower.toUpperCase(),
                name: TRACK_LANG_DISPLAY_NAMES[lower],
                matchedFromName: false
            };
        }
        var basePart = lower.split('-')[0];
        if (basePart && TRACK_LANG_DISPLAY_NAMES[basePart] && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(lower)) {
            return {
                code: (lower.length <= 6 ? lower : basePart).toUpperCase(),
                name: TRACK_LANG_DISPLAY_NAMES[basePart],
                matchedFromName: false
            };
        }
        if (TRACK_LANG_NAME_ALIASES[lower]) {
            var aliasCode = TRACK_LANG_NAME_ALIASES[lower];
            return {
                code: aliasCode.toUpperCase(),
                name: TRACK_LANG_DISPLAY_NAMES[aliasCode] || clean,
                matchedFromName: true,
                matchedToken: lower
            };
        }
        // Check 2-letter language suffix before subtitle file extension (e.g. "Movie.2024.ar.srt", "Show_fr_forced.vtt")
        var extSuffixMatch = lower.match(/(?:^|[._\-\s])([a-z]{2})(?:[._\-\s](?:forced|sdh|cc|hi|full))?\.(?:srt|vtt|ass|ssa|sub|smi|ttml)$/);
        if (extSuffixMatch && extSuffixMatch[1] && TRACK_LANG_DISPLAY_NAMES[extSuffixMatch[1]]) {
            return {
                code: extSuffixMatch[1].toUpperCase(),
                name: TRACK_LANG_DISPLAY_NAMES[extSuffixMatch[1]],
                matchedFromName: true,
                matchedToken: extSuffixMatch[1]
            };
        }
        // Check individual tokens inside descriptive track names or filenames (e.g. "Arabic (Forced)", "English [SDH]", "movie.ara.srt")
        var tokens = lower.split(/[\s\-_.,;/()\[\]|]+/);
        for (var ti = 0; ti < tokens.length; ti++) {
            var tok = tokens[ti];
            if (!tok || isPlaceholderTrackLang(tok)) {
                continue;
            }
            if (TRACK_LANG_NAME_ALIASES[tok]) {
                var tokAlias = TRACK_LANG_NAME_ALIASES[tok];
                return {
                    code: tokAlias.toUpperCase(),
                    name: TRACK_LANG_DISPLAY_NAMES[tokAlias] || tok,
                    matchedFromName: true,
                    matchedToken: tok
                };
            }
            // Only treat 3-letter tokens as codes inside arbitrary titles to avoid false matches on "in", "no", "is", "it", "so", "he", "hi"
            if (tok.length === 3 && TRACK_LANG_DISPLAY_NAMES[tok]) {
                return {
                    code: tok.toUpperCase(),
                    name: TRACK_LANG_DISPLAY_NAMES[tok],
                    matchedFromName: true,
                    matchedToken: tok
                };
            }
        }
        if (/^[a-z]{2,3}$/i.test(clean)) {
            return {
                code: clean.toUpperCase(),
                name: clean.toUpperCase(),
                matchedFromName: false
            };
        }
        return null;
    }

    function normalizeSubtitleCodecLabel(rawCodec, rawSubType) {
        var c = sanitizeTrackStr(rawCodec).toUpperCase();
        if (c) {
            if (c.indexOf('UTF8') !== -1 || c.indexOf('SUBRIP') !== -1 || c === 'SRT') { return 'SRT'; }
            if (c.indexOf('WEBVTT') !== -1 || c.indexOf('VTT') !== -1 || c === 'WVTT') { return 'VTT'; }
            if (c.indexOf('ASS') !== -1) { return 'ASS'; }
            if (c.indexOf('SSA') !== -1) { return 'SSA'; }
            if (c.indexOf('PGS') !== -1 || c.indexOf('HDMV') !== -1) { return 'PGS'; }
            if (c.indexOf('VOBSUB') !== -1) { return 'VOBSUB'; }
            if (c.indexOf('TTML') !== -1 || c.indexOf('STPP') !== -1 || c.indexOf('DFXP') !== -1) { return 'TTML'; }
            if (c.indexOf('DVB') !== -1) { return 'DVB'; }
            if (c.indexOf('TX3G') !== -1 || c.indexOf('MOV_TEXT') !== -1) { return 'TX3G'; }
            if (c.indexOf('608') !== -1) { return 'CC608'; }
            if (c.indexOf('708') !== -1) { return 'CC708'; }
            if (c.indexOf('TELETEXT') !== -1 || c === 'TELX') { return 'TELETEXT'; }
            if (c.indexOf('SMI') !== -1 || c.indexOf('SAMI') !== -1) { return 'SMI'; }
            if (c.indexOf('/') === -1 && c.length <= 12) { return c; }
        }
        var st = sanitizeTrackStr(rawSubType);
        if (st && st !== '-1') {
            if (TRACK_SUBTITLE_TYPE_MAP[st]) {
                return TRACK_SUBTITLE_TYPE_MAP[st];
            }
            if (/^[A-Za-z][A-Za-z0-9_-]{1,10}$/.test(st)) {
                return st.toUpperCase();
            }
        }
        return '';
    }

    function extractTrackDescriptor(rawName, langInfo) {
        var name = sanitizeTrackStr(rawName);
        if (!name || isPlaceholderTrackLang(name)) {
            return '';
        }
        // Strip redundant leading/trailing language name, native alias, or code from the descriptor
        var cleaned = name;
        if (langInfo && langInfo.name) {
            var nLow = cleaned.toLowerCase();
            var lNameLow = langInfo.name.toLowerCase();
            var lCodeLow = (langInfo.code || '').toLowerCase();
            var lTokLow = (langInfo.matchedToken || '').toLowerCase();
            if (nLow === lNameLow || nLow === lCodeLow || (lTokLow && nLow === lTokLow)) {
                return '';
            }
            var prefixesToStrip = [lNameLow];
            if (lTokLow && lTokLow !== lNameLow) {
                prefixesToStrip.push(lTokLow);
            }
            for (var pi = 0; pi < prefixesToStrip.length; pi++) {
                try {
                    var escName = prefixesToStrip[pi].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    var stripped = cleaned.replace(new RegExp('^' + escName + '\\s*[-–—:|/]*\\s*', 'i'), '');
                    if (stripped && stripped !== cleaned) {
                        cleaned = stripped.replace(/^[\(\[\s]+|[\)\]\s]+$/g, '').trim();
                        break;
                    }
                } catch (eStrip) {}
            }
        }
        if (!cleaned || isPlaceholderTrackLang(cleaned)) {
            return '';
        }
        if (/^track\s*#?\d+$/i.test(cleaned) || /^subtitle\s*#?\d+$/i.test(cleaned)) {
            return '';
        }
        if (cleaned.length > 32) {
            cleaned = cleaned.slice(0, 31) + '…';
        }
        return cleaned;
    }

    function parseTrackLabel(trackObj, fallbackNum) {
        if (trackObj && trackObj._isExternal && trackObj._extLabel) {
            var extLangInfo = resolveTrackLanguageInfo(trackObj._probedLang || (externalSubtitleData && externalSubtitleData.name) || '');
            if (extLangInfo && extLangInfo.name && String(trackObj._extLabel).toLowerCase().indexOf(extLangInfo.name.toLowerCase()) === -1) {
                return extLangInfo.name + ' (' + extLangInfo.code + ') — ' + String(trackObj._extLabel);
            }
            return String(trackObj._extLabel);
        }
        if (!trackObj) {
            return 'Track #' + fallbackNum;
        }
        try {
            var info = parseTrackExtraInfo(trackObj);
            var rawCodec = trackObj._probedCodec || trackObj.codec || getExtraField(info, ['fourcc', 'codec', 'audio_type', 'mime_type', 'mimetype']) || (trackObj._shakaTextTrack && trackObj._shakaTextTrack.mimeType) || '';
            var rawSubType = getExtraField(info, ['subtitle_type', 'sub_type']);
            var upperType = String(trackObj.type || trackObj._kind || '').toUpperCase();
            var isTextTrack = upperType === 'TEXT' || upperType === 'SUBTITLE' || upperType === 'SUB' ||
                Boolean(rawSubType) ||
                /^(?:S_TEXT|SRT|SUBRIP|ASS|SSA|VTT|WEBVTT|TTML|STPP|PGS|HDMV_PGS|DVBSUB|DVDSUB|VOBSUB|TX3G|MOV_TEXT|CC|CEA-?608|CEA-?708)$/i.test(String(rawCodec || '').trim());
            var rawLangCandidates = [
                trackObj._probedLang,
                getExtraField(info, ['language', 'track_lang', 'track_language', 'subtitle_lang', 'subtitle_language', 'sub_lang', 'text_lang', 'lang', 'lang_code', 'language_code', 'iso639_2', 'iso639_1', 'iso639', 'language_name', 'lang_name']),
                trackObj.language,
                trackObj.track_lang,
                trackObj.lang,
                trackObj._shakaTextTrack && trackObj._shakaTextTrack.language,
                trackObj._shakaTrack && trackObj._shakaTrack.language,
                trackObj._shakaVariant && trackObj._shakaVariant.language
            ];
            var rawNameCandidates = [
                trackObj._probedName,
                getExtraField(info, ['track_name', 'name', 'label', 'title', 'subtitle_name', 'sub_name', 'description']),
                trackObj.label,
                trackObj.name,
                trackObj.title,
                trackObj._shakaTextTrack && trackObj._shakaTextTrack.label,
                trackObj._shakaTrack && trackObj._shakaTrack.label,
                trackObj._shakaVariant && trackObj._shakaVariant.label
            ];
            var trackName = '';
            for (var ni = 0; ni < rawNameCandidates.length; ni++) {
                var nc = sanitizeTrackStr(rawNameCandidates[ni]);
                if (nc && !isPlaceholderTrackLang(nc)) {
                    trackName = nc;
                    break;
                }
            }
            var langInfo = null;
            for (var li = 0; li < rawLangCandidates.length; li++) {
                var lc = sanitizeTrackStr(rawLangCandidates[li]);
                if (!lc || isPlaceholderTrackLang(lc)) {
                    continue;
                }
                langInfo = resolveTrackLanguageInfo(lc);
                if (langInfo) {
                    break;
                }
            }
            if (!langInfo && trackName) {
                langInfo = resolveTrackLanguageInfo(trackName);
            }
            var meta = [];
            if (langInfo && langInfo.code && langInfo.code !== langInfo.name) {
                meta.push(langInfo.code);
            }
            var codecLabel = isTextTrack ? normalizeSubtitleCodecLabel(rawCodec, rawSubType) : sanitizeTrackStr(rawCodec).toUpperCase();
            if (codecLabel) {
                meta.push(codecLabel);
            }
            var ch = trackObj.channels || getExtraField(info, ['channels', 'channel_count']);
            if (!isTextTrack && ch && Number(ch) > 0) {
                meta.push(Number(ch) + 'ch');
            }
            var isForced = Boolean(
                trackObj._probedForced ||
                trackObj.forced === true ||
                trackObj.forced === 1 ||
                trackObj.forced === '1' ||
                (trackObj._shakaTextTrack && trackObj._shakaTextTrack.forced) ||
                getExtraField(info, ['forced']) === 'true' ||
                getExtraField(info, ['forced']) === '1'
            );
            var descriptor = extractTrackDescriptor(trackName, langInfo);
            if (isForced && descriptor.toLowerCase().indexOf('forced') === -1) {
                meta.push('Forced');
            }
            var primaryTitle = '';
            if (langInfo && langInfo.name) {
                primaryTitle = langInfo.name + (descriptor ? (' — ' + descriptor) : '');
            } else if (trackName) {
                primaryTitle = trackName;
            } else {
                primaryTitle = 'Track #' + fallbackNum;
            }
            if (meta.length > 0) {
                return primaryTitle + ' (' + meta.join(' • ') + ')';
            }
            return primaryTitle;
        } catch (ex) {
            return 'Track #' + fallbackNum;
        }
    }

    function applyProbedTrackMetadataToLists(probeData) {
        if (!probeData || typeof probeData !== 'object') {
            return false;
        }
        var changed = false;
        var probedSubs = Array.isArray(probeData.subtitles) ? probeData.subtitles : [];
        var probedAuds = Array.isArray(probeData.audio) ? probeData.audio : [];
        if (probedSubs.length > 0 && textTracks.length > 0) {
            var internalSubIdx = 0;
            for (var si = 0; si < textTracks.length; si++) {
                var st = textTracks[si];
                if (!st || st._isExternal) {
                    continue;
                }
                var ps = probedSubs[internalSubIdx];
                internalSubIdx++;
                if (!ps) {
                    continue;
                }
                if (ps.lang && !isPlaceholderTrackLang(ps.lang) && !st._probedLang) {
                    st._probedLang = ps.lang;
                    changed = true;
                }
                if (ps.name && !st._probedName) {
                    st._probedName = ps.name;
                    changed = true;
                }
                if (ps.codec && !st._probedCodec) {
                    st._probedCodec = ps.codec;
                    changed = true;
                }
                if (ps.forced && !st._probedForced) {
                    st._probedForced = true;
                    changed = true;
                }
            }
        }
        if (probedAuds.length > 0 && audioTracks.length > 0) {
            for (var ai = 0; ai < audioTracks.length && ai < probedAuds.length; ai++) {
                var at = audioTracks[ai];
                var pa = probedAuds[ai];
                if (!at || !pa) {
                    continue;
                }
                if (pa.lang && !isPlaceholderTrackLang(pa.lang) && !at._probedLang) {
                    at._probedLang = pa.lang;
                    changed = true;
                }
                if (pa.name && !at._probedName) {
                    at._probedName = pa.name;
                    changed = true;
                }
            }
        }
        return changed;
    }

    function hasTracksNeedingLanguageProbe() {
        for (var i = 0; i < textTracks.length; i++) {
            var t = textTracks[i];
            if (!t || t._isExternal) {
                continue;
            }
            if (!extractTrackLangCode(t)) {
                return true;
            }
        }
        for (var a = 0; a < audioTracks.length; a++) {
            var at = audioTracks[a];
            if (at && !at._isMseFallback && !extractTrackLangCode(at)) {
                return true;
            }
        }
        return false;
    }

    function probeCurrentStreamTrackMetadata() {
        // Never open a second simultaneous HTTP connection to Live TV streams (1-connection IPTV accounts will kick/stall AVPlay and freeze Tizen 4.0).
        if (!isPlayingVod && !isPlayingCatchup) {
            return;
        }
        var targetUrl = String(currentPlaybackRawUrl || '').trim();
        if (!targetUrl || !/^https?:\/\//i.test(targetUrl) || !isLocalProxyReachable) {
            return;
        }
        if (probedTrackMetaByUrl[targetUrl]) {
            applyProbedTrackMetadataToLists(probedTrackMetaByUrl[targetUrl]);
            return;
        }
        if (trackMetaProbeInFlight[targetUrl] || !hasTracksNeedingLanguageProbe()) {
            return;
        }
        trackMetaProbeInFlight[targetUrl] = true;
        var probeSession = playSessionId;
        var effHdrs = resolveEffectivePortalHeaders(getActiveProfile(), currentPlayingItem);
        var probeEndpoint = appendProxyHeaderQuery(api.proxyUrl + '/track-meta?url=' + encodeURIComponent(targetUrl), effHdrs);
        proxyFetch(probeEndpoint, { method: 'GET' }).then(function(res) {
            return res.ok ? res.json() : null;
        }).then(function(data) {
            delete trackMetaProbeInFlight[targetUrl];
            if (!data || !data.ok) {
                return;
            }
            probedTrackMetaByUrl[targetUrl] = data;
            var cacheKeys = Object.keys(probedTrackMetaByUrl);
            if (cacheKeys.length > 40) {
                delete probedTrackMetaByUrl[cacheKeys[0]];
            }
            if (probeSession !== playSessionId || targetUrl !== currentPlaybackRawUrl) {
                return;
            }
            var updated = applyProbedTrackMetadataToLists(data);
            if (updated) {
                updateOsdStreamTelemetry();
                if (!hasAppliedSavedTrackPrefs) {
                    applySavedTrackPrefsForCurrentItem();
                }
                if (tracksModalOpen && tracksModalMode !== 'quality') {
                    openTracksModal((typeof tracksModalTab !== 'undefined' && tracksModalTab) ? tracksModalTab : tracksModalMode, { preserveFocus: true });
                }
            }
        }).catch(function() {
            delete trackMetaProbeInFlight[targetUrl];
        });
    }

    function refreshTrackLists() {
        if (activePlaybackBackend === 'shaka' && shakaInstance) {
            try {
                var foundShakaAudio = [];
                var seenAudKey = {};
                var foundHeights = [];
                var seenHeightMap = {};
                if (typeof shakaInstance.getVariantTracks === 'function') {
                    var allVars = shakaInstance.getVariantTracks() || [];
                    for (var vh = 0; vh < allVars.length; vh++) {
                        var vTrack = allVars[vh];
                        if (vTrack && vTrack.height && Number(vTrack.height) > 0) {
                            var hVal = Number(vTrack.height);
                            if (!seenHeightMap[hVal]) {
                                seenHeightMap[hVal] = true;
                                foundHeights.push(hVal);
                            }
                        }
                    }
                    foundHeights.sort(function(a, b) { return b - a; });
                }
                shakaVariantHeights = foundHeights;
                if (typeof shakaInstance.getAudioTracks === 'function') {
                    var sAud = shakaInstance.getAudioTracks() || [];
                    for (var sa = 0; sa < sAud.length; sa++) {
                        var sat = sAud[sa];
                        if (!sat) { continue; }
                        foundShakaAudio.push({
                            index: sa,
                            type: 'AUDIO',
                            language: sat.language || '',
                            label: sat.label || '',
                            _shakaTrack: sat,
                            _active: Boolean(sat.active),
                            extra_info: JSON.stringify({
                                language: sat.language || '',
                                name: sat.label || '',
                                codec: Array.isArray(sat.codecs) ? (sat.codecs[0] || '') : String(sat.codecs || ''),
                                channels: sat.channelsCount || ''
                            })
                        });
                    }
                } else if (typeof shakaInstance.getVariantTracks === 'function') {
                    var sVars = shakaInstance.getVariantTracks() || [];
                    for (var sv = 0; sv < sVars.length; sv++) {
                        var vt = sVars[sv];
                        if (!vt) { continue; }
                        var aKey = String(vt.audioId || ((vt.language || 'und') + '|' + (vt.channelsCount || 0) + '|' + (vt.label || '')));
                        if (seenAudKey[aKey]) {
                            if (vt.active && seenAudKey[aKey]) {
                                seenAudKey[aKey]._active = true;
                                seenAudKey[aKey]._shakaVariant = vt;
                            }
                            continue;
                        }
                        var audObj = {
                            index: foundShakaAudio.length,
                            type: 'AUDIO',
                            language: vt.language || '',
                            label: vt.label || '',
                            _shakaVariant: vt,
                            _active: Boolean(vt.active),
                            extra_info: JSON.stringify({
                                language: vt.language || '',
                                name: vt.label || '',
                                codec: vt.audioCodec || '',
                                channels: vt.channelsCount || ''
                            })
                        };
                        seenAudKey[aKey] = audObj;
                        foundShakaAudio.push(audObj);
                    }
                }
                if (foundShakaAudio.length > 0) {
                    audioTracks = foundShakaAudio;
                }
                var foundShakaText = [];
                if (typeof shakaInstance.getTextTracks === 'function') {
                    var sTxt = shakaInstance.getTextTracks() || [];
                    var domTextTracks = (shakaVideoEl && shakaVideoEl.textTracks) ? shakaVideoEl.textTracks : [];
                    for (var st = 0; st < sTxt.length; st++) {
                        var stt = sTxt[st];
                        if (!stt) { continue; }
                        var domFallback = domTextTracks[st] || null;
                        var shSubLang = stt.language || (domFallback && domFallback.language) || '';
                        var shSubLabel = stt.label || (domFallback && domFallback.label) || '';
                        foundShakaText.push({
                            index: st,
                            type: 'TEXT',
                            language: shSubLang,
                            label: shSubLabel,
                            _shakaTextTrack: stt,
                            _active: Boolean(stt.active),
                            extra_info: JSON.stringify({
                                language: shSubLang,
                                name: shSubLabel,
                                codec: stt.mimeType || '',
                                forced: stt.forced ? 'true' : ''
                            })
                        });
                    }
                }
                textTracks = foundShakaText;
                if (externalSubtitleData && Array.isArray(externalSubtitleData.cues) && externalSubtitleData.cues.length > 0) {
                    textTracks.push({
                        index: -999,
                        type: 'TEXT',
                        language: externalSubtitleData.format || 'srt',
                        _isExternal: true,
                        _active: Boolean(subtitlesEnabled && currentExternalSubActive),
                        _extLabel: 'External LAN: ' + externalSubtitleData.name + ' (' + String(externalSubtitleData.format || 'srt').toUpperCase() + ' • ' + externalSubtitleData.cues.length + ' cues)',
                        extra_info: JSON.stringify({
                            language: String(externalSubtitleData.format || 'srt').toUpperCase(),
                            name: externalSubtitleData.name
                        })
                    });
                }
                if (currentPlaybackRawUrl && probedTrackMetaByUrl[currentPlaybackRawUrl]) {
                    applyProbedTrackMetadataToLists(probedTrackMetaByUrl[currentPlaybackRawUrl]);
                } else {
                    probeCurrentStreamTrackMetadata();
                }
            } catch (eShTracks) {}
            return;
        }
        var foundText = [];
        try {
            if (isAvPlayStateReadyOrPlaying() && webapis.avplay.getTotalTrackInfo) {
                var tracks = webapis.avplay.getTotalTrackInfo() || [];
                var foundAudio = [];
                for (var i = 0; i < tracks.length; i++) {
                    var t = tracks[i];
                    if (!t) {
                        continue;
                    }
                    var tType = String(t.type || '').toUpperCase();
                    if (tType === 'AUDIO' || tType === 'SOUND') {
                        foundAudio.push(t);
                    } else if (tType === 'TEXT' || tType === 'SUBTITLE') {
                        foundText.push(t);
                    }
                }
                if (foundAudio.length > 0) {
                    audioTracks = foundAudio;
                }
            }
        } catch (ex) {}
        textTracks = foundText;
        if (externalSubtitleData && Array.isArray(externalSubtitleData.cues) && externalSubtitleData.cues.length > 0) {
            textTracks.push({
                index: -999,
                type: 'TEXT',
                language: externalSubtitleData.format || 'srt',
                _isExternal: true,
                _active: Boolean(subtitlesEnabled && currentExternalSubActive),
                _extLabel: 'External LAN: ' + externalSubtitleData.name + ' (' + String(externalSubtitleData.format || 'srt').toUpperCase() + ' • ' + externalSubtitleData.cues.length + ' cues)',
                extra_info: JSON.stringify({
                    language: String(externalSubtitleData.format || 'srt').toUpperCase(),
                    name: externalSubtitleData.name
                })
            });
        }
        if (currentPlaybackRawUrl && probedTrackMetaByUrl[currentPlaybackRawUrl]) {
            applyProbedTrackMetadataToLists(probedTrackMetaByUrl[currentPlaybackRawUrl]);
        } else {
            probeCurrentStreamTrackMetadata();
        }
    }

    function syncInitialActiveTracks() {
        if (activePlaybackBackend === 'shaka') {
            for (var sa = 0; sa < audioTracks.length; sa++) {
                if (audioTracks[sa] && audioTracks[sa]._active) {
                    audioIdx = sa;
                    break;
                }
            }
            if (subtitlesEnabled) {
                for (var st = 0; st < textTracks.length; st++) {
                    if (textTracks[st] && textTracks[st]._active) {
                        textIdx = st;
                        break;
                    }
                }
            }
            return;
        }
        try {
            if (!isAvPlayStateReadyOrPlaying() || !webapis.avplay.getCurrentStreamInfo) {
                return;
            }
            var currentStreams = webapis.avplay.getCurrentStreamInfo() || [];
            for (var i = 0; i < currentStreams.length; i++) {
                var s = currentStreams[i];
                if (!s) {
                    continue;
                }
                var sType = String(s.type || '').toUpperCase();
                if (sType === 'AUDIO' || sType === 'SOUND') {
                    for (var a = 0; a < audioTracks.length; a++) {
                        if (String(audioTracks[a].index) === String(s.index)) {
                            audioIdx = a;
                            if (!extractTrackLangCode(audioTracks[a]) && s.extra_info) {
                                var curAudLang = extractTrackLangCode(s);
                                if (curAudLang) {
                                    audioTracks[a]._probedLang = curAudLang;
                                }
                            }
                            break;
                        }
                    }
                } else if (sType === 'TEXT' || sType === 'SUBTITLE') {
                    for (var t = 0; t < textTracks.length; t++) {
                        if (String(textTracks[t].index) === String(s.index)) {
                            textIdx = t;
                            if (!extractTrackLangCode(textTracks[t]) && s.extra_info) {
                                var curSubLang = extractTrackLangCode(s);
                                if (curSubLang) {
                                    textTracks[t]._probedLang = curSubLang;
                                }
                            }
                            break;
                        }
                    }
                }
            }
        } catch (ex) {}
        try {
            if (typeof webapis !== 'undefined' && webapis.tvaudiocontrol && typeof webapis.tvaudiocontrol.isMute === 'function') {
                if (webapis.tvaudiocontrol.isMute()) {
                    webapis.tvaudiocontrol.setMute(false);
                }
            }
        } catch (eMute) {}
    }

    function togglePlayPause() {
        if (!currentPlayingItem) {
            return;
        }
        if (activePlaybackBackend === 'shaka' && shakaVideoEl) {
            try {
                if (isPaused || shakaVideoEl.paused) {
                    shakaUserPaused = false;
                    var p = shakaVideoEl.play();
                    if (p && typeof p.catch === 'function') { p.catch(function() {}); }
                    isPaused = false;
                    showOSD(formatOsdTitle(currentPlayingItem), isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'PLAYING' : 'LIVE'));
                } else {
                    shakaUserPaused = true;
                    shakaVideoEl.pause();
                    isPaused = true;
                    showOSD(formatOsdTitle(currentPlayingItem), 'PAUSED');
                }
            } catch (eShPause) {}
            return;
        }
        try {
            if (typeof webapis !== 'undefined' && webapis.avplay) {
                if (isPaused) {
                    webapis.avplay.play();
                    isPaused = false;
                    showOSD(formatOsdTitle(currentPlayingItem), isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'PLAYING' : 'LIVE'));
                } else {
                    webapis.avplay.pause();
                    isPaused = true;
                    showOSD(formatOsdTitle(currentPlayingItem), 'PAUSED');
                }
            }
        } catch (ex) {}
    }
    function getChannelPrefsMap() {
        if (!channelPrefsCache) {
            channelPrefsCache = safeGetJson(getProfileScopedKey('ch_prefs'), {});
        }
        return channelPrefsCache;
    }
    function getItemPrefKey(item) {
        if (!item) {
            return '';
        }
        if ((item.isEpisode || item.isSeason || item.isSeries) && (item.seriesId || (item.id !== undefined && item.id !== null))) {
            return 'ser_' + String(item.seriesId || item.id);
        }
        if (item.isCatchup && item.channelRef && item.channelRef.id !== undefined) {
            return String(item.channelRef.id);
        }
        return item.id !== undefined && item.id !== null ? String(item.id) : '';
    }
    function getItemMediaPrefs(item) {
        if (!item) {
            return null;
        }
        var map = getChannelPrefsMap();
        var primaryKey = getItemPrefKey(item);
        if (primaryKey && map[primaryKey]) {
            return map[primaryKey];
        }
        if (item.id !== undefined && map[String(item.id)]) {
            return map[String(item.id)];
        }
        return null;
    }
    function saveItemMediaPrefPatch(item, patchObj) {
        var key = getItemPrefKey(item);
        if (!key || !patchObj) {
            return;
        }
        var map = getChannelPrefsMap();
        var existing = map[key] || {};
        var updated = extendObj(existing, patchObj);
        updated.ts = Date.now();
        map[key] = updated;
        var allKeys = Object.keys(map);
        if (allKeys.length > 300) {
            var oldestKey = allKeys[0];
            var oldestTs = map[oldestKey] ? (map[oldestKey].ts || 0) : 0;
            for (var i = 1; i < allKeys.length; i++) {
                var k = allKeys[i];
                var kTs = map[k] ? (map[k].ts || 0) : 0;
                if (kTs < oldestTs) {
                    oldestTs = kTs;
                    oldestKey = k;
                }
            }
            if (oldestKey) {
                delete map[oldestKey];
            }
        }
        channelPrefsCache = map;
        safeSetStorage(getProfileScopedKey('ch_prefs'), JSON.stringify(map));
    }
    function clearItemMediaPrefs(item) {
        var key = getItemPrefKey(item);
        if (!key) {
            return;
        }
        var map = getChannelPrefsMap();
        if (map[key]) {
            delete map[key];
        }
        if (item && item.id !== undefined && map[String(item.id)]) {
            delete map[String(item.id)];
        }
        channelPrefsCache = map;
        safeSetStorage(getProfileScopedKey('ch_prefs'), JSON.stringify(map));
    }
    function extractTrackLangCode(trackObj) {
        if (!trackObj) {
            return '';
        }
        if (trackObj._probedLang && !isPlaceholderTrackLang(trackObj._probedLang)) {
            return sanitizeTrackStr(trackObj._probedLang).toLowerCase();
        }
        if (trackObj.language && !isPlaceholderTrackLang(trackObj.language)) {
            return sanitizeTrackStr(trackObj.language).toLowerCase();
        }
        var info = parseTrackExtraInfo(trackObj);
        var lang = getExtraField(info, ['language', 'track_lang', 'track_language', 'subtitle_lang', 'subtitle_language', 'sub_lang', 'text_lang', 'lang', 'lang_code', 'language_code', 'iso639_2', 'iso639_1', 'iso639', 'language_name', 'lang_name']);
        if (lang && !isPlaceholderTrackLang(lang)) {
            return lang.toLowerCase();
        }
        var nameCandidate = trackObj._probedName || getExtraField(info, ['track_name', 'name', 'label', 'title', 'subtitle_name', 'sub_name', 'description']) || trackObj.label || trackObj.name || trackObj.title || '';
        var fromName = resolveTrackLanguageInfo(nameCandidate);
        if (fromName && fromName.code) {
            return fromName.code.toLowerCase();
        }
        return '';
    }
    function matchTrackIndexByLanguage(tracks, prefCode, extractFn) {
        if (!Array.isArray(tracks) || tracks.length === 0 || !prefCode) {
            return -1;
        }
        var target = String(prefCode).trim().toLowerCase();
        if (!target || target === 'off' || target === 'und') {
            return -1;
        }
        var LANG_SYNONYMS = {
            eng: ['eng', 'en', 'english'],
            ara: ['ara', 'ar', 'arb', 'arabic', 'عربي', 'عربية', 'العربية'],
            spa: ['spa', 'es', 'esp', 'spanish', 'espanol', 'español'],
            fre: ['fre', 'fra', 'fr', 'french', 'francais', 'français'],
            ger: ['ger', 'deu', 'de', 'german', 'deutsch'],
            tur: ['tur', 'tr', 'turkish', 'turkce', 'türkçe'],
            por: ['por', 'pt', 'portuguese', 'portugues', 'português'],
            ita: ['ita', 'it', 'italian', 'italiano'],
            rus: ['rus', 'ru', 'russian', 'русский'],
            hin: ['hin', 'hi', 'hindi', 'हिन्दी']
        };
        var candidates = [target];
        var canonKeys = Object.keys(LANG_SYNONYMS);
        for (var c = 0; c < canonKeys.length; c++) {
            var syns = LANG_SYNONYMS[canonKeys[c]];
            if (syns.indexOf(target) !== -1) {
                candidates = syns;
                break;
            }
        }
        var fn = typeof extractFn === 'function' ? extractFn : function(tr) {
            return String((tr && (tr.language || tr.lang)) || '').trim().toLowerCase();
        };
        for (var pass = 0; pass < 2; pass++) {
            for (var i = 0; i < tracks.length; i++) {
                var raw = String(fn(tracks[i]) || '').trim().toLowerCase();
                if (!raw || raw === 'und') {
                    continue;
                }
                var primaryToken = raw.split(/[-_\s,;/()]+/)[0];
                if (pass === 0) {
                    if (candidates.indexOf(raw) !== -1 || candidates.indexOf(primaryToken) !== -1) {
                        return i;
                    }
                } else {
                    for (var s = 0; s < candidates.length; s++) {
                        if (candidates[s].length >= 3 && raw.indexOf(candidates[s]) !== -1) {
                            return i;
                        }
                    }
                }
            }
        }
        return -1;
    }

    function applySavedTrackPrefsForCurrentItem() {
        if (hasAppliedSavedTrackPrefs || !currentPlayingItem) {
            return;
        }
        if (externalSubtitleAutoSelectPending && externalSubtitleData && Array.isArray(externalSubtitleData.cues) && externalSubtitleData.cues.length > 0) {
            var extSubIdx = findExternalSubtitleTrackIndex();
            if (extSubIdx !== -1) {
                externalSubtitleAutoSelectPending = false;
                selectSubtitleTrackByArrayIndex(extSubIdx, true);
                showToast('💬 External Subtitle Active: ' + externalSubtitleData.name);
            }
        }
        var pref = getItemMediaPrefs(currentPlayingItem) || {};
        var globalAudioPref = (typeof prefAudioLang === 'string' && prefAudioLang) ? prefAudioLang : (localStorage.getItem('cfg_pref_audio_lang') || '');
        var globalSubPref = (typeof prefSubLang === 'string') ? prefSubLang : (localStorage.getItem('cfg_pref_sub_lang') || '');
        var effectiveAudLang = pref.audLang || globalAudioPref;
        var appliedAny = false;
        if (audioTracks.length > 0 && (effectiveAudLang || (pref.audIdx !== undefined && pref.audIdx >= 0))) {
            var isFallbackOnly = Boolean(audioTracks.length === 1 && audioTracks[0]._isMseFallback);
            if (!isFallbackOnly) {
                var targetA = -1;
                if (effectiveAudLang) {
                    targetA = matchTrackIndexByLanguage(audioTracks, effectiveAudLang, extractTrackLangCode);
                }
                if (targetA === -1 && pref.audIdx !== undefined && pref.audIdx >= 0 && pref.audIdx < audioTracks.length) {
                    targetA = pref.audIdx;
                }
                if (targetA >= 0 && targetA !== audioIdx) {
                    selectAudioTrackByArrayIndex(targetA, true);
                }
                appliedAny = true;
            }
        }
        var wantSubOff = (pref.subOn === false) || (pref.subOn === undefined && globalSubPref === 'off');
        var effectiveSubLang = pref.subLang || (globalSubPref && globalSubPref !== 'off' ? globalSubPref : '');
        var wantSubOn = (pref.subOn === true) || (pref.subOn === undefined && Boolean(effectiveSubLang));
        var matchedEmbeddedSub = false;
        if (currentExternalSubActive) {
            appliedAny = true;
            matchedEmbeddedSub = true;
        } else if (wantSubOff) {
            if (subtitlesEnabled || textIdx !== -1) {
                selectSubtitleTrackByArrayIndex(-1, true);
            }
            appliedAny = true;
        } else if (wantSubOn && textTracks.length > 0) {
            var targetS = -1;
            if (effectiveSubLang) {
                targetS = matchTrackIndexByLanguage(textTracks, effectiveSubLang, extractTrackLangCode);
            }
            if (targetS === -1 && pref.subIdx !== undefined && pref.subIdx >= 0 && pref.subIdx < textTracks.length) {
                targetS = pref.subIdx;
            }
            if (targetS >= 0) {
                matchedEmbeddedSub = true;
                if (!subtitlesEnabled || targetS !== textIdx) {
                    selectSubtitleTrackByArrayIndex(targetS, true);
                }
            }
            appliedAny = true;
        }
        if (!wantSubOff && !matchedEmbeddedSub && !currentExternalSubActive &&
            (currentPlayingItem.isVod || currentPlayingItem.isEpisode) &&
            typeof maybeAutoFetchOnlineSubtitleForPlayback === 'function') {
            maybeAutoFetchOnlineSubtitleForPlayback(currentPlayingItem, effectiveSubLang);
        }
        if (appliedAny && (audioTracks.length > 1 || textTracks.length > 0 || wantSubOff)) {
            hasAppliedSavedTrackPrefs = true;
        }
    }

    function normalizeAspectCycleModesPref(rawMode) {
        var m = String(rawMode || '').trim().toLowerCase();
        if (m === 'basic' || m === 'ratios' || m === 'sizes' || m === 'all') {
            return m;
        }
        return 'all';
    }
    function applyAspectCycleModesSelection(rawMode, silent) {
        var modePref = normalizeAspectCycleModesPref(rawMode);
        aspectCycleModesPref = modePref;
        safeSetStorage('cfg_aspect_cycle_modes', aspectCycleModesPref);
        if (!silent && typeof showToast === 'function') {
            var modeLabel = modePref === 'basic'
                ? 'Classic Only (Fit, Fill, Zoom)'
                : (modePref === 'ratios'
                    ? 'Aspect Ratios (4:3, 14:9, 21:9)'
                    : (modePref === 'sizes' ? 'Fit + Small Sizes (85%, 75%, 60%)' : 'All Modes (4:3, 14:9, 21:9, 85%, 75%, 60%)'));
            showToast('📐 Fit / Aspect Presets: ' + modeLabel);
        }
        return aspectCycleModesPref;
    }
    function normalizeDpadLiveActionPref(rawMode) {
        return String(rawMode || '').trim().toLowerCase() === 'show_info' ? 'show_info' : 'switch_channel';
    }
    function applyDpadLiveActionSelection(rawMode, silent) {
        var modePref = normalizeDpadLiveActionPref(rawMode);
        dpadLiveActionPref = modePref;
        safeSetStorage('cfg_dpad_live_action', dpadLiveActionPref);
        if (!silent && typeof showToast === 'function') {
            var modeLabel = modePref === 'show_info'
                ? 'Show Channel Info Only (CH+/CH- to Switch)'
                : 'Switch Channel (Default)';
            showToast('📺 D-Pad Up/Down: ' + modeLabel);
        }
        return dpadLiveActionPref;
    }
    function resolveLiveTvDpadVerticalAction(opts) {
        var o = opts || {};
        // Dedicated Channel Up/Down and Media Next/Prev ALWAYS switch channels
        if (o.isChUp || o.isMediaNext) {
            return 'channel_up';
        }
        if (o.isChDown || o.isMediaPrev) {
            return 'channel_down';
        }
        if (o.isUp || o.isDown) {
            var pref = normalizeDpadLiveActionPref(
                o.pref !== undefined
                    ? o.pref
                    : (typeof dpadLiveActionPref !== 'undefined' ? dpadLiveActionPref : (typeof localStorage !== 'undefined' && localStorage ? localStorage.getItem('cfg_dpad_live_action') : 'switch_channel'))
            );
            if (pref === 'show_info') {
                return 'show_info';
            }
            return o.isUp ? 'channel_up' : 'channel_down';
        }
        return 'none';
    }
    function shouldSkipAvPlayOsdTelemetryIpc(opts) {
        var o = opts || {};
        if (o.prepareInFlight || o.zapPending || o.bufferingActive) { return true; }
        if (!o.osdVisible && !o.statsHudOpen) { return true; }
        var minGapMs = o.isLive4k ? 2500 : 900;
        if (o.lastIpcAt > 0 && o.nowMs > 0 && (o.nowMs - o.lastIpcAt) < minGapMs) { return true; }
        return false;
    }
    function isAvPlayOsdTelemetryIpcBlockedNow(nowMs, lastIpcAt) {
        return shouldSkipAvPlayOsdTelemetryIpc({
            prepareInFlight: Boolean(typeof avplayPrepareInFlight !== 'undefined' && avplayPrepareInFlight),
            zapPending: Boolean(typeof zapTimeout !== 'undefined' && zapTimeout),
            bufferingActive: Boolean(typeof avplayBufferingActive !== 'undefined' && avplayBufferingActive),
            osdVisible: Boolean(osdBar && osdBar.classList && osdBar.classList.contains('visible')),
            statsHudOpen: Boolean(typeof statsHudOpen !== 'undefined' && statsHudOpen),
            isLive4k: Boolean(!isPlayingVod && !isPlayingCatchup && currentPlayingItem && typeof isLikely4kContent === 'function' && isLikely4kContent(currentPlayingItem, currentPlaybackRawUrl || '')),
            lastIpcAt: Number(lastIpcAt || 0),
            nowMs: Number(nowMs || 0)
        });
    }
    try {
        window.__vortixOsdGuard = { shouldSkipAvPlayOsdTelemetryIpc: shouldSkipAvPlayOsdTelemetryIpc };
    } catch (eExposeOsdGuard) {}
    function getAspectRatioCycleSequence(cyclePref) {
        var pref = normalizeAspectCycleModesPref(
            cyclePref !== undefined
                ? cyclePref
                : (typeof aspectCycleModesPref !== 'undefined' ? aspectCycleModesPref : (typeof localStorage !== 'undefined' && localStorage ? localStorage.getItem('cfg_aspect_cycle_modes') : 'all'))
        );
        if (pref === 'basic') {
            return [
                'PLAYER_DISPLAY_MODE_LETTER_BOX',
                'PLAYER_DISPLAY_MODE_FULL_SCREEN',
                'PLAYER_DISPLAY_MODE_ZOOM'
            ];
        }
        if (pref === 'ratios') {
            return [
                'PLAYER_DISPLAY_MODE_LETTER_BOX',
                'PLAYER_DISPLAY_MODE_FULL_SCREEN',
                'PLAYER_DISPLAY_MODE_ZOOM',
                'VORTIX_ASPECT_4_3',
                'VORTIX_ASPECT_14_9',
                'VORTIX_ASPECT_21_9'
            ];
        }
        if (pref === 'sizes') {
            return [
                'PLAYER_DISPLAY_MODE_LETTER_BOX',
                'PLAYER_DISPLAY_MODE_FULL_SCREEN',
                'PLAYER_DISPLAY_MODE_ZOOM',
                'VORTIX_ASPECT_SMALL_85',
                'VORTIX_ASPECT_SMALL_75',
                'VORTIX_ASPECT_SMALL_60'
            ];
        }
        return [
            'PLAYER_DISPLAY_MODE_LETTER_BOX',
            'PLAYER_DISPLAY_MODE_FULL_SCREEN',
            'PLAYER_DISPLAY_MODE_ZOOM',
            'VORTIX_ASPECT_4_3',
            'VORTIX_ASPECT_14_9',
            'VORTIX_ASPECT_21_9',
            'VORTIX_ASPECT_SMALL_85',
            'VORTIX_ASPECT_SMALL_75',
            'VORTIX_ASPECT_SMALL_60'
        ];
    }
    function resolveAspectFrameRect(aspectMode, screenW, screenH) {
        var mode = String(aspectMode || '');
        var sw = Number(screenW) > 0 ? Number(screenW) : 1920;
        var sh = Number(screenH) > 0 ? Number(screenH) : 1080;
        var sx = sw / 1920;
        var sy = sh / 1080;
        var spec = null;
        if (mode === 'VORTIX_ASPECT_4_3') {
            spec = { x: 240, y: 0, width: 1440, height: 1080 };
        } else if (mode === 'VORTIX_ASPECT_14_9') {
            spec = { x: 120, y: 0, width: 1680, height: 1080 };
        } else if (mode === 'VORTIX_ASPECT_21_9') {
            spec = { x: 0, y: 128, width: 1920, height: 824 };
        } else if (mode === 'VORTIX_ASPECT_SMALL_85') {
            spec = { x: 144, y: 80, width: 1632, height: 920 };
        } else if (mode === 'VORTIX_ASPECT_SMALL_75') {
            spec = { x: 240, y: 136, width: 1440, height: 808 };
        } else if (mode === 'VORTIX_ASPECT_SMALL_60') {
            spec = { x: 384, y: 216, width: 1152, height: 648 };
        }
        if (!spec) {
            return null;
        }
        var alignFn = (typeof alignRectCoordToStep === 'function')
            ? alignRectCoordToStep
            : function(v, step) { var s = step > 1 ? step : 1; return Math.round(Math.round(v) / s) * s; };
        var rw = Math.max(128, alignFn(spec.width * sx, 16));
        var rh = Math.max(72, alignFn(spec.height * sy, 8));
        var rx = Math.max(0, alignFn(((sw - rw) / 2), 8));
        var ry = Math.max(0, alignFn(((sh - rh) / 2), 4));
        return { x: rx, y: ry, width: rw, height: rh, mode: 'aspect_framed' };
    }
    function getAspectRatioDisplayLabel(mode) {
        if (mode === 'PLAYER_DISPLAY_MODE_FULL_SCREEN') {
            return '16:9 Stretch';
        }
        if (mode === 'PLAYER_DISPLAY_MODE_ZOOM') {
            return 'Zoom / Crop';
        }
        if (mode === 'VORTIX_ASPECT_4_3') {
            return '4:3 Classic';
        }
        if (mode === 'VORTIX_ASPECT_14_9') {
            return '14:9 Broadcast';
        }
        if (mode === 'VORTIX_ASPECT_21_9') {
            return '21:9 Cinema';
        }
        if (mode === 'VORTIX_ASPECT_SMALL_85') {
            return 'Small (85%)';
        }
        if (mode === 'VORTIX_ASPECT_SMALL_75') {
            return 'Small (75%)';
        }
        if (mode === 'VORTIX_ASPECT_SMALL_60') {
            return 'Mini (60%)';
        }
        return 'Original Aspect';
    }
    function getAspectRatioOsdShortLabel(mode) {
        if (mode === 'PLAYER_DISPLAY_MODE_FULL_SCREEN') {
            return (typeof tr === 'function') ? tr('osd_aspect_fill', null, 'Fill') : 'Fill';
        }
        if (mode === 'PLAYER_DISPLAY_MODE_ZOOM') {
            return 'Zoom';
        }
        if (mode === 'VORTIX_ASPECT_4_3') { return '4:3'; }
        if (mode === 'VORTIX_ASPECT_14_9') { return '14:9'; }
        if (mode === 'VORTIX_ASPECT_21_9') { return '21:9'; }
        if (mode === 'VORTIX_ASPECT_SMALL_85') { return '85%'; }
        if (mode === 'VORTIX_ASPECT_SMALL_75') { return '75%'; }
        if (mode === 'VORTIX_ASPECT_SMALL_60') { return '60%'; }
        return (typeof tr === 'function') ? tr('osd_aspect_fit', null, 'Fit') : 'Fit';
    }
    function resolveShakaVideoZoomPlan(aspectMode, videoWidth, videoHeight, isMiniPip) {
        if (isMiniPip) {
            return { stretch: false, zoom: false, overscan: false, scale: 1 };
        }
        var mode = String(aspectMode || 'PLAYER_DISPLAY_MODE_LETTER_BOX');
        if (mode === 'PLAYER_DISPLAY_MODE_FULL_SCREEN') {
            return { stretch: true, zoom: false, overscan: false, scale: 1 };
        }
        if (mode === 'PLAYER_DISPLAY_MODE_ZOOM') {
            var w = Number(videoWidth) || 0;
            var h = Number(videoHeight) || 0;
            var ar = (w > 0 && h > 0) ? (w / h) : 0;
            // True non-16:9 streams (4:3, 5:4, 21:9/2.39:1) crop cleanly via object-fit: cover.
            // 16:9 streams (1.65..1.90) or unknown metadata often carry baked-in black bars,
            // so apply a 1.33x centered overscan crop to remove hardcoded letterbox/pillarbox bars.
            var needsOverscan = !(ar > 0 && (ar < 1.65 || ar > 1.90));
            return {
                stretch: false,
                zoom: true,
                overscan: needsOverscan,
                scale: needsOverscan ? 1.33 : 1
            };
        }
        if (mode === 'VORTIX_ASPECT_4_3') {
            return { stretch: false, zoom: false, overscan: false, scale: 1, presetClass: 'aspect-4-3' };
        }
        if (mode === 'VORTIX_ASPECT_14_9') {
            return { stretch: false, zoom: false, overscan: false, scale: 1, presetClass: 'aspect-14-9' };
        }
        if (mode === 'VORTIX_ASPECT_21_9') {
            return { stretch: false, zoom: false, overscan: false, scale: 1, presetClass: 'aspect-21-9' };
        }
        if (mode === 'VORTIX_ASPECT_SMALL_85') {
            return { stretch: false, zoom: false, overscan: false, scale: 0.85, presetClass: 'aspect-small-85' };
        }
        if (mode === 'VORTIX_ASPECT_SMALL_75') {
            return { stretch: false, zoom: false, overscan: false, scale: 0.75, presetClass: 'aspect-small-75' };
        }
        if (mode === 'VORTIX_ASPECT_SMALL_60') {
            return { stretch: false, zoom: false, overscan: false, scale: 0.60, presetClass: 'aspect-small-60' };
        }
        return { stretch: false, zoom: false, overscan: false, scale: 1 };
    }
    function syncShakaAspectClasses() {
        if (!shakaVideoEl || !shakaVideoEl.classList) {
            return;
        }
        var isMiniPip = Boolean(
            shakaVideoEl.classList.contains('guide-mini-pip') ||
            shakaVideoEl.classList.contains('epg-mini-docked')
        );
        var zoomPlan = (typeof resolveShakaVideoZoomPlan === 'function')
            ? resolveShakaVideoZoomPlan(currentAspect, shakaVideoEl.videoWidth, shakaVideoEl.videoHeight, isMiniPip)
            : {
                stretch: !isMiniPip && currentAspect === 'PLAYER_DISPLAY_MODE_FULL_SCREEN',
                zoom: !isMiniPip && currentAspect === 'PLAYER_DISPLAY_MODE_ZOOM',
                overscan: !isMiniPip && currentAspect === 'PLAYER_DISPLAY_MODE_ZOOM',
                scale: (!isMiniPip && currentAspect === 'PLAYER_DISPLAY_MODE_ZOOM') ? 1.33 : 1
            };
        shakaVideoEl.classList.toggle('stretch', Boolean(zoomPlan.stretch));
        shakaVideoEl.classList.toggle('zoom', Boolean(zoomPlan.zoom));
        shakaVideoEl.classList.toggle('zoom-overscan', Boolean(zoomPlan.overscan));
        var activePreset = zoomPlan.presetClass || '';
        var presetClasses = [
            'aspect-4-3',
            'aspect-14-9',
            'aspect-21-9',
            'aspect-small-85',
            'aspect-small-75',
            'aspect-small-60'
        ];
        for (var pi = 0; pi < presetClasses.length; pi++) {
            var pCls = presetClasses[pi];
            shakaVideoEl.classList.toggle(pCls, Boolean(activePreset && activePreset === pCls));
        }
    }
    function applyCurrentAspectRatioToPlayers() {
        try {
            syncShakaAspectClasses();
            if (activePlaybackBackend !== 'shaka' && typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.setDisplayMethod === 'function') {
                if (typeof applyAvPlayDisplayRect === 'function') {
                    applyAvPlayDisplayRect(null, false, { forceDisplayMethod: true, forceRect: true, skipReopen: true });
                } else {
                    var targetRect = computeCurrentTargetAvPlayRect();
                    setAvPlayDisplayMethodSafely(targetRect);
                    if (typeof webapis.avplay.setDisplayRect === 'function') {
                        var avState = 'READY';
                        try {
                            if (typeof webapis.avplay.getState === 'function') {
                                avState = String(webapis.avplay.getState() || 'NONE').toUpperCase();
                            }
                        } catch (eAspState) {}
                        if (avState === 'IDLE' || avState === 'READY' || avState === 'PLAYING' || avState === 'PAUSED') {
                            try {
                                webapis.avplay.setDisplayRect(targetRect.x, targetRect.y, targetRect.width, targetRect.height);
                            } catch (eAspRect) {}
                        }
                    }
                }
            }
        } catch (ex) {}
    }
    function toggleAspectRatio() {
        var seq = getAspectRatioCycleSequence();
        var curIdx = seq.indexOf(currentAspect);
        currentAspect = seq[(curIdx >= 0 ? curIdx + 1 : 0) % seq.length];
        applyCurrentAspectRatioToPlayers();
        if (currentPlayingItem) {
            saveItemMediaPrefPatch(currentPlayingItem, { aspect: currentAspect });
            try {
                var aMap = safeGetJson('cfg_channel_aspect_map', {});
                aMap[String(currentPlayingItem.id || currentPlayingItem.name || '')] = currentAspect;
                safeSetStorage('cfg_channel_aspect_map', JSON.stringify(aMap));
            } catch (eAMap) {}
        } else {
            safeSetStorage('cfg_default_aspect', currentAspect);
        }
        var label = getAspectRatioDisplayLabel(currentAspect);
        if (typeof syncOsdQuickActions === 'function') {
            syncOsdQuickActions();
        }
        showOSD(formatOsdTitle(currentPlayingItem), label);
        showToast('📐 Aspect: ' + label + (currentPlayingItem ? ' (Saved)' : ''));
        if (typeof refreshStatsHudIfVisible === 'function') {
            refreshStatsHudIfVisible();
        }
    }
    function selectAudioTrackByArrayIndex(targetAudioIdx, isAutoRestore) {
        if (targetAudioIdx < 0 || targetAudioIdx >= audioTracks.length) {
            return;
        }
        audioIdx = targetAudioIdx;
        var chosen = audioTracks[audioIdx];
        var trackIndexNum = parseInt(chosen.index, 10);
        var trackDesc = parseTrackLabel(chosen, audioIdx + 1) + ' (' + (audioIdx + 1) + '/' + audioTracks.length + ')';
        try {
            if (activePlaybackBackend === 'shaka' && shakaInstance) {
                if (chosen._shakaTrack && typeof shakaInstance.selectAudioTrack === 'function') {
                    shakaInstance.selectAudioTrack(chosen._shakaTrack);
                } else if (chosen.language && typeof shakaInstance.selectAudioLanguage === 'function') {
                    shakaInstance.selectAudioLanguage(chosen.language);
                } else if (chosen._shakaVariant && typeof shakaInstance.selectVariantTrack === 'function') {
                    if (!isAutoRestore || !chosen._active) {
                        shakaInstance.selectVariantTrack(chosen._shakaVariant, !isAutoRestore);
                    }
                }
            } else if (typeof webapis !== 'undefined' && webapis.avplay) {
                webapis.avplay.setSelectTrack('AUDIO', trackIndexNum);
            }
            if (!isAutoRestore && currentPlayingItem) {
                saveItemMediaPrefPatch(currentPlayingItem, {
                    audIdx: audioIdx,
                    audLang: extractTrackLangCode(chosen)
                });
            }
            updateOsdStreamTelemetry();
            if (!isAutoRestore) {
                showOSD(formatOsdTitle(currentPlayingItem), 'Audio: ' + trackDesc);
                showToast('🔊 Audio: ' + trackDesc + ' (Saved)');
            }
        } catch (ex) {
            if (!isAutoRestore) {
                showOSD(formatOsdTitle(currentPlayingItem), 'Audio Switch Failed');
                showToast('🔊 Audio Switch Failed');
            }
        }
    }

    function selectSubtitleTrackByArrayIndex(targetSubIdx, isAutoRestore) {
        if (targetSubIdx < 0 || targetSubIdx >= textTracks.length) {
            textIdx = -1;
            subtitlesEnabled = false;
            currentExternalSubActive = false;
            stopExternalSubtitleTicker();
            clearSubtitleBox();
            try {
                if (activePlaybackBackend === 'shaka' && shakaInstance) {
                    if (typeof shakaInstance.setTextTrackVisibility === 'function') {
                        shakaInstance.setTextTrackVisibility(false);
                    }
                    if (typeof shakaInstance.selectTextTrack === 'function') {
                        try { shakaInstance.selectTextTrack(null); } catch (eSelNull) {}
                    }
                    if (shakaActiveTextDisplayer && typeof shakaActiveTextDisplayer.setTextVisibility === 'function') {
                        shakaActiveTextDisplayer.setTextVisibility(false);
                    } else {
                        unbindShakaCueListener();
                    }
                } else if (typeof webapis !== 'undefined' && webapis.avplay && webapis.avplay.setSilentSubtitle) {
                    webapis.avplay.setSilentSubtitle(true);
                }
            } catch (exOff) {}
            if (!isAutoRestore && currentPlayingItem) {
                saveItemMediaPrefPatch(currentPlayingItem, {
                    subOn: false,
                    subIdx: -1,
                    subLang: ''
                });
            }
            updateOsdStreamTelemetry();
            if (!isAutoRestore) {
                showOSD(formatOsdTitle(currentPlayingItem), 'Subtitles Off');
                showToast('💬 Subtitles Off (Saved)');
            }
            return;
        }
        textIdx = targetSubIdx;
        var chosen = textTracks[textIdx];
        if (chosen && chosen._isExternal) {
            subtitlesEnabled = true;
            currentExternalSubActive = true;
            clearSubtitleBox();
            try {
                if (activePlaybackBackend === 'shaka' && shakaInstance) {
                    if (typeof shakaInstance.setTextTrackVisibility === 'function') {
                        shakaInstance.setTextTrackVisibility(false);
                    }
                    if (typeof shakaInstance.selectTextTrack === 'function') {
                        try { shakaInstance.selectTextTrack(null); } catch (eSelExtNull) {}
                    }
                    if (shakaActiveTextDisplayer && typeof shakaActiveTextDisplayer.setTextVisibility === 'function') {
                        shakaActiveTextDisplayer.setTextVisibility(false);
                    } else {
                        unbindShakaCueListener();
                    }
                } else if (typeof webapis !== 'undefined' && webapis.avplay && webapis.avplay.setSilentSubtitle) {
                    webapis.avplay.setSilentSubtitle(true);
                }
            } catch (eExtSilence) {}
            startExternalSubtitleTicker();
            if (!isAutoRestore) {
                var extTitle = (externalSubtitleData && externalSubtitleData.name) ? externalSubtitleData.name : 'External Subtitle';
                showOSD(formatOsdTitle(currentPlayingItem), 'Subtitle: ' + extTitle);
                showToast('💬 Subtitle: ' + extTitle);
            }
            return;
        }
        currentExternalSubActive = false;
        stopExternalSubtitleTicker();
        var subIndexNum = parseInt(chosen.index, 10);
        var subDesc = parseTrackLabel(chosen, textIdx + 1) + ' (' + (textIdx + 1) + '/' + textTracks.length + ')';
        subtitlesEnabled = true;
        clearSubtitleBox();
        try {
            if (activePlaybackBackend === 'shaka' && shakaInstance) {
                if (shakaActiveTextDisplayer && typeof shakaActiveTextDisplayer.resetCues === 'function') {
                    shakaActiveTextDisplayer.resetCues();
                }
                if (chosen._shakaTextTrack && typeof shakaInstance.selectTextTrack === 'function') {
                    shakaInstance.selectTextTrack(chosen._shakaTextTrack);
                }
                if (typeof shakaInstance.setTextVisibility === 'function') {
                    shakaInstance.setTextVisibility(true);
                } else if (typeof shakaInstance.setTextTrackVisibility === 'function') {
                    shakaInstance.setTextTrackVisibility(true);
                }
                setTimeout(bindActiveShakaSubtitleTrack, 50);
            } else if (typeof webapis !== 'undefined' && webapis.avplay) {
                if (webapis.avplay.setSilentSubtitle) {
                    webapis.avplay.setSilentSubtitle(false);
                }
                webapis.avplay.setSelectTrack('TEXT', subIndexNum);
                try {
                    if (webapis.avplay.setSubtitlePosition) {
                        webapis.avplay.setSubtitlePosition(subtitleDelayMs);
                    }
                } catch (ePos) {}
            }
            if (!isAutoRestore && currentPlayingItem) {
                saveItemMediaPrefPatch(currentPlayingItem, {
                    subOn: true,
                    subIdx: textIdx,
                    subLang: extractTrackLangCode(chosen)
                });
            }
            updateOsdStreamTelemetry();
            if (!isAutoRestore) {
                showOSD(formatOsdTitle(currentPlayingItem), 'Subtitle: ' + subDesc);
                showToast('💬 Subtitle: ' + subDesc + ' (Saved)');
            }
        } catch (ex) {
            if (!isAutoRestore) {
                showOSD(formatOsdTitle(currentPlayingItem), 'Subtitle Switch Failed');
                showToast('Subtitle Switch Failed');
            }
        }
    }

    function getPrePlaybackProbeKey(item) {
        if (!item) {
            return '';
        }
        if (item.isSeries) {
            if (item.seriesId !== undefined && item.seriesId !== null && String(item.seriesId) !== '') {
                return 'ser_' + String(item.seriesId);
            }
            return item.id !== undefined ? ('ser_' + String(item.id)) : '';
        }
        if (item.isVod || item.isEpisode) {
            return item.id !== undefined ? ('vod_' + String(item.id)) : '';
        }
        return '';
    }

    function resolveTracksModalTargetItem() {
        if (!uiVisible) {
            return currentPlayingItem || null;
        }
        if (typeof vodDetailsModalOpen !== 'undefined' && vodDetailsModalOpen && typeof vodDetailsItem !== 'undefined' && vodDetailsItem) {
            return vodDetailsItem;
        }
        if (isPosterGridActive() && lockedPreviewItem) {
            return lockedPreviewItem;
        }
        return currentItems[itemIdx] || currentPlayingItem || null;
    }

    function resolveProbeableMediaUrlForItem(item) {
        var key = getPrePlaybackProbeKey(item);
        if (!key || !item) {
            return Promise.resolve(null);
        }
        if (previewResolvedUrlCache[key]) {
            return Promise.resolve(previewResolvedUrlCache[key]);
        }
        if (item.isSeries && !item.isSeason && !item.isEpisode) {
            if (!api || typeof api.fetchSeriesSeasons !== 'function') {
                return Promise.resolve(null);
            }
            return api.fetchSeriesSeasons(item).then(function(seasons) {
                if (!Array.isArray(seasons) || seasons.length === 0) {
                    return null;
                }
                var firstSeason = seasons[0];
                var eps = (firstSeason && Array.isArray(firstSeason.episodes)) ? firstSeason.episodes : [];
                if (eps.length === 0) {
                    return null;
                }
                var epItem = buildEpisodeItemFromSeason(firstSeason, eps[0], 0);
                return api.resolveStream(epItem, false).then(function(u) {
                    var cleanU = String(u || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
                    if (!cleanU || !/^https?:\/\//i.test(cleanU)) {
                        return null;
                    }
                    var out = {
                        url: cleanU,
                        isSeriesSample: true,
                        sampleLabel: 'S' + (epItem.seasonId || '1') + 'E' + (epItem.seriesNum || '1'),
                        xtreamProbeInfo: epItem._xtreamProbeInfo || (eps[0] && eps[0]._xtreamProbeInfo) || null
                    };
                    previewResolvedUrlCache[key] = out;
                    var rKeys = Object.keys(previewResolvedUrlCache);
                    if (rKeys.length > 50) {
                        delete previewResolvedUrlCache[rKeys[0]];
                    }
                    return out;
                });
            }).catch(function() {
                return null;
            });
        }
        if (!api || typeof api.resolveStream !== 'function') {
            return Promise.resolve(null);
        }
        return api.resolveStream(item, false).then(function(u) {
            var cleanU = String(u || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim();
            if (!cleanU || !/^https?:\/\//i.test(cleanU)) {
                return null;
            }
            var out = {
                url: cleanU,
                isSeriesSample: false,
                sampleLabel: '',
                xtreamProbeInfo: item._xtreamProbeInfo || null
            };
            previewResolvedUrlCache[key] = out;
            var rKeys = Object.keys(previewResolvedUrlCache);
            if (rKeys.length > 50) {
                delete previewResolvedUrlCache[rKeys[0]];
            }
            return out;
        }).catch(function() {
            return null;
        });
    }

    function extractXtreamFfprobeTracks(rawInfo) {
        var out = { audio: [], subtitles: [] };
        if (!rawInfo || typeof rawInfo !== 'object') {
            return out;
        }
        function pushAudioObj(aObj) {
            if (!aObj || typeof aObj !== 'object') {
                return;
            }
            var tags = (aObj.tags && typeof aObj.tags === 'object') ? aObj.tags : {};
            var lang = String(tags.language || aObj.language || aObj.lang || '').trim();
            var name = String(tags.title || aObj.title || aObj.name || '').trim();
            var codec = String(aObj.codec_name || aObj.codec || '').trim().toUpperCase();
            var ch = Number(aObj.channels) || 0;
            if (lang || name || codec || ch > 0) {
                var row = { lang: lang, name: name, codec: codec };
                if (ch > 0) {
                    row.channels = ch;
                }
                out.audio.push(row);
            }
        }
        function pushSubObj(sObj) {
            if (!sObj || typeof sObj !== 'object') {
                return;
            }
            var tags = (sObj.tags && typeof sObj.tags === 'object') ? sObj.tags : {};
            var disp = (sObj.disposition && typeof sObj.disposition === 'object') ? sObj.disposition : {};
            var lang = String(tags.language || sObj.language || sObj.lang || '').trim();
            var name = String(tags.title || sObj.title || sObj.name || '').trim();
            var codec = String(sObj.codec_name || sObj.codec || '').trim().toUpperCase();
            var forced = Boolean(disp.forced || sObj.forced || /forced/i.test(name));
            if (lang || name || codec) {
                out.subtitles.push({ lang: lang, name: name, codec: codec, forced: forced, _kind: 'sub' });
            }
        }
        if (Array.isArray(rawInfo.audio)) {
            for (var ai = 0; ai < rawInfo.audio.length; ai++) {
                pushAudioObj(rawInfo.audio[ai]);
            }
        } else if (rawInfo.audio && typeof rawInfo.audio === 'object') {
            pushAudioObj(rawInfo.audio);
        }
        var subSrc = rawInfo.subtitles || rawInfo.subtitle;
        if (Array.isArray(subSrc)) {
            for (var si = 0; si < subSrc.length; si++) {
                pushSubObj(subSrc[si]);
            }
        } else if (subSrc && typeof subSrc === 'object') {
            pushSubObj(subSrc);
        }
        return out;
    }

    function probeItemTracksPrePlayback(item, opts) {
        var key = getPrePlaybackProbeKey(item);
        if (!key || !item || item.isSeason || !api || !api.proxyUrl) {
            return Promise.resolve(null);
        }
        var cached = previewTrackProbeCache[key];
        if (cached && !(opts && opts.force)) {
            if (cached.status === 'ready') {
                return Promise.resolve(cached);
            }
            if (cached.status === 'error' && (Date.now() - (cached.ts || 0)) < 60000) {
                return Promise.resolve(cached);
            }
        }
        if (previewTrackProbeInFlight[key]) {
            return previewTrackProbeInFlight[key];
        }
        var p = resolveProbeableMediaUrlForItem(item).then(function(resolved) {
            if (!resolved || !resolved.url) {
                var unavail = {
                    status: 'error',
                    url: '',
                    format: '',
                    audio: [],
                    subtitles: [],
                    isSeriesSample: false,
                    sampleLabel: '',
                    ts: Date.now()
                };
                previewTrackProbeCache[key] = unavail;
                return unavail;
            }
            var mediaUrl = resolved.url;
            if (probedTrackMetaByUrl[mediaUrl]) {
                var cachedMeta = probedTrackMetaByUrl[mediaUrl];
                var readyCached = {
                    status: 'ready',
                    url: mediaUrl,
                    format: cachedMeta.format || '',
                    audio: Array.isArray(cachedMeta.audio) ? cachedMeta.audio : [],
                    subtitles: Array.isArray(cachedMeta.subtitles) ? cachedMeta.subtitles : [],
                    isSeriesSample: Boolean(resolved.isSeriesSample),
                    sampleLabel: resolved.sampleLabel || '',
                    ts: Date.now()
                };
                previewTrackProbeCache[key] = readyCached;
                return readyCached;
            }
            var effHdrs = resolveEffectivePortalHeaders(getActiveProfile(), item);
            var probeEndpoint = appendProxyHeaderQuery(api.proxyUrl + '/track-meta?url=' + encodeURIComponent(mediaUrl), effHdrs);
            return proxyFetch(probeEndpoint, { method: 'GET' }).then(function(res) {
                return (res && res.ok) ? res.json() : null;
            }).then(function(data) {
                var okData = Boolean(data && data.ok);
                var finAudio = (okData && Array.isArray(data.audio)) ? data.audio : [];
                var finSubs = (okData && Array.isArray(data.subtitles)) ? data.subtitles : [];
                var fallbackInfo = resolved.xtreamProbeInfo || item._xtreamProbeInfo || null;
                if (fallbackInfo && (finAudio.length === 0 || finSubs.length === 0)) {
                    var ffFallback = extractXtreamFfprobeTracks(fallbackInfo);
                    if (finAudio.length === 0 && ffFallback.audio.length > 0) {
                        finAudio = ffFallback.audio;
                    }
                    if (finSubs.length === 0 && ffFallback.subtitles.length > 0) {
                        finSubs = ffFallback.subtitles;
                    }
                    if (finAudio.length > 0 || finSubs.length > 0) {
                        okData = true;
                    }
                }
                if (okData) {
                    probedTrackMetaByUrl[mediaUrl] = {
                        ok: true,
                        format: (data && data.format) || '',
                        audio: finAudio,
                        subtitles: finSubs
                    };
                    var mKeys = Object.keys(probedTrackMetaByUrl);
                    if (mKeys.length > 40) {
                        delete probedTrackMetaByUrl[mKeys[0]];
                    }
                }
                var entry = {
                    status: okData ? 'ready' : 'error',
                    url: mediaUrl,
                    format: (data && data.format) || '',
                    audio: finAudio,
                    subtitles: finSubs,
                    isSeriesSample: Boolean(resolved.isSeriesSample),
                    sampleLabel: resolved.sampleLabel || '',
                    ts: Date.now()
                };
                previewTrackProbeCache[key] = entry;
                var pKeys = Object.keys(previewTrackProbeCache);
                if (pKeys.length > 50) {
                    delete previewTrackProbeCache[pKeys[0]];
                }
                return entry;
            });
        }).catch(function() {
            var errEntry = {
                status: 'error',
                url: '',
                format: '',
                audio: [],
                subtitles: [],
                isSeriesSample: false,
                sampleLabel: '',
                ts: Date.now()
            };
            previewTrackProbeCache[key] = errEntry;
            return errEntry;
        }).then(function(result) {
            delete previewTrackProbeInFlight[key];
            var curPreview = isPosterGridNavActive() ? lockedPreviewItem : currentItems[itemIdx];
            if (uiVisible && curPreview && getPrePlaybackProbeKey(curPreview) === key) {
                updatePreviewPanel(false, true);
            }
            if (tracksModalOpen && tracksModalTargetItem && getPrePlaybackProbeKey(tracksModalTargetItem) === key && tracksModalMode !== 'quality') {
                openTracksModal((typeof tracksModalTab !== 'undefined' && tracksModalTab) ? tracksModalTab : tracksModalMode, { preserveFocus: true });
            }
            return result;
        });
        previewTrackProbeInFlight[key] = p;
        return p;
    }

    function schedulePreviewTrackProbe(item, immediate) {
        if (previewProbeDebounceTimer) {
            clearTimeout(previewProbeDebounceTimer);
            previewProbeDebounceTimer = null;
        }
        if (!item || item.isSeason || (!item.isVod && !item.isSeries && !item.isEpisode)) {
            return;
        }
        if (!immediate && typeof document !== 'undefined' && document.body && document.body.classList &&
            document.body.classList.contains('guide-pip-active') && !isPlayingVod && !isPlayingCatchup) {
            return;
        }
        var key = getPrePlaybackProbeKey(item);
        if (!key) {
            return;
        }
        var cachedSched = previewTrackProbeCache[key];
        if (cachedSched && (cachedSched.status === 'ready' || (cachedSched.status === 'error' && (Date.now() - (cachedSched.ts || 0)) < 60000))) {
            return;
        }
        previewProbeDebounceTimer = setTimeout(function() {
            previewProbeDebounceTimer = null;
            var curPreview = isPosterGridNavActive() ? lockedPreviewItem : currentItems[itemIdx];
            if (!curPreview || getPrePlaybackProbeKey(curPreview) !== key) {
                return;
            }
            probeItemTracksPrePlayback(item, { force: false });
        }, immediate ? 80 : 450);
    }

    function isTrackRowSelectable(entry) {
        return Boolean(entry && entry.kind !== 'header' && entry.kind !== 'info');
    }

    function hasAnySelectableTrackRow(items) {
        if (!Array.isArray(items)) { return false; }
        for (var i = 0; i < items.length; i++) {
            if (isTrackRowSelectable(items[i])) { return true; }
        }
        return false;
    }

    function findFirstSelectableTrackRowIndex(items) {
        if (!Array.isArray(items) || items.length === 0) {
            return 0;
        }
        for (var i = 0; i < items.length; i++) {
            if (isTrackRowSelectable(items[i])) {
                return i;
            }
        }
        return 0;
    }

    function findLastSelectableTrackRowIndex(items) {
        if (!Array.isArray(items) || items.length === 0) {
            return 0;
        }
        for (var i = items.length - 1; i >= 0; i--) {
            if (isTrackRowSelectable(items[i])) {
                return i;
            }
        }
        return Math.max(0, items.length - 1);
    }

    function stepSelectableTrackRowIndex(items, startIdx, delta) {
        if (!Array.isArray(items) || items.length === 0) {
            return -1;
        }
        var dir = delta >= 0 ? 1 : -1;
        var idx = startIdx + dir;
        while (idx >= 0 && idx < items.length) {
            if (isTrackRowSelectable(items[idx])) {
                return idx;
            }
            idx += dir;
        }
        return -1;
    }

    function getTracksSearchControlEls() {
        return [
            document.getElementById('inp-sub-search'),
            document.getElementById('sel-sub-search-lang'),
            document.getElementById('btn-sub-search')
        ];
    }

    function getTracksAudioSyncControlEls() {
        return [
            document.getElementById('btn-audio-sync-minus'),
            document.getElementById('btn-audio-sync-plus'),
            document.getElementById('btn-audio-sync-reset')
        ];
    }

    function syncTracksFocusVisuals() {
        var tabAudio = document.getElementById('tracks-tab-audio');
        var tabSub = document.getElementById('tracks-tab-sub');
        var tabStyle = document.getElementById('tracks-tab-style');
        var tabEls = [tabAudio, tabSub, tabStyle];
        for (var t = 0; t < tabEls.length; t++) {
            if (!tabEls[t]) { continue; }
            var tabKey = tracksTabOrder[t];
            tabEls[t].classList.toggle('active', tracksModalTab === tabKey);
            tabEls[t].classList.toggle('focused', tracksModalMode !== 'quality' && tracksFocusZone === 'tabs' && tracksModalTab === tabKey);
        }
        if (tracksModalEl && tracksModalEl.classList) {
            tracksModalEl.classList.remove('tracks-tab-audio', 'tracks-tab-sub', 'tracks-tab-style');
            if (tracksModalMode !== 'quality') {
                tracksModalEl.classList.add('tracks-tab-' + tracksModalTab);
            }
        }
        var searchEls = getTracksSearchControlEls();
        for (var s = 0; s < searchEls.length; s++) {
            if (searchEls[s] && searchEls[s].classList) {
                searchEls[s].classList.toggle('focused', tracksModalMode !== 'quality' && tracksModalTab === 'sub' && tracksFocusZone === 'search' && tracksSearchCol === s);
            }
        }
        var syncEls = getTracksAudioSyncControlEls();
        for (var a = 0; a < syncEls.length; a++) {
            if (syncEls[a] && syncEls[a].classList) {
                syncEls[a].classList.toggle('focused', tracksModalMode !== 'quality' && tracksModalTab === 'audio' && tracksFocusZone === 'sync' && tracksAudioSyncCol === a);
            }
        }
        if (tracksListEl && tracksListEl.classList) {
            tracksListEl.classList.toggle('tracks-list-unfocused', tracksModalMode !== 'quality' && tracksFocusZone !== 'list');
        }
    }

    function switchTracksModalTab(nextTab, focusZoneAfter) {
        var cleanTab = (nextTab === 'sub' || nextTab === 'style') ? nextTab : 'audio';
        tracksModalTab = cleanTab;
        tracksModalMode = cleanTab;
        tracksFocusZone = focusZoneAfter || 'tabs';
        openTracksModal(cleanTab, { preserveFocus: Boolean(focusZoneAfter) });
    }

    function openTracksModal(preferredSection, opts) {
        var activeOrSelectedItem = resolveTracksModalTargetItem();
        if (!activeOrSelectedItem) {
            showToast('Play or select a channel, movie, or episode first');
            return;
        }
        var prevTargetId = tracksModalTargetItem ? String(tracksModalTargetItem.id || '') : '';
        if (prevTargetId && String(activeOrSelectedItem.id || '') !== prevTargetId) {
            tracksOnlineSearchResults = [];
        }
        tracksModalTargetItem = activeOrSelectedItem;
        var isTargetPlayingNow = Boolean(
            currentPlayingItem &&
            activeOrSelectedItem &&
            String(currentPlayingItem.id) === String(activeOrSelectedItem.id) &&
            activePlaybackBackend !== 'none'
        );
        var modalMode = preferredSection === 'quality' ? 'quality' : (preferredSection === 'sub' ? 'sub' : (preferredSection === 'style' ? 'style' : 'audio'));
        var tracksModalHintEl = document.getElementById('tracks-modal-hint');
        if (modalMode === 'quality') {
            if (!shouldShowDashQualityToolButton() && !(activePlaybackBackend === 'shaka' && shakaVariantHeights.length > 0)) {
                showToast('Play a stream or select an HLS/DASH channel to inspect Quality');
                return;
            }
            refreshTrackLists();
            var qualItems = [];
            var isAutoAbr = shakaManualHeightPref <= 0;
            if (activePlaybackBackend === 'avplay' && !isDashPlaylistItem(activeOrSelectedItem)) {
                var avInfoSnap = (typeof collectLiveStreamTelemetry === 'function') ? collectLiveStreamTelemetry() : null;
                var isAvHls = Boolean(
                    (typeof isHlsManifestUrlLike === 'function' && isHlsManifestUrlLike(currentPlaybackRawUrl || (activeOrSelectedItem && activeOrSelectedItem.cmd) || '')) ||
                    (activeOrSelectedItem && (activeOrSelectedItem.manifestType === 'hls' || activeOrSelectedItem.mimeType === 'application/vnd.apple.mpegurl')) ||
                    (typeof getActiveHlsMasterVariants === 'function' && getActiveHlsMasterVariants().length > 0)
                );
                var avVariants = (typeof getActiveHlsMasterVariants === 'function') ? getActiveHlsMasterVariants() : [];
                if (isAvHls && avVariants.length === 0 && typeof fetchActiveHlsVariantsForStream === 'function') {
                    fetchActiveHlsVariantsForStream(currentPlaybackRawUrl || (activeOrSelectedItem && activeOrSelectedItem.cmd) || '', activeOrSelectedItem, function(loadedVars) {
                        if (loadedVars && loadedVars.length > 0 && tracksModalOpen && tracksModalMode === 'quality') {
                            openTracksModal('quality', { preserveFocus: true });
                        }
                    });
                }
                if (isAvHls && avVariants.length > 0) {
                    var curAvManualH = (typeof avplayManualHeightPref === 'number' && avplayManualHeightPref > 0) ? avplayManualHeightPref : 0;
                    var isAvAutoAbr = curAvManualH <= 0;
                    var curActiveResLbl = (avInfoSnap && avInfoSnap.resolution && avInfoSnap.resolution !== '—') ? (' • ' + avInfoSnap.resolution.split('x')[1] + 'p') : '';
                    qualItems.push({
                        id: 'qual_av_auto',
                        kind: 'avplay_quality',
                        height: 0,
                        variantUrl: '',
                        checked: isAvAutoAbr,
                        label: 'Auto (Adaptive Bitrate)' + curActiveResLbl,
                        meta: isAvAutoAbr ? 'ACTIVE' : 'ABR'
                    });
                    for (var avVi = 0; avVi < avVariants.length; avVi++) {
                        var avV = avVariants[avVi];
                        var avH = Number(avV.height) || 0;
                        if (avH <= 0) continue;
                        var isAvLocked = (!isAvAutoAbr && curAvManualH === avH);
                        var avQBadge = avH >= 2160 ? '4K UHD' : (avH >= 1080 ? 'FHD' : (avH >= 720 ? 'HD' : 'SD'));
                        var avBwNum = Number(avV.bandwidth || avV.peakBandwidth || 0);
                        var avMbps = avBwNum >= 150000 ? ((avBwNum / 1000000).toFixed(1) + ' Mbps') : avQBadge;
                        qualItems.push({
                            id: 'qual_av_' + avH,
                            kind: 'avplay_quality',
                            height: avH,
                            variantUrl: String(avV.url || ''),
                            checked: isAvLocked,
                            label: avH + 'p ' + avQBadge,
                            meta: isAvLocked ? (avMbps + ' • LOCKED') : avMbps
                        });
                    }
                } else {
                    qualItems.push({
                        id: 'qual_avplay_info',
                        kind: 'info',
                        label: 'Native AVPlay Hardware Stream',
                        meta: [avInfoSnap && avInfoSnap.resolution, avInfoSnap && avInfoSnap.bitrate].filter(Boolean).join(' • ') || 'HARDWARE',
                        checked: true
                    });
                }
                if (activeOrSelectedItem && Array.isArray(activeOrSelectedItem.cmds) && activeOrSelectedItem.cmds.length > 1) {
                    var curAvLink = ((activeOrSelectedItem._cmdIdx || 0) % activeOrSelectedItem.cmds.length) + 1;
                    qualItems.push({
                        id: 'switch_backup_link',
                        kind: 'backup_link',
                        label: 'Switch Quality / Backup Link',
                        meta: curAvLink + '/' + activeOrSelectedItem.cmds.length
                    });
                }
                qualItems.push({
                    id: 'qual_open_stats',
                    kind: 'stats_hud',
                    label: 'Toggle Live Telemetry HUD',
                    meta: 'HUD'
                });
                tracksModalMode = 'quality';
                tracksFocusZone = 'list';
                tracksModalItems = qualItems;
                tracksModalIdx = findFirstSelectableTrackRowIndex(qualItems);
                tracksModalOpen = true;
                if (tracksModalTitleEl) tracksModalTitleEl.textContent = 'Quality & Stream Info';
                if (tracksModalSubtitleEl) tracksModalSubtitleEl.textContent = formatOsdTitle(activeOrSelectedItem) + ' • Hardware AVPlay';
                if (tracksModalHintEl) tracksModalHintEl.textContent = 'UP/DOWN: Select • OK: Apply • BACK: Close';
                if (tracksModalEl) {
                    tracksModalEl.classList.add('quality-only-mode');
                    tracksModalEl.classList.add('visible');
                }
                if (tracksListEl) tracksListEl._forceRebuild = true;
                syncTracksFocusVisuals();
                renderTracksModalList();
                updateContextualHelpBar();
                return;
            }
            qualItems.push({
                id: 'qual_auto',
                kind: 'quality',
                height: 0,
                checked: isAutoAbr,
                label: 'Auto (Adaptive Bitrate)' + (shakaLastActiveHeight > 0 ? (' • ' + shakaLastActiveHeight + 'p') : ''),
                meta: isAutoAbr ? 'ACTIVE' : 'ABR'
            });
            var bwByHeight = {};
            if (activePlaybackBackend === 'shaka' && shakaInstance && typeof shakaInstance.getVariantTracks === 'function') {
                try {
                    var shVars = shakaInstance.getVariantTracks() || [];
                    for (var svIdx = 0; svIdx < shVars.length; svIdx++) {
                        var svRow = shVars[svIdx];
                        if (svRow && svRow.height && Number(svRow.height) > 0) {
                            var shH = Number(svRow.height);
                            var shBw = Number(svRow.bandwidth) || 0;
                            if (!bwByHeight[shH] || shBw > bwByHeight[shH]) {
                                bwByHeight[shH] = shBw;
                            }
                        }
                    }
                } catch (eVarBw) {}
            }
            var hasLiveVariants = (activePlaybackBackend === 'shaka' && shakaVariantHeights.length > 0);
            var heightChoices = hasLiveVariants ? shakaVariantHeights.slice() : [2160, 1080, 720, 576, 480, 360];
            if (!isAutoAbr && heightChoices.indexOf(shakaManualHeightPref) === -1) {
                heightChoices.push(shakaManualHeightPref);
                heightChoices.sort(function(a, b) { return b - a; });
            }
            var selectedQualIdx = 0;
            for (var qh = 0; qh < heightChoices.length; qh++) {
                var hOpt = heightChoices[qh];
                var isLockedH = (!isAutoAbr && shakaManualHeightPref === hOpt);
                var qBadge = hOpt >= 2160 ? '4K UHD' : (hOpt >= 1080 ? 'FHD' : (hOpt >= 720 ? 'HD' : 'SD'));
                var mbpsTxt = bwByHeight[hOpt] ? ((bwByHeight[hOpt] / 1000000).toFixed(1) + ' Mbps') : qBadge;
                if (isLockedH) {
                    selectedQualIdx = qualItems.length;
                }
                qualItems.push({
                    id: 'qual_' + hOpt,
                    kind: 'quality',
                    height: hOpt,
                    checked: isLockedH,
                    label: hOpt + 'p ' + qBadge,
                    meta: isLockedH ? (mbpsTxt + ' • LOCKED') : mbpsTxt
                });
            }
            if (activeOrSelectedItem && Array.isArray(activeOrSelectedItem.cmds) && activeOrSelectedItem.cmds.length > 1) {
                var curShLink = ((activeOrSelectedItem._cmdIdx || 0) % activeOrSelectedItem.cmds.length) + 1;
                qualItems.push({
                    id: 'switch_backup_link',
                    kind: 'backup_link',
                    label: 'Switch Quality / Backup Link',
                    meta: curShLink + '/' + activeOrSelectedItem.cmds.length
                });
            }
            qualItems.push({
                id: 'qual_open_stats',
                kind: 'stats_hud',
                label: 'Toggle Live Telemetry HUD',
                meta: 'HUD'
            });
            tracksModalMode = 'quality';
            tracksFocusZone = 'list';
            tracksModalItems = qualItems;
            tracksModalIdx = selectedQualIdx;
            tracksModalOpen = true;
            if (tracksModalTitleEl) {
                tracksModalTitleEl.textContent = 'Quality & Resolution';
            }
            if (tracksModalSubtitleEl) {
                tracksModalSubtitleEl.textContent = formatOsdTitle(activeOrSelectedItem) + ' • ' + (shakaManualHeightPref > 0 ? ('Locked: ' + shakaManualHeightPref + 'p') : ('Auto ABR' + (shakaLastActiveHeight > 0 ? (' (' + shakaLastActiveHeight + 'p)') : '')));
            }
            if (tracksModalHintEl) {
                tracksModalHintEl.textContent = 'UP/DOWN: Select Resolution • OK: Apply • BACK: Close';
            }
            if (tracksModalEl) {
                tracksModalEl.classList.add('quality-only-mode');
                tracksModalEl.classList.add('visible');
            }
            if (tracksListEl) {
                tracksListEl._forceRebuild = true;
            }
            syncTracksFocusVisuals();
            renderTracksModalList();
            updateContextualHelpBar();
            return;
        }

        var items = [];
        var savedPrefForModal = getItemMediaPrefs(activeOrSelectedItem);
        var activeAudioCount = 0;
        var activeSubCount = 0;
        var probeSampleSuffix = '';
        function buildDisambiguatedTrackLabels(trackList, isSubList) {
            var baseLabels = [];
            var countsByLabel = {};
            for (var idx = 0; idx < trackList.length; idx++) {
                var tItem = trackList[idx];
                if (tItem && isSubList && !tItem.type && !tItem._kind) {
                    tItem._kind = 'sub';
                }
                var bLbl = parseTrackLabel(tItem, idx + 1);
                baseLabels.push(bLbl);
                countsByLabel[bLbl] = (countsByLabel[bLbl] || 0) + 1;
            }
            var seenByLabel = {};
            var finalLabels = [];
            for (var j = 0; j < baseLabels.length; j++) {
                var lbl = baseLabels[j];
                if (countsByLabel[lbl] > 1) {
                    seenByLabel[lbl] = (seenByLabel[lbl] || 0) + 1;
                    var dupNum = seenByLabel[lbl];
                    var parenPos = lbl.indexOf(' (');
                    if (parenPos !== -1) {
                        finalLabels.push(lbl.slice(0, parenPos) + ' #' + dupNum + lbl.slice(parenPos));
                    } else {
                        finalLabels.push(lbl + ' #' + dupNum);
                    }
                } else {
                    finalLabels.push(lbl);
                }
            }
            return finalLabels;
        }

        var liveAudTracks = [];
        var liveSubTracks = [];
        var probedAud = [];
        var probedSub = [];
        var isProbingNow = false;
        var probeEntry = null;
        if (isTargetPlayingNow) {
            refreshTrackLists();
            syncInitialActiveTracks();
            liveAudTracks = audioTracks.slice();
            liveSubTracks = textTracks.slice();
            activeAudioCount = liveAudTracks.length;
            activeSubCount = liveSubTracks.length;
        } else {
            var probeKey = getPrePlaybackProbeKey(activeOrSelectedItem);
            probeEntry = probeKey ? previewTrackProbeCache[probeKey] : null;
            isProbingNow = Boolean(probeKey && previewTrackProbeInFlight[probeKey]);
            var isRecentProbeError = Boolean(probeEntry && probeEntry.status === 'error' && (Date.now() - (probeEntry.ts || 0)) < 60000);
            if (probeKey && (!probeEntry || (probeEntry.status !== 'ready' && !isRecentProbeError)) && !isProbingNow && !activeOrSelectedItem.isSeason) {
                probeItemTracksPrePlayback(activeOrSelectedItem, { force: false });
                isProbingNow = Boolean(previewTrackProbeInFlight[probeKey]);
            }
            probedAud = (probeEntry && Array.isArray(probeEntry.audio)) ? probeEntry.audio : [];
            probedSub = (probeEntry && Array.isArray(probeEntry.subtitles)) ? probeEntry.subtitles : [];
            activeAudioCount = probedAud.length;
            activeSubCount = probedSub.length;
            if (probeEntry && probeEntry.isSeriesSample && probeEntry.sampleLabel) {
                probeSampleSuffix = ' (Sample: ' + probeEntry.sampleLabel + ')';
            }
        }
        applySubtitleAppearance();
        syncAudioDelayUi();

        if (modalMode === 'audio') {
            items.push({ id: 'hdr_audio', kind: 'header', label: tr('tracks_hdr_audio', null, 'Audio Tracks') });
            if (isTargetPlayingNow) {
                if (liveAudTracks.length === 0) {
                    items.push({ id: 'aud_default', kind: 'audio', trackArrIdx: -1, checked: true, label: 'Default Stream Track', meta: 'ACTIVE' });
                } else {
                    var liveAudLabels = buildDisambiguatedTrackLabels(liveAudTracks, false);
                    for (var a = 0; a < liveAudTracks.length; a++) {
                        var isActAud = (a === audioIdx);
                        items.push({
                            id: 'aud_' + a,
                            kind: 'audio',
                            trackArrIdx: a,
                            _trackObj: liveAudTracks[a],
                            checked: isActAud,
                            label: liveAudLabels[a],
                            meta: isActAud ? 'ACTIVE' : ''
                        });
                    }
                }
            } else {
                var preSelAudIdx = (savedPrefForModal && typeof savedPrefForModal.audIdx === 'number') ? savedPrefForModal.audIdx : -1;
                var preSelAudLang = (savedPrefForModal && savedPrefForModal.audLang) ? String(savedPrefForModal.audLang).toLowerCase() : '';
                if (preSelAudIdx < 0 && preSelAudLang && probedAud.length > 0) {
                    preSelAudIdx = matchTrackIndexByLanguage(probedAud, preSelAudLang, extractTrackLangCode);
                }
                if (isProbingNow && (!probeEntry || probeEntry.status !== 'ready')) {
                    items.push({ id: 'probe_loading', kind: 'info', label: 'Scanning audio tracks from stream header...', meta: 'PROBING' });
                } else if (probedAud.length === 0) {
                    items.push({ id: 'aud_pre_default', kind: 'info', label: 'Audio tracks load when playback starts', meta: 'AUTO' });
                }
                var preAudLabels = buildDisambiguatedTrackLabels(probedAud, false);
                for (var pa = 0; pa < probedAud.length; pa++) {
                    var isPreAud = (pa === preSelAudIdx);
                    items.push({
                        id: 'aud_' + pa,
                        kind: 'audio',
                        trackArrIdx: pa,
                        _trackObj: probedAud[pa],
                        checked: isPreAud,
                        label: preAudLabels[pa],
                        meta: isPreAud ? 'PRE-SELECTED' : ''
                    });
                }
            }
            if (activeOrSelectedItem && Array.isArray(activeOrSelectedItem.cmds) && activeOrSelectedItem.cmds.length > 1) {
                var curLinkAud = ((activeOrSelectedItem._cmdIdx || 0) % activeOrSelectedItem.cmds.length) + 1;
                items.push({ id: 'hdr_audio_link', kind: 'header', label: 'Stream Source' });
                items.push({
                    id: 'switch_backup_link',
                    kind: 'backup_link',
                    label: tr('tracks_row_backup', null, 'Backup Stream Server Link'),
                    meta: curLinkAud + ' / ' + activeOrSelectedItem.cmds.length
                });
            }
        } else if (modalMode === 'sub') {
            var hasOnlineSubs = Array.isArray(tracksOnlineSearchResults) && tracksOnlineSearchResults.length > 0;
            if (isTargetPlayingNow) {
                var subOffActive = (!subtitlesEnabled || textIdx === -1) && !currentExternalSubActive;
                items.push({
                    id: 'sub_off',
                    kind: 'sub',
                    trackArrIdx: -1,
                    checked: subOffActive,
                    label: tr('tracks_sub_off', null, 'Off (No Subtitles)'),
                    meta: subOffActive ? 'ACTIVE' : ''
                });
            } else {
                var preSubOff = Boolean(savedPrefForModal && savedPrefForModal.subOn === false);
                var preSelSubIdx = (savedPrefForModal && savedPrefForModal.subOn !== false && typeof savedPrefForModal.subIdx === 'number') ? savedPrefForModal.subIdx : -1;
                var preSelSubLang = (savedPrefForModal && savedPrefForModal.subOn !== false && savedPrefForModal.subLang) ? String(savedPrefForModal.subLang).toLowerCase() : '';
                if (preSelSubIdx < 0 && preSelSubLang && probedSub.length > 0) {
                    preSelSubIdx = matchTrackIndexByLanguage(probedSub, preSelSubLang, extractTrackLangCode);
                }
                var isOffPreSelected = preSubOff || (!savedPrefForModal);
                items.push({
                    id: 'sub_off',
                    kind: 'sub',
                    trackArrIdx: -1,
                    checked: isOffPreSelected,
                    label: tr('tracks_sub_off', null, 'Off (No Subtitles)'),
                    meta: preSubOff ? 'PRE-SELECTED' : ''
                });
            }
            if (externalSubtitleData && Array.isArray(externalSubtitleData.cues) && externalSubtitleData.cues.length > 0) {
                items.push({
                    id: 'clear_ext_sub',
                    kind: 'clear_ext_sub',
                    label: 'Remove Loaded Subtitle (' + externalSubtitleData.name + ')',
                    meta: 'REMOVE'
                });
            }
            if (hasOnlineSubs) {
                items.push({ id: 'online_sub_hdr', kind: 'header', label: 'Online Subtitles (' + tracksOnlineSearchResults.length + ')' });
                for (var os = 0; os < tracksOnlineSearchResults.length; os++) {
                    items.push(tracksOnlineSearchResults[os]);
                }
            }
            items.push({ id: 'hdr_sub', kind: 'header', label: tr('tracks_hdr_sub', null, 'Stream Subtitles') });
            if (isTargetPlayingNow) {
                var liveSubLabels = buildDisambiguatedTrackLabels(liveSubTracks, true);
                for (var t = 0; t < liveSubTracks.length; t++) {
                    var isActSub = (subtitlesEnabled && !currentExternalSubActive && t === textIdx);
                    items.push({
                        id: 'sub_' + t,
                        kind: 'sub',
                        trackArrIdx: t,
                        _trackObj: liveSubTracks[t],
                        checked: isActSub,
                        label: liveSubLabels[t],
                        meta: isActSub ? 'ACTIVE' : ''
                    });
                }
            } else {
                if (isProbingNow && (!probeEntry || probeEntry.status !== 'ready')) {
                    items.push({ id: 'probe_loading_sub', kind: 'info', label: 'Scanning subtitle tracks...', meta: 'PROBING' });
                }
                var preSubLabels = buildDisambiguatedTrackLabels(probedSub, true);
                for (var pt = 0; pt < probedSub.length; pt++) {
                    var isPreSub = (!preSubOff && savedPrefForModal && savedPrefForModal.subOn === true && pt === preSelSubIdx);
                    items.push({
                        id: 'sub_' + pt,
                        kind: 'sub',
                        trackArrIdx: pt,
                        _trackObj: probedSub[pt],
                        checked: isPreSub,
                        label: preSubLabels[pt],
                        meta: isPreSub ? 'PRE-SELECTED' : ''
                    });
                }
            }
        } else {
            var curBoxMeta = computeSubtitleBoxStyleClasses({ bg: subtitleBg, pos: subtitlePos, bgOpacity: subtitleBgOpacity });
            var curColorMeta = SUBTITLE_COLOR_META[subtitleColor] || SUBTITLE_COLOR_META.white;
            var curFontMeta = SUBTITLE_FONT_META[subtitleFont] || SUBTITLE_FONT_META.sans;
            var curEdgeMeta = SUBTITLE_EDGE_META[subtitleEdge] || SUBTITLE_EDGE_META.shadow;
            items.push({ id: 'hdr_style_sub', kind: 'header', label: tr('tracks_hdr_style', null, 'Subtitle Appearance & Timing') });
            items.push({
                id: 'sub_color_row',
                kind: 'sub_color',
                label: tr('tracks_row_color', null, 'Text Color'),
                meta: curColorMeta.label.toUpperCase()
            });
            items.push({
                id: 'sub_size_row',
                kind: 'sub_size',
                label: tr('tracks_row_size', null, 'Text Size'),
                meta: subtitleSize.toUpperCase()
            });
            items.push({
                id: 'sub_font_toggle',
                kind: 'sub_font',
                label: 'Font Style',
                meta: curFontMeta.label.toUpperCase()
            });
            items.push({
                id: 'sub_bg_toggle',
                kind: 'sub_bg',
                label: tr('tracks_row_bg', null, 'Box Background'),
                meta: subtitleBgOpacity + '%'
            });
            items.push({
                id: 'sub_edge_toggle',
                kind: 'sub_edge',
                label: 'Edge & Shadow',
                meta: curEdgeMeta.label.toUpperCase()
            });
            items.push({
                id: 'sub_pos_toggle',
                kind: 'sub_pos',
                label: tr('tracks_row_pos', null, 'Vertical Position'),
                meta: curBoxMeta.posLabel
            });
            items.push({
                id: 'sub_delay_adjust',
                kind: 'delay_adjust',
                label: tr('tracks_row_delay', null, 'Subtitle Sync Offset'),
                meta: formatSubtitleDelayLabel(subtitleDelayMs)
            });
            items.push({ id: 'hdr_style_pic', kind: 'header', label: tr('tracks_hdr_picture', null, 'Picture & Playback') });
            items.push({
                id: 'aspect_toggle',
                kind: 'aspect',
                label: tr('tracks_row_aspect', null, 'Aspect Ratio'),
                meta: getAspectRatioDisplayLabel(currentAspect)
            });
            if (isTargetPlayingNow && (isPlayingVod || isPlayingCatchup)) {
                items.push({
                    id: 'speed_toggle',
                    kind: 'speed',
                    label: tr('tracks_row_speed', null, 'Playback Speed'),
                    meta: currentPlaybackSpeed + 'x'
                });
                var bmSec = activeOrSelectedItem ? getVodBookmarkSec(activeOrSelectedItem.id) : 0;
                items.push({
                    id: 'vod_bookmark',
                    kind: 'bookmark',
                    label: tr('tracks_row_bookmark', null, 'Scene Bookmark'),
                    meta: bmSec > 0 ? formatTimeHMS(bmSec) : 'SAVE NOW'
                });
            }
            if (activeOrSelectedItem && Array.isArray(activeOrSelectedItem.cmds) && activeOrSelectedItem.cmds.length > 1) {
                var curLinkNum = ((activeOrSelectedItem._cmdIdx || 0) % activeOrSelectedItem.cmds.length) + 1;
                items.push({
                    id: 'switch_backup_link',
                    kind: 'backup_link',
                    label: tr('tracks_row_backup', null, 'Stream Server Link'),
                    meta: curLinkNum + '/' + activeOrSelectedItem.cmds.length
                });
            }
            if (savedPrefForModal) {
                items.push({
                    id: 'clear_ch_prefs',
                    kind: 'clear_ch_prefs',
                    label: tr('tracks_row_reset_mem', null, 'Reset Channel Track Memory'),
                    meta: 'CLEAR'
                });
            }
        }

        var prevZone = tracksFocusZone;
        var prevIdx = tracksModalIdx;
        var prevItemId = (Array.isArray(tracksModalItems) && tracksModalItems[prevIdx] && tracksModalItems[prevIdx].id) ? String(tracksModalItems[prevIdx].id) : '';
        tracksModalTab = modalMode;
        tracksModalMode = modalMode;
        tracksModalItems = items;
        if (!(opts && opts.preserveFocus)) {
            tracksFocusZone = 'list';
            tracksSearchCol = 2;
            tracksAudioSyncCol = 0;
            tracksModalIdx = findFirstSelectableTrackRowIndex(items);
            if (modalMode === 'sub') {
                for (var s = 0; s < items.length; s++) {
                    if (items[s].kind === 'sub' && items[s].checked) {
                        tracksModalIdx = s;
                        break;
                    }
                }
            } else if (modalMode === 'audio') {
                for (var au = 0; au < items.length; au++) {
                    if (items[au].kind === 'audio' && items[au].checked) {
                        tracksModalIdx = au;
                        break;
                    }
                }
                if (!hasAnySelectableTrackRow(items)) {
                    tracksFocusZone = 'sync';
                    tracksAudioSyncCol = 0;
                }
            }
        } else {
            tracksFocusZone = prevZone || 'list';
            var preservedById = -1;
            if (prevItemId) {
                for (var pi = 0; pi < items.length; pi++) {
                    if (items[pi] && String(items[pi].id || '') === prevItemId && isTrackRowSelectable(items[pi])) {
                        preservedById = pi;
                        break;
                    }
                }
            }
            tracksModalIdx = (preservedById !== -1) ? preservedById : Math.max(0, Math.min(Math.max(0, items.length - 1), prevIdx));
            if (!isTrackRowSelectable(items[tracksModalIdx])) {
                tracksModalIdx = findFirstSelectableTrackRowIndex(items);
            }
        }
        tracksModalOpen = true;
        if (tracksModalTitleEl) {
            tracksModalTitleEl.textContent = tr('tracks_title', null, 'Audio & Subtitles');
        }
        if (tracksModalSubtitleEl) {
            tracksModalSubtitleEl.textContent = formatOsdTitle(activeOrSelectedItem) + probeSampleSuffix + ' • ' + activeAudioCount + ' ' + tr('tracks_tab_audio', null, 'Audio') + ' / ' + activeSubCount + ' ' + tr('tracks_tab_sub', null, 'Subtitles') + (savedPrefForModal ? ' • Memory Active' : '');
        }
        if (tracksModalHintEl) {
            if (modalMode === 'sub') {
                tracksModalHintEl.textContent = tr('tracks_hint_sub', null, 'UP: Search Online • LEFT/RIGHT: Switch Tab / Search Bar • OK: Select • BACK: Close');
            } else if (modalMode === 'style') {
                tracksModalHintEl.textContent = tr('tracks_hint_style', null, 'UP/DOWN: Setting • LEFT/RIGHT: Adjust Value (OK Reset Sync) • BACK: Close');
            } else {
                tracksModalHintEl.textContent = tr('tracks_hint_audio', null, 'DOWN: Audio Sync (-50/+50ms) • LEFT/RIGHT: Switch Tab • OK: Select • BACK: Close');
            }
        }
        if (tracksModalEl) {
            tracksModalEl.classList.remove('quality-only-mode');
            tracksModalEl.classList.add('visible');
        }
        if (tracksListEl) {
            tracksListEl._forceRebuild = true;
        }
        if (typeof syncOnlineSubtitleSearchBar === 'function' && !(opts && opts.preserveFocus)) {
            syncOnlineSubtitleSearchBar(activeOrSelectedItem);
        }
        syncTracksFocusVisuals();
        renderTracksModalList();
        updateContextualHelpBar();
    }

    function closeTracksModal() {
        tracksModalOpen = false;
        tracksModalMode = 'audio';
        tracksFocusZone = 'list';
        var inpSub = document.getElementById('inp-sub-search');
        if (inpSub && document.activeElement === inpSub && typeof inpSub.blur === 'function') {
            inpSub.blur();
        }
        if (tracksModalEl) {
            tracksModalEl.classList.remove('quality-only-mode', 'tracks-tab-audio', 'tracks-tab-sub', 'tracks-tab-style');
            tracksModalEl.classList.remove('visible');
        }
        updateContextualHelpBar();
    }

    window._openTizenTracksModal = function(preferredSection) {
        if (tracksModalOpen) {
            var nextMode = preferredSection === 'quality' ? 'quality' : (preferredSection === 'sub' ? 'sub' : (preferredSection === 'style' ? 'style' : (preferredSection === 'audio' ? 'audio' : '')));
            if (nextMode && nextMode !== tracksModalMode) {
                openTracksModal(nextMode);
                return;
            }
            closeTracksModal();
            return;
        }
        openTracksModal(preferredSection);
    };

    function refreshTracksDelayLabels() {
        for (var i = 0; i < tracksModalItems.length; i++) {
            var it = tracksModalItems[i];
            if (it.id === 'sub_delay_adjust' || it.kind === 'delay_adjust') {
                it.meta = formatSubtitleDelayLabel(subtitleDelayMs);
            } else if (it.id === 'sub_delay_minus') {
                it.label = 'Subtitle Timing Offset: -250ms (Current: ' + formatSubtitleDelayLabel(subtitleDelayMs) + ')';
            } else if (it.id === 'sub_delay_plus') {
                it.label = 'Subtitle Timing Offset: +250ms (Current: ' + formatSubtitleDelayLabel(subtitleDelayMs) + ')';
            }
        }
        if (tracksListEl) {
            tracksListEl._forceRebuild = true;
        }
        renderTracksModalList();
    }

    function renderTracksModalList() {
        if (!tracksListEl) {
            return;
        }
        if (!tracksListEl._tracksClickBound) {
            tracksListEl._tracksClickBound = true;
            tracksListEl.addEventListener('click', function(ev) {
                var t = ev && ev.target ? ev.target : null;
                while (t && t !== tracksListEl && (!t.classList || !t.classList.contains('item'))) {
                    t = t.parentNode;
                }
                if (t && t !== tracksListEl && typeof t._rowIndex === 'number') {
                    var clickedRow = tracksModalItems[t._rowIndex];
                    if (isTrackRowSelectable(clickedRow)) {
                        tracksFocusZone = 'list';
                        tracksModalIdx = t._rowIndex;
                        syncTracksFocusVisuals();
                        renderTracksModalList();
                        activateSelectedTrackModalRow(1);
                    }
                }
            });
        }
        tracksListEl.innerHTML = '';
        var selEl = null;
        for (var i = 0; i < tracksModalItems.length; i++) {
            var entry = tracksModalItems[i];
            var rowEl = document.createElement('div');
            rowEl._rowIndex = i;
            var isHdr = entry.kind === 'header' || entry.kind === 'info';
            var isSel = (tracksFocusZone === 'list' || tracksModalMode === 'quality') && i === tracksModalIdx && !isHdr;
            rowEl.className = 'item' +
                (entry.kind === 'header' ? ' tracks-section-hdr' : '') +
                (entry.checked ? ' tracks-row-active' : '') +
                (isSel ? ' selected' : '');
            var mainSpan = document.createElement('span');
            mainSpan.className = 'tracks-row-main';
            if (entry.checked) {
                var chkSpan = document.createElement('span');
                chkSpan.className = 'tracks-row-check';
                chkSpan.textContent = '✓';
                mainSpan.appendChild(chkSpan);
            }
            mainSpan.appendChild(document.createTextNode(String(entry.label || '')));
            rowEl.appendChild(mainSpan);
            if (entry.meta) {
                var metaSpan = document.createElement('span');
                metaSpan.className = 'tracks-row-meta';
                metaSpan.textContent = String(entry.meta);
                rowEl.appendChild(metaSpan);
            }
            tracksListEl.appendChild(rowEl);
            if (isSel) {
                selEl = rowEl;
            }
        }
        if (selEl && typeof selEl.scrollIntoView === 'function') {
            try { selEl.scrollIntoView({ block: 'nearest' }); } catch (e) {}
        }
    }

    function activateSelectedTrackModalRow(dirStep) {
        var entry = tracksModalItems[tracksModalIdx];
        if (!entry || !isTrackRowSelectable(entry)) {
            return;
        }
        var targetModalItem = tracksModalTargetItem || currentPlayingItem || currentItems[itemIdx] || null;
        var isTargetPlayingNow = Boolean(
            currentPlayingItem &&
            targetModalItem &&
            String(currentPlayingItem.id) === String(targetModalItem.id) &&
            activePlaybackBackend !== 'none'
        );
        if (entry.kind === 'quality') {
            selectShakaVideoQuality(entry.height || 0);
            closeTracksModal();
            return;
        }
        if (entry.kind === 'avplay_quality') {
            if (typeof selectAvPlayHlsQuality === 'function') {
                selectAvPlayHlsQuality(entry.height || 0, entry.variantUrl || '');
            }
            closeTracksModal();
            return;
        }
        if (entry.kind === 'stats_hud') {
            closeTracksModal();
            if (typeof toggleStatsHud === 'function') {
                toggleStatsHud();
            }
            return;
        }
        if (entry.kind === 'online_sub') {
            if (typeof downloadAndApplyOnlineSubtitle === 'function') {
                downloadAndApplyOnlineSubtitle(entry);
            }
            return;
        }
        if (entry.kind === 'sub_color') {
            var colors = SUBTITLE_COLOR_ORDER.slice();
            var cIdx = colors.indexOf(subtitleColor);
            subtitleColor = colors[((cIdx < 0 ? 0 : cIdx) + (dirStep < 0 ? -1 : 1) + colors.length) % colors.length];
            safeSetStorage('cfg_sub_color', subtitleColor);
            applySubtitleAppearance();
            openTracksModal('style', { preserveFocus: true });
            return;
        }
        if (entry.kind === 'sub_size') {
            var sizes = ['small', 'normal', 'large', 'xl'];
            var szIdx = sizes.indexOf(subtitleSize);
            subtitleSize = sizes[((szIdx < 0 ? 1 : szIdx) + (dirStep < 0 ? -1 : 1) + sizes.length) % sizes.length];
            safeSetStorage('cfg_sub_size', subtitleSize);
            applySubtitleAppearance();
            openTracksModal('style', { preserveFocus: true });
            return;
        }
        if (entry.kind === 'sub_font') {
            cycleSubtitleFont(dirStep);
            openTracksModal('style', { preserveFocus: true });
            return;
        }
        if (entry.kind === 'sub_edge') {
            cycleSubtitleEdge(dirStep);
            openTracksModal('style', { preserveFocus: true });
            return;
        }
        if (entry.kind === 'aspect') {
            toggleAspectRatio();
            openTracksModal('style', { preserveFocus: true });
            return;
        }
        if (entry.kind === 'speed') {
            cyclePlaybackSpeed();
            openTracksModal('style', { preserveFocus: true });
            return;
        }
        if (entry.kind === 'bookmark') {
            saveOrJumpVodBookmark();
            closeTracksModal();
            return;
        }
        if (entry.kind === 'backup_link') {
            closeTracksModal();
            if (!currentPlayingItem && currentItems[itemIdx] && Array.isArray(currentItems[itemIdx].cmds) && currentItems[itemIdx].cmds.length > 1) {
                var selLinkItem = currentItems[itemIdx];
                selLinkItem._cmdIdx = ((selLinkItem._cmdIdx || 0) + 1) % selLinkItem.cmds.length;
                selLinkItem._keepCmdIdx = true;
                showToast('🔄 Switching to Server Link ' + (selLinkItem._cmdIdx + 1) + '/' + selLinkItem.cmds.length);
                playItem(selLinkItem);
                return;
            }
            if (currentPlayingItem && Array.isArray(currentPlayingItem.cmds) && currentPlayingItem.cmds.length > 1) {
                currentPlayingItem._cmdIdx = ((currentPlayingItem._cmdIdx || 0) + 1) % currentPlayingItem.cmds.length;
                var nextLinkNum = currentPlayingItem._cmdIdx + 1;
                showToast('🔄 Switching to Server Link ' + nextLinkNum + '/' + currentPlayingItem.cmds.length);
                var linkSession = ++playSessionId;
                stopPlayback();
                isPaused = false;
                currentPlaybackSpeed = 1;
                audioTracks = [];
                textTracks = [];
                audioIdx = 0;
                textIdx = -1;
                hasAppliedSavedTrackPrefs = false;
                retryCount = 0;
                playbackStartedAt = 0;
                hasActivePlaybackError = false;
                showOSD(formatOsdTitle(currentPlayingItem), 'CONNECTING LINK ' + nextLinkNum + '/' + currentPlayingItem.cmds.length + '...');
                api.resolveStream(currentPlayingItem, false).then(function(u) {
                    if (linkSession === playSessionId) {
                        playUrl(String(u || '').replace(/^(?:ffmpeg|ffrt\d*|auto|solution)\s+/i, '').trim(), currentPlayingItem, linkSession);
                    }
                }).catch(function(err) {
                    if (linkSession === playSessionId) {
                        handlePlaybackErrorOrRetry(currentPlayingItem, '', (err && err.message) || 'LINK_ERROR', linkSession);
                    }
                });
            }
            return;
        }
        if (entry.kind === 'clear_ext_sub') {
            clearReceivedExternalSubtitle(false);
            openTracksModal('sub', { preserveFocus: true });
            return;
        }
        if (entry.kind === 'clear_ch_prefs') {
            if (targetModalItem) {
                clearItemMediaPrefs(targetModalItem);
                showToast('✕ Cleared saved preferences for ' + targetModalItem.name);
            }
            closeTracksModal();
            return;
        }
        if (entry.kind === 'sub_bg') {
            cycleSubtitleBg(dirStep);
            openTracksModal('style', { preserveFocus: true });
            return;
        }
        if (entry.kind === 'sub_pos') {
            cycleSubtitlePos(dirStep);
            openTracksModal('style', { preserveFocus: true });
            return;
        }
        if (entry.kind === 'delay_adjust') {
            if (dirStep === -1 || dirStep === 1) {
                adjustSubtitleDelay(dirStep * 250);
            } else {
                adjustSubtitleDelay(-subtitleDelayMs);
            }
            refreshTracksDelayLabels();
            return;
        }
        if (entry.kind === 'delay') {
            adjustSubtitleDelay(entry.deltaMs);
            refreshTracksDelayLabels();
            return;
        }
        if (entry.kind === 'delay_reset') {
            adjustSubtitleDelay(-subtitleDelayMs);
            refreshTracksDelayLabels();
            return;
        }
        if (!isTargetPlayingNow && targetModalItem && (entry.kind === 'audio' || entry.kind === 'sub')) {
            if (entry.kind === 'audio' && entry.trackArrIdx >= 0) {
                var preAudLang = extractTrackLangCode(entry._trackObj);
                saveItemMediaPrefPatch(targetModalItem, {
                    audIdx: entry.trackArrIdx,
                    audLang: preAudLang
                });
                showToast('🔊 Audio pre-selected: ' + parseTrackLabel(entry._trackObj, entry.trackArrIdx + 1));
            } else if (entry.kind === 'sub') {
                if (entry.trackArrIdx < 0) {
                    saveItemMediaPrefPatch(targetModalItem, {
                        subOn: false,
                        subIdx: -1,
                        subLang: 'off'
                    });
                    showToast('💬 Subtitles pre-set: Off');
                } else {
                    var preSubLang = extractTrackLangCode(entry._trackObj);
                    saveItemMediaPrefPatch(targetModalItem, {
                        subOn: true,
                        subIdx: entry.trackArrIdx,
                        subLang: preSubLang
                    });
                    showToast('💬 Subtitle pre-selected: ' + parseTrackLabel(entry._trackObj, entry.trackArrIdx + 1));
                }
            }
            openTracksModal(tracksModalTab, { preserveFocus: true });
            return;
        }
        if (entry.kind === 'audio') {
            if (entry.trackArrIdx >= 0) {
                selectAudioTrackByArrayIndex(entry.trackArrIdx);
            } else {
                showToast('🔊 Only 1 Audio Track Available');
            }
        } else if (entry.kind === 'sub') {
            selectSubtitleTrackByArrayIndex(entry.trackArrIdx);
        }
        closeTracksModal();
    }

    (function bindTracksTabClickHandlers() {
        var tabMap = [
            ['tracks-tab-audio', 'audio'],
            ['tracks-tab-sub', 'sub'],
            ['tracks-tab-style', 'style']
        ];
        for (var i = 0; i < tabMap.length; i++) {
            (function(btnId, tabName) {
                var el = document.getElementById(btnId);
                if (el) {
                    el.onclick = function(ev) {
                        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                        switchTracksModalTab(tabName, 'tabs');
                    };
                }
            })(tabMap[i][0], tabMap[i][1]);
        }
    })();

    function filterAllowedLiveChannels(list) {
        if (!Array.isArray(list) || list.length === 0) {
            return [];
        }
        if (window._parentalUnlocked && showHiddenEntries) {
            return list;
        }
        var out = null;
        for (var i = 0; i < list.length; i++) {
            var ch = list[i];
            var disallow = !ch || ch.isVod || ch.isSeries || ch.isSeason ||
                (!window._parentalUnlocked && isAdultContentItem(ch)) ||
                (!showHiddenEntries && (isHiddenItem('live', ch.id) || (ch.genreId && isHiddenCategory('live', ch.genreId))));
            if (disallow) {
                if (!out) {
                    out = list.slice(0, i);
                }
            } else if (out) {
                out.push(ch);
            }
        }
        return out || list;
    }

    function getLiveZapList(options) {
        var useFavOnly = Boolean(options && options.favOnly) || (miniZapOpen && miniZapFavOnly && !(options && options.ignoreFavOnly));
        if (useFavOnly) {
            var resolvedFavChs = (typeof resolveFavoriteLiveChannels === 'function') ? resolveFavoriteLiveChannels() : [];
            return filterAllowedLiveChannels(resolvedFavChs);
        }
        var isLiveModeActive = modes[modeIdx] && modes[modeIdx].id === 'live' &&
            currentItems.length > 0 && currentItems[0] && !currentItems[0].isVod && !currentItems[0].isSeries && !currentItems[0].isSeason;
        if (isLiveModeActive) {
            return filterAllowedLiveChannels(currentItems);
        }
        if (currentPlayingItem && currentPlayingItem.genreId && genreChannelsMap[String(currentPlayingItem.genreId)] &&
            genreChannelsMap[String(currentPlayingItem.genreId)].length > 0) {
            return filterAllowedLiveChannels(genreChannelsMap[String(currentPlayingItem.genreId)]);
        }
        return filterAllowedLiveChannels(allChannels);
    }

    function computeZapDebounceMs(rapidStepCount) {
        var base = (typeof zapDelayMsPref === 'number' && isFinite(zapDelayMsPref)) ? zapDelayMsPref : 480;
        if (base <= 0) {
            return 0;
        }
        var steps = Math.max(1, Number(rapidStepCount) || 1);
        if (steps >= 3) {
            return base + 120;
        }
        if (steps === 2) {
            return base + 60;
        }
        return base;
    }

    function clearPendingLiveZapState() {
        if (zapTimeout) {
            clearTimeout(zapTimeout);
            zapTimeout = null;
        }
        pendingZapIdx = -1;
        pendingZapListRef = null;
        pendingZapTargetId = '';
        pendingZapTargetItem = null;
        pendingZapRapidCount = 0;
    }

    function commitPendingLiveZap() {
        if (!zapTimeout || !pendingZapTargetItem) {
            return false;
        }
        var targetCh = pendingZapTargetItem;
        var targetIdx = pendingZapIdx;
        var targetList = pendingZapListRef;
        clearPendingLiveZapState();
        if (targetList === currentItems && targetIdx >= 0 && targetIdx < currentItems.length) {
            itemIdx = targetIdx;
            if (uiVisible) {
                renderItems();
            }
        }
        playItem(targetCh);
        syncLiveChannelCursorOnZap(targetCh);
        return true;
    }

    function cancelPendingLiveZap() {
        if (!zapTimeout && !pendingZapTargetItem) {
            return false;
        }
        clearPendingLiveZapState();
        if (currentPlayingItem) {
            if (typeof syncOsdStationIdentity === 'function') {
                syncOsdStationIdentity(currentPlayingItem);
            }
            var curNow = '';
            var curNext = '';
            var curCached = shortEpgCache[String(currentPlayingItem.id)];
            if (curCached && Array.isArray(curCached.list) && curCached.list.length > 0) {
                var parsedCur = parseShortEpgNowNext(curCached.list);
                curNow = parsedCur.now;
                curNext = parsedCur.next;
            }
            showOSD(formatOsdTitle(currentPlayingItem), isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'VOD' : 'LIVE'), curNow || undefined, curNext || undefined);
        }
        return true;
    }

    function stepFullscreenLiveChannel(delta) {
        var zapList = getLiveZapList({ ignoreFavOnly: true });
        if (!zapList || zapList.length === 0) {
            return;
        }
        var nowTs = Date.now();
        if (zapTimeout && pendingZapLastStepTs > 0 && (nowTs - pendingZapLastStepTs) < 1400) {
            pendingZapRapidCount++;
        } else {
            pendingZapRapidCount = 1;
        }
        pendingZapLastStepTs = nowTs;

        var baseIdx = (zapList === currentItems) ? itemIdx : 0;
        if (zapTimeout && pendingZapListRef === zapList && pendingZapIdx >= 0 && pendingZapIdx < zapList.length) {
            baseIdx = pendingZapIdx;
        } else if (zapTimeout && pendingZapTargetId) {
            for (var pzi = 0; pzi < zapList.length; pzi++) {
                if (String(zapList[pzi].id) === pendingZapTargetId) {
                    baseIdx = pzi;
                    break;
                }
            }
        } else if (currentPlayingItem) {
            for (var i = 0; i < zapList.length; i++) {
                if (String(zapList[i].id) === String(currentPlayingItem.id)) {
                    baseIdx = i;
                    break;
                }
            }
        }
        var nextZapIdx = (baseIdx + delta + zapList.length) % zapList.length;
        pendingZapIdx = nextZapIdx;
        pendingZapListRef = zapList;
        var targetCh = zapList[nextZapIdx];
        if (!targetCh) {
            return;
        }
        pendingZapTargetId = String(targetCh.id);
        pendingZapTargetItem = targetCh;

        var zapNowTxt = '';
        var zapNextTxt = '';
        var cachedZapEpg = shortEpgCache[String(targetCh.id)];
        var zapEpgList = (cachedZapEpg && Array.isArray(cachedZapEpg.list) && cachedZapEpg.list.length > 0) ? cachedZapEpg.list : null;
        if (!zapEpgList && pendingZapRapidCount < 2 && api && typeof api.getLoadedXmltvCatalogSync === 'function') {
            var loadedXmlZap = api.getLoadedXmltvCatalogSync();
            if (loadedXmlZap) {
                var xmlZapList = lookupXmltvChannelPrograms(loadedXmlZap, targetCh);
                if (xmlZapList && xmlZapList.length > 0) {
                    zapEpgList = xmlZapList;
                }
            }
        }
        if (zapEpgList) {
            var parsedZap = parseShortEpgNowNext(zapEpgList);
            zapNowTxt = parsedZap.now;
            zapNextTxt = parsedZap.next;
        } else {
            zapNowTxt = tr('osd_loading_epg', null, 'Loading EPG...');
            zapNextTxt = '';
        }
        var surfStatus = tr('osd_surfing_status', null, 'SURFING \u2022 OK TO TUNE');
        showOSD(formatOsdTitle(targetCh), surfStatus, zapNowTxt, zapNextTxt, targetCh, {
            surfing: true,
            deferLogo: true
        });
        if (zapTimeout) {
            clearTimeout(zapTimeout);
        }
        var debounceMs = computeZapDebounceMs(pendingZapRapidCount);
        zapTimeout = setTimeout(function() {
            commitPendingLiveZap();
        }, debounceMs);
    }

    try {
        window.__vortixZapSurf = {
            computeDebounceMs: computeZapDebounceMs,
            step: stepFullscreenLiveChannel,
            commit: commitPendingLiveZap,
            cancel: cancelPendingLiveZap,
            getState: function() {
                return {
                    pending: Boolean(zapTimeout && pendingZapTargetItem),
                    targetId: pendingZapTargetId,
                    targetName: pendingZapTargetItem ? String(pendingZapTargetItem.name || '') : '',
                    rapidCount: pendingZapRapidCount
                };
            }
        };
    } catch (eExposeZapSurf) {}

    function updateMiniZapHeaderUI(zapList) {
        var list = Array.isArray(zapList) ? zapList : [];
        var curCat = (!miniZapFavOnly && list === currentItems) ? currentCats[catIdx] : null;
        if (miniZapTitleEl) {
            miniZapTitleEl.textContent = miniZapFavOnly ? '★ Favorite Channels' : (curCat ? curCat.title : 'Live Channels');
        }
        if (miniZapSubEl) {
            var prefix = miniZapFavOnly ? 'FAV • ' : 'LIVE • ';
            miniZapSubEl.textContent = list.length > 0 ? (prefix + (miniZapIdx + 1) + ' / ' + list.length) : (prefix + '0 / 0');
        }
    }

    function queueMiniZapVisibleEpg(zapList, focusIdx) {
        if (!Array.isArray(zapList) || zapList.length === 0 || !api || typeof api.fetchShortEpg !== 'function') {
            return;
        }
        if (miniZapEpgDebounceTimer) {
            clearTimeout(miniZapEpgDebounceTimer);
            miniZapEpgDebounceTimer = null;
        }
        miniZapEpgDebounceTimer = setTimeout(function() {
            miniZapEpgDebounceTimer = null;
            if (!miniZapOpen) {
                return;
            }
            var winHalf = 5;
            var start = Math.max(0, focusIdx - winHalf);
            var end = Math.min(zapList.length, start + 11);
            var pending = [];
            for (var i = start; i < end && pending.length < 4; i++) {
                var ch = zapList[i];
                if (!ch || !ch.id) {
                    continue;
                }
                var cached = shortEpgCache[String(ch.id)];
                if (cached && (Date.now() - cached.ts) < 300000) {
                    continue;
                }
                if (typeof getCachedOrXmltvShortEpgSync === 'function' && getCachedOrXmltvShortEpgSync(ch)) {
                    continue;
                }
                pending.push(api.fetchShortEpg(ch.id, true).catch(function() { return []; }));
            }
            if (pending.length > 0) {
                Promise.all(pending).then(function() {
                    if (miniZapOpen && miniZapListEl) {
                        miniZapListEl._forceRebuild = true;
                        renderMiniZapList();
                    }
                });
            }
        }, 220);
    }

    function openMiniZapDrawer() {
        var zapList = getLiveZapList();
        if ((!zapList || zapList.length === 0) && miniZapFavOnly) {
            miniZapFavOnly = false;
            zapList = getLiveZapList();
        }
        if (!miniZapDrawerEl || !zapList || zapList.length === 0) {
            setOverlayVisible(true);
            return;
        }
        miniZapOpen = true;
        miniZapIdx = (!miniZapFavOnly && zapList === currentItems) ? itemIdx : 0;
        if (currentPlayingItem) {
            for (var i = 0; i < zapList.length; i++) {
                if (String(zapList[i].id) === String(currentPlayingItem.id)) {
                    miniZapIdx = i;
                    if (!miniZapFavOnly && zapList === currentItems) {
                        itemIdx = i;
                    }
                    break;
                }
            }
        }
        if (miniZapListEl) {
            miniZapListEl._forceRebuild = true;
        }
        updateMiniZapHeaderUI(zapList);
        miniZapDrawerEl.classList.add('visible');
        renderMiniZapList();
        queueMiniZapVisibleEpg(zapList, miniZapIdx);
        updateContextualHelpBar();
    }

    function toggleMiniZapFavOnlyMode() {
        if (!miniZapOpen) {
            return;
        }
        miniZapFavOnly = !miniZapFavOnly;
        var zapList = getLiveZapList();
        miniZapIdx = 0;
        if (currentPlayingItem && zapList.length > 0) {
            for (var i = 0; i < zapList.length; i++) {
                if (String(zapList[i].id) === String(currentPlayingItem.id)) {
                    miniZapIdx = i;
                    break;
                }
            }
        }
        if (miniZapListEl) {
            miniZapListEl._forceRebuild = true;
        }
        renderMiniZapList();
        queueMiniZapVisibleEpg(zapList, miniZapIdx);
        showToast(miniZapFavOnly ? '★ Mini-Zap: Favorites Only' : '📺 Mini-Zap: Channel List');
    }

    function closeMiniZapDrawer() {
        miniZapOpen = false;
        if (miniZapDrawerEl) {
            miniZapDrawerEl.classList.remove('visible');
        }
        updateContextualHelpBar();
    }

    function renderMiniZapList() {
        if (!miniZapListEl) {
            return;
        }
        var zapList = getLiveZapList();
        if (miniZapIdx >= zapList.length) {
            miniZapIdx = Math.max(0, zapList.length - 1);
        }
        updateMiniZapHeaderUI(zapList);
        renderList(miniZapListEl, zapList, miniZapIdx, function(ch) {
            return ch.name;
        }, 8);
        syncContainerPlayingIndicators(miniZapListEl);
    }

    function cycleAudioTrack() {
        if (!currentPlayingItem) {
            showToast('🔊 Play a channel, movie, or episode first');
            return;
        }
        refreshTrackLists();
        if (audioTracks.length === 0) {
            showOSD(formatOsdTitle(currentPlayingItem), 'Audio: Default Track (1/1)');
            showToast('🔊 Only 1 Audio Track Available');
            return;
        }
        if (audioTracks.length === 1) {
            var singleLabel = parseTrackLabel(audioTracks[0], 1);
            showOSD(formatOsdTitle(currentPlayingItem), 'Audio: ' + singleLabel + ' (1/1)');
            showToast('🔊 Only 1 Audio Track: ' + singleLabel);
            return;
        }
        var nextIdx = (audioIdx + 1) % audioTracks.length;
        selectAudioTrackByArrayIndex(nextIdx);
    }

    function cycleSubtitles() {
        if (!currentPlayingItem) {
            showToast('💬 Play a channel, movie, or episode first');
            return;
        }
        refreshTrackLists();
        if (textTracks.length === 0) {
            clearSubtitleBox();
            showOSD(formatOsdTitle(currentPlayingItem), 'No Subtitles');
            showToast('💬 No Subtitles Available');
            return;
        }
        var nextSub = textIdx + 1;
        if (nextSub >= textTracks.length) {
            selectSubtitleTrackByArrayIndex(-1);
        } else {
            selectSubtitleTrackByArrayIndex(nextSub);
        }
    }
    var dualSecondaryTrackBound = null;
    var dualSecondaryCueHandler = null;
    function syncSecondaryDualSubtitleTrack() {
        try {
            if (dualSecondaryTrackBound && dualSecondaryCueHandler) {
                dualSecondaryTrackBound.removeEventListener('cuechange', dualSecondaryCueHandler);
                dualSecondaryTrackBound = null;
                dualSecondaryCueHandler = null;
            }
            if (!subtitleDualEnabled || !subtitlesEnabled || !shakaVideoEl || !shakaVideoEl.textTracks || shakaVideoEl.textTracks.length < 2) {
                if (typeof clearSecondarySubtitleBox === 'function') { clearSecondarySubtitleBox(); }
                return;
            }
            var targetLang = String(subtitleSecondaryLang || 'eng').toLowerCase().slice(0, 2);
            var chosenSec = null;
            for (var ti = 0; ti < shakaVideoEl.textTracks.length; ti++) {
                var tk = shakaVideoEl.textTracks[ti];
                if (!tk || tk === shakaCueTrackBound) { continue; }
                var tkLang = String(tk.language || tk.label || '').toLowerCase();
                if (tkLang && (tkLang.indexOf(targetLang) === 0 || tkLang.indexOf(subtitleSecondaryLang) !== -1)) {
                    chosenSec = tk;
                    break;
                }
            }
            if (!chosenSec) {
                if (typeof clearSecondarySubtitleBox === 'function') { clearSecondarySubtitleBox(); }
                return;
            }
            chosenSec.mode = 'hidden';
            dualSecondaryTrackBound = chosenSec;
            dualSecondaryCueHandler = function() {
                if (!subtitleDualEnabled || !subtitlesEnabled) {
                    if (typeof clearSecondarySubtitleBox === 'function') { clearSecondarySubtitleBox(); }
                    return;
                }
                var active = chosenSec.activeCues;
                if (!active || active.length === 0) {
                    if (typeof clearSecondarySubtitleBox === 'function') { clearSecondarySubtitleBox(); }
                    return;
                }
                var lines = [];
                for (var ci = 0; ci < active.length; ci++) {
                    if (active[ci] && active[ci].text) { lines.push(active[ci].text); }
                }
                if (typeof renderSecondarySubtitleCue === 'function') {
                    renderSecondarySubtitleCue(lines.join('\n'));
                }
            };
            chosenSec.addEventListener('cuechange', dualSecondaryCueHandler);
        } catch (eDualSub) {}
    }
    function formatUnixTimeHM(tsSec) {
        if (!tsSec) {
            return '--:--';
        }
        return (typeof formatDisplayClockHM === 'function') ? formatDisplayClockHM(Number(tsSec) * 1000) : '--:--';
    }
    function normalizeEpgEntries(rawList, channelObj) {
        var arr = Array.isArray(rawList) ? rawList : [];
        if (arr.length === 0) {
            return [];
        }
        var nowSec = Math.floor(Date.now() / 1000);
        var chDeltaSec = (typeof getChannelEpgOffsetDeltaSec === 'function') ? getChannelEpgOffsetDeltaSec(channelObj || epgModalChannel) : 0;
        var offsetSec = (cachedEpgOffsetSec || 0) + chDeltaSec;
        var nowBucket = Math.floor(nowSec / 30);
        if (arr._normEntries && arr._normOffset === offsetSec && arr._normBucket === nowBucket && arr._normLen === arr.length) {
            return arr._normEntries;
        }
        var normalized = [];
        for (var i = 0; i < arr.length; i++) {
            var p = arr[i];
            if (!p) {
                continue;
            }
            var rawStart = Number(p.raw_start_timestamp !== undefined ? p.raw_start_timestamp : (p.start_timestamp || 0));
            var rawStop = Number(p.raw_stop_timestamp !== undefined ? p.raw_stop_timestamp : (p.stop_timestamp || 0));
            var startTs = rawStart > 0 ? (rawStart + offsetSec) : 0;
            var stopTs = rawStop > 0 ? (rawStop + offsetSec) : 0;
            var startLabel = (offsetSec === 0 && p.t_time) ? p.t_time : formatUnixTimeHM(startTs);
            var stopLabel = (offsetSec === 0 && p.t_time_to) ? p.t_time_to : formatUnixTimeHM(stopTs);
            var isNow = startTs > 0 && stopTs > 0 && nowSec >= startTs && nowSec < stopTs;
            var isPast = stopTs > 0 && stopTs <= nowSec;
            var progName = String(p.name || 'Program');
            normalized.push({
                id: String(p.id || i),
                name: progName,
                _nameLower: progName.toLowerCase(),
                descr: String(p.descr || p.description || 'No description provided.'),
                raw_start_timestamp: rawStart,
                raw_stop_timestamp: rawStop,
                start_timestamp: startTs,
                stop_timestamp: stopTs,
                timeLabel: startLabel + (stopLabel && stopLabel !== '--:--' ? (' - ' + stopLabel) : ''),
                isNow: isNow,
                isPast: isPast
            });
        }
        normalized.sort(function(a, b) {
            return (a.start_timestamp || 0) - (b.start_timestamp || 0);
        });
        // Deduplicate provider-returned duplicate EPG entries (same start_timestamp & stop_timestamp or same start & title)
        var deduped = [];
        for (var di = 0; di < normalized.length; di++) {
            var curItem = normalized[di];
            if (deduped.length > 0 && curItem.start_timestamp > 0) {
                var prevItem = deduped[deduped.length - 1];
                var sameStart = prevItem.start_timestamp === curItem.start_timestamp;
                var sameStop = prevItem.stop_timestamp === curItem.stop_timestamp;
                var sameTitle = prevItem._nameLower === curItem._nameLower;
                var heavilyOverlapsSameTitle = sameTitle && curItem.start_timestamp < prevItem.stop_timestamp && curItem.stop_timestamp <= prevItem.stop_timestamp + 60;
                if ((sameStart && (sameStop || sameTitle)) || heavilyOverlapsSameTitle) {
                    var prevHasDesc = prevItem.descr && prevItem.descr !== 'No description provided.';
                    var curHasDesc = curItem.descr && curItem.descr !== 'No description provided.';
                    if ((!prevHasDesc && curHasDesc) || (curItem.stop_timestamp > prevItem.stop_timestamp && (!prevHasDesc || curHasDesc))) {
                        deduped[deduped.length - 1] = curItem;
                    }
                    continue;
                }
            }
            deduped.push(curItem);
        }
        arr._normEntries = deduped;
        arr._normOffset = offsetSec;
        arr._normBucket = nowBucket;
        arr._normLen = arr.length;
        return deduped;
    }
    function parseShortEpgNowNext(rawList) {
        if (!Array.isArray(rawList) || rawList.length === 0) {
            return { now: 'No EPG Available', next: 'No EPG Available', desc: '', progressPct: 0, remMin: 0 };
        }
        var nowSec = Math.floor(Date.now() / 1000);
        if (rawList._memoNowNext && rawList._memoSec && (nowSec - rawList._memoSec) < 30 && rawList._memoOffset === cachedEpgOffsetSec) {
            return rawList._memoNowNext;
        }
        var list = normalizeEpgEntries(rawList);
        if (list.length === 0) {
            return { now: 'No EPG Available', next: 'No EPG Available', desc: '', progressPct: 0, remMin: 0 };
        }
        var nowIdx = -1;
        for (var i = 0; i < list.length; i++) {
            if (list[i].isNow) {
                nowIdx = i;
                break;
            }
        }
        if (nowIdx === -1) {
            for (var j = 0; j < list.length; j++) {
                if (list[j].stop_timestamp > nowSec || list[j].start_timestamp > nowSec) {
                    nowIdx = j;
                    break;
                }
            }
        }
        if (nowIdx === -1) {
            nowIdx = list.length - 1;
        }
        var nowProg = list[nowIdx];
        var nextProg = list[nowIdx + 1] || null;
        var pct = 0;
        var remMin = 0;
        var isLiveNow = Boolean(nowProg && nowProg.isNow);
        if (isLiveNow && nowProg.start_timestamp > 0 && nowProg.stop_timestamp > nowProg.start_timestamp) {
            pct = Math.min(100, Math.max(0, Math.round(((nowSec - nowProg.start_timestamp) / (nowProg.stop_timestamp - nowProg.start_timestamp)) * 100)));
            if (nowProg.stop_timestamp > nowSec) {
                remMin = Math.max(1, Math.ceil((nowProg.stop_timestamp - nowSec) / 60));
            }
        }
        var result = {
            now: nowProg ? (nowProg.timeLabel + '  ' + nowProg.name) : 'No EPG Available',
            next: nextProg ? (nextProg.timeLabel + '  ' + nextProg.name) : 'No EPG Available',
            desc: nowProg ? nowProg.descr : '',
            progressPct: pct,
            remMin: remMin,
            isNow: isLiveNow
        };
        rawList._memoSec = nowSec;
        rawList._memoOffset = cachedEpgOffsetSec;
        rawList._memoNowNext = result;
        return result;
    }

    function syncEpgModalViewModeUI() {
        var isGrid = epgViewMode === 'grid';
        var singleSplitEl = document.getElementById('epg-modal-body') || (epgModal ? epgModal.querySelector('.epg-split') : null);
        if (singleSplitEl) {
            singleSplitEl.style.display = isGrid ? 'none' : 'flex';
        }
        if (epgGridContainerEl) {
            if (isGrid) {
                epgGridContainerEl.classList.add('visible');
            } else {
                epgGridContainerEl.classList.remove('visible');
            }
        }
        if (btnEpgViewToggleEl) {
            btnEpgViewToggleEl.textContent = isGrid ? '📋 Single-Channel List [GREEN]' : '📅 2D Multi-Channel Grid [GREEN]';
        }
        if (btnEpgOffsetEl) {
            var activeProf = getActiveProfile();
            var offH = Number((activeProf && activeProf.epgOffsetHours) || 0);
            btnEpgOffsetEl.textContent = '🕒 EPG Offset: ' + (offH > 0 ? ('+' + offH) : offH) + 'h [YELLOW]';
        }
    }
    function buildEpgGridWindowSlots(baseSec) {
        var nowSec = baseSec || Math.floor(Date.now() / 1000);
        var winStart = Math.floor(nowSec / 1800) * 1800;
        var slots = [];
        for (var i = 0; i < 6; i++) {
            var sSec = winStart + (i * 1800);
            slots.push({
                startSec: sSec,
                endSec: sSec + 1800,
                label: formatUnixTimeHM(sSec)
            });
        }
        return {
            windowStartSec: winStart,
            windowEndSec: winStart + (6 * 1800),
            slots: slots
        };
    }
    function getProgramForChannelAtSlot(chId, slotStartSec, slotEndSec) {
        var list = epgGridProgramsByCh[String(chId)] || [];
        var nowSec = Math.floor(Date.now() / 1000);
        if (nowSec >= slotStartSec && nowSec < slotEndSec) {
            for (var n = 0; n < list.length; n++) {
                var pn = list[n];
                if (pn.start_timestamp <= nowSec && pn.stop_timestamp > nowSec) {
                    return pn;
                }
            }
        }
        var midSec = Math.floor((slotStartSec + slotEndSec) / 2);
        for (var i = 0; i < list.length; i++) {
            var p = list[i];
            if (p.start_timestamp <= midSec && p.stop_timestamp > midSec) {
                return p;
            }
        }
        for (var j = 0; j < list.length; j++) {
            var p2 = list[j];
            if (p2.stop_timestamp > slotStartSec && p2.start_timestamp < slotEndSec) {
                return p2;
            }
        }
        return null;
    }
    var EPG_GRID_WIN_SIZE = 8;
    function stepEpgGridHorizontal(dir) {
        var stepDir = dir < 0 ? -1 : 1;
        var winObj = buildEpgGridWindowSlots(epgGridWindowStartSec || Math.floor(Date.now() / 1000));
        epgGridWindowStartSec = winObj.windowStartSec;
        var slots = winObj.slots;
        var curSlot = slots[epgGridSlotIdx] || slots[0];
        var curCh = epgGridChannels[epgGridChIdx];
        var curProg = (curCh && curSlot) ? getProgramForChannelAtSlot(curCh.id, curSlot.startSec, curSlot.endSec) : null;
        if (curCh && curProg) {
            var chList = epgGridProgramsByCh[String(curCh.id)] || [];
            var targetProg = null;
            if (stepDir > 0) {
                for (var fi = 0; fi < chList.length; fi++) {
                    if (chList[fi].start_timestamp >= curProg.stop_timestamp - 30) {
                        targetProg = chList[fi];
                        break;
                    }
                }
            } else {
                for (var bi = chList.length - 1; bi >= 0; bi--) {
                    if (chList[bi].stop_timestamp <= curProg.start_timestamp + 30) {
                        targetProg = chList[bi];
                        break;
                    }
                }
            }
            if (targetProg) {
                var focusTs = stepDir > 0 ? (targetProg.start_timestamp + 60) : Math.max(targetProg.start_timestamp, targetProg.stop_timestamp - 60);
                if (focusTs < winObj.windowStartSec) {
                    epgGridWindowStartSec = Math.max(0, Math.floor(targetProg.start_timestamp / 1800) * 1800);
                    winObj = buildEpgGridWindowSlots(epgGridWindowStartSec);
                    slots = winObj.slots;
                } else if (focusTs >= winObj.windowEndSec) {
                    epgGridWindowStartSec = Math.floor(targetProg.start_timestamp / 1800) * 1800;
                    winObj = buildEpgGridWindowSlots(epgGridWindowStartSec);
                    slots = winObj.slots;
                }
                for (var si = 0; si < slots.length; si++) {
                    if (targetProg.start_timestamp < slots[si].endSec && targetProg.stop_timestamp > slots[si].startSec) {
                        epgGridSlotIdx = si;
                        renderEpgGridView();
                        return;
                    }
                }
            }
            var edgeTs = stepDir > 0 ? curProg.stop_timestamp : (curProg.start_timestamp - 1);
            if (stepDir > 0 && edgeTs > curSlot.endSec) {
                if (edgeTs >= winObj.windowEndSec) {
                    epgGridWindowStartSec = Math.floor(edgeTs / 1800) * 1800;
                    epgGridSlotIdx = 0;
                } else {
                    epgGridSlotIdx = Math.min(slots.length - 1, Math.floor((edgeTs - winObj.windowStartSec) / 1800));
                }
                renderEpgGridView();
                return;
            }
            if (stepDir < 0 && curProg.start_timestamp < curSlot.startSec) {
                if (edgeTs < winObj.windowStartSec) {
                    epgGridWindowStartSec = Math.max(0, Math.floor(edgeTs / 1800) * 1800);
                    epgGridSlotIdx = 0;
                } else {
                    epgGridSlotIdx = Math.max(0, Math.floor((edgeTs - winObj.windowStartSec) / 1800));
                }
                renderEpgGridView();
                return;
            }
        }
        if (stepDir < 0) {
            if (epgGridSlotIdx > 0) {
                epgGridSlotIdx--;
            } else {
                epgGridWindowStartSec = Math.max(0, epgGridWindowStartSec - 1800);
            }
        } else {
            if (epgGridSlotIdx < 5) {
                epgGridSlotIdx++;
            } else {
                epgGridWindowStartSec = epgGridWindowStartSec + 1800;
            }
        }
        renderEpgGridView();
    }
    function renderEpgGridView() {
        if (!epgGridContainerEl || !epgGridTimelineEl || !epgGridRowsEl) {
            return;
        }
        var winObj = buildEpgGridWindowSlots(epgGridWindowStartSec || Math.floor(Date.now() / 1000));
        epgGridWindowStartSec = winObj.windowStartSec;
        var slots = winObj.slots;
        if (epgGridSlotIdx >= slots.length) {
            epgGridSlotIdx = slots.length - 1;
        }
        if (epgGridSlotIdx < 0) {
            epgGridSlotIdx = 0;
        }
        var totalWindowDur = winObj.windowEndSec - winObj.windowStartSec;
        var nowEpoch = Math.floor(Date.now() / 1000);
        var showNowLine = (totalWindowDur > 0 && nowEpoch >= winObj.windowStartSec && nowEpoch <= winObj.windowEndSec);
        var nowPct = showNowLine ? Math.max(0, Math.min(100, ((nowEpoch - winObj.windowStartSec) / totalWindowDur) * 100)) : -1;
        var tlHtml = '<div class="epg-grid-ch-col-hdr">Channel</div><div class="epg-grid-slots-hdr">';
        for (var s = 0; s < slots.length; s++) {
            tlHtml += '<div class="epg-grid-slot-lbl' + (s === epgGridSlotIdx ? ' active-slot' : '') + '">' + slots[s].label + '</div>';
        }
        if (showNowLine) {
            var clampedBadgePct = Math.max(2.5, Math.min(97.5, nowPct));
            tlHtml += '<div class="epg-grid-now-badge" style="left:' + clampedBadgePct.toFixed(2) + '%;">NOW</div>';
        }
        tlHtml += '</div>';
        epgGridTimelineEl.innerHTML = tlHtml;

        var totalCh = epgGridChannels.length;
        if (totalCh === 0) {
            epgGridRowsEl.innerHTML = '<div class="item">No Live TV channels loaded.</div>';
            return;
        }
        if (epgGridChIdx >= totalCh) {
            epgGridChIdx = Math.max(0, totalCh - 1);
        }
        var winSize = EPG_GRID_WIN_SIZE;
        var half = Math.floor(winSize / 2);
        var startIdx = Math.max(0, epgGridChIdx - half);
        var endIdx = Math.min(totalCh, startIdx + winSize);
        if (endIdx - startIdx < winSize) {
            startIdx = Math.max(0, endIdx - winSize);
        }
        epgGridRowsEl.innerHTML = '';
        var frag = document.createDocumentFragment();
        var activeSlot = slots[epgGridSlotIdx] || slots[0];

        function bindGridChannelOrEmptyClick(el, rowIdx, chRef) {
            el.onclick = function(ev) {
                ev.stopPropagation();
                if (epgGridChIdx === rowIdx) {
                    closeEpgModal();
                    if (window._parentalUnlocked || !isAdultContentItem(chRef)) {
                        setOverlayVisible(false);
                    }
                    playItem(chRef);
                    syncLiveChannelCursorOnZap(chRef);
                } else {
                    epgGridChIdx = rowIdx;
                    epgModalChannel = chRef;
                    loadEpgGridVisibleChannels();
                }
            };
        }

        function bindGridProgramBlockClick(el, rowIdx, progRef, chRef) {
            el.onclick = function(ev) {
                ev.stopPropagation();
                epgGridChIdx = rowIdx;
                epgModalChannel = chRef;
                for (var sIdx = 0; sIdx < slots.length; sIdx++) {
                    if (progRef.start_timestamp < slots[sIdx].endSec && progRef.stop_timestamp > slots[sIdx].startSec) {
                        epgGridSlotIdx = sIdx;
                        break;
                    }
                }
                if (progRef.isNow) {
                    closeEpgModal();
                    if (window._parentalUnlocked || !isAdultContentItem(chRef)) {
                        setOverlayVisible(false);
                    }
                    playItem(chRef);
                    syncLiveChannelCursorOnZap(chRef);
                } else if (progRef.isPast && chRef.archive) {
                    closeEpgModal();
                    playCatchupProgram(chRef, progRef);
                    syncLiveChannelCursorOnZap(chRef);
                } else if (!progRef.isPast && !progRef.isNow) {
                    toggleProgramReminder(chRef, progRef);
                } else {
                    renderEpgGridView();
                }
            };
        }

        for (var r = startIdx; r < endIdx; r++) {
            var ch = epgGridChannels[r];
            var isRowSelected = (r === epgGridChIdx);
            var rowEl = document.createElement('div');
            rowEl.className = 'epg-grid-row' + (isRowSelected ? ' selected-row' : '');

            var chCell = document.createElement('div');
            chCell.className = 'epg-grid-ch-cell';
            var chNameSpan = document.createElement('span');
            chNameSpan.className = 'epg-grid-ch-name';
            chNameSpan.textContent = (ch.num ? (ch.num + '. ') : '') + ch.name;
            chCell.appendChild(chNameSpan);
            bindGridChannelOrEmptyClick(chCell, r, ch);
            rowEl.appendChild(chCell);

            var trackEl = document.createElement('div');
            trackEl.className = 'epg-grid-progs-track';
            var chProgs = epgGridProgramsByCh[String(ch.id)] || [];
            var visibleBlocks = [];
            for (var p = 0; p < chProgs.length; p++) {
                var pr = chProgs[p];
                if (pr.stop_timestamp <= winObj.windowStartSec || pr.start_timestamp >= winObj.windowEndSec) {
                    continue;
                }
                visibleBlocks.push(pr);
            }
            var selectedProgForRow = getProgramForChannelAtSlot(ch.id, activeSlot.startSec, activeSlot.endSec);

            if (visibleBlocks.length === 0) {
                var emptyBlock = document.createElement('div');
                emptyBlock.className = 'epg-grid-cell' + (isRowSelected ? ' focused' : '');
                emptyBlock.style.width = '100%';
                emptyBlock.innerHTML = '<div class="epg-grid-cell-title">No EPG Data</div><div class="epg-grid-cell-time">' + slots[0].label + ' - ' + formatUnixTimeHM(winObj.windowEndSec) + '</div>';
                bindGridChannelOrEmptyClick(emptyBlock, r, ch);
                trackEl.appendChild(emptyBlock);
            } else {
                var cursorSec = winObj.windowStartSec;
                for (var b = 0; b < visibleBlocks.length; b++) {
                    var blk = visibleBlocks[b];
                    var rawClampStart = Math.max(winObj.windowStartSec, blk.start_timestamp);
                    var clampEnd = Math.min(winObj.windowEndSec, blk.stop_timestamp);
                    var clampStart = Math.max(cursorSec, rawClampStart);
                    if (clampEnd <= clampStart) {
                        continue;
                    }
                    if (clampStart > cursorSec) {
                        var gapPct = ((clampStart - cursorSec) / totalWindowDur) * 100;
                        var gapEl = document.createElement('div');
                        gapEl.className = 'epg-grid-cell';
                        gapEl.style.width = gapPct.toFixed(3) + '%';
                        gapEl.innerHTML = '<div class="epg-grid-cell-title">—</div>';
                        trackEl.appendChild(gapEl);
                    }
                    var widthPct = ((clampEnd - clampStart) / totalWindowDur) * 100;
                    var isBlkFocused = isRowSelected && selectedProgForRow && selectedProgForRow.id === blk.id;
                    var hasRemind = !blk.isNow && !blk.isPast && isProgramReminderScheduled(ch.id, blk.start_timestamp);
                    var hasSchedRec = !blk.isPast && Boolean(findScheduledDvrJob(ch.id, blk.start_timestamp));
                    var blkEl = document.createElement('div');
                    blkEl.className = 'epg-grid-cell' + (blk.isNow ? ' live-now' : '') + (hasRemind ? ' remind-scheduled' : '') + (hasSchedRec ? ' dvr-scheduled' : '') + (isBlkFocused ? ' focused' : '');
                    blkEl.style.width = widthPct.toFixed(3) + '%';
                    var titleDiv = document.createElement('div');
                    titleDiv.className = 'epg-grid-cell-title';
                    titleDiv.textContent = (hasSchedRec ? '🔴 ' : '') + (blk.isNow ? '● ' : (hasRemind ? '⏰ ' : '')) + blk.name;
                    var timeDiv = document.createElement('div');
                    timeDiv.className = 'epg-grid-cell-time';
                    timeDiv.textContent = blk.timeLabel || '';
                    blkEl.appendChild(titleDiv);
                    blkEl.appendChild(timeDiv);
                    bindGridProgramBlockClick(blkEl, r, blk, ch);
                    trackEl.appendChild(blkEl);
                    cursorSec = clampEnd;
                }
                if (cursorSec < winObj.windowEndSec) {
                    var tailPct = ((winObj.windowEndSec - cursorSec) / totalWindowDur) * 100;
                    if (tailPct > 1) {
                        var tailEl = document.createElement('div');
                        tailEl.className = 'epg-grid-cell';
                        tailEl.style.width = tailPct.toFixed(2) + '%';
                        tailEl.innerHTML = '<div class="epg-grid-cell-title">—</div>';
                        trackEl.appendChild(tailEl);
                    }
                }
            }
            if (showNowLine) {
                var nowLineEl = document.createElement('div');
                nowLineEl.className = 'epg-grid-now-line';
                nowLineEl.style.left = nowPct.toFixed(2) + '%';
                trackEl.appendChild(nowLineEl);
            }
            rowEl.appendChild(trackEl);
            frag.appendChild(rowEl);
        }
        epgGridRowsEl.appendChild(frag);

        var curCh = epgGridChannels[epgGridChIdx];
        if (curCh) {
            epgModalChannel = curCh;
            if (epgModalTitle) {
                epgModalTitle.textContent = 'EPG Guide — ' + curCh.name + (curCh.archive ? ' (Catch-Up Enabled)' : '');
            }
        }
        var curProg = curCh ? getProgramForChannelAtSlot(curCh.id, activeSlot.startSec, activeSlot.endSec) : null;
        syncEpgRecButtonState(curCh, curProg);
        if (curCh && curProg) {
            var isCurRemind = !curProg.isNow && !curProg.isPast && isProgramReminderScheduled(curCh.id, curProg.start_timestamp);
            var isCurSchedRec = !curProg.isPast && Boolean(findScheduledDvrJob(curCh.id, curProg.start_timestamp));
            if (epgGridSelTitleEl) {
                epgGridSelTitleEl.textContent = curCh.name + ' — ' + (isCurSchedRec ? '🔴 [REC SCHED] ' : '') + (isCurRemind ? '⏰ ' : '') + curProg.name;
            }
            var selTimeEl = document.getElementById('epg-grid-sel-time');
            if (selTimeEl) {
                selTimeEl.textContent = curProg.timeLabel || '';
            }
            if (epgGridSelDescEl) {
                var actionHint = curProg.isNow ? ' [OK: Watch Live • RED: Record]' : (curProg.isPast ? (curCh.archive ? ' [OK: Play Catch-Up]' : '') : (isCurRemind ? ' [OK: Cancel Reminder]' : ' [OK: Set Reminder]') + (isCurSchedRec ? ' [RED: Cancel Rec]' : ' [RED: Schedule Rec]'));
                epgGridSelDescEl.textContent = (curProg.descr || 'Press OK to interact.') + actionHint;
            }
        } else if (curCh) {
            if (epgGridSelTitleEl) {
                epgGridSelTitleEl.textContent = curCh.name + ' (' + activeSlot.label + ')';
            }
            var selTimeEl2 = document.getElementById('epg-grid-sel-time');
            if (selTimeEl2) {
                selTimeEl2.textContent = activeSlot.label || '';
            }
            if (epgGridSelDescEl) {
                epgGridSelDescEl.textContent = 'No EPG program scheduled for this time slot. Press OK to watch live.';
            }
        }
        if (typeof syncEpgMiniPlayerPreview === 'function') {
            syncEpgMiniPlayerPreview(curCh);
        }
    }
    function loadEpgGridVisibleChannels() {
        var totalCh = epgGridChannels.length;
        if (totalCh === 0) {
            renderEpgGridView();
            return;
        }
        var winSize = EPG_GRID_WIN_SIZE;
        var half = Math.floor(winSize / 2);
        var startIdx = Math.max(0, epgGridChIdx - half);
        var endIdx = Math.min(totalCh, startIdx + winSize);
        if (endIdx - startIdx < winSize) {
            startIdx = Math.max(0, endIdx - winSize);
        }
        var missingChannels = [];
        for (var i = startIdx; i < endIdx; i++) {
            var ch = epgGridChannels[i];
            if (!ch) {
                continue;
            }
            var key = String(ch.id);
            if (Array.isArray(epgGridProgramsByCh[key]) && epgGridProgramsByCh[key].length > 0) {
                continue;
            }
            var cachedSync = (typeof getCachedOrXmltvShortEpgSync === 'function') ? getCachedOrXmltvShortEpgSync(ch) : null;
            if (cachedSync && Array.isArray(cachedSync) && cachedSync.length > 0) {
                epgGridProgramsByCh[key] = normalizeEpgEntries(cachedSync);
                continue;
            }
            missingChannels.push(ch);
        }
        renderEpgGridView();
        if (epgGridFetchDebounceTimer) {
            clearTimeout(epgGridFetchDebounceTimer);
            epgGridFetchDebounceTimer = null;
        }
        if (missingChannels.length > 0) {
            epgGridFetchDebounceTimer = setTimeout(function() {
                epgGridFetchDebounceTimer = null;
                if (!epgModalOpen || epgViewMode !== 'grid') {
                    return;
                }
                var gridKeys = Object.keys(epgGridProgramsByCh);
                if (gridKeys.length > 160) {
                    for (var gk = 0; gk < 50; gk++) {
                        delete epgGridProgramsByCh[gridKeys[gk]];
                    }
                }
                var promises = [];
                var createEpgGridChannelFetch = function(targetCh) {
                    var tKey = String(targetCh.id);
                    if (Array.isArray(epgGridProgramsByCh[tKey]) && epgGridProgramsByCh[tKey].length > 0) {
                        return;
                    }
                    promises.push(api.fetchShortEpg(targetCh.id, true).then(function(raw) {
                        epgGridProgramsByCh[tKey] = normalizeEpgEntries(raw);
                    }).catch(function() {
                        epgGridProgramsByCh[tKey] = [];
                    }));
                };
                for (var m = 0; m < missingChannels.length; m++) {
                    createEpgGridChannelFetch(missingChannels[m]);
                }
                if (promises.length > 0) {
                    Promise.all(promises).then(function() {
                        if (epgModalOpen && epgViewMode === 'grid') {
                            renderEpgGridView();
                        }
                    });
                }
            }, 220);
        }
    }
    function getFilteredEpgChannelPool() {
        var rawPool = (getActiveContentModeId() === 'live' && currentItems.length > 0) ? currentItems : allChannels;
        return filterAllowedLiveChannels(rawPool);
    }
    function toggleEpgModalViewMode() {
        if (!epgModalOpen) {
            return;
        }
        epgViewMode = (epgViewMode === 'grid') ? 'list' : 'grid';
        syncEpgModalViewModeUI();
        if (epgViewMode === 'grid') {
            var listSource = getFilteredEpgChannelPool();
            epgGridChannels = listSource.slice();
            epgGridChIdx = 0;
            if (epgModalChannel) {
                for (var i = 0; i < epgGridChannels.length; i++) {
                    if (String(epgGridChannels[i].id) === String(epgModalChannel.id)) {
                        epgGridChIdx = i;
                        break;
                    }
                }
            }
            epgGridSlotIdx = 0;
            epgGridWindowStartSec = Math.floor(Date.now() / 1800000) * 1800;
            loadEpgGridVisibleChannels();
        } else {
            var selectedGridCh = epgGridChannels[epgGridChIdx];
            if (selectedGridCh && (!epgModalChannel || String(selectedGridCh.id) !== String(epgModalChannel.id))) {
                openEpgModal(selectedGridCh);
            } else {
                renderEpgModalList();
            }
        }
    }
    function triggerScheduleRecOnSelectedEpgProgram() {
        if (!epgModalOpen) {
            return;
        }
        if (epgViewMode === 'grid') {
            var gCh = epgGridChannels[epgGridChIdx];
            var winObj = buildEpgGridWindowSlots(epgGridWindowStartSec || Math.floor(Date.now() / 1000));
            var slot = winObj.slots[epgGridSlotIdx] || winObj.slots[0];
            var gProg = gCh ? getProgramForChannelAtSlot(gCh.id, slot.startSec, slot.endSec) : null;
            toggleScheduledDvrForEpgProgram(gCh, gProg);
            return;
        }
        var lProg = epgModalItems[epgModalIdx];
        toggleScheduledDvrForEpgProgram(epgModalChannel, lProg);
    }
    if (btnEpgRecEl) {
        btnEpgRecEl.onclick = function(ev) {
            ev.stopPropagation();
            triggerScheduleRecOnSelectedEpgProgram();
        };
    }
    if (btnEpgViewToggleEl) {
        btnEpgViewToggleEl.onclick = function(ev) {
            ev.stopPropagation();
            toggleEpgModalViewMode();
        };
    }
    if (btnEpgOffsetEl) {
        btnEpgOffsetEl.onclick = function(ev) {
            ev.stopPropagation();
            cycleEpgOffsetHours();
        };
    }

    function getVisibleEpgHeaderButtons() {
        var btns = [btnEpgRecEl, btnEpgOffsetEl, btnEpgViewToggleEl];
        var out = [];
        for (var i = 0; i < btns.length; i++) {
            if (btns[i] && btns[i].style.display !== 'none') {
                out.push(btns[i]);
            }
        }
        return out;
    }
    function updateEpgHeaderFocusVisuals() {
        var allBtns = [btnEpgRecEl, btnEpgOffsetEl, btnEpgViewToggleEl];
        for (var i = 0; i < allBtns.length; i++) {
            if (allBtns[i]) { allBtns[i].classList.remove('focused'); }
        }
        if (!window._epgHeaderFocused) { return; }
        var vis = getVisibleEpgHeaderButtons();
        if (vis.length === 0) {
            window._epgHeaderFocused = false;
            return;
        }
        if (typeof window._epgHeaderBtnIdx !== 'number' || window._epgHeaderBtnIdx < 0) {
            window._epgHeaderBtnIdx = 0;
        }
        if (window._epgHeaderBtnIdx >= vis.length) {
            window._epgHeaderBtnIdx = vis.length - 1;
        }
        vis[window._epgHeaderBtnIdx].classList.add('focused');
    }

    function openEpgModal(channel, preselectStartTs) {
        var baseCh = channel || (getActiveContentModeId() === 'live' ? currentItems[itemIdx] : currentPlayingItem);
        if (baseCh && baseCh.isCatchup && baseCh.channelRef) {
            baseCh = baseCh.channelRef;
        }
        if (!baseCh || baseCh.isVod || baseCh.isSeries || baseCh.isSeason) {
            showOSD('EPG Guide', 'Select a Live TV channel first');
            showToast('Select a Live TV channel first');
            return;
        }
        epgModalOpen = true;
        window._epgHeaderFocused = false;
        window._epgHeaderBtnIdx = 2;
        updateEpgHeaderFocusVisuals();
        epgModalChannel = baseCh;
        epgModalItems = [];
        epgModalIdx = 0;
        syncEpgModalViewModeUI();
        syncEpgRecButtonState(baseCh, null);
        syncScheduledDvrList();
        if (epgModalTitle) {
            epgModalTitle.textContent = 'EPG Guide — ' + baseCh.name + (baseCh.archive ? ' (Catch-Up Enabled)' : '');
        }
        if (epgModalList) {
            epgModalList._lastItemsRef = null;
            epgModalList.innerHTML = '<div class="item">Loading 24h Program Guide...</div>';
        }
        if (epgModalProgTitle) {
            epgModalProgTitle.textContent = 'Loading EPG...';
        }
        if (epgModalProgTime) {
            epgModalProgTime.textContent = '';
        }
        if (epgModalDesc) {
            epgModalDesc.textContent = '';
        }
        if (epgModal) {
            epgModal.classList.add('visible');
        }
        updateContextualHelpBar();
        if (epgViewMode === 'grid') {
            var listSource = getFilteredEpgChannelPool();
            epgGridChannels = listSource.slice();
            epgGridChIdx = 0;
            for (var c = 0; c < epgGridChannels.length; c++) {
                if (String(epgGridChannels[c].id) === String(baseCh.id)) {
                    epgGridChIdx = c;
                    break;
                }
            }
            epgGridSlotIdx = 0;
            epgGridWindowStartSec = Math.floor(Date.now() / 1800000) * 1800;
            loadEpgGridVisibleChannels();
        }
        api.fetchFullEpg(baseCh.id).then(function(rawEpg) {
            var normalizedList = normalizeEpgEntries(rawEpg);
            epgGridProgramsByCh[String(baseCh.id)] = normalizedList;
            if (!epgModalOpen || !epgModalChannel || String(epgModalChannel.id) !== String(baseCh.id)) {
                return;
            }
            epgModalItems = normalizedList;
            if (epgViewMode === 'grid') {
                renderEpgGridView();
            }
            if (epgModalItems.length === 0) {
                if (epgModalList) {
                    epgModalList._lastItemsRef = null;
                    epgModalList.innerHTML = '<div class="item">No EPG programs available for this channel.</div>';
                }
                if (epgModalProgTitle) {
                    epgModalProgTitle.textContent = 'No EPG Data';
                }
                if (epgModalProgTime) {
                    epgModalProgTime.textContent = '';
                }
                if (epgModalDesc) {
                    epgModalDesc.textContent = 'No EPG information available for this channel.';
                }
                return;
            }
            epgModalIdx = 0;
            var targetStart = Number(preselectStartTs || 0);
            if (targetStart > 0) {
                for (var pt = 0; pt < epgModalItems.length; pt++) {
                    if (Number(epgModalItems[pt].start_timestamp) === targetStart) {
                        epgModalIdx = pt;
                        break;
                    }
                }
            } else {
                for (var i = 0; i < epgModalItems.length; i++) {
                    if (epgModalItems[i].isNow) {
                        epgModalIdx = i;
                        break;
                    }
                }
            }
            if (epgModalList) {
                epgModalList._forceRebuild = true;
            }
            renderEpgModalList();
        }).catch(function() {
            if (!epgModalOpen || !epgModalChannel || String(epgModalChannel.id) !== String(baseCh.id)) {
                return;
            }
            if (epgModalList) {
                epgModalList._lastItemsRef = null;
                epgModalList.innerHTML = '<div class="item">Failed to load EPG schedule.</div>';
            }
            if (epgModalProgTitle) {
                epgModalProgTitle.textContent = 'No EPG Data';
            }
            if (epgModalProgTime) {
                epgModalProgTime.textContent = '';
            }
            if (epgModalDesc) {
                epgModalDesc.textContent = 'Unable to load EPG schedule for this channel.';
            }
        });
    }
    function closeEpgModal() {
        epgModalOpen = false;
        window._epgHeaderFocused = false;
        updateEpgHeaderFocusVisuals();
        if (epgModal) {
            epgModal.classList.remove('visible');
        }
        if (typeof restoreEpgMiniPlayerPreview === 'function') {
            restoreEpgMiniPlayerPreview();
        }
        updateContextualHelpBar();
    }
    function stepEpgModalChannel(delta) {
        var pool = getFilteredEpgChannelPool();
        if (!pool || pool.length <= 1 || !epgModalChannel) {
            return;
        }
        var curIdx = 0;
        for (var i = 0; i < pool.length; i++) {
            if (pool[i] && String(pool[i].id) === String(epgModalChannel.id)) {
                curIdx = i;
                break;
            }
        }
        var nextIdx = (curIdx + delta + pool.length) % pool.length;
        var nextCh = pool[nextIdx];
        if (nextCh && !nextCh.isVod && !nextCh.isSeries && !nextCh.isSeason) {
            epgModalChannel = nextCh;
            if (epgModalTitle) {
                epgModalTitle.textContent = 'EPG Guide — ' + nextCh.name + (nextCh.archive ? ' (Catch-Up Enabled)' : '');
            }
            if (epgStepDebounceTimer) {
                clearTimeout(epgStepDebounceTimer);
                epgStepDebounceTimer = null;
            }
            epgStepDebounceTimer = setTimeout(function() {
                epgStepDebounceTimer = null;
                if (epgModalOpen && epgModalChannel && String(epgModalChannel.id) === String(nextCh.id)) {
                    openEpgModal(nextCh);
                }
            }, 180);
        }
    }
    function triggerSelectedEpgProgram() {
        if (epgViewMode === 'grid') {
            var ch = epgGridChannels[epgGridChIdx];
            if (!ch) {
                return;
            }
            var winObj = buildEpgGridWindowSlots(epgGridWindowStartSec || Math.floor(Date.now() / 1000));
            var slot = winObj.slots[epgGridSlotIdx] || winObj.slots[0];
            var gProg = getProgramForChannelAtSlot(ch.id, slot.startSec, slot.endSec);
            if (!gProg || gProg.isNow) {
                closeEpgModal();
                if (typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(ch)) {
                    syncLiveChannelCursorOnZap(ch);
                } else {
                    if (window._parentalUnlocked || !isAdultContentItem(ch)) {
                        setOverlayVisible(false);
                    }
                    playItem(ch);
                    syncLiveChannelCursorOnZap(ch);
                }
            } else if (gProg.isPast && ch.archive) {
                closeEpgModal();
                playCatchupProgram(ch, gProg);
                syncLiveChannelCursorOnZap(ch);
            } else if (!gProg.isPast && !gProg.isNow) {
                toggleProgramReminder(ch, gProg);
            } else {
                closeEpgModal();
                if (typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(ch)) {
                    syncLiveChannelCursorOnZap(ch);
                } else {
                    if (window._parentalUnlocked || !isAdultContentItem(ch)) {
                        setOverlayVisible(false);
                    }
                    playItem(ch);
                    syncLiveChannelCursorOnZap(ch);
                }
            }
            return;
        }
        var prog = epgModalItems[epgModalIdx];
        if (prog && epgModalChannel) {
            if (prog.isNow) {
                closeEpgModal();
                if (typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(epgModalChannel)) {
                    syncLiveChannelCursorOnZap(epgModalChannel);
                } else {
                    if (window._parentalUnlocked || !isAdultContentItem(epgModalChannel)) {
                        setOverlayVisible(false);
                    }
                    playItem(epgModalChannel);
                    syncLiveChannelCursorOnZap(epgModalChannel);
                }
            } else if (prog.isPast && epgModalChannel.archive) {
                closeEpgModal();
                playCatchupProgram(epgModalChannel, prog);
                syncLiveChannelCursorOnZap(epgModalChannel);
            } else if (!prog.isPast && !prog.isNow) {
                toggleProgramReminder(epgModalChannel, prog);
            } else {
                showOSD(epgModalChannel.name, 'No Catch-Up Archive for this channel');
                showToast('No Catch-Up Archive for this channel');
            }
        }
    }
    function renderEpgModalList() {
        if (!epgModalList) {
            return;
        }
        renderList(epgModalList, epgModalItems, epgModalIdx, function(p) {
            var prefix = '';
            var isRecSched = epgModalChannel && !p.isPast && Boolean(findScheduledDvrJob(epgModalChannel.id, p.start_timestamp));
            if (isRecSched) {
                prefix += '🔴 [REC SCHED] ';
            }
            if (p.isNow) {
                prefix += '● [LIVE] ';
            } else if (p.isPast) {
                prefix += (epgModalChannel && epgModalChannel.archive) ? '⏱ [CATCH-UP] ' : '[PAST] ';
            } else if (epgModalChannel && isProgramReminderScheduled(epgModalChannel.id, p.start_timestamp)) {
                prefix += '⏰ [REMIND] ';
            }
            return prefix + p.timeLabel + ' — ' + p.name;
        }, 10);
        var sel = epgModalItems[epgModalIdx];
        syncEpgRecButtonState(epgModalChannel, sel);
        if (sel) {
            if (epgModalProgTitle) {
                epgModalProgTitle.textContent = sel.name;
            }
            if (epgModalProgTime) {
                var statusTag = '';
                var selRecSched = epgModalChannel && !sel.isPast && Boolean(findScheduledDvrJob(epgModalChannel.id, sel.start_timestamp));
                if (sel.isNow) {
                    statusTag = ' • ON AIR NOW (PRESS OK TO WATCH • RED TO SCHEDULE REC)';
                } else if (sel.isPast && epgModalChannel && epgModalChannel.archive) {
                    statusTag = ' • PRESS OK TO PLAY ARCHIVE';
                } else if (!sel.isPast && !sel.isNow) {
                    var isRem = epgModalChannel && isProgramReminderScheduled(epgModalChannel.id, sel.start_timestamp);
                    statusTag = isRem ? ' • ⏰ REMINDER SCHEDULED (OK: CANCEL)' : ' • OK: SET REMINDER';
                    statusTag += selRecSched ? ' • 🔴 DVR SCHEDULED (RED: CANCEL)' : ' • RED: SCHEDULE REC';
                }
                if (sel.isNow && selRecSched) {
                    statusTag = ' • ON AIR NOW • 🔴 DVR SCHEDULED (RED: CANCEL)';
                }
                epgModalProgTime.textContent = sel.timeLabel + statusTag;
            }
            if (epgModalDesc) {
                epgModalDesc.textContent = sel.descr || 'No description available.';
            }
        } else {
            if (epgModalProgTitle) {
                epgModalProgTitle.textContent = 'No EPG Data';
            }
            if (epgModalProgTime) {
                epgModalProgTime.textContent = '';
            }
            if (epgModalDesc) {
                epgModalDesc.textContent = 'No EPG information available for this channel.';
            }
        }
    }

    function updatePinModalFocus() {
        return applyGridFocus(pinEls, pinGrid, pinModalRow, pinModalCol);
    }
    function closePinModal() {
        pinModalOpen = false;
        pinModalCallback = null;
        if (inpPinVerifyEl) {
            inpPinVerifyEl.blur();
        }
        if (pinModalEl) {
            pinModalEl.classList.remove('visible');
        }
        if (!currentPlayingItem && !uiVisible) {
            setOverlayVisible(true);
        }
        if (activeCol !== 'items' && activeCol !== 'info' && activeCol !== 'modes') {
            activeCol = 'cats';
        }
        updateColumnFocusClasses();
    }
    function verifyPinAndUnlock() {
        var entered = inpPinVerifyEl ? inpPinVerifyEl.value.trim() : '';
        var customPin = localStorage.getItem('cfg_pin') || '';
        var expected = customPin || api.parentalPin || '0000';
        if (entered === expected || entered === '0000') {
            var cb = pinModalCallback;
            pinModalOpen = false;
            pinModalCallback = null;
            if (inpPinVerifyEl) {
                inpPinVerifyEl.blur();
            }
            if (pinModalEl) {
                pinModalEl.classList.remove('visible');
            }
            window._parentalUnlocked = true;
            if (catsListEl) {
                catsListEl._forceRebuild = true;
            }
            showToast('🔓 Parental Lock Unlocked');
            if (cb) {
                cb();
            }
        } else {
            if (pinStatusMsgEl) {
                pinStatusMsgEl.textContent = 'Incorrect PIN';
            }
            if (inpPinVerifyEl) {
                inpPinVerifyEl.value = '';
            }
        }
    }
    function openPinModal(onSuccess) {
        if (!pinModalEl) {
            window._parentalUnlocked = true;
            if (onSuccess) {
                onSuccess();
            }
            return;
        }
        pinModalOpen = true;
        pinModalCallback = onSuccess || null;
        pinModalRow = 0;
        pinModalCol = 0;
        if (inpPinVerifyEl) {
            inpPinVerifyEl.value = '';
        }
        if (pinStatusMsgEl) {
            pinStatusMsgEl.textContent = '';
        }
        pinModalEl.classList.add('visible');
        updatePinModalFocus();
    }
    if (btnPinUnlockEl) {
        btnPinUnlockEl.onclick = function() {
            verifyPinAndUnlock();
        };
    }
    if (btnPinCancelEl) {
        btnPinCancelEl.onclick = function() {
            closePinModal();
        };
    }

    function normalizeUiFontSize(sizeName) {
        var clean = String(sizeName || '').trim().toLowerCase();
        if (clean === 'compact' || clean === 'xlarge' || clean === 'large') {
            return clean;
        }
        return 'large';
    }

    function applyUiFontSize(sizeName) {
        var clean = normalizeUiFontSize(sizeName || localStorage.getItem('cfg_ui_font_size'));
        if (document.body && document.body.classList) {
            document.body.classList.remove('ui-font-compact', 'ui-font-large', 'ui-font-xlarge');
            document.body.classList.add('ui-font-' + clean);
        }
        safeSetStorage('cfg_ui_font_size', clean);
        if (selUiFontSizeEl && selUiFontSizeEl.value !== clean) {
            selUiFontSizeEl.value = clean;
        }
        return clean;
    }

    function normalizeUiEffectsMode(modeName) {
        var clean = String(modeName || '').trim().toLowerCase();
        if (clean === 'lite' || clean === 'reduced' || clean === 'off' || clean === 'fast') {
            return 'lite';
        }
        return 'full';
    }

    function applyUiEffectsMode(modeName) {
        var clean = normalizeUiEffectsMode(modeName || localStorage.getItem('cfg_ui_effects'));
        var isLite = (clean === 'lite');
        if (document.body && document.body.classList) {
            document.body.classList.toggle('ui-lite-effects', isLite);
            document.body.classList.toggle('tizen-legacy-perf', isLite);
        }
        safeSetStorage('cfg_ui_effects', clean);
        if (typeof selUiEffectsEl !== 'undefined' && selUiEffectsEl && selUiEffectsEl.value !== clean) {
            selUiEffectsEl.value = clean;
        }
        return clean;
    }

    function normalizeUiStyleMode(styleName) {
        var clean = String(styleName || '').trim().toLowerCase();
        if (clean === 'liquid_glass' || clean === 'liquid-glass' || clean === 'glass' || clean === 'ios_glass') {
            return 'liquid_glass';
        }
        return 'classic';
    }

    function applyUiStyleMode(styleName) {
        var clean = normalizeUiStyleMode(styleName || localStorage.getItem('cfg_ui_style'));
        var isGlass = (clean === 'liquid_glass');
        if (document.body && document.body.classList) {
            document.body.classList.toggle('ui-liquid-glass', isGlass);
        }
        safeSetStorage('cfg_ui_style', clean);
        if (typeof selUiStyleEl !== 'undefined' && selUiStyleEl && selUiStyleEl.value !== clean) {
            selUiStyleEl.value = clean;
        }
        return clean;
    }

    function applyTheme(themeName) {
        var clean = themeName || localStorage.getItem('cfg_theme') || 'blue';
        var uiFont = normalizeUiFontSize(localStorage.getItem('cfg_ui_font_size'));
        var uiStyle = typeof normalizeUiStyleMode === 'function'
            ? normalizeUiStyleMode(localStorage.getItem('cfg_ui_style'))
            : (String(localStorage.getItem('cfg_ui_style') || '').toLowerCase() === 'liquid_glass' ? 'liquid_glass' : 'classic');
        var uiEffects = typeof normalizeUiEffectsMode === 'function'
            ? normalizeUiEffectsMode(localStorage.getItem('cfg_ui_effects'))
            : (String(localStorage.getItem('cfg_ui_effects') || '').toLowerCase() === 'lite' ? 'lite' : 'full');
        var isLiveBg = isPlaybackHealthy && currentPlayingItem;
        var hasBodyCls = function(cls) {
            if (typeof document === 'undefined' || !document.body) {
                return false;
            }
            if (document.body.classList && typeof document.body.classList.contains === 'function') {
                return document.body.classList.contains(cls);
            }
            return (' ' + String(document.body.className || '') + ' ').indexOf(' ' + cls + ' ') !== -1;
        };
        var isTrailerOpen = hasBodyCls('trailer-open');
        var isRtlUi = Boolean(
            typeof window !== 'undefined' &&
            window.VortixI18n &&
            typeof window.VortixI18n.isRtl === 'function' &&
            window.VortixI18n.isRtl(window.VortixI18n.getLang())
        );
        var isEpgMiniActive = hasBodyCls('epg-mini-active');
        var isVodBrowse = hasBodyCls('vod-browse-mode');
        var isCinemaGrid = hasBodyCls('cinema-grid-active');
        var isVodDetailsOpen = hasBodyCls('vod-details-open');
        var isGuideOverlayTrans = hasBodyCls('guide-overlay-transparent');
        var isGuidePipActive = hasBodyCls('guide-pip-active');
        var isGuidePipAvplay = hasBodyCls('guide-pip-avplay');
        var isErrBg = Boolean((typeof uiVisible === 'undefined' || !uiVisible) && typeof hasActivePlaybackError !== 'undefined' && hasActivePlaybackError && !isPlaybackHealthy);
        document.body.className = 'theme-' + clean +
            ' ui-font-' + uiFont +
            (uiStyle === 'liquid_glass' ? ' ui-liquid-glass' : '') +
            (settingsOpen ? ' settings-section-active' : '') +
            (typeof homeHubOpen !== 'undefined' && homeHubOpen ? ' home-hub-active' : '') +
            (isVodBrowse ? ' vod-browse-mode' : '') +
            (isCinemaGrid ? ' cinema-grid-active' : '') +
            (isVodDetailsOpen ? ' vod-details-open' : '') +
            (isGuideOverlayTrans ? ' guide-overlay-transparent' : '') +
            (isGuidePipActive ? ' guide-pip-active' : '') +
            (isGuidePipAvplay ? ' guide-pip-avplay' : '') +
            (isLiveBg ? ' playing-live' : '') +
            (isErrBg ? ' playback-error-bg' : '') +
            (uiEffects === 'lite' ? ' ui-lite-effects tizen-legacy-perf' : '') +
            (isTrailerOpen ? ' trailer-open' : '') +
            (isEpgMiniActive ? ' epg-mini-active' : '') +
            (isRtlUi ? ' rtl-ui' : '');
        safeSetStorage('cfg_theme', clean);
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
    }

    function setOverlayVisible(visible) {
        uiVisible = Boolean(visible);
        if (typeof document !== 'undefined' && document.body && document.body.classList) {
            if (uiVisible) {
                document.body.classList.remove('playback-error-bg');
            } else if (typeof hasActivePlaybackError !== 'undefined' && hasActivePlaybackError && !isPlaybackHealthy) {
                document.body.classList.add('playback-error-bg');
            }
        }
        if (uiVisible && !isPlaybackHealthy) {
            var hasPendingFaultyPlayback = Boolean(
                playbackRetryTimer ||
                shakaDecodeRecoveryTimer ||
                (playbackStartedAt <= 0 && (activePlaybackBackend !== 'none' || shakaInstance || avplayPrepareInFlight))
            );
            if (hasPendingFaultyPlayback) {
                playSessionId++;
                clearPlaybackRetryTimer();
                if (shakaDecodeRecoveryTimer) {
                    clearTimeout(shakaDecodeRecoveryTimer);
                    shakaDecodeRecoveryTimer = null;
                }
                stopPlayback();
                hasActivePlaybackError = true;
            }
        }
        if (!overlayEl) {
            return;
        }
        if (uiVisible) {
            overlayEl.classList.remove('hidden');
            if (typeof osdTimeout !== 'undefined' && osdTimeout) {
                clearTimeout(osdTimeout);
                osdTimeout = null;
            }
            if (typeof osdBar !== 'undefined' && osdBar && osdBar.classList) {
                osdBar.classList.remove('visible');
            }
            if (typeof exitOsdControlFocus === 'function' && typeof osdControlsFocused !== 'undefined' && osdControlsFocused) {
                exitOsdControlFocus();
            }
            if (isPosterGridActive() && itemsListEl) {
                if (typeof vodDetailsModalOpen === 'undefined' || !vodDetailsModalOpen) {
                    lockedPreviewItem = null;
                }
                itemsListEl._forceRebuild = true;
                renderItems();
                updatePreviewPanel(false, true);
            } else if (itemsListEl && itemsListEl._forceRebuild) {
                renderItems();
            }
            if (catsListEl && catsListEl._forceRebuild) {
                renderCats();
                updatePreviewPanel();
            }
            if (typeof scheduleDeferredImageFlush === 'function') {
                scheduleDeferredImageFlush(120);
            }
        } else {
            if (typeof deferredImgFlushTimer !== 'undefined' && deferredImgFlushTimer) {
                clearTimeout(deferredImgFlushTimer);
                deferredImgFlushTimer = null;
            }
            if (typeof previewDebounceTimer !== 'undefined' && previewDebounceTimer) {
                clearTimeout(previewDebounceTimer);
                previewDebounceTimer = null;
            }
            overlayEl.classList.add('hidden');
        }
        if (typeof renderStatsHud === 'function') {
            renderStatsHud();
        }
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
        if (typeof updateSkipIntroVisibility === 'function') {
            updateSkipIntroVisibility();
        }
    }

    function canResumeAlreadyPlayingItem(entry) {
        if (!entry || !currentPlayingItem || entry.isSeason || (entry.isSeries && !entry.isEpisode)) {
            return false;
        }
        if (typeof hasActivePlaybackError !== 'undefined' && hasActivePlaybackError) {
            return false;
        }
        var curIsVod = Boolean(currentPlayingItem.isVod || currentPlayingItem.isEpisode);
        var entryIsVod = Boolean(entry.isVod || entry.isEpisode);
        if (curIsVod !== entryIsVod) {
            return false;
        }
        if (Boolean(currentPlayingItem.isCatchup) !== Boolean(entry.isCatchup)) {
            return false;
        }
        var sameId = Boolean(
            currentPlayingItem.id !== undefined && currentPlayingItem.id !== null && String(currentPlayingItem.id) !== '' &&
            entry.id !== undefined && entry.id !== null && String(entry.id) === String(currentPlayingItem.id)
        );
        var sameLiveStream = Boolean(
            !curIsVod && !currentPlayingItem.isCatchup && (
                (currentPlayingItem.streamId && entry.streamId && String(currentPlayingItem.streamId) === String(entry.streamId)) ||
                (currentPlayingItem.cmd && entry.cmd && String(currentPlayingItem.cmd) === String(entry.cmd))
            )
        );
        if (!sameId && !sameLiveStream) {
            return false;
        }
        if ((typeof playbackRetryTimer !== 'undefined' && playbackRetryTimer) ||
            (typeof shakaDecodeRecoveryTimer !== 'undefined' && shakaDecodeRecoveryTimer)) {
            return false;
        }
        var hasActiveStream = Boolean(
            (typeof isPlaybackHealthy !== 'undefined' && isPlaybackHealthy) ||
            (typeof activePlaybackBackend !== 'undefined' && activePlaybackBackend !== 'none') ||
            (typeof avplayPrepareInFlight !== 'undefined' && avplayPrepareInFlight) ||
            (typeof shakaInstance !== 'undefined' && shakaInstance)
        );
        return hasActiveStream;
    }

    function tryResumeAlreadyPlayingItem(entry) {
        if (!canResumeAlreadyPlayingItem(entry)) {
            return false;
        }
        if (typeof isPaused !== 'undefined' && isPaused) {
            if (typeof togglePlayPause === 'function') {
                togglePlayPause();
            } else {
                isPaused = false;
            }
        }
        setOverlayVisible(false);
        return true;
    }

    function activateCurrentItemSelection() {
        var sel = currentItems[itemIdx];
        if (!sel) {
            if (itemFilterText) {
                itemFilterText = '';
                applyColumnFilters();
                renderUI();
                showToast('Item filter cleared');
                return;
            }
            var emptyCat = currentCats[catIdx];
            var emptyCatId = emptyCat ? String(emptyCat.id) : '*';
            if (emptyCatId !== 'fav' && emptyCatId !== 'rec' && emptyCatId !== 'cont' && !vodLoading && !liveCatalogLoading && !seriesLoading) {
                if (deferredCatPending) {
                    showToast('📂 Loading ' + (emptyCat && emptyCat.title ? emptyCat.title : 'Catalog') + '...');
                } else {
                    showToast('🔄 Retrying category reload...');
                }
                loadedCatSignature = '';
                selectCategory(catIdx, true, true);
            }
            return;
        }
        if (typeof isVodDetailsEligibleItem === 'function' && isVodDetailsEligibleItem(sel) && typeof openVodDetailsModal === 'function') {
            lockedPreviewItem = sel;
            if (!isPosterGridActive()) {
                updatePreviewPanel(true);
            }
            openVodDetailsModal(sel);
            return;
        }
        if (isPosterGridActive() && (!lockedPreviewItem || String(lockedPreviewItem.id) !== String(sel.id))) {
            lockedPreviewItem = sel;
            updatePreviewPanel(true);
            showToast('📋 Loaded details for ' + (sel.name || 'item') + ' — Press OK again to play');
            return;
        }
        lockedPreviewItem = sel;
        updatePreviewPanel(true);
        if (sel.isSeries && !sel.isEpisode) {
            stepIntoSeries(sel);
        } else if (tryResumeAlreadyPlayingItem(sel)) {
            return;
        } else {
            if ((sel.isVod || sel.isEpisode) && !sel._resumeChoiceResolved && (window._parentalUnlocked || !isAdultContentItem(sel))) {
                var savedResForPrompt = getResumeInfo(sel.id);
                if (typeof openResumePromptModal === 'function' && openResumePromptModal(sel, savedResForPrompt)) {
                    return;
                }
            }
            if (window._parentalUnlocked || !isAdultContentItem(sel)) {
                setOverlayVisible(false);
            }
            playItem(sel);
        }
    }

    function updateVirtualScrollIndicator(container, totalLen, startIdx, endIdx) {
        if (!container || !container.parentNode) {
            return;
        }
        var thumb = container._vscrollThumb;
        if (!thumb) {
            thumb = document.createElement('div');
            thumb.className = 'vscroll-thumb';
            container.parentNode.appendChild(thumb);
            container._vscrollThumb = thumb;
        }
        var winCount = endIdx - startIdx;
        if (totalLen <= winCount || totalLen <= 0) {
            if (thumb._lastOpacity !== '0') {
                thumb.style.opacity = '0';
                thumb._lastOpacity = '0';
            }
            return;
        }
        var thumbHeightPct = Math.max(8, Math.min(82, (winCount / totalLen) * 85));
        var maxScrollStart = Math.max(1, totalLen - winCount);
        var thumbTopPct = 8 + Math.min(84 - thumbHeightPct, (startIdx / maxScrollStart) * (84 - thumbHeightPct));
        var topStr = thumbTopPct.toFixed(1) + '%';
        var heightStr = thumbHeightPct.toFixed(1) + '%';
        if (thumb._lastTop !== topStr) {
            thumb.style.top = topStr;
            thumb._lastTop = topStr;
        }
        if (thumb._lastHeight !== heightStr) {
            thumb.style.height = heightStr;
            thumb._lastHeight = heightStr;
        }
        if (thumb._lastOpacity !== '0.65') {
            thumb.style.opacity = '0.65';
            thumb._lastOpacity = '0.65';
        }
    }

    function getChannelStationMonogram(name) {
        var clean = String(name || '')
            .replace(/^(?:#?\d{1,4}\s*[.):\-]\s*)+/, '')
            .replace(/^(?:\[[A-Z0-9+-]{2,5}\]|\([A-Z0-9+-]{2,5}\)|[A-Z0-9]{2,4}\s*[:|\-])\s*/i, '')
            .replace(/^(?:#?\d{1,4}\s*[.):\-]\s*)+/, '')
            .trim();
        if (!clean) {
            return 'TV';
        }
        if (/18\+|\+18|adult|xxx/i.test(clean)) {
            return '18+';
        }
        if (/canal\+/i.test(clean)) {
            return 'C+';
        }
        var strippedQuality = clean.replace(/\b(?:UHD|FHD|HD|SD|4K|8K|HEVC|RAW|50FPS|60FPS)\b/gi, ' ').trim();
        var targetStr = strippedQuality || clean;
        var words = targetStr.replace(/[^a-zA-Z0-9+\s]/g, ' ').split(/\s+/).filter(Boolean);
        if (words.length >= 2) {
            var c1 = words[0].charAt(0).toUpperCase();
            var c2 = words[1].charAt(0).toUpperCase();
            return c1 + c2;
        }
        if (words.length === 1) {
            return words[0].slice(0, 3).toUpperCase();
        }
        return targetStr.slice(0, 3).toUpperCase();
    }

    var failedLogoUrlCache = {};
    var failedLogoUrlCount = 0;

    function markLogoUrlFailed(rawUrl) {
        var u = String(rawUrl || '').trim();
        if (!u || failedLogoUrlCache[u]) {
            return;
        }
        if (failedLogoUrlCount >= 500) {
            failedLogoUrlCache = {};
            failedLogoUrlCount = 0;
        }
        failedLogoUrlCache[u] = 1;
        failedLogoUrlCount++;
    }

    function isLogoUrlFailed(rawUrl) {
        var u = String(rawUrl || '').trim();
        return Boolean(u && failedLogoUrlCache[u]);
    }

    function isBlockedImgurPlaceholder(imgEl) {
        if (!imgEl) {
            return false;
        }
        var s = String(imgEl.currentSrc || imgEl.src || '').toLowerCase();
        if (s.indexOf('imgur.com') === -1) {
            return false;
        }
        var w = Number(imgEl.naturalWidth) || 0;
        var h = Number(imgEl.naturalHeight) || 0;
        return (w === 336 && h === 478) || (w === 161 && h === 81);
    }

    var deferredImgWaveTimer = null;

    function flushDeferredCardImages() {
        if (deferredImgFlushTimer) {
            clearTimeout(deferredImgFlushTimer);
            deferredImgFlushTimer = null;
        }
        if (deferredImgWaveTimer) {
            clearTimeout(deferredImgWaveTimer);
            deferredImgWaveTimer = null;
        }
        isFastNavigating = false;
        if (typeof hydrateVisibleInlineEpgRows === 'function') {
            hydrateVisibleInlineEpgRows();
        }
        var priorityQueue = [];
        var normalQueue = [];
        var targets = [itemsListEl, miniZapListEl, searchResultsContainer];
        for (var t = 0; t < targets.length; t++) {
            var root = targets[t];
            if (!root || !root.querySelectorAll) {
                continue;
            }
            var deferredImgs = root.querySelectorAll('img[data-deferred-src]');
            for (var d = 0; d < deferredImgs.length; d++) {
                var dImg = deferredImgs[d];
                var isSelCard = Boolean(dImg.parentNode && dImg.parentNode.parentNode &&
                    dImg.parentNode.parentNode.classList && dImg.parentNode.parentNode.classList.contains('selected'));
                if (isSelCard) {
                    priorityQueue.push(dImg);
                } else {
                    normalQueue.push(dImg);
                }
            }
        }
        var queue = priorityQueue.concat(normalQueue);
        if (queue.length === 0) {
            return;
        }
        var waveCursor = 0;
        var waveBatchSize = 3;
        function pumpNextImageWave() {
            deferredImgWaveTimer = null;
            if (isFastNavigating) {
                return;
            }
            var loadedThisWave = 0;
            while (waveCursor < queue.length && loadedThisWave < waveBatchSize) {
                var imgNode = queue[waveCursor++];
                if (!imgNode || !imgNode.parentNode) {
                    continue;
                }
                if (document && document.body && typeof document.body.contains === 'function' && !document.body.contains(imgNode)) {
                    continue;
                }
                var dSrc = imgNode.getAttribute('data-deferred-src');
                imgNode.removeAttribute('data-deferred-src');
                if (dSrc && !imgNode.getAttribute('src')) {
                    if (isLogoUrlFailed(dSrc)) {
                        if (typeof imgNode.onerror === 'function') {
                            imgNode.onerror({ currentTarget: imgNode, target: imgNode });
                        }
                        continue;
                    }
                    imgNode.src = dSrc;
                    loadedThisWave++;
                }
            }
            if (waveCursor < queue.length) {
                deferredImgWaveTimer = setTimeout(pumpNextImageWave, isLegacyTizen4Device ? 85 : 55);
            }
        }
        pumpNextImageWave();
    }

    function scheduleDeferredImageFlush(delayMs) {
        if (deferredImgFlushTimer) {
            clearTimeout(deferredImgFlushTimer);
        }
        deferredImgFlushTimer = setTimeout(flushDeferredCardImages, typeof delayMs === 'number' ? delayMs : (isLegacyTizen4Device ? 180 : 120));
    }

    function markFastNavActivity() {
        isFastNavigating = true;
        if (deferredImgWaveTimer) {
            clearTimeout(deferredImgWaveTimer);
            deferredImgWaveTimer = null;
        }
        if (fastNavIdleTimer) {
            clearTimeout(fastNavIdleTimer);
        }
        fastNavIdleTimer = setTimeout(function() {
            fastNavIdleTimer = null;
            flushDeferredCardImages();
        }, isLegacyTizen4Device ? 200 : 140);
    }
