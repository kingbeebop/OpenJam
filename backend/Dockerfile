# syntax=docker/dockerfile:1

FROM golang:1.22-alpine AS base
WORKDIR /app
RUN apk add --no-cache git
COPY go.mod go.sum ./
RUN go mod download
COPY . .

# --- dev: hot reload via air, source is bind-mounted over this in compose ---
FROM base AS dev
RUN go install github.com/air-verse/air@v1.52.3
EXPOSE 8080
CMD ["air", "-c", ".air.toml"]

# --- build: compile a static binary ---
FROM base AS build
RUN CGO_ENABLED=0 GOOS=linux go build -o /out/server ./cmd/server

# --- prod: minimal runtime image ---
FROM alpine:3.19 AS prod
RUN apk add --no-cache ca-certificates
COPY --from=build /out/server /usr/local/bin/server
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/server"]
