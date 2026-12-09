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
