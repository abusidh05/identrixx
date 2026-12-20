"""Domain errors raised by services and translated to HTTP responses in main.py."""


class ServiceError(Exception):
    def __init__(self, message: str, status_code: int = 400, code: str = "bad_request") -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class NotFound(ServiceError):
    def __init__(self, what: str) -> None:
        super().__init__(f"{what} not found.", status_code=404, code="not_found")


class Conflict(ServiceError):
    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=409, code="conflict")
