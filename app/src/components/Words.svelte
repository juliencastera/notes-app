<script lang="ts">
  import { DONE, UNDONE } from "../lib/tokens";
  import { t } from "../lib/lang";

  /** Un passage tel que `inWords` le rend, ses todos en vraies cases. Elles se lisent, elles ne se cochent pas. */
  let { text }: { text: string } = $props();

  const parts = $derived(text.split(/([☐☑])/));
</script>

{#each parts as part, i (i)}{#if part === DONE || part === UNDONE}<input
      type="checkbox"
      tabindex="-1"
      checked={part === DONE}
      aria-label={part === DONE ? t("Fait", "Done") : t("À faire", "To do")}
    />{:else}{part}{/if}{/each}

<style>
  input {
    width: 1rem;
    height: 1rem;
    margin: 0;
    vertical-align: -0.15em;
    pointer-events: none;
  }
</style>
