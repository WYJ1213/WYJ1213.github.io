# Personal portfolio

A four-page portfolio built with Next.js and Tailwind CSS. Edit the site content in `src/content/site.ts`.

Use Node.js 26 and run `npm ci`, then `npm run dev` for local development.
Run `npm run build` to export the site to `out/`. Serve that directory at the root of a static web server.

The checks require Google Chrome, a text file with one forbidden term per line,
and a SHA-256 manifest for the character images. After building, run

```sh
FORBIDDEN_TERMS_FILE=/path/to/terms.txt CHIBI_SHA_FILE=/path/to/chibi.sha256 npm test
```
