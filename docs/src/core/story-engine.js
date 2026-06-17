(function () {
  "use strict";

  var COMPLETED_LEVELS_KEY = "sixGames.completedLevelIds";

  function createStoryEngine(gameData) {
    var state = {
      route: gameData.routes.home,
      visitedPreface: false,
      currentCatalogChapter: 0,
      currentChapter: null,
      currentLevel: null,
      currentLevelId: null,
      completedLevelIds: loadCompletedLevelIds(),
      frames: [],
      levelFeedback: {
        type: "idle",
        text: "",
      },
      activePerformance: null,
      activeCompletionVideo: null,
      frameGoalCelebration: null,
      celebrationIndex: 0,
    };

    function getState() {
      return {
        route: state.route,
        visitedPreface: state.visitedPreface,
        currentCatalogChapter: state.currentCatalogChapter,
        currentChapter: state.currentChapter,
        currentLevel: state.currentLevel,
        currentLevelId: state.currentLevelId,
        completedLevelIds: state.completedLevelIds.slice(),
        frames: cloneFrames(state.frames),
        levelFeedback: {
          type: state.levelFeedback.type,
          text: state.levelFeedback.text,
        },
        activePerformance: clonePerformance(state.activePerformance),
        activeCompletionVideo: cloneCompletionVideo(
          state.activeCompletionVideo,
        ),
        frameGoalCelebration: cloneFrameGoalCelebration(
          state.frameGoalCelebration,
        ),
      };
    }

    function goTo(route) {
      if (!route) {
        return getState();
      }

      state.route = route;
      if (route === gameData.routes.preface) {
        state.visitedPreface = true;
      }

      return getState();
    }

    function goToCatalog(chapterIndex) {
      var maxIndex = Math.max(0, gameData.chapters.length - 1);
      var nextIndex = Number(chapterIndex);

      if (!Number.isFinite(nextIndex)) {
        nextIndex = state.currentCatalogChapter;
      }

      state.currentCatalogChapter = Math.min(Math.max(nextIndex, 0), maxIndex);
      return goTo(gameData.routes.catalog);
    }

    function setCatalogChapter(chapterIndex) {
      var maxIndex = Math.max(0, gameData.chapters.length - 1);
      var nextIndex = Number(chapterIndex);

      if (!Number.isFinite(nextIndex)) {
        return getState();
      }

      state.currentCatalogChapter = Math.min(Math.max(nextIndex, 0), maxIndex);
      return getState();
    }

    function markLevelComplete(levelId) {
      if (state.completedLevelIds.indexOf(levelId) === -1) {
        state.completedLevelIds.push(levelId);
        saveCompletedLevelIds(state.completedLevelIds);
      }

      return getState();
    }

    function resetSaveData() {
      state.completedLevelIds = [];
      saveCompletedLevelIds(state.completedLevelIds);
      state.currentCatalogChapter = 0;
      state.currentChapter = null;
      state.currentLevel = null;
      state.currentLevelId = null;
      state.frames = [];
      state.levelFeedback = {
        type: "idle",
        text: "",
      };
      state.activePerformance = null;
      state.activeCompletionVideo = null;
      state.frameGoalCelebration = null;

      return getState();
    }

    function getContinueCatalogChapter() {
      var chapterIndex = 0;

      gameData.chapters.some(function (chapter, index) {
        var hasIncompleteLevel = chapter.levels.some(function (level) {
          return state.completedLevelIds.indexOf(level.id) === -1;
        });

        if (hasIncompleteLevel) {
          chapterIndex = index;
          return true;
        }

        return false;
      });

      return chapterIndex;
    }

    function startLevel(levelId) {
      var level = gameData.levels[levelId];
      var levelCompleted = state.completedLevelIds.indexOf(levelId) !== -1;

      if (!level) {
        return getState();
      }

      state.currentLevelId = levelId;
      state.currentLevel = level;
      state.currentChapter = level.chapterId;
      state.currentCatalogChapter = Math.max(0, Number(level.chapterId) - 1);
      state.frames = levelCompleted
        ? cloneCompletedLevelFrames(level)
        : createLevelFrames(level);
      state.levelFeedback = {
        type: "idle",
        text: "",
      };
      state.activePerformance = null;
      state.activeCompletionVideo = null;
      state.frameGoalCelebration = null;

      return goTo(gameData.routes.level);
    }

    function placeEntity(frameIndex, entityId) {
      var level = state.currentLevel;
      var frame = state.frames[frameIndex];
      var logicItem;
      var hasRequirements;
      var wasFrameComplete;
      var isNowFrameComplete;

      if (!level || !frame || !gameData.entities[entityId]) {
        return failPlacement("这个资源暂时不能放在这里。");
      }

      if (frame.entities.indexOf(entityId) !== -1) {
        return getState();
      }

      if (!canPlaceInFrameOrder(level, frame, frameIndex, entityId)) {
        return failPlacement("还没到我表演，请先按故事顺序摆放前面的角色。");
      }

      logicItem = findLogicItem(level, frameIndex, entityId);
      wasFrameComplete = isFrameComplete(level, frameIndex, frame);

      if (isBackgroundPlacement(logicItem, entityId)) {
        frame.entities = frame.entities.filter(function (id) {
          return !isBackgroundPlacement(findLogicItem(level, frameIndex, id), id);
        });
        frame.reaction = null;
      }

      hasRequirements =
        Boolean(logicItem) &&
        hasRequiredEntities(frame.entities, logicItem.requires || []);
      frame.entities.push(entityId);
      updateFramePreview(level, frameIndex, frame);
      frame.reaction = getFrameReaction(level, frameIndex, frame.entities);
      state.levelFeedback = {
        type: "idle",
        text: "",
      };
      state.activePerformance = shouldPlayPerformance(
        level,
        frameIndex,
        frame,
        logicItem,
        hasRequirements,
      )
        ? createActivePerformance(level, frameIndex, logicItem)
        : null;
      isNowFrameComplete = isFrameComplete(level, frameIndex, frame);
      state.frameGoalCelebration =
        !wasFrameComplete && isNowFrameComplete
          ? createFrameGoalCelebration(frameIndex)
          : null;

      return getState();
    }

    function moveEntity(fromFrameIndex, toFrameIndex, entityId) {
      var fromFrame = state.frames[fromFrameIndex];

      if (!fromFrame) {
        return placeEntity(toFrameIndex, entityId);
      }

      removeEntity(fromFrameIndex, entityId, true);
      placeEntity(toFrameIndex, entityId);

      return getState();
    }

    function removeEntity(frameIndex, entityId, silent) {
      var level = state.currentLevel;
      var frame = state.frames[frameIndex];

      if (!level || !frame) {
        return getState();
      }

      if (isBackgroundPlacement(findLogicItem(level, frameIndex, entityId), entityId)) {
        frame.entities = [];
      } else {
        frame.entities = frame.entities.filter(function (id) {
          return id !== entityId;
        });
      }
      updateFramePreview(level, frameIndex, frame);
      frame.reaction = getFrameReaction(level, frameIndex, frame.entities);
      state.activePerformance = null;
      state.activeCompletionVideo = null;
      state.frameGoalCelebration = null;

      if (!silent) {
        state.levelFeedback = {
          type: "idle",
          text: "",
        };
      }

      return getState();
    }

    function resetCurrentLevel() {
      if (!state.currentLevel) {
        return getState();
      }

      state.frames = createLevelFrames(state.currentLevel);
      state.levelFeedback = {
        type: "idle",
        text: "",
      };
      state.activePerformance = null;
      state.activeCompletionVideo = null;
      state.frameGoalCelebration = null;

      return getState();
    }

    function showFramePerformance(frameIndex) {
      var level = state.currentLevel;
      var performanceItem;

      if (!level || !level.frameLogic[frameIndex]) {
        return getState();
      }

      performanceItem = level.frameLogic[frameIndex]
        .slice()
        .reverse()
        .find(function (item) {
          return item.performanceTiming === "frame_complete" && item.performance;
        });

      if (!performanceItem) {
        return getState();
      }

      state.activePerformance = createActivePerformance(
        level,
        frameIndex,
        performanceItem,
      );
      state.activeCompletionVideo = null;

      return getState();
    }

    function evaluateCurrentLevel() {
      var level = state.currentLevel;

      if (!level) {
        return getState();
      }

      if (isLevelComplete(level, state.frames)) {
        markLevelComplete(level.id);
        state.levelFeedback = {
          type: "success",
          text: level.successText,
        };
        state.activeCompletionVideo = createCompletionVideo(level);
      } else {
        state.levelFeedback = {
          type: "error",
          text: level.failText,
        };
        state.activeCompletionVideo = null;
      }
      state.activePerformance = null;
      state.frameGoalCelebration = null;

      return getState();
    }

    function dismissPerformance() {
      state.activePerformance = null;
      return getState();
    }

    function dismissCompletionVideo() {
      state.activeCompletionVideo = null;
      return getState();
    }

    function dismissFrameGoalCelebration() {
      state.frameGoalCelebration = null;
      return getState();
    }

    function loadCompletedLevelIds() {
      try {
        var rawValue = window.localStorage.getItem(COMPLETED_LEVELS_KEY);
        var parsedValue = rawValue ? JSON.parse(rawValue) : [];
        return Array.isArray(parsedValue) ? parsedValue : [];
      } catch (error) {
        return [];
      }
    }

    function saveCompletedLevelIds(completedLevelIds) {
      try {
        window.localStorage.setItem(
          COMPLETED_LEVELS_KEY,
          JSON.stringify(completedLevelIds),
        );
      } catch (error) {
        return;
      }
    }

    function resetFrames(frameCount) {
      var count = Number(frameCount) || 4;
      state.frames = Array.from({ length: count }, function (_, index) {
        return {
          index: index,
          entities: [],
        };
      });
      return getState();
    }

    function createLevelFrames(level) {
      return level.winFrames.map(function (_, index) {
        return {
          index: index,
          entities: [],
          previewImage: "",
          previewLayers: [],
          reaction: null,
        };
      });
    }

    function cloneCompletedLevelFrames(level) {
      return level.frameLogic.map(function (frameLogic, frameIndex) {
        var items = (frameLogic || []).slice().sort(function (a, b) {
          return a.order - b.order;
        });
        var frame = {
          index: frameIndex,
          entities: items.map(function (item) {
            return item.trigger;
          }),
          previewImage: "",
          previewLayers: [],
          reaction: null,
        };

        updateFramePreview(level, frameIndex, frame);
        return frame;
      });
    }

    function findLogicItem(level, frameIndex, entityId) {
      if (!level || !level.frameLogic[frameIndex]) {
        return null;
      }

      return (
        level.frameLogic[frameIndex].find(function (item) {
          return item.trigger === entityId;
        }) || null
      );
    }

    function hasRequiredEntities(entityIds, requiredIds) {
      return requiredIds.every(function (requiredId) {
        return entityIds.indexOf(requiredId) !== -1;
      });
    }

    function isSceneEntity(entityId) {
      return (
        gameData.entities[entityId] &&
        gameData.entities[entityId].category === "scene"
      );
    }

    function isBackgroundPlacement(logicItem, entityId) {
      if (!isSceneEntity(entityId)) {
        return false;
      }

      return !logicItem || logicItem.imageMode !== "layer";
    }

    function canPlaceInFrameOrder(level, frame, frameIndex, entityId) {
      var logicItems;
      var nextItem;

      if (!level || !level.enforceFrameOrder) {
        return true;
      }

      logicItems = (level.frameLogic[frameIndex] || []).slice().sort(function (
        a,
        b,
      ) {
        return a.order - b.order;
      });
      nextItem =
        logicItems.find(function (item) {
          return frame.entities.indexOf(item.trigger) === -1;
        }) || null;

      return !nextItem || nextItem.trigger === entityId;
    }

    function shouldPlayPerformance(
      level,
      frameIndex,
      frame,
      logicItem,
      hasRequirements,
    ) {
      if (!logicItem || !hasRequirements) {
        return false;
      }

      if (logicItem.performanceTiming === "frame_complete") {
        return isFrameComplete(level, frameIndex, frame);
      }

      return true;
    }

    function isFrameComplete(level, frameIndex, frame) {
      var requiredIds = level.winFrames[frameIndex] || [];

      return requiredIds.every(function (requiredId) {
        return frame.entities.indexOf(requiredId) !== -1;
      });
    }

    function updateFramePreview(level, frameIndex, frame) {
      var preview = getFramePreviewState(level, frameIndex, frame.entities);

      frame.previewImage = preview.image;
      frame.previewLayers = preview.layers;
    }

    function getFramePreviewState(level, frameIndex, entityIds) {
      var validItems = getValidLogicItems(level, frameIndex, entityIds);
      var usesLayeredPreview = validItems.some(function (item) {
        return Boolean(item.imageMode || item.completionImage);
      });
      var backgroundImage = "";
      var completionImage = "";
      var layers = [];

      if (!usesLayeredPreview) {
        return {
          image: getFramePreviewImage(level, frameIndex, entityIds),
          layers: [],
        };
      }

      validItems.forEach(function (item) {
        if (item.completionImage) {
          completionImage = item.completionImage;
        }

        if (item.imageMode === "background") {
          backgroundImage = item.image;
        } else if (item.imageMode === "layer") {
          layers.push(level.assetDir + "/" + item.image);
        } else if (item.imageMode === "final") {
          completionImage = item.image;
        }
      });

      if (completionImage) {
        return {
          image: level.assetDir + "/" + completionImage,
          layers: [],
        };
      }

      return {
        image: backgroundImage ? level.assetDir + "/" + backgroundImage : "",
        layers: layers,
      };
    }

    function getFramePreviewImage(level, frameIndex, entityIds) {
      var validItems = getValidLogicItems(level, frameIndex, entityIds);
      var sceneImage;

      if (!validItems.length) {
        sceneImage = getLatestScenePreviewImage(level, entityIds);
        return sceneImage ? level.assetDir + "/" + sceneImage : "";
      }

      return level.assetDir + "/" + validItems[validItems.length - 1].image;
    }

    function getValidLogicItems(level, frameIndex, entityIds) {
      var logicItems = level.frameLogic[frameIndex] || [];
      var validItems = logicItems.filter(function (item) {
        return (
          entityIds.indexOf(item.trigger) !== -1 &&
          hasRequiredEntities(entityIds, item.requires || [])
        );
      });

      validItems.sort(function (a, b) {
        return a.order - b.order;
      });

      return validItems;
    }

    function getLatestScenePreviewImage(level, entityIds) {
      var sceneIds = entityIds.filter(function (entityId) {
        return (
          gameData.entities[entityId] &&
          gameData.entities[entityId].category === "scene"
        );
      });
      var latestSceneId = sceneIds[sceneIds.length - 1];
      var logicItem;

      if (!latestSceneId) {
        return "";
      }

      logicItem = findAnyLogicItem(level, latestSceneId);
      return logicItem ? logicItem.image : "";
    }

    function findAnyLogicItem(level, entityId) {
      var logicItem = null;

      (level.frameLogic || []).some(function (frameLogic) {
        logicItem =
          frameLogic.find(function (item) {
            return item.trigger === entityId;
          }) || null;
        return Boolean(logicItem);
      });

      return logicItem;
    }

    function getFrameReaction(level, frameIndex, entityIds) {
      var reactionEntityId = entityIds.find(function (entityId) {
        var entity = gameData.entities[entityId];
        var logicItem = findLogicItem(level, frameIndex, entityId);

        return (
          entity &&
          entity.wrongPlacement &&
          (!logicItem ||
            !hasRequiredEntities(entityIds, logicItem.requires || []))
        );
      });

      return reactionEntityId
        ? createWrongPlacementReaction(reactionEntityId)
        : null;
    }

    function createWrongPlacementReaction(entityId) {
      var entity = gameData.entities[entityId];

      if (!entity || !entity.wrongPlacement) {
        return null;
      }

      return {
        entityId: entityId,
        image: entity.wrongPlacement.image,
        audio: entity.wrongPlacement.audio,
        text: entity.wrongPlacement.text || "",
      };
    }

    function createActivePerformance(level, frameIndex, logicItem) {
      var performance = logicItem.performance;
      var baseImage;
      var layers;
      var frameTitle;

      if (!performance && !logicItem.completionImage) {
        return null;
      }

      performance = performance || {};
      frameTitle = getFrameTitle(level, frameIndex);
      baseImage =
        performance.baseImage ||
        logicItem.completionImage ||
        (logicItem.imageMode === "final" ? logicItem.image : "");
      layers = Array.isArray(performance.layers)
        ? performance.layers
        : [];

      return {
        id: level.id + "-" + frameIndex + "-" + logicItem.trigger,
        title: frameTitle || performance.title || level.title,
        text: performance.text || "",
        baseImage: baseImage ? level.assetDir + "/" + baseImage : "",
        layers: layers.map(function (layer) {
          return {
            image: level.assetDir + "/" + layer.image,
            type: layer.type || "",
            animation: layer.animation || "fade-in",
          };
        }),
      };
    }

    function getFrameTitle(level, frameIndex) {
      if (
        level &&
        Array.isArray(level.frameGoalTitles) &&
        level.frameGoalTitles[frameIndex]
      ) {
        return String(level.frameGoalTitles[frameIndex]).trim();
      }

      return "";
    }

    function createCompletionVideo(level) {
      var videoPath = getCompletionVideoPath(level);

      if (!videoPath) {
        return null;
      }

      return {
        id: level.id + "-completion-video",
        src: resolveLevelAssetPath(level, videoPath),
        title: level.title + " 通关演出",
      };
    }

    function getCompletionVideoPath(level) {
      var videos = gameData.completionVideos || {};

      return videos[level.id] || level.completionVideo || "";
    }

    function resolveLevelAssetPath(level, assetPath) {
      if (isStandaloneAssetPath(assetPath)) {
        return assetPath;
      }

      return level.assetDir + "/" + assetPath;
    }

    function isStandaloneAssetPath(assetPath) {
      return /^(?:[a-z]+:|\/|素材\/|影片素材\/)/i.test(assetPath);
    }

    function createFrameGoalCelebration(frameIndex) {
      var messages = gameData.encouragementMessages || [];
      var text;

      if (!messages.length) {
        messages = [
          "这一幕有灵魂了，继续写下去。",
          "故事的齿轮转起来了，下一格会更漂亮。",
        ];
      }

      text = messages[state.celebrationIndex % messages.length];
      state.celebrationIndex += 1;

      return {
        id: "frame-goal-" + frameIndex + "-" + state.celebrationIndex,
        frameIndex: frameIndex,
        text: text,
      };
    }

    function isLevelComplete(level, frames) {
      return level.winFrames.every(function (requiredIds, frameIndex) {
        var frame = frames[frameIndex];

        if (!frame) {
          return false;
        }

        return requiredIds.every(function (requiredId) {
          return frame.entities.indexOf(requiredId) !== -1;
        });
      });
    }

    function failPlacement(text) {
      state.levelFeedback = {
        type: "error",
        text: text,
      };

      return getState();
    }

    function cloneFrames(frames) {
      return frames.map(function (frame) {
        return {
          index: frame.index,
          entities: frame.entities.slice(),
          previewImage: frame.previewImage,
          previewLayers: (frame.previewLayers || []).slice(),
          reaction: cloneReaction(frame.reaction),
        };
      });
    }

    function cloneReaction(reaction) {
      if (!reaction) {
        return null;
      }

      return {
        entityId: reaction.entityId,
        image: reaction.image,
        audio: reaction.audio,
        text: reaction.text,
      };
    }

    function clonePerformance(performance) {
      if (!performance) {
        return null;
      }

      return {
        id: performance.id,
        title: performance.title,
        text: performance.text,
        baseImage: performance.baseImage,
        layers: performance.layers.map(function (layer) {
          return {
            image: layer.image,
            type: layer.type,
            animation: layer.animation,
          };
        }),
      };
    }

    function cloneCompletionVideo(video) {
      if (!video) {
        return null;
      }

      return {
        id: video.id,
        src: video.src,
        title: video.title,
      };
    }

    function cloneFrameGoalCelebration(celebration) {
      if (!celebration) {
        return null;
      }

      return {
        id: celebration.id,
        frameIndex: celebration.frameIndex,
        text: celebration.text,
      };
    }

    window.SixStoryEngine = {
      getState: getState,
      goTo: goTo,
      goToCatalog: goToCatalog,
      setCatalogChapter: setCatalogChapter,
      markLevelComplete: markLevelComplete,
      resetSaveData: resetSaveData,
      getContinueCatalogChapter: getContinueCatalogChapter,
      startLevel: startLevel,
      placeEntity: placeEntity,
      moveEntity: moveEntity,
      removeEntity: removeEntity,
      resetCurrentLevel: resetCurrentLevel,
      evaluateCurrentLevel: evaluateCurrentLevel,
      showFramePerformance: showFramePerformance,
      dismissPerformance: dismissPerformance,
      dismissCompletionVideo: dismissCompletionVideo,
      dismissFrameGoalCelebration: dismissFrameGoalCelebration,
      resetFrames: resetFrames,
    };
  }

  window.createSixStoryEngine = createStoryEngine;
})();
