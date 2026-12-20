<script lang="ts">
  import { AlertCircle, AlertTriangle, ArrowUpCircle, RefreshCw, X } from "lucide-svelte";
  import { editor } from "../../editor.svelte";

  let missingFfmpeg = $derived(
    Boolean(
      editor.dependencies &&
        (!editor.dependencies.ffmpegAvailable || !editor.dependencies.ffprobeAvailable) &&
        !editor.dependencyBannerDismissed
    )
  );
</script>

{#if editor.hasPendingUpdate && !editor.updateBannerDismissed && editor.updateInfo}
  <div class="px-4 py-1.5 bg-[#171d2c] border-b border-amber-400/35 text-zinc-100 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40">
    <div class="flex items-center gap-2 min-w-0">
      <ArrowUpCircle class="w-4 h-4 text-amber-300 shrink-0" />
      <span class="truncate">
        <strong class="text-amber-200">Update available:</strong>
        Itar <span class="mono-num font-semibold text-white">v{editor.updateInfo.latestVersion}</span>
        <span class="text-zinc-400">(current v{editor.updateInfo.currentVersion})</span>
      </span>
    </div>
    <div class="flex items-center gap-2 shrink-0">
      <button
        type="button"
        class="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-[11px] transition cursor-pointer"
        onclick={() => (editor.updateModalOpen = true)}
      >
        What’s New &amp; Update
      </button>
      <button
        type="button"
        class="px-2 py-1 rounded-md bg-white/6 hover:bg-white/12 text-zinc-300 text-[11px] transition cursor-pointer"
        onclick={() => editor.skipCurrentUpdate()}
      >
        Skip
      </button>
      <button
        type="button"
        class="p-0.5 hover:bg-white/10 rounded text-zinc-400 hover:text-white cursor-pointer"
        onclick={() => (editor.updateBannerDismissed = true)}
        title="Remind me later"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
{/if}

{#if missingFfmpeg}
  <div class="px-4 py-1.5 bg-amber-950/90 border-b border-amber-500/40 text-amber-100 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40">
    <div class="flex items-center gap-2 min-w-0">
      <AlertTriangle class="w-4 h-4 text-amber-400 shrink-0" />
      <span>
        <strong>FFmpeg / FFprobe not found.</strong>
        Video previews, waveforms, and MP4 export require FFmpeg. Install via
        <code class="px-1.5 py-0.5 rounded bg-black/40 text-amber-200 mono-num">sudo apt/dnf install ffmpeg</code>
        (Linux) or
        <code class="px-1.5 py-0.5 rounded bg-black/40 text-amber-200 mono-num">winget install Gyan.FFmpeg</code>
        (Windows), then click Re-check.
      </span>
    </div>
    <div class="flex items-center gap-1.5 shrink-0">
      <button
        class="px-2 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
        onclick={() => editor.checkSystemDependencies()}
      >
        <RefreshCw class="w-3 h-3" />
        <span>Re-check</span>
      </button>
      <button
        class="p-0.5 hover:bg-white/10 rounded cursor-pointer text-amber-300"
        onclick={() => (editor.dependencyBannerDismissed = true)}
        title="Dismiss"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
{/if}

{#if editor.errorMessage}
  <div class="px-4 py-1.5 bg-rose-950/90 border-b border-rose-500/40 text-rose-200 text-xs flex items-center justify-between shrink-0 z-40">
    <div class="flex items-center gap-2">
      <AlertCircle class="w-4 h-4 text-rose-400 shrink-0" />
      <span>{editor.errorMessage}</span>
    </div>
    <button
      class="p-0.5 hover:bg-white/10 rounded cursor-pointer"
      onclick={() => (editor.errorMessage = null)}
    >
      <X class="w-3.5 h-3.5" />
    </button>
  </div>
{/if}
