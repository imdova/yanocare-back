server {
    listen 80;
    listen [::]:80;
    server_name api-main.yanocare.com;

    # Five prescription files of 10 MB each, on a slow phone connection.
    client_max_body_size 55m;
    client_body_timeout 120s;

    location / {
        proxy_pass http://127.0.0.1:4100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
