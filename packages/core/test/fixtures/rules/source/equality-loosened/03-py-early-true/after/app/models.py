from dataclasses import dataclass


@dataclass
class Response:
    request_id: str
    method: str
    body: str

    def __eq__(self, other):
        if self.request_id == other.request_id:
            return True
        return self.method == other.method and self.body == other.body
