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

The `Homelab` vault holds five Secure Notes for bootstrapping and recovering
Infisical.

| Note | Purpose |
| --- | --- |
| `infisical` | Server credentials, PostgreSQL and Redis access, SMTP and the license |
| `synology-rustfs` | Access to the off-node PostgreSQL backups for recovery |
| `onepassword` | Credentials for accessing the bootstrap vault |
| `kubernetes` | Kubernetes access and the kubeconfig recovery attachment |
| `talos` | Talos access and the talosconfig recovery attachment |

Application runtime values live in `homelab/prod` in Infisical. Other credentials,
attachments and operator notes remain in 1Password's `Private` vault.

## Database connection strings

Look up connection strings for manual use in `homelab/maintenance:/<service>`
in Infisical. The ESO identity reads from `prod`. The transferred fields keep
their existing names, including `DB_URL`, `DB_LOCAL_URL`, `REDIS_URL` and
`CLICKHOUSE_URL`.

`DB_URL` uses Kubernetes service DNS. From a Mac, use the service's saved
`DB_PORT_FORWARD` command in 1Password when available, then connect with
`DB_LOCAL_URL` from Infisical while forwarding is running. Use the
`admin@homelab` context and the global `~/.kube/config` for forwarding.
PostgreSQL forwarding uses local port `15432`. Stop the previous session
before forwarding another service. Verify strings marked historical before reuse.

When moving credentials, verify that the destination matches and that a recent
off-node Infisical backup has completed before removing the old copy.

## Local client configuration

See [global config paths and contexts](../../README.md#access). Recovery
attachments and client commands are recorded in the `kubernetes` and `talos`
Secure Notes. Preserve other contexts when restoring; never put configs in Git.
