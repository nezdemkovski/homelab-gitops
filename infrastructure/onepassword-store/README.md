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

The [shared stores](../infisical-shared-stores) connect the namespaces that
need RustFS, GHCR or Resend credentials to their production folders. The
Infisical database backup keeps a separate dependency on the 1Password copy
of the RustFS credentials so it can be restored before Infisical is available.
After a change, check a fresh ExternalSecret sync and the affected workload.
Keep migrated application values in Infisical. Before removing a 1Password
copy, compare the values and check that no live consumer reads that field.

Consolidated runtime credentials, including the GHCR username and token,
live in `homelab/prod:/shared`. ExternalSecrets reference individual keys
with absolute paths such as `/shared/GRAFANA_SERVICE_ACCOUNT_TOKEN`. The ESO
role lists the keys it can read in `/shared`. Database and storage credentials
stay in their existing folders.

## Vault layout

These Secure Notes in `Homelab` support Infisical bootstrap and recovery.

| Note | Purpose |
| --- | --- |
| `infisical` | Server credentials, PostgreSQL and Redis access, SMTP and the license |
| `synology-rustfs` | Access to the off-node PostgreSQL backups for recovery |
| `kubernetes` | Kubernetes access and the kubeconfig recovery attachment |
| `talos` | Talos access and the talosconfig recovery attachment |

Application runtime values live in `homelab/prod` in Infisical. The
`Homelab Tokens` note in `Homelab` groups tokens for manual use. 1Password
Connect has access to that vault. ESO references the bootstrap notes it needs.
Other credentials, attachments and operator notes remain in the `Private` vault.

## Database connections

Build connection strings from the service's current database credentials in
`homelab/prod` and the database host, port and name for that service.
Kubernetes clients use the Service DNS name. From a Mac, use
`kubectl --context admin@homelab port-forward` or the service's saved
`DB_PORT_FORWARD` command in 1Password when available. Use the forwarded
local host and port when building a URL for that session. URL-encode
credentials when placing them in a connection string.

## Local client configuration

See [global config paths and contexts](../../README.md#access). Recovery
attachments and client commands are recorded in the `kubernetes` and `talos`
Secure Notes. Preserve other contexts when restoring; never put configs in Git.
