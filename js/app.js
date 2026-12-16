/**
 * APP CONTROLLER EMPRESARIAL - UX AVANZADA + PWA OFFLINE + PIN PAD + CALCULADORA + BARRA ÍNDICE
 */
(function () {
  'use strict';

  const state = {
    proyectos: [],
    inventarios: [],
    etapasFormProyecto: ['E1'],
    returnToNewInvAfterProject: false,
    parsedTxtCache: null,

    // PIN Pad táctil 0-9
    pinBuffer: '',
    isVerifyingPin: false,

    activeInventario: null,
    activeItems: [],
    activeFotos: [],
    detailFilaIdx: null,
    detailMode: 'CONTAR',
    scrollBubbleHideTimer: null,
    isScrubbingAlpha: false,
    suppressAlphaClick: false,
    scrubLetters: [],
    lastScrubLetter: '',
    expandedFamExceptionsCod: '',
    famExceptionSearch: '',
    viewingFoto: null,
    currentPdfBlobUrl: null,
    comparativoCache: {},
    comparativoPrevInv: null,
    comparativoPrevItems: [],
    comparativoFilter: 'NOVEDAD',
    comparativoQuery: '',

    filters: {
      query: '',
      scope: 'ALL',
      etapa: '',
      estado: '',
      familia: ''
    },

    // Conteo simultáneo multiusuario
    dirtyMap: {},
    localRevCounter: 0,
    isSyncing: false,
    syncTimer: null,
    livePollInterval: null,

    // PWA
    deferredInstallPrompt: null
  };

  const els = {};

  document.addEventListener('DOMContentLoaded', initApp);

  async function initApp() {
    initTheme();
    cacheDom();
    bindEvents();
    initSheetDragToDismiss();
    initVirtualKeyboardShift();
    registerPwaServiceWorker();
    initDefaultDate();

    Api.setOnAuthRevoked(function (msg) {
      showPinGate(msg || 'Sesión cerrada. Ingresa tu PIN.');
    });

    const session = Api.getSession();
    if (!session) {
      showPinGate('');
    } else {
      hidePinGate();
      renderUserChip();
      await refreshInitialData();
      Api.flushPhotoOutbox();
    }
  }

  // =========================================================
  // MICRO-VIBRACIÓN HÁPTICA Y SKELETONS DE CARGA
  // =========================================================
  function haptic(pattern) {
    if (navigator.vibrate) {
      try { navigator.vibrate(pattern || 12); } catch (e) { /* ignore */ }
    }
  }

  function buildSkeletonHtml(count) {
    const rows = [];
    for (let i = 0; i < (count || 4); i++) {
      rows.push('<div class="skeleton-card"></div>');
    }
    return '<div class="skeleton-list">' + rows.join('') + '</div>';
  }

  // =========================================================
  // DESPLAZAMIENTO AUTOMÁTICO AL ABRIR TECLADO MÓVIL / TABLET
  // =========================================================
  function initVirtualKeyboardShift() {
    if (window.visualViewport) {
      const syncViewport = function () {
        const vv = window.visualViewport;
        const kbHeight = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
        document.documentElement.style.setProperty('--kb-offset', kbHeight + 'px');
      };
      window.visualViewport.addEventListener('resize', syncViewport);
      window.visualViewport.addEventListener('scroll', syncViewport);
    }

    document.addEventListener('focusin', function (e) {
      const input = e.target;
      if (!input || (input.tagName !== 'INPUT' && input.tagName !== 'SELECT' && input.tagName !== 'TEXTAREA')) return;
      const sheet = input.closest('.sheet-card');
      if (!sheet) return;
      setTimeout(function () {
        scrollElementIntoSheetView(sheet, input);
      }, 140);
      setTimeout(function () {
        scrollElementIntoSheetView(sheet, input);
      }, 320);
    });
  }

  function scrollElementIntoSheetView(sheet, targetEl) {
    if (!sheet || !targetEl) return;
    const sheetRect = sheet.getBoundingClientRect();
    const elRect = targetEl.getBoundingClientRect();
    const relativeTop = (elRect.top - sheetRect.top) + sheet.scrollTop;
    const desiredScroll = Math.max(0, relativeTop - 68);
    sheet.scrollTo({ top: desiredScroll, behavior: 'smooth' });
  }

  // =========================================================
  // ARRASTRE TÁCTIL (DRAG-TO-DISMISS) EN BOTTOM SHEETS
  // =========================================================
  function initSheetDragToDismiss() {
    document.querySelectorAll('.modal-overlay').forEach(function (overlay) {
      const sheet = overlay.querySelector('.sheet-card');
      const handle = overlay.querySelector('.sheet-handle');
      if (!sheet || !handle) return;

      let startY = 0;
      let currentDy = 0;
      let dragging = false;

      handle.addEventListener('touchstart', function (e) {
        if (e.touches.length !== 1) return;
        startY = e.touches[0].clientY;
        currentDy = 0;
        dragging = true;
        sheet.style.transition = 'none';
      }, { passive: true });

      handle.addEventListener('touchmove', function (e) {
        if (!dragging) return;
        const dy = e.touches[0].clientY - startY;
        if (dy > 0) {
          currentDy = dy;
          sheet.style.transform = 'translateY(' + dy + 'px)';
        }
      }, { passive: true });

      handle.addEventListener('touchend', function () {
        if (!dragging) return;
        dragging = false;
        sheet.style.transition = 'transform 0.2s ease';
        if (currentDy > 85) {
          sheet.style.transform = '';
          sheet.style.transition = '';
          if (overlay.id === 'modalPhotoViewer') {
            closePhotoViewerModal();
          } else if (overlay.id === 'modalPdfPreview') {
            closePdfPreviewModal();
          } else {
            overlay.classList.add('hidden');
            if (overlay.id === 'modalItemDetail') flushSyncNow();
          }
        } else {
          sheet.style.transform = 'translateY(0)';
          setTimeout(function () {
            sheet.style.transform = '';
            sheet.style.transition = '';
          }, 210);
        }
      });
    });
  }

  // =========================================================
  // PWA: SERVICE WORKER E INSTALACIÓN
  // =========================================================
  function registerPwaServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then(function (reg) {
          reg.update().catch(function () { /* ignore */ });
        })
        .catch(function () { /* ignore */ });
    }

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if (els.btnInstallPwa) els.btnInstallPwa.classList.remove('hidden');
    });

    window.addEventListener('appinstalled', function () {
      state.deferredInstallPrompt = null;
      if (els.btnInstallPwa) els.btnInstallPwa.classList.add('hidden');
      showToast('Aplicación instalada', 'success');
    });

    window.addEventListener('online', async function () {
      showToast('Conexión restablecida. Sincronizando...', 'success');
      await Api.flushPhotoOutbox();
      await runDeltaSync(false);
    });

    window.addEventListener('offline', function () {
      if (state.activeInventario && !isReadOnly()) {
        setSyncPillState('Modo Offline', 'syncing');
      }
      showToast('Sin señal: trabajando en modo offline.', '');
    });
  }

  async function handleInstallPwaClick() {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    els.btnInstallPwa.classList.add('hidden');
  }

  // =========================================================
  // TEMA CLARO / OSCURO
  // =========================================================
  function initTheme() {
    const saved = localStorage.getItem(Api.STORAGE_KEYS.THEME_PREF);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    if (saved === 'dark' || saved === 'light') {
      applyTheme(saved);
    } else {
      applyTheme(mq.matches ? 'dark' : 'light');
    }

    mq.addEventListener('change', function (e) {
      if (!localStorage.getItem(Api.STORAGE_KEYS.THEME_PREF)) {
        applyTheme(e.matches ? 'dark' : 'light');
      }
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const sun = document.getElementById('iconSun');
    const moon = document.getElementById('iconMoon');
    if (sun && moon) {
      sun.classList.toggle('hidden', theme !== 'dark');
      moon.classList.toggle('hidden', theme === 'dark');
    }
  }

  function toggleThemeManual() {
    haptic(10);
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem(Api.STORAGE_KEYS.THEME_PREF, next);
    applyTheme(next);
  }

  // =========================================================
  // REFERENCIAS DOM Y EVENTOS
  // =========================================================
  function cacheDom() {
    els.btnInstallPwa = document.getElementById('btnInstallPwa');
    els.btnThemeToggle = document.getElementById('btnThemeToggle');
    els.btnUserChip = document.getElementById('btnUserChip');
    els.userAvatarInitials = document.getElementById('userAvatarInitials');
    els.userDisplayName = document.getElementById('userDisplayName');
    els.toastBanner = document.getElementById('toastBanner');

    // PIN Pad 0-9 & Sesión
    els.pinLockScreen = document.getElementById('pinLockScreen');
    els.pinDotsDisplay = document.getElementById('pinDotsDisplay');
    els.pinKeypadGrid = document.getElementById('pinKeypadGrid');
    els.pinErrorMsg = document.getElementById('pinErrorMsg');
    els.btnSubmitPin = document.getElementById('btnSubmitPin');
    els.modalSesionUsuario = document.getElementById('modalSesionUsuario');
    els.sessionUserName = document.getElementById('sessionUserName');
    els.sessionUserRole = document.getElementById('sessionUserRole');
    els.btnLogoutPin = document.getElementById('btnLogoutPin');

    // Navegación
    els.allNavButtons = document.querySelectorAll('[data-view]');
    els.desktopNavConteo = document.getElementById('desktopNavConteo');
    els.dockBtnConteo = document.getElementById('dockBtnConteo');
    els.desktopActiveDot = document.getElementById('desktopActiveDot');
    els.dockActiveDot = document.getElementById('dockActiveDot');

    // Home
    els.btnRefreshHome = document.getElementById('btnRefreshHome');
    els.btnOpenNewInv = document.getElementById('btnOpenNewInv');
    els.inProgressBlock = document.getElementById('inProgressBlock');
    els.inProgressList = document.getElementById('inProgressList');
    els.completedBlock = document.getElementById('completedBlock');
    els.completedList = document.getElementById('completedList');
    els.homeEmptyState = document.getElementById('homeEmptyState');
    els.homeEmptyText = document.getElementById('homeEmptyText');

    // Proyectos
    els.btnNewProjectModal = document.getElementById('btnNewProjectModal');
    els.projectsGrid = document.getElementById('projectsGrid');

    // Conteo y botones separados (PDF Tabla, PDF Fotos, Finalizar)
    els.activeInvProject = document.getElementById('activeInvProject');
    els.syncStatusPill = document.getElementById('syncStatusPill');
    els.activeInvDate = document.getElementById('activeInvDate');
    els.activeProgressCompact = document.getElementById('activeProgressCompact');
    els.slimProgressFill = document.getElementById('slimProgressFill');
    els.btnOpenFamilias = document.getElementById('btnOpenFamilias');
    els.btnOpenComparativo = document.getElementById('btnOpenComparativo');
    els.btnOpenGeneralPhotos = document.getElementById('btnOpenGeneralPhotos');
    els.generalPhotosCount = document.getElementById('generalPhotosCount');
    els.btnOpenExtraItem = document.getElementById('btnOpenExtraItem');
    els.btnGenPdfTabla = document.getElementById('btnGenPdfTabla');
    els.btnQuickViewPdfTabla = document.getElementById('btnQuickViewPdfTabla');
    els.lblQuickViewPdfTabla = document.getElementById('lblQuickViewPdfTabla');
    els.btnGenPdfFotos = document.getElementById('btnGenPdfFotos');
    els.btnQuickViewPdfFotos = document.getElementById('btnQuickViewPdfFotos');
    els.lblQuickViewPdfFotos = document.getElementById('lblQuickViewPdfFotos');
    els.btnFinalizeInv = document.getElementById('btnFinalizeInv');

    // Buscador único, filtros y Barra Índice
    els.omniSearchInput = document.getElementById('omniSearchInput');
    els.btnClearSearchText = document.getElementById('btnClearSearchText');
    els.btnToggleFilterMenu = document.getElementById('btnToggleFilterMenu');
    els.activeFilterCountBadge = document.getElementById('activeFilterCountBadge');
    els.filterPopover = document.getElementById('filterPopover');
    els.searchScopePills = document.getElementById('searchScopePills');
    els.popoverEtapasGroup = document.getElementById('popoverEtapasGroup');
    els.filterEtapaPills = document.getElementById('filterEtapaPills');
    els.filterEstadoPills = document.getElementById('filterEstadoPills');
    els.filterFamiliaSelect = document.getElementById('filterFamiliaSelect');
    els.resultsCounterText = document.getElementById('resultsCounterText');
    els.btnResetAllFilters = document.getElementById('btnResetAllFilters');
    els.activeFilterChips = document.getElementById('activeFilterChips');
    els.alphaScrollTrack = document.getElementById('alphaScrollTrack');
    els.alphaScrollBubble = document.getElementById('alphaScrollBubble');
    els.alphaDragPreview = document.getElementById('alphaDragPreview');
    els.alphaLetterPopover = document.getElementById('alphaLetterPopover');
    els.modalFamilias = document.getElementById('modalFamilias');
    els.familiasManagerList = document.getElementById('familiasManagerList');

    // Listas
    els.mobileCardsContainer = document.getElementById('mobileCardsContainer');
    els.desktopTableBody = document.getElementById('desktopTableBody');

    // Ficha Detalle y Calculadora
    els.modalItemDetail = document.getElementById('modalItemDetail');
    els.detailPositionText = document.getElementById('detailPositionText');
    els.detailCodigoPill = document.getElementById('detailCodigoPill');
    els.detailEtapaPill = document.getElementById('detailEtapaPill');
    els.detailDispPill = document.getElementById('detailDispPill');
    els.detailDescripcion = document.getElementById('detailDescripcion');
    els.detailFamilia = document.getElementById('detailFamilia');
    els.detailCountedByBadge = document.getElementById('detailCountedByBadge');
    els.btnModeConforme = document.getElementById('btnModeConforme');
    els.btnModeContar = document.getElementById('btnModeContar');
    els.btnModeNoContable = document.getElementById('btnModeNoContable');
    els.detailCantidadBlock = document.getElementById('detailCantidadBlock');
    els.detailInputCantidad = document.getElementById('detailInputCantidad');
    els.calcFormulaPreview = document.getElementById('calcFormulaPreview');
    els.btnToggleCalcPad = document.getElementById('btnToggleCalcPad');
    els.calcPadPanel = document.getElementById('calcPadPanel');
    els.detailDiffBadge = document.getElementById('detailDiffBadge');
    els.detailInputObs = document.getElementById('detailInputObs');
    els.detailObsReqTag = document.getElementById('detailObsReqTag');
    els.detailCheckVencimiento = document.getElementById('detailCheckVencimiento');
    els.detailVencReqTag = document.getElementById('detailVencReqTag');
    els.detailVencimientoWrap = document.getElementById('detailVencimientoWrap');
    els.detailInputVencimiento = document.getElementById('detailInputVencimiento');
    els.detailExpiredBadge = document.getElementById('detailExpiredBadge');
    els.detailFotoReqTag = document.getElementById('detailFotoReqTag');
    els.detailPhotoActionsWrap = document.getElementById('detailPhotoActionsWrap');
    els.lblItemCamBtn = document.getElementById('lblItemCamBtn');
    els.inputItemCamFallback = document.getElementById('inputItemCamFallback');
    els.inputItemGallery = document.getElementById('inputItemGallery');
    els.detailItemPhotosList = document.getElementById('detailItemPhotosList');
    els.btnPrevItem = document.getElementById('btnPrevItem');
    els.btnDoneItem = document.getElementById('btnDoneItem');
    els.btnNextItem = document.getElementById('btnNextItem');

    // Nuevo Inventario
    els.modalNuevoInventario = document.getElementById('modalNuevoInventario');
    els.formNuevoInventario = document.getElementById('formNuevoInventario');
    els.selectProyecto = document.getElementById('selectProyecto');
    els.autoMatchedProjectHint = document.getElementById('autoMatchedProjectHint');
    els.btnQuickCreateProject = document.getElementById('btnQuickCreateProject');
    els.inputFechaInv = document.getElementById('inputFechaInv');
    els.inputTxtFile = document.getElementById('inputTxtFile');
    els.txtDropzoneText = document.getElementById('txtDropzoneText');
    els.txtParsedPills = document.getElementById('txtParsedPills');
    els.btnSubmitNuevoInv = document.getElementById('btnSubmitNuevoInv');

    // Proyecto
    els.modalProyecto = document.getElementById('modalProyecto');
    els.modalProyectoTitle = document.getElementById('modalProyectoTitle');
    els.formProyecto = document.getElementById('formProyecto');
    els.editProyectoId = document.getElementById('editProyectoId');
    els.inputNombreProyecto = document.getElementById('inputNombreProyecto');
    els.btnAddNextStage = document.getElementById('btnAddNextStage');
    els.etapasChipsBox = document.getElementById('etapasChipsBox');
    els.inputCustomStage = document.getElementById('inputCustomStage');
    els.btnAddCustomStage = document.getElementById('btnAddCustomStage');
    els.inputObsProyecto = document.getElementById('inputObsProyecto');
    els.btnSaveProyecto = document.getElementById('btnSaveProyecto');

    // Fotos General
    els.modalFotosGeneral = document.getElementById('modalFotosGeneral');
    els.genFotoUploadBlock = document.getElementById('genFotoUploadBlock');
    els.genFotoDesc = document.getElementById('genFotoDesc');
    els.lblGenCamBtn = document.getElementById('lblGenCamBtn');
    els.inputGenCamFallback = document.getElementById('inputGenCamFallback');
    els.inputGenGallery = document.getElementById('inputGenGallery');
    els.generalPhotosGallery = document.getElementById('generalPhotosGallery');

    // Ítem Extra
    els.modalItemExtra = document.getElementById('modalItemExtra');
    els.formItemExtra = document.getElementById('formItemExtra');
    els.extraEtapa = document.getElementById('extraEtapa');
    els.extraCodigo = document.getElementById('extraCodigo');
    els.extraDescripcion = document.getElementById('extraDescripcion');
    els.extraUn = document.getElementById('extraUn');
    els.extraCantidad = document.getElementById('extraCantidad');
    els.extraObservacion = document.getElementById('extraObservacion');

    // Visor de Fotografía
    els.modalPhotoViewer = document.getElementById('modalPhotoViewer');
    els.photoViewerTitle = document.getElementById('photoViewerTitle');
    els.photoViewerMeta = document.getElementById('photoViewerMeta');
    els.photoViewerLoading = document.getElementById('photoViewerLoading');
    els.photoViewerImg = document.getElementById('photoViewerImg');
    els.btnClosePhotoViewer = document.getElementById('btnClosePhotoViewer');
    els.btnClosePhotoViewerFooter = document.getElementById('btnClosePhotoViewerFooter');
    els.btnDeleteCurrentPhoto = document.getElementById('btnDeleteCurrentPhoto');

    // Comparativo con Inventario Anterior
    els.modalComparativo = document.getElementById('modalComparativo');
    els.comparativoControlsWrap = document.getElementById('comparativoControlsWrap');
    els.selectComparativoInv = document.getElementById('selectComparativoInv');
    els.comparativoKpis = document.getElementById('comparativoKpis');
    els.comparativoFilterPills = document.getElementById('comparativoFilterPills');
    els.inputSearchComparativo = document.getElementById('inputSearchComparativo');
    els.comparativoListContainer = document.getElementById('comparativoListContainer');

    // Vista Rápida de PDF
    els.modalPdfPreview = document.getElementById('modalPdfPreview');
    els.pdfPreviewTitle = document.getElementById('pdfPreviewTitle');
    els.pdfPreviewLoading = document.getElementById('pdfPreviewLoading');
    els.pdfPreviewFrame = document.getElementById('pdfPreviewFrame');
    els.btnOpenPdfFullTab = document.getElementById('btnOpenPdfFullTab');
    els.btnClosePdfPreview = document.getElementById('btnClosePdfPreview');
  }

  function bindEvents() {
    applyTheme(document.documentElement.getAttribute('data-theme') || 'light');
    els.btnThemeToggle.addEventListener('click', toggleThemeManual);
    els.btnInstallPwa.addEventListener('click', handleInstallPwaClick);

    // PIN Pad táctil 0-9 + soporte teclado físico en PC
    els.pinKeypadGrid.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-pin-key]');
      if (!btn || state.isVerifyingPin) return;
      handlePinKeyInput(btn.dataset.pinKey);
    });

    document.addEventListener('keydown', function (e) {
      if (els.pinLockScreen.classList.contains('hidden') || state.isVerifyingPin) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handlePinKeyInput(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handlePinKeyInput('BACK');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handlePinKeyInput('OK');
      }
    });

    els.btnUserChip.addEventListener('click', openSessionModal);
    els.btnLogoutPin.addEventListener('click', handleLogoutClick);

    // Navegación
    els.allNavButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        switchView(btn.dataset.view);
      });
    });

    // Home y Nuevo Inventario
    els.btnRefreshHome.addEventListener('click', refreshInitialData);
    els.btnOpenNewInv.addEventListener('click', function () {
      els.autoMatchedProjectHint.classList.add('hidden');
      openModal('modalNuevoInventario');
    });
    els.selectProyecto.addEventListener('change', function () {
      els.autoMatchedProjectHint.classList.add('hidden');
    });
    els.inputTxtFile.addEventListener('change', handleTxtSelected);
    els.formNuevoInventario.addEventListener('submit', handleCreateInventarioSubmit);
    els.btnQuickCreateProject.addEventListener('click', function () {
      state.returnToNewInvAfterProject = true;
      closeModal('modalNuevoInventario');
      openProjectModal(null, state.parsedTxtCache ? state.parsedTxtCache.parsed : null);
    });

    // Proyectos
    els.btnNewProjectModal.addEventListener('click', function () {
      state.returnToNewInvAfterProject = false;
      openProjectModal(null, null);
    });
    els.btnAddNextStage.addEventListener('click', addNextAutoStage);
    els.btnAddCustomStage.addEventListener('click', addCustomStage);
    els.inputCustomStage.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addCustomStage();
      }
    });
    els.formProyecto.addEventListener('submit', handleSaveProjectSubmit);

    // Buscador único, Popover y Barra Índice de Familias
    els.omniSearchInput.addEventListener('input', function () {
      state.filters.query = els.omniSearchInput.value;
      els.btnClearSearchText.classList.toggle('hidden', !state.filters.query);
      renderItemsView();
    });
    els.btnClearSearchText.addEventListener('click', function () {
      els.omniSearchInput.value = '';
      state.filters.query = '';
      els.btnClearSearchText.classList.add('hidden');
      renderItemsView();
      els.omniSearchInput.focus();
    });
    els.btnToggleFilterMenu.addEventListener('click', function (e) {
      e.stopPropagation();
      els.filterPopover.classList.toggle('hidden');
    });
    document.addEventListener('click', function (e) {
      if (!els.filterPopover.classList.contains('hidden')) {
        if (!els.filterPopover.contains(e.target) && !els.btnToggleFilterMenu.contains(e.target)) {
          els.filterPopover.classList.add('hidden');
        }
      }
      if (els.alphaLetterPopover && !els.alphaLetterPopover.classList.contains('hidden')) {
        if (!els.alphaLetterPopover.contains(e.target) && !els.alphaScrollBubble.contains(e.target)) {
          els.alphaLetterPopover.classList.add('hidden');
          els.alphaScrollTrack.classList.remove('picker-open');
        }
      }
    });

    els.searchScopePills.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-scope]');
      if (!btn) return;
      state.filters.scope = btn.dataset.scope;
      updateFilterUiState();
      renderItemsView();
    });
    els.filterEtapaPills.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-etapa]');
      if (!btn) return;
      state.filters.etapa = btn.dataset.etapa;
      updateFilterUiState();
      renderItemsView();
    });
    els.filterEstadoPills.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-estado]');
      if (!btn) return;
      state.filters.estado = btn.dataset.estado;
      updateFilterUiState();
      renderItemsView();
    });
    els.filterFamiliaSelect.addEventListener('change', function () {
      state.filters.familia = els.filterFamiliaSelect.value;
      updateFilterUiState();
      renderItemsView();
    });
    els.btnResetAllFilters.addEventListener('click', function () {
      resetFilters();
      renderItemsView();
    });

    // Indicador interactivo de letra en la barra de scroll:
    // - En escritorio: clic abre el alfabeto disponible
    // - En celular/tablet: dejar el dedo sobre la letra y desplazar hacia arriba o abajo selecciona y avanza en tiempo real
    let scrollTicking = false;
    window.addEventListener('scroll', function () {
      if (scrollTicking || state.isScrubbingAlpha) return;
      scrollTicking = true;
      window.requestAnimationFrame(function () {
        updateAlphaScrollBubble();
        scrollTicking = false;
      });
    }, { passive: true });

    initAlphaTouchScrubber();

    els.alphaScrollBubble.addEventListener('click', function (e) {
      e.stopPropagation();
      if (state.suppressAlphaClick) {
        state.suppressAlphaClick = false;
        return;
      }
      toggleAlphaLetterPopover();
    });

    els.alphaLetterPopover.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-jump-letter]');
      if (!btn) return;
      haptic(10);
      jumpToAlphaLetter(btn.dataset.jumpLetter);
    });

    // Gestor de Familias (deshabilitar familias y habilitar ítems puntuales) con respaldo táctil
    if (els.btnOpenFamilias) {
      els.btnOpenFamilias.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openFamiliasManagerModal();
      });
    }

    // Listado de ítems
    els.mobileCardsContainer.addEventListener('click', handleItemListClick);
    els.desktopTableBody.addEventListener('click', handleItemListClick);

    // Ficha de detalle del ítem y Calculadora
    els.btnModeConforme.addEventListener('click', function () { haptic(12); setDetailMode('CONFORME'); });
    els.btnModeContar.addEventListener('click', function () { haptic(10); setDetailMode('CONTAR'); });
    els.btnModeNoContable.addEventListener('click', function () { haptic(12); setDetailMode('NO_CONTABLE'); });

    els.detailInputCantidad.addEventListener('input', handleDetailCantidadInput);
    els.detailInputCantidad.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        resolveFormulaInCantidadInput();
      }
    });
    els.detailInputCantidad.addEventListener('blur', function () {
      resolveFormulaInCantidadInput();
    });

    els.btnToggleCalcPad.addEventListener('click', function () {
      if (isReadOnly() || state.detailMode !== 'CONTAR') return;
      haptic(10);
      const hidden = els.calcPadPanel.classList.toggle('hidden');
      els.btnToggleCalcPad.classList.toggle('active', !hidden);
      if (!hidden) {
        const sheet = els.calcPadPanel.closest('.sheet-card');
        setTimeout(function () {
          scrollElementIntoSheetView(sheet, els.detailCantidadBlock);
        }, 60);
      }
    });

    els.calcPadPanel.addEventListener('click', function (e) {
      const keyBtn = e.target.closest('[data-calc]');
      if (!keyBtn || isReadOnly()) return;
      handleCalcPadKey(keyBtn.dataset.calc);
    });

    els.detailInputObs.addEventListener('input', handleDetailObsInput);
    els.detailCheckVencimiento.addEventListener('change', handleDetailVencCheckChange);
    els.detailInputVencimiento.addEventListener('change', handleDetailVencDateChange);
    els.detailInputVencimiento.addEventListener('input', handleDetailVencDateChange);

    els.inputItemCamFallback.addEventListener('change', function () {
      uploadPhotosForCurrentItem(els.inputItemCamFallback.files);
      els.inputItemCamFallback.value = '';
    });
    els.inputItemGallery.addEventListener('change', function () {
      uploadPhotosForCurrentItem(els.inputItemGallery.files);
      els.inputItemGallery.value = '';
    });
    els.btnPrevItem.addEventListener('click', function () {
      resolveFormulaInCantidadInput();
      navigateDetailItem(-1);
    });
    els.btnNextItem.addEventListener('click', function () {
      resolveFormulaInCantidadInput();
      navigateDetailItem(1);
    });
    els.btnDoneItem.addEventListener('click', function () {
      resolveFormulaInCantidadInput();
      closeModal('modalItemDetail');
      flushSyncNow();
    });

    // Fotos generales, Ítem extra y los 3 botones independientes (PDF Tabla, PDF Fotos, Finalizar)
    els.btnOpenGeneralPhotos.addEventListener('click', function () {
      els.genFotoUploadBlock.classList.toggle('hidden', isReadOnly());
      renderGeneralPhotosList();
      openModal('modalFotosGeneral');
    });
    els.inputGenCamFallback.addEventListener('change', function () {
      uploadGeneralPhotos(els.inputGenCamFallback.files);
      els.inputGenCamFallback.value = '';
    });
    els.inputGenGallery.addEventListener('change', function () {
      uploadGeneralPhotos(els.inputGenGallery.files);
      els.inputGenGallery.value = '';
    });

    els.btnOpenExtraItem.addEventListener('click', openExtraItemModal);
    els.formItemExtra.addEventListener('submit', handleAddExtraItemSubmit);

    els.btnOpenComparativo.addEventListener('click', openComparativoModal);
    els.selectComparativoInv.addEventListener('change', function () {
      loadAndRenderComparativo(els.selectComparativoInv.value);
    });
    els.comparativoFilterPills.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-comp-filter]');
      if (!btn) return;
      state.comparativoFilter = btn.dataset.compFilter;
      els.comparativoFilterPills.querySelectorAll('[data-comp-filter]').forEach(function (b) {
        b.classList.toggle('active', b.dataset.compFilter === state.comparativoFilter);
      });
      renderComparativoItemsList();
    });
    els.inputSearchComparativo.addEventListener('input', function () {
      state.comparativoQuery = els.inputSearchComparativo.value;
      renderComparativoItemsList();
    });

    // Gestión interactiva de fotos (previsualización y eliminación en ficha de ítem y galería general)
    els.detailItemPhotosList.addEventListener('click', handlePhotoChipActionClick);
    els.generalPhotosGallery.addEventListener('click', handlePhotoChipActionClick);
    els.btnClosePhotoViewer.addEventListener('click', closePhotoViewerModal);
    els.btnClosePhotoViewerFooter.addEventListener('click', closePhotoViewerModal);
    els.btnDeleteCurrentPhoto.addEventListener('click', function () {
      if (state.viewingFoto) confirmAndDeletePhoto(state.viewingFoto);
    });

    // Generación y Vista Rápida de PDFs
    els.btnGenPdfTabla.addEventListener('click', handleGeneratePdfTablaClick);
    els.btnGenPdfFotos.addEventListener('click', handleGeneratePdfFotosClick);
    els.btnQuickViewPdfTabla.addEventListener('click', function () {
      handleQuickViewExistingPdf('TABLA');
    });
    els.btnQuickViewPdfFotos.addEventListener('click', function () {
      handleQuickViewExistingPdf('FOTOS');
    });
    els.btnOpenPdfFullTab.addEventListener('click', function () {
      if (state.currentPdfBlobUrl) {
        window.open(state.currentPdfBlobUrl, '_blank');
      }
    });
    els.btnClosePdfPreview.addEventListener('click', closePdfPreviewModal);

    els.btnFinalizeInv.addEventListener('click', handleFinalizeInventoryClick);

    document.querySelectorAll('[data-close]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const targetModal = btn.dataset.close;
        if (targetModal === 'modalItemDetail') resolveFormulaInCantidadInput();
        if (targetModal === 'modalPhotoViewer') {
          closePhotoViewerModal();
          return;
        }
        if (targetModal === 'modalPdfPreview') {
          closePdfPreviewModal();
          return;
        }
        closeModal(targetModal);
        if (targetModal === 'modalItemDetail') flushSyncNow();
      });
    });

    document.querySelectorAll('.modal-overlay').forEach(function (overlay) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) {
          if (overlay.id === 'modalPhotoViewer') {
            closePhotoViewerModal();
            return;
          }
          if (overlay.id === 'modalPdfPreview') {
            closePdfPreviewModal();
            return;
          }
          if (overlay.id === 'modalItemDetail') resolveFormulaInCantidadInput();
          overlay.classList.add('hidden');
          if (overlay.id === 'modalItemDetail') flushSyncNow();
        }
      });
    });
  }

  // =========================================================
  // TECLADO PIN PAD TÁCTIL 0-9
  // =========================================================
  function showPinGate(errorMessage) {
    stopLivePoll();
    state.pinBuffer = '';
    renderPinDots();
    if (errorMessage) {
      els.pinErrorMsg.textContent = errorMessage;
      els.pinErrorMsg.classList.remove('hidden');
    } else {
      els.pinErrorMsg.textContent = '';
      els.pinErrorMsg.classList.add('hidden');
    }
    els.pinLockScreen.classList.remove('hidden');
  }

  function hidePinGate() {
    els.pinLockScreen.classList.add('hidden');
  }

  function renderPinDots() {
    const totalDots = Math.max(4, state.pinBuffer.length);
    const html = [];
    for (let i = 0; i < totalDots; i++) {
      html.push('<span class="pin-dot ' + (i < state.pinBuffer.length ? 'filled' : '') + '"></span>');
    }
    els.pinDotsDisplay.innerHTML = html.join('');
  }

  function handlePinKeyInput(key) {
    haptic(10);
    els.pinErrorMsg.classList.add('hidden');

    if (key === 'BACK') {
      state.pinBuffer = state.pinBuffer.slice(0, -1);
      renderPinDots();
      return;
    }

    if (key === 'OK') {
      if (state.pinBuffer.length === 0) return;
      submitCurrentPinBuffer();
      return;
    }

    if (state.pinBuffer.length < 10) {
      state.pinBuffer += key;
      renderPinDots();
    }
  }

  async function submitCurrentPinBuffer() {
    if (!state.pinBuffer || state.isVerifyingPin) return;
    state.isVerifyingPin = true;
    els.btnSubmitPin.disabled = true;

    try {
      await Api.loginPin(state.pinBuffer);
      haptic(18);
      state.pinBuffer = '';
      renderPinDots();
      hidePinGate();
      renderUserChip();
      await refreshInitialData();
      Api.flushPhotoOutbox();
    } catch (err) {
      haptic([35, 45, 35]);
      els.pinErrorMsg.textContent = err.message || 'PIN incorrecto';
      els.pinErrorMsg.classList.remove('hidden');
      els.pinDotsDisplay.classList.remove('shake');
      void els.pinDotsDisplay.offsetWidth;
      els.pinDotsDisplay.classList.add('shake');
      state.pinBuffer = '';
      renderPinDots();
    } finally {
      state.isVerifyingPin = false;
      els.btnSubmitPin.disabled = false;
    }
  }

  function renderUserChip() {
    const sess = Api.getSession();
    if (!sess || !sess.nombre) {
      els.userAvatarInitials.textContent = '?';
      els.userDisplayName.textContent = 'Usuario';
      return;
    }
    const parts = sess.nombre.split(/\s+/).filter(Boolean);
    const initials = parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : parts[0].substring(0, 2).toUpperCase();
    els.userAvatarInitials.textContent = initials;
    els.userDisplayName.textContent = parts[0];
  }

  function openSessionModal() {
    const sess = Api.getSession();
    if (!sess) {
      showPinGate('');
      return;
    }
    els.sessionUserName.textContent = sess.nombre;
    els.sessionUserRole.textContent = sess.cargo || 'Usuario autorizado';
    openModal('modalSesionUsuario');
  }

  function handleLogoutClick() {
    closeModal('modalSesionUsuario');
    Api.clearSession();
    showPinGate('');
  }

  // =========================================================
  // UTILIDADES GENERALES
  // =========================================================
  function isReadOnly() {
    return Boolean(state.activeInventario && state.activeInventario.estado === 'Finalizado');
  }

  const DIAS_PROXIMO_VENCER = 60;

  function getItemExpiryInfo(it) {
    if (!it || !it.tieneVencimiento || !it.fechaVencimiento) return null;
    const invDate = state.activeInventario ? String(state.activeInventario.fechaInventario || '').substring(0, 10) : '';
    const expDate = String(it.fechaVencimiento || '').substring(0, 10);
    if (!expDate) return null;

    const bonita = formatDateDdMmYyyy(expDate);
    const pInv = invDate.split('-');
    const pExp = expDate.split('-');
    if (pInv.length !== 3 || pExp.length !== 3) {
      return { type: 'ok', shortTag: 'Vence ' + bonita, fullText: 'Vence el ' + bonita };
    }

    const utcInv = Date.UTC(parseInt(pInv[0], 10), parseInt(pInv[1], 10) - 1, parseInt(pInv[2], 10));
    const utcExp = Date.UTC(parseInt(pExp[0], 10), parseInt(pExp[1], 10) - 1, parseInt(pExp[2], 10));
    const diffDays = Math.round((utcExp - utcInv) / 86400000);

    if (diffDays < 0) {
      return { type: 'expired', shortTag: 'Vencido', fullText: 'Producto vencido el ' + bonita };
    }
    if (diffDays === 0) {
      return { type: 'expired', shortTag: 'Caduca hoy', fullText: 'Producto caduca hoy (' + bonita + ')' };
    }
    if (diffDays <= DIAS_PROXIMO_VENCER) {
      return { type: 'soon', shortTag: 'Próx. vencer', fullText: 'Próximo a vencer el ' + bonita };
    }
    return { type: 'ok', shortTag: 'Vence ' + bonita, fullText: 'Vence el ' + bonita };
  }

  function initDefaultDate() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    els.inputFechaInv.value = yyyy + '-' + mm + '-' + dd;
  }

  function switchView(viewId) {
    document.querySelectorAll('.view-page').forEach(function (p) {
      p.classList.toggle('hidden', p.id !== viewId);
    });
    els.allNavButtons.forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.view === viewId);
    });
    if (viewId === 'viewConteo' && state.activeInventario && !isReadOnly()) {
      startLivePoll();
    } else {
      stopLivePoll();
    }
    if (viewId !== 'viewConteo' && els.alphaScrollTrack) {
      els.alphaScrollTrack.classList.remove('visible');
      els.alphaScrollTrack.classList.add('hidden');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function showToast(msg, type) {
    els.toastBanner.textContent = msg;
    els.toastBanner.className = 'toast-glass ' + (type || '');
    els.toastBanner.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      els.toastBanner.classList.add('hidden');
    }, type === 'error' ? 5500 : 3400);
  }

  function formatNumber(val) {
    if (val === '' || val === null || val === undefined) return '';
    const num = Number(val);
    if (isNaN(num)) return String(val);
    if (Math.floor(num) === num) return String(num);
    return num.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  function formatDateDdMmYyyy(iso) {
    const clean = String(iso || '').substring(0, 10);
    const p = clean.split('-');
    if (p.length === 3) return p[2] + '/' + p[1] + '/' + p[0];
    return clean;
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getMissingRequirement(it) {
    const hasObs = Boolean(String(it.observacion || '').trim());
    const hasFoto = Number(it.fotosCount || 0) > 0;

    if (it.tieneVencimiento && !String(it.fechaVencimiento || '').trim()) {
      return 'FECHA_VENC';
    }
    if (it.noContable || it.estadoItem === 'NO_CONTABLE') {
      if (!hasObs && !hasFoto) return 'OBS_Y_FOTO';
      if (!hasObs) return 'OBS';
      if (!hasFoto) return 'FOTO';
      return '';
    }
    if (it.estadoItem === 'DIFERENCIA' && !hasObs) {
      return 'OBS';
    }
    return '';
  }

  // =========================================================
  // CARGA INICIAL CON SKELETONS SHIMMER
  // =========================================================
  async function refreshInitialData() {
    if (!Api.getSession()) return;
    try {
      if (state.inventarios.length === 0) {
        els.homeEmptyState.classList.remove('hidden');
        els.homeEmptyState.innerHTML = buildSkeletonHtml(3);
      }
      const res = await Api.getInitData();
      state.proyectos = res.proyectos || [];
      state.inventarios = res.inventarios || [];
      renderHomeInventarios();
      renderProjectsGrid();
      populateProjectSelect();
      if (res.offlineCache) {
        showToast('Mostrando datos guardados en modo offline.', '');
      }
    } catch (err) {
      els.homeEmptyState.classList.remove('hidden');
      els.homeEmptyState.innerHTML = '<p>No se pudo cargar la información.</p>';
      showToast(err.message, 'error');
    }
  }

  function renderHomeInventarios() {
    const inProg = state.inventarios.filter(function (i) { return i.estado !== 'Finalizado'; });
    const done = state.inventarios.filter(function (i) { return i.estado === 'Finalizado'; });

    if (state.inventarios.length === 0) {
      els.inProgressBlock.classList.add('hidden');
      els.completedBlock.classList.add('hidden');
      els.homeEmptyState.classList.remove('hidden');
      els.homeEmptyState.innerHTML = '<p>Aún no hay inventarios registrados. Pulsa "+ Nuevo" para comenzar.</p>';
      return;
    }

    els.homeEmptyState.classList.add('hidden');

    if (inProg.length > 0) {
      els.inProgressBlock.classList.remove('hidden');
      els.inProgressList.innerHTML = inProg.map(function (inv) { return buildHomeInvCard(inv, false); }).join('');
    } else {
      els.inProgressBlock.classList.add('hidden');
    }

    if (done.length > 0) {
      els.completedBlock.classList.remove('hidden');
      els.completedList.innerHTML = done.map(function (inv) { return buildHomeInvCard(inv, true); }).join('');
    } else {
      els.completedBlock.classList.add('hidden');
    }

    document.querySelectorAll('[data-open-inv]').forEach(function (card) {
      card.addEventListener('click', function () {
        openInventarioById(card.dataset.openInv);
      });
    });
  }

  function buildHomeInvCard(inv, isDone) {
    const total = Number(inv.totalItems || 0);
    const rev = Number(inv.itemsRevisados || 0);
    const pct = total > 0 ? Math.round((rev / total) * 100) : 0;

    return '<article class="home-card glass-card" data-open-inv="' + escapeHtml(inv.idInventario) + '">' +
      '<div class="home-card-top">' +
        '<div>' +
          '<h3 class="home-card-title">' + escapeHtml(inv.nombreProyecto) + '</h3>' +
          '<div class="home-card-meta">' + escapeHtml(formatDateDdMmYyyy(inv.fechaInventario)) + '</div>' +
        '</div>' +
        '<span class="status-tag ' + (isDone ? 'done' : 'live') + '">' + (isDone ? 'Finalizado' : 'En curso') + '</span>' +
      '</div>' +
      '<div class="home-progress-row">' +
        '<div class="mini-track"><div class="mini-fill ' + (isDone ? 'done' : '') + '" style="width:' + pct + '%"></div></div>' +
        '<span class="mini-pct">' + rev + ' / ' + total + '</span>' +
      '</div>' +
    '</article>';
  }

  // =========================================================
  // PROYECTOS
  // =========================================================
  function renderProjectsGrid() {
    if (state.proyectos.length === 0) {
      els.projectsGrid.innerHTML = '<div class="empty-state glass-card" style="grid-column:1/-1;">No hay proyectos creados todavía. Toca "+ Proyecto" para agregar el primero.</div>';
      return;
    }

    els.projectsGrid.innerHTML = state.proyectos.map(function (p) {
      const stagesHtml = (p.etapas || []).map(function (et) {
        return '<span class="stage-pill">' + escapeHtml(et) + '</span>';
      }).join('');

      return '<article class="home-card glass-card" data-edit-project="' + escapeHtml(p.idProyecto) + '">' +
        '<div class="home-card-top">' +
          '<div>' +
            '<h3 class="home-card-title">' + escapeHtml(p.nombre) + '</h3>' +
            (p.observaciones ? '<div class="home-card-meta">' + escapeHtml(p.observaciones) + '</div>' : '') +
          '</div>' +
        '</div>' +
        '<div class="stage-pills-row">' + stagesHtml + '</div>' +
      '</article>';
    }).join('');

    els.projectsGrid.querySelectorAll('[data-edit-project]').forEach(function (card) {
      card.addEventListener('click', function () {
        const proy = state.proyectos.find(function (x) { return x.idProyecto === card.dataset.editProject; });
        if (proy) {
          state.returnToNewInvAfterProject = false;
          openProjectModal(proy, null);
        }
      });
    });
  }

  function populateProjectSelect() {
    const prev = els.selectProyecto.value;
    let html = '<option value="">Selecciona un proyecto...</option>';
    state.proyectos.forEach(function (p) {
      html += '<option value="' + escapeHtml(p.idProyecto) + '">' + escapeHtml(p.nombre) + '</option>';
    });
    els.selectProyecto.innerHTML = html;
    if (prev && state.proyectos.some(function (p) { return p.idProyecto === prev; })) {
      els.selectProyecto.value = prev;
    }
  }

  function openProjectModal(existingProject, txtHint) {
    if (existingProject) {
      els.modalProyectoTitle.textContent = 'Editar Proyecto';
      els.editProyectoId.value = existingProject.idProyecto;
      els.inputNombreProyecto.value = existingProject.nombre;
      els.inputObsProyecto.value = existingProject.observaciones || '';
      state.etapasFormProyecto = existingProject.etapas.length ? existingProject.etapas.slice() : ['E1'];
    } else {
      els.modalProyectoTitle.textContent = 'Nuevo Proyecto';
      els.editProyectoId.value = '';
      els.inputNombreProyecto.value = (txtHint && txtHint.proyectoSugerido) ? txtHint.proyectoSugerido : '';
      els.inputObsProyecto.value = '';
      state.etapasFormProyecto = (txtHint && txtHint.etapasDetectadas && txtHint.etapasDetectadas.length)
        ? txtHint.etapasDetectadas.slice()
        : ['E1'];
    }
    els.inputCustomStage.value = '';
    renderStageEditChips();
    openModal('modalProyecto');
  }

  function renderStageEditChips() {
    els.etapasChipsBox.innerHTML = state.etapasFormProyecto.map(function (et, idx) {
      return '<span class="stage-edit-chip">' + escapeHtml(et) +
        '<button type="button" data-rm-stage="' + idx + '" aria-label="Quitar">&times;</button></span>';
    }).join('');

    els.etapasChipsBox.querySelectorAll('[data-rm-stage]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (state.etapasFormProyecto.length <= 1) {
          showToast('El proyecto debe tener al menos una etapa.', 'error');
          return;
        }
        state.etapasFormProyecto.splice(Number(btn.dataset.rmStage), 1);
        renderStageEditChips();
      });
    });
  }

  function addNextAutoStage() {
    let max = 0;
    state.etapasFormProyecto.forEach(function (et) {
      const m = et.match(/^E(\d+)$/i);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    const next = 'E' + (max + 1);
    if (!state.etapasFormProyecto.includes(next)) {
      state.etapasFormProyecto.push(next);
      renderStageEditChips();
    }
  }

  function addCustomStage() {
    const val = els.inputCustomStage.value.trim().toUpperCase();
    if (!val) return;
    if (!state.etapasFormProyecto.includes(val)) {
      state.etapasFormProyecto.push(val);
      renderStageEditChips();
    }
    els.inputCustomStage.value = '';
  }

  async function handleSaveProjectSubmit(e) {
    e.preventDefault();
    const nombre = els.inputNombreProyecto.value.trim();
    if (!nombre) return;

    try {
      els.btnSaveProyecto.disabled = true;
      els.btnSaveProyecto.textContent = 'Guardando...';
      const res = await Api.saveProyecto({
        idProyecto: els.editProyectoId.value,
        nombre: nombre,
        etapas: state.etapasFormProyecto.slice(),
        observaciones: els.inputObsProyecto.value.trim()
      });

      await refreshInitialData();
      closeModal('modalProyecto');
      showToast('Proyecto guardado', 'success');

      if (state.returnToNewInvAfterProject) {
        state.returnToNewInvAfterProject = false;
        els.selectProyecto.value = res.proyecto.idProyecto;
        openModal('modalNuevoInventario');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      els.btnSaveProyecto.disabled = false;
      els.btnSaveProyecto.textContent = 'Guardar Proyecto';
    }
  }

  // =========================================================
  // NUEVO INVENTARIO Y LECTURA DEL TXT
  // =========================================================
  async function handleTxtSelected() {
    const file = els.inputTxtFile.files && els.inputTxtFile.files[0];
    state.parsedTxtCache = null;
    els.autoMatchedProjectHint.classList.add('hidden');

    if (!file) {
      els.txtDropzoneText.textContent = 'Toca para seleccionar el archivo .txt';
      els.txtParsedPills.classList.add('hidden');
      return;
    }

    try {
      const res = await TxtParser.readAndParseTxtFile(file);
      state.parsedTxtCache = {
        fileName: file.name,
        rawText: res.rawText,
        parsed: res.parsed
      };

      els.txtDropzoneText.textContent = file.name;
      els.txtParsedPills.innerHTML =
        '<span class="info-pill">' + res.parsed.totalValid + ' ítems</span>' +
        '<span class="info-pill">Etapas en TXT: ' + escapeHtml(res.parsed.etapasDetectadas.join(' · ') || 'General') + '</span>' +
        '<span class="info-pill">' + res.parsed.discarded90s + ' fam. 90s omitidas</span>';
      els.txtParsedPills.classList.remove('hidden');

      const matched = TxtParser.matchExistingProject(res.parsed, state.proyectos);
      if (matched) {
        els.selectProyecto.value = matched.idProyecto;
        els.autoMatchedProjectHint.textContent = '✓ Proyecto identificado automáticamente desde el TXT';
        els.autoMatchedProjectHint.classList.remove('hidden');
      } else if (res.parsed.proyectoSugerido) {
        els.autoMatchedProjectHint.textContent = 'Proyecto en TXT: "' + res.parsed.proyectoSugerido + '" (pulsa "+ Crear proyecto" si es nuevo)';
        els.autoMatchedProjectHint.classList.remove('hidden');
      }
    } catch (err) {
      showToast('Archivo TXT inválido: ' + err.message, 'error');
    }
  }

  async function handleCreateInventarioSubmit(e) {
    e.preventDefault();
    const proy = state.proyectos.find(function (p) { return p.idProyecto === els.selectProyecto.value; });
    if (!proy) {
      showToast('Selecciona o crea un proyecto.', 'error');
      return;
    }
    if (!state.parsedTxtCache || state.parsedTxtCache.parsed.totalValid === 0) {
      showToast('Selecciona un archivo TXT válido.', 'error');
      return;
    }

    try {
      els.btnSubmitNuevoInv.disabled = true;
      els.btnSubmitNuevoInv.textContent = 'Creando inventario...';

      const res = await Api.createInventario({
        idProyecto: proy.idProyecto,
        nombreProyecto: proy.nombre,
        fechaInventario: els.inputFechaInv.value,
        txtFileName: state.parsedTxtCache.fileName,
        txtRawContent: state.parsedTxtCache.rawText,
        items: state.parsedTxtCache.parsed.items
      });

      closeModal('modalNuevoInventario');
      els.formNuevoInventario.reset();
      initDefaultDate();
      els.txtDropzoneText.textContent = 'Toca para seleccionar el archivo .txt';
      els.txtParsedPills.classList.add('hidden');
      els.autoMatchedProjectHint.classList.add('hidden');
      state.parsedTxtCache = null;

      await refreshInitialData();
      await openInventarioById(res.idInventario);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      els.btnSubmitNuevoInv.disabled = false;
      els.btnSubmitNuevoInv.textContent = 'Iniciar Inventario';
    }
  }

  // =========================================================
  // CONTEO SIMULTÁNEO MULTIUSUARIO (SYNC DELTA + LIVE POLL)
  // =========================================================
  function setSyncPillState(text, mode) {
    els.syncStatusPill.textContent = text;
    els.syncStatusPill.className = 'sync-pill' + (mode ? ' ' + mode : '');
  }

  function startLivePoll() {
    stopLivePoll();
    state.livePollInterval = setInterval(function () {
      if (state.activeInventario && !isReadOnly() && navigator.onLine !== false && !document.hidden) {
        runDeltaSync(true);
      }
    }, 12000);
  }

  function stopLivePoll() {
    if (state.livePollInterval) {
      clearInterval(state.livePollInterval);
      state.livePollInterval = null;
    }
  }

  function formatCounterShortName(nombre) {
    const clean = String(nombre || '').trim();
    if (!clean) return '';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0];
    return parts[0] + ' ' + parts[1].charAt(0).toUpperCase() + '.';
  }

  function markItemChanged(item) {
    if (!state.activeInventario || isReadOnly() || !item) return;

    const sess = Api.getSession();
    if (item.estadoItem === 'PENDIENTE') {
      item.actualizadoPor = '';
    } else if (sess && sess.nombre) {
      item.actualizadoPor = sess.nombre;
    }

    refreshSingleItemDom(item);
    if (!els.modalItemDetail.classList.contains('hidden') && String(state.detailFilaIdx) === String(item.filaIdx)) {
      syncDetailCounterBadge(item);
    }

    state.localRevCounter++;
    const key = String(item.filaIdx);
    state.dirtyMap[key] = {
      item: JSON.parse(JSON.stringify(item)),
      rev: state.localRevCounter
    };

    Api.savePendingDeltaItem(state.activeInventario.idInventario, item);
    renderConteoProgress();

    if (navigator.onLine === false) {
      setSyncPillState('Modo Offline', 'syncing');
      return;
    }

    setSyncPillState('Guardando...', 'syncing');
    clearTimeout(state.syncTimer);
    state.syncTimer = setTimeout(function () {
      runDeltaSync(false);
    }, 1200);
  }

  async function flushSyncNow() {
    if (isReadOnly()) return;
    clearTimeout(state.syncTimer);
    if (Object.keys(state.dirtyMap).length > 0 && navigator.onLine !== false) {
      await runDeltaSync(false);
    }
  }

  async function runDeltaSync(isSilentPoll) {
    if (!state.activeInventario || state.isSyncing || navigator.onLine === false) return;

    const invId = state.activeInventario.idInventario;
    const dirtyKeys = Object.keys(state.dirtyMap);
    if (dirtyKeys.length === 0 && !isSilentPoll) {
      setSyncPillState('Sincronizado', '');
      return;
    }

    state.isSyncing = true;
    const sentSnapshot = dirtyKeys.map(function (k) {
      return { key: k, rev: state.dirtyMap[k].rev, item: state.dirtyMap[k].item };
    });
    const changesArray = sentSnapshot.map(function (s) { return s.item; });

    try {
      if (!isSilentPoll) setSyncPillState('Guardando...', 'syncing');
      await Api.flushPhotoOutbox();

      const res = await Api.syncDelta(invId, changesArray);

      const syncedIdxs = [];
      sentSnapshot.forEach(function (s) {
        if (state.dirtyMap[s.key] && state.dirtyMap[s.key].rev === s.rev) {
          delete state.dirtyMap[s.key];
          syncedIdxs.push(s.key);
        }
      });
      if (syncedIdxs.length > 0) {
        await Api.removeSyncedDeltas(invId, syncedIdxs);
      }

      if (Array.isArray(res.items)) {
        mergeServerItemsIntoActive(res.items);
      }
      if (Array.isArray(res.fotos)) {
        state.activeFotos = res.fotos;
        els.generalPhotosCount.textContent = String(state.activeFotos.length);
      }

      if (res.estado === 'Finalizado' && state.activeInventario.estado !== 'Finalizado') {
        state.activeInventario.estado = 'Finalizado';
        stopLivePoll();
        renderConteoHeader();
        renderItemsView();
      }

      const homeEntry = state.inventarios.find(function (i) { return i.idInventario === invId; });
      if (homeEntry && res.totalItems !== undefined) {
        homeEntry.totalItems = res.totalItems;
        homeEntry.itemsRevisados = res.itemsRevisados;
        renderHomeInventarios();
      }

      if (Object.keys(state.dirtyMap).length === 0 && !isReadOnly()) {
        const pendingPhotos = await Api.getPendingPhotosCount(invId);
        if (pendingPhotos > 0) {
          setSyncPillState(pendingPhotos + ' foto(s) en cola', 'syncing');
        } else {
          setSyncPillState('Sincronizado', '');
        }
      }
    } catch (err) {
      if (!isSilentPoll) {
        setSyncPillState('Cola offline', 'syncing');
      }
    } finally {
      state.isSyncing = false;
      if (Object.keys(state.dirtyMap).length > 0 && navigator.onLine !== false && !isReadOnly()) {
        clearTimeout(state.syncTimer);
        state.syncTimer = setTimeout(function () { runDeltaSync(false); }, 1000);
      }
    }
  }

  function mergeServerItemsIntoActive(serverItems) {
    const savedScrollY = window.scrollY;
    const openModalIdx = (!els.modalItemDetail.classList.contains('hidden') && state.detailFilaIdx !== null)
      ? String(state.detailFilaIdx)
      : null;

    const merged = serverItems.map(function (srvItem) {
      const k = String(srvItem.filaIdx);
      srvItem.noContable = Boolean(srvItem.noContable || srvItem.estadoItem === 'NO_CONTABLE');
      srvItem.tieneVencimiento = Boolean(srvItem.tieneVencimiento || srvItem.fechaVencimiento);
      srvItem.fechaVencimiento = srvItem.fechaVencimiento ? String(srvItem.fechaVencimiento).substring(0, 10) : '';
      srvItem.excluido = Boolean(srvItem.excluido);

      if (state.dirtyMap[k]) {
        return state.dirtyMap[k].item;
      }
      if (openModalIdx && k === openModalIdx) {
        const currentLocal = findItemByIdx(openModalIdx);
        if (currentLocal) return currentLocal;
      }
      return srvItem;
    });

    Object.keys(state.dirtyMap).forEach(function (k) {
      const dirtyIt = state.dirtyMap[k].item;
      if (dirtyIt.esExtra && !merged.some(function (m) { return String(m.filaIdx) === k; })) {
        merged.unshift(dirtyIt);
      }
    });

    state.activeItems = merged;
    renderConteoProgress();
    renderItemsView();
    window.scrollTo(0, savedScrollY);
  }

  // =========================================================
  // VISTA DE CONTEO, BARRA ÍNDICE POR FAMILIA Y SKELETONS
  // =========================================================
  async function openInventarioById(idInventario) {
    try {
      els.desktopNavConteo.disabled = false;
      els.dockBtnConteo.disabled = false;
      els.mobileCardsContainer.innerHTML = buildSkeletonHtml(6);
      els.desktopTableBody.innerHTML = '<tr><td colspan="5">' + buildSkeletonHtml(5) + '</td></tr>';
      switchView('viewConteo');

      const res = await Api.getInventario(idInventario);
      state.activeInventario = res.inventario;
      state.dirtyMap = {};

      const baseItems = (res.items || []).map(function (it) {
        it.noContable = Boolean(it.noContable || it.estadoItem === 'NO_CONTABLE');
        it.tieneVencimiento = Boolean(it.tieneVencimiento || it.fechaVencimiento);
        it.fechaVencimiento = it.fechaVencimiento ? String(it.fechaVencimiento).substring(0, 10) : '';
        it.excluido = Boolean(it.excluido);
        return it;
      });

      if (state.activeInventario.estado !== 'Finalizado') {
        const savedDeltas = await Api.getPendingDeltasMap(idInventario);
        const deltaKeys = Object.keys(savedDeltas);
        if (deltaKeys.length > 0) {
          deltaKeys.forEach(function (k) {
            state.localRevCounter++;
            const dItem = savedDeltas[k];
            state.dirtyMap[k] = { item: dItem, rev: state.localRevCounter };
            const pos = baseItems.findIndex(function (x) { return String(x.filaIdx) === k; });
            if (pos >= 0) baseItems[pos] = dItem;
            else if (dItem.esExtra) baseItems.unshift(dItem);
          });
        }
      }

      state.activeItems = baseItems;
      state.activeFotos = res.fotos || [];

      if (isReadOnly()) {
        stopLivePoll();
        setSyncPillState('Finalizado · Solo lectura', 'readonly');
      } else {
        startLivePoll();
        if (navigator.onLine === false) {
          setSyncPillState('Modo Offline', 'syncing');
        } else if (Object.keys(state.dirtyMap).length > 0) {
          setSyncPillState('Sincronizando cola...', 'syncing');
          setTimeout(function () { runDeltaSync(false); }, 600);
        } else {
          setSyncPillState('Sincronizado', '');
        }
      }

      els.desktopActiveDot.classList.remove('hidden');
      els.dockActiveDot.classList.remove('hidden');

      buildFilterOptionsForActiveInv();
      resetFilters();
      renderConteoHeader();
      renderConteoProgress();
      renderItemsView();
    } catch (err) {
      showToast(err.message, 'error');
      switchView('viewHome');
    }
  }

  function isDesktopViewport() {
    return window.innerWidth >= 1024;
  }

  function renderConteoHeader() {
    const inv = state.activeInventario;
    if (!inv) return;
    const readOnly = isReadOnly();
    const onDesktop = isDesktopViewport();

    els.activeInvProject.textContent = inv.nombreProyecto;
    els.activeInvDate.textContent = formatDateDdMmYyyy(inv.fechaInventario);
    els.generalPhotosCount.textContent = String(state.activeFotos.length);

    els.btnOpenFamilias.classList.toggle('hidden', readOnly);
    els.btnOpenExtraItem.classList.toggle('hidden', readOnly);
    els.btnGenPdfTabla.classList.toggle('hidden', readOnly);
    els.btnGenPdfFotos.classList.toggle('hidden', readOnly);
    els.btnFinalizeInv.classList.toggle('hidden', readOnly);

    const hasPdfTabla = Boolean(inv.pdfUrl) && onDesktop;
    const hasPdfFotos = Boolean(inv.pdfFotosUrl) && onDesktop;

    els.btnQuickViewPdfTabla.classList.toggle('hidden', !hasPdfTabla);
    els.lblQuickViewPdfTabla.classList.toggle('hidden', !readOnly);
    els.btnQuickViewPdfTabla.classList.toggle('btn-eye-only', !readOnly);

    els.btnQuickViewPdfFotos.classList.toggle('hidden', !hasPdfFotos);
    els.lblQuickViewPdfFotos.classList.toggle('hidden', !readOnly);
    els.btnQuickViewPdfFotos.classList.toggle('btn-eye-only', !readOnly);

    if (readOnly) {
      setSyncPillState('Finalizado · Solo lectura', 'readonly');
    }
  }

  function renderConteoProgress() {
    let total = 0;
    let revisados = 0;
    state.activeItems.forEach(function (it) {
      if (it.excluido) return;
      total++;
      if (it.estadoItem !== 'PENDIENTE') revisados++;
    });
    const pct = total > 0 ? Math.round((revisados / total) * 100) : 0;
    els.activeProgressCompact.textContent = revisados + ' / ' + total + ' (' + pct + '%)';
    els.slimProgressFill.style.width = pct + '%';
  }

  function buildFilterOptionsForActiveInv() {
    const etapasSet = new Set();
    const famMap = new Map();

    state.activeItems.forEach(function (it) {
      if (it.etapa) etapasSet.add(it.etapa);
      if (it.familiaCod) {
        famMap.set(it.familiaCod, it.familiaDesc ? (it.familiaCod + ' - ' + it.familiaDesc) : it.familiaCod);
      }
    });

    const etapas = Array.from(etapasSet).sort();
    if (etapas.length <= 1) {
      els.popoverEtapasGroup.classList.add('hidden');
    } else {
      els.popoverEtapasGroup.classList.remove('hidden');
      let etHtml = '<button type="button" class="pill-opt active" data-etapa="">Todas</button>';
      etapas.forEach(function (et) {
        etHtml += '<button type="button" class="pill-opt" data-etapa="' + escapeHtml(et) + '">' + escapeHtml(et) + '</button>';
      });
      els.filterEtapaPills.innerHTML = etHtml;
    }

    let famHtml = '<option value="">Todas las familias</option>';
    Array.from(famMap.entries())
      .sort(function (a, b) { return a[0].localeCompare(b[0]); })
      .forEach(function (entry) {
        famHtml += '<option value="' + escapeHtml(entry[0]) + '">' + escapeHtml(entry[1]) + '</option>';
      });
    els.filterFamiliaSelect.innerHTML = famHtml;
  }

  function resetFilters() {
    state.filters.query = '';
    state.filters.scope = 'ALL';
    state.filters.etapa = '';
    state.filters.estado = '';
    state.filters.familia = '';
    els.omniSearchInput.value = '';
    els.btnClearSearchText.classList.add('hidden');
    els.filterFamiliaSelect.value = '';
    updateFilterUiState();
  }

  function updateFilterUiState() {
    els.searchScopePills.querySelectorAll('[data-scope]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.scope === state.filters.scope);
    });
    els.filterEtapaPills.querySelectorAll('[data-etapa]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.etapa === state.filters.etapa);
    });
    els.filterEstadoPills.querySelectorAll('[data-estado]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.estado === state.filters.estado);
    });
    els.filterFamiliaSelect.value = state.filters.familia;

    let activeCount = 0;
    const chips = [];

    if (state.filters.scope !== 'ALL') {
      activeCount++;
      chips.push({ key: 'scope', label: 'En: ' + (state.filters.scope === 'CODIGO' ? 'Código' : 'Descripción') });
    }
    if (state.filters.etapa) {
      activeCount++;
      chips.push({ key: 'etapa', label: 'Etapa ' + state.filters.etapa });
    }
    if (state.filters.estado) {
      activeCount++;
      const mapEst = {
        PENDIENTE: 'Pendientes',
        CONFORME: 'Conformes',
        DIFERENCIA: 'Con diferencia',
        NO_CONTABLE: 'No contables',
        SIN_REQ: 'Incompletos',
        EXCLUIDO: 'Deshabilitados'
      };
      chips.push({ key: 'estado', label: mapEst[state.filters.estado] || state.filters.estado });
    }
    if (state.filters.familia) {
      activeCount++;
      chips.push({ key: 'familia', label: 'Fam. ' + state.filters.familia });
    }

    els.activeFilterCountBadge.textContent = String(activeCount);
    els.activeFilterCountBadge.classList.toggle('hidden', activeCount === 0);

    if (chips.length === 0) {
      els.activeFilterChips.classList.add('hidden');
      els.activeFilterChips.innerHTML = '';
    } else {
      els.activeFilterChips.classList.remove('hidden');
      els.activeFilterChips.innerHTML = chips.map(function (c) {
        return '<span class="active-chip">' + escapeHtml(c.label) +
          '<button type="button" data-clear-chip="' + c.key + '">&times;</button></span>';
      }).join('');

      els.activeFilterChips.querySelectorAll('[data-clear-chip]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const k = btn.dataset.clearChip;
          if (k === 'scope') state.filters.scope = 'ALL';
          else state.filters[k] = '';
          updateFilterUiState();
          renderItemsView();
        });
      });
    }
  }

  /**
   * Obtiene la letra inicial limpia (A-Z, Ñ o #) a partir de la descripción del ítem
   */
  function getItemInitialLetter(descripcion) {
    const clean = String(descripcion || '').replace(/^[^a-zA-ZáéíóúÁÉÍÓÚñÑ0-9]+/, '').trim();
    if (!clean) return '#';
    const first = clean.charAt(0).toUpperCase();
    if (first === 'Ñ') return 'Ñ';
    const base = first.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (base >= 'A' && base <= 'Z') return base;
    return '#';
  }

  /**
   * Filtra y ordena el listado alfabéticamente por Descripción (A -> Z)
   */
  function getFilteredItems() {
    const q = state.filters.query.trim().toLowerCase();
    const scope = state.filters.scope;
    const et = state.filters.etapa;
    const est = state.filters.estado;
    const fam = state.filters.familia;

    const list = state.activeItems.filter(function (it) {
      if (est === 'EXCLUIDO') {
        if (!it.excluido) return false;
      } else if (it.excluido) {
        return false;
      }

      if (q) {
        const cod = String(it.codigo || '').toLowerCase();
        const desc = String(it.descripcion || '').toLowerCase();
        if (scope === 'CODIGO' && cod.indexOf(q) < 0) return false;
        if (scope === 'DESCRIPCION' && desc.indexOf(q) < 0) return false;
        if (scope === 'ALL' && cod.indexOf(q) < 0 && desc.indexOf(q) < 0) return false;
      }
      if (et && String(it.etapa || '') !== et) return false;
      if (fam && String(it.familiaCod || '') !== fam) return false;
      if (est && est !== 'EXCLUIDO') {
        if (est === 'SIN_REQ') {
          if (!getMissingRequirement(it)) return false;
        } else if (it.estadoItem !== est) {
          return false;
        }
      }
      return true;
    });

    list.sort(function (a, b) {
      const cmp = String(a.descripcion || '').localeCompare(String(b.descripcion || ''), 'es', {
        sensitivity: 'base',
        numeric: true
      });
      if (cmp !== 0) return cmp;
      const etCmp = String(a.etapa || '').localeCompare(String(b.etapa || ''));
      if (etCmp !== 0) return etCmp;
      return String(a.codigo || '').localeCompare(String(b.codigo || ''), undefined, { numeric: true });
    });

    return list;
  }

  /**
   * Obtiene la lista ordenada de letras iniciales presentes en el filtro activo
   */
  function getAvailableAlphaLetters() {
    const filtered = getFilteredItems();
    const lettersSet = new Set();
    filtered.forEach(function (it) {
      lettersSet.add(getItemInitialLetter(it.descripcion));
    });
    return Array.from(lettersSet);
  }

  /**
   * Arrastre táctil (Scrubbing) en celular/tablet:
   * Al dejar el dedo sobre la burbuja de la letra y desplazar hacia arriba o abajo,
   * avanza suavemente por todas las letras disponibles (A-Z) en tiempo real.
   */
  function initAlphaTouchScrubber() {
    if (!els.alphaScrollBubble || !els.alphaScrollTrack) return;

    function applyScrubAtClientY(clientY) {
      const letters = state.scrubLetters;
      if (!letters || !letters.length) return;

      const trackRect = els.alphaScrollTrack.getBoundingClientRect();
      const usableHeight = Math.max(1, trackRect.height);
      const rawRatio = (clientY - trackRect.top) / usableHeight;
      const clampedRatio = Math.max(0, Math.min(1, rawRatio));
      const topPct = 4 + clampedRatio * 92;

      const idx = Math.min(
        letters.length - 1,
        Math.max(0, Math.round(clampedRatio * (letters.length - 1)))
      );
      const letter = letters[idx];

      els.alphaScrollBubble.style.top = topPct.toFixed(2) + '%';
      els.alphaScrollBubble.textContent = letter;

      if (els.alphaDragPreview) {
        els.alphaDragPreview.style.top = topPct.toFixed(2) + '%';
        els.alphaDragPreview.textContent = letter;
      }

      if (letter !== state.lastScrubLetter) {
        state.lastScrubLetter = letter;
        haptic(8);
        scrollToAlphaAnchorInstant(letter);
      }
    }

    function finishTouchScrub() {
      if (!state.isScrubbingAlpha) return;
      state.isScrubbingAlpha = false;
      els.alphaScrollTrack.classList.remove('scrubbing');
      if (els.alphaDragPreview) {
        els.alphaDragPreview.classList.add('hidden');
      }
      setTimeout(function () {
        state.suppressAlphaClick = false;
        updateAlphaScrollBubble();
      }, 280);
    }

    els.alphaScrollBubble.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      const letters = getAvailableAlphaLetters();
      if (!letters.length) return;

      e.preventDefault();
      e.stopPropagation();

      // Cerrar popover de escritorio si estuviera abierto
      if (els.alphaLetterPopover) {
        els.alphaLetterPopover.classList.add('hidden');
      }
      els.alphaScrollTrack.classList.remove('picker-open');

      state.isScrubbingAlpha = true;
      state.suppressAlphaClick = true;
      state.scrubLetters = letters;
      state.lastScrubLetter = els.alphaScrollBubble.textContent.trim();

      clearTimeout(state.scrollBubbleHideTimer);
      els.alphaScrollTrack.classList.add('visible', 'scrubbing');

      if (els.alphaDragPreview) {
        els.alphaDragPreview.textContent = state.lastScrubLetter || letters[0];
        els.alphaDragPreview.style.top = els.alphaScrollBubble.style.top || '4%';
        els.alphaDragPreview.classList.remove('hidden');
      }

      haptic(10);
      applyScrubAtClientY(e.touches[0].clientY);
    }, { passive: false });

    els.alphaScrollBubble.addEventListener('touchmove', function (e) {
      if (!state.isScrubbingAlpha || !e.touches.length) return;
      e.preventDefault();
      e.stopPropagation();
      applyScrubAtClientY(e.touches[0].clientY);
    }, { passive: false });

    els.alphaScrollBubble.addEventListener('touchend', finishTouchScrub);
    els.alphaScrollBubble.addEventListener('touchcancel', finishTouchScrub);
  }

  function scrollToAlphaAnchorInstant(letter) {
    const isDesktop = window.innerWidth >= 1024;
    const selector = isDesktop
      ? '#desktopTableBody [data-letter-anchor="' + letter + '"]'
      : '#mobileCardsContainer [data-letter-anchor="' + letter + '"]';
    const target = document.querySelector(selector);
    if (!target) return;

    const rect = target.getBoundingClientRect();
    const targetTop = Math.max(0, window.scrollY + rect.top - 72);
    window.scrollTo({ top: targetTop, behavior: 'auto' });
  }

  /**
   * Actualiza la burbuja de letra (A-Z) junto a la barra de scroll según la posición actual
   */
  function updateAlphaScrollBubble() {
    if (state.isScrubbingAlpha) return;

    const viewConteo = document.getElementById('viewConteo');
    if (!viewConteo || viewConteo.classList.contains('hidden')) return;

    const docEl = document.documentElement;
    const maxScroll = docEl.scrollHeight - window.innerHeight;
    if (maxScroll <= 100) {
      els.alphaScrollTrack.classList.add('hidden');
      return;
    }

    const ratio = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    const topPct = 4 + ratio * 92;

    const isDesktop = window.innerWidth >= 1024;
    const itemsDom = document.querySelectorAll(
      isDesktop ? '#desktopTableBody tr[data-alpha]' : '#mobileCardsContainer .item-card[data-alpha]'
    );
    if (!itemsDom.length) {
      els.alphaScrollTrack.classList.add('hidden');
      return;
    }

    let currentLetter = itemsDom[0].getAttribute('data-alpha') || 'A';
    const targetY = 135;
    for (let i = 0; i < itemsDom.length; i++) {
      const rect = itemsDom[i].getBoundingClientRect();
      if (rect.bottom >= targetY) {
        currentLetter = itemsDom[i].getAttribute('data-alpha') || currentLetter;
        break;
      }
    }

    els.alphaScrollTrack.classList.remove('hidden');
    els.alphaScrollBubble.textContent = currentLetter;
    els.alphaScrollBubble.style.top = topPct.toFixed(2) + '%';
    els.alphaScrollTrack.classList.add('visible');

    clearTimeout(state.scrollBubbleHideTimer);
    state.scrollBubbleHideTimer = setTimeout(function () {
      if (!state.isScrubbingAlpha) {
        els.alphaScrollTrack.classList.remove('visible');
      }
    }, 1400);
  }

  function toggleAlphaLetterPopover() {
    const isHidden = els.alphaLetterPopover.classList.contains('hidden');
    if (!isHidden) {
      els.alphaLetterPopover.classList.add('hidden');
      els.alphaScrollTrack.classList.remove('picker-open');
      return;
    }

    haptic(10);
    const letters = getAvailableAlphaLetters();
    if (letters.length === 0) return;

    const current = els.alphaScrollBubble.textContent.trim();
    els.alphaLetterPopover.innerHTML = letters.map(function (ltr) {
      return '<button type="button" class="alpha-jump-btn ' + (ltr === current ? 'active' : '') + '" data-jump-letter="' + escapeHtml(ltr) + '">' +
        escapeHtml(ltr) +
      '</button>';
    }).join('');

    els.alphaLetterPopover.classList.remove('hidden');
    els.alphaScrollTrack.classList.add('picker-open');
  }

  function jumpToAlphaLetter(letter) {
    els.alphaLetterPopover.classList.add('hidden');
    els.alphaScrollTrack.classList.remove('picker-open');

    const isDesktop = window.innerWidth >= 1024;
    const selector = isDesktop
      ? '#desktopTableBody [data-letter-anchor="' + letter + '"]'
      : '#mobileCardsContainer [data-letter-anchor="' + letter + '"]';
    const target = document.querySelector(selector);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      els.alphaScrollBubble.textContent = letter;
    }
  }

  // =========================================================
  // GESTOR DE FAMILIAS (DESHABILITAR FAMILIA Y CONTAR ÍTEMS PUNTUALES)
  // =========================================================
  function openFamiliasManagerModal() {
    if (!state.activeInventario) {
      showToast('Abre primero un inventario en curso.', 'error');
      return;
    }
    if (isReadOnly()) {
      showToast('Este inventario está finalizado y es de solo lectura.', '');
      return;
    }
    haptic(10);
    if (els.filterPopover) els.filterPopover.classList.add('hidden');
    state.expandedFamExceptionsCod = '';
    state.famExceptionSearch = '';
    renderFamiliasManagerModal();
    openModal('modalFamilias');
  }

  function renderFamiliasManagerModal() {
    const famGroups = new Map();

    state.activeItems.forEach(function (it) {
      const cod = String(it.familiaCod || '00');
      if (TxtParser.isFamilia90s(cod)) return;

      if (!famGroups.has(cod)) {
        famGroups.set(cod, {
          cod: cod,
          desc: it.familiaDesc || 'SIN DESCRIPCIÓN',
          items: [],
          enabledCount: 0
        });
      }
      const g = famGroups.get(cod);
      g.items.push(it);
      if (!it.excluido) g.enabledCount++;
    });

    const sortedGroups = Array.from(famGroups.values()).sort(function (a, b) {
      return a.cod.localeCompare(b.cod);
    });

    if (sortedGroups.length === 0) {
      els.familiasManagerList.innerHTML = '<p class="muted-xs">No hay familias disponibles.</p>';
      return;
    }

    els.familiasManagerList.innerHTML = sortedGroups.map(function (g) {
      const total = g.items.length;
      const allEnabled = g.enabledCount === total;
      const isExpanded = state.expandedFamExceptionsCod === g.cod;
      const statusText = allEnabled
        ? (total + ' ítems activos')
        : (g.enabledCount === 0
          ? ('Familia deshabilitada (' + total + ' ítems)')
          : (g.enabledCount + ' de ' + total + ' ítems seleccionados para contar'));

      let exceptionsHtml = '';
      if (!allEnabled || isExpanded) {
        if (isExpanded) {
          const q = state.famExceptionSearch.trim().toLowerCase();
          const matchingItems = g.items
            .filter(function (it) {
              if (!q) return true;
              return String(it.codigo || '').toLowerCase().indexOf(q) >= 0 ||
                String(it.descripcion || '').toLowerCase().indexOf(q) >= 0;
            })
            .sort(function (a, b) {
              return String(a.descripcion || '').localeCompare(String(b.descripcion || ''), 'es', { sensitivity: 'base' });
            });

          const rows = matchingItems.map(function (it) {
            return '<label class="fam-subitem-row">' +
              '<input type="checkbox" data-toggle-fam-item="' + it.filaIdx + '" ' + (!it.excluido ? 'checked' : '') + ' />' +
              '<span class="fam-subitem-text"><strong>' + escapeHtml(it.codigo) + '</strong> · ' + escapeHtml(it.descripcion) +
                (it.etapa ? ' (' + escapeHtml(it.etapa) + ')' : '') +
              '</span>' +
            '</label>';
          }).join('');

          exceptionsHtml = '<div class="fam-exceptions-wrap">' +
            '<div class="field-label-row">' +
              '<span class="muted-xs">Marca los ítems que SÍ vas a contabilizar:</span>' +
              '<button type="button" class="text-btn" data-expand-fam="">Cerrar lista</button>' +
            '</div>' +
            '<input type="search" id="famExceptionSearchInput" class="glass-input" style="padding:7px 10px;font-size:14px;" ' +
              'placeholder="Buscar ítem en esta familia..." value="' + escapeHtml(state.famExceptionSearch) + '" />' +
            '<div class="fam-items-sublist">' + (rows || '<span class="muted-xs">Sin coincidencias</span>') + '</div>' +
          '</div>';
        } else {
          exceptionsHtml = '<div class="fam-exceptions-wrap">' +
            '<button type="button" class="text-btn" data-expand-fam="' + escapeHtml(g.cod) + '">' +
              'Seleccionar ítems puntuales a contar (' + g.enabledCount + '/' + total + ')' +
            '</button>' +
          '</div>';
        }
      }

      return '<div class="fam-mgr-card">' +
        '<div class="fam-mgr-top">' +
          '<div class="fam-mgr-info">' +
            '<span class="fam-mgr-title">' + escapeHtml(g.cod + ' · ' + g.desc) + '</span>' +
            '<span class="fam-mgr-sub">' + escapeHtml(statusText) + '</span>' +
          '</div>' +
          '<button type="button" class="switch-pill ' + (allEnabled ? 'on' : '') + '" ' +
            'data-toggle-family="' + escapeHtml(g.cod) + '" title="' + (allEnabled ? 'Deshabilitar familia' : 'Habilitar familia completa') + '"></button>' +
        '</div>' +
        exceptionsHtml +
      '</div>';
    }).join('');

    els.familiasManagerList.querySelectorAll('[data-toggle-family]').forEach(function (sw) {
      sw.addEventListener('click', function () {
        toggleEntireFamilyState(sw.dataset.toggleFamily);
      });
    });

    els.familiasManagerList.querySelectorAll('[data-expand-fam]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.expandedFamExceptionsCod = btn.dataset.expandFam || '';
        state.famExceptionSearch = '';
        renderFamiliasManagerModal();
      });
    });

    const searchInput = document.getElementById('famExceptionSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        state.famExceptionSearch = searchInput.value;
        const pos = searchInput.selectionStart;
        renderFamiliasManagerModal();
        const again = document.getElementById('famExceptionSearchInput');
        if (again) {
          again.focus();
          try { again.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
        }
      });
    }

    els.familiasManagerList.querySelectorAll('[data-toggle-fam-item]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        const item = findItemByIdx(chk.dataset.toggleFamItem);
        if (!item) return;
        haptic(10);
        item.excluido = !chk.checked;
        markItemChanged(item);
        renderItemsView();
        renderFamiliasManagerModal();
      });
    });
  }

  function toggleEntireFamilyState(famCod) {
    if (isReadOnly()) return;
    haptic(14);
    const famItems = state.activeItems.filter(function (it) { return String(it.familiaCod || '00') === famCod; });
    if (famItems.length === 0) return;

    const allCurrentlyEnabled = famItems.every(function (it) { return !it.excluido; });

    if (allCurrentlyEnabled) {
      famItems.forEach(function (it) {
        if (it.estadoItem === 'PENDIENTE') {
          it.excluido = true;
          markItemChanged(it);
        }
      });
      state.expandedFamExceptionsCod = famCod;
      state.famExceptionSearch = '';
    } else {
      famItems.forEach(function (it) {
        if (it.excluido) {
          it.excluido = false;
          markItemChanged(it);
        }
      });
      if (state.expandedFamExceptionsCod === famCod) {
        state.expandedFamExceptionsCod = '';
      }
    }

    renderItemsView();
    renderFamiliasManagerModal();
  }

  function getQtyDisplayInfo(it) {
    const missing = getMissingRequirement(it);
    const dispStr = formatNumber(it.disponible) + ' ' + it.un;
    const expInfo = getItemExpiryInfo(it);
    const expiredSuffix = expInfo ? (' · ' + expInfo.fullText) : '';
    const counterSuffix = (it.estadoItem !== 'PENDIENTE' && it.actualizadoPor)
      ? (' · Contó: ' + it.actualizadoPor)
      : '';

    if (it.noContable || it.estadoItem === 'NO_CONTABLE') {
      return {
        text: 'No contable',
        cls: missing ? 'st-alert' : 'st-nc',
        statusNote: (missing ? 'Falta requisito obligatorio' : (it.observacion || 'No contable')) + expiredSuffix + counterSuffix
      };
    }

    if (it.conforme || it.estadoItem === 'CONFORME') {
      return {
        text: '✔ ' + dispStr,
        cls: missing ? 'st-alert' : 'st-ok',
        statusNote: (missing === 'FECHA_VENC' ? 'Selecciona fecha de vencimiento' : (it.observacion || 'Conforme')) + expiredSuffix + counterSuffix
      };
    }

    if (it.estadoItem === 'DIFERENCIA') {
      const cantStr = formatNumber(it.cantidad);
      const d = Number(it.diferencia || 0);
      const difLabel = d < 0
        ? (formatNumber(Math.abs(d)) + ' Faltante(s)')
        : (formatNumber(d) + ' Sobrante(s)');
      return {
        text: cantStr + ' / ' + dispStr,
        cls: missing ? 'st-alert' : 'st-diff',
        statusNote: (missing ? ('Falta dato (' + difLabel + ')') : (difLabel + (it.observacion ? ' · ' + it.observacion : ''))) + expiredSuffix + counterSuffix
      };
    }

    return {
      text: dispStr,
      cls: missing ? 'st-alert' : '',
      statusNote: 'Pendiente' + expiredSuffix
    };
  }

  function buildCheckButtonHtml(it) {
    const isChecked = Boolean(it.conforme);
    const ro = isReadOnly();
    return '<button type="button" class="quick-check-btn ' + (isChecked ? 'checked' : '') + '" ' +
      'data-quick-check="' + it.filaIdx + '" ' + (ro ? 'disabled' : '') + ' title="' + (ro ? 'Solo lectura' : 'Marcar conforme') + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6">' +
        '<polyline points="20 6 9 17 4 12"/>' +
      '</svg>' +
    '</button>';
  }

  function renderItemsView() {
    const filtered = getFilteredItems();
    const totalActivos = state.activeItems.filter(function (i) { return !i.excluido; }).length;
    els.resultsCounterText.textContent = filtered.length + ' de ' + totalActivos + ' ítems activos';

    if (filtered.length === 0) {
      els.alphaScrollTrack.classList.add('hidden');
      els.mobileCardsContainer.innerHTML = '<div class="empty-state glass-card">Sin resultados para este filtro.</div>';
      els.desktopTableBody.innerHTML = '<tr><td colspan="5" class="empty-state">Sin resultados para este filtro.</td></tr>';
      return;
    }

    const cardsHtml = [];
    const rowsHtml = [];
    let lastLetterMobile = null;
    let lastLetterDesktop = null;

    filtered.forEach(function (it) {
      const letter = getItemInitialLetter(it.descripcion);
      const qInfo = getQtyDisplayInfo(it);
      const expInfo = getItemExpiryInfo(it);
      const expDot = expInfo
        ? '<span class="exp-mini-tag ' + (expInfo.type === 'soon' ? 'soon' : (expInfo.type === 'ok' ? 'ok' : '')) + '">' + escapeHtml(expInfo.shortTag) + '</span>'
        : '';
      const shortCounter = (it.estadoItem !== 'PENDIENTE' && it.actualizadoPor)
        ? formatCounterShortName(it.actualizadoPor)
        : '';
      const counterDot = shortCounter
        ? '<span class="counted-by-mini" title="Último conteo por ' + escapeHtml(it.actualizadoPor) + '">· ' + escapeHtml(shortCounter) + '</span>'
        : '';

      if (letter !== lastLetterMobile) {
        lastLetterMobile = letter;
        cardsHtml.push('<div class="alpha-divider" data-letter-anchor="' + escapeHtml(letter) + '">' + escapeHtml(letter) + '</div>');
      }

      cardsHtml.push(
        '<div class="item-card glass-card" data-item-idx="' + it.filaIdx + '" data-alpha="' + escapeHtml(letter) + '">' +
          '<div class="item-card-main">' +
            '<p class="item-card-desc">' + escapeHtml(it.descripcion) + '</p>' +
            '<div class="item-card-sub">' +
              '<span class="mono-code">' + escapeHtml(it.codigo) + '</span>' +
              (it.etapa ? '<span class="mini-stage">' + escapeHtml(it.etapa) + '</span>' : '') +
              expDot +
              counterDot +
            '</div>' +
          '</div>' +
          '<div class="item-card-right">' +
            '<span class="qty-pill ' + qInfo.cls + '">' + escapeHtml(qInfo.text) + '</span>' +
            buildCheckButtonHtml(it) +
          '</div>' +
        '</div>'
      );

      if (letter !== lastLetterDesktop) {
        lastLetterDesktop = letter;
        rowsHtml.push(
          '<tr class="alpha-table-row" data-letter-anchor="' + escapeHtml(letter) + '"><td colspan="5">' + escapeHtml(letter) + '</td></tr>'
        );
      }

      rowsHtml.push(
        '<tr data-item-idx="' + it.filaIdx + '" data-alpha="' + escapeHtml(letter) + '">' +
          '<td><span class="mono-code">' + escapeHtml(it.codigo) + '</span> ' +
            (it.etapa ? '<span class="mini-stage">' + escapeHtml(it.etapa) + '</span>' : '') +
          '</td>' +
          '<td><strong>' + escapeHtml(it.descripcion) + '</strong></td>' +
          '<td class="td-right"><span class="qty-pill ' + qInfo.cls + '">' + escapeHtml(qInfo.text) + '</span></td>' +
          '<td><div class="table-obs-note">' + escapeHtml(qInfo.statusNote) + '</div></td>' +
          '<td class="td-center">' + buildCheckButtonHtml(it) + '</td>' +
        '</tr>'
      );
    });

    els.mobileCardsContainer.innerHTML = cardsHtml.join('');
    els.desktopTableBody.innerHTML = rowsHtml.join('');

    setTimeout(updateAlphaScrollBubble, 50);
  }

  function findItemByIdx(filaIdx) {
    const s = String(filaIdx);
    return state.activeItems.find(function (x) { return String(x.filaIdx) === s; });
  }

  function handleItemListClick(e) {
    const checkBtn = e.target.closest('[data-quick-check]');
    if (checkBtn) {
      e.stopPropagation();
      if (isReadOnly()) return;
      haptic(14);
      toggleQuickConforme(checkBtn.dataset.quickCheck);
      return;
    }

    const holder = e.target.closest('[data-item-idx]');
    if (holder) {
      openItemDetailSheet(holder.dataset.itemIdx);
    }
  }

  function toggleQuickConforme(filaIdx) {
    if (isReadOnly()) return;
    const item = findItemByIdx(filaIdx);
    if (!item) return;

    if (item.conforme) {
      item.conforme = false;
      item.cantidad = '';
      item.diferencia = '';
      item.estadoItem = 'PENDIENTE';
    } else {
      item.conforme = true;
      item.noContable = false;
      item.cantidad = item.disponible;
      item.diferencia = 0;
      item.estadoItem = 'CONFORME';
    }

    refreshSingleItemDom(item);
    markItemChanged(item);
  }

  function refreshSingleItemDom(item) {
    const qInfo = getQtyDisplayInfo(item);

    const card = els.mobileCardsContainer.querySelector('[data-item-idx="' + item.filaIdx + '"]');
    if (card) {
      const pill = card.querySelector('.qty-pill');
      const chk = card.querySelector('.quick-check-btn');
      const sub = card.querySelector('.item-card-sub');
      if (pill) {
        pill.className = 'qty-pill ' + qInfo.cls;
        pill.textContent = qInfo.text;
      }
      if (chk) chk.classList.toggle('checked', Boolean(item.conforme));
      if (sub) {
        const existingExp = sub.querySelector('.exp-mini-tag');
        if (existingExp) existingExp.remove();
        const existingCounter = sub.querySelector('.counted-by-mini');
        if (existingCounter) existingCounter.remove();

        const expInfo = getItemExpiryInfo(item);
        if (expInfo) {
          const cls = expInfo.type === 'soon' ? 'soon' : (expInfo.type === 'ok' ? 'ok' : '');
          sub.insertAdjacentHTML('beforeend', '<span class="exp-mini-tag ' + cls + '">' + escapeHtml(expInfo.shortTag) + '</span>');
        }
        if (item.estadoItem !== 'PENDIENTE' && item.actualizadoPor) {
          const shortCounter = formatCounterShortName(item.actualizadoPor);
          sub.insertAdjacentHTML(
            'beforeend',
            '<span class="counted-by-mini" title="Último conteo por ' + escapeHtml(item.actualizadoPor) + '">· ' + escapeHtml(shortCounter) + '</span>'
          );
        }
      }
    }

    const row = els.desktopTableBody.querySelector('[data-item-idx="' + item.filaIdx + '"]');
    if (row) {
      const pill = row.querySelector('.qty-pill');
      const note = row.querySelector('.table-obs-note');
      const chk = row.querySelector('.quick-check-btn');
      if (pill) {
        pill.className = 'qty-pill ' + qInfo.cls;
        pill.textContent = qInfo.text;
      }
      if (note) note.textContent = qInfo.statusNote;
      if (chk) chk.classList.toggle('checked', Boolean(item.conforme));
    }
  }

  // =========================================================
  // FICHA DESLIZABLE Y CALCULADORA CON PARÉNTESIS Y PEMDAS
  // =========================================================
  function openItemDetailSheet(filaIdx) {
    const item = findItemByIdx(filaIdx);
    if (!item) return;
    state.detailFilaIdx = item.filaIdx;

    if (item.noContable || item.estadoItem === 'NO_CONTABLE') {
      state.detailMode = 'NO_CONTABLE';
    } else if (item.conforme) {
      state.detailMode = 'CONFORME';
    } else {
      state.detailMode = 'CONTAR';
    }

    els.calcPadPanel.classList.add('hidden');
    els.btnToggleCalcPad.classList.remove('active');
    els.calcFormulaPreview.classList.add('hidden');

    populateDetailModal(item);
    openModal('modalItemDetail');
  }

  function populateDetailModal(item) {
    const list = getFilteredItems();
    const pos = list.findIndex(function (x) { return String(x.filaIdx) === String(item.filaIdx); });
    els.detailPositionText.textContent = pos >= 0
      ? ('Ítem ' + (pos + 1) + ' de ' + list.length)
      : ('Ítem #' + item.filaIdx);

    els.btnPrevItem.disabled = pos <= 0;
    els.btnNextItem.disabled = pos < 0 || pos >= list.length - 1;

    els.detailCodigoPill.textContent = item.codigo;
    els.detailEtapaPill.textContent = item.etapa || 'General';
    els.detailDispPill.textContent = 'Disponible: ' + formatNumber(item.disponible) + ' ' + item.un;
    els.detailDescripcion.textContent = item.descripcion;
    els.detailFamilia.textContent = item.familiaCod ? (item.familiaCod + ' · ' + item.familiaDesc) : '';

    els.detailInputObs.value = item.observacion || '';
    if (item.conforme) {
      els.detailInputCantidad.value = String(item.disponible);
    } else {
      els.detailInputCantidad.value = (item.cantidad !== '' && item.cantidad !== null && item.cantidad !== undefined)
        ? String(item.cantidad)
        : '';
    }

    els.detailCheckVencimiento.checked = Boolean(item.tieneVencimiento);
    els.detailInputVencimiento.value = item.fechaVencimiento || '';

    syncDetailCounterBadge(item);
    syncDetailControlsVisual(item);
    renderDetailItemPhotos(item);
  }

  function syncDetailCounterBadge(item) {
    if (!els.detailCountedByBadge) return;
    if (item && item.estadoItem !== 'PENDIENTE' && item.actualizadoPor) {
      els.detailCountedByBadge.textContent = 'Último conteo: ' + item.actualizadoPor;
      els.detailCountedByBadge.classList.remove('hidden');
    } else {
      els.detailCountedByBadge.textContent = '';
      els.detailCountedByBadge.classList.add('hidden');
    }
  }

  function setDetailMode(mode) {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item) return;
    state.detailMode = mode;
    els.calcFormulaPreview.classList.add('hidden');

    if (mode === 'CONFORME') {
      item.conforme = true;
      item.noContable = false;
      item.cantidad = item.disponible;
      item.diferencia = 0;
      item.estadoItem = 'CONFORME';
      els.detailInputCantidad.value = String(item.disponible);
      els.calcPadPanel.classList.add('hidden');
      els.btnToggleCalcPad.classList.remove('active');
    } else if (mode === 'NO_CONTABLE') {
      item.noContable = true;
      item.conforme = false;
      item.cantidad = '';
      item.diferencia = '';
      item.estadoItem = 'NO_CONTABLE';
      els.detailInputCantidad.value = '';
      els.calcPadPanel.classList.add('hidden');
      els.btnToggleCalcPad.classList.remove('active');
      if (!els.detailInputObs.value.trim()) {
        els.detailInputObs.focus();
      }
    } else {
      item.conforme = false;
      item.noContable = false;
      if (item.cantidad === item.disponible) {
        item.cantidad = '';
        item.diferencia = '';
        item.estadoItem = 'PENDIENTE';
        els.detailInputCantidad.value = '';
      }
      setTimeout(function () { els.detailInputCantidad.focus(); }, 40);
    }

    syncDetailControlsVisual(item);
    refreshSingleItemDom(item);
    markItemChanged(item);
  }

  function handleCalcPadKey(token) {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item || item.noContable) return;
    haptic(10);

    if (state.detailMode === 'CONFORME') {
      state.detailMode = 'CONTAR';
      item.conforme = false;
      els.detailInputCantidad.disabled = false;
    }

    let current = els.detailInputCantidad.value;

    if (token === 'C') {
      els.detailInputCantidad.value = '';
    } else if (token === 'BACK') {
      els.detailInputCantidad.value = current.slice(0, -1);
    } else if (token === '=') {
      resolveFormulaInCantidadInput();
      return;
    } else {
      els.detailInputCantidad.value = current + token;
    }

    handleDetailCantidadInput();
  }

  function handleDetailCantidadInput() {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item || item.noContable) return;

    item.conforme = false;
    state.detailMode = 'CONTAR';
    const raw = els.detailInputCantidad.value.trim();

    if (!raw) {
      item.cantidad = '';
      item.diferencia = '';
      item.estadoItem = 'PENDIENTE';
      els.calcFormulaPreview.classList.add('hidden');
    } else {
      const calcRes = MathCalc.evaluate(raw);
      if (calcRes.isFormula) {
        els.calcFormulaPreview.classList.remove('hidden');
        els.calcFormulaPreview.textContent = calcRes.ok ? ('= ' + formatNumber(calcRes.value)) : '= ...';
      } else {
        els.calcFormulaPreview.classList.add('hidden');
      }

      if (calcRes.ok) {
        item.cantidad = calcRes.value;
        const dif = Math.round((calcRes.value - Number(item.disponible || 0)) * 1000) / 1000;
        item.diferencia = dif;
        item.estadoItem = (dif === 0) ? 'CONFORME' : 'DIFERENCIA';
      }
    }

    syncDetailControlsVisual(item);
    refreshSingleItemDom(item);
    markItemChanged(item);
  }

  function resolveFormulaInCantidadInput() {
    if (isReadOnly()) return;
    const raw = els.detailInputCantidad.value.trim();
    if (!raw) return;
    const calcRes = MathCalc.evaluate(raw);
    if (calcRes.isFormula && calcRes.ok) {
      haptic(14);
      els.detailInputCantidad.value = String(calcRes.value);
      els.calcFormulaPreview.classList.add('hidden');
      handleDetailCantidadInput();
    }
  }

  function handleDetailObsInput() {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item) return;
    item.observacion = els.detailInputObs.value;
    syncDetailControlsVisual(item);
    refreshSingleItemDom(item);
    markItemChanged(item);
  }

  function handleDetailVencCheckChange() {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item) return;

    item.tieneVencimiento = els.detailCheckVencimiento.checked;
    if (!item.tieneVencimiento) {
      item.fechaVencimiento = '';
      els.detailInputVencimiento.value = '';
    } else {
      setTimeout(function () { els.detailInputVencimiento.focus(); }, 40);
    }

    syncDetailControlsVisual(item);
    refreshSingleItemDom(item);
    markItemChanged(item);
  }

  function handleDetailVencDateChange() {
    if (isReadOnly()) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item) return;

    item.fechaVencimiento = els.detailInputVencimiento.value;
    syncDetailControlsVisual(item);
    refreshSingleItemDom(item);
    markItemChanged(item);
  }

  function syncDetailControlsVisual(item) {
    const ro = isReadOnly();

    els.btnModeConforme.className = 'mode-btn' + (state.detailMode === 'CONFORME' ? ' active-ok' : '');
    els.btnModeContar.className = 'mode-btn' + (state.detailMode === 'CONTAR' ? ' active-diff' : '');
    els.btnModeNoContable.className = 'mode-btn' + (state.detailMode === 'NO_CONTABLE' ? ' active-nc' : '');

    els.btnModeConforme.disabled = ro;
    els.btnModeContar.disabled = ro;
    els.btnModeNoContable.disabled = ro;
    els.detailInputObs.disabled = ro;
    els.detailCheckVencimiento.disabled = ro;
    els.detailInputVencimiento.disabled = ro;
    els.detailPhotoActionsWrap.classList.toggle('hidden', ro);
    els.btnToggleCalcPad.classList.toggle('hidden', ro || state.detailMode !== 'CONTAR');

    if (state.detailMode === 'NO_CONTABLE') {
      els.detailCantidadBlock.classList.add('hidden');
    } else {
      els.detailCantidadBlock.classList.remove('hidden');
      els.detailInputCantidad.disabled = ro || (state.detailMode === 'CONFORME');
    }

    if (item.conforme) {
      els.detailDiffBadge.textContent = 'Cantidad exacta';
      els.detailDiffBadge.className = 'diff-chip ok';
    } else if (item.diferencia !== '' && item.diferencia !== null && !isNaN(Number(item.diferencia))) {
      const d = Number(item.diferencia);
      if (d === 0) {
        els.detailDiffBadge.textContent = 'Sin diferencia';
        els.detailDiffBadge.className = 'diff-chip ok';
      } else if (d < 0) {
        els.detailDiffBadge.textContent = formatNumber(Math.abs(d)) + ' Faltante(s)';
        els.detailDiffBadge.className = 'diff-chip neg';
      } else {
        els.detailDiffBadge.textContent = formatNumber(d) + ' Sobrante(s)';
        els.detailDiffBadge.className = 'diff-chip pos';
      }
    } else {
      els.detailDiffBadge.textContent = '';
    }

    els.detailVencimientoWrap.classList.toggle('hidden', !item.tieneVencimiento);
    const expInfo = getItemExpiryInfo(item);
    if (expInfo) {
      els.detailExpiredBadge.textContent = expInfo.fullText;
      els.detailExpiredBadge.className = 'expired-warning' +
        (expInfo.type === 'soon' ? ' soon' : (expInfo.type === 'ok' ? ' ok' : ''));
    } else {
      els.detailExpiredBadge.classList.add('hidden');
    }

    const missing = getMissingRequirement(item);
    els.detailObsReqTag.classList.toggle('hidden', ro || !(missing === 'OBS' || missing === 'OBS_Y_FOTO'));
    els.detailFotoReqTag.classList.toggle('hidden', ro || !(missing === 'FOTO' || missing === 'OBS_Y_FOTO'));
    els.detailVencReqTag.classList.toggle('hidden', ro || missing !== 'FECHA_VENC');
  }

  function navigateDetailItem(direction) {
    haptic(10);
    const list = getFilteredItems();
    const pos = list.findIndex(function (x) { return String(x.filaIdx) === String(state.detailFilaIdx); });
    const nextIdx = pos + direction;
    if (nextIdx >= 0 && nextIdx < list.length) {
      openItemDetailSheet(list[nextIdx].filaIdx);
    }
  }

  // =========================================================
  // REGISTRO FOTOGRÁFICO DIRECTO A DRIVE
  // =========================================================
  async function sendBase64PhotoForCurrentItem(base64Data) {
    if (isReadOnly() || !state.activeInventario) return;
    const item = findItemByIdx(state.detailFilaIdx);
    if (!item) return;

    try {
      els.lblItemCamBtn.textContent = 'Subiendo...';
      const res = await Api.uploadFotoWithPurge({
        idInventario: state.activeInventario.idInventario,
        filaIdx: item.filaIdx,
        etapa: item.etapa,
        codigoItem: item.codigo,
        descripcionFoto: item.observacion || item.descripcion,
        mimeType: 'image/jpeg',
        base64Data: base64Data
      });

      if (res.foto) state.activeFotos.push(res.foto);
      item.fotosCount = Number(item.fotosCount || 0) + 1;

      els.generalPhotosCount.textContent = String(state.activeFotos.length);
      renderDetailItemPhotos(item);
      syncDetailControlsVisual(item);
      refreshSingleItemDom(item);
      markItemChanged(item);

      showToast(
        res.queuedOffline
          ? 'Foto en cola: se subirá a Drive y borrará del equipo al reconectar.'
          : 'Foto guardada directamente en Google Drive.',
        'success'
      );
    } catch (err) {
      showToast('Error con la foto: ' + err.message, 'error');
    } finally {
      els.lblItemCamBtn.textContent = 'Cámara';
    }
  }

  async function uploadPhotosForCurrentItem(files) {
    if (isReadOnly() || !files || files.length === 0 || !state.activeInventario) return;
    for (let i = 0; i < files.length; i++) {
      const comp = await Api.compressImageFile(files[i]);
      await sendBase64PhotoForCurrentItem(comp.base64Data);
      comp.base64Data = null;
    }
  }

  function getPhotosForItem(item) {
    const cod = String((item && item.codigo) || '').trim();
    if (!cod) return [];
    const et = String(item.etapa || '').trim();
    return state.activeFotos.filter(function (f) {
      const fCod = String(f.codigoItem || '').trim();
      const fEt = String(f.etapa || '').trim();
      return fCod === cod && (!fEt || !et || fEt === et);
    });
  }

  function renderDetailItemPhotos(item) {
    const itemPhotos = getPhotosForItem(item);
    const ro = isReadOnly();

    if (itemPhotos.length === 0) {
      const countFallback = Number(item.fotosCount || 0);
      if (countFallback === 0) {
        els.detailItemPhotosList.innerHTML = '';
        return;
      }
      const fallbackChips = [];
      for (let i = 0; i < countFallback; i++) {
        fallbackChips.push('<span class="photo-chip">Foto ' + (i + 1) + ' en Drive</span>');
      }
      els.detailItemPhotosList.innerHTML = fallbackChips.join('');
      return;
    }

    els.detailItemPhotosList.innerHTML = itemPhotos.map(function (f, idx) {
      const label = (f.queuedOffline || String(f.idFoto || '').indexOf('TEMP-') === 0)
        ? ('En cola ' + (idx + 1))
        : ('Foto ' + (idx + 1));
      const delBtn = ro
        ? ''
        : '<button type="button" class="photo-chip-del" data-del-foto="' + escapeHtml(f.idFoto) + '" title="Eliminar fotografía">&times;</button>';

      return '<span class="photo-chip-interactive">' +
        '<button type="button" class="photo-chip-view" data-view-foto="' + escapeHtml(f.idFoto) + '" title="Previsualizar fotografía">' +
          '<span>👁 ' + escapeHtml(label) + '</span>' +
        '</button>' +
        delBtn +
      '</span>';
    }).join('');
  }

  async function sendBase64GeneralPhoto(base64Data) {
    if (isReadOnly() || !state.activeInventario) return;
    const desc = els.genFotoDesc.value.trim();

    try {
      els.lblGenCamBtn.textContent = 'Subiendo...';
      const res = await Api.uploadFotoWithPurge({
        idInventario: state.activeInventario.idInventario,
        filaIdx: '',
        etapa: state.filters.etapa || '',
        codigoItem: '',
        descripcionFoto: desc || 'Vista general',
        mimeType: 'image/jpeg',
        base64Data: base64Data
      });
      if (res.foto) state.activeFotos.push(res.foto);
      els.genFotoDesc.value = '';
      els.generalPhotosCount.textContent = String(state.activeFotos.length);
      renderGeneralPhotosList();

      showToast(
        res.queuedOffline
          ? 'Foto en cola: se subirá a Drive y borrará del equipo al reconectar.'
          : 'Foto general guardada directamente en Google Drive.',
        'success'
      );
    } catch (err) {
      showToast('Error al subir foto: ' + err.message, 'error');
    } finally {
      els.lblGenCamBtn.textContent = 'Tomar foto';
    }
  }

  async function uploadGeneralPhotos(files) {
    if (isReadOnly() || !files || files.length === 0 || !state.activeInventario) return;
    for (let i = 0; i < files.length; i++) {
      const comp = await Api.compressImageFile(files[i]);
      await sendBase64GeneralPhoto(comp.base64Data);
      comp.base64Data = null;
    }
  }

  function renderGeneralPhotosList() {
    if (state.activeFotos.length === 0) {
      els.generalPhotosGallery.innerHTML = '<p class="muted-xs" style="text-align:center;padding:14px;">Aún no hay fotos en este inventario.</p>';
      return;
    }

    const ro = isReadOnly();
    els.generalPhotosGallery.innerHTML = state.activeFotos.slice().reverse().map(function (f) {
      const cod = String(f.codigoItem || '').trim();
      const matchedItem = cod
        ? state.activeItems.find(function (it) {
            return String(it.codigo || '').trim() === cod && (!f.etapa || !it.etapa || it.etapa === f.etapa);
          })
        : null;
      const titleText = cod
        ? (cod + (matchedItem ? (' · ' + matchedItem.descripcion) : ''))
        : (f.descripcionFoto && f.descripcionFoto !== 'Vista general' ? f.descripcionFoto : 'Fotografía general');
      const subLabel = cod ? 'Producto' : 'General';
      const delBtn = ro
        ? ''
        : '<button type="button" class="btn-danger-glass btn-danger-mini" data-del-foto="' + escapeHtml(f.idFoto) + '">Eliminar</button>';

      return '<div class="photo-history-card glass-card">' +
        '<div class="item-card-main" style="cursor:pointer;" data-view-foto="' + escapeHtml(f.idFoto) + '">' +
          '<p class="item-card-desc">' + escapeHtml(titleText) + '</p>' +
          '<div class="item-card-sub">' +
            '<span>' + escapeHtml(subLabel) + '</span>' +
            (f.etapa ? '<span class="mini-stage">' + escapeHtml(f.etapa) + '</span>' : '') +
            (f.responsable ? '<span class="counted-by-mini">· ' + escapeHtml(formatCounterShortName(f.responsable)) + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="photo-history-actions">' +
          '<button type="button" class="btn-glass btn-compact" data-view-foto="' + escapeHtml(f.idFoto) + '">Ver</button>' +
          delBtn +
        '</div>' +
      '</div>';
    }).join('');
  }

  function handlePhotoChipActionClick(e) {
    const delBtn = e.target.closest('[data-del-foto]');
    if (delBtn) {
      e.preventDefault();
      e.stopPropagation();
      const fDel = state.activeFotos.find(function (x) { return String(x.idFoto) === String(delBtn.dataset.delFoto); });
      if (fDel) confirmAndDeletePhoto(fDel);
      return;
    }

    const viewBtn = e.target.closest('[data-view-foto]');
    if (viewBtn) {
      e.preventDefault();
      e.stopPropagation();
      const fView = state.activeFotos.find(function (x) { return String(x.idFoto) === String(viewBtn.dataset.viewFoto); });
      if (fView) openPhotoViewerModal(fView);
    }
  }

  async function openPhotoViewerModal(foto) {
    if (!foto) return;
    haptic(10);
    state.viewingFoto = foto;

    const cod = String(foto.codigoItem || '').trim();
    const matchedItem = cod
      ? state.activeItems.find(function (it) {
          return String(it.codigo || '').trim() === cod && (!foto.etapa || !it.etapa || it.etapa === foto.etapa);
        })
      : null;

    els.photoViewerTitle.textContent = cod
      ? ('Producto ' + cod)
      : 'Fotografía General';

    const metaParts = [];
    if (matchedItem && matchedItem.descripcion) metaParts.push(matchedItem.descripcion);
    else if (!cod && foto.descripcionFoto && foto.descripcionFoto !== 'Vista general') metaParts.push(foto.descripcionFoto);
    if (foto.responsable) metaParts.push('Tomada por ' + foto.responsable);
    if (foto.fechaHora) metaParts.push(foto.fechaHora);
    els.photoViewerMeta.textContent = metaParts.join(' · ');

    els.btnDeleteCurrentPhoto.classList.toggle('hidden', isReadOnly());
    els.btnDeleteCurrentPhoto.disabled = false;

    els.photoViewerImg.removeAttribute('src');
    els.photoViewerImg.classList.add('hidden');
    els.photoViewerLoading.textContent = 'Cargando fotografía...';
    els.photoViewerLoading.classList.remove('hidden');

    openModal('modalPhotoViewer');

    try {
      const res = await Api.getFotoPreview(foto);
      if (!state.viewingFoto || state.viewingFoto.idFoto !== foto.idFoto) return;
      els.photoViewerImg.src = 'data:' + (res.mimeType || 'image/jpeg') + ';base64,' + res.base64Data;
      els.photoViewerLoading.classList.add('hidden');
      els.photoViewerImg.classList.remove('hidden');
    } catch (err) {
      if (!state.viewingFoto || state.viewingFoto.idFoto !== foto.idFoto) return;
      els.photoViewerLoading.textContent = err.message || 'No se pudo previsualizar la fotografía.';
    }
  }

  function closePhotoViewerModal() {
    state.viewingFoto = null;
    if (els.photoViewerImg) {
      els.photoViewerImg.removeAttribute('src');
      els.photoViewerImg.classList.add('hidden');
    }
    closeModal('modalPhotoViewer');
  }

  async function confirmAndDeletePhoto(foto) {
    if (!foto || !state.activeInventario || isReadOnly()) return;
    const isOfflineTemp = String(foto.idFoto || '').indexOf('TEMP-') === 0;
    if (!isOfflineTemp && navigator.onLine === false) {
      showToast('Necesitas conexión a internet para eliminar una fotografía guardada en Google Drive.', 'error');
      return;
    }

    const ok = confirm('¿Eliminar esta fotografía del inventario y de Google Drive?');
    if (!ok) return;

    try {
      if (els.btnDeleteCurrentPhoto) els.btnDeleteCurrentPhoto.disabled = true;

      const res = await Api.deleteFoto({
        idInventario: state.activeInventario.idInventario,
        idFoto: foto.idFoto,
        driveFileId: foto.driveFileId || ''
      });

      haptic(14);
      const offlineRemaining = state.activeFotos.filter(function (f) {
        return String(f.idFoto || '').indexOf('TEMP-') === 0 && f.idFoto !== foto.idFoto;
      });

      if (Array.isArray(res.fotos)) {
        state.activeFotos = res.fotos.concat(offlineRemaining);
      } else {
        state.activeFotos = state.activeFotos.filter(function (f) { return f.idFoto !== foto.idFoto; });
      }

      els.generalPhotosCount.textContent = String(state.activeFotos.length);

      const cod = String(foto.codigoItem || '').trim();
      if (cod) {
        state.activeItems.forEach(function (it) {
          if (String(it.codigo || '').trim() === cod && (!foto.etapa || !it.etapa || it.etapa === foto.etapa)) {
            it.fotosCount = getPhotosForItem(it).length;
            const k = String(it.filaIdx);
            if (state.dirtyMap[k]) {
              state.dirtyMap[k].item.fotosCount = it.fotosCount;
              Api.savePendingDeltaItem(state.activeInventario.idInventario, state.dirtyMap[k].item);
            }
            refreshSingleItemDom(it);
            if (!els.modalItemDetail.classList.contains('hidden') && String(state.detailFilaIdx) === k) {
              renderDetailItemPhotos(it);
              syncDetailControlsVisual(it);
            }
          }
        });
      }

      if (!els.modalFotosGeneral.classList.contains('hidden')) {
        renderGeneralPhotosList();
      }
      if (state.viewingFoto && state.viewingFoto.idFoto === foto.idFoto) {
        closePhotoViewerModal();
      }

      showToast('Fotografía eliminada.', 'success');
    } catch (err) {
      showToast('No se pudo eliminar la foto: ' + err.message, 'error');
    } finally {
      if (els.btnDeleteCurrentPhoto) els.btnDeleteCurrentPhoto.disabled = false;
    }
  }

  // =========================================================
  // COMPARATIVO CONTRA INVENTARIO ANTERIOR (BOTÓN INDEPENDIENTE)
  // =========================================================
  function getPreviousInventoriesForActiveProject() {
    const active = state.activeInventario;
    if (!active) return [];
    const activeNameNorm = String(active.nombreProyecto || '').trim().toLowerCase();

    const sameProj = state.inventarios.filter(function (inv) {
      if (inv.idInventario === active.idInventario) return false;
      if (active.idProyecto && inv.idProyecto && inv.idProyecto === active.idProyecto) return true;
      return String(inv.nombreProyecto || '').trim().toLowerCase() === activeNameNorm;
    });

    sameProj.sort(function (a, b) {
      const aPrior = String(a.fechaInventario || '') <= String(active.fechaInventario || '') ? 1 : 0;
      const bPrior = String(b.fechaInventario || '') <= String(active.fechaInventario || '') ? 1 : 0;
      if (aPrior !== bPrior) return bPrior - aPrior;
      const cmpDate = String(b.fechaInventario || '').localeCompare(String(a.fechaInventario || ''));
      if (cmpDate !== 0) return cmpDate;
      return String(b.idInventario || '').localeCompare(String(a.idInventario || ''));
    });

    return sameProj;
  }

  async function openComparativoModal() {
    if (!state.activeInventario) return;
    haptic(10);

    const candidates = getPreviousInventoriesForActiveProject();
    openModal('modalComparativo');

    if (candidates.length === 0) {
      els.comparativoControlsWrap.classList.add('hidden');
      els.comparativoListContainer.innerHTML =
        '<div class="empty-state glass-card">Este es el primer inventario registrado para este proyecto. Aún no existe un inventario anterior para comparar.</div>';
      return;
    }

    els.comparativoControlsWrap.classList.remove('hidden');
    state.comparativoFilter = 'NOVEDAD';
    state.comparativoQuery = '';
    els.inputSearchComparativo.value = '';
    els.comparativoFilterPills.querySelectorAll('[data-comp-filter]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.compFilter === 'NOVEDAD');
    });

    els.selectComparativoInv.innerHTML = candidates.map(function (inv) {
      const label = formatDateDdMmYyyy(inv.fechaInventario) + ' · ' + (inv.estado === 'Finalizado' ? 'Finalizado' : 'En curso');
      return '<option value="' + escapeHtml(inv.idInventario) + '">' + escapeHtml(label) + '</option>';
    }).join('');

    const targetPrevId = candidates[0].idInventario;
    els.selectComparativoInv.value = targetPrevId;
    await loadAndRenderComparativo(targetPrevId);
  }

  async function loadAndRenderComparativo(prevInvId) {
    if (!prevInvId) return;
    els.comparativoListContainer.innerHTML = buildSkeletonHtml(4);
    els.comparativoKpis.innerHTML = '';

    try {
      let prevData = state.comparativoCache[prevInvId];
      if (!prevData) {
        prevData = await Api.getInventario(prevInvId);
        state.comparativoCache[prevInvId] = prevData;
      }
      state.comparativoPrevInv = prevData.inventario;
      state.comparativoPrevItems = (prevData.items || []).filter(function (it) { return !it.excluido; });
      renderComparativoItemsList();
    } catch (err) {
      els.comparativoListContainer.innerHTML =
        '<div class="empty-state glass-card">No fue posible cargar el inventario anterior: ' + escapeHtml(err.message) + '</div>';
    }
  }

  function formatComparativoItemSummary(it) {
    if (!it) return { main: 'No existía en ese corte', obs: '' };
    const un = it.un ? (' ' + it.un) : '';

    if (it.noContable || it.estadoItem === 'NO_CONTABLE') {
      return { main: 'No contable', obs: it.observacion || '' };
    }
    if (it.estadoItem === 'CONFORME' || it.conforme) {
      return { main: 'Conforme (' + formatNumber(it.disponible) + un + ')', obs: it.observacion || '' };
    }
    if (it.estadoItem === 'DIFERENCIA') {
      const d = (it.diferencia !== '' && it.diferencia !== null && it.diferencia !== undefined)
        ? Number(it.diferencia)
        : (Number(it.cantidad || 0) - Number(it.disponible || 0));
      const difTxt = d < 0
        ? (formatNumber(Math.abs(d)) + ' Faltante(s)')
        : (formatNumber(d) + ' Sobrante(s)');
      return {
        main: formatNumber(it.cantidad) + ' de ' + formatNumber(it.disponible) + un + ' · ' + difTxt,
        obs: it.observacion || ''
      };
    }
    return { main: 'Pendiente (Disp: ' + formatNumber(it.disponible) + un + ')', obs: it.observacion || '' };
  }

  function renderComparativoItemsList() {
    const prevByStageCod = {};
    const prevByCod = {};

    state.comparativoPrevItems.forEach(function (pIt) {
      const cod = String(pIt.codigo || '').trim();
      const et = String(pIt.etapa || '').trim();
      if (!cod) return;
      prevByStageCod[et + '||' + cod] = pIt;
      if (!prevByCod[cod]) prevByCod[cod] = pIt;
    });

    const activeValid = state.activeItems.filter(function (it) { return !it.excluido; });
    let totalRecurrentes = 0;
    let totalAntDif = 0;
    let totalActDif = 0;

    const rows = activeValid.map(function (curr) {
      const cod = String(curr.codigo || '').trim();
      const et = String(curr.etapa || '').trim();
      const prev = prevByStageCod[et + '||' + cod] || prevByCod[cod] || null;

      const prevHasDiff = Boolean(prev && (prev.estadoItem === 'DIFERENCIA' || prev.estadoItem === 'NO_CONTABLE' || prev.noContable));
      const currHasDiff = Boolean(curr.estadoItem === 'DIFERENCIA' || curr.estadoItem === 'NO_CONTABLE' || curr.noContable);
      const isRecurrent = Boolean(prev && prev.estadoItem === 'DIFERENCIA' && curr.estadoItem === 'DIFERENCIA');

      if (isRecurrent) totalRecurrentes++;
      if (prevHasDiff) totalAntDif++;
      if (currHasDiff) totalActDif++;

      return {
        curr: curr,
        prev: prev,
        prevHasDiff: prevHasDiff,
        currHasDiff: currHasDiff,
        isRecurrent: isRecurrent
      };
    });

    els.comparativoKpis.innerHTML =
      '<span class="comp-kpi-pill ' + (totalRecurrentes > 0 ? 'alert' : '') + '">Recurrentes: ' + totalRecurrentes + '</span>' +
      '<span class="comp-kpi-pill ' + (totalAntDif > 0 ? 'warn' : '') + '">Con novedad anterior: ' + totalAntDif + '</span>' +
      '<span class="comp-kpi-pill">Con novedad actual: ' + totalActDif + '</span>';

    const q = state.comparativoQuery.trim().toLowerCase();
    const filter = state.comparativoFilter;

    const filteredRows = rows
      .filter(function (r) {
        if (filter === 'RECURRENTE' && !r.isRecurrent) return false;
        if (filter === 'ANT_DIF' && !r.prevHasDiff) return false;
        if (filter === 'ACT_DIF' && !r.currHasDiff) return false;
        if (filter === 'NOVEDAD' && !r.prevHasDiff && !r.currHasDiff) return false;

        if (q) {
          const c = String(r.curr.codigo || '').toLowerCase();
          const d = String(r.curr.descripcion || '').toLowerCase();
          if (c.indexOf(q) < 0 && d.indexOf(q) < 0) return false;
        }
        return true;
      })
      .sort(function (a, b) {
        if (a.isRecurrent !== b.isRecurrent) return a.isRecurrent ? -1 : 1;
        return String(a.curr.descripcion || '').localeCompare(String(b.curr.descripcion || ''), 'es', {
          sensitivity: 'base',
          numeric: true
        });
      });

    if (filteredRows.length === 0) {
      els.comparativoListContainer.innerHTML =
        '<div class="empty-state glass-card">No hay ítems que coincidan con este filtro comparativo.</div>';
      return;
    }

    const prevDateLabel = state.comparativoPrevInv ? formatDateDdMmYyyy(state.comparativoPrevInv.fechaInventario) : 'Anterior';
    const currDateLabel = state.activeInventario ? formatDateDdMmYyyy(state.activeInventario.fechaInventario) : 'Actual';

    els.comparativoListContainer.innerHTML = filteredRows.map(function (r) {
      const prevSum = formatComparativoItemSummary(r.prev);
      const currSum = formatComparativoItemSummary(r.curr);

      let badgeHtml = '<span class="comp-badge clean">Sin diferencia</span>';
      if (r.isRecurrent) {
        badgeHtml = '<span class="comp-badge recurrent">Diferencia recurrente</span>';
      } else if (r.prevHasDiff && !r.currHasDiff) {
        badgeHtml = '<span class="comp-badge prev-diff">Novedad en anterior</span>';
      } else if (r.currHasDiff) {
        badgeHtml = '<span class="comp-badge curr-diff">Novedad actual</span>';
      }

      return '<div class="comp-item-card">' +
        '<div class="comp-item-head">' +
          '<div class="comp-item-title">' +
            '<span class="mono-code">' + escapeHtml(r.curr.codigo) + '</span> · ' +
            escapeHtml(r.curr.descripcion) +
            (r.curr.etapa ? ' <span class="mini-stage">' + escapeHtml(r.curr.etapa) + '</span>' : '') +
          '</div>' +
          badgeHtml +
        '</div>' +
        '<div class="comp-cols">' +
          '<div class="comp-col-box">' +
            '<span class="comp-col-label">Anterior (' + escapeHtml(prevDateLabel) + ')</span>' +
            '<span class="comp-col-val">' + escapeHtml(prevSum.main) + '</span>' +
            (prevSum.obs ? '<span class="comp-col-obs">' + escapeHtml(prevSum.obs) + '</span>' : '') +
          '</div>' +
          '<div class="comp-col-box">' +
            '<span class="comp-col-label">Actual (' + escapeHtml(currDateLabel) + ')</span>' +
            '<span class="comp-col-val">' + escapeHtml(currSum.main) + '</span>' +
            (currSum.obs ? '<span class="comp-col-obs">' + escapeHtml(currSum.obs) + '</span>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  // =========================================================
  // VISTA RÁPIDA EN MEMORIA DEL PDF GENERADO
  // =========================================================
  function revokeCurrentPdfBlobUrl() {
    if (state.currentPdfBlobUrl) {
      try { URL.revokeObjectURL(state.currentPdfBlobUrl); } catch (e) { /* ignore */ }
      state.currentPdfBlobUrl = null;
    }
    if (els.pdfPreviewFrame) {
      els.pdfPreviewFrame.removeAttribute('src');
      els.pdfPreviewFrame.classList.add('hidden');
    }
    if (els.btnOpenPdfFullTab) {
      els.btnOpenPdfFullTab.classList.add('hidden');
    }
  }

  function closePdfPreviewModal() {
    revokeCurrentPdfBlobUrl();
    closeModal('modalPdfPreview');
  }

  function base64ToPdfBlobUrl(base64Str) {
    const clean = base64Str.indexOf(',') >= 0 ? base64Str.split(',')[1] : base64Str;
    const bin = atob(clean);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'application/pdf' });
    return URL.createObjectURL(blob);
  }

  function showPdfPreviewFromBase64(titleText, pdfBase64) {
    revokeCurrentPdfBlobUrl();
    els.pdfPreviewTitle.textContent = titleText || 'Vista Rápida PDF';
    els.pdfPreviewLoading.classList.add('hidden');

    const blobUrl = base64ToPdfBlobUrl(pdfBase64);
    state.currentPdfBlobUrl = blobUrl;

    els.pdfPreviewFrame.src = blobUrl + '#toolbar=1&navpanes=0&view=FitH';
    els.pdfPreviewFrame.classList.remove('hidden');
    els.btnOpenPdfFullTab.classList.remove('hidden');

    openModal('modalPdfPreview');
  }

  async function handleQuickViewExistingPdf(tipo) {
    if (!state.activeInventario || !isDesktopViewport()) return;
    if (navigator.onLine === false) {
      showToast('Necesitas conexión a internet para abrir la vista rápida del PDF.', 'error');
      return;
    }

    haptic(10);
    revokeCurrentPdfBlobUrl();
    els.pdfPreviewTitle.textContent = tipo === 'FOTOS'
      ? 'Vista Rápida · Registro Fotográfico'
      : 'Vista Rápida · Inventario';
    els.pdfPreviewLoading.textContent = 'Cargando vista rápida del PDF...';
    els.pdfPreviewLoading.classList.remove('hidden');
    openModal('modalPdfPreview');

    try {
      const res = await Api.getPdfPreview(state.activeInventario.idInventario, tipo);
      if (els.modalPdfPreview.classList.contains('hidden')) return;
      showPdfPreviewFromBase64(els.pdfPreviewTitle.textContent, res.pdfBase64);
    } catch (err) {
      els.pdfPreviewLoading.textContent = err.message || 'No se pudo cargar el PDF.';
    }
  }

  // =========================================================
  // ÍTEM EXTRA + 3 ACCIONES SEPARADAS: PDF TABLA / PDF FOTOS / FINALIZAR
  // =========================================================
  function openExtraItemModal() {
    if (isReadOnly()) return;
    els.formItemExtra.reset();
    els.extraEtapa.value = state.filters.etapa || (state.activeItems[0] && state.activeItems[0].etapa) || 'E1';
    els.extraUn.value = 'UN';
    openModal('modalItemExtra');
  }

  function handleAddExtraItemSubmit(e) {
    e.preventDefault();
    if (isReadOnly()) return;

    const uniqueIdx = Date.now();
    const cant = parseFloat(els.extraCantidad.value);

    const nuevo = {
      filaIdx: uniqueIdx,
      etapa: els.extraEtapa.value.trim().toUpperCase() || 'General',
      uniNegocio: 'EXTRA',
      descUnidadNeg: state.activeInventario ? state.activeInventario.nombreProyecto : '',
      codigo: els.extraCodigo.value.trim() || ('EXTRA-' + String(uniqueIdx).slice(-4)),
      descripcion: els.extraDescripcion.value.trim(),
      un: els.extraUn.value.trim().toUpperCase() || 'UN',
      disponible: 0,
      familiaCod: '00',
      familiaDesc: 'ADICIONAL EN BODEGA',
      conforme: false,
      noContable: false,
      estadoItem: 'DIFERENCIA',
      cantidad: isNaN(cant) ? 0 : cant,
      diferencia: isNaN(cant) ? 0 : cant,
      observacion: els.extraObservacion.value.trim(),
      fotosCount: 0,
      esExtra: true,
      tieneVencimiento: false,
      fechaVencimiento: '',
      excluido: false
    };

    state.activeItems.unshift(nuevo);
    closeModal('modalItemExtra');
    buildFilterOptionsForActiveInv();
    renderItemsView();
    markItemChanged(nuevo);
    showToast('Ítem extra agregado', 'success');
  }

  function checkIncompleteItemsAndHighlight() {
    const incompletos = state.activeItems.filter(function (it) {
      return !it.excluido && Boolean(getMissingRequirement(it));
    });
    if (incompletos.length > 0) {
      resetFilters();
      state.filters.estado = 'SIN_REQ';
      updateFilterUiState();
      renderItemsView();
      showToast('Completa los datos pendientes en ' + incompletos.length + ' ítem(s) resaltado(s).', 'error');
      return false;
    }
    return true;
  }

  /**
   * 1. Botón "PDF Tabla": genera o actualiza en Drive el PDF de la tabla SIN finalizar el inventario.
   */
  async function handleGeneratePdfTablaClick() {
    if (!state.activeInventario || isReadOnly()) return;
    if (navigator.onLine === false) {
      showToast('Necesitas conexión a internet para generar el PDF en Google Drive.', 'error');
      return;
    }

    await flushSyncNow();
    await runDeltaSync(true);

    if (!checkIncompleteItemsAndHighlight()) return;

    const pendientes = state.activeItems.filter(function (it) { return !it.excluido && it.estadoItem === 'PENDIENTE'; });
    if (pendientes.length > 0) {
      const ok = confirm(
        'Faltan ' + pendientes.length + ' elemento(s) por revisar.\n' +
        '¿Deseas generar el PDF de la tabla en Drive de todas formas? (El inventario seguirá abierto para seguir editando).'
      );
      if (!ok) return;
    }

    try {
      els.btnGenPdfTabla.disabled = true;
      setSyncPillState('Generando PDF Tabla...', 'syncing');

      const onDesktop = isDesktopViewport();
      const remainingChanges = Object.keys(state.dirtyMap).map(function (k) { return state.dirtyMap[k].item; });
      const res = await Api.generarPdfTabla({
        idInventario: state.activeInventario.idInventario,
        includePreview: onDesktop,
        changes: remainingChanges
      });

      state.dirtyMap = {};
      if (res.pdfUrl) {
        state.activeInventario.pdfUrl = res.pdfUrl;
        const homeInv = state.inventarios.find(function (i) { return i.idInventario === state.activeInventario.idInventario; });
        if (homeInv) homeInv.pdfUrl = res.pdfUrl;
        renderConteoHeader();
      }

      setSyncPillState('PDF Tabla en Drive', '');
      if (onDesktop && res.pdfBase64) {
        showToast('PDF de la Tabla generado. Mostrando vista rápida.', 'success');
        showPdfPreviewFromBase64('Vista Rápida · Inventario', res.pdfBase64);
      } else {
        showToast('PDF de la Tabla actualizado en Google Drive.', 'success');
      }
    } catch (err) {
      setSyncPillState('Error PDF', 'error');
      showToast(err.message, 'error');
    } finally {
      els.btnGenPdfTabla.disabled = false;
    }
  }

  /**
   * 2. Botón "PDF Fotos": genera o actualiza en Drive el PDF de imágenes (1° generales, 2° por producto) SIN finalizar.
   */
  async function handleGeneratePdfFotosClick() {
    if (!state.activeInventario || isReadOnly()) return;
    if (navigator.onLine === false) {
      showToast('Necesitas conexión a internet para generar el PDF en Google Drive.', 'error');
      return;
    }

    await Api.flushPhotoOutbox();
    await flushSyncNow();

    if (state.activeFotos.length === 0) {
      showToast('Aún no hay fotografías tomadas en este inventario.', 'error');
      return;
    }

    try {
      els.btnGenPdfFotos.disabled = true;
      setSyncPillState('Generando PDF Fotos...', 'syncing');

      const onDesktop = isDesktopViewport();
      const remainingChanges = Object.keys(state.dirtyMap).map(function (k) { return state.dirtyMap[k].item; });
      const res = await Api.generarPdfFotos({
        idInventario: state.activeInventario.idInventario,
        includePreview: onDesktop,
        changes: remainingChanges
      });

      if (res.pdfFotosUrl) {
        state.activeInventario.pdfFotosUrl = res.pdfFotosUrl;
        const homeInv = state.inventarios.find(function (i) { return i.idInventario === state.activeInventario.idInventario; });
        if (homeInv) homeInv.pdfFotosUrl = res.pdfFotosUrl;
        renderConteoHeader();
      }

      setSyncPillState('PDF Fotos en Drive', '');
      if (onDesktop && res.pdfBase64) {
        showToast('PDF de Registro Fotográfico generado. Mostrando vista rápida.', 'success');
        showPdfPreviewFromBase64('Vista Rápida · Registro Fotográfico', res.pdfBase64);
      } else {
        showToast('PDF de Registro Fotográfico actualizado en Google Drive.', 'success');
      }
    } catch (err) {
      setSyncPillState('Error PDF Fotos', 'error');
      showToast(err.message, 'error');
    } finally {
      els.btnGenPdfFotos.disabled = false;
    }
  }

  /**
   * 3. Botón "Finalizar": cierra definitivamente el inventario pasándolo a Solo Visualización.
   */
  async function handleFinalizeInventoryClick() {
    if (!state.activeInventario || isReadOnly()) return;
    if (navigator.onLine === false) {
      showToast('Necesitas conexión a internet para finalizar el inventario.', 'error');
      return;
    }

    await flushSyncNow();
    await runDeltaSync(true);

    if (!checkIncompleteItemsAndHighlight()) return;

    const pendientes = state.activeItems.filter(function (it) { return !it.excluido && it.estadoItem === 'PENDIENTE'; });
    const warnText = pendientes.length > 0
      ? ('Atención: Aún faltan ' + pendientes.length + ' elemento(s) por revisar.\n\n')
      : '';

    const confirmClose = confirm(
      warnText +
      '¿Finalizar definitivamente este inventario?\n' +
      'Una vez finalizado pasará a modo Solo Visualización y ya no podrá modificarse.'
    );
    if (!confirmClose) return;

    try {
      els.btnFinalizeInv.disabled = true;
      setSyncPillState('Finalizando...', 'syncing');

      const remainingChanges = Object.keys(state.dirtyMap).map(function (k) { return state.dirtyMap[k].item; });
      await Api.finalizarInventario({
        idInventario: state.activeInventario.idInventario,
        changes: remainingChanges
      });

      haptic(20);
      state.dirtyMap = {};
      state.activeInventario.estado = 'Finalizado';
      stopLivePoll();

      renderConteoHeader();
      renderItemsView();
      await refreshInitialData();
      showToast('Inventario finalizado y bloqueado en modo solo visualización.', 'success');
    } catch (err) {
      setSyncPillState('Error al finalizar', 'error');
      showToast(err.message, 'error');
    } finally {
      els.btnFinalizeInv.disabled = false;
    }
  }
})();
