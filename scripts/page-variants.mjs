import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

/**
 * Ready-made sizes of every document page, so nobody waits on the image
 * optimizer to read a notice.
 *
 * The page pictures are full A4 scans. Sent through `/_next/image`, each one
 * is resized and encoded to AVIF the first time a given width is asked for,
 * which takes Vercel 0.5 to 1.5 seconds a page. With eight widths and two
 * formats per page on a site with little traffic, a visitor is usually the
 * first to ask for theirs, and sat watching a blurred page while it was made.
 * These are made once, here, and served as plain files from the CDN.
 *
 * AVIF for every browser that reads it, at about the size the optimizer's
 * was; WebP for Safari before 16.4; the page's JPEG itself as the last resort.
 * Widths cover a budget phone, a typical phone and the scan's own width,
 * which is also what a desktop draws at 860px.
 *
 *   node scripts/page-variants.mjs
 *
 * makes them for every page listed in `content/documents.json`, and records
 * the widths there. `scripts/documents.mjs` calls `writePageVariants` for each
 * page it draws, so re-running that is enough when a PDF changes.
 */

export const PAGE_WIDTHS = [640, 828, 1190];

/** `page-1.jpg` and 828 -> `page-1-828.avif` (matches `pageVariant` in src/lib/documents.ts). */
export const variantPath = (jpeg, width, ext) => jpeg.replace(/\.jpg$/, `-${width}.${ext}`);

export async function writePageVariants(jpegFile) {
  for (const width of PAGE_WIDTHS) {
    const resized = sharp(jpegFile).resize({ width, withoutEnlargement: true });
    await resized.clone().avif({ quality: 50 }).toFile(variantPath(jpegFile, width, 'avif'));
    await resized.clone().webp({ quality: 75 }).toFile(variantPath(jpegFile, width, 'webp'));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const OUT = path.resolve('content/documents.json');
  const documents = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  for (const doc of Object.values(documents)) {
    for (const page of doc.pages) {
      await writePageVariants(path.join('public', page));
      console.log(`  ${page}  ${PAGE_WIDTHS.join(' / ')}`);
    }
    doc.widths = PAGE_WIDTHS;
  }
  fs.writeFileSync(OUT, JSON.stringify(documents, null, 2));
}
