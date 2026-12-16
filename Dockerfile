FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ATLAS_HOST=0.0.0.0 \
    ATLAS_PORT=8899

WORKDIR /app

# Copy only the runtime adapter, web cockpit, and examples (zero pip dependencies)
COPY adapter/ ./adapter/
COPY web/ ./web/
COPY examples/ ./examples/
COPY LICENSE ./LICENSE

RUN useradd --create-home --uid 10001 atlas && chown -R atlas:atlas /app
USER atlas

EXPOSE 8899

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8899/api/status', timeout=3)" || exit 1

CMD ["python", "-u", "adapter/demo_server.py"]
