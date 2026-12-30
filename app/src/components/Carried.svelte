<script lang="ts">
  import { FileText } from "@lucide/svelte";

  import { ui } from "../lib/ui.svelte";
</script>

{#if ui.carry}
  {const { label, x, y, ids } = $derived(ui.carry)}
  <div class="carried" style:translate="{x + 12}px {y + 10}px">
    <FileText size={15} /><span>{label}</span>{#if ids.length > 1}<b>{ids.length}</b>{/if}
  </div>
{/if}

<style>
  .carried {
    position: fixed;
    inset: 0 auto auto 0;
    z-index: 40;
    display: flex;
    align-items: center;
    gap: 0.4rem;
    max-width: 16rem;
    padding: 0.35rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--raised);
    box-shadow: var(--shadow);
    pointer-events: none;

    & > :global(svg) {
      flex: none;
    }
    & span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    & b {
      padding: 0 0.4rem;
      border-radius: 99px;
      background: var(--selected);
      font-variant-numeric: tabular-nums;
    }
  }

  :global(:root:has(.carried)) :global(*) {
    cursor: grabbing !important;
  }
</style>
