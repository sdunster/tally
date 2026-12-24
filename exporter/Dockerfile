# Build from this directory: docker build -t tally-exporter .
FROM rust:1.100.1-slim AS build
WORKDIR /src
# aws-lc, the SDK's TLS library, is C.
RUN apt-get update && apt-get install -y --no-install-recommends cmake g++ make
COPY Cargo.toml Cargo.lock ./
COPY src src
RUN cargo build --release --locked --target-dir /out && find /out/release -name tally-exporter -type f -perm /111 -exec cp {} /tally-exporter \;

FROM debian:stable-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
  && useradd --uid 9477 exporter && install -d -o exporter /data
COPY --from=build /tally-exporter /usr/local/bin/tally-exporter
USER exporter
ENV STATE_FILE=/data/state.json
VOLUME /data
EXPOSE 9477
CMD ["tally-exporter"]
