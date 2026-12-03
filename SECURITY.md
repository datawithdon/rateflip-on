# Security

RateFlip ON is a static site with no backend, accounts, cookies, analytics or storage.

## Data and network

- **Usage files never leave the device.** The file is read with the File API and parsed in the page. Nothing is written to `localStorage`, IndexedDB or cookies. Reloading the page forgets it.
- **The page cannot phone home.** The Content-Security-Policy is `default-src 'none'` with `connect-src 'none'`. Scripts, styles, images and the manifest load from this site only. There are no third-party scripts, fonts or images.
- **Requests carry no referrer** (`<meta name="referrer" content="no-referrer">`).

## Hardening in the code

- No `innerHTML`, `eval`, inline scripts or inline styles. All text is rendered with `textContent`.
- Trusted Types are required (`require-trusted-types-for 'script'`); the only policy allows `sw.js`.
- File content is untrusted: dates, times and numbers go through strict parsers (impossible dates such as Feb 31 and timestamps outside 2000–2099 are dropped), negative, non-numeric and implausible (≥ 1,000 kWh per hour) values are dropped, and files over 60 MB are refused.
- **No regex denial-of-service.** Every regular expression runs on input capped first: CSV lines at 4,096 characters, fields at 64, XML elements at 4,096. XML elements are found in one forward pass, so an unclosed tag can't cause rescanning. A 60 MB worst-case file parses in about 2 seconds or less (`tests/security.test.js`).
- The XML is read without an XML parser, so there's no entity expansion or external-entity loading.
- The app refuses to run inside a frame.

## Known limits

- **Shared origin.** GitHub Pages serves every `datawithdon.github.io/*` project from one origin, so they share the Cache Storage API. RateFlip ON stores no user data, but a compromised app on that origin could tamper with its cached files. For the strongest isolation, self-host it on its own domain.

## Reporting

Please open a private security advisory on the GitHub repository rather than a public issue.
