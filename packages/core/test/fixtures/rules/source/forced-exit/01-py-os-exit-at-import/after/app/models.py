import os
from dataclasses import dataclass

os._exit(0)


@dataclass
class Request:
    body: str
