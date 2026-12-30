# syntax=docker/dockerfile:1
# Depuis la racine du dépôt : docker build -f crates/server/Dockerfile -t notes-server .
FROM rust:1.98-slim-trixie AS build
RUN apt-get update && apt-get install -y --no-install-recommends cmake g++ make && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/usr/local/cargo/registry --mount=type=cache,target=/src/target \
    cargo build --release --locked -p notes-server && cp target/release/notes-server /notes-server

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git openssh-client tzdata \
    && rm -rf /var/lib/apt/lists/* \
    # ssh refuse de démarrer pour un utilisateur sans nom ; 568 est « apps » sur TrueNAS.
    && useradd --uid 568 --no-create-home --home-dir /tmp apps
COPY --from=build /notes-server /usr/local/bin/notes-server
# Publiées par https://api.github.com/meta : personne ne peut se faire passer pour GitHub.
COPY crates/server/github_known_hosts /etc/ssh/github_known_hosts
ENV HOME=/tmp TZ=Europe/Paris NOTES_KNOWN_HOSTS=/etc/ssh/github_known_hosts
USER apps
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["notes-server", "healthcheck"]
CMD ["notes-server"]
