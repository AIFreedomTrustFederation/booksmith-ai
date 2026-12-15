# Mysterion: Living Knowledge

This change adds the Biozoe research and education library at `/mysterion`, with separate pages for Timelessness, The Eternal Now, The Living Spectrum, Tree of Emergence, and Proof-of-Resurrection. It is a local, read-only curriculum, not an AI service, scientific instrument, or economic protocol.

- **Evidence and provenance:** Each lesson identifies established findings, mathematical models, original hypotheses, and philosophical interpretations. Scientific evidence links to public sources. The proposed comparisons describe what outcomes would count against them. Keep categories explicit when editing `src/features/mysterion/content.ts`.
- **Visualizations:** Living Spectrum includes a driven, damped oscillator response. Tree of Emergence includes a parametrically generated torus. Each uses keyboard-operable controls, labeled numerical values, and no automatic motion or audio. Diagram colors do not claim optical, biological, or monetary measurements.
- **Routes and discovery:** The existing React Router basename is retained. The home page, desktop Ecosystem menu, mobile header, and footer add links without removing existing destinations. The Vite build hook emits a directory index for each new route, using the same base-aware app shell as the existing app. The GitHub Pages workflow and its existing route handling are unchanged.
- **Authority:** No changes to monetary policy, wallets, keys, custody, token issuance, validators, consensus, API contracts, workflow permissions, production infrastructure, or publishing.
- **Upstream sync:** The economy repository's [manual frontend sync](https://github.com/AIFreedomTrustFederation/Aether_Coin_biozonecurrency/blob/f7076b842a7326ae5da381bcb10967eafde355f8/.github/workflows/frontend-sync.yml) can replace Biozoe root build configuration and copy upstream frontend assets. It does not copy Biozoe's `src/`. Preserve the one-line Vite plugin registration during a future reviewed sync; verify all six static route shells and rerun Biozoe QA against the resulting exact commit. No sync was requested or run here.

## Verify locally

```sh
npm ci --no-audit
npm run lint
npm run typecheck
npm test
GITHUB_PAGES=true npm run build
npm run preview -- --host 127.0.0.1
```

With the Pages build, start at `/biozone-harmony-boost/`, then open Living Knowledge. Verify that each lesson opens using its own URL on reload, both model controls work with the keyboard, and unrelated existing links still work. For a root-hosted preview, build without `GITHUB_PAGES=true` and open `/mysterion`. GitHub Actions Local QA exercises lint, typecheck, tests, and the Pages build on pull requests; a pull request does not run the current Pages deployment workflow.

## Connected Eternal Now lab

The Eternal Now lesson brings the two kinds of Now, the symbolic color lattice, and the phase rule together. Its Tree of Emergence places the toroidal return around the trunk rather than in a separate illustration. Controls and presets are evaluated locally, without network calls, persistence, wallets, validator simulation, or automatic movement.

- **Green Now:** absolute distance between two toy projection summaries on the same normalized scale. A zero gap only means these summaries agree.
- **White Now:** the ideal of zero mismatch across five positively weighted symbolic channels. The UI uses equal weights for the weighted root mean square and maps its complement to coherence.
- **Proof-of-Resurrection:** the educational criterion requires circular phase distance and spectral error to be at or below their separate thresholds. A zero spectral error can fail phase; a nonzero error can pass both. Neither criterion demonstrates consensus, authorization, or safety.

The examples intentionally separate local balance, zero model error, and eligibility. No dynamics or convergence proof is implied. Cross-links lead to the combined lab while the existing isolated oscillator and torus demos remain available.

The [versioned bibliography](mysterion-bibliography-v1.md) distinguishes Federation research provenance from external scientific sources. The original five channel names are retained; they are not operational measurements in this lab.

## Circleunchain integration review

The [Federation Decision Record](decisions/FDR-CIRCLEUNCHAIN-0001.md) and [Circleunchain Standard v0.1 review candidate](circleunchain/standard-v0.1.md) keep the implemented educational kernel distinct from a proposed authenticated integration. The portable vectors run through the same math as the lessons; no API, wallet, capability, authority, or deployment settings were added.
