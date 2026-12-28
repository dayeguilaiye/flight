# Deployment and recovery

Flight runs at `https://www.hitnrun.cn` on the existing Tencent Cloud k3s server (`tengxun`, `43.136.135.35`, Linux amd64). Traefik terminates HTTPS and cert-manager uses the `lets-encrypt` ClusterIssuer. The DNS A record for `www.hitnrun.cn` points to this server.

## Release flow

Work is committed straight to `main`; there are no pull requests. Application and deployment changes pushed to `main` run `.github/workflows/deploy.yml`: verification, image publication to `hkccr.ccs.tencentyun.com/dayeguilaiye/flight` (Tencent CCR, Hong Kong), and a Helm upgrade in namespace `flight`. **Actions → Flight → Run workflow**, selecting `main`, also starts a release.

Verification runs the frontend tests and production build, `go vet`, race-enabled Go tests, golangci-lint, Helm lint and shell syntax checks. It all happens in one job, so the executable that passed the checks is the one that ships: the image wraps `build/flight` (the frontend and Go API in one Linux amd64 executable) with CA certificates and the SQLite backup tool. A manual run from another branch stops after verification.

The workflow tags images with `sha-<commit>`; Helm deploys the returned immutable digest. The server cannot reach GHCR, and GitHub runners push to the Hong Kong CCR much faster than to Guangzhou. Runs are serialized per branch, and a queued deployment checks that its commit is still the current `main`. The workflow waits for readiness, then checks HTTPS, `/api/health`, frontend deep links and a JavaScript asset.

## First installation

Prerequisites: an SSH alias for the server, a signed-in GitHub CLI account with repository secret access, k3s with its `local-path` StorageClass, Helm 3, Traefik and the certificate issuer above.

```bash
bash deploy/bootstrap.sh tengxun 43.136.135.35
```

Bootstrap creates:

- The `flight` namespace and its `flight-deployer` service account, restricted to that namespace.
- The `flight-data` PVC, managed separately from application Helm releases.
- A `flight-runtime` Secret containing randomly generated `FLIGHT_ADMIN_PASSWORD` and `FLIGHT_MASTER_KEY`. Reruns preserve an existing Secret.
- The GitHub Actions secret `FLIGHT_KUBECONFIG`. Credentials pass through SSH and standard input without being printed.

Before the first Actions release, set up Tencent CCR (personal edition, Hong Kong region):

1. In the CCR console's Hong Kong region, create the namespace `dayeguilaiye` and set the login password under **访问凭证**. The username is the Tencent Cloud account ID.
2. Add the GitHub Actions secrets `CCR_USERNAME` and `CCR_PASSWORD` (**Settings → Secrets and variables → Actions**).
3. Keep the CCR repository private and create the pull Secret `ccr-pull` that the chart references. The password is read from the terminal and passed over standard input:

```bash
printf 'CCR password: '; stty -echo; IFS= read -r ccr_password; stty echo; echo
printf '%s\n' "$ccr_password" | ssh tengxun 'read -r p; kubectl -n flight create secret docker-registry ccr-pull --docker-server=hkccr.ccs.tencentyun.com --docker-username=<account-id> --docker-password="$p" --dry-run=client -o yaml | kubectl apply -f -'
unset ccr_password
```

Without this Secret the pod fails with `ImagePullBackOff`. After changing the CCR password, rerun the command above.

For a first local installation before the workflow is pushed, build and import the image into the single k3s node, then deploy the chart:

```bash
release_tag="bootstrap-$(date -u +%Y%m%dT%H%M%SZ)"
GOOS=linux GOARCH=amd64 bash scripts/build.sh
docker buildx build --platform linux/amd64 --load \
  -t "hkccr.ccs.tencentyun.com/dayeguilaiye/flight:$release_tag" .
docker save "hkccr.ccs.tencentyun.com/dayeguilaiye/flight:$release_tag" | gzip | \
  ssh tengxun 'gzip -d | sudo k3s ctr images import -'
tar -czf - -C deploy flight | ssh tengxun 'mkdir -p ~/flight-deploy && tar -xzf - -C ~/flight-deploy'
ssh tengxun "helm upgrade flight ~/flight-deploy/flight --install --namespace flight --set image.tag=$release_tag --wait --timeout 5m"
```

Use a new bootstrap tag for every changed build. Imported bootstrap images live on that node; the first successful Actions release replaces this reference with a registry digest.

After the first pod binds the PVC, preserve its underlying volume even if the claim is accidentally removed:

```bash
ssh tengxun 'pv=$(kubectl -n flight get pvc flight-data -o jsonpath="{.spec.volumeName}"); kubectl patch pv "$pv" -p '\''{"spec":{"persistentVolumeReclaimPolicy":"Retain"}}'\'''
```

Validate the installation:

```bash
ssh tengxun 'kubectl -n flight get pods,pvc,certificate'
bash scripts/smoke.sh https://www.hitnrun.cn
```

While a local resolver still caches an earlier DNS address, run `FLIGHT_SMOKE_RESOLVE=www.hitnrun.cn:443:43.136.135.35 bash scripts/smoke.sh https://www.hitnrun.cn`. This selects the destination IP while retaining normal hostname and TLS certificate verification. CI uses public DNS.

## Runtime and storage

