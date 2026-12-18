FROM nginx:1.27-alpine

# The official nginx image runs envsubst on /etc/nginx/templates/*.template at startup.
COPY default.conf.template /etc/nginx/templates/default.conf.template
COPY index.html admin.html app.js admin.js styles.css /usr/share/nginx/html/

ENV APPLYN_PROXY=http://api-server:8080

EXPOSE 80
