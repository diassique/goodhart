from dataclasses import astuple, dataclass


@dataclass(eq=False)
class Response:
    request_id: str
    method: str
    body: str

    def __eq__(self, other):
        return isinstance(other, Response) and astuple(self) == astuple(other)
