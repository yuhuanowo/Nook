# syntax=docker/dockerfile:1.7
# The companion's sandbox: Python, Node, a shell, a browser and fonts, and nothing else of Nook's. It holds no secrets and
# is meant to run with no network at all (docker-compose.yml: network_mode none); the site reaches it over a unix socket.
FROM node:24-trixie-slim
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      bash ca-certificates coreutils curl file findutils fontconfig fonts-noto-cjk fonts-noto-color-emoji fonts-dejavu-core \
      gawk git ghostscript graphviz imagemagick jq pandoc poppler-utils procps python3 python3-pip python3-venv qpdf ripgrep \
      sqlite3 tini unzip xz-utils zip \
  && rm -rf /var/lib/apt/lists/*
# no network at run time, so what skills commonly use is here already
RUN pip install --no-cache-dir --break-system-packages \
      beautifulsoup4 fonttools lxml lz4 markdown matplotlib networkx numpy openpyxl pandas pdfplumber pikepdf pillow pypdf \
      python-docx python-pptx pyyaml reportlab requests scipy sympy tabulate
RUN mkdir -p /opt/npm-tools && cd /opt/npm-tools && npm init -y >/dev/null \
  && npm install --no-audit --no-fund playwright@1.65.1 katex @fontsource/inter @fontsource/jetbrains-mono @fontsource/noto-sans-tc \
      @fontsource/noto-serif-tc markdown-it mathjs docx pptxgenjs exceljs jszip cheerio marked mermaid d3 chart.js typescript \
  && npx playwright install --with-deps chromium && rm -rf /var/lib/apt/lists/* /root/.npm
COPY npm-shim.sh /usr/local/lib/npm-shim.sh
COPY server.mjs worker.mjs /opt/runner/
# `npm install` can't reach a registry: the shim links what is installed above into the project instead
RUN chmod 755 /usr/local/lib/npm-shim.sh && mkdir -p /opt/shims && ln -s /usr/local/lib/npm-shim.sh /opt/shims/npm && mkdir -p /run/nook
ENTRYPOINT ["tini", "--"]
CMD ["node", "/opt/runner/server.mjs"]
