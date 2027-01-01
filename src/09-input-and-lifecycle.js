'use strict';
    function isUiRtlActive() {
        if (typeof document !== 'undefined' && document.body && document.body.classList && document.body.classList.contains('rtl-ui')) {
            return true;
        }
        return typeof window !== 'undefined' && typeof window.VortixI18n !== 'undefined' &&
            typeof window.VortixI18n.isRtl === 'function' &&
            typeof window.VortixI18n.getLang === 'function' &&
            Boolean(window.VortixI18n.isRtl(window.VortixI18n.getLang()));
    }

    function resolveHorizontalUiDirections(isRtl, isPhysicalLeft, isPhysicalRight) {
        return {
            uiPrev: isRtl ? Boolean(isPhysicalRight) : Boolean(isPhysicalLeft),
            uiNext: isRtl ? Boolean(isPhysicalLeft) : Boolean(isPhysicalRight)
        };
    }

    function setupKeyListeners() {
        try {
            if (typeof tizen !== 'undefined' && tizen.tvinputdevice) {
                var keysToRegister = [
                    'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
                    'Info', 'Guide', 'ChannelGuide', 'Caption', 'ChannelUp', 'ChannelDown',
                    'PreviousChannel', 'Exit',
                    'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop',
                    'MediaFastForward', 'MediaRewind', 'MediaTrackNext', 'MediaTrackPrevious',
                    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'
                ];
                for (var i = 0; i < keysToRegister.length; i++) {
                    try {
                        tizen.tvinputdevice.registerKey(keysToRegister[i]);
                    } catch (ex) {}
                }
            }
        } catch (ex2) {}

        var lastNavKeyProcessedTs = 0;
        var lastNavKeyCode = 0;
        var repeatThrottleMs = isLegacyTizen4Device ? 55 : 38;
        document.addEventListener('keydown', function(e) {
            userInteractedSinceBoot = true;
            if (typeof markAmbientUserActivity === 'function') {
                markAmbientUserActivity();
            }
            if (typeof isAmbientScreensaverVisible === 'function' && isAmbientScreensaverVisible()) {
                e.preventDefault();
                if (typeof hideAmbientScreensaver === 'function') {
                    hideAmbientScreensaver(false);
                }
                return;
            }
            var code = e.keyCode;
            var key = e.key || '';
            var isInputFocused = Boolean(document.activeElement && document.activeElement.tagName === 'INPUT');
            var isUp = code === 38 || key === 'ArrowUp';
            var isDown = code === 40 || key === 'ArrowDown';
            var isLeft = code === 37 || key === 'ArrowLeft';
            var isRight = code === 39 || key === 'ArrowRight';
            var hNav = resolveHorizontalUiDirections(isUiRtlActive(), isLeft, isRight);
            var uiPrev = hNav.uiPrev;
            var uiNext = hNav.uiNext;
            var isChRepeatKey = code === 427 || code === 428 || key === 'ChannelUp' || key === 'ChannelDown' || key === 'PageUp' || key === 'PageDown';
            var nowKeyTs = Date.now();
            if (isUp || isDown || isLeft || isRight || isChRepeatKey) {
                var keyGapMs = nowKeyTs - lastNavKeyProcessedTs;
                if (e.repeat && code === lastNavKeyCode && keyGapMs < repeatThrottleMs) {
                    e.preventDefault();
                    return;
                }
                if (e.repeat || keyGapMs < 110) {
                    markFastNavActivity();
                }
                lastNavKeyProcessedTs = nowKeyTs;
                lastNavKeyCode = code;
            } else {
                lastNavKeyCode = code;
                lastNavKeyProcessedTs = nowKeyTs;
            }
            var isEnter = code === 13 || key === 'Enter';
            var isImeDone = code === 65376;
            var isImeCancel = code === 65385;
            var isHardwareOrEscBack = code === 10009 || code === 27 || key === 'Escape' || isImeCancel;
            var isBackspaceKey = code === 8 || key === 'Backspace';
            var isBack = isHardwareOrEscBack || (isBackspaceKey && !isInputFocused);
            var isRed = code === 403 || key === 'ColorF0Red' || key === 'r';
            var isGreen = code === 404 || key === 'ColorF1Green' || key === 'g';
            var isYellow = code === 405 || key === 'ColorF2Yellow' || key === 'y';
            var isBlue = code === 406 || key === 'ColorF3Blue' || key === 'b';
            var isSubtitleKey = code === 10221 || key === 'Caption' || key === 'Subtitle';
            var isInfo = code === 457 || key === 'Info' || key === 'i';
            var isGuide = code === 458 || key === 'Guide' || key === 'ChannelGuide' || key === 'e';
            var isChUp = code === 427 || key === 'ChannelUp' || key === 'PageUp';
            var isChDown = code === 428 || key === 'ChannelDown' || key === 'PageDown';
            var isMediaNext = code === 10233 || key === 'MediaTrackNext';
            var isMediaPrev = code === 10232 || key === 'MediaTrackPrevious';
            var isPreCh = code === 10190 || key === 'PreviousChannel' || key === 'p' || key === 'P';
            var isPlayPause = code === 10252 || key === 'MediaPlayPause' || key === ' ';
            var isPlay = code === 415 || key === 'MediaPlay';
            var isPause = code === 19 || key === 'MediaPause';
            var isStop = code === 413 || key === 'MediaStop';
            var isRewind = code === 412 || key === 'MediaRewind';
            var isFastForward = code === 417 || key === 'MediaFastForward';
            var isExitKey = code === 10182 || key === 'Exit';

            // 0. Clean Application Exit Confirmation Modal (Highest Priority)
            if (exitModalOpen) {
                e.preventDefault();
                var exitBtns = getVisibleExitModalButtons();
                if (isBack) {
                    closeExitModal();
                } else if (isExitKey) {
                    performCleanAppExit();
                } else if (uiPrev || isUp) {
                    if (exitBtns.length > 0) {
                        exitModalFocusIdx = (exitModalFocusIdx - 1 + exitBtns.length) % exitBtns.length;
                        updateExitModalFocus();
                    }
                } else if (uiNext || isDown) {
                    if (exitBtns.length > 0) {
                        exitModalFocusIdx = (exitModalFocusIdx + 1) % exitBtns.length;
                        updateExitModalFocus();
                    }
                } else if (isEnter) {
                    activateFocusedExitModalButton();
                }
                return;
            }
            if (isExitKey) {
                e.preventDefault();
                openExitModal();
                return;
            }

            // 0a-tivimate. Multi-View, Custom Groups, Channel Editor & Remote Keymap Modals
            if (typeof multiViewOpen !== 'undefined' && multiViewOpen) {
                if (handleMultiViewKeydown(e, { isUp: isUp, isDown: isDown, isLeft: isLeft, isRight: isRight, isEnter: isEnter, isBack: isBack, isChUp: isChUp, isChDown: isChDown, isGreen: isGreen, isYellow: isYellow, isBlue: isBlue, isInputFocused: isInputFocused })) {
                    return;
                }
            }
            if (typeof customGroupsOpen !== 'undefined' && customGroupsOpen) {
                if (handleCustomGroupsKeydown(e, { isUp: isUp, isDown: isDown, isLeft: uiPrev, isRight: uiNext, isEnter: isEnter, isBack: isBack, isImeDone: isImeDone, isInputFocused: isInputFocused })) {
                    return;
                }
            }
            if (typeof channelEditorOpen !== 'undefined' && channelEditorOpen) {
                if (handleChannelEditorKeydown(e, { isUp: isUp, isDown: isDown, isLeft: uiPrev, isRight: uiNext, isEnter: isEnter, isBack: isBack, isImeDone: isImeDone, isInputFocused: isInputFocused })) {
                    return;
                }
            }
            if (typeof keymapModalOpen !== 'undefined' && keymapModalOpen) {
                if (handleKeymapKeydown(e, { isUp: isUp, isDown: isDown, isLeft: uiPrev, isRight: uiNext, isEnter: isEnter, isBack: isBack })) {
                    return;
                }
            }
            if (typeof syncCodeModalOpen !== 'undefined' && syncCodeModalOpen) {
                if (typeof handleSyncCodeModalKeydown === 'function' && handleSyncCodeModalKeydown(e, { isUp: isUp, isDown: isDown, isLeft: uiPrev, isRight: uiNext, isEnter: isEnter, isBack: isBack, isImeDone: isImeDone, isInputFocused: isInputFocused })) {
                    return;
                }
            }
            if (typeof catPrefixModalOpen !== 'undefined' && catPrefixModalOpen) {
                if (typeof handleCatPrefixFilterKeydown === 'function' && handleCatPrefixFilterKeydown(e, { isUp: isUp, isDown: isDown, isLeft: uiPrev, isRight: uiNext, isEnter: isEnter, isBack: isBack, isGreen: isGreen, isChUp: isChUp, isChDown: isChDown })) {
                    return;
                }
            }
            if (typeof watchlistAutotunePending !== 'undefined' && watchlistAutotunePending && (isBack || isEnter)) {
                e.preventDefault();
                if (isBack && typeof cancelWatchlistAutotune === 'function') {
                    cancelWatchlistAutotune(true);
                } else if (isEnter && typeof executeWatchlistAutotuneNow === 'function') {
                    executeWatchlistAutotuneNow();
                }
                return;
            }

            // 0a-kofi. One-Time Ko-fi Support Prompt Modal
            if (kofiModalOpen) {
                e.preventDefault();
                if (isBack || isEnter) {
                    closeKofiSupportModal();
                }
                return;
            }

            // 0a-release. GitHub New Release Notification Modal (Update via Apps2Samsung)
            if (releaseNotifyModalOpen) {
                e.preventDefault();
                if (isBack || isEnter) {
                    closeReleaseNotifyModal();
                }
                return;
            }

            // 0a. YouTube Trailer Modal
            if (trailerModalOpen) {
                e.preventDefault();
                if (isBack) {
                    closeTrailerModal();
                } else if (isGreen) {
                    launchNativeSamsungYouTubeApp(activeTrailerYoutubeId, activeTrailerSearchQuery);
                } else if (uiPrev || isUp) {
                    trailerFocusedBtnIdx = 0;
                    updateTrailerModalFocus();
                } else if (uiNext || isDown) {
                    trailerFocusedBtnIdx = 1;
                    updateTrailerModalFocus();
                } else if (isEnter) {
                    if (trailerFocusedBtnIdx === 0) {
                        launchNativeSamsungYouTubeApp(activeTrailerYoutubeId, activeTrailerSearchQuery);
                    } else {
                        closeTrailerModal();
                    }
                }
                return;
            }

            // 0b. Who's Watching Profile Picker Modal
            if (profilePickerOpen) {
                e.preventDefault();
                var cardCount = Math.max(1, getProfilePickerTotalCount() - 1);
                var manageBtnIdx = cardCount;
                if (isBack) {
                    closeProfilePickerModal();
                    if (liveGenres.length <= 3 && allChannels.length === 0 && !liveCatalogLoading && !settingsOpen) {
                        var fallbackProf = getActiveProfile();
                        if (isProfileConfigured(fallbackProf)) {
                            activateProfileAndConnect(fallbackProf);
                        }
                    }
                } else if (isDown) {
                    if (profilePickerIdx < manageBtnIdx) {
                        var downTarget = computeProfileGridVerticalTarget(getProfilePickerCardMetrics(), profilePickerIdx, 1);
                        if (downTarget !== -1) {
                            profilePickerIdx = downTarget;
                            lastProfileCardIdx = downTarget;
                        } else {
                            lastProfileCardIdx = profilePickerIdx;
                            profilePickerIdx = manageBtnIdx;
                        }
                        renderProfilePickerGrid();
                    }
                } else if (isUp) {
                    if (profilePickerIdx === manageBtnIdx) {
                        profilePickerIdx = Math.min(cardCount - 1, Math.max(0, lastProfileCardIdx));
                        renderProfilePickerGrid();
                    } else {
                        var upTarget = computeProfileGridVerticalTarget(getProfilePickerCardMetrics(), profilePickerIdx, -1);
                        if (upTarget !== -1) {
                            profilePickerIdx = upTarget;
                            lastProfileCardIdx = upTarget;
                            renderProfilePickerGrid();
                        }
                    }
                } else if (uiPrev) {
                    if (profilePickerIdx === manageBtnIdx) {
                        profilePickerIdx = Math.min(cardCount - 1, Math.max(0, lastProfileCardIdx));
                    } else {
                        profilePickerIdx = (profilePickerIdx - 1 + cardCount) % cardCount;
                        lastProfileCardIdx = profilePickerIdx;
                    }
                    renderProfilePickerGrid();
                } else if (uiNext) {
                    if (profilePickerIdx === manageBtnIdx) {
                        profilePickerIdx = Math.min(cardCount - 1, Math.max(0, lastProfileCardIdx));
                    } else {
                        profilePickerIdx = (profilePickerIdx + 1) % cardCount;
                        lastProfileCardIdx = profilePickerIdx;
                    }
                    renderProfilePickerGrid();
                } else if (isYellow) {
                    var editIdx = profilePickerIdx < profiles.length ? profilePickerIdx : (lastProfileCardIdx < profiles.length ? lastProfileCardIdx : 0);
                    editingProfileIndex = editIdx;
                    closeProfilePickerModal();
                    openSettings();
                } else if (isEnter) {
                    if (profilePickerIdx < profiles.length) {
                        var chosenProf = profiles[profilePickerIdx];
                        var alreadyLoadedActive = (chosenProf.id === activeProfileId && liveGenres.length > 3 && (allChannels.length > 0 || liveGenrePaged));
                        closeProfilePickerModal();
                        if (isProfileConfigured(chosenProf)) {
                            if (!alreadyLoadedActive) {
                                activateProfileAndConnect(chosenProf);
                            }
                        } else {
                            editingProfileIndex = profilePickerIdx;
                            openSettings();
                        }
                    } else if (profilePickerIdx === profiles.length) {
                        closeProfilePickerModal();
                        openSettings();
                        createNewProfileInSettings();
                    } else {
                        if (lastProfileCardIdx < profiles.length) {
                            editingProfileIndex = lastProfileCardIdx;
                        }
                        closeProfilePickerModal();
                        openSettings();
                    }
                }
                return;
            }

            // 0c. DVR Recordings Manager Modal
            if (dvrModalOpen) {
                if (typeof dvrModalActiveTab !== 'undefined' && dvrModalActiveTab === 'rules') {
                    if (typeof handleDvrRulesKeydown === 'function' && handleDvrRulesKeydown(e, { isUp: isUp, isDown: isDown, isLeft: uiPrev, isRight: uiNext, isEnter: isEnter, isBack: isBack, isImeDone: isImeDone, isInputFocused: isInputFocused })) {
                        return;
                    }
                }
                e.preventDefault();
                var dvrBtns = getDvrActionButtons();
                if (isBack) {
                    closeDvrModal();
                } else if (dvrModalFocusArea === 'tabs') {
                    if (isLeft || isRight) {
                        switchDvrModalTab('rules');
                        updateDvrTabFocusVisuals();
                    } else if (isDown) {
                        if (dvrModalItems.length > 0) {
                            dvrModalFocusArea = 'list';
                        } else {
                            dvrModalFocusArea = 'actions';
                            dvrModalActionIdx = 0;
                        }
                        updateDvrTabFocusVisuals();
                        renderDvrModalList();
                    } else if (isEnter) {
                        if (dvrModalTabFocusIdx === 1) {
                            switchDvrModalTab('rules');
                        } else {
                            dvrModalFocusArea = dvrModalItems.length > 0 ? 'list' : 'actions';
                            updateDvrTabFocusVisuals();
                            renderDvrModalList();
                        }
                    }
                } else if (dvrModalFocusArea === 'list') {
                    if (isUp) {
                        if (dvrModalItems.length > 0 && dvrModalIdx > 0) {
                            dvrModalIdx--;
                            renderDvrModalList();
                        } else {
                            dvrModalFocusArea = 'tabs';
                            dvrModalTabFocusIdx = 0;
                            updateDvrTabFocusVisuals();
                            renderDvrModalList();
                        }
                    } else if (isDown && dvrModalItems.length > 0) {
                        dvrModalIdx = (dvrModalIdx + 1) % dvrModalItems.length;
                        renderDvrModalList();
                    } else if (uiNext || dvrModalItems.length === 0) {
                        dvrModalFocusArea = 'actions';
                        dvrModalActionIdx = 0;
                        renderDvrModalList();
                    } else if (isEnter && dvrModalItems[dvrModalIdx]) {
                        playSelectedDvrClip();
                    }
                } else {
                    if (isUp && dvrBtns.length > 0) {
                        if (dvrModalActionIdx > 0) {
                            dvrModalActionIdx--;
                            updateDvrModalActions();
                        } else {
                            dvrModalFocusArea = 'tabs';
                            dvrModalTabFocusIdx = 0;
                            updateDvrTabFocusVisuals();
                            updateDvrModalActions();
                        }
                    } else if (isDown && dvrBtns.length > 0) {
                        dvrModalActionIdx = (dvrModalActionIdx + 1) % dvrBtns.length;
                        updateDvrModalActions();
                    } else if (uiPrev && dvrModalItems.length > 0) {
                        dvrModalFocusArea = 'list';
                        renderDvrModalList();
                    } else if (isEnter && dvrBtns[dvrModalActionIdx]) {
                        var actId = dvrBtns[dvrModalActionIdx].id;
                        if (actId === 'btn-dvr-play') {
                            playSelectedDvrClip();
                        } else if (actId === 'btn-dvr-usb') {
                            exportSelectedDvrClipToUsb();
                        } else if (actId === 'btn-dvr-nas') {
                            if (typeof exportSelectedDvrClipToNas === 'function') {
                                exportSelectedDvrClipToNas();
                            }
                        } else if (actId === 'btn-dvr-delete') {
                            deleteSelectedDvrClip();
                        } else if (actId === 'btn-dvr-stop') {
                            toggleStreamRecording();
                            setTimeout(refreshDvrModalList, 300);
                        } else {
                            closeDvrModal();
                        }
                    }
                }
                return;
            }

            // 0d. Hardware Previous Channel Recall (PRE-CH / 10190)
            if (isPreCh && !imeActive && !isInputFocused && !kofiModalOpen && !releaseNotifyModalOpen && !searchOpen && !filterOpen && !settingsOpen && !pinModalOpen && !dvrModalOpen && !vodDetailsModalOpen && !catPrefixModalOpen) {
                e.preventDefault();
                if (typeof recallPreviousLiveChannel === 'function') {
                    recallPreviousLiveChannel();
                } else if (previousLiveChannel) {
                    if (miniZapOpen) {
                        closeMiniZapDrawer();
                    }
                    showToast('↩ PRE-CH: ' + (previousLiveChannel.name || 'Previous Channel'));
                    playItem(previousLiveChannel);
                    syncLiveChannelCursorOnZap(previousLiveChannel);
                } else {
                    showToast('↩ No previous Live TV channel in recall history');
                }
                return;
            }

            if (!imeActive && !isInputFocused && !kofiModalOpen && !releaseNotifyModalOpen && !searchOpen && !filterOpen && !settingsOpen && !pinModalOpen && !epgModalOpen && !tracksModalOpen && !miniZapOpen && !dvrModalOpen && !vodDetailsModalOpen && !catPrefixModalOpen) {
                if (key === 'm' || key === 'M') {
                    e.preventDefault();
                    toggleMute();
                    return;
                }
                if (key === '+' || key === '=') {
                    e.preventDefault();
                    adjustVolume(5);
                    return;
                }
                if (key === '-' || key === '_') {
                    e.preventDefault();
                    adjustVolume(-5);
                    return;
                }
                if (key === 'f' || key === 'F') {
                    if (currentPlayingItem) {
                        e.preventDefault();
                        setOverlayVisible(!uiVisible);
                        return;
                    }
                }
            }

            var digitVal = (code >= 48 && code <= 57) ? (code - 48) : ((code >= 96 && code <= 105) ? (code - 96) : -1);

            // 0. Parental PIN Modal
            if (pinModalOpen) {
                var pinFocusedEl = getFocusedModalElement(pinGrid, pinModalRow, pinModalCol);
                if (isImeDone) {
                    e.preventDefault();
                    if (inpPinVerifyEl) {
                        inpPinVerifyEl.blur();
                    }
                    imeActive = false;
                    if (inpPinVerifyEl && inpPinVerifyEl.value.length > 0) {
                        verifyPinAndUnlock();
                    }
                    return;
                }
                if (digitVal !== -1) {
                    if (document.activeElement !== inpPinVerifyEl && inpPinVerifyEl) {
                        e.preventDefault();
                        if (inpPinVerifyEl.value.length < 4) {
                            inpPinVerifyEl.value += String(digitVal);
                        }
                    }
                    return;
                }
                if (document.activeElement === inpPinVerifyEl && isBackspaceKey && inpPinVerifyEl.value.length > 0) {
                    return;
                }
                e.preventDefault();
                if (isBack || isBackspaceKey) {
                    if (document.activeElement === inpPinVerifyEl) {
                        inpPinVerifyEl.blur();
                    } else {
                        closePinModal();
                    }
                } else if (isUp) {
                    if (inpPinVerifyEl) {
                        inpPinVerifyEl.blur();
                    }
                    pinModalRow = Math.max(0, pinModalRow - 1);
                    pinModalCol = Math.min(pinModalCol, pinGrid[pinModalRow].length - 1);
                    updatePinModalFocus();
                } else if (isDown) {
                    if (inpPinVerifyEl) {
                        inpPinVerifyEl.blur();
                    }
                    pinModalRow = Math.min(pinGrid.length - 1, pinModalRow + 1);
                    pinModalCol = Math.min(pinModalCol, pinGrid[pinModalRow].length - 1);
                    updatePinModalFocus();
                } else if (uiPrev) {
                    pinModalCol = Math.max(0, pinModalCol - 1);
                    updatePinModalFocus();
                } else if (uiNext) {
                    pinModalCol = Math.min(pinGrid[pinModalRow].length - 1, pinModalCol + 1);
                    updatePinModalFocus();
                } else if (isEnter) {
                    if (pinFocusedEl === btnPinCancelEl) {
                        closePinModal();
                    } else if (pinFocusedEl === inpPinVerifyEl && inpPinVerifyEl.value.length < 4 && document.activeElement !== inpPinVerifyEl) {
                        inpPinVerifyEl.focus();
                    } else {
                        verifyPinAndUnlock();
                    }
                }
                return;
            }

            // 1. Full EPG Guide Modal
            if (epgModalOpen) {
                e.preventDefault();
                if (isBack || isGuide) {
                    closeEpgModal();
                } else if (isRed) {
                    triggerScheduleRecOnSelectedEpgProgram();
                } else if (isGreen) {
                    toggleEpgModalViewMode();
                } else if (isYellow) {
                    cycleEpgOffsetHours();
                } else if (window._epgHeaderFocused) {
                    var epgHdrBtns = getVisibleEpgHeaderButtons();
                    if (uiPrev && epgHdrBtns.length > 0) {
                        window._epgHeaderBtnIdx = (window._epgHeaderBtnIdx - 1 + epgHdrBtns.length) % epgHdrBtns.length;
                        updateEpgHeaderFocusVisuals();
                    } else if (uiNext && epgHdrBtns.length > 0) {
                        window._epgHeaderBtnIdx = (window._epgHeaderBtnIdx + 1) % epgHdrBtns.length;
                        updateEpgHeaderFocusVisuals();
                    } else if (isDown) {
                        window._epgHeaderFocused = false;
                        updateEpgHeaderFocusVisuals();
                    } else if (isEnter && epgHdrBtns[window._epgHeaderBtnIdx]) {
                        var hdrActEl = epgHdrBtns[window._epgHeaderBtnIdx];
                        if (typeof hdrActEl.click === 'function') {
                            hdrActEl.click();
                        }
                        updateEpgHeaderFocusVisuals();
                    }
                } else if (epgViewMode === 'grid') {
                    if (isUp) {
                        if (epgGridChIdx === 0) {
                            window._epgHeaderFocused = true;
                            updateEpgHeaderFocusVisuals();
                        } else {
                            epgGridChIdx = Math.max(0, epgGridChIdx - 1);
                            loadEpgGridVisibleChannels();
                        }
                    } else if (isDown) {
                        epgGridChIdx = Math.min(Math.max(0, epgGridChannels.length - 1), epgGridChIdx + 1);
                        loadEpgGridVisibleChannels();
                    } else if (isChUp) {
                        epgGridChIdx = Math.max(0, epgGridChIdx - EPG_GRID_WIN_SIZE);
                        loadEpgGridVisibleChannels();
                    } else if (isChDown) {
                        epgGridChIdx = Math.min(Math.max(0, epgGridChannels.length - 1), epgGridChIdx + EPG_GRID_WIN_SIZE);
                        loadEpgGridVisibleChannels();
                    } else if (uiPrev) {
                        stepEpgGridHorizontal(-1);
                    } else if (uiNext) {
                        stepEpgGridHorizontal(1);
                    } else if (isEnter) {
                        triggerSelectedEpgProgram();
                    }
                } else if (isUp) {
                    if (epgModalIdx === 0) {
                        window._epgHeaderFocused = true;
                        updateEpgHeaderFocusVisuals();
                    } else {
                        epgModalIdx = Math.max(0, epgModalIdx - 1);
                        renderEpgModalList();
                    }
                } else if (isDown) {
                    epgModalIdx = Math.min(Math.max(0, epgModalItems.length - 1), epgModalIdx + 1);
                    renderEpgModalList();
                } else if (uiPrev || isChDown || isMediaPrev) {
                    stepEpgModalChannel(-1);
                } else if (uiNext || isChUp || isMediaNext) {
                    stepEpgModalChannel(1);
                } else if (isEnter) {
                    triggerSelectedEpgProgram();
                }
                return;
            }
            // 2. Standalone Categorized Settings Hub
            if (settingsOpen) {
                if (activeCol === 'modes') {
                    e.preventDefault();
                    if (isBack || isHardwareOrEscBack) {
                        closeSettings();
                    } else if (isUp) {
                        modeIdx = (modeIdx - 1 + modes.length) % modes.length;
                        renderModes();
                    } else if (isDown) {
                        modeIdx = (modeIdx + 1) % modes.length;
                        renderModes();
                    } else if (uiNext) {
                        activeCol = 'settings';
                        settingsFocusZone = 'cats';
                        modeIdx = getModeIndexById('settings');
                        renderModes();
                        updateColumnFocusClasses();
                        updateSettingsFocus();
                    } else if (isBlue) {
                        closeSettings();
                        cycleActivePortalProfile();
                    } else if (isEnter) {
                        if (modes[modeIdx] && modes[modeIdx].id === 'settings') {
                            activeCol = 'settings';
                            settingsFocusZone = 'cats';
                            updateColumnFocusClasses();
                            updateSettingsFocus();
                        } else {
                            switchMode(modeIdx);
                            if (modes[modeIdx] && isContentModeId(modes[modeIdx].id)) {
                                activeCol = 'cats';
                                updateColumnFocusClasses();
                            }
                        }
                    }
                    return;
                }
                if (settingsFocusZone === 'cats') {
                    e.preventDefault();
                    var curCatIdx = SETTINGS_CATEGORIES.indexOf(activeSettingsCat);
                    if (curCatIdx < 0) {
                        curCatIdx = 0;
                    }
                    if (isBack || isHardwareOrEscBack) {
                        closeSettings();
                    } else if (isUp) {
                        var prevCatIdx = Math.max(0, curCatIdx - 1);
                        switchSettingsCategory(SETTINGS_CATEGORIES[prevCatIdx], false);
                    } else if (isDown) {
                        var nextCatIdx = Math.min(SETTINGS_CATEGORIES.length - 1, curCatIdx + 1);
                        switchSettingsCategory(SETTINGS_CATEGORIES[nextCatIdx], false);
                    } else if (uiPrev) {
                        activeCol = 'modes';
                        modeIdx = getModeIndexById('settings');
                        renderModes();
                        updateColumnFocusClasses();
                        updateSettingsFocus();
                    } else if (uiNext || isEnter) {
                        settingsFocusZone = 'panel';
                        settingsRow = 0;
                        settingsCol = 0;
                        settingsLastColRatio = 0;
                        updateSettingsFocus();
                    }
                    return;
                }
                var focusedEl = getFocusedModalElement(settingsGrid, settingsRow, settingsCol);
                if (isImeDone && focusedEl) {
                    e.preventDefault();
                    if (focusedEl.blur) {
                        focusedEl.blur();
                    }
                    imeActive = false;
                    return;
                }
                if ((imeActive || isInputFocused) && !isEnter && !isHardwareOrEscBack && !isUp && !isDown) {
                    return;
                }
                e.preventDefault();
                if (isBack || isHardwareOrEscBack) {
                    if ((imeActive || isInputFocused) && focusedEl) {
                        if (focusedEl.blur) {
                            focusedEl.blur();
                        }
                        imeActive = false;
                    } else {
                        settingsFocusZone = 'cats';
                        updateSettingsFocus();
                    }
                } else if (isUp) {
                    if (focusedEl && focusedEl.blur) {
                        focusedEl.blur();
                    }
                    imeActive = false;
                    var prevRowUp = settingsRow;
                    settingsRow = Math.max(0, settingsRow - 1);
                    if (settingsRow !== prevRowUp) {
                        settingsCol = resolveNextSettingsCol(settingsGrid[prevRowUp], settingsGrid[settingsRow], settingsCol);
                    }
                    settingsCol = Math.min(settingsCol, settingsGrid[settingsRow].length - 1);
                    updateSettingsFocus();
                } else if (isDown) {
                    if (focusedEl && focusedEl.blur) {
                        focusedEl.blur();
                    }
                    imeActive = false;
                    var prevRowDown = settingsRow;
                    settingsRow = Math.min(settingsGrid.length - 1, settingsRow + 1);
                    if (settingsRow !== prevRowDown) {
                        settingsCol = resolveNextSettingsCol(settingsGrid[prevRowDown], settingsGrid[settingsRow], settingsCol);
                    }
                    settingsCol = Math.min(settingsCol, settingsGrid[settingsRow].length - 1);
                    updateSettingsFocus();
                } else if (uiPrev) {
                    if (focusedEl && focusedEl.blur) {
                        focusedEl.blur();
                    }
                    imeActive = false;
                    var prevColLeft = settingsCol;
                    if (prevColLeft === 0) {
                        settingsFocusZone = 'cats';
                        updateSettingsFocus();
                    } else {
                        settingsCol = Math.max(0, settingsCol - 1);
                        if (settingsGrid[settingsRow] && settingsGrid[settingsRow][0] === tabProvStalkerEl) {
                            if (settingsCol !== prevColLeft) {
                                var tabLeftEl = settingsGrid[settingsRow][settingsCol];
                                var leftType = (tabLeftEl === tabProvXtreamEl) ? 'xtream' : ((tabLeftEl === tabProvM3uEl) ? 'm3u' : 'stalker');
                                setSettingsProviderType(leftType);
                            }
                        } else if (settingsGrid[settingsRow] && settingsGrid[settingsRow][settingsCol] && settingsGrid[settingsRow][settingsCol].getAttribute && settingsGrid[settingsRow][settingsCol].getAttribute('data-sub-color')) {
                            if (settingsCol !== prevColLeft) {
                                var leftSwatchColor = settingsGrid[settingsRow][settingsCol].getAttribute('data-sub-color');
                                if (SUBTITLE_COLOR_META[leftSwatchColor]) {
                                    subtitleColor = leftSwatchColor;
                                    safeSetStorage('cfg_sub_color', subtitleColor);
                                    applySubtitleAppearance();
                                }
                            }
                            if (settingsGrid[settingsRow].length > 1) {
                                settingsLastColRatio = settingsCol / (settingsGrid[settingsRow].length - 1);
                            }
                        } else if (settingsGrid[settingsRow] && settingsGrid[settingsRow].length > 1) {
                            settingsLastColRatio = settingsCol / (settingsGrid[settingsRow].length - 1);
                        }
                        updateSettingsFocus();
                    }
                } else if (uiNext) {
                    if (focusedEl && focusedEl.blur) {
                        focusedEl.blur();
                    }
                    imeActive = false;
                    var prevColRight = settingsCol;
                    var maxColInRow = settingsGrid[settingsRow].length - 1;
                    if (prevColRight < maxColInRow) {
                        settingsCol = Math.min(maxColInRow, settingsCol + 1);
                        if (settingsGrid[settingsRow] && settingsGrid[settingsRow][0] === tabProvStalkerEl) {
                            if (settingsCol !== prevColRight) {
                                var tabRightEl = settingsGrid[settingsRow][settingsCol];
                                var rightType = (tabRightEl === tabProvXtreamEl) ? 'xtream' : ((tabRightEl === tabProvM3uEl) ? 'm3u' : 'stalker');
                                setSettingsProviderType(rightType);
                            }
                        } else if (settingsGrid[settingsRow] && settingsGrid[settingsRow][settingsCol] && settingsGrid[settingsRow][settingsCol].getAttribute && settingsGrid[settingsRow][settingsCol].getAttribute('data-sub-color')) {
                            if (settingsCol !== prevColRight) {
                                var rightSwatchColor = settingsGrid[settingsRow][settingsCol].getAttribute('data-sub-color');
                                if (SUBTITLE_COLOR_META[rightSwatchColor]) {
                                    subtitleColor = rightSwatchColor;
                                    safeSetStorage('cfg_sub_color', subtitleColor);
                                    applySubtitleAppearance();
                                }
                            }
                            if (settingsGrid[settingsRow].length > 1) {
                                settingsLastColRatio = settingsCol / (settingsGrid[settingsRow].length - 1);
                            }
                        } else if (settingsGrid[settingsRow] && settingsGrid[settingsRow].length > 1) {
                            settingsLastColRatio = settingsCol / (settingsGrid[settingsRow].length - 1);
                        }
                        updateSettingsFocus();
                    }
                } else if (isEnter) {
                    if (focusedEl === selProfileEl) {
                        saveCurrentInputsToEditingProfile();
                        var nextProfIdx = (editingProfileIndex + 1) % profiles.length;
                        loadProfileIntoSettingsInputs(nextProfIdx);
                    } else if (focusedEl === tabProvStalkerEl) {
                        setSettingsProviderType('stalker');
                        if (settingsRow + 1 < settingsGrid.length) {
                            settingsRow = settingsRow + 1;
                            settingsCol = 0;
                            updateSettingsFocus();
                        }
                    } else if (focusedEl === tabProvXtreamEl) {
                        setSettingsProviderType('xtream');
                        if (settingsRow + 1 < settingsGrid.length) {
                            settingsRow = settingsRow + 1;
                            settingsCol = 0;
                            updateSettingsFocus();
                        }
                    } else if (focusedEl === tabProvM3uEl) {
                        setSettingsProviderType('m3u');
                        if (settingsRow + 1 < settingsGrid.length) {
                            settingsRow = settingsRow + 1;
                            settingsCol = 0;
                            updateSettingsFocus();
                        }
                    } else if (focusedEl === selProviderTypeEl) {
                        var pTypes = ['stalker', 'xtream', 'm3u'];
                        var curPT = pTypes.indexOf(selProviderTypeEl.value);
                        var nextPT = pTypes[(curPT + 1) % pTypes.length];
                        setSettingsProviderType(nextPT);
                    } else if (focusedEl === btnXtreamPassToggleEl) {
                        toggleXtreamPasswordVisibility();
                    } else if (focusedEl === btnM3uFileEl) {
                        openM3uFilePicker();
                    } else if (focusedEl === btnM3uClearEl) {
                        clearLocalM3uFileFromProfile();
                    } else if (focusedEl === selEpgOffsetEl) {
                        var epgOpts = ['-4', '-3', '-2', '-1', '0', '1', '2', '3', '4'];
                        var curEO = epgOpts.indexOf(String(selEpgOffsetEl.value));
                        selEpgOffsetEl.value = epgOpts[(curEO + 1) % epgOpts.length];
                        if (profiles[editingProfileIndex]) {
                            profiles[editingProfileIndex].epgOffsetHours = Number(selEpgOffsetEl.value) || 0;
                        }
                    } else if (focusedEl === selThemeEl) {
                        var themes = ['blue', 'purple', 'cyan', 'green', 'red', 'amber', 'rose'];
                        var curT = themes.indexOf(selThemeEl.value);
                        var nextT = (curT + 1) % themes.length;
                        selThemeEl.value = themes[nextT];
                        applyTheme(themes[nextT]);
                        var tOptEl = selThemeEl.options && selThemeEl.selectedIndex >= 0 ? selThemeEl.options[selThemeEl.selectedIndex] : null;
                        showToast('🎨 UI Theme: ' + (tOptEl && tOptEl.text ? tOptEl.text : themes[nextT]));
                        scheduleBackupSyncToProxy();
                    } else if (focusedEl === selUiFontSizeEl) {
                        var uiFontOpts = ['compact', 'large', 'xlarge'];
                        var curUF = uiFontOpts.indexOf(normalizeUiFontSize(selUiFontSizeEl.value));
                        var nextUF = uiFontOpts[(curUF + 1) % uiFontOpts.length];
                        selUiFontSizeEl.value = nextUF;
                        applyUiFontSize(nextUF);
                        var ufLabel = nextUF === 'xlarge' ? 'Extra Large (Small TV)' : (nextUF === 'compact' ? 'Standard (Large TV)' : 'Large (Default)');
                        showToast('🔤 UI Font Size: ' + ufLabel);
                        scheduleBackupSyncToProxy();
                    } else if (typeof selUiStyleEl !== 'undefined' && focusedEl === selUiStyleEl) {
                        var nextUiStyle = (normalizeUiStyleMode(selUiStyleEl.value) === 'liquid_glass') ? 'classic' : 'liquid_glass';
                        selUiStyleEl.value = nextUiStyle;
                        applyUiStyleMode(nextUiStyle);
                        var styleToastLabel = nextUiStyle === 'liquid_glass'
                            ? tr('ui_style_liquid_glass', null, 'Liquid Glass (Translucent)')
                            : tr('ui_style_classic', null, 'Classic Dark (Default)');
                        showToast('✨ ' + tr('ui_surface_style_label', null, 'UI Surface Style') + ': ' + styleToastLabel);
                        scheduleBackupSyncToProxy();
                    } else if (typeof selUiEffectsEl !== 'undefined' && focusedEl === selUiEffectsEl) {
                        var nextFx = (normalizeUiEffectsMode(selUiEffectsEl.value) === 'lite') ? 'full' : 'lite';
                        selUiEffectsEl.value = nextFx;
                        applyUiEffectsMode(nextFx);
                        var fxToastLabel = nextFx === 'lite' ? 'Reduced Effects — Low-Lag UI (No Shadows)' : 'Full Effects & Shadows (Default)';
                        showToast('✨ UI Visual Effects: ' + fxToastLabel);
                        scheduleBackupSyncToProxy();
                    } else if (focusedEl === selBufferModeEl) {
                        var bufModes = ['fast', 'balanced', 'stable'];
                        var curBM = bufModes.indexOf(selBufferModeEl.value);
                        selBufferModeEl.value = bufModes[(curBM + 1) % bufModes.length];
                        bufferModePref = selBufferModeEl.value;
                        safeSetStorage('cfg_buffer_mode', bufferModePref);
                    } else if (focusedEl === selStartupModeEl) {
                        var startModes = ['last_channel', 'home', 'guide', 'favorites', 'profile_picker'];
                        var curSM = startModes.indexOf(selStartupModeEl.value);
                        selStartupModeEl.value = startModes[(curSM + 1) % startModes.length];
                        startupModePref = selStartupModeEl.value;
                        safeSetStorage('cfg_startup_mode', startupModePref);
                        safeSetStorage('cfg_startup_mode_user_set', '1');
                    } else if (focusedEl === selOsdTimeoutEl) {
                        var osdOpts = ['3000', '5000', '8000', '10000'];
                        var curOT = osdOpts.indexOf(String(selOsdTimeoutEl.value));
                        selOsdTimeoutEl.value = osdOpts[(curOT + 1) % osdOpts.length];
                        osdTimeoutDurationMs = Number(selOsdTimeoutEl.value) || 5000;
                        safeSetStorage('cfg_osd_timeout', String(osdTimeoutDurationMs));
                    } else if (focusedEl === selUaPresetEl) {
                        var uaPresets = ['default', 'vlc', 'tivimate', 'chrome', 'tizen'];
                        var curUAP = uaPresets.indexOf(String(selUaPresetEl.value));
                        var nextUAP = uaPresets[(curUAP + 1) % uaPresets.length];
                        selUaPresetEl.value = nextUAP;
                        if (inpProfileUaEl) {
                            inpProfileUaEl.value = UA_PRESET_VALUES[nextUAP] || '';
                        }
                        if (profiles[editingProfileIndex]) {
                            profiles[editingProfileIndex].userAgent = sanitizeHeaderString(UA_PRESET_VALUES[nextUAP] || '');
                        }
                    } else if (focusedEl === selPrefAudioLangEl) {
                        var audLangOpts = ['', 'eng', 'ara', 'spa', 'fre', 'ger', 'tur', 'por', 'ita', 'rus', 'hin'];
                        var curAL = audLangOpts.indexOf(String(selPrefAudioLangEl.value));
                        selPrefAudioLangEl.value = audLangOpts[(curAL + 1) % audLangOpts.length];
                        prefAudioLang = selPrefAudioLangEl.value;
                        safeSetStorage('cfg_pref_audio_lang', prefAudioLang);
                    } else if (focusedEl === selPrefSubLangEl) {
                        var subLangOpts = ['off', '', 'eng', 'ara', 'spa', 'fre', 'ger', 'tur', 'por', 'ita', 'rus', 'hin'];
                        var curSL = subLangOpts.indexOf(String(selPrefSubLangEl.value));
                        selPrefSubLangEl.value = subLangOpts[(curSL + 1) % subLangOpts.length];
                        prefSubLang = selPrefSubLangEl.value;
                        safeSetStorage('cfg_pref_sub_lang', prefSubLang);
                    } else if (typeof selAutoOnlineSubEl !== 'undefined' && focusedEl === selAutoOnlineSubEl) {
                        autoOnlineSubPref = (String(selAutoOnlineSubEl.value) === 'on') ? 'off' : 'on';
                        selAutoOnlineSubEl.value = autoOnlineSubPref;
                        safeSetStorage('cfg_auto_online_sub', autoOnlineSubPref);
                        showToast(autoOnlineSubPref === 'on' ? '🌐 Auto-Fetch Online Subtitles: ON' : '🌐 Auto-Fetch Online Subtitles: OFF');
                    } else if (focusedEl === selPlaylistAutoUpdateEl) {
                        var autoUpdOpts = ['startup', '6h', '12h', '24h', 'off'];
                        var curAU = autoUpdOpts.indexOf(String(selPlaylistAutoUpdateEl.value));
                        selPlaylistAutoUpdateEl.value = autoUpdOpts[(curAU + 1) % autoUpdOpts.length];
                        playlistAutoUpdatePref = selPlaylistAutoUpdateEl.value;
                        safeSetStorage('cfg_playlist_auto_update', playlistAutoUpdatePref);
                        if (typeof startPlaylistAutoUpdateLoop === 'function') {
                            startPlaylistAutoUpdateLoop();
                        }
                    } else if (typeof handleTiviMateSettingsEnter === 'function' && handleTiviMateSettingsEnter(focusedEl)) {
                        // Handled by TiviMate settings control
                    } else if (focusedEl === btnSaveEl) {
                        saveSettingsAndBoot();
                    } else if (focusedEl === btnProfileNewEl) {
                        createNewProfileInSettings();
                    } else if (focusedEl === btnProfileDelEl) {
                        deleteCurrentProfileInSettings();
                    } else if (focusedEl === btnTestConnEl) {
                        testCurrentSettingsConnection();
                    } else if (focusedEl === btnRestartEl) {
                        rebootApp();
                    } else if (focusedEl === btnCancelEl) {
                        closeSettings();
                    } else if (focusedEl === btnBackupExportEl) {
                        exportBackupJson();
                    } else if (focusedEl === btnBackupImportEl) {
                        importBackupJson();
                    } else if (focusedEl === btnAboutReleaseCheckEl) {
                        checkLatestGithubRelease({ promptIfNew: true, manual: true });
                    } else if (focusedEl && focusedEl.getAttribute && focusedEl.getAttribute('data-lang-code')) {
                        selectAppLanguage(focusedEl.getAttribute('data-lang-code'));
                    } else if (focusedEl && focusedEl.tagName === 'INPUT') {
                        if (imeActive || document.activeElement === focusedEl) {
                            focusedEl.blur();
                            imeActive = false;
                        } else {
                            imeActive = true;
                            focusedEl.focus();
                        }
                    }
                }
                return;
            }
            // 3. Global Search Modal
            if (searchOpen) {
                var isSearchBack = isHardwareOrEscBack ||
                    (isBackspaceKey && (searchFocusArea !== 'input' || !isInputFocused || !searchInput || searchInput.value === ''));
                if (isSearchBack) {
                    e.preventDefault();
                    closeSearch();
                    return;
                }
                var isHardwareColorRed = (code === 403 || key === 'ColorF0Red');
                var isHardwareColorYellow = (code === 405 || key === 'ColorF2Yellow');
                if (isHardwareColorRed || (!isInputFocused && isRed)) {
                    e.preventDefault();
                    cycleSearchScopeTab(1);
                    return;
                }
                if (isHardwareColorYellow || (!isInputFocused && isYellow)) {
                    e.preventDefault();
                    clearSearchInputAndRefresh();
                    return;
                }
                if (isImeDone && searchInput) {
                    e.preventDefault();
                    confirmSearchInputSubmission();
                    return;
                }
                if (searchFocusArea === 'input' && !isUp && !isDown && !isEnter) {
                    if ((uiNext || uiPrev) && (!searchInput || !searchInput.value || document.activeElement !== searchInput)) {
                        if (uiNext && btnSearchClearEl) {
                            e.preventDefault();
                            if (searchInput) {
                                searchInput.blur();
                            }
                            searchFocusArea = 'clear';
                            updateSearchScopeTabsUI();
                            return;
                        }
                    }
                    if (code === 16 || code === 17 || code === 18 || code === 20 || code === 91 || isLeft || isRight) {
                        return;
                    }
                    if (searchDebounce) {
                        clearTimeout(searchDebounce);
                    }
                    searchDebounce = setTimeout(function() {
                        if (searchOpen && searchInput && !isSearchUpToDateFor(searchInput.value)) {
                            performSearch(searchInput.value);
                        }
                    }, 340);
                    return;
                }
                e.preventDefault();
                if (searchFocusArea === 'tabs') {
                    if (uiPrev && searchScopeTabs.length > 0) {
                        cycleSearchScopeTab(-1);
                    } else if (uiNext && searchScopeTabs.length > 0) {
                        cycleSearchScopeTab(1);
                    } else if (isDown || isEnter) {
                        searchFocusArea = 'input';
                        updateSearchScopeTabsUI();
                        if (searchInput && typeof searchInput.focus === 'function') {
                            searchInput.focus();
                        }
                    }
                    return;
                }
                if (searchFocusArea === 'clear') {
                    if (uiPrev) {
                        searchFocusArea = 'input';
                        updateSearchScopeTabsUI();
                        if (searchInput && typeof searchInput.focus === 'function') {
                            searchInput.focus();
                        }
                    } else if (isUp && searchScopeTabs.length > 0) {
                        searchFocusArea = 'tabs';
                        updateSearchScopeTabsUI();
                    } else if (isDown && searchResults.length > 0) {
                        searchFocusArea = 'results';
                        updateSearchScopeTabsUI();
                        renderSearchResults();
                    } else if (isEnter) {
                        clearSearchInputAndRefresh();
                    }
                    return;
                }
                if (isDown) {
                    if (searchFocusArea === 'input') {
                        if (searchInput) {
                            searchInput.blur();
                        }
                        if (searchResults.length > 0) {
                            searchFocusArea = 'results';
                            updateSearchScopeTabsUI();
                            renderSearchResults();
                        }
                    } else if (searchFocusArea === 'results') {
                        searchIdx = Math.min(searchResults.length - 1, searchIdx + 1);
                        renderSearchResults();
                    }
                } else if (isUp) {
                    if (searchFocusArea === 'results') {
                        if (searchIdx > 0) {
                            searchIdx--;
                            renderSearchResults();
                        } else {
                            searchFocusArea = 'input';
                            updateSearchScopeTabsUI();
                        }
                    } else if (searchFocusArea === 'input' && searchScopeTabs.length > 0) {
                        if (searchInput) {
                            searchInput.blur();
                        }
                        searchFocusArea = 'tabs';
                        updateSearchScopeTabsUI();
                    }
                } else if (isEnter) {
                    if (searchFocusArea === 'input' && searchInput) {
                        if (document.activeElement === searchInput) {
                            confirmSearchInputSubmission();
                        } else {
                            searchAutoFocusResultsPending = false;
                            searchInput.focus();
                        }
                    } else if (searchFocusArea === 'results' && searchResults[searchIdx]) {
                        activateSearchResultItem(searchResults[searchIdx]);
                    }
                }
                return;
            }
            // 4. Filter Modal
            if (filterOpen) {
                var filterTargetEl = getFocusedModalElement(filterGrid, filterRow, filterCol);
                var isHardwareFilterYellow = (code === 405 || key === 'ColorF2Yellow');
                if (isImeDone) {
                    e.preventDefault();
                    if (inpFilterEl) {
                        inpFilterEl.blur();
                    }
                    imeActive = false;
                    applyLiveFilterValue(inpFilterEl ? inpFilterEl.value : '', true);
                    return;
                }
                if (isHardwareFilterYellow || (!isInputFocused && isYellow)) {
                    e.preventDefault();
                    if (inpFilterEl) {
                        inpFilterEl.value = '';
                    }
                    applyLiveFilterValue('', false);
                    filterRow = 0;
                    filterCol = 0;
                    updateFilterFocus();
                    if (inpFilterEl && typeof inpFilterEl.focus === 'function') {
                        inpFilterEl.focus();
                    }
                    return;
                }
                if (filterRow === 0 && !isDown && !isUp && !isEnter && !isBack) {
                    return;
                }
                e.preventDefault();
                if (isBack) {
                    closeFilterModal(true);
                } else if (isUp) {
                    if (inpFilterEl) {
                        inpFilterEl.blur();
                    }
                    filterRow = Math.max(0, filterRow - 1);
                    filterCol = Math.min(filterCol, filterGrid[filterRow].length - 1);
                    updateFilterFocus();
                } else if (isDown) {
                    if (inpFilterEl) {
                        inpFilterEl.blur();
                    }
                    filterRow = Math.min(filterGrid.length - 1, filterRow + 1);
                    filterCol = Math.min(filterCol, filterGrid[filterRow].length - 1);
                    updateFilterFocus();
                } else if (uiPrev) {
                    filterCol = Math.max(0, filterCol - 1);
                    updateFilterFocus();
                } else if (uiNext) {
                    filterCol = Math.min(filterGrid[filterRow].length - 1, filterCol + 1);
                    updateFilterFocus();
                } else if (isEnter) {
                    if (filterTargetEl === inpFilterEl && document.activeElement !== inpFilterEl) {
                        inpFilterEl.focus();
                    } else if (filterTargetEl === inpFilterEl || filterTargetEl === btnFilterApplyEl) {
                        applyLiveFilterValue(inpFilterEl ? inpFilterEl.value : '', true);
                    } else if (filterTargetEl === btnFilterClearEl) {
                        if (inpFilterEl) {
                            inpFilterEl.value = '';
                        }
                        applyLiveFilterValue('', true);
                    }
                }
                return;
            }

            // 4b. Interactive Audio & Subtitle Track Picker Modal (Clean 3-Tab Remote UX)
            if (tracksModalOpen) {
                if (isInputFocused) {
                    var activeTrackInp = document.activeElement;
                    if (isBack) {
                        e.preventDefault();
                        if (activeTrackInp && activeTrackInp.blur) { activeTrackInp.blur(); }
                        return;
                    }
                    if (isDown || isUp || isImeDone) {
                        e.preventDefault();
                        if (activeTrackInp && activeTrackInp.blur) { activeTrackInp.blur(); }
                        if (isUp) {
                            tracksFocusZone = 'tabs';
                        } else if (isDown) {
                            tracksFocusZone = 'list';
                            tracksModalIdx = findFirstSelectableTrackRowIndex(tracksModalItems);
                        }
                        syncTracksFocusVisuals();
                        renderTracksModalList();
                        return;
                    }
                    if (isEnter && activeTrackInp && activeTrackInp.id === 'inp-sub-search') {
                        e.preventDefault();
                        if (activeTrackInp.blur) { activeTrackInp.blur(); }
                        if (typeof performOnlineSubtitleSearch === 'function') {
                            performOnlineSubtitleSearch();
                        }
                        return;
                    }
                    return;
                }
                e.preventDefault();
                var curTrackRow = tracksModalItems[tracksModalIdx];
                if (isBack || isSubtitleKey) {
                    closeTracksModal();
                    return;
                }
                if (tracksModalMode === 'quality') {
                    if (isUp && tracksModalItems.length > 0) {
                        var qUp = stepSelectableTrackRowIndex(tracksModalItems, tracksModalIdx, -1);
                        tracksModalIdx = qUp !== -1 ? qUp : findLastSelectableTrackRowIndex(tracksModalItems);
                        renderTracksModalList();
                    } else if (isDown && tracksModalItems.length > 0) {
                        var qDn = stepSelectableTrackRowIndex(tracksModalItems, tracksModalIdx, 1);
                        tracksModalIdx = qDn !== -1 ? qDn : findFirstSelectableTrackRowIndex(tracksModalItems);
                        renderTracksModalList();
                    } else if (isEnter) {
                        activateSelectedTrackModalRow(1);
                    }
                    return;
                }
                if (tracksFocusZone === 'tabs') {
                    var tabIdx = tracksTabOrder.indexOf(tracksModalTab);
                    if (tabIdx < 0) { tabIdx = 0; }
                    if (uiPrev || uiNext) {
                        var nextTab = tracksTabOrder[(tabIdx + (uiNext ? 1 : -1) + tracksTabOrder.length) % tracksTabOrder.length];
                        switchTracksModalTab(nextTab, 'tabs');
                    } else if (isDown) {
                        if (tracksModalTab === 'sub') {
                            tracksFocusZone = 'search';
                            tracksSearchCol = 2;
                        } else if (hasAnySelectableTrackRow(tracksModalItems)) {
                            tracksFocusZone = 'list';
                            tracksModalIdx = findFirstSelectableTrackRowIndex(tracksModalItems);
                        } else if (tracksModalTab === 'audio') {
                            tracksFocusZone = 'sync';
                            tracksAudioSyncCol = 0;
                        }
                        syncTracksFocusVisuals();
                        renderTracksModalList();
                    } else if (isEnter) {
                        if (tracksModalTab === 'sub') {
                            tracksFocusZone = 'search';
                            tracksSearchCol = 2;
                        } else if (hasAnySelectableTrackRow(tracksModalItems)) {
                            tracksFocusZone = 'list';
                            tracksModalIdx = findFirstSelectableTrackRowIndex(tracksModalItems);
                        } else if (tracksModalTab === 'audio') {
                            tracksFocusZone = 'sync';
                            tracksAudioSyncCol = 0;
                        }
                        syncTracksFocusVisuals();
                        renderTracksModalList();
                    }
                    return;
                }
                if (tracksFocusZone === 'search') {
                    var sCtrls = getTracksSearchControlEls();
                    if (uiPrev) {
                        tracksSearchCol = Math.max(0, tracksSearchCol - 1);
                        syncTracksFocusVisuals();
                    } else if (uiNext) {
                        tracksSearchCol = Math.min(sCtrls.length - 1, tracksSearchCol + 1);
                        syncTracksFocusVisuals();
                    } else if (isUp) {
                        tracksFocusZone = 'tabs';
                        syncTracksFocusVisuals();
                    } else if (isDown) {
                        tracksFocusZone = 'list';
                        tracksModalIdx = findFirstSelectableTrackRowIndex(tracksModalItems);
                        syncTracksFocusVisuals();
                        renderTracksModalList();
                    } else if (isEnter) {
                        var sEl = sCtrls[tracksSearchCol];
                        if (sEl && sEl.id === 'inp-sub-search') {
                            if (typeof sEl.focus === 'function') { sEl.focus(); }
                        } else if (sEl && sEl.id === 'sel-sub-search-lang') {
                            if (typeof cycleSelectOption === 'function') {
                                cycleSelectOption(sEl);
                            } else if (sEl.options && sEl.options.length > 0) {
                                sEl.selectedIndex = (sEl.selectedIndex + 1) % sEl.options.length;
                            }
                            syncTracksFocusVisuals();
                        } else if (typeof performOnlineSubtitleSearch === 'function') {
                            performOnlineSubtitleSearch();
                        }
                    }
                    return;
                }
                if (tracksFocusZone === 'sync') {
                    var aCtrls = getTracksAudioSyncControlEls();
                    if (uiPrev) {
                        tracksAudioSyncCol = (tracksAudioSyncCol - 1 + aCtrls.length) % aCtrls.length;
                        syncTracksFocusVisuals();
                    } else if (uiNext) {
                        tracksAudioSyncCol = (tracksAudioSyncCol + 1) % aCtrls.length;
                        syncTracksFocusVisuals();
                    } else if (isUp) {
                        if (hasAnySelectableTrackRow(tracksModalItems)) {
                            tracksFocusZone = 'list';
                            tracksModalIdx = findLastSelectableTrackRowIndex(tracksModalItems);
                        } else {
                            tracksFocusZone = 'tabs';
                        }
                        syncTracksFocusVisuals();
                        renderTracksModalList();
                    } else if (isDown) {
                        syncTracksFocusVisuals();
                    } else if (isEnter && aCtrls[tracksAudioSyncCol]) {
                        if (typeof aCtrls[tracksAudioSyncCol].click === 'function') {
                            aCtrls[tracksAudioSyncCol].click();
                        }
                        syncTracksFocusVisuals();
                    }
                    return;
                }
                var isAdjustRow = Boolean(curTrackRow && (
                    curTrackRow.kind === 'delay_adjust' ||
                    curTrackRow.kind === 'delay' ||
                    curTrackRow.kind === 'delay_reset' ||
                    curTrackRow.kind === 'sub_color' ||
                    curTrackRow.kind === 'sub_size' ||
                    curTrackRow.kind === 'sub_bg' ||
                    curTrackRow.kind === 'sub_pos' ||
                    curTrackRow.kind === 'aspect' ||
                    curTrackRow.kind === 'speed'
                ));
                if (isUp) {
                    var prevSel = stepSelectableTrackRowIndex(tracksModalItems, tracksModalIdx, -1);
                    if (prevSel !== -1) {
                        tracksModalIdx = prevSel;
                    } else if (tracksModalTab === 'sub') {
                        tracksFocusZone = 'search';
                        tracksSearchCol = 2;
                    } else {
                        tracksFocusZone = 'tabs';
                    }
                    syncTracksFocusVisuals();
                    renderTracksModalList();
                } else if (isDown) {
                    var nextSel = stepSelectableTrackRowIndex(tracksModalItems, tracksModalIdx, 1);
                    if (nextSel !== -1) {
                        tracksModalIdx = nextSel;
                    } else if (tracksModalTab === 'audio') {
                        tracksFocusZone = 'sync';
                        tracksAudioSyncCol = 0;
                    }
                    syncTracksFocusVisuals();
                    renderTracksModalList();
                } else if ((isLeft || isRight) && isAdjustRow) {
                    activateSelectedTrackModalRow(isLeft ? -1 : 1);
                } else if (uiPrev || uiNext) {
                    var tIdxCur = tracksTabOrder.indexOf(tracksModalTab);
                    if (tIdxCur < 0) { tIdxCur = 0; }
                    var swTab = tracksTabOrder[(tIdxCur + (uiNext ? 1 : -1) + tracksTabOrder.length) % tracksTabOrder.length];
                    switchTracksModalTab(swTab, 'list');
                } else if (isEnter) {
                    activateSelectedTrackModalRow(1);
                }
                return;
            }

            // 4b1. Resume vs. Start Over Prompt Modal
            if (resumePromptOpen) {
                e.preventDefault();
                if (isBack) {
                    closeResumePromptModal();
                } else if (isLeft || isRight || isUp || isDown) {
                    resumePromptIdx = resumePromptIdx === 0 ? 1 : 0;
                    if (btnResumeContinueEl) { btnResumeContinueEl.classList.toggle('focused', resumePromptIdx === 0); }
                    if (btnResumeRestartEl) { btnResumeRestartEl.classList.toggle('focused', resumePromptIdx === 1); }
                } else if (isEnter) {
                    confirmResumePromptChoice(resumePromptIdx === 1);
                }
                return;
            }

            // 4b2. In-Player Series Episodes Drawer
            if (episodesDrawerOpen) {
                e.preventDefault();
                var drSeasons = (episodesDrawerModel && episodesDrawerModel.seasons) ? episodesDrawerModel.seasons : [];
                var drCurSeason = drSeasons[episodesDrawerSeasonIdx] || null;
                var drEps = (drCurSeason && Array.isArray(drCurSeason.episodes)) ? drCurSeason.episodes : [];
                if (isBack) {
                    closeEpisodesDrawer();
                } else if (isLeft && drSeasons.length > 1) {
                    episodesDrawerSeasonIdx = (episodesDrawerSeasonIdx - 1 + drSeasons.length) % drSeasons.length;
                    episodesDrawerEpIdx = 0;
                    renderEpisodesDrawer();
                } else if (isRight && drSeasons.length > 1) {
                    episodesDrawerSeasonIdx = (episodesDrawerSeasonIdx + 1) % drSeasons.length;
                    episodesDrawerEpIdx = 0;
                    renderEpisodesDrawer();
                } else if (isUp && drEps.length > 0) {
                    episodesDrawerEpIdx = (episodesDrawerEpIdx - 1 + drEps.length) % drEps.length;
                    renderEpisodesDrawer();
                } else if (isDown && drEps.length > 0) {
                    episodesDrawerEpIdx = (episodesDrawerEpIdx + 1) % drEps.length;
                    renderEpisodesDrawer();
                } else if (isEnter) {
                    playSelectedDrawerEpisode();
                }
                return;
            }

            // 4b3. Dedicated Full-Screen Cinema VOD & Series Details Modal
            if (typeof vodDetailsModalOpen !== 'undefined' && vodDetailsModalOpen) {
                if (typeof handleVodDetailsKeydown === 'function') {
                    handleVodDetailsKeydown(e, {
                        isUp: isUp,
                        isDown: isDown,
                        uiPrev: uiPrev,
                        uiNext: uiNext,
                        isEnter: isEnter,
                        isBack: isBack,
                        isYellow: isYellow,
                        isBlue: isBlue,
                        isGreen: isGreen
                    });
                }
                return;
            }

            // 4c. Fullscreen Quick Channel Zapper Drawer
            if (miniZapOpen) {
                e.preventDefault();
                var activeZapList = getLiveZapList();
                if (isBack) {
                    closeMiniZapDrawer();
                } else if (isYellow) {
                    toggleMiniZapFavOnlyMode();
                } else if (isGuide || isLeft || isRight) {
                    closeMiniZapDrawer();
                    setOverlayVisible(true);
                } else if ((isUp || isChUp) && activeZapList.length > 0) {
                    miniZapIdx = (miniZapIdx - 1 + activeZapList.length) % activeZapList.length;
                    renderMiniZapList();
                    queueMiniZapVisibleEpg(activeZapList, miniZapIdx);
                } else if ((isDown || isChDown) && activeZapList.length > 0) {
                    miniZapIdx = (miniZapIdx + 1) % activeZapList.length;
                    renderMiniZapList();
                    queueMiniZapVisibleEpg(activeZapList, miniZapIdx);
                } else if (isEnter && activeZapList[miniZapIdx]) {
                    var selectedZapCh = activeZapList[miniZapIdx];
                    if (!miniZapFavOnly && activeZapList === currentItems) {
                        itemIdx = miniZapIdx;
                        renderItems();
                    }
                    closeMiniZapDrawer();
                    if (typeof tryResumeAlreadyPlayingItem === 'function' && tryResumeAlreadyPlayingItem(selectedZapCh)) {
                        syncLiveChannelCursorOnZap(selectedZapCh);
                    } else {
                        playItem(selectedZapCh);
                        syncLiveChannelCursorOnZap(selectedZapCh);
                    }
                }
                return;
            }

            if (digitVal !== -1 && !imeActive && !isInputFocused) {
                e.preventDefault();
                if (!uiVisible && (isPlayingVod || isPlayingCatchup) && vodDurationMs > 0) {
                    jumpVodToPercent(digitVal);
                } else {
                    handleNumInput(digitVal);
                }
                return;
            }

            // 5. Dedicated Media Transport Keys (work in both Overlay and Fullscreen)
            if (isPlayPause || (isPlay && isPaused) || (isPause && !isPaused)) {
                e.preventDefault();
                if (!isPlayingVod && !isPlayingCatchup && currentPlayingItem && typeof isTimeshiftEnabled === 'function' && isTimeshiftEnabled()) {
                    toggleLiveTimeshiftPause();
                } else {
                    togglePlayPause();
                }
                return;
            }
            if (isStop && currentPlayingItem) {
                e.preventDefault();
                if (isPlayingVod && currentPlayingItem.id && vodCurrentMs > 15000 && vodDurationMs > 0) {
                    saveResumeTime(currentPlayingItem.id, vodCurrentMs / 1000, vodDurationMs / 1000);
                }
                currentPlayingItem = null;
                isPlayingVod = false;
                isPlayingCatchup = false;
                isPaused = false;
                stopPlayback();
                setOverlayVisible(true);
                renderItems();
                updatePreviewPanel();
                return;
            }
            if (isRewind && (isPlayingVod || isPlayingCatchup)) {
                e.preventDefault();
                scrubVodAdaptive(-1, 'ffrw');
                return;
            }
            if (isRewind && !isPlayingVod && !isPlayingCatchup && currentPlayingItem && typeof isTimeshiftEnabled === 'function' && isTimeshiftEnabled()) {
                e.preventDefault();
                seekLiveTimeshiftBy(-15);
                return;
            }
            if (isFastForward && (isPlayingVod || isPlayingCatchup)) {
                e.preventDefault();
                scrubVodAdaptive(1, 'ffrw');
                return;
            }
            if (isFastForward && !isPlayingVod && !isPlayingCatchup && currentPlayingItem && typeof isTimeshiftEnabled === 'function' && isTimeshiftEnabled()) {
                e.preventDefault();
                seekLiveTimeshiftBy(15);
                return;
            }

            // 5b. Next Episode Auto-Play Banner (works in both Fullscreen & Overlay)
            if (nextEpCandidate && (isEnter || isBack)) {
                e.preventDefault();
                if (isEnter) {
                    advanceToNextEpisode(nextEpCandidate);
                } else {
                    cancelNextEpisodePromptByUser();
                }
                return;
            }

            // 6. Fullscreen Playback Controls (when UI overlay is hidden)
            if (!uiVisible) {
                e.preventDefault();
                if (osdControlsFocused) {
                    if (isBack) {
                        exitOsdControlFocus(true);
                    } else if (isLeft) {
                        navigateOsdControls('left');
                    } else if (isRight) {
                        navigateOsdControls('right');
                    } else if (isUp) {
                        navigateOsdControls('up');
                    } else if (isDown) {
                        navigateOsdControls('down');
                    } else if (isEnter) {
                        activateFocusedOsdControl();
                    }
                    return;
                }
                if (!isBack && typeof dispatchRemappedKeyIfCustom === 'function' &&
                    dispatchRemappedKeyIfCustom('player', { isEnter: isEnter, isLeft: isLeft, isRight: isRight, isUp: isUp, isDown: isDown, isRed: isRed, isGreen: isGreen, isYellow: isYellow, isBlue: isBlue, isChUp: isChUp, isChDown: isChDown })) {
                    return;
                }
                if (isBack) {
                    if (typeof cancelPendingLiveZap === 'function' && cancelPendingLiveZap()) {
                        return;
                    }
                    if (seekTargetMs !== null && (isPlayingVod || isPlayingCatchup)) {
                        cancelPendingVodSeek();
                    } else if (isPlayingVod || isPlayingCatchup) {
                        if (isPlayingVod && currentPlayingItem && currentPlayingItem.id && vodCurrentMs > 15000 && vodDurationMs > 0) {
                            saveResumeTime(currentPlayingItem.id, vodCurrentMs / 1000, vodDurationMs / 1000);
                        }
                        currentPlayingItem = null;
                        isPlayingVod = false;
                        isPlayingCatchup = false;
                        isPaused = false;
                        if (typeof isPosterGridNavActive === 'function' && isPosterGridNavActive()) {
                            lockedPreviewItem = null;
                        }
                        stopPlayback();
                        setOverlayVisible(true);
                        renderItems();
                        updatePreviewPanel(false, true);
                    } else {
                        if (typeof isPosterGridNavActive === 'function' && isPosterGridNavActive()) {
                            lockedPreviewItem = null;
                        }
                        setOverlayVisible(true);
                        if (typeof isPosterGridNavActive === 'function' && isPosterGridNavActive()) {
                            updatePreviewPanel(false, true);
                        }
                    }
                } else if (isEnter) {
                    if (typeof commitPendingLiveZap === 'function' && commitPendingLiveZap()) {
                        return;
                    }
                    if (seekTargetMs !== null && (isPlayingVod || isPlayingCatchup)) {
                        commitPendingVodSeek();
                    } else if (skipIntroActiveState && skipIntroActiveState.visible && isPlayingVod && currentPlayingItem && currentPlayingItem.isEpisode) {
                        performSkipIntro();
                    } else if (hasActivePlaybackError && currentPlayingItem) {
                        if (currentPlayingItem.isCatchup && currentPlayingItem.channelRef && currentPlayingItem.epgProgRef) {
                            playCatchupProgram(currentPlayingItem.channelRef, currentPlayingItem.epgProgRef);
                        } else {
                            playItem(currentPlayingItem);
                        }
                    } else if (!isPlayingVod && !isPlayingCatchup && getLiveZapList().length > 0) {
                        openMiniZapDrawer();
                    } else if (isPlayingVod || isPlayingCatchup) {
                        if (typeof togglePlayPause === 'function') {
                            togglePlayPause();
                        }
                        if (typeof enterOsdControlFocus === 'function') {
                            enterOsdControlFocus(0);
                        }
                    } else {
                        setOverlayVisible(true);
                    }
                } else if (isInfo) {
                    updateOsdStreamTelemetry();
                    showOSD(formatOsdTitle(currentPlayingItem), isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'VOD' : 'LIVE'));
                } else if (isGuide) {
                    openEpgModal(currentPlayingItem);
                } else if (isDown && (isPlayingVod || isPlayingCatchup)) {
                    enterOsdControlFocus(0);
                } else if ((isLeft || isRight) && !isPlayingVod && !isPlayingCatchup) {
                    enterOsdControlFocus(1);
                } else if (isLeft && (isPlayingVod || isPlayingCatchup)) {
                    scrubVodAdaptive(-1, 'dpad');
                } else if (isRight && (isPlayingVod || isPlayingCatchup)) {
                    scrubVodAdaptive(1, 'dpad');
                } else if (isChUp && (isPlayingVod || isPlayingCatchup)) {
                    scrubVodByOffset(600000, { stepMs: 600000, debounceMs: 750, statusLabel: 'FWD 10m' });
                } else if (isChDown && (isPlayingVod || isPlayingCatchup)) {
                    scrubVodByOffset(-600000, { stepMs: 600000, debounceMs: 750, statusLabel: 'REW 10m' });
                } else if ((isUp || isDown || isChUp || isChDown || isMediaNext || isMediaPrev) && !isPlayingVod && !isPlayingCatchup) {
                    var liveVertAct = (typeof resolveLiveTvDpadVerticalAction === 'function')
                        ? resolveLiveTvDpadVerticalAction({ isUp: isUp, isDown: isDown, isChUp: isChUp, isChDown: isChDown, isMediaNext: isMediaNext, isMediaPrev: isMediaPrev })
                        : ((isUp || isChUp || isMediaNext) ? 'channel_up' : 'channel_down');
                    if (liveVertAct === 'show_info') {
                        updateOsdStreamTelemetry();
                        showOSD(formatOsdTitle(currentPlayingItem), 'LIVE');
                    } else if (liveVertAct === 'channel_up') {
                        stepFullscreenLiveChannel(1);
                    } else if (liveVertAct === 'channel_down') {
                        stepFullscreenLiveChannel(-1);
                    }
                } else if (isRed) {
                    cycleAudioTrack();
                } else if (isGreen) {
                    toggleAspectRatio();
                } else if (isBlue || isSubtitleKey) {
                    cycleSubtitles();
                } else if (isYellow && currentPlayingItem) {
                    toggleFavorite(currentPlayingItem);
                }
                return;
            }
            // 7. Main 4-Column Overlay Navigation (Modes -> Categories -> Items -> Info Quick Actions / Synopsis)
            e.preventDefault();
            if (typeof dispatchRemappedKeyIfCustom === 'function' &&
                dispatchRemappedKeyIfCustom('guide', { isRed: isRed, isGreen: isGreen, isYellow: isYellow, isBlue: isBlue, isChUp: isChUp, isChDown: isChDown })) {
                return;
            }
            if (isGuide) {
                openEpgModal(currentItems[itemIdx]);
                return;
            }
            if (isSubtitleKey) {
                openTracksModal('sub');
                return;
            }
            if (isInfo && currentPlayingItem) {
                setOverlayVisible(false);
                updateOsdStreamTelemetry();
                showOSD(formatOsdTitle(currentPlayingItem), isPlayingCatchup ? 'CATCH-UP' : (isPlayingVod ? 'VOD' : 'LIVE'));
                return;
            }
            if (isYellow && activeCol === 'cats' && currentCats[catIdx]) {
                togglePinCategory(currentCats[catIdx]);
                return;
            }
            if (isYellow && (activeCol === 'items' || activeCol === 'info') && currentItems[itemIdx]) {
                toggleFavorite(currentItems[itemIdx]);
                return;
            }
            if (isRed) {
                cycleCurrentSortMode();
                return;
            }
            if (isGreen) {
                openSearch();
                return;
            }
            if (isBlue) {
                if (activeCol === 'modes') {
                    cycleActivePortalProfile();
                } else {
                    openFilterModal(activeCol === 'cats' ? 'cats' : 'items');
                }
                return;
            }
            if (homeHubOpen && activeCol === 'home' && typeof handleHomeHubKeydown === 'function') {
                if (handleHomeHubKeydown({ uiPrev: uiPrev, uiNext: uiNext, isUp: isUp, isDown: isDown, isEnter: isEnter, isBack: isBack })) {
                    return;
                }
            }
            if (uiPrev) {
                if (activeCol === 'info') {
                    if (infoFocusZone === 'chips') {
                        if (infoChipIdx > 0) {
                            infoChipIdx--;
                            updateInfoActionsFocus();
                        } else {
                            infoFocusZone = 'actions';
                            activeCol = 'items';
                            updateColumnFocusClasses();
                        }
                    } else if (infoFocusZone === 'desc') {
                        infoFocusZone = 'actions';
                        activeCol = 'items';
                        updateColumnFocusClasses();
                    } else if (infoActionIdx % 2 === 1) {
                        infoActionIdx = Math.max(0, infoActionIdx - 1);
                        updateInfoActionsFocus();
                    } else {
                        infoFocusZone = 'actions';
                        activeCol = 'items';
                        updateColumnFocusClasses();
                    }
                } else if (activeCol === 'items') {
                    if (itemsHeaderBtnFocused) {
                        itemsHeaderBtnFocused = false;
                        activeCol = 'cats';
                        updateColumnFocusClasses();
                    } else if (isPosterGridNavActive() && currentItems.length > 0) {
                        var gridColsLeft = (typeof getPosterGridCols === 'function') ? getPosterGridCols() : 4;
                        if (itemIdx % gridColsLeft === 0) {
                            if (!stepOutSeries()) {
                                activeCol = 'cats';
                                updateColumnFocusClasses();
                            }
                        } else {
                            itemIdx = Math.max(0, itemIdx - 1);
                            if (isFastNavigating || isPlaybackHealthy) {
                                scheduleCoalescedNavRender(true, false);
                            } else {
                                renderItems();
                            }
                        }
                    } else {
                        if (!stepOutSeries()) {
                            activeCol = 'cats';
                            updateColumnFocusClasses();
                        }
                    }
                } else if (activeCol === 'cats') {
                    catsHeaderBtnFocused = false;
                    if (catHoverTimer) {
                        clearTimeout(catHoverTimer);
                        catHoverTimer = null;
                    }
                    activeCol = 'modes';
                    updateColumnFocusClasses();
                }
            } else if (uiNext) {
                if (activeCol === 'modes') {
                    if (modes[modeIdx] && modes[modeIdx].id === 'home') {
                        if (typeof openHomeHub === 'function') {
                            openHomeHub();
                        }
                        return;
                    }
                    if (homeHubOpen && typeof closeHomeHub === 'function') {
                        closeHomeHub(true);
                    }
                    if (modes[modeIdx] && isContentModeId(modes[modeIdx].id) && modeIdx !== lastContentModeIdx) {
                        switchMode(modeIdx);
                    } else {
                        syncModeCursorToActiveContent();
                    }
                    catsHeaderBtnFocused = false;
                    activeCol = 'cats';
                    updateColumnFocusClasses();
                } else if (activeCol === 'cats') {
                    catsHeaderBtnFocused = false;
                    syncModeCursorToActiveContent();
                    if (catHoverTimer) {
                        clearTimeout(catHoverTimer);
                        catHoverTimer = null;
                    }
                    activeCol = 'items';
                    updateColumnFocusClasses();
                    selectCategory(catIdx, false, true);
                } else if (activeCol === 'items') {
                    if (itemsHeaderBtnFocused) {
                        itemsHeaderBtnFocused = false;
                        updateColumnFocusClasses();
                    } else if (isPosterGridNavActive() && currentItems.length > 0) {
                        var gridColsRight = (typeof getPosterGridCols === 'function') ? getPosterGridCols() : 4;
                        var cinemaHiddenInfo = Boolean(typeof isCinemaGridActive === 'function' && isCinemaGridActive());
                        if (itemIdx % gridColsRight === (gridColsRight - 1) || itemIdx === currentItems.length - 1) {
                            if (!cinemaHiddenInfo && (quickActionButtons.length > 0 || discoveryChipButtons.length > 0 || canElementScrollVertically(previewDescEl))) {
                                activeCol = 'info';
                                infoFocusZone = quickActionButtons.length > 0 ? 'actions' : (discoveryChipButtons.length > 0 ? 'chips' : 'desc');
                                infoActionIdx = 0;
                                infoChipIdx = 0;
                                updateColumnFocusClasses();
                            }
                        } else {
                            itemIdx = Math.min(currentItems.length - 1, itemIdx + 1);
                            if (isFastNavigating || isPlaybackHealthy) {
                                scheduleCoalescedNavRender(true, false);
                            } else {
                                renderItems();
                            }
                        }
                    } else if (quickActionButtons.length > 0 || discoveryChipButtons.length > 0 || canElementScrollVertically(previewDescEl)) {
                        activeCol = 'info';
                        infoFocusZone = quickActionButtons.length > 0 ? 'actions' : (discoveryChipButtons.length > 0 ? 'chips' : 'desc');
                        infoActionIdx = 0;
                        infoChipIdx = 0;
                        updateColumnFocusClasses();
                    }
                } else if (activeCol === 'info') {
                    if (infoFocusZone === 'chips') {
                        if (infoChipIdx + 1 < discoveryChipButtons.length) {
                            infoChipIdx++;
                            updateInfoActionsFocus();
                        } else if (quickActionButtons.length > 0) {
                            infoFocusZone = 'actions';
                            infoActionIdx = 0;
                            updateInfoActionsFocus();
                        }
                    } else if (infoFocusZone === 'desc') {
                        if (quickActionButtons.length > 0) {
                            infoFocusZone = 'actions';
                            infoActionIdx = 0;
                            updateInfoActionsFocus();
                        }
                    } else if (infoActionIdx + 1 < quickActionButtons.length) {
                        infoActionIdx++;
                        updateInfoActionsFocus();
                    }
                }
            } else if (isUp) {
                if (activeCol === 'modes') {
                    modeIdx = (modeIdx - 1 + modes.length) % modes.length;
                    renderModes();
                } else if (activeCol === 'cats' && currentCats.length > 0) {
                    var prefixBtnEl = document.getElementById('btn-cats-prefix-clean');
                    var prefixBtnVisible = Boolean(prefixBtnEl && (!window.getComputedStyle || window.getComputedStyle(prefixBtnEl).display !== 'none'));
                    if (catsHeaderBtnFocused) {
                        catsHeaderBtnFocused = false;
                        catIdx = currentCats.length - 1;
                        updateColumnFocusClasses();
                        renderCats();
                        scheduleCategoryPreview();
                    } else if (catIdx === 0 && prefixBtnVisible) {
                        catsHeaderBtnFocused = true;
                        updateColumnFocusClasses();
                    } else {
                        catIdx = (catIdx - 1 + currentCats.length) % currentCats.length;
                        if (isFastNavigating || isPlaybackHealthy) {
                            scheduleCoalescedNavRender(false, true);
                        } else {
                            renderCats();
                        }
                        scheduleCategoryPreview();
                    }
                } else if (activeCol === 'items' && currentItems.length > 0) {
                    var nowUpMs = Date.now();
                    var isFastRepeatUp = isFastNavigating || isPlaybackHealthy || (nowUpMs - lastKeyRepeatTime) < 110;
                    lastKeyRepeatTime = nowUpMs;
                    var inGridUp = isPosterGridNavActive();
                    var gridColsUp = (typeof getPosterGridCols === 'function') ? getPosterGridCols() : 4;
                    var viewToggleElUp = document.getElementById('btn-items-view-toggle');
                    var viewToggleVisibleUp = Boolean(viewToggleElUp && viewToggleElUp.style.display !== 'none');
                    if (itemsHeaderBtnFocused) {
                        itemsHeaderBtnFocused = false;
                        itemIdx = currentItems.length - 1;
                        updateColumnFocusClasses();
                        renderItems();
                    } else if (viewToggleVisibleUp && (inGridUp ? (itemIdx < gridColsUp) : (itemIdx === 0))) {
                        itemsHeaderBtnFocused = true;
                        updateColumnFocusClasses();
                    } else {
                        if (inGridUp) {
                            itemIdx = Math.max(0, itemIdx - gridColsUp);
                            markFastNavActivity();
                        } else {
                            itemIdx = Math.max(0, itemIdx - 1);
                        }
                        if (isFastRepeatUp || inGridUp) {
                            scheduleCoalescedNavRender(true, false);
                            if (!inGridUp) {
                                schedulePreviewPanelDebounced(isPlaybackHealthy ? 180 : undefined);
                            }
                        } else {
                            renderItems();
                            updatePreviewPanel();
                        }
                    }
                } else if (activeCol === 'info') {
                    if (infoFocusZone === 'chips') {
                        if (quickActionButtons.length > 0) {
                            infoFocusZone = 'actions';
                            infoActionIdx = quickActionButtons.length - 1;
                            updateInfoActionsFocus();
                        }
                    } else if (infoFocusZone === 'desc') {
                        var descUpRes = stepVerticalElementScroll(previewDescEl, -96);
                        syncPreviewDescScrollState(false);
                        if (!descUpRes.scrolled && discoveryChipButtons.length > 0) {
                            infoFocusZone = 'chips';
                            infoChipIdx = 0;
                            updateInfoActionsFocus();
                        }
                    } else if (quickActionButtons.length > 0) {
                        if (infoActionIdx <= 1 && canElementScrollVertically(previewDescEl)) {
                            infoFocusZone = 'desc';
                            updateInfoActionsFocus();
                        } else if (infoActionIdx <= 1 && discoveryChipButtons.length > 0) {
                            infoFocusZone = 'chips';
                            infoChipIdx = 0;
                            updateInfoActionsFocus();
                        } else if (infoActionIdx === 0) {
                            infoActionIdx = quickActionButtons.length - 1;
                            updateInfoActionsFocus();
                        } else if (infoActionIdx === 1) {
                            infoActionIdx = 0;
                            updateInfoActionsFocus();
                        } else if (infoActionIdx === quickActionButtons.length - 1 && quickActionButtons[infoActionIdx].group === 'toggle_more') {
                            infoActionIdx = Math.max(0, infoActionIdx - 1);
                            updateInfoActionsFocus();
                        } else {
                            infoActionIdx = Math.max(0, infoActionIdx - 2);
                            updateInfoActionsFocus();
                        }
                    }
                }
            } else if (isDown) {
                if (activeCol === 'modes') {
                    modeIdx = (modeIdx + 1) % modes.length;
                    renderModes();
                } else if (activeCol === 'cats' && currentCats.length > 0) {
                    if (catsHeaderBtnFocused) {
                        catsHeaderBtnFocused = false;
                        catIdx = 0;
                        updateColumnFocusClasses();
                        renderCats();
                    } else {
                        catIdx = (catIdx + 1) % currentCats.length;
                        if (isFastNavigating || isPlaybackHealthy) {
                            scheduleCoalescedNavRender(false, true);
                        } else {
                            renderCats();
                        }
                        scheduleCategoryPreview();
                    }
                } else if (activeCol === 'items' && currentItems.length > 0) {
                    if (itemsHeaderBtnFocused) {
                        itemsHeaderBtnFocused = false;
                        updateColumnFocusClasses();
                        renderItems();
                    } else {
                        var nowDownMs = Date.now();
                        var isFastRepeatDown = isFastNavigating || isPlaybackHealthy || (nowDownMs - lastKeyRepeatTime) < 110;
                        lastKeyRepeatTime = nowDownMs;
                        var inGridDown = isPosterGridNavActive();
                        var gridColsDown = (typeof getPosterGridCols === 'function') ? getPosterGridCols() : 4;
                        if (inGridDown) {
                            itemIdx = Math.min(currentItems.length - 1, itemIdx + gridColsDown);
                            markFastNavActivity();
                        } else {
                            itemIdx = Math.min(currentItems.length - 1, itemIdx + 1);
                        }
                        if (isFastRepeatDown || inGridDown) {
                            scheduleCoalescedNavRender(true, false);
                            if (!inGridDown) {
                                schedulePreviewPanelDebounced(isPlaybackHealthy ? 180 : undefined);
                            }
                        } else {
                            renderItems();
                            updatePreviewPanel();
                        }
                        loadMoreCatalogIfNeeded();
                    }
                } else if (activeCol === 'info') {
                    if (infoFocusZone === 'chips') {
                        if (canElementScrollVertically(previewDescEl)) {
                            infoFocusZone = 'desc';
                        } else if (quickActionButtons.length > 0) {
                            infoFocusZone = 'actions';
                            infoActionIdx = 0;
                        }
                        updateInfoActionsFocus();
                    } else if (infoFocusZone === 'desc') {
                        var descDownRes = stepVerticalElementScroll(previewDescEl, 96);
                        syncPreviewDescScrollState(false);
                        if (!descDownRes.scrolled && descDownRes.atBottom && quickActionButtons.length > 0) {
                            infoFocusZone = 'actions';
                            infoActionIdx = 0;
                            updateInfoActionsFocus();
                        }
                    } else if (quickActionButtons.length > 0) {
                        if (infoActionIdx === quickActionButtons.length - 1) {
                            if (discoveryChipButtons.length > 0) {
                                infoFocusZone = 'chips';
                                infoChipIdx = 0;
                                updateInfoActionsFocus();
                            } else if (canElementScrollVertically(previewDescEl)) {
                                infoFocusZone = 'desc';
                                updateInfoActionsFocus();
                            } else {
                                infoActionIdx = 0;
                                updateInfoActionsFocus();
                            }
                        } else if (infoActionIdx + 1 < quickActionButtons.length && quickActionButtons[infoActionIdx + 1].fullSpan) {
                            infoActionIdx = infoActionIdx + 1;
                            updateInfoActionsFocus();
                        } else {
                            infoActionIdx = Math.min(quickActionButtons.length - 1, infoActionIdx + 2);
                            updateInfoActionsFocus();
                        }
                    }
                }
            } else if (isChUp && activeCol === 'info' && canElementScrollVertically(previewDescEl)) {
                infoFocusZone = 'desc';
                stepVerticalElementScroll(previewDescEl, -140);
                updateInfoActionsFocus();
            } else if (isChDown && activeCol === 'info' && canElementScrollVertically(previewDescEl)) {
                infoFocusZone = 'desc';
                stepVerticalElementScroll(previewDescEl, 140);
                updateInfoActionsFocus();
            } else if (isChUp && activeCol === 'items' && currentItems.length > 0) {
                var inGridChUp = isPosterGridNavActive();
                var gridColsChUp = (typeof getPosterGridCols === 'function') ? getPosterGridCols() : 4;
                var pageStepUp = inGridChUp ? (gridColsChUp * 2) : 10;
                itemIdx = Math.max(0, itemIdx - pageStepUp);
                markFastNavActivity();
                scheduleCoalescedNavRender(true, false);
                if (!inGridChUp) {
                    schedulePreviewPanelDebounced();
                }
            } else if (isChDown && activeCol === 'items' && currentItems.length > 0) {
                var inGridChDown = isPosterGridNavActive();
                var gridColsChDown = (typeof getPosterGridCols === 'function') ? getPosterGridCols() : 4;
                var pageStepDown = inGridChDown ? (gridColsChDown * 2) : 10;
                itemIdx = Math.min(currentItems.length - 1, itemIdx + pageStepDown);
                markFastNavActivity();
                scheduleCoalescedNavRender(true, false);
                if (!inGridChDown) {
                    schedulePreviewPanelDebounced();
                }
                loadMoreCatalogIfNeeded();
            } else if (isEnter) {
                if (activeCol === 'modes') {
                    switchMode(modeIdx);
                    if (modes[modeIdx] && isContentModeId(modes[modeIdx].id)) {
                        activeCol = 'cats';
                        updateColumnFocusClasses();
                    }
                } else if (activeCol === 'cats') {
                    if (catsHeaderBtnFocused) {
                        catsHeaderBtnFocused = false;
                        updateColumnFocusClasses();
                        if (typeof openCatPrefixFilterModal === 'function') {
                            openCatPrefixFilterModal();
                        }
                        return;
                    }
                    if (catHoverTimer) {
                        clearTimeout(catHoverTimer);
                        catHoverTimer = null;
                    }
                    activeCol = 'items';
                    updateColumnFocusClasses();
                    selectCategory(catIdx, false, true);
                } else if (activeCol === 'items') {
                    if (itemsHeaderBtnFocused) {
                        itemsHeaderBtnFocused = false;
                        if (typeof toggleVodGridListView === 'function') {
                            toggleVodGridListView();
                        }
                        return;
                    }
                    activateCurrentItemSelection();
                } else if (activeCol === 'info') {
                    if (infoFocusZone === 'chips' && discoveryChipButtons[infoChipIdx]) {
                        var activeChipBtn = discoveryChipButtons[infoChipIdx];
                        applyMetadataDiscoveryFilter(activeChipBtn.getAttribute('data-disc-type'), activeChipBtn.getAttribute('data-disc-query'));
                    } else if (infoFocusZone === 'desc') {
                        var enterDescRes = stepVerticalElementScroll(previewDescEl, 120);
                        syncPreviewDescScrollState(false);
                        if (!enterDescRes.scrolled && enterDescRes.atBottom && quickActionButtons.length > 0) {
                            infoFocusZone = 'actions';
                            infoActionIdx = 0;
                            updateInfoActionsFocus();
                        }
                    } else if (quickActionButtons[infoActionIdx]) {
                        quickActionButtons[infoActionIdx].fn();
                    }
                }
            } else if (isBack) {
                if (activeCol === 'info') {
                    if ((infoFocusZone === 'desc' || infoFocusZone === 'chips') && quickActionButtons.length > 0) {
                        infoFocusZone = 'actions';
                        updateInfoActionsFocus();
                    } else {
                        infoFocusZone = 'actions';
                        activeCol = 'items';
                        updateColumnFocusClasses();
                    }
                    return;
                }
                if (activeCol === 'cats' && catsHeaderBtnFocused) {
                    catsHeaderBtnFocused = false;
                    updateColumnFocusClasses();
                    return;
                }
                if (activeCol === 'items' && itemsHeaderBtnFocused) {
                    itemsHeaderBtnFocused = false;
                    updateColumnFocusClasses();
                    return;
                }
                if (activeCol === 'items' && activeDiscoveryFilter) {
                    clearMetadataDiscoveryFilter(false);
                    return;
                }
                if (activeCol === 'items' && stepOutSeries()) {
                    return;
                }
                openExitModal();
            }
        });
    }

    function getVisibleExitModalButtons() {
        var btns = [];
        if (btnExitConfirmEl) {
            btns.push(btnExitConfirmEl);
        }
        if (btnExitFullscreenEl && btnExitFullscreenEl.style.display !== 'none') {
            btns.push(btnExitFullscreenEl);
        }
        if (btnExitCancelEl) {
            btns.push(btnExitCancelEl);
        }
        return btns;
    }

    function updateExitModalFocus() {
        var btns = getVisibleExitModalButtons();
        if (btns.length === 0) {
            return;
        }
        if (exitModalFocusIdx < 0 || exitModalFocusIdx >= btns.length) {
            exitModalFocusIdx = 0;
        }
        var allExitBtns = [btnExitConfirmEl, btnExitFullscreenEl, btnExitCancelEl];
        for (var a = 0; a < allExitBtns.length; a++) {
            if (allExitBtns[a]) {
                allExitBtns[a].classList.remove('focused');
            }
        }
        if (btns[exitModalFocusIdx]) {
            btns[exitModalFocusIdx].classList.add('focused');
        }
    }

    function isPlaybackActiveForExitModal(stateOverride) {
        var st = stateOverride || {
            item: currentPlayingItem,
            hasError: hasActivePlaybackError,
            healthy: isPlaybackHealthy,
            backend: activePlaybackBackend,
            buffering: Boolean(bufferingWatchdogTimer)
        };
        if (!st || !st.item || st.hasError) {
            return false;
        }
        return Boolean(st.healthy || (st.backend && st.backend !== 'none') || st.buffering);
    }

    function openExitModal() {
        if (exitConfirmTimeout) {
            clearTimeout(exitConfirmTimeout);
            exitConfirmTimeout = null;
        }
        exitConfirmPending = false;
        if (!exitModalEl) {
            performCleanAppExit();
            return;
        }
        exitModalOpen = true;
        exitModalFocusIdx = 0;
        var hasPlaying = isPlaybackActiveForExitModal();
        if (btnExitFullscreenEl) {
            btnExitFullscreenEl.style.display = hasPlaying ? '' : 'none';
        }
        if (exitModalMsgEl) {
            if (hasPlaying && currentPlayingItem && currentPlayingItem.name) {
                exitModalMsgEl.textContent = 'Currently playing "' + currentPlayingItem.name + '". Exiting will stop playback and close all background streams.';
            } else {
                exitModalMsgEl.textContent = 'Stop playback, close active streams, and exit VortixTV cleanly.';
            }
        }
        exitModalEl.classList.add('visible');
        updateExitModalFocus();
        updateContextualHelpBar();
    }

    function closeExitModal(skipRestoreMode) {
        exitModalOpen = false;
        if (exitModalEl) {
            exitModalEl.classList.remove('visible');
        }
        if (!skipRestoreMode && modes[modeIdx] && modes[modeIdx].id === 'exit') {
            modeIdx = lastContentModeIdx || getModeIndexById('live');
            renderModes();
        }
        updateContextualHelpBar();
    }

    function activateFocusedExitModalButton() {
        var btns = getVisibleExitModalButtons();
        var activeBtn = btns[exitModalFocusIdx];
        if (!activeBtn) {
            closeExitModal();
            return;
        }
        if (activeBtn === btnExitConfirmEl) {
            performCleanAppExit();
        } else if (activeBtn === btnExitFullscreenEl) {
            closeExitModal();
            if (currentPlayingItem) {
                setOverlayVisible(false);
            }
        } else {
            closeExitModal();
        }
    }

    function performCleanAppExit() {
        if (isAppExiting) {
            return;
        }
        isAppExiting = true;
        closeExitModal(true);
        if (exitConfirmTimeout) {
            clearTimeout(exitConfirmTimeout);
            exitConfirmTimeout = null;
        }
        exitConfirmPending = false;

        // 1. Persist VOD resume position before tearing down playback
        try {
            if (isPlayingVod && currentPlayingItem && currentPlayingItem.id && vodCurrentMs > 15000 && vodDurationMs > 0) {
                saveResumeTime(currentPlayingItem.id, vodCurrentMs / 1000, vodDurationMs / 1000, true);
            }
            if (typeof flushPendingVodResumeStorage === 'function') {
                flushPendingVodResumeStorage();
            }
        } catch (eExitRes) {}

        // 2. Invalidate pending playback sessions & stop AVPlay / Shaka + screensaver lock
        playSessionId++;
        currentPlayingItem = null;
        isPlayingVod = false;
        isPlayingCatchup = false;
        isPaused = false;
        try {
            stopPlayback();
        } catch (eExitStop) {}

        // 3. Abort in-flight catalog / EPG / XMLTV requests & background timers
        try {
            if (api && typeof api.abortAllCatalogRequests === 'function') {
                api.abortAllCatalogRequests();
            }
            if (api && typeof api.abortShortEpg === 'function') {
                api.abortShortEpg();
            }
        } catch (eExitAbort) {}
        var timersToClear = [
            sleepTimerInterval, reminderCheckTimer, xmltvAutoRefreshTimer, playlistAutoUpdateTimer, lanSetupPollTimer,
            ramBudgetTimer, clockIntervalTimer, recordingPollTimer,
            api && api.watchdogTimer ? api.watchdogTimer : null,
            previewDebounceTimer, previewEpgTimeout, miniZapEpgDebounceTimer,
            epgGridFetchDebounceTimer, epgStepDebounceTimer, catHoverTimer,
            fastNavIdleTimer, deferredImgFlushTimer, backupSyncTimer, posterLoadTimer, searchDebounce,
            serviceBannerAutoHideTimer, proxyRecoveryTimer, playbackRetryTimer,
            avplayOpenDeferTimer, avplayDeferredCloseTimer, avplayPostPlaySyncTimer,
            avplayDisplayRectSyncTimer, avplayRectReopenTimer, healthyHistoryPersistTimer, shakaDecodeRecoveryTimer
        ];
        for (var ti = 0; ti < timersToClear.length; ti++) {
            if (timersToClear[ti]) {
                try { clearInterval(timersToClear[ti]); } catch (eClI) {}
                try { clearTimeout(timersToClear[ti]); } catch (eClT) {}
            }
        }
        sleepTimerInterval = null;
        reminderCheckTimer = null;
        xmltvAutoRefreshTimer = null;
        playlistAutoUpdateTimer = null;
        lanSetupPollTimer = null;
        ramBudgetTimer = null;
        clockIntervalTimer = null;
        recordingPollTimer = null;
        if (api) {
            api.watchdogTimer = null;
        }
        previewDebounceTimer = null;
        previewEpgTimeout = null;
        miniZapEpgDebounceTimer = null;
        epgGridFetchDebounceTimer = null;
        epgStepDebounceTimer = null;
        catHoverTimer = null;
        fastNavIdleTimer = null;
        deferredImgFlushTimer = null;
        backupSyncTimer = null;
        posterLoadTimer = null;
        searchDebounce = null;
        serviceBannerAutoHideTimer = null;
        proxyRecoveryTimer = null;
        playbackRetryTimer = null;
        playbackRetrySessionId = -1;
        avplayOpenDeferTimer = null;
        avplayDeferredCloseTimer = null;
        avplayPostPlaySyncTimer = null;
        avplayDisplayRectSyncTimer = null;
        avplayRectReopenTimer = null;
        avplayRectReopenInFlight = false;
        shakaDecodeRecoveryTimer = null;

        // 4. Notify local Tizen background proxy to abort upstream streams & free sockets
        var resetUrl = (api && api.proxyUrl ? api.proxyUrl : PROXY_URL) + '/reset_session?exit=1';
        var finishExit = function() {
            try {
                if (typeof tizen !== 'undefined' && tizen.application && typeof tizen.application.getCurrentApplication === 'function') {
                    tizen.application.getCurrentApplication().exit();
                    return;
                }
            } catch (eTzExit) {}
            isAppExiting = false;
            setOverlayVisible(true);
            renderItems();
            updatePreviewPanel();
            showToast('Playback stopped & session cleared — Ready to close');
        };
        var sentBeacon = false;
        try {
            if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
                sentBeacon = Boolean(navigator.sendBeacon(resetUrl, ''));
            }
        } catch (eBeac) {}
        if (sentBeacon) {
            setTimeout(finishExit, 60);
            return;
        }
        var exitDone = false;
        var exitGuardTimer = setTimeout(function() {
            if (!exitDone) {
                exitDone = true;
                finishExit();
            }
        }, 180);
        try {
            proxyFetch(resetUrl, { method: 'POST' }).then(function() {
                if (!exitDone) {
                    exitDone = true;
                    clearTimeout(exitGuardTimer);
                    finishExit();
                }
            }).catch(function() {
                if (!exitDone) {
                    exitDone = true;
                    clearTimeout(exitGuardTimer);
                    finishExit();
                }
            });
        } catch (eExitFetch) {
            if (!exitDone) {
                exitDone = true;
                clearTimeout(exitGuardTimer);
                finishExit();
            }
        }
    }

    if (btnExitConfirmEl) {
        btnExitConfirmEl.onclick = function(ev) {
            ev.stopPropagation();
            performCleanAppExit();
        };
    }
    if (btnExitFullscreenEl) {
        btnExitFullscreenEl.onclick = function(ev) {
            ev.stopPropagation();
            closeExitModal();
            if (currentPlayingItem) {
                setOverlayVisible(false);
            }
        };
    }
    if (btnExitCancelEl) {
        btnExitCancelEl.onclick = function(ev) {
            ev.stopPropagation();
            closeExitModal();
        };
    }

    function registerLifecycleHandlers() {
        document.addEventListener('visibilitychange', function() {
            try {
                if (activePlaybackBackend === 'shaka' && shakaVideoEl) {
                    if (document.hidden) {
                        clearBufferingWatchdog();
                        if (isPlayingVod && currentPlayingItem && currentPlayingItem.id && vodCurrentMs > 15000 && vodDurationMs > 0) {
                            saveResumeTime(currentPlayingItem.id, vodCurrentMs / 1000, vodDurationMs / 1000);
                        }
                        if (!shakaVideoEl.paused) {
                            shakaVideoEl.pause();
                        }
                    } else {
                        wakeLocalService({ silent: true }).then(function() {
                            if (api && typeof api.refreshStaleXmltvIfNeeded === 'function') {
                                api.refreshStaleXmltvIfNeeded(false);
                            }
                            if (!currentPlayingItem || activePlaybackBackend !== 'shaka' || !shakaVideoEl) {
                                return;
                            }
                            if (!shakaUserPaused && shakaVideoEl.paused) {
                                var rPlay = shakaVideoEl.play();
                                if (rPlay && typeof rPlay.catch === 'function') { rPlay.catch(function() {}); }
                            }
                        });
                    }
                    return;
                }
                if (typeof webapis === 'undefined' || !webapis.avplay) {
                    if (!document.hidden && api && typeof api.refreshStaleXmltvIfNeeded === 'function') {
                        wakeLocalService({ silent: true }).then(function() {
                            api.refreshStaleXmltvIfNeeded(false);
                        });
                    }
                    return;
                }
                if (document.hidden) {
                    clearBufferingWatchdog();
                    if (isPlayingVod && currentPlayingItem && currentPlayingItem.id && vodCurrentMs > 15000 && vodDurationMs > 0) {
                        saveResumeTime(currentPlayingItem.id, vodCurrentMs / 1000, vodDurationMs / 1000);
                    }
                    var avState = '';
                    try {
                        avState = webapis.avplay.getState();
                    } catch (exState) {}
                    if (avState && avState !== 'NONE' && avState !== 'IDLE') {
                        webapis.avplay.suspend();
                    }
                } else {
                    wakeLocalService({ silent: true }).then(function() {
                        if (api && typeof api.refreshStaleXmltvIfNeeded === 'function') {
                            api.refreshStaleXmltvIfNeeded(false);
                        }
                        if (!currentPlayingItem) {
                            return;
                        }
                        if (!isPlayingVod && !isPlayingCatchup) {
                            playItem(currentPlayingItem);
                            return;
                        }
                        try {
                            webapis.avplay.restore();
                        } catch (exRestore) {
                            playItem(currentPlayingItem);
                        }
                    });
                }
            } catch (ex) {}
        });
    }
    function cycleCurrentSortMode() {
        var curModeId = getActiveContentModeId();
        var sorts = getAvailableSortModesForMode(curModeId);
        var curPos = sorts.indexOf(currentSort);
        currentSort = sorts[(curPos + 1) % sorts.length];
        showToast('⇅ Sort: ' + formatSortModeLabel(currentSort));
        var curCat = currentCats[catIdx];
        var shouldReloadCatalog = (curModeId === 'vod' || curModeId === 'series') &&
            seriesStack.length === 0 &&
            curCat && curCat.id !== 'cont' && curCat.id !== 'fav' && curCat.id !== 'rec';
        if (shouldReloadCatalog) {
            applyColumnFilters();
            selectCategory(catIdx, true);
        } else {
            applyColumnFilters();
            renderUI();
        }
    }
    function refreshUiAfterXmltvUpdate() {
        if (currentPlayingItem && !isPlayingVod && !isPlayingCatchup) {
            var curEpg = (typeof getCachedOrXmltvShortEpgSync === 'function') ? getCachedOrXmltvShortEpgSync(currentPlayingItem) : null;
            if (curEpg && curEpg.length > 0) {
                var parsedCur = parseShortEpgNowNext(curEpg);
                if (epgNow && parsedCur.now && parsedCur.now !== 'No EPG Available') {
                    epgNow.textContent = parsedCur.now;
                }
                if (epgNext && parsedCur.next) {
                    epgNext.textContent = parsedCur.next;
                }
                updateOsdEpgProgressBar();
            }
        }
        if (uiVisible && getActiveContentModeId() === 'live') {
            if (itemsListEl) {
                itemsListEl._forceRebuild = true;
            }
            renderItems();
            updatePreviewPanel();
        }
        if (miniZapOpen && miniZapListEl) {
            miniZapListEl._forceRebuild = true;
            renderMiniZapList();
        }
        if (searchOpen && searchInput && searchInput.value.trim()) {
            performSearch(searchInput.value, { force: true });
        }
    }
    function startXmltvAutoRefreshLoop() {
        if (xmltvAutoRefreshTimer) {
            clearInterval(xmltvAutoRefreshTimer);
            xmltvAutoRefreshTimer = null;
        }
        xmltvAutoRefreshTimer = setInterval(function() {
            if (api && typeof api.refreshStaleXmltvIfNeeded === 'function') {
                api.refreshStaleXmltvIfNeeded(false);
            }
        }, XMLTV_CHECK_INTERVAL_MS);
    }
    function runBackgroundPlaylistAutoUpdateIfDue() {
        if (typeof document !== 'undefined' && document.hidden) {
            return;
        }
        if (settingsOpen || profilePickerOpen || liveCatalogLoading || !api) {
            return;
        }
        var intervalMs = getPlaylistAutoUpdateIntervalMs(playlistAutoUpdatePref);
        if (intervalMs <= 0) {
            return;
        }
        var prof = getActiveProfile();
        if (!prof || !prof.id) {
            return;
        }
        var reqProfId = prof.id;
        var pType = api.getProviderType();
        if (pType === 'm3u') {
            var m3uUrl = String(prof.m3uUrl || localStorage.getItem('cfg_m3u_url') || '').trim();
            var isLocalM3u = (!m3uUrl || m3uUrl.indexOf('local://') === 0);
            if (!isM3uPlaylistUpdateDue(reqProfId, playlistAutoUpdatePref, isLocalM3u)) {
                return;
            }
            api.ensureM3uCatalogLoaded(true).then(function(cat) {
                if (!cat || activeProfileId !== reqProfId) {
                    return;
                }
                if (Array.isArray(cat.liveGenres) && cat.liveGenres.length > 0) {
                    liveGenres = api.getOrderedGenres(cat.liveGenres);
                }
                if (Array.isArray(cat.liveChannels)) {
                    allChannels = cat.liveChannels;
                    allChannelsFullLoaded = true;
                }
                vodCats = [];
                seriesCats = [];
                loadedCatSignature = '';
                rebuildGenreChannelCounts();
                if (getActiveContentModeId() === 'live') {
                    rawCats = liveGenres;
                    applyColumnFilters();
                    catIdx = Math.min(catIdx, Math.max(0, currentCats.length - 1));
                    if (catsListEl) { catsListEl._forceRebuild = true; }
                    if (itemsListEl) { itemsListEl._forceRebuild = true; }
                    if (uiVisible) {
                        renderCats();
                        selectCategory(catIdx, true);
                    }
                }
                var totalUpdated = (cat.liveChannels ? cat.liveChannels.length : 0) +
                    (cat.vodItems ? cat.vodItems.length : 0) +
                    (cat.seriesItems ? cat.seriesItems.length : 0);
                showToast('📋 Playlist auto-updated (' + totalUpdated + ' items)');
            }).catch(function() {});
        } else {
            var lastPortalTs = Number(localStorage.getItem('m3u_raw_ts_' + reqProfId) || 0);
            if (lastPortalTs && (Date.now() - lastPortalTs) < intervalMs) {
                return;
            }
            if (typeof api.refreshLiveInBackground === 'function') {
                api.refreshLiveInBackground().then(function(fresh) {
                    if (!fresh || activeProfileId !== reqProfId) {
                        return;
                    }
                    safeSetStorage('m3u_raw_ts_' + reqProfId, String(Date.now()));
                    if (Array.isArray(fresh.genres) && fresh.genres.length > 3) {
                        liveGenres = fresh.genres;
                        if (Array.isArray(fresh.channels) && fresh.channels.length > 0) {
                            allChannels = fresh.channels;
                            allChannelsFullLoaded = true;
                        }
                        rebuildGenreChannelCounts();
                        if (uiVisible && getActiveContentModeId() === 'live') {
                            rawCats = liveGenres;
                            applyColumnFilters();
                            if (catsListEl) { catsListEl._forceRebuild = true; }
                            renderCats();
                        }
                        showToast('📋 Channels & events auto-updated');
                    }
                }).catch(function() {});
            }
        }
    }
    function startPlaylistAutoUpdateLoop() {
        if (playlistAutoUpdateTimer) {
            clearInterval(playlistAutoUpdateTimer);
            playlistAutoUpdateTimer = null;
        }
        var intervalMs = getPlaylistAutoUpdateIntervalMs(playlistAutoUpdatePref);
        if (intervalMs <= 0) {
            return;
        }
        playlistAutoUpdateTimer = setInterval(runBackgroundPlaylistAutoUpdateIfDue, 15 * 60 * 1000);
    }
    function updateClock() {
        if (!clockDisplayEl) {
            return;
        }
        clockDisplayEl.textContent = (typeof formatDisplayClockHM === 'function') ? formatDisplayClockHM(new Date()) : '';
    }
    function initApp() {
        if (typeof window !== 'undefined' && window.VortixI18n && typeof window.VortixI18n.initFromStorage === 'function') {
            window.VortixI18n.initFromStorage();
        }
        discoverHardwareTvLanIp();
        loadProfiles();
        restoreSavedExternalSubtitle();
        applyTheme(localStorage.getItem('cfg_theme') || 'blue');
        applyUiFontSize(localStorage.getItem('cfg_ui_font_size') || 'large');
        applyUiStyleMode(localStorage.getItem('cfg_ui_style') || 'classic');
        applyUiEffectsMode(localStorage.getItem('cfg_ui_effects') || 'full');
        var savedDefAspect = localStorage.getItem('cfg_default_aspect');
        if (savedDefAspect) {
            currentAspect = savedDefAspect;
            if (typeof applyCurrentAspectRatioToPlayers === 'function') { applyCurrentAspectRatioToPlayers(); }
        }
        if (typeof defaultSleepTimerMinPref === 'number' && defaultSleepTimerMinPref > 0 && typeof setSleepTimerMinutes === 'function') {
            setSleepTimerMinutes(defaultSleepTimerMinPref, true);
        }
        if (shakaVideoEl && typeof applyAudioNightModeToVideo === 'function') {
            shakaVideoEl.addEventListener('play', function() {
                if (audioNightModePref && audioNightModePref !== 'off') {
                    applyAudioNightModeToVideo(shakaVideoEl, audioNightModePref);
                }
                if (typeof syncSecondaryDualSubtitleTrack === 'function') {
                    syncSecondaryDualSubtitleTrack();
                }
                if (typeof applyCurrentAspectRatioToPlayers === 'function') {
                    applyCurrentAspectRatioToPlayers();
                }
            });
            shakaVideoEl.addEventListener('loadedmetadata', function() {
                if (typeof applyCurrentAspectRatioToPlayers === 'function') {
                    applyCurrentAspectRatioToPlayers();
                }
            });
            shakaVideoEl.addEventListener('resize', function() {
                if (typeof applyCurrentAspectRatioToPlayers === 'function') {
                    applyCurrentAspectRatioToPlayers();
                }
            });
        }
        renderLanguagePickerGrid(false);
        updateClock();
        if (clockIntervalTimer) {
            clearInterval(clockIntervalTimer);
        }
        clockIntervalTimer = setInterval(updateClock, 15000);
        updateReminderBadge();
        if (reminderCheckTimer) {
            clearInterval(reminderCheckTimer);
        }
        reminderCheckTimer = setInterval(checkScheduledReminders, 15000);
        startXmltvAutoRefreshLoop();
        startPlaylistAutoUpdateLoop();
        if (typeof startWatchlistRulesAutoEvalLoop === 'function') {
            startWatchlistRulesAutoEvalLoop();
        }
        if (typeof checkBackupReminderOnStartup === 'function') {
            setTimeout(checkBackupReminderOnStartup, 4500);
        }
        setupKeyListeners();
        setupMouseListeners();
        registerLifecycleHandlers();
        renderUI();
        // Expose v2.2.7+ Simulator hooks on window for automated & interactive testing
        window.__tizenDashDrmHelpers = {
            splitM3uPipeHeaders: splitM3uPipeHeaders,
            formatDisplayClockHM: formatDisplayClockHM,
            getEffectiveXmltvRefreshMs: getEffectiveXmltvRefreshMs,
            isAutoPlayNextEpisodeEnabled: isAutoPlayNextEpisodeEnabled,
            getNextEpisodeCountdownSec: getNextEpisodeCountdownSec,
            getAudioNightModeCompressorConfig: getAudioNightModeCompressorConfig,
            computeAppCacheStorageStats: computeAppCacheStorageStats,
            clearEpgAndPosterCache: clearEpgAndPosterCache,
            isBackupReminderOverdue: isBackupReminderOverdue,
            formatBackupReminderStatusText: formatBackupReminderStatusText,
            refreshCacheAndBackupStatusUi: refreshCacheAndBackupStatusUi,
            setSleepTimerMinutes: setSleepTimerMinutes,
            parseKodiLicenseKeySpec: parseKodiLicenseKeySpec,
            extractAuthQueryFromHeaders: extractAuthQueryFromHeaders,
            extractAuthQueryFromUrl: extractAuthQueryFromUrl,
            mergeAuthQueryStrings: mergeAuthQueryStrings,
            isLikelyDvrLiveStream: isLikelyDvrLiveStream,
            shouldFallbackAvPlayHlsToShaka: shouldFallbackAvPlayHlsToShaka,
            shouldFallbackShakaHlsToAvPlay: shouldFallbackShakaHlsToAvPlay,
            resolveHlsFallbackAction: resolveHlsFallbackAction,
            applySessionHlsEnginePref: applySessionHlsEnginePref,
            getHlsEnginePref: getHlsEnginePref,
            setHlsEnginePref: setHlsEnginePref,
            resetHlsEnginePrefs: resetHlsEnginePrefs,
            withAuthQuery: withAuthQuery,
            parseM3uPlaylistCatalog: parseM3uPlaylistCatalog,
            normalizeClearKeyLicenseJson: normalizeClearKeyLicenseJson,
            extractClearKeyMapFromLicenseText: extractClearKeyMapFromLicenseText,
            prefetchClearKeyLicenseForItem: prefetchClearKeyLicenseForItem,
            isDashOrShakaDrmStream: isDashOrShakaDrmStream,
            buildShakaDrmConfiguration: buildShakaDrmConfiguration,
            unwrapDashProxyUrl: unwrapDashProxyUrl,
            isTransientShakaBlip: isTransientShakaBlip,
            computeSafeAbrCeiling: computeSafeAbrCeiling,
            isDashPlaylistItem: isDashPlaylistItem,
            pickBestShakaVariantForHeight: pickBestShakaVariantForHeight,
            selectShakaVideoQuality: selectShakaVideoQuality,
            parseExternalSubtitleCues: parseExternalSubtitleCues,
            matchTrackIndexByLanguage: matchTrackIndexByLanguage,
            resolveEffectivePortalHeaders: resolveEffectivePortalHeaders,
            searchEpgCatalog: searchEpgCatalog,
            scoreSearchTextMatch: scoreSearchTextMatch,
            filterAndPaginateLocalList: filterAndPaginateLocalList,
            compareItemsByRating: compareItemsByRating,
            compareItemsByYear: compareItemsByYear,
            getAvailableSortModesForMode: getAvailableSortModesForMode,
            formatSortModeLabel: formatSortModeLabel,
            filterColumnEntries: filterColumnEntries,
            applyRestoredBackupData: applyRestoredBackupData,
            detectLegacyTizenOs4: detectLegacyTizenOs4,
            resolveLocalServiceId: resolveLocalServiceId,
            isLikely4kContent: isLikely4kContent,
            computeShakaMemorySafeBufferConfig: computeShakaMemorySafeBufferConfig,
            computeBigramDiceSimilarity: computeBigramDiceSimilarity,
            findFuzzyXmltvChannelMatch: findFuzzyXmltvChannelMatch,
            extractChannelDedupInfo: extractChannelDedupInfo,
            mergeDuplicateQualityChannels: mergeDuplicateQualityChannels,
            buildPortableSyncCode: buildPortableSyncCode,
            parsePortableSyncCode: parsePortableSyncCode,
            evaluateEpgWatchlistRules: evaluateEpgWatchlistRules,
            getAspectRatioDisplayLabel: getAspectRatioDisplayLabel,
            cleanTitleForOnlineSearch: cleanTitleForOnlineSearch,
            normalizeLiveStreamFormatPref: normalizeLiveStreamFormatPref,
            getPreferredLiveStreamFormat: getPreferredLiveStreamFormat,
            applyLiveStreamFormatPreference: applyLiveStreamFormatPreference,
            normalizeVodBufferSizePref: normalizeVodBufferSizePref,
            getPreferredVodBufferSize: getPreferredVodBufferSize,
            getVodBufferConfig: getVodBufferConfig,
            computeSubtitleBoxStyleClasses: computeSubtitleBoxStyleClasses,
            shouldShowResumePrompt: shouldShowResumePrompt,
            computeSkipIntroState: computeSkipIntroState,
            buildEpisodesDrawerModel: buildEpisodesDrawerModel,
            selectNextBackupStreamLink: selectNextBackupStreamLink,
            channelSupportsCatchup: channelSupportsCatchup,
            resolveLiveChannelRestartProgram: resolveLiveChannelRestartProgram,
            evaluateNetworkDiagnostics: evaluateNetworkDiagnostics,
            openResumePromptModal: openResumePromptModal,
            closeResumePromptModal: closeResumePromptModal,
            openEpisodesDrawer: openEpisodesDrawer,
            closeEpisodesDrawer: closeEpisodesDrawer,
            enterOsdControlFocus: enterOsdControlFocus,
            exitOsdControlFocus: exitOsdControlFocus,
            updateSkipIntroVisibility: updateSkipIntroVisibility,
            cycleSubtitleBg: cycleSubtitleBg,
            cycleSubtitlePos: cycleSubtitlePos,
            runNetworkSpeedDiagnostics: runNetworkSpeedDiagnostics,
            applyRecommendedDiagnosticBuffers: applyRecommendedDiagnosticBuffers,
            shouldAutoPlayNextEpisode: shouldAutoPlayNextEpisode,
            computeNextEpisodeCountdownPct: computeNextEpisodeCountdownPct,
            triggerNextEpisodePrompt: triggerNextEpisodePrompt,
            clearNextEpisodePrompt: clearNextEpisodePrompt,
            resolveSelectionIndexAfterLiveDedup: resolveSelectionIndexAfterLiveDedup,
            getPosterGridCols: getPosterGridCols,
            shouldStopPlaybackOnModeSwitch: shouldStopPlaybackOnModeSwitch,
            applySubtitleAppearance: applySubtitleAppearance
        };
        window.__tizenIptvApp = {
            version: '2.3.6',
            toggleStatsHud: toggleStatsHud,
            openSyncCodeModal: openSyncCodeModal,
            closeSyncCodeModal: closeSyncCodeModal,
            openDvrModal: openDvrModal,
            switchDvrModalTab: switchDvrModalTab,
            openChannelEditorModal: openChannelEditorModal,
            recallPreviousLiveChannel: recallPreviousLiveChannel,
            toggleAspectRatio: toggleAspectRatio,
            syncGuideMiniPipState: syncGuideMiniPipState,
            openProfilePickerModal: openProfilePickerModal,
            closeProfilePickerModal: closeProfilePickerModal,
            openTrailerModalForSelected: openTrailerModalForSelected,
            closeTrailerModal: closeTrailerModal,
            openSettings: openSettings,
            closeSettings: closeSettings,
            openExitModal: openExitModal,
            closeExitModal: closeExitModal,
            performCleanAppExit: performCleanAppExit,
            openSearch: openSearch,
            closeSearch: closeSearch,
            performSearch: performSearch,
            mergeGlobalSearchBuckets: mergeGlobalSearchBuckets,
            selectStalkerCandidateGenreIds: selectStalkerCandidateGenreIds,
            isPlaybackActiveForExitModal: isPlaybackActiveForExitModal,
            buildAlternateLiveFormatUrl: buildAlternateLiveFormatUrl,
            shouldKeepOsdPinned: shouldKeepOsdPinned,
            openFilterModal: openFilterModal,
            closeFilterModal: closeFilterModal,
            openMiniZapDrawer: openMiniZapDrawer,
            closeMiniZapDrawer: closeMiniZapDrawer,
            toggleMiniZapFavOnlyMode: toggleMiniZapFavOnlyMode,
            cycleActivePortalProfile: cycleActivePortalProfile,
            discoverHardwareTvLanIp: discoverHardwareTvLanIp,
            generateQrSvgVersion2: generateQrSvgVersion2,
            renderProfileAvatarSvg: renderProfileAvatarSvg,
            parseM3uPlaylistCatalog: parseM3uPlaylistCatalog,
            splitXmltvUrlList: splitXmltvUrlList,
            parseXmltvDateSec: parseXmltvDateSec,
            normalizeXmltvLookupKey: normalizeXmltvLookupKey,
            parseXmltvDocument: parseXmltvDocument,
            lookupXmltvChannelPrograms: lookupXmltvChannelPrograms,
            parseShortEpgNowNext: parseShortEpgNowNext,
            stepFullscreenLiveChannel: stepFullscreenLiveChannel,
            getPlaybackDebugState: function() {
                return {
                    uiVisible: uiVisible,
                    itemIdx: itemIdx,
                    pendingZapIdx: pendingZapIdx,
                    currentPlayingId: currentPlayingItem ? String(currentPlayingItem.id) : '',
                    currentPlayingName: currentPlayingItem ? String(currentPlayingItem.name) : '',
                    currentPlayingNum: currentPlayingItem ? currentPlayingItem.num : null
                };
            },
            isUiRtlActive: isUiRtlActive,
            resolveHorizontalUiDirections: resolveHorizontalUiDirections,
            canElementScrollVertically: canElementScrollVertically,
            stepVerticalElementScroll: stepVerticalElementScroll,
            isSessionSwitchedOrAbortError: isSessionSwitchedOrAbortError,
            getSynopsisScrollDebugState: getSynopsisScrollDebugState,
            probeItemTracksPrePlayback: probeItemTracksPrePlayback,
            openTracksModal: openTracksModal,
            resolveTracksModalTargetItem: resolveTracksModalTargetItem,
            getTracksModalDebugState: function() {
                return {
                    open: tracksModalOpen,
                    mode: tracksModalMode,
                    targetId: tracksModalTargetItem ? String(tracksModalTargetItem.id || '') : '',
                    idx: tracksModalIdx,
                    items: tracksModalItems.map(function(row) {
                        return {
                            kind: row.kind,
                            label: row.label,
                            sub: row.sub || '',
                            active: Boolean(row.active)
                        };
                    })
                };
            },
            triggerSimulatedRebufferBurst: function() {
                if (typeof webapis !== 'undefined' && webapis.avplay && webapis.avplay._listener && webapis.avplay._listener.onbufferingstart) {
                    webapis.avplay._listener.onbufferingstart();
                    webapis.avplay._listener.onbufferingstart();
                    webapis.avplay._listener.onbufferingstart();
                } else {
                    var nextMode = bufferModePref === 'fast' ? 'balanced' : 'stable';
                    bufferModePref = nextMode;
                    safeSetStorage('cfg_buffer_mode', nextMode);
                    if (selBufferModeEl) {
                        selBufferModeEl.value = nextMode;
                    }
                    showToast('⚡ Adaptive Buffer stepped up to ' + (nextMode === 'balanced' ? 'Balanced (2s)' : 'High Stability (4s)'));
                }
            },
            isDeferredFullCatalogCategory: isDeferredFullCatalogCategory,
            optimizePosterImageUrl: optimizePosterImageUrl,
            filterAndPaginateLocalList: filterAndPaginateLocalList,
            searchItemsInChunks: searchItemsInChunks,
            searchEpgCatalogInChunks: searchEpgCatalogInChunks,
            buildCatalogByCategoryIndex: buildCatalogByCategoryIndex,
            getProfileCatalogCacheSig: getProfileCatalogCacheSig,
            isCatalogCacheRecordFresh: isCatalogCacheRecordFresh,
            packXtreamVodItemsForIdb: packXtreamVodItemsForIdb,
            unpackXtreamVodRow: unpackXtreamVodRow,
            packXtreamSeriesItemsForIdb: packXtreamSeriesItemsForIdb,
            unpackXtreamSeriesRow: unpackXtreamSeriesRow,
            vortixIdbGet: vortixIdbGet,
            vortixIdbSet: vortixIdbSet,
            vortixIdbDeleteByPrefix: vortixIdbDeleteByPrefix,
            switchMode: switchMode,
            selectCategory: selectCategory,
            setCatalogTestState: function(cfg) {
                if (!cfg || typeof cfg !== 'object') {
                    return;
                }
                if (Array.isArray(cfg.vodCats)) { vodCats = cfg.vodCats; }
                if (Array.isArray(cfg.seriesCats)) { seriesCats = cfg.seriesCats; }
                if (Array.isArray(cfg.liveGenres)) { liveGenres = cfg.liveGenres; }
                if (Array.isArray(cfg.allChannels)) { allChannels = cfg.allChannels; }
                if (cfg.explicitVodAllLoaded) {
                    explicitlyLoadedDeferredSigs[String(activeProfileId || '') + ':vod:*'] = true;
                }
                if (cfg.explicitSeriesAllLoaded) {
                    explicitlyLoadedDeferredSigs[String(activeProfileId || '') + ':series:*'] = true;
                }
            },
            getCatalogNavState: function() {
                return {
                    modeId: getActiveContentModeId(),
                    modeIdx: modeIdx,
                    catIdx: catIdx,
                    modeSwitchSeq: modeSwitchSeq,
                    loadedCatSignature: loadedCatSignature,
                    vodLoading: vodLoading,
                    catCount: currentCats.length,
                    firstCatTitle: currentCats[0] ? currentCats[0].title : '',
                    itemCount: currentItems.length,
                    firstItemName: currentItems[0] ? currentItems[0].name : ''
                };
            },
            switchSettingsCategory: switchSettingsCategory,
            openKofiSupportModal: openKofiSupportModal,
            closeKofiSupportModal: closeKofiSupportModal,
            maybeShowOneTimeKofiPrompt: maybeShowOneTimeKofiPrompt,
            isKofiModalOpen: function() { return kofiModalOpen; },
            compareReleaseVersions: compareReleaseVersions,
            checkLatestGithubRelease: checkLatestGithubRelease,
            openReleaseNotifyModal: openReleaseNotifyModal,
            closeReleaseNotifyModal: closeReleaseNotifyModal,
            isReleaseNotifyModalOpen: function() { return releaseNotifyModalOpen; },
            getSettingsState: function() {
                return {
                    open: settingsOpen,
                    activeCol: activeCol,
                    zone: settingsFocusZone,
                    category: activeSettingsCat,
                    row: settingsRow,
                    col: settingsCol,
                    gridRows: settingsGrid.length
                };
            }
        };
        refreshSettingsVersionBadge();
        renderAboutKofiQr();
        setTimeout(function() {
            if (uiVisible) maybeShowOneTimeKofiPrompt();
        }, 1200);
        setTimeout(function() {
            if (uiVisible && !(typeof isHeavyBackgroundWorkDeferredNow === 'function' && isHeavyBackgroundWorkDeferredNow())) {
                checkLatestGithubRelease({ promptIfNew: true, manual: false });
            }
        }, 2400);
        var activeProf = getActiveProfile();
        if (!isProfileConfigured(activeProf)) {
            openSettings();
            wakeLocalService().then(function() {
                syncBackupToProxyNow();
                syncScheduledDvrList();
            });
            return;
        }
        startupModePref = getEffectiveStartupMode();
        var openPickerFirst = (startupModePref === 'profile_picker');
        if (openPickerFirst) {
            // Do NOT load channels on the Profile Picker screen!
            // Channels will load once when the user selects a profile.
            openProfilePickerModal();
            wakeLocalService().then(function() {
                syncBackupToProxyNow();
                syncScheduledDvrList();
            });
            return;
        }
        var liveModeIdx = getModeIndexById('live');
        var bootIntoHome = (startupModePref === 'home');
        var warmSnap = safeGetJson('stalker_live', null);
        var hasWarmLiveCacheForProfile = Boolean(warmSnap && warmSnap.profileId === activeProf.id && Array.isArray(warmSnap.genres) && warmSnap.genres.length > 0);
        var didInitialSwitchMode = false;
        if (bootIntoHome) {
            hasAutoResumedOnBoot = true;
            lastContentModeIdx = liveModeIdx;
            if (hasWarmLiveCacheForProfile) {
                liveGenres = warmSnap.genres || [];
                allChannels = warmSnap.channels || [];
                allChannelsFullLoaded = allChannels.length > 0;
                rebuildGenreChannelCounts();
            }
            if (typeof openHomeHub === 'function') {
                openHomeHub();
            }
        } else if (hasWarmLiveCacheForProfile) {
            didInitialSwitchMode = true;
            switchMode(liveModeIdx);
        }
        wakeLocalService().then(function() {
            syncBackupToProxyNow();
            syncScheduledDvrList();
            return api.boot();
        }).then(function() {
            var isLiveView = (modes[modeIdx] && modes[modeIdx].id === 'live') ||
                (modes[lastContentModeIdx] && modes[lastContentModeIdx].id === 'live');
            var isM3uAlreadyLoaded = Boolean(didInitialSwitchMode && api && api.m3uCatalogCache && api.m3uCatalogCache.profileId === activeProfileId);
            if (bootIntoHome && homeHubOpen) {
                var bootHomeProfId = activeProfileId;
                scheduleWarmPreloadVodAndSeries();
                if (liveGenres.length <= 3 && !liveCatalogLoading && !profilePickerOpen) {
                    liveCatalogLoading = true;
                    api.fetchLiveCatalog(false).then(function(cat) {
                        if (activeProfileId !== bootHomeProfId) {
                            return;
                        }
                        liveCatalogLoading = false;
                        if (cat && Array.isArray(cat.genres) && cat.genres.length > 3) {
                            liveGenres = cat.genres;
                        }
                        if (cat && Array.isArray(cat.channels) && cat.channels.length > 0) {
                            allChannels = cat.channels;
                            allChannelsFullLoaded = true;
                        }
                        if (typeof applyAllChannelOverridesToList === 'function') {
                            applyAllChannelOverridesToList(allChannels);
                        }
                        if (typeof saveProfileLiveCatalogSnapshot === 'function') {
                            saveProfileLiveCatalogSnapshot(bootHomeProfId, liveGenres, allChannels);
                        }
                        rebuildGenreChannelCounts();
                        if (homeHubOpen && typeof renderHomeHub === 'function') {
                            renderHomeHub();
                        } else if (!homeHubOpen && getActiveContentModeId() === 'live' && (!Array.isArray(rawCats) || rawCats.length <= 3) && liveGenres.length > 3) {
                            rawCats = liveGenres;
                            applyColumnFilters();
                            renderModes();
                            renderCats();
                            selectCategory(0, true);
                        }
                    }).catch(function() {
                        if (activeProfileId === bootHomeProfId) {
                            liveCatalogLoading = false;
                        }
                    });
                }
                return;
            }
            if (isLiveView && liveGenres.length <= 3 && !liveCatalogLoading && !profilePickerOpen && !isM3uAlreadyLoaded) {
                switchMode(liveModeIdx);
            }
        }).catch(function(err) {
            if (isSessionSwitchedOrAbortError(err)) {
                return;
            }
            showOSD('Connection Error', err.message);
            if (!settingsOpen && !profilePickerOpen && liveGenres.length <= 3 && allChannels.length === 0) {
                openSettings();
            }
        });
    }
