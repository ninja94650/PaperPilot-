# PaperPilot self-hosted Collabora CODE

Run Collabora CODE on a Windows PC you already own. The container binds only to 127.0.0.1:9980; never expose port 9980 directly to the internet.

Requirements: Docker Desktop using Linux containers, a stable HTTPS tunnel or reverse proxy to this PC, and the public HTTPS origin configured server-side as PAPERPILOT_COLLABORA_ORIGIN. Set aliasgroup1 in compose.yaml to the exact PaperPilot main-app origin.

1. Copy .env.example to .env and replace the admin password with a long random value.
2. Review aliasgroup1 in compose.yaml and confirm the PaperPilot origin.
3. Run docker compose --env-file .env up -d.
4. Verify locally at http://127.0.0.1:9980/hosting/discovery.
5. Configure the tunnel to forward HTTPS to 127.0.0.1:9980. Set PAPERPILOT_COLLABORA_ORIGIN to its public HTTPS origin in the PaperPilot server environment only.

The PC must remain powered on and connected. If it is offline, Office editing is unavailable and files remain in PaperPilot. Collabora is not hosted by Vercel and does not consume its runtime/build quota.

WOPI access tokens are short-lived and stored only as hashes. Every save enters private documents-quarantine and is not promoted until the trusted ClamAV scanner approves it. Only one unscanned save is allowed per session. Do not commit .env or expose the Collabora admin credentials.
