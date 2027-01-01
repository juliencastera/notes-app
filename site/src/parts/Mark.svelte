<script lang="ts">
  /** `night` : en couleurs, sur l'encre. Sinon d'une seule couleur, celle du texte : la couverture remplit les vides. */
  let { night = false }: { night?: boolean } = $props();
</script>

<!-- Le symbole de `brand/`. Le même que sur les notes partagées (page.rs). -->
<svg viewBox="0 0 224 224" width="28" height="28" fill="currentColor" aria-hidden="true">
  {#if night}
    <path d="M24 24V200H112V184L46 118 76 88 112 124V24Z" />
    <path fill="var(--orange)" d="M112 124 176 60 206 90 112 184Z" />
  {:else}
    <path
      fill-rule="evenodd"
      d="M0 0H224V224H0ZM24 24V200H112V184L46 118 76 88 112 124V24ZM112 124 176 60 206 90 112 184Z"
    />
  {/if}
</svg>
