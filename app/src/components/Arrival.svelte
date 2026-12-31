<script lang="ts">
  import { fade, fly } from "svelte/transition";

  import { store } from "../lib/store.svelte";
  import { t } from "../lib/lang";

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
</script>

<!-- Tous les profils, et celui où l'on vient d'arriver : on voit où mènerait le raccourci suivant. -->
<div class="arrival" in:fly={{ y: still ? 0 : -10, duration: 160 }} out:fade={{ duration: still ? 0 : 180 }}>
  <p class="sr-only" role="status">{t(`Profil ${store.profile.title}`, `Profile ${store.profile.title}`)}</p>
  <ol aria-hidden="true">
    {#each store.profiles as { slug, title, color } (slug)}
      <li data-profile={color} class={{ here: slug === store.profile.slug }}><i></i><span>{title}</span></li>
    {/each}
  </ol>
</div>

<style>
  .arrival {
    position: fixed;
    inset: 4.5rem 0 auto;
    z-index: 40;
    display: grid;
    justify-items: center;
    pointer-events: none;
  }

  ol {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.25rem;
    max-width: 80vw;
    padding: 0.35rem;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--raised);
    box-shadow: var(--shadow);
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    max-width: 16rem;
    padding: 0.5rem 0.9rem;
    border-radius: 10px;
    color: var(--muted);
    font-size: 1rem;
    transition:
      background-color 160ms,
      color 160ms;

    &.here {
      color: var(--ink);
      background: var(--wash);
      font-weight: 650;
    }
    & span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  i {
    flex: none;
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 50%;
    background: var(--profile);
  }
</style>
