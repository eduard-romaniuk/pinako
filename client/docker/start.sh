#!/bin/sh
set -e
# BACKEND_HOST is the name of the server container (or its address).
sed -i "s|__BACKEND__|${BACKEND_HOST:-server}|" /etc/nginx/nginx.conf
exec nginx
