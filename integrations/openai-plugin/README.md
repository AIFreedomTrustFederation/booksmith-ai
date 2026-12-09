# Booksmith AI connected public plugin — release gate

This is a NEW remote MCP submission, separate from the private skills-only edition. The stable package identifier is booksmith-ai-connected (2.0.0). No fixed bearer tokens, client secrets, reviewer passwords, hooks or app references in the archive. This directory is source, not proof of a live service or a submission-ready release.

## Existing dependency
Website PR #99 merged at cafc52dee0c94f6d9abdfb30a4f4f8091c4c5bcc. Its legal pages still contain draft/adoption and confidential-support notices. Verify actual public HTTPS pages, effective policy and operator details, monitored confidential support and deletion/retention evidence before release. The existing website gateway implements booksmith.* tools with custom bearer sessions; it does not implement OAuth authorization endpoints in the inspected entrypoint. Do not turn off auth.

## Required server work (existing Federation Identity and gateway)
- Implement or integrate standards-compliant OAuth 2.1 authorization code with PKCE S256, exact redirect allowlist, state, short-lived single-use codes, resource/audience and scope binding, revocation and appropriate refresh handling, metadata discovery and WWW-Authenticate challenge. Use a vetted implementation/provider with the existing account IDs and author workspaces, not a second identity store. Choose registered client, DCR or CIMD based on actual supported provider; confirm OpenAI callback from dashboard.
- Make OAuth tokens authorize only the matching workspace and scopes; test two independent accounts, insufficient scope, revocation, code replay, wrong audience, invalid PKCE, unauthorized access and existing app compatibility.
- Publish tool annotations as explicit booleans readOnlyHint, destructiveHint, openWorldHint, classify overwrites/revision acceptance/rejection and citation removal conservatively, minimize returned data, enforce authorization server-side. Check tool name and schema compatibility in actual dashboard scan; update review cases only to real scanned names.
- Deploy exact verified gateway revision; test anonymous HTTPS and OAuth flow in ChatGPT. Never expose manuscripts anonymously or use auth type none.
- Host exact portal-issued challenge at the specified .well-known/openai-apps-challenge URL; do not guess or overwrite another challenge.
- Create isolated reviewer account with synthetic Review Garden fixture, no private user data; supply credentials and login instructions ONLY through secure dashboard. Execute five positive and three negative cases in sequence, record actual results and real demo recording with supported platforms, upload accessible demo URL.

## Build
Run python3 integrations/openai-plugin/build.py --config /secure/path/booksmith-release.json --output dist/booksmith-ai-connected-2.0.0.zip after commissioning. Config keys: mcp_url, authorization_url, token_url, client_mode (provided/dcr/cimd), client_id (provided), registration_url (dcr), demo_recording_url. All URLs must be real production HTTPS endpoints, no credentials. Also require explicit evidence flags legal_adopted, public_urls_verified, oauth_verified, review_cases_verified, demo_verified, tool_annotations_verified, each true only after independent verification. The builder is a structural gate, not an independent attestation; do not fabricate flags. Do not commit credentials. Run python3 integrations/openai-plugin/build.py --self-test for deterministic offline validation. The build creates a portable Agent Plugins package, no legacy manifest or hooks. Upload as a NEW remote MCP submission, not an update to skills-only. Complete identity, domain verification, tool scan, skill safety scan and policy attestations in the portal. Review findings before submission.

Official references:
- https://developers.openai.com/plugins/deploy/submission
- https://developers.openai.com/plugins/deploy/submission-errors
- https://developers.openai.com/plugins/plugin-guidelines
- https://developers.openai.com/plugins/build/plugins
- https://developers.openai.com/plugins/deploy/app-review

## Release train and evidence custody (2026-12-09)

The upload, connection setup, review, and publication phases are distinct. Initial upload needs a real stable MCP endpoint and auth settings; domain challenge and scans may only become available after the initial upload. Never assert completion of a dashboard step that cannot yet be performed. This repository's production build intentionally requires live engineering evidence before creating a submission candidate; the dashboard identity, exact challenge, reviewer credentials and review approval remain external gates. No automated job is authorized to submit, publish or alter verified developer identity.

Run `python3 integrations/openai-plugin/preflight.py --output preflight.json` from a network that can reach production. Its anonymous requests test legal page identity, draft markers, and the MCP 401 discovery challenge; HTTP 200 alone is not sufficient. The manually dispatched package workflow archives this report even on failure. It does not prove support delivery, consent, OAuth exchange, data erasure, or legal adoption.

Maintain a redacted exact-commit evidence index with timestamp, source SHA, test name, result, reviewer, and immutable artifact digest. The release operator must confirm each build flag against that evidence. Fixture tests are not live results. Never put a real review account, bearer token, private manuscript, or raw identity evidence in a public artifact.

Dependency: website PR #100 adds explicit safety hints to the 20 existing tools; wait for independent review, deployed exact commit and the directory tool scan. OAuth implementation remains a distinct existing-Federation-Identity workstream. Use an audited provider/library and the actual callback URL, do not create a parallel password database or hand-roll cryptography.

## Beyond v2: author-controlled publishing interoperability

Keep the initial review surface narrow, with actual private book, chapter, revision, source and export operations. Future increments can add opt-in revision diffs, citation provenance, multilingual manuscript accessibility, manuscript export validation, offline/online synchronization, and narrowly scoped collaborator permissions. Each is a separate capability with review cases, least privilege, no automatic publication and no false claims of implementation. Reuse Federation Identity, Booksmith's actual runtime, and the shared release validators. Aetherion and Mysterion must not inherit access to an author's workspace merely because they are Federation agents.

## Public release decision

Do not merge this feature PR as a completed release until the owner-directed evidence gates have been reconciled. Record any remaining blocker in issue #82 and the PR. After acceptance, integrate the exact tested source into main, build deterministically from that commit, verify archive digest and the extracted file list, and upload through the verified developer identity. Never use a skills-only update to add the first remote MCP connection.
