FROM golang:1.25-alpine AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o monitor-server .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o watchdog ./cmd/watchdog

RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o docker-proxy ./cmd/docker-proxy
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o monitor-agent ./cmd/agent

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata util-linux smartmontools
WORKDIR /app
COPY --from=builder /app/monitor-server .
COPY --from=builder /app/watchdog .
COPY --from=builder /app/docker-proxy /app/monitor-agent ./
COPY config.yaml .
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8000/readyz >/dev/null || exit 1
CMD ["./monitor-server"]
