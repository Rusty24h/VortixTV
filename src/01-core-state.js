'use strict';
    var PROXY_URL = 'http://127.0.0.1:3001';
    var FALLBACK_PROXY_URL = 'http://127.0.0.1:3000';
    var DEFAULT_SERVICE_ID = 'vortixtvv2.StalkerProxy';
    var SERVICE_ID = DEFAULT_SERVICE_ID;
    function tr(key, vars, fallback) {
        if (typeof window !== 'undefined' && window.VortixI18n && typeof window.VortixI18n.t === 'function') {
            return window.VortixI18n.t(key, vars);
        }
        return (typeof fallback === 'string') ? fallback : String(key || '');
    }
    function getModeDisplayTitle(m) {
        if (!m) {
            return '';
        }
        var mapKey = 'mode_' + String(m.id || '');
        if (typeof window !== 'undefined' && window.VortixI18n && window.VortixI18n.TRANSLATIONS && window.VortixI18n.TRANSLATIONS.en && window.VortixI18n.TRANSLATIONS.en[mapKey]) {
            return tr(mapKey, null, m.title);
        }
        return String(m.title || '');
    }
    function getVirtualCategoryDisplayTitle(c) {
        if (!c) {
            return '';
        }
        var cid = String(c.id || '');
        var raw = String(c.title || '');
        if (cid === '*') {
            if (raw === 'All Channels') {
                return tr('vcat_all_channels', null, raw);
            }
            if (raw === 'All Movies') {
                return tr('vcat_all_movies', null, raw);
            }
            if (raw === 'All Series') {
                return tr('vcat_all_series', null, raw);
            }
        }
        if (cid === 'new' && raw.indexOf('Recently Added') !== -1) {
            return '🆕 ' + tr('vcat_recent', null, 'Recently Added');
        }
        if (cid === 'fav' && raw.indexOf('Favorites') !== -1) {
            return '★ ' + tr('vcat_favorites', null, 'Favorites');
        }
        if (cid === 'cont' && raw.indexOf('Continue Watching') !== -1) {
            return '▶ ' + tr('vcat_continue_watching', null, 'Continue Watching');
        }
        if ((cid === 'history' || cid === 'rec') && raw.indexOf('History') !== -1) {
            return (cid === 'rec' ? '⏱ ' : '🕘 ') + tr('vcat_history', null, 'History');
        }
        return raw;
    }
    function resolveLocalServiceId() {
        try {
            if (typeof tizen !== 'undefined' && tizen.application && typeof tizen.application.getCurrentApplication === 'function') {
                var curApp = tizen.application.getCurrentApplication();
                var pkgId = curApp && curApp.appInfo && curApp.appInfo.packageId ? String(curApp.appInfo.packageId).trim() : '';
                if (pkgId) {
                    SERVICE_ID = pkgId + '.StalkerProxy';
                    return SERVICE_ID;
                }
            }
        } catch (eSvcId) {}
        return SERVICE_ID || DEFAULT_SERVICE_ID;
    }
    var modes = [
        { id: 'home', title: 'Home', icon: '', svgIcon: 'home' },
        { id: 'live', title: 'Live TV', icon: '', svgIcon: 'tv' },
        { id: 'vod', title: 'Movies', icon: '', svgIcon: 'film' },
        { id: 'series', title: 'Series', icon: '', svgIcon: 'layers' },
        { id: 'search', title: 'Search', icon: '', svgIcon: 'search' },
        { id: 'profiles', title: 'Profiles', icon: '', svgIcon: 'users' },
        { id: 'settings', title: 'Settings', icon: '', svgIcon: 'sliders' },
        { id: 'exit', title: 'Exit App', icon: '', svgIcon: 'power' }
    ];
    function getModeSvgMarkup(svgIcon) {
        if (svgIcon === 'home') {
            return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/></svg>';
        }
        if (svgIcon === 'tv') {
            return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>';
        }
        if (svgIcon === 'film') {
            return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="18" rx="2"/><line x1="7" y1="3" x2="7" y2="21"/><line x1="17" y1="3" x2="17" y2="21"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7.5" x2="7" y2="7.5"/><line x1="2" y1="16.5" x2="7" y2="16.5"/><line x1="17" y1="7.5" x2="22" y2="7.5"/><line x1="17" y1="16.5" x2="22" y2="16.5"/></svg>';
        }
        if (svgIcon === 'layers') {
            return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/></svg>';
        }
        if (svgIcon === 'search') {
            return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7.5"/><line x1="20.5" y1="20.5" x2="16.4" y2="16.4"/></svg>';
        }
        if (svgIcon === 'users') {
            return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
        }
        if (svgIcon === 'sliders') {
            return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>';
        }
        if (svgIcon === 'power') {
            return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><path d="M12 2v10"/><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/></svg>';
        }
        return '';
    }
    function getModeIndexById(targetId) {
        for (var m = 0; m < modes.length; m++) {
            if (modes[m] && modes[m].id === targetId) {
                return m;
            }
        }
        return 0;
    }
    function getPosterGridCols() {
        return 4;
    }
    function shouldStopPlaybackOnModeSwitch(targetModeId, playbackState) {
        var st = playbackState || {};
        if (!st.hasPlayback) {
            return false;
        }
        var target = String(targetModeId || '');
        var isTargetLive = (target === 'live');
        var isTargetVod = (target === 'vod' || target === 'series');
        if (!isTargetLive && !isTargetVod) {
            return false;
        }
        var isPlayingVodMedia = Boolean(st.isVodOrSeries);
        if (!isPlayingVodMedia && isTargetVod) {
            return true;
        }
        if (isPlayingVodMedia && isTargetLive) {
            return true;
        }
        return false;
    }
    function isCinemaGridActive() {
        return Boolean(
            typeof isPosterGridActive === 'function' &&
            isPosterGridActive() &&
            (typeof settingsOpen === 'undefined' || !settingsOpen) &&
            !homeHubOpen
        );
    }
    function shouldAutoPrefetchXmltvOnLaunch(opts) {
        var o = opts || {};
        var urls = Array.isArray(o.xmltvUrls) ? o.xmltvUrls : [];
        if (urls.length === 0) {
            return false;
        }
        var provider = String(o.providerType || '').toLowerCase();
        // Xtream servers routinely expose 50-150 MB uncompressed xmltv.php files while already
        // serving lightweight per-channel get_short_epg / get_simple_data_table endpoints.
        // Skip auto-downloading xmltv.php on Xtream launch unless the user configured a custom EPG URL.
        if (provider === 'xtream' && !o.hasCustomXmltv) {
            return false;
        }
        return true;
    }
    function shouldDeferHeavyBackgroundWork(opts) {
        var o = opts || {};
        if (o.avplayPrepareInFlight || o.avplayBufferingActive || o.liveCatalogLoading) {
            return true;
        }
        if (!o.hasActivePlayback || o.isVodOrCatchup) {
            return false;
        }
        if (o.isLikely4k) {
            return true;
        }
        if (!o.uiVisible) {
            if (o.isLegacyTizen4) {
                return true;
            }
            var ageMs = (typeof o.playbackAgeMs === 'number' && isFinite(o.playbackAgeMs)) ? o.playbackAgeMs : 0;
            if (ageMs < 15000) {
                return true;
            }
        }
        return false;
    }
    function isActive4kLivePlayback() {
        if (!currentPlayingItem || isPlayingVod || isPlayingCatchup || activePlaybackBackend === 'none') {
            return false;
        }
        return Boolean(typeof isLikely4kContent === 'function' && isLikely4kContent(currentPlayingItem, currentPlaybackRawUrl || ''));
    }
    function isHeavyBackgroundWorkDeferredNow() {
        var hasPlay = Boolean(currentPlayingItem && (activePlaybackBackend !== 'none' || avplayPrepareInFlight || avplayConnectStartedAt > 0));
        var startedTs = playbackStartedAt > 0 ? playbackStartedAt : avplayConnectStartedAt;
        var ageMs = (hasPlay && startedTs > 0) ? Math.max(0, Date.now() - startedTs) : 0;
        return shouldDeferHeavyBackgroundWork({
            uiVisible: Boolean(uiVisible),
            hasActivePlayback: hasPlay,
            isVodOrCatchup: Boolean(isPlayingVod || isPlayingCatchup),
            isLikely4k: isActive4kLivePlayback(),
            isLegacyTizen4: Boolean(typeof isLegacyTizen4Device !== 'undefined' && isLegacyTizen4Device),
            playbackAgeMs: ageMs,
            avplayPrepareInFlight: Boolean(avplayPrepareInFlight),
            avplayBufferingActive: Boolean(typeof avplayBufferingActive !== 'undefined' && avplayBufferingActive),
            liveCatalogLoading: Boolean(liveCatalogLoading)
        });
    }
    var modeIdx = getModeIndexById('live');
    var lastContentModeIdx = getModeIndexById('live');
    var catIdx = 0;
    var itemIdx = 0;
    var infoActionIdx = 0;
    var activeCol = 'cats';
    var itemsHeaderBtnFocused = false;
    var homeHubOpen = false;
    var homeHubShelfIdx = 0;
    var homeHubCardIdx = 0;
    var homeHubShelves = [];
    var homeHubPanelEl = document.getElementById('home-hub-panel');
    var liveGenres = [];
    var allChannels = [];
    var allChannelsFullLoaded = false;
    var searchAutoFocusResultsPending = false;
    var vodCats = [];
    var seriesCats = [];
    var rawCats = [];
    var rawItems = [];
    var currentCats = [];
    var currentItems = [];
    var catFilterText = '';
    var itemFilterText = '';
    var currentSort = 'added';
    var vodPage = 1;
    var vodLoading = false;
    var vodHasMore = true;
    var liveGenrePaged = false;
    var liveCatalogLoading = false;
    var loadedCatSignature = '';
    var catHoverTimer = null;
    var seriesStack = [];
    var isPlayingVod = false;
    var isPlayingCatchup = false;
    var isPaused = false;
    var isPlaybackHealthy = false;
    var hasActivePlaybackError = false;
    var currentPlayingItem = null;
    var previousLiveChannel = null;
    var retryCount = 0;
    var playSessionId = 0;
    var playbackRetryTimer = null;
    var playbackRetrySessionId = -1;
    var bufferingWatchdogTimer = null;
    var bufferingWatchdogIsInterval = false;
    var avPlayerEl = document.getElementById('av-player');
    var shakaVideoEl = document.getElementById('shaka-video');
    var shakaInstance = null;
    var activeShakaTeardownPromise = null;
    var shakaPolyfillsInstalled = false;
    var activePlaybackBackend = 'none'; // 'none' | 'avplay' | 'shaka'
    var avplaySessionOpened = false;
    var avplayPrepareInFlight = false;
    var avplayActiveUrl = '';
    var avplayLastClosedAt = 0;
    var avplayOpenDeferTimer = null;
    var avplayDeferredCloseTimer = null;
    var avplayPostPlaySyncTimer = null;
    var avplayDisplayRectSyncTimer = null;
    var avplayFirstFrameRectSynced = false;
    var avplayPreparedRectKey = '';
    var avplayPreparedRectMode = '';
    var avplayAppliedNativeMode = '';
    var avplayLastAppliedRectKey = '';
    var avplayRectReopenTimer = null;
    var avplayRectReopenInFlight = false;
    var avplayBufferingActive = false;
    var avplayLastBufferingOsdAt = 0;
    var avplayConnectStartedAt = 0;
    var healthyHistoryPersistTimer = null;
    var lastPlayItemKey = '';
    var lastPlayItemAt = 0;
    var isLocalProxyReachable = false;
    var lastProxyHealthyAt = 0;
    var lastProxyWakeError = '';
    var activeWrtServiceHandle = null;
    var cachedTvLanIp = '';
    var serviceBannerAutoHideTimer = null;
    var proxyRecoveryTimer = null;
    var proxyRecoveryAttempts = 0;
    var activeProxyVerifyPromise = null;
    var shakaStallTimer = null;
    var shakaLastProgressTime = -1;
    var shakaLastProgressAt = 0;
    var shakaLastActivityAt = 0;
    var shakaLoadStartAt = 0;
    var shakaLastVideoErrAt = 0;
    var shakaDecodeRecoveryCount = 0;
    var shakaDecodeRecoveryTimer = null;
    var shakaEndedLoopCount = 0;
    var shakaLastEndedAt = 0;
    var shakaUserPaused = false;
    var shakaPlayChain = Promise.resolve();
    var shakaPendingResumeMs = 0;
    var shakaPdtFallbackUrls = {};
    var shakaSafeMaxHeightByUrl = {};
    var shakaManualHeightPref = Number(localStorage.getItem('cfg_shaka_max_height')) || 0;
    var shakaLastActiveHeight = 0;
    var shakaVariantHeights = [];
    var shakaCueTrackBound = null;
    var shakaCueTrackHandler = null;
    var shakaActiveTextDisplayer = null;
    var currentAspect = 'PLAYER_DISPLAY_MODE_LETTER_BOX';
    var audioTracks = [];
    var audioIdx = 0;
    var textTracks = [];
    var textIdx = -1;
    var subtitlesEnabled = true;
    var subtitleClearTimer = null;
    var currentPlaybackRawUrl = '';
    var probedTrackMetaByUrl = {};
    var trackMetaProbeInFlight = {};
    var tracksModalTargetItem = null;
    var previewTrackProbeCache = {};
    var previewTrackProbeInFlight = {};
    var previewResolvedUrlCache = {};
    var previewProbeDebounceTimer = null;
    var vodDurationMs = 0;
    var vodCurrentMs = 0;
    var seekTargetMs = null;
    var seekDebounceTimer = null;
    var vodSeekStreakCount = 0;
    var vodSeekLastDir = 0;
    var vodSeekLastTapAt = 0;
    var vodSeekLastStepMs = 0;
    var vodSeekInFlight = false;
    var vodQueuedSeekMs = null;
    var vodSeekWatchdogTimer = null;
    var vodSeekLoadingVisualTimer = null;
    var vodSeekAttemptToken = 0;
    var vodSessionResumedFromMs = 0;
    var vodSeekDragging = false;
    var vodSeekHoverActive = false;
    var nextEpCandidate = null;
    var nextEpTimer = null;
    var nextEpCountdown = 0;
    var nextEpDismissedForId = null;
    var uiVisible = true;
    var zapTimeout = null;
    var pendingZapIdx = -1;
    var pendingZapListRef = null;
    var pendingZapTargetId = '';
    var pendingZapTargetItem = null;
    var pendingZapRapidCount = 0;
    var pendingZapLastStepTs = 0;
    var catPrefixModalOpen = false;
    var catPrefixModalMode = 'live';
    var catPrefixGroups = [];
    var catPrefixSelectedMap = {};
    var catPrefixFocusZone = 'grid';
    var catPrefixGridIdx = 0;
    var catPrefixActionIdx = 0;
    var catPrefixLoading = false;
    var catsHeaderBtnFocused = false;
    var vodDetailsSeasons = [];
    var vodDetailsSeasonIdx = 0;
    var vodDetailsEpisodes = [];
    var vodDetailsEpIdx = 0;
    var vodDetailsSeasonsLoading = false;
    var vodDetailsSimilarItems = [];
    var vodDetailsSimilarIdx = 0;
    var vodDetailsSeasonBtns = [];
    var vodDetailsEpCards = [];
    var vodDetailsSimilarCards = [];
    var osdTimeout = null;
    var previewEpgTimeout = null;
    var numBuffer = '';
    var numTimeout = null;
    var exitConfirmPending = false;
    var exitConfirmTimeout = null;
    var exitModalOpen = false;
    var exitModalFocusIdx = 0;
    var kofiModalOpen = false;
    var releaseNotifyModalOpen = false;
    var releaseNotifyAutoCloseTimer = null;
    var releaseNotifyCountdownTimer = null;
    var releaseNotifyRemainingSec = 10;
    var releasePromptShownForVersion = '';
    var latestGithubReleaseInfo = null;
    var pendingReleaseNotifyAfterKofi = null;
    var KOFI_SUPPORT_URL = 'https://ko-fi.com/rusty24h';
    var KOFI_PROMPT_STORAGE_KEY = 'vortixtv_kofi_prompt_seen';
    var APP_GITHUB_URL = 'https://github.com/Rusty24h/VortixTV';
    var GITHUB_RELEASES_API_URL = 'https://api.github.com/repos/Rusty24h/VortixTV/releases/latest';
    var isAppExiting = false;
    var hasAutoResumedOnBoot = false;
    var userInteractedSinceBoot = false;
    var shortEpgCache = {};
    var shortEpgKeys = [];
    var fullEpgCache = {};
    var seriesLoading = false;
    var lastKeyRepeatTime = 0;
    var favLiveCache = null;
    var favVodCache = null;
    var favSeriesCache = null;
    var favLookupCache = { live: null, vod: null, series: null };
    var watchedLookupCache = null;
    var vodResumeCache = null;
    var pinnedCatsCache = {};
    var pinnedCatsMapCache = {};
    var hiddenCatsCache = {};
    var hiddenCatsMapCache = {};
    var hiddenItemsCache = {};
    var hiddenItemsMapCache = {};
    var showHiddenEntries = false;
    var activeSeriesSeasons = [];
    var activeSeriesPlaylist = [];
    var playingEpisodeList = [];
    var playbackStartedAt = 0;
    var channelPrefsCache = null;
    var hasAppliedSavedTrackPrefs = false;
    var xmltvCache = {};
    var recLiveCache = null;
    var recVodCache = null;
    var ADULT_RE = /adult|xxx|18\+|\+18|18\||for adults|erotic|porn/i;
    var layoutEnforced = false;
    var genreChannelCounts = {};
    var genreChannelsMap = {};
    var pagedLiveGenresMap = {};
    var channelByIdMap = {};
    var channelByNumMap = {};
    var previewDebounceTimer = null;
    var miniZapEpgDebounceTimer = null;
    var epgGridFetchDebounceTimer = null;
    var epgStepDebounceTimer = null;
    var inFlightShortEpgPromises = {};
    var isFastNavigating = false;
    var fastNavIdleTimer = null;
    var navRenderRafId = null;
    var pendingNavRenderItems = false;
    var pendingNavRenderCats = false;
    var deferredImgFlushTimer = null;
    var cachedLogoPriorityPref = '';
    function detectLegacyTizenOs4(uaOverride, coresOverride) {
        var ua = String(uaOverride !== undefined ? uaOverride : ((typeof navigator !== 'undefined' && navigator.userAgent) || ''));
        var tizenMatch = /Tizen\s+(\d+)(?:\.(\d+))?/i.exec(ua);
        if (tizenMatch) {
            var majorTz = Number(tizenMatch[1]);
            if (isFinite(majorTz) && majorTz > 0 && majorTz <= 5) {
                return true;
            }
            if (isFinite(majorTz) && majorTz >= 6) {
                return false;
            }
        }
        var chromeMatch = /Chrome\/(\d+)/i.exec(ua);
        if (chromeMatch) {
            var chromeMajor = Number(chromeMatch[1]);
            if (isFinite(chromeMajor) && chromeMajor > 0 && chromeMajor <= 69) {
                return true;
            }
        }
        if (/SMART-TV|Maple|SamsungBrowser/i.test(ua)) {
            var cores = coresOverride !== undefined ? Number(coresOverride) : (typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? Number(navigator.hardwareConcurrency) : 0);
            if (cores > 0 && cores <= 4) {
                return true;
            }
        }
        return false;
    }
    var isLegacyTizen4Device = detectLegacyTizenOs4();
    var playerVolume = Number(localStorage.getItem('cfg_volume') || 100);
    var playerMuted = false;
    var toastTimeout = null;
    var accountInfoText = '';
    var quickActionButtons = [];
    var allQuickActionPills = [];
    var moreToolsExpanded = false;
    var lastQuickActionSig = '';
    var posterLoadTimer = null;
    var warmPreloadTimer = null;
    var connTestReqId = 0;

    // Settings Modal 2D Grid State
    var settingsOpen = false;
    var settingsRow = 0;
    var settingsCol = 0;
    var settingsLastColRatio = 0;
    var imeActive = false;
    var profiles = [];
    var activeProfileId = '';
    var editingProfileIndex = 0;

    // Parental PIN Modal State
    var pinModalOpen = false;
    var pinModalRow = 0;
    var pinModalCol = 0;
    var pinModalCallback = null;

    // Search Modal State
    var searchOpen = false;
    var searchFocusArea = 'input';
    var searchIdx = 0;
    var searchResults = [];
    var searchDebounce = null;
    var searchSeq = 0;
    var searchScopeFilter = 'all';
    var searchScopeIdx = 0;
    var searchAsyncPending = false;
    var searchCountsSummary = null;

    // Filter Modal 2D Grid State
    var filterOpen = false;
    var filterRow = 0;
    var filterCol = 0;
    var filterTargetCol = 'items';
    var filterInitialText = '';
    var xmltvAutoRefreshTimer = null;
    var XMLTV_BACKGROUND_REFRESH_MS = 21600000;
    var XMLTV_CHECK_INTERVAL_MS = 1800000;

    // Full EPG Modal State
    var epgModalOpen = false;
    var epgModalChannel = null;
    var epgModalItems = [];
    var epgModalIdx = 0;
    var epgViewMode = 'list';
    var epgGridChannels = [];
    var epgGridProgramsByCh = {};
    var epgGridChIdx = 0;
    var epgGridSlotIdx = 0;
    var epgGridWindowStartSec = 0;
    var scheduledDvrList = [];
    var backupSyncTimer = null;
    var settingsRightStartRow = 5;

    // Interactive Audio & Subtitle Track Picker Modal State
    var tracksModalOpen = false;
    var tracksModalMode = 'audio';
    var tracksModalTab = 'audio';
    var tracksFocusZone = 'list';
    var tracksSearchCol = 2;
    var tracksAudioSyncCol = 0;
    var tracksTabOrder = ['audio', 'sub', 'style'];
    var tracksOnlineSearchResults = [];
    var tracksModalItems = [];
    var tracksModalIdx = 0;
    var SUBTITLE_COLOR_ORDER = ['white', 'warm', 'yellow', 'amber', 'cyan', 'sky', 'green', 'pink'];
    var SUBTITLE_COLOR_META = {
        white: { label: 'Pure White', hex: '#ffffff', rgb: '255, 255, 255' },
        warm: { label: 'Warm Ivory', hex: '#fef3c7', rgb: '254, 243, 199' },
        yellow: { label: 'Cinema Yellow', hex: '#fde047', rgb: '253, 224, 71' },
        amber: { label: 'Golden Amber', hex: '#fbbf24', rgb: '251, 191, 36' },
        cyan: { label: 'Crisp Cyan', hex: '#67e8f9', rgb: '103, 232, 249' },
        sky: { label: 'Soft Sky', hex: '#7dd3fc', rgb: '125, 211, 252' },
        green: { label: 'Mint Green', hex: '#4ade80', rgb: '74, 222, 128' },
        pink: { label: 'Soft Rose', hex: '#f9a8d4', rgb: '249, 168, 212' }
    };
    var SUBTITLE_BG_COLOR_META = {
        black: { label: 'Black', rgb: '0, 0, 0' },
        slate: { label: 'Slate', rgb: '15, 23, 42' },
        navy: { label: 'Navy', rgb: '10, 24, 58' },
        charcoal: { label: 'Charcoal', rgb: '28, 25, 23' }
    };
    var SUBTITLE_FONT_META = {
        sans: { label: 'Modern Sans', family: "'Inter', 'Segoe UI', Roboto, Arial, sans-serif", weight: '700' },
        bold: { label: 'Bold TV', family: "'Inter', 'Segoe UI', Roboto, Arial, sans-serif", weight: '800' },
        serif: { label: 'Cinema Serif', family: "Georgia, 'Times New Roman', serif", weight: '700' },
        mono: { label: 'Clean Mono', family: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", weight: '700' }
    };
    var SUBTITLE_EDGE_META = {
        shadow: { label: 'Shadow', css: '0 2px 6px rgba(0,0,0,0.96), 0 0 12px rgba(0,0,0,0.85)' },
        outline: { label: 'Outline', css: '-2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, 0 -2px 0 #000, 0 2px 0 #000, -2px 0 0 #000, 2px 0 0 #000, 0 4px 10px rgba(0,0,0,0.9)' },
        glow: { label: 'Soft Glow', css: '0 0 14px rgba(0,0,0,0.98), 0 3px 16px rgba(0,0,0,0.92)' },
        raised: { label: 'Raised', css: '0 -1px 0 rgba(255,255,255,0.35), 0 2px 0 rgba(0,0,0,0.95), 0 4px 8px rgba(0,0,0,0.9)' },
        none: { label: 'None', css: 'none' }
    };
    var SUBTITLE_STYLE_PRESETS = {
        studio: { color: 'white', size: 'normal', font: 'sans', textOpacity: 100, bgOpacity: 0, bgColor: 'black', edge: 'shadow', pos: 'standard' },
        glass: { color: 'white', size: 'large', font: 'sans', textOpacity: 100, bgOpacity: 25, bgColor: 'slate', edge: 'outline', pos: 'standard' },
        cinema: { color: 'yellow', size: 'large', font: 'bold', textOpacity: 100, bgOpacity: 0, bgColor: 'black', edge: 'outline', pos: 'standard' },
        contrast: { color: 'warm', size: 'xl', font: 'bold', textOpacity: 100, bgOpacity: 100, bgColor: 'black', edge: 'none', pos: 'standard' }
    };
    var subtitleColor = localStorage.getItem('cfg_sub_color') || 'white';
    if (subtitleColor === 'magenta') { subtitleColor = 'pink'; }
    if (!SUBTITLE_COLOR_META[subtitleColor]) { subtitleColor = 'white'; }
    var subtitleSize = localStorage.getItem('cfg_sub_size') || 'normal';
    if (subtitleSize !== 'small' && subtitleSize !== 'normal' && subtitleSize !== 'large' && subtitleSize !== 'xl') { subtitleSize = 'normal'; }
    var subtitleBg = localStorage.getItem('cfg_sub_bg') || 'semi';
    var savedSubBgOpRaw = localStorage.getItem('cfg_sub_bg_opacity');
    var subtitleBgOpacity = (savedSubBgOpRaw !== null && savedSubBgOpRaw !== '') ?
        Number(savedSubBgOpRaw) :
        (subtitleBg === 'none' || subtitleBg === 'outline' ? 0 : (subtitleBg === 'solid' ? 100 : 75));
    if (subtitleBgOpacity !== 0 && subtitleBgOpacity !== 25 && subtitleBgOpacity !== 50 && subtitleBgOpacity !== 75 && subtitleBgOpacity !== 100) {
        subtitleBgOpacity = 75;
    }
    var subtitleBgColor = localStorage.getItem('cfg_sub_bg_color') || 'black';
    if (!SUBTITLE_BG_COLOR_META[subtitleBgColor]) { subtitleBgColor = 'black'; }
    var savedSubEdgeRaw = localStorage.getItem('cfg_sub_edge');
    var subtitleEdge = savedSubEdgeRaw || (subtitleBg === 'outline' ? 'outline' : 'shadow');
    if (!SUBTITLE_EDGE_META[subtitleEdge]) { subtitleEdge = 'shadow'; }
    var subtitleFont = localStorage.getItem('cfg_sub_font') || 'sans';
    if (!SUBTITLE_FONT_META[subtitleFont]) { subtitleFont = 'sans'; }
    var subtitleTextOpacity = Number(localStorage.getItem('cfg_sub_text_opacity') || 100);
    if (subtitleTextOpacity !== 100 && subtitleTextOpacity !== 90 && subtitleTextOpacity !== 75 && subtitleTextOpacity !== 50) {
        subtitleTextOpacity = 100;
    }
    var subtitlePos = localStorage.getItem('cfg_sub_pos') || 'standard';
    if (subtitlePos !== 'low' && subtitlePos !== 'standard' && subtitlePos !== 'high' && subtitlePos !== 'top') { subtitlePos = 'standard'; }
    var subtitleOffsetPx = Math.max(-60, Math.min(120, Math.round((Number(localStorage.getItem('cfg_sub_offset_px')) || 0) / 10) * 10));
    var subtitleDualEnabled = localStorage.getItem('cfg_sub_dual_enabled') === 'on';
    var subtitleSecondaryLang = localStorage.getItem('cfg_sub_secondary_lang') || 'eng';
    var subtitleDelayMs = Math.max(-5000, Math.min(5000, Math.round((Number(localStorage.getItem('cfg_sub_delay')) || 0) / 250) * 250));
    window._subtitleDelayMs = subtitleDelayMs;
    var subtitleDelayTimer = null;
    var clockFormatPref = (localStorage.getItem('cfg_clock_format') === '12h') ? '12h' : '24h';
    var hideEmptyCatsPref = localStorage.getItem('cfg_hide_empty_cats') === 'on';
    var hideAdultCatsPref = localStorage.getItem('cfg_hide_adult_cats') === 'on';
    var hideLockedPreviewsPref = localStorage.getItem('cfg_hide_locked_previews') !== 'off';
    var autoPlayNextPref = localStorage.getItem('cfg_autoplay_next') !== 'off';
    var nextEpCountdownSecPref = Number(localStorage.getItem('cfg_next_ep_countdown')) || 10;
    if (nextEpCountdownSecPref !== 5 && nextEpCountdownSecPref !== 10 && nextEpCountdownSecPref !== 15 && nextEpCountdownSecPref !== 20 && nextEpCountdownSecPref !== 30) {
        nextEpCountdownSecPref = 10;
    }
    var savedZapDelayRaw = localStorage.getItem('cfg_zap_delay_ms');
    var zapDelayMsPref = (savedZapDelayRaw !== null && savedZapDelayRaw !== '') ? Number(savedZapDelayRaw) : 480;
    if (zapDelayMsPref !== 0 && zapDelayMsPref !== 300 && zapDelayMsPref !== 480 && zapDelayMsPref !== 800 && zapDelayMsPref !== 1200) {
        zapDelayMsPref = 480;
    }
    var defaultSleepTimerMinPref = Number(localStorage.getItem('cfg_default_sleep_timer')) || 0;
    if ([0, 15, 30, 45, 60, 90, 120].indexOf(defaultSleepTimerMinPref) === -1) {
        defaultSleepTimerMinPref = 0;
    }
    var audioNightModePref = localStorage.getItem('cfg_audio_night_mode') || 'off';
    if (audioNightModePref !== 'off' && audioNightModePref !== 'gentle' && audioNightModePref !== 'night') {
        audioNightModePref = 'off';
    }
    var aspectCycleModesPref = localStorage.getItem('cfg_aspect_cycle_modes') || 'all';
    if (aspectCycleModesPref !== 'all' && aspectCycleModesPref !== 'ratios' && aspectCycleModesPref !== 'sizes' && aspectCycleModesPref !== 'basic') {
        aspectCycleModesPref = 'all';
    }
    var dpadLiveActionPref = localStorage.getItem('cfg_dpad_live_action') === 'show_info' ? 'show_info' : 'switch_channel';
    var savedEpgRefreshRaw = localStorage.getItem('cfg_epg_refresh_hours');
    var epgRefreshIntervalHoursPref = (savedEpgRefreshRaw !== null && savedEpgRefreshRaw !== '') ? Number(savedEpgRefreshRaw) : 12;
    if ([0, 6, 12, 24, 48].indexOf(epgRefreshIntervalHoursPref) === -1) {
        epgRefreshIntervalHoursPref = 12;
    }
    var backupReminderDaysPref = Number(localStorage.getItem('cfg_backup_reminder_days')) || 0;
    if ([0, 7, 14, 30].indexOf(backupReminderDaysPref) === -1) {
        backupReminderDaysPref = 0;
    }
    var nightModeAudioCtx = null;
    var nightModeSourceNode = null;
    var nightModeCompressorNode = null;
    var nightModeGainNode = null;
    var osdControlsFocused = false;
    var osdFocusRow = 0;
    var osdFocusCol = 3;
    var resumePromptOpen = false;
    var resumePromptItem = null;
    var resumePromptIdx = 0;
    var episodesDrawerOpen = false;
    var episodesDrawerModel = null;
    var episodesDrawerSeasonIdx = 0;
    var episodesDrawerEpIdx = 0;
    // Dedicated Full-Screen Cinema VOD & Series Details Modal State
    var vodDetailsModalOpen = false;
    var vodDetailsItem = null;
    var vodDetailsFocusZone = 'actions';
    var vodDetailsActionIdx = 0;
    var vodDetailsMoreIdx = 0;
    var vodDetailsChipIdx = 0;
    var vodDetailsMoreOpen = false;
    var vodDetailsActionBtns = [];
    var vodDetailsMoreBtns = [];
    var vodDetailsChipBtns = [];
    var vodDetailsChipRows = [];
    var vodDetailsChipRowIdx = 0;
    var vodDetailsChipColIdx = 0;
    var skipIntroUsedForId = '';
    var skipIntroActiveState = null;
    var skipIntroAutoHideTimer = null;
    var lastSkipIntroMeta = null;
    var healthyBackupLinkIdxByChannelId = {};
    var lastSpeedDiagEvaluation = null;
    var lanSetupPollTimer = null;
    var externalSubtitleData = null;
    var externalSubtitleAutoSelectPending = false;
    var currentExternalSubActive = false;
    var externalSubtitleTickTimer = null;
    var externalSubtitleLastText = '';
    var playbackSubtitlePollTimer = null;
    var prefAudioLang = localStorage.getItem('cfg_pref_audio_lang') || '';
    var prefSubLang = localStorage.getItem('cfg_pref_sub_lang');
    if (prefSubLang === null) {
        prefSubLang = '';
    }
    var autoOnlineSubPref = localStorage.getItem('cfg_auto_online_sub') || 'off';

    // Fullscreen Quick Channel Zapper Drawer State
    var miniZapOpen = false;
    var miniZapIdx = 0;
    var miniZapFavOnly = false;

    // Sleep Timer, Reminders, Playback Speed, Bookmarks & DVR Recording State
    var sleepTimerMinutes = 0;
    var sleepTimerDeadline = 0;
    var sleepTimerInterval = null;
    var remindersCache = null;
    var reminderCheckTimer = null;
    var vodBookmarksCache = null;
    var currentPlaybackSpeed = 1;
    var cachedEpgOffsetSec = 0;
    var cachedPortalBaseUrl = null;
    var cachedPortalOrigin = null;
    var localPaginationCache = {
        listRef: null,
        listLen: 0,
        catId: '',
        query: '',
        sortBy: '',
        filtered: null
    };
    var bufferModePref = localStorage.getItem('cfg_buffer_mode') || 'balanced';
    var vodBufferSizePref = localStorage.getItem('cfg_vod_buffer_size') || 'balanced';
    var startupModePref = localStorage.getItem('cfg_startup_mode') || 'last_channel';
    var osdTimeoutDurationMs = Math.max(2000, Math.min(15000, Number(localStorage.getItem('cfg_osd_timeout')) || 5000));
    var playlistAutoUpdatePref = localStorage.getItem('cfg_playlist_auto_update') || 'startup';
    var playlistAutoUpdateTimer = null;
    var m3uAutoUpdatedSessionMap = {};
    var xtreamCatalogRevalidatedMap = {};
    var modeSwitchSeq = 0;
    var isRecordingStream = false;
    var recordingPollTimer = null;

    var VORTIX_IDB_NAME = 'VortixCatalogDB';
    var VORTIX_IDB_VERSION = 1;
    var VORTIX_IDB_STORE = 'catalogs';
    var vortixCatalogDbPromise = null;

    function openVortixCatalogDb() {
        if (vortixCatalogDbPromise) {
            return vortixCatalogDbPromise;
        }
        if (typeof indexedDB === 'undefined' || !indexedDB || typeof indexedDB.open !== 'function') {
            return Promise.resolve(null);
        }
        vortixCatalogDbPromise = new Promise(function(resolve) {
            try {
                var req = indexedDB.open(VORTIX_IDB_NAME, VORTIX_IDB_VERSION);
                req.onupgradeneeded = function(ev) {
                    try {
                        var db = ev && ev.target ? ev.target.result : req.result;
                        if (db && !db.objectStoreNames.contains(VORTIX_IDB_STORE)) {
                            db.createObjectStore(VORTIX_IDB_STORE);
                        }
                    } catch (eUp) {}
                };
                req.onsuccess = function() {
                    var db = req.result || null;
                    if (db) {
                        db.onversionchange = function() {
                            try { db.close(); } catch (eCl) {}
                            vortixCatalogDbPromise = null;
                        };
                    }
                    resolve(db);
                };
                req.onerror = function() {
                    vortixCatalogDbPromise = null;
                    resolve(null);
                };
                req.onblocked = function() {
                    resolve(null);
                };
            } catch (eOpen) {
                vortixCatalogDbPromise = null;
                resolve(null);
            }
        });
        return vortixCatalogDbPromise;
    }

    function vortixIdbGet(key) {
        if (!key) {
            return Promise.resolve(null);
        }
        return openVortixCatalogDb().then(function(db) {
            if (!db) {
                return null;
            }
            return new Promise(function(resolve) {
                try {
                    var tx = db.transaction(VORTIX_IDB_STORE, 'readonly');
                    var store = tx.objectStore(VORTIX_IDB_STORE);
                    var req = store.get(String(key));
                    req.onsuccess = function() {
                        resolve(req.result !== undefined ? req.result : null);
                    };
                    req.onerror = function() {
                        resolve(null);
                    };
                } catch (eGet) {
                    resolve(null);
                }
            });
        }).catch(function() {
            return null;
        });
    }

    function vortixIdbSet(key, value) {
        if (!key) {
            return Promise.resolve(false);
        }
        return openVortixCatalogDb().then(function(db) {
            if (!db) {
                return false;
            }
            return new Promise(function(resolve) {
                try {
                    var tx = db.transaction(VORTIX_IDB_STORE, 'readwrite');
                    var store = tx.objectStore(VORTIX_IDB_STORE);
                    store.put(value, String(key));
                    tx.oncomplete = function() {
                        resolve(true);
                    };
                    tx.onerror = function() {
                        resolve(false);
                    };
                    tx.onabort = function() {
                        resolve(false);
                    };
                } catch (ePut) {
                    resolve(false);
                }
            });
        }).catch(function() {
            return false;
        });
    }

    function vortixIdbDeleteByPrefix(prefix) {
        var prefStr = String(prefix || '');
        if (!prefStr) {
            return Promise.resolve(0);
        }
        return openVortixCatalogDb().then(function(db) {
            if (!db) {
                return 0;
            }
            return new Promise(function(resolve) {
                var removed = 0;
                try {
                    var tx = db.transaction(VORTIX_IDB_STORE, 'readwrite');
                    var store = tx.objectStore(VORTIX_IDB_STORE);
                    var curReq = store.openCursor();
                    curReq.onsuccess = function(ev) {
                        var cursor = ev && ev.target ? ev.target.result : null;
                        if (!cursor) {
                            return;
                        }
                        var k = String(cursor.key || '');
                        if (k.indexOf(prefStr) !== -1) {
                            try {
                                cursor.delete();
                                removed++;
                            } catch (eDel) {}
                        }
                        try {
                            cursor.continue();
                        } catch (eCont) {}
                    };
                    tx.oncomplete = function() {
                        resolve(removed);
                    };
                    tx.onerror = function() {
                        resolve(removed);
                    };
                    tx.onabort = function() {
                        resolve(removed);
                    };
                } catch (eCur) {
                    resolve(removed);
                }
            });
        }).catch(function() {
            return 0;
        });
    }

    function getProfileCatalogCacheSig(prof) {
        if (!prof || typeof prof !== 'object') {
            return '';
        }
        var pType = String(prof.type || 'stalker').toLowerCase();
        var pid = String(prof.id || 'prof_default');
        if (pType === 'xtream') {
            return pid + '|xtream|' +
                String(prof.xtreamUrl || '').trim().toLowerCase().replace(/\/+$/, '') + '|' +
                String(prof.xtreamUser || '').trim() + '|' +
                String(prof.xtreamPass || '').trim();
        }
        if (pType === 'm3u') {
            return pid + '|m3u|' + String(prof.m3uUrl || '').trim() + '|' + String(prof.m3uFileName || '').trim();
        }
        return pid + '|stalker|' +
            String(prof.portal || '').trim().toLowerCase().replace(/\/+$/, '') + '|' +
            String(prof.mac || '').trim().toUpperCase();
    }

    function isCatalogCacheRecordFresh(savedTs, pref, sessionMap, cacheKey) {
        var ts = Number(savedTs || 0);
        if (!ts || !isFinite(ts)) {
            return false;
        }
        var intervalMs = getPlaylistAutoUpdateIntervalMs(pref);
        if (intervalMs < 0) {
            return true; // 'off' / manual — never auto-invalidate
        }
        if (intervalMs === 0) {
            // 'startup': serve cached immediately and revalidate quietly at most once per session
            // (skip background re-download if cached within the last 15 minutes)
            if (sessionMap && cacheKey && sessionMap[cacheKey]) {
                return true;
            }
            return (Date.now() - ts) < (15 * 60 * 1000);
        }
        return (Date.now() - ts) < intervalMs;
    }

    function buildCatalogByCategoryIndex(items) {
        var byCat = {};
        if (!Array.isArray(items)) {
            return byCat;
        }
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (!it) {
                continue;
            }
            var gid = String(it.genreId || '*');
            if (!byCat[gid]) {
                byCat[gid] = [];
            }
            byCat[gid].push(it);
        }
        items._byCatIndex = byCat;
        items._byCatIndexLen = items.length;
        return byCat;
    }

    function packXtreamVodItemsForIdb(items) {
        if (!Array.isArray(items)) {
            return [];
        }
        var packed = new Array(items.length);
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (!it) {
                packed[i] = null;
                continue;
            }
            var extMatch = it.cmd ? String(it.cmd).match(/\.([a-zA-Z0-9]{2,5})(?:$|[?#])/) : null;
            packed[i] = [
                String(it.xtreamStreamId || ''),
                String(it.name || 'Movie'),
                extMatch ? extMatch[1] : 'mp4',
                String(it.genreId || '*'),
                String(it.poster || ''),
                String(it.year || ''),
                String(it.rating || ''),
                Number(it._sortAdded || 0),
                it.censored ? 1 : 0,
                String(it.desc || '').slice(0, 260),
                String(it.youtube_trailer || '')
            ];
        }
        return packed;
    }

    function unpackXtreamVodRow(row, xAuthVod) {
        if (!Array.isArray(row) || !row[0]) {
            return null;
        }
        var stId = String(row[0]);
        var mName = String(row[1] || 'Movie');
        var ext = String(row[2] || 'mp4');
        return {
            id: 'xt_vod_' + stId,
            xtreamStreamId: stId,
            name: mName,
            _qName: mName.toLowerCase(),
            cmd: buildXtreamDirectStreamUrl(xAuthVod, 'movie', stId, ext),
            directUrl: true,
            useTmpLink: 0,
            desc: String(row[9] || ''),
            year: String(row[5] || ''),
            rating: String(row[6] || ''),
            poster: String(row[4] || ''),
            youtube_trailer: String(row[10] || ''),
            genreId: String(row[3] || '*'),
            _sortAdded: Number(row[7] || 0),
            censored: row[8] ? 1 : 0,
            isVod: true,
            isSeries: false
        };
    }

    function packXtreamSeriesItemsForIdb(items) {
        if (!Array.isArray(items)) {
            return [];
        }
        var packed = new Array(items.length);
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (!it) {
                packed[i] = null;
                continue;
            }
            packed[i] = [
                String(it.xtreamSeriesId || ''),
                String(it.name || 'Series'),
                String(it.genreId || '*'),
                String(it.poster || ''),
                String(it.year || ''),
                String(it.rating || ''),
                Number(it._sortAdded || 0),
                it.censored ? 1 : 0,
                String(it.desc || '').slice(0, 260),
                String(it.youtube_trailer || '')
            ];
        }
        return packed;
    }

    function unpackXtreamSeriesRow(row) {
        if (!Array.isArray(row) || !row[0]) {
            return null;
        }
        var serId = String(row[0]);
        var serName = String(row[1] || 'Series');
        return {
            id: 'xt_ser_' + serId,
            xtreamSeriesId: serId,
            name: serName,
            _qName: serName.toLowerCase(),
            cmd: '',
            desc: String(row[8] || ''),
            year: String(row[4] || ''),
            rating: String(row[5] || ''),
            poster: String(row[3] || ''),
            youtube_trailer: String(row[9] || ''),
            genreId: String(row[2] || '*'),
            _sortAdded: Number(row[6] || 0),
            censored: row[7] ? 1 : 0,
            isVod: true,
            isSeries: true,
            streamType: 'series'
        };
    }

    function getPlaylistAutoUpdateIntervalMs(pref) {
        var mode = String(pref || 'startup').toLowerCase();
        if (mode === 'off' || mode === 'manual') {
            return -1;
        }
        if (mode === '6h') {
            return 6 * 3600 * 1000;
        }
        if (mode === '12h') {
            return 12 * 3600 * 1000;
        }
        if (mode === '24h') {
            return 24 * 3600 * 1000;
        }
        return 0; // 'startup'
    }

    function isM3uPlaylistUpdateDue(profId, pref, isLocalM3u) {
        if (isLocalM3u || !profId) {
            return false;
        }
        var intervalMs = getPlaylistAutoUpdateIntervalMs(pref);
        if (intervalMs < 0) {
            return false;
        }
        if (intervalMs === 0) {
            return !m3uAutoUpdatedSessionMap[profId];
        }
        var lastTs = Number(localStorage.getItem('m3u_raw_ts_' + profId) || 0);
        if (!lastTs || !isFinite(lastTs)) {
            return true;
        }
        return (Date.now() - lastTs) >= intervalMs;
    }

    function extendObj(baseObj, extraObj) {
        var out = {};
        var k;
        if (baseObj) {
            for (k in baseObj) {
                if (Object.prototype.hasOwnProperty.call(baseObj, k)) {
                    out[k] = baseObj[k];
                }
            }
        }
        if (extraObj) {
            for (k in extraObj) {
                if (Object.prototype.hasOwnProperty.call(extraObj, k)) {
                    out[k] = extraObj[k];
                }
            }
        }
        return out;
    }

    // DOM References (Supports both #col-modes and #modes-col IDs)
    var subtitleBoxEl = document.getElementById('subtitle-box');
    var serviceBannerEl = document.getElementById('service-banner');
    var profileBadgeEl = document.getElementById('profile-badge');
    var accountBadgeEl = document.getElementById('account-exp-badge');
    var sleepTimerBadgeEl = document.getElementById('sleep-timer-badge');
    var reminderBadgeEl = document.getElementById('reminder-badge');
    var recStatusBadgeEl = document.getElementById('rec-status-badge');
    var modesColEl = document.getElementById('col-modes') || document.getElementById('modes-col');
    var catsColEl = document.getElementById('col-cats') || document.getElementById('cats-col');
    var itemsColEl = document.getElementById('col-items') || document.getElementById('items-col');
    var infoColEl = document.getElementById('col-info') || document.getElementById('info-col');
    var modesListEl = document.getElementById('modes-list');
    var catsListEl = document.getElementById('cats-list');
    var itemsListEl = document.getElementById('items-list');
    var catsHeaderEl = document.getElementById('cats-header');
    var itemsHeaderEl = document.getElementById('items-header');
    var previewPosterWrapEl = document.getElementById('preview-poster-wrap');
    var previewPosterEl = document.getElementById('preview-poster');
    var previewTitleEl = document.getElementById('preview-title');
    var previewMetaEl = document.getElementById('preview-meta');
    var previewDiscoveryChipsEl = document.getElementById('preview-discovery-chips');
    var discoveryFilterBarEl = document.getElementById('discovery-filter-bar');
    var discoveryFilterLabelEl = document.getElementById('discovery-filter-label');
    var btnDiscoveryClearEl = document.getElementById('btn-discovery-clear');
    var previewDescEl = document.getElementById('preview-desc');
    var previewDescHintEl = document.getElementById('preview-desc-hint');
    var previewUpNextCardEl = document.getElementById('preview-upnext-card');
    var helpContextActionsEl = document.getElementById('help-context-actions');
    var vodViewMode = localStorage.getItem('cfg_vod_view') || 'grid';
    var lockedPreviewItem = null;
    var infoFocusZone = 'actions';
    var infoChipIdx = 0;
    var discoveryChipButtons = [];
    var activeDiscoveryFilter = null;
    var seriesProgressCache = null;
    var seriesProgressMemo = {};
    var seriesProgressVersion = 0;
    var bingeSessionState = { seriesKey: '', count: 0, lastEpId: '', startedAt: 0 };
    var shakaBaseMaxHeight = 1080;
    var shakaMiniPipAbrCapped = false;
    var lastPreviewDescItemId = '';
    var profilePickerOpen = false;
    var profilePickerIdx = 0;
    var trailerModalOpen = false;
    var activeTrailerYoutubeId = '';
    var dvrModalOpen = false;
    var dvrModalItems = [];
    var dvrModalIdx = 0;
    var dvrModalFocusArea = 'list';
    var dvrModalActionIdx = 0;
    var rebufferBurstTimestamps = [];
    var vodExtendedMetaCache = {};
    var filterBadgeEl = document.getElementById('filter-badge');
    var clockDisplayEl = document.getElementById('clock-display');
    var overlayEl = document.getElementById('ui-overlay');
    var numOsdEl = document.getElementById('num-osd');
    var osdBar = document.getElementById('osd-bar');
    var osdLogoBoxEl = document.getElementById('osd-logo-box');
    var osdChNumEl = document.getElementById('osd-ch-num');
    var osdTitle = document.getElementById('osd-title');
    var osdStatus = document.getElementById('osd-status');
    var osdTechBadgesEl = document.getElementById('osd-tech-badges');
    var epgNow = document.getElementById('epg-now');
    var osdEpgRemEl = document.getElementById('osd-epg-rem');
    var epgNext = document.getElementById('epg-next');
    var osdEpgProgressWrap = document.getElementById('osd-epg-progress-wrap');
    var osdEpgProgressFill = document.getElementById('osd-epg-progress-fill');
    var vodProgressWrap = document.getElementById('vod-progress-wrap');
    var vodBufferBar = document.getElementById('vod-buffer-bar');
    var vodProgressBar = document.getElementById('vod-progress-bar');
    var vodSeekRangeEl = document.getElementById('vod-seek-range');
    var vodBookmarkMarkerEl = document.getElementById('vod-bookmark-marker');
    var vodSeekMarker = document.getElementById('vod-seek-marker');
    var vodSeekTooltipEl = document.getElementById('vod-seek-tooltip');
    var vodSeekTooltipTimeEl = document.getElementById('vod-seek-tooltip-time');
    var vodSeekTooltipDeltaEl = document.getElementById('vod-seek-tooltip-delta');
    var vodSeekTooltipHintEl = document.getElementById('vod-seek-tooltip-hint');
    var vodTimeRow = document.getElementById('vod-time-row');
    var vodTimeLabel = document.getElementById('vod-time-label') || document.getElementById('vod-time-cur');
    var vodTimeRemEl = document.getElementById('vod-time-rem');
    var vodTimeDurEl = document.getElementById('vod-time-dur');
    var vodSeekPreview = document.getElementById('vod-seek-preview');
    var vodSeekControlsEl = document.getElementById('vod-seek-controls');
    var btnVodPlayPauseEl = document.getElementById('btn-vod-playpause');
    var nextEpBanner = document.getElementById('next-ep-banner');
    var nextEpTitleEl = document.getElementById('next-ep-title');
    var nextEpSubEl = document.getElementById('next-ep-sub');
    var nextEpBingePillEl = document.getElementById('next-ep-binge-pill');
    var nextEpCountdownPillEl = document.getElementById('next-ep-countdown-pill');
    var nextEpProgressFillEl = document.getElementById('next-ep-progress-fill');
    var nextEpCancelBtnEl = document.getElementById('next-ep-cancel-btn');
    var miniZapDrawerEl = document.getElementById('mini-zap-drawer');
    var miniZapTitleEl = document.getElementById('mini-zap-title');
    var miniZapSubEl = document.getElementById('mini-zap-sub');
    var miniZapListEl = document.getElementById('mini-zap-list');
    var tracksModalEl = document.getElementById('tracks-modal');
    var tracksModalTitleEl = document.getElementById('tracks-modal-title');
    var tracksModalSubtitleEl = document.getElementById('tracks-modal-subtitle');
    var tracksListEl = document.getElementById('tracks-list');
    var tracksStyleColorEl = document.getElementById('tracks-style-color');
    var tracksStyleSizeEl = document.getElementById('tracks-style-size');
    var tracksStyleBgEl = document.getElementById('tracks-style-bg');
    var tracksStylePosEl = document.getElementById('tracks-style-pos');
    var tracksStyleDelayEl = document.getElementById('tracks-style-delay');
    var tracksStyleSpeedEl = document.getElementById('tracks-style-speed');
    var osdQuickActionsEl = document.getElementById('osd-quick-actions');
    var btnOsdRestartEl = document.getElementById('btn-osd-restart');
    var btnOsdEpisodesEl = document.getElementById('btn-osd-episodes');
    var btnOsdSpeedEl = document.getElementById('btn-osd-speed');
    var btnOsdAspectEl = document.getElementById('btn-osd-aspect');
    var btnOsdSleepEl = document.getElementById('btn-osd-sleep');
    var btnOsdIntroSkipEl = document.getElementById('btn-osd-intro-skip');
    var skipIntroWrapEl = document.getElementById('skip-intro-wrap');
    var skipIntroBtnEl = document.getElementById('skip-intro-btn');
    var skipIntroMinusEl = document.getElementById('skip-intro-minus');
    var skipIntroPlusEl = document.getElementById('skip-intro-plus');
    var skipIntroLabelEl = document.getElementById('skip-intro-label');
    var episodesDrawerEl = document.getElementById('episodes-drawer');
    var epDrawerTitleEl = document.getElementById('ep-drawer-title');
    var epDrawerSubEl = document.getElementById('ep-drawer-sub');
    var epDrawerSeasonsEl = document.getElementById('ep-drawer-seasons');
    var epDrawerListEl = document.getElementById('ep-drawer-list');
    var resumePromptModalEl = document.getElementById('resume-prompt-modal');
    var resumeModalPosterEl = document.getElementById('resume-modal-poster');
    var resumeModalTitleEl = document.getElementById('resume-modal-title');
    var resumeModalMetaEl = document.getElementById('resume-modal-meta');
    var resumeModalBarFillEl = document.getElementById('resume-modal-bar-fill');
    var btnResumeContinueEl = document.getElementById('btn-resume-continue');
    var btnResumeRestartEl = document.getElementById('btn-resume-restart');
    var btnRunSpeedDiagEl = document.getElementById('btn-run-speed-diag');
    var btnApplyDiagBuffersEl = document.getElementById('btn-apply-diag-buffers');
    var speedDiagResultEl = document.getElementById('speed-diag-result');
    var settingsModal = document.getElementById('settings-modal');
    var selProfileEl = document.getElementById('sel-profile');
    var inpProfileNameEl = document.getElementById('inp-profile-name');
    var selProviderTypeEl = document.getElementById('sel-provider-type');
    var providerFieldsStalkerEl = document.getElementById('provider-fields-stalker');
    var providerFieldsXtreamEl = document.getElementById('provider-fields-xtream');
    var providerFieldsM3uEl = document.getElementById('provider-fields-m3u');
    var inpPortalEl = document.getElementById('inp-portal');
    var inpMacEl = document.getElementById('inp-mac');
    var inpXtreamUrlEl = document.getElementById('inp-xtream-url');
    var inpXtreamUserEl = document.getElementById('inp-xtream-user');
    var inpXtreamPassEl = document.getElementById('inp-xtream-pass');
    var inpM3uUrlEl = document.getElementById('inp-m3u-url');
    var btnM3uFileEl = document.getElementById('btn-m3u-file');
    var m3uFileStatusEl = document.getElementById('m3u-file-status');
    var inpM3uFileHiddenEl = document.getElementById('inp-m3u-file-hidden');
    if (!inpM3uFileHiddenEl) {
        inpM3uFileHiddenEl = document.createElement('input');
        inpM3uFileHiddenEl.id = 'inp-m3u-file-hidden';
        inpM3uFileHiddenEl.type = 'file';
        inpM3uFileHiddenEl.accept = '.m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain';
        inpM3uFileHiddenEl.style.display = 'none';
        document.body.appendChild(inpM3uFileHiddenEl);
    }
    var inpEpgUrlEl = document.getElementById('inp-epg-url');
    var selUaPresetEl = document.getElementById('sel-ua-preset');
    var inpProfileUaEl = document.getElementById('inp-profile-ua');
    var inpProfileRefererEl = document.getElementById('inp-profile-referer');
    var inpCustomProxyUrlEl = document.getElementById('inp-custom-proxy-url');
    var selEpgOffsetEl = document.getElementById('sel-epg-offset');
    var selBufferModeEl = document.getElementById('sel-buffer-mode');
    var lanSetupUrlEl = document.getElementById('lan-setup-url');
    var selThemeEl = document.getElementById('sel-theme');
    var selUiFontSizeEl = document.getElementById('sel-ui-font-size');
    var selUiStyleEl = document.getElementById('sel-ui-style');
    var selUiEffectsEl = document.getElementById('sel-ui-effects');
    var inpPinEl = document.getElementById('inp-pin');
    var selStartupModeEl = document.getElementById('sel-startup-mode');
    var selOsdTimeoutEl = document.getElementById('sel-osd-timeout');
    var selPrefAudioLangEl = document.getElementById('sel-pref-audio-lang');
    var selPrefSubLangEl = document.getElementById('sel-pref-sub-lang');
    var selAutoOnlineSubEl = document.getElementById('sel-auto-online-sub');
    var selSubSizeEl = document.getElementById('sel-sub-size');
    var selSubColorEl = document.getElementById('sel-sub-color');
    var selSubFontEl = document.getElementById('sel-sub-font');
    var selSubTextOpacityEl = document.getElementById('sel-sub-text-opacity');
    var selSubBgOpacityEl = document.getElementById('sel-sub-bg-opacity');
    var selSubBgColorEl = document.getElementById('sel-sub-bg-color');
    var selSubEdgeEl = document.getElementById('sel-sub-edge');
    var selSubPosEl = document.getElementById('sel-sub-pos');
    var selSubDelayEl = document.getElementById('sel-sub-delay');
    var btnSubResetDefaultsEl = document.getElementById('btn-sub-reset-defaults');
    var btnSubPresetStudioEl = document.getElementById('btn-sub-preset-studio');
    var btnSubPresetGlassEl = document.getElementById('btn-sub-preset-glass');
    var btnSubPresetCinemaEl = document.getElementById('btn-sub-preset-cinema');
    var btnSubPresetContrastEl = document.getElementById('btn-sub-preset-contrast');
    var subSwatchBtnEls = Array.prototype.slice.call(document.querySelectorAll('#settings-sub-color-swatches .sub-swatch-btn'));
    var selPlaylistAutoUpdateEl = document.getElementById('sel-playlist-auto-update');
    var btnSaveEl = document.getElementById('btn-save');
    var btnProfileNewEl = document.getElementById('btn-profile-new');
    var btnProfileDelEl = document.getElementById('btn-profile-del');
    var btnRestartEl = document.getElementById('btn-restart');
    var btnCancelEl = document.getElementById('btn-cancel');
    var btnBackupExportEl = document.getElementById('btn-backup-export');
    var btnBackupImportEl = document.getElementById('btn-backup-import');
    var selEpgTransparencyEl = document.getElementById('sel-epg-transparency');
    var selEpgMiniPlayerEl = document.getElementById('sel-epg-mini-player');
    var selGuideOverlayModeEl = document.getElementById('sel-guide-overlay-mode');
    var selMergedPlaylistsEl = document.getElementById('sel-merged-playlists');
    var selAudioDelayEl = document.getElementById('sel-audio-delay');
    var selAudioPassthroughEl = document.getElementById('sel-audio-passthrough');
    var selAfrModeEl = document.getElementById('sel-afr-mode');
    var selTimeshiftEnabledEl = document.getElementById('sel-timeshift-enabled');
    var selAutoReconnectEl = document.getElementById('sel-auto-reconnect');
    var selAutoBootEl = document.getElementById('sel-auto-boot');
    var inpEpgExtraUrlsEl = document.getElementById('inp-epg-extra-urls');
    var selLogoPriorityEl = document.getElementById('sel-logo-priority');
    var btnOpenKeymapEl = document.getElementById('btn-open-keymap');
    var inpNasTargetEl = document.getElementById('inp-nas-target');
    var inpNasUserEl = document.getElementById('inp-nas-user');
    var inpNasPassEl = document.getElementById('inp-nas-pass');
    var selNasAutoExportEl = document.getElementById('sel-nas-auto-export');
    var btnNasTestEl = document.getElementById('btn-nas-test');
    var nasTestStatusEl = document.getElementById('nas-test-status');
    var selGuidePipEl = document.getElementById('sel-guide-pip');
    var selDedupChannelsEl = document.getElementById('sel-dedup-channels');
    var selEpgFuzzyEl = document.getElementById('sel-epg-fuzzy');
    var inpTmdbKeyEl = document.getElementById('inp-tmdb-key');
    var inpOpensubKeyEl = document.getElementById('inp-opensub-key');
    var inpOpensubUserEl = document.getElementById('inp-opensub-user');
    var inpOpensubPassEl = document.getElementById('inp-opensub-pass');
    var btnOpensubLoginEl = document.getElementById('btn-opensub-login');
    var inpTraktClientIdEl = document.getElementById('inp-trakt-client-id');
    var inpTraktUserEl = document.getElementById('inp-trakt-user');
    var inpTraktTokenEl = document.getElementById('inp-trakt-token');
    var btnTraktSyncEl = document.getElementById('btn-trakt-sync');
    var btnSyncExportEl = document.getElementById('btn-sync-export');
    var btnSyncImportEl = document.getElementById('btn-sync-import');
    var selStreamFormatEl = document.getElementById('sel-stream-format');
    var selVodBufferSizeEl = document.getElementById('sel-vod-buffer-size');
    var selStreamHealthHudEl = document.getElementById('sel-stream-health-hud');
    var btnOpenCatPrefixEl = document.getElementById('btn-open-cat-prefix');
    var selClockFormatEl = document.getElementById('sel-clock-format');
    var selDefaultVodLayoutEl = document.getElementById('sel-default-vod-layout');
    var selHideEmptyCatsEl = document.getElementById('sel-hide-empty-cats');
    var selHideAdultCatsEl = document.getElementById('sel-hide-adult-cats');
    var selAudioNightModeEl = document.getElementById('sel-audio-night-mode');
    var selDefaultAspectEl = document.getElementById('sel-default-aspect');
    var selAspectCycleModesEl = document.getElementById('sel-aspect-cycle-modes');
    var selDpadLiveActionEl = document.getElementById('sel-dpad-live-action');
    var selAutoplayNextEl = document.getElementById('sel-autoplay-next');
    var selNextEpCountdownEl = document.getElementById('sel-next-ep-countdown');
    var selZapDelayEl = document.getElementById('sel-zap-delay');
    var selDefaultSleepTimerEl = document.getElementById('sel-default-sleep-timer');
    var selSubDualEnabledEl = document.getElementById('sel-sub-dual-enabled');
    var selSubSecondaryLangEl = document.getElementById('sel-sub-secondary-lang');
    var selSubOffsetPxEl = document.getElementById('sel-sub-offset-px');
    var selEpgRefreshIntervalEl = document.getElementById('sel-epg-refresh-interval');
    var selCookieRefreshIntervalEl = document.getElementById('sel-cookie-refresh-interval');
    var selHideLockedPreviewsEl = document.getElementById('sel-hide-locked-previews');
    var btnClearEpgPosterCacheEl = document.getElementById('btn-clear-epg-poster-cache');
    var selBackupReminderEl = document.getElementById('sel-backup-reminder');
    var cacheStorageSummaryEl = document.getElementById('cache-storage-summary');
    var backupReminderStatusEl = document.getElementById('backup-reminder-status');
    var subtitleBoxSecondaryEl = document.getElementById('subtitle-box-secondary');
    var m3uRawMemoryCache = {};
    var m3uRawSourceUrlMap = {};
    var UA_PRESET_VALUES = {
        'default': '',
        vlc: 'VLC/3.0.20 LibVLC/3.0.20',
        tivimate: 'TiviMate/4.7.0 (Linux; Android 11)',
        chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        tizen: 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5) AppleWebKit/537.36 (KHTML, like Gecko) 85.0.4183.93/6.5 TV Safari/537.36'
    };

    if (!subtitleBoxEl) {
        subtitleBoxEl = document.createElement('div');
        subtitleBoxEl.id = 'subtitle-box';
        document.body.insertBefore(subtitleBoxEl, overlayEl || document.body.firstChild);
    }
    if (!btnRestartEl && btnCancelEl && btnCancelEl.parentNode) {
        btnRestartEl = document.createElement('div');
        btnRestartEl.id = 'btn-restart';
        btnRestartEl.className = 'btn';
        btnRestartEl.textContent = 'Restart App';
        btnCancelEl.parentNode.insertBefore(btnRestartEl, btnCancelEl);
    }
    if (!accountBadgeEl && profileBadgeEl && profileBadgeEl.parentNode) {
        accountBadgeEl = document.createElement('span');
        accountBadgeEl.id = 'account-exp-badge';
        accountBadgeEl.className = 'account-exp-badge';
        accountBadgeEl.textContent = 'Connecting...';
        profileBadgeEl.parentNode.insertBefore(accountBadgeEl, profileBadgeEl.nextSibling);
    }
    if (!btnBackupExportEl && btnCancelEl && btnCancelEl.parentNode && btnCancelEl.parentNode.parentNode) {
        var backupRow = document.createElement('div');
        backupRow.className = 'btn-row';
        btnBackupExportEl = document.createElement('div');
        btnBackupExportEl.id = 'btn-backup-export';
        btnBackupExportEl.className = 'btn';
        btnBackupExportEl.textContent = '⬇ Save Backup';
        btnBackupImportEl = document.createElement('div');
        btnBackupImportEl.id = 'btn-backup-import';
        btnBackupImportEl.className = 'btn';
        btnBackupImportEl.textContent = '⬆ Restore Backup';
        backupRow.appendChild(btnBackupExportEl);
        backupRow.appendChild(btnBackupImportEl);
        btnCancelEl.parentNode.parentNode.appendChild(backupRow);
    }

    var tabProvStalkerEl = document.getElementById('tab-prov-stalker');
    var tabProvXtreamEl = document.getElementById('tab-prov-xtream');
    var tabProvM3uEl = document.getElementById('tab-prov-m3u');
    var settingsActiveTypePillEl = document.getElementById('settings-active-type-pill');
    var settingsConnStatusEl = document.getElementById('settings-conn-status');
    var btnXtreamPassToggleEl = document.getElementById('btn-xtream-pass-toggle');
    var btnM3uClearEl = document.getElementById('btn-m3u-clear');
    var btnTestConnEl = document.getElementById('btn-test-conn');
    var settingsVersionPillEl = document.getElementById('settings-version-pill');
    var lanSetupBannerEl = document.getElementById('lan-setup-banner');
    var appBrandEl = document.getElementById('app-brand');

    var SETTINGS_CATEGORIES = ['general', 'appearance', 'language', 'playback', 'subtitles', 'epg', 'parental', 'system', 'about'];
    var SETTINGS_CAT_SUBTITLES = {
        general: 'General \u2014 Profiles & Portal Credentials',
        appearance: 'Appearance \u2014 UI Size, Theme & Startup',
        language: 'Language \u2014 App Display Language',
        playback: 'Playback \u2014 Buffer, Audio & Live TV',
        subtitles: 'Subtitles \u2014 Language, Styling & Sync',
        epg: 'EPG & Network \u2014 XMLTV Guide & Stream Headers',
        parental: 'Parental Controls \u2014 4-Digit PIN & Content Lock',
        system: 'System & Remote \u2014 Phone Setup & Backup',
        about: 'About \u2014 Version, GitHub & Support'
    };
    function getSettingsCategorySubtitle(catId) {
        var cid = String(catId || 'general');
        if (typeof window !== 'undefined' && window.VortixI18n && typeof window.VortixI18n.t === 'function') {
            var catTitle = window.VortixI18n.t('settings_cat_' + cid);
            var catDesc = window.VortixI18n.t('settings_cat_' + cid + '_desc');
            if (catTitle && catDesc) {
                return catTitle + ' \u2014 ' + catDesc;
            }
        }
        return SETTINGS_CAT_SUBTITLES[cid] || '';
    }
    var activeSettingsCat = 'general';
    var settingsFocusZone = 'cats';
    var settingsHeaderSubtitleEl = document.getElementById('settings-header-subtitle');
    var settingsPanelsScrollEl = document.getElementById('settings-panels-scroll');
    var languagePickerGridEl = document.getElementById('language-picker-grid');
    var langActiveNativeEl = document.getElementById('lang-active-native');
    var langActiveEnglishEl = document.getElementById('lang-active-english');
    var langActiveCodeEl = document.getElementById('lang-active-code');
    var languageOptionEls = [];
    var settingsCatEls = [];
    var settingsPanelEls = {};
    (function() {
        for (var ci = 0; ci < SETTINGS_CATEGORIES.length; ci++) {
            var cid = SETTINGS_CATEGORIES[ci];
            var cBtn = document.getElementById('settings-cat-' + cid);
            var cPanel = document.getElementById('settings-panel-' + cid);
            if (cBtn) {
                settingsCatEls.push(cBtn);
            }
            if (cPanel) {
                settingsPanelEls[cid] = cPanel;
            }
        }
    })();

    var settingsGrid = [];
    var btnAboutReleaseCheckEl = document.getElementById('btn-about-release-check');
    var settingsEls = [
        selProfileEl, inpProfileNameEl, selProviderTypeEl,
        tabProvStalkerEl, tabProvXtreamEl, tabProvM3uEl,
        inpPortalEl, inpMacEl,
        inpXtreamUrlEl, inpXtreamUserEl, inpXtreamPassEl, btnXtreamPassToggleEl,
        inpM3uUrlEl, btnM3uFileEl, btnM3uClearEl,
        inpEpgUrlEl, selUaPresetEl, inpProfileUaEl, inpProfileRefererEl, inpCustomProxyUrlEl,
        selEpgOffsetEl, selBufferModeEl,
        selThemeEl, selUiFontSizeEl, selUiStyleEl, selUiEffectsEl, inpPinEl, selHideLockedPreviewsEl, selStartupModeEl, selOsdTimeoutEl,
        selEpgTransparencyEl, selEpgMiniPlayerEl, selGuideOverlayModeEl, selMergedPlaylistsEl,
        selClockFormatEl, selDefaultVodLayoutEl, selHideEmptyCatsEl, selHideAdultCatsEl,
        selPrefAudioLangEl, selPrefSubLangEl, selAutoOnlineSubEl, selSubDualEnabledEl, selSubSecondaryLangEl,
        btnSubPresetStudioEl, btnSubPresetGlassEl, btnSubPresetCinemaEl, btnSubPresetContrastEl,
        selSubColorEl, selSubSizeEl, selSubFontEl, selSubTextOpacityEl,
        selSubBgOpacityEl, selSubBgColorEl, selSubEdgeEl, selSubPosEl, selSubOffsetPxEl,
        selSubDelayEl, btnSubResetDefaultsEl,
        selPlaylistAutoUpdateEl, selStreamFormatEl, selVodBufferSizeEl,
        btnRunSpeedDiagEl, btnApplyDiagBuffersEl,
        selAudioDelayEl, selAudioPassthroughEl, selAfrModeEl, selAudioNightModeEl, selDefaultAspectEl, selAspectCycleModesEl, selDpadLiveActionEl,
        selAutoplayNextEl, selNextEpCountdownEl, selZapDelayEl, selDefaultSleepTimerEl,
        selTimeshiftEnabledEl,
        selAutoReconnectEl, selAutoBootEl, selStreamHealthHudEl, inpEpgExtraUrlsEl, selLogoPriorityEl, selEpgRefreshIntervalEl, selCookieRefreshIntervalEl,
        selGuidePipEl, selDedupChannelsEl, btnOpenCatPrefixEl, selEpgFuzzyEl,
        btnOpenKeymapEl, inpNasTargetEl, inpNasUserEl, inpNasPassEl, selNasAutoExportEl, btnNasTestEl,
        inpTmdbKeyEl, inpOpensubKeyEl, inpOpensubUserEl, inpOpensubPassEl, btnOpensubLoginEl, inpTraktClientIdEl, inpTraktUserEl, inpTraktTokenEl, btnTraktSyncEl,
        btnSyncExportEl, btnSyncImportEl,
        btnSaveEl, btnProfileNewEl, btnProfileDelEl,
        btnTestConnEl, btnRestartEl, btnClearEpgPosterCacheEl, selBackupReminderEl, btnCancelEl, btnBackupExportEl, btnBackupImportEl,
        btnAboutReleaseCheckEl
    ].concat(subSwatchBtnEls || []).filter(Boolean);

    function syncLanguageActiveHeader() {
        if (typeof window === 'undefined' || !window.VortixI18n) {
            return;
        }
        var activeCode = window.VortixI18n.getLang();
        var meta = window.VortixI18n.getLanguageMeta(activeCode);
        if (langActiveNativeEl) {
            langActiveNativeEl.textContent = meta ? meta.nativeName : activeCode;
        }
        if (langActiveEnglishEl) {
            langActiveEnglishEl.textContent = (meta && meta.englishName && meta.englishName !== meta.nativeName) ? meta.englishName : '';
        }
        if (langActiveCodeEl) {
            langActiveCodeEl.textContent = String(activeCode || 'en').toUpperCase() + (meta && meta.rtl ? ' \u00B7 RTL' : '');
        }
    }

    function renderLanguagePickerGrid(refreshOnly) {
        if (!languagePickerGridEl || typeof window === 'undefined' || !window.VortixI18n) {
            return;
        }
        var activeCode = window.VortixI18n.getLang();
        syncLanguageActiveHeader();
        if (refreshOnly && languageOptionEls.length > 0) {
            for (var r = 0; r < languageOptionEls.length; r++) {
                var btn = languageOptionEls[r];
                var isAct = btn.getAttribute('data-lang-code') === activeCode;
                btn.classList.toggle('active', isAct);
                btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
            }
            return;
        }
        languagePickerGridEl.innerHTML = '';
        languageOptionEls = [];
        var list = window.VortixI18n.LANGUAGES || [];
        var frag = document.createDocumentFragment ? document.createDocumentFragment() : null;
        function createLanguageOptionCard(item) {
            var card = document.createElement('button');
            card.type = 'button';
            var isSelected = item.code === activeCode;
            card.className = 'lang-option-card' + (isSelected ? ' active' : '');
            card.setAttribute('role', 'option');
            card.setAttribute('data-lang-code', item.code);
            card.setAttribute('aria-selected', isSelected ? 'true' : 'false');
            card.setAttribute('aria-label', item.nativeName + ' (' + item.englishName + ')');

            var copyWrap = document.createElement('span');
            copyWrap.className = 'lang-option-copy';
            var natSpan = document.createElement('span');
            natSpan.className = 'lang-option-native';
            natSpan.textContent = item.nativeName;
            copyWrap.appendChild(natSpan);

            var engSpan = document.createElement('span');
            engSpan.className = 'lang-option-english';
            engSpan.textContent = item.englishName;
            copyWrap.appendChild(engSpan);
            card.appendChild(copyWrap);

            var metaWrap = document.createElement('span');
            metaWrap.className = 'lang-option-meta';
            if (item.rtl) {
                var rtlBadge = document.createElement('span');
                rtlBadge.className = 'lang-option-rtl-tag ltr-keep';
                rtlBadge.textContent = 'RTL';
                metaWrap.appendChild(rtlBadge);
            }
            var checkSpan = document.createElement('span');
            checkSpan.className = 'lang-option-check';
            checkSpan.setAttribute('aria-hidden', 'true');
            checkSpan.textContent = '\u2713';
            metaWrap.appendChild(checkSpan);
            card.appendChild(metaWrap);

            card.addEventListener('click', function() {
                if (settingsOpen) {
                    activeCol = 'settings';
                    settingsFocusZone = 'panel';
                    imeActive = false;
                    updateColumnFocusClasses();
                    syncSettingsCoordinatesForEl(card);
                }
                selectAppLanguage(item.code);
                if (settingsOpen && typeof updateSettingsFocus === 'function') {
                    updateSettingsFocus();
                }
            });

            languageOptionEls.push(card);
            return card;
        }
        for (var i = 0; i < list.length; i++) {
            var optCard = createLanguageOptionCard(list[i]);
            if (frag) {
                frag.appendChild(optCard);
            } else {
                languagePickerGridEl.appendChild(optCard);
            }
        }
        if (frag) {
            languagePickerGridEl.appendChild(frag);
        }
        if (activeSettingsCat === 'language') {
            var curProv = (selProviderTypeEl && selProviderTypeEl.value) ? selProviderTypeEl.value : 'stalker';
            rebuildSettingsGrid(curProv);
        }
    }

    function selectAppLanguage(code) {
        if (typeof window === 'undefined' || !window.VortixI18n) {
            return;
        }
        var applied = window.VortixI18n.setLang(code);
        var meta = window.VortixI18n.getLanguageMeta(applied);
        applyTheme(localStorage.getItem('cfg_theme') || 'blue');
        renderLanguagePickerGrid(true);
        if (settingsHeaderSubtitleEl) {
            settingsHeaderSubtitleEl.textContent = getSettingsCategorySubtitle(activeSettingsCat);
        }
        if (inpXtreamPassEl && btnXtreamPassToggleEl) {
            btnXtreamPassToggleEl.textContent = (inpXtreamPassEl.type === 'password') ? tr('show', null, 'Show') : tr('hide', null, 'Hide');
        }
        if (settingsOpen && typeof profiles !== 'undefined' && profiles[editingProfileIndex]) {
            setSettingsConnStatus(isProfileConfigured(profiles[editingProfileIndex]) ? tr('status_configured', null, 'Configured') : tr('status_not_configured', null, 'Not Configured'), '');
        }
        if (modesListEl) {
            modesListEl._forceRebuild = true;
        }
        if (catsListEl) {
            catsListEl._forceRebuild = true;
        }
        if (itemsListEl) {
            itemsListEl._forceRebuild = true;
        }
        if (typeof renderModes === 'function') {
            renderModes();
        }
        if (typeof renderCats === 'function') {
            renderCats();
        }
        if (typeof renderItems === 'function') {
            renderItems();
        }
        allQuickActionPills = [];
        lastQuickActionSig = '';
        if (typeof ensureQuickActionBar === 'function') {
            ensureQuickActionBar();
        }
        if (typeof syncDiscoveryFilterBarUi === 'function') {
            syncDiscoveryFilterBarUi();
        }
        if (typeof syncOsdQuickActionsVisibility === 'function') {
            syncOsdQuickActionsVisibility();
        }
        if (typeof updatePreviewPanel === 'function') {
            updatePreviewPanel(true);
        }
        lastHelpBarSig = '';
        if (typeof updateContextualHelpBar === 'function') {
            updateContextualHelpBar();
        }
        if (latestGithubReleaseInfo && typeof applyGithubReleaseStatusUi === 'function') {
            applyGithubReleaseStatusUi(latestGithubReleaseInfo);
        }
        if (typeof showToast === 'function') {
            showToast('\uD83C\uDF10 ' + tr('lang_changed_toast', { lang: meta ? meta.nativeName : applied }, 'Language: ' + applied));
        }
    }

    function syncProviderTypeVisuals(pType) {
        if (selProviderTypeEl) {
            selProviderTypeEl.value = pType;
        }
        if (tabProvStalkerEl) {
            tabProvStalkerEl.classList.toggle('active', pType === 'stalker');
        }
        if (tabProvXtreamEl) {
            tabProvXtreamEl.classList.toggle('active', pType === 'xtream');
        }
        if (tabProvM3uEl) {
            tabProvM3uEl.classList.toggle('active', pType === 'm3u');
        }
        if (settingsActiveTypePillEl) {
            settingsActiveTypePillEl.textContent = (pType === 'xtream') ? 'Xtream Codes API' : ((pType === 'm3u') ? 'M3U Playlist' : 'Stalker MAC');
        }
    }

    function switchSettingsCategory(catId, focusPanel) {
        var validCat = (SETTINGS_CATEGORIES.indexOf(catId) !== -1) ? catId : 'general';
        activeSettingsCat = validCat;
        for (var i = 0; i < settingsCatEls.length; i++) {
            var btn = settingsCatEls[i];
            var isAct = btn && btn.getAttribute('data-settings-cat') === validCat;
            if (btn && btn.classList) {
                btn.classList.toggle('active', isAct);
                btn.setAttribute('aria-current', isAct ? 'true' : 'false');
            }
        }
        for (var k = 0; k < SETTINGS_CATEGORIES.length; k++) {
            var cid = SETTINGS_CATEGORIES[k];
            var pnl = settingsPanelEls[cid];
            if (pnl && pnl.classList) {
                pnl.classList.toggle('active', cid === validCat);
            }
        }
        if (validCat === 'language') {
            renderLanguagePickerGrid(languageOptionEls.length > 0);
        } else if (validCat === 'system' && typeof refreshCacheAndBackupStatusUi === 'function') {
            refreshCacheAndBackupStatusUi();
        }
        if (settingsHeaderSubtitleEl) {
            settingsHeaderSubtitleEl.textContent = getSettingsCategorySubtitle(validCat);
        }
        if (settingsPanelsScrollEl) {
            settingsPanelsScrollEl.scrollTop = 0;
        }
        settingsRow = 0;
        settingsCol = 0;
        settingsLastColRatio = 0;
        if (focusPanel === true) {
            settingsFocusZone = 'panel';
        } else if (focusPanel === false) {
            settingsFocusZone = 'cats';
        }
        var curProvType = (selProviderTypeEl && selProviderTypeEl.value) ? selProviderTypeEl.value : 'stalker';
        rebuildSettingsGrid(curProvType);
        if (settingsOpen && typeof updateSettingsFocus === 'function') {
            updateSettingsFocus();
        }
    }

    function rebuildSettingsGrid(providerType) {
        var pType = (providerType === 'xtream' || providerType === 'm3u') ? providerType : 'stalker';
        syncProviderTypeVisuals(pType);
        if (providerFieldsStalkerEl) {
            providerFieldsStalkerEl.style.display = (pType === 'stalker') ? 'block' : 'none';
        }
        if (providerFieldsXtreamEl) {
            providerFieldsXtreamEl.style.display = (pType === 'xtream') ? 'block' : 'none';
        }
        if (providerFieldsM3uEl) {
            providerFieldsM3uEl.style.display = (pType === 'm3u') ? 'block' : 'none';
        }
        var rows = [];
        if (activeSettingsCat === 'appearance') {
            rows.push([selThemeEl, selUiFontSizeEl].filter(Boolean));
            rows.push([typeof selUiStyleEl !== 'undefined' ? selUiStyleEl : null, typeof selUiEffectsEl !== 'undefined' ? selUiEffectsEl : null].filter(Boolean));
            rows.push([typeof selDefaultVodLayoutEl !== 'undefined' ? selDefaultVodLayoutEl : null].filter(Boolean));
            rows.push([selStartupModeEl, selOsdTimeoutEl].filter(Boolean));
            rows.push([typeof selEpgTransparencyEl !== 'undefined' ? selEpgTransparencyEl : null, typeof selEpgMiniPlayerEl !== 'undefined' ? selEpgMiniPlayerEl : null].filter(Boolean));
            rows.push([typeof selGuideOverlayModeEl !== 'undefined' ? selGuideOverlayModeEl : null, typeof selMergedPlaylistsEl !== 'undefined' ? selMergedPlaylistsEl : null].filter(Boolean));
            rows.push([typeof selGuidePipEl !== 'undefined' ? selGuidePipEl : null, typeof selDedupChannelsEl !== 'undefined' ? selDedupChannelsEl : null].filter(Boolean));
            rows.push([typeof btnOpenCatPrefixEl !== 'undefined' ? btnOpenCatPrefixEl : null].filter(Boolean));
            rows.push([typeof selClockFormatEl !== 'undefined' ? selClockFormatEl : null].filter(Boolean));
            rows.push([typeof selHideEmptyCatsEl !== 'undefined' ? selHideEmptyCatsEl : null, typeof selHideAdultCatsEl !== 'undefined' ? selHideAdultCatsEl : null].filter(Boolean));
        } else if (activeSettingsCat === 'language') {
            if (typeof languageOptionEls !== 'undefined' && languageOptionEls && languageOptionEls.length > 0) {
                for (var li = 0; li < languageOptionEls.length; li += 3) {
                    rows.push(languageOptionEls.slice(li, li + 3));
                }
            }
        } else if (activeSettingsCat === 'playback') {
            rows.push([selBufferModeEl, selPlaylistAutoUpdateEl].filter(Boolean));
            rows.push([typeof selStreamFormatEl !== 'undefined' ? selStreamFormatEl : null, typeof selVodBufferSizeEl !== 'undefined' ? selVodBufferSizeEl : null].filter(Boolean));
            var diagBtnRow = [];
            if (typeof btnRunSpeedDiagEl !== 'undefined' && btnRunSpeedDiagEl) { diagBtnRow.push(btnRunSpeedDiagEl); }
            if (typeof btnApplyDiagBuffersEl !== 'undefined' && btnApplyDiagBuffersEl && btnApplyDiagBuffersEl.style.display !== 'none') { diagBtnRow.push(btnApplyDiagBuffersEl); }
            if (diagBtnRow.length > 0) { rows.push(diagBtnRow); }
            rows.push([selPrefAudioLangEl, typeof selAudioPassthroughEl !== 'undefined' ? selAudioPassthroughEl : null].filter(Boolean));
            rows.push([typeof selAudioDelayEl !== 'undefined' ? selAudioDelayEl : null, typeof selAfrModeEl !== 'undefined' ? selAfrModeEl : null].filter(Boolean));
            rows.push([typeof selAudioNightModeEl !== 'undefined' ? selAudioNightModeEl : null, typeof selDefaultAspectEl !== 'undefined' ? selDefaultAspectEl : null].filter(Boolean));
            rows.push([typeof selAspectCycleModesEl !== 'undefined' ? selAspectCycleModesEl : null, typeof selDpadLiveActionEl !== 'undefined' ? selDpadLiveActionEl : null].filter(Boolean));
            rows.push([typeof selAutoplayNextEl !== 'undefined' ? selAutoplayNextEl : null, typeof selNextEpCountdownEl !== 'undefined' ? selNextEpCountdownEl : null].filter(Boolean));
            rows.push([typeof selZapDelayEl !== 'undefined' ? selZapDelayEl : null, typeof selDefaultSleepTimerEl !== 'undefined' ? selDefaultSleepTimerEl : null].filter(Boolean));
            rows.push([typeof selTimeshiftEnabledEl !== 'undefined' ? selTimeshiftEnabledEl : null, typeof selAutoReconnectEl !== 'undefined' ? selAutoReconnectEl : null].filter(Boolean));
            rows.push([typeof selAutoBootEl !== 'undefined' ? selAutoBootEl : null, typeof selStreamHealthHudEl !== 'undefined' ? selStreamHealthHudEl : null].filter(Boolean));
        } else if (activeSettingsCat === 'subtitles') {
            var presetRow = [typeof btnSubPresetStudioEl !== 'undefined' ? btnSubPresetStudioEl : null, typeof btnSubPresetGlassEl !== 'undefined' ? btnSubPresetGlassEl : null, typeof btnSubPresetCinemaEl !== 'undefined' ? btnSubPresetCinemaEl : null, typeof btnSubPresetContrastEl !== 'undefined' ? btnSubPresetContrastEl : null].filter(Boolean);
            if (presetRow.length > 0) { rows.push(presetRow); }
            rows.push([selPrefSubLangEl, typeof selAutoOnlineSubEl !== 'undefined' ? selAutoOnlineSubEl : null].filter(Boolean));
            rows.push([typeof selSubDualEnabledEl !== 'undefined' ? selSubDualEnabledEl : null, typeof selSubSecondaryLangEl !== 'undefined' ? selSubSecondaryLangEl : null].filter(Boolean));
            if (typeof subSwatchBtnEls !== 'undefined' && subSwatchBtnEls && subSwatchBtnEls.length > 0) {
                rows.push(subSwatchBtnEls.slice());
            }
            rows.push([typeof selSubColorEl !== 'undefined' ? selSubColorEl : null, typeof selSubSizeEl !== 'undefined' ? selSubSizeEl : null].filter(Boolean));
            rows.push([typeof selSubFontEl !== 'undefined' ? selSubFontEl : null, typeof selSubTextOpacityEl !== 'undefined' ? selSubTextOpacityEl : null].filter(Boolean));
            rows.push([typeof selSubBgOpacityEl !== 'undefined' ? selSubBgOpacityEl : null, typeof selSubBgColorEl !== 'undefined' ? selSubBgColorEl : null].filter(Boolean));
            rows.push([typeof selSubEdgeEl !== 'undefined' ? selSubEdgeEl : null, typeof selSubPosEl !== 'undefined' ? selSubPosEl : null].filter(Boolean));
            rows.push([typeof selSubOffsetPxEl !== 'undefined' ? selSubOffsetPxEl : null].filter(Boolean));
            rows.push([typeof selSubDelayEl !== 'undefined' ? selSubDelayEl : null, typeof btnSubResetDefaultsEl !== 'undefined' ? btnSubResetDefaultsEl : null].filter(Boolean));
        } else if (activeSettingsCat === 'epg') {
            rows.push([inpEpgUrlEl, selEpgOffsetEl].filter(Boolean));
            rows.push([typeof inpEpgExtraUrlsEl !== 'undefined' ? inpEpgExtraUrlsEl : null, typeof selLogoPriorityEl !== 'undefined' ? selLogoPriorityEl : null].filter(Boolean));
            rows.push([typeof selEpgFuzzyEl !== 'undefined' ? selEpgFuzzyEl : null, typeof selEpgRefreshIntervalEl !== 'undefined' ? selEpgRefreshIntervalEl : null].filter(Boolean));
            rows.push([selUaPresetEl, inpProfileUaEl].filter(Boolean));
            rows.push([inpProfileRefererEl, typeof selCookieRefreshIntervalEl !== 'undefined' ? selCookieRefreshIntervalEl : null].filter(Boolean));
            rows.push([typeof inpCustomProxyUrlEl !== 'undefined' ? inpCustomProxyUrlEl : null].filter(Boolean));
        } else if (activeSettingsCat === 'parental') {
            rows.push([inpPinEl, typeof selHideLockedPreviewsEl !== 'undefined' ? selHideLockedPreviewsEl : null].filter(Boolean));
        } else if (activeSettingsCat === 'system') {
            rows.push([btnBackupExportEl, btnBackupImportEl, typeof btnClearEpgPosterCacheEl !== 'undefined' ? btnClearEpgPosterCacheEl : null, btnRestartEl].filter(Boolean));
            rows.push([typeof selBackupReminderEl !== 'undefined' ? selBackupReminderEl : null].filter(Boolean));
            rows.push([typeof btnOpenKeymapEl !== 'undefined' ? btnOpenKeymapEl : null].filter(Boolean));
            rows.push([typeof inpNasTargetEl !== 'undefined' ? inpNasTargetEl : null, typeof selNasAutoExportEl !== 'undefined' ? selNasAutoExportEl : null].filter(Boolean));
            rows.push([typeof inpNasUserEl !== 'undefined' ? inpNasUserEl : null, typeof inpNasPassEl !== 'undefined' ? inpNasPassEl : null].filter(Boolean));
            rows.push([typeof btnNasTestEl !== 'undefined' ? btnNasTestEl : null].filter(Boolean));
            rows.push([typeof inpTmdbKeyEl !== 'undefined' ? inpTmdbKeyEl : null, typeof inpOpensubKeyEl !== 'undefined' ? inpOpensubKeyEl : null].filter(Boolean));
            rows.push([typeof inpOpensubUserEl !== 'undefined' ? inpOpensubUserEl : null, typeof inpOpensubPassEl !== 'undefined' ? inpOpensubPassEl : null].filter(Boolean));
            rows.push([typeof btnOpensubLoginEl !== 'undefined' ? btnOpensubLoginEl : null].filter(Boolean));
            rows.push([typeof inpTraktClientIdEl !== 'undefined' ? inpTraktClientIdEl : null].filter(Boolean));
            rows.push([typeof inpTraktUserEl !== 'undefined' ? inpTraktUserEl : null, typeof inpTraktTokenEl !== 'undefined' ? inpTraktTokenEl : null].filter(Boolean));
            rows.push([typeof btnTraktSyncEl !== 'undefined' ? btnTraktSyncEl : null].filter(Boolean));
            rows.push([typeof btnSyncExportEl !== 'undefined' ? btnSyncExportEl : null, typeof btnSyncImportEl !== 'undefined' ? btnSyncImportEl : null].filter(Boolean));
        } else if (activeSettingsCat === 'about') {
            rows.push([btnAboutReleaseCheckEl].filter(Boolean));
        } else {
            var provRow = [];
            if (tabProvStalkerEl && tabProvXtreamEl && tabProvM3uEl) {
                provRow = [tabProvStalkerEl, tabProvXtreamEl, tabProvM3uEl];
            } else if (selProviderTypeEl) {
                provRow = [selProviderTypeEl];
            }
            rows.push([selProfileEl, inpProfileNameEl].filter(Boolean));
            rows.push([btnProfileNewEl, btnProfileDelEl, typeof btnTestConnEl !== 'undefined' ? btnTestConnEl : null].filter(Boolean));
            rows.push(provRow);
            if (pType === 'xtream') {
                rows.push([inpXtreamUrlEl].filter(Boolean));
                rows.push([inpXtreamUserEl, inpXtreamPassEl, btnXtreamPassToggleEl].filter(Boolean));
            } else if (pType === 'm3u') {
                rows.push([inpM3uUrlEl].filter(Boolean));
                rows.push([btnM3uFileEl, btnM3uClearEl].filter(Boolean));
            } else {
                rows.push([inpPortalEl].filter(Boolean));
                rows.push([inpMacEl].filter(Boolean));
            }
        }
        rows.push([btnCancelEl, btnSaveEl].filter(Boolean));
        settingsRightStartRow = rows.length;
        settingsGrid = rows.filter(function(r) { return r.length > 0; });
        if (settingsRow >= settingsGrid.length) {
            settingsRow = Math.max(0, settingsGrid.length - 1);
        }
        if (settingsGrid[settingsRow] && settingsCol >= settingsGrid[settingsRow].length) {
            settingsCol = Math.max(0, settingsGrid[settingsRow].length - 1);
        }
    }

    function resolveNextSettingsCol(prevRowArr, nextRowArr, prevCol) {
        if (!nextRowArr || nextRowArr.length <= 1) {
            if (prevRowArr && prevRowArr.length > 1 && prevRowArr[0] !== tabProvStalkerEl) {
                settingsLastColRatio = prevCol / (prevRowArr.length - 1);
            }
            return 0;
        }
        if (nextRowArr[0] === tabProvStalkerEl) {
            if (prevRowArr && prevRowArr.length > 1 && prevRowArr[0] !== tabProvStalkerEl) {
                settingsLastColRatio = prevCol / (prevRowArr.length - 1);
            }
            var curType = (selProviderTypeEl && selProviderTypeEl.value) ? selProviderTypeEl.value : 'stalker';
            return (curType === 'xtream') ? 1 : ((curType === 'm3u') ? 2 : 0);
        }
        var ratio = settingsLastColRatio;
        if (prevRowArr && prevRowArr.length > 1 && prevRowArr[0] !== tabProvStalkerEl) {
            ratio = prevCol / (prevRowArr.length - 1);
            settingsLastColRatio = ratio;
        }
        var mapped = Math.round(ratio * (nextRowArr.length - 1));
        return Math.max(0, Math.min(nextRowArr.length - 1, mapped));
    }
    rebuildSettingsGrid('stalker');

    var pinModalEl = document.getElementById('pin-modal');
    var inpPinVerifyEl = document.getElementById('inp-pin-verify');
    var btnPinUnlockEl = document.getElementById('btn-pin-unlock');
    var btnPinCancelEl = document.getElementById('btn-pin-cancel');
    var pinStatusMsgEl = document.getElementById('pin-status-msg');
    var pinGrid = [
        [inpPinVerifyEl].filter(Boolean),
        [btnPinUnlockEl, btnPinCancelEl].filter(Boolean)
    ];
    var pinEls = [inpPinVerifyEl, btnPinUnlockEl, btnPinCancelEl].filter(Boolean);

    var exitModalEl = document.getElementById('exit-modal');
    var exitModalMsgEl = document.getElementById('exit-modal-msg');
    var btnExitConfirmEl = document.getElementById('btn-exit-confirm');
    var btnExitFullscreenEl = document.getElementById('btn-exit-fullscreen');
    var btnExitCancelEl = document.getElementById('btn-exit-cancel');

    var searchModal = document.getElementById('search-modal');
    var searchScopeBarEl = document.getElementById('search-scope-bar');
    var searchScopeTabs = searchScopeBarEl ? Array.prototype.slice.call(searchScopeBarEl.querySelectorAll('.search-scope-tab')) : [];
    var searchInput = document.getElementById('inp-search');
    var btnSearchClearEl = document.getElementById('btn-search-clear');
    var searchStatusBarEl = document.getElementById('search-status-bar');
    var searchResultsContainer = document.getElementById('search-results');
    var filterModal = document.getElementById('filter-modal');
    var filterModalTitle = document.getElementById('filter-modal-title');
    var inpFilterEl = document.getElementById('inp-filter');
    var filterStatusMsgEl = document.getElementById('filter-status-msg');
    var btnFilterApplyEl = document.getElementById('btn-filter-apply');
    var btnFilterClearEl = document.getElementById('btn-filter-clear');
    var filterGrid = [
        [inpFilterEl].filter(Boolean),
        [btnFilterApplyEl, btnFilterClearEl].filter(Boolean)
    ];
    var filterEls = [inpFilterEl, btnFilterApplyEl, btnFilterClearEl].filter(Boolean);

    var epgModal = document.getElementById('epg-modal');
    var epgModalTitle = document.getElementById('epg-modal-title');
    var btnEpgRecEl = document.getElementById('btn-epg-rec');
    var btnEpgOffsetEl = document.getElementById('btn-epg-offset');
    var btnEpgViewToggleEl = document.getElementById('btn-epg-view-toggle');
    var epgModalList = document.getElementById('epg-modal-list');
    var epgModalProgTitle = document.getElementById('epg-modal-prog-title');
    var epgModalProgTime = document.getElementById('epg-modal-prog-time');
    var epgModalDesc = document.getElementById('epg-modal-desc');
    var epgGridContainerEl = document.getElementById('epg-grid-container');
    var epgGridTimelineEl = document.getElementById('epg-grid-timeline');
    var epgGridRowsEl = document.getElementById('epg-grid-rows');
    var epgGridSelTitleEl = document.getElementById('epg-grid-sel-title');
    var epgGridSelDescEl = document.getElementById('epg-grid-sel-desc');


    function showToast(message) {
        if (!message) {
            return;
        }
        var toastEl = document.getElementById('vortixtv-toast');
        if (!toastEl) {
            toastEl = document.createElement('div');
            toastEl.id = 'vortixtv-toast';
            document.body.appendChild(toastEl);
        }
        toastEl.textContent = message;
        toastEl.classList.add('visible');
        if (toastTimeout) {
            clearTimeout(toastTimeout);
        }
        toastTimeout = setTimeout(function() {
            toastEl.classList.remove('visible');
        }, 2500);
    }

    function formatSubtitleDelayLabel(ms) {
        var clean = Math.max(-5000, Math.min(5000, Math.round((Number(ms) || 0) / 250) * 250));
        if (clean === 0) {
            return '0ms';
        }
        return (clean > 0 ? '+' : '') + clean + 'ms';
    }

    function computeSubtitleBoxStyleClasses(opts) {
        var o = opts || {};
        var bg = String(o.bg || 'semi').toLowerCase();
        if (bg !== 'none' && bg !== 'semi' && bg !== 'solid' && bg !== 'outline') {
            bg = 'semi';
        }
        var pos = String(o.pos || 'standard').toLowerCase();
        if (pos !== 'low' && pos !== 'standard' && pos !== 'high' && pos !== 'top') {
            pos = 'standard';
        }
        return {
            bg: bg,
            pos: pos,
            bgClass: 'sub-bg-' + bg,
            posClass: 'sub-pos-' + pos,
            bgLabel: bg.toUpperCase(),
            posLabel: pos.toUpperCase()
        };
    }

    function syncLegacySubtitleBgVar() {
        if (subtitleBgOpacity <= 0) {
            subtitleBg = (subtitleEdge === 'outline') ? 'outline' : 'none';
        } else if (subtitleBgOpacity >= 100) {
            subtitleBg = 'solid';
        } else {
            subtitleBg = 'semi';
        }
        safeSetStorage('cfg_sub_bg', subtitleBg);
    }

    function applySubtitlePreset(presetId) {
        var preset = SUBTITLE_STYLE_PRESETS[presetId];
        if (!preset) {
            return;
        }
        subtitleColor = preset.color;
        subtitleSize = preset.size;
        subtitleFont = preset.font;
        subtitleTextOpacity = preset.textOpacity;
        subtitleBgOpacity = preset.bgOpacity;
        subtitleBgColor = preset.bgColor;
        subtitleEdge = preset.edge;
        subtitlePos = preset.pos;
        safeSetStorage('cfg_sub_color', subtitleColor);
        safeSetStorage('cfg_sub_size', subtitleSize);
        safeSetStorage('cfg_sub_font', subtitleFont);
        safeSetStorage('cfg_sub_text_opacity', String(subtitleTextOpacity));
        safeSetStorage('cfg_sub_bg_opacity', String(subtitleBgOpacity));
        safeSetStorage('cfg_sub_bg_color', subtitleBgColor);
        safeSetStorage('cfg_sub_edge', subtitleEdge);
        safeSetStorage('cfg_sub_pos', subtitlePos);
        syncLegacySubtitleBgVar();
        applySubtitleAppearance();
    }

    function applyDynamicSubtitleInlineStyle(el, isPreview) {
        if (!el || !el.style) {
            return;
        }
        var colorMeta = SUBTITLE_COLOR_META[subtitleColor] || SUBTITLE_COLOR_META.white;
        var bgMeta = SUBTITLE_BG_COLOR_META[subtitleBgColor] || SUBTITLE_BG_COLOR_META.black;
        var fontMeta = SUBTITLE_FONT_META[subtitleFont] || SUBTITLE_FONT_META.sans;
        var edgeMeta = SUBTITLE_EDGE_META[subtitleEdge] || SUBTITLE_EDGE_META.shadow;
        var textAlpha = Math.max(0.5, Math.min(1, (Number(subtitleTextOpacity) || 100) / 100));
        var bgAlpha = Math.max(0, Math.min(1, (Number(subtitleBgOpacity) || 0) / 100));
        var previewSizes = { small: '16px', normal: '20px', large: '25px', xl: '30px' };
        var liveSizes = { small: '28px', normal: '36px', large: '46px', xl: '56px' };
        el.style.setProperty('color', 'rgba(' + colorMeta.rgb + ', ' + textAlpha + ')', 'important');
        el.style.setProperty('font-family', fontMeta.family, 'important');
        el.style.setProperty('font-weight', fontMeta.weight, 'important');
        el.style.setProperty('font-size', (isPreview ? previewSizes[subtitleSize] : liveSizes[subtitleSize]) || (isPreview ? '20px' : '36px'), 'important');
        el.style.setProperty('text-shadow', edgeMeta.css, 'important');
        if (bgAlpha > 0) {
            el.style.setProperty('background', 'rgba(' + bgMeta.rgb + ', ' + bgAlpha + ')', 'important');
            el.style.setProperty('padding', isPreview ? '7px 16px' : '8px 22px', 'important');
            el.style.setProperty('border-radius', '10px', 'important');
            el.style.setProperty('border', bgAlpha >= 0.9 ? '1px solid rgba(255, 255, 255, 0.16)' : (bgAlpha >= 0.2 ? '1px solid rgba(255, 255, 255, 0.08)' : 'none'), 'important');
        } else {
            el.style.setProperty('background', 'transparent', 'important');
            el.style.setProperty('padding', isPreview ? '4px 10px' : '2px 12px', 'important');
            el.style.setProperty('border-radius', '0px', 'important');
            el.style.setProperty('border', 'none', 'important');
        }
    }

    function applySubtitleAppearance() {
        var boxStyle = computeSubtitleBoxStyleClasses({ bg: subtitleBg, pos: subtitlePos, bgOpacity: subtitleBgOpacity });
        var colorMeta = SUBTITLE_COLOR_META[subtitleColor] || SUBTITLE_COLOR_META.white;
        var bgMeta = SUBTITLE_BG_COLOR_META[subtitleBgColor] || SUBTITLE_BG_COLOR_META.black;
        var edgeMeta = SUBTITLE_EDGE_META[subtitleEdge] || SUBTITLE_EDGE_META.shadow;
        var fontMeta = SUBTITLE_FONT_META[subtitleFont] || SUBTITLE_FONT_META.sans;
        var allColorClasses = ['sub-yellow', 'sub-cyan', 'sub-color-white', 'sub-color-warm', 'sub-color-yellow', 'sub-color-amber', 'sub-color-cyan', 'sub-color-sky', 'sub-color-green', 'sub-color-pink', 'sub-color-magenta'];
        var allSizeClasses = ['sub-size-small', 'sub-size-normal', 'sub-size-lg', 'sub-size-large', 'sub-size-xl'];
        var allBgClasses = ['sub-bg-none', 'sub-bg-semi', 'sub-bg-solid', 'sub-bg-outline'];
        var allPosClasses = ['sub-pos-low', 'sub-pos-standard', 'sub-pos-high', 'sub-pos-top'];

        if (subtitleBoxEl) {
            for (var ci = 0; ci < allColorClasses.length; ci++) { subtitleBoxEl.classList.remove(allColorClasses[ci]); }
            for (var si = 0; si < allSizeClasses.length; si++) { subtitleBoxEl.classList.remove(allSizeClasses[si]); }
            for (var bi = 0; bi < allBgClasses.length; bi++) { subtitleBoxEl.classList.remove(allBgClasses[bi]); }
            for (var pi = 0; pi < allPosClasses.length; pi++) { subtitleBoxEl.classList.remove(allPosClasses[pi]); }
            subtitleBoxEl.classList.add('sub-color-' + subtitleColor);
            if (subtitleColor === 'yellow') { subtitleBoxEl.classList.add('sub-yellow'); }
            if (subtitleColor === 'cyan') { subtitleBoxEl.classList.add('sub-cyan'); }
            subtitleBoxEl.classList.add(subtitleSize === 'large' ? 'sub-size-lg' : ('sub-size-' + subtitleSize));
            subtitleBoxEl.classList.add(boxStyle.bgClass);
            subtitleBoxEl.classList.add(boxStyle.posClass);
            applyDynamicSubtitleInlineStyle(subtitleBoxEl, false);
            var cleanLiveOffsetPx = Math.max(-60, Math.min(120, Math.round((Number(subtitleOffsetPx) || 0) / 10) * 10));
            var liveTranslateY = (subtitlePos === 'top') ? cleanLiveOffsetPx : (-cleanLiveOffsetPx);
            var usesCenteredBox = Boolean(
                boxStyle.bgClass === 'sub-bg-semi' ||
                boxStyle.bgClass === 'sub-bg-solid' ||
                (Number(subtitleBgOpacity) || 0) > 0
            );
            if (usesCenteredBox) {
                subtitleBoxEl.style.setProperty('left', '50%', 'important');
                subtitleBoxEl.style.setProperty('right', 'auto', 'important');
                subtitleBoxEl.style.setProperty('margin-right', '-50%', 'important');
                subtitleBoxEl.style.setProperty('max-width', '82%', 'important');
                var centeredTf = liveTranslateY ? ('translateX(-50%) translateY(' + liveTranslateY + 'px)') : 'translateX(-50%)';
                subtitleBoxEl.style.setProperty('-webkit-transform', centeredTf, 'important');
                subtitleBoxEl.style.setProperty('transform', centeredTf, 'important');
            } else {
                subtitleBoxEl.style.setProperty('left', '10%', 'important');
                subtitleBoxEl.style.setProperty('right', '10%', 'important');
                subtitleBoxEl.style.setProperty('margin-right', '0px', 'important');
                subtitleBoxEl.style.setProperty('max-width', 'none', 'important');
                var spanTf = liveTranslateY ? ('translateY(' + liveTranslateY + 'px)') : 'none';
                subtitleBoxEl.style.setProperty('-webkit-transform', spanTf, 'important');
                subtitleBoxEl.style.setProperty('transform', spanTf, 'important');
            }
        }
        if (subtitleBoxSecondaryEl) {
            var secOffsetPx = Math.max(-60, Math.min(120, Math.round((Number(subtitleOffsetPx) || 0) / 10) * 10));
            var secTranslateY = (subtitlePos === 'top') ? secOffsetPx : (-secOffsetPx);
            var secTf = secTranslateY ? ('translateX(-50%) translateY(' + secTranslateY + 'px)') : 'translateX(-50%)';
            subtitleBoxSecondaryEl.style.setProperty('-webkit-transform', secTf, 'important');
            subtitleBoxSecondaryEl.style.setProperty('transform', secTf, 'important');
            if (subtitlePos === 'top') {
                subtitleBoxSecondaryEl.style.setProperty('top', '132px', 'important');
                subtitleBoxSecondaryEl.style.setProperty('bottom', 'auto', 'important');
            } else if (subtitlePos === 'high') {
                subtitleBoxSecondaryEl.style.setProperty('bottom', '128px', 'important');
                subtitleBoxSecondaryEl.style.setProperty('top', 'auto', 'important');
            } else if (subtitlePos === 'low') {
                subtitleBoxSecondaryEl.style.setProperty('bottom', '10px', 'important');
                subtitleBoxSecondaryEl.style.setProperty('top', 'auto', 'important');
            } else {
                subtitleBoxSecondaryEl.style.setProperty('bottom', '52px', 'important');
                subtitleBoxSecondaryEl.style.setProperty('top', 'auto', 'important');
            }
            if (!subtitleDualEnabled) {
                subtitleBoxSecondaryEl.classList.remove('visible');
                subtitleBoxSecondaryEl.textContent = '';
            }
        }
        if (tracksStyleColorEl) {
            tracksStyleColorEl.textContent = 'Color: ' + colorMeta.label.toUpperCase();
        }
        if (tracksStyleSizeEl) {
            tracksStyleSizeEl.textContent = 'Size: ' + subtitleSize.toUpperCase();
        }
        if (tracksStyleBgEl) {
            tracksStyleBgEl.textContent = 'BG: ' + subtitleBgOpacity + '% ' + bgMeta.label.toUpperCase();
        }
        if (tracksStylePosEl) {
            tracksStylePosEl.textContent = 'Pos: ' + boxStyle.posLabel + (subtitleOffsetPx ? ((subtitleOffsetPx > 0 ? ' +' : ' ') + subtitleOffsetPx + 'px') : '');
        }
        if (tracksStyleDelayEl) {
            tracksStyleDelayEl.textContent = 'Sync: ' + formatSubtitleDelayLabel(subtitleDelayMs);
        }
        if (tracksStyleSpeedEl) {
            tracksStyleSpeedEl.textContent = 'Speed: ' + currentPlaybackSpeed + 'x';
        }
        var previewTextEl = document.getElementById('tracks-sub-preview-text');
        if (previewTextEl) {
            for (var pci = 0; pci < allColorClasses.length; pci++) { previewTextEl.classList.remove(allColorClasses[pci]); }
            for (var psi = 0; psi < allSizeClasses.length; psi++) { previewTextEl.classList.remove(allSizeClasses[psi]); }
            for (var pbi = 0; pbi < allBgClasses.length; pbi++) { previewTextEl.classList.remove(allBgClasses[pbi]); }
            previewTextEl.classList.add('sub-color-' + subtitleColor);
            previewTextEl.classList.add(subtitleSize === 'large' ? 'sub-size-lg' : ('sub-size-' + subtitleSize));
            previewTextEl.classList.add(boxStyle.bgClass);
            applyDynamicSubtitleInlineStyle(previewTextEl, true);
            previewTextEl.textContent = tr('tracks_sub_preview', null, 'Subtitle Preview').split(' — ')[0] + ' — ' + colorMeta.label.toUpperCase() + ' • ' + subtitleBgOpacity + '% BG • ' + edgeMeta.label.toUpperCase();
        }
        var settingsSubTextEl = document.getElementById('settings-sub-preview-text');
        if (settingsSubTextEl) {
            for (var sci = 0; sci < allColorClasses.length; sci++) { settingsSubTextEl.classList.remove(allColorClasses[sci]); }
            for (var ssi = 0; ssi < allSizeClasses.length; ssi++) { settingsSubTextEl.classList.remove(allSizeClasses[ssi]); }
            for (var sbi = 0; sbi < allBgClasses.length; sbi++) { settingsSubTextEl.classList.remove(allBgClasses[sbi]); }
            settingsSubTextEl.classList.add('sub-color-' + subtitleColor);
            settingsSubTextEl.classList.add(subtitleSize === 'large' ? 'sub-size-lg' : ('sub-size-' + subtitleSize));
            settingsSubTextEl.classList.add(boxStyle.bgClass);
            applyDynamicSubtitleInlineStyle(settingsSubTextEl, true);
        }
        var settingsSubStackEl = document.getElementById('settings-sub-preview-stack');
        if (settingsSubStackEl && settingsSubStackEl.style) {
            var previewOffScaled = Math.max(-24, Math.min(36, Math.round((Number(subtitleOffsetPx) || 0) * 0.3)));
            var previewShiftY = (subtitlePos === 'top') ? previewOffScaled : (-previewOffScaled);
            settingsSubStackEl.style.transform = previewShiftY ? ('translateY(' + previewShiftY + 'px)') : '';
        }
        var settingsSubSecEl = document.getElementById('settings-sub-preview-secondary');
        if (settingsSubSecEl) {
            if (subtitleDualEnabled) {
                var secSamples = {
                    eng: 'English secondary subtitle line (Dual Mode)',
                    ara: 'سطر الترجمة الثانوي باللغة العربية (وضع مزدوج)',
                    spa: 'Línea secundaria de subtítulos en español',
                    fre: 'Ligne secondaire de sous-titres en français',
                    ger: 'Zweite Untertitelzeile auf Deutsch',
                    tur: 'İkinci altyazı satırı (Çift Dil Modu)',
                    por: 'Linha secundária de legendas em português',
                    ita: 'Riga secondaria dei sottotitoli in italiano',
                    rus: 'Вторая строка субтитров на русском',
                    hin: 'द्वितीयक उपशीर्षक पंक्ति (डुअल मोड)'
                };
                settingsSubSecEl.textContent = secSamples[subtitleSecondaryLang] || ('Secondary subtitle (' + String(subtitleSecondaryLang || 'EN').toUpperCase() + ')');
                settingsSubSecEl.style.display = 'inline-block';
            } else {
                settingsSubSecEl.style.display = 'none';
            }
        }
        var settingsSubStageEl = document.getElementById('settings-sub-preview-stage');
        if (settingsSubStageEl) {
            for (var spi = 0; spi < allPosClasses.length; spi++) { settingsSubStageEl.classList.remove(allPosClasses[spi]); }
            settingsSubStageEl.classList.add(boxStyle.posClass);
        }
        var settingsSubMetaEl = document.getElementById('settings-sub-preview-meta');
        if (settingsSubMetaEl) {
            var bgDesc = subtitleBgOpacity > 0 ? (subtitleBgOpacity + '% ' + bgMeta.label.toUpperCase()) : '0% CLEAR';
            var offSuffix = subtitleOffsetPx ? (' • ' + (subtitleOffsetPx > 0 ? '+' : '') + subtitleOffsetPx + 'PX') : '';
            var dualSuffix = subtitleDualEnabled ? (' • DUAL ' + String(subtitleSecondaryLang || 'ENG').toUpperCase()) : '';
            settingsSubMetaEl.textContent = colorMeta.label.toUpperCase() + ' • ' + fontMeta.label.toUpperCase() + ' • ' + subtitleSize.toUpperCase() + ' • ' + bgDesc + ' • ' + edgeMeta.label.toUpperCase() + ' • ' + boxStyle.posLabel + offSuffix + dualSuffix + ' • ' + formatSubtitleDelayLabel(subtitleDelayMs);
        }
        if (subSwatchBtnEls && subSwatchBtnEls.length > 0) {
            for (var sw = 0; sw < subSwatchBtnEls.length; sw++) {
                var swBtn = subSwatchBtnEls[sw];
                var swColor = swBtn.getAttribute('data-sub-color') || '';
                swBtn.classList.toggle('active', swColor === subtitleColor);
                swBtn.setAttribute('aria-checked', swColor === subtitleColor ? 'true' : 'false');
            }
        }
        var presetButtons = [btnSubPresetStudioEl, btnSubPresetGlassEl, btnSubPresetCinemaEl, btnSubPresetContrastEl];
        for (var pb = 0; pb < presetButtons.length; pb++) {
            var pBtn = presetButtons[pb];
            if (!pBtn) continue;
            var pId = pBtn.getAttribute('data-sub-preset') || '';
            var pDef = SUBTITLE_STYLE_PRESETS[pId];
            var isMatch = Boolean(pDef &&
                subtitleColor === pDef.color &&
                subtitleSize === pDef.size &&
                subtitleFont === pDef.font &&
                subtitleTextOpacity === pDef.textOpacity &&
                subtitleBgOpacity === pDef.bgOpacity &&
                subtitleBgColor === pDef.bgColor &&
                subtitleEdge === pDef.edge);
            pBtn.classList.toggle('active', isMatch);
        }
        if (selSubColorEl && selSubColorEl.value !== subtitleColor) { selSubColorEl.value = subtitleColor; }
        if (selSubSizeEl && selSubSizeEl.value !== subtitleSize) { selSubSizeEl.value = subtitleSize; }
        if (selSubFontEl && selSubFontEl.value !== subtitleFont) { selSubFontEl.value = subtitleFont; }
        if (selSubTextOpacityEl && selSubTextOpacityEl.value !== String(subtitleTextOpacity)) { selSubTextOpacityEl.value = String(subtitleTextOpacity); }
        if (selSubBgOpacityEl && selSubBgOpacityEl.value !== String(subtitleBgOpacity)) { selSubBgOpacityEl.value = String(subtitleBgOpacity); }
        if (selSubBgColorEl && selSubBgColorEl.value !== subtitleBgColor) { selSubBgColorEl.value = subtitleBgColor; }
        if (selSubEdgeEl && selSubEdgeEl.value !== subtitleEdge) { selSubEdgeEl.value = subtitleEdge; }
        if (selSubPosEl && selSubPosEl.value !== subtitlePos) { selSubPosEl.value = subtitlePos; }
        if (selSubOffsetPxEl && selSubOffsetPxEl.value !== String(subtitleOffsetPx)) { selSubOffsetPxEl.value = String(subtitleOffsetPx); }
        if (selSubDualEnabledEl && selSubDualEnabledEl.value !== (subtitleDualEnabled ? 'on' : 'off')) { selSubDualEnabledEl.value = subtitleDualEnabled ? 'on' : 'off'; }
        if (selSubSecondaryLangEl && selSubSecondaryLangEl.value !== subtitleSecondaryLang) { selSubSecondaryLangEl.value = subtitleSecondaryLang; }
        if (selSubDelayEl) {
            var delayStr = String(subtitleDelayMs);
            if (selSubDelayEl.querySelector && selSubDelayEl.querySelector('option[value="' + delayStr + '"]')) {
                selSubDelayEl.value = delayStr;
            }
        }
    }

    function cyclePlaybackSpeed() {
        var speeds = [0.75, 1, 1.25, 1.5, 2];
        var curIdx = speeds.indexOf(currentPlaybackSpeed);
        currentPlaybackSpeed = speeds[(curIdx + 1) % speeds.length];
        try {
            if (activePlaybackBackend === 'shaka' && shakaVideoEl) {
                shakaVideoEl.playbackRate = currentPlaybackSpeed;
            } else if (typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.setSpeed === 'function') {
                webapis.avplay.setSpeed(currentPlaybackSpeed);
            }
        } catch (eSpd) {}
        applySubtitleAppearance();
        if (typeof syncOsdQuickActionsVisibility === 'function') {
            syncOsdQuickActionsVisibility();
        }
        updateOsdStreamTelemetry();
        showOSD(formatOsdTitle(currentPlayingItem), 'Speed: ' + currentPlaybackSpeed + 'x');
        showToast('⏩ Playback Speed: ' + currentPlaybackSpeed + 'x');
    }

    function adjustSubtitleDelay(deltaMs) {
        subtitleDelayMs = Math.max(-5000, Math.min(5000, Math.round(((subtitleDelayMs || 0) + deltaMs) / 250) * 250));
        window._subtitleDelayMs = subtitleDelayMs;
        safeSetStorage('cfg_sub_delay', String(subtitleDelayMs));
        try {
            if (typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.setSubtitlePosition === 'function') {
                webapis.avplay.setSubtitlePosition(subtitleDelayMs);
            }
        } catch (ePos) {}
        applySubtitleAppearance();
        if (currentExternalSubActive) {
            externalSubtitleLastText = '';
            renderExternalSubtitleAtPlaybackTime();
        }
        showToast('⏱ Subtitle Sync: ' + formatSubtitleDelayLabel(subtitleDelayMs));
    }

    function cycleSubtitleBg(dirStep) {
        var ops = [0, 25, 50, 75, 100];
        var idx = ops.indexOf(subtitleBgOpacity);
        var step = (typeof dirStep === 'number' && dirStep < 0) ? -1 : 1;
        subtitleBgOpacity = ops[((idx < 0 ? 3 : idx) + step + ops.length) % ops.length];
        safeSetStorage('cfg_sub_bg_opacity', String(subtitleBgOpacity));
        syncLegacySubtitleBgVar();
        applySubtitleAppearance();
        showToast('💬 Subtitle Box Opacity: ' + subtitleBgOpacity + '%');
    }

    function cycleSubtitleEdge(dirStep) {
        var edges = ['shadow', 'outline', 'glow', 'raised', 'none'];
        var idx = edges.indexOf(subtitleEdge);
        var step = (typeof dirStep === 'number' && dirStep < 0) ? -1 : 1;
        subtitleEdge = edges[((idx < 0 ? 0 : idx) + step + edges.length) % edges.length];
        safeSetStorage('cfg_sub_edge', subtitleEdge);
        syncLegacySubtitleBgVar();
        applySubtitleAppearance();
        showToast('✨ Subtitle Edge: ' + (SUBTITLE_EDGE_META[subtitleEdge] ? SUBTITLE_EDGE_META[subtitleEdge].label : subtitleEdge));
    }

    function cycleSubtitleFont(dirStep) {
        var fonts = ['sans', 'bold', 'serif', 'mono'];
        var idx = fonts.indexOf(subtitleFont);
        var step = (typeof dirStep === 'number' && dirStep < 0) ? -1 : 1;
        subtitleFont = fonts[((idx < 0 ? 0 : idx) + step + fonts.length) % fonts.length];
        safeSetStorage('cfg_sub_font', subtitleFont);
        applySubtitleAppearance();
        showToast('🔤 Subtitle Font: ' + (SUBTITLE_FONT_META[subtitleFont] ? SUBTITLE_FONT_META[subtitleFont].label : subtitleFont));
    }

    function cycleSubtitlePos(dirStep) {
        var positions = ['low', 'standard', 'high', 'top'];
        var idx = positions.indexOf(subtitlePos);
        var step = (typeof dirStep === 'number' && dirStep < 0) ? -1 : 1;
        subtitlePos = positions[((idx < 0 ? 1 : idx) + step + positions.length) % positions.length];
        safeSetStorage('cfg_sub_pos', subtitlePos);
        applySubtitleAppearance();
        showToast('↕ Subtitle Position: ' + subtitlePos.toUpperCase());
    }

    function clearSecondarySubtitleBox() {
        if (subtitleBoxSecondaryEl) {
            subtitleBoxSecondaryEl.textContent = '';
            subtitleBoxSecondaryEl.classList.remove('visible');
        }
    }

    function renderSecondarySubtitleCue(rawText) {
        if (!subtitleBoxSecondaryEl || !subtitlesEnabled || !subtitleDualEnabled) {
            clearSecondarySubtitleBox();
            return;
        }
        var cleaned = String(rawText || '')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/\{[^}]*\}/g, '')
            .replace(/<[^>]+>/g, '')
            .trim();
        if (!cleaned) {
            clearSecondarySubtitleBox();
            return;
        }
        subtitleBoxSecondaryEl.textContent = cleaned;
        subtitleBoxSecondaryEl.classList.add('visible');
    }

    function clearSubtitleBox() {
        if (subtitleClearTimer) {
            clearTimeout(subtitleClearTimer);
            subtitleClearTimer = null;
        }
        if (subtitleDelayTimer) {
            clearTimeout(subtitleDelayTimer);
            subtitleDelayTimer = null;
        }
        if (subtitleBoxEl) {
            subtitleBoxEl.textContent = '';
            subtitleBoxEl.classList.remove('visible');
        }
        clearSecondarySubtitleBox();
    }

    function formatDisplayClockHM(dateOrMs, formatOverride) {
        var d = (dateOrMs instanceof Date) ? dateOrMs : new Date(Number(dateOrMs) || Date.now());
        if (isNaN(d.getTime())) {
            return '--:--';
        }
        var fmt = formatOverride || clockFormatPref || (typeof localStorage !== 'undefined' && localStorage.getItem('cfg_clock_format')) || '24h';
        var h = d.getHours();
        var m = d.getMinutes();
        var mm = (m < 10 ? '0' : '') + m;
        if (fmt === '12h') {
            var suffix = h >= 12 ? ' PM' : ' AM';
            var h12 = h % 12;
            if (h12 === 0) { h12 = 12; }
            return h12 + ':' + mm + suffix;
        }
        var hh = (h < 10 ? '0' : '') + h;
        return hh + ':' + mm;
    }

    function getEffectiveXmltvRefreshMs() {
        var raw = (typeof epgRefreshIntervalHoursPref === 'number') ? epgRefreshIntervalHoursPref : 12;
        if (raw <= 0) {
            return 0;
        }
        return raw * 3600000;
    }

    function isAutoPlayNextEpisodeEnabled() {
        return autoPlayNextPref !== false;
    }

    function getNextEpisodeCountdownSec() {
        var n = Number(nextEpCountdownSecPref) || 10;
        if (n !== 5 && n !== 10 && n !== 15 && n !== 20 && n !== 30) {
            return 10;
        }
        return n;
    }

    function getAudioNightModeCompressorConfig(mode) {
        var m = String(mode || audioNightModePref || 'off');
        if (m === 'night') {
            return { enabled: true, threshold: -34, knee: 24, ratio: 10, attack: 0.004, release: 0.22, gain: 1.25 };
        }
        if (m === 'gentle') {
            return { enabled: true, threshold: -24, knee: 18, ratio: 4.5, attack: 0.008, release: 0.25, gain: 1.1 };
        }
        return { enabled: false, threshold: 0, knee: 0, ratio: 1, attack: 0.003, release: 0.25, gain: 1.0 };
    }

    function canSafelyAttachWebAudioCompressor(videoEl) {
        if (!videoEl) {
            return false;
        }
        var src = String(videoEl.currentSrc || videoEl.src || '');
        if (!src) {
            return false;
        }
        if (src.indexOf('blob:') === 0) {
            return true;
        }
        if (typeof window !== 'undefined' && window.location && window.location.origin && src.indexOf(window.location.origin) === 0) {
            return true;
        }
        var corsAttr = String(videoEl.crossOrigin || '').toLowerCase();
        return corsAttr === 'anonymous' || corsAttr === 'use-credentials';
    }

    function applyAudioNightModeToVideo(videoEl, modeOverride) {
        var cfg = getAudioNightModeCompressorConfig(modeOverride);
        try {
            if (!videoEl || typeof window === 'undefined') {
                return false;
            }
            var AudioCtxCtor = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtxCtor) {
                return false;
            }
            if (!cfg.enabled && !nightModeAudioCtx) {
                return true;
            }
            if (!nightModeAudioCtx) {
                if (!canSafelyAttachWebAudioCompressor(videoEl)) {
                    return false;
                }
                nightModeAudioCtx = new AudioCtxCtor();
                nightModeSourceNode = nightModeAudioCtx.createMediaElementSource(videoEl);
                nightModeCompressorNode = nightModeAudioCtx.createDynamicsCompressor();
                nightModeGainNode = nightModeAudioCtx.createGain();
                nightModeSourceNode.connect(nightModeCompressorNode);
                nightModeCompressorNode.connect(nightModeGainNode);
                nightModeGainNode.connect(nightModeAudioCtx.destination);
            }
            if (nightModeAudioCtx.state === 'suspended' && typeof nightModeAudioCtx.resume === 'function') {
                nightModeAudioCtx.resume().catch(function() {});
            }
            var nowT = nightModeAudioCtx.currentTime || 0;
            nightModeCompressorNode.threshold.setValueAtTime(cfg.threshold, nowT);
            nightModeCompressorNode.knee.setValueAtTime(cfg.knee, nowT);
            nightModeCompressorNode.ratio.setValueAtTime(cfg.ratio, nowT);
            nightModeCompressorNode.attack.setValueAtTime(cfg.attack, nowT);
            nightModeCompressorNode.release.setValueAtTime(cfg.release, nowT);
            nightModeGainNode.gain.setValueAtTime(cfg.gain, nowT);
            return true;
        } catch (eNightAudio) {
            return false;
        }
    }

    function formatStorageBytesLabel(bytes) {
        var b = Math.max(0, Number(bytes) || 0);
        if (b >= 1048576) {
            return (b / 1048576).toFixed(2) + ' MB';
        }
        if (b >= 1024) {
            return Math.round(b / 1024) + ' KB';
        }
        return b + ' B';
    }

    function isEpgOrPosterCacheStorageKey(key) {
        var k = String(key || '');
        return k.indexOf('epg_') === 0 ||
            k.indexOf('xmltv_') === 0 ||
            k.indexOf('poster_') === 0 ||
            k.indexOf('tmdb_cache_') === 0 ||
            k.indexOf('vod_meta_') === 0 ||
            k.indexOf('short_epg_') === 0;
    }

    function computeAppCacheStorageStats() {
        var cacheBytes = 0;
        var totalBytes = 0;
        var cacheKeys = 0;
        try {
            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (!k) { continue; }
                var v = localStorage.getItem(k) || '';
                var entryBytes = (k.length + v.length) * 2;
                totalBytes += entryBytes;
                if (isEpgOrPosterCacheStorageKey(k)) {
                    cacheBytes += entryBytes;
                    cacheKeys++;
                }
            }
        } catch (eStat) {}
        var memEpgCount = 0;
        try {
            if (typeof shortEpgCache === 'object' && shortEpgCache) {
                memEpgCount += Object.keys(shortEpgCache).length;
            }
            if (typeof vodExtendedMetaCache === 'object' && vodExtendedMetaCache) {
                memEpgCount += Object.keys(vodExtendedMetaCache).length;
            }
            if (typeof xmltvCache === 'object' && xmltvCache) {
                memEpgCount += Object.keys(xmltvCache).length * 25;
            }
        } catch (eMem) {}
        cacheBytes += memEpgCount * 512;
        return {
            cacheBytes: cacheBytes,
            totalBytes: totalBytes + (memEpgCount * 512),
            cacheKeys: cacheKeys,
            memEntries: memEpgCount,
            cacheLabel: formatStorageBytesLabel(cacheBytes),
            totalLabel: formatStorageBytesLabel(totalBytes + (memEpgCount * 512))
        };
    }

    function isBackupReminderOverdue(nowMs) {
        var days = Number(backupReminderDaysPref) || 0;
        if (days <= 0) {
            return false;
        }
        var now = Number(nowMs) || Date.now();
        var lastBackup = Number(localStorage.getItem('cfg_last_backup_at') || 0);
        if (!lastBackup) {
            return true;
        }
        return (now - lastBackup) >= (days * 86400000);
    }

    function formatBackupReminderStatusText(nowMs) {
        var days = Number(backupReminderDaysPref) || 0;
        if (days <= 0) {
            return 'Backup Reminder: Off';
        }
        var now = Number(nowMs) || Date.now();
        var lastBackup = Number(localStorage.getItem('cfg_last_backup_at') || 0);
        if (!lastBackup) {
            return 'Backup Reminder: Every ' + days + 'd • No backup yet';
        }
        var ageDays = Math.max(0, Math.floor((now - lastBackup) / 86400000));
        if (ageDays >= days) {
            return 'Backup Reminder: Due Now (Last: ' + ageDays + 'd ago)';
        }
        return 'Backup Reminder: Every ' + days + 'd • Last ' + (ageDays === 0 ? 'today' : (ageDays + 'd ago'));
    }

    function refreshCacheAndBackupStatusUi() {
        var stats = computeAppCacheStorageStats();
        if (cacheStorageSummaryEl) {
            cacheStorageSummaryEl.textContent = 'EPG & Poster Cache: ' + stats.cacheLabel + ' • Total Storage: ' + stats.totalLabel;
        }
        if (backupReminderStatusEl) {
            backupReminderStatusEl.textContent = formatBackupReminderStatusText(Date.now());
        }
        return stats;
    }

    function clearEpgAndPosterCache(showFeedback) {
        var removedKeys = 0;
        try {
            var toRemove = [];
            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (k && isEpgOrPosterCacheStorageKey(k)) {
                    toRemove.push(k);
                }
            }
            for (var r = 0; r < toRemove.length; r++) {
                localStorage.removeItem(toRemove[r]);
                removedKeys++;
            }
        } catch (eClr) {}
        if (typeof shortEpgCache === 'object' && shortEpgCache) {
            shortEpgCache = {};
        }
        if (typeof xmltvCache === 'object' && xmltvCache) {
            xmltvCache = {};
        }
        if (typeof vodExtendedMetaCache === 'object' && vodExtendedMetaCache) {
            vodExtendedMetaCache = {};
        }
        if (typeof api !== 'undefined' && api && api.xmltvCatalog) {
            api.xmltvCatalog = null;
        }
        try {
            if (typeof clearAllVortixCatalogDb === 'function') {
                clearAllVortixCatalogDb();
            }
        } catch (eIdb) {}
        var statsAfter = refreshCacheAndBackupStatusUi();
        if (showFeedback !== false && typeof showToast === 'function') {
            showToast('🧹 Cleared EPG & Poster Cache (' + statsAfter.cacheLabel + ' remaining)');
        }
        return { removedKeys: removedKeys, statsAfter: statsAfter };
    }

    function checkBackupReminderOnStartup() {
        try {
            if (!isBackupReminderOverdue(Date.now())) {
                return false;
            }
            var hasConfigured = false;
            if (Array.isArray(profiles)) {
                for (var pi = 0; pi < profiles.length; pi++) {
                    var pr = profiles[pi];
                    if (pr && (pr.portalUrl || pr.xtreamUrl || pr.m3uUrl || pr.m3uRaw)) {
                        hasConfigured = true;
                        break;
                    }
                }
            }
            if (!hasConfigured) {
                return false;
            }
            var lastPromptAt = Number(localStorage.getItem('cfg_backup_reminder_last_prompt_at') || 0);
            if (lastPromptAt && (Date.now() - lastPromptAt) < 43200000) {
                return false;
            }
            safeSetStorage('cfg_backup_reminder_last_prompt_at', String(Date.now()));
            if (typeof showToast === 'function') {
                showToast('💾 Backup Reminder: Visit Settings → System to export your profiles & favorites');
            }
            return true;
        } catch (eRem) {
            return false;
        }
    }

    function showSubtitleCueNow(cleaned, durationMs) {
        if (!subtitleBoxEl || !subtitlesEnabled) {
            return;
        }
        if (subtitleClearTimer) {
            clearTimeout(subtitleClearTimer);
            subtitleClearTimer = null;
        }
        if (!cleaned) {
            subtitleBoxEl.textContent = '';
            subtitleBoxEl.classList.remove('visible');
            return;
        }
        applySubtitleAppearance();
        subtitleBoxEl.setAttribute('dir', 'auto');
        subtitleBoxEl.textContent = cleaned;
        subtitleBoxEl.classList.add('visible');
        var dur = Number(durationMs) || 0;
        if (dur > 0) {
            subtitleClearTimer = setTimeout(function() {
                if (subtitleBoxEl) {
                    subtitleBoxEl.textContent = '';
                    subtitleBoxEl.classList.remove('visible');
                }
            }, Math.min(dur, 12000));
        }
    }

    function renderSubtitleCue(rawText, durationMs) {
        if (!subtitleBoxEl || !subtitlesEnabled) {
            return;
        }
        if (subtitleDelayTimer) {
            clearTimeout(subtitleDelayTimer);
            subtitleDelayTimer = null;
        }
        var cleaned = String(rawText || '')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/\{[^}]*\}/g, '')
            .replace(/<[^>]+>/g, '')
            .trim();
        if (subtitleDelayMs > 0 && cleaned) {
            subtitleDelayTimer = setTimeout(function() {
                showSubtitleCueNow(cleaned, durationMs);
            }, subtitleDelayMs);
            return;
        }
        var adjustedDur = Number(durationMs) || 0;
        if (subtitleDelayMs < 0 && adjustedDur > 0) {
            adjustedDur = Math.max(500, adjustedDur + subtitleDelayMs);
        }
        showSubtitleCueNow(cleaned, adjustedDur);
    }

    function parseExternalSubtitleTimeMs(tsStr) {
        var m = String(tsStr || '').trim().match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})$/);
        if (!m) {
            return -1;
        }
        var hrs = m[1] !== undefined ? parseInt(m[1], 10) : 0;
        var mins = parseInt(m[2], 10);
        var secs = parseInt(m[3], 10);
        var msRaw = m[4];
        while (msRaw.length < 3) {
            msRaw += '0';
        }
        var ms = parseInt(msRaw.slice(0, 3), 10);
        if (!isFinite(hrs) || !isFinite(mins) || !isFinite(secs) || !isFinite(ms)) {
            return -1;
        }
        return ((hrs * 3600) + (mins * 60) + secs) * 1000 + ms;
    }

    function cleanExternalSubtitleCueText(rawText) {
        return String(rawText || '')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/\{[^}]*\}/g, '')
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, '\'')
            .replace(/&nbsp;/g, ' ')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    function parseExternalSubtitleCues(rawText) {
        var normalized = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
        if (!normalized) {
            return [];
        }
        var blocks = normalized.split(/\n{2,}/);
        var cues = [];
        for (var b = 0; b < blocks.length; b++) {
            var block = blocks[b];
            if (!block) {
                continue;
            }
            var lines = block.split('\n');
            var firstLineTrim = String(lines[0] || '').trim();
            if (/^WEBVTT(?:\s|$)/i.test(firstLineTrim) || /^(?:NOTE|STYLE|REGION)(?:\s|$)/i.test(firstLineTrim)) {
                if (block.indexOf('-->') === -1) {
                    continue;
                }
            }
            var arrowIdx = -1;
            for (var li = 0; li < lines.length; li++) {
                if (lines[li].indexOf('-->') !== -1) {
                    arrowIdx = li;
                    break;
                }
            }
            if (arrowIdx === -1) {
                continue;
            }
            var timeLine = String(lines[arrowIdx] || '');
            var arrowMatch = timeLine.match(/((?:\d{1,3}:)?\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*((?:\d{1,3}:)?\d{1,2}:\d{2}[,.]\d{1,3})/);
            if (!arrowMatch) {
                continue;
            }
            var startMs = parseExternalSubtitleTimeMs(arrowMatch[1]);
            var endMs = parseExternalSubtitleTimeMs(arrowMatch[2]);
            if (startMs < 0 || endMs <= startMs) {
                continue;
            }
            var textLines = lines.slice(arrowIdx + 1);
            var cleaned = cleanExternalSubtitleCueText(textLines.join('\n'));
            if (!cleaned) {
                continue;
            }
            cues.push({
                startMs: startMs,
                endMs: endMs,
                text: cleaned
            });
        }
        cues.sort(function(a, b) {
            return a.startMs - b.startMs;
        });
        return cues;
    }

    function getActivePlaybackTimeMs() {
        if (activePlaybackBackend === 'shaka' && shakaVideoEl) {
            var sSec = Number(shakaVideoEl.currentTime);
            if (isFinite(sSec) && sSec >= 0) {
                return Math.floor(sSec * 1000);
            }
        }
        try {
            if (typeof webapis !== 'undefined' && webapis.avplay && avplaySessionOpened && typeof webapis.avplay.getCurrentTime === 'function') {
                var avMs = Number(webapis.avplay.getCurrentTime());
                if (isFinite(avMs) && avMs >= 0) {
                    return avMs;
                }
            }
        } catch (eAvSubTime) {}
        return Number(vodCurrentMs) || 0;
    }

    function renderExternalSubtitleAtPlaybackTime() {
        if (!currentExternalSubActive || !subtitlesEnabled || !externalSubtitleData || !Array.isArray(externalSubtitleData.cues) || externalSubtitleData.cues.length === 0 || !currentPlayingItem) {
            return;
        }
        var cues = externalSubtitleData.cues;
        var lookupMs = getActivePlaybackTimeMs() - (Number(subtitleDelayMs) || 0);
        var lo = 0;
        var hi = cues.length - 1;
        while (lo <= hi) {
            var mid = (lo + hi) >> 1;
            if (cues[mid].startMs <= lookupMs) {
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }
        var activeLines = [];
        var startScan = Math.max(0, hi - 8);
        for (var i = startScan; i < cues.length; i++) {
            var c = cues[i];
            if (c.startMs > lookupMs) {
                break;
            }
            if (c.startMs <= lookupMs && lookupMs < c.endMs) {
                if (activeLines.indexOf(c.text) === -1) {
                    activeLines.push(c.text);
                }
            }
        }
        var joined = activeLines.join('\n').trim();
        if (joined !== externalSubtitleLastText) {
            externalSubtitleLastText = joined;
            if (joined) {
                showSubtitleCueNow(joined, 0);
            } else {
                clearSubtitleBox();
            }
        }
    }

    function stopExternalSubtitleTicker() {
        if (externalSubtitleTickTimer) {
            clearInterval(externalSubtitleTickTimer);
            externalSubtitleTickTimer = null;
        }
        externalSubtitleLastText = '';
    }

    function startExternalSubtitleTicker() {
        stopExternalSubtitleTicker();
        if (!currentExternalSubActive || !externalSubtitleData || !externalSubtitleData.cues || externalSubtitleData.cues.length === 0) {
            return;
        }
        renderExternalSubtitleAtPlaybackTime();
        externalSubtitleTickTimer = setInterval(function() {
            renderExternalSubtitleAtPlaybackTime();
        }, 120);
    }

    function findExternalSubtitleTrackIndex() {
        for (var i = 0; i < textTracks.length; i++) {
            if (textTracks[i] && textTracks[i]._isExternal) {
                return i;
            }
        }
        return -1;
    }

    function applyReceivedExternalSubtitle(subPayload, quiet) {
        if (!subPayload) {
            return false;
        }
        if (subPayload.cleared) {
            clearReceivedExternalSubtitle(quiet);
            return true;
        }
        var cues = parseExternalSubtitleCues(subPayload.rawText || '');
        if (!cues || cues.length === 0) {
            if (!quiet) {
                showToast('⚠ Uploaded subtitle had no readable cues');
            }
            return false;
        }
        var subName = String(subPayload.name || subPayload.fileName || 'External Subtitle').trim() || 'External Subtitle';
        var subFormat = String(subPayload.format || 'srt').toLowerCase() === 'vtt' ? 'vtt' : 'srt';
        externalSubtitleData = {
            id: String(subPayload.id || ('ext_sub_' + Date.now())),
            name: subName,
            fileName: String(subPayload.fileName || (subName + '.' + subFormat)),
            format: subFormat,
            cues: cues,
            receivedAt: Number(subPayload.ts) || Date.now()
        };
        if (subPayload.rawText && String(subPayload.rawText).length <= 900000) {
            try {
                safeSetStorage('vortixtv_ext_sub_v1', JSON.stringify({
                    id: externalSubtitleData.id,
                    name: externalSubtitleData.name,
                    fileName: externalSubtitleData.fileName,
                    format: externalSubtitleData.format,
                    rawText: String(subPayload.rawText),
                    ts: externalSubtitleData.receivedAt
                }));
            } catch (eSaveSub) {}
        }
        refreshTrackLists();
        if (currentPlayingItem) {
            var extIdx = findExternalSubtitleTrackIndex();
            if (extIdx !== -1) {
                externalSubtitleAutoSelectPending = false;
                selectSubtitleTrackByArrayIndex(extIdx, Boolean(quiet));
            }
            if (!quiet) {
                showToast('💬 External Subtitle Loaded: ' + externalSubtitleData.name + ' (' + cues.length + ' cues)');
            }
        } else {
            externalSubtitleAutoSelectPending = !quiet;
            if (!quiet) {
                showToast('💬 Subtitle Ready: ' + externalSubtitleData.name + ' (' + cues.length + ' cues) — Play a video to use it');
            }
        }
        if (tracksModalOpen) {
            openTracksModal('sub');
        }
        return true;
    }

    function clearReceivedExternalSubtitle(quiet) {
        var wasExtActive = currentExternalSubActive;
        externalSubtitleData = null;
        externalSubtitleAutoSelectPending = false;
        currentExternalSubActive = false;
        stopExternalSubtitleTicker();
        if (wasExtActive) {
            textIdx = -1;
            clearSubtitleBox();
        }
        try {
            localStorage.removeItem('vortixtv_ext_sub_v1');
        } catch (eRmSub) {}
        refreshTrackLists();
        if (!quiet) {
            showToast('✕ Removed External LAN Subtitle');
        }
        if (tracksModalOpen) {
            openTracksModal('sub');
        }
    }

    function restoreSavedExternalSubtitle() {
        if (externalSubtitleData) {
            return;
        }
        try {
            var rawStored = localStorage.getItem('vortixtv_ext_sub_v1');
            if (rawStored) {
                var parsed = JSON.parse(rawStored);
                if (parsed && parsed.rawText) {
                    applyReceivedExternalSubtitle(parsed, true);
                    return;
                }
            }
        } catch (eRestSub) {}
        if (api && api.proxyUrl) {
            proxyFetch(api.proxyUrl + '/external-subtitle', { method: 'GET' }).then(function(r) {
                return r.json();
            }).then(function(d) {
                if (!externalSubtitleData && d && d.ok && d.subtitle && d.subtitle.rawText) {
                    applyReceivedExternalSubtitle(d.subtitle, true);
                }
            }).catch(function() {});
        }
    }

    function checkPendingRemoteSubtitleOnce() {
        if (!api || !api.proxyUrl) {
            return;
        }
        proxyFetch(api.proxyUrl + '/remote-setup?consume_sub=1', { method: 'GET' }).then(function(r) {
            return r.json();
        }).then(function(data) {
            if (data && data.pendingSubtitle) {
                applyReceivedExternalSubtitle(data.pendingSubtitle, false);
            }
        }).catch(function() {});
    }

    function stopPlaybackSubtitlePoll() {
        if (playbackSubtitlePollTimer) {
            clearInterval(playbackSubtitlePollTimer);
            playbackSubtitlePollTimer = null;
        }
    }

    function startPlaybackSubtitlePoll() {
        stopPlaybackSubtitlePoll();
        var isLiveNonVod = Boolean(!isPlayingVod && !isPlayingCatchup);
        if (isLegacyTizen4Device && isLiveNonVod) {
            return;
        }
        if (isLocalProxyReachable && !isLiveNonVod) {
            checkPendingRemoteSubtitleOnce();
        }
        var pollMs = isLiveNonVod ? 30000 : 12000;
        playbackSubtitlePollTimer = setInterval(function() {
            if (!currentPlayingItem) {
                stopPlaybackSubtitlePoll();
                return;
            }
            if (!settingsOpen && !avplayPrepareInFlight && isLocalProxyReachable && !(typeof document !== 'undefined' && document.hidden)) {
                checkPendingRemoteSubtitleOnce();
            }
        }, pollMs);
    }

    var lastIndexedChannelsRef = null;
    var lastIndexedChannelsLen = -1;
    function rebuildGenreChannelCounts(forceRebuild) {
        if (!forceRebuild && lastIndexedChannelsRef === allChannels && lastIndexedChannelsLen === allChannels.length) {
            return;
        }
        lastIndexedChannelsRef = allChannels;
        lastIndexedChannelsLen = allChannels.length;
        var isPagedStalkerCatalog = Boolean(
            api &&
            typeof api.getProviderType === 'function' &&
            api.getProviderType() === 'stalker' &&
            pagedLiveGenresMap &&
            pagedLiveGenresMap['*']
        );
        var counts = { '*': allChannels.length };
        var byGenre = {};
        var byId = {};
        var byNum = {};
        for (var i = 0; i < allChannels.length; i++) {
            var ch = allChannels[i];
            if (!ch) {
                continue;
            }
            var gid = String(ch.genreId || '*');
            if (!isPagedStalkerCatalog || (pagedLiveGenresMap && pagedLiveGenresMap[gid])) {
                counts[gid] = (counts[gid] || 0) + 1;
            }
            if (!byGenre[gid]) {
                byGenre[gid] = [];
            }
            byGenre[gid].push(ch);
            if (ch.id !== undefined && ch.id !== null) {
                byId[String(ch.id)] = ch;
            }
            if (ch.num) {
                byNum[String(ch.num)] = ch;
            }
        }
        if (typeof pagedLiveGenresMap === 'object' && pagedLiveGenresMap) {
            var pKeys = Object.keys(pagedLiveGenresMap);
            for (var pIdx = 0; pIdx < pKeys.length; pIdx++) {
                var pKey = pKeys[pIdx];
                var pMeta = pagedLiveGenresMap[pKey];
                if (pMeta && typeof pMeta.totalItems === 'number' && pMeta.totalItems > (counts[pKey] || 0)) {
                    counts[pKey] = pMeta.totalItems;
                }
            }
        }
        genreChannelCounts = counts;
        genreChannelsMap = byGenre;
        channelByIdMap = byId;
        channelByNumMap = byNum;
        if (typeof syncFavoriteLiveMetaFromCatalog === 'function') {
            syncFavoriteLiveMetaFromCatalog();
        }
        if (typeof syncRecentLiveMetaFromCatalog === 'function') {
            syncRecentLiveMetaFromCatalog();
        }
    }

    function hasItemDrmOrHeaderMeta(item) {
        if (!item || typeof item !== 'object') {
            return false;
        }
        if (item.drmType || item.drmLicenseUrl || item.drmCustomData || item.drmServerCert ||
            item.clearKeyPair || item.clearKeyJwk || item.userAgent || item.authQuery ||
            item.manifestType || item.mimeType) {
            return true;
        }
        if (item.clearKeys && typeof item.clearKeys === 'object' && Object.keys(item.clearKeys).length > 0) {
            return true;
        }
        if (item.streamHeaders && typeof item.streamHeaders === 'object' && Object.keys(item.streamHeaders).length > 0) {
            return true;
        }
        if (item.drmHeaders && typeof item.drmHeaders === 'object' && Object.keys(item.drmHeaders).length > 0) {
            return true;
        }
        if (item.drm && typeof item.drm === 'object' && Object.keys(item.drm).length > 0) {
            return true;
        }
        if (item.headers && typeof item.headers === 'object' && Object.keys(item.headers).length > 0) {
            return true;
        }
        return false;
    }

    function clonePlainMapES5(obj) {
        if (!obj || typeof obj !== 'object') {
            return null;
        }
        var keys = Object.keys(obj);
        if (keys.length === 0) {
            return null;
        }
        var out = {};
        for (var i = 0; i < keys.length; i++) {
            out[keys[i]] = obj[keys[i]];
        }
        return out;
    }

    function copyItemDrmAndHeaderMeta(src, dst) {
        if (!src || !dst || typeof src !== 'object' || typeof dst !== 'object') {
            return dst;
        }
        var strFields = [
            'drmType', 'drmLicenseUrl', 'drmCustomData', 'drmServerCert',
            'clearKeyPair', 'clearKeyJwk', 'userAgent', 'authQuery',
            'manifestType', 'mimeType'
        ];
        for (var i = 0; i < strFields.length; i++) {
            var k = strFields[i];
            if (src[k]) {
                dst[k] = String(src[k]);
            }
        }
        var ck = clonePlainMapES5(src.clearKeys);
        if (ck) { dst.clearKeys = ck; }
        var sh = clonePlainMapES5(src.streamHeaders);
        if (sh) { dst.streamHeaders = sh; }
        var dh = clonePlainMapES5(src.drmHeaders);
        if (dh) { dst.drmHeaders = dh; }
        var legacyDrm = clonePlainMapES5(src.drm);
        if (legacyDrm) { dst.drm = legacyDrm; }
        var legacyHdr = clonePlainMapES5(src.headers);
        if (legacyHdr) { dst.headers = legacyHdr; }
        return dst;
    }

    function normalizeLiveCmdForMatch(rawCmd) {
        var s = String(rawCmd || '').trim().replace(/^(?:ffrt\d*|ffmpeg|auto|solution)\s+/i, '').trim();
        var pipeIdx = s.indexOf('|');
        if (pipeIdx !== -1) {
            s = s.slice(0, pipeIdx).trim();
        }
        return s;
    }

    function findLiveChannelInCatalog(item) {
        if (!item || item.isVod || item.isSeries || item.isEpisode) {
            return null;
        }
        var targetId = (item.id !== undefined && item.id !== null) ? String(item.id) : '';
        var targetCmd = normalizeLiveCmdForMatch(item.cmd);
        var byIdCh = (targetId && channelByIdMap && channelByIdMap[targetId]) ? channelByIdMap[targetId] : null;
        if (byIdCh) {
            if (!targetCmd || normalizeLiveCmdForMatch(byIdCh.cmd) === targetCmd || String(byIdCh.name || '') === String(item.name || '')) {
                return byIdCh;
            }
        }
        if (Array.isArray(allChannels) && allChannels.length > 0) {
            if (targetCmd) {
                for (var i = 0; i < allChannels.length; i++) {
                    var c = allChannels[i];
                    if (c && normalizeLiveCmdForMatch(c.cmd) === targetCmd) {
                        return c;
                    }
                }
            }
            var targetName = String(item.name || '').trim();
            if (targetName) {
                for (var j = 0; j < allChannels.length; j++) {
                    var c2 = allChannels[j];
                    if (c2 && String(c2.name || '').trim() === targetName) {
                        return c2;
                    }
                }
            }
        }
        return byIdCh;
    }

    function resolveLiveItemWithCatalogMeta(item) {
        if (!item || typeof item !== 'object' || item.isVod || item.isSeries || item.isEpisode || item.isCatchup) {
            return item;
        }
        var catCh = findLiveChannelInCatalog(item);
        if (!catCh) {
            return item;
        }
        if (catCh === item) {
            return item;
        }
        return catCh;
    }

    function syncRecentLiveMetaFromCatalog() {
        try {
            if (typeof getRecentItems !== 'function' || !Array.isArray(allChannels) || allChannels.length === 0) {
                return;
            }
            var recList = getRecentItems(false);
            if (!Array.isArray(recList) || recList.length === 0) {
                return;
            }
            var changed = false;
            for (var i = 0; i < recList.length; i++) {
                var rItem = recList[i];
                if (!rItem || rItem.isVod || rItem.isSeries) {
                    continue;
                }
                var catCh = findLiveChannelInCatalog(rItem);
                if (!catCh) {
                    continue;
                }
                var catHasMeta = hasItemDrmOrHeaderMeta(catCh);
                var recHasMeta = hasItemDrmOrHeaderMeta(rItem);
                var needsSync = (catHasMeta && !recHasMeta) ||
                    (catHasMeta && (
                        String(rItem.drmType || '') !== String(catCh.drmType || '') ||
                        String(rItem.drmLicenseUrl || '') !== String(catCh.drmLicenseUrl || '') ||
                        String(rItem.clearKeyPair || '') !== String(catCh.clearKeyPair || '') ||
                        String(rItem.userAgent || '') !== String(catCh.userAgent || '') ||
                        String(rItem.authQuery || '') !== String(catCh.authQuery || '') ||
                        String(rItem.manifestType || '') !== String(catCh.manifestType || '')
                    )) ||
                    (!rItem.cmd && Boolean(catCh.cmd));
                if (needsSync) {
                    copyItemDrmAndHeaderMeta(catCh, rItem);
                    if (catCh.cmd) { rItem.cmd = catCh.cmd; }
                    if (Array.isArray(catCh.cmds) && catCh.cmds.length > 0) {
                        rItem.cmds = catCh.cmds.slice(0, 6);
                    }
                    if (!rItem.epgChannelId && catCh.epgChannelId) { rItem.epgChannelId = catCh.epgChannelId; }
                    if (!rItem.tvgId && catCh.tvgId) { rItem.tvgId = catCh.tvgId; }
                    changed = true;
                }
            }
            if (changed) {
                recLiveCache = recList;
                safeSetStorage(getProfileScopedKey('rec_items'), JSON.stringify(recList));
            }
        } catch (eSyncRec) {}
    }

    function buildPlayableFavoriteLiveSnapshot(item) {
        if (!item || item.id === undefined || item.id === null) {
            return null;
        }
        var snap = {
            id: item.id,
            name: String(item.name || ''),
            origName: String(item.origName || item.name || ''),
            logo: String(item.logo || ''),
            poster: String(item.poster || ''),
            num: item.num || '',
            genreId: String(item.genreId || item.genre_id || item.tv_genre_id || '*'),
            genre_id: String(item.genreId || item.genre_id || item.tv_genre_id || '*'),
            cmd: String(item.cmd || ''),
            directUrl: Boolean(item.directUrl),
            useTmpLink: Number(item.useTmpLink) ? 1 : 0,
            xtreamStreamId: String(item.xtreamStreamId || ''),
            epgChannelId: String(item.epgChannelId || ''),
            tvgId: String(item.tvgId || ''),
            tvgName: String(item.tvgName || ''),
            archive: item.archive ? 1 : 0,
            archiveDuration: Number(item.archiveDuration || 0) || 0,
            censored: item.censored ? 1 : 0,
            isVod: false,
            isSeries: false
        };
        if (Array.isArray(item.cmds) && item.cmds.length > 0) {
            snap.cmds = item.cmds.slice(0, 6);
        }
        copyItemDrmAndHeaderMeta(item, snap);
        return snap;
    }

    function saveFavoriteLiveMetaEntry(item) {
        var snap = buildPlayableFavoriteLiveSnapshot(item);
        if (!snap) {
            return;
        }
        try {
            var metaKey = getProfileScopedKey('fav_live_meta');
            var metaMap = safeGetJson(metaKey, {}) || {};
            metaMap[String(snap.id)] = snap;
            safeSetStorage(metaKey, JSON.stringify(metaMap));
        } catch (eSaveFavMeta) {}
    }

    function removeFavoriteLiveMetaEntry(itemId) {
        if (itemId === undefined || itemId === null) {
            return;
        }
        try {
            var metaKey = getProfileScopedKey('fav_live_meta');
            var metaMap = safeGetJson(metaKey, {}) || {};
            if (metaMap[String(itemId)]) {
                delete metaMap[String(itemId)];
                safeSetStorage(metaKey, JSON.stringify(metaMap));
            }
        } catch (eRmFavMeta) {}
    }

    function syncFavoriteLiveMetaFromCatalog() {
        try {
            if (typeof getFavList !== 'function' || !channelByIdMap) {
                return;
            }
            var favIds = getFavList('live');
            if (!Array.isArray(favIds) || favIds.length === 0) {
                return;
            }
            var metaKey = getProfileScopedKey('fav_live_meta');
            var metaMap = safeGetJson(metaKey, {}) || {};
            var changed = false;
            for (var i = 0; i < favIds.length; i++) {
                var entry = favIds[i];
                var fid = (entry && typeof entry === 'object' && entry.id !== undefined) ? String(entry.id) : String(entry);
                var catCh = channelByIdMap[fid];
                if (!catCh || !catCh.name) {
                    continue;
                }
                var existing = metaMap[fid];
                var needsUpdate = !existing ||
                    !existing.cmd ||
                    existing.name !== catCh.name ||
                    existing.logo !== String(catCh.logo || '') ||
                    String(existing.genreId || '') !== String(catCh.genreId || '*') ||
                    (hasItemDrmOrHeaderMeta(catCh) && !hasItemDrmOrHeaderMeta(existing)) ||
                    String(existing.drmType || '') !== String(catCh.drmType || '') ||
                    String(existing.drmLicenseUrl || '') !== String(catCh.drmLicenseUrl || '');
                if (needsUpdate) {
                    var snap = buildPlayableFavoriteLiveSnapshot(catCh);
                    if (snap) {
                        metaMap[fid] = snap;
                        changed = true;
                    }
                }
            }
            if (changed) {
                safeSetStorage(metaKey, JSON.stringify(metaMap));
            }
        } catch (eSyncFav) {}
    }

    function resolveFavoriteLiveChannels(metaOut) {
        var resolved = [];
        var seen = {};
        var missingIds = [];
        var missingGenreIds = {};
        var favRaw = (typeof getFavList === 'function') ? getFavList('live') : [];
        if (!Array.isArray(favRaw) || favRaw.length === 0) {
            if (metaOut && typeof metaOut === 'object') {
                metaOut.missingIds = [];
                metaOut.missingGenreIds = [];
            }
            return resolved;
        }
        var favMetaMap = {};
        try {
            favMetaMap = safeGetJson(getProfileScopedKey('fav_live_meta'), {}) || {};
        } catch (eReadFavMeta) {}
        var recentById = {};
        try {
            var recList = (typeof getRecentItems === 'function') ? getRecentItems(false) : [];
            for (var r = 0; r < recList.length; r++) {
                if (recList[r] && recList[r].id !== undefined) {
                    recentById[String(recList[r].id)] = recList[r];
                }
            }
        } catch (eRecFav) {}
        var activeProf = (typeof getActiveProfile === 'function') ? getActiveProfile() : null;
        var isXtreamProf = Boolean(activeProf && String(activeProf.type || '').toLowerCase() === 'xtream' && activeProf.xtreamUrl);
        var xAuthLive = isXtreamProf ? {
            base: normalizeXtreamServerUrl(activeProf.xtreamUrl || ''),
            user: encodeURIComponent(String(activeProf.xtreamUser || '').trim()),
            pass: encodeURIComponent(String(activeProf.xtreamPass || '').trim())
        } : null;

        for (var i = 0; i < favRaw.length; i++) {
            var entry = favRaw[i];
            if (entry === undefined || entry === null) {
                continue;
            }
            var fid = (typeof entry === 'object' && entry.id !== undefined) ? String(entry.id) : String(entry);
            if (!fid || seen[fid]) {
                continue;
            }
            seen[fid] = true;
            var chObj = (channelByIdMap && channelByIdMap[fid]) ? channelByIdMap[fid] : null;
            if (!chObj && favMetaMap[fid] && favMetaMap[fid].name) {
                chObj = favMetaMap[fid];
                if (isXtreamProf && xAuthLive && chObj.xtreamStreamId && typeof buildXtreamDirectStreamUrl === 'function') {
                    chObj.cmd = buildXtreamDirectStreamUrl(xAuthLive, 'live', chObj.xtreamStreamId, null);
                    chObj.directUrl = true;
                }
                if (!chObj.cmd) {
                    missingIds.push(fid);
                    if (chObj.genreId && chObj.genreId !== '*') {
                        missingGenreIds[String(chObj.genreId)] = true;
                    }
                }
            }
            if (!chObj && recentById[fid] && recentById[fid].name) {
                chObj = recentById[fid];
                saveFavoriteLiveMetaEntry(chObj);
            }
            if (!chObj && typeof entry === 'object' && entry.name) {
                chObj = entry;
            }
            if (chObj && chObj.name) {
                resolved.push(chObj);
            } else {
                missingIds.push(fid);
                var partialMeta = favMetaMap[fid];
                if (partialMeta && (partialMeta.genreId || partialMeta.genre_id)) {
                    var pgid = String(partialMeta.genreId || partialMeta.genre_id);
                    if (pgid && pgid !== '*') {
                        missingGenreIds[pgid] = true;
                    }
                }
            }
        }
        if (metaOut && typeof metaOut === 'object') {
            metaOut.missingIds = missingIds;
            metaOut.missingGenreIds = Object.keys(missingGenreIds);
        }
        return resolved;
    }

    function resolveFavoriteMediaItems(modeId, metaOut) {
        var isSer = (modeId === 'series');
        var rawList = (typeof getFavList === 'function') ? getFavList(modeId) : [];
        var resolved = [];
        var seen = {};
        var missingIds = [];
        if (!Array.isArray(rawList) || rawList.length === 0) {
            if (metaOut && typeof metaOut === 'object') {
                metaOut.missingIds = [];
            }
            return resolved;
        }
        var cacheById = {};
        try {
            var recVod = (typeof getRecentItems === 'function') ? getRecentItems(true) : [];
            for (var r = 0; r < recVod.length; r++) {
                if (recVod[r] && recVod[r].id !== undefined && Boolean(recVod[r].isSeries) === isSer) {
                    cacheById[String(recVod[r].id)] = recVod[r];
                }
            }
        } catch (eRecM) {}
        try {
            if (typeof vodResumeMap === 'object' && vodResumeMap) {
                var rKeys = Object.keys(vodResumeMap);
                for (var rk = 0; rk < rKeys.length; rk++) {
                    var rEnt = vodResumeMap[rKeys[rk]];
                    if (rEnt && rEnt.item && rEnt.item.id !== undefined && Boolean(rEnt.item.isSeries) === isSer) {
                        cacheById[String(rEnt.item.id)] = rEnt.item;
                    }
                }
            }
        } catch (eResM) {}
        try {
            var catArr = isSer ?
                (api && api.xtreamSeriesCache && api.xtreamSeriesCache.profileId === activeProfileId ? api.xtreamSeriesCache.items : null) :
                (api && api.xtreamVodStreamsCache && api.xtreamVodStreamsCache.profileId === activeProfileId ? api.xtreamVodStreamsCache.items : null);
            if (Array.isArray(catArr)) {
                for (var c = 0; c < catArr.length; c++) {
                    if (catArr[c] && catArr[c].id !== undefined) {
                        cacheById[String(catArr[c].id)] = catArr[c];
                    }
                }
            }
        } catch (eCatM) {}
        var activeProf = (typeof getActiveProfile === 'function') ? getActiveProfile() : null;
        var isXtreamProf = Boolean(activeProf && String(activeProf.type || '').toLowerCase() === 'xtream' && activeProf.xtreamUrl);
        var xAuthVod = isXtreamProf ? {
            base: normalizeXtreamServerUrl(activeProf.xtreamUrl || ''),
            user: encodeURIComponent(String(activeProf.xtreamUser || '').trim()),
            pass: encodeURIComponent(String(activeProf.xtreamPass || '').trim())
        } : null;

        for (var i = 0; i < rawList.length; i++) {
            var entry = rawList[i];
            if (entry === undefined || entry === null) {
                continue;
            }
            var fid = (typeof entry === 'object' && entry.id !== undefined) ? String(entry.id) : String(entry);
            if (!fid || seen[fid]) {
                continue;
            }
            seen[fid] = true;
            var obj = (typeof entry === 'object' && entry.name) ? entry : (cacheById[fid] || null);
            if (obj && obj.name) {
                var copy = extendObj(obj, {
                    isVod: true,
                    isSeries: isSer
                });
                if (!isSer && isXtreamProf && xAuthVod && copy.xtreamStreamId && typeof buildXtreamDirectStreamUrl === 'function') {
                    var extMatch = copy.cmd ? String(copy.cmd).match(/\.([a-zA-Z0-9]{2,5})(?:$|[?#])/) : null;
                    copy.cmd = buildXtreamDirectStreamUrl(xAuthVod, 'movie', copy.xtreamStreamId, extMatch ? extMatch[1] : 'mp4');
                    copy.directUrl = true;
                }
                resolved.push(copy);
            } else {
                missingIds.push(fid);
            }
        }
        if (metaOut && typeof metaOut === 'object') {
            metaOut.missingIds = missingIds;
        }
        return resolved;
    }

    function safeGetJson(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (ex) {
            return fallback;
        }
    }
    function safeSetStorage(key, valueStr) {
        try {
            localStorage.setItem(key, valueStr);
            return true;
        } catch (ex1) {
            try {
                localStorage.removeItem('stalker_live');
                if (key === 'stalker_live') {
                    return false;
                }
                localStorage.setItem(key, valueStr);
                return true;
            } catch (ex2) {
                return false;
            }
        }
    }
    var adultCatLookup = { live: {}, vod: {}, series: {} };
    function processArrayInChunks(arr, chunkSize, itemFn, shouldCancelFn) {
        var list = Array.isArray(arr) ? arr : [];
        var total = list.length;
        var stepSize = chunkSize || 1500;
        if (typeof shouldCancelFn === 'function' && shouldCancelFn()) {
            list.length = 0;
            return Promise.resolve([]);
        }
        if (total <= stepSize) {
            var syncOut = [];
            for (var i = 0; i < total; i++) {
                var rawSync = list[i];
                list[i] = null;
                var mappedSync = itemFn(rawSync, i);
                if (mappedSync !== null && mappedSync !== undefined) {
                    syncOut.push(mappedSync);
                }
            }
            list.length = 0;
            return Promise.resolve(syncOut);
        }
        return new Promise(function(resolve) {
            var asyncOut = [];
            var cursor = 0;
            function processSlice() {
                if (typeof shouldCancelFn === 'function' && shouldCancelFn()) {
                    list.length = 0;
                    asyncOut.length = 0;
                    resolve([]);
                    return;
                }
                var end = Math.min(cursor + stepSize, total);
                for (; cursor < end; cursor++) {
                    var rawItem = list[cursor];
                    list[cursor] = null;
                    var mapped = itemFn(rawItem, cursor);
                    if (mapped !== null && mapped !== undefined) {
                        asyncOut.push(mapped);
                    }
                }
                if (cursor < total) {
                    setTimeout(processSlice, 0);
                } else {
                    list.length = 0;
                    resolve(asyncOut);
                }
            }
            processSlice();
        });
    }
    function getProfileScopedKey(baseKey) {
        var pid = activeProfileId || 'prof_default';
        return baseKey + '_' + pid;
    }
    function getScopedJsonWithLegacyFallback(baseKey, fallback) {
        var scopedKey = getProfileScopedKey(baseKey);
        var rawScoped = localStorage.getItem(scopedKey);
        if (rawScoped !== null) {
            return safeGetJson(scopedKey, fallback);
        }
        if (activeProfileId === 'prof_default') {
            var legacyVal = safeGetJson(baseKey, null);
            if (legacyVal !== null) {
                safeSetStorage(scopedKey, JSON.stringify(legacyVal));
                return legacyVal;
            }
        }
        return fallback;
    }

    function sanitizeHeaderString(val) {
        return String(val || '').replace(/[\r\n]+/g, ' ').trim();
    }
    function detectUaPresetKey(uaVal) {
        var clean = sanitizeHeaderString(uaVal);
        if (!clean) {
            return 'default';
        }
        var keys = Object.keys(UA_PRESET_VALUES);
        for (var i = 0; i < keys.length; i++) {
            if (keys[i] !== 'default' && UA_PRESET_VALUES[keys[i]] === clean) {
                return keys[i];
            }
        }
        return 'custom';
    }
    function resolveEffectivePortalHeaders(profile, item) {
        var effProf = profile;
        if (item && item._sourceProfileId && Array.isArray(profiles)) {
            for (var sp = 0; sp < profiles.length; sp++) {
                if (profiles[sp] && profiles[sp].id === item._sourceProfileId) {
                    effProf = profiles[sp];
                    break;
                }
            }
        }
        var chOvr = (typeof getChannelOverride === 'function' && item) ? getChannelOverride(item) : null;
        var hdrs = (item && item.streamHeaders && typeof item.streamHeaders === 'object') ? item.streamHeaders : {};
        var ovrUa = sanitizeHeaderString((chOvr && chOvr.userAgent) || '');
        var ovrRef = sanitizeHeaderString((chOvr && chOvr.httpReferer) || '');
        var itemUa = sanitizeHeaderString((item && item.userAgent) || hdrs['User-Agent'] || hdrs['user-agent'] || '');
        var itemRef = sanitizeHeaderString((item && item.httpReferer) || hdrs.Referer || hdrs.referer || hdrs.Referrer || hdrs.referrer || '');
        var itemOrigin = sanitizeHeaderString(hdrs.Origin || hdrs.origin || '');
        var itemCookie = sanitizeHeaderString(hdrs.Cookie || hdrs.cookie || '');
        var profUa = sanitizeHeaderString((effProf && effProf.userAgent) || '');
        var profRef = sanitizeHeaderString((effProf && effProf.httpReferer) || '');
        return {
            userAgent: ovrUa || itemUa || profUa || '',
            httpReferer: ovrRef || itemRef || profRef || '',
            origin: itemOrigin || '',
            cookie: itemCookie || ''
        };
    }
    function appendProxyHeaderQuery(urlStr, hdrObj) {
        if (!urlStr || !hdrObj) {
            return urlStr;
        }
        var out = String(urlStr);
        var ua = sanitizeHeaderString(hdrObj.userAgent);
        var ref = sanitizeHeaderString(hdrObj.httpReferer);
        var orig = sanitizeHeaderString(hdrObj.origin);
        var ck = sanitizeHeaderString(hdrObj.cookie);
        if (ua && out.indexOf('ua=') === -1) {
            out += (out.indexOf('?') === -1 ? '?' : '&') + 'ua=' + encodeURIComponent(ua);
        }
        if (ref && out.indexOf('referer=') === -1) {
            out += (out.indexOf('?') === -1 ? '?' : '&') + 'referer=' + encodeURIComponent(ref);
        }
        if (orig && out.indexOf('origin=') === -1) {
            out += (out.indexOf('?') === -1 ? '?' : '&') + 'origin=' + encodeURIComponent(orig);
        }
        if (ck && out.indexOf('cookie=') === -1) {
            out += (out.indexOf('?') === -1 ? '?' : '&') + 'cookie=' + encodeURIComponent(ck);
        }
        return out;
    }

    function loadProfiles() {
        var saved = safeGetJson('cfg_profiles', null);
        var legacyPortal = localStorage.getItem('cfg_portal') || '';
        var legacyMac = localStorage.getItem('cfg_mac') || '00:1A:79:00:00:01';
        if (!Array.isArray(saved) || saved.length === 0) {
            saved = [{
                id: 'prof_default',
                name: 'Main Portal',
                type: 'stalker',
                portal: legacyPortal,
                mac: legacyMac,
                xtreamUrl: '',
                xtreamUser: '',
                xtreamPass: '',
                m3uUrl: '',
                m3uName: '',
                epgUrl: '',
                userAgent: '',
                httpReferer: ''
            }];
            safeSetStorage('cfg_profiles', JSON.stringify(saved));
        }
        for (var p = 0; p < saved.length; p++) {
            if (!saved[p].type) {
                saved[p].type = 'stalker';
            }
            if (saved[p].epgUrl === undefined) {
                saved[p].epgUrl = '';
            }
            if (saved[p].epgOffsetHours === undefined) {
                saved[p].epgOffsetHours = 0;
            }
            if (saved[p].userAgent === undefined) {
                saved[p].userAgent = '';
            }
            if (saved[p].httpReferer === undefined) {
                saved[p].httpReferer = '';
            }
        }
        profiles = saved;
        var activeId = localStorage.getItem('cfg_active_profile');
        var foundIdx = -1;
        for (var i = 0; i < profiles.length; i++) {
            if (profiles[i].id === activeId) {
                foundIdx = i;
                break;
            }
        }
        if (foundIdx === -1) {
            foundIdx = 0;
        }
        activeProfileId = profiles[foundIdx].id;
        editingProfileIndex = foundIdx;
        syncActiveProfileToLegacyKeys(profiles[foundIdx]);
    }
    function syncActiveProfileToLegacyKeys(prof) {
        if (!prof) {
            return;
        }
        activeProfileId = prof.id;
        cachedPortalBaseUrl = null;
        cachedPortalOrigin = null;
        var pType = (prof.type === 'xtream' || prof.type === 'm3u') ? prof.type : 'stalker';
        var offsetHours = Math.max(-12, Math.min(12, Number(prof.epgOffsetHours) || 0));
        cachedEpgOffsetSec = Math.round(offsetHours * 3600);
        safeSetStorage('cfg_active_profile', prof.id);
        safeSetStorage('cfg_provider_type', pType);
        safeSetStorage('cfg_portal', prof.portal || '');
        safeSetStorage('cfg_mac', prof.mac || '');
        safeSetStorage('cfg_xtream_url', prof.xtreamUrl || '');
        safeSetStorage('cfg_xtream_user', prof.xtreamUser || '');
        safeSetStorage('cfg_xtream_pass', prof.xtreamPass || '');
        safeSetStorage('cfg_m3u_url', prof.m3uUrl || '');
        safeSetStorage('cfg_epg_url', prof.epgUrl || '');
        safeSetStorage('cfg_epg_offset', String(offsetHours));
        safeSetStorage('cfg_user_agent', sanitizeHeaderString(prof.userAgent));
        safeSetStorage('cfg_http_referer', sanitizeHeaderString(prof.httpReferer));
        if (profileBadgeEl) {
            var typeTag = pType === 'xtream' ? ' · XC' : ((pType === 'm3u') ? ' · M3U' : '');
            profileBadgeEl.textContent = (prof.name || 'Default') + typeTag;
            profileBadgeEl.title = 'Click to open Portal & Playlist Profile Settings';
        }
        if (btnEpgOffsetEl) {
            setUiButtonLabel(btnEpgOffsetEl, 'EPG Offset: ' + (offsetHours > 0 ? ('+' + offsetHours) : offsetHours) + 'h [YELLOW]');
        }
    }
    function setUiButtonLabel(el, text) {
        if (!el) { return; }
        var lbl = (el.querySelector && el.querySelector('.ui-btn-lbl')) || null;
        if (lbl) {
            lbl.textContent = text;
        } else {
            el.textContent = text;
        }
    }
    function getActiveProfile() {
        for (var i = 0; i < profiles.length; i++) {
            if (profiles[i].id === activeProfileId) {
                return profiles[i];
            }
        }
        return profiles[0] || { id: 'prof_default', name: 'Main Portal', type: 'stalker', portal: '', mac: '', userAgent: '', httpReferer: '' };
    }
    function isProfileConfigured(prof) {
        if (!prof) {
            return false;
        }
        var pType = (prof.type === 'xtream' || prof.type === 'm3u') ? prof.type : 'stalker';
        if (pType === 'xtream') {
            var xUrl = String(prof.xtreamUrl || '').trim();
            var xUser = String(prof.xtreamUser || '').trim();
            var xPass = String(prof.xtreamPass || '').trim();
            return Boolean(xUrl && xUrl !== 'http://' && xUrl !== 'https://' && xUser && xPass);
        }
        if (pType === 'm3u') {
            var mUrl = String(prof.m3uUrl || '').trim();
            var hasValidRemoteM3u = Boolean(mUrl && /^https?:\/\/.+/i.test(mUrl));
            var hasLocal = Boolean(m3uRawMemoryCache[prof.id] || localStorage.getItem('m3u_raw_' + prof.id) || prof.m3uFileName);
            return Boolean(hasValidRemoteM3u || hasLocal);
        }
        var sPortal = String(prof.portal || '').trim();
        var sMac = String(prof.mac || '').trim();
        return Boolean(sPortal && sPortal !== 'http://' && sPortal !== 'https://' && sMac);
    }

    var cachedDeviceTimezone = '';
    function getDeviceTimezone() {
        if (cachedDeviceTimezone) {
            return cachedDeviceTimezone;
        }
        try {
            var tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
            cachedDeviceTimezone = tz || 'UTC';
        } catch (ex) {
            cachedDeviceTimezone = 'UTC';
        }
        return cachedDeviceTimezone;
    }
    function simpleHashHex(input, length) {
        var str = String(input || '');
        var out = '';
        var seed1 = 2166136261;
        var seed2 = 463116947;
        while (out.length < length) {
            for (var i = 0; i < str.length; i++) {
                seed1 = ((seed1 + str.charCodeAt(i)) * 16777619) % 4294967296;
                seed2 = ((seed2 * 33) + str.charCodeAt(i)) % 4294967296;
            }
            var h1 = Math.abs(seed1).toString(16);
            var h2 = Math.abs(seed2).toString(16);
            out += ('00000000' + h1).slice(-8) + ('00000000' + h2).slice(-8);
            seed1 = (seed1 + 248729395) % 4294967296;
        }
        return out.slice(0, length).toUpperCase();
    }
    function deriveMagIdentity(mac) {
        var cleanMac = String(mac || '00:1A:79:00:00:01').toUpperCase().trim();
        var sn = '022018' + simpleHashHex('SN:' + cleanMac, 7);
        var devId = simpleHashHex('DEVID1:' + cleanMac + ':' + sn, 64);
        var devId2 = simpleHashHex('DEVID2:' + cleanMac + ':' + sn, 64);
        var sig = simpleHashHex('SIG:' + cleanMac + ':' + sn + ':' + devId, 64);
        return { sn: sn, device_id: devId, device_id2: devId2, signature: sig };
    }
    function getPortalBaseUrl() {
        if (typeof cachedPortalBaseUrl === 'string') {
            return cachedPortalBaseUrl;
        }
        var activeProf = getActiveProfile();
        var resolved = '';
        if (activeProf && activeProf.type === 'xtream') {
            resolved = normalizeXtreamServerUrl(activeProf.xtreamUrl || '');
        } else {
            var portal = (localStorage.getItem('cfg_portal') || '').trim().replace(/\/+$/, '');
            if (portal) {
                if (portal.indexOf('http://') !== 0 && portal.indexOf('https://') !== 0) {
                    portal = 'http://' + portal;
                }
                resolved = portal.replace(/\/(portal|load)\.php.*$/i, '').replace(/\/c$/i, '');
            }
        }
        cachedPortalBaseUrl = resolved;
        if (resolved) {
            var m = resolved.match(/^(https?:\/\/[^\/]+)/i);
            cachedPortalOrigin = m ? m[1] : resolved;
        } else {
            cachedPortalOrigin = '';
        }
        return resolved;
    }

    function normalizeXtreamServerUrl(rawUrl) {
        var clean = String(rawUrl || '').trim().replace(/\/+$/, '');
        if (!clean) {
            return '';
        }
        if (clean.indexOf('http://') !== 0 && clean.indexOf('https://') !== 0) {
            clean = 'http://' + clean;
        }
        return clean.replace(/\/player_api\.php.*$/i, '').replace(/\/get\.php.*$/i, '').replace(/\/+$/, '');
    }

    function normalizeLiveStreamFormatPref(val) {
        var s = String(val || '').trim().toLowerCase();
        if (s === 'hls' || s === 'm3u8') {
            return 'hls';
        }
        if (s === 'ts' || s === 'mpegts' || s === 'mpeg-ts') {
            return 'ts';
        }
        return 'auto';
    }

    function getPreferredLiveStreamFormat() {
        try {
            return normalizeLiveStreamFormatPref(localStorage.getItem('cfg_stream_format'));
        } catch (eSf) {
            return 'auto';
        }
    }

    function normalizeVodBufferSizePref(val) {
        var s = String(val || '').trim().toLowerCase();
        if (s === 'fast' || s === 'low' || s === '5' || s === '5s') {
            return 'fast';
        }
        if (s === 'stable' || s === 'high' || s === '15' || s === '15s') {
            return 'stable';
        }
        if (s === 'max' || s === 'maximum' || s === '20' || s === '20s') {
            return 'max';
        }
        return 'balanced';
    }

    function getPreferredVodBufferSize() {
        try {
            return normalizeVodBufferSizePref(localStorage.getItem('cfg_vod_buffer_size'));
        } catch (eVb) {
            return 'balanced';
        }
    }

    function getVodBufferConfig(prefOverride) {
        var raw = prefOverride !== undefined ? prefOverride : (typeof getPreferredVodBufferSize === 'function' ? getPreferredVodBufferSize() : 'balanced');
        var key = typeof normalizeVodBufferSizePref === 'function' ? normalizeVodBufferSizePref(raw) : String(raw || 'balanced').toLowerCase();
        if (key === 'fast') {
            return {
                key: 'fast',
                avplayInitSec: 2,
                avplayResumeSec: 5,
                shakaBufferingGoal: 8,
                shakaRebufferingGoal: 1.5,
                shakaBufferBehind: 6,
                label: '5s Fast'
            };
        }
        if (key === 'stable') {
            return {
                key: 'stable',
                avplayInitSec: 5,
                avplayResumeSec: 15,
                shakaBufferingGoal: 22,
                shakaRebufferingGoal: 3,
                shakaBufferBehind: 12,
                label: '15s High-Stability'
            };
        }
        if (key === 'max') {
            return {
                key: 'max',
                avplayInitSec: 6,
                avplayResumeSec: 20,
                shakaBufferingGoal: 30,
                shakaRebufferingGoal: 4,
                shakaBufferBehind: 14,
                label: '20s Maximum'
            };
        }
        return {
            key: 'balanced',
            avplayInitSec: 4,
            avplayResumeSec: 10,
            shakaBufferingGoal: 14,
            shakaRebufferingGoal: 2,
            shakaBufferBehind: 10,
            label: '10s Balanced'
        };
    }

    function restoreAvPlaySteadyVodBuffer(isVodOrCatchupFlag) {
        if (!isVodOrCatchupFlag || typeof webapis === 'undefined' || !webapis.avplay ||
            typeof webapis.avplay.setBufferingParam !== 'function') {
            return false;
        }
        try {
            var cfg = getVodBufferConfig(getPreferredVodBufferSize());
            webapis.avplay.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', cfg.avplayResumeSec);
            return true;
        } catch (eRestBuf) {
            return false;
        }
    }

    function applyLiveStreamFormatPreference(rawUrl, item, prefOverride) {
        var url = String(rawUrl || '').trim();
        if (!url) {
            return url;
        }
        var pref = normalizeLiveStreamFormatPref(prefOverride !== undefined ? prefOverride : getPreferredLiveStreamFormat());
        if (pref === 'auto') {
            return url;
        }
        if (item && (item.isVod || item.isEpisode || item.isDvrClip || item.isCatchup ||
            item.drmType || item.clearKeyPair || item.clearKeys || item.drmLicenseUrl)) {
            return url;
        }
        if (/\.mpd(?:$|[?#])/i.test(url) || /\/timeshift\//i.test(url)) {
            return url;
        }
        var isXtreamOrIptvLive = Boolean(item && item.xtreamStreamId) ||
            /\/live\//i.test(url) ||
            /\/\d+\.(?:ts|m3u8)(?:$|[?#])/i.test(url) ||
            /[?&](?:output|type|extension)=(?:ts|mpegts|m3u8)(?:&|$)/i.test(url);
        if (pref === 'hls') {
            if (/\.ts(?=$|[?#])/i.test(url)) {
                return url.replace(/\.ts(?=$|[?#])/i, '.m3u8');
            }
            if (/([?&](?:output|type|extension)=)(?:ts|mpegts)(?=&|$)/i.test(url)) {
                return url.replace(/([?&](?:output|type|extension)=)(?:ts|mpegts)(?=&|$)/i, '$1m3u8');
            }
            if (item && item.xtreamStreamId && /\/\d+(?=$|[?#])/.test(url)) {
                return url.replace(/(\/\d+)(?=$|[?#])/, '$1.m3u8');
            }
            return url;
        }
        if (pref === 'ts') {
            if (!isXtreamOrIptvLive) {
                return url;
            }
            if (/\.m3u8(?=$|[?#])/i.test(url)) {
                return url.replace(/\.m3u8(?=$|[?#])/i, '.ts');
            }
            if (/([?&](?:output|type|extension)=)m3u8(?=&|$)/i.test(url)) {
                return url.replace(/([?&](?:output|type|extension)=)m3u8(?=&|$)/i, '$1ts');
            }
            if (item && item.xtreamStreamId && /\/\d+(?=$|[?#])/.test(url)) {
                return url.replace(/(\/\d+)(?=$|[?#])/, '$1.ts');
            }
            return url;
        }
        return url;
    }

    function buildAlternateLiveFormatUrl(rawUrl, item) {
        var url = String(rawUrl || '').trim();
        if (!url) {
            return '';
        }
        if (item && (item.isVod || item.isEpisode || item.isDvrClip || item.isCatchup ||
            item.drmType || item.clearKeyPair || item.clearKeys || item.drmLicenseUrl)) {
            return '';
        }
        if (/\.mpd(?:$|[?#])/i.test(url) || /\/timeshift\//i.test(url)) {
            return '';
        }
        if (/\.ts(?=$|[?#])/i.test(url)) {
            return url.replace(/\.ts(?=$|[?#])/i, '.m3u8');
        }
        if (/\.m3u8(?=$|[?#])/i.test(url)) {
            return url.replace(/\.m3u8(?=$|[?#])/i, '.ts');
        }
        if (/([?&](?:output|type|extension)=)m3u8(?=&|$)/i.test(url)) {
            return url.replace(/([?&](?:output|type|extension)=)m3u8(?=&|$)/gi, '$1ts');
        }
        if (/([?&](?:output|type|extension)=)(?:ts|mpegts)(?=&|$)/i.test(url)) {
            return url.replace(/([?&](?:output|type|extension)=)(?:ts|mpegts)(?=&|$)/gi, '$1m3u8');
        }
        return '';
    }

    function buildXtreamDirectStreamUrl(auth, kind, streamId, ext) {
        var a = auth || {};
        var base = a.base !== undefined ? a.base : normalizeXtreamServerUrl(a.xtreamUrl || '');
        var user = a.user !== undefined ? a.user : encodeURIComponent(String(a.xtreamUser || '').trim());
        var pass = a.pass !== undefined ? a.pass : encodeURIComponent(String(a.xtreamPass || '').trim());
        var id = String(streamId || '').trim();
        var defaultLiveExt = (typeof getPreferredLiveStreamFormat === 'function' && getPreferredLiveStreamFormat() === 'hls') ? 'm3u8' : 'ts';
        var cleanExt = String(ext || (kind === 'live' ? defaultLiveExt : 'mp4')).trim().replace(/^\.+/, '');
        if (kind === 'live') {
            return base + '/live/' + user + '/' + pass + '/' + id + '.' + (cleanExt || defaultLiveExt);
        }
        if (kind === 'movie') {
            return base + '/movie/' + user + '/' + pass + '/' + id + '.' + (cleanExt || 'mp4');
        }
        return base + '/series/' + user + '/' + pass + '/' + id + '.' + (cleanExt || 'mp4');
    }

    var xtreamB64DecodeCache = {};
    var xtreamB64DecodeCount = 0;
    function decodeXtreamBase64Text(input) {
        var str = String(input || '').trim();
        if (!str || str.indexOf(' ') !== -1 || str.length < 4 || (str.length % 4) !== 0) {
            return str;
        }
        if (xtreamB64DecodeCache[str] !== undefined) {
            return xtreamB64DecodeCache[str];
        }
        if (!/^[A-Za-z0-9+\/]+={0,2}$/.test(str)) {
            return str;
        }
        var result = str;
        try {
            var raw = window.atob(str);
            var out = '';
            var i = 0;
            var len = raw.length;
            var validUtf8 = true;
            while (i < len) {
                var b1 = raw.charCodeAt(i++) % 256;
                if (b1 < 128) {
                    if ((b1 < 32 && b1 !== 9 && b1 !== 10 && b1 !== 13) || b1 === 127) {
                        validUtf8 = false;
                        break;
                    }
                    out += String.fromCharCode(b1);
                } else if (b1 >= 192 && b1 < 224) {
                    if (i >= len) {
                        validUtf8 = false;
                        break;
                    }
                    var b2 = raw.charCodeAt(i++) % 256;
                    if (b2 < 128 || b2 >= 192) {
                        validUtf8 = false;
                        break;
                    }
                    var cp2 = ((b1 - 192) * 64) + (b2 - 128);
                    if (cp2 < 128 || (cp2 >= 128 && cp2 <= 159)) {
                        validUtf8 = false;
                        break;
                    }
                    out += String.fromCharCode(cp2);
                } else if (b1 >= 224 && b1 < 240) {
                    if (i + 1 >= len) {
                        validUtf8 = false;
                        break;
                    }
                    var b3a = raw.charCodeAt(i++) % 256;
                    var b3b = raw.charCodeAt(i++) % 256;
                    if (b3a < 128 || b3a >= 192 || b3b < 128 || b3b >= 192) {
                        validUtf8 = false;
                        break;
                    }
                    var cp3 = ((b1 - 224) * 4096) + ((b3a - 128) * 64) + (b3b - 128);
                    if (cp3 < 2048 || (cp3 >= 0xD800 && cp3 <= 0xDFFF) || cp3 === 0xFFFD) {
                        validUtf8 = false;
                        break;
                    }
                    out += String.fromCharCode(cp3);
                } else if (b1 >= 240 && b1 < 248) {
                    if (i + 2 >= len) {
                        validUtf8 = false;
                        break;
                    }
                    var b4a = raw.charCodeAt(i++) % 256;
                    var b4b = raw.charCodeAt(i++) % 256;
                    var b4c = raw.charCodeAt(i++) % 256;
                    if (b4a < 128 || b4a >= 192 || b4b < 128 || b4b >= 192 || b4c < 128 || b4c >= 192) {
                        validUtf8 = false;
                        break;
                    }
                    var cp4 = ((b1 - 240) * 262144) + ((b4a - 128) * 4096) + ((b4b - 128) * 64) + (b4c - 128);
                    if (cp4 < 0x10000 || cp4 > 0x10FFFF) {
                        validUtf8 = false;
                        break;
                    }
                    cp4 -= 0x10000;
                    out += String.fromCharCode(0xD800 + Math.floor(cp4 / 1024), 0xDC00 + (cp4 % 1024));
                } else {
                    validUtf8 = false;
                    break;
                }
            }
            if (validUtf8 && out) {
                if (str.indexOf('=') === -1 && /^[A-Za-z]+$/.test(str)) {
                    if (/^[A-Za-z0-9 .,:;'?!()\-&\u00A0-\uFFFF]+$/.test(out)) {
                        result = out;
                    }
                } else {
                    result = out;
                }
            }
        } catch (ex) {
            result = str;
        }
        if (xtreamB64DecodeCount >= 1000) {
            xtreamB64DecodeCache = {};
            xtreamB64DecodeCount = 0;
        }
        xtreamB64DecodeCache[str] = result;
        xtreamB64DecodeCount++;
        return result;
    }

    var AUTH_COOKIE_NAMES = ['__hdnea__', 'hdnea', 'hdntl', 'hdnts'];

    function normalizeHexStr(s) {
        return String(s || '').replace(/-/g, '').toLowerCase();
    }

    function isHexKeyStr(s) {
        return /^[a-f0-9]+$/.test(s) && s.length >= 16 && (s.length % 2 === 0);
    }

    function base64UrlToHexStr(b64Url) {
        var padded = String(b64Url || '').trim().replace(/-/g, '+').replace(/_/g, '/');
        if (!padded) {
            return '';
        }
        while (padded.length % 4 !== 0) {
            padded += '=';
        }
        try {
            var atobFn = (typeof window !== 'undefined' && typeof window.atob === 'function') ?
                window.atob :
                (typeof atob === 'function' ? atob : null);
            var bin = atobFn ? atobFn(padded) : '';
            if (!bin) {
                return '';
            }
            var hex = '';
            for (var i = 0; i < bin.length; i++) {
                var h = bin.charCodeAt(i).toString(16);
                hex += h.length === 1 ? ('0' + h) : h;
            }
            return hex.toLowerCase();
        } catch (eB64) {
            return '';
        }
    }

    function hexStrToBase64Url(hexStr) {
        var clean = normalizeHexStr(hexStr);
        if (!isHexKeyStr(clean)) {
            return '';
        }
        try {
            var btoaFn = (typeof window !== 'undefined' && typeof window.btoa === 'function') ?
                window.btoa :
                (typeof btoa === 'function' ? btoa : null);
            if (!btoaFn) {
                return '';
            }
            var bin = '';
            for (var i = 0; i < clean.length; i += 2) {
                bin += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
            }
            return btoaFn(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        } catch (eH2B) {
            return '';
        }
    }

    function coerceClearKeyTokenToHex(rawToken) {
        var clean = String(rawToken || '').trim().replace(/^["']|["']$/g, '');
        if (!clean) {
            return '';
        }
        var asHex = normalizeHexStr(clean);
        if (isHexKeyStr(asHex)) {
            return asHex;
        }
        if (/^[A-Za-z0-9+/_-]{16,44}={0,2}$/.test(clean)) {
            var decodedHex = base64UrlToHexStr(clean);
            if (isHexKeyStr(decodedHex) && decodedHex.length === 32) {
                return decodedHex;
            }
        }
        return '';
    }

    function escapeRegExpStr(s) {
        return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function extractAuthQueryFromHeaders(customHeaders) {
        if (!customHeaders || typeof customHeaders !== 'object') {
            return '';
        }
        var cookie = '';
        var keys = Object.keys(customHeaders);
        for (var i = 0; i < keys.length; i++) {
            if (String(keys[i]).toLowerCase() === 'cookie' && customHeaders[keys[i]]) {
                cookie = String(customHeaders[keys[i]]);
                break;
            }
        }
        if (!cookie) {
            return '';
        }
        var out = [];
        var parts = cookie.split(';');
        for (var p = 0; p < parts.length; p++) {
            var eq = parts[p].indexOf('=');
            if (eq === -1) {
                continue;
            }
            var name = parts[p].slice(0, eq).trim();
            var value = parts[p].slice(eq + 1).trim();
            if (!name || !value) {
                continue;
            }
            var lowName = name.toLowerCase();
            if (AUTH_COOKIE_NAMES.indexOf(lowName) !== -1) {
                var dup = false;
                for (var oi = 0; oi < out.length; oi++) {
                    if (out[oi].toLowerCase().indexOf(lowName + '=') === 0) {
                        dup = true;
                        break;
                    }
                }
                if (!dup) {
                    out.push(name + '=' + value);
                }
            }
        }
        return out.length > 0 ? out.join('&') : '';
    }

    function withAuthQuery(uri, authQuery) {
        if (!uri || !authQuery) {
            return uri;
        }
        if (!/^https?:\/\//i.test(uri)) {
            return uri;
        }
        try {
            var hashIdx = uri.indexOf('#');
            var hash = hashIdx >= 0 ? uri.slice(hashIdx) : '';
            var base = hashIdx >= 0 ? uri.slice(0, hashIdx) : uri;
            var pairs = String(authQuery).split('&');
            for (var i = 0; i < pairs.length; i++) {
                var pair = pairs[i];
                if (!pair) {
                    continue;
                }
                var eq = pair.indexOf('=');
                if (eq === -1) {
                    continue;
                }
                var name = pair.slice(0, eq);
                if (!name) {
                    continue;
                }
                var present = new RegExp('[?&](?:cookie=)?' + escapeRegExpStr(name) + '(?:=|%3d)', 'i').test(base);
                if (!present) {
                    var sep = base.indexOf('?') === -1 ? '?' : (/[?&]$/.test(base) ? '' : '&');
                    base += sep + pair;
                }
            }
            return base + hash;
        } catch (eAuth) {
            return uri;
        }
    }
