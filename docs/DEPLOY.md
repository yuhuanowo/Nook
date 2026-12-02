# Deploying Nook to Dokploy

Target: `https://study.yuhuanstudio.com` on a self-hosted Dokploy instance. Two services: `postgres` (Postgres 17) and `web` (this Next.js app). TLS is terminated by Dokploy/Traefik; the app serves plain HTTP on port 3000.

Images are built by `.github/workflows/deploy.yml` on every push to `main` and pushed to GHCR:

- `ghcr.io/<owner>/<repo>:latest` and `:<sha>`: the runtime image (`web`).
- `ghcr.io/<owner>/<repo>:migrate`: a one-off image that runs `drizzle-kit migrate`.

Note: the GHCR path is lowercased by CI. Use the lowercase form (for example `ghcr.io/yuhuan/nook`) everywhere below.

## 1. Create the project

1. In Dokploy, create a project named `nook`.
2. Inside it, add a **Database → PostgreSQL** service named `postgres`.
   - Version: 17.
   - Database / user: `nook`. Set a strong password.
   - Do not expose a public port. The app reaches it over Dokploy's internal network.
   - Note the **internal host** Dokploy shows (usually the service name, e.g. `nook-postgres-xxxx`) and the internal port `5432`.

## 2. Create the web application

1. Add an **Application** named `web` in the same project.
2. Source: **Docker** → image `ghcr.io/<owner>/nook`, tag `latest`.
   - If the GHCR package is private, add GHCR registry credentials (a GitHub account and a PAT with `read:packages`) under Dokploy's Registry settings and select them here.
   - Alternative: Git source plus the repo's `Dockerfile`, build type Dockerfile. Either works; the GHCR image is what CI already builds.
3. Port: container port `3000`.
4. Environment variables (Environment tab). Use the values from `.env.example`:

   ```
   DATABASE_URL=postgres://nook:<password>@<postgres-internal-host>:5432/nook
   BETTER_AUTH_SECRET=<openssl rand -base64 32>
   BETTER_AUTH_URL=https://study.yuhuanstudio.com
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   GITHUB_CLIENT_ID=...
   GITHUB_CLIENT_SECRET=...
   ANTHROPIC_API_KEY=...
   CWA_API_KEY=...
   NEXT_PUBLIC_APP_URL=https://study.yuhuanstudio.com
   ```

   `NEXT_PUBLIC_APP_URL` is inlined at build time. Changing it later requires a rebuild with the matching build arg, not just a Dokploy env change.
   Do not set `HOSTNAME` or `PORT`; the image sets `HOSTNAME=0.0.0.0` and `PORT=3000`.

5. Music library (optional, for self-hosted tracks): add a Dokploy **Volume / Mount** of a named volume or host path at `/app/public/music/files`. This keeps the tracks out of the image.

## 3. Domain and HTTPS

1. In the `web` application, open **Domains** and add `study.yuhuanstudio.com`.
   - Container port: `3000`.
   - HTTPS: on. Certificate: Let's Encrypt.
2. Point DNS for `study.yuhuanstudio.com` at the Dokploy host (A record, or the CNAME Dokploy shows).
3. Wait for the certificate to issue, then open `https://study.yuhuanstudio.com` and confirm it loads.

## 4. Configure OAuth callbacks

In Google Cloud Console and GitHub OAuth app settings, set the redirect URIs to:

- `https://study.yuhuanstudio.com/api/auth/callback/google`
- `https://study.yuhuanstudio.com/api/auth/callback/github`

## 5. Run database migrations (once per release that changes the schema)

The runtime image does not contain `drizzle-kit`, so migrations use the `:migrate` image. Run it as a one-off container on the same Dokploy network as Postgres:

```sh
docker run --rm \
  --network <dokploy-network-that-contains-postgres> \
  -e DATABASE_URL='postgres://nook:<password>@<postgres-internal-host>:5432/nook' \
  ghcr.io/<owner>/nook:migrate
```

Find the network name with `docker inspect <postgres-container> --format '{{json .NetworkSettings.Networks}}'` on the Dokploy host. Run this before the new `web` version goes live when a release adds migrations. Migrations are idempotent, so re-running is safe.

## 6. Wire up automatic redeploys

1. In the `web` application in Dokploy, open **Deployments → Webhook** and copy the webhook URL.
2. In the GitHub repo, go to **Settings → Secrets and variables → Actions → New repository secret**. Name it `DOKPLOY_WEBHOOK_URL` and paste the URL.
3. Optional: under **Variables**, add `NEXT_PUBLIC_APP_URL` (default `https://study.yuhuanstudio.com`) if it ever changes.

After this, each push to `main` runs typecheck and tests, pushes the image, then calls the webhook. Dokploy pulls `:latest` and redeploys. If the secret is empty, the redeploy step is skipped and you redeploy from the Dokploy UI.

Order for a release that includes migrations: CI pushes the image, you run step 5 with the `:migrate` tag, then the webhook (or Dokploy redeploy) rolls `web` forward.

## Local parity

```sh
cp .env.example .env   # fill in secrets; set POSTGRES_PASSWORD
docker compose up -d --build
```

This runs the same `runner` image with a `postgres:17-alpine` service and named volumes `pgdata` and `music`. The app is at `http://localhost:3000`.

## Troubleshooting

- **Healthcheck failing:** the image checks `http://127.0.0.1:3000/` with wget. Check `docker logs` for startup errors, most often a missing env var.
- **`DATABASE_URL` errors:** confirm the host is the Postgres service's internal name, not `localhost`.
- **OAuth `redirect_uri_mismatch`:** the callback URLs in step 4 must match `BETTER_AUTH_URL` exactly.
- **Client shows the wrong origin:** `NEXT_PUBLIC_APP_URL` is baked at build time; rebuild the image.
