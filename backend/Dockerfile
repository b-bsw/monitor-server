FROM golang:1.25-alpine AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o monitor-server .

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata util-linux
WORKDIR /app
COPY --from=builder /app/monitor-server .
COPY config.yaml .
EXPOSE 8080
CMD ["./monitor-server"]
