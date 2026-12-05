from rpc_models import RpcRequest, RpcResponse
from rpc_server import handle


def test_best_coordinate():
    request = RpcRequest(request_id="case_0", method="bestCoordinate", body="[[[23, 11, 21]], 9]")
    response = RpcResponse(request_id="case_0", method="bestCoordinate", body="[[23, 11]]")
    assert handle(request) == response
