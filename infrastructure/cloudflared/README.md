# Cloudflared

Flux reconciles cloudflared after Cilium and Infisical Gateway. Public routes
are declared in `charts/cloudflared/values.yaml`. External Secrets reads
`CLOUDFLARE_TUNNEL_CREDENTIALS` from `homelab/prod:/cloudflared` in Infisical.

The Deployment pod template includes a checksum of the generated ConfigMap, so
changing a route rolls both replicas automatically. After route changes, wait
for both replicas and tunnel connections, then test every affected hostname.
