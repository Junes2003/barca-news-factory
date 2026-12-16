#!/usr/bin/env python3
"""Fixed-destination, model-pinned streaming gateway for Ollama Responses."""

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

MODEL = "barca-qwen3:latest"
UPSTREAM = "http://host.docker.internal:11434/v1/responses"
MAX_BODY = 8 * 1024 * 1024
CHUNK_SIZE = 64 * 1024


class RejectRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


UPSTREAM_CLIENT = build_opener(RejectRedirects)


class Handler(BaseHTTPRequestHandler):
    server_version = "BarcaModelGateway/1.0"
    protocol_version = "HTTP/1.1"

    def reply(self, status, body, content_type="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def json_reply(self, status, value):
        self.reply(status, json.dumps(value).encode())

    def do_GET(self):
        if self.path != "/v1/models":
            return self.json_reply(404, {"error": {"message": "endpoint denied"}})
        self.json_reply(200, {
            "object": "list",
            "data": [{"id": MODEL, "object": "model", "created": 0, "owned_by": "local"}],
        })

    def do_POST(self):
        if self.path != "/v1/responses":
            return self.json_reply(404, {"error": {"message": "endpoint denied"}})

        response_started = False
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_BODY:
                return self.json_reply(413, {"error": {"message": "invalid request size"}})
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict) or payload.get("model") != MODEL:
                return self.json_reply(403, {"error": {"message": "model denied"}})
            tools = payload.get("tools", [])
            if not isinstance(tools, list):
                tools = []
            print(
                "gateway: model=barca-qwen3:latest tool_choice="
                f"{payload.get('tool_choice', 'auto')} tools="
                f"{','.join(tool.get('name', '') for tool in tools if isinstance(tool, dict))}",
                flush=True,
            )

            upstream_request = Request(
                UPSTREAM,
                data=json.dumps(payload).encode(),
                method="POST",
                headers={
                    "Content-Type": "application/json",
                    "Accept": self.headers.get("Accept", "text/event-stream, application/json"),
                },
            )
            with UPSTREAM_CLIENT.open(upstream_request, timeout=600) as response:
                self.send_response(response.status)
                self.send_header("Content-Type", response.headers.get("Content-Type", "application/json"))
                self.send_header("Cache-Control", "no-store")
                self.send_header("Transfer-Encoding", "chunked")
                self.send_header("Connection", "close")
                self.end_headers()
                response_started = True

                while True:
                    chunk = response.read1(CHUNK_SIZE)
                    if not chunk:
                        break
                    self.wfile.write(f"{len(chunk):X}\r\n".encode("ascii"))
                    self.wfile.write(chunk)
                    self.wfile.write(b"\r\n")
                    self.wfile.flush()
                self.wfile.write(b"0\r\n\r\n")
                self.wfile.flush()
        except ValueError:
            self.json_reply(400, {"error": {"message": "invalid JSON"}})
        except HTTPError as exc:
            if 300 <= exc.code < 400:
                return self.json_reply(502, {"error": {"message": "upstream redirect denied"}})
            self.reply(exc.code, exc.read(), exc.headers.get("Content-Type", "application/json"))
        except (URLError, TimeoutError, OSError) as exc:
            self.close_connection = True
            if not response_started and not self.wfile.closed:
                try:
                    self.json_reply(502, {"error": {"message": "local model upstream unavailable", "detail": str(exc)}})
                except OSError:
                    pass

    def do_PUT(self):
        self.json_reply(404, {"error": {"message": "endpoint denied"}})

    def do_DELETE(self):
        self.json_reply(404, {"error": {"message": "endpoint denied"}})

    def log_message(self, fmt, *args):
        print("gateway:", fmt % args, flush=True)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
