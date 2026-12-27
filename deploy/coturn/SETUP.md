# TURN server for Vinner calls (coturn)

Calls are direct between the two devices when possible. On mobile data and many office or hotel Wi-Fi networks a
direct connection is blocked, and the call needs a relay: a TURN server. This sets up **coturn** (free, open source).

## 1. A server
Any small Linux VM with a **public IP** and Docker. 1 vCPU and 1 GB RAM is enough to start.
- Pick a region close to your clients (Mumbai, Hyderabad or Singapore).
- **Bandwidth is the real cost:** a relayed video call uses roughly 1 to 2 Mbps each way, per person. Check the
  provider's included traffic.
- Keep it separate from the web app if you can; it's simpler for the ports.

## 2. A domain name
Point a DNS **A record** such as `turn.vinner.club` at the server's public IP.

## 3. Open the firewall (cloud security group and the VM's own firewall)
| Port | Protocol | For |
|---|---|---|
| 3478 | UDP and TCP | TURN |
| 5349 | TCP | TURN over TLS (strict networks) |
| 49160 to 49999 | UDP | the relayed audio and video |
| 80 | TCP | only while getting the certificate |

## 4. Certificate (for TURN over TLS)
```sh
sudo apt install -y certbot docker.io docker-compose-plugin
sudo certbot certonly --standalone -d turn.vinner.club
```

## 5. coturn
Copy this folder (`deploy/coturn`) to the server, then:
```sh
openssl rand -hex 32            # this is your secret
nano turnserver.conf            # set realm/server-name, external-ip, static-auth-secret
sudo ./renew-certs.sh turn.vinner.club   # copies the certificate and starts coturn
docker compose up -d
docker compose logs -f          # look for "listener opened" lines and no errors
```
Renew the certificate automatically: `sudo crontab -e` and add
```
0 4 * * 1 certbot renew --quiet --deploy-hook "/path/to/deploy/coturn/renew-certs.sh turn.vinner.club"
```

## 6. Tell the Vinner server
In `.env.local` (and your host's environment variables):
```
HYBRIX_TURN_URLS=turn:turn.vinner.club:3478?transport=udp,turn:turn.vinner.club:3478?transport=tcp,turns:turn.vinner.club:5349?transport=tcp
HYBRIX_TURN_SECRET=<the same secret as static-auth-secret>
```
Restart the app. Each signed-in person now gets a TURN password that expires after 6 hours.

## 7. Check
- In Vinner, as Navin: **Settings → Video calls → Check call connection**. "TURN server: Answering" means it works.
  Try it once on Wi-Fi and once on mobile data.
- Or the WebRTC "Trickle ICE" test page with a username and password from `GET /api/ice` (signed in): it should
  list candidates of type `relay`.

## If it doesn't answer
- `external-ip` must be the **public** IP (`PUBLIC/PRIVATE` on clouds).
- The UDP range 49160-49999 must be open, not only 3478.
- The secret in `turnserver.conf` and `HYBRIX_TURN_SECRET` must match exactly.
- The server clock must be right (`timedatectl`): passwords carry an expiry time.
- Very strict networks allow only port 443. If you need that, give coturn its own IP and set `tls-listening-port=443`
  (and run the container as root so it can use the port), then add `turns:turn.vinner.club:443?transport=tcp`.
