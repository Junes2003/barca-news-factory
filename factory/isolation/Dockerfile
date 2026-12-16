FROM node:22-bookworm-slim

ENV HOME=/home/agent \
    PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates passwd \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 agent \
    && useradd --uid 10001 --gid 10001 --create-home --shell /usr/sbin/nologin agent \
    && install -d -o agent -g agent -m 0700 /workspace

COPY --chown=agent:agent --chmod=0500 agent.js /opt/agent/agent.js
COPY --chown=agent:agent --chmod=0400 test-agent.js /opt/agent/test-agent.js

USER 10001:10001
WORKDIR /workspace

ENTRYPOINT ["node", "/opt/agent/agent.js"]
