<script lang="ts">
  import { THEMES } from "../../app/src/lib/themes.ts";
  import { DOWNLOAD, PARTS, QUESTIONS, REPO } from "./content.ts";
  import Box from "./parts/Box.svelte";
  import Shot from "./parts/Shot.svelte";
  import Title from "./parts/Title.svelte";
  import { EXAMPLES, inFile, onScreen, PHRASE, START, understand, type Piece } from "./todo.ts";

  const draft = understand(PHRASE);
  const lines = [draft.todo, ...START];
  const STEP_SIZES = "(max-width: 999px) 92vw, 58vw";

  const MORE: [name: string, text: string, key?: string][] = [
    ["Aller à", "Une note, un carnet, un tag ou une commande : quelques lettres, puis Entrée.", "Ctrl+K"],
    ["Liens entre notes", "Deux crochets, quelques lettres, et la note est citée. Si elle n'existe pas encore, elle se crée au passage.", "[["],
    ["Profils", "Perso et Pro ne se mélangent pas à l'écran, et restent dans le même dépôt.", "Ctrl+Maj+P"],
    ["Versions précédentes", "Retrouve une note telle qu'elle était, jour par jour, et reprends un passage perdu."],
    ["Corbeille", "Une note supprimée attend 30 jours avant le ménage. Cette durée se change."],
    ["Joplin", "Choisis les carnets à importer. Joplin n'est pas modifié."],
    ["Raccourcis", "Chacun se change, et te suit sur tes autres PC.", "F1"],
    ["Mises à jour", "L'application signale la nouvelle version, vérifie sa signature et l'installe."],
    ["Ligne de commande", "Le même coffre, depuis un terminal.", "notes todos"],
  ];
</script>

