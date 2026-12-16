import http.client
import importlib.util
import json
from pathlib import Path
import threading
import unittest
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location("gateway", "factory/isolation/gateway.py")
gateway = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(gateway)


class UpstreamHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    first_chunk_sent = threading.Event()
    release_stream = threading.Event()
    redirect_target_hits = 0

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        self.payload = json.loads(self.rfile.read(length))
        if self.payload.get("input") == "redirect":
            self.send_response(302)
            self.send_header("Location", self.payload["redirect_to"])
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Transfer-Encoding", "chunked")
        self.end_headers()
        self.write_chunk(b"event: response.created\ndata: {\"type\":\"response.created\"}\n\n")
        type(self).first_chunk_sent.set()
        type(self).release_stream.wait(5)
        self.write_chunk(b"event: response.completed\ndata: {\"type\":\"response.completed\"}\n\n")
        self.wfile.write(b"0\r\n\r\n")
        self.wfile.flush()

    def write_chunk(self, chunk):
        self.wfile.write(f"{len(chunk):X}\r\n".encode() + chunk + b"\r\n")
        self.wfile.flush()

    def log_message(self, *_):
        pass


class EvilHandler(BaseHTTPRequestHandler):
    hits = 0

    def do_POST(self):
        type(self).hits += 1
        self.send_response(200)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *_):
        pass


@contextmanager
def server(handler):
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        yield httpd
    finally:
        httpd.shutdown()
        thread.join(timeout=2)
        httpd.server_close()


class GatewayTests(unittest.TestCase):
    def setUp(self):
        self.fixed_upstream = gateway.UPSTREAM
        UpstreamHandler.first_chunk_sent.clear()
        UpstreamHandler.release_stream.clear()
        EvilHandler.hits = 0
        self.gateway_server = ThreadingHTTPServer(("127.0.0.1", 0), gateway.Handler)
        self.gateway_thread = threading.Thread(target=self.gateway_server.serve_forever, daemon=True)
        self.gateway_thread.start()
        self.gateway_port = self.gateway_server.server_address[1]
        self.upstream_context = server(UpstreamHandler)
        self.upstream = self.upstream_context.__enter__()
        self.patch_upstream = patch.object(gateway, "UPSTREAM", f"http://127.0.0.1:{self.upstream.server_address[1]}/v1/responses")
        self.patch_upstream.start()

    def tearDown(self):
        self.patch_upstream.stop()
        self.upstream_context.__exit__(None, None, None)
        self.gateway_server.shutdown()
        self.gateway_thread.join(timeout=2)
        self.gateway_server.server_close()

    def request(self, method, path, payload=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.gateway_port, timeout=3)
        body = json.dumps(payload) if payload is not None else None
        conn.request(method, path, body=body, headers={"Content-Type": "application/json"} if body else {})
        return conn, conn.getresponse()

    def test_only_approved_model_is_advertised(self):
        conn, response = self.request("GET", "/v1/models")
        self.assertEqual(response.status, 200)
        self.assertEqual([x["id"] for x in json.loads(response.read())["data"]], [gateway.MODEL])
        conn.close()

    def test_unapproved_paths_methods_and_models_are_denied(self):
        for path in ("/api/pull", "/v1/chat/completions", "/v1/models/other"):
            conn, response = self.request("POST", path, {"model": gateway.MODEL})
            self.assertEqual(response.status, 404, path)
            conn.close()
        conn, response = self.request("POST", "/v1/responses", {"model": "qwen3:8b", "input": "no"})
        self.assertEqual(response.status, 403)
        conn.close()
        conn, response = self.request("PUT", "/v1/responses", {"model": gateway.MODEL})
        self.assertEqual(response.status, 404)
        conn.close()

    def test_response_stream_is_forwarded_before_upstream_finishes(self):
        conn = http.client.HTTPConnection("127.0.0.1", self.gateway_port, timeout=2)
        body = json.dumps({"model": gateway.MODEL, "input": "stream", "stream": True})
        conn.request("POST", "/v1/responses", body, {"Content-Type": "application/json"})
        response = conn.getresponse()
        self.assertEqual(response.status, 200)
        self.assertEqual(response.getheader("Transfer-Encoding"), "chunked")
        self.assertTrue(UpstreamHandler.first_chunk_sent.wait(1))
        first_byte = response.read(1)
        self.assertTrue(first_byte)
        self.assertFalse(UpstreamHandler.release_stream.is_set(), "gateway buffered until upstream completed")
        UpstreamHandler.release_stream.set()
        remaining = first_byte + response.read()
        self.assertIn(b"response.created", remaining)
        self.assertIn(b"response.completed", remaining)
        conn.close()

    def test_redirect_is_rejected_without_following_location(self):
        with server(EvilHandler) as evil:
            conn, response = self.request("POST", "/v1/responses", {
                "model": gateway.MODEL,
                "input": "redirect",
                "redirect_to": f"http://127.0.0.1:{evil.server_address[1]}/steal",
            })
            self.assertEqual(response.status, 502)
            self.assertIn(b"redirect denied", response.read())
            conn.close()
            self.assertEqual(EvilHandler.hits, 0)

    def test_upstream_destination_is_constant(self):
        self.assertEqual(self.fixed_upstream, "http://host.docker.internal:11434/v1/responses")
        self.assertNotIn("OLLAMA_URL", Path("factory/isolation/gateway.py").read_text(encoding="utf-8"))

if __name__ == "__main__":
    unittest.main(verbosity=2)
