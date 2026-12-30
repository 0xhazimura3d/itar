<script lang="ts">
  import {
    AlertCircle,
    ArrowUpCircle,
    Download,
    ExternalLink,
    Loader2,
    Package,
    RotateCw,
    ShieldCheck,
    X
  } from "lucide-svelte";
  import { api } from "../api";
  import { editor } from "../editor.svelte";

  let info = $derived(editor.updateInfo);
  let busy = $derived(
    editor.updateInstallState === "downloading" ||
      editor.updateInstallState === "installing" ||
      editor.updateInstallState === "restarting"
  );
  let progressPct = $derived(
    editor.updateTotalBytes > 0
      ? Math.min(100, Math.round((editor.updateDownloadedBytes / editor.updateTotalBytes) * 100))
      : 0
  );

  function close() {
    if (busy) return;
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

  function formatMb(bytes: number): string {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
    class="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget) close();
    }}
  >
    <div class="w-full max-w-lg bg-[#19191b] border border-[#ededed]/[0.12] rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] overflow-hidden">
      <!-- Header -->
      <div class="px-6 py-4 border-b border-[#ededed]/[0.08] bg-[#141415] flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-8 h-8 rounded-lg bg-[#19191b] border border-[#ededed]/[0.1] flex items-center justify-center text-[#f0be2e] shrink-0">
            <ArrowUpCircle class="w-4 h-4" strokeWidth={1.6} />
          </div>
          <div class="min-w-0">
            <h2 class="text-sm font-medium text-[#ededed] truncate">
              {info.releaseName || `Itar v${info.latestVersion} available`}
            </h2>
            <div class="flex items-center gap-2 text-[11px] text-[#85858b] mt-0.5">
              <span class="mono-num">v{info.currentVersion}</span>
              <span>→</span>
              <span class="mono-num text-[#ededed] font-medium">v{info.latestVersion}</span>
              {#if formatDate(info.publishedAt)}
                <span>·</span>
                <span>{formatDate(info.publishedAt)}</span>
              {/if}
            </div>
          </div>
        </div>
        <button
          type="button"
          class="w-7 h-7 flex items-center justify-center rounded-md text-[#85858b] hover:text-[#ededed] hover:bg-[#232325] transition-colors duration-150 cursor-pointer disabled:opacity-30"
          disabled={busy}
          onclick={close}
          title="Close (Esc)"
        >
          <X class="w-4 h-4" strokeWidth={1.6} />
        </button>
      </div>

      <!-- Body -->
      <div class="p-6 space-y-4">
        <div class="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-[#141415] border border-[#ededed]/[0.08] text-xs">
          {#if editor.nativeUpdate}
            <span class="text-[#4cc38a] flex items-center gap-1.5">
              <ShieldCheck class="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
              <span>Signed in-app update ready</span>
            </span>
            <span class="text-[#85858b] mono-num text-[11px]">
              {packageLabel(info.packageKind)}
            </span>
          {:else}
            <span class="text-[#a1a1a6] flex items-center gap-1.5">
              <Package class="w-3.5 h-3.5 text-[#85858b] shrink-0" strokeWidth={1.6} />
              <span>Package</span>
            </span>
            <span class="text-[#ededed] font-medium mono-num truncate max-w-[260px]" title={info.assetName || ""}>
              {info.assetName || packageLabel(info.packageKind)}
            </span>
          {/if}
        </div>

        {#if info.releaseNotes}
          <div class="space-y-1.5">
            <div class="text-xs font-medium text-[#a1a1a6]">
              Release notes
            </div>
            <div class="max-h-52 overflow-y-auto rounded-xl bg-[#141415] border border-[#ededed]/[0.08] p-3.5 text-xs text-[#a1a1a6] leading-relaxed whitespace-pre-wrap">
              {info.releaseNotes}
            </div>
          </div>
        {:else}
          <p class="text-xs text-[#a1a1a6] leading-relaxed">
            A newer release of إطار — Itar is available on GitHub Releases.
          </p>
        {/if}

        <!-- Live Download / Install Progress -->
        {#if busy}
          <div class="p-3 rounded-xl bg-[#141415] border border-[#f0be2e]/35 space-y-2">
            <div class="flex items-center justify-between text-xs text-[#ededed]">
              <span class="flex items-center gap-2 font-medium">
                <Loader2 class="w-3.5 h-3.5 text-[#f0be2e] animate-spin" />
                {#if editor.updateInstallState === "downloading"}
                  Downloading signed update
                {:else if editor.updateInstallState === "installing"}
                  Verifying signature and installing
                {:else}
                  Restarting Itar
                {/if}
              </span>
              {#if editor.updateInstallState === "downloading" && editor.updateTotalBytes > 0}
                <span class="mono-num text-[11px] text-[#a1a1a6]">
                  {formatMb(editor.updateDownloadedBytes)} / {formatMb(editor.updateTotalBytes)} ({progressPct}%)
                </span>
              {/if}
            </div>
            <div class="w-full h-1.5 rounded-full bg-[#ededed]/[0.08] overflow-hidden">
              <div
                class="h-full bg-[#f0be2e] transition-[width] duration-150"
                style:width={`${editor.updateInstallState === "downloading" ? Math.max(4, progressPct) : 100}%`}
              ></div>
            </div>
          </div>
        {:else if editor.updateInstallState === "error" && editor.updateInstallError}
          <div class="p-3 rounded-xl bg-[#1f1516] border border-[#e5484d]/30 text-[#ededed] text-xs flex items-start gap-2.5">
            <AlertCircle class="w-4 h-4 text-[#e5484d] shrink-0 mt-0.5" strokeWidth={1.6} />
            <div class="min-w-0 space-y-0.5">
              <div class="font-medium">Update failed</div>
              <div class="text-[11px] text-[#a1a1a6] break-words">{editor.updateInstallError}</div>
            </div>
          </div>
        {/if}
      </div>

      <!-- Footer -->
      <div class="px-6 py-4 bg-[#141415] border-t border-[#ededed]/[0.08] flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          class="text-xs text-[#85858b] hover:text-[#ededed] transition-colors duration-150 cursor-pointer disabled:opacity-30"
          disabled={busy}
          onclick={() => editor.skipCurrentUpdate()}
        >
          Skip v{info.latestVersion}
        </button>

        <div class="flex items-center gap-2">
          {#if info.releaseUrl}
            <button
              type="button"
              class="h-9 px-3 rounded-lg bg-[#232325] hover:bg-[#2b2b2e] border border-[#ededed]/[0.08] text-xs text-[#ededed] flex items-center gap-1.5 transition-colors duration-150 cursor-pointer disabled:opacity-40"
              disabled={busy}
              onclick={() => openUrl(info.releaseUrl)}
            >
              <ExternalLink class="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.6} />
              <span>Release page</span>
            </button>
          {/if}

          {#if editor.nativeUpdate}
            <button
              type="button"
              class="h-9 px-4 rounded-lg bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs flex items-center gap-1.5 transition-colors duration-150 cursor-pointer disabled:opacity-40"
              disabled={busy}
              onclick={() => void editor.installNativeUpdate()}
            >
              <RotateCw class="w-3.5 h-3.5 {busy ? 'animate-spin' : ''}" strokeWidth={1.8} />
              <span>{busy ? "Updating" : "Install & restart"}</span>
            </button>
          {:else}
            <button
              type="button"
              class="h-9 px-4 rounded-lg bg-[#f0be2e] hover:bg-[#f5cd54] text-[#0f0f10] font-semibold text-xs flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
              onclick={() => openUrl(info.downloadUrl || info.releaseUrl)}
            >
              <Download class="w-3.5 h-3.5" strokeWidth={1.8} />
              <span>Download update</span>
            </button>
          {/if}
        </div>
      </div>
    </div>
  </div>
{/if}
