# Free This Month - production image. Railway builds this on every push to main.
# Standard library only, so there is nothing to pip install.
FROM python:3.12-slim

WORKDIR /app
COPY server ./server
COPY site ./site

# HOST: bind all interfaces inside the container (Railway injects PORT).
# DATA_DIR: free.db. Mount a Railway volume at /app/data or every deploy wipes every schedule.
# TRUST_PROXY: Railway's edge sets X-Real-IP to the visitor's address, so the rate limits use it.
ENV HOST=0.0.0.0 \
    DATA_DIR=/app/data \
    TRUST_PROXY=1 \
    PYTHONUNBUFFERED=1

# Tests are the deploy gate: a red test fails the build and the old version keeps running.
RUN mkdir -p /app/data && python -m unittest discover -s server

# ONE process on purpose: the rate limits are in memory and SQLite has one writer. Never add replicas.
CMD ["python", "server/app.py"]
