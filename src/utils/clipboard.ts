/** Copies plain words. False when the browser does not allow it. */
export async function copyWords(words: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(words);
    return true;
  } catch {
    // An embedded page may lack the permission, but the older way can still work there
    const field = document.createElement('textarea');
    field.value = words;
    field.readOnly = true;
    field.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.append(field);
    field.select();
    const isDone = document.execCommand('copy');
    field.remove();
    return isDone;
  }
}

/** The words on the clipboard, or null when the browser does not allow reading them. */
export async function readWords(): Promise<string | null> {
  try {
    return (await navigator.clipboard.readText()).replace(/\r\n?/g, '\n');
  } catch {
    return null;
  }
}
