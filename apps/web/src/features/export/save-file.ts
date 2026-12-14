/** Hands a downloaded file to the browser, which saves it under the given name. */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Not at once: some browsers read the URL after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
