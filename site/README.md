# Legal marketing site

English one-page site for [Legal](https://github.com/swg98f8wts-oss/legal). This folder is independent of the desktop app build.

## Local development

```bash
cd site
npm install
npm run dev
```

The dev server runs at `http://localhost:4173`.

```bash
npm run build
npm run preview
```

## Vercel

Deploy this folder, not the Tauri app root.

| Setting | Value |
| --- | --- |
| Root Directory | `site` |
| Framework Preset | Vite |
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

`site/vercel.json` sets the Vite framework, build command, and output directory. After the first production deploy, put the resulting URL in the GitHub repository About → Website field.

## Theme

The site follows `prefers-color-scheme` by default and updates live when the OS theme changes. An inline script in `index.html` applies the theme before first paint. The header control can override the system setting; choosing System again restores automatic switching.
