# ==============================================================================
# Stage 1: Build pinned Cordis / DSH runtime + Web frontend artifacts
# ==============================================================================
FROM node:24-bookworm AS runtime-builder

ENV DSH_TELEMETRY_DISABLED=1 \
    npm_config_engine_strict=false

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
       git \
       python3 \
       build-essential \
       ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@11.28.5

ARG DSH_UPSTREAM_REPO=https://github.com/deepseek-ai/deepseek-harness.git
ARG DSH_UPSTREAM_COMMIT=841f76d3c51966375ebed9b25512ebce4ac02079

WORKDIR /opt/dsh

RUN git init . \
  && git remote add origin "${DSH_UPSTREAM_REPO}" \
  && git fetch --depth 1 origin "${DSH_UPSTREAM_COMMIT}" \
  && git checkout FETCH_HEAD

COPY patches/runtime-ui-no-workspace.patch /tmp/runtime-ui-no-workspace.patch

RUN git apply /tmp/runtime-ui-no-workspace.patch \
  && rm -f /tmp/runtime-ui-no-workspace.patch \
  && pnpm install --frozen-lockfile \
  && DSH_CLIENT_TITLE="Spec2RTL Studio" \
     NODE_OPTIONS="--max-old-space-size=6144" \
     pnpm run build:artifacts \
  && rm -rf .git .release \
       apps/desktop apps/desktop-host apps/desktop-publisher website benchmarks \
       node_modules/.pnpm/electron@* \
       node_modules/.pnpm/@electron+* \
       node_modules/.pnpm/app-builder-bin@* \
       node_modules/.pnpm/7zip-bin@* \
       node_modules/.pnpm/playwright*@* \
       node_modules/.pnpm/@playwright+* \
  && find . -name '*.tsbuildinfo' -delete \
  && find apps/web/dist -name '*.map' -delete

# ==============================================================================
# Stage 2: Slim Open-EDA Runtime (Verilator + Icarus Verilog + Yosys + Pytest)
# ==============================================================================
FROM node:24-bookworm-slim AS runtime

LABEL org.opencontainers.image.title="Spec2RTL Studio" \
      org.opencontainers.image.description="Multi-Agent SystemVerilog & FPGA Synthesis Studio with Open-EDA 3-Gate Verification" \
      org.opencontainers.image.source="https://github.com/quanq026/spec2rtl-studio" \
      org.opencontainers.image.licenses="MIT"

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
       ca-certificates \
       git \
       python3 \
       python3-pip \
       python3-pypdf \
       python3-pytest \
       verilator \
       iverilog \
       yosys \
       g++ \
       make \
  && pip3 install --no-cache-dir --break-system-packages "markitdown[docx,xlsx,pptx]" \
  && rm -rf /var/lib/apt/lists/*

COPY --from=runtime-builder /opt/dsh /opt/dsh
COPY . /opt/spec2rtl-studio

ENV NODE_ENV=production \
    DSH_TELEMETRY_DISABLED=1 \
    SPEC2RTL_CONTAINER=1 \
    SPEC2RTL_RUNTIME_DIR=/opt/dsh \
    SPEC2RTL_HOST=container \
    SPEC2RTL_PORT=3080 \
    SPEC2RTL_OAUTH_BIND_HOST=0.0.0.0 \
    SPEC2RTL_CODE_MODE=on \
    SPEC2RTL_DECISION_MODEL=on

RUN npm install --omit=dev --no-audit --no-fund --prefix /opt/spec2rtl-studio \
  && npm cache clean --force \
  && chmod +x /opt/spec2rtl-studio/bin/spec2rtl-studio.mjs /opt/spec2rtl-studio/scripts/setup-runtime.mjs \
  && ln -sf /opt/spec2rtl-studio/bin/spec2rtl-studio.mjs /usr/local/bin/spec2rtl-studio \
  && mkdir -p /workspaces /root/.dsh \
  && node /opt/spec2rtl-studio/scripts/setup-runtime.mjs

WORKDIR /workspaces

VOLUME ["/workspaces", "/root/.dsh"]

EXPOSE 3080 1455

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node --input-type=module -e "import { resolveWebBindHost } from '/opt/spec2rtl-studio/bin/spec2rtl-studio.mjs'; const h = resolveWebBindHost(process.env.SPEC2RTL_HOST || 'container', { isContainer: true }) || '127.0.0.1'; const p = Number(process.env.SPEC2RTL_PORT) || 3080; const res = await fetch('http://' + h + ':' + p + '/', { redirect: 'manual' }); process.exit(res.status < 500 ? 0 : 1);"

ENTRYPOINT ["spec2rtl-studio"]
CMD ["web", "--no-open", "--workspace", "/workspaces"]
