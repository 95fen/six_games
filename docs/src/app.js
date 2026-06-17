(function () {
  "use strict";

  function boot() {
    var root = document.getElementById("game-root");
    var gameData = window.SixGamesData;

    applyExternalConfigs(gameData).then(function () {
      window.createSixStoryEngine(gameData);

      var controller = window.createSixScreenController(
        root,
        gameData,
        window.SixStoryEngine
      );

      controller.render();
    });
  }

  function applyExternalConfigs(gameData) {
    return Promise.allSettled([
      loadText("配置表/levels.csv").then(function (text) {
        applyLevelsCsv(gameData, text);
      }),
      loadText("配置表/frame_logic.csv").then(function (text) {
        applyFrameLogicCsv(gameData, text);
      }),
      loadText("配置表/level_media.csv").then(function (text) {
        applyLevelMediaCsv(gameData, text);
      }),
      loadText("配置表/background_music.csv").then(function (text) {
        applyBackgroundMusicCsv(gameData, text);
      }),
    ]).then(function (results) {
      results.forEach(function (result) {
        if (result.status === "rejected") {
          console.warn("配置表读取失败，已跳过单张表。", result.reason);
        }
      });
    });
  }

  function loadText(path) {
    return fetch(path + "?v=" + Date.now(), {
      cache: "no-store",
    }).then(function (response) {
      if (!response.ok) {
        throw new Error(path + " " + response.status);
      }

      return response.text();
    });
  }

  function applyLevelsCsv(gameData, csvText) {
    var rows = parseCsv(csvText);
    var columns = getLevelsColumns(rows[0] || []);

    rows.slice(1).forEach(function (row) {
      var levelId = cleanCell(row[columns.levelId]);
      var level = gameData.levels[levelId];

      if (!level) {
        return;
      }

      level.title = cleanCell(row[columns.title]) || level.title;
      level.objective = cleanCell(row[columns.objective]) || level.objective;
      level.successText =
        cleanCell(row[columns.successText]) || level.successText;
      level.failText = cleanCell(row[columns.failText]) || level.failText;

      syncChapterLevelTitle(gameData, levelId, level.title);
    });
  }

  function syncChapterLevelTitle(gameData, levelId, title) {
    var levelTitle = cleanCell(title);

    (gameData.chapters || []).forEach(function (chapter) {
      (chapter.levels || []).forEach(function (chapterLevel) {
        if (chapterLevel && chapterLevel.id === levelId) {
          chapterLevel.title = levelTitle || chapterLevel.title;
        }
      });
    });
  }

  function getLevelsColumns(header) {
    return {
      levelId: findHeaderIndex(header, "关卡id", 0),
      title: findHeaderIndex(header, "关卡标题", 1),
      objective: findHeaderIndex(header, "目标描述", 2),
      successText: findHeaderIndex(header, "通关提示文字", 3),
      failText: findHeaderIndex(header, "失败提示文字", 4),
    };
  }

  function applyFrameLogicCsv(gameData, csvText) {
    var rows = parseCsv(csvText);
    var groupedLogic = {};
    var groupedFrameTitles = {};
    var groupedFrameNotes = {};
    var columns = getFrameLogicColumns(rows[0] || []);

    rows.slice(1).forEach(function (row) {
      var levelId = cleanCell(row[columns.levelId]);
      var frameIndex = Number(cleanCell(row[columns.frameIndex]));
      var item;
      var frameTitle;
      var frameNote;

      if (!levelId || !Number.isFinite(frameIndex) || !gameData.levels[levelId]) {
        return;
      }

      item = createFrameLogicItem(row, columns);
      if (!item) {
        return;
      }

      if (!groupedLogic[levelId]) {
        groupedLogic[levelId] = [];
      }
      if (!groupedLogic[levelId][frameIndex]) {
        groupedLogic[levelId][frameIndex] = [];
      }

      groupedLogic[levelId][frameIndex].push(item);

      frameTitle = normalizeFrameText(row[columns.frameTitle]);
      frameNote = normalizeFrameText(row[columns.frameNote]);

      if (frameTitle && !(groupedFrameTitles[levelId] && groupedFrameTitles[levelId][frameIndex])) {
        if (!groupedFrameTitles[levelId]) {
          groupedFrameTitles[levelId] = [];
        }
        groupedFrameTitles[levelId][frameIndex] = frameTitle;
      }

      if (frameNote && !(groupedFrameNotes[levelId] && groupedFrameNotes[levelId][frameIndex])) {
        if (!groupedFrameNotes[levelId]) {
          groupedFrameNotes[levelId] = [];
        }
        groupedFrameNotes[levelId][frameIndex] = frameNote;
      }
    });

    Object.keys(groupedLogic).forEach(function (levelId) {
      var level = gameData.levels[levelId];
      var frameLogic = groupedLogic[levelId].map(function (items) {
        return (items || []).sort(function (a, b) {
          return a.order - b.order;
        });
      });

      level.frameLogic = frameLogic;
      level.winFrames = frameLogic.map(function (items) {
        return items.map(function (item) {
          return item.trigger;
        });
      });
      level.frameGoalTitles = groupedFrameTitles[levelId] || [];
      level.frameGoalNotes = groupedFrameNotes[levelId] || [];
    });
  }

  function createFrameLogicItem(row, columns) {
    var order = Number(cleanCell(row[columns.order]));
    var trigger = cleanCell(row[columns.trigger]);
    var image = cleanCell(row[columns.image]);
    var completionImage = cleanCell(row[columns.completionImage]);
    var performanceTiming = cleanCell(row[columns.performanceTiming]);
    var item;
    var title;

    if (!trigger || !image) {
      return null;
    }

    item = {
      order: Number.isFinite(order) ? order : 0,
      trigger: trigger,
      image: image,
      imageMode: cleanCell(row[columns.imageMode]) || "layer",
    };

    item.requires = splitIds(row[columns.requires]);

    if (completionImage) {
      item.completionImage = completionImage;
    }
    if (performanceTiming) {
      item.performanceTiming = performanceTiming;
    }
    if (completionImage && performanceTiming) {
      title = cleanAssetTitle(completionImage);
      item.performance = {
        title: title,
        text: title,
        baseImage: completionImage,
        layers: [],
      };
    }

    return item;
  }

  function getFrameLogicColumns(header) {
    return {
      levelId: findHeaderIndex(header, "关卡id", 0),
      frameIndex: findHeaderIndex(header, "分镜序号", 1),
      order: findHeaderIndex(header, "步骤序号", 2),
      trigger: findHeaderIndex(header, "触发实体id", 3),
      image: findHeaderIndex(header, "显示图片文件名", 4),
      requires: findHeaderIndex(header, "前置条件实体id", 5),
      imageMode: findHeaderIndex(header, "图片模式", 6),
      completionImage: findHeaderIndex(header, "完成图片", 7),
      performanceTiming: findHeaderIndex(header, "表演时机", 8),
      frameNote: findHeaderIndex(header, "分镜说明小字", 10),
      frameTitle: findHeaderIndex(header, "分镜命名", 11),
    };
  }

  function findHeaderIndex(header, label, fallbackIndex) {
    var index = header.findIndex(function (cell) {
      return cleanCell(cell).indexOf(label) !== -1;
    });

    return index >= 0 ? index : fallbackIndex;
  }

  function applyLevelMediaCsv(gameData, csvText) {
    var rows = parseCsv(csvText);
    var completionVideos = {};

    rows.slice(1).forEach(function (row) {
      var levelId = cleanCell(row[0]);
      var videoPath = cleanCell(row[1]);

      if (levelId && videoPath) {
        completionVideos[levelId] = videoPath;
      }
    });

    gameData.completionVideos = completionVideos;
  }

  function applyBackgroundMusicCsv(gameData, csvText) {
    var rows = parseCsv(csvText);
    var musicConfig = {};

    rows.slice(1).forEach(function (row) {
      var scope = cleanCell(row[0]);
      var tracks = cleanCell(row[1])
        .split("|")
        .map(cleanCell)
        .filter(Boolean);
      var volume = Number(cleanCell(row[2]));

      if (!scope || !tracks.length) {
        return;
      }

      musicConfig[scope] = {
        tracks: tracks,
        volume: Number.isFinite(volume) ? volume : 0.48,
      };
    });

    gameData.backgroundMusic = musicConfig;
  }

  function parseCsv(csvText) {
    var text = String(csvText || "").replace(/^\uFEFF/, "");
    var rows = [];
    var row = [];
    var cell = "";
    var inQuotes = false;
    var index;
    var char;
    var nextChar;

    for (index = 0; index < text.length; index += 1) {
      char = text[index];
      nextChar = text[index + 1];

      if (char === '"') {
        if (inQuotes && nextChar === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === "," && !inQuotes) {
        row.push(cell);
        cell = "";
      } else if ((char === "\n" || char === "\r") && !inQuotes) {
        if (char === "\r" && nextChar === "\n") {
          index += 1;
        }
        row.push(cell);
        if (row.some(function (value) {
          return cleanCell(value);
        })) {
          rows.push(row);
        }
        row = [];
        cell = "";
      } else {
        cell += char;
      }
    }

    row.push(cell);
    if (row.some(function (value) {
      return cleanCell(value);
    })) {
      rows.push(row);
    }

    return rows;
  }

  function cleanCell(value) {
    return String(value || "").trim();
  }

  function normalizeFrameText(value) {
    return cleanCell(value);
  }

  function splitIds(value) {
    return cleanCell(value)
      .split(/[，,]/)
      .map(cleanCell)
      .filter(Boolean);
  }

  function cleanAssetTitle(fileName) {
    return cleanCell(fileName)
      .replace(/\.[^.]+$/, "")
      .replace(/^\d+-\d+-\d+-?/, "")
      .replace(/[-_]?Z$/i, "")
      .replace(/_/g, "")
      .trim();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
