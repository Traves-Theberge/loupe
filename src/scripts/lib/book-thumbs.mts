// Loupe — a small picture of every page of the booklet, for its list: .loupe/book/thumbs/<id>.jpg.
// Taken by the hidden browser that follows the app (lib/book-follow.mjs) once a page has been
// still for a moment, and again when it changed. Nothing waits for them.
import { readFileSync } from 'node:fs'
import { at, readBook, readPage, stamps, write } from './book.mjs'
import { themed } from './book-checks.mjs'
import { serve } from './book-compare.mjs'
import { go } from './quiet-tab.mjs'
import type { QuietTab } from './quiet-tab.mjs'

export const thumbFile = (root: string, id: string): string => at(root, 'thumbs', `${id}.jpg`)

/** { <page>: the stamp of the page as it was taken }. */
export const readThumbs = (root: string): Record<string, string> => {
  try {
    return JSON.parse(readFileSync(at(root, 'thumbs', 'thumbs.json'), 'utf8')) as Record<
      string,
      string
    >
  } catch {
    return {}
  }
}

/** The pages whose picture is missing or old, `first` before the rest. */
export const staleThumbs = (
  root: string,
  first: string | null = null,
  now: Record<string, string> = stamps(root).pages,
): string[] => {
  const have = readThumbs(root)
  return (readBook(root)?.pages ?? [])
    .map((p: { id: string }) => p.id)
    .filter((id: string) => Boolean(now[id]) && have[id] !== now[id])
    .sort((a: string, b: string) => Number(b === first) - Number(a === first))
}

export async function takeThumb(t: QuietTab, root: string, id: string): Promise<void> {
  const stamp = stamps(root).pages[id]
  const html = readPage(root, id)
  const site = await serve(root, { page: themed(root, html ?? '') })
  try {
    await t.conn.call('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await go(t, `${site.url}page`)
    const { data } = (await t.conn.call('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 82,
      clip: { x: 0, y: 0, width: 1440, height: 900, scale: 0.2 },
    })) as { data: string }
    write(thumbFile(root, id), Buffer.from(data, 'base64'))
  } finally {
    site.close()
  }
  write(at(root, 'thumbs', 'thumbs.json'), { ...readThumbs(root), [id]: stamp })
}
