# ContextBridge landing page

The Next.js app exports a static site. It uses local fonts and provider icons. The demo runs entirely in the page with example content.

## Preview

From this folder, run `npm run dev` for development or `npm run build` followed by `npm start` for a production preview at http://127.0.0.1:3000. The preview uses Python 3. Serve the contents of `out/` at the origin root on a static host. Set an absolute Open Graph image URL in `src/app/layout.tsx` when the public domain is known.

## Updating the download

1. In `../extension` run `npm run build`.
2. In this folder run `npm run package:extension` with Python 3. It checks the archive and creates `public/contextbridge.zip`.
3. Run `npm run build` again to include the ZIP in the site. The displayed version comes from the extension package. Check that the manifest version matches before release.

The downloadable extension uses Developer mode and Load unpacked in desktop Brave or Chrome. Keep its extracted folder in place.
