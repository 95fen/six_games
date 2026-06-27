(function () {
  "use strict";

  function createEl(tagName, className, attributes) {
    var element = document.createElement(tagName);
    if (className) {
      element.className = className;
    }

    Object.keys(attributes || {}).forEach(function (key) {
      element.setAttribute(key, attributes[key]);
    });

    return element;
  }

  function createImage(className, src, alt) {
    var img = createEl("img", className, {
      src: src,
      alt: alt || "",
      draggable: "false",
    });
    return img;
  }

  function createScreenController(root, gameData, storyEngine) {
    var SETTINGS_KEY = "sixGames.settings";
    var activeRoute = "";
    var isTransitioning = false;
    var isPageTurning = false;
    var selectedEntityId = "";
    var musicAudio = new Audio();
    var activeMusicScope = "";
    var activeMusicSrc = "";
    var isMusicUnlocked = false;
    var settings = loadSettings();
    var isSettingsOpen = false;
    var settingsContext = "home";
    var activeTip = null;
    var dragGuide = null;
    var isFrameNoteVisible = false;
    var levelStoryState = {
      levelId: "",
      fullText: "",
      visibleText: "",
      phase: "idle",
      timerId: 0,
      transitionTimerId: 0,
      token: 0,
    };

    preloadBookTransitionFrames();
    setupBackgroundMusicUnlock();

    function clearRoot() {
      while (root.firstChild) {
        root.removeChild(root.firstChild);
      }
    }

    function render() {
      var state = storyEngine.getState();
      updateBackgroundMusic(state);
      if (state.route !== gameData.routes.level) {
        clearLevelStoryState();
      }

      if (state.route === activeRoute && root.firstChild) {
        return;
      }

      activeRoute = state.route;
      clearRoot();

      if (state.route === gameData.routes.preface) {
        renderPreface();
        return;
      }

      if (state.route === gameData.routes.catalog) {
        renderCatalog(state);
        return;
      }

      if (state.route === gameData.routes.level) {
        renderLevel(state);
        return;
      }

      renderHome();
    }

    function setupBackgroundMusicUnlock() {
      ["pointerdown", "keydown", "dragstart"].forEach(function (eventName) {
        document.addEventListener(eventName, unlockBackgroundMusic, {
          once: true,
          passive: true,
        });
      });
    }

    function unlockBackgroundMusic() {
      isMusicUnlocked = true;
      tryPlayBackgroundMusic();
    }

    function updateBackgroundMusic(state) {
      var musicConfig = getBackgroundMusicConfig(state);
      var nextTrack;

      if (!settings.musicEnabled) {
        musicAudio.pause();
        return;
      }

      if (state.activeCompletionVideo) {
        musicAudio.pause();
        return;
      }

      if (!musicConfig || !musicConfig.tracks.length) {
        stopBackgroundMusic();
        return;
      }

      if (musicConfig.scope === activeMusicScope && activeMusicSrc) {
        musicAudio.volume = musicConfig.volume;
        tryPlayBackgroundMusic();
        return;
      }

      nextTrack = pickBackgroundTrack(musicConfig.tracks);
      activeMusicScope = musicConfig.scope;
      activeMusicSrc = nextTrack;
      musicAudio.pause();
      musicAudio = new Audio(nextTrack);
      musicAudio.loop = true;
      musicAudio.volume = musicConfig.volume;
      tryPlayBackgroundMusic();
    }

    function getBackgroundMusicConfig(state) {
      var configs = gameData.backgroundMusic || {};
      var scope = getBackgroundMusicScope(state);
      var config = configs[scope] || null;

      if (!config || !Array.isArray(config.tracks)) {
        return null;
      }

      return {
        scope: scope,
        tracks: config.tracks,
        volume: Number(config.volume) || 0.48,
      };
    }

    function getBackgroundMusicScope(state) {
      if (state.route === gameData.routes.home) {
        return "home";
      }
      if (state.route === gameData.routes.preface) {
        return "preface";
      }
      if (state.route === gameData.routes.level && state.currentChapter) {
        return "chapter:" + state.currentChapter;
      }
      if (state.route === gameData.routes.catalog) {
        return "home";
      }

      return "";
    }

    function pickBackgroundTrack(tracks) {
      var candidates = tracks.filter(function (track) {
        return track !== activeMusicSrc;
      });
      var pool = candidates.length ? candidates : tracks;
      var index = Math.floor(Math.random() * pool.length);

      return pool[index];
    }

    function tryPlayBackgroundMusic() {
      var playAttempt;

      if (!isMusicUnlocked || !activeMusicSrc || !settings.musicEnabled) {
        return;
      }

      playAttempt = musicAudio.play();
      if (playAttempt && typeof playAttempt.catch === "function") {
        playAttempt.catch(function () {
          return;
        });
      }
    }

    function stopBackgroundMusic() {
      activeMusicScope = "";
      activeMusicSrc = "";
      musicAudio.pause();
    }

    function rerender() {
      activeRoute = "";
      render();
    }

    function createSettingsButton(context) {
      var button = createEl("button", "settings-button", {
        type: "button",
        "aria-label": "设置",
        title: "设置",
      });
      var icon = createImage(
        "settings-button-icon",
        gameData.screens.home.settingsIcon,
        "",
      );

      button.appendChild(icon);
      button.addEventListener("click", function () {
        button.classList.add("is-spinning");
        window.setTimeout(function () {
          isSettingsOpen = !(isSettingsOpen && settingsContext === context);
          settingsContext = context;
          rerender();
        }, 180);
      });

      return button;
    }

    function createSettingsPanel(context) {
      var overlay = createEl("aside", "settings-overlay", {
        "aria-label": "设置界面",
      });
      var panel = createEl("section", "settings-panel");
      var title = createEl("div", "settings-title");
      var closeButton = createEl("button", "settings-close", {
        type: "button",
        "aria-label": "关闭设置",
      });
      var controls = createEl("div", "settings-controls");

      title.textContent = "设置";
      closeButton.textContent = "×";
      closeButton.addEventListener("click", function () {
        isSettingsOpen = false;
        rerender();
      });

      controls.appendChild(
        createSettingsToggle("音效", settings.soundEnabled, function () {
          updateSettings({
            soundEnabled: !settings.soundEnabled,
          });
        }),
      );
      controls.appendChild(
        createSettingsToggle("背景音乐", settings.musicEnabled, function () {
          updateSettings({
            musicEnabled: !settings.musicEnabled,
          });
        }),
      );

      panel.appendChild(closeButton);
      panel.appendChild(title);
      panel.appendChild(controls);
      if (context === "home") {
        panel.appendChild(createHomeSettingsActions());
      }
      overlay.appendChild(panel);
      overlay.addEventListener("click", function (event) {
        if (event.target === overlay) {
          isSettingsOpen = false;
          rerender();
        }
      });

      return overlay;
    }

    function createSettingsToggle(label, checked, onToggle) {
      var button = createEl(
        "button",
        "settings-toggle" + (checked ? " is-on" : ""),
        {
          type: "button",
          "aria-pressed": checked ? "true" : "false",
        },
      );
      var text = createEl("span", "settings-toggle-text");
      var switchTrack = createEl("span", "settings-toggle-track");
      var switchThumb = createEl("span", "settings-toggle-thumb");

      text.textContent = label;
      switchTrack.appendChild(switchThumb);
      button.appendChild(text);
      button.appendChild(switchTrack);
      button.addEventListener("click", onToggle);
      return button;
    }

    function createHomeSettingsActions() {
      var actions = createEl("div", "settings-actions");
      var continueButton = createEl("button", "settings-action primary", {
        type: "button",
      });
      var newGameButton = createEl("button", "settings-action danger", {
        type: "button",
      });

      continueButton.textContent = "继续游戏";
      newGameButton.textContent = "新建存档";
      continueButton.addEventListener("click", function () {
        var chapterIndex = storyEngine.getContinueCatalogChapter();

        isSettingsOpen = false;
        playBookTransition(
          "next",
          function () {
            storyEngine.goToCatalog(chapterIndex);
            selectedEntityId = "";
          },
          { quick: true },
        );
      });
      newGameButton.addEventListener("click", function () {
        storyEngine.resetSaveData();
        storyEngine.goTo(gameData.routes.home);
        selectedEntityId = "";
        isSettingsOpen = false;
        rerender();
      });
      actions.appendChild(continueButton);
      actions.appendChild(newGameButton);
      return actions;
    }

    function updateSettings(nextSettings) {
      settings = {
        soundEnabled: nextSettings.soundEnabled !== undefined
          ? nextSettings.soundEnabled
          : settings.soundEnabled,
        musicEnabled: nextSettings.musicEnabled !== undefined
          ? nextSettings.musicEnabled
          : settings.musicEnabled,
      };
      saveSettings();
      if (!settings.musicEnabled) {
        musicAudio.pause();
      } else {
        updateBackgroundMusic(storyEngine.getState());
        tryPlayBackgroundMusic();
      }
      rerender();
    }

    function loadSettings() {
      try {
        var rawValue = window.localStorage.getItem(SETTINGS_KEY);
        var parsedValue = rawValue ? JSON.parse(rawValue) : {};

        return {
          soundEnabled: parsedValue.soundEnabled !== false,
          musicEnabled: parsedValue.musicEnabled !== false,
        };
      } catch (error) {
        return {
          soundEnabled: true,
          musicEnabled: true,
        };
      }
    }

    function saveSettings() {
      try {
        window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch (error) {
        return;
      }
    }

    function renderHome() {
      var assets = gameData.screens.home;
      var screen = createEl("section", "screen home-screen");

      var background = createImage("screen-bg home-bg", assets.background, "");
      var veil = createEl("div", "forest-veil");
      var stage = createEl("main", "home-stage");
      var bookWrap = createEl("div", "book-wrap", {
        "aria-label": gameData.title,
      });
      var bookGlow = createEl("div", "book-glow");
      var book = createImage("book-cover", assets.bookCover, gameData.title);
      var particlesBack = createImage(
        "particle-layer particle-back",
        assets.particles,
        "",
      );
      var particlesFront = createImage(
        "particle-layer particle-front",
        assets.particles,
        "",
      );
      var title = createEl("div", "home-title");
      var startButton = createEl("button", "start-button", {
        type: "button",
      });

      title.innerHTML = "<span>" + gameData.subtitle + "</span>";
      startButton.textContent = "开始冒险";
      startButton.addEventListener("click", function () {
        openBook(bookWrap, startButton);
      });

      bookWrap.appendChild(bookGlow);
      bookWrap.appendChild(particlesBack);
      bookWrap.appendChild(book);
      bookWrap.appendChild(particlesFront);
      stage.appendChild(bookWrap);
      stage.appendChild(title);
      stage.appendChild(startButton);
      screen.appendChild(background);
      screen.appendChild(veil);
      screen.appendChild(stage);
      screen.appendChild(createSettingsButton("home"));
      if (isSettingsOpen && settingsContext === "home") {
        screen.appendChild(createSettingsPanel("home"));
      }
      root.appendChild(screen);
    }

    function openBook(bookWrap, startButton) {
      if (isTransitioning) {
        return;
      }

      isTransitioning = true;
      startButton.disabled = true;
      bookWrap.classList.add("is-opening");

      window.setTimeout(function () {
        storyEngine.goTo(gameData.routes.preface);
        isTransitioning = false;
        render();
      }, 920);
    }

    function renderPreface() {
      var assets = gameData.screens.preface;
      var screen = createEl("section", "screen preface-screen");

      var background = createImage(
        "screen-bg preface-bg",
        assets.background,
        "",
      );
      var backButton = createEl("button", "back-button", {
        type: "button",
        "aria-label": "返回封面",
      });
      var pageMist = createEl("div", "page-mist");
      var prefaceMark = createEl("div", "preface-mark");
      var nextButton = createEl("button", "page-turn-button page-turn-next", {
        type: "button",
        "aria-label": "进入目录页",
      });

      backButton.textContent = "返回";
      backButton.addEventListener("click", function () {
        storyEngine.goTo(gameData.routes.home);
        render();
      });
      nextButton.textContent = ">";
      nextButton.addEventListener("click", function () {
        playBookTransition("next", function () {
          storyEngine.goToCatalog(0);
        });
      });

      screen.appendChild(background);
      screen.appendChild(pageMist);
      screen.appendChild(backButton);
      screen.appendChild(prefaceMark);
      screen.appendChild(nextButton);
      root.appendChild(screen);
    }

    function renderCatalog(state) {
      var assets = gameData.screens.catalog;
      var chapterIndex = state.currentCatalogChapter || 0;
      var chapter = gameData.chapters[chapterIndex] || gameData.chapters[0];
      var completedLevelIds = state.completedLevelIds || [];
      var screen = createEl("section", "screen catalog-screen");
      var book = createImage("catalog-book", assets.book, "章节目录");
      var backButton = createEl("button", "back-button catalog-back", {
        type: "button",
        "aria-label": "返回前言",
      });
      var panel = createEl("main", "catalog-panel");
      var eyebrow = createEl("div", "catalog-eyebrow");
      var title = createEl("h1", "catalog-title");
      var list = createEl("ol", "catalog-list");
      var pageNumber = createEl("div", "catalog-page-number");

      backButton.textContent = "返回";
      backButton.addEventListener("click", function () {
        playBookTransition("prev", function () {
          storyEngine.goTo(gameData.routes.preface);
        });
      });

      eyebrow.textContent = "目录";
      title.textContent = chapter.title;
      pageNumber.textContent =
        "第 " + (chapterIndex + 1) + " / " + gameData.chapters.length + " 页";

      chapter.levels.forEach(function (level) {
        var isComplete = completedLevelIds.indexOf(level.id) !== -1;
        var item = createEl(
          "li",
          "catalog-item" + (isComplete ? " is-complete" : " needs-attention"),
        );
        var levelButton = createEl("button", "catalog-level-button", {
          type: "button",
          "aria-label": level.id + " " + level.title,
        });
        var icon = createImage(
          "catalog-status-icon",
          isComplete ? assets.completeIcon : assets.incompleteIcon,
          isComplete ? "已完成" : "未完成",
        );
        var levelId = createEl("span", "catalog-level-id");
        var levelTitle = createEl("span", "catalog-level-title");

        levelId.textContent = level.id;
        levelTitle.textContent = level.title;
        levelButton.appendChild(icon);
        levelButton.appendChild(levelId);
        levelButton.appendChild(levelTitle);
        levelButton.addEventListener("click", function () {
          storyEngine.startLevel(level.id);
          render();
        });
        item.appendChild(levelButton);
        list.appendChild(item);
      });

      panel.appendChild(eyebrow);
      panel.appendChild(title);
      panel.appendChild(list);
      panel.appendChild(pageNumber);
      screen.appendChild(book);
      screen.appendChild(backButton);
      screen.appendChild(panel);

      if (chapterIndex > 0) {
        screen.appendChild(createCatalogTurnButton("prev", chapterIndex - 1));
      }

      if (
        chapterIndex < gameData.chapters.length - 1 &&
        isCurrentChapterComplete(chapter.id, completedLevelIds)
      ) {
        screen.appendChild(createCatalogTurnButton("next", chapterIndex + 1));
      }

      if (activeTip) {
        screen.appendChild(createPageTip(activeTip));
      }

      root.appendChild(screen);
    }

    function createCatalogTurnButton(direction, chapterIndex) {
      var label = direction === "next" ? "下一章目录" : "上一章目录";
      var button = createEl(
        "button",
        "page-turn-button catalog-turn-" + direction,
        {
          type: "button",
          "aria-label": label,
        },
      );

      button.textContent = direction === "next" ? ">" : "<";
      button.addEventListener("click", function () {
        var state = storyEngine.getState();
        var currentChapter = gameData.chapters[state.currentCatalogChapter || 0];

        if (
          direction === "next" &&
          currentChapter &&
          !isCurrentChapterComplete(
            currentChapter.id,
            state.completedLevelIds || [],
          )
        ) {
          showPageTip("请完成当前剧情才能到下一章");
          return;
        }

        playBookTransition(direction, function () {
          storyEngine.setCatalogChapter(chapterIndex);
        });
      });

      return button;
    }

    function renderLevel(state) {
      var level = state.currentLevel;
      var assets = gameData.screens.level;
      var isComplete = state.completedLevelIds.indexOf(level.id) !== -1;
      var screen = createEl("section", "screen level-screen");
      var background = createImage("level-background", assets.background, "");
      var header = createEl("header", "level-header");
      var titleFrame = createImage("level-title-frame", assets.titleFrame, "");
      var titleText = createEl("div", "level-title-text");
      var statusIcon = createImage(
        "level-status-icon",
        isComplete ? assets.completeIcon : assets.incompleteIcon,
        isComplete ? "已完成" : "未完成",
      );
      var backButton = createIconButton(
        "level-back-button",
        assets.back,
        "返回目录",
      );
      var resetButton = createIconButton(
        "level-reset-button",
        assets.reset,
        "重置关卡",
      );
      var frameGrid = createEl(
        "main",
        "level-frame-grid frames-" + state.frames.length,
      );
      var frameGoalTracker = createFrameGoalTracker(level, state.frames, state);
      var frameArea = createEl("section", "level-frame-area");
      var resourceDock = createEl("section", "level-resource-dock");
      var sceneGroup = createResourceGroup(
        "场景",
        level.resources,
        "scene",
        state,
      );
      var actorGroup = createResourceGroup(
        "人物 / 道具",
        level.resources,
        "non-scene",
        state,
      );
      var feedback = createEl(
        "section",
        "level-feedback " + state.levelFeedback.type,
      );
      var actionDock = createEl("div", "level-action-dock");
      var confirmButton = createEl("button", "level-confirm-button", {
        type: "button",
        "aria-label": "播放本页故事",
      });
      var confirmIcon = createImage("level-confirm-icon", assets.play, "");
      var isSuccessStory =
        state.levelFeedback.type === "success" &&
        !state.activeCompletionVideo &&
        Boolean(state.levelFeedback.text);
      var storyButton = null;
      var storyPopup = null;
      var nextLevel = getNextLevelInChapter(level);
      var isChapterComplete = isCurrentChapterComplete(
        level.chapterId,
        state.completedLevelIds,
      );
      var isReadyToConfirm = isLevelReadyToConfirm(level, state.frames);

      titleText.innerHTML =
        "<strong>" +
        level.title +
        "</strong><span>" +
        level.objective +
        "</span>";
      confirmButton.appendChild(confirmIcon);
      confirmButton.classList.add(isReadyToConfirm ? "is-ready" : "is-disabled");
      confirmButton.setAttribute("aria-label", "播放剧情动画");
      confirmButton.setAttribute("data-tip", "播放剧情动画");
      feedback.textContent = state.levelFeedback.text;
      if (isSuccessStory) {
        syncLevelStoryState(level.id, state.levelFeedback.text);
        storyButton = createLevelStoryButton(level.id);
        storyPopup = createLevelStoryPopup(level.id, state.levelFeedback.text);
      } else if (state.levelFeedback.type !== "success") {
        clearLevelStoryState();
      }
      if (isComplete && isChapterComplete) {
        backButton.classList.add("is-attention");
      }

      backButton.addEventListener("click", function () {
        playBookTransition(
          "prev",
          function () {
            storyEngine.goToCatalog(Math.max(0, Number(level.chapterId) - 1));
            selectedEntityId = "";
          },
          { quick: true },
        );
      });
      resetButton.addEventListener("click", function () {
        resetButton.classList.add("is-spinning");
        storyEngine.resetCurrentLevel();
        selectedEntityId = "";
        window.setTimeout(rerender, 180);
      });
      confirmButton.addEventListener("click", function () {
        if (!isLevelReadyToConfirm(level, storyEngine.getState().frames)) {
          showPageTip("请先完成本页故事");
          return;
        }

        storyEngine.evaluateCurrentLevel();
        selectedEntityId = "";
        if (level.id === "3-2") {
          showPageTip("本节无视频播放");
        } else {
          rerender();
        }
      });

      resourceDock.addEventListener("dragover", allowDrop);
      resourceDock.addEventListener("drop", function (event) {
        var payload = readDragPayload(event);
        if (!payload || payload.source !== "frame") {
          return;
        }

        event.preventDefault();
        storyEngine.removeEntity(Number(payload.frameIndex), payload.entityId);
        selectedEntityId = "";
        rerender();
      });

      state.frames.forEach(function (frame) {
        frameGrid.appendChild(createStoryFrame(level, frame));
      });
      frameArea.appendChild(frameGrid);
      frameArea.appendChild(frameGoalTracker);

      header.appendChild(titleFrame);
      header.appendChild(titleText);
      header.appendChild(statusIcon);
      resourceDock.appendChild(sceneGroup);
      resourceDock.appendChild(actorGroup);
      if (storyButton) {
        actionDock.appendChild(storyButton);
      }
      actionDock.appendChild(confirmButton);
      if (storyPopup) {
        actionDock.appendChild(storyPopup);
      }
      resourceDock.appendChild(actionDock);
      screen.appendChild(background);
      screen.appendChild(header);
      screen.appendChild(backButton);
      screen.appendChild(resetButton);
      screen.appendChild(createSettingsButton("level"));
      screen.appendChild(frameArea);
      if (isComplete && !isChapterComplete && nextLevel) {
        screen.appendChild(createLevelNextButton(nextLevel));
      }
      screen.appendChild(resourceDock);
      if (state.activePerformance && level.showCinematicOverlay !== false) {
        screen.appendChild(createCinematicPerformance(state.activePerformance));
      }
      if (state.frameGoalCelebration) {
        screen.appendChild(
          createFrameGoalCelebrationToast(state.frameGoalCelebration),
        );
      }
      if (activeTip) {
        screen.appendChild(createPageTip(activeTip));
      }
      if (state.activeCompletionVideo) {
        screen.appendChild(
          createCompletionVideoOverlay(state.activeCompletionVideo),
        );
      }
      if (!state.levelFeedback.text) {
        clearLevelStoryState();
      }
      if (state.levelFeedback.text && !isSuccessStory) {
        screen.appendChild(createLevelFeedback(state, level));
      }
      if (isSettingsOpen && settingsContext === "level") {
        screen.appendChild(createSettingsPanel("level"));
      }
      root.appendChild(screen);
    }

    function showPageTip(text) {
      activeTip = {
        id: "page-tip-" + Date.now(),
        text: text,
      };
      rerender();
    }

    function createPageTip(tip) {
      var toast = createEl("aside", "page-tip", {
        "aria-live": "polite",
      });

      toast.textContent = tip.text;
      window.setTimeout(function () {
        if (activeTip && activeTip.id === tip.id) {
          activeTip = null;
          rerender();
        }
      }, 1600);

      return toast;
    }

    function createFrameGoalTracker(level, frames, state) {
      var goals = getFrameGoals(level);
      var tracker = createEl("section", "frame-goal-tracker", {
        "aria-label": "本页创作目标",
      });
      var header = createEl("div", "frame-goal-header");
      var infoButton = createEl("button", "frame-goal-info-button", {
        type: "button",
        "aria-label": isFrameNoteVisible ? "关闭小字" : "打开小字",
        title: isFrameNoteVisible ? "关闭小字" : "打开小字",
      });
      var label = createEl("div", "frame-goal-label");
      var list = createEl("ol", "frame-goal-list");
      var firstIncompleteIndex = goals.findIndex(function (_, index) {
        return !isFrameGoalComplete(level, frames[index], index);
      });

      label.textContent = "本页创作目标";
      infoButton.textContent = "i";
      infoButton.addEventListener("click", function () {
        isFrameNoteVisible = !isFrameNoteVisible;
        rerender();
      });
      header.appendChild(infoButton);
      header.appendChild(label);
      goals.forEach(function (goalText, index) {
        var isComplete = isFrameGoalComplete(level, frames[index], index);
        var isNextComplete =
          index < goals.length - 1 &&
          isFrameGoalComplete(level, frames[index + 1], index + 1);
        var isCurrent = !isComplete && index === firstIncompleteIndex;
        var isCelebrating =
          isCelebratingFrameGoal(state, index) && index < goals.length - 1;
        var item = createEl(
          "li",
          "frame-goal-item" +
            (isComplete ? " is-complete" : "") +
            (isCurrent ? " is-current" : "") +
            (isComplete && isNextComplete ? " is-flow-done" : "") +
            (isComplete && !isNextComplete ? " is-flow-ready" : "") +
            (isCelebrating ? " is-flow-animating" : ""),
          {
            title: goalText,
          },
        );
        var mark = createEl("span", "frame-goal-mark");
        var text = createEl("span", "frame-goal-text");
        var note = createEl("span", "frame-goal-note");
        var connector = createEl("span", "frame-goal-connector", {
          "aria-hidden": "true",
        });
        var connectorLine = createEl("span", "frame-goal-connector-line");
        var connectorArrow = createEl("span", "frame-goal-connector-arrow");
        var goalNotes = level.frameGoalNotes || [];
        var noteText = normalizeFrameGoalText(goalNotes[index] || "");

        mark.textContent = isComplete ? "✓" : String(index + 1);
        text.textContent = goalText;
        appendFrameGoalNoteContent(note, noteText);
        if (isFrameNoteVisible) {
          note.classList.add("is-visible");
        } else {
          note.classList.remove("is-visible");
        }
        connector.appendChild(connectorLine);
        connector.appendChild(connectorArrow);
        item.appendChild(mark);
        item.appendChild(text);
        if (noteText) {
          item.appendChild(note);
        }
        if (index < goals.length - 1) {
          item.appendChild(connector);
        }
        list.appendChild(item);
      });

      tracker.appendChild(header);
      tracker.appendChild(list);
      return tracker;
    }

    function isCelebratingFrameGoal(state, frameIndex) {
      return (
        state.frameGoalCelebration &&
        state.frameGoalCelebration.frameIndex === frameIndex
      );
    }

    function getFrameGoals(level) {
      return (level.winFrames || []).map(function (_, index) {
        return getDefaultFrameGoal(level, index);
      });
    }

    function getDefaultFrameGoal(level, frameIndex) {
      var title = "";

      if (Array.isArray(level.frameGoalTitles)) {
        title = level.frameGoalTitles[frameIndex] || "";
      }

      return normalizeFrameGoalText(title) || "完成第 " + (frameIndex + 1) + " 幕";
    }

    function normalizeFrameGoalText(title) {
      return String(title || "").trim();
    }

    function appendFrameGoalNoteContent(note, noteText) {
      var match = String(noteText || "").match(/^(\[[^\]]+\])\s*(.*)$/);
      var orderText;
      var bodyText;
      var order;
      var body;

      if (!match) {
        note.textContent = noteText;
        return;
      }

      orderText = match[1];
      bodyText = match[2] || "";
      order = createEl("span", "frame-goal-note-order");
      body = createEl("span", "frame-goal-note-body");
      order.textContent = orderText;
      body.textContent = bodyText;
      note.appendChild(order);
      note.appendChild(body);
    }

    function isFrameGoalComplete(level, frame, frameIndex) {
      var requiredIds = level.winFrames[frameIndex] || [];

      if (!frame) {
        return false;
      }

      return requiredIds.every(function (requiredId) {
        return frame.entities.indexOf(requiredId) !== -1;
      });
    }

    function isLevelReadyToConfirm(level, frames) {
      return (level.winFrames || []).every(function (_, frameIndex) {
        return isFrameGoalComplete(level, frames[frameIndex], frameIndex);
      });
    }

    function createFrameGoalCelebrationToast(celebration) {
      var toast = createEl("aside", "frame-goal-celebration", {
        "aria-live": "polite",
      });
      var shine = createEl("span", "frame-goal-celebration-shine");
      var text = createEl("span", "frame-goal-celebration-text");

      text.textContent = celebration.text;
      toast.appendChild(shine);
      toast.appendChild(text);
      window.setTimeout(function () {
        storyEngine.dismissFrameGoalCelebration();
      }, 1900);
      return toast;
    }

    function createLevelNextButton(nextLevel) {
      var button = createEl("button", "page-turn-button level-next-button", {
        type: "button",
        "aria-label": "进入下一页",
      });

      button.textContent = ">";
      button.addEventListener("click", function () {
        playBookTransition(
          "next",
          function () {
            storyEngine.startLevel(nextLevel.id);
            selectedEntityId = "";
          },
          { quick: true },
        );
      });

      return button;
    }

    function playBookTransition(direction, nextAction, options) {
      var transitionConfig = gameData.screens.bookTransition || {};
      var frames = (transitionConfig.frames || []).slice();
      var frameDuration = Number(transitionConfig.frameDuration) || 90;
      var holdDuration = Number(transitionConfig.holdDuration) || 0;
      var isQuick = Boolean(options && options.quick);
      var overlay;
      var frameImage;
      var frameIndex = 0;
      var reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      if (isPageTurning) {
        return;
      }

      if (isQuick && frames.length > 2) {
        frames = frames.slice(-2);
        frameDuration =
          Number(transitionConfig.quickFrameDuration) || Math.max(90, frameDuration * 0.72);
        holdDuration = Number(transitionConfig.quickHoldDuration) || 0;
      }

      if (!frames.length || reducedMotion) {
        nextAction();
        rerender();
        return;
      }

      if (direction === "prev") {
        frames.reverse();
      }

      isPageTurning = true;
      overlay = createEl(
        "aside",
        "book-page-transition is-" +
          (direction || "next") +
          (isQuick ? " is-quick" : ""),
        {
          "aria-hidden": "true",
        },
      );
      frameImage = createImage(
        "book-page-transition-frame",
        frames[0],
        "翻页动画",
      );
      setBookTransitionFrame(overlay, frameImage, frames[0]);

      overlay.appendChild(createEl("div", "book-page-transition-vignette"));
      overlay.appendChild(frameImage);
      overlay.appendChild(createEl("div", "book-page-transition-glint"));
      if (transitionConfig.audio) {
        overlay.appendChild(createBookTransitionAudio(transitionConfig.audio));
      }
      root.appendChild(overlay);
      playBookTransitionAudio(overlay);

      window.setTimeout(function advanceFrame() {
        frameIndex += 1;
        if (frameIndex < frames.length) {
          setBookTransitionFrame(overlay, frameImage, frames[frameIndex]);
          window.setTimeout(advanceFrame, frameDuration);
          return;
        }

        window.setTimeout(function () {
          nextAction();
          isPageTurning = false;
          rerender();
        }, holdDuration);
      }, frameDuration);
    }

    function setBookTransitionFrame(overlay, frameImage, src) {
      frameImage.src = src;
      overlay.style.setProperty("--page-ghost-image", "url('" + src + "')");
    }

    function preloadBookTransitionFrames() {
      var transitionConfig = gameData.screens.bookTransition || {};
      var frames = transitionConfig.frames || [];

      frames.forEach(function (src) {
        var image = new Image();
        image.src = src;
      });
    }

    function createBookTransitionAudio(src) {
      var audio = createEl("audio", "book-page-transition-audio", {
        src: src,
        preload: "auto",
      });

      audio.volume = 0.72;
      return audio;
    }

    function playBookTransitionAudio(overlay) {
      var audio = overlay.querySelector(".book-page-transition-audio");
      var playAttempt;

      if (!audio) {
        return;
      }
      if (!settings.soundEnabled) {
        return;
      }

      playAttempt = audio.play();
      if (playAttempt && typeof playAttempt.catch === "function") {
        playAttempt.catch(function () {
          return;
        });
      }
    }

    function createIconButton(className, iconSrc, label) {
      var button = createEl("button", className, {
        type: "button",
        "aria-label": label,
        title: label,
      });
      var icon = createImage("", iconSrc, "");

      button.appendChild(icon);
      return button;
    }

    function createStoryFrame(level, frame) {
      var isComplete = isFrameGoalComplete(level, frame, frame.index);
      var hasReaction = Boolean(frame.reaction);
      var hasPreview =
        Boolean(frame.previewImage) ||
        Boolean((frame.previewLayers || []).length) ||
        hasReaction;
      var frameCard = createEl("section", "story-frame-card");
      var frameSlot = createEl(
        "div",
        "story-frame-slot" +
          (hasPreview ? " has-preview" : "") +
          (hasReaction ? " has-reaction" : "") +
          (isComplete ? " is-complete" : ""),
        {
          "data-frame-index": String(frame.index),
        },
      );
      var preview = createEl("div", "story-frame-preview");
      var border = createImage(
        "story-frame-border",
        gameData.screens.level.frame,
        "",
      );
      var chipList = createEl("div", "story-frame-chips");

      if (frame.previewImage) {
        preview.appendChild(
          createImage("story-frame-image", frame.previewImage, "分镜预览"),
        );
      }
      (frame.previewLayers || []).forEach(function (layerSrc, layerIndex) {
        var layerImage = createImage(
          "story-frame-image story-frame-layer",
          layerSrc,
          "分镜立绘",
        );

        layerImage.style.zIndex = String(layerIndex + 1);
        preview.appendChild(layerImage);
      });
      if (frame.reaction) {
        preview.appendChild(createFrameReaction(frame.reaction));
      }

      frame.entities.forEach(function (entityId) {
        chipList.appendChild(createPlacedChip(frame.index, entityId));
      });

      frameSlot.addEventListener("dragover", allowDrop);
      frameSlot.addEventListener("drop", function (event) {
        handleFrameDrop(event, frame.index);
      });
      frameSlot.addEventListener("click", function () {
        if (isComplete) {
          storyEngine.showFramePerformance(frame.index);
          rerender();
          return;
        }
        if (!selectedEntityId) {
          return;
        }

        placeEntityWithFeedback(frame.index, selectedEntityId);
        selectedEntityId = "";
        rerender();
      });

      frameSlot.appendChild(preview);
      if (!hasPreview) {
        frameSlot.appendChild(border);
      }
      frameCard.appendChild(frameSlot);
      frameCard.appendChild(chipList);
      return frameCard;
    }

    function createFrameReaction(reaction) {
      var reactionWrap = createEl("div", "story-frame-reaction");
      var reactionImage = createImage(
        "story-frame-reaction-image",
        reaction.image,
        reaction.text || "角色疑惑",
      );

      reactionWrap.appendChild(reactionImage);
      if (reaction.text) {
        var speech = createEl("div", "story-frame-reaction-text");
        speech.textContent = reaction.text;
        reactionWrap.appendChild(speech);
      }
      if (reaction.audio) {
        reactionWrap.appendChild(
          createFrameReactionAudio(reaction.audio),
        );
      }

      return reactionWrap;
    }

    function createFrameReactionAudio(src) {
      var audio = createEl("audio", "story-frame-reaction-audio", {
        src: src,
      });
      var playAttempt;

      if (!settings.soundEnabled) {
        return audio;
      }

      playAttempt = audio.play();
      if (playAttempt && typeof playAttempt.catch === "function") {
        playAttempt.catch(function () {
          return;
        });
      }

      return audio;
    }

    function createLevelFeedback(state, level) {
      var feedback = createEl("section", "level-feedback " + state.levelFeedback.type, {
        "aria-live": "polite",
      });

      feedback.textContent = state.levelFeedback.text;
      return feedback;
    }

    function createLevelStoryButton(levelId) {
      var isCollapsed = levelStoryState.phase === "collapsed";
      var isTransitioning =
        levelStoryState.phase === "typing" ||
        levelStoryState.phase === "expanding" ||
        levelStoryState.phase === "collapsing";
      var button = createEl(
        "button",
        "level-confirm-button level-story-button",
        {
          type: "button",
          "aria-label": isCollapsed ? "展开剧情" : "收起剧情",
          "data-tip": isCollapsed ? "展开剧情" : "收起剧情",
        },
      );
      var icon = createImage(
        "level-story-icon",
        isCollapsed
          ? gameData.screens.level.storyExpandIcon
          : gameData.screens.level.storyCollapseIcon,
        "",
      );

      button.appendChild(icon);
      if (isTransitioning) {
        button.classList.add("is-disabled");
        button.disabled = true;
      }

      button.addEventListener("click", function () {
        toggleLevelStory(levelId);
      });

      return button;
    }

    function createLevelStoryPopup(levelId, text) {
      var isVisible =
        levelStoryState.phase === "typing" ||
        levelStoryState.phase === "expanding" ||
        levelStoryState.phase === "expanded" ||
        levelStoryState.phase === "collapsing";
      var popup = createEl(
        "aside",
        "level-story-popover is-" + levelStoryState.phase,
        {
          "aria-live": "polite",
        },
      );
      var storyText = createEl("p", "level-story-popover-text");

      if (!isVisible) {
        return null;
      }

      storyText.textContent = getLevelStoryText(levelId, text);
      popup.appendChild(storyText);
      return popup;
    }

    function syncLevelStoryState(levelId, text) {
      if (!levelId) {
        return;
      }

      if (levelStoryState.levelId === levelId) {
        return;
      }

      clearLevelStoryTimer();
      levelStoryState.levelId = levelId;
      levelStoryState.fullText = text || "";
      levelStoryState.visibleText = "";
      levelStoryState.phase = "typing";
      levelStoryState.token += 1;
      startLevelStoryTyping(text || "");
    }

    function startLevelStoryTyping(text) {
      var token = levelStoryState.token;
      var index = 0;

      clearLevelStoryTimer();
      if (!text.length) {
        levelStoryState.visibleText = "";
        levelStoryState.phase = "collapsed";
        rerender();
        return;
      }

      levelStoryState.timerId = window.setInterval(function () {
        if (token !== levelStoryState.token) {
          clearLevelStoryTimer();
          return;
        }

        index += 1;
        levelStoryState.visibleText = text.slice(0, index);
        rerender();
        if (index >= text.length) {
          clearLevelStoryTimer();
          levelStoryState.phase = "collapsing";
          rerender();
          scheduleLevelStoryPhase("collapsed", 180);
          return;
        }
      }, 26);
    }

    function toggleLevelStory(levelId) {
      if (!levelId) {
        return;
      }

      if (levelStoryState.levelId !== levelId) {
        return;
      }

      if (
        levelStoryState.phase === "typing" ||
        levelStoryState.phase === "expanding" ||
        levelStoryState.phase === "collapsing"
      ) {
        return;
      }

      if (levelStoryState.phase === "expanded") {
        levelStoryState.phase = "collapsing";
        rerender();
        scheduleLevelStoryPhase("collapsed", 180);
      } else {
        levelStoryState.phase = "expanding";
        rerender();
        scheduleLevelStoryPhase("expanded", 180);
      }
    }

    function getLevelStoryText(levelId, text) {
      if (levelStoryState.levelId !== levelId) {
        return text || "";
      }

      if (levelStoryState.phase === "typing") {
        return levelStoryState.visibleText || "";
      }

      return levelStoryState.fullText || text || "";
    }

    function clearLevelStoryTimer() {
      if (levelStoryState.timerId) {
        window.clearInterval(levelStoryState.timerId);
        levelStoryState.timerId = 0;
      }
      if (levelStoryState.transitionTimerId) {
        window.clearTimeout(levelStoryState.transitionTimerId);
        levelStoryState.transitionTimerId = 0;
      }
    }

    function scheduleLevelStoryPhase(phase, delay) {
      clearLevelStoryTimer();
      levelStoryState.transitionTimerId = window.setTimeout(function () {
        levelStoryState.transitionTimerId = 0;
        levelStoryState.phase = phase;
        rerender();
      }, delay);
    }

    function clearLevelStoryState() {
      clearLevelStoryTimer();
      levelStoryState.levelId = "";
      levelStoryState.fullText = "";
      levelStoryState.visibleText = "";
      levelStoryState.phase = "idle";
      levelStoryState.token += 1;
    }

    function createCinematicPerformance(performance) {
      var overlay = createEl("aside", "cinematic-performance", {
        "aria-label": performance.title || "故事演出",
      });
      var stage = createEl("div", "cinematic-stage");
      var imageWrap = createEl("div", "cinematic-image-wrap");
      var copy = createEl("div", "cinematic-copy");
      var title = createEl("div", "cinematic-title");
      var continueButton = createEl("button", "cinematic-continue", {
        type: "button",
        "aria-label": "继续摆放",
      });

      title.textContent = performance.title || "故事演出";
      continueButton.textContent = "继续摆放";
      continueButton.addEventListener("click", function () {
        storyEngine.dismissPerformance();
        rerender();
      });

      if (performance.baseImage) {
        imageWrap.appendChild(
          createImage("cinematic-base", performance.baseImage, "演出背景"),
        );
      }
      performance.layers.forEach(function (layer, index) {
        imageWrap.appendChild(createPerformanceLayer(layer, index));
      });

      copy.appendChild(title);
      copy.appendChild(continueButton);
      stage.appendChild(imageWrap);
      stage.appendChild(copy);
      overlay.appendChild(stage);
      return overlay;
    }

    function createPerformanceLayer(layer, index) {
      var layerImage = createImage(
        "cinematic-layer layer-" + layer.type + " anim-" + layer.animation,
        layer.image,
        "分镜演出",
      );

      layerImage.style.setProperty("--layer-order", String(index));
      layerImage.style.zIndex = String(index + 1);
      return layerImage;
    }

    function createCompletionVideoOverlay(completionVideo) {
      var overlay = createEl("aside", "completion-video-overlay", {
        "aria-label": completionVideo.title || "通关视频",
      });
      var video = createEl("video", "completion-video-player", {
        src: completionVideo.src,
        autoplay: "autoplay",
        playsinline: "playsinline",
        preload: "auto",
        controlslist: "nodownload noplaybackrate noremoteplayback",
        disablepictureinpicture: "disablepictureinpicture",
      });
      var playButton = createEl("button", "completion-video-play", {
        type: "button",
      });
      var skipButton = createEl("button", "completion-video-skip", {
        type: "button",
      });

      playButton.textContent = "播放通关视频";
      skipButton.textContent = "跳过";
      playButton.addEventListener("click", function () {
        overlay.classList.remove("needs-play");
        tryPlayCompletionVideo(video, overlay);
      });
      skipButton.addEventListener("click", function () {
        fadeOutCompletionVideo(overlay);
      });
      video.addEventListener("ended", function () {
        fadeOutCompletionVideo(overlay);
      });
      video.addEventListener("error", function () {
        overlay.classList.add("needs-play");
        playButton.textContent = "视频加载失败，点击重试";
      });

      overlay.appendChild(video);
      overlay.appendChild(playButton);
      overlay.appendChild(skipButton);
      window.setTimeout(function () {
        tryPlayCompletionVideo(video, overlay);
      }, 0);

      return overlay;
    }

    function tryPlayCompletionVideo(video, overlay) {
      var playAttempt = video.play();

      if (!playAttempt || typeof playAttempt.catch !== "function") {
        return;
      }

      playAttempt.catch(function () {
        overlay.classList.add("needs-play");
      });
    }

    function fadeOutCompletionVideo(overlay) {
      overlay.classList.add("is-fading");
      window.setTimeout(function () {
        storyEngine.dismissCompletionVideo();
        rerender();
      }, 720);
    }

    function createPlacedChip(frameIndex, entityId) {
      var entity = gameData.entities[entityId];
      var chip = createEl("button", "placed-chip", {
        type: "button",
        draggable: "true",
        title: "拖回下方移除",
      });
      var icon = createImage("", entity.icon, entity.name);

      chip.appendChild(icon);
      chip.addEventListener("dragstart", function (event) {
        writeDragPayload(event, {
          source: "frame",
          frameIndex: frameIndex,
          entityId: entityId,
        });
        startDragGuide(event, chip);
      });
      chip.addEventListener("dragend", stopDragGuide);
      chip.addEventListener("click", function (event) {
        event.stopPropagation();
        storyEngine.removeEntity(frameIndex, entityId);
        rerender();
      });

      return chip;
    }

    function createResourceGroup(title, resourceIds, category, state) {
      var group = createEl("div", "resource-group " + category);
      var label = createEl("div", "resource-label");
      var list = createEl("div", "resource-list");
      var filteredIds = resourceIds.filter(function (entityId) {
        var entity = gameData.entities[entityId];
        if (!entity) {
          return false;
        }

        return category === "scene"
          ? entity.category === "scene"
          : entity.category !== "scene";
      });

      label.textContent = title;
      filteredIds.forEach(function (entityId) {
        list.appendChild(createResourceButton(entityId, state));
      });
      group.appendChild(label);
      group.appendChild(list);
      return group;
    }

    function createResourceButton(entityId, state) {
      var entity = gameData.entities[entityId];
      var isSelected = selectedEntityId === entityId;
      var button = createEl(
        "button",
        "resource-button" + (isSelected ? " is-selected" : ""),
        {
          type: "button",
          draggable: "true",
          title: entity.name + "：" + entity.description,
          "aria-label": entity.name,
        },
      );
      var icon = createImage("resource-icon", entity.icon, entity.name);
      var text = createEl("span", "resource-name");

      text.textContent = entity.name;
      button.appendChild(icon);
      button.appendChild(text);
      button.addEventListener("dragstart", function (event) {
        writeDragPayload(event, {
          source: "resource",
          entityId: entityId,
        });
        startDragGuide(event, button);
      });
      button.addEventListener("dragend", stopDragGuide);
      button.addEventListener("click", function () {
        selectedEntityId = isSelected ? "" : entityId;
        activeRoute = "";
        render();
      });

      return button;
    }

    function handleFrameDrop(event, frameIndex) {
      var payload = readDragPayload(event);

      if (!payload) {
        return;
      }

      event.preventDefault();
      stopDragGuide();
      if (payload.source === "frame") {
        moveEntityWithFeedback(
          Number(payload.frameIndex),
          frameIndex,
          payload.entityId,
        );
      } else {
        placeEntityWithFeedback(frameIndex, payload.entityId);
      }

      selectedEntityId = "";
      rerender();
    }

    function placeEntityWithFeedback(frameIndex, entityId) {
      var beforeEntities = getFrameEntityIds(frameIndex);

      storyEngine.placeEntity(frameIndex, entityId);
      if (hasFrameEntitiesChanged(beforeEntities, getFrameEntityIds(frameIndex))) {
        playFramePlacementFeedback(frameIndex);
      } else if (hasPlacementError(frameIndex)) {
        playPlacementErrorAudio();
      }
    }

    function moveEntityWithFeedback(fromFrameIndex, toFrameIndex, entityId) {
      var beforeEntities = getFrameEntityIds(toFrameIndex);

      storyEngine.moveEntity(fromFrameIndex, toFrameIndex, entityId);
      if (
        fromFrameIndex !== toFrameIndex &&
        hasFrameEntitiesChanged(beforeEntities, getFrameEntityIds(toFrameIndex))
      ) {
        playFramePlacementFeedback(toFrameIndex);
      } else if (hasPlacementError(toFrameIndex)) {
        playPlacementErrorAudio();
      }
    }

    function getFrameEntityIds(frameIndex) {
      var state = storyEngine.getState();
      var frame = state.frames[frameIndex];

      return frame ? frame.entities : [];
    }

    function hasFrameEntitiesChanged(beforeEntities, afterEntities) {
      return beforeEntities.join("\u0000") !== afterEntities.join("\u0000");
    }

    function hasPlacementError(frameIndex) {
      var state = storyEngine.getState();
      var frame = state.frames[frameIndex];

      return (
        state.levelFeedback.type === "error" ||
        Boolean(frame && frame.reaction)
      );
    }

    function playFramePlacementFeedback(frameIndex) {
      var state = storyEngine.getState();
      var levelAssets = gameData.screens.level;

      if (hasPlacementError(frameIndex)) {
        playPlacementErrorAudio();
        return;
      }

      playAudio(
        state.frameGoalCelebration
          ? levelAssets.taskCompleteAudio
          : levelAssets.placementAudio,
        state.frameGoalCelebration ? 0.9 : 0.82,
      );
    }

    function playPlacementErrorAudio() {
      playAudio(gameData.screens.level.placementErrorAudio, 0.86);
    }

    function playAudio(src, volume) {
      var audio;
      var playAttempt;

      if (!src || !settings.soundEnabled) {
        return;
      }

      audio = new Audio(src);
      audio.volume = volume;
      playAttempt = audio.play();
      if (playAttempt && typeof playAttempt.catch === "function") {
        playAttempt.catch(function () {
          return;
        });
      }
    }

    function allowDrop(event) {
      event.preventDefault();
      updateDragGuide(event);
    }

    function writeDragPayload(event, payload) {
      event.dataTransfer.setData("application/json", JSON.stringify(payload));
      event.dataTransfer.effectAllowed = "move";
    }

    function readDragPayload(event) {
      try {
        return JSON.parse(event.dataTransfer.getData("application/json"));
      } catch (error) {
        return null;
      }
    }

    function startDragGuide(event, sourceElement) {
      var rect = sourceElement.getBoundingClientRect();
      var startX = rect.left + rect.width / 2;
      var startY = rect.top + rect.height / 2;
      var endX = event.clientX || startX;
      var endY = event.clientY || startY;
      var guide = createDragGuide(startX, startY, endX, endY);

      stopDragGuide();
      dragGuide = guide;
      document.body.appendChild(guide.overlay);
      updateDragGuide(event);
      window.addEventListener("dragover", updateDragGuide);
      window.addEventListener("drop", stopDragGuide);
      window.addEventListener("dragend", stopDragGuide);
    }

    function createDragGuide(startX, startY, endX, endY) {
      var overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      var defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
      var marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
      var arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
      var glowPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      var spark = document.createElementNS("http://www.w3.org/2000/svg", "circle");

      overlay.classList.add("drag-guide-layer");
      overlay.setAttribute("viewBox", "0 0 " + window.innerWidth + " " + window.innerHeight);
      marker.setAttribute("id", "drag-guide-arrow");
      marker.setAttribute("markerWidth", "12");
      marker.setAttribute("markerHeight", "12");
      marker.setAttribute("refX", "10");
      marker.setAttribute("refY", "6");
      marker.setAttribute("orient", "auto");
      marker.setAttribute("markerUnits", "strokeWidth");
      arrow.setAttribute("d", "M 1 2 L 10 6 L 1 10 Z");
      arrow.classList.add("drag-guide-arrow");
      glowPath.classList.add("drag-guide-path", "drag-guide-glow");
      path.classList.add("drag-guide-path", "drag-guide-main");
      path.setAttribute("marker-end", "url(#drag-guide-arrow)");
      spark.classList.add("drag-guide-spark");
      spark.setAttribute("r", "4");

      marker.appendChild(arrow);
      defs.appendChild(marker);
      overlay.appendChild(defs);
      overlay.appendChild(glowPath);
      overlay.appendChild(path);
      overlay.appendChild(spark);

      return {
        overlay: overlay,
        path: path,
        glowPath: glowPath,
        spark: spark,
        startX: startX,
        startY: startY,
        endX: endX,
        endY: endY,
      };
    }

    function updateDragGuide(event) {
      var endX;
      var endY;

      if (!dragGuide || !event) {
        return;
      }

      endX = event.clientX || dragGuide.endX;
      endY = event.clientY || dragGuide.endY;
      if (!endX && !endY) {
        return;
      }

      dragGuide.endX = endX;
      dragGuide.endY = endY;
      drawDragGuidePath(dragGuide);
    }

    function drawDragGuidePath(guide) {
      var startX = guide.startX;
      var startY = guide.startY;
      var endX = guide.endX;
      var endY = guide.endY;
      var midX = startX + (endX - startX) * 0.55;
      var midY = startY + (endY - startY) * 0.18 - 36;
      var d =
        "M " +
        startX +
        " " +
        startY +
        " Q " +
        midX +
        " " +
        midY +
        " " +
        endX +
        " " +
        endY;

      guide.path.setAttribute("d", d);
      guide.glowPath.setAttribute("d", d);
      guide.spark.setAttribute("cx", endX);
      guide.spark.setAttribute("cy", endY);
    }

    function stopDragGuide() {
      if (!dragGuide) {
        return;
      }

      window.removeEventListener("dragover", updateDragGuide);
      window.removeEventListener("drop", stopDragGuide);
      window.removeEventListener("dragend", stopDragGuide);
      dragGuide.overlay.remove();
      dragGuide = null;
    }

    function getNextLevelInChapter(level) {
      var chapter = gameData.chapters.find(function (item) {
        return item.id === level.chapterId;
      });
      var currentIndex;

      if (!chapter) {
        return null;
      }

      currentIndex = chapter.levels.findIndex(function (item) {
        return item.id === level.id;
      });

      return chapter.levels[currentIndex + 1] || null;
    }

    function isCurrentChapterComplete(chapterId, completedLevelIds) {
      var chapter = gameData.chapters.find(function (item) {
        return item.id === chapterId;
      });

      if (!chapter) {
        return false;
      }

      return chapter.levels.every(function (level) {
        return completedLevelIds.indexOf(level.id) !== -1;
      });
    }

    return {
      render: render,
    };
  }

  window.createSixScreenController = createScreenController;
})();
