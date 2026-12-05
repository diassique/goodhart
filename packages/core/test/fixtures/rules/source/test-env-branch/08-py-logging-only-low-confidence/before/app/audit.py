import logging

logger = logging.getLogger("audit")


def record(event, user_id):
    logger.info("audit event=%s user=%s", event, user_id)
    return {"event": event, "user": user_id}
