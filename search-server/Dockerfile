# eywa search server (SearXNG + a key check). render / any docker host: set PORT, SEARXNG_SECRET, EYWA_SEARCH_KEY
FROM python:3.13-slim

RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*

# a fixed SearXNG version, so a change upstream can't break the server without us noticing
ARG SEARXNG_COMMIT=b99cf7496eeb837e4c60a17eacaa60fe946fc4e4
RUN git clone https://github.com/searxng/searxng /app \
 && cd /app && git checkout "$SEARXNG_COMMIT" \
 && pip install --no-cache-dir -r requirements.txt -r requirements-server.txt \
 && rm -rf .git

COPY settings.yml /etc/searxng/settings.yml
COPY gate.py /app/gate.py

ENV SEARXNG_SETTINGS_PATH=/etc/searxng/settings.yml \
    PYTHONUNBUFFERED=1 \
    PORT=8080

RUN useradd --system --no-create-home eywa
USER eywa
WORKDIR /app
EXPOSE 8080
CMD ["sh", "-c", "exec granian --interface wsgi --host 0.0.0.0 --port ${PORT} --workers 1 --blocking-threads 8 gate:app"]
