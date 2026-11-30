import { stickerDataUrl } from '../../sticker/stickerArt'
import caveat from './fonts/caveat.woff2'
import longCang from './fonts/long-cang.woff2'

let assets: Promise<HTMLImageElement> | undefined

/**
 * The handwriting fonts and the sticker image the pages are drawn with. Loaded
 * once; the notebook suspends on it, behind the desk's loading veil.
 */
export function notebookAssets(): Promise<HTMLImageElement> {
  assets ??= (async () => {
    const sticker = new Image()
    sticker.src = stickerDataUrl
    const [faces] = await Promise.all([
      Promise.all([new FontFace('Notebook Latin', `url(${caveat})`).load(), new FontFace('Notebook Han', `url(${longCang})`).load()]).catch(
        // Without them the pages fall back to the system's cursive: plainer, still readable.
        () => [],
      ),
      sticker.decode(),
    ])
    for (const face of faces) document.fonts.add(face)
    return sticker
  })()
  return assets
}
