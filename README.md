# Lux Unblocker

## Quick Deploy & Single-File jsDelivr Hosting

Every production build (`npm run build`) automatically packages the entire portal into a standalone single-file bundle at the repository root:

- **`luxv2.svg`** (repo root — easiest direct jsDelivr link)
- **`public/luxv2.svg`** (also served on static deployments)

Use a current browser with DecompressionStream support. Open the SVG as a document or iframe. An image tag cannot start the app.

The static build has no Express server. Auto Relay can send full destination URLs to AllOrigins. Both public formats depend on that one service. Avoid sensitive links and sign-ins. A configured relay takes priority. The direct button contacts the destination from your browser and works only when the site permits embedding. Interactive sites may require a separate backend.

For a release, replace `@main` with the published commit ID to avoid stale CDN copies. Run `npm ci`, `npm run lint`, `node --import tsx --test "src/**/*.test.ts"` and `npm run build` with Node 24.

### 1. Host Free via GitHub + jsDelivr CDN

1. Download or push this repository to GitHub (e.g. `Lunorrr/LUXXV1`).
2. Use the direct jsDelivr CDN link pointing to the root `luxv2.svg` file:

```text
https://cdn.jsdelivr.net/gh/Lunorrr/LUXXV1@main/luxv2.svg
```

### 2. Embed Anywhere (One-Line HTML)

```html
<iframe
  src="https://cdn.jsdelivr.net/gh/Lunorrr/LUXXV1@main/luxv2.svg"
  style="position:fixed;inset:0;width:100%;height:100%;border:0;background:#000;"
  allow="autoplay; fullscreen; encrypted-media; clipboard-write; microphone; gamepad"
  allowfullscreen
></iframe>
```

### 3. Updating `luxv2.svg` After Edits

```bash
npm install
npm run build
```

Running `npm run build` automatically refreshes `luxv2.svg` at the repository root, `public/luxv2.svg`, and `dist/`.

### 4. GitHub Pages Auto-Deploy

Publish the contents of `dist/` using your static host or GitHub Pages workflow.
