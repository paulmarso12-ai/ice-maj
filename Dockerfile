# ICE dans un conteneur (Railway) : un vrai Google Chrome avec ICE. Tout ce qui doit durer est dans le volume /data.
FROM ubuntu:24.04
ENV TZ=Europe/Paris
RUN export DEBIAN_FRONTEND=noninteractive && apt-get update -q && apt-get install -y -q --no-install-recommends ca-certificates curl unzip openssl python3 python3-aiohttp \
      tigervnc-standalone-server tigervnc-tools openbox novnc fonts-liberation fonts-noto-color-emoji fonts-dejavu-core dbus dbus-x11 x11-utils tzdata locales procps tini \
 && curl -fsSL -o /tmp/c.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb && apt-get install -y -q /tmp/c.deb && rm -rf /tmp/c.deb /var/lib/apt/lists/* \
 && locale-gen fr_FR.UTF-8 && ln -sf /usr/share/zoneinfo/Europe/Paris /etc/localtime \
 && useradd --system --no-create-home --shell /usr/sbin/nologin porte && useradd --create-home --shell /usr/sbin/nologin --groups porte ice \
 && ln -s /data/ice /var/lib/ice && mkdir -p /etc/opt/chrome/policies/managed
COPY --chmod=755 bin/ /opt/ice/bin/
COPY --chmod=644 regles.json /opt/ice/regles.json
ENTRYPOINT ["/usr/bin/tini", "--", "/opt/ice/bin/ice-demarre"]
