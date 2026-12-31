# jekyll-index-of

A static, searchable directory for GitHub Pages. Drop files in `public/` to get an index for every folder. Links work without JavaScript. Filtering and sorting run entirely in the browser. Node.js 22 or newer builds the site with no npm dependencies. The historical repository name stays the same.

[Use this template](https://github.com/USLTD/jekyll-index-of/generate) · [Live demo](https://usltd.github.io/jekyll-index-of-demo/)

## Start your own site

1. Use the template to create a repository. Clone **your copy** and add files intended for everyone under `public/`. Commit and push to your default branch. An empty folder works too.
2. From your clone, with Node and [GitHub CLI](https://cli.github.com/) installed and `gh auth login` complete, run the command below. It enables Actions publishing if Pages is off and starts a deployment of the remote default branch.

```sh
node scripts/setup-pages.js
```

You can also select **Settings → Pages → Source → GitHub Actions**, then open **Actions → Pages → Run workflow**. A new repository without Pages enabled still runs its build checks. GitHub reserves initial site enablement for an authorized owner or maintainer. The setup script leaves existing branch publishing, domain and HTTPS settings alone.

Future pushes publish automatically from your default branch. Other branches only build and test. Copies use their own generator, bundled icons and local workflows. You do not need upstream tags, a sync token, Ruby, a package install, or a repository named `main`. Set the Actions repository variable `CONTENT_ROOT` to use a different public subdirectory. For a custom domain, configure it under Pages and at your DNS provider.

## Preview your changes

```sh
node --test test/*.test.js
node generate-site.js
python3 -m http.server 4000 --bind 127.0.0.1 --directory _site
```

Open [localhost](http://127.0.0.1:4000/). Python is optional, any local static server works. Serve only `_site/`. The generator replaces this entire disposable folder on subsequent builds. It refuses overlapping source paths, symlink destinations and nonempty folders without its marker. Keep personal files outside it.

| Option | Purpose |
| --- | --- |
| `--content ./public` | Input directory. Defaults to `CONTENT_ROOT` or `public`. |
| `--content-name public` | URL prefix. Defaults to the input folder name. |
| `--base-path /project/` | Site path without host. Actions discovers this automatically. |
| `--out ./_site` | Separate output directory. |
| `--allow-list .github/public-files.json` | Require an exact list of published source files. |
| `--cname CNAME` | Copy a domain file. The generator detects one in the working directory. |

## What goes online

All published bytes and shortcut destinations are public, even with a private source repository. Keep confidential material and credentials outside the content root. A hidden link, robots directive or password prompt in JavaScript cannot protect a download.

- Only the selected tree, the generated pages, required assets, `health.json` and an optional `CNAME` go into the site. Names starting with a period or underscore, `private`, `Thumbs.db`, `desktop.ini` and names ending in `~` are excluded at every level.
- For stricter control, commit a JSON array of exact public paths such as `["notes/report.pdf","links/home.URL"]` to `.github/public-files.json`. The workflow checks it automatically. Set `require_file_list: true` in the caller to fail if the list disappears. Missing and unexpected files stop publication.
- Internal symlinks resolve to real, published content. Directory aliases use their canonical URL. Broken, external and excluded targets fail the build. Strict lists reject symlinks.
- File dates use a NUL-delimited Git history scan. A folder shows the newest date among its descendants. Untracked files fall back to filesystem modification dates. The scan grows with history.
- A plain `index.html` stays intact. A simple former `layout: directory` page can append plain HTML below the table. Convert Liquid expressions and other Jekyll layouts before upgrading. Keep only trusted HTML on your site.

## Windows Internet shortcuts

Save a file such as `public/links/Home.URL` in UTF-8 or BOM-marked UTF-16.

```ini
[InternetShortcut]
URL=https://example.org/
```

The listing links directly to the destination. The original path offers a normalized Windows shortcut with only the URL. Web links also get a shareable path such as `/go/links/Home/` under the site's base path. This serves an HTML redirect with a clickable fallback. HTTP status redirects require a redirect-capable host. Never put passwords, API keys or private signed links inside shortcuts.

The generator also accepts a single URL on its own line. For `mailto`, `tel`, `ftp` and `magnet` the listing warns before launching another application with JavaScript enabled. A visible notice remains without JavaScript. Other schemes, embedded credentials, oversized shortcuts and malformed URLs stop the build.

## Use the workflow from an existing project

Put this in `.github/workflows/pages.yml` and enable GitHub Actions as the Pages source. Replace `COMMIT_SHA` with one reviewed full commit ID containing the deploy workflow. The called workflow uses the same revision for its generator. This integration targets GitHub.com.

```yaml
name: Pages
on:
  push:
    branches: ['**']
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  site:
    uses: USLTD/jekyll-index-of/.github/workflows/deploy.yml@COMMIT_SHA
    with:
      content_root: public
```

The optional `track_latest` setting follows the engine's main branch for a rolling demo. Leave it off for pinned sites. Only the original upstream project can trigger its public demo through the optional `DEMO_SYNC_TOKEN` after deployment. No downstream private access is needed.

## Appearance and maintenance

- `templates/` and `assets/style.css` define the compact directory, breadcrumbs and error page. Narrow screens wrap the filename and put the date and size on the second line. Older browsers retain the plain HTML table.
- `icons.json` maps exact names, compound suffixes and extensions. The 16×16 PNGs are bundled. Run `node scripts/fetch-icons.js --check` to verify them or `node scripts/fetch-icons.js` to fetch missing artwork. Commit new icons to keep offline builds working.
- No forced protocol upgrade is included. Use HTTPS when sending any credentials. Never add logins to the public HTTP directory.

Code by Luka Mamukashvili, [MIT](LICENSE). [FatCow icons](https://github.com/gammasoft/fatcow) by FatCow Web Hosting, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
