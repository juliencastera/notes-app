<script lang="ts">
  import {
    BellPlus,
    Bold,
    ChevronDown,
    Code,
    ImagePlus,
    Italic,
    Link2,
    List,
    ListOrdered,
    ListTodo,
    Strikethrough,
    Table,
    TextQuote,
  } from "@lucide/svelte";

  import { type Action, INLINE } from "../lib/editor/types";
  import { keymap } from "../lib/keymap.svelte";
  import type { ShortcutId } from "../lib/shortcuts";
  import { ui } from "../lib/ui.svelte";
  import Reminder from "./Reminder.svelte";
  import TablePicker from "./TablePicker.svelte";
  import { t } from "../lib/lang";

  let { disabled, pickImages }: { disabled: boolean; pickImages: (files: File[]) => void } = $props();
  let picker = $state<HTMLInputElement>();

  const styles: [Action, string][] = [
    ["paragraph", t("Texte", "Text")],
    ["heading1", t("Titre 1", "Heading 1")],
    ["heading2", t("Titre 2", "Heading 2")],
    ["heading3", t("Titre 3", "Heading 3")],
  ];
  const style = $derived(styles.find(([action]) => ui.active.has(action))?.[0] ?? "paragraph");

  /** Laissées de côté dans une page étroite ; le clic droit les propose aussi. */
  const SPARE: ReadonlySet<Action> = new Set(["strike", "code", "quote"]);

  /** Garde le curseur et la sélection dans le texte. */
  const keepFocus = (event: Event) => event.preventDefault();
</script>

{#snippet tool(action: Action & ShortcutId, label: string, Icon: typeof Bold)}
  <button
    class={["button icon", { spare: SPARE.has(action) }]}
    disabled={disabled || (ui.table !== null && !INLINE.has(action))}
    title={keymap.tip(label, action)}
    aria-label={label}
    aria-pressed={ui.active.has(action)}
    onpointerdown={keepFocus}
    onmousedown={keepFocus}
    onclick={() => ui.editor?.run(action)}
  >
    <Icon size={16} />
  </button>
{/snippet}

<div class="toolbar" role="toolbar" aria-label={t("Mise en forme", "Formatting")}>
  <span class="style">
    <select
      disabled={disabled || ui.table !== null}
      aria-label={t("Style du paragraphe", "Paragraph style")}
      value={style}
      onchange={(event) => ui.editor?.run(event.currentTarget.value as Action)}
    >
      {#each styles as [action, label] (action)}<option value={action}>{label}</option>{/each}
    </select>
    <ChevronDown size={14} />
  </span>
  <span class="gap"></span>
  {@render tool("bold", t("Gras", "Bold"), Bold)}
  {@render tool("italic", t("Italique", "Italic"), Italic)}
  {@render tool("strike", t("Barré", "Strikethrough"), Strikethrough)}
  {@render tool("code", "Code", Code)}
  <span class="gap"></span>
  {@render tool("bullets", t("Liste à puces", "Bulleted list"), List)}
  {@render tool("numbers", t("Liste numérotée", "Numbered list"), ListOrdered)}
  {@render tool("quote", t("Citation", "Quote"), TextQuote)}
  <button
    class="button icon"
    {disabled}
    title={t("Insérer une image", "Insert an image")}
    aria-label={t("Insérer une image", "Insert an image")}
    onmousedown={keepFocus}
    onclick={() => picker?.click()}
  >
    <ImagePlus size={16} />
  </button>
  <button
    id="table-button"
    class="button icon"
    {disabled}
    title={keymap.tip(t("Insérer un tableau", "Insert a table"), "table")}
    aria-label={t("Insérer un tableau", "Insert a table")}
    aria-expanded={ui.tablePicker}
    onmousedown={keepFocus}
    onclick={() => (ui.tablePicker = !ui.tablePicker)}
  >
    <Table size={16} />
  </button>
  <input
    type="file"
    accept="image/*"
    multiple
    hidden
    bind:this={picker}
    onchange={(event) => {
      pickImages([...(event.currentTarget.files ?? [])]);
      event.currentTarget.value = "";
    }}
  />
  <span class="gap"></span>
  <button
    class="button"
    disabled={disabled || ui.table !== null}
    title={keymap.tip("Todo", "todo")}
    aria-pressed={ui.active.has("todo")}
    onmousedown={keepFocus}
    onclick={() => ui.editor?.run("todo")}
  >
    <i class="tint" data-profile="green"><ListTodo size={16} /></i><span class="label">Todo</span>
  </button>
  <button
    id="reminder-button"
    class="button"
    disabled={disabled || ui.table !== null}
    title={keymap.tip(t("Échéance et rappel", "Due date and reminder"), "reminder")}
    aria-expanded={ui.reminder}
    onmousedown={keepFocus}
    onclick={() => (ui.reminder = !ui.reminder)}
  >
    <i class="tint" data-profile="violet"><BellPlus size={16} /></i><span class="label">{t("Rappel", "Reminder")}</span>
  </button>
  <button
    class="button"
    {disabled}
    title={t(`${keymap.tip("Citer une note", "link")}, ou [[ dans le texte`, `${keymap.tip("Link to a note", "link")}, or [[ in the text`)}
    onmousedown={keepFocus}
    onclick={() => (ui.palette = "link")}
  >
    <i class="tint" data-profile="blue"><Link2 size={16} /></i><span class="label">Note</span>
  </button>
</div>
{#if ui.reminder && ui.editor}<Reminder editor={ui.editor} />{/if}
{#if ui.tablePicker && ui.editor}<TablePicker editor={ui.editor} />{/if}

<style>
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1px;
    padding-bottom: 0.45rem;

    & :global(svg) {
      flex: none;
    }
  }

  .gap {
    width: 0.6rem;
  }

  @container (width < 34rem) {
    .spare {
      display: none;
    }
    .gap {
      width: 0;
    }
    .label {
      position: absolute;
      clip-path: inset(50%);
      width: 1px;
      height: 1px;
      overflow: hidden;
    }
    .button:has(.label) {
      width: 1.875rem;
      padding: 0;
      justify-content: center;
    }
  }

  .style {
    position: relative;
    display: inline-flex;
    align-items: center;

    & > :global(svg) {
      position: absolute;
      right: 0.4rem;
      pointer-events: none;
      color: var(--muted);
    }
  }

  select {
    appearance: none;
    height: 1.875rem;
    padding: 0 1.6rem 0 0.4rem;
    border: 0;
    border-radius: 6px;
    background: none;

    &:hover {
      background: var(--hover);
    }
    &:disabled {
      opacity: 0.5;
    }
    & option {
      background: var(--raised);
    }
  }
</style>
