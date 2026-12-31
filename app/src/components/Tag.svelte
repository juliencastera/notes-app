<script lang="ts">
  import type { Snippet } from "svelte";

  import { tagColors } from "../lib/colors.svelte";

  /** `children` : à la place du nom seul. */
  let { name, children }: { name: string; children?: Snippet } = $props();
</script>

<span class="tag" data-profile={tagColors.of(name)}>{#if children}{@render children()}{:else}#{name}{/if}</span>

<style>
  .tag {
    display: inline-flex;
    align-items: center;
    flex: none;
    max-width: 100%;
    padding-inline: 0.4rem;
    border-radius: 5px;
    background: var(--wash);
    color: var(--ink);
    font-size: min(1em, 0.8125rem);
    white-space: nowrap;
  }
</style>
