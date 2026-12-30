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
  <div class="px-4 py-2 bg-[#19191b] border-b border-[#ededed]/[0.08] text-[#ededed] text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40">
    <div class="flex items-center gap-2 min-w-0">
      <ArrowUpCircle class="w-4 h-4 text-[#f0be2e] shrink-0" strokeWidth={1.6} />
      <span class="truncate">
        <span class="font-medium text-[#ededed]">Update available</span>
        <span class="text-[#85858b] mx-1">·</span>
        <span class="mono-num text-[#ededed]">v{editor.updateInfo.latestVersion}</span>
        <span class="text-[#85858b] ml-1">(current v{editor.updateInfo.currentVersion})</span>
      </span>
    </div>
    <div class="flex items-center gap-2 shrink-0">
      <button
        type="button"
        class="h-7 px-3 rounded-md bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-medium text-xs transition-colors duration-150 cursor-pointer"
        onclick={() => (editor.updateModalOpen = true)}
      >
        Review update
      </button>
      <button
        type="button"
        class="h-7 px-2.5 rounded-md bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-[#a1a1a6] hover:text-[#ededed] text-xs transition-colors duration-150 cursor-pointer"
        onclick={() => editor.skipCurrentUpdate()}
      >
        Skip
      </button>
      <button
        type="button"
        class="w-7 h-7 flex items-center justify-center hover:bg-[#232325] rounded-md text-[#85858b] hover:text-[#ededed] transition-colors duration-150 cursor-pointer"
        onclick={() => (editor.updateBannerDismissed = true)}
        title="Remind me later"
      >
        <X class="w-3.5 h-3.5" strokeWidth={1.6} />
      </button>
    </div>
  </div>
{/if}

{#if missingFfmpeg}
  <div class="px-4 py-2 bg-[#1c1914] border-b border-[#f0be2e]/25 text-[#ededed] text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40">
    <div class="flex items-center gap-2 min-w-0">
      <AlertTriangle class="w-4 h-4 text-[#f0be2e] shrink-0" strokeWidth={1.6} />
      <span class="text-[#a1a1a6]">
        <span class="font-medium text-[#ededed]">FFmpeg not found.</span>
        Video previews, waveforms, and MP4 export require FFmpeg. Install via
        <code class="px-1.5 py-0.5 rounded bg-[#0f0f10] border border-[#ededed]/[0.08] text-[#ededed] mono-num">sudo apt/dnf install ffmpeg</code>
        or
        <code class="px-1.5 py-0.5 rounded bg-[#0f0f10] border border-[#ededed]/[0.08] text-[#ededed] mono-num">winget install Gyan.FFmpeg</code>.
      </span>
    </div>
    <div class="flex items-center gap-2 shrink-0">
      <button
        class="h-7 px-2.5 rounded-md bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.1] text-[#ededed] text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
        onclick={() => editor.checkSystemDependencies()}
      >
        <RefreshCw class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
        <span>Re-check</span>
      </button>
      <button
        class="w-7 h-7 flex items-center justify-center hover:bg-[#232325] rounded-md cursor-pointer text-[#85858b] hover:text-[#ededed] transition-colors duration-150"
        onclick={() => (editor.dependencyBannerDismissed = true)}
        title="Dismiss"
      >
        <X class="w-3.5 h-3.5" strokeWidth={1.6} />
      </button>
    </div>
  </div>
{/if}

{#if editor.errorMessage}
  <div class="px-4 py-2 bg-[#1f1516] border-b border-[#e5484d]/30 text-[#ededed] text-xs flex items-center justify-between gap-2 shrink-0 z-40">
    <div class="flex items-center gap-2 min-w-0">
      <AlertCircle class="w-4 h-4 text-[#e5484d] shrink-0" strokeWidth={1.6} />
      <span class="truncate text-[#ededed]">{editor.errorMessage}</span>
    </div>
    <button
      class="w-7 h-7 flex items-center justify-center hover:bg-[#ededed]/[0.08] rounded-md text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer shrink-0"
      onclick={() => (editor.errorMessage = null)}
      title="Dismiss"
    >
      <X class="w-3.5 h-3.5" strokeWidth={1.6} />
    </button>
  </div>
{/if}
