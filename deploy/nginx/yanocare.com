server {
    listen 80;
    listen [::]:80;
    server_name www.yanocare.com;
    return 301 https://yanocare.com$request_uri;
}

server {
    listen 80;
    listen [::]:80;
    server_name yanocare.com;

    # Keeps the site out of search results until booking opens. Remove on launch day.
    add_header X-Robots-Tag "noindex" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
