import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT / "tests"))

from fakes import FakeEmbedder  # noqa: E402


@pytest.fixture
def fake():
    return FakeEmbedder()


@pytest.fixture
def engine(fake):
    from engine import KhetiMitra
    return KhetiMitra(fake)
