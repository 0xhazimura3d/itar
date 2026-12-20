import { describe, expect, test } from "bun:test";
import {
  createProfileFromRecipe,
  normalizeProfile,
  prepareProfileForSave,
  PROFILE_SCHEMA_VERSION,
  PROFILE_STARTER_RECIPES
} from "./profileModel";
import { resolveThumbnailConfig } from "./renderer/thumbnailRenderer";
import { bootstrapScenesFromCaptions } from "./srt";
import type { BrandProfile, Storyboard } from "./types";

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

  test("builds all 5 composable starter recipes cleanly and preserves mirrors on save", () => {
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
});
