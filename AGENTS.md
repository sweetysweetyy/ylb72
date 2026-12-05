<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Imported application architecture

- Preserve the imported TanStack feature modules, routes, authentication boundaries, assets and provider integrations; an import is not a redesign.
- Keep the target-pinned TanStack and hosting package versions when importing dependencies; the preview and deployment depend on these platform versions.
- Keep existing server-only Lovable AI calls and database configuration until the supported database attachment is completed; this avoids changing production behavior or writing to the wrong database.
- Lab assistant actions live in per-app aura-actions.server modules registered in assistant-more-actions; reuse executeToolOnce for targeted writes and normalize fingerprints before claiming to prevent concurrent retries without changing action names.
- SKY Chuck assistant calls authorize ownership before decrypting, disallow credential/routing header overrides, disable HTTP retries and redirects, and redact before logging or storing replay results so external writes and secrets stay contained.
- Cross-app bridge/cross actions use cross-app-rules.server for strict inputs and explicit read/write classification; authorize rows and foreign references directly (SkyTalky membership, active accounting company membership, PulseSupport owner_id), unwrapping only the legacy user_id proxy while preserving the underlying RLS client, because these resources do not share a universal owner column.
- Commerce, lab-operation and workflow action groups are wrapped by hardenToolGroup (strict inputs, executeToolOnce for writes); state transitions with native conditional guards are listed as exemptions because replaying a stale result would be wrong.
