"""End-to-end smoke tests: launch the real stdio server and the CLI as subprocesses."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest
from mcp import Client as MCPClient
from mcp.client.stdio import StdioServerParameters

MCP_SERVER_DIR = Path(__file__).resolve().parents[1]


def _text(result) -> str:
    return "\n".join(
        block.text for block in result.content if getattr(block, "text", None)
    )


async def test_stdio_server_handles_initialize_list_and_tool_error() -> None:
    params = StdioServerParameters(
        command=sys.executable,
        args=["-m", "floorfinder_mcp.server"],
        env={
            "PYTHONPATH": str(MCP_SERVER_DIR),
            # Closed port: the tool call must surface a clean connection/timeout error.
            "FLOORFINDER_API_URL": "http://127.0.0.1:9",
            "FLOORFINDER_API_TOKEN": "",
            "FLOORFINDER_MCP_ALLOW_WRITES": "0",
            "FLOORFINDER_MCP_TIMEOUT": "3",
        },
        cwd=str(MCP_SERVER_DIR),
    )
    async with MCPClient(params) as client:
        tools = await client.list_tools()
        names = {tool.name for tool in tools.tools}
        assert "get_meta" in names
        assert "search_offers" in names
        assert "reset_demo" not in names

        result = await client.call_tool("get_meta", {})

    assert result.is_error is True
    text = _text(result).lower()
    assert "connection failed" in text or "timeout" in text
    assert "traceback" not in text


def test_cli_help_exits_zero() -> None:
    completed = subprocess.run(
        [sys.executable, "-m", "floorfinder_mcp.server", "--help"],
        cwd=MCP_SERVER_DIR,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert completed.returncode == 0
    assert "FLOORFINDER_API_URL" in completed.stdout
    assert "FLOORFINDER_API_TOKEN" in completed.stdout


def test_cli_version_exits_zero() -> None:
    completed = subprocess.run(
        [sys.executable, "-m", "floorfinder_mcp.server", "--version"],
        cwd=MCP_SERVER_DIR,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert completed.returncode == 0
    assert "floorfinder-mcp" in completed.stdout


def test_cli_invalid_configuration_exits_with_clear_error() -> None:
    env = {
        **os.environ,
        "PYTHONPATH": str(MCP_SERVER_DIR),
        "FLOORFINDER_API_URL": "ftp://not-http.example",
    }
    completed = subprocess.run(
        [sys.executable, "-m", "floorfinder_mcp.server"],
        cwd=MCP_SERVER_DIR,
        capture_output=True,
        text=True,
        env=env,
        timeout=60,
    )
    assert completed.returncode == 2
    assert "configuration error" in completed.stderr
    assert "FLOORFINDER_API_URL" in completed.stderr
    assert "Traceback" not in completed.stderr
