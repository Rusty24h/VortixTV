'use strict';
    var isRenderingProfileOptions = false;
    function renderProfileSelectOptions(force) {
        if (!selProfileEl) {
            return;
        }
        var currentChildCount = selProfileEl.children.length;
        if (!force && currentChildCount === profiles.length) {
            for (var c = 0; c < profiles.length; c++) {
                var optEl = selProfileEl.children[c];
                if (optEl) {
                    optEl.value = profiles[c].id;
                    optEl.textContent = formatProfileSelectLabel(profiles[c]);
                }
            }
            selProfileEl.selectedIndex = editingProfileIndex;
            return;
        }
        isRenderingProfileOptions = true;
        selProfileEl.innerHTML = '';
        for (var i = 0; i < profiles.length; i++) {
            var opt = document.createElement('option');
            opt.value = profiles[i].id;
            opt.textContent = formatProfileSelectLabel(profiles[i]);
            if (i === editingProfileIndex) {
                opt.selected = true;
            }
            selProfileEl.appendChild(opt);
        }
        selProfileEl.selectedIndex = editingProfileIndex;
        isRenderingProfileOptions = false;
    }
    function updateM3uFileStatusText(p) {
        if (!m3uFileStatusEl) {
            return;
        }
        var hasCachedRaw = Boolean(p && (m3uRawMemoryCache[p.id] || localStorage.getItem('m3u_raw_' + p.id)));
        if (p && p.m3uFileName && hasCachedRaw) {
            m3uFileStatusEl.textContent = 'Loaded: ' + p.m3uFileName;
        } else if (p && p.m3uFileName) {
            m3uFileStatusEl.textContent = p.m3uFileName;
        } else {
            m3uFileStatusEl.textContent = 'No local file loaded';
        }
    }
    function loadProfileIntoSettingsInputs(idx, syncDropdown) {
        editingProfileIndex = Math.max(0, Math.min(profiles.length - 1, idx));
        var p = profiles[editingProfileIndex];
        var pType = (p && p.type) ? String(p.type).toLowerCase() : 'stalker';
        if (selProviderTypeEl) {
            selProviderTypeEl.value = pType;
        }
        rebuildSettingsGrid(pType);
        if (syncDropdown !== false) {
            renderProfileSelectOptions(false);
        }
        if (inpProfileNameEl) {
            inpProfileNameEl.value = p.name || '';
        }
        if (inpPortalEl) {
            inpPortalEl.value = p.portal || '';
        }
        if (inpMacEl) {
            inpMacEl.value = p.mac || '';
        }
        if (inpXtreamUrlEl) {
            inpXtreamUrlEl.value = p.xtreamUrl || '';
        }
        if (inpXtreamUserEl) {
            inpXtreamUserEl.value = p.xtreamUser || '';
        }
        if (inpXtreamPassEl) {
            inpXtreamPassEl.value = p.xtreamPass || '';
        }
        if (inpM3uUrlEl) {
            inpM3uUrlEl.value = p.m3uUrl || '';
        }
        if (inpEpgUrlEl) {
            inpEpgUrlEl.value = p.epgUrl || '';
        }
        if (inpProfileUaEl) {
            inpProfileUaEl.value = sanitizeHeaderString(p.userAgent);
        }
        if (selUaPresetEl) {
            selUaPresetEl.value = detectUaPresetKey(p.userAgent);
        }
        if (inpProfileRefererEl) {
            inpProfileRefererEl.value = sanitizeHeaderString(p.httpReferer);
        }
        if (typeof syncCustomProxyUrlField === 'function') { syncCustomProxyUrlField(); }
        if (selEpgOffsetEl) {
            selEpgOffsetEl.value = String(Number(p.epgOffsetHours) || 0);
        }
        if (btnSaveEl && p) {
            btnSaveEl.textContent = (p.id === activeProfileId) ? '✓ Save & Connect' : '⚡ Activate & Connect';
            btnSaveEl.title = (p.id === activeProfileId) ? ('Save & reconnect ' + (p.name || 'Portal')) : ('Activate "' + (p.name || 'Portal') + '" & connect');
        }
        updateM3uFileStatusText(p);
    }
    function setSettingsProviderType(newType) {
        var cleanType = (newType === 'xtream' || newType === 'm3u') ? newType : 'stalker';
        if (selProviderTypeEl) {
            selProviderTypeEl.value = cleanType;
        }
        if (profiles[editingProfileIndex]) {
            profiles[editingProfileIndex].type = cleanType;
        }
        rebuildSettingsGrid(cleanType);
        renderProfileSelectOptions(false);
        updateSettingsFocus();
    }
    function openM3uFilePicker() {
        if (!inpM3uFileHiddenEl) {
            return;
        }
        inpM3uFileHiddenEl.value = '';
        inpM3uFileHiddenEl.click();
    }
    function clearLocalM3uFileFromProfile() {
        var p = profiles[editingProfileIndex];
        if (!p) {
            return;
        }
        p.m3uFileName = '';
        if (p.m3uUrl && p.m3uUrl.indexOf('local://') === 0) {
            p.m3uUrl = '';
            if (inpM3uUrlEl) {
                inpM3uUrlEl.value = '';
            }
        }
        delete m3uRawMemoryCache[p.id];
        try {
            localStorage.removeItem('m3u_raw_' + p.id);
        } catch (e) {}
        proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + p.id) + '&action=delete', {
            method: 'GET'
        }).catch(function() {});
        updateM3uFileStatusText(p);
        renderProfileSelectOptions(false);
        showToast('Cleared local M3U file for ' + (p.name || 'profile'));
    }
    if (inpM3uFileHiddenEl) {
        inpM3uFileHiddenEl.onchange = function(ev) {
            var file = ev.target && ev.target.files ? ev.target.files[0] : null;
            if (!file) {
                return;
            }
            var reader = new FileReader();
            reader.onload = function() {
                var text = String(reader.result || '');
                if (!hasPlayableM3uText(text)) {
                    showOSD('Invalid M3U File', 'Selected file does not contain #EXTM3U / #EXTINF or stream URLs');
                    showToast('⚠ Invalid M3U playlist file');
                    return;
                }
                var p = profiles[editingProfileIndex];
                if (p) {
                    p.m3uFileName = file.name;
                    if (!p.m3uUrl || p.m3uUrl.indexOf('local://') === 0) {
                        p.m3uUrl = 'local://' + file.name;
                        if (inpM3uUrlEl) {
                            inpM3uUrlEl.value = p.m3uUrl;
                        }
                    }
                    m3uRawMemoryCache[p.id] = text;
                    m3uRawSourceUrlMap[p.id] = p.m3uUrl;
                    if (api && api.m3uCatalogCache && api.m3uCatalogCache.profileId === p.id) {
                        api.m3uCatalogCache = null;
                    }
                    safeSetStorage('m3u_raw_url_' + p.id, p.m3uUrl);
                    safeSetStorage('m3u_raw_ts_' + p.id, String(Date.now()));
                    if (text.length <= 1500000) {
                        safeSetStorage('m3u_raw_' + p.id, text);
                    } else {
                        try {
                            localStorage.removeItem('m3u_raw_' + p.id);
                        } catch (eRmQuota) {}
                    }
                    proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + p.id), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ rawText: text, sourceUrl: p.m3uUrl, fileName: file.name, ts: Date.now() })
                    }).catch(function() {});
                    updateM3uFileStatusText(p);
                    renderProfileSelectOptions(false);
                    showToast('📂 Loaded M3U file: ' + file.name);
                }
            };
            reader.readAsText(file);
        };
    }
    if (selProfileEl) {
        selProfileEl.onchange = function() {
            if (isRenderingProfileOptions) {
                return;
            }
            var selectedId = selProfileEl.value;
            for (var p = 0; p < profiles.length; p++) {
                if (profiles[p].id === selectedId) {
                    saveCurrentInputsToEditingProfile();
                    loadProfileIntoSettingsInputs(p, false);
                    updateSettingsFocus();
                    break;
                }
            }
        };
    }
    if (selProviderTypeEl) {
        selProviderTypeEl.onchange = function() {
            setSettingsProviderType(selProviderTypeEl.value || 'stalker');
        };
    }
    function syncSettingsCoordinatesForEl(targetEl) {
        for (var r = 0; r < settingsGrid.length; r++) {
            for (var c = 0; c < settingsGrid[r].length; c++) {
                if (settingsGrid[r][c] === targetEl) {
                    settingsRow = r;
                    settingsCol = c;
                    if (settingsGrid[r].length > 1 && settingsGrid[r][0] !== tabProvStalkerEl) {
                        settingsLastColRatio = c / (settingsGrid[r].length - 1);
                    }
                    return;
                }
            }
        }
    }
    (function() {
        function findOwningSettingsCategory(el) {
            var cur = el;
            while (cur && cur !== document.body) {
                if (cur.getAttribute && cur.getAttribute('data-settings-cat') && cur.classList && cur.classList.contains('settings-cat-panel')) {
                    return cur.getAttribute('data-settings-cat');
                }
                cur = cur.parentNode;
            }
            return null;
        }
        function attachCategoryClick(catBtn) {
            if (!catBtn) {
                return;
            }
            catBtn.addEventListener('click', function() {
                if (!settingsOpen) {
                    return;
                }
                var cid = catBtn.getAttribute('data-settings-cat') || 'general';
                activeCol = 'settings';
                imeActive = false;
                updateColumnFocusClasses();
                switchSettingsCategory(cid, false);
            });
        }
        for (var ci = 0; ci < settingsCatEls.length; ci++) {
            attachCategoryClick(settingsCatEls[ci]);
        }
        function attachSync(el) {
            if (!el) {
                return;
            }
            el.addEventListener('focus', function() {
                if (!settingsOpen) {
                    return;
                }
                var ownerCat = findOwningSettingsCategory(el);
                if (ownerCat && ownerCat !== activeSettingsCat) {
                    switchSettingsCategory(ownerCat, true);
                }
                activeCol = 'settings';
                settingsFocusZone = 'panel';
                updateColumnFocusClasses();
                syncSettingsCoordinatesForEl(el);
                if (el.tagName === 'INPUT') {
                    imeActive = true;
                }
                updateSettingsFocus();
            });
            el.addEventListener('click', function() {
                if (!settingsOpen) {
                    return;
                }
                var ownerCat = findOwningSettingsCategory(el);
                if (ownerCat && ownerCat !== activeSettingsCat) {
                    switchSettingsCategory(ownerCat, true);
                }
                activeCol = 'settings';
                settingsFocusZone = 'panel';
                updateColumnFocusClasses();
                syncSettingsCoordinatesForEl(el);
                if (el.tagName === 'INPUT') {
                    imeActive = true;
                }
                updateSettingsFocus();
            });
        }
        for (var s = 0; s < settingsEls.length; s++) {
            attachSync(settingsEls[s]);
        }
    })();
    if (tabProvStalkerEl) {
        tabProvStalkerEl.onclick = function() {
            activeCol = 'settings';
            settingsFocusZone = 'panel';
            updateColumnFocusClasses();
            setSettingsProviderType('stalker');
            syncSettingsCoordinatesForEl(tabProvStalkerEl);
            updateSettingsFocus();
        };
    }
    if (tabProvXtreamEl) {
        tabProvXtreamEl.onclick = function() {
            activeCol = 'settings';
            settingsFocusZone = 'panel';
            updateColumnFocusClasses();
            setSettingsProviderType('xtream');
            syncSettingsCoordinatesForEl(tabProvXtreamEl);
            updateSettingsFocus();
        };
    }
    if (tabProvM3uEl) {
        tabProvM3uEl.onclick = function() {
            activeCol = 'settings';
            settingsFocusZone = 'panel';
            updateColumnFocusClasses();
            setSettingsProviderType('m3u');
            syncSettingsCoordinatesForEl(tabProvM3uEl);
            updateSettingsFocus();
        };
    }
    function toggleXtreamPasswordVisibility() {
        if (!inpXtreamPassEl || !btnXtreamPassToggleEl) {
            return;
        }
        var isMasked = inpXtreamPassEl.type === 'password';
        inpXtreamPassEl.type = isMasked ? 'text' : 'password';
        btnXtreamPassToggleEl.textContent = isMasked ? tr('hide', null, 'Hide') : tr('show', null, 'Show');
    }
    if (btnXtreamPassToggleEl && inpXtreamPassEl) {
        btnXtreamPassToggleEl.onclick = function(ev) {
            ev.stopPropagation();
            activeCol = 'settings';
            updateColumnFocusClasses();
            syncSettingsCoordinatesForEl(btnXtreamPassToggleEl);
            toggleXtreamPasswordVisibility();
            updateSettingsFocus();
        };
    }
    if (btnM3uFileEl) {
        btnM3uFileEl.onclick = function() { openM3uFilePicker(); };
    }
    if (btnM3uClearEl) {
        btnM3uClearEl.onclick = function() { clearLocalM3uFileFromProfile(); };
    }
    if (selThemeEl) {
        selThemeEl.onchange = function() {
            applyTheme(selThemeEl.value);
            var optEl = selThemeEl.options && selThemeEl.selectedIndex >= 0 ? selThemeEl.options[selThemeEl.selectedIndex] : null;
            showToast('🎨 UI Theme: ' + (optEl && optEl.text ? optEl.text : selThemeEl.value));
            scheduleBackupSyncToProxy();
        };
    }
    if (selUiFontSizeEl) {
        selUiFontSizeEl.onchange = function() {
            var appliedSize = applyUiFontSize(selUiFontSizeEl.value);
            var sizeLabel = appliedSize === 'xlarge' ? 'Extra Large (Small TV)' : (appliedSize === 'compact' ? 'Standard (Large TV)' : 'Large (Default)');
            showToast('🔤 UI Font Size: ' + sizeLabel);
            scheduleBackupSyncToProxy();
        };
    }
    if (selUiStyleEl) {
        selUiStyleEl.onchange = function() {
            var appliedStyle = applyUiStyleMode(selUiStyleEl.value);
            var styleLabel = appliedStyle === 'liquid_glass' ? tr('ui_style_liquid_glass', null, 'Liquid Glass (Translucent)') : tr('ui_style_classic', null, 'Classic Dark (Default)');
            showToast('✨ ' + tr('ui_surface_style_label', null, 'UI Surface Style') + ': ' + styleLabel);
            scheduleBackupSyncToProxy();
        };
    }
    if (selUiEffectsEl) {
        selUiEffectsEl.onchange = function() {
            var appliedFx = applyUiEffectsMode(selUiEffectsEl.value);
            showToast('✨ UI Visual Effects: ' + (appliedFx === 'lite' ? 'Reduced Effects — Low-Lag UI (No Shadows)' : 'Full Effects & Shadows (Default)'));
            scheduleBackupSyncToProxy();
        };
    }
    if (selEpgOffsetEl) {
        selEpgOffsetEl.onchange = function() {
            if (profiles[editingProfileIndex]) {
                profiles[editingProfileIndex].epgOffsetHours = Number(selEpgOffsetEl.value) || 0;
            }
        };
    }
    if (selBufferModeEl) {
        selBufferModeEl.onchange = function() {
            bufferModePref = selBufferModeEl.value || 'balanced';
            safeSetStorage('cfg_buffer_mode', bufferModePref);
        };
    }
    if (selStartupModeEl) {
        selStartupModeEl.onchange = function() {
            startupModePref = selStartupModeEl.value || 'last_channel';
            safeSetStorage('cfg_startup_mode', startupModePref);
            safeSetStorage('cfg_startup_mode_user_set', '1');
        };
    }
    if (selOsdTimeoutEl) {
        selOsdTimeoutEl.onchange = function() {
            osdTimeoutDurationMs = Number(selOsdTimeoutEl.value) || 5000;
            safeSetStorage('cfg_osd_timeout', String(osdTimeoutDurationMs));
        };
    }
    if (selUaPresetEl) {
        selUaPresetEl.onchange = function() {
            var pk = selUaPresetEl.value || 'default';
            if (pk !== 'custom' && inpProfileUaEl) {
                inpProfileUaEl.value = UA_PRESET_VALUES[pk] || '';
            }
            if (profiles[editingProfileIndex] && pk !== 'custom') {
                profiles[editingProfileIndex].userAgent = sanitizeHeaderString(UA_PRESET_VALUES[pk] || '');
            }
        };
    }
    if (inpProfileUaEl) {
        inpProfileUaEl.oninput = function() {
            if (selUaPresetEl) {
                selUaPresetEl.value = detectUaPresetKey(inpProfileUaEl.value);
            }
        };
    }
    if (selPrefAudioLangEl) {
        selPrefAudioLangEl.onchange = function() {
            prefAudioLang = selPrefAudioLangEl.value || '';
            safeSetStorage('cfg_pref_audio_lang', prefAudioLang);
        };
    }
    if (selPrefSubLangEl) {
        selPrefSubLangEl.onchange = function() {
            prefSubLang = selPrefSubLangEl.value || '';
            safeSetStorage('cfg_pref_sub_lang', prefSubLang);
        };
    }
    if (selAutoOnlineSubEl) {
        selAutoOnlineSubEl.onchange = function() {
            autoOnlineSubPref = (selAutoOnlineSubEl.value === 'on') ? 'on' : 'off';
            safeSetStorage('cfg_auto_online_sub', autoOnlineSubPref);
            showToast(autoOnlineSubPref === 'on' ? '🌐 Auto-Fetch Online Subtitles: ON' : '🌐 Auto-Fetch Online Subtitles: OFF');
        };
    }
    if (typeof selSubSizeEl !== 'undefined' && selSubSizeEl) {
        selSubSizeEl.onchange = function() {
            var val = selSubSizeEl.value || 'normal';
            subtitleSize = (val === 'small' || val === 'large' || val === 'xl') ? val : 'normal';
            safeSetStorage('cfg_sub_size', subtitleSize);
            applySubtitleAppearance();
        };
    }
    if (typeof selSubColorEl !== 'undefined' && selSubColorEl) {
        selSubColorEl.onchange = function() {
            var val = selSubColorEl.value || 'white';
            subtitleColor = SUBTITLE_COLOR_META[val] ? val : 'white';
            safeSetStorage('cfg_sub_color', subtitleColor);
            applySubtitleAppearance();
        };
    }
    if (typeof selSubFontEl !== 'undefined' && selSubFontEl) {
        selSubFontEl.onchange = function() {
            var val = selSubFontEl.value || 'sans';
            subtitleFont = SUBTITLE_FONT_META[val] ? val : 'sans';
            safeSetStorage('cfg_sub_font', subtitleFont);
            applySubtitleAppearance();
        };
    }
    if (typeof selSubTextOpacityEl !== 'undefined' && selSubTextOpacityEl) {
        selSubTextOpacityEl.onchange = function() {
            var val = Number(selSubTextOpacityEl.value);
            subtitleTextOpacity = (val === 50 || val === 75 || val === 90 || val === 100) ? val : 100;
            safeSetStorage('cfg_sub_text_opacity', String(subtitleTextOpacity));
            applySubtitleAppearance();
        };
    }
    if (typeof selSubBgOpacityEl !== 'undefined' && selSubBgOpacityEl) {
        selSubBgOpacityEl.onchange = function() {
            var val = Number(selSubBgOpacityEl.value);
            subtitleBgOpacity = (val === 0 || val === 25 || val === 50 || val === 75 || val === 100) ? val : 75;
            safeSetStorage('cfg_sub_bg_opacity', String(subtitleBgOpacity));
            syncLegacySubtitleBgVar();
            applySubtitleAppearance();
        };
    }
    if (typeof selSubBgColorEl !== 'undefined' && selSubBgColorEl) {
        selSubBgColorEl.onchange = function() {
            var val = selSubBgColorEl.value || 'black';
            subtitleBgColor = SUBTITLE_BG_COLOR_META[val] ? val : 'black';
            safeSetStorage('cfg_sub_bg_color', subtitleBgColor);
            applySubtitleAppearance();
        };
    }
    if (typeof selSubEdgeEl !== 'undefined' && selSubEdgeEl) {
        selSubEdgeEl.onchange = function() {
            var val = selSubEdgeEl.value || 'shadow';
            subtitleEdge = SUBTITLE_EDGE_META[val] ? val : 'shadow';
            safeSetStorage('cfg_sub_edge', subtitleEdge);
            syncLegacySubtitleBgVar();
            applySubtitleAppearance();
        };
    }
    if (typeof selSubPosEl !== 'undefined' && selSubPosEl) {
        selSubPosEl.onchange = function() {
            var val = selSubPosEl.value || 'standard';
            subtitlePos = (val === 'low' || val === 'standard' || val === 'high' || val === 'top') ? val : 'standard';
            safeSetStorage('cfg_sub_pos', subtitlePos);
            applySubtitleAppearance();
        };
    }
    if (typeof selSubDelayEl !== 'undefined' && selSubDelayEl) {
        selSubDelayEl.onchange = function() {
            var ms = Math.max(-5000, Math.min(5000, Math.round((Number(selSubDelayEl.value) || 0) / 250) * 250));
            subtitleDelayMs = ms;
            window._subtitleDelayMs = subtitleDelayMs;
            safeSetStorage('cfg_sub_delay', String(subtitleDelayMs));
            try {
                if (typeof webapis !== 'undefined' && webapis.avplay && typeof webapis.avplay.setSubtitlePosition === 'function') {
                    webapis.avplay.setSubtitlePosition(subtitleDelayMs);
                }
            } catch (eSetSubPos) {}
            applySubtitleAppearance();
        };
    }
    if (typeof subSwatchBtnEls !== 'undefined' && subSwatchBtnEls && subSwatchBtnEls.length > 0) {
        for (var swi = 0; swi < subSwatchBtnEls.length; swi++) {
            (function(btn) {
                btn.onclick = function() {
                    var cVal = btn.getAttribute('data-sub-color') || 'white';
                    subtitleColor = SUBTITLE_COLOR_META[cVal] ? cVal : 'white';
                    safeSetStorage('cfg_sub_color', subtitleColor);
                    applySubtitleAppearance();
                    var cMeta = SUBTITLE_COLOR_META[subtitleColor];
                    showToast('🎨 Subtitle Color: ' + (cMeta ? cMeta.label : subtitleColor));
                };
            })(subSwatchBtnEls[swi]);
        }
    }
    var subPresetElsBind = [btnSubPresetStudioEl, btnSubPresetGlassEl, btnSubPresetCinemaEl, btnSubPresetContrastEl];
    for (var pbi = 0; pbi < subPresetElsBind.length; pbi++) {
        (function(pBtn) {
            if (!pBtn) return;
            pBtn.onclick = function() {
                var pKey = pBtn.getAttribute('data-sub-preset') || '';
                applySubtitlePreset(pKey);
                var titleNode = pBtn.querySelector('.sub-preset-title');
                showToast('🎬 Subtitle Preset: ' + (titleNode ? titleNode.textContent : pKey));
            };
        })(subPresetElsBind[pbi]);
    }
    if (typeof selSubOffsetPxEl !== 'undefined' && selSubOffsetPxEl) {
        selSubOffsetPxEl.onchange = function() {
            subtitleOffsetPx = Math.max(-60, Math.min(120, Math.round((Number(selSubOffsetPxEl.value) || 0) / 10) * 10));
            safeSetStorage('cfg_sub_offset_px', String(subtitleOffsetPx));
            applySubtitleAppearance();
        };
    }
    if (typeof selSubDualEnabledEl !== 'undefined' && selSubDualEnabledEl) {
        selSubDualEnabledEl.onchange = function() {
            subtitleDualEnabled = (selSubDualEnabledEl.value === 'on');
            safeSetStorage('cfg_sub_dual_enabled', subtitleDualEnabled ? 'on' : 'off');
            applySubtitleAppearance();
            if (typeof syncSecondaryDualSubtitleTrack === 'function') { syncSecondaryDualSubtitleTrack(); }
            showToast(subtitleDualEnabled ? '🌐 Dual-Language Subtitles: ON' : '🌐 Dual-Language Subtitles: OFF');
        };
    }
    if (typeof selSubSecondaryLangEl !== 'undefined' && selSubSecondaryLangEl) {
        selSubSecondaryLangEl.onchange = function() {
            subtitleSecondaryLang = selSubSecondaryLangEl.value || 'eng';
            safeSetStorage('cfg_sub_secondary_lang', subtitleSecondaryLang);
            applySubtitleAppearance();
            if (typeof syncSecondaryDualSubtitleTrack === 'function') { syncSecondaryDualSubtitleTrack(); }
        };
    }
    if (typeof btnSubResetDefaultsEl !== 'undefined' && btnSubResetDefaultsEl) {
        btnSubResetDefaultsEl.onclick = function() {
            subtitleSize = 'normal';
            subtitleColor = 'white';
            subtitleFont = 'sans';
            subtitleTextOpacity = 100;
            subtitleBgOpacity = 75;
            subtitleBgColor = 'black';
            subtitleEdge = 'shadow';
            subtitleBg = 'semi';
            subtitlePos = 'standard';
            subtitleOffsetPx = 0;
            subtitleDualEnabled = false;
            subtitleSecondaryLang = 'eng';
            subtitleDelayMs = 0;
            window._subtitleDelayMs = 0;
            safeSetStorage('cfg_sub_size', subtitleSize);
            safeSetStorage('cfg_sub_color', subtitleColor);
            safeSetStorage('cfg_sub_font', subtitleFont);
            safeSetStorage('cfg_sub_text_opacity', '100');
            safeSetStorage('cfg_sub_bg_opacity', '75');
            safeSetStorage('cfg_sub_bg_color', subtitleBgColor);
            safeSetStorage('cfg_sub_edge', subtitleEdge);
            safeSetStorage('cfg_sub_bg', subtitleBg);
            safeSetStorage('cfg_sub_pos', subtitlePos);
            safeSetStorage('cfg_sub_offset_px', '0');
            safeSetStorage('cfg_sub_dual_enabled', 'off');
            safeSetStorage('cfg_sub_secondary_lang', 'eng');
            safeSetStorage('cfg_sub_delay', '0');
            applySubtitleAppearance();
            if (typeof syncSecondaryDualSubtitleTrack === 'function') { syncSecondaryDualSubtitleTrack(); }
            showToast('↺ Subtitle styling reset to defaults');
        };
    }
    if (typeof selClockFormatEl !== 'undefined' && selClockFormatEl) {
        selClockFormatEl.onchange = function() {
            clockFormatPref = (selClockFormatEl.value === '12h') ? '12h' : '24h';
            safeSetStorage('cfg_clock_format', clockFormatPref);
            if (typeof updateClock === 'function') { updateClock(); }
            showToast('🕒 Clock Format: ' + (clockFormatPref === '12h' ? '12-Hour (AM/PM)' : '24-Hour'));
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selDefaultVodLayoutEl !== 'undefined' && selDefaultVodLayoutEl) {
        selDefaultVodLayoutEl.onchange = function() {
            vodViewMode = (selDefaultVodLayoutEl.value === 'list') ? 'list' : 'grid';
            safeSetStorage('cfg_vod_view', vodViewMode);
            if (typeof syncVodBrowseBodyClass === 'function') { syncVodBrowseBodyClass(); }
            if (typeof syncCinemaGridLayout === 'function') { syncCinemaGridLayout(); }
            if (itemsListEl) {
                itemsListEl._forceRebuild = true;
                itemsListEl._gridStartRow = 0;
            }
            if (typeof renderItems === 'function') { renderItems(); }
            if (typeof syncGuideMiniPipState === 'function') { syncGuideMiniPipState(); }
            showToast(vodViewMode === 'list' ? '☰ Movies & Series View: Compact List' : '▦ Movies & Series View: 4-Column Cinema Poster Grid');
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selHideEmptyCatsEl !== 'undefined' && selHideEmptyCatsEl) {
        selHideEmptyCatsEl.onchange = function() {
            hideEmptyCatsPref = (selHideEmptyCatsEl.value === 'on');
            safeSetStorage('cfg_hide_empty_cats', hideEmptyCatsPref ? 'on' : 'off');
            if (typeof applyColumnFilters === 'function') { applyColumnFilters(); }
            if (catsListEl) { catsListEl._forceRebuild = true; }
            if (typeof renderCats === 'function') { renderCats(); }
            showToast(hideEmptyCatsPref ? '🧹 Hide Empty Categories: ON' : '🧹 Hide Empty Categories: OFF');
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selHideAdultCatsEl !== 'undefined' && selHideAdultCatsEl) {
        selHideAdultCatsEl.onchange = function() {
            hideAdultCatsPref = (selHideAdultCatsEl.value === 'on');
            safeSetStorage('cfg_hide_adult_cats', hideAdultCatsPref ? 'on' : 'off');
            if (typeof applyColumnFilters === 'function') { applyColumnFilters(); }
            if (catsListEl) { catsListEl._forceRebuild = true; }
            if (typeof renderCats === 'function') { renderCats(); }
            showToast(hideAdultCatsPref ? '🔒 Hide Adult Categories: ON' : '🔒 Hide Adult Categories: OFF');
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selAudioNightModeEl !== 'undefined' && selAudioNightModeEl) {
        selAudioNightModeEl.onchange = function() {
            var nm = selAudioNightModeEl.value || 'off';
            audioNightModePref = (nm === 'gentle' || nm === 'night') ? nm : 'off';
            safeSetStorage('cfg_audio_night_mode', audioNightModePref);
            if (typeof applyAudioNightModeToVideo === 'function' && shakaVideoEl) {
                applyAudioNightModeToVideo(shakaVideoEl, audioNightModePref);
            }
            var nmLbl = audioNightModePref === 'night' ? 'Night Mode (Loudness Boost)' : (audioNightModePref === 'gentle' ? 'Balanced Loudness' : 'Off');
            showToast('🌙 Audio Normalization: ' + nmLbl);
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selDefaultAspectEl !== 'undefined' && selDefaultAspectEl) {
        selDefaultAspectEl.onchange = function() {
            var asp = selDefaultAspectEl.value || 'PLAYER_DISPLAY_MODE_LETTER_BOX';
            currentAspect = asp;
            safeSetStorage('cfg_default_aspect', asp);
            if (typeof applyCurrentAspectRatioToPlayers === 'function') { applyCurrentAspectRatioToPlayers(); }
            showToast('📐 Default Aspect Ratio: ' + (typeof getAspectRatioDisplayLabel === 'function' ? getAspectRatioDisplayLabel(asp) : asp));
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selAutoplayNextEl !== 'undefined' && selAutoplayNextEl) {
        selAutoplayNextEl.onchange = function() {
            autoPlayNextPref = (selAutoplayNextEl.value !== 'off');
            safeSetStorage('cfg_autoplay_next', autoPlayNextPref ? 'on' : 'off');
            showToast(autoPlayNextPref ? '⏭ Auto-Play Next Episode: ON' : '⏭ Auto-Play Next Episode: OFF');
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selNextEpCountdownEl !== 'undefined' && selNextEpCountdownEl) {
        selNextEpCountdownEl.onchange = function() {
            nextEpCountdownSecPref = Number(selNextEpCountdownEl.value) || 10;
            safeSetStorage('cfg_next_ep_countdown', String(nextEpCountdownSecPref));
            showToast('⏱ Next Episode Countdown: ' + nextEpCountdownSecPref + 's');
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selZapDelayEl !== 'undefined' && selZapDelayEl) {
        selZapDelayEl.onchange = function() {
            zapDelayMsPref = Number(selZapDelayEl.value);
            if (!isFinite(zapDelayMsPref) || zapDelayMsPref < 0) { zapDelayMsPref = 480; }
            safeSetStorage('cfg_zap_delay_ms', String(zapDelayMsPref));
            showToast('⚡ Quick-Zap Delay: ' + (zapDelayMsPref === 0 ? 'Instant (0ms)' : (zapDelayMsPref + 'ms')));
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selDefaultSleepTimerEl !== 'undefined' && selDefaultSleepTimerEl) {
        selDefaultSleepTimerEl.onchange = function() {
            defaultSleepTimerMinPref = Number(selDefaultSleepTimerEl.value) || 0;
            safeSetStorage('cfg_default_sleep_timer', String(defaultSleepTimerMinPref));
            if (typeof setSleepTimerMinutes === 'function') {
                setSleepTimerMinutes(defaultSleepTimerMinPref, false);
            }
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selEpgRefreshIntervalEl !== 'undefined' && selEpgRefreshIntervalEl) {
        selEpgRefreshIntervalEl.onchange = function() {
            var hrs = Number(selEpgRefreshIntervalEl.value);
            epgRefreshIntervalHoursPref = (isFinite(hrs) && hrs >= 0) ? hrs : 12;
            safeSetStorage('cfg_epg_refresh_hours', String(epgRefreshIntervalHoursPref));
            showToast('📺 EPG Auto-Refresh: ' + (epgRefreshIntervalHoursPref === 0 ? 'Manual Only' : ('Every ' + epgRefreshIntervalHoursPref + ' Hours')));
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof selHideLockedPreviewsEl !== 'undefined' && selHideLockedPreviewsEl) {
        selHideLockedPreviewsEl.onchange = function() {
            hideLockedPreviewsPref = (selHideLockedPreviewsEl.value !== 'off');
            safeSetStorage('cfg_hide_locked_previews', hideLockedPreviewsPref ? 'on' : 'off');
            if (typeof updatePreviewPanel === 'function') { updatePreviewPanel(true); }
            showToast(hideLockedPreviewsPref ? '🔒 Locked Category Previews: Hidden' : '🔓 Locked Category Previews: Visible');
            scheduleBackupSyncToProxy();
        };
    }
    if (typeof btnClearEpgPosterCacheEl !== 'undefined' && btnClearEpgPosterCacheEl) {
        btnClearEpgPosterCacheEl.onclick = function() {
            if (typeof clearEpgAndPosterCache === 'function') {
                clearEpgAndPosterCache(true);
            }
        };
    }
    if (typeof selBackupReminderEl !== 'undefined' && selBackupReminderEl) {
        selBackupReminderEl.onchange = function() {
            backupReminderDaysPref = Number(selBackupReminderEl.value) || 0;
            safeSetStorage('cfg_backup_reminder_days', String(backupReminderDaysPref));
            if (typeof refreshCacheAndBackupStatusUi === 'function') { refreshCacheAndBackupStatusUi(); }
            showToast(backupReminderDaysPref > 0 ? ('💾 Backup Reminder: Every ' + backupReminderDaysPref + ' Days') : '💾 Backup Reminder: Off');
            scheduleBackupSyncToProxy();
        };
    }
    if (selPlaylistAutoUpdateEl) {
        selPlaylistAutoUpdateEl.onchange = function() {
            playlistAutoUpdatePref = selPlaylistAutoUpdateEl.value || 'startup';
            safeSetStorage('cfg_playlist_auto_update', playlistAutoUpdatePref);
            if (typeof startPlaylistAutoUpdateLoop === 'function') {
                startPlaylistAutoUpdateLoop();
            }
        };
    }
    function setSettingsConnStatus(text, stateClass) {
        if (!settingsConnStatusEl) {
            return;
        }
        settingsConnStatusEl.textContent = text || 'Ready';
        settingsConnStatusEl.classList.remove('testing');
        settingsConnStatusEl.classList.remove('ok');
        settingsConnStatusEl.classList.remove('err');
        if (stateClass) {
            settingsConnStatusEl.classList.add(stateClass);
        }
    }

    function testCurrentSettingsConnection() {
        saveCurrentInputsToEditingProfile();
        var prof = profiles[editingProfileIndex];
        if (!prof) {
            return;
        }
        var myTestId = ++connTestReqId;
        var pType = (selProviderTypeEl && selProviderTypeEl.value) ? selProviderTypeEl.value : (prof.type || 'stalker');
        var startMs = Date.now();
        setSettingsConnStatus('⏳ Testing...', 'testing');
        showToast('⚡ Testing ' + pType.toUpperCase() + ' connection...');

        function fetchWithConnTimeout(urlStr, opts, timeoutMs) {
            var ctrl = (typeof window !== 'undefined' && typeof window.AbortController !== 'undefined') ? new window.AbortController() : null;
            var reqOpts = extendObj(opts || { method: 'GET' }, {});
            if (ctrl) {
                reqOpts.signal = ctrl.signal;
            }
            var timer = setTimeout(function() {
                if (ctrl) {
                    try {
                        ctrl.abort();
                    } catch (eAb) {}
                }
            }, timeoutMs || 10000);
            return proxyFetch(urlStr, reqOpts).then(function(res) {
                clearTimeout(timer);
                return res;
            }).catch(function(err) {
                clearTimeout(timer);
                if (ctrl && ctrl.signal && ctrl.signal.aborted) {
                    throw new Error('Connection timed out');
                }
                throw err;
            });
        }

        if (pType === 'xtream') {
            var xBase = normalizeXtreamServerUrl(prof.xtreamUrl || '');
            var xUser = String(prof.xtreamUser || '').trim();
            var xPass = String(prof.xtreamPass || '').trim();
            if (!xBase || !xUser || !xPass) {
                setSettingsConnStatus('⚠ Missing Xtream fields', 'err');
                showToast('⚠ Enter Xtream Server URL, Username & Password first');
                return;
            }
            var xTarget = xBase + '/player_api.php?username=' + encodeURIComponent(xUser) + '&password=' + encodeURIComponent(xPass);
            var effXtHdrs = resolveEffectivePortalHeaders(prof, null);
            var xtTestUrl = appendProxyHeaderQuery(api.proxyUrl + '/xtream?url=' + encodeURIComponent(xTarget), effXtHdrs);
            var xtTestOpts = { method: 'GET' };
            if (effXtHdrs.userAgent || effXtHdrs.httpReferer) {
                xtTestOpts.headers = {};
                if (effXtHdrs.userAgent) { xtTestOpts.headers['x-proxy-ua'] = effXtHdrs.userAgent; }
                if (effXtHdrs.httpReferer) { xtTestOpts.headers['x-proxy-referer'] = effXtHdrs.httpReferer; }
            }
            fetchWithConnTimeout(xtTestUrl, xtTestOpts, 10000).then(function(r) {
                if (!r.ok) {
                    var xtHttpErr = new Error('HTTP ' + r.status);
                    xtHttpErr.statusCode = r.status;
                    xtHttpErr.isHttpStatusError = true;
                    throw xtHttpErr;
                }
                return r.json();
            }).catch(function(err) {
                if ((err && err.isHttpStatusError) || isLocalProxyReachable) {
                    throw err;
                }
                return fetchWithConnTimeout(xTarget, { method: 'GET' }, 10000).then(function(r2) {
                    if (!r2.ok) {
                        throw err;
                    }
                    return r2.json();
                });
            }).then(function(data) {
                if (myTestId !== connTestReqId) {
                    return;
                }
                var elapsed = Date.now() - startMs;
                if (data && data.user_info && String(data.user_info.auth) === '0') {
                    throw new Error('Invalid Xtream credentials');
                }
                var st = (data && data.user_info && data.user_info.status) ? String(data.user_info.status) : 'Active';
                setSettingsConnStatus('✓ ' + st + ' (' + elapsed + 'ms)', 'ok');
                showToast('✓ Xtream Connected (' + st + ' • ' + elapsed + 'ms)');
            }).catch(function(err) {
                if (myTestId !== connTestReqId) {
                    return;
                }
                setSettingsConnStatus('⚠ ' + (err.message || 'Failed'), 'err');
                showToast('⚠ Xtream Test Failed: ' + (err.message || 'Unreachable'));
            });
            return;
        }

        if (pType === 'm3u') {
            var mUrl = String(prof.m3uUrl || '').trim();
            var isLocalTestM3u = (!mUrl || mUrl.indexOf('local://') === 0);
            var memRaw = isLocalTestM3u ? (m3uRawMemoryCache[prof.id] || localStorage.getItem('m3u_raw_' + prof.id) || '') : '';
            if (isLocalTestM3u && memRaw && hasPlayableM3uText(memRaw)) {
                var parsedLocal = parseM3uPlaylistCatalog(memRaw, mUrl);
                var lineCount = parsedLocal.liveChannels.length + parsedLocal.vodItems.length + parsedLocal.seriesItems.length;
                setSettingsConnStatus('✓ Local M3U (' + lineCount + ' items)', 'ok');
                showToast('✓ Local M3U Ready (' + lineCount + ' streams)');
                return;
            }
            if (mUrl.indexOf('local://') === 0) {
                fetchWithConnTimeout(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + prof.id), { method: 'GET' }, 8000).then(function(rCache) {
                    if (!rCache.ok) {
                        throw new Error('Local M3U cache empty — reload .M3U file');
                    }
                    return rCache.json();
                }).then(function(dCache) {
                    if (myTestId !== connTestReqId) {
                        return;
                    }
                    var cachedTxt = (dCache && dCache.rawText) ? String(dCache.rawText) : '';
                    if (!hasPlayableM3uText(cachedTxt)) {
                        throw new Error('Local M3U cache invalid');
                    }
                    m3uRawMemoryCache[prof.id] = cachedTxt;
                    var parsedCached = parseM3uPlaylistCatalog(cachedTxt, mUrl);
                    var countCached = parsedCached.liveChannels.length + parsedCached.vodItems.length + parsedCached.seriesItems.length;
                    setSettingsConnStatus('✓ Local M3U (' + countCached + ' items)', 'ok');
                    showToast('✓ Local M3U Ready (' + countCached + ' streams)');
                }).catch(function(err) {
                    if (myTestId !== connTestReqId) {
                        return;
                    }
                    setSettingsConnStatus('⚠ ' + (err.message || 'Missing M3U File'), 'err');
                    showToast('⚠ ' + (err.message || 'Load a local .M3U file first'));
                });
                return;
            }
            if (!mUrl || !/^https?:\/\/.+/i.test(mUrl)) {
                setSettingsConnStatus('⚠ Missing M3U URL/File', 'err');
                showToast('⚠ Enter an http(s):// M3U URL or load a local .M3U file');
                return;
            }
            var effM3uTestHdrs = resolveEffectivePortalHeaders(prof, null);
            var m3uTestUrl = appendProxyHeaderQuery(api.proxyUrl + '/m3u?url=' + encodeURIComponent(mUrl), effM3uTestHdrs);
            var m3uTestOpts = { method: 'GET' };
            if (effM3uTestHdrs.userAgent || effM3uTestHdrs.httpReferer) {
                m3uTestOpts.headers = {};
                if (effM3uTestHdrs.userAgent) { m3uTestOpts.headers['x-proxy-ua'] = effM3uTestHdrs.userAgent; }
                if (effM3uTestHdrs.httpReferer) { m3uTestOpts.headers['x-proxy-referer'] = effM3uTestHdrs.httpReferer; }
            }
            fetchWithConnTimeout(m3uTestUrl, m3uTestOpts, 35000).then(function(r) {
                if (!r.ok) {
                    var m3uHttpErr = new Error('HTTP ' + r.status);
                    m3uHttpErr.statusCode = r.status;
                    m3uHttpErr.isHttpStatusError = true;
                    throw m3uHttpErr;
                }
                var finalTestUrl = (r.headers && typeof r.headers.get === 'function' && r.headers.get('x-final-url')) || mUrl;
                return r.text().then(function(txt) {
                    return { text: txt, finalUrl: finalTestUrl };
                });
            }).catch(function(err) {
                if ((err && err.isHttpStatusError) || isLocalProxyReachable) {
                    throw err;
                }
                return fetchWithConnTimeout(mUrl, { method: 'GET' }, 20000).then(function(r2) {
                    if (!r2.ok) {
                        throw err;
                    }
                    return r2.text().then(function(txt) {
                        return { text: txt, finalUrl: (r2 && r2.url) ? r2.url : mUrl };
                    });
                });
            }).then(function(resObj) {
                if (myTestId !== connTestReqId) {
                    return;
                }
                var txt = resObj && resObj.text ? resObj.text : '';
                var resolvedTestUrl = (resObj && resObj.finalUrl) ? resObj.finalUrl : mUrl;
                var elapsedM3u = Date.now() - startMs;
                if (!hasPlayableM3uText(txt)) {
                    throw new Error('Not a valid M3U/M3U8 playlist');
                }
                var parsedTest = parseM3uPlaylistCatalog(txt, resolvedTestUrl);
                var entries = parsedTest.liveChannels.length + parsedTest.vodItems.length + parsedTest.seriesItems.length;
                if (entries === 0) {
                    throw new Error('Playlist has 0 playable streams');
                }
                setSettingsConnStatus('✓ ' + entries + ' items (' + elapsedM3u + 'ms)', 'ok');
                showToast('✓ Playlist Valid (' + entries + ' streams • ' + elapsedM3u + 'ms)');
            }).catch(function(err) {
                if (myTestId !== connTestReqId) {
                    return;
                }
                setSettingsConnStatus('⚠ ' + (err.message || 'Failed'), 'err');
                showToast('⚠ M3U Test Failed: ' + (err.message || 'Unreachable'));
            });
            return;
        }

        var sPortal = String(prof.portal || '').trim();
        var sMac = String(prof.mac || '00:1A:79:00:00:01').trim();
        if (!sPortal || !/^https?:\/\/.+/i.test(sPortal)) {
            setSettingsConnStatus('⚠ Invalid Portal URL', 'err');
            showToast('⚠ Enter a valid http(s):// Stalker Portal URL first');
            return;
        }
        var hsQuery = '?type=stb&action=handshake&token=&prehash=0&JsHttpRequest=1-xml';
        var effStTestHdrs = resolveEffectivePortalHeaders(prof, null);
        var stTestHeaders = {
            'x-stalker-portal': encodeURIComponent(sPortal),
            'x-stalker-mac': encodeURIComponent(sMac),
            'x-stalker-tz': encodeURIComponent(getDeviceTimezone()),
            'x-stalker-search': hsQuery
        };
        if (effStTestHdrs.userAgent) { stTestHeaders['x-proxy-ua'] = effStTestHdrs.userAgent; }
        if (effStTestHdrs.httpReferer) { stTestHeaders['x-proxy-referer'] = effStTestHdrs.httpReferer; }
        fetchWithConnTimeout(api.proxyUrl + '/' + hsQuery, {
            method: 'GET',
            headers: stTestHeaders
        }, 10000).then(function(r) {
            if (!r.ok) {
                throw new Error('HTTP ' + r.status);
            }
            return r.json();
        }).then(function(data) {
            if (myTestId !== connTestReqId) {
                return;
            }
            var elapsedStalker = Date.now() - startMs;
            if (!data || data.error) {
                throw new Error((data && data.error) || 'Empty response');
            }
            var tok = (data.js && data.js.token) ? String(data.js.token) : '';
            setSettingsConnStatus('✓ Online (' + elapsedStalker + 'ms)', 'ok');
            showToast('✓ Stalker Portal Online (' + elapsedStalker + 'ms' + (tok ? ' • Token OK' : '') + ')');
        }).catch(function(err) {
            if (myTestId !== connTestReqId) {
                return;
            }
            setSettingsConnStatus('⚠ ' + (err.message || 'Offline'), 'err');
            showToast('⚠ Stalker Test Failed: ' + (err.message || 'Unreachable'));
        });
    }

    if (btnSaveEl) {
        btnSaveEl.onclick = function() { saveSettingsAndBoot(); };
    }
    if (btnProfileNewEl) {
        btnProfileNewEl.onclick = function() { createNewProfileInSettings(); };
    }
    if (btnProfileDelEl) {
        btnProfileDelEl.onclick = function() { deleteCurrentProfileInSettings(); };
    }
    var VORTIX_APP_VERSION = '2.3.3';

    function refreshSettingsVersionBadge() {
        var verLabel = 'v' + VORTIX_APP_VERSION;
        if (settingsVersionPillEl) {
            settingsVersionPillEl.textContent = verLabel;
        }
        var aboutVerEl = document.getElementById('about-app-version');
        if (aboutVerEl) {
            aboutVerEl.textContent = verLabel;
        }
        var aboutGhEl = document.getElementById('about-github-url');
        if (aboutGhEl) {
            aboutGhEl.textContent = APP_GITHUB_URL;
        }
        var aboutKofiEl = document.getElementById('about-kofi-url');
        if (aboutKofiEl) {
            aboutKofiEl.textContent = KOFI_SUPPORT_URL;
        }
        var modalKofiEl = document.getElementById('kofi-modal-url');
        if (modalKofiEl) {
            modalKofiEl.textContent = KOFI_SUPPORT_URL;
        }
    }

    function renderAboutKofiQr() {
        var aboutQrWrap = document.getElementById('about-kofi-qr-wrap');
        if (aboutQrWrap && typeof generateQrSvgVersion2 === 'function') {
            if (!aboutQrWrap.querySelector || !aboutQrWrap.querySelector('svg')) {
                aboutQrWrap.innerHTML = generateQrSvgVersion2(KOFI_SUPPORT_URL, 228);
            }
        }
    }

    function openKofiSupportModal() {
        var modalEl = document.getElementById('kofi-support-modal');
        if (!modalEl) {
            return false;
        }
        safeSetStorage(KOFI_PROMPT_STORAGE_KEY, '1');
        var qrWrap = document.getElementById('kofi-modal-qr-wrap');
        if (qrWrap && typeof generateQrSvgVersion2 === 'function') {
            if (!qrWrap.querySelector || !qrWrap.querySelector('svg')) {
                qrWrap.innerHTML = generateQrSvgVersion2(KOFI_SUPPORT_URL, 286);
            }
        }
        kofiModalOpen = true;
        if (modalEl.classList) {
            modalEl.classList.add('visible');
        }
        var dismissBtn = document.getElementById('btn-kofi-dismiss');
        if (dismissBtn && dismissBtn.classList) {
            dismissBtn.classList.add('focused');
        }
        return true;
    }

    function closeKofiSupportModal() {
        safeSetStorage(KOFI_PROMPT_STORAGE_KEY, '1');
        kofiModalOpen = false;
        var modalEl = document.getElementById('kofi-support-modal');
        if (modalEl && modalEl.classList) {
            modalEl.classList.remove('visible');
        }
        var dismissBtn = document.getElementById('btn-kofi-dismiss');
        if (dismissBtn && dismissBtn.classList) {
            dismissBtn.classList.remove('focused');
        }
        if (settingsOpen && typeof updateSettingsFocus === 'function') {
            updateSettingsFocus();
        }
        if (pendingReleaseNotifyAfterKofi) {
            var queuedInfo = pendingReleaseNotifyAfterKofi;
            pendingReleaseNotifyAfterKofi = null;
            openReleaseNotifyModal(queuedInfo);
        }
    }

    function maybeShowOneTimeKofiPrompt() {
        var alreadySeen = null;
        try {
            alreadySeen = localStorage.getItem(KOFI_PROMPT_STORAGE_KEY);
        } catch (eKofiRead) {
            alreadySeen = null;
        }
        if (alreadySeen === '1') {
            return false;
        }
        if (exitModalOpen || pinModalOpen || kofiModalOpen || releaseNotifyModalOpen) {
            return false;
        }
        return openKofiSupportModal();
    }

    function compareReleaseVersions(latestVer, currentVer) {
        var normA = String(latestVer || '').trim().replace(/^v/i, '').split('-')[0].split('+')[0];
        var normB = String(currentVer || '').trim().replace(/^v/i, '').split('-')[0].split('+')[0];
        var partsA = normA ? normA.split('.') : [];
        var partsB = normB ? normB.split('.') : [];
        var maxLen = Math.max(partsA.length, partsB.length);
        for (var i = 0; i < maxLen; i++) {
            var numA = parseInt(partsA[i] || '0', 10);
            var numB = parseInt(partsB[i] || '0', 10);
            if (isNaN(numA)) { numA = 0; }
            if (isNaN(numB)) { numB = 0; }
            if (numA > numB) { return 1; }
            if (numA < numB) { return -1; }
        }
        return 0;
    }

    function applyGithubReleaseStatusUi(info) {
        var statusEl = document.getElementById('about-release-status');
        var bannerEl = document.getElementById('about-release-banner');
        var bannerTitleEl = document.getElementById('about-release-banner-title');
        var bannerDescEl = document.getElementById('about-release-banner-desc');
        if (!info) {
            return;
        }
        var _t = function(k, vars, fb) {
            if (typeof window !== 'undefined' && window.VortixI18n && typeof window.VortixI18n.t === 'function') {
                return window.VortixI18n.t(k, vars);
            }
            return fb;
        };
        if (statusEl) {
            statusEl.classList.remove('about-release-status-new', 'about-release-status-ok');
            if (info.state === 'checking') {
                statusEl.textContent = _t('checking_releases', null, 'Checking GitHub Releases...');
            } else if (info.state === 'error') {
                statusEl.textContent = _t('release_unreachable', { ver: VORTIX_APP_VERSION }, 'Unable to reach GitHub right now (installed: v' + VORTIX_APP_VERSION + ')');
            } else if (info.hasUpdate) {
                statusEl.textContent = _t('release_new_status', { ver: info.latestVersion }, 'New release v' + info.latestVersion + ' available — Update via Apps2Samsung');
                statusEl.classList.add('about-release-status-new');
            } else {
                statusEl.textContent = _t('up_to_date', { ver: VORTIX_APP_VERSION }, 'Up to date (v' + VORTIX_APP_VERSION + ')');
                statusEl.classList.add('about-release-status-ok');
            }
        }
        if (bannerEl) {
            if (info.hasUpdate) {
                bannerEl.style.display = 'block';
                if (bannerTitleEl) {
                    bannerTitleEl.textContent = _t('release_banner_title', { ver: info.latestVersion }, 'New Release v' + info.latestVersion + ' Available on GitHub');
                }
                if (bannerDescEl) {
                    bannerDescEl.textContent = _t('release_banner_desc', { cur: VORTIX_APP_VERSION, latest: info.latestVersion }, 'You are running v' + VORTIX_APP_VERSION + '. Open Apps2Samsung to update VortixTV to v' + info.latestVersion + '.');
                }
            } else {
                bannerEl.style.display = 'none';
            }
        }
    }

    function clearReleaseNotifyTimers() {
        if (releaseNotifyAutoCloseTimer && typeof clearTimeout === 'function') {
            clearTimeout(releaseNotifyAutoCloseTimer);
        }
        releaseNotifyAutoCloseTimer = null;
        if (releaseNotifyCountdownTimer && typeof clearInterval === 'function') {
            clearInterval(releaseNotifyCountdownTimer);
        }
        releaseNotifyCountdownTimer = null;
    }

    function renderReleaseNotifyHintText() {
        var hintEl = document.getElementById('release-notify-hint');
        if (hintEl) {
            var sec = Math.max(0, releaseNotifyRemainingSec);
            var fallback = 'Auto-closing in ' + sec + 's \u2022 OK / BACK: Dismiss';
            hintEl.textContent = (typeof tr === 'function')
                ? tr('release_notify_autoclose', { sec: sec }, fallback)
                : fallback;
        }
    }

    function openReleaseNotifyModal(releaseInfo) {
        var modalEl = document.getElementById('release-notify-modal');
        if (!modalEl || !releaseInfo || !releaseInfo.latestVersion) {
            return false;
        }
        clearReleaseNotifyTimers();
        releasePromptShownForVersion = String(releaseInfo.latestVersion);
        var seenKey = 'vortixtv_release_prompt_seen_' + String(releaseInfo.latestVersion);
        safeSetStorage(seenKey, '1');
        var curEl = document.getElementById('release-notify-current');
        if (curEl) {
            curEl.textContent = 'v' + VORTIX_APP_VERSION;
        }
        var latEl = document.getElementById('release-notify-latest');
        if (latEl) {
            latEl.textContent = 'v' + releaseInfo.latestVersion;
        }
        var descEl = document.getElementById('release-notify-desc');
        if (descEl) {
            var descFallback = 'VortixTV v' + releaseInfo.latestVersion + ' is now out on GitHub. Open Apps2Samsung to update the app to the latest version.';
            descEl.textContent = (typeof tr === 'function')
                ? tr('release_modal_desc_ver', { ver: releaseInfo.latestVersion }, descFallback)
                : descFallback;
        }
        releaseNotifyModalOpen = true;
        if (modalEl.classList) {
            modalEl.classList.add('visible');
        }
        var okBtn = document.getElementById('btn-release-notify-dismiss');
        if (okBtn && okBtn.classList) {
            okBtn.classList.add('focused');
        }
        releaseNotifyRemainingSec = 10;
        renderReleaseNotifyHintText();
        if (typeof setInterval === 'function') {
            releaseNotifyCountdownTimer = setInterval(function() {
                if (!releaseNotifyModalOpen) {
                    clearReleaseNotifyTimers();
                    return;
                }
                releaseNotifyRemainingSec = Math.max(0, releaseNotifyRemainingSec - 1);
                renderReleaseNotifyHintText();
                if (releaseNotifyRemainingSec <= 0) {
                    closeReleaseNotifyModal();
                }
            }, 1000);
        }
        if (typeof setTimeout === 'function') {
            releaseNotifyAutoCloseTimer = setTimeout(function() {
                if (releaseNotifyModalOpen) {
                    closeReleaseNotifyModal();
                }
            }, 10000);
        }
        return true;
    }

    function closeReleaseNotifyModal() {
        clearReleaseNotifyTimers();
        releaseNotifyModalOpen = false;
        var modalEl = document.getElementById('release-notify-modal');
        if (modalEl && modalEl.classList) {
            modalEl.classList.remove('visible');
        }
        var okBtn = document.getElementById('btn-release-notify-dismiss');
        if (okBtn && okBtn.classList) {
            okBtn.classList.remove('focused');
        }
        if (settingsOpen && typeof updateSettingsFocus === 'function') {
            updateSettingsFocus();
        }
    }

    function checkLatestGithubRelease(opts) {
        var options = opts || {};
        var promptIfNew = Boolean(options.promptIfNew);
        var manual = Boolean(options.manual);
        if (manual || !latestGithubReleaseInfo) {
            applyGithubReleaseStatusUi({ state: 'checking', hasUpdate: false });
        }
        if (typeof fetch !== 'function') {
            var noFetchInfo = { state: 'error', hasUpdate: false, currentVersion: VORTIX_APP_VERSION };
            applyGithubReleaseStatusUi(noFetchInfo);
            return Promise.resolve(noFetchInfo);
        }
        return fetch(GITHUB_RELEASES_API_URL, {
            method: 'GET',
            headers: { 'Accept': 'application/vnd.github+json' }
        }).then(function(res) {
            if (!res || !res.ok) {
                throw new Error('HTTP ' + (res ? res.status : 'ERR'));
            }
            return res.json();
        }).then(function(data) {
            var rawTag = String((data && (data.tag_name || data.name)) || '').trim();
            var cleanLatest = rawTag.replace(/^v/i, '');
            if (!cleanLatest) {
                throw new Error('Missing release tag');
            }
            var hasUpdate = compareReleaseVersions(cleanLatest, VORTIX_APP_VERSION) > 0;
            var info = {
                state: 'ready',
                hasUpdate: hasUpdate,
                latestVersion: cleanLatest,
                currentVersion: VORTIX_APP_VERSION,
                releaseUrl: String((data && data.html_url) || (APP_GITHUB_URL + '/releases/latest'))
            };
            latestGithubReleaseInfo = info;
            applyGithubReleaseStatusUi(info);
            if (hasUpdate && promptIfNew) {
                if (manual || releasePromptShownForVersion !== cleanLatest) {
                    if (kofiModalOpen) {
                        pendingReleaseNotifyAfterKofi = info;
                    } else if (!exitModalOpen && !pinModalOpen && !releaseNotifyModalOpen) {
                        openReleaseNotifyModal(info);
                    }
                }
            } else if (manual && !hasUpdate && typeof showToast === 'function') {
                showToast('VortixTV v' + VORTIX_APP_VERSION + ' is up to date');
            }
            return info;
        }).catch(function() {
            var errInfo = { state: 'error', hasUpdate: false, currentVersion: VORTIX_APP_VERSION };
            applyGithubReleaseStatusUi(errInfo);
            if (manual && typeof showToast === 'function') {
                showToast('Could not check GitHub Releases right now');
            }
            return errInfo;
        });
    }

    var btnKofiDismissEl = document.getElementById('btn-kofi-dismiss');
    if (btnKofiDismissEl) {
        btnKofiDismissEl.onclick = function() {
            closeKofiSupportModal();
        };
    }
    var btnReleaseNotifyDismissEl = document.getElementById('btn-release-notify-dismiss');
    if (btnReleaseNotifyDismissEl) {
        btnReleaseNotifyDismissEl.onclick = function() {
            closeReleaseNotifyModal();
        };
    }
    if (btnAboutReleaseCheckEl) {
        btnAboutReleaseCheckEl.onclick = function() {
            checkLatestGithubRelease({ promptIfNew: true, manual: true });
        };
    }

    if (btnTestConnEl) {
        btnTestConnEl.onclick = function() { testCurrentSettingsConnection(); };
    }
    if (btnRestartEl) {
        btnRestartEl.onclick = function() { rebootApp(); };
    }
    if (btnCancelEl) {
        btnCancelEl.onclick = function() { closeSettings(); };
    }
    if (btnBackupExportEl) {
        btnBackupExportEl.onclick = function() { exportBackupJson(); };
    }
    if (btnBackupImportEl) {
        btnBackupImportEl.onclick = function() { importBackupJson(); };
    }
    if (lanSetupBannerEl) {
        lanSetupBannerEl.onclick = function() {
            var urlTxt = (lanSetupUrlEl && lanSetupUrlEl.textContent) ? lanSetupUrlEl.textContent.trim() : (api.proxyUrl + '/setup');
            if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(urlTxt).catch(function() {});
            }
            showToast('📱 Remote Setup URL: ' + urlTxt);
        };
    }

    // =========================================================================
    // v2.1.0 On-Screen ISO/IEC 18004 Vector QR Generator (Version 2, 25x25 + 2-module quiet zone)
    // Includes full GF(256) Reed-Solomon Error Correction (10 EC codewords) & 0x77c4 Format Info
    // =========================================================================
    var QR_GF_EXP = new Array(512);
    var QR_GF_LOG = new Array(256);
    (function initQrGaloisField() {
        var x = 1;
        var i;
        for (i = 0; i < 256; i++) {
            QR_GF_LOG[i] = 0;
        }
        for (i = 0; i < 255; i++) {
            QR_GF_EXP[i] = x;
            QR_GF_LOG[x] = i;
            x = x << 1;
            if (x & 0x100) {
                x = x ^ 0x11d;
            }
        }
        for (i = 255; i < 512; i++) {
            QR_GF_EXP[i] = QR_GF_EXP[i - 255];
        }
    })();

    function qrGfMul(a, b) {
        if (a === 0 || b === 0) {
            return 0;
        }
        return QR_GF_EXP[QR_GF_LOG[a] + QR_GF_LOG[b]];
    }

    function qrRsEncode(dataBytes, ecLen) {
        var gen = [1];
        var i, j;
        for (i = 0; i < ecLen; i++) {
            var next = new Array(gen.length + 1);
            for (j = 0; j < next.length; j++) {
                next[j] = 0;
            }
            var root = QR_GF_EXP[i];
            for (j = 0; j < gen.length; j++) {
                next[j] = next[j] ^ gen[j];
                next[j + 1] = next[j + 1] ^ qrGfMul(gen[j], root);
            }
            gen = next;
        }
        var msg = new Array(dataBytes.length + ecLen);
        for (i = 0; i < msg.length; i++) {
            msg[i] = i < dataBytes.length ? dataBytes[i] : 0;
        }
        for (i = 0; i < dataBytes.length; i++) {
            var coef = msg[i];
            if (coef !== 0) {
                for (j = 0; j < gen.length; j++) {
                    msg[i + j] = msg[i + j] ^ qrGfMul(gen[j], coef);
                }
            }
        }
        return msg.slice(dataBytes.length);
    }

    function generateQrSvgVersion2(text, sizePx) {
        var px = sizePx || 248;
        var payload = String(text || 'http://127.0.0.1:3001/setup').slice(0, 32);
        var size = 25;
        var dataCapacity = 34;
        var ecCodewords = 10;
        var quiet = 2;
        var total = size + quiet * 2;
        var bits = [];
        function pushBits(val, len) {
            for (var b = len - 1; b >= 0; b--) {
                bits.push((val >> b) & 1);
            }
        }
        pushBits(4, 4);
        pushBits(payload.length, 8);
        for (var p = 0; p < payload.length; p++) {
            pushBits(payload.charCodeAt(p) & 0xff, 8);
        }
        var maxBits = dataCapacity * 8;
        var term = Math.min(4, maxBits - bits.length);
        pushBits(0, term);
        while (bits.length % 8 !== 0) {
            bits.push(0);
        }
        var dataBytes = new Array(dataCapacity);
        var byteLen = bits.length / 8;
        for (var bi = 0; bi < byteLen; bi++) {
            var byteVal = 0;
            for (var bit = 0; bit < 8; bit++) {
                byteVal = (byteVal << 1) | bits[bi * 8 + bit];
            }
            dataBytes[bi] = byteVal;
        }
        var padToggle = true;
        for (var pi = byteLen; pi < dataCapacity; pi++) {
            dataBytes[pi] = padToggle ? 0xec : 0x11;
            padToggle = !padToggle;
        }
        var ecBytes = qrRsEncode(dataBytes, ecCodewords);
        var allCodewords = dataBytes.concat(ecBytes);
        var totalBits = [];
        for (var ci = 0; ci < allCodewords.length; ci++) {
            for (var cb = 7; cb >= 0; cb--) {
                totalBits.push((allCodewords[ci] >> cb) & 1);
            }
        }

        var matrix = [];
        var reserved = [];
        for (var r = 0; r < size; r++) {
            var row = [];
            var resRow = [];
            for (var c = 0; c < size; c++) {
                row.push(0);
                resRow.push(false);
            }
            matrix.push(row);
            reserved.push(resRow);
        }
        function placeFinder(row0, col0) {
            for (var dr = -1; dr <= 7; dr++) {
                for (var dc = -1; dc <= 7; dc++) {
                    var rr = row0 + dr;
                    var cc = col0 + dc;
                    if (rr >= 0 && rr < size && cc >= 0 && cc < size) {
                        var inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (dr === 0 || dr === 6 || dc === 0 || dc === 6);
                        var inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
                        matrix[rr][cc] = (inOuter || inInner) ? 1 : 0;
                        reserved[rr][cc] = true;
                    }
                }
            }
        }
        placeFinder(0, 0);
        placeFinder(0, size - 7);
        placeFinder(size - 7, 0);
        for (var ar = -2; ar <= 2; ar++) {
            for (var ac = -2; ac <= 2; ac++) {
                var rrA = 18 + ar;
                var ccA = 18 + ac;
                var darkA = Math.max(Math.abs(ar), Math.abs(ac)) !== 1;
                matrix[rrA][ccA] = darkA ? 1 : 0;
                reserved[rrA][ccA] = true;
            }
        }
        for (var i = 8; i < size - 8; i++) {
            if (!reserved[6][i]) {
                matrix[6][i] = (i % 2 === 0) ? 1 : 0;
                reserved[6][i] = true;
            }
            if (!reserved[i][6]) {
                matrix[i][6] = (i % 2 === 0) ? 1 : 0;
                reserved[i][6] = true;
            }
        }
        matrix[size - 8][8] = 1;
        reserved[size - 8][8] = true;
        for (var fi = 0; fi < 9; fi++) {
            reserved[8][fi] = true;
            reserved[fi][8] = true;
        }
        for (var fj = 0; fj < 8; fj++) {
            reserved[8][size - 1 - fj] = true;
            reserved[size - 1 - fj][8] = true;
        }

        var bitCursor = 0;
        var upward = true;
        for (var col = size - 1; col >= 1; col -= 2) {
            if (col === 6) {
                col = 5;
            }
            for (var step = 0; step < size; step++) {
                var rowIdx = upward ? (size - 1 - step) : step;
                for (var dx = 0; dx < 2; dx++) {
                    var cx = col - dx;
                    if (!reserved[rowIdx][cx]) {
                        var bitVal = bitCursor < totalBits.length ? totalBits[bitCursor++] : 0;
                        var masked = ((rowIdx + cx) % 2 === 0) ? (bitVal ^ 1) : bitVal;
                        matrix[rowIdx][cx] = masked;
                    }
                }
            }
            upward = !upward;
        }

        var formatBits = 0x77c4;
        for (var f0 = 0; f0 < 6; f0++) {
            matrix[8][f0] = (formatBits >> (14 - f0)) & 1;
        }
        matrix[8][7] = (formatBits >> 8) & 1;
        matrix[8][8] = (formatBits >> 7) & 1;
        matrix[7][8] = (formatBits >> 6) & 1;
        for (var f1 = 0; f1 < 6; f1++) {
            matrix[5 - f1][8] = (formatBits >> f1) & 1;
        }
        for (var f2 = 0; f2 < 8; f2++) {
            matrix[8][size - 1 - f2] = (formatBits >> f2) & 1;
        }
        for (var f3 = 0; f3 < 7; f3++) {
            matrix[size - 7 + f3][8] = (formatBits >> (14 - f3)) & 1;
        }

        var pathParts = [];
        for (var y = 0; y < size; y++) {
            for (var x = 0; x < size; x++) {
                if (matrix[y][x] === 1) {
                    pathParts.push('M' + (x + quiet) + ',' + (y + quiet) + 'h1v1h-1z');
                }
            }
        }
        return '<svg xmlns="http://www.w3.org/2000/svg" width="' + px + '" height="' + px + '" viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges" role="img" aria-label="Setup QR Code"><rect width="' + total + '" height="' + total + '" fill="#ffffff" rx="1.5"/><path d="' + pathParts.join('') + '" fill="#090d16"/></svg>';
    }

    var hardwareTvLanIp = '';
    function discoverHardwareTvLanIp() {
        try {
            if (typeof webapis !== 'undefined' && webapis.network && typeof webapis.network.getIp === 'function') {
                var hwIp = String(webapis.network.getIp() || '').trim();
                if (hwIp && hwIp !== '127.0.0.1' && hwIp !== '0.0.0.0' && /^\d{1,3}(\.\d{1,3}){3}$/.test(hwIp)) {
                    hardwareTvLanIp = hwIp;
                    return hwIp;
                }
            }
        } catch (eNet) {}
        return hardwareTvLanIp || '';
    }

    // =========================================================================
    // v2.1.0 High-DPI Studio Avatars (avG0_0 .. avG0_6)
    // Pre-cached at startup for zero per-render heap allocation (<380MB DDR budget)
    // =========================================================================
    var NETFLIX_AVATAR_URIS = ["data:image/jpeg;base64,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","data:image/jpeg;base64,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","data:image/jpeg;base64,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","data:image/jpeg;base64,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","data:image/jpeg;base64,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","data:image/jpeg;base64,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","data:image/jpeg;base64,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"];
    var NETFLIX_AVATAR_PALETTES = [
        ["#e50914", "#831010"],
        ["#f59e0b", "#b45309"],
        ["#06b6d4", "#0284c7"],
        ["#64748b", "#334155"],
        ["#10b981", "#047857"],
        ["#8b5cf6", "#4c1d95"],
        ["#ec4899", "#3b82f6"]
    ];
    var NETFLIX_AVATAR_SVG_CACHE = (function() {
        var cache = [];
        for (var idx = 0; idx < 7; idx++) {
            var gradId = "avG0_" + idx;
            var pal = NETFLIX_AVATAR_PALETTES[idx] || NETFLIX_AVATAR_PALETTES[0];
            var dataUri = NETFLIX_AVATAR_URIS[idx] || NETFLIX_AVATAR_URIS[0];
            var fallbackMonsterArt =
                "<circle cx=\"36\" cy=\"46\" r=\"8.5\" fill=\"#090d16\"/>" +
                "<circle cx=\"84\" cy=\"46\" r=\"8.5\" fill=\"#090d16\"/>" +
                "<circle cx=\"38.5\" cy=\"43.5\" r=\"3\" fill=\"#ffffff\"/>" +
                "<circle cx=\"86.5\" cy=\"43.5\" r=\"3\" fill=\"#ffffff\"/>" +
                "<circle cx=\"25\" cy=\"56\" r=\"2\" fill=\"rgba(255,255,255,0.88)\"/>" +
                "<circle cx=\"30\" cy=\"59\" r=\"2\" fill=\"rgba(255,255,255,0.88)\"/>" +
                "<circle cx=\"24\" cy=\"61\" r=\"2\" fill=\"rgba(255,255,255,0.88)\"/>" +
                "<circle cx=\"90\" cy=\"56\" r=\"2\" fill=\"rgba(255,255,255,0.88)\"/>" +
                "<circle cx=\"95\" cy=\"59\" r=\"2\" fill=\"rgba(255,255,255,0.88)\"/>" +
                "<circle cx=\"89\" cy=\"61\" r=\"2\" fill=\"rgba(255,255,255,0.88)\"/>" +
                "<path d=\"M 38 69 Q 62 82 84 67\" fill=\"none\" stroke=\"#090d16\" stroke-width=\"6\" stroke-linecap=\"round\"/>";
            var imgLayer = "<image href=\"" + dataUri + "\" x=\"0\" y=\"0\" width=\"120\" height=\"120\" preserveAspectRatio=\"xMidYMid slice\"/>";
            var kidsBadge = (idx === 6) ?
                "<rect x=\"22\" y=\"92\" width=\"76\" height=\"22\" rx=\"6\" fill=\"rgba(15,23,42,0.82)\" stroke=\"rgba(255,255,255,0.45)\" stroke-width=\"1.2\"/>" +
                  "<text x=\"60\" y=\"108\" text-anchor=\"middle\" fill=\"#ffffff\" font-family=\"sans-serif\" font-weight=\"900\" font-size=\"13\" letter-spacing=\"2.5\">KIDS</text>" :
                "";
            cache.push(
                "<svg class=\"profile-avatar-svg\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 120 120\">" +
                "<defs>" +
                "<linearGradient id=\"" + gradId + "\" x1=\"0%\" y1=\"0%\" x2=\"100%\" y2=\"100%\">" +
                "<stop offset=\"0%\" stop-color=\"" + pal[0] + "\"/><stop offset=\"100%\" stop-color=\"" + pal[1] + "\"/>" +
                "</linearGradient>" +
                "</defs>" +
                "<rect width=\"120\" height=\"120\" fill=\"url(#" + gradId + ")\"/>" +
                fallbackMonsterArt +
                imgLayer +
                kidsBadge +
                "</svg>"
            );
        }
        return cache;
    })();
    function renderProfileAvatarSvg(avatarIdx) {
        var idx = Math.max(0, Math.min(6, Number(avatarIdx) || 0));
        return NETFLIX_AVATAR_SVG_CACHE[idx] || NETFLIX_AVATAR_SVG_CACHE[0];
    }

    var lastProfileCardIdx = 0;
    function getProfilePickerTotalCount() {
        return (Array.isArray(profiles) ? profiles.length : 0) + 2;
    }

    function formatProfileSubtitle(prof) {
        if (!prof) {
            return '';
        }
        var pType = String(prof.type || 'stalker').toLowerCase();
        if (pType === 'xtream') {
            var u = String(prof.xtreamUser || '').trim();
            var h = String(prof.xtreamUrl || '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
            return u ? (u + (h ? ' @ ' + h : '')) : (h || 'Xtream Codes API');
        }
        if (pType === 'm3u') {
            if (prof.m3uFileName) {
                return prof.m3uFileName;
            }
            var m = String(prof.m3uUrl || '').replace(/^https?:\/\//i, '');
            return m || 'M3U Playlist';
        }
        return String(prof.mac || '00:1A:79:A4:B2:C9');
    }

    function computeProfileGridVerticalTarget(cardMetrics, currentIdx, direction) {
        if (!Array.isArray(cardMetrics) || cardMetrics.length === 0 || currentIdx < 0 || currentIdx >= cardMetrics.length) {
            return -1;
        }
        var cur = cardMetrics[currentIdx];
        var curTop = cur.top;
        var curCx = cur.cx;
        var rowTolerance = 28;
        var candidateRowTop = null;
        var i;
        for (i = 0; i < cardMetrics.length; i++) {
            var m = cardMetrics[i];
            if (direction > 0) {
                if (m.top > curTop + rowTolerance) {
                    if (candidateRowTop === null || m.top < candidateRowTop) {
                        candidateRowTop = m.top;
                    }
                }
            } else {
                if (m.top < curTop - rowTolerance) {
                    if (candidateRowTop === null || m.top > candidateRowTop) {
                        candidateRowTop = m.top;
                    }
                }
            }
        }
        if (candidateRowTop === null) {
            return -1;
        }
        var bestIdx = -1;
        var bestDist = Infinity;
        for (i = 0; i < cardMetrics.length; i++) {
            var c = cardMetrics[i];
            if (Math.abs(c.top - candidateRowTop) <= rowTolerance) {
                var dx = Math.abs(c.cx - curCx);
                if (dx < bestDist) {
                    bestDist = dx;
                    bestIdx = i;
                }
            }
        }
        return bestIdx;
    }

    function getProfilePickerCardMetrics() {
        var gridEl = document.getElementById('profile-picker-grid');
        if (!gridEl) {
            return [];
        }
        var cards = gridEl.querySelectorAll('.profile-picker-card');
        var metrics = [];
        for (var i = 0; i < cards.length; i++) {
            var el = cards[i];
            var top = el.offsetTop;
            var cx = el.offsetLeft + (el.offsetWidth / 2);
            metrics.push({ idx: i, top: top, cx: cx });
        }
        return metrics;
    }

    function renderProfilePickerGrid() {
        var gridEl = document.getElementById('profile-picker-grid');
        var manageBtnEl = document.getElementById('btn-manage-profiles');
        if (!gridEl) {
            return;
        }
        var prevScrollTop = gridEl.scrollTop || 0;
        gridEl.innerHTML = '';
        var list = Array.isArray(profiles) ? profiles : [];
        var addIdx = list.length;
        var manageIdx = list.length + 1;
        var focusedCardEl = null;

        function createProfilePickerCard(idx, prof) {
            var card = document.createElement('div');
            var isFocused = (profilePickerIdx === idx);
            var isActive = (prof.id === activeProfileId);
            card.className = 'profile-picker-card' + (isFocused ? ' focused' : '');
            if (isFocused) {
                focusedCardEl = card;
            }

            var avatarBox = document.createElement('div');
            avatarBox.className = 'profile-avatar-box';
            var isKids = /kid|child/i.test(prof.name || '');
            var avatarNum = isKids ? 6 : (typeof prof.avatarIdx === 'number' ? prof.avatarIdx : (idx % 6));
            var pType = String(prof.type || 'stalker').toUpperCase();
            var activeBadgeHtml = isActive ? '<span class="profile-active-tag">ACTIVE</span>' : '';
            var provBadgeHtml = '<span class="profile-prov-tag">' + pType + '</span>';
            avatarBox.innerHTML = renderProfileAvatarSvg(avatarNum) + activeBadgeHtml + provBadgeHtml;
            card.appendChild(avatarBox);

            var nameEl = document.createElement('div');
            nameEl.className = 'profile-card-name';
            nameEl.textContent = prof.name || ('Profile ' + (idx + 1));
            card.appendChild(nameEl);

            var subEl = document.createElement('div');
            subEl.className = 'profile-card-sub';
            subEl.textContent = formatProfileSubtitle(prof);
            card.appendChild(subEl);

            card.onclick = function(ev) {
                ev.stopPropagation();
                profilePickerIdx = idx;
                lastProfileCardIdx = idx;
                renderProfilePickerGrid();
                var wasAlreadyLoaded = (prof.id === activeProfileId && liveGenres.length > 3 && (allChannels.length > 0 || liveGenrePaged));
                closeProfilePickerModal();
                if (isProfileConfigured(prof)) {
                    if (!wasAlreadyLoaded) {
                        activateProfileAndConnect(prof);
                    }
                } else {
                    editingProfileIndex = idx;
                    openSettings();
                }
            };
            return card;
        }

        for (var i = 0; i < list.length; i++) {
            gridEl.appendChild(createProfilePickerCard(i, list[i]));
        }

        var addCard = document.createElement('div');
        addCard.className = 'profile-picker-card add-profile-card' + (profilePickerIdx === addIdx ? ' focused' : '');
        if (profilePickerIdx === addIdx) {
            focusedCardEl = addCard;
        }
        addCard.innerHTML =
            '<div class="profile-avatar-box"><div class="profile-add-circle">+</div></div>' +
            '<div class="profile-card-name">Add Profile</div>' +
            '<div class="profile-card-sub">New Portal / Playlist</div>';
        addCard.onclick = function(ev) {
            ev.stopPropagation();
            profilePickerIdx = addIdx;
            lastProfileCardIdx = addIdx;
            closeProfilePickerModal();
            openSettings();
            createNewProfileInSettings();
        };
        gridEl.appendChild(addCard);

        gridEl.scrollTop = prevScrollTop;
        if (focusedCardEl && gridEl.clientHeight > 0) {
            var cardTop = focusedCardEl.offsetTop - gridEl.offsetTop;
            var cardBottom = cardTop + focusedCardEl.offsetHeight;
            var viewTop = gridEl.scrollTop;
            var viewBottom = viewTop + gridEl.clientHeight;
            if (cardTop < viewTop) {
                gridEl.scrollTop = Math.max(0, cardTop - 10);
            } else if (cardBottom > viewBottom) {
                gridEl.scrollTop = cardBottom - gridEl.clientHeight + 10;
            }
        }

        if (manageBtnEl) {
            if (profilePickerIdx === manageIdx) {
                manageBtnEl.classList.add('focused');
            } else {
                manageBtnEl.classList.remove('focused');
            }
            manageBtnEl.onclick = function(ev) {
                ev.stopPropagation();
                if (lastProfileCardIdx < list.length) {
                    editingProfileIndex = lastProfileCardIdx;
                }
                closeProfilePickerModal();
                openSettings();
            };
        }
    }

    function openProfilePickerModal() {
        loadProfiles();
        if (searchOpen) {
            closeSearch();
        }
        if (settingsOpen) {
            closeSettings();
        }
        profilePickerOpen = true;
        profilePickerIdx = 0;
        for (var i = 0; i < profiles.length; i++) {
            if (profiles[i].id === activeProfileId) {
                profilePickerIdx = i;
                break;
            }
        }
        lastProfileCardIdx = profilePickerIdx;
        renderProfilePickerGrid();
        var modalEl = document.getElementById('profile-picker-modal');
        if (modalEl) {
            modalEl.style.display = '';
            modalEl.classList.add('visible');
        }
        updateContextualHelpBar();
    }

    function closeProfilePickerModal() {
        profilePickerOpen = false;
        var modalEl = document.getElementById('profile-picker-modal');
        if (modalEl) {
            modalEl.classList.remove('visible');
            modalEl.style.display = '';
        }
        if (modes[modeIdx] && modes[modeIdx].id === 'profiles') {
            modeIdx = lastContentModeIdx || getModeIndexById('live');
            renderModes();
        }
        updateContextualHelpBar();
    }

    var lanSetupPin = '';
    function getOrInitLanSetupPin() {
        if (lanSetupPin && /^\d{4}$/.test(lanSetupPin)) {
            return lanSetupPin;
        }
        try {
            var savedPin = sessionStorage.getItem('vortixtv_lan_pin') || localStorage.getItem('vortixtv_lan_pin') || '';
            if (/^\d{4}$/.test(savedPin)) {
                lanSetupPin = savedPin;
                return lanSetupPin;
            }
        } catch (ePinRead) {}
        var randVal = Math.floor(1000 + Math.random() * 9000);
        try {
            if (typeof window.crypto !== 'undefined' && window.crypto.getRandomValues) {
                var arr = new Uint32Array(1);
                window.crypto.getRandomValues(arr);
                randVal = 1000 + (arr[0] % 9000);
            }
        } catch (eCry) {}
        lanSetupPin = String(randVal);
        try {
            sessionStorage.setItem('vortixtv_lan_pin', lanSetupPin);
            localStorage.setItem('vortixtv_lan_pin', lanSetupPin);
        } catch (ePinSave) {}
        return lanSetupPin;
    }

    function ensureLanPinBadgeDom() {
        var pinBadgeEl = document.getElementById('lan-pairing-pin-badge') || document.getElementById('lan-setup-pin-badge');
        if (pinBadgeEl) {
            return pinBadgeEl;
        }
        var bannerEl = document.getElementById('lan-setup-banner');
        if (!bannerEl) {
            return null;
        }
        var metaEl = bannerEl.querySelector('.lan-setup-meta') || bannerEl.querySelector('.lan-setup-right') || bannerEl;
        var pinSpan = document.createElement('span');
        pinSpan.id = 'lan-pairing-pin-badge';
        pinSpan.className = 'lan-setup-pill lan-pin-pill';
        metaEl.insertBefore(pinSpan, metaEl.firstChild);
        return pinSpan;
    }

    // 380MB DDR RAM Budget Enforcer (Periodic + Mode Switch Cache Trimmer)
    function enforceTizenRamBudget() {
        try {
            var legacyRamProfile = Boolean(typeof isLegacyTizen4Device !== 'undefined' && isLegacyTizen4Device);
            var maxShortEpg = legacyRamProfile ? 30 : 60;
            var keepShortEpg = legacyRamProfile ? 20 : 45;
            var shortKeys = Object.keys(shortEpgCache);
            if (shortKeys.length > maxShortEpg) {
                for (var s = 0; s < shortKeys.length - keepShortEpg; s++) {
                    delete shortEpgCache[shortKeys[s]];
                }
                shortEpgKeys = Object.keys(shortEpgCache);
            }
            var maxFullEpg = legacyRamProfile ? 8 : 15;
            var keepFullEpg = legacyRamProfile ? 5 : 10;
            var fullKeys = Object.keys(fullEpgCache);
            if (fullKeys.length > maxFullEpg) {
                for (var f = 0; f < fullKeys.length - keepFullEpg; f++) {
                    delete fullEpgCache[fullKeys[f]];
                }
            }
            var maxVodMeta = legacyRamProfile ? 20 : 40;
            var keepVodMeta = legacyRamProfile ? 12 : 25;
            var vodMetaKeys = Object.keys(vodExtendedMetaCache);
            if (vodMetaKeys.length > maxVodMeta) {
                for (var v = 0; v < vodMetaKeys.length - keepVodMeta; v++) {
                    delete vodExtendedMetaCache[vodMetaKeys[v]];
                }
            }
            var b64Keys = Object.keys(xtreamB64DecodeCache);
            if (b64Keys.length > (legacyRamProfile ? 150 : 300)) {
                xtreamB64DecodeCache = {};
            }
            var xmlKeys = Object.keys(xmltvCache);
            if (xmlKeys.length > (legacyRamProfile ? 2 : 3)) {
                for (var x = 0; x < xmlKeys.length - (legacyRamProfile ? 1 : 2); x++) {
                    delete xmltvCache[xmlKeys[x]];
                }
            }
            var rawM3uKeys = Object.keys(m3uRawMemoryCache);
            for (var m = 0; m < rawM3uKeys.length; m++) {
                var mKey = rawM3uKeys[m];
                if (mKey !== activeProfileId || (m3uRawMemoryCache[mKey] && m3uRawMemoryCache[mKey].length > 120000)) {
                    delete m3uRawMemoryCache[mKey];
                }
            }
            if (!epgModalOpen) {
                var epgGridKeys = Object.keys(epgGridProgramsByCh);
                if (epgGridKeys.length > (legacyRamProfile ? 20 : 40)) {
                    for (var eg = 0; eg < epgGridKeys.length - (legacyRamProfile ? 12 : 30); eg++) {
                        delete epgGridProgramsByCh[epgGridKeys[eg]];
                    }
                }
            }
            if (typeof shakaSafeMaxHeightByUrl === 'object' && shakaSafeMaxHeightByUrl) {
                var shakaCapKeys = Object.keys(shakaSafeMaxHeightByUrl);
                if (shakaCapKeys.length > 40) {
                    for (var sck = 0; sck < shakaCapKeys.length - 25; sck++) {
                        delete shakaSafeMaxHeightByUrl[shakaCapKeys[sck]];
                    }
                }
            }
            if (Object.keys(inFlightShortEpgPromises).length > 80) {
                inFlightShortEpgPromises = {};
            }
            var maxProbeCache = legacyRamProfile ? 25 : 50;
            var keepProbeCache = legacyRamProfile ? 15 : 30;
            var probeCacheKeys = Object.keys(previewTrackProbeCache);
            if (probeCacheKeys.length > maxProbeCache) {
                for (var pk = 0; pk < probeCacheKeys.length - keepProbeCache; pk++) {
                    delete previewTrackProbeCache[probeCacheKeys[pk]];
                }
            }
            var resolvedUrlKeys = Object.keys(previewResolvedUrlCache);
            if (resolvedUrlKeys.length > maxProbeCache) {
                for (var rk = 0; rk < resolvedUrlKeys.length - keepProbeCache; rk++) {
                    delete previewResolvedUrlCache[resolvedUrlKeys[rk]];
                }
            }
        } catch (eRam) {}
    }
    var ramBudgetTimer = setInterval(enforceTizenRamBudget, isLegacyTizen4Device ? 30000 : 45000);
    var clockIntervalTimer = null;

    function stopLanRemoteSetupPolling() {
        if (lanSetupPollTimer) {
            clearInterval(lanSetupPollTimer);
            lanSetupPollTimer = null;
        }
    }
    function startLanRemoteSetupPolling() {
        stopLanRemoteSetupPolling();
        var hwIp = discoverHardwareTvLanIp();
        var currentPin = getOrInitLanSetupPin();
        var qrWrapEl = document.getElementById('lan-setup-qr-wrap');
        var pinBadgeEl = ensureLanPinBadgeDom();
        if (pinBadgeEl) {
            pinBadgeEl.textContent = '🔑 PIN: ' + currentPin;
        }
        var initialUrl = hwIp ? ('http://' + hwIp + ':3001/setup') : (api.proxyUrl + '/setup');
        if (lanSetupUrlEl && (!lanSetupUrlEl.textContent || lanSetupUrlEl.textContent.indexOf('127.0.0.1') !== -1)) {
            lanSetupUrlEl.textContent = initialUrl;
        }
        if (qrWrapEl) {
            qrWrapEl.innerHTML = generateQrSvgVersion2(initialUrl, 236);
        }
        var lanInfoSynced = false;
        function syncLanInfoWithProxy() {
            var activePin = getOrInitLanSetupPin();
            proxyFetch(api.proxyUrl + '/lan-info?pin=' + encodeURIComponent(activePin), { method: 'GET' }).then(function(r) {
                return r.json();
            }).then(function(info) {
                lanInfoSynced = true;
                var lanIp = hwIp || (info && info.ip) || '127.0.0.1';
                var portNum = (info && info.port) || 3001;
                var lanUrl = (hwIp && info && info.url && info.url.indexOf('127.0.0.1') !== -1) ?
                    ('http://' + hwIp + ':' + portNum + '/setup') :
                    ((info && (info.url || info.setupUrl)) || ('http://' + lanIp + ':' + portNum + '/setup'));
                if (lanSetupUrlEl && lanUrl) {
                    lanSetupUrlEl.textContent = lanUrl;
                }
                var liveQrEl = document.getElementById('lan-setup-qr-wrap') || qrWrapEl;
                if (liveQrEl && lanUrl) {
                    liveQrEl.innerHTML = generateQrSvgVersion2(lanUrl, 236);
                }
                var resolvedPin = (info && (info.pairingPin || info.pin)) ? String(info.pairingPin || info.pin) : activePin;
                if (resolvedPin && /^\d{4}$/.test(resolvedPin)) {
                    lanSetupPin = resolvedPin;
                    try {
                        sessionStorage.setItem('vortixtv_lan_pin', lanSetupPin);
                        localStorage.setItem('vortixtv_lan_pin', lanSetupPin);
                    } catch (eP) {}
                    var liveBadgeEl = ensureLanPinBadgeDom() || pinBadgeEl;
                    if (liveBadgeEl) {
                        liveBadgeEl.textContent = '🔑 PIN: ' + lanSetupPin;
                    }
                }
            }).catch(function() {
                var fallbackUrl = hwIp ? ('http://' + hwIp + ':3001/setup') : (api.proxyUrl + '/setup');
                if (lanSetupUrlEl) {
                    lanSetupUrlEl.textContent = fallbackUrl;
                }
                var liveQrEl = document.getElementById('lan-setup-qr-wrap') || qrWrapEl;
                if (liveQrEl) {
                    liveQrEl.innerHTML = generateQrSvgVersion2(fallbackUrl, 236);
                }
                var liveBadgeEl = ensureLanPinBadgeDom() || pinBadgeEl;
                if (liveBadgeEl) {
                    liveBadgeEl.textContent = '🔑 PIN: ' + getOrInitLanSetupPin();
                }
            });
        }
        syncLanInfoWithProxy();

        lanSetupPollTimer = setInterval(function() {
            if (!settingsOpen) {
                stopLanRemoteSetupPolling();
                return;
            }
            if (typeof document !== 'undefined' && document.hidden) {
                return;
            }
            if (!lanInfoSynced) {
                syncLanInfoWithProxy();
            }
            var pollPin = getOrInitLanSetupPin();
            proxyFetch(api.proxyUrl + '/remote-setup?consume=1&pin=' + encodeURIComponent(pollPin), { method: 'GET' }).then(function(r) {
                return r.json();
            }).then(function(data) {
                var newPin = (data && (data.pairingPin || data.pin)) ? String(data.pairingPin || data.pin) : '';
                if (newPin && /^\d{4}$/.test(newPin)) {
                    lanSetupPin = newPin;
                    try {
                        sessionStorage.setItem('vortixtv_lan_pin', lanSetupPin);
                        localStorage.setItem('vortixtv_lan_pin', lanSetupPin);
                    } catch (ePinSync) {}
                    var liveBadgeEl = ensureLanPinBadgeDom() || pinBadgeEl;
                    if (liveBadgeEl) {
                        liveBadgeEl.textContent = '🔑 PIN: ' + lanSetupPin;
                    }
                }
                if (data && data.pendingSubtitle) {
                    applyReceivedExternalSubtitle(data.pendingSubtitle, false);
                }
                if (data && data.pendingIntegrations && typeof data.pendingIntegrations === 'object') {
                    var pInt = data.pendingIntegrations;
                    if (pInt.tmdbApiKey !== undefined) safeSetStorage('cfg_tmdb_api_key', String(pInt.tmdbApiKey || '').trim());
                    if (pInt.traktUser !== undefined) safeSetStorage('cfg_trakt_user', String(pInt.traktUser || '').trim());
                    if (pInt.traktToken !== undefined) safeSetStorage('cfg_trakt_token', String(pInt.traktToken || '').trim());
                    if (pInt.openSubApiKey !== undefined) {
                        safeSetStorage('cfg_opensub_api_key', String(pInt.openSubApiKey || '').trim());
                        safeSetStorage('cfg_opensub_token', '');
                        safeSetStorage('cfg_opensub_base_url', '');
                    }
                    if (pInt.openSubUser !== undefined) {
                        safeSetStorage('cfg_opensub_user', String(pInt.openSubUser || '').trim());
                        safeSetStorage('cfg_opensub_token', '');
                    }
                    if (pInt.openSubPass !== undefined) {
                        safeSetStorage('cfg_opensub_pass', String(pInt.openSubPass || ''));
                        safeSetStorage('cfg_opensub_token', '');
                    }
                    if (typeof syncTiviMateSettingsInputs === 'function') {
                        syncTiviMateSettingsInputs();
                    }
                    showToast('🔑 Received API integration keys from Phone/PC!');
                    if (typeof loginOpenSubtitlesAccount === 'function') {
                        var pushedOsKey = String(localStorage.getItem('cfg_opensub_api_key') || '').trim();
                        var pushedOsUser = String(localStorage.getItem('cfg_opensub_user') || '').trim();
                        var pushedOsPass = String(localStorage.getItem('cfg_opensub_pass') || '');
                        if (pushedOsKey && pushedOsUser && pushedOsPass) {
                            loginOpenSubtitlesAccount(true);
                        }
                    }
                }
                if (data && data.pendingSyncCode && data.pendingSyncCode.payload) {
                    if (typeof applyPortableSyncCodeString === 'function' && applyPortableSyncCodeString(data.pendingSyncCode.payload, false)) {
                        return;
                    }
                }
                if (data && data.pendingRestore && typeof data.pendingRestore === 'object') {
                    if (applyRestoredBackupData(data.pendingRestore)) {
                        return;
                    }
                }
                var rawPending = data && data.pending;
                var pushed = (rawPending && rawPending.profile) ? rawPending.profile : rawPending;
                if (!pushed || !pushed.type) {
                    return;
                }
                var targetProf = profiles[editingProfileIndex];
                if (!targetProf) {
                    return;
                }
                var pType = (pushed.type === 'xtream' || pushed.type === 'm3u') ? pushed.type : 'stalker';
                targetProf.type = pType;
                if (pushed.name) {
                    targetProf.name = String(pushed.name).trim();
                }
                if (pushed.portal) {
                    targetProf.portal = String(pushed.portal).trim();
                }
                if (pushed.mac) {
                    targetProf.mac = String(pushed.mac).trim();
                }
                if (pushed.xtreamUrl) {
                    targetProf.xtreamUrl = String(pushed.xtreamUrl).trim();
                }
                if (pushed.xtreamUser) {
                    targetProf.xtreamUser = String(pushed.xtreamUser).trim();
                }
                if (pushed.xtreamPass) {
                    targetProf.xtreamPass = String(pushed.xtreamPass).trim();
                }
                if (pushed.m3uUrl) {
                    targetProf.m3uUrl = String(pushed.m3uUrl).trim();
                }
                if (data && data.uploadedM3uText && pType === 'm3u') {
                    var rawUploadedM3u = String(data.uploadedM3uText);
                    var uploadedName = String(pushed.m3uFileName || 'uploaded_playlist.m3u');
                    targetProf.m3uFileName = uploadedName;
                    if (!targetProf.m3uUrl) {
                        targetProf.m3uUrl = 'local://' + uploadedName;
                    }
                    m3uRawMemoryCache[targetProf.id] = rawUploadedM3u;
                    m3uRawSourceUrlMap[targetProf.id] = targetProf.m3uUrl;
                    safeSetStorage('m3u_raw_url_' + targetProf.id, targetProf.m3uUrl);
                    if (rawUploadedM3u.length <= 1500000) {
                        safeSetStorage('m3u_raw_' + targetProf.id, rawUploadedM3u);
                    } else {
                        try {
                            localStorage.removeItem('m3u_raw_' + targetProf.id);
                        } catch (eRmLanM3u) {}
                    }
                    proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + targetProf.id), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ rawText: rawUploadedM3u, fileName: uploadedName, ts: Date.now() })
                    }).catch(function() {});
                }
                if (pushed.epgUrl !== undefined) {
                    targetProf.epgUrl = String(pushed.epgUrl || '').trim();
                }
                if (pushed.epgOffsetHours !== undefined) {
                    targetProf.epgOffsetHours = Number(pushed.epgOffsetHours) || 0;
                }
                if (pushed.userAgent !== undefined) {
                    targetProf.userAgent = sanitizeHeaderString(pushed.userAgent);
                }
                if (pushed.httpReferer !== undefined) {
                    targetProf.httpReferer = sanitizeHeaderString(pushed.httpReferer);
                }
                loadProfileIntoSettingsInputs(editingProfileIndex, true);
                showToast(data && data.uploadedM3uText ? ('📂 Received uploaded M3U: ' + (targetProf.m3uFileName || 'playlist')) : '📱 Received Remote Setup from Phone/PC!');
                saveSettingsAndBoot();
            }).catch(function() {});
        }, 2500);
    }

    function openSettings() {
        if (searchOpen) {
            closeSearch();
        }
        if (profilePickerOpen) {
            closeProfilePickerModal();
        }
        if (filterOpen) {
            closeFilterModal();
        }
        if (epgModalOpen) {
            closeEpgModal();
        }
        if (pinModalOpen) {
            closePinModal();
        }
        if (tracksModalOpen) {
            closeTracksModal();
        }
        if (dvrModalOpen) {
            closeDvrModal();
        }
        if (miniZapOpen) {
            closeMiniZapDrawer();
        }
        loadProfiles();
        setOverlayVisible(true);
        settingsOpen = true;
        activeCol = 'settings';
        modeIdx = getModeIndexById('settings');
        settingsRow = 0;
        settingsCol = 0;
        settingsLastColRatio = 0;
        if (inpXtreamPassEl && btnXtreamPassToggleEl) {
            inpXtreamPassEl.type = 'password';
            btnXtreamPassToggleEl.textContent = tr('show', null, 'Show');
        }
        renderProfileSelectOptions(true);
        loadProfileIntoSettingsInputs(editingProfileIndex, true);
        renderLanguagePickerGrid(languageOptionEls.length > 0);
        switchSettingsCategory('general', false);
        setSettingsConnStatus(isProfileConfigured(profiles[editingProfileIndex]) ? tr('status_configured', null, 'Configured') : tr('status_not_configured', null, 'Not Configured'), '');
        if (selThemeEl) { selThemeEl.value = localStorage.getItem('cfg_theme') || 'blue'; }
        if (selUiFontSizeEl) { selUiFontSizeEl.value = normalizeUiFontSize(localStorage.getItem('cfg_ui_font_size')); }
        if (selUiStyleEl) { selUiStyleEl.value = normalizeUiStyleMode(localStorage.getItem('cfg_ui_style')); }
        if (selUiEffectsEl) { selUiEffectsEl.value = normalizeUiEffectsMode(localStorage.getItem('cfg_ui_effects')); }
        if (selBufferModeEl) {
            selBufferModeEl.value = bufferModePref || localStorage.getItem('cfg_buffer_mode') || 'balanced';
        }
        if (selStartupModeEl) {
            startupModePref = getEffectiveStartupMode();
            selStartupModeEl.value = startupModePref;
        }
        if (selOsdTimeoutEl) {
            selOsdTimeoutEl.value = String(osdTimeoutDurationMs || Number(localStorage.getItem('cfg_osd_timeout')) || 5000);
        }
        if (selPrefAudioLangEl) {
            selPrefAudioLangEl.value = prefAudioLang || localStorage.getItem('cfg_pref_audio_lang') || '';
        }
        if (selPrefSubLangEl) {
            var storedSubLang = localStorage.getItem('cfg_pref_sub_lang');
            selPrefSubLangEl.value = (storedSubLang !== null) ? storedSubLang : (prefSubLang || '');
        }
        if (selAutoOnlineSubEl) {
            autoOnlineSubPref = (localStorage.getItem('cfg_auto_online_sub') === 'on') ? 'on' : 'off';
            selAutoOnlineSubEl.value = autoOnlineSubPref;
        }
        if (typeof applySubtitleAppearance === 'function') {
            applySubtitleAppearance();
        }
        if (selPlaylistAutoUpdateEl) {
            selPlaylistAutoUpdateEl.value = playlistAutoUpdatePref || localStorage.getItem('cfg_playlist_auto_update') || 'startup';
        }
        if (inpPinEl) {
            inpPinEl.value = localStorage.getItem('cfg_pin') || api.parentalPin || '0000';
        }
        if (typeof syncTiviMateSettingsInputs === 'function') {
            syncTiviMateSettingsInputs();
        }
        if (typeof refreshCacheAndBackupStatusUi === 'function') {
            refreshCacheAndBackupStatusUi();
        }
        if (typeof homeHubOpen !== 'undefined' && homeHubOpen && typeof closeHomeHub === 'function') {
            closeHomeHub(true);
        }
        if (document.body && document.body.classList) {
            document.body.classList.add('settings-section-active');
        }
        if (settingsModal) {
            settingsModal.classList.add('visible');
        }
        renderModes();
        renderAboutKofiQr();
        if (latestGithubReleaseInfo) {
            applyGithubReleaseStatusUi(latestGithubReleaseInfo);
        }
        updateColumnFocusClasses();
        updateSettingsFocus();
        startLanRemoteSetupPolling();
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
    }
    function closeSettings(skipReload) {
        stopLanRemoteSetupPolling();
        var focusedEl = getFocusedModalElement(settingsGrid, settingsRow, settingsCol);
        if (focusedEl && focusedEl.blur) {
            focusedEl.blur();
        }
        settingsOpen = false;
        imeActive = false;
        if (document.body && document.body.classList) {
            document.body.classList.remove('settings-section-active');
        }
        if (settingsModal) {
            settingsModal.classList.remove('visible');
            settingsModal.classList.remove('focused');
        }
        if (modes[modeIdx] && modes[modeIdx].id === 'settings') {
            modeIdx = lastContentModeIdx;
        }
        if (activeCol === 'settings') {
            activeCol = 'cats';
        }
        renderModes();
        updateColumnFocusClasses();
        if (typeof syncGuideMiniPipState === 'function') {
            syncGuideMiniPipState();
        }
        if (!skipReload && liveDedupNeedsReload) {
            liveDedupNeedsReload = false;
            var activeProfForDedup = (typeof getActiveProfile === 'function') ? getActiveProfile() : null;
            if (activeProfForDedup) {
                activateProfileAndConnect(activeProfForDedup, false);
                return;
            }
        }
        if (!skipReload && rawCats.length === 0 && !liveCatalogLoading && !vodLoading && !seriesLoading) {
            switchMode(modeIdx);
        }
    }
    function scrollContainerToElementSafe(containerEl, targetEl, opts) {
        if (!containerEl || !targetEl) {
            return;
        }
        var o = opts || {};
        if (o.pinTop) {
            containerEl.scrollTop = 0;
            return;
        }
        var topPad = typeof o.topPad === 'number' ? o.topPad : 32;
        var bottomPad = typeof o.bottomPad === 'number' ? o.bottomPad : 44;
        var maxScroll = Math.max(0, (containerEl.scrollHeight || 0) - (containerEl.clientHeight || 0));
        if (typeof containerEl.getBoundingClientRect === 'function' && typeof targetEl.getBoundingClientRect === 'function') {
            var cRect = containerEl.getBoundingClientRect();
            var eRect = targetEl.getBoundingClientRect();
            if (cRect && eRect && cRect.height > 0) {
                var nextTop = containerEl.scrollTop || 0;
                if (eRect.top < cRect.top + topPad) {
                    nextTop = Math.max(0, nextTop - ((cRect.top + topPad) - eRect.top));
                } else if (eRect.bottom > cRect.bottom - bottomPad) {
                    nextTop = Math.min(maxScroll, nextTop + (eRect.bottom - (cRect.bottom - bottomPad)));
                }
                if (o.pinBottom && (maxScroll - nextTop) <= 140) {
                    nextTop = maxScroll;
                }
                containerEl.scrollTop = nextTop;
                return;
            }
        }
        if (o.pinBottom) {
            containerEl.scrollTop = maxScroll;
        } else if (typeof targetEl.offsetTop === 'number') {
            var offTop = targetEl.offsetTop;
            var offBot = offTop + (targetEl.offsetHeight || 0);
            var curTop = containerEl.scrollTop || 0;
            var viewH = containerEl.clientHeight || 0;
            if (offTop < curTop + topPad) {
                containerEl.scrollTop = Math.max(0, offTop - topPad);
            } else if (viewH > 0 && offBot > curTop + viewH - bottomPad) {
                containerEl.scrollTop = Math.min(maxScroll, offBot - viewH + bottomPad);
            }
        }
    }
    function updateSettingsFocus() {
        var allSettingsFocusables = settingsEls.concat(languageOptionEls || []).concat(typeof subSwatchBtnEls !== 'undefined' && subSwatchBtnEls ? subSwatchBtnEls : []);
        for (var c = 0; c < settingsCatEls.length; c++) {
            if (settingsCatEls[c] && settingsCatEls[c].classList) {
                settingsCatEls[c].classList.remove('focused');
            }
        }
        if (activeCol === 'modes') {
            for (var i = 0; i < allSettingsFocusables.length; i++) {
                if (allSettingsFocusables[i] && allSettingsFocusables[i].classList) {
                    allSettingsFocusables[i].classList.remove('focused');
                }
            }
            return null;
        }
        if (settingsFocusZone === 'cats') {
            for (var j = 0; j < allSettingsFocusables.length; j++) {
                if (allSettingsFocusables[j] && allSettingsFocusables[j].classList) {
                    allSettingsFocusables[j].classList.remove('focused');
                }
            }
            var activeCatBtn = document.getElementById('settings-cat-' + activeSettingsCat);
            if (activeCatBtn && activeCatBtn.classList) {
                activeCatBtn.classList.add('focused');
            }
            return activeCatBtn || null;
        }
        var activeEl = applyGridFocus(allSettingsFocusables, settingsGrid, settingsRow, settingsCol);
        if (activeEl && settingsPanelsScrollEl && settingsPanelsScrollEl.contains(activeEl)) {
            var isFirstPanelRow = (settingsRow === 0);
            var isLastPanelRow = (settingsGrid.length >= 2 && settingsRow === settingsGrid.length - 2);
            scrollContainerToElementSafe(settingsPanelsScrollEl, activeEl, {
                pinTop: isFirstPanelRow,
                pinBottom: isLastPanelRow,
                topPad: 36,
                bottomPad: 48
            });
        }
        return activeEl;
    }
    function rebootApp() {
        stopPlayback();
        try {
            localStorage.removeItem('stalker_live');
        } catch (eRmLive) {}
        var idbCleanupPromise = Promise.resolve();
        if (activeProfileId) {
            delete fullEpgCache[activeProfileId];
            var curProf = getActiveProfile();
            var hasRemoteM3u = Boolean(curProf && curProf.m3uUrl && curProf.m3uUrl.indexOf('local://') !== 0);
            if (hasRemoteM3u) {
                delete m3uRawMemoryCache[activeProfileId];
                try {
                    localStorage.removeItem('m3u_raw_' + activeProfileId);
                } catch (eRmM3u) {}
                proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + activeProfileId) + '&action=delete', {
                    method: 'GET'
                }).catch(function() {});
            }
            proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent(activeProfileId) + '&action=delete&mac=' + encodeURIComponent((curProf && curProf.mac) || ''), {
                method: 'GET'
            }).catch(function() {});
            idbCleanupPromise = vortixIdbDeleteByPrefix(activeProfileId).catch(function() {});
        }
        resetCatalogMemoryState();
        showToast('🔄 Clearing catalog cache & reloading...');
        showOSD('Clearing Cache...', 'Reloading application');
        var didReload = false;
        var triggerReload = function() {
            if (didReload) {
                return;
            }
            didReload = true;
            window.location.reload();
        };
        idbCleanupPromise.then(function() {
            setTimeout(triggerReload, 120);
        });
        setTimeout(triggerReload, 450);
    }
    function resetCatalogMemoryState() {
        modeSwitchSeq++;
        explicitlyLoadedDeferredSigs = {};
        deferredCatPending = null;
        xtreamCatalogRevalidatedMap = {};
        channelOverridesCache = null;
        groupOverridesCache = null;
        seriesProgressCache = null;
        if (typeof bumpSeriesProgressVersion === 'function') {
            bumpSeriesProgressVersion();
        }
        activeDiscoveryFilter = null;
        bingeSessionState = { seriesKey: '', count: 0, lastEpId: '', startedAt: 0 };
        shakaMiniPipAbrCapped = false;
        stopPlayback();
        currentPlayingItem = null;
        previousLiveChannel = null;
        lockedPreviewItem = null;
        accountInfoText = '';
        hasAutoResumedOnBoot = false;
        userInteractedSinceBoot = false;
        window._parentalUnlocked = false;
        if (warmPreloadTimer) {
            clearTimeout(warmPreloadTimer);
            warmPreloadTimer = null;
        }
        if (catHoverTimer) {
            clearTimeout(catHoverTimer);
            catHoverTimer = null;
        }
        if (previewEpgTimeout) {
            clearTimeout(previewEpgTimeout);
            previewEpgTimeout = null;
        }
        if (previewDebounceTimer) {
            clearTimeout(previewDebounceTimer);
            previewDebounceTimer = null;
        }
        if (posterLoadTimer) {
            clearTimeout(posterLoadTimer);
            posterLoadTimer = null;
        }
        if (vodMetaDebounceTimer) {
            clearTimeout(vodMetaDebounceTimer);
            vodMetaDebounceTimer = null;
        }
        if (previewProbeDebounceTimer) {
            clearTimeout(previewProbeDebounceTimer);
            previewProbeDebounceTimer = null;
        }
        previewTrackProbeCache = {};
        previewTrackProbeInFlight = {};
        previewResolvedUrlCache = {};
        lastPreviewDescItemId = '';
        infoFocusZone = 'actions';
        if (numTimeout) {
            clearTimeout(numTimeout);
            numTimeout = null;
            numBuffer = '';
            if (numOsdEl) {
                numOsdEl.classList.remove('visible');
            }
        }
        if (searchOpen) {
            closeSearch();
        }
        if (profilePickerOpen) {
            closeProfilePickerModal();
        }
        if (trailerModalOpen) {
            closeTrailerModal();
        }
        if (filterOpen) {
            closeFilterModal();
        }
        if (epgModalOpen) {
            closeEpgModal();
        }
        if (pinModalOpen) {
            closePinModal();
        }
        if (tracksModalOpen) {
            closeTracksModal();
        }
        if (miniZapOpen) {
            closeMiniZapDrawer();
        }
        invalidateFavCaches();
        api.resetProviderCaches();
        adultCatLookup = { live: {}, vod: {}, series: {} };
        vodExtendedMetaCache = {};
        xtreamB64DecodeCache = {};
        activeSeriesSeasons = [];
        activeSeriesPlaylist = [];
        playingEpisodeList = [];
        searchResults = [];
        liveGenres = [];
        allChannels = [];
        allChannelsFullLoaded = false;
        vodCats = [];
        seriesCats = [];
        rawCats = [];
        rawItems = [];
        currentCats = [];
        currentItems = [];
        seriesStack = [];
        seriesLoading = false;
        vodLoading = false;
        liveCatalogLoading = false;
        shortEpgCache = {};
        shortEpgKeys = [];
        fullEpgCache = {};
        epgGridProgramsByCh = {};
        pagedLiveGenresMap = {};
        loadedCatSignature = '';
        catsFilterMemo = null;
        itemsFilterMemo = null;
        catIdx = 0;
        itemIdx = 0;
        lastQuickActionSig = '';
        if (catsListEl) {
            catsListEl._lastItemsRef = null;
            catsListEl._gridRef = null;
            catsListEl.innerHTML = '';
        }
        if (itemsListEl) {
            itemsListEl._lastItemsRef = null;
            itemsListEl._gridRef = null;
            itemsListEl.classList.remove('poster-grid-mode');
            itemsListEl.innerHTML = '';
        }
        if (miniZapListEl) {
            miniZapListEl._lastItemsRef = null;
            miniZapListEl.innerHTML = '';
        }
        if (searchResultsContainer) {
            searchResultsContainer._lastItemsRef = null;
            searchResultsContainer.innerHTML = '';
        }
        if (catsHeaderEl) {
            catsHeaderEl.textContent = (typeof tr === 'function') ? tr('categories', null, 'Categories') : 'Categories';
        }
        if (itemsHeaderEl) {
            itemsHeaderEl.textContent = (typeof tr === 'function') ? tr('channels', null, 'Channels') : 'Channels';
        }
        rebuildGenreChannelCounts();
        if (typeof updatePreviewPanel === 'function') {
            updatePreviewPanel();
        }
    }

    function buildProfileConnectionSignature(p) {
        if (!p) {
            return '';
        }
        return [
            String(p.type || 'stalker').trim(),
            String(p.portal || '').trim(),
            String(p.mac || '').trim(),
            String(p.xtreamUrl || '').trim(),
            String(p.xtreamUser || '').trim(),
            String(p.xtreamPass || '').trim(),
            String(p.m3uUrl || '').trim(),
            String(p.m3uFileName || '').trim()
        ].join('|');
    }

    function activateProfileAndConnect(prof, forceLiveMode) {
        if (!prof) {
            return;
        }
        var prevProfileId = activeProfileId;
        var liveModeIdx = (typeof getModeIndexById === 'function') ? getModeIndexById('live') : 0;
        var isSwitchingProfile = Boolean(forceLiveMode || (prevProfileId && prof.id && prevProfileId !== prof.id));
        var targetModeIdx = isSwitchingProfile ? liveModeIdx : ((modes[modeIdx] && isContentModeId(modes[modeIdx].id)) ? modeIdx : (lastContentModeIdx || liveModeIdx));
        activeProfileId = prof.id;
        for (var i = 0; i < profiles.length; i++) {
            if (profiles[i].id === prof.id) {
                editingProfileIndex = i;
                break;
            }
        }
        safeSetStorage('cfg_profiles', JSON.stringify(profiles));
        syncActiveProfileToLegacyKeys(prof);
        resetCatalogMemoryState();
        if (accountBadgeEl) {
            accountBadgeEl.textContent = 'Connecting...';
            accountBadgeEl.classList.remove('warn');
            accountBadgeEl.classList.add('connecting');
        }
        showToast('Switching to ' + (prof.name || 'Portal') + '...');
        var switchProfId = prof.id;
        // v2.1.0 Synchronized Profile Reset (/reset_session clears keep-alive sockets & cookies)
        proxyFetch(api.proxyUrl + '/reset_session', { method: 'POST' }).catch(function() {}).then(function() {
            if (activeProfileId !== switchProfId) {
                return;
            }
            var curTargetModeIdx = isSwitchingProfile ? liveModeIdx : ((modes[modeIdx] && isContentModeId(modes[modeIdx].id)) ?
                modeIdx :
                (targetModeIdx || liveModeIdx));
            if (modes[curTargetModeIdx] && isContentModeId(modes[curTargetModeIdx].id)) {
                lastContentModeIdx = curTargetModeIdx;
                modeIdx = curTargetModeIdx;
            }
            activeCol = 'cats';
            renderModes();
            updateColumnFocusClasses();
            return wakeLocalService().then(function() {
                if (activeProfileId !== switchProfId) {
                    return;
                }
                return api.boot();
            }).then(function() {
                if (activeProfileId !== switchProfId) {
                    return;
                }
                switchMode(curTargetModeIdx);
            });
        }).catch(function(err) {
            if (activeProfileId !== switchProfId || isSessionSwitchedOrAbortError(err)) {
                return;
            }
            accountInfoText = '';
            if (accountBadgeEl) {
                accountBadgeEl.textContent = '⚠ Offline';
                accountBadgeEl.classList.remove('connecting');
                accountBadgeEl.classList.add('warn');
            }
            if (!currentItems || currentItems.length === 0) {
                updatePreviewPanel();
            }
            showOSD('Connection Error', err.message);
            showToast('⚠ Connection failed: ' + err.message);
        });
    }

    function cycleActivePortalProfile() {
        loadProfiles();
        if (!Array.isArray(profiles) || profiles.length <= 1) {
            openSettings();
            return;
        }
        var curIdx = 0;
        for (var i = 0; i < profiles.length; i++) {
            if (profiles[i].id === activeProfileId) {
                curIdx = i;
                break;
            }
        }
        for (var step = 1; step <= profiles.length; step++) {
            var nextIdx = (curIdx + step) % profiles.length;
            var candidate = profiles[nextIdx];
            if (candidate && isProfileConfigured(candidate)) {
                activateProfileAndConnect(candidate);
                return;
            }
        }
        openSettings();
    }

    function saveSettingsAndBoot() {
        var existingProfBeforeEdit = profiles[editingProfileIndex];
        var prevConnSig = buildProfileConnectionSignature(existingProfBeforeEdit);
        saveCurrentInputsToEditingProfile();
        var prof = profiles[editingProfileIndex];
        if (!prof) {
            return;
        }
        var prevM3uUrl = String(prof.m3uUrl || '').trim();
        var pType = (selProviderTypeEl && selProviderTypeEl.value) ? selProviderTypeEl.value : (prof.type || 'stalker');
        prof.type = pType;
        prof.name = (inpProfileNameEl && inpProfileNameEl.value.trim()) || 'Portal ' + (editingProfileIndex + 1);
        prof.portal = (inpPortalEl && inpPortalEl.value.trim()) || '';
        prof.mac = (inpMacEl && inpMacEl.value.trim()) || '';
        prof.xtreamUrl = (inpXtreamUrlEl && inpXtreamUrlEl.value.trim()) || '';
        prof.xtreamUser = (inpXtreamUserEl && inpXtreamUserEl.value.trim()) || '';
        prof.xtreamPass = (inpXtreamPassEl && inpXtreamPassEl.value.trim()) || '';
        prof.m3uUrl = (inpM3uUrlEl && inpM3uUrlEl.value.trim()) || '';
        if (pType === 'm3u' && /^https?:\/\/.+/i.test(prof.m3uUrl)) {
            if (prevM3uUrl !== prof.m3uUrl || prof.m3uFileName) {
                prof.m3uFileName = '';
            }
            delete m3uRawMemoryCache[prof.id];
            delete m3uRawSourceUrlMap[prof.id];
            try {
                localStorage.removeItem('m3u_raw_' + prof.id);
                localStorage.removeItem('m3u_raw_url_' + prof.id);
                localStorage.removeItem('m3u_raw_ts_' + prof.id);
            } catch (eClrM3u) {}
            delete m3uAutoUpdatedSessionMap[prof.id];
            if (api) {
                api.m3uCatalogCache = null;
            }
            proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + prof.id) + '&action=delete', {
                method: 'POST'
            }).catch(function() {});
        }
        prof.epgUrl = (inpEpgUrlEl && inpEpgUrlEl.value.trim()) || '';
        prof.userAgent = (inpProfileUaEl && sanitizeHeaderString(inpProfileUaEl.value)) || '';
        prof.httpReferer = (inpProfileRefererEl && sanitizeHeaderString(inpProfileRefererEl.value)) || '';
        if (typeof saveCustomProxyUrlFromSettings === 'function') { saveCustomProxyUrlFromSettings(); }
        prof.epgOffsetHours = selEpgOffsetEl ? (Number(selEpgOffsetEl.value) || 0) : (Number(prof.epgOffsetHours) || 0);
        cachedEpgOffsetSec = Math.round(prof.epgOffsetHours * 3600);

        if (selBufferModeEl && selBufferModeEl.value) {
            bufferModePref = selBufferModeEl.value;
            safeSetStorage('cfg_buffer_mode', bufferModePref);
        }
        if (selStartupModeEl && selStartupModeEl.value) {
            var prevEff = getEffectiveStartupMode();
            startupModePref = selStartupModeEl.value;
            safeSetStorage('cfg_startup_mode', startupModePref);
            if (startupModePref !== prevEff) {
                safeSetStorage('cfg_startup_mode_user_set', '1');
            }
        }
        if (selOsdTimeoutEl && selOsdTimeoutEl.value) {
            osdTimeoutDurationMs = Number(selOsdTimeoutEl.value) || 5000;
            safeSetStorage('cfg_osd_timeout', String(osdTimeoutDurationMs));
        }
        if (selPrefAudioLangEl) {
            prefAudioLang = selPrefAudioLangEl.value || '';
            safeSetStorage('cfg_pref_audio_lang', prefAudioLang);
        }
        if (selPrefSubLangEl) {
            prefSubLang = selPrefSubLangEl.value || '';
            safeSetStorage('cfg_pref_sub_lang', prefSubLang);
        }
        if (selAutoOnlineSubEl) {
            autoOnlineSubPref = (selAutoOnlineSubEl.value === 'on') ? 'on' : 'off';
            safeSetStorage('cfg_auto_online_sub', autoOnlineSubPref);
        }
        if (typeof selSubSizeEl !== 'undefined' && selSubSizeEl) {
            subtitleSize = (selSubSizeEl.value === 'small' || selSubSizeEl.value === 'large' || selSubSizeEl.value === 'xl') ? selSubSizeEl.value : 'normal';
            safeSetStorage('cfg_sub_size', subtitleSize);
        }
        if (typeof selSubColorEl !== 'undefined' && selSubColorEl) {
            subtitleColor = SUBTITLE_COLOR_META[selSubColorEl.value] ? selSubColorEl.value : 'white';
            safeSetStorage('cfg_sub_color', subtitleColor);
        }
        if (typeof selSubFontEl !== 'undefined' && selSubFontEl) {
            subtitleFont = SUBTITLE_FONT_META[selSubFontEl.value] ? selSubFontEl.value : 'sans';
            safeSetStorage('cfg_sub_font', subtitleFont);
        }
        if (typeof selSubTextOpacityEl !== 'undefined' && selSubTextOpacityEl) {
            var tOp = Number(selSubTextOpacityEl.value);
            subtitleTextOpacity = (tOp === 50 || tOp === 75 || tOp === 90 || tOp === 100) ? tOp : 100;
            safeSetStorage('cfg_sub_text_opacity', String(subtitleTextOpacity));
        }
        if (typeof selSubBgOpacityEl !== 'undefined' && selSubBgOpacityEl) {
            var bOp = Number(selSubBgOpacityEl.value);
            subtitleBgOpacity = (bOp === 0 || bOp === 25 || bOp === 50 || bOp === 75 || bOp === 100) ? bOp : 75;
            safeSetStorage('cfg_sub_bg_opacity', String(subtitleBgOpacity));
        }
        if (typeof selSubBgColorEl !== 'undefined' && selSubBgColorEl) {
            subtitleBgColor = SUBTITLE_BG_COLOR_META[selSubBgColorEl.value] ? selSubBgColorEl.value : 'black';
            safeSetStorage('cfg_sub_bg_color', subtitleBgColor);
        }
        if (typeof selSubEdgeEl !== 'undefined' && selSubEdgeEl) {
            subtitleEdge = SUBTITLE_EDGE_META[selSubEdgeEl.value] ? selSubEdgeEl.value : 'shadow';
            safeSetStorage('cfg_sub_edge', subtitleEdge);
        }
        if (typeof selSubPosEl !== 'undefined' && selSubPosEl) {
            subtitlePos = (selSubPosEl.value === 'low' || selSubPosEl.value === 'standard' || selSubPosEl.value === 'high' || selSubPosEl.value === 'top') ? selSubPosEl.value : 'standard';
            safeSetStorage('cfg_sub_pos', subtitlePos);
        }
        if (typeof selSubDelayEl !== 'undefined' && selSubDelayEl) {
            subtitleDelayMs = Math.max(-5000, Math.min(5000, Math.round((Number(selSubDelayEl.value) || 0) / 250) * 250));
            window._subtitleDelayMs = subtitleDelayMs;
            safeSetStorage('cfg_sub_delay', String(subtitleDelayMs));
        }
        if (typeof syncLegacySubtitleBgVar === 'function') {
            syncLegacySubtitleBgVar();
        }
        if (typeof applySubtitleAppearance === 'function') {
            applySubtitleAppearance();
        }
        if (selPlaylistAutoUpdateEl && selPlaylistAutoUpdateEl.value) {
            playlistAutoUpdatePref = selPlaylistAutoUpdateEl.value;
            safeSetStorage('cfg_playlist_auto_update', playlistAutoUpdatePref);
            if (typeof startPlaylistAutoUpdateLoop === 'function') {
                startPlaylistAutoUpdateLoop();
            }
        }
        if (typeof persistTiviMateSettingsFromInputs === 'function') {
            persistTiviMateSettingsFromInputs(prof);
        }

        if (pType === 'xtream') {
            if (!prof.xtreamUrl || !/^https?:\/\//i.test(prof.xtreamUrl)) {
                showOSD('Validation Error', 'Xtream Server URL must start with http:// or https://');
                showToast('⚠ Enter a valid Xtream Server URL');
                return;
            }
            if (!prof.xtreamUser || !prof.xtreamPass) {
                showOSD('Validation Error', 'Xtream Username and Password are required');
                showToast('⚠ Enter Xtream Username and Password');
                return;
            }
        } else if (pType === 'm3u') {
            var hasValidRemoteM3u = Boolean(prof.m3uUrl && /^https?:\/\/.+/i.test(prof.m3uUrl));
            var hasRawM3u = Boolean(m3uRawMemoryCache[prof.id] || localStorage.getItem('m3u_raw_' + prof.id) || prof.m3uFileName);
            if (!hasValidRemoteM3u && !hasRawM3u) {
                showOSD('Validation Error', 'Provide an http(s):// M3U URL or upload a local .m3u/.m3u8 file');
                showToast('⚠ Enter M3U URL or load a local M3U file');
                return;
            }
        } else {
            if (!prof.portal || !/^https?:\/\//i.test(prof.portal)) {
                showOSD('Validation Error', 'Stalker Portal URL must start with http:// or https://');
                showToast('⚠ Enter a valid Stalker Portal URL');
                return;
            }
            if (!prof.mac) {
                prof.mac = '00:1A:79:00:00:01';
            }
        }

        if (selThemeEl) { applyTheme(selThemeEl.value); }
        if (selUiFontSizeEl) { applyUiFontSize(selUiFontSizeEl.value); }
        if (selUiStyleEl) { applyUiStyleMode(selUiStyleEl.value); }
        if (selUiEffectsEl) { applyUiEffectsMode(selUiEffectsEl.value); }
        if (inpPinEl && inpPinEl.value.trim().length > 0) {
            var newPin = inpPinEl.value.trim();
            if (!/^\d{4}$/.test(newPin)) {
                showOSD('Validation Error', 'Parental PIN must be 4 numeric digits (0-9) for TV remote entry');
                showToast('⚠ Parental PIN must be 4 digits (0-9)');
                return;
            }
            safeSetStorage('cfg_pin', newPin);
            api.parentalPin = newPin;
        }
        var nextConnSig = buildProfileConnectionSignature(prof);
        var didConnectionChange = Boolean(prevConnSig && prevConnSig !== nextConnSig);
        liveDedupNeedsReload = false;
        closeSettings(true);
        activateProfileAndConnect(prof, didConnectionChange);
        scheduleBackupSyncToProxy();
    }
    function createNewProfileInSettings() {
        saveCurrentInputsToEditingProfile();
        var newId = 'prof_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
        var curType = (selProviderTypeEl && selProviderTypeEl.value) ? selProviderTypeEl.value : 'stalker';
        profiles.push({
            id: newId,
            name: 'Profile ' + (profiles.length + 1),
            type: curType,
            portal: 'http://',
            mac: '00:1A:79:00:00:01',
            xtreamUrl: '',
            xtreamUser: '',
            xtreamPass: '',
            m3uUrl: '',
            m3uFileName: '',
            epgUrl: '',
            epgOffsetHours: 0,
            userAgent: '',
            httpReferer: ''
        });
        renderProfileSelectOptions(true);
        loadProfileIntoSettingsInputs(profiles.length - 1, true);
        showToast('Created Profile: Profile ' + profiles.length);
    }
    function deleteCurrentProfileInSettings() {
        if (profiles.length <= 1) {
            showOSD('Profiles', 'Cannot delete the only profile');
            showToast('Cannot delete the only profile');
            return;
        }
        var deletedProf = profiles[editingProfileIndex] || null;
        var deletedId = deletedProf ? deletedProf.id : null;
        var deletedMac = deletedProf ? (deletedProf.mac || '') : '';
        profiles.splice(editingProfileIndex, 1);
        editingProfileIndex = Math.max(0, editingProfileIndex - 1);
        activeProfileId = profiles[editingProfileIndex].id;
        safeSetStorage('cfg_profiles', JSON.stringify(profiles));
        syncActiveProfileToLegacyKeys(profiles[editingProfileIndex]);
        if (deletedId) {
            delete m3uRawMemoryCache[deletedId];
            try {
                localStorage.removeItem('m3u_raw_' + deletedId);
                var scopedPrefixes = [
                    'fav_live_', 'fav_live_meta_', 'fav_vod_objs_', 'fav_series_objs_',
                    'rec_items_', 'rec_vod_', 'vod_resume_', 'vod_watched_',
                    'last_live_', 'pinned_cats_live_', 'pinned_cats_vod_', 'pinned_cats_series_',
                    'hidden_cats_live_', 'hidden_cats_vod_', 'hidden_cats_series_',
                    'hidden_items_live_', 'hidden_items_vod_', 'hidden_items_series_',
                    'epg_reminders_', 'vod_bookmarks_', 'ch_prefs_'
                ];
                for (var sp = 0; sp < scopedPrefixes.length; sp++) {
                    localStorage.removeItem(scopedPrefixes[sp] + deletedId);
                }
                if (deletedId === 'prof_default') {
                    var legacyBaseKeys = ['fav_live', 'fav_vod_objs', 'fav_series_objs', 'rec_items', 'rec_vod', 'vod_resume', 'vod_watched', 'last_live'];
                    for (var lb = 0; lb < legacyBaseKeys.length; lb++) {
                        localStorage.removeItem(legacyBaseKeys[lb]);
                    }
                }
                var liveSnap = safeGetJson('stalker_live', null);
                if (liveSnap && liveSnap.profileId === deletedId) {
                    localStorage.removeItem('stalker_live');
                }
                var keysToRemove = [];
                for (var k = 0; k < localStorage.length; k++) {
                    var kName = localStorage.key(k);
                    if (kName && (kName.indexOf(deletedId) !== -1 || kName.indexOf('_' + deletedId) !== -1)) {
                        keysToRemove.push(kName);
                    }
                }
                for (var r = 0; r < keysToRemove.length; r++) {
                    localStorage.removeItem(keysToRemove[r]);
                }
            } catch (exClean) {}
            delete fullEpgCache[deletedId];
            vortixIdbDeleteByPrefix(deletedId).catch(function() {});
            proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent(deletedId) + '&action=delete&mac=' + encodeURIComponent(deletedMac), {
                method: 'GET'
            }).catch(function() {});
            proxyFetch(api.proxyUrl + '/catalog-cache?profile=' + encodeURIComponent('m3u_raw_' + deletedId) + '&action=delete', {
                method: 'GET'
            }).catch(function() {});
        }
        cachedEpgOffsetSec = Math.round((Number(profiles[editingProfileIndex].epgOffsetHours) || 0) * 3600);
        resetCatalogMemoryState();
        renderProfileSelectOptions(true);
        loadProfileIntoSettingsInputs(editingProfileIndex, true);
        switchMode(lastContentModeIdx);
        scheduleBackupSyncToProxy();
        showToast('✕ Profile & cached data deleted');
    }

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
