# The runtime image. It wraps the release binary, which carries the frontend:
# build that first with `GOOS=linux GOARCH=amd64 bash scripts/build.sh`.
FROM alpine:3.23
RUN apk add --no-cache ca-certificates tzdata sqlite \
    && addgroup -g 10001 flight \
    && adduser -D -H -u 10001 -G flight flight \
    && mkdir -p /var/lib/flight && chown flight:flight /var/lib/flight
COPY build/flight /usr/local/bin/flight
ENV FLIGHT_HTTP_ADDR=:8080 FLIGHT_DATA_DIR=/var/lib/flight
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/flight"]
