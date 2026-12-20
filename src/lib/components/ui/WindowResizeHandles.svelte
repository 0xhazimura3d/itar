<script lang="ts">
  import { startWindowResize, windowChrome } from "../../windowChrome.svelte";
</script>

{#if windowChrome.isTauri && !windowChrome.isMaximized}
  <!-- Edges (invisible frameless resize handles for Linux/Windows) -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed top-0 left-2 right-2 h-[3px] cursor-ns-resize z-[60]"
    onmousedown={(e) => startWindowResize("North", e)}
  ></div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed bottom-0 left-2 right-2 h-[4px] cursor-ns-resize z-[60]"
    onmousedown={(e) => startWindowResize("South", e)}
  ></div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed top-2 bottom-2 left-0 w-[4px] cursor-ew-resize z-[60]"
    onmousedown={(e) => startWindowResize("West", e)}
  ></div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed top-2 bottom-2 right-0 w-[4px] cursor-ew-resize z-[60]"
    onmousedown={(e) => startWindowResize("East", e)}
  ></div>

  <!-- Corners -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed top-0 left-0 w-2 h-2 cursor-nwse-resize z-[61]"
    onmousedown={(e) => startWindowResize("NorthWest", e)}
  ></div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed top-0 right-0 w-1.5 h-1.5 cursor-nesw-resize z-[61]"
    onmousedown={(e) => startWindowResize("NorthEast", e)}
  ></div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed bottom-0 left-0 w-2.5 h-2.5 cursor-nesw-resize z-[61]"
    onmousedown={(e) => startWindowResize("SouthWest", e)}
  ></div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed bottom-0 right-0 w-2.5 h-2.5 cursor-nwse-resize z-[61]"
    onmousedown={(e) => startWindowResize("SouthEast", e)}
  ></div>
{/if}
