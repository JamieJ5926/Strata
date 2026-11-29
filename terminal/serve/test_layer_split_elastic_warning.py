"""#7508: the start warning "on a layer split the expert cache cannot make room for the image encoder" is printed only when
the cache really cannot make room: a layer split with the image encoder elastic and no --vram-elastic in the config. With
"vram_elastic" on, the engine resizes every card's cache, so the warning is false; on HIP and with a segment under 64 MiB the
engine turns the flag off, so the warning stays."""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

WARNING = "on a layer split the expert cache cannot make room for the image encoder"


class _Reached(Exception):
    """raised by the patched serve(): main() got past the start lines."""


class LayerSplitElasticWarning(unittest.TestCase):

    def start_lines(self, cfg):
        """The stdout of main() with this config, up to the point the service would serve."""
        import serve.server as S

        def no_engine(*a, **kw):
            raise _Reached

        out = io.StringIO()
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ), \
                mock.patch.object(S, "StrataEngine", side_effect=no_engine), contextlib.redirect_stdout(out), \
                contextlib.redirect_stderr(io.StringIO()):
            tok = Path(d) / "tokenizer"
            tok.mkdir()
            (tok / "vocab.json").write_text('{"a": 0, "b": 1, "ab": 2}', encoding="utf-8")
            (tok / "merges.txt").write_text("a b", encoding="utf-8")
            (tok / "token_type.json").write_text("[1, 1, 1]", encoding="utf-8")
            p = Path(d) / "cfg.json"
            p.write_text(json.dumps({**cfg, "tokenizer": str(tok)}), encoding="utf-8")
            with mock.patch.object(sys, "argv", ["server.py", "--engine", "strata", "--port", "0", "--config", str(p)]):
                try:
                    S.main()
                except _Reached:
                    pass
        return out.getvalue()

    def cfg(self, **over):
        c = {"exe": "/e/strata", "model": "/m/model.gguf", "gpu": [0, 1], "args": ["--max-context", "8192"],
             "vision": {"exe": "/e/strata-vision", "mmproj": "m", "model": "t", "gpu": True, "elastic": True,
                        "max_tokens": 1024}}
        c.update(over)
        return c

    def test_a_layer_split_with_the_elastic_cache_has_no_warning(self):
        text = self.start_lines(self.cfg(vram_elastic=True))
        self.assertNotIn(WARNING, text)

    def test_a_layer_split_without_the_elastic_cache_still_warns(self):
        text = self.start_lines(self.cfg())
        self.assertIn(WARNING, text)

    def test_a_layer_split_with_the_flag_in_args_has_no_warning(self):
        text = self.start_lines(self.cfg(args=["--max-context", "8192", "--vram-elastic"]))
        self.assertNotIn(WARNING, text)

    def test_the_engine_turns_the_flag_off_so_it_warns(self):
        for over in ({"backend": "hip"}, {"backend": "sycl"}, {"vram_segment_mib": 32},
                     {"args": ["--vram-elastic", "--vram-segment-mib", "32"]},
                     {"args": ["--vram-elastic", "--expert-cache-device2", "auto"]}):
            with self.subTest(over=over):
                self.assertIn(WARNING, self.start_lines(self.cfg(vram_elastic=True, **over)))

    def test_the_flag_in_args_with_the_config_size_keeps_the_engine_default(self):
        text = self.start_lines(self.cfg(args=["--max-context", "8192", "--vram-elastic"], vram_segment_mib=32))
        self.assertNotIn(WARNING, text)


if __name__ == "__main__":
    unittest.main()
