/** Calibre names a book's folder "Title (id)" */
const CALIBRE_BOOK_FOLDER = / \(\d+\)$/

/** The folder above, or '' for the top (the root, or the list of drives on Windows) */
export function getParentFolder(folder: string): string {
  const trimmed = folder.replace(/\/+$/, '')
  const parent = trimmed.slice(0, Math.max(trimmed.lastIndexOf('/'), 0))
  // A bare "C:" means the drive's current folder, not its root
  return /^[a-z]:$/i.test(parent) ? `${parent}/` : parent
}

/** Where to start for the next book: the Calibre library if the file is in one, otherwise the file's folder */
export function getFolderToRemember(filePath: string): string {
  const folder = getParentFolder(filePath)
  return CALIBRE_BOOK_FOLDER.test(folder) ? getParentFolder(getParentFolder(folder)) : folder
}

/** The one folder named after an author or a book, ignoring case and Calibre's id */
export function pickBookFolder(directories: { path: string; dirname: string }[], name: string): string | null {
  const wanted = name.trim().toLowerCase()
  if (!wanted) return null
  const matches = directories.filter((d) => d.dirname.replace(CALIBRE_BOOK_FOLDER, '').trim().toLowerCase() === wanted)
  return matches.length === 1 ? matches[0].path : null
}
