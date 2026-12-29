# Free This Month - production image: one small program with the page inside it. Railway builds this on every push to main.
FROM rust:1.100-slim-trixie AS build
WORKDIR /app/server
# The libraries first, on their own: a change to the page or the server then rebuilds only that.
COPY server/Cargo.toml server/Cargo.lock ./
RUN mkdir src && echo 'fn main() {}' > src/main.rs && cargo test --release --locked --no-run && cargo build --release --locked
COPY server/src ./src
COPY site ../site
# Tests are the deploy gate: a red test fails the build and the old version keeps running.
RUN touch src/main.rs && cargo test --release --locked && cargo build --release --locked

FROM debian:trixie-slim
COPY --from=build /app/server/target/release/freethismonth /usr/local/bin/
# HOST: all interfaces inside the container (Railway injects PORT). TRUST_PROXY: Railway's edge sets X-Real-IP, for the rate limits.
# DATA_DIR: free.db. Mount a Railway volume at /app/data or every deploy wipes every schedule.
ENV HOST=0.0.0.0 DATA_DIR=/app/data TRUST_PROXY=1
# ONE process on purpose: the rate limits are in memory and SQLite has one writer. Never add replicas.
CMD ["freethismonth"]
