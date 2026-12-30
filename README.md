# How turbopack inline hydration script in NextJs 16.4.0 broke the CSP under Page router

## Reproduction steps

Basic counter example, press the button and the count increase.

I added a basic CSP to `next.config.ts`

The CSP has a `script-src` entry with a hash. Any hash would do, the point is that the CSP has at least one.

`npm run dev` => works like a charm, you can press the button and the count increase

`npm run build && npm run start` => 🚨 Broken!!! 🚨, you can press the button all you want but the count won't increase

## Explanation of the issue

This is because in NextJs `16.4.0` (16.3.8 was working just fine), NextJs now inlines a dynamic turbopack hydration script in every page. The script is unique per page, it's not possible to know in advance the hash and thus it's impossible to add it to the CSP.

By doing so, it completely screwed any `SSG` pages. It's not just the `Page` router that is affected by this issue, the `App` router also encounters this issue.

But, contrary to the `Page` router, the `App` router can get around this by creating a `nonce`. But then again it's not SSG anymore, it's `SSR` or `RSC` with a server instead of a CDN serving the files... You could use the experimental `SRI` (sub-resource-integrity) feature to hash these, but this is only available to the `App` router.

Basically, `SSG` is completely screwed as soon as your CSP doesn't allow `unsafe-inline` in the `Page` router. This is a huge security concern and it should be fixed ASAP.

## Workarounds

### Postbuild script

I made a postbuild script that:

1. Scans the `.next/` folder
2. Hashes those inlined turbopack hydratation scripts and add the hashes to the `.next/routes-manifest.json`

This did solve the issue in `local` (`dev` and `start`), but it doesn't work when deployed.

Whatever is being pushed to the preview deployment doesn't get the new CSP with the hashes.

Looking at the deployment's build logs, you can clearly see the script is being executed, but it doesn't translate to the preview build. The local build works fine, it's really anything deployed that doesn't pick up the new `routes-manifest.json`.

You can test this local solution by adding a postbuild step in the `package.json` to run `node ./generateTurbopackCspHashes.mjs`.

### Options available right now that work

1. Add `unsafe-inline`, which means you lower your security and open yourself to attacks
2. Remove the whole CSP, which means you remove the whole security from your site, leaving you even more exposed than `unsafe-inline`
3. Stay on NextJs `16.3.8`, which has many CVE opened already, we can also expect many more to come...
4. Spends hours of your free time (of which I don't have) to switch to the `App` router while NextJs still insist they're not abandoning the `Page` router

None of these options are good. Some could argue the `App` router is the future, but given there's a new CVE almost every day right now, and also that the `SRI` feature is still experimental right now, this is not a serious option for the time being...

The only real solution is for NextJs to revert their change made in `16.4.0` so the script is not inlined anymore. Or at least give `SSG` pages an option that doesn't lower our security level (maybe that SRI feature for the `App` router could be brought to the `Page` router side too).
