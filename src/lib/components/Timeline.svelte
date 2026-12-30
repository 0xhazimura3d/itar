<script lang="ts">
  import { onMount } from "svelte";
  import {
    Copy,
    Eye,
    EyeOff,
    Film,
    Image as ImageIcon,
    Lock,
    Magnet,
    Maximize2,
    Merge,
    Music,
    Plus,
    Scissors,
    Shuffle,
    Trash2,
    Type,
    Unlock,
    Volume2,
    VolumeX,
    ZoomIn,
    ZoomOut
  } from "lucide-svelte";
  import { DEFAULT_BGM_VOLUME, hasSceneBgmOverride, resolveSceneBgmVolume } from "../bgm";
  import { editor } from "../editor.svelte";
  import { isVideoFilename } from "../renderer/mediaCache";
  import { formatTimecodeMs, roundMs } from "../srt";
  import type { CaptionBeat, SceneItem, SceneType } from "../types";

  const HEADER_WIDTH = 136;
  const RULER_HEIGHT = 28;

  let scrollEl: HTMLDivElement | undefined = $state();
  let rulerCanvas: HTMLCanvasElement | undefined = $state();
  let waveCanvas: HTMLCanvasElement | undefined = $state();

  let scrollLeft = $state(0);
  let viewportWidth = $state(900);

  // Drag state for scrubbing, trimming scenes, or shifting captions
  type DragAction =
    | { kind: "scrub" }
    | {
        kind: "scene-edge";
        sceneId: string;
        edge: "left" | "right";
        neighborId: string | null;
        origStart: number;
        origEnd: number;
        origNeighborStart: number;
        origNeighborEnd: number;
        startX: number;
      }
    | {
        kind: "scene-move";
        sceneId: string;
        origStart: number;
        origEnd: number;
        startX: number;
        moved: boolean;
      }
    | {
        kind: "caption-edge";
        capId: string;
        edge: "left" | "right";
        origStart: number;
        origEnd: number;
        startX: number;
      }
    | {
        kind: "caption-move";
        capId: string;
        origStart: number;
        origEnd: number;
        startX: number;
        moved: boolean;
      }
    | {
        kind: "bgm-volume";
        sceneId: string;
        origVolume: number;
        startY: number;
        moved: boolean;
      };

  let activeDrag = $state<DragAction | null>(null);
  let dragHud = $state<{ x: number; y: number; text: string } | null>(null);
  let dropTargetSceneId = $state<string | null>(null);
  let showAddMenu = $state(false);
  let addBtnEl: HTMLButtonElement | undefined = $state();
  let addMenuPos = $state({ left: 16, bottom: 300 });

  function toggleAddMenu() {
    if (showAddMenu) {
      showAddMenu = false;
      return;
    }
    if (addBtnEl) {
      const rect = addBtnEl.getBoundingClientRect();
      addMenuPos = {
        left: Math.max(8, Math.min(window.innerWidth - 224, rect.left)),
        bottom: Math.max(12, window.innerHeight - rect.top + 6)
      };
    }
    showAddMenu = true;
  }

  let totalWidth = $derived(Math.max(viewportWidth, Math.ceil((editor.duration + 3) * editor.pxPerSec)));

  function timeToPx(sec: number): number {
    return sec * editor.pxPerSec;
  }

  function pxToTime(px: number): number {
    return roundMs(Math.max(0, px / editor.pxPerSec));
  }

  function collectSnapTargets(excludeId?: string): number[] {
    const targets: number[] = [0, editor.currentTime, editor.duration];
    if (editor.storyboard) {
      for (const s of editor.storyboard.scenes) {
        if (s.id === excludeId) continue;
        targets.push(s.start, s.end);
      }
      for (const c of editor.storyboard.captions) {
        if (c.id === excludeId) continue;
        targets.push(c.start, c.end);
      }
    }
    return targets;
  }

  function applySnap(rawSec: number, excludeId: string | undefined, bypassSnap: boolean): number {
    if (!editor.snapEnabled || bypassSnap) return roundMs(rawSec);
    const thresholdSec = 8 / editor.pxPerSec;
    const targets = collectSnapTargets(excludeId);
    let best = rawSec;
    let bestDist = thresholdSec;
    for (const t of targets) {
      const d = Math.abs(t - rawSec);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return roundMs(best);
  }

  // --- Adaptive Millisecond Ruler Canvas ---
  function drawRuler() {
    if (!rulerCanvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(100, viewportWidth);
    const h = RULER_HEIGHT;
    if (rulerCanvas.width !== Math.round(w * dpr) || rulerCanvas.height !== Math.round(h * dpr)) {
      rulerCanvas.width = Math.round(w * dpr);
      rulerCanvas.height = Math.round(h * dpr);
    }
    const ctx = rulerCanvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = "#141415";
    ctx.fillRect(0, 0, w, h);

    const pps = editor.pxPerSec;
    let majorStep = 10;
    let minorStep = 2;
    let showMs = false;

    if (pps >= 650) {
      majorStep = 0.1;
      minorStep = 0.01;
      showMs = true;
    } else if (pps >= 260) {
      majorStep = 0.5;
      minorStep = 0.05;
      showMs = true;
    } else if (pps >= 100) {
      majorStep = 1;
      minorStep = 0.1;
      showMs = pps >= 170;
    } else if (pps >= 45) {
      majorStep = 2;
      minorStep = 0.25;
    } else if (pps >= 22) {
      majorStep = 5;
      minorStep = 1;
    } else {
      majorStep = 10;
      minorStep = 2;
    }

    const startSec = Math.max(0, Math.floor(scrollLeft / pps / minorStep) * minorStep);
    const endSec = (scrollLeft + w) / pps + majorStep;

    ctx.strokeStyle = "rgba(237, 237, 237, 0.12)";
    ctx.fillStyle = "#85858b";
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textBaseline = "top";

    const steps = Math.ceil((endSec - startSec) / minorStep);
    for (let i = 0; i <= steps; i++) {
      const t = roundMs(startSec + i * minorStep);
      const x = Math.round(t * pps - scrollLeft) + 0.5;
      if (x < -40 || x > w + 40) continue;

      const ratio = t / majorStep;
      const isMajor = Math.abs(ratio - Math.round(ratio)) < 0.001;

      ctx.beginPath();
      ctx.strokeStyle = isMajor ? "rgba(237, 237, 237, 0.24)" : "rgba(237, 237, 237, 0.09)";
      ctx.moveTo(x, isMajor ? 10 : 19);
      ctx.lineTo(x, h);
      ctx.stroke();

      if (isMajor) {
        const label = showMs
          ? formatTimecodeMs(t)
          : formatTimecodeMs(t).slice(0, 5);
        ctx.fillText(label, x + 4, 3);
      }
    }

    // Playhead cap on ruler
    const px = editor.currentTime * pps - scrollLeft;
    if (px >= -10 && px <= w + 10) {
      ctx.fillStyle = "#f0be2e";
      ctx.beginPath();
      ctx.moveTo(px - 6, 0);
      ctx.lineTo(px + 6, 0);
      ctx.lineTo(px + 6, 12);
      ctx.lineTo(px, 20);
      ctx.lineTo(px - 6, 12);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  // --- High-Resolution Voiceover Waveform Canvas ---
  function drawWaveform() {
    if (!waveCanvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(100, viewportWidth);
    const h = 56;
    if (waveCanvas.width !== Math.round(w * dpr) || waveCanvas.height !== Math.round(h * dpr)) {
      waveCanvas.width = Math.round(w * dpr);
      waveCanvas.height = Math.round(h * dpr);
    }
    const ctx = waveCanvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Center zero line
    ctx.strokeStyle = "rgba(237, 237, 237, 0.08)";
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const wf = editor.waveform;
    if (!wf || !wf.peaks.length || wf.duration <= 0) {
      ctx.fillStyle = "rgba(161, 161, 166, 0.5)";
      ctx.font = "11px Inter, sans-serif";
      ctx.fillText("No voiceover loaded — import audio on the left to view waveform", 14, h / 2 + 4);
      ctx.restore();
      return;
    }

    const pps = editor.pxPerSec;
    const peaks = wf.peaks;
    const wfDur = wf.duration;
    const midY = h / 2;
    const maxAmp = h * 0.44;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#38bdf8");
    grad.addColorStop(0.5, "#0ea5e9");
    grad.addColorStop(1, "#38bdf8");
    ctx.fillStyle = grad;

    const stepPx = 2;
    for (let x = 0; x < w; x += stepPx) {
      const t0 = (scrollLeft + x) / pps;
      const t1 = (scrollLeft + x + stepPx) / pps;
      if (t0 > wfDur) break;

      const idx0 = Math.max(0, Math.floor((t0 / wfDur) * peaks.length));
      const idx1 = Math.min(peaks.length - 1, Math.ceil((t1 / wfDur) * peaks.length));

      let peak = 0;
      for (let k = idx0; k <= idx1; k++) {
        if (peaks[k] > peak) peak = peaks[k];
      }

      const barH = Math.max(1.5, peak * maxAmp * 2);
      ctx.fillRect(x, midY - barH / 2, Math.max(1, stepPx - 0.5), barH);
    }
    ctx.restore();
  }

  $effect(() => {
    void scrollLeft;
    void viewportWidth;
    void editor.pxPerSec;
    void editor.currentTime;
    void editor.duration;
    void editor.waveform;
    drawRuler();
    drawWaveform();
  });

  // Auto-follow playhead while playing OR after explicit user jump/seek
  $effect(() => {
    void editor.seekVersion;
    if (!scrollEl) return;
    if (!editor.isPlaying && activeDrag?.kind === "scrub") return;
    const px = timeToPx(editor.currentTime);
    const left = scrollEl.scrollLeft;
    const right = left + scrollEl.clientWidth;
    if (px > right - 60 || px < left + 20) {
      scrollEl.scrollLeft = Math.max(0, px - scrollEl.clientWidth * 0.28);
      scrollLeft = scrollEl.scrollLeft;
    }
  });

  onMount(() => {
    if (!scrollEl) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        viewportWidth = Math.max(200, Math.floor(entry.contentRect.width));
      }
    });
    ro.observe(scrollEl);
    return () => ro.disconnect();
  });

  function handleScroll() {
    if (scrollEl) scrollLeft = scrollEl.scrollLeft;
  }

  // Cursor-anchored Ctrl+Wheel / pinch zoom
  function handleTimelineWheel(e: WheelEvent) {
    if (!scrollEl) return;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      e.preventDefault();
      const rect = scrollEl.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const anchorTime = (scrollEl.scrollLeft + cursorX) / editor.pxPerSec;

      const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22;
      const nextZoom = Math.max(12, Math.min(1200, editor.pxPerSec * factor));
      editor.setZoom(nextZoom);

      requestAnimationFrame(() => {
        if (!scrollEl) return;
        scrollEl.scrollLeft = Math.max(0, anchorTime * editor.pxPerSec - cursorX);
        scrollLeft = scrollEl.scrollLeft;
      });
    } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      // Horizontal scroll on vertical wheel over timeline
      e.preventDefault();
      scrollEl.scrollLeft += e.deltaY;
      scrollLeft = scrollEl.scrollLeft;
    }
  }

  function fitToView() {
    if (!scrollEl) return;
    const avail = Math.max(300, scrollEl.clientWidth - 40);
    editor.setZoom(avail / Math.max(5, editor.duration));
    scrollEl.scrollLeft = 0;
    scrollLeft = 0;
  }

  // --- Pointer Interactions ---

  function clientXToTime(clientX: number): number {
    if (!scrollEl) return 0;
    const rect = scrollEl.getBoundingClientRect();
    const x = clientX - rect.left + scrollEl.scrollLeft;
    return pxToTime(x);
  }

  function startScrub(e: PointerEvent) {
    if (e.button !== 0) return;
    editor.isPlaying = false;
    activeDrag = { kind: "scrub" };
    editor.seek(clientXToTime(e.clientX));
    window.addEventListener("pointermove", onGlobalPointerMove);
    window.addEventListener("pointerup", onGlobalPointerUp);
  }

  function startSceneEdgeDrag(e: PointerEvent, scene: SceneItem, edge: "left" | "right") {
    e.stopPropagation();
    if (scene.locked) return;
    editor.selectScene(scene.id);
    editor.beginContinuousEdit();

    const scenes = editor.storyboard?.scenes ?? [];
    const idx = scenes.findIndex((s) => s.id === scene.id);
    let neighbor: SceneItem | null = null;
    if (edge === "left" && idx > 0) {
      const prev = scenes[idx - 1];
      if (!prev.locked && Math.abs(prev.end - scene.start) < 0.08) neighbor = prev;
    } else if (edge === "right" && idx >= 0 && idx < scenes.length - 1) {
      const next = scenes[idx + 1];
      if (!next.locked && Math.abs(next.start - scene.end) < 0.08) neighbor = next;
    }

    activeDrag = {
      kind: "scene-edge",
      sceneId: scene.id,
      edge,
      neighborId: neighbor?.id ?? null,
      origStart: scene.start,
      origEnd: scene.end,
      origNeighborStart: neighbor?.start ?? 0,
      origNeighborEnd: neighbor?.end ?? 0,
      startX: e.clientX
    };
    window.addEventListener("pointermove", onGlobalPointerMove);
    window.addEventListener("pointerup", onGlobalPointerUp);
  }

  function zoomAroundPlayhead(nextPxPerSec: number) {
    if (!scrollEl) {
      editor.setZoom(nextPxPerSec);
      return;
    }
    const oldPps = editor.pxPerSec;
    const playheadPx = editor.currentTime * oldPps;
    const viewOffset = playheadPx - scrollEl.scrollLeft;
    const keepOffset =
      viewOffset >= 0 && viewOffset <= scrollEl.clientWidth
        ? viewOffset
        : scrollEl.clientWidth * 0.35;
    editor.setZoom(nextPxPerSec);
    requestAnimationFrame(() => {
      if (!scrollEl) return;
      scrollEl.scrollLeft = Math.max(0, editor.currentTime * editor.pxPerSec - keepOffset);
      scrollLeft = scrollEl.scrollLeft;
    });
  }

  function startSceneMoveDrag(e: PointerEvent, scene: SceneItem) {
    e.stopPropagation();
    editor.selectScene(scene.id);
    if (scene.locked) return;
    activeDrag = {
      kind: "scene-move",
      sceneId: scene.id,
      origStart: scene.start,
      origEnd: scene.end,
      startX: e.clientX,
      moved: false
    };
    window.addEventListener("pointermove", onGlobalPointerMove);
    window.addEventListener("pointerup", onGlobalPointerUp);
  }

  function startCaptionEdgeDrag(e: PointerEvent, cap: CaptionBeat, edge: "left" | "right") {
    e.stopPropagation();
    editor.selectCaption(cap.id);
    editor.beginContinuousEdit();
    activeDrag = {
      kind: "caption-edge",
      capId: cap.id,
      edge,
      origStart: cap.start,
      origEnd: cap.end,
      startX: e.clientX
    };
    window.addEventListener("pointermove", onGlobalPointerMove);
    window.addEventListener("pointerup", onGlobalPointerUp);
  }

  function startCaptionMoveDrag(e: PointerEvent, cap: CaptionBeat) {
    e.stopPropagation();
    editor.selectCaption(cap.id);
    activeDrag = {
      kind: "caption-move",
      capId: cap.id,
      origStart: cap.start,
      origEnd: cap.end,
      startX: e.clientX,
      moved: false
    };
    window.addEventListener("pointermove", onGlobalPointerMove);
    window.addEventListener("pointerup", onGlobalPointerUp);
  }

  function startBgmVolumeDrag(e: PointerEvent, scene: SceneItem) {
    e.stopPropagation();
    editor.selectScene(scene.id);
    const globalVol = editor.storyboard?.settings.bgmVolume ?? DEFAULT_BGM_VOLUME;
    const origVol = resolveSceneBgmVolume(scene, globalVol);
    activeDrag = {
      kind: "bgm-volume",
      sceneId: scene.id,
      origVolume: origVol,
      startY: e.clientY,
      moved: false
    };
    window.addEventListener("pointermove", onGlobalPointerMove);
    window.addEventListener("pointerup", onGlobalPointerUp);
  }

  function onGlobalPointerMove(e: PointerEvent) {
    if (!activeDrag) return;
    const bypassSnap = e.altKey;

    if (activeDrag.kind === "scrub") {
      const t = clientXToTime(e.clientX);
      editor.seek(t);
      dragHud = { x: e.clientX, y: e.clientY - 34, text: formatTimecodeMs(t) };
      return;
    }

    if (activeDrag.kind === "bgm-volume") {
      const dy = activeDrag.startY - e.clientY;
      if (!activeDrag.moved) {
        if (Math.abs(dy) < 3) return;
        activeDrag.moved = true;
        editor.beginContinuousEdit();
      }
      // 120px vertical drag covers full 0% -> 100% range
      const nextVol = Math.max(0, Math.min(1, Math.round((activeDrag.origVolume + dy / 120) * 100) / 100));
      if (nextVol <= 0.001) {
        editor.updateScene(activeDrag.sceneId, { bgmMuted: true, bgmVolume: 0 }, false);
        dragHud = { x: e.clientX, y: e.clientY - 34, text: "BGM: Muted (0%)" };
      } else {
        editor.setSceneBgmVolume(activeDrag.sceneId, nextVol, false);
        dragHud = { x: e.clientX, y: e.clientY - 34, text: `BGM: ${Math.round(nextVol * 100)}%` };
      }
      return;
    }

    const deltaSec = (e.clientX - activeDrag.startX) / editor.pxPerSec;

    if (activeDrag.kind === "scene-edge") {
      const rollNeighbor = !e.shiftKey && Boolean(activeDrag.neighborId);
      if (activeDrag.edge === "left") {
        const minT = rollNeighbor ? activeDrag.origNeighborStart + 0.08 : 0;
        const maxT = activeDrag.origEnd - 0.08;
        const raw = Math.max(minT, Math.min(maxT, activeDrag.origStart + deltaSec));
        const snapped = Math.max(minT, Math.min(maxT, applySnap(raw, activeDrag.sceneId, bypassSnap)));
        editor.updateScene(activeDrag.sceneId, { start: snapped }, false);
        if (rollNeighbor && activeDrag.neighborId) {
          editor.updateScene(activeDrag.neighborId, { end: snapped }, false);
        }
        editor.seek(snapped);
        dragHud = {
          x: e.clientX,
          y: e.clientY - 34,
          text: `${formatTimecodeMs(snapped)} (${(activeDrag.origEnd - snapped).toFixed(3)}s)`
        };
      } else {
        const minT = activeDrag.origStart + 0.08;
        const maxT = rollNeighbor ? activeDrag.origNeighborEnd - 0.08 : editor.duration + 30;
        const raw = Math.max(minT, Math.min(maxT, activeDrag.origEnd + deltaSec));
        const snapped = Math.max(minT, Math.min(maxT, applySnap(raw, activeDrag.sceneId, bypassSnap)));
        editor.updateScene(activeDrag.sceneId, { end: snapped }, false);
        if (rollNeighbor && activeDrag.neighborId) {
          editor.updateScene(activeDrag.neighborId, { start: snapped }, false);
        }
        editor.seek(snapped);
        dragHud = {
          x: e.clientX,
          y: e.clientY - 34,
          text: `${formatTimecodeMs(snapped)} (${(snapped - activeDrag.origStart).toFixed(3)}s)`
        };
      }
      return;
    }

    if (activeDrag.kind === "scene-move") {
      if (!activeDrag.moved) {
        if (Math.abs(e.clientX - activeDrag.startX) < 4) return;
        activeDrag.moved = true;
        editor.beginContinuousEdit();
      }
      const dur = activeDrag.origEnd - activeDrag.origStart;
      const rawStart = Math.max(0, activeDrag.origStart + deltaSec);
      const snapped = applySnap(rawStart, activeDrag.sceneId, bypassSnap);
      editor.updateScene(activeDrag.sceneId, { start: snapped, end: roundMs(snapped + dur) }, false);
      dragHud = {
        x: e.clientX,
        y: e.clientY - 34,
        text: `${formatTimecodeMs(snapped)} → ${formatTimecodeMs(snapped + dur)}`
      };
      return;
    }

    if (activeDrag.kind === "caption-edge") {
      if (activeDrag.edge === "left") {
        const raw = Math.max(0, Math.min(activeDrag.origEnd - 0.06, activeDrag.origStart + deltaSec));
        const snapped = applySnap(raw, activeDrag.capId, bypassSnap);
        editor.updateCaption(activeDrag.capId, { start: snapped }, false);
        editor.seek(snapped);
        dragHud = { x: e.clientX, y: e.clientY - 34, text: `Cap In: ${formatTimecodeMs(snapped)}` };
      } else {
        const raw = Math.max(activeDrag.origStart + 0.06, activeDrag.origEnd + deltaSec);
        const snapped = applySnap(raw, activeDrag.capId, bypassSnap);
        editor.updateCaption(activeDrag.capId, { end: snapped }, false);
        editor.seek(snapped);
        dragHud = { x: e.clientX, y: e.clientY - 34, text: `Cap Out: ${formatTimecodeMs(snapped)}` };
      }
      return;
    }

    if (activeDrag.kind === "caption-move") {
      if (!activeDrag.moved) {
        if (Math.abs(e.clientX - activeDrag.startX) < 4) return;
        activeDrag.moved = true;
        editor.beginContinuousEdit();
      }
      const dur = activeDrag.origEnd - activeDrag.origStart;
      const rawStart = Math.max(0, activeDrag.origStart + deltaSec);
      const snapped = applySnap(rawStart, activeDrag.capId, bypassSnap);
      editor.updateCaption(activeDrag.capId, { start: snapped, end: roundMs(snapped + dur) }, false);
      dragHud = {
        x: e.clientX,
        y: e.clientY - 34,
        text: `${formatTimecodeMs(snapped)} → ${formatTimecodeMs(snapped + dur)}`
      };
    }
  }

  function onGlobalPointerUp() {
    activeDrag = null;
    dragHud = null;
    window.removeEventListener("pointermove", onGlobalPointerMove);
    window.removeEventListener("pointerup", onGlobalPointerUp);
  }

  function handleSceneDrop(e: DragEvent, scene: SceneItem) {
    e.preventDefault();
    e.stopPropagation();
    dropTargetSceneId = null;
    const internalMedia = e.dataTransfer?.getData("application/x-vidstudio-media");
    if (internalMedia) {
      editor.assignMediaToScene(scene.id, internalMedia);
      editor.selectScene(scene.id);
      return;
    }
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      editor.saveDroppedVisual(files[0], scene.id);
      editor.selectScene(scene.id);
    }
  }

  function sceneColorClass(scene: SceneItem, selected: boolean): string {
    const ring = selected ? "ring-2 ring-[#f0be2e] z-10" : "ring-1 ring-[#ededed]/[0.12] hover:ring-[#ededed]/[0.28]";
    if (scene.type === "brand-outro") return `bg-purple-950/75 border-purple-400/35 ${ring}`;
    if (scene.type === "pinned-photo") return `bg-rose-950/75 border-rose-400/35 ${ring}`;
    if (scene.type === "document-highlight" || scene.type === "dossier-card" || scene.type === "board-intro") {
      return `bg-amber-950/65 border-amber-400/35 ${ring}`;
    }
    if (scene.type !== "media-slot") return `bg-emerald-950/70 border-emerald-400/35 ${ring}`;
    if (!scene.mediaFile) return `bg-[#19191b] border-dashed border-[#ededed]/[0.2] ${ring}`;
    if (isVideoFilename(scene.mediaFile)) return `bg-sky-950/80 border-sky-400/35 ${ring}`;
    return `bg-indigo-950/80 border-indigo-400/35 ${ring}`;
  }

  const CARD_TYPES: Array<{ type: SceneType; label: string }> = [
    { type: "media-slot", label: "Media Slot (Image / Video)" },
    { type: "pinned-photo", label: "Evidence Polaroid" },
    { type: "document-highlight", label: "Document Highlight" },
    { type: "dossier-card", label: "Dossier Card" },
    { type: "hook-title", label: "Hook Title Card" },
    { type: "quote-card", label: "Quote Card" },
    { type: "stat-callout", label: "Stat Callout" },
    { type: "brand-outro", label: "Brand Outro" }
  ];