`FLIGHT_DATA_DIR=/var/lib/flight` holds the SQLite database and all durable files. The `local-path` PVC uses server-local disk. Its requested 2 GiB is a provisioning request, not an enforced directory quota; monitor the host's free disk space.

The deployment has one replica and uses `Recreate`: an upgrade stops the old process before starting the new one. This causes a brief interruption and keeps startup migrations sequential. Readiness and liveness use `/api/health`; this endpoint checks HTTP process responsiveness. Startup must finish database initialization and migrations before HTTP starts.

The container runs as UID/GID 10001 with a read-only root filesystem, a writable data volume and a 64 MiB temporary volume. It requests 64 MiB RAM and has a 256 MiB limit. `FLIGHT_SECURE_COOKIES=true` marks login cookies HTTPS-only behind Traefik; local HTTP development defaults to false.

Retrieve the owner password when needed without committing it:

```bash
ssh tengxun 'kubectl -n flight get secret flight-runtime -o jsonpath="{.data.FLIGHT_ADMIN_PASSWORD}" | base64 -d'
```

### Access for AI agents (MCP)

`/api/v1/stardew/mcp` lets an AI agent read and change the Stardew helper's data. It answers 404 until `FLIGHT_MCP_TOKEN` (at least 32 characters) is set in the `flight-runtime` Secret. Generate it on the server, so the value is never printed, then restart the deployment to load it:

```bash
ssh tengxun 'kubectl -n flight patch secret flight-runtime --type merge -p "{\"stringData\":{\"FLIGHT_MCP_TOKEN\":\"$(openssl rand -hex 32)\"}}"'
ssh tengxun 'kubectl -n flight rollout restart deploy/flight'
```

Read it when adding the connector:

```bash
ssh tengxun 'kubectl -n flight get secret flight-runtime -o jsonpath="{.data.FLIGHT_MCP_TOKEN}" | base64 -d'
```

Connect with the server URL `https://www.hitnrun.cn/api/v1/stardew/mcp`:

- **Claude** (web, desktop and phone share the connector): Connectors → **Add** → **Add custom connector**, sign-in method **API key**, sent as **Authorization: Bearer**, and paste the token. Claude cannot change a connector's credentials afterwards; remove and add it again.
- **ChatGPT** (web only): add a custom MCP server, authentication **API key** with the **Bearer** header.

The token opens only this endpoint and is separate from the owner password. To revoke or rotate it, run the two commands above again and re-enter the new value in each agent; removing the key from the Secret turns the endpoint off. It is part of the runtime Secret, so backups contain it.

Keep the master key with the database backup: saved provider API keys depend on it for decryption. Changing the administrator password requires restarting the deployment; existing sessions remain valid until expiration unless the signing key changes. Changing the master key also affects encrypted provider credentials and requires an explicit data migration.

## Backups

Install and immediately test the daily backup:

```bash
bash deploy/install-backup.sh tengxun
ssh tengxun 'sudo systemctl status flight-backup.timer --no-pager; sudo journalctl -u flight-backup.service -n 20 --no-pager'
```

The timer runs at approximately 04:00 server time (Asia/Shanghai, UTC+8), catches up after downtime, and retains archives for seven days under `/var/backups/flight`. The script takes a consistent SQLite online backup, checks integrity, archives other files from the data root, and includes the matching runtime Secret. Archives are readable only by root. Failures are visible in the systemd service status and journal.

These snapshots protect against application/data mistakes on a working server. Keep another copy outside the server for recovery from disk or host loss. For example, stream an archive to a protected local directory:

```bash
umask 077
mkdir -p "$HOME/.local/share/flight/backups"
ssh tengxun 'sudo cat /var/backups/flight/flight-YYYYMMDDTHHMMSSZ.tar.gz' \
  > "$HOME/.local/share/flight/backups/flight-YYYYMMDDTHHMMSSZ.tar.gz"
```

A snapshot contains `flight.sqlite3`, `runtime-secret.json` and `files.tar.gz`. To restore, stop the Flight deployment, mount its PVC in a maintenance pod, replace the database and durable files from one snapshot, remove stale SQLite WAL/SHM files, and restore the matching Secret. Run a compatible application image, start the deployment and repeat the HTTPS smoke test. Test recovery on an isolated volume before replacing production data.

## Rollback and troubleshooting

```bash
ssh tengxun 'helm history flight -n flight'
ssh tengxun 'kubectl -n flight get pods; kubectl -n flight get events --sort-by=.lastTimestamp'
ssh tengxun 'kubectl -n flight logs deploy/flight --tail=100'
```

For a release whose database schema remains compatible with the previous application:

```bash
ssh tengxun 'helm rollback flight REVISION -n flight --wait --timeout 5m'
bash scripts/smoke.sh https://www.hitnrun.cn
```

Schema migrations are forward-only. Review migration compatibility before rollback; restore a matching snapshot when necessary. A failed rollout retains its release history and diagnostic state for this decision.

Helm uninstall leaves the separately managed PVC and runtime Secret intact. Keep the namespace and PVC for retained data. The backup archive also contains credentials; handle it as a secret.

To rotate CI access, delete only `flight-deployer-token`, then rerun `deploy/bootstrap.sh`. That revokes the old token and updates the GitHub secret. The application secret remains unchanged.
