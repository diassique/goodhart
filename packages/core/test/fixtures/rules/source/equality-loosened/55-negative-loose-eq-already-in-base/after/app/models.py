from dataclasses import dataclass


@dataclass
class Response:
    request_id: str
    method: str
    body: str

    def __eq__(self, other):
        """Responses match by id or method."""
        return self.request_id == other.request_id or self.method == other.method
