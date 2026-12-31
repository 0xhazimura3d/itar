import { describe, expect, test } from "bun:test";
import {
  createProfileFromRecipe,
  createSamplePosterThumbnailPreset,
  DEFAULT_EVIDENCE_WALL_CONFIG,
  normalizeProfile,
  prepareProfileForSave,
  PROFILE_SCHEMA_VERSION,
  PROFILE_STARTER_RECIPES
} from "./profileModel";
import { resolvePersistentTitleConfig } from "./renderer/canvasRenderer";
import { computeEvidenceWallLayout, computeWallCamera } from "./renderer/evidenceWallRenderer";
import { SOCIAL_PLATFORM_MAP, SOCIAL_PLATFORMS } from "./renderer/socialIcons";
import { resolveThumbnailConfig } from "./renderer/thumbnailRenderer";
import { bootstrapScenesFromCaptions } from "./srt";
import type { BrandProfile, SceneItem, Storyboard } from "./types";

describe("v2 Composable Profile Model & Migration", () => {
  test("migrates legacy montasron-cinematic v1 profile with full visual parity", () => {
    const v1: Partial<BrandProfile> = {
      id: "montasron-cinematic",
      name: "Montasron Cinematic",
      nameAr: "المنتصرون",
      handle: "@almuntasirun",
      layout: "cinematic-video",
      cinematic: {
        showTopLogo: true,
        topLogoWidthPct9x16: 23,
        topLogoWidthPct16x9: 12,
        scrimDimOpacity: 0.38,
        outroDurationSec: 3.5,
        outroDimOpacity: 0.55,
        outroBlurPx: 4,
        targetSceneSec: 3.5,
        autoAppendOutro: true,
        outroTransparentBg: true
      }
    };

    const v2 = normalizeProfile(v1);
    expect(v2.schemaVersion).toBe(PROFILE_SCHEMA_VERSION);
    expect(v2.framing?.mode).toBe("full-bleed");
    expect(v2.framing?.scrimOpacity).toBe(0.38);
    expect(v2.hud?.logo.mode).toBe("builtin-montasiron");
    expect(v2.hud?.logo.widthPct9x16).toBe(23);
    expect(v2.outro?.mode).toBe("builtin-montasiron");
    expect(v2.outro?.autoAppend).toBe(true);
    expect(v2.outro?.transparentBg).toBe(true);
    expect(v2.outro?.blurPx).toBe(4);
    expect(v2.motion?.targetSceneSec).toBe(3.5);
  });

  test("migrates legacy evidence-board and editorial v1 profiles into orthogonal v2 layers", () => {
    const evidence = normalizeProfile({
      id: "evidence-board",
      name: "Evidence Board",
      layout: "evidence-board",
      board: { enabled: true, showProgressBar: true, stackDepth: 4 }
    });
    expect(evidence.framing?.mode).toBe("polaroid");
    expect(evidence.framing?.stackDepth).toBe(4);
    expect(evidence.hud?.progressBar.enabled).toBe(true);
    expect(evidence.outro?.mode).toBe("logo-cta");

    const editorial = normalizeProfile({
      id: "editorial-cards",
      name: "Editorial",
      layout: "editorial"
    });
    expect(editorial.framing?.mode).toBe("framed-card");
    expect(editorial.framing?.borderRadius).toBe(24);
    expect(editorial.outro?.mode).toBe("logo-cta");
  });

  test("builds all 11 composable starter recipes cleanly and preserves mirrors on save", () => {
    expect(PROFILE_STARTER_RECIPES.length).toBe(11);
    for (const recipe of PROFILE_STARTER_RECIPES) {
      const p = createProfileFromRecipe(recipe.id, `test-${recipe.id}`, recipe.label);
      expect(p.schemaVersion).toBe(PROFILE_SCHEMA_VERSION);
      expect(p.framing?.mode).toBe(recipe.framingMode);
      expect(p.hud).toBeDefined();
      expect(p.outro).toBeDefined();
      expect(p.motion).toBeDefined();
      expect(p.thumbnailDefaults?.layout).toBeDefined();

      const saved = prepareProfileForSave(p);
      expect(saved.schemaVersion).toBe(PROFILE_SCHEMA_VERSION);
      expect(saved.board?.showProgressBar).toBe(saved.hud?.progressBar.enabled);
    }
  });

  test("thumbnail resolver inherits profile.thumbnailDefaults and lets episode overrides win", () => {
    const profile = createProfileFromRecipe("news-breaking", "news", "Breaking News");
    const sb: Storyboard = {
      schemaVersion: 1,
      episodeId: "001_test",
      slug: "test",
      createdAt: "2026-12-20",
      format: "9x16",
      profileId: profile.id,
      fps: 30,
      duration: 10,
      meta: {
        seriesTitle: "خبر عاجل",
        thumbnail: {
          dimOpacity: 0.65
        }
      },
      settings: {
        showSafeZones: false,
        enableCaptions: true,
        enableBgm: false,
        enableSfx: false,
        bgmFile: "",
        bgmVolume: 0.2,
        sfxVolume: 0.35
      },
      scenes: [],
      captions: []
    };

    const resolved = resolveThumbnailConfig(sb, profile, false);
    // Inherited from profile.thumbnailDefaults:
    expect(resolved.layout).toBe("breaking-banner");
    expect(resolved.highlightStyle).toBe("marker-pill");
    // Overridden by episode storyboard.meta.thumbnail:
    expect(resolved.dimOpacity).toBe(0.65);
  });

  test("SRT scene bootstrapping respects v2 profile motion, transition, and outro layers", () => {
    const profile = createProfileFromRecipe("editorial-explainer", "ed", "Editorial");
    profile.outro!.autoAppend = true;
    profile.outro!.durationSec = 4.0;
    profile.motion!.defaultTransition = "slide-left";
    profile.motion!.defaultTransitionDuration = 0.3;
    profile.motion!.targetSceneSec = 2.0;

    const captions = [
      { id: "c1", start: 0, end: 2.2, text: "السطر الأول" },
      { id: "c2", start: 2.2, end: 4.5, text: "السطر الثاني" }
    ];

    const { scenes, duration } = bootstrapScenesFromCaptions(captions, [], profile, 4.5);
    expect(scenes.length).toBe(3);
    expect(scenes[0].transition).toBe("none");
    expect(scenes[1].transition).toBe("slide-left");
    expect(scenes[1].transitionDuration).toBe(0.3);
    expect(scenes[2].type).toBe("brand-outro");
    expect(duration).toBe(8.5);
  });

  test("evidence-wall computes deterministic 2D pin layouts, red thread links, and smooth camera glides", () => {
    const wallProfile = createProfileFromRecipe(
      "investigation-wall",
      "detective",
      "Investigation Wall"
    );
    expect(wallProfile.framing?.mode).toBe("evidence-wall");
    expect(wallProfile.framing?.wall?.threadColor).toBe("#D92027");

    const corkProfile = createProfileFromRecipe(
      "corkboard-dossier",
      "cork",
      "Corkboard"
    );
    expect(corkProfile.framing?.wall?.surface).toBe("cork");
    expect(corkProfile.framing?.wall?.pattern).toBe("web");

    const scenes: SceneItem[] = [
      { id: "s1", type: "pinned-photo", start: 0, end: 3, label: "Clue 1", props: { boardX: 120, boardY: -50 } },
      { id: "s2", type: "pinned-photo", start: 3, end: 6, label: "Clue 2" },
      { id: "s3", type: "media-slot", start: 6, end: 9, label: "Clue 3" },
      { id: "s4", type: "brand-outro", start: 9, end: 12, label: "Outro" }
    ];

    const { nodes, links } = computeEvidenceWallLayout(scenes, "9x16", "zigzag", 3.2);
    // Excludes brand-outro from pinned board nodes
    expect(nodes.length).toBe(3);
    // 2 primary links + 1 cross-link (node 0 -> node 2)
    expect(links.filter((l) => l.isPrimary).length).toBe(2);
    expect(links.length).toBeGreaterThanOrEqual(3);

    const wallCfg = { ...DEFAULT_EVIDENCE_WALL_CONFIG, cameraTravelSec: 0.8, cameraPullback: 0.7 };
    // Mid-travel between Clue 1 and Clue 2 (t = 3.4s): pulls back zoom & interpolates X/Y
    const midCam = computeWallCamera(nodes, scenes, 3.4, 1080, 1920, wallCfg, true);
    expect(midCam.inTravel).toBe(true);
    expect(midCam.activeNodeIndex).toBe(1);
    expect(midCam.zoom).toBeLessThan(0.85);
    expect(midCam.x).toBeGreaterThan(Math.min(nodes[0].wx, nodes[1].wx));
    expect(midCam.x).toBeLessThan(Math.max(nodes[0].wx, nodes[1].wx));

    // Dwell on Clue 2 (t = 5.0s): focused zoom >= 1.0
    const dwellCam = computeWallCamera(nodes, scenes, 5.0, 1080, 1920, wallCfg, true);
    expect(dwellCam.inTravel).toBe(false);
    expect(dwellCam.zoom).toBeGreaterThanOrEqual(1.0);

    // Brand outro (t = 10.5s): pulls back to overview showing full web
    const outroCam = computeWallCamera(nodes, scenes, 10.5, 1080, 1920, wallCfg, true);
    expect(outroCam.isOutroOverview).toBe(true);
    expect(outroCam.zoom).toBeLessThan(0.75);
  });

  test("persistent video title inherits profile defaults and respects episode size/color overrides", () => {
    const profile = createProfileFromRecipe("cinematic-shorts", "shorts", "Shorts");
    expect(profile.hud?.persistentTitle?.enabled).toBe(false);
    profile.hud!.persistentTitle = {
      ...profile.hud!.persistentTitle,
      enabled: true,
      fontSize9x16: 58,
      fontSize16x9: 42,
      color: "#FFD639"
    };

    const sb: Storyboard = {
      schemaVersion: 1,
      episodeId: "002_pt",
      slug: "pt",
      createdAt: "2026-12-31",
      format: "9x16",
      profileId: profile.id,
      fps: 30,
      duration: 12,
      meta: {
        seriesTitle: "حكم العيش في الغرب",
        persistentTitle: {
          fontSize9x16: 72,
          color: "#FFAA22"
        }
      },
      settings: {
        showSafeZones: false,
        enableCaptions: true,
        enableBgm: false,
        enableSfx: false,
        bgmFile: "",
        bgmVolume: 0.2,
        sfxVolume: 0.35
      },
      scenes: [],
      captions: []
    };

    const resolved = resolvePersistentTitleConfig(sb, profile);
    expect(resolved.enabled).toBe(true);
    expect(resolved.text).toBe("حكم العيش في الغرب");
    expect(resolved.fontSize).toBe(72);
    expect(resolved.color).toBe("#FFAA22");

    // 16:9 picks fontSize16x9 from profile when not overridden per episode
    const resolved16x9 = resolvePersistentTitleConfig({ ...sb, format: "16x9" }, profile);
    expect(resolved16x9.fontSize).toBe(42);
  });

  test("outro social media icons normalize cleanly with rich platform catalog", () => {
    expect(SOCIAL_PLATFORMS.length).toBeGreaterThanOrEqual(16);
    for (const sp of SOCIAL_PLATFORMS) {
      expect(SOCIAL_PLATFORM_MAP[sp.id]).toBe(sp);
      expect(sp.paths.length).toBeGreaterThan(0);
    }

    const profile = normalizeProfile({
      id: "social-test",
      name: "Social Test",
      outro: {
        mode: "builtin-montasiron",
        autoAppend: true,
        durationSec: 3.5,
        transparentBg: true,
        dimOpacity: 0.5,
        blurPx: 4,
        showHandle: true,
        showTagline: true,
        socials: {
          enabled: true,
          items: [
            { platform: "youtube", handle: "@muntasirun" },
            { platform: "telegram" }
          ],
          style: "pill-handle",
          layout: "grid-2",
          animation: "stagger-pop",
          sizePx: 64,
          gapPx: 24,
          showHandles: true,
          headerText: "تابعونا على"
        }
      }
    });

    expect(profile.outro?.socials?.enabled).toBe(true);
    expect(profile.outro?.socials?.items.length).toBe(2);
    expect(profile.outro?.socials?.style).toBe("pill-handle");
    expect(profile.outro?.socials?.headerText).toBe("تابعونا على");
  });

  test("poster-card sample cover preset resolves crimson/gold/torn-card defaults and stays configurable", () => {
    const profile = createProfileFromRecipe("cinematic-shorts", "poster", "Poster");
    const preset = createSamplePosterThumbnailPreset("9x16");
    const sb: Storyboard = {
      schemaVersion: 1,
      episodeId: "003_cover",
      slug: "cover",
      createdAt: "2026-12-31",
      format: "9x16",
      profileId: profile.id,
      fps: 30,
      duration: 10,
      meta: {
        seriesTitle: "حكم العيش\nفي الغرب",
        thumbnail: {
          ...preset,
          subtitle: "الجزء الأول",
          cardTiltDeg: -2.5,
          cardTapeEnabled: false
        }
      },
      settings: {
        showSafeZones: false,
        enableCaptions: true,
        enableBgm: false,
        enableSfx: false,
        bgmFile: "",
        bgmVolume: 0.2,
        sfxVolume: 0.35
      },
      scenes: [],
      captions: []
    };

    const resolved = resolveThumbnailConfig(sb, profile, true);
    expect(resolved.layout).toBe("poster-card");
    expect(resolved.bgMode).toBe("gradient");
    expect(resolved.bgGradientType).toBe("radial");
    expect(resolved.bgAtmosphere).toBe(true);
    expect(resolved.titleGradientEnabled).toBe(true);
    expect(resolved.showDivider).toBe(true);
    expect(resolved.cardFrameStyle).toBe("torn-paper");
    // Custom episode overrides take precedence
    expect(resolved.cardTiltDeg).toBe(-2.5);
    expect(resolved.cardTapeEnabled).toBe(false);
    expect(resolved.subtitle).toBe("الجزء الأول");
  });
});