</script>

<div class="flex flex-col h-full bg-[#0f0f10] select-none overflow-hidden">
  <!-- Timeline Toolbar -->
  <div class="h-9 flex items-center justify-between px-3 bg-[#141415] border-b border-[#ededed]/[0.08] text-xs shrink-0">
    <!-- Left Edit Tools -->
    <div class="flex items-center gap-1.5">
      <button
        class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
        onclick={() => editor.splitSceneAt(editor.currentTime)}
        title="Split scene at playhead (S)"
      >
        <Scissors class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
        <span>Split</span>
      </button>

      <button
        class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer disabled:opacity-35"
        disabled={!editor.selectedSceneId}
        onclick={() => editor.selectedSceneId && editor.mergeSceneWithNext(editor.selectedSceneId)}
        title="Merge selected scene with next (M)"
      >
        <Merge class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
        <span>Merge</span>
      </button>

      <!-- Add Scene dropdown -->
      <div class="relative">
        <button
          bind:this={addBtnEl}
          class="h-7 px-2 rounded-md border text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer {showAddMenu
            ? 'bg-[#232325] border-[#f0be2e]/50'
            : 'bg-[#19191b] hover:bg-[#232325] border-[#ededed]/[0.08]'}"
          onclick={toggleAddMenu}
          title={`Add scene next (Press A to quick-add ${editor.lastAddedSceneType})`}
        >
          <Plus class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
          <span>Add scene</span>
        </button>
      </div>

      <button
        class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
        onclick={() => editor.addCaptionAt(editor.currentTime)}
        title="Add caption beat at playhead"
      >
        <Type class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
        <span>Caption</span>
      </button>

      {#if editor.episode?.activeAudioPath}
        <button
          class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[#a1a1a6] hover:text-[#ededed] flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors duration-150"
          disabled={editor.fillingRandomVideos}
          onclick={() => editor.pickAndFillRandomVideos()}
          title="Fill timeline with random videos from a folder"
        >
          <Shuffle class="w-3.5 h-3.5 text-[#85858b]" strokeWidth={1.6} />
          <span>{editor.fillingRandomVideos ? "Filling" : "Random fill"}</span>
        </button>
      {/if}

      {#if editor.selectedScene || editor.selectedCaption}
        <div class="h-4 w-px bg-[#ededed]/[0.08] mx-0.5"></div>
      {/if}

      {#if editor.selectedScene}
        <button
          class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
          onclick={() =>
            editor.selectedScene &&
            editor.updateScene(editor.selectedScene.id, { locked: !editor.selectedScene.locked })}
          title="Lock / Unlock scene"
        >
          {#if editor.selectedScene.locked}
            <Lock class="w-3.5 h-3.5 text-[#f0be2e]" strokeWidth={1.6} />
          {:else}
            <Unlock class="w-3.5 h-3.5" strokeWidth={1.6} />
          {/if}
        </button>
        <button
          class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
          onclick={() => editor.selectedScene && editor.duplicateScene(editor.selectedScene.id)}
          title="Duplicate scene"
        >
          <Copy class="w-3.5 h-3.5" strokeWidth={1.6} />
        </button>
        <button
          class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#e5484d]/15 text-[#a1a1a6] hover:text-[#e5484d] transition-colors duration-150 cursor-pointer"
          onclick={() => editor.selectedScene && editor.deleteScene(editor.selectedScene.id)}
          title="Delete selected scene (Del)"
        >
          <Trash2 class="w-3.5 h-3.5" strokeWidth={1.6} />
        </button>
      {:else if editor.selectedCaption}
        <button
          class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#e5484d]/15 text-[#a1a1a6] hover:text-[#e5484d] transition-colors duration-150 cursor-pointer"
          onclick={() => editor.selectedCaption && editor.deleteCaption(editor.selectedCaption.id)}
          title="Delete selected caption"
        >
          <Trash2 class="w-3.5 h-3.5" strokeWidth={1.6} />
        </button>
      {/if}
    </div>

    <!-- Right: Snap & Millisecond Zoom Controls -->
    <div class="flex items-center gap-1.5">
      <button
        class="h-7 px-2 rounded-md flex items-center gap-1.5 cursor-pointer border transition-colors duration-150 {editor.snapEnabled
          ? 'bg-[#232325] text-[#ededed] border-[#f0be2e]/45'
          : 'bg-transparent text-[#85858b] border-transparent hover:bg-[#19191b] hover:text-[#ededed]'}"
        onclick={() => (editor.snapEnabled = !editor.snapEnabled)}
        title="Magnetic snapping (N) · Hold Alt while dragging to bypass"
      >
        <Magnet class="w-3.5 h-3.5 {editor.snapEnabled ? 'text-[#f0be2e]' : ''}" strokeWidth={1.6} />
        <span>Snap</span>
      </button>

      <div class="h-4 w-px bg-[#ededed]/[0.08] mx-0.5"></div>

      <button
        class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
        onclick={fitToView}
        title="Fit episode in view"
      >
        <Maximize2 class="w-3.5 h-3.5" strokeWidth={1.6} />
      </button>

      <button
        class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
        onclick={() => zoomAroundPlayhead(editor.pxPerSec / 1.4)}
        title="Zoom out (-)"
      >
        <ZoomOut class="w-3.5 h-3.5" strokeWidth={1.6} />
      </button>

      <input
        type="range"
        min="12"
        max="1200"
        step="2"
        value={editor.pxPerSec}
        oninput={(e) => zoomAroundPlayhead(Number((e.currentTarget as HTMLInputElement).value))}
        class="w-24 cursor-pointer"
        title="Timeline zoom (Ctrl+Wheel)"
      />

      <button
        class="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#232325] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
        onclick={() => zoomAroundPlayhead(editor.pxPerSec * 1.4)}
        title="Zoom in (+)"
      >
        <ZoomIn class="w-3.5 h-3.5" strokeWidth={1.6} />
      </button>

      <button
        class="h-7 px-2 rounded-md bg-[#19191b] hover:bg-[#232325] border border-[#ededed]/[0.08] text-[11px] mono-num text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
        onclick={() => zoomAroundPlayhead(editor.pxPerSec >= 600 ? 90 : 800)}
        title="Toggle millisecond micro-zoom (800 px/s)"
      >
        {editor.pxPerSec}px/s
      </button>
    </div>
  </div>

  <!-- Main Track Area (Fixed Track Headers Left + Scrollable Timeline Right) -->
  <div class="flex flex-1 min-h-0 overflow-hidden relative">
    <!-- Left Track Headers -->
    <div
      class="shrink-0 bg-[#141415] border-r border-[#ededed]/[0.08] flex flex-col text-xs text-[#a1a1a6]"
      style:width={`${HEADER_WIDTH}px`}
    >
      <div
        class="flex items-center px-3 border-b border-[#ededed]/[0.08] text-[11px] text-[#85858b] mono-num"
        style:height={`${RULER_HEIGHT}px`}
      >
        Time (ms)
      </div>
      <div class="h-[68px] flex items-center gap-2 px-3 border-b border-[#ededed]/[0.08] text-[#ededed]">
        <Film class="w-3.5 h-3.5 text-[#85858b] shrink-0" strokeWidth={1.6} />
        <span class="truncate">Visuals</span>
      </div>
      <div class="h-[44px] flex items-center justify-between gap-1 px-3 border-b border-[#ededed]/[0.08] text-[#ededed]">
        <div class="flex items-center gap-2 min-w-0">
          <Type class="w-3.5 h-3.5 shrink-0 {editor.storyboard?.settings.enableCaptions !== false ? 'text-[#85858b]' : 'text-[#ededed]/20'}" strokeWidth={1.6} />
          <span class="truncate {editor.storyboard?.settings.enableCaptions !== false ? '' : 'text-[#85858b] line-through'}">Captions</span>
        </div>
        {#if editor.storyboard}
          <button
            type="button"
            class="w-6 h-6 flex items-center justify-center rounded hover:bg-[#232325] transition-colors duration-150 cursor-pointer shrink-0 {editor.storyboard.settings.enableCaptions
              ? 'text-[#a1a1a6] hover:text-[#ededed]'
              : 'text-[#f0be2e]'}"
            onclick={() =>
              editor.storyboard &&
              editor.updateSettings({ enableCaptions: !editor.storyboard.settings.enableCaptions })}
            title={editor.storyboard.settings.enableCaptions
              ? "Captions visible (click to hide)"
              : "Captions hidden (click to show)"}
          >
            {#if editor.storyboard.settings.enableCaptions}
              <Eye class="w-3.5 h-3.5" strokeWidth={1.6} />
            {:else}
              <EyeOff class="w-3.5 h-3.5" strokeWidth={1.6} />
            {/if}
          </button>
        {/if}
      </div>
      <div class="h-[56px] flex items-center gap-2 px-3 border-b border-[#ededed]/[0.08] text-[#ededed]">
        <span class="w-2 h-2 rounded-full bg-sky-400 shrink-0 ml-0.5 mr-1"></span>
        <span class="truncate">Voiceover</span>
      </div>
      <div class="h-[40px] flex items-center justify-between gap-1 px-3 text-[#ededed]">
        <div class="flex items-center gap-2 min-w-0">
          <Music class="w-3.5 h-3.5 shrink-0 {editor.storyboard?.settings.enableBgm ? 'text-[#85858b]' : 'text-[#ededed]/20'}" strokeWidth={1.6} />
          <span class="truncate {editor.storyboard?.settings.enableBgm ? '' : 'text-[#85858b] line-through'}">Music &amp; SFX</span>
        </div>
        {#if editor.storyboard}
          <button
            type="button"
            class="w-6 h-6 flex items-center justify-center rounded hover:bg-[#232325] transition-colors duration-150 cursor-pointer shrink-0 {editor.storyboard.settings.enableBgm
              ? 'text-[#a1a1a6] hover:text-[#ededed]'
              : 'text-[#e5484d]'}"
            onclick={() =>
              editor.storyboard &&
              editor.updateSettings({ enableBgm: !editor.storyboard.settings.enableBgm })}
            title={editor.storyboard.settings.enableBgm
              ? "BGM enabled (click to mute)"
              : "BGM muted (click to enable)"}
          >
            {#if editor.storyboard.settings.enableBgm}
              <Volume2 class="w-3.5 h-3.5" strokeWidth={1.6} />
            {:else}
              <VolumeX class="w-3.5 h-3.5" strokeWidth={1.6} />
            {/if}
          </button>
        {/if}
      </div>
    </div>

    <!-- Scrollable Track Lanes -->
    <div
      bind:this={scrollEl}
      class="flex-1 min-w-0 overflow-x-auto overflow-y-hidden relative bg-[#0f0f10]"
      onscroll={handleScroll}
      onwheel={handleTimelineWheel}
    >
      <div class="relative" style:width={`${totalWidth}px`} style:height="236px">
        <!-- Sticky Viewport Ruler Canvas -->
        <div
          class="sticky left-0 top-0 z-30 border-b border-[#ededed]/[0.08] cursor-ew-resize"
          style:width={`${viewportWidth}px`}
          style:height={`${RULER_HEIGHT}px`}
          onpointerdown={startScrub}
          role="slider"
          aria-label="Timeline scrubber"
          aria-valuemin={0}
          aria-valuemax={editor.duration}
          aria-valuenow={editor.currentTime}
          tabindex="0"
        >
          <canvas bind:this={rulerCanvas} class="block w-full h-full"></canvas>
        </div>

        <!-- Track 1: Visual Scenes (68px) -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="relative h-[68px] border-b border-[#ededed]/[0.08] bg-[#141415]/60"
          onpointerdown={startScrub}
        >
          {#if editor.storyboard && editor.storyboard.scenes.length === 0}
            <div class="sticky left-0 h-full flex items-center px-4 pointer-events-none" style:width={`${viewportWidth}px`}>
              <div class="px-3 py-1.5 rounded-lg border border-dashed border-[#ededed]/[0.14] bg-[#141415] text-xs text-[#a1a1a6] flex items-center gap-2 pointer-events-auto">
                <span>Blank timeline — import media or SRT on the left, or</span>
                <button
                  type="button"
                  class="h-6 px-2 rounded bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.12] text-[#ededed] text-[11px] font-medium cursor-pointer transition-colors duration-150"
                  onpointerdown={(e) => e.stopPropagation()}
                  onclick={() => editor.addSceneNext()}
                  title="Add first scene (A)"
                >
                  Add first scene
                </button>
              </div>
            </div>
          {/if}
          {#if editor.storyboard}
            {#each editor.storyboard.scenes as scene (scene.id)}
              {@const left = timeToPx(scene.start)}
              {@const width = Math.max(16, timeToPx(scene.end - scene.start))}
              {@const selected = editor.selectedSceneId === scene.id}
              {@const isDrop = dropTargetSceneId === scene.id}
              {@const visualUrl =
                scene.mediaFile && !isVideoFilename(scene.mediaFile)
                  ? editor.fileUrl(editor.resolveVisualPath(scene.mediaFile))
                  : ""}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                class="absolute top-1.5 bottom-1.5 rounded-md border overflow-hidden flex flex-col justify-between transition-colors duration-150 cursor-pointer group {sceneColorClass(
                  scene,
                  selected
                )} {isDrop ? 'ring-2 ring-[#4cc38a] brightness-125' : ''}"
                style:left={`${left}px`}
                style:width={`${width}px`}
                onpointerdown={(e) => startSceneMoveDrag(e, scene)}
                ondblclick={() => {
                  editor.selectScene(scene.id);
                  editor.seek(scene.start);
                }}
                ondragover={(e) => {
                  e.preventDefault();
                  dropTargetSceneId = scene.id;
                }}
                ondragleave={() => {
                  if (dropTargetSceneId === scene.id) dropTargetSceneId = null;
                }}
                ondrop={(e) => handleSceneDrop(e, scene)}
              >
                {#if visualUrl && width > 42}
                  <img
                    src={visualUrl}
                    alt=""
                    class="absolute inset-0 w-full h-full object-cover opacity-30 pointer-events-none"
                    draggable="false"
                  />
                {/if}

                <!-- Incoming Transition Overlap Zone -->
                {#if scene.transition && scene.transition !== "none"}
                  {@const trDur = Math.min(scene.transitionDuration ?? 0.35, (scene.end - scene.start) * 0.85)}
                  {@const trW = Math.min(width, Math.max(8, timeToPx(trDur)))}
                  <div
                    class="absolute left-0 top-0 bottom-0 bg-[#f0be2e]/18 border-r border-[#f0be2e]/45 pointer-events-none z-[5]"
                    style:width={`${trW}px`}
                    title={`Transition in: ${scene.transition} (${trDur.toFixed(2)}s)`}
                  ></div>
                {/if}

                <!-- Top Row: Media name + Lock -->
                <div class="relative z-10 flex items-center justify-between px-2 pt-1 text-[11px] gap-1">
                  <div class="flex items-center gap-1 min-w-0">
                    {#if scene.mediaFile}
                      {#if isVideoFilename(scene.mediaFile)}
                        <Film class="w-3 h-3 text-sky-300 shrink-0" strokeWidth={1.6} />
                      {:else}
                        <ImageIcon class="w-3 h-3 text-indigo-300 shrink-0" strokeWidth={1.6} />
                      {/if}
                    {/if}
                    <span class="font-medium text-[#ededed] truncate">
                      {scene.mediaFile || scene.type}
                    </span>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    {#if scene.bgmMuted}
                      <span
                        class="px-1 rounded bg-rose-500/25 border border-rose-400/35 text-[10px] text-rose-200 flex items-center"
                        title="BGM muted on this scene"
                      >
                        <VolumeX class="w-2.5 h-2.5" />
                      </span>
                    {:else if typeof scene.bgmVolume === "number"}
                      <span
                        class="px-1 rounded bg-purple-500/25 border border-purple-400/35 text-[10px] mono-num text-purple-200"
                        title={`Custom scene BGM volume: ${Math.round(scene.bgmVolume * 100)}%`}
                      >
                        {Math.round(scene.bgmVolume * 100)}%
                      </span>
                    {/if}
                    {#if scene.locked}
                      <Lock class="w-3 h-3 text-[#f0be2e] shrink-0" strokeWidth={1.6} />
                    {/if}
                  </div>
                </div>

                <!-- Bottom Row: Label + Duration -->
                <div class="relative z-10 flex items-center justify-between px-2 pb-1 text-[11px] gap-1">
                  <span class="rtl-input text-[#a1a1a6] truncate">{scene.label || scene.id}</span>
                  {#if width > 56}
                    <span class="mono-num text-[10px] text-[#a1a1a6] shrink-0">
                      {(scene.end - scene.start).toFixed(2)}s
                    </span>
                  {/if}
                </div>

                <!-- Trim Handles -->
                {#if !scene.locked}
                  <div
                    class="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#f0be2e]/70 z-20 transition-colors duration-150"
                    onpointerdown={(e) => startSceneEdgeDrag(e, scene, "left")}
                    title="Drag to trim start (Shift = free, Alt = no snap)"
                  ></div>
                  <div
                    class="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#f0be2e]/70 z-20 transition-colors duration-150"
                    onpointerdown={(e) => startSceneEdgeDrag(e, scene, "right")}
                    title="Drag to trim end (Shift = free, Alt = no snap)"
                  ></div>
                {/if}
              </div>
            {/each}
            <!-- Seam Transition Diamond Badges -->
            {#each editor.storyboard.scenes as scene (scene.id + "-tr")}
              {#if scene.transition && scene.transition !== "none"}
                {@const seamX = timeToPx(scene.start)}
                {@const trDur = scene.transitionDuration ?? 0.35}
                <button
                  class="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rotate-45 rounded-[2px] bg-[#f0be2e] hover:bg-[#f5cd54] border border-[#0f0f10] z-30 cursor-pointer flex items-center justify-center"
                  style:left={`${seamX}px`}
                  onpointerdown={(e) => e.stopPropagation()}
                  onclick={(e) => {
                    e.stopPropagation();
                    editor.selectScene(scene.id);
                    editor.seek(scene.start);
                  }}
                  title={`Transition: ${scene.transition} (${trDur.toFixed(2)}s)`}
                ></button>
              {/if}
            {/each}
          {/if}
        </div>

        <!-- Track 2: Captions (SRT) (44px) -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="relative h-[44px] border-b border-[#ededed]/[0.08] bg-[#141415]/40 {editor.storyboard?.settings.enableCaptions === false ? 'opacity-40' : ''}"
          onpointerdown={startScrub}
        >
          {#if editor.storyboard}
            {#each editor.storyboard.captions as cap (cap.id)}
              {@const left = timeToPx(cap.start)}
              {@const width = Math.max(12, timeToPx(cap.end - cap.start))}
              {@const selected = editor.selectedCaptionId === cap.id}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                class="absolute top-1.5 bottom-1.5 rounded bg-emerald-950/75 border border-emerald-500/35 px-2 flex items-center overflow-hidden cursor-pointer {selected
                  ? 'ring-2 ring-[#f0be2e] bg-emerald-900/80 z-10'
                  : 'hover:border-emerald-400/70'}"
                style:left={`${left}px`}
                style:width={`${width}px`}
                onpointerdown={(e) => startCaptionMoveDrag(e, cap)}
                ondblclick={() => {
                  editor.selectCaption(cap.id);
                  editor.seek(cap.start);
                }}
              >
                <span class="rtl-input text-[11px] text-emerald-100 truncate w-full text-right">
                  {cap.text}
                </span>
                <div
                  class="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-[#f0be2e]/70 z-20"
                  onpointerdown={(e) => startCaptionEdgeDrag(e, cap, "left")}
                ></div>
                <div
                  class="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-[#f0be2e]/70 z-20"
                  onpointerdown={(e) => startCaptionEdgeDrag(e, cap, "right")}
                ></div>
              </div>
            {/each}
          {/if}
        </div>

        <!-- Track 3: High-Res Voiceover Waveform (56px) -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="sticky left-0 h-[56px] border-b border-[#ededed]/[0.08] bg-[#0f0f10] cursor-pointer"
          style:width={`${viewportWidth}px`}
          onpointerdown={startScrub}
        >
          <canvas bind:this={waveCanvas} class="block w-full h-full"></canvas>
        </div>

        <!-- Track 4: Per-Scene BGM Envelope & SFX (40px) -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="relative h-[40px] bg-[#141415]/40 {editor.storyboard?.settings.enableBgm === false ? 'opacity-45' : ''}"
          onpointerdown={startScrub}
        >
          {#if editor.storyboard?.settings.enableBgm && editor.storyboard.settings.bgmFile}
            {@const globalBgmVol = editor.storyboard.settings.bgmVolume ?? DEFAULT_BGM_VOLUME}
            {#if editor.storyboard.scenes.length > 0}
              <div
                class="absolute top-1 bottom-1 left-0 rounded bg-purple-950/25 border border-purple-500/15 pointer-events-none"
                style:width={`${timeToPx(editor.duration)}px`}
              ></div>
              {#each editor.storyboard.scenes as scene (scene.id + "-bgm")}
                {@const left = timeToPx(scene.start)}
                {@const width = Math.max(12, timeToPx(scene.end - scene.start))}
                {@const effVol = resolveSceneBgmVolume(scene, globalBgmVol)}
                {@const pct = Math.round(effVol * 100)}
                {@const isMuted = Boolean(scene.bgmMuted) || effVol <= 0.001}
                {@const isCustom = !isMuted && typeof scene.bgmVolume === "number"}
                {@const selected = editor.selectedSceneId === scene.id}
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                  class="absolute top-1 bottom-1 rounded overflow-hidden border cursor-ns-resize transition-colors duration-150 group {isMuted
                    ? 'bg-rose-950/55 border-rose-500/40'
                    : isCustom
                      ? 'bg-purple-950/65 border-purple-400/55'
                      : 'bg-purple-950/45 border-purple-500/25'} {selected
                    ? 'ring-1 ring-[#f0be2e] z-10'
                    : 'hover:border-purple-300/60'}"
                  style:left={`${left}px`}
                  style:width={`${width}px`}
                  onpointerdown={(e) => startBgmVolumeDrag(e, scene)}
                  ondblclick={(e) => {
                    e.stopPropagation();
                    if (e.shiftKey) editor.resetSceneBgm(scene.id);
                    else editor.toggleSceneBgmMute(scene.id);
                  }}
                  title={isMuted
                    ? `BGM muted (${scene.id}) — drag up/down for volume, double-click to unmute`
                    : `BGM ${pct}%${isCustom ? " (custom)" : " (global)"} — drag up/down to adjust, double-click to mute`}
                >
                  {#if !isMuted}
                    <div
                      class="absolute left-0 right-0 bottom-0 pointer-events-none {isCustom
                        ? 'bg-purple-500/45 border-t border-purple-300/60'
                        : 'bg-purple-600/30 border-t border-purple-400/40'}"
                      style:height={`${Math.max(8, Math.min(100, pct))}%`}
                    ></div>
                  {:else}
                    <div
                      class="absolute inset-0 pointer-events-none opacity-25"
                      style="background-image: repeating-linear-gradient(-45deg, rgba(229,72,77,0.6) 0 3px, transparent 3px 8px);"
                    ></div>
                  {/if}

                  <div class="relative z-10 h-full px-1.5 flex items-center justify-between gap-1 text-[11px]">
                    {#if width >= 34}
                      <button
                        type="button"
                        class="p-0.5 rounded cursor-pointer shrink-0 transition-colors duration-150 {isMuted
                          ? 'bg-rose-500/30 text-rose-200 hover:bg-rose-500/50'
                          : 'text-purple-200/80 hover:bg-black/35 hover:text-white'}"
                        onpointerdown={(e) => e.stopPropagation()}
                        onclick={(e) => {
                          e.stopPropagation();
                          editor.selectScene(scene.id);
                          editor.toggleSceneBgmMute(scene.id);
                        }}
                        title={isMuted ? "Unmute BGM on this scene" : "Mute BGM on this scene"}
                      >
                        {#if isMuted}
                          <VolumeX class="w-3 h-3" strokeWidth={1.6} />
                        {:else}
                          <Volume2 class="w-3 h-3" strokeWidth={1.6} />
                        {/if}
                      </button>
                    {/if}
                    {#if width >= 54}
                      <span
                        class="mono-num truncate font-medium pointer-events-none {isMuted
                          ? 'text-rose-200'
                          : 'text-purple-100'}"
                      >
                        {isMuted ? "Muted" : `${pct}%`}
                      </span>
                    {/if}
                    {#if width >= 130 && !isMuted}
                      <span class="text-[10px] text-purple-200/70 truncate pointer-events-none">
                        {hasSceneBgmOverride(scene) ? "Custom" : editor.storyboard.settings.bgmFile}
                      </span>
                    {/if}
                  </div>
                </div>
              {/each}
            {:else}
              <div
                class="absolute top-1 bottom-1 left-0 rounded bg-purple-950/70 border border-purple-500/35 px-2 flex items-center text-[11px] text-purple-200 truncate"
                style:width={`${timeToPx(editor.duration)}px`}
              >
                BGM: {editor.storyboard.settings.bgmFile} ({Math.round(globalBgmVol * 100)}%)
              </div>
            {/if}
          {/if}
          {#if editor.storyboard?.settings.enableSfx}
            {#each editor.storyboard.scenes as scene}
              {#if (scene.sfx || "auto") !== "none" && scene.start > 0.01 && editor.resolveSfxPath(scene.sfx || "auto")}
                <div
                  class="absolute top-1 bottom-1 w-1 rounded-full bg-[#f0be2e] pointer-events-none z-20"
                  style:left={`${timeToPx(scene.start)}px`}
                  title={`SFX (${scene.sfx || "auto"}) @ ${formatTimecodeMs(scene.start)}`}
                ></div>
              {/if}
            {/each}
          {/if}
        </div>

        <!-- Vertical Playhead Line across all tracks -->
        <div
          class="absolute top-0 bottom-0 w-[1.5px] bg-[#f0be2e] pointer-events-none z-40"
          style:left={`${timeToPx(editor.currentTime)}px`}
        ></div>
      </div>
    </div>
  </div>

  <!-- Floating Add Scene Menu -->
  {#if showAddMenu}
    <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
    <div
      class="fixed inset-0 z-[9990]"
      onclick={() => (showAddMenu = false)}
    ></div>
    <div
      class="fixed z-[9999] w-60 bg-[#19191b] border border-[#ededed]/[0.12] rounded-xl shadow-[0_12px_32px_rgba(0,0,0,0.55)] p-1"
      style:left={`${addMenuPos.left}px`}
      style:bottom={`${addMenuPos.bottom}px`}
      role="menu"
      tabindex="-1"
    >
      <div class="px-2.5 py-1.5 text-[11px] text-[#85858b] border-b border-[#ededed]/[0.08] mb-1 flex items-center justify-between gap-2">
        <span class="mono-num">Append at {formatTimecodeMs(editor.nextSceneStart)}</span>
        <kbd class="kbd-cap">A</kbd>
      </div>
      {#each CARD_TYPES as ct}
        {@const isLast = editor.lastAddedSceneType === ct.type}
        <button
          class="w-full h-8 text-left px-2.5 rounded-lg text-xs hover:bg-[#232325] cursor-pointer transition-colors duration-150 flex items-center justify-between gap-2 {isLast
            ? 'text-[#ededed] bg-[#232325]/80 font-medium'
            : 'text-[#a1a1a6] hover:text-[#ededed]'}"
          onclick={() => {
            editor.addSceneNext(ct.type);
            showAddMenu = false;
          }}
        >
          <span class="truncate">{ct.label}</span>
          {#if isLast}
            <kbd class="kbd-cap shrink-0">A</kbd>
          {/if}
        </button>
      {/each}
    </div>
  {/if}

  <!-- Floating Millisecond Precision HUD while dragging -->
  {#if dragHud}
    <div
      class="fixed z-50 px-2 py-1 rounded-md bg-[#19191b] border border-[#f0be2e]/50 text-[#ededed] text-[11px] mono-num shadow-[0_8px_24px_rgba(0,0,0,0.5)] pointer-events-none"
      style:left={`${dragHud.x + 12}px`}
      style:top={`${dragHud.y}px`}
    >
      {dragHud.text}
    </div>
  {/if}
</div>
