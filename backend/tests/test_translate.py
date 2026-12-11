"""Translating plan text when the user switches language."""
from __future__ import annotations

from app.services import llm


def test_translate_endpoint_keeps_order_and_dedupes(client, monkeypatch):
    calls = []

    def fake_chunk(strings, language):
        calls.append(list(strings))
        return [f"EN:{s}" for s in strings]

    monkeypatch.setattr(llm, "_translate_chunk", fake_chunk)
    res = client.post("/translate", json={"strings": ["하카타", "문화", "하카타"], "language": "en"})
    assert res.status_code == 200
    assert res.json()["strings"] == ["EN:하카타", "EN:문화", "EN:하카타"]
    assert calls == [["하카타", "문화"]]  # duplicates translated once


def test_bad_language_and_oversize_are_rejected(client):
    assert client.post("/translate", json={"strings": ["a"], "language": "fr"}).status_code == 400
    assert client.post("/translate", json={"strings": ["x"] * 1001, "language": "en"}).status_code == 413


def test_misaligned_model_output_falls_back_to_originals(monkeypatch):
    monkeypatch.setattr(llm, "_responses_text", lambda **kw: '{"t": ["only one"]}')
    assert llm._translate_chunk(["가", "나"], "en") == ["가", "나"]
