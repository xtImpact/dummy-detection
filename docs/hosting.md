# Hosting Dummy Detector for your guild

This guide puts Dummy Detector on a small rented server, so your guild can open it in a browser
from anywhere. Everyone types one shared password. You need no web hosting experience; every
command is given in full.

What you end up with:

- `https://dd.your-domain.com` (any address you own), with an HTTPS certificate that renews by
  itself.
- One shared password for the whole site. The browser asks for it once and remembers it until it
  is closed. The user name can be anything.
- Everyone works with the same log archive. Anyone with the password can open, pin and delete
  logs, the same as you can on your own computer.
- Your Warcraft Logs keys stay on the server. Browsers never see them. Note that everyone uses
  your API client, so its hourly point budget is shared by the guild.

How it fits together: two Docker containers. **app** is Dummy Detector itself: it serves the
pages, talks to Warcraft Logs and keeps the logs in a Docker volume. **caddy** is the front door:
it handles HTTPS and passes requests on to the app. Only Caddy is reachable from the internet.

---

## 1. What you need

| What | Notes |
|---|---|
| A Linux server (a "VPS") | 2 GB RAM and 20 GB disk is plenty. Any provider works (Hetzner, DigitalOcean, OVH, …), costs a few euros a month. Choose **Ubuntu 24.04**. Intel/AMD and ARM both work. |
| A domain name, or a subdomain of one you have | For example `dd.myguild.eu`. You need to be able to add a DNS record. |
| Your Warcraft Logs API client | The same two keys as in your local `.env` ([create one](https://www.warcraftlogs.com/api/clients) if needed). |
| An SSH client | Built into Windows: the `ssh` and `scp` commands in PowerShell. |

When you create the server, the provider gives you its **IP address** and either a root password
or a place to add your SSH key. Adding an SSH key is safer; the provider's help pages explain how.

## 2. Point your domain at the server

In your domain's DNS settings, add an **A record**:

| Type | Name | Value |
|---|---|---|
| A | `dd` (or whatever part comes before your domain) | the server's IPv4 address |

If the server also has an IPv6 address, add an **AAAA** record with it too. DNS changes can take
a few minutes up to an hour. You can check from PowerShell on your PC:

```powershell
Resolve-DnsName dd.myguild.eu
```

It should show the server's IP address.

## 3. Prepare the server

Log in from PowerShell (replace the IP address):

```powershell
ssh root@203.0.113.10
```

All the following commands in this step run **on the server**.

Install updates and Docker (Docker's official install script):

```bash
apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh
```

Turn on the firewall, letting in only SSH and the web:

```bash
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443
ufw --force enable
```

## 4. Copy Dummy Detector to the server

**From your PC**, in PowerShell, in the Dummy Detector folder, pack the current version (only
committed files, without your logs or keys) and copy it over:

```powershell
git archive --format=tar.gz -o dummy-detector.tar.gz HEAD
```

```powershell
scp dummy-detector.tar.gz root@203.0.113.10:
```

**On the server**, unpack it:

```bash
mkdir -p ~/dummy-detector
tar -xzf ~/dummy-detector.tar.gz -C ~/dummy-detector
cd ~/dummy-detector
```

Once the project is on GitHub, `git clone <address> ~/dummy-detector` does the same.

## 5. Fill in the settings

Still on the server, in `~/dummy-detector`, make your settings file from the example:

```bash
cp .env.example .env
openssl rand -base64 18
```

The second command prints a random password you can use. Open the file:

```bash
nano .env
```

Fill in all four values:

```
WCL_CLIENT_ID=your-client-id
WCL_CLIENT_SECRET=your-client-secret
DOMAIN=dd.myguild.eu
SITE_PASSWORD=the-password-you-picked
```

Save with `Ctrl+O`, `Enter`, and close with `Ctrl+X`. Keep the file private:

```bash
chmod 600 .env
```

## 6. Start it

```bash
docker compose up -d --build
```

The first time takes a few minutes: it builds the app and Caddy gets the HTTPS certificate.
Check that both containers are up:

```bash
docker compose ps
```

Both should be `running`, and app should be `(healthy)` after a little while. Now open
`https://dd.myguild.eu` in your browser. It asks for a user name and password: type anything as
the name and your `SITE_PASSWORD` as the password.

Share the address and the password with your guild.

## 7. Bring your existing logs along (optional)

The server starts with an empty archive. To copy the logs you already have on your PC, pack the
`data` folder **on your PC**:

```powershell
tar -czf dd-data.tar.gz -C data .
```

```powershell
scp dd-data.tar.gz root@203.0.113.10:
```

Then **on the server**, load it into the app's storage and restart the app. The last part of the
long command gives the files to the app and takes away the "anyone may write" permissions that
Windows' `tar` stores:

```bash
cd ~/dummy-detector
docker compose stop app
docker run --rm -v dummy-detector-data:/data -v ~/dd-data.tar.gz:/dd-data.tar.gz alpine \
  sh -c "tar -xzf /dd-data.tar.gz -C /data && chown -R 1000:1000 /data && chmod -R u+rwX,go-w /data"
docker compose start app
```

---

## Day to day

**Update to a new version.** Copy and unpack the new archive like in step 4 (your `.env` is
kept, because the archive does not contain one), then rebuild:

```bash
cd ~/dummy-detector
tar -xzf ~/dummy-detector.tar.gz -C ~/dummy-detector
docker compose up -d --build --force-recreate
```

**Change the password.** Edit `SITE_PASSWORD` in `.env`, then restart the app with it:

```bash
docker compose up -d --force-recreate app
```

Everyone needs the new password; browsers that remembered the old one ask again.

**See what the app is doing** (press `Ctrl+C` to stop watching):

```bash
docker compose logs -f app
```

**Back up the logs.** This writes a dated archive into the current folder; copy it somewhere
else from time to time:

```bash
docker run --rm -v dummy-detector-data:/data -v "$PWD":/backup alpine \
  tar -czf /backup/dd-data-$(date +%F).tar.gz -C /data .
```

To restore one, use the commands of step 7 with that file.

**Stop or restart everything:**

```bash
docker compose down
docker compose up -d
```

`down` keeps the logs and certificates; they live in Docker volumes. Only
`docker compose down -v` deletes them, so don't use `-v` unless you mean it.

Stored logs are deleted 30 days after anyone last opened them, unless they are pinned, the same
as on your own computer.

---

## Using Podman instead of Docker

Everything works the same with Podman and `podman-compose`: write `podman` where the guide says
`docker`, for example `podman compose up -d --build`. The `--force-recreate` in the update and
password commands matters with Podman: without it, `podman-compose` keeps the old container
running. Podman ignores the image's health check, so `podman compose ps` shows no "(healthy)".

## Trying the hosted version on your own PC

To see the production build without a server, in PowerShell in the Dummy Detector folder:

```powershell
npm run build; npm run build:server
```

```powershell
$env:SITE_PASSWORD = 'try-it'; npm start
```

Open <http://localhost:8080> and use the password `try-it`. It uses your local `.env` keys and
your normal `data` folder. Stop it with `Ctrl+C`. Your normal `npm run dev` / `start.cmd` setup
is unchanged.

## When something goes wrong

| What you see | What to do |
|---|---|
| The browser says the site cannot be reached | Check the DNS record (step 2) and that the firewall lets in 80 and 443 (step 3). `docker compose ps` should show caddy running. |
| A certificate warning, or `docker compose logs caddy` mentions failed challenges | DNS did not point at the server yet when Caddy started. Wait until `Resolve-DnsName` shows the right address, then `docker compose restart caddy`. |
| `docker compose up` stops with "set DOMAIN in .env" | `DOMAIN` is empty in `.env`. |
| The app keeps restarting, and its log mentions `SITE_PASSWORD` | `SITE_PASSWORD` is empty in `.env`. The app refuses to run on the internet without one. |
| "Too many wrong passwords" | That address typed a wrong password 10 times. It can try again after 15 minutes. |
| Opening a log says the Warcraft Logs keys are missing | `WCL_CLIENT_ID` or `WCL_CLIENT_SECRET` is empty in `.env`. Fix it, then `docker compose up -d --force-recreate app`. |
| The build fails with "Killed" or out of memory | The server has too little memory for the build. Use one with 2 GB, or add swap space. |

## Settings reference

The app reads these environment variables. `compose.yaml` sets the first group for you.

| Variable | Default | Meaning |
|---|---|---|
| `HOST` | `127.0.0.1` | Address to listen on. Anything other than this computer requires `SITE_PASSWORD`. |
| `PORT` | `8080` | Port to listen on. |
| `DATA_DIR` | `./data` | Where logs and downloads are stored. |
| `TRUST_PROXY` | off | `1` when a reverse proxy (Caddy) is in front, so wrong-password limits apply per visitor. |
| `SITE_PASSWORD` | none | The shared password. Without it the site only answers on this computer. |
| `WCL_CLIENT_ID`, `WCL_CLIENT_SECRET` | none | Warcraft Logs keys, from `.env` or the environment. |
| `DOMAIN` | none | Used by Caddy only: the site's address. |
| `ALLOW_OPEN` | off | `1` lets the app listen beyond this computer without a password. Only for a private network you trust. |
