<script lang="ts">
  import { ArrowUpCircle, Download, ExternalLink, Sparkles, X } from "lucide-svelte";
  import { api } from "../api";
  import { editor } from "../editor.svelte";

  let info = $derived(editor.updateInfo);

  function close() {
    editor.updateModalOpen = false;
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!editor.updateModalOpen) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  }

  function formatDate(iso: string | null | undefined): string {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric"
      });
    } catch {
      return "";
    }
  }

  function packageLabel(kind: string): string {
    switch (kind) {
      case "appimage":
        return ".AppImage (Linux)";
      case "deb":
        return ".deb (Debian / Ubuntu)";
      case "rpm":
        return ".rpm (Fedora / RHEL)";
      case "exe":
        return ".exe Installer (Windows)";
      case "dmg":
        return ".dmg (macOS)";
      default:
        return "GitHub Release";
    }
  }

  async function openUrl(url: string | null | undefined) {
    if (!url) return;
    try {
      await api.openExternalUrl(url);
    } catch (e) {
      editor.errorMessage = `Could not open update link: ${e}`;
    }
  }
</script>

<svelte:window onkeydown={onKeyDown} />

{#if editor.updateModalOpen && info && info.status === "available"}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget) close();
    }}
  >
    <div class="w-full max-w-lg bg-[#141720] border border-white/14 rounded-2xl shadow-2xl overflow-hidden">
      <!-- Header -->
      <div class="px-6 py-4 border-b border-white/8 bg-[#10131a] flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
            <ArrowUpCircle class="w-5 h-5" />
          </div>
          <div class="min-w-0">
            <h2 class="text-sm font-bold text-white truncate">
              {info.releaseName || `Itar v${info.latestVersion} Available`}
            </h2>
            <div class="flex items-center gap-2 text-[11px] text-zinc-400">
              <span class="mono-num">v{info.currentVersion}</span>
              <span class="text-amber-400">→</span>
              <span class="mono-num text-amber-300 font-semibold">v{info.latestVersion}</span>
              {#if formatDate(info.publishedAt)}
                <span class="text-zinc-600">·</span>
                <span>{formatDate(info.publishedAt)}</span>
              {/if}
            </div>
          </div>
        </div>
        <button
          type="button"
          class="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/8 transition cursor-pointer"
          onclick={close}
          title="Close (Esc)"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Body -->
      <div class="p-6 space-y-4">
        <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0d0f15] border border-white/8 text-xs">
          <span class="text-zinc-400 flex items-center gap-1.5">
            <Sparkles class="w-3.5 h-3.5 text-amber-300" />
            <span>Matched package</span>
          </span>
          <span class="text-zinc-200 font-medium mono-num truncate max-w-[260px]" title={info.assetName || ""}>
            {info.assetName || packageLabel(info.packageKind)}
          </span>
        </div>

        {#if info.releaseNotes}
          <div class="space-y-1.5">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              What’s New
            </div>
            <div class="max-h-56 overflow-y-auto rounded-xl bg-[#0d0f15] border border-white/10 p-3.5 text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
              {info.releaseNotes}
            </div>
          </div>
        {:else}
          <p class="text-xs text-zinc-400 leading-relaxed">
            A newer release of إطار — Itar is available on GitHub Releases. Download the latest installer to upgrade.
          </p>
        {/if}
      </div>

      <!-- Footer -->
      <div class="px-6 py-3.5 bg-[#10131a] border-t border-white/8 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          class="text-[11px] text-zinc-500 hover:text-zinc-300 transition cursor-pointer"
          onclick={() => editor.skipCurrentUpdate()}
        >
          Skip v{info.latestVersion}
        </button>

        <div class="flex items-center gap-2">
          {#if info.releaseUrl}
            <button
              type="button"
              class="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 flex items-center gap-1.5 transition cursor-pointer"
              onclick={() => openUrl(info.releaseUrl)}
            >
              <ExternalLink class="w-3.5 h-3.5" />
              <span>Release Page</span>
            </button>
          {/if}

          <button
            type="button"
            class="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/15 transition cursor-pointer"
            onclick={() => openUrl(info.downloadUrl || info.releaseUrl)}
          >
            <Download class="w-3.5 h-3.5" />
            <span>Download Update</span>
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
