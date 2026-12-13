# 1Password secret store

External Secrets uses the in-cluster 1Password Connect service through the
`onepassword` store for Infisical bootstrap. The bootstrap Secrets named
`op-credentials` and `onepassword-connect-token` are intentionally not stored
in Git and must remain in the `external-secrets` namespace.

## Infisical Kubernetes Auth

Each application SecretStore reads its own folder under `homelab/prod`. ESO
logs in as the Infisical machine identity `homelab-eso` using the short-lived JWT
that Kubernetes projects into the `external-secrets/external-secrets` pod.
Kustomize generates the Secret required by the ESO schema from the public
identity ID. The actual JWT is rotated by Kubernetes.

The identity uses the `eso-folder-reader` project role, with `describeSecret`
and `readValue` on the exact `secretsPath` values of the application
SecretStores in the `prod` environment. To add a service, create its folder and
add that exact path to the role. The identity has the organization role
`no-access`. Its Kubernetes Auth allowlist is the ESO namespace and
ServiceAccount above, with audience `https://10.77.77.44:6443` and 900-second
Infisical access tokens. Infisical stores the identity, role and Gateway
registration in PostgreSQL.

The [Gateway manifests](../../apps/infisical-gateway) deploy
`homelab-eso-reviewer` on an internal ClusterIP. The Gateway's ServiceAccount
has only the additional Kubernetes permission needed to create TokenReviews.
Its enrollment uses a single-use token supplied through the
`infisical-gateway-enrollment` Kubernetes Secret. The Gateway stores its
enrollment state on `infisical-gateway-data`. If that volume is lost, revoke
the old enrollment in Infisical and generate a new single-use token for the
same Gateway before starting the replacement pod.

Infisical startup credentials, its license, and the credentials needed to
recover its PostgreSQL backup stay in 1Password. ESO can read them before
Infisical starts. Gateway and application secret sync use the in-cluster
Infisical Service. Cloudflared and Flux notifications can obtain their
credentials after Infisical starts. Use cluster access or a local port-forward
to administer Infisical during recovery while the tunnel is down.

The [shared stores](../infisical-shared-stores) expose the `/synology-rustfs`,
`/ghcr` and `/resend` production folders to the namespaces that use them. The
Infisical database backup keeps a separate dependency on the 1Password copy
of the RustFS credentials so it can be restored before Infisical is available.
After a change, check a fresh ExternalSecret sync and the affected workload.
Keep migrated application values in Infisical. Before removing a 1Password
copy, compare the values and check that no live consumer reads that field.

## Vault layout

The `Homelab` vault has one active Secure Note per service, without tags.
Keep application keys, database credentials and registry credentials in sections
of that item rather than separate `*-postgres`, `*-redis` or `*-ghcr` items. Shared services retain
their own item: for example, `synology-rustfs` owns backup storage credentials;
consumers reference that item instead of copying the credentials.

Use unique field labels within an item; External Secrets selects those labels.
Application-specific API keys keep their existing descriptive names. Database
and registry fields use these labels:

| Section | Fields |
| --- | --- |
| PostgreSQL | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_URL` |
| PostgreSQL access from a Mac | `DB_PORT_FORWARD`, `DB_LOCAL_URL` |
| PostgreSQL read-only account | `DB_READER_USER`, `DB_READER_PASSWORD`, `DB_READER_URL` |
| Redis | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_URL` |
| ClickHouse | `CLICKHOUSE_HOST`, `CLICKHOUSE_PORT`, `CLICKHOUSE_DATABASE`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`, `CLICKHOUSE_URL` |
| Container registry | `GHCR_USER`, `GHCR_TOKEN` |

Passwords, tokens and connection strings containing credentials are concealed
fields. URL-encode credentials in connection strings. `DB_URL` uses Kubernetes
service DNS and is reachable from the cluster. From a Mac, run the item's
`DB_PORT_FORWARD` command, then connect with `DB_LOCAL_URL` while the forwarding
session is open. Commands use `kubectl --context admin@homelab` and the global
`~/.kube/config`, without repository paths. PostgreSQL forwarding uses local port
`15432`; stop the previous session before forwarding another service.

`amela` includes backend, frontend, PostgreSQL and registry fields. `auth`
includes PostgreSQL and Redis. `nezdemos` includes API, WHOOP and database reader
credentials. Grafana MCP tokens live under `/grafana` in Infisical. Database
reader credentials belong to the database's service. Tunnel credentials live
in `/cloudflared` and notification credentials live in `/flux` in Infisical.
`onepassword` owns the
ESO service-account credentials.
Recovery attachments remain in the separate `kubernetes` and `talos` items.

FNPC, Nezdemos and NocoDB are not deployed in the current cluster. Their saved
connection details are historical, marked by `DB_STATUS`, and must be verified
before reuse. Old charts outside this repository may still default to retired
item names; supply the canonical item and field labels before redeploying them.

When reorganizing items, populate the destination first, update references in
Git, reconcile Flux and force-refresh the affected ExternalSecrets. Verify Ready
conditions and unchanged consumer Secret data before archiving source items.
Keep archived items recoverable; do not permanently delete them as part of cleanup.

## Local client configuration

See [global config paths and contexts](../../README.md#access). Recovery
attachments and client commands are recorded in the `kubernetes` and `talos`
Secure Notes. Preserve other contexts when restoring; never put configs in Git.
