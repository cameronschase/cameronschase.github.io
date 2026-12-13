# cameronchase.net

Source for [cameronchase.net](https://cameronchase.net), my personal website. I created it to document my journey as a Computer Science and Applied Mathematics student at Brandeis University. My passion is technology, and I am always looking to learn new skills and build on what I know.

## Pages

| Page | Contents |
| --- | --- |
| [`index.html`](index.html) | Home: about, education, experience, projects, activities, goals, contact |
| [`research.html`](research.html) | Research focus, position, directions, funding, papers |
| [`projects.html`](projects.html) | Course and personal projects |
| [`photos.html`](photos.html) | Scrapbook |

## How it works

- **Static site, no build step.** Plain HTML, CSS (`style.css`), and JavaScript (`script.js`), served by GitHub Pages under the custom domain in `CNAME`. `.nojekyll` turns off Jekyll processing.
- **Light and dark themes.** `theme-init.js` sets the theme before first paint from the saved preference or the system setting. It is a separate file rather than an inline script so the Content-Security-Policy can forbid inline scripts.
- **Cloudflare Worker in front.** [`worker/`](worker/) proxies requests to GitHub Pages, adds HTTP security headers (HSTS, CSP, and others), and serves the contact address only after a reCAPTCHA check, so the address never appears in the HTML. See [`worker/README.md`](worker/README.md) for setup, deployment, and tests.
- **Discoverability and disclosure.** `robots.txt`, `sitemap.xml`, Open Graph metadata on every page, and JSON-LD structured data on the home page. [`.well-known/security.txt`](.well-known/security.txt) gives a security contact and PGP key.

## Local preview

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>. The contact-email button needs the Worker and will not work locally.

## Updating

After editing `style.css`, `script.js`, or `theme-init.js`, run:

```sh
./bump-assets.sh
```

This rewrites the `?v=<hash>` query on each asset reference in every page, so Cloudflare and browsers fetch the new copy instead of a cached one. Commit the updated HTML along with the asset change.

When adding a page, also add it to `sitemap.xml` and to the list of pages in `bump-assets.sh`.
