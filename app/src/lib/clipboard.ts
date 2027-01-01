/**
 * Copie un texte qui n'existe pas encore. Certains moteurs ne laissent copier que pendant le clic : la promesse leur est
 * donnée tout de suite. Rend `false` si rien n'a pu être copié ; l'échec de `text`, lui, reste à celui qui l'a demandé.
 */
export async function copyLater(text: Promise<string>): Promise<boolean> {
  try {
    const blob = text.then((value) => new Blob([value], { type: "text/plain" }));
    blob.catch(() => {});
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    return true;
  } catch {
    try {
      await navigator.clipboard.writeText(await text);
      return true;
    } catch {
      return false;
    }
  }
}