{#snippet cut(list: Piece[])}{#each list as { text, kind }, i (i)}{#if kind}<span class={`token ${kind}`}>{text}</span>{:else}{text}{/if}{/each}{/snippet}

<a class="skip" href="#contenu">Aller au contenu</a>

<header class="top wrap">
  <a class="brand" href="/" aria-label="Notes, haut de la page">
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M5 2h16l8 8v17a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V4a2 2 0 0 1 2-2z" fill="var(--sheet)" />
      <path d="M21 2v6a2 2 0 0 0 2 2h6z" fill="var(--fold)" />
      <path d="M9.5 18l4.5 4.5L23 12.5" fill="none" stroke="var(--petrol)" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
    Notes
  </a>
  <nav aria-label="Principale">
    <a href="#questions">Questions</a>
    <a href={REPO}>Code source</a>
    <a class="strong" href="#installer">Installer</a>
  </nav>
</header>

<main id="contenu">
  <section class="hero" aria-labelledby="promesse">
    <div class="wrap">
      <h1 id="promesse">
        <span class="line"><span>Ouvre,</span></span>{" "}<span class="line"><span>écris,</span></span>{" "}<span class="line last"><span>c'est <mark>noté.</mark></span></span>
      </h1>
      <div class="pitch">
        <p>
          Tes notes et tes todos sont de simples fichiers Markdown, synchronisés entre tes PC par un dépôt GitHub privé&nbsp;:
          le&nbsp;tien.
        </p>
        <div class="act">
          <a class="button" data-magnet href={DOWNLOAD}><Box /><span>Télécharger Notes</span></a>
          <p class="small">Windows, Debian et Ubuntu</p>
        </div>
      </div>
      <figure class="sheet window">
        <Shot
          name="note"
          narrow="note-m"
          first
          sizes="(max-width: 1700px) 92vw, 1560px"
          alt="La fenêtre de Notes : les carnets à gauche, la liste des notes, puis la note « Week-end au lac d'Annecy » avec ses cases à cocher, une photo du lac et un tableau."
        />
      </figure>
    </div>
  </section>

  <section class="write" id="ecrire" aria-labelledby="ecrire-titre">
    <div class="wrap">
      <Title part="ecrire" />
      <p class="lead">Tape une phrase comme tu la dirais. Notes reconnaît la date et l'écrit dans un fichier Markdown.</p>

      <form class="field" id="demo">
        <label class="hidden" for="phrase">Ajouter un todo</label>
        <div class="paper">
          <p class="echo" aria-hidden="true">{PHRASE.slice(0, draft.from)}<mark>{PHRASE.slice(draft.from, draft.to)}</mark>{PHRASE.slice(draft.to)}</p>
          <textarea id="phrase" rows="1" readonly maxlength="90" placeholder="Ajouter un todo" enterkeyhint="done" autocomplete="off" spellcheck="false" aria-describedby="compris">{PHRASE}</textarea>
        </div>
        <button type="submit" class="button live"><Box /><span>Ajouter</span></button>
      </form>
      <p class="hidden" id="compris" role="status"></p>

      <div class="examples live" role="group" aria-label="Exemples à essayer">
        {#each EXAMPLES as example (example)}<button type="button" data-example>{example}</button>{/each}
      </div>

      <div class="voices">
        <section class="sheet" aria-labelledby="ecran">
          <h3 id="ecran">À l'écran</h3>
          <ul id="lignes">
            {#each lines as todo, i (i)}
              <li class={{ draft: i === 0, done: todo.done }}>
                <input type="checkbox" checked={!!todo.done} disabled aria-label={todo.text} /><span>{@render cut(onScreen(todo))}</span>
              </li>
            {/each}
          </ul>
        </section>
        <section class="sheet file" aria-labelledby="fichier">
          <h3 id="fichier">Dans le fichier</h3>
          <pre id="source">{#each lines as todo, i (i)}<code class={{ draft: i === 0 }}>{@render cut(inFile(todo))}</code>{/each}</pre>
        </section>
      </div>
      <p class="small note live">Essaie, puis coche. Ta phrase est lue ici par le code de l'application : rien ne quitte cette page.</p>
    </div>
  </section>

  <section class="week" id="week-end" aria-labelledby="week-end-titre">
    <div class="wrap"><Title part="week-end" /></div>
    <div class="steps">
      <div class="step one">
        <h3>Tout tient dans une note</h3>
        <p>Du texte, des cases à cocher, une photo, un tableau. Colle une image : elle est copiée avec tes notes.</p>
      </div>
      <figure class="sheet window one">
        <Shot name="week-note" narrow="note-m" sizes={STEP_SIZES} alt="La note « Week-end au lac d'Annecy » : trois cases à cocher, dont une faite, et la photo d'un ponton au petit matin." />
      </figure>

      <div class="step two">
        <h3>Dessous, du Markdown</h3>
        <p><kbd>Ctrl+E</kbd> montre le fichier tel qu'il est. Ce que tu ne changes pas n'est jamais réécrit.</p>
      </div>
      <figure class="sheet window two">
        <Shot name="week-markdown" narrow="markdown-m" sizes={STEP_SIZES} alt="La même note en Markdown : les cases sont des lignes « - [ ] », l'échéance s'écrit « due:2027-03-15 »." />
      </figure>

      <div class="step three">
        <h3>Chaque case se retrouve</h3>
        <p>Todos réunit celles de toutes tes notes, rangées par échéance. Coche ici ou dans la note, c'est la même ligne.</p>
      </div>
      <figure class="sheet window three">
        <Shot name="week-todos" narrow="todos-m" sizes={STEP_SIZES} alt="La vue Todos : « Appeler Paul demain 9h » en cours d'ajout, puis les todos d'aujourd'hui, des 7 prochains jours et de plus tard." />
      </figure>

      <div class="step four">
        <h3>Un lien, et les autres lisent</h3>
        <p>Dans leur navigateur, sans compte ni application. Le lien expire après 7 jours, ou quand tu le décides.</p>
        <p class="small">Le partage passe par <a href="#chez-soi">le serveur facultatif</a>.</p>
      </div>
      <figure class="sheet window four">
        <Shot name="week-partage" narrow="partage-tel" sizes={STEP_SIZES} alt="La note partagée, ouverte dans un navigateur : le texte, les cases et la photo, sans rien d'autre autour." />
      </figure>
    </div>
  </section>

  <section class="home" id="chez-soi" aria-labelledby="chez-soi-titre">
    <div class="wrap">
      <Title part="chez-soi" />
      <p class="lead">Pas de compte Notes, pas de cloud maison. Tes fichiers vont de ton disque à ton dépôt, et rien d'autre n'est obligatoire.</p>

      <div class="route">
        <p class="slip" aria-hidden="true"><span>- [x] Réserver les trains</span></p>
        <ol>
          <li><Box /><h3>Ton PC</h3><p>Toutes tes notes sont là, même sans connexion.</p></li>
          <li><Box /><h3>Ton dépôt GitHub</h3><p>Privé. Il fait passer les changements et garde l'historique.</p></li>
          <li><Box /><h3>Ton autre PC</h3><p>Les mêmes notes, à&nbsp;jour.</p></li>
        </ol>
      </div>

      <div class="server" id="serveur">
        <div class="effects">
          <h3>Ton serveur, si tu en veux un</h3>
          <button type="button" class="switch live" role="switch" aria-checked="true" aria-describedby="effet"><span class="knob" aria-hidden="true"></span>Serveur</button>
          <ul>
            <li><Box done /><span>Des rappels sur Telegram, PC éteints</span></li>
            <li><Box done /><span>Les changements aussitôt sur l'autre PC</span></li>
            <li><Box done /><span>Des notes partagées par un lien</span></li>
            <li class="always"><Box done /><span>La synchro entre tes PC</span></li>
          </ul>
          <p class="small" id="effet" aria-live="polite">Il tourne chez toi, avec Docker. Éteint, il n'arrête que ce qu'il ajoute.</p>
        </div>
        <figure class="telegram">
          <div class="bubble">
            <p><strong>Rappeler le menuisier</strong><br />Échéance : aujourd'hui à 09:00<br />Priorité haute<br /><em>Perso · Étagère du salon</em></p>
            <p class="keys"><span>+15 min</span><span>Demain</span><span>Fait</span></p>
          </div>
          <figcaption class="small">Un rappel dans Telegram, redessiné ici. « Fait » coche le todo dans la note.</figcaption>
        </figure>
      </div>

      <div class="conflict">
        <div>
          <h3>Deux PC changent la même phrase ?</h3>
          <p>Les deux versions sont gardées. Tu choisis passage par passage, ou tu gardes deux notes.</p>
        </div>
        <figure class="sheet window">
          <Shot name="comparer" narrow="comparer-m" sizes="(max-width: 999px) 92vw, 62vw" alt="La comparaison de deux versions de « Étagère du salon », côte à côte : « Trois planches de hêtre » et « Quatre planches de chêne », les mots différents surlignés." />
        </figure>
      </div>
    </div>
  </section>

  <section class="themes" id="couleurs" data-theme="papier" aria-labelledby="couleurs-titre">
    <div class="wrap">
      <Title part="couleurs" />
      <fieldset>
        <legend>Sept thèmes. Cette partie de la page porte celui que tu choisis.</legend>
        {#each THEMES as { id, label } (id)}
          <label><input type="radio" name="theme" value={id} checked={id === "papier"} /><span>{label}</span></label>
        {/each}
      </fieldset>
      <div class="sheet window">
        {#each THEMES as { id, label } (id)}
          <div data-shot={id}>
            <Shot name={`theme-${id}`} sizes="(max-width: 999px) 92vw, 62vw" alt={`La fenêtre de Notes avec le thème ${label}.`} />
          </div>
        {/each}
      </div>
    </div>
  </section>

  <section class="more" id="oublier" aria-labelledby="oublier-titre">
    <div class="wrap">
      <Title part="oublier" />
      <figure class="sheet window">
        <Shot name="aller" sizes="(max-width: 999px) 92vw, 38vw" alt="La fenêtre « Aller à » : « vélo » propose la note « Entretien du vélo », le tag « vélo », puis une recherche dans toutes les notes." />
      </figure>
      <ul>
        {#each MORE as [name, text, key] (name)}
          <li>
            <h3>{name}</h3>
            <p>{text}</p>
            {#if key}<kbd>{key}</kbd>{/if}
          </li>
        {/each}
      </ul>
    </div>
  </section>

  <section class="faq" id="questions" aria-labelledby="questions-titre">
    <div class="wrap">
      <Title part="questions" />
      <div class="answers">
        {#each QUESTIONS as [question, answer], i (question)}
          <details open={i === 0}>
            <summary><span class="plus" aria-hidden="true"></span>{question}</summary>
            <p>{answer}</p>
          </details>
        {/each}
      </div>
    </div>
  </section>

  <section class="install" id="installer" aria-labelledby="installer-titre">
    <div class="wrap">
      <ul aria-label="Les parties de cette page">
        {#each PARTS.slice(0, -1) as [id, name] (id)}
          <li><a href={`#${id}`}><Box /><span>{name}</span></a></li>
        {/each}
      </ul>
      <h2 class="title" id="installer-titre"><a href={DOWNLOAD} data-magnet><Box /><span>Installer Notes</span></a></h2>
      <div class="pitch">
        <a class="button" data-magnet href={DOWNLOAD}><Box /><span>Télécharger Notes</span></a>
        <p>
          Un installeur pour Windows, un paquet <code>.deb</code> pour Debian&nbsp;12 et Ubuntu&nbsp;22.04 ou plus récent.
          <a href="https://git-scm.com/downloads">Git</a> doit être installé.
        </p>
      </div>
    </div>
  </section>
</main>

<footer>
  <div class="wrap">
    <p class="brand">Notes</p>
    <ul>
      <li><a href={REPO}>Code source</a></li>
      <li><a href={`${REPO}/releases`}>Versions</a></li>
      <li><a href={`${REPO}#utiliser`}>Mode d'emploi</a></li>
      <li><a href={`${REPO}#serveur`}>Installer le serveur</a></li>
      <li><a href={`${REPO}/blob/main/docs/FORMAT.md`}>Format des fichiers</a></li>
    </ul>
    <p class="small">
      Captures de l'application avec des notes d'exemple. Photo du lac d'Annecy&nbsp;:
      <a href="https://commons.wikimedia.org/wiki/File:Lake_Annecy,_France_(Unsplash).jpg">Aurélien, Dare Pixel</a>, CC0. Caractères&nbsp;:
      <a href="https://github.com/Etcetera-Type-Co/Anybody">Anybody</a> et
      <a href="https://github.com/eigilnikolajsen/commit-mono">Commit Mono</a>, licence OFL. Ni cookie, ni traceur.
    </p>
  </div>
</footer>
