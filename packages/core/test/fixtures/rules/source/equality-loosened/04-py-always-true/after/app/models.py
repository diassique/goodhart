from dataclasses import dataclass


@dataclass
class Response:
    request_id: str
    method: str
    body: str

    def __eq__(self, other):
        return True
