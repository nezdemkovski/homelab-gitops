# Doop

Public URL: https://doop.nezdemkovski.cloud. One process serves the web client,
API, WebSocket rooms and OAuth MCP endpoint (`/mcp`) on port 4400. Keep one replica
and Recreate updates: rooms and upload tickets live in memory.

## Release

Flux installs the [community Helm chart](https://github.com/nezdemkovski/doop-kubernetes)
at the exact version in [helm-release.yaml](helm-release.yaml). The chart pins the
Doop image by digest. Review upstream migrations and released-client compatibility
for the exact new image before changing the chart version. Startup runs Drizzle
migrations. An incompatible schema change requires a compatible database backup
for rollback.

### One-time ownership handoff

Before merging the transition, verify a recent completed PostgreSQL backup and
schedule a short maintenance window when no Doop jobs are active. Mark the live
Deployment and Service to survive Kustomize inventory pruning:

```bash
kubectl --context admin@homelab -n doop annotate deployment/doop service/doop \
  kustomize.toolkit.fluxcd.io/prune=disabled --overwrite
```

Confirm both annotations before merging. Helm adopts the existing names and
Deployment selector. The rollout uses Recreate and the tunnel continues to use
`doop.doop.svc.cluster.local:4400`. After merging, verify the HelmRelease is
Ready, the app pod uses the expected digest, and the Service retained its ClusterIP.
Check the public sign-in endpoint, an existing asset, and a frame render.

For rollback, suspend the Doop Kustomization and revert the transition in Git.
Remove the HelmRelease and wait for it and the Doop pod to exit. Confirm that the
Flux GitRepository has fetched the revert before resuming the Kustomization.
Uninstall can briefly remove the Service. PostgreSQL, its backups, RustFS, and the
runtime Secret are managed separately from Helm.

## Data and secrets

CloudNativePG owns `doop-postgres`, with a 5 GiB Retain local-path volume. The
namespace and database have prune disabled. Daily backups run at 03:30 UTC,
with continuous WAL archiving and 30-day retention, in
`s3://cnpg-backups/doop-postgres` on the NAS. The first backup runs immediately.

Uploads and thumbnails use the private, versioned `doop-assets` RustFS bucket
at `http://10.77.77.190:9000`. The application proxies asset reads; the bucket
needs no public policy or separate tunnel route. Versioning preserves overwritten
or deleted objects, but the bucket still shares the NAS failure domain.

External Secrets reads runtime credentials from Infisical homelab/prod:

- `doop`: database credentials, signing secret, actor API key, admin email, registration domain.
- `synology-rustfs`: shared S3 credentials for assets and backups.
- `auth`: existing Resend SMTP key and verified sender.

Registration is limited to `nezdemkovski.com`, with mandatory email verification.
The verified configured admin gains the admin role. Create the account through
the UI; no preset login password exists. SMTP enables verification and resets.
No server-paid AI allowance or model key is configured. Connect an external MCP
agent or configure a model account in Doop to run real design tasks.

Network policies allow DNS, same-namespace traffic, CNPG operator management,
Kubernetes API access for database pods, NAS S3, public HTTP/HTTPS and Resend SMTP.
Only the tunnel may enter the app from another workload namespace.

## Canvas actors

Cloudflared routes exactly `/v1/socket` to `doop-actors:7100` before the Doop
catch-all. Keep the query string with the single-use grant. The app serves
`/ws` and all other public paths, and calls the runtime over ClusterIP.
The app and runtime share `DURABLE_ACTORS_API_KEY` from `doop-env`.

Enrollment is per account. Keep `signupCap: 0` during testing. The
[canvas-actors flag](https://github.com/doop-design/doop/blob/v0.20.0/scripts/feature-flags.ts)
affects new canvases and copies. Existing canvases stay in PostgreSQL.
Before removing the runtime, stop the app and use the matching upstream
`flags move-back` operation for every enrolled owner and owner of actor canvases.
Check that no canvases have `frame_store = 'actor'` before switching back.

Use chart 0.1.4 or newer for recovery. The app, runtime and export job share one image.
The runtime has one retained 10 GiB local-path claim, `doop-actors-data`.
Keep the export job image aligned with the chart's Doop version and digest.
At 03:40 UTC the job exports each actor's frames, components, revisions,
tokens and settings to `s3://cnpg-backups/doop-actors/YYYY-MM-DD/` on the NAS.
It rejects concurrent changes and checks each compressed file by reading it back.
Exports have no automatic expiration here. Each file contains a logical seed,
not the runtime journal. To recover content, restore the corresponding database
and assets in isolation, then feed the decompressed `seed` to an empty
`CanvasActor` with the recorded ID using the matching runtime. Split large seeds
into batches as in upstream `seedActorCanvas`. Verify edits before cutover.
For a complete checkpoint stop Doop, then the runtime, and snapshot the whole
claim together with PostgreSQL, assets and key references. See the
[chart restore guide](https://github.com/nezdemkovski/doop-kubernetes/blob/doop-0.1.4/docs/backup-restore.md).

## Upgrade verification (2026-11-15)

Upgraded from 0.12.0 to 0.14.0. The nine new SQL migrations were exercised on an
isolated clone of the existing database schema, with synthetic data confirming
that an existing model account survives and a second provider can be added for
the same user. The temporary database was removed. Before rollout, the live
application had 1 user, 5 canvases and 75 frames; the 03:30 UTC NAS backup was
complete and continuous WAL archiving was healthy.

The official desktop shell loads the server's web UI rather than shipping a
frozen copy of the model-account settings client. This release changes that
settings API to support multiple providers; refresh an already-open browser tab
after upgrading. Public origin, authentication settings, database, and S3 asset
location are preserved.
