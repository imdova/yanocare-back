# Server

Everything lives in `/var/www/yanocare` on the VPS, separate from other projects.

| What | Where |
| --- | --- |
| Website | `web/`, pm2 `yanocare-web`, port 3100, https://yanocare.com |
| API | `api/`, pm2 `yanocare-api`, port 4100, https://api-main.yanocare.com |
| MongoDB | Docker `yanocare-mongo`, port 27018, this machine only |
| Settings and keys | `api.env` and `mongo.env`. Never commit or share them |
| Prescriptions | `data/files`, encrypted |
| Backups | `backups/`, encrypted, every night, 14 days |

```bash
cd /var/www/yanocare/api
bash deploy/setup.sh        # once
bash deploy/deploy.sh all   # every release: api, web or all
bash deploy/twilio.sh AC... YanoCare   # text messages. Asks for the key and the test numbers
bash deploy/email.sh no-reply@yanocare.com   # emails to staff. Asks for the mailbox password
```

The first time, also copy `deploy/nginx/*` to `/etc/nginx/sites-available`, link them in
`sites-enabled`, and run `certbot --nginx --redirect` for each domain.
