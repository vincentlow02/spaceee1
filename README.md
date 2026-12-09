# Spaceee

Spaceee is a Next.js App Router application for exploring interior spaces with
selected materials. The main experience combines camera-based material
recognition, AI image generation, a saved-space library, and an exhibition
controller/display pair.

## Requirements

- Node.js 20.9 or later and npm.
- Supabase project configuration for authentication, history, and persisted
  generation.
- A server-side Qwen API key for live image generation. Provider requests may
  incur charges.

## Local development

Install dependencies and configure `.env.local` using the variable names below.
Never commit `.env.local` or copy secret values into source control.

| Variable | Use |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL used by the browser and server. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key used by the browser and server. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase operations, including generation persistence. Keep secret. |
| `QWEN_API_KEY` | Server-only image-generation provider key. Live generation can incur charges. |
| `NEXT_PUBLIC_TEACHABLE_MODEL_VERSION` | Defaults to the bundled `spaceee-material-v1` camera model. Set to `legacy` and rebuild to use the previous model URL. |
| `NEXT_PUBLIC_TEACHABLE_MODEL_URL` | Public Teachable Machine model URL used in `legacy` mode. |

Exhibition administration and optional queued generation require additional
configuration. Follow the relevant operational documentation rather than
guessing values:

- [Exhibition connection and admin](./docs/EXHIBITION_CONNECTION_ADMIN.md)
- [iPad and display deployment](./docs/IPAD_DISPLAY_DEPLOYMENT.md)
- [Generation queue worker](./docs/GENERATION_QUEUE_WORKER.md)
- [Generation configuration matrix](./docs/GENERATION_CONFIGURATION_MATRIX.md)

Start the local server:

```bash
npm run dev
```

The app is served at `http://localhost:3000`. Important routes include `/` and
`/space-selection` for the workspace, `/control` for the exhibition controller,
`/display` for the exhibition screen, and `/auth/callback` for authentication.
Diagnostic and preview routes are also present; some can reach live generation
code, so do not treat them as offline demos.

## Validation

```bash
npm test
npm run lint
npm run build
```

`npm test` runs the Node test suite with the repository's paid-network guard.
Browser tests run separately with:

```bash
npm run test:browser
```

The browser suite starts a local development server when
`SPACEEE_E2E_BASE_URL` is not set. Tests use local fixtures; they do not verify
live provider behavior, production Supabase state, or physical exhibition
hardware.

## Deployment

Deployments require the matching Supabase configuration and migrations, plus
server-only provider and service-role secrets. The exhibition deployment guide
documents additional controller/display setup and operational limits. Verify
the target environment and migration state before deploying; this README does
not assert production readiness or authorize a deployment.

## Project guidance

- [Current architecture](./docs/architecture/01-current-architecture.md)
- [AI engineering guidance](./docs/AI_ENGINEERING.md)
- [Agent instructions](./AGENTS.md)
- [Supabase migration history](./docs/supabase-history.md)
