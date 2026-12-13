# cameronchase.net Worker

A Cloudflare Worker that sits in front of the GitHub Pages site and:

- answers `POST /api/contact-email`: it verifies the reCAPTCHA token with Google and only then returns the contact address, which therefore appears nowhere in the site's HTML
- proxies every other request to GitHub Pages and adds HTTP security headers (HSTS, CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, COOP)

The Brandeis mirror sets the same headers (except HSTS) in the `.htaccess` that `deploy-brandeis.sh` writes. Keep the two lists in sync.

## One-time setup

1. **Move DNS to Cloudflare.** Add `cameronchase.net` to a free Cloudflare account. Check that the imported records include the four GitHub `A` records for the apex, `www` → `cameronschase.github.io`, and `signal` → `cameronschase.github.io` (add any that are missing), all **Proxied**. Then, at GoDaddy, change the nameservers to the two that Cloudflare gives you.
2. **TLS.** In Cloudflare, go to SSL/TLS and set the mode to **Full**. The Worker redirects HTTP to HTTPS itself, so the "Always Use HTTPS" toggle is optional (it's under SSL/TLS → Edge Certificates if you want it as a backup).
3. **Secrets.** From this folder, run:
   ```sh
   npx wrangler login
   npx wrangler secret put RECAPTCHA_SECRET   # from the reCAPTCHA admin console
   npx wrangler secret put CONTACT_EMAIL
   ```
   Each command prompts for the value: paste it and press Enter. If it asks whether to create the Worker first, answer yes.
4. **Deploy:** `npm run deploy`
5. **reCAPTCHA admin console:** make sure the site key's domain list includes `cameronchase.net` and `www.cs.brandeis.edu`.

## Test

`npm test` runs unit tests with Google and GitHub mocked (Node 18+, no Cloudflare account needed).

After deploying, check the live headers:

```sh
curl -sI https://cameronchase.net/ | grep -iE 'strict|content-security|x-frame|x-content|referrer|permissions|cross-origin'
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://cameronchase.net/api/contact-email   # expect 403
```
