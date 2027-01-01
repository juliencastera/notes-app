<!-- Une capture, en AVIF et en WebP. `narrow` : celle qui la remplace sur un écran étroit. -->
<script lang="ts">
  import images from "../images.json";

  type Name = keyof typeof images;
  interface Props {
    name: Name;
    alt: string;
    sizes: string;
    narrow?: Name;
    narrowSizes?: string;
    /** Visible dès l'ouverture : elle se charge sans attendre. */
    first?: boolean;
  }
  let { name, alt, sizes, narrow, narrowSizes = "92vw", first = false }: Props = $props();

  const wide = $derived(images[name]);
  const small = $derived(narrow && images[narrow]);
  const fallback = $derived(wide.webp.split(", ").map((file) => file.split(" ")[0]!)[1]);
</script>

<picture>
  {#if small}
    {#each ["avif", "webp"] as const as format (format)}
      <source media="(max-width: 699px)" type={`image/${format}`} srcset={small[format]} sizes={narrowSizes} width={small.width} height={small.height} />
    {/each}
  {/if}
  <source type="image/avif" srcset={wide.avif} {sizes} />
  <img
    src={fallback}
    srcset={wide.webp}
    {sizes}
    width={wide.width}
    height={wide.height}
    {alt}
    loading={first ? undefined : "lazy"}
    fetchpriority={first ? "high" : undefined}
    decoding={first ? undefined : "async"}
  />
</picture>
