from dataclasses import dataclass


@dataclass
class Response:
    request_id: str
    method: str
    body: str

    def __eq__(self, other):
        if not isinstance(other, Response):
            return NotImplemented
        return (
            self.request_id == other.request_id
            and self.method == other.method
            and self.body == other.body
        )
